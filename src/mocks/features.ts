import type { FeatureId } from '../config/settingsDefaults';
import { featureOn } from '../data/settings';
import { MockHttpError } from './createHandlers';

/** As the backend's `feature:{id}` guard: the call is refused (409 "features.off") while Settings › Features has it off. */
export function requireFeature(id: FeatureId): void {
  if (!featureOn(id)) throw new MockHttpError(409, 'features.off');
}
