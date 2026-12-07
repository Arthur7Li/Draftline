function hashSeed(a: number, b: number, c: number): number {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return h >>> 0;
}

function nextRand01(state: { s: number }): number {
  let x = state.s | 0;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  state.s = x >>> 0;
  return (state.s & 0xffffff) / 0x1000000;
}

/**
 * Generates a deterministic organic coastline polygon tightly bounded to [0.94, 1.02] * radius_M
 * so visual shorelines match Rapier circular rock colliders without phantom hits.
 */
export function generateIslandPolygon(
  x_M: number,
  y_M: number,
  radius_M: number,
  outPts: number[],
): number[] {
  outPts.length = 0;
  const count = radius_M < 18 ? 48 : 64;
  const seed = hashSeed(Math.round(x_M * 10), Math.round(y_M * 10), Math.round(radius_M * 10)) || 1;
  const rng = { s: seed };

  const p2 = nextRand01(rng) * Math.PI * 2;
  const p3 = nextRand01(rng) * Math.PI * 2;
  const p5 = nextRand01(rng) * Math.PI * 2;
  const p7 = nextRand01(rng) * Math.PI * 2;

  for (let k = 0; k < count; k += 1) {
    const a = (k / count) * Math.PI * 2;
    const wave =
      0.022 * Math.sin(2 * a + p2) +
      0.016 * Math.sin(3 * a + p3) +
      0.010 * Math.sin(5 * a + p5) +
      0.005 * Math.sin(7 * a + p7);
    const mult = Math.max(0.94, Math.min(1.02, 0.985 + wave));
    const r = radius_M * mult;
    outPts.push(x_M + Math.cos(a) * r, y_M + Math.sin(a) * r);
  }
  return outPts;
}

/** Scales and translates a flat polygon [x0, y0, ...] around (cx, cy) into outPts. */
export function scaleIslandPolygon(
  srcPts: readonly number[],
  cx: number,
  cy: number,
  scale: number,
  offsetX_M: number,
  offsetY_M: number,
  outPts: number[],
): number[] {
  outPts.length = 0;
  for (let i = 0; i + 1 < srcPts.length; i += 2) {
    const px = srcPts[i] ?? cx;
    const py = srcPts[i + 1] ?? cy;
    outPts.push(cx + (px - cx) * scale + offsetX_M, cy + (py - cy) * scale + offsetY_M);
  }
  return outPts;
}

/**
 * Generates 2-3 deterministic interior crag ridge triangles well inside 0.55 * radius_M.
 */
export function generateIslandCrags(
  x_M: number,
  y_M: number,
  radius_M: number,
): number[][] {
  const seed = hashSeed(Math.round(x_M * 10) + 17, Math.round(y_M * 10) + 31, Math.round(radius_M * 10)) || 1;
  const rng = { s: seed };
  const cragCount = radius_M >= 22 ? 3 : 2;
  const tris: number[][] = [];
  const baseAngle = nextRand01(rng) * Math.PI * 2;

  for (let i = 0; i < cragCount; i += 1) {
    const a = baseAngle + (i / cragCount) * Math.PI * 2 + (nextRand01(rng) - 0.5) * 0.5;
    const dist = radius_M * (0.14 + nextRand01(rng) * 0.14);
    const cx = x_M + Math.cos(a) * dist;
    const cy = y_M + Math.sin(a) * dist;
    const size = radius_M * (0.16 + nextRand01(rng) * 0.08);
    const rot = a + 0.4;
    tris.push([
      cx + Math.cos(rot) * size, cy + Math.sin(rot) * size,
      cx + Math.cos(rot + 2.2) * size * 0.85, cy + Math.sin(rot + 2.2) * size * 0.85,
      cx + Math.cos(rot + 4.1) * size * 0.75, cy + Math.sin(rot + 4.1) * size * 0.75,
    ]);
  }
  return tris;
}
