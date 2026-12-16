export const apiConfig = {
  baseUrl: import.meta.env.VITE_API_URL ?? '/api',
  useMocks: import.meta.env.VITE_USE_MOCKS === 'true'
};
