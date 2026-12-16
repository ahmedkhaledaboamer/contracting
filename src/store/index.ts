import { configureStore } from '@reduxjs/toolkit';
import { useDispatch, useSelector } from 'react-redux';
import { uiReducer } from './uiSlice';
import { authReducer } from './authSlice';
import { filtersReducer } from './filtersSlice';
import { notificationsReducer } from './notificationsSlice';
import { saveState } from './persist';

export const store = configureStore({
  reducer: {
    ui: uiReducer,
    auth: authReducer,
    filters: filtersReducer,
    notifications: notificationsReducer
  }
});

store.subscribe(() => {
  const { ui, filters } = store.getState();
  saveState('hh.ui', {
    theme: ui.theme,
    language: ui.language,
    languageChosen: ui.languageChosen,
    digits: ui.digits,
    sidebarCollapsed: ui.sidebarCollapsed,
    calendarView: ui.calendarView,
    navOpen: ui.navOpen
  });
  saveState('hh.filters', filters);
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;

export const useAppDispatch = useDispatch.withTypes<AppDispatch>();
export const useAppSelector = useSelector.withTypes<RootState>();
