export type * from './types';
import { mockAiProvider } from './mockProvider';
// Components depend only on this interface. Replace this binding with a backend adapter later.
export const aiProvider = mockAiProvider;
