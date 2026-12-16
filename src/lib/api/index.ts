import { createApiClient } from './client';
import { apiConfig } from './config';

export const apiClient = createApiClient(apiConfig.baseUrl);

export { isApiError } from './errors';
export { createRepository, read, write, type MockImplementation } from './contract';
