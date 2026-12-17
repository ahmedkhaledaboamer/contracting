import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      refetchOnWindowFocus: false,
      retry: 1
    }
  }
});

declare global {
  interface Window {
    __TANSTACK_QUERY_CLIENT__?: QueryClient;
  }
}

// The hook TanStack's devtools look for. Browser tests use it to wait for real app state, so the e2e build has it too.
if (import.meta.env.DEV || import.meta.env.MODE === 'test' || import.meta.env.MODE === 'e2e') {
  window.__TANSTACK_QUERY_CLIENT__ = queryClient;
}
