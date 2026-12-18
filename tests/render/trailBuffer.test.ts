import { describe, expect, it } from 'vitest';
import {
  computeWindDriftedPos,
  ProjectileTrailBuffer,
  TRAIL_CAPACITY,
} from '../../src/render/fx/trailBuffer';

describe('ProjectileTrailBuffer', () => {
  it('throttles samples closer than minIntervalS and keeps newest-to-oldest order', () => {
    const buf = new ProjectileTrailBuffer();

    expect(buf.record(10, 20, 1.0, 0, 0.05)).toBe(true);
    expect(buf.record(11, 21, 1.02, 0, 0.05)).toBe(false);
    expect(buf.record(14, 24, 1.05, 1, 0.05)).toBe(true);
    expect(buf.getCount()).toBe(2);

    const newestOff = buf.getSlotOffset(0);
    expect(buf.data[newestOff]).toBe(14);
    expect(buf.data[newestOff + 1]).toBe(24);
    expect(buf.data[newestOff + 2]).toBeCloseTo(1.05);
    expect(buf.data[newestOff + 3]).toBe(1);

    const olderOff = buf.getSlotOffset(1);
    expect(buf.data[olderOff]).toBe(10);
    expect(buf.data[olderOff + 1]).toBe(20);
    expect(buf.data[olderOff + 3]).toBe(0);
  });

  it('wraps around TRAIL_CAPACITY while preserving newest samples in order', () => {
    const buf = new ProjectileTrailBuffer();
    const total = TRAIL_CAPACITY + 10;

    for (let i = 0; i < total; i += 1) {
      expect(buf.record(i * 2, i * 3, i * 0.1, i % 2, 0.05)).toBe(true);
    }

    expect(buf.getCount()).toBe(TRAIL_CAPACITY);
    const newestOff = buf.getSlotOffset(0);
    expect(buf.data[newestOff]).toBe((total - 1) * 2);
    expect(buf.data[newestOff + 1]).toBe((total - 1) * 3);

    const oldestRetained = total - TRAIL_CAPACITY;
    const oldestOff = buf.getSlotOffset(TRAIL_CAPACITY - 1);
    expect(buf.data[oldestOff]).toBe(oldestRetained * 2);
    expect(buf.data[oldestOff + 1]).toBe(oldestRetained * 3);
  });

  it('resets stale samples on backward time jump and tracks sample liveness accurately', () => {
    const buf = new ProjectileTrailBuffer();
    expect(buf.hasLiveSamples(0, 1.5)).toBe(false);

    buf.record(5, 6, 4.0, 1, 0.02);
    expect(buf.hasLiveSamples(5.0, 1.5)).toBe(true);
    expect(buf.hasLiveSamples(5.6, 1.5)).toBe(false);
    expect(buf.hasLiveSamples(3.5, 1.5)).toBe(false);

    // Sim time resets backward -> previous ring clears before recording
    expect(buf.record(1, 2, 0.2, 0, 0.02)).toBe(true);
    expect(buf.getCount()).toBe(1);
    const off = buf.getSlotOffset(0);
    expect(buf.data[off]).toBe(1);
    expect(buf.data[off + 1]).toBe(2);
    expect(buf.hasLiveSamples(0.5, 1.5)).toBe(true);
  });
});

describe('computeWindDriftedPos', () => {
  it('advects older samples downstream and clamps negative ages to zero', () => {
    const out = { x_M: 0, y_M: 0 };
    computeWindDriftedPos(100, 50, 2.0, 1.6, 0.6, out);
    expect(out.x_M).toBeCloseTo(103.2);
    expect(out.y_M).toBeCloseTo(51.2);

    computeWindDriftedPos(100, 50, -0.5, 1.6, 0.6, out);
    expect(out.x_M).toBe(100);
    expect(out.y_M).toBe(50);
  });

  it('preserves Float64 timestamps for values that round up in Float32', () => {
    const buf = new ProjectileTrailBuffer();
    for (const t of [0.1, 10.1, 300000.1]) {
      expect(buf.record(5, 6, t, 1, 0.02)).toBe(true);
      expect(buf.times[buf.getSlotIndex(0)]).toBe(t);
      expect(buf.hasLiveSamples(t, 1.5)).toBe(true);
    }
  });
});
