import { http, HttpResponse, type HttpHandler } from 'msw';
import { apiConfig } from '../lib/api/config';
import { employees, externalPeople } from '../data/employees';
import { getRole, roles } from '../lib/permissions';
import type { RoleId } from '../types/domain';
import type { AuthSession } from '../features/auth/repository';
import {
  DEMO_TOTP_SECRET,
  enrolTwoFactor,
  isEnrolled,
  signInStep,
  verifyUserCode
} from '../features/security/twoFactor';
import { signedInRecently } from '../features/auth/reauth';
import { otpauthUri, totp } from '../features/security/totp';
import { auditSensitive } from '../features/security/audit';
import { heldRoles, isAccountActive } from '../features/security/engine';
import { sessionBreakGlass } from '../features/security/breakGlassEngine';
import { securitySettings } from '../data/systemSettings';
import { isLockedOut, passwordProblems, recordFailedSignIn, type FailedSignIns } from '../features/settings/rules';

export const DEMO_PASSWORD = 'Demo123!';
/**
 * Demo only: this mock API (every account is a demo account) also accepts 000000 as the second factor, so a demo can
 * sign in as the CEO or the Accountant without an authenticator app. A real backend never has such a code.
 */
export const DEMO_SIGN_IN_CODE = '000000';
const isDemoCode = (code: string) => code.replace(/\s/g, '') === DEMO_SIGN_IN_CODE;
let currentRole: RoleId | null = null;
let accessToken: string | null = null;
/**
 * SEC-04: when the signed-in user last proved who they are (the password at sign-in, or the re-authentication
 * prompt). A session renewed through the refresh cookie has none until the user confirms the password again.
 */
let authenticatedAt: number | null = null;

/** Whether the current session may make a sensitive call (Settings › Security › reauthMinutes). */
export const recentlySignedIn = (now = Date.now()) =>
  signedInRecently(authenticatedAt, securitySettings.reauthMinutes, now);
/** A password check that passed and now waits for the second factor (verify) or for 2FA set-up (enrol). */
interface Challenge {
  role: RoleId;
  kind: 'verify' | 'enrol';
  secret?: string;
  expiresAt: number;
  attempts: number;
}
const challenges = new Map<string, Challenge>();

/** S-14: when each account last set its password (demo accounts: at start-up), and the open change links. */
const passwordChangedAt = new Map<string, number>();
const changeLinks = new Map<string, string>();
const DAY_MS = 86_400_000;
export const setPasswordChangedAtForTests = (userId: string, at: number) => passwordChangedAt.set(userId, at);
const startedAt = Date.now();
/** Older than Settings › Security › passwordExpiryDays (0 turns expiry off). */
const passwordExpired = (userId: string, now = Date.now()) =>
  securitySettings.passwordExpiryDays > 0 &&
  (passwordChangedAt.get(userId) ?? startedAt) + securitySettings.passwordExpiryDays * DAY_MS < now;
/** Failed password checks in a row per email (Settings › Security › lockout). */
const failedSignIns = new Map<string, FailedSignIns>();
const CHALLENGE_TTL_MS = 5 * 60_000;
const MAX_ATTEMPTS = 5;

/** The open challenge, or an error response when it is unknown, expired or used up. */
function challengeFor(challengeId: string, kind: Challenge['kind']) {
  const challenge = challenges.get(challengeId);
  if (!challenge || challenge.kind !== kind || challenge.expiresAt < Date.now()) {
    challenges.delete(challengeId);
    return fail(401, 'Invalid or expired challenge');
  }
  if (challenge.attempts >= MAX_ATTEMPTS) {
    challenges.delete(challengeId);
    return fail(429, 'Too many attempts');
  }
  challenge.attempts += 1;
  return challenge;
}

function signedIn(role: RoleId) {
  sessionStorage.setItem('hh.mock.refresh', role);
  const result = session(role);
  authenticatedAt = Date.now();
  return result;
}

const permissionsFor = (role: RoleId) => {
  const access = getRole(role).access;
  if (access === 'all') return ['*'];
  return Object.entries(access).flatMap(([dept, actions]) => (actions ?? []).map((action) => `${dept}:${action}`));
};

function session(role: RoleId): AuthSession {
  authenticatedAt = null;
  const def = getRole(role);
  // ROL-02: the external auditor signs in too, but is not staff.
  const user = [...employees, ...externalPeople].find((employee) => employee.id === def.userId) ?? employees[0];
  accessToken = `mock-${role}-${crypto.randomUUID()}`;
  currentRole = role;
  return {
    accessToken,
    user,
    role,
    roles: heldRoles(def.userId),
    permissions: permissionsFor(role),
    breakGlass: sessionBreakGlass(user.id)
  };
}

export function mockUserFor(request: Request) {
  const bearer = request.headers.get('Authorization')?.replace(/^Bearer /, '');
  if (!currentRole || !accessToken || bearer !== accessToken) return null;
  const def = getRole(currentRole);
  // A deactivated account loses its open session at the next request.
  if (!isAccountActive(def.userId)) return null;
  return [...employees, ...externalPeople].find((employee) => employee.id === def.userId) ?? null;
}

const json = async (request: Request) => (await request.json()) as Record<string, string>;
const mockRefreshRole = () =>
  typeof sessionStorage === 'undefined' ? null : sessionStorage.getItem('hh.mock.refresh');
const fail = (status: number, message: string, fieldErrors?: Record<string, string>) =>
  HttpResponse.json({ message, fieldErrors }, { status });

export const authHandlers: HttpHandler[] = [
  http.post(`${apiConfig.baseUrl}/auth/login`, async ({ request }) => {
    const { email = '', password = '' } = await json(request);
    const role = roles.find((item) => email.toLowerCase() === `${item.id.toLowerCase()}@demo.local`)?.id;
    if (!email.includes('@')) return fail(422, 'Invalid details', { email: 'auth.errors.email' });
    const key = email.toLowerCase();
    if (isLockedOut(failedSignIns.get(key), Date.now())) return fail(429, 'auth.errors.locked');
    if (!role || password !== DEMO_PASSWORD) {
      const state = recordFailedSignIn(failedSignIns.get(key), securitySettings, Date.now());
      failedSignIns.set(key, state);
      return state.lockedUntil ? fail(429, 'auth.errors.locked') : fail(401, 'Invalid email or password');
    }
    failedSignIns.delete(key);
    const def = getRole(role);
    if (!isAccountActive(def.userId)) return fail(403, 'auth.errors.deactivated');
    const step = signInStep(def.userId, role);
    if (step !== 'none') {
      const challengeId = `challenge-${crypto.randomUUID()}`;
      const expiresAt = Date.now() + CHALLENGE_TTL_MS;
      if (step === 'verify') {
        challenges.set(challengeId, { role, kind: 'verify', expiresAt, attempts: 0 });
        return HttpResponse.json({ requiresTwoFactor: true, challengeId });
      }
      // Every account here is a demo account, so it gets the known demo secret (see DEMO_TOTP_SECRET).
      const secret = DEMO_TOTP_SECRET;
      challenges.set(challengeId, { role, kind: 'enrol', secret, expiresAt, attempts: 0 });
      return HttpResponse.json({
        requiresEnrolment: true,
        challengeId,
        secret,
        otpauthUri: otpauthUri(secret, email.toLowerCase())
      });
    }
    return HttpResponse.json(signedIn(role), {
      headers: { 'Set-Cookie': `hh_refresh=${role}; HttpOnly; SameSite=Lax; Path=/` }
    });
  }),
  /**
   * Demo only: "Preview as role" in the user menu switches straight to another role, skipping the password and the
   * second factor, so a tester can try every role in one click. A real backend has no such endpoint.
   */
  http.post(`${apiConfig.baseUrl}/auth/demo/switch`, async ({ request }) => {
    const { role: requested = '' } = await json(request);
    const role = roles.find((item) => item.id === requested)?.id;
    if (!role) return fail(422, 'Unknown role');
    if (!isAccountActive(getRole(role).userId)) return fail(403, 'auth.errors.deactivated');
    return HttpResponse.json(signedIn(role), {
      headers: { 'Set-Cookie': `hh_refresh=${role}; HttpOnly; SameSite=Lax; Path=/` }
    });
  }),
  http.post(`${apiConfig.baseUrl}/auth/2fa/verify`, async ({ request }) => {
    const { challengeId = '', code = '' } = await json(request);
    const challenge = challengeFor(challengeId, 'verify');
    if (challenge instanceof Response) return challenge;
    if (!isDemoCode(code) && !(await verifyUserCode(getRole(challenge.role).userId, code)))
      return fail(401, 'Invalid verification code');
    challenges.delete(challengeId);
    // S-14: an expired password is changed first: a one-time change link instead of a session.
    const userId = getRole(challenge.role).userId;
    if (passwordExpired(userId)) {
      const resetToken = `expired-${crypto.randomUUID()}`;
      changeLinks.set(resetToken, userId);
      auditSensitive(userId, 'security', 'password expired: asked to change it at sign-in', userId);
      return HttpResponse.json({ passwordExpired: true, resetToken });
    }
    return HttpResponse.json(signedIn(challenge.role));
  }),
  http.post(`${apiConfig.baseUrl}/auth/2fa/enrol`, async ({ request }) => {
    const { challengeId = '', code = '' } = await json(request);
    const challenge = challengeFor(challengeId, 'enrol');
    if (challenge instanceof Response) return challenge;
    const userId = getRole(challenge.role).userId;
    let recoveryCodes: string[];
    try {
      // The demo code enrols with the demo secret's current code, as if typed from the app.
      const typed = isDemoCode(code) ? await totp(challenge.secret ?? '') : code;
      recoveryCodes = await enrolTwoFactor(userId, challenge.secret ?? '', typed);
    } catch {
      return fail(401, 'Invalid verification code');
    }
    challenges.delete(challengeId);
    auditSensitive(userId, 'security', 'enrolled in two-factor authentication at sign-in', userId);
    // S-14: the recovery codes are shown once, and an expired password is still changed before the session starts.
    if (passwordExpired(userId)) {
      const resetToken = `expired-${crypto.randomUUID()}`;
      changeLinks.set(resetToken, userId);
      auditSensitive(userId, 'security', 'password expired: asked to change it at sign-in', userId);
      return HttpResponse.json({ passwordExpired: true, resetToken, recoveryCodes });
    }
    return HttpResponse.json({ session: signedIn(challenge.role), recoveryCodes });
  }),
  /**
   * SEC-04: the password again before a sensitive action, plus the authenticator code when the account has one.
   * Wrong passwords count towards the lockout like a failed sign-in.
   */
  http.post(`${apiConfig.baseUrl}/auth/reauth`, async ({ request }) => {
    const user = mockUserFor(request);
    if (!user || !currentRole) return fail(401, 'Not signed in');
    const { password = '', code = '' } = await json(request);
    const key = `${currentRole.toLowerCase()}@demo.local`;
    if (isLockedOut(failedSignIns.get(key), Date.now())) return fail(429, 'auth.errors.locked');
    if (password !== DEMO_PASSWORD) {
      const state = recordFailedSignIn(failedSignIns.get(key), securitySettings, Date.now());
      failedSignIns.set(key, state);
      auditSensitive(user.id, 'security', 'failed re-authentication: wrong password', user.id);
      if (state.lockedUntil) {
        currentRole = null;
        accessToken = null;
        return fail(429, 'auth.errors.locked');
      }
      return fail(422, 'validation.invalid', { password: 'auth.reauth.wrongPassword' });
    }
    if (isEnrolled(user.id)) {
      if (!code.trim()) return fail(422, 'validation.invalid', { code: 'auth.reauth.codeRequired' });
      if (!isDemoCode(code) && !(await verifyUserCode(user.id, code)))
        return fail(422, 'validation.invalid', { code: 'auth.reauth.wrongCode' });
    }
    failedSignIns.delete(key);
    authenticatedAt = Date.now();
    auditSensitive(user.id, 'security', 'confirmed the password for a sensitive action', user.id);
    return HttpResponse.json(null);
  }),
  http.post(`${apiConfig.baseUrl}/auth/logout`, () => {
    currentRole = null;
    accessToken = null;
    authenticatedAt = null;
    sessionStorage.removeItem('hh.mock.refresh');
    return HttpResponse.json(null, { headers: { 'Set-Cookie': 'hh_refresh=; Max-Age=0; HttpOnly; Path=/' } });
  }),
  http.post(`${apiConfig.baseUrl}/auth/refresh`, ({ request }) => {
    const cookieRole = request.headers.get('Cookie')?.match(/(?:^|;\s*)hh_refresh=([^;]+)/)?.[1] as RoleId | undefined;
    const storedRole = mockRefreshRole() as RoleId | null;
    const role = currentRole ?? roles.find((item) => item.id === cookieRole || item.id === storedRole)?.id;
    if (role && !isAccountActive(getRole(role).userId)) return fail(401, 'auth.errors.deactivated');
    return role ? HttpResponse.json(session(role)) : fail(401, 'Session expired');
  }),
  http.get(`${apiConfig.baseUrl}/auth/me`, ({ request }) => {
    const user = mockUserFor(request);
    if (!user || !currentRole) return fail(401, 'Not signed in');
    return HttpResponse.json({
      user,
      role: currentRole,
      roles: heldRoles(user.id),
      permissions: permissionsFor(currentRole),
      breakGlass: sessionBreakGlass(user.id)
    });
  }),
  http.post(`${apiConfig.baseUrl}/auth/forgot-password`, async ({ request }) => {
    const { email = '' } = await json(request);
    return email.includes('@') ? HttpResponse.json(null) : fail(422, 'Invalid email', { email: 'auth.errors.email' });
  }),
  http.post(`${apiConfig.baseUrl}/auth/reset-password`, async ({ request }) => {
    const { token, password = '' } = await json(request);
    if (token !== 'demo-reset' && !changeLinks.has(token))
      return fail(422, 'Invalid token', { token: 'auth.errors.resetToken' });
    // The password policy of Settings › Security.
    const problem = passwordProblems(password, securitySettings)[0];
    if (problem) return fail(422, 'Weak password', { password: problem });
    const owner = changeLinks.get(token);
    if (owner) {
      passwordChangedAt.set(owner, Date.now());
      changeLinks.delete(token);
    }
    return HttpResponse.json(null);
  })
];
