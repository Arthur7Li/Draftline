import type { ProjectileStyle } from '../schemas/block';
import type { Ship } from './ship';
import type { FactionId } from './shipTypes';
import { isSegmentBlockedByObstacle } from './splash';
import type { ReadonlyObstacleView } from './worldTypes';

export const TORPEDO_SURFACE_RANGE_M = 30;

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
  homingRange_M: number | undefined;
  homingFovRad: number | undefined;
  fliesOverLand: boolean;
  pointDefense: boolean;
  interceptable: boolean;
  projectileHp: number;
  surfaced: boolean;
}

const INTERCEPT_RADIUS_KINETIC = 1.75;
const INTERCEPT_RADIUS_HE = 2.3;
const INTERCEPT_RADIUS_TORPEDO = 1.65;

export function wrapAngleSigned(rad: number): number {
  let a = (rad + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Steers homing missiles and acoustic torpedoes toward opposing ship world CoM
 * after a brief launch-clear delay, respecting optional seeker range & forward FOV cone.
 */
export function steerHomingProjectile(
  proj: InternalProjectile,
  dt: number,
  ships: readonly Ship[],
): void {
  if (proj.homingTurnRateRadS <= 0 || proj.ageS < 0.12) return;
  const speed = Math.hypot(proj.vx_MS, proj.vy_MS);
  if (speed < 1e-3) return;
  const curAngle = Math.atan2(proj.vy_MS, proj.vx_MS);

  let bestDistSq =
    proj.homingRange_M !== undefined ? proj.homingRange_M * proj.homingRange_M : Infinity;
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
    if (dSq >= bestDistSq) continue;
    if (proj.homingFovRad !== undefined) {
      const offAngle = Math.abs(wrapAngleSigned(Math.atan2(dy, dx) - curAngle));
      if (offAngle > proj.homingFovRad) continue;
    }
    bestDistSq = dSq;
    tx = com.x;
    ty = com.y;
    found = true;
  }
  if (!found) return;

  const desiredAngle = Math.atan2(ty - proj.y_M, tx - proj.x_M);
  const err = wrapAngleSigned(desiredAngle - curAngle);
  const maxStep = proj.homingTurnRateRadS * dt;
  const nextAngle = curAngle + clamp(err, -maxStep, maxStep);
  proj.vx_MS = Math.cos(nextAngle) * speed;
  proj.vy_MS = Math.sin(nextAngle) * speed;
}

/** Latches a submerged torpedo permanently to surfaced once within TORPEDO_SURFACE_RANGE_M of an enemy ship. */
export function updateTorpedoSurfacing(
  proj: InternalProjectile,
  ships: readonly Ship[],
  friendlyFire: boolean,
): void {
  if (proj.surfaced || proj.style !== 'torpedo') return;
  const rangeSq = TORPEDO_SURFACE_RANGE_M * TORPEDO_SURFACE_RANGE_M;
  for (let i = 0; i < ships.length; i += 1) {
    const s = ships[i];
    if (s === undefined || s.id === proj.ownerShipId) continue;
    if (!friendlyFire && s.faction === proj.faction) continue;
    const com = s.body.worldCom();
    const dx = com.x - proj.x_M;
    const dy = com.y - proj.y_M;
    if (dx * dx + dy * dy <= rangeSq) {
      proj.surfaced = true;
      return;
    }
  }
}

const ciwsAimOut = { aimX: 0, aimY: 0 };

/** Finds nearest unobstructed enemy missile or surfaced torpedo within battery PD range. */
export function findNearestThreatOrdnance(
  wx: number,
  wy: number,
  shipVx: number,
  shipVy: number,
  shipFaction: FactionId,
  maxRangeM: number,
  muzzleSpeedMS: number,
  projectiles: readonly InternalProjectile[],
  obstacles?: readonly ReadonlyObstacleView[],
): { readonly aimX: number; readonly aimY: number } | null {
  let bestDistSq = maxRangeM * maxRangeM;
  let target: InternalProjectile | null = null;

  for (let i = 0; i < projectiles.length; i += 1) {
    const p = projectiles[i];
    if (
      p === undefined ||
      !p.interceptable ||
      p.projectileHp <= 0 ||
      !p.surfaced ||
      p.faction === shipFaction
    ) {
      continue;
    }
    const dx = p.x_M - wx;
    const dy = p.y_M - wy;
    const dSq = dx * dx + dy * dy;
    if (dSq >= bestDistSq) continue;
    if (obstacles !== undefined && isSegmentBlockedByObstacle(wx, wy, p.x_M, p.y_M, obstacles, 0.2)) {
      continue;
    }
    bestDistSq = dSq;
    target = p;
  }

  if (target === null) return null;
  const dist = Math.sqrt(bestDistSq);
  const tLead = clamp(dist / Math.max(muzzleSpeedMS, 1), 0, 1.2);
  ciwsAimOut.aimX = target.x_M + (target.vx_MS - shipVx) * tLead;
  ciwsAimOut.aimY = target.y_M + (target.vy_MS - shipVy) * tLead;
  return ciwsAimOut;
}

const interceptHitOut = { hx: 0, hy: 0, destroySelf: true };

/**
 * Enforces the 3x3 ordnance interception matrix via relative swept CCD:
 * - Batteries (non-missile, non-torpedo) hit opposing missiles and surfaced torpedoes.
 * - Torpedoes hit opposing torpedoes (both surfaced and submerged), passing under missiles.
 * - Missiles never intercept missiles or torpedoes.
 */
export function tryInterceptOrdnance(
  proj: InternalProjectile,
  dt: number,
  projectiles: readonly InternalProjectile[],
  friendlyFire: boolean,
): { readonly hx: number; readonly hy: number; readonly destroySelf: boolean } | null {
  if (proj.style === 'missile') return null;
  const isTorpedo = proj.style === 'torpedo';
  const r = isTorpedo
    ? INTERCEPT_RADIUS_TORPEDO
    : proj.splashRadius_M > 0
      ? INTERCEPT_RADIUS_HE
      : INTERCEPT_RADIUS_KINETIC;
  const rSq = r * r;

  for (let i = 0; i < projectiles.length; i += 1) {
    const target = projectiles[i];
    if (
      target === undefined ||
      target === proj ||
      target.ownerShipId === proj.ownerShipId ||
      target.projectileHp <= 0
    ) {
      continue;
    }
    if (!friendlyFire && target.faction === proj.faction) continue;
    if (isTorpedo) {
      if (target.style !== 'torpedo') continue;
    } else if (!target.interceptable || !target.surfaced) {
      continue;
    }

    const relStepX = (proj.vx_MS - target.vx_MS) * dt;
    const relStepY = (proj.vy_MS - target.vy_MS) * dt;
    const dx = target.x_M - proj.x_M;
    const dy = target.y_M - proj.y_M;
    const segLenSq = relStepX * relStepX + relStepY * relStepY;
    const t = segLenSq > 1e-8 ? clamp((dx * relStepX + dy * relStepY) / segLenSq, 0, 1) : 0;
    const cx = proj.x_M + relStepX * t - target.x_M;
    const cy = proj.y_M + relStepY * t - target.y_M;

    if (cx * cx + cy * cy <= rSq) {
      if (isTorpedo) {
        const targetDmg = target.damage;
        target.projectileHp -= proj.damage;
        proj.projectileHp -= targetDmg;
        interceptHitOut.hx = (proj.x_M + target.x_M) * 0.5;
        interceptHitOut.hy = (proj.y_M + target.y_M) * 0.5;
        interceptHitOut.destroySelf = proj.projectileHp <= 0;
        return interceptHitOut;
      }
      target.projectileHp -= proj.damage;
      interceptHitOut.hx = target.x_M + target.vx_MS * dt * t;
      interceptHitOut.hy = target.y_M + target.vy_MS * dt * t;
      interceptHitOut.destroySelf = true;
      return interceptHitOut;
    }
  }

  return null;
}
