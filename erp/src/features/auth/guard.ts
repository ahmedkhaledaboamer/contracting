import type { AuthState } from '../../store/authSlice';

type AuthStatus = AuthState['status'];

export const loginTargetFor = (status: AuthStatus, href: string) =>
  status === 'authenticated' ? null : { to: '/login' as const, search: { redirect: href } };

export const authenticatedTargetFor = (status: AuthStatus, redirectTo?: string) =>
  status === 'authenticated' ? redirectTo || '/' : null;
