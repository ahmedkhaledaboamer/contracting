import { describe, expect, it } from 'vitest';
import { directionsLink, distanceKm, mapLink, parseLocation, planRoute, travel } from './geo';
import { clientSite } from './sites';

const DUBAI_MALL = { lat: 25.1972, lng: 55.2744 };
const MARINA = { lat: 25.0805, lng: 55.1403 };
const ABU_DHABI = { lat: 24.4539, lng: 54.3773 };

describe('maps (INT-04)', () => {
  it('reads coordinates and Google Maps links', () => {
    expect(parseLocation('25.1972, 55.2744')).toEqual(DUBAI_MALL);
    expect(parseLocation('25.1972 55.2744')).toEqual(DUBAI_MALL);
    expect(parseLocation('https://www.google.com/maps/place/The+Dubai+Mall/@25.1972,55.2744,17z')).toEqual(DUBAI_MALL);
    expect(parseLocation('https://maps.google.com/?q=25.0805,55.1403')).toEqual(MARINA);
    expect(parseLocation('Dubai Marina')).toBeNull();
    expect(parseLocation('95, 55')).toBeNull();
    expect(parseLocation('')).toBeNull();
  });

  it('estimates the drive: road factor, town or highway speed, parking', () => {
    expect(distanceKm(DUBAI_MALL, MARINA)).toBeCloseTo(18.6, 0);
    // ~24 road km in town at 40 km/h, plus 5 min to park.
    expect(travel(DUBAI_MALL, MARINA)).toEqual({ km: 24.3, minutes: 42 });
    // Dubai to Abu Dhabi: highway speed.
    const far = travel(DUBAI_MALL, ABU_DHABI);
    expect(far.km).toBeGreaterThan(150);
    expect(far.minutes).toBeLessThan(150);
    expect(travel(MARINA, MARINA)).toEqual({ km: 0, minutes: 0 });
  });

  it('plans the day nearest-first and opens it in the maps app', () => {
    const stops = [
      { id: 'abu', at: ABU_DHABI },
      { id: 'mall', at: DUBAI_MALL },
      { id: 'none', at: null },
      { id: 'marina', at: MARINA }
    ];
    const legs = planRoute(DUBAI_MALL, stops, (s) => s.at);
    expect(legs.map((l) => l.stop.id)).toEqual(['mall', 'marina', 'abu', 'none']);
    expect(legs[0].minutes).toBe(0);
    expect(legs[1]).toMatchObject({ km: 24.3, minutes: 42 });
    expect(legs[3]).toMatchObject({ km: 0, minutes: 0 });

    expect(mapLink(MARINA)).toBe('https://www.google.com/maps/search/?api=1&query=25.0805,55.1403');
    expect(directionsLink([DUBAI_MALL, MARINA])).toBe(
      'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=25.0805,55.1403&waypoints=25.1972%2C55.2744'
    );
    expect(directionsLink([])).toBeNull();
  });

  it('places a client without a location at its city centre, marked approximate', () => {
    expect(clientSite({ cityId: 'dubai', location: MARINA })).toEqual({ point: MARINA, approximate: false });
    expect(clientSite({ cityId: 'abuDhabi' })).toEqual({ point: ABU_DHABI, approximate: true });
    expect(clientSite({ cityId: 'nowhere' })).toBeNull();
  });
});
