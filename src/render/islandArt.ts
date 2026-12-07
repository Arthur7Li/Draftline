import type { Graphics } from 'pixi.js';
import type { ReadonlyArenaBounds, ReadonlyObstacleView } from '../sim/worldTypes';
import { generateIslandCrags, generateIslandPolygon, scaleIslandPolygon } from './islandGeometry';

const CAISSON_LENGTH_M = 12;
const SHADOW_OFFSET_X_M = 1.4;
const SHADOW_OFFSET_Y_M = 2.0;

const polyShore: number[] = [];
const polySurf: number[] = [];
const polyCliff: number[] = [];
const polyRidge: number[] = [];
const polyShadow: number[] = [];

function drawConcreteSeawalls(g: Graphics, shadowG: Graphics, bounds: ReadonlyArenaBounds): void {
  const hw = bounds.halfWidth_M;
  const hh = bounds.halfHeight_M;
  const t = bounds.wallThickness_M;

  // Shadow apron inside Arena perimeter
  shadowG.rect(-(hw + t) + 1.0, -(hh + t) + 1.2, (hw + t) * 2, t);
  shadowG.rect(-(hw + t) + 1.0, hh + 1.2, (hw + t) * 2, t);
  shadowG.rect(-(hw + t) + 1.0, -hh + 1.2, t, hh * 2);
  shadowG.rect(hw + 1.0, -hh + 1.2, t, hh * 2);
  shadowG.fill({ color: 0x000000, alpha: 0.35 });

  // Base concrete perimeter walls
  g.rect(-(hw + t), -(hh + t), (hw + t) * 2, t);
  g.rect(-(hw + t), hh, (hw + t) * 2, t);
  g.rect(-(hw + t), -hh, t, hh * 2);
  g.rect(hw, -hh, t, hh * 2);
  g.fill({ color: 0x1e293b, alpha: 0.96 });

  // Inner concrete coping ledge
  const cope = Math.min(1.4, t * 0.25);
  g.rect(-hw, -hh, hw * 2, cope);
  g.rect(-hw, hh - cope, hw * 2, cope);
  g.rect(-hw, -hh, cope, hh * 2);
  g.rect(hw - cope, -hh, cope, hh * 2);
  g.fill({ color: 0x334155, alpha: 0.8 });

  // Expansion joints along concrete caisson segments every 12 m
  g.beginPath();
  for (let x = -hw + CAISSON_LENGTH_M; x < hw; x += CAISSON_LENGTH_M) {
    g.moveTo(x, -(hh + t)); g.lineTo(x, -hh);
    g.moveTo(x, hh); g.lineTo(x, hh + t);
  }
  for (let y = -hh + CAISSON_LENGTH_M; y < hh; y += CAISSON_LENGTH_M) {
    g.moveTo(-(hw + t), y); g.lineTo(-hw, y);
    g.moveTo(hw, y); g.lineTo(hw + t, y);
  }
  g.stroke({ width: 0.16, color: 0x0f172a, alpha: 0.9 });

  // Outer structural border, inner harbor quay line & amber warning strip
  g.rect(-(hw + t), -(hh + t), (hw + t) * 2, (hh + t) * 2);
  g.stroke({ width: 0.28, color: 0x475569, alpha: 0.95 });

  g.rect(-hw, -hh, hw * 2, hh * 2);
  g.stroke({ width: 0.32, color: 0x38bdf8, alpha: 0.78 });

  const inset = 1.4;
  g.rect(-(hw - inset), -(hh - inset), (hw - inset) * 2, (hh - inset) * 2);
  g.stroke({ width: 0.12, color: 0xf59e0b, alpha: 0.34 });
}

function tracePoly(g: Graphics, pts: readonly number[]): void {
  if (pts.length < 6) return;
  g.moveTo(pts[0] ?? 0, pts[1] ?? 0);
  for (let i = 2; i + 1 < pts.length; i += 2) {
    g.lineTo(pts[i] ?? 0, pts[i + 1] ?? 0);
  }
  g.closePath();
}

/**
 * Draws organic multi-band islands, surf rings, concrete Arena seawalls, and terrain shadows
 * (rebuilt only on terrainRevision change).
 */
export function drawIslandsAndSeawalls(
  terrainG: Graphics,
  shadowG: Graphics,
  obstacles: readonly ReadonlyObstacleView[],
  arenaBounds: ReadonlyArenaBounds | null,
): void {
  terrainG.clear();
  shadowG.clear();

  if (arenaBounds !== null) {
    drawConcreteSeawalls(terrainG, shadowG, arenaBounds);
  }

  for (let i = 0; i < obstacles.length; i += 1) {
    const obs = obstacles[i];
    if (obs === undefined) continue;

    generateIslandPolygon(obs.x_M, obs.y_M, obs.radius_M, polyShore);
    scaleIslandPolygon(polyShore, obs.x_M, obs.y_M, 1.0, SHADOW_OFFSET_X_M, SHADOW_OFFSET_Y_M, polyShadow);
    tracePoly(shadowG, polyShadow);
    shadowG.fill({ color: 0x000000, alpha: 0.38 });

    // Subtle shoal / surf break halo
    scaleIslandPolygon(polyShore, obs.x_M, obs.y_M, 1.06, 0, 0, polySurf);
    tracePoly(terrainG, polySurf);
    terrainG.fill({ color: 0x38bdf8, alpha: 0.09 });
    terrainG.stroke({ width: 0.18, color: 0xe0f2fe, alpha: 0.18 });

    // Wet sand / coastal rock shelf (exact collider-matched shoreline)
    tracePoly(terrainG, polyShore);
    terrainG.fill({ color: 0x4b5563, alpha: 0.96 });
    terrainG.stroke({ width: 0.24, color: 0x64748b, alpha: 0.95 });

    // Basalt cliff band
    scaleIslandPolygon(polyShore, obs.x_M, obs.y_M, 0.84, -obs.radius_M * 0.02, -obs.radius_M * 0.02, polyCliff);
    tracePoly(terrainG, polyCliff);
    terrainG.fill({ color: 0x273447, alpha: 0.98 });
    terrainG.stroke({ width: 0.18, color: 0x3b4d63, alpha: 0.85 });

    // Elevated coastal scrub / highland cap
    scaleIslandPolygon(polyShore, obs.x_M, obs.y_M, 0.56, -obs.radius_M * 0.05, -obs.radius_M * 0.05, polyRidge);
    tracePoly(terrainG, polyRidge);
    terrainG.fill({ color: 0x223a35, alpha: 0.98 });
    terrainG.stroke({ width: 0.14, color: 0x334e48, alpha: 0.85 });

    // Deterministic interior crag facets
    const crags = generateIslandCrags(obs.x_M, obs.y_M, obs.radius_M);
    for (let c = 0; c < crags.length; c += 1) {
      const tri = crags[c];
      if (tri === undefined) continue;
      terrainG.poly(tri);
      terrainG.fill({ color: c % 2 === 0 ? 0x334155 : 0x1a2824, alpha: 0.72 });
    }
  }
}
