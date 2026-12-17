/**
 * INT-04: site locations, technician routing and travel time. A site is a point (latitude, longitude) taken from a
 * map: the coordinates or a Google Maps link pasted into the client's record. Distances are straight-line
 * (haversine) times a road factor, and travel time comes from an average speed — an estimate that needs no map
 * service; the route itself opens in the phone's maps app, which gives the live traffic.
 */
export interface GeoPoint {
  lat: number;
  lng: number;
}

/** Roads are longer than the straight line: ~1.3× in the UAE's grid of highways and service roads. */
export const ROAD_FACTOR = 1.3;
/** Average speed in town, on longer (intercity) legs, and the minutes to park and walk to the site. */
export const SPEED_KMH = { town: 40, highway: 90 } as const;
const HIGHWAY_FROM_KM = 30;
export const PARKING_MIN = 5;

const valid = (p: GeoPoint) =>
  Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180;
const round6 = (v: number) => Math.round(v * 1e6) / 1e6;

/**
 * Reads a location typed or pasted by the user: "25.2048, 55.2708", or a Google Maps link
 * (…/@25.2048,55.2708,15z, …?q=25.2048,55.2708, …/place/…/@…). Null when it holds no valid point.
 */
export function parseLocation(text: string | undefined): GeoPoint | null {
  const value = (text ?? '').trim();
  if (!value) return null;
  const patterns = [
    /@(-?\d{1,3}(?:\.\d+)?),\s*(-?\d{1,3}(?:\.\d+)?)/,
    /[?&](?:q|query|ll|destination)=(-?\d{1,3}(?:\.\d+)?)(?:,|%2C)\s*(-?\d{1,3}(?:\.\d+)?)/i,
    /^(-?\d{1,3}(?:\.\d+)?)\s*[,\s]\s*(-?\d{1,3}(?:\.\d+)?)$/
  ];
  for (const pattern of patterns) {
    const m = value.match(pattern);
    if (m) {
      const point = { lat: round6(Number(m[1])), lng: round6(Number(m[2])) };
      return valid(point) ? point : null;
    }
  }
  return null;
}

export const formatLocation = (p: GeoPoint) => `${p.lat}, ${p.lng}`;

/** Straight-line distance in km. */
export function distanceKm(a: GeoPoint, b: GeoPoint): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The estimated drive between two points: road km and minutes (parking included; zero for the same place). */
export function travel(a: GeoPoint, b: GeoPoint): { km: number; minutes: number } {
  const km = distanceKm(a, b) * ROAD_FACTOR;
  if (km < 0.05) return { km: 0, minutes: 0 };
  const speed = km >= HIGHWAY_FROM_KM ? SPEED_KMH.highway : SPEED_KMH.town;
  return { km: Math.round(km * 10) / 10, minutes: Math.round((km / speed) * 60 + PARKING_MIN) };
}

export interface RouteLeg<T> {
  stop: T;
  km: number;
  minutes: number;
}

/**
 * The day's route: from the start, always on to the nearest stop not yet visited (nearest neighbour). Good enough for
 * a technician's handful of sites; stops without a location go last, unordered, with no travel time.
 */
export function planRoute<T>(start: GeoPoint | null, stops: T[], at: (stop: T) => GeoPoint | null): RouteLeg<T>[] {
  const located = stops.filter((s) => at(s));
  const rest = stops.filter((s) => !at(s));
  const legs: RouteLeg<T>[] = [];
  let here = start;
  const left = [...located];
  while (left.length) {
    let best = 0;
    if (here) {
      let bestKm = Infinity;
      left.forEach((s, i) => {
        const km = distanceKm(here as GeoPoint, at(s) as GeoPoint);
        if (km < bestKm) [bestKm, best] = [km, i];
      });
    }
    const [stop] = left.splice(best, 1);
    const point = at(stop) as GeoPoint;
    legs.push({ stop, ...(here ? travel(here, point) : { km: 0, minutes: 0 }) });
    here = point;
  }
  return [...legs, ...rest.map((stop) => ({ stop, km: 0, minutes: 0 }))];
}

/** Opens the point in the maps app (Google Maps on the web, the app on a phone). */
export const mapLink = (p: GeoPoint) => `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`;

/** Turn-by-turn directions through the stops, in order, from where the phone is (or `origin`). */
export function directionsLink(points: GeoPoint[], origin?: GeoPoint | null): string | null {
  if (!points.length) return null;
  const at = (p: GeoPoint) => `${p.lat},${p.lng}`;
  const destination = points[points.length - 1];
  const waypoints = points.slice(0, -1).map(at).join('|');
  return (
    `https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=${at(destination)}` +
    (origin ? `&origin=${at(origin)}` : '') +
    (waypoints ? `&waypoints=${encodeURIComponent(waypoints)}` : '')
  );
}
