import { queryClient } from '../../lib/queryClient';
import { store } from '../../store';
import { sessionAnonymous, sessionAuthenticated, sessionLost } from '../../store/authSlice';
import { isApiError } from '../../lib/api';
import { authRepository, type AuthSession } from './repository';
import { clearUserUi } from '../../store/uiSlice';
import { clearUserFilters } from '../../store/filtersSlice';
import { clearAllDrafts } from '../../lib/offline/formDraft';

let accessToken: string | null = null;
let restorePromise: Promise<void> | null = null;
let refreshPromise: Promise<boolean> | null = null;

export const getAccessToken = () => accessToken;

function acceptSession(session: AuthSession | Omit<AuthSession, 'accessToken'>) {
  if ('accessToken' in session) accessToken = session.accessToken;
  store.dispatch(sessionAuthenticated(session));
}

export function establishSession(session: AuthSession) {
  acceptSession(session);
}

export function restoreSession(): Promise<void> {
  if (store.getState().auth.status !== 'unknown') return Promise.resolve();
  restorePromise ??= authRepository
    .me(undefined)
    .then(acceptSession)
    .catch((error) => {
      if (!isApiError(error) || error.status !== 401) throw error;
      store.dispatch(sessionAnonymous());
      store.dispatch(clearUserUi());
      store.dispatch(clearUserFilters());
    })
    .finally(() => {
      restorePromise = null;
    });
  return restorePromise;
}

/**
 * Renews the session. Only a refusal from the server signs the person out; when the server was not reached (no
 * network, a 5xx) the session stays and the failed call reports that error.
 */
export function refreshSession(): Promise<boolean> {
  const wasAuthenticated = store.getState().auth.status === 'authenticated';
  refreshPromise ??= authRepository
    .refresh(undefined)
    .then((session) => {
      acceptSession(session);
      return true;
    })
    .catch((error) => {
      if (isApiError(error) && (error.kind === 'network' || error.kind === 'server')) throw error;
      accessToken = null;
      store.dispatch(wasAuthenticated ? sessionLost() : sessionAnonymous());
      return false;
    })
    .finally(() => {
      refreshPromise = null;
    });
  return refreshPromise;
}

export async function redirectToLogin() {
  const path = `${location.pathname}${location.search}${location.hash}`;
  const { router } = await import('../../lib/router');
  await router.navigate({ to: '/login', search: { redirect: path } });
}

export async function performLogout() {
  const userId = store.getState().auth.user?.id;
  try {
    // S-10: the offline outbox is the person's; it does not outlive their session on this device.
    if (userId) await import('../technical/fieldOutbox').then((m) => m.clearOutboxFor(userId)).catch(() => undefined);
    await authRepository.logout(undefined);
  } finally {
    accessToken = null;
    store.dispatch(sessionAnonymous());
    queryClient.clear();
    localStorage.removeItem('hh.filters');
    clearAllDrafts();
    const ui = store.getState().ui;
    localStorage.setItem('hh.ui', JSON.stringify({ theme: ui.theme, language: ui.language, digits: ui.digits }));
  }
}

export function resetSessionForTests() {
  accessToken = null;
  restorePromise = null;
  refreshPromise = null;
}
