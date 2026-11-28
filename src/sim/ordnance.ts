import type { ProjectileStyle } from '../schemas/block';
import type { DebrisChunk } from './debris';
import type { Ship } from './ship';
import type { FactionId } from './shipTypes';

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

const SPLASH_BROAD_MARGIN_M = 24;
const SPLASH_DAMAGE_FACTOR = 0.75;

export interface InternalProjectile {
  id: number;
  ownerShipId: number;
  faction: FactionId;
  x_M: number;
  y_M: number;
  vx_MS: number;
  vy_MS: number;
  ageS: number;
  lifetimeS: number;
  damage: number;
  splashRadius_M: number;
  impulseKNS: number;
  color: number;
  style: ProjectileStyle;
  homingTurnRateRadS: number;
  pointDefense: boolean;
  interceptable: boolean;
  projectileHp: number;
}

const INTERCEPT_RADIUS_SQ = 1.75 * 1.75;

export function wrapAngleSigned(rad: number): number {
  let a = (rad + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Steers homing missiles and torpedoes smoothly toward the nearest opposing ship's world CoM
 * after a brief launch-clear delay so VLS salvos fan out crisply before curving onto target.
 */
export function steerHomingProjectile(
  proj: InternalProjectile,
  dt: number,
  ships: readonly Ship[],
): void {
  if (proj.homingTurnRateRadS <= 0 || proj.ageS < 0.12) return;

  let bestDistSq = Infinity;
  let tx = 0;
  let ty = 0;
  let found = false;

  for (let i = 0; i < ships.length; i += 1) {
    const s = ships[i];
    if (s === undefined || s.faction === proj.faction) continue;
    const com = s.body.worldCom();
    const dx = com.x - proj.x_M;
    const dy = com.y - proj.y_M;
    const dSq = dx * dx + dy * dy;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      tx = com.x;
      ty = com.y;
      found = true;
    }
  }
  if (!found) return;

  const speed = Math.hypot(proj.vx_MS, proj.vy_MS);
  if (speed < 1e-3) return;
  const curAngle = Math.atan2(proj.vy_MS, proj.vx_MS);
  const desiredAngle = Math.atan2(ty - proj.y_M, tx - proj.x_M);
  const err = wrapAngleSigned(desiredAngle - curAngle);
  const maxStep = proj.homingTurnRateRadS * dt;
  const nextAngle = curAngle + clamp(err, -maxStep, maxStep);
  proj.vx_MS = Math.cos(nextAngle) * speed;
  proj.vy_MS = Math.sin(nextAngle) * speed;
}

const ciwsAimOut = { aimX: 0, aimY: 0 };

/** Finds nearest inbound enemy interceptable missile/torpedo within CIWS engagement envelope. */
export function findNearestThreatOrdnance(
  wx: number,
  wy: number,
  shipFaction: FactionId,
  maxRangeM: number,
  muzzleSpeedMS: number,
  projectiles: readonly InternalProjectile[],
): { readonly aimX: number; readonly aimY: number } | null {
  let bestDistSq = maxRangeM * maxRangeM;
  let target: InternalProjectile | null = null;

  for (let i = 0; i < projectiles.length; i += 1) {
    const p = projectiles[i];
    if (p === undefined || !p.interceptable || p.projectileHp <= 0 || p.faction === shipFaction) {
      continue;
    }
    const dx = p.x_M - wx;
    const dy = p.y_M - wy;
    const dSq = dx * dx + dy * dy;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      target = p;
    }
  }

  if (target === null) return null;
  const dist = Math.sqrt(bestDistSq);
  const tLead = Math.min(0.45, dist / Math.max(muzzleSpeedMS, 1));
  ciwsAimOut.aimX = target.x_M + target.vx_MS * tLead;
  ciwsAimOut.aimY = target.y_M + target.vy_MS * tLead;
  return ciwsAimOut;
}

const interceptHitOut = { hx: 0, hy: 0 };

/**
 * Checks whether a point-defense tracer segment hits an inbound interceptable missile/torpedo.
 * Decrements target.projectileHp without mutating array order; ProjectileManager sweeps <= 0 HP.
 */
export function tryInterceptOrdnance(
  pdProj: InternalProjectile,
  stepX: number,
  stepY: number,
  projectiles: readonly InternalProjectile[],
  friendlyFire: boolean,
): { readonly hx: number; readonly hy: number } | null {
  const segLenSq = stepX * stepX + stepY * stepY;
  if (segLenSq < 1e-8) return null;

  for (let i = 0; i < projectiles.length; i += 1) {
    const target = projectiles[i];
    if (
      target === undefined ||
      target === pdProj ||
      !target.interceptable ||
      target.projectileHp <= 0
    ) {
      continue;
    }
    if (!friendlyFire && target.faction === pdProj.faction) continue;

    const dx = target.x_M - pdProj.x_M;
    const dy = target.y_M - pdProj.y_M;
    const t = clamp((dx * stepX + dy * stepY) / segLenSq, 0, 1);
    const cx = pdProj.x_M + stepX * t - target.x_M;
    const cy = pdProj.y_M + stepY * t - target.y_M;
    if (cx * cx + cy * cy <= INTERCEPT_RADIUS_SQ) {
      target.projectileHp -= pdProj.damage;
      interceptHitOut.hx = target.x_M;
      interceptHitOut.hy = target.y_M;
      return interceptHitOut;
    }
  }

  return null;
}

/** Populates reusable splash hit buffers across opposing ships and sinking debris chunks. */
export function collectExplosionSplashHits(
  proj: InternalProjectile,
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
  const broadLimit = proj.splashRadius_M + SPLASH_BROAD_MARGIN_M;

  for (let s = 0; s < ships.length; s += 1) {
    const ship = ships[s];
    if (ship === undefined || ship.id === proj.ownerShipId) continue;
    if (!friendlyFire && ship.faction === proj.faction) continue;
    const pos = ship.body.translation();
    if (Math.hypot(pos.x - hx, pos.y - hy) > broadLimit) continue;
    const rot = ship.body.rotation();
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    for (let i = 0; i < ship.slots.length; i += 1) {
      if (ship.id === directShipId && i === directSlotIdx) continue;
      const slot = ship.slots[i];
      if (slot === undefined || !slot.alive) continue;
      const sx = pos.x + slot.localX_M * cos - slot.localY_M * sin;
      const sy = pos.y + slot.localX_M * sin + slot.localY_M * cos;
      const dist = Math.hypot(sx - hx, sy - hy);
      if (dist < proj.splashRadius_M) {
        outShipHits.push({
          shipId: ship.id,
          slotIndex: i,
          damage: proj.damage * (1 - dist / proj.splashRadius_M) * SPLASH_DAMAGE_FACTOR,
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
    if (Math.hypot(pos.x - hx, pos.y - hy) > broadLimit) continue;
    const rot = body.rotation();
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const slots = chunk.getSlots();
    for (let i = 0; i < slots.length; i += 1) {
      if (chunk.id === directDebrisId && i === directDebrisSlotIdx) continue;
      const slot = slots[i];
      if (slot === undefined || !slot.alive) continue;
      const sx = pos.x + slot.localX_M * cos - slot.localY_M * sin;
      const sy = pos.y + slot.localX_M * sin + slot.localY_M * cos;
      const dist = Math.hypot(sx - hx, sy - hy);
      if (dist < proj.splashRadius_M) {
        outDebrisHits.push({
          debrisId: chunk.id,
          slotIndex: i,
          damage: proj.damage * (1 - dist / proj.splashRadius_M) * SPLASH_DAMAGE_FACTOR,
        });
      }
    }
  }
}
