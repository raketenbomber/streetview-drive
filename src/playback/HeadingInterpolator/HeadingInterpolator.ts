import { clamp, normalizeAngle, shortestAngleDelta } from '../../utils/interpolation';

export interface HeadingInterpolatorOptions {
  /** Eigenfrequenz der kritisch gedämpften Feder (rad/s). Höher = schneller. */
  omega: number;
  /** Maximale Drehgeschwindigkeit in Grad/s – verhindert hektische Schwenks. */
  maxRate: number;
}

const MAX_SUBSTEP_SECONDS = 1 / 120;

/**
 * Weiche Winkelinterpolation über eine kritisch gedämpfte Feder.
 * Statt 80° → 110° zu springen, entsteht eine kontinuierliche Drehung ohne Überschwingen,
 * die sanft beschleunigt und abbremst.
 */
export class HeadingInterpolator {
  private value: number;
  private velocity = 0;

  constructor(
    initial: number,
    private options: HeadingInterpolatorOptions,
  ) {
    this.value = normalizeAngle(initial);
  }

  get current(): number {
    return this.value;
  }

  get angularVelocity(): number {
    return this.velocity;
  }

  setOptions(options: Partial<HeadingInterpolatorOptions>): void {
    this.options = { ...this.options, ...options };
  }

  snap(heading: number): void {
    this.value = normalizeAngle(heading);
    this.velocity = 0;
  }

  update(target: number, dt: number): number {
    let remaining = Math.max(0, dt);
    const { omega, maxRate } = this.options;
    while (remaining > 0) {
      const step = Math.min(remaining, MAX_SUBSTEP_SECONDS);
      const delta = shortestAngleDelta(this.value, target);
      const acceleration = omega * omega * delta - 2 * omega * this.velocity;
      this.velocity = clamp(this.velocity + acceleration * step, -maxRate, maxRate);
      this.value = normalizeAngle(this.value + this.velocity * step);
      remaining -= step;
    }
    return this.value;
  }

  isSettled(target: number, toleranceDeg = 0.05): boolean {
    return Math.abs(shortestAngleDelta(this.value, target)) < toleranceDeg && Math.abs(this.velocity) < 0.05;
  }
}
