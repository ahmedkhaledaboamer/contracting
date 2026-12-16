import type { RoleId } from '../../types/domain';
import { base32Encode, matchTotp } from './totp';
import { isSensitiveRole } from './twoFactorPolicy';

/*
 * Two-factor state as the mock API keeps it: who is enrolled, with which secret, and their unused recovery codes.
 * A backend keeps this server-side (secrets encrypted, recovery codes hashed); the screens only call the API.
 */

/**
 * Demo only. The mock API enrols every `@demo.local` account at sign-in with this known Base32 secret, so demos
 * and the browser tests (`e2e/twoFactor.ts`) can compute the current code. A real backend generates a random
 * secret per user (`generateTotpSecret`).
 */
export const DEMO_TOTP_SECRET = 'APEXAORADEMOTWOFACTORSECRETAAAAA';

const STORAGE_KEY = 'hh.mock.2fa.v3';
const RECOVERY_CODE_COUNT = 8;

interface Enrolment {
  secret: string;
  enrolledAt: string;
  /** The last time step accepted, so the same code is never accepted twice. */
  lastStep: number;
}

interface TwoFactorState {
  enrolments: Record<string, Enrolment>;
  recoveryCodes: Record<string, string[]>;
}

const initial = (): TwoFactorState => ({ enrolments: {}, recoveryCodes: {} });
let memory = initial();

function read(): TwoFactorState {
  if (typeof localStorage === 'undefined') return memory;
  const saved = localStorage.getItem(STORAGE_KEY);
  if (!saved) return memory;
  try {
    return JSON.parse(saved) as TwoFactorState;
  } catch {
    return memory;
  }
}

function write(state: TwoFactorState) {
  memory = state;
  if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export const isEnrolled = (userId: string) => Boolean(read().enrolments[userId]);
export const enrolledAt = (userId: string) => read().enrolments[userId]?.enrolledAt;
export const recoveryCodesLeft = (userId: string) => read().recoveryCodes[userId]?.length ?? 0;

/**
 * What sign-in needs from this user after the password: nothing, the code of an existing enrolment, or a forced
 * enrolment (a sensitive role that has not set up 2FA yet cannot reach the app).
 */
export function signInStep(userId: string, role: RoleId): 'none' | 'verify' | 'enrol' {
  if (isEnrolled(userId)) return 'verify';
  return isSensitiveRole(role) ? 'enrol' : 'none';
}

/** Recovery codes: eight random one-time codes, shown once. */
function newRecoveryCodes(): string[] {
  return Array.from({ length: RECOVERY_CODE_COUNT }, () => {
    const code = base32Encode(crypto.getRandomValues(new Uint8Array(5)));
    return `${code.slice(0, 4)}-${code.slice(4, 8)}`;
  });
}

const normalizeRecovery = (code: string) => code.trim().toUpperCase().replace(/\s/g, '');

/** Accepts a TOTP code for the user's secret (each step once), or one unused recovery code. */
export async function verifyUserCode(userId: string, code: string, atMs = Date.now()): Promise<boolean> {
  const state = read();
  const enrolment = state.enrolments[userId];
  if (!enrolment) return false;
  const step = await matchTotp(enrolment.secret, code, atMs, enrolment.lastStep);
  if (step !== null) {
    write({ ...state, enrolments: { ...state.enrolments, [userId]: { ...enrolment, lastStep: step } } });
    return true;
  }
  const codes = state.recoveryCodes[userId] ?? [];
  const recovery = normalizeRecovery(code);
  if (!codes.includes(recovery)) return false;
  write({ ...state, recoveryCodes: { ...state.recoveryCodes, [userId]: codes.filter((item) => item !== recovery) } });
  return true;
}

/** Turns 2FA on once the user proves the authenticator works. Returns the recovery codes, shown once. */
export async function enrolTwoFactor(userId: string, secret: string, code: string, atMs = Date.now()) {
  const step = await matchTotp(secret, code, atMs);
  if (step === null) throw new Error('security.2fa.invalid');
  const state = read();
  const recoveryCodes = newRecoveryCodes();
  write({
    enrolments: { ...state.enrolments, [userId]: { secret, enrolledAt: new Date(atMs).toISOString(), lastStep: step } },
    recoveryCodes: { ...state.recoveryCodes, [userId]: recoveryCodes }
  });
  return recoveryCodes;
}

/** The user turns 2FA off (with a valid code). Sensitive roles cannot. */
export async function disableTwoFactor(userId: string, role: RoleId, code: string, atMs = Date.now()) {
  if (isSensitiveRole(role)) throw new Error('security.2fa.mandatory');
  if (!(await verifyUserCode(userId, code, atMs))) throw new Error('security.2fa.invalid');
  resetTwoFactor(userId);
}

/** Removes the enrolment and recovery codes (lost phone). A sensitive role must enrol again at the next sign-in. */
export function resetTwoFactor(userId: string) {
  const state = read();
  const enrolments = { ...state.enrolments };
  const recoveryCodes = { ...state.recoveryCodes };
  delete enrolments[userId];
  delete recoveryCodes[userId];
  write({ enrolments, recoveryCodes });
}

export function resetTwoFactorForTests() {
  memory = initial();
  if (typeof localStorage !== 'undefined') localStorage.removeItem(STORAGE_KEY);
}
