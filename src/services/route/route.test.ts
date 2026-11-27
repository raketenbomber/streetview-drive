import { describe, expect, it } from 'vitest';
import { SpeedProfile } from '../../playback/SpeedController/SpeedProfile';
import { mpsToKmh } from '../../utils/distance';
import { destinationPoint } from '../../utils/geometry';
import type { LatLng } from '../../types/geo';
import { parseGoogleMapsLink } from './mapsLinkImport';
import { classifyRoad } from './roadClassification';
import { buildRouteData } from './routeBuilder';
import { RouteTrack } from './RouteTrack';

function straightThenTurn(): LatLng[] {
  const points: LatLng[] = [{ lat: 51.25, lng: 7.15 }];
  let heading = 90;
  for (let i = 0; i < 100; i++) points.push(destinationPoint(points[points.length - 1]!, heading, 10));
  heading = 180; // 90°-Kurve
  for (let i = 0; i < 100; i++) points.push(destinationPoint(points[points.length - 1]!, heading, 10));
  return points;
}

describe('RouteTrack', () => {
  const track = new RouteTrack(straightThenTurn());

  it('measures the total length', () => {
    expect(track.totalDistance).toBeCloseTo(2000, -1);
  });

  it('interpolates positions and projects them back', () => {
    const point = track.pointAt(1500);
    const projection = track.project(point);
    expect(projection.distance).toBeCloseTo(1500, 0);
    expect(projection.offset).toBeLessThan(0.5);
  });

  it('looks into the curve before reaching it', () => {
    expect(track.headingAt(500, 8, 30)).toBeCloseTo(90, 0);
    const beforeCurve = track.headingAt(990, 8, 30);
    expect(beforeCurve).toBeGreaterThan(95);
    expect(beforeCurve).toBeLessThan(180);
  });
});

describe('SpeedProfile', () => {
  const track = new RouteTrack(straightThenTurn());
  const profile = SpeedProfile.build(
    track,
    [{ startDistance: 0, endDistance: 2000, speedKmh: 100, roadClass: 'rural' }],
    {
      resolution: 10,
      fallbackSpeedKmh: 50,
      accelerationMps2: 1.6,
      decelerationMps2: 2.4,
      lateralAccelerationMps2: 2.4,
      startSpeedKmh: 12,
      endSpeedKmh: 10,
    },
  );

  it('accelerates from the start and stays within the road limit', () => {
    expect(mpsToKmh(profile.speedAt(0))).toBeLessThanOrEqual(12.01);
    expect(mpsToKmh(profile.speedAt(400))).toBeGreaterThan(60);
    for (let d = 0; d <= 2000; d += 25) expect(mpsToKmh(profile.speedAt(d))).toBeLessThanOrEqual(100.01);
  });

  it('brakes before the curve', () => {
    expect(mpsToKmh(profile.speedAt(1000))).toBeLessThan(45);
    expect(profile.speedAt(900)).toBeGreaterThan(profile.speedAt(1000));
  });

  it('accumulates travel time monotonically', () => {
    expect(profile.totalTime).toBeGreaterThan(2000 / (100 / 3.6));
    expect(profile.timeAt(1000)).toBeLessThan(profile.timeAt(1500));
  });
});

describe('route building', () => {
  it('places via waypoints along the track', () => {
    const points = straightThenTurn();
    const route = buildRouteData(
      {
        source: 'routes-api',
        points,
        durationSeconds: 120,
        warnings: [],
        legs: [
          { distanceMeters: 1000, durationSeconds: 60, endLocation: points[100]!, steps: [{ distanceMeters: 1000, durationSeconds: 60 }] },
          { distanceMeters: 1000, durationSeconds: 60, endLocation: null, steps: [{ distanceMeters: 1000, durationSeconds: 60 }] },
        ],
      },
      ['Wuppertal, Deutschland', 'Solingen', 'Düsseldorf'],
    );
    expect(route.title).toBe('Wuppertal → Düsseldorf');
    expect(route.waypoints.map((w) => w.kind)).toEqual(['start', 'via', 'end']);
    expect(route.waypoints[1]!.distance).toBeCloseTo(1000, -1);
    expect(route.speedSegments).toHaveLength(2);
  });

  it('classifies roads by average speed', () => {
    expect(classifyRoad(10000, 300).roadClass).toBe('highway');
    expect(classifyRoad(5000, 300).roadClass).toBe('rural');
    expect(classifyRoad(1000, 150).roadClass).toBe('urban');
    expect(classifyRoad(1000, null).roadClass).toBe('unknown');
  });
});

describe('Google Maps link import', () => {
  it('reads /dir/ path links', () => {
    expect(
      parseGoogleMapsLink('https://www.google.com/maps/dir/Wuppertal/Solingen/D%C3%BCsseldorf/@51.2,7.0,11z/data=!3m1'),
    ).toEqual(['Wuppertal', 'Solingen', 'Düsseldorf']);
  });

  it('reads api=1 links with waypoints', () => {
    expect(
      parseGoogleMapsLink('https://www.google.com/maps/dir/?api=1&origin=Wuppertal&destination=D%C3%BCsseldorf&waypoints=Solingen%7CHilden'),
    ).toEqual(['Wuppertal', 'Solingen', 'Hilden', 'Düsseldorf']);
  });

  it('rejects short links with a helpful message', () => {
    expect(() => parseGoogleMapsLink('https://maps.app.goo.gl/abc')).toThrow(/Kurzlinks/);
  });
});
