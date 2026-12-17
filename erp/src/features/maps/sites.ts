import { cityById } from '../../config/cities';
import type { Client } from '../../types/domain';
import type { GeoPoint } from './geo';

/** Where a client's site is: its own location, else (approximately) its city centre; null when neither is known. */
export function clientSite(client: Pick<Client, 'location' | 'cityId'> | undefined): {
  point: GeoPoint;
  approximate: boolean;
} | null {
  if (!client) return null;
  if (client.location) return { point: client.location, approximate: false };
  const center = cityById[client.cityId]?.center;
  return center ? { point: center, approximate: true } : null;
}
