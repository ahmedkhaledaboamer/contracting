import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { AppNotification } from '../types/domain';

const notificationsSlice = createSlice({
  name: 'notifications',
  /** `loaded`: the server feed has arrived at least once (until then the list is not "all caught up"). */
  initialState: { items: [] as AppNotification[], loaded: false },
  reducers: {
    /** Adds notifications loaded from the server, keeping any that arrived during this session. */
    notificationsLoaded(state, action: PayloadAction<AppNotification[]>) {
      const known = new Set(state.items.map((i) => i.id));
      state.items.push(...action.payload.filter((n) => !known.has(n.id)));
      state.loaded = true;
    },
    pushNotification(state, action: PayloadAction<AppNotification>) {
      state.items.unshift(action.payload);
    },
    markRead(state, action: PayloadAction<string>) {
      const n = state.items.find((i) => i.id === action.payload);
      if (n) n.read = true;
    },
    /** An approval was decided: its "needs approval" notices are done, whoever decided. */
    settleApprovals(state, action: PayloadAction<string>) {
      state.items.forEach((i) => {
        if (i.type === 'approval' && i.link === action.payload) i.read = true;
      });
    },
    markAllRead(state) {
      state.items.forEach((i) => {
        i.read = true;
      });
    }
  }
});

export const { notificationsLoaded, pushNotification, markRead, settleApprovals, markAllRead } =
  notificationsSlice.actions;
export const notificationsReducer = notificationsSlice.reducer;
