import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { BranchId } from '../types/domain';
import type { DashboardScope } from '../lib/dashboardScope';
import { loadState } from './persist';

export type DateRange = '30d' | 'quarter' | 'ytd' | '12m' | 'lastFy';

interface FiltersState {
  range: DateRange;
  branch: 'all' | BranchId;
  /** DASH-01: the dashboard's own filters (branch, department, project manager, salesperson). */
  scope: DashboardScope;
}

const saved = loadState<FiltersState>('hh.filters');

const filtersSlice = createSlice({
  name: 'filters',
  initialState: {
    range: saved.range ?? '12m',
    /* The branch picker was removed from the top bar, so it stays fixed. */
    branch: 'all',
    scope: saved.scope ?? {}
  } as FiltersState,
  reducers: {
    setRange(state, action: PayloadAction<DateRange>) {
      state.range = action.payload;
    },
    /** Sets or clears one dashboard filter; an empty value clears it. */
    setScope(state, action: PayloadAction<Partial<DashboardScope>>) {
      const next = { ...state.scope, ...action.payload };
      state.scope = Object.fromEntries(Object.entries(next).filter(([, v]) => v)) as DashboardScope;
    },
    clearScope(state) {
      state.scope = {};
    },
    clearUserFilters(state) {
      state.range = '12m';
      state.branch = 'all';
      state.scope = {};
    }
  }
});

export const { setRange, setScope, clearScope, clearUserFilters } = filtersSlice.actions;
export const filtersReducer = filtersSlice.reducer;
