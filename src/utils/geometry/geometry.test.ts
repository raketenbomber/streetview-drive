import { describe, expect, it } from 'vitest';
import { haversineDistance } from '../distance';
import { normalizeAngle, shortestAngleDelta } from '../interpolation';
import { averageBearing, decodePolyline, destinationPoint, initialBearing, parseLatLng } from './index';

describe('geometry', () => {
  it('decodes the reference polyline from the Google documentation', () => {
    const points = decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
    expect(points).toHaveLength(3);
    expect(points[0]).toEqual({ lat: 38.5, lng: -120.2 });
    expect(points[1]).toEqual({ lat: 40.7, lng: -120.95 });
    expect(points[2]).toEqual({ lat: 43.252, lng: -126.453 });
  });

  it('computes distances and bearings consistently', () => {
    const start = { lat: 51.2562, lng: 7.1508 };
    const target = destinationPoint(start, 90, 1000);
    expect(haversineDistance(start, target)).toBeCloseTo(1000, 0);
    expect(initialBearing(start, target)).toBeCloseTo(90, 0);
  });

  it('averages bearings across north correctly', () => {
    expect(averageBearing([350, 10])).toBeCloseTo(0, 5);
  });

  it('parses coordinate input', () => {
    expect(parseLatLng('51.25, 7.15')).toEqual({ lat: 51.25, lng: 7.15 });
    expect(parseLatLng('Wuppertal')).toBeNull();
    expect(parseLatLng('95, 7')).toBeNull();
  });
});

describe('angles', () => {
  it('takes the shortest way around', () => {
    expect(shortestAngleDelta(350, 10)).toBe(20);
    expect(shortestAngleDelta(10, 350)).toBe(-20);
    expect(normalizeAngle(-30)).toBe(330);
  });
});
