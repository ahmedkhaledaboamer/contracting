import { apiClient } from './index';
import { getAccessToken, refreshSession } from '../../features/auth/session';
import { requestReauth } from '../../features/auth/reauth';
import { store } from '../../store';
import { mayCall } from '../accessPolicy';
import { configureDelegatedAreas } from '../accessRules';
import { actingChanged } from '../../store/authSlice';

/** Connects the API client to the session and the router. */
export function setupApi(): void {
  configureDelegatedAreas(() => store.getState().auth.acting?.delegation?.areas ?? null);
  apiClient.configure({
    getToken: getAccessToken,
    getActingAs: () => {
      const { acting } = store.getState().auth;
      // A delegation or break-glass grant that ended: back to the person's own role.
      const endsAt = acting?.delegation?.endsAt ?? acting?.breakGlass?.endsAt;
      if (endsAt && Date.parse(endsAt) <= Date.now()) {
        store.dispatch(actingChanged(null));
        return null;
      }
      return acting?.as ?? null;
    },
    onUnauthorized: async () => {
      const refreshed = await refreshSession();
      return refreshed;
    },
    onForbidden: () => void import('../router').then(({ router }) => router.navigate({ to: '/forbidden' })),
    onReauthRequired: requestReauth,
    mayRead: (domain, operation) => mayCall(store.getState().auth.role, domain, operation, true)
  });
}
