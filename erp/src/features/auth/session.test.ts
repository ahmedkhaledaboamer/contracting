import { beforeEach, describe, expect, it, vi } from 'vitest';
import { queryClient } from '../../lib/queryClient';
import { store } from '../../store';
import { sessionAuthenticated } from '../../store/authSlice';
import { employeeById } from '../../data/employees';
import { authRepository } from './repository';
import { authenticatedTargetFor, loginTargetFor } from './guard';
import { performLogout, refreshSession, resetSessionForTests } from './session';
import { ApiError, type ApiErrorKind } from '../../lib/api/errors';

describe('auth routing', () => {
  it('protects shell routes and preserves the full target', () => {
    expect(loginTargetFor('anonymous', '/projects?tab=cost#row')).toEqual({
      to: '/login',
      search: { redirect: '/projects?tab=cost#row' }
    });
    expect(loginTargetFor('authenticated', '/projects')).toBeNull();
  });

  it('redirects an authenticated user away from login', () => {
    expect(authenticatedTargetFor('authenticated', '/calendar')).toBe('/calendar');
    expect(authenticatedTargetFor('anonymous', '/calendar')).toBeNull();
  });
});

describe('renewing the session', () => {
  const fail = (kind: ApiErrorKind, status: number) =>
    vi.spyOn(authRepository, 'refresh').mockRejectedValue(new ApiError({ kind, status, message: 'x', requestId: 'r' }));
  beforeEach(() => {
    resetSessionForTests();
    store.dispatch(sessionAuthenticated({ user: employeeById['emp-1'], role: 'ceo', permissions: ['*'] }));
  });

  it('keeps the person signed in when the server was not reached', async () => {
    fail('network', 0);
    await expect(refreshSession()).rejects.toMatchObject({ kind: 'network' });
    fail('server', 503);
    await expect(refreshSession()).rejects.toMatchObject({ status: 503 });
    expect(store.getState().auth.status).toBe('authenticated');
  });

  it('signs out when the server refuses', async () => {
    fail('unauthorized', 401);
    await expect(refreshSession()).resolves.toBe(false);
    expect(store.getState().auth.status).not.toBe('authenticated');
  });
});

describe('logout cleanup', () => {
  beforeEach(() => {
    resetSessionForTests();
    localStorage.clear();
    queryClient.clear();
  });

  it('clears auth, query data and user-specific persisted state', async () => {
    vi.spyOn(authRepository, 'logout').mockResolvedValue(null);
    store.dispatch(sessionAuthenticated({ user: employeeById['emp-1'], role: 'ceo', permissions: ['*'] }));
    queryClient.setQueryData(['private'], { secret: true });
    localStorage.setItem('hh.filters', '{}');
    localStorage.setItem(
      'hh.ui',
      JSON.stringify({ theme: 'dark', language: 'en', digits: 'latn', navOpen: { sales: true } })
    );

    await performLogout();

    expect(store.getState().auth.status).toBe('anonymous');
    expect(queryClient.getQueryData(['private'])).toBeUndefined();
    expect(localStorage.getItem('hh.filters')).toBeNull();
    expect(localStorage.getItem('hh.ui')).not.toContain('navOpen');
  });
});
