import type { ProjectileStyle } from '../schemas/block';
import { solveInterceptTime } from './pdControl';
import type { Ship } from './ship';
import type { FactionId } from './shipTypes';
import { isSegmentBlockedByObstacle } from './splash';
import type { ReadonlyObstacleView } from './worldTypes';

export const TORPEDO_SURFACE_RANGE_M = 30;

export interface InternalProjectile {
  id: number; ownerShipId: number; faction: FactionId;
  x_M: number; y_M: number; vx_MS: number; vy_MS: number; cruiseSpeed_MS: number;
  ageS: number; lifetimeS: number; damage: number; splashRadius_M: number; impulseKNS: number;
  color: number; style: ProjectileStyle;
  homingTurnRateRadS: number; homingRange_M: number | undefined; homingFovRad: number | undefined;
  fliesOverLand: boolean; pointDefense: boolean; interceptable: boolean; projectileHp: number;
  surfaced: boolean; pierceRemaining: number; sprintRange_M: number | undefined; sprintSpeedMult: number;
  sprinting: boolean; canInterceptAir: boolean; lockedProjectileId?: number; targetShipId?: number;
  spoofedByDecoyId?: number; readonly piercedHandles: number[];
}

const INTERCEPT_RADIUS_KINETIC = 1.75;
const INTERCEPT_RADIUS_HE = 2.3;
const INTERCEPT_RADIUS_TORPEDO = 1.65;
const INTERCEPT_RADIUS_SAM = 2.6;

export function isSelfPropelledOrdnance(style: ProjectileStyle): boolean {
  return style === 'missile' || style === 'hypersonic' || style === 'torpedo' || style === 'sam_interceptor';
}

export function wrapAngleSigned(rad: number): number {
  let a = (rad + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Steers homing missiles, acoustic torpedoes, and defensive SAM interceptors after a brief launch delay.
 */
export function steerHomingProjectile(
  proj: InternalProjectile,
  dt: number,
  ships: readonly Ship[],
  projectiles?: readonly InternalProjectile[],
  resolveDecoyPos?: (decoyId: number) => { readonly x_M: number; readonly y_M: number } | null,
): void {
  if (proj.homingTurnRateRadS <= 0 || proj.ageS < (proj.style === 'sam_interceptor' ? 0.04 : 0.12)) return;
  const speed = Math.hypot(proj.vx_MS, proj.vy_MS);
  const targetSpeed = proj.sprinting ? proj.cruiseSpeed_MS * proj.sprintSpeedMult : proj.cruiseSpeed_MS;
  if (speed < 1e-3 && targetSpeed <= 0) return;
  const curAngle = speed >= 1e-3 ? Math.atan2(proj.vy_MS, proj.vx_MS) : 0;

  let bestDistSq = proj.homingRange_M !== undefined ? proj.homingRange_M * proj.homingRange_M : Infinity;
  let tx = 0; let ty = 0; let found = false;
  const steerRefSpeed = Math.max(speed, targetSpeed, 1);

  if (proj.spoofedByDecoyId !== undefined && resolveDecoyPos !== undefined) {
    const decoy = resolveDecoyPos(proj.spoofedByDecoyId);
    if (decoy !== null) { tx = decoy.x_M; ty = decoy.y_M; found = true; }
  }
  if (proj.style === 'sam_interceptor' && projectiles !== undefined && !found) {
    let locked: InternalProjectile | null = null;
    if (proj.lockedProjectileId !== undefined) for (let i = 0; i < projectiles.length; i += 1) {
      const c = projectiles[i];
      if (c !== undefined && c.id === proj.lockedProjectileId && c.interceptable && c.surfaced && c.projectileHp > 0 && c.faction !== proj.faction) { locked = c; break; }
    }
    if (locked !== null) {
      const tUse = Math.min(solveInterceptTime(locked.x_M - proj.x_M, locked.y_M - proj.y_M, locked.vx_MS, locked.vy_MS, steerRefSpeed) ?? 0, 0.9);
      tx = locked.x_M + locked.vx_MS * tUse; ty = locked.y_M + locked.vy_MS * tUse; found = true;
    } else for (let i = 0; i < projectiles.length; i += 1) {
      const t = projectiles[i];
      if (t === undefined || !t.interceptable || !t.surfaced || t.projectileHp <= 0 || t.faction === proj.faction) continue;
      const dx = t.x_M - proj.x_M; const dy = t.y_M - proj.y_M; const dSq = dx * dx + dy * dy;
      if (dSq >= bestDistSq) continue;
      bestDistSq = dSq;
      const tUse = Math.min(solveInterceptTime(dx, dy, t.vx_MS, t.vy_MS, steerRefSpeed) ?? clamp(Math.sqrt(dSq) / steerRefSpeed, 0, 0.8), 0.9);
      tx = t.x_M + t.vx_MS * tUse; ty = t.y_M + t.vy_MS * tUse; found = true; proj.lockedProjectileId = t.id;
    }
  } else if (!found) {
    let tgt: Ship | null = null;
    if (proj.targetShipId !== undefined) for (let i = 0; i < ships.length; i += 1) {
      const s = ships[i]; if (s === undefined || s.id !== proj.targetShipId || s.faction === proj.faction) continue;
      const com = s.body.worldCom(); const dx = com.x - proj.x_M; const dy = com.y - proj.y_M;
      if (dx * dx + dy * dy < bestDistSq && (proj.homingFovRad === undefined || Math.abs(wrapAngleSigned(Math.atan2(dy, dx) - curAngle)) <= proj.homingFovRad)) tgt = s;
      break;
    }
    if (tgt === null) {
      for (let i = 0; i < ships.length; i += 1) {
        const s = ships[i]; if (s === undefined || s.faction === proj.faction) continue;
        const com = s.body.worldCom(); const dx = com.x - proj.x_M; const dy = com.y - proj.y_M; const dSq = dx * dx + dy * dy;
        if (dSq < bestDistSq && (proj.homingFovRad === undefined || Math.abs(wrapAngleSigned(Math.atan2(dy, dx) - curAngle)) <= proj.homingFovRad)) { bestDistSq = dSq; tgt = s; }
      }
      if (tgt !== null) proj.targetShipId = tgt.id;
    }
    if (tgt !== null) {
      const com = tgt.body.worldCom(); const vel = tgt.body.linvel();
      const leadT = Math.min(solveInterceptTime(com.x - proj.x_M, com.y - proj.y_M, vel.x, vel.y, steerRefSpeed) ?? 0, proj.style === 'torpedo' ? 0.85 : 2.0);
      tx = com.x + vel.x * leadT; ty = com.y + vel.y * leadT; found = true;
    }
  }
  if (!found) {
    if (speed > 1e-3 && Math.abs(targetSpeed - speed) > 1e-3) {
      const nextSpeed = speed + (targetSpeed - speed) * Math.min(1, dt * 3.5);
      const scale = nextSpeed / speed;
      proj.vx_MS *= scale;
      proj.vy_MS *= scale;
    }
    return;
  }

  const desiredAngle = Math.atan2(ty - proj.y_M, tx - proj.x_M);
  const nextSpeed = speed < 1e-3 ? targetSpeed : speed + (targetSpeed - speed) * Math.min(1, dt * 3.5);
  const nextAngle = speed < 1e-3 ? desiredAngle : curAngle + clamp(wrapAngleSigned(desiredAngle - curAngle), -proj.homingTurnRateRadS * dt, proj.homingTurnRateRadS * dt);
  proj.vx_MS = Math.cos(nextAngle) * nextSpeed;
  proj.vy_MS = Math.sin(nextAngle) * nextSpeed;
}

/** Boosts two-stage ramjet missiles into supersonic terminal sprint within sprintRange_M of an opposing ship. */
export function updateMissileSprint(proj: InternalProjectile, ships: readonly Ship[]): void {
  if (proj.sprinting || proj.sprintRange_M === undefined || proj.sprintSpeedMult <= 1) return;
  const rSq = proj.sprintRange_M * proj.sprintRange_M;
  for (let i = 0; i < ships.length; i += 1) {
    const s = ships[i];
    if (s === undefined || s.faction === proj.faction) continue;
    const com = s.body.worldCom();
    const dx = com.x - proj.x_M;
    const dy = com.y - proj.y_M;
    if (dx * dx + dy * dy <= rSq) {
      proj.sprinting = true;
      proj.vx_MS *= proj.sprintSpeedMult;
      proj.vy_MS *= proj.sprintSpeedMult;
      proj.homingTurnRateRadS *= 1.25;
      return;
    }
  }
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
  if (proj.style === 'missile' || proj.style === 'hypersonic') return null;
  const isTorpedo = proj.style === 'torpedo';
  const isSam = proj.style === 'sam_interceptor';
  const r = isSam
    ? INTERCEPT_RADIUS_SAM
    : isTorpedo
      ? INTERCEPT_RADIUS_TORPEDO
      : proj.splashRadius_M > 0
        ? INTERCEPT_RADIUS_HE
        : INTERCEPT_RADIUS_KINETIC;
  const rSq = r * r;

  for (let i = 0; i < projectiles.length; i += 1) {
    const target = projectiles[i];
    if (target === undefined || target === proj || target.ownerShipId === proj.ownerShipId || target.projectileHp <= 0) continue;
    if (!friendlyFire && target.faction === proj.faction) continue;
    if (isTorpedo) { if (target.style !== 'torpedo') continue; }
    else if (!target.interceptable || !target.surfaced || (target.style !== 'torpedo' && !proj.canInterceptAir)) continue;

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
      const hx = target.x_M + target.vx_MS * dt * t;
      const hy = target.y_M + target.vy_MS * dt * t;
      target.projectileHp -= proj.damage;
      if (isSam && proj.splashRadius_M > 0) {
        const flakSq = proj.splashRadius_M * proj.splashRadius_M;
        for (let k = 0; k < projectiles.length; k += 1) {
          const near = projectiles[k];
          if (near === undefined || near === target || !near.interceptable || !near.surfaced || near.projectileHp <= 0) continue;
          if (!friendlyFire && near.faction === proj.faction) continue;
          if ((near.x_M - hx) ** 2 + (near.y_M - hy) ** 2 <= flakSq) near.projectileHp -= proj.damage * 0.7;
        }
      }
      interceptHitOut.hx = hx;
      interceptHitOut.hy = hy;
      interceptHitOut.destroySelf = true;
      return interceptHitOut;
    }
  }

  return null;
}
