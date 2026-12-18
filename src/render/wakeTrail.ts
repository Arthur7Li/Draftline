export const MAX_WAKE_SAMPLES = 128;
export const WAKE_STRIDE = 7;
export const WAKE_SAMPLE_INTERVAL_S = 0.08;
export const MIN_WAKE_SPEED_MS = 0.6;
export const KELVIN_TAN = 0.3535; // tan(19.47 deg) Kelvin wake half-angle
export const MAX_WAKE_SEGMENT_DIST_SQ_M2 = 400; // 20 m max single-interval jump (breaks Fast-Transit streaks)
export const MAX_WAKE_SEGMENT_DT_S = 0.35;

export interface KelvinWakeMetrics {
  lateral_M: number;
  alpha: number;
  washHalfWidth_M: number;
}

/**
 * Pure preallocated ring buffer storing stern wake samples in world meters.
 * Sample layout: [x_M, y_M, dirX, dirY, speed_MS, birthTimeS, halfBeam_M].
 */
export class WakeTrailBuffer {
  readonly data = new Float32Array(MAX_WAKE_SAMPLES * WAKE_STRIDE);
  readonly times = new Float64Array(MAX_WAKE_SAMPLES);
  private head = 0;
  private count = 0;
  private lastSampleTimeS = -Infinity;

  record(
    x_M: number,
    y_M: number,
    dirX: number,
    dirY: number,
    speed_MS: number,
    simTimeS: number,
    halfBeam_M: number,
    maxSamples = MAX_WAKE_SAMPLES,
  ): boolean {
    if (simTimeS < this.lastSampleTimeS) {
      this.clear();
    }
    if (speed_MS <= MIN_WAKE_SPEED_MS) return false;
    if (this.count > 0 && simTimeS - this.lastSampleTimeS < WAKE_SAMPLE_INTERVAL_S) {
      return false;
    }

    const base = this.head * WAKE_STRIDE;
    this.data[base] = x_M;
    this.data[base + 1] = y_M;
    this.data[base + 2] = dirX;
    this.data[base + 3] = dirY;
    this.data[base + 4] = speed_MS;
    this.data[base + 5] = simTimeS;
    this.data[base + 6] = halfBeam_M;
    this.times[this.head] = simTimeS;

    this.head = (this.head + 1) % MAX_WAKE_SAMPLES;
    const cap = Math.max(1, Math.min(MAX_WAKE_SAMPLES, maxSamples));
    if (this.count < cap) this.count += 1;
    else this.count = cap;

    this.lastSampleTimeS = simTimeS;
    return true;
  }

  getSampleCount(maxSamples = MAX_WAKE_SAMPLES): number {
    return Math.min(this.count, Math.max(1, Math.min(MAX_WAKE_SAMPLES, maxSamples)));
  }

  /** Returns ring slot index for sample `ageOrder` (0 = newest, count - 1 = oldest). */
  getSlotIndex(ageOrder: number): number {
    return (this.head - 1 - ageOrder + MAX_WAKE_SAMPLES * 2) % MAX_WAKE_SAMPLES;
  }

  /** Returns Float32Array offset for sample `ageOrder` (0 = newest, count - 1 = oldest). */
  getSlotOffset(ageOrder: number): number {
    return this.getSlotIndex(ageOrder) * WAKE_STRIDE;
  }

  hasLiveSamples(simTimeS: number, maxAgeS: number): boolean {
    if (this.count === 0) return false;
    const newestTimeS = this.times[this.getSlotIndex(0)] ?? -Infinity;
    return simTimeS >= newestTimeS && simTimeS - newestTimeS < maxAgeS;
  }

  clear(): void {
    this.head = 0;
    this.count = 0;
    this.lastSampleTimeS = -Infinity;
  }
}

export function computeKelvinWakePoint(
  speed_MS: number,
  ageS: number,
  maxAgeS: number,
  halfBeam_M: number,
  out: KelvinWakeMetrics,
): KelvinWakeMetrics {
  const clampedAge = Math.max(0, ageS);
  const fade = Math.max(0, 1 - clampedAge / Math.max(0.01, maxAgeS));
  out.lateral_M = halfBeam_M + Math.min(14, clampedAge * Math.max(2.0, speed_MS) * KELVIN_TAN);
  out.alpha = fade * fade;
  out.washHalfWidth_M = halfBeam_M * (0.38 + 0.55 * (1 - fade));
  return out;
}

export function computeForwardSpeed(
  vx_MS: number,
  vy_MS: number,
  cosHeading: number,
  sinHeading: number,
): number {
  return vx_MS * cosHeading + vy_MS * sinHeading;
}

export function isWakeSegmentContinuous(
  xA: number,
  yA: number,
  tA: number,
  xB: number,
  yB: number,
  tB: number,
): boolean {
  const dt = tA - tB;
  if (dt < 0 || dt > MAX_WAKE_SEGMENT_DT_S) return false;
  const dx = xA - xB;
  const dy = yA - yB;
  return dx * dx + dy * dy <= MAX_WAKE_SEGMENT_DIST_SQ_M2;
}
