import { CELL_SIZE_M } from './constants';
import type { DebrisChunk } from './debris';
import type { Ship } from './ship';
import type { ReadonlyObstacleView } from './worldTypes';

export interface SplashHit {
  readonly shipId: number;
  readonly slotIndex: number;
  readonly damage: number;
}

export interface DebrisSplashHit {
  readonly debrisId: number;
  readonly slotIndex: number;
  readonly damage: number;
}

const SPLASH_DAMAGE_FACTOR = 0.75;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Checks whether segment (a -> b) intersects any circular rock island expanded by marginM. */
export function isSegmentBlockedByObstacle(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  obstacles: readonly ReadonlyObstacleView[],
  marginM: number,
): boolean {
  const abx = bx - ax;
  const aby = by - ay;
  const abLenSq = abx * abx + aby * aby;
  if (abLenSq < 1e-6) return false;
  const minX = Math.min(ax, bx);
  const maxX = Math.max(ax, bx);
  const minY = Math.min(ay, by);
  const maxY = Math.max(ay, by);
  for (let i = 0; i < obstacles.length; i += 1) {
    const obs = obstacles[i];
    if (obs === undefined) continue;
    const r = obs.radius_M + marginM;
    if (obs.x_M + r < minX || obs.x_M - r > maxX || obs.y_M + r < minY || obs.y_M - r > maxY) {
      continue;
    }
    const t = clamp01(((obs.x_M - ax) * abx + (obs.y_M - ay) * aby) / abLenSq);
    const cx = ax + abx * t - obs.x_M;
    const cy = ay + aby * t - obs.y_M;
    if (cx * cx + cy * cy <= r * r) return true;
  }
  return false;
}

/** Populates reusable splash hit buffers across opposing ships and sinking debris chunks. */
export function collectExplosionSplashHits(
  projOwnerShipId: number,
  projFaction: 'player' | 'enemy',
  projDamage: number,
  splashRadius_M: number,
  hx: number,
  hy: number,
  directShipId: number,
  directSlotIdx: number,
  directDebrisId: number,
  directDebrisSlotIdx: number,
  ships: readonly Ship[],
  friendlyFire: boolean,
  chunks: readonly DebrisChunk[] | undefined,
  outShipHits: SplashHit[],
  outDebrisHits: DebrisSplashHit[],
): void {
  outShipHits.length = 0;
  outDebrisHits.length = 0;

  for (let s = 0; s < ships.length; s += 1) {
    const ship = ships[s];
    if (ship === undefined || ship.id === projOwnerShipId) continue;
    if (!friendlyFire && ship.faction === projFaction) continue;
    const pos = ship.body.translation();
    if (Math.hypot(pos.x - hx, pos.y - hy) > splashRadius_M + ship.boundingRadius_M) continue;
    const rot = ship.body.rotation();
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const rx = hx - pos.x;
    const ry = hy - pos.y;
    const hlx = rx * cos + ry * sin;
    const hly = -rx * sin + ry * cos;
    for (let i = 0; i < ship.slots.length; i += 1) {
      if (ship.id === directShipId && i === directSlotIdx) continue;
      const slot = ship.slots[i];
      if (slot === undefined || !slot.alive) continue;
      const halfSpanX = (slot.effW - 1) * CELL_SIZE_M * 0.5;
      const halfSpanY = (slot.effH - 1) * CELL_SIZE_M * 0.5;
      const dx = Math.max(0, Math.abs(hlx - slot.localX_M) - halfSpanX);
      const dy = Math.max(0, Math.abs(hly - slot.localY_M) - halfSpanY);
      const dist = Math.hypot(dx, dy);
      if (dist < splashRadius_M) {
        const resist = slot.def.splashResist;
        outShipHits.push({
          shipId: ship.id,
          slotIndex: i,
          damage: projDamage * (1 - dist / splashRadius_M) * SPLASH_DAMAGE_FACTOR * (1 - resist),
        });
      }
    }
  }

  if (chunks === undefined) return;
  for (let c = 0; c < chunks.length; c += 1) {
    const chunk = chunks[c];
    if (chunk === undefined || chunk.isDisposed()) continue;
    const body = chunk.getBody();
    const pos = body.translation();
    if (Math.hypot(pos.x - hx, pos.y - hy) > splashRadius_M + chunk.boundingRadius_M) continue;
    const rot = body.rotation();
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const rx = hx - pos.x;
    const ry = hy - pos.y;
    const hlx = rx * cos + ry * sin;
    const hly = -rx * sin + ry * cos;
    const slots = chunk.getSlots();
    for (let i = 0; i < slots.length; i += 1) {
      if (chunk.id === directDebrisId && i === directDebrisSlotIdx) continue;
      const slot = slots[i];
      if (slot === undefined || !slot.alive) continue;
      const halfSpanX = (slot.effW - 1) * CELL_SIZE_M * 0.5;
      const halfSpanY = (slot.effH - 1) * CELL_SIZE_M * 0.5;
      const dx = Math.max(0, Math.abs(hlx - slot.localX_M) - halfSpanX);
      const dy = Math.max(0, Math.abs(hly - slot.localY_M) - halfSpanY);
      const dist = Math.hypot(dx, dy);
      if (dist < splashRadius_M) {
        const resist = slot.def.splashResist;
        outDebrisHits.push({
          debrisId: chunk.id,
          slotIndex: i,
          damage: projDamage * (1 - dist / splashRadius_M) * SPLASH_DAMAGE_FACTOR * (1 - resist),
        });
      }
    }
  }
}
