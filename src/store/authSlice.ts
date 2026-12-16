import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { Employee, RoleId } from '../types/domain';
import { NO_ROLE } from '../lib/permissions';
import type { DelegationArea } from '../lib/accessRules';

/** ROL-01, ROL-04: what the person works as instead of their main role. `as` is the X-Acting-As header. */
export interface ActingAs {
  as: string;
  role: RoleId;
  /** Set when acting for someone else: whom, what they delegated and until when. */
  delegation?: { grantorId: string; areas: DelegationArea[]; endsAt: string };
  /** Set when working in a role lent by break-glass access: the grant and when it ends. */
  breakGlass?: { id: string; endsAt: string };
}

export interface AuthState {
  status: 'unknown' | 'authenticated' | 'anonymous';
  user: Employee | null;
  /** The role in use: the main one, or the one acted in. */
  role: RoleId;
  /** The main role, and every role held. */
  mainRole: RoleId;
  roles: RoleId[];
  acting: ActingAs | null;
  permissions: string[];
  sessionExpired: boolean;
}

const initialState: AuthState = {
  status: 'unknown',
  user: null,
  role: NO_ROLE,
  mainRole: NO_ROLE,
  roles: [],
  acting: null,
  permissions: [],
  sessionExpired: false
};

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    sessionAuthenticated(
      state,
      action: PayloadAction<{ user: Employee; role: RoleId; roles?: RoleId[]; permissions: string[] }>
    ) {
      const { user, role, roles = [role], permissions } = action.payload;
      // A renewed session of the same person keeps what they work as, while they still may.
      const acting = state.user?.id === user.id && state.mainRole === role ? state.acting : null;
      const kept = acting && (acting.delegation || acting.breakGlass || roles.includes(acting.role)) ? acting : null;
      Object.assign(state, {
        user,
        role: kept?.role ?? role,
        mainRole: role,
        roles,
        acting: kept,
        permissions,
        status: 'authenticated',
        sessionExpired: false
      });
    },
    actingChanged(state, action: PayloadAction<ActingAs | null>) {
      state.acting = action.payload;
      state.role = action.payload?.role ?? state.mainRole;
    },
    sessionAnonymous(state) {
      Object.assign(state, initialState, { status: 'anonymous' });
    },
    sessionLost(state) {
      Object.assign(state, initialState, { status: 'anonymous', sessionExpired: true });
    },
    dismissSessionExpired(state) {
      state.sessionExpired = false;
    }
  }
});

export const { actingChanged, sessionAuthenticated, sessionAnonymous, sessionLost, dismissSessionExpired } =
  authSlice.actions;
export const authReducer = authSlice.reducer;
