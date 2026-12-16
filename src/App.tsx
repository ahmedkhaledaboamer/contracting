import { useEffect } from 'react';
import { Provider } from 'react-redux';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import './lib/i18n';
import { store } from './store';
import { queryClient } from './lib/queryClient';
import { router } from './lib/router';
import { PreferencesSync } from './components/layout/PreferencesSync';
import { AppToaster } from './components/layout/AppToaster';
import { SessionExpiredDialog } from './features/auth/components/SessionExpiredDialog';
import { ReauthDialog } from './features/auth/components/ReauthDialog';
import { insightsRepository } from './features/insights/repository';
import { onExport } from './lib/exportTable';

function AppReady() {
  useEffect(() => {
    document.documentElement.dataset.appReady = 'true';
    // SEC-05: every export is logged on the server; a failed log never blocks the file.
    onExport((e) => void insightsRepository.logExport(e).catch(() => undefined));
    return () => onExport(null);
  }, []);

  return null;
}

export function App() {
  return (
    <Provider store={store}>
      <QueryClientProvider client={queryClient}>
        <AppReady />
        <PreferencesSync />
        <RouterProvider router={router} />
        <AppToaster />
        <SessionExpiredDialog />
        <ReauthDialog />
      </QueryClientProvider>
    </Provider>
  );
}
