import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { Lang } from '../types/domain';
import { loadState } from './persist';
import type { QuickFormId } from '../config/quickCreate';

export type ThemePref = 'light' | 'dark' | 'system';
type Digits = 'latn' | 'arab';
type DialogId = 'newLead' | 'newLeave' | null;
export type CalendarView = 'day' | 'week' | 'month' | 'list';

export interface UiState {
  theme: ThemePref;
  language: Lang;
  /** True once the person picks a language themselves; until then the company's default language applies. */
  languageChosen: boolean;
  digits: Digits;
  sidebarCollapsed: boolean;
  mobileNavOpen: boolean;
  commandOpen: boolean;
  dialog: DialogId;
  calendarView: CalendarView;
  /** Campaign pre-selected when a lead is captured from the Campaigns screen. */
  leadCampaignId: string;
  /** Sidebar sections the user has open, by nav group id. A missing id means closed. */
  navOpen: Record<string, boolean>;
  /** A create form asked for from Quick New / the command palette; its page opens it, then clears this. */
  pendingForm: QuickFormId | null;
}

const saved = loadState<UiState>('hh.ui');

/** Saved state from older versions has no navOpen, or may hold something else under that key. */
function savedNavOpen(value: unknown): Record<string, boolean> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([, open]) => typeof open === 'boolean'));
}

const initialState: UiState = {
  theme: saved.theme ?? 'dark',
  language: saved.language ?? 'en',
  // Saved before this flag existed: English was the only default, so a saved Arabic was the person's own choice.
  languageChosen: saved.languageChosen ?? saved.language === 'ar',
  digits: saved.digits ?? 'latn',
  sidebarCollapsed: saved.sidebarCollapsed ?? false,
  mobileNavOpen: false,
  commandOpen: false,
  dialog: null,
  calendarView: ['day', 'week', 'month', 'list'].includes(saved.calendarView ?? '')
    ? (saved.calendarView as CalendarView)
    : 'month',
  leadCampaignId: '',
  navOpen: savedNavOpen(saved.navOpen),
  pendingForm: null
};

const uiSlice = createSlice({
  name: 'ui',
  initialState,
  reducers: {
    setTheme(state, action: PayloadAction<ThemePref>) {
      state.theme = action.payload;
    },
    toggleLanguage(state) {
      state.language = state.language === 'en' ? 'ar' : 'en';
      state.languageChosen = true;
    },
    /** Settings › Company profile › Default language, for someone who has not picked a language yet. */
    applyDefaultLanguage(state, action: PayloadAction<Lang>) {
      if (!state.languageChosen) state.language = action.payload;
    },
    setDigits(state, action: PayloadAction<Digits>) {
      state.digits = action.payload;
    },
    toggleSidebar(state) {
      state.sidebarCollapsed = !state.sidebarCollapsed;
    },
    setMobileNav(state, action: PayloadAction<boolean>) {
      state.mobileNavOpen = action.payload;
    },
    setCommandOpen(state, action: PayloadAction<boolean>) {
      state.commandOpen = action.payload;
    },
    setCalendarView(state, action: PayloadAction<CalendarView>) {
      state.calendarView = action.payload;
    },
    openDialog(state, action: PayloadAction<DialogId>) {
      state.dialog = action.payload;
      state.leadCampaignId = '';
    },
    openLeadDialog(state, action: PayloadAction<string>) {
      state.dialog = 'newLead';
      state.leadCampaignId = action.payload;
    },
    closeDialog(state) {
      state.dialog = null;
    },
    requestForm(state, action: PayloadAction<QuickFormId>) {
      state.pendingForm = action.payload;
    },
    clearPendingForm(state) {
      state.pendingForm = null;
    },
    setNavGroupOpen(state, action: PayloadAction<{ id: string; open: boolean }>) {
      state.navOpen[action.payload.id] = action.payload.open;
    },
    collapseAllNavGroups(state) {
      state.navOpen = {};
    },
    clearUserUi(state) {
      state.sidebarCollapsed = false;
      state.mobileNavOpen = false;
      state.commandOpen = false;
      state.dialog = null;
      state.calendarView = 'month';
      state.leadCampaignId = '';
      state.navOpen = {};
      state.pendingForm = null;
    }
  }
});

export const {
  setTheme,
  toggleLanguage,
  applyDefaultLanguage,
  setDigits,
  toggleSidebar,
  setMobileNav,
  setCommandOpen,
  setCalendarView,
  openDialog,
  openLeadDialog,
  closeDialog,
  requestForm,
  clearPendingForm,
  setNavGroupOpen,
  collapseAllNavGroups,
  clearUserUi
} = uiSlice.actions;
export const uiReducer = uiSlice.reducer;
