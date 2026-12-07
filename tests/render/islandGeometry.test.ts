import { describe, expect, it } from 'vitest';
import {
  generateIslandCrags,
  generateIslandPolygon,
  scaleIslandPolygon,
} from '../../src/render/islandGeometry';

describe('islandGeometry: Pure Organic Coastlines & Collider Bounds', () => {
  it('generates 48 vertices for small islands (< 18 m) and 64 vertices for larger islands', () => {
    const small: number[] = [];
    generateIslandPolygon(120, -45, 12, small);
    expect(small).toHaveLength(96);

    const large: number[] = [];
    generateIslandPolygon(120, -45, 28, large);
    expect(large).toHaveLength(128);
  });

  it('is deterministic for identical coordinates and varies across coordinates', () => {
    const a: number[] = [];
    const b: number[] = [];
    const c: number[] = [];
    generateIslandPolygon(42.5, -18.2, 20, a);
    generateIslandPolygon(42.5, -18.2, 20, b);
    generateIslandPolygon(-84.0, 91.5, 20, c);

    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });

  it('keeps every coastline vertex tightly bounded within [0.935, 1.025] * radius_M', () => {
    const pts: number[] = [];
    for (const r of [10, 17.5, 25, 42]) {
      const cx = r * 3.1;
      const cy = -r * 1.7;
      generateIslandPolygon(cx, cy, r, pts);
      for (let i = 0; i < pts.length; i += 2) {
        const dx = pts[i]! - cx;
        const dy = pts[i + 1]! - cy;
        const ratio = Math.hypot(dx, dy) / r;
        expect(ratio).toBeGreaterThanOrEqual(0.935);
        expect(ratio).toBeLessThanOrEqual(1.025);
      }
    }
  });

  it('scales elevation bands and generates deterministic interior crags inside 0.6 * radius_M', () => {
    const base: number[] = [];
    const scaled: number[] = [];
    generateIslandPolygon(10, 20, 24, base);
    scaleIslandPolygon(base, 10, 20, 0.5, 1, -2, scaled);
    expect(scaled).toHaveLength(base.length);

    const cragsA = generateIslandCrags(10, 20, 24);
    const cragsB = generateIslandCrags(10, 20, 24);
    expect(cragsA).toEqual(cragsB);
    expect(cragsA.length).toBeGreaterThanOrEqual(2);
    for (const tri of cragsA) {
      expect(tri).toHaveLength(6);
      for (let i = 0; i < tri.length; i += 2) {
        expect(Math.hypot(tri[i]! - 10, tri[i + 1]! - 20)).toBeLessThan(24 * 0.6);
      }
    }
  });
});
