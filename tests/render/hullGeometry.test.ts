import { describe, expect, it } from 'vitest';
import { camoTone, computeExposedEdges, computeInteriorEdges, type HullCell, type HullEdge } from '../../src/render/hullGeometry';
import type { BlockRotation } from '../../src/schemas/block';

describe('hullGeometry: Pure Merged-Hull Edge & Camo Math', () => {
  it('computes 6 exposed edges and 1 shared interior edge for a 2x1 square hull', () => {
    const cells: HullCell[] = [
      { gx: 0, gy: 0, shape: 'square', rotation: 0, category: 'core', alive: true },
      { gx: 1, gy: 0, shape: 'square', rotation: 0, category: 'hull', alive: true },
    ];
    const exposed: HullEdge[] = [];
    const interior: HullEdge[] = [];
    computeExposedEdges(cells, exposed);
    computeInteriorEdges(cells, interior);

    expect(exposed).toHaveLength(6);
    expect(interior).toHaveLength(1);
    // Shared East/West face sits at x = 1.0 m (halfway between gx=0 at 0m and gx=1 at 2m)
    expect(interior[0]?.x0).toBe(1);
    expect(interior[0]?.x1).toBe(1);
  });

  it('excludes dead cells from exposed edges', () => {
    const cells: HullCell[] = [
      { gx: 0, gy: 0, shape: 'square', rotation: 0, category: 'core', alive: true },
      { gx: 1, gy: 0, shape: 'square', rotation: 0, category: 'hull', alive: false },
    ];
    const exposed: HullEdge[] = [];
    computeExposedEdges(cells, exposed);
    expect(exposed).toHaveLength(4);
  });

  it('always emits 3 exposed edges including hypotenuse with unit normal for wedges in all 4 rotations', () => {
    for (const rotation of [0, 1, 2, 3] as readonly BlockRotation[]) {
      const cells: HullCell[] = [
        { gx: 0, gy: 0, shape: 'wedge', rotation, category: 'hull', alive: true },
      ];
      const exposed: HullEdge[] = [];
      computeExposedEdges(cells, exposed);
      expect(exposed).toHaveLength(3);
      for (const e of exposed) {
        expect(Math.hypot(e.nx, e.ny)).toBeCloseTo(1, 5);
      }
      // Hypotenuse has diagonal normal (both nx and ny nonzero)
      const hyp = exposed.find((e) => Math.abs(e.nx) > 0.1 && Math.abs(e.ny) > 0.1);
      expect(hyp).toBeDefined();
    }
  });

  it('evaluates deterministic camoTone values in {0, 1, 2} and returns 0 for none', () => {
    for (let gx = -3; gx <= 3; gx += 1) {
      for (let gy = -2; gy <= 2; gy += 1) {
        expect(camoTone(gx, gy, 0, 'none')).toBe(0);
        for (const pattern of ['dazzle', 'splinter', 'digital'] as const) {
          const a = camoTone(gx, gy, 1, pattern);
          const b = camoTone(gx, gy, 1, pattern);
          expect(a).toBe(b);
          expect([0, 1, 2]).toContain(a);
        }
      }
    }
  });
});
