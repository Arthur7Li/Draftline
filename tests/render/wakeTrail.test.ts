import { describe, expect, it } from 'vitest';
import {
  computeForwardSpeed,
  computeKelvinWakePoint,
  isWakeSegmentContinuous,
  KELVIN_TAN,
  MAX_WAKE_SAMPLES,
  WAKE_SAMPLE_INTERVAL_S,
  WakeTrailBuffer,
} from '../../src/render/wakeTrail';

describe('wakeTrail: Pure Ring Buffer & Kelvin Wake Geometry', () => {
  it('enforces minimum sample interval and minimum ship speed threshold', () => {
    const buf = new WakeTrailBuffer();
    // Too slow (<= 0.6 m/s)
    expect(buf.record(0, 0, 1, 0, 0.5, 1.0, 2.0)).toBe(false);
    expect(buf.getSampleCount()).toBe(0);

    // First valid sample
    expect(buf.record(0, 0, 1, 0, 10.0, 1.0, 2.0)).toBe(true);
    expect(buf.getSampleCount()).toBe(1);

    // Too soon (< 0.08 s)
    expect(buf.record(1, 0, 1, 0, 10.0, 1.0 + WAKE_SAMPLE_INTERVAL_S * 0.5, 2.0)).toBe(false);
    expect(buf.getSampleCount()).toBe(1);

    // Next sample after interval
    expect(buf.record(2, 0, 1, 0, 10.0, 1.0 + WAKE_SAMPLE_INTERVAL_S + 0.001, 2.0)).toBe(true);
    expect(buf.getSampleCount()).toBe(2);
  });

  it('wraps around cleanly past MAX_WAKE_SAMPLES and respects quality cap', () => {
    const buf = new WakeTrailBuffer();
    for (let i = 0; i < MAX_WAKE_SAMPLES + 25; i += 1) {
      buf.record(i * 2, 0, 1, 0, 12, i * 0.1, 2.0, MAX_WAKE_SAMPLES);
    }
    expect(buf.getSampleCount(MAX_WAKE_SAMPLES)).toBe(MAX_WAKE_SAMPLES);
    expect(buf.getSampleCount(40)).toBe(40);

    const newestOff = buf.getSlotOffset(0);
    const prevOff = buf.getSlotOffset(1);
    expect(buf.data[newestOff]).toBe((MAX_WAKE_SAMPLES + 24) * 2);
    expect(buf.data[prevOff]).toBe((MAX_WAKE_SAMPLES + 23) * 2);
  });

  it('clears on backward time jump and expires cleanly after maxAgeS', () => {
    const buf = new WakeTrailBuffer();
    expect(buf.record(10, 5, 1, 0, 8.0, 5.0, 2.0)).toBe(true);
    expect(buf.hasLiveSamples(10.0, 8.0)).toBe(true);
    expect(buf.hasLiveSamples(13.5, 8.0)).toBe(false);

    // Backward time jump resets buffer before recording
    expect(buf.record(0, 0, 1, 0, 8.0, 0.2, 2.0)).toBe(true);
    expect(buf.getSampleCount()).toBe(1);
    expect(buf.data[buf.getSlotOffset(0)]).toBe(0);
  });

  it('computes Kelvin V-wake lateral expansion, capped max spread, and monotonic fade', () => {
    const out = { lateral_M: 0, alpha: 0, washHalfWidth_M: 0 };
    computeKelvinWakePoint(10, 0, 8, 2.0, out);
    expect(out.lateral_M).toBeCloseTo(2.0, 5);
    expect(out.alpha).toBeCloseTo(1.0, 5);

    computeKelvinWakePoint(10, 2.0, 8, 2.0, out);
    expect(out.lateral_M).toBeCloseTo(2.0 + 2.0 * 10 * KELVIN_TAN, 5);
    const midAlpha = out.alpha;
    expect(midAlpha).toBeLessThan(1.0);
    expect(midAlpha).toBeGreaterThan(0.0);

    // Capped spread at very high speed/age and 0 alpha at maxAgeS
    computeKelvinWakePoint(40, 8.0, 8, 2.0, out);
    expect(out.lateral_M).toBe(16.0);
    expect(out.alpha).toBe(0);
  });

  it('computes signed forward speed accurately for ahead, reverse, and lateral drift', () => {
    // Heading East (cos=1, sin=0)
    expect(computeForwardSpeed(12, 0, 1, 0)).toBeCloseTo(12, 5);
    expect(computeForwardSpeed(-5, 0, 1, 0)).toBeCloseTo(-5, 5);
    expect(computeForwardSpeed(0, 8, 1, 0)).toBeCloseTo(0, 5);

    // Heading 45 deg SE
    const s = Math.SQRT1_2;
    expect(computeForwardSpeed(10 * s, 10 * s, s, s)).toBeCloseTo(10, 5);
    expect(computeForwardSpeed(-10 * s, -10 * s, s, s)).toBeCloseTo(-10, 5);
  });

  it('rejects Fast-Transit teleport jumps, time gaps, and backward timestamps in wake segments', () => {
    // Normal consecutive 0.08 s sample step (~1.2 m apart)
    expect(isWakeSegmentContinuous(1.2, 0.4, 10.08, 0, 0, 10.0)).toBe(true);
    // Exact 20 m step still continuous; > 20 m teleport breaks
    expect(isWakeSegmentContinuous(20, 0, 10.08, 0, 0, 10.0)).toBe(true);
    expect(isWakeSegmentContinuous(25, 0, 10.08, 0, 0, 10.0)).toBe(false);
    expect(isWakeSegmentContinuous(4000, -3000, 10.08, 0, 0, 10.0)).toBe(false);
    // Large time gap (> 0.35 s) or backward timestamp breaks
    expect(isWakeSegmentContinuous(2, 0, 10.5, 0, 0, 10.0)).toBe(false);
    expect(isWakeSegmentContinuous(2, 0, 9.9, 0, 0, 10.0)).toBe(false);
  });

  it('preserves Float64 timestamps for values that round up in Float32 (0.1, 10.1, 300000.1)', () => {
    const buf = new WakeTrailBuffer();
    for (const t of [0.1, 10.1, 300000.1]) {
      expect(buf.record(1, 2, 1, 0, 12, t, 2.0)).toBe(true);
      expect(buf.times[buf.getSlotIndex(0)]).toBe(t);
      expect(buf.hasLiveSamples(t, 8.0)).toBe(true);
    }
  });
});
