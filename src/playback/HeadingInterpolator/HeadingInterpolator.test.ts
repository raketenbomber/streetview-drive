import { describe, expect, it } from 'vitest';
import { HeadingInterpolator } from './HeadingInterpolator';

describe('HeadingInterpolator', () => {
  it('turns smoothly from 80° to 110° without jumping or overshooting', () => {
    const interpolator = new HeadingInterpolator(80, { omega: 2.4, maxRate: 70 });
    const samples: number[] = [];
    for (let frame = 0; frame < 240; frame++) samples.push(interpolator.update(110, 1 / 60));

    for (let i = 1; i < samples.length; i++) {
      const step = samples[i]! - samples[i - 1]!;
      expect(step).toBeGreaterThanOrEqual(-1e-9);
      expect(step).toBeLessThan(70 / 60 + 1e-6);
    }
    expect(Math.max(...samples)).toBeLessThanOrEqual(110 + 1e-6);
    expect(samples[samples.length - 1]).toBeCloseTo(110, 1);
    // Nach einer Sekunde ist die Drehung deutlich fortgeschritten, aber nicht sprunghaft abgeschlossen
    expect(samples[59]).toBeGreaterThan(90);
    expect(samples[5]).toBeLessThan(85);
  });

  it('wraps around north the short way', () => {
    const interpolator = new HeadingInterpolator(350, { omega: 3, maxRate: 90 });
    for (let frame = 0; frame < 300; frame++) interpolator.update(20, 1 / 60);
    expect(interpolator.current).toBeCloseTo(20, 1);
  });
});
