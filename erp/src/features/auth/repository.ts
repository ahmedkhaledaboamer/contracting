import type { Employee, RoleId } from '../../types/domain';
import { apiClient, createRepository, read, write } from '../../lib/api';
import type { BreakGlassGrant } from '../security/breakGlassEngine';

export interface AuthSession {
  accessToken: string;
  user: Employee;
  role: RoleId;
  /** ROL-01: every role the person holds, the main one first. */
  roles?: RoleId[];
  permissions: string[];
  /** Break-glass access in force for the person, if any (roles or operations lent for a few hours). */
  breakGlass?: BreakGlassGrant | null;
}

/** A sensitive role without 2FA gets an enrolment challenge: the secret to add to an authenticator app. */
export interface TwoFactorEnrolmentChallenge {
  requiresEnrolment: true;
  challengeId: string;
  secret: string;
  otpauthUri: string;
}

/** S-14: the password is older than Settings › Security › passwordExpiryDays: change it before signing in. */
export interface PasswordExpired {
  passwordExpired: true;
  resetToken: string;
}

export type AuthLoginResult =
  AuthSession | { requiresTwoFactor: true; challengeId: string } | TwoFactorEnrolmentChallenge;

const authContract = {
  login: write<AuthLoginResult, { email: string; password: string }>('POST', '/auth/login', []),
  /** S-14: an expired password answers with a one-time change link (the reset-password step) instead of a session. */
  verifyTwoFactor: write<AuthSession | PasswordExpired, { challengeId: string; code: string }>(
    'POST',
    '/auth/2fa/verify',
    []
  ),
  enrolTwoFactor: write<
    { session: AuthSession; recoveryCodes: string[] } | (PasswordExpired & { recoveryCodes: string[] }),
    { challengeId: string; code: string }
  >('POST', '/auth/2fa/enrol', []),
  /** Mock API only (VITE_USE_MOCKS): the demo "Preview as role" switch, with no password or 2FA. */
  demoSwitch: write<AuthSession, { role: RoleId }>('POST', '/auth/demo/switch', []),
  logout: write<null, void>('POST', '/auth/logout', []),
  refresh: write<AuthSession, void>('POST', '/auth/refresh', []),
  me: read<Omit<AuthSession, 'accessToken'>>('/auth/me'),
  /** SEC-04: the password again (and the authenticator code when 2FA is on) before a sensitive action. */
  reauthenticate: write<null, { password: string; code?: string }>('POST', '/auth/reauth', []),
  forgotPassword: write<null, { email: string }>('POST', '/auth/forgot-password', []),
  resetPassword: write<null, { token: string; password: string }>('POST', '/auth/reset-password', [])
};

export const authRepository = createRepository(authContract, apiClient);
