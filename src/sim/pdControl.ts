import type { WeaponSpec } from '../schemas/block';
import type { InternalProjectile } from './ordnance';
import type { Ship } from './ship';
import type { FactionId } from './shipTypes';
import { isSegmentBlockedByObstacle } from './splash';
import { isLineOfFireBlockedByAlly } from './turrets';
import type { ReadonlyObstacleView } from './worldTypes';

export interface PdAssignment {
  aimX: number;
  aimY: number;
  targetProjId: number;
}

const committedDmgBuf = new Map<number, number>();
const threatBuf = { ttca: 0, missM: 0, dist: 0 };
const ZERO_VEL = { x: 0, y: 0 };
const POINT_SCRATCH = { x: 0, y: 0 };
const pdAssignPool: PdAssignment[] = [];
let pdPoolIdx = 0;

function allocPdAssign(aimX: number, aimY: number, targetProjId: number): PdAssignment {
  let slot = pdAssignPool[pdPoolIdx];
  if (slot === undefined) { slot = { aimX, aimY, targetProjId }; pdAssignPool.push(slot); }
  else { slot.aimX = aimX; slot.aimY = aimY; slot.targetProjId = targetProjId; }
  pdPoolIdx += 1;
  return slot;
}

/**
 * Exact quadratic ballistic intercept solver for |P + V*t| = s*t.
 * Returns the smallest positive time-to-intercept (s), or null if unreachable.
 */
export function solveInterceptTime(
  rx: number,
  ry: number,
  vx: number,
  vy: number,
  projSpeed: number,
): number | null {
  const sSq = projSpeed * projSpeed;
  if (sSq <= 1e-6) return null;
  const a = vx * vx + vy * vy - sSq;
  const b = 2 * (rx * vx + ry * vy);
  const c = rx * rx + ry * ry;
  if (c <= 1e-6) return 0;
  if (Math.abs(a) < 1e-6) {
    if (b >= -1e-6) return null;
    const t = -c / b;
    return t > 0 ? t : null;
  }
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const sqrtD = Math.sqrt(disc);
  const inv2a = 0.5 / a;
  const t1 = (-b - sqrtD) * inv2a;
  const t2 = (-b + sqrtD) * inv2a;
  if (t1 > 0 && t2 > 0) return t1 < t2 ? t1 : t2;
  if (t1 > 0) return t1;
  if (t2 > 0) return t2;
  return null;
}

/** Layered air-defense capability check: SAM/CIWS/Laser + light DP guns (25-76mm) only. */
export function canWeaponInterceptAir(w: WeaponSpec): boolean {
  if (w.canInterceptAir !== undefined) return w.canInterceptAir;
  if (
    w.projectileStyle === 'missile' ||
    w.projectileStyle === 'hypersonic' ||
    w.projectileStyle === 'torpedo' ||
    w.projectileStyle === 'rocket' ||
    w.projectileStyle === 'rail_slug'
  ) {
    return false;
  }
  if (
    w.pointDefense ||
    w.projectileStyle === 'sam_interceptor' ||
    w.projectileStyle === 'ciws_tracer' ||
    w.projectileStyle === 'laser_bolt'
  ) {
    return true;
  }
  return w.damage <= 45 && w.splashRadius_M <= 1.6;
}

function scoreThreatToAnchor(
  p: InternalProjectile,
  ax: number,
  ay: number,
  avx: number,
  avy: number,
  maxMissM: number,
): boolean {
  const relX = p.x_M - ax;
  const relY = p.y_M - ay;
  const dist = Math.hypot(relX, relY);
  const rvx = p.vx_MS - avx;
  const rvy = p.vy_MS - avy;
  const rvSq = rvx * rvx + rvy * rvy;
  const dot = relX * rvx + relY * rvy;
  if (dot >= 0 && dist > maxMissM) return false;
  const ttca = rvSq > 1e-4 ? Math.max(0, -dot / rvSq) : 0;
  const missM = Math.hypot(relX + rvx * ttca, relY + rvy * ttca);
  if (missM > maxMissM && dist > maxMissM) return false;
  threatBuf.ttca = ttca;
  threatBuf.missM = missM;
  threatBuf.dist = dist;
  return true;
}

function isThreatToShipOrAllies(
  p: InternalProjectile,
  shipPos: { readonly x: number; readonly y: number },
  shipVel: { readonly x: number; readonly y: number },
  selfMissM: number,
  areaR: number,
  shipFaction: FactionId,
  ships: readonly Ship[] | undefined,
): boolean {
  if (scoreThreatToAnchor(p, shipPos.x, shipPos.y, shipVel.x, shipVel.y, selfMissM)) return true;
  if (areaR <= 0 || ships === undefined) return false;
  const areaSq = areaR * areaR;
  for (let i = 0; i < ships.length; i += 1) {
    const ally = ships[i];
    if (ally === undefined || ally.faction !== shipFaction) continue;
    const ap = ally.body.translation();
    if ((ap.x - shipPos.x) ** 2 + (ap.y - shipPos.y) ** 2 > areaSq) continue;
    const av = ally.body.linvel();
    if (scoreThreatToAnchor(p, ap.x, ap.y, av.x, av.y, Math.max(28, ally.boundingRadius_M + 18))) {
      return true;
    }
  }
  return false;
}

/**
 * Assigns optimal, threat-scored, non-clumping PD intercept targets for all eligible
 * turrets on `ship`, accounting for in-flight friendly SAMs and exact mount kinematics.
 */
export function assignShipPdTargets(
  ship: Ship,
  activeProjectiles: readonly InternalProjectile[] | undefined,
  ships: readonly Ship[] | undefined,
  obstacles: readonly ReadonlyObstacleView[] | undefined,
  friendlyFire: boolean,
  out: Map<number, PdAssignment>,
): void {
  out.clear();
  if (activeProjectiles === undefined || activeProjectiles.length === 0) return;
  committedDmgBuf.clear();
  pdPoolIdx = 0;

  for (let i = 0; i < activeProjectiles.length; i += 1) {
    const p = activeProjectiles[i];
    if (p !== undefined && p.faction === ship.faction && p.style === 'sam_interceptor' && p.lockedProjectileId !== undefined) {
      committedDmgBuf.set(p.lockedProjectileId, (committedDmgBuf.get(p.lockedProjectileId) ?? 0) + p.damage);
    }
  }

  const shipPos = ship.body.translation();
  const shipVel = ship.body.linvel();
  const shipRot = ship.body.rotation();
  const cos = Math.cos(shipRot);
  const sin = Math.sin(shipRot);
  const selfMissM = Math.max(28, ship.boundingRadius_M + 18);

  for (let i = 0; i < ship.slots.length; i += 1) {
    const slot = ship.slots[i];
    if (slot === undefined || !slot.alive) continue;
    const w = slot.def.weapon;
    if (w === undefined) continue;
    const isAntiShip = w.projectileStyle === 'missile' || w.projectileStyle === 'hypersonic' || w.projectileStyle === 'torpedo';
    if (isAntiShip || (slot.fireGroup !== 'auto' && !w.pointDefense)) continue;

    const wx = shipPos.x + slot.localX_M * cos - slot.localY_M * sin;
    const wy = shipPos.y + slot.localX_M * sin + slot.localY_M * cos;
    const isSam = w.projectileStyle === 'sam_interceptor';
    const airCapable = canWeaponInterceptAir(w);
    const maxRangeM = w.muzzleSpeed_MS * w.lifetimeS * 0.95;
    const maxRangeSq = maxRangeM * maxRangeM;
    POINT_SCRATCH.x = wx;
    POINT_SCRATCH.y = wy;
    const inheritVel = isSam ? ZERO_VEL : ship.body.velocityAtPoint(POINT_SCRATCH);
    const areaR = w.areaDefenseRange_M ?? (isSam ? 95 : 0);

    let bestScore = Infinity;
    let bestId = -1;
    let bestAimX = 0;
    let bestAimY = 0;

    for (let j = 0; j < activeProjectiles.length; j += 1) {
      const p = activeProjectiles[j];
      if (p === undefined || !p.interceptable || !p.surfaced || p.projectileHp <= 0 || p.faction === ship.faction) continue;
      const isTorp = p.style === 'torpedo';
      if (!isTorp && !airCapable) continue;
      if (isTorp && w.antiMissileOnly) continue;

      const dx = p.x_M - wx;
      const dy = p.y_M - wy;
      const dSq = dx * dx + dy * dy;
      if (dSq > maxRangeSq) continue;
      if (!isThreatToShipOrAllies(p, shipPos, shipVel, selfMissM, areaR, ship.faction, ships)) continue;

      const rvx = p.vx_MS - inheritVel.x;
      const rvy = p.vy_MS - inheritVel.y;
      const tLead = solveInterceptTime(dx, dy, rvx, rvy, w.muzzleSpeed_MS);
      if (tLead === null || tLead > w.lifetimeS * 0.96) continue;

      const aimX = p.x_M + rvx * tLead;
      const aimY = p.y_M + rvy * tLead;
      if (!w.fliesOverLand && obstacles !== undefined && isSegmentBlockedByObstacle(wx, wy, p.x_M, p.y_M, obstacles, 0.2)) continue;
      if (friendlyFire && ships !== undefined && isLineOfFireBlockedByAlly(wx, wy, aimX, aimY, ship.id, ship.faction, ships)) continue;

      const committed = committedDmgBuf.get(p.id) ?? 0;
      const score = threatBuf.ttca * 10 + threatBuf.dist * 0.08 + (committed >= p.projectileHp ? 500 : 0);
      if (score < bestScore) {
        bestScore = score;
        bestId = p.id;
        bestAimX = aimX;
        bestAimY = aimY;
      }
    }

    if (bestId >= 0) {
      out.set(i, allocPdAssign(bestAimX, bestAimY, bestId));
      const canCommit = slot.weaponCooldownS <= 0.15 || slot.burstRemaining > 0 || slot.rippleRemaining > 0;
      if (canCommit) {
        const estDmg = isSam ? w.damage * w.burstCount : w.damage * Math.min(3, Math.max(1, w.salvoCount));
        committedDmgBuf.set(bestId, (committedDmgBuf.get(bestId) ?? 0) + estDmg);
      }
    }
  }
}

/** Exact quadratic-lead PD target finder for stationary coastal port defense turrets. */
export function findPortPdTarget(
  wx: number,
  wy: number,
  portFaction: FactionId,
  w: WeaponSpec,
  activeProjectiles: readonly InternalProjectile[],
  ships: readonly Ship[],
  obstacles: readonly ReadonlyObstacleView[],
  friendlyFire: boolean,
): PdAssignment | null {
  const airCapable = canWeaponInterceptAir(w);
  const maxRangeM = w.muzzleSpeed_MS * w.lifetimeS;
  const maxRangeSq = maxRangeM * maxRangeM;
  let bestDistSq = maxRangeSq;
  let best: PdAssignment | null = null;

  for (let i = 0; i < activeProjectiles.length; i += 1) {
    const p = activeProjectiles[i];
    if (p === undefined || !p.interceptable || !p.surfaced || p.projectileHp <= 0 || p.faction === portFaction) continue;
    const isTorp = p.style === 'torpedo';
    if (!isTorp && !airCapable) continue;
    if (isTorp && w.antiMissileOnly) continue;
    const dx = p.x_M - wx;
    const dy = p.y_M - wy;
    const dSq = dx * dx + dy * dy;
    if (dSq >= bestDistSq) continue;
    if (!w.fliesOverLand && isSegmentBlockedByObstacle(wx, wy, p.x_M, p.y_M, obstacles, 0.2)) continue;
    const tLead = solveInterceptTime(dx, dy, p.vx_MS, p.vy_MS, w.muzzleSpeed_MS);
    if (tLead === null || tLead > w.lifetimeS * 0.96) continue;
    const aimX = p.x_M + p.vx_MS * tLead;
    const aimY = p.y_M + p.vy_MS * tLead;
    if (friendlyFire && isLineOfFireBlockedByAlly(wx, wy, aimX, aimY, -1, portFaction, ships, 6.0)) continue;
    bestDistSq = dSq;
    best = { aimX, aimY, targetProjId: p.id };
  }
  return best;
}

/** Resolves target ship ID for homing ordnance: AI target, hard lock, or closest to cursor within 55 m. */
export function resolveOrdnanceTargetShipId(ship: Ship, ships: readonly Ship[] | undefined, aiTarget: Ship | null): number | undefined {
  if (ship.aiControlled) return aiTarget?.id;
  if (ships === undefined) return undefined;
  if (ship.lockedTargetShipId !== null) {
    if (ships.some((s) => s.id === ship.lockedTargetShipId && s.faction !== ship.faction)) return ship.lockedTargetShipId;
    ship.lockedTargetShipId = null;
  }
  let bestSq = 55 * 55;
  let bestId: number | undefined;
  for (let i = 0; i < ships.length; i += 1) {
    const s = ships[i];
    if (s === undefined || s.faction === ship.faction) continue;
    const com = s.body.worldCom();
    const dSq = (com.x - ship.aimWorldX_M) ** 2 + (com.y - ship.aimWorldY_M) ** 2;
    if (dSq < bestSq) { bestSq = dSq; bestId = s.id; }
  }
  return bestId;
}
