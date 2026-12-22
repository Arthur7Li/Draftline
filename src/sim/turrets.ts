import { weaponGroupToBit } from '../data/weaponGroups';
import type { ProjectileStyle } from '../schemas/block';
import { isSelfPropelledOrdnance, wrapAngleSigned, type InternalProjectile } from './ordnance';
import { assignShipPdTargets, canWeaponInterceptAir, resolveOrdnanceTargetShipId, type PdAssignment } from './pdControl';
import type { SeededPrng } from './prng';
import type { Ship } from './ship';
import type { FactionId } from './shipTypes';
import { isSegmentBlockedByObstacle } from './splash';
import type { ReadonlyObstacleView } from './worldTypes';

export { wrapAngleSigned };

export interface ProjectileSpawnParams {
  readonly ownerShipId: number;
  readonly faction: FactionId;
  readonly x_M: number;
  readonly y_M: number;
  readonly vx_MS: number;
  readonly vy_MS: number;
  readonly cruiseSpeed_MS?: number;
  readonly lifetimeS: number;
  readonly damage: number;
  readonly splashRadius_M: number;
  readonly impulseKNS: number;
  readonly color: number;
  readonly style: ProjectileStyle;
  readonly homingTurnRateRadS: number;
  readonly homingRange_M: number | undefined;
  readonly homingFovRad: number | undefined;
  readonly fliesOverLand: boolean;
  readonly pointDefense: boolean;
  readonly interceptable: boolean;
  readonly projectileHp: number;
  readonly pierceCount?: number;
  readonly sprintRange_M?: number;
  readonly sprintSpeedMult?: number;
  readonly canInterceptAir?: boolean;
  readonly lockedProjectileId?: number;
  readonly targetShipId?: number;
}

const FIRE_ALIGNMENT_TOL_RAD = 0.18;
const FF_CORRIDOR_MARGIN_M = 6.0;
const FF_RECHECK_FIRING_S = 0.34;
const FF_RECHECK_HOLDING_S = 0.20;
const autoHullAimOut = { aimX: 0, aimY: 0 };
const pdAssignmentsBuf = new Map<number, PdAssignment>();

/** Checks whether a friendly hull crosses the firing corridor between (ax, ay) and (bx, by). */
export function isLineOfFireBlockedByAlly(
  ax: number, ay: number, bx: number, by: number, shooterId: number, faction: FactionId, ships: readonly Ship[], marginM = FF_CORRIDOR_MARGIN_M,
): boolean {
  const abx = bx - ax; const aby = by - ay; const abLenSq = abx * abx + aby * aby;
  if (abLenSq < 1e-4) return false;
  const marginSq = marginM * marginM;
  for (let i = 0; i < ships.length; i += 1) {
    const ally = ships[i];
    if (ally === undefined || ally.id === shooterId || ally.faction !== faction) continue;
    const com = ally.body.worldCom(); const rawT = ((com.x - ax) * abx + (com.y - ay) * aby) / abLenSq;
    if (rawT > 0.02 && rawT < 0.98 && (ax + abx * rawT - com.x) ** 2 + (ay + aby * rawT - com.y) ** 2 <= marginSq) return true;
  }
  return false;
}

function findNearestEnemyHullAim(
  shipId: number,
  wx: number,
  wy: number,
  shipVx: number,
  shipVy: number,
  faction: FactionId,
  maxRangeM: number,
  muzzleSpeedMS: number,
  ships: readonly Ship[],
  obstacles?: readonly ReadonlyObstacleView[],
  ignoreObstacles = false,
  friendlyFire = false,
): { readonly aimX: number; readonly aimY: number } | null {
  let bestDistSq = maxRangeM * maxRangeM;
  let target: Ship | null = null;

  for (let i = 0; i < ships.length; i += 1) {
    const other = ships[i];
    if (other === undefined || other.faction === faction) continue;
    const com = other.body.worldCom();
    const dx = com.x - wx;
    const dy = com.y - wy;
    const dSq = dx * dx + dy * dy;
    if (dSq >= bestDistSq) continue;
    if (!ignoreObstacles && obstacles !== undefined && isSegmentBlockedByObstacle(wx, wy, com.x, com.y, obstacles, 0.3)) {
      continue;
    }
    if (friendlyFire && isLineOfFireBlockedByAlly(wx, wy, com.x, com.y, shipId, faction, ships)) {
      continue;
    }
    bestDistSq = dSq;
    target = other;
  }
  if (target === null) return null;
  const dist = Math.sqrt(bestDistSq);
  const tLead = Math.min(1.6, dist / Math.max(muzzleSpeedMS, 1));
  const com = target.body.worldCom();
  const vel = target.body.linvel();
  autoHullAimOut.aimX = com.x + (vel.x - shipVx) * tLead;
  autoHullAimOut.aimY = com.y + (vel.y - shipVy) * tLead;
  return autoHullAimOut;
}

function updateAiFriendlyFireLag(
  ship: Ship,
  shipPos: { readonly x: number; readonly y: number },
  aiTarget: Ship | null,
  ships: readonly Ship[] | undefined,
  friendlyFire: boolean,
  dt: number,
): void {
  const mem = ship.aiMem;
  if (!friendlyFire || !ship.aiControlled || ship.fireGroupsMask === 0 || aiTarget === null || ships === undefined) {
    mem.wasFiringManual = false;
    mem.ffHoldFire = false;
    mem.ffCheckTimerS = 0;
    return;
  }
  const tCom = aiTarget.body.worldCom();
  if (!mem.wasFiringManual) {
    mem.wasFiringManual = true;
    mem.ffHoldFire = isLineOfFireBlockedByAlly(
      shipPos.x, shipPos.y, tCom.x, tCom.y, ship.id, ship.faction, ships,
    );
    mem.ffCheckTimerS = mem.ffHoldFire ? FF_RECHECK_HOLDING_S : FF_RECHECK_FIRING_S;
    return;
  }
  mem.ffCheckTimerS -= dt;
  if (mem.ffCheckTimerS <= 0) {
    mem.ffHoldFire = isLineOfFireBlockedByAlly(
      shipPos.x, shipPos.y, tCom.x, tCom.y, ship.id, ship.faction, ships,
    );
    mem.ffCheckTimerS = mem.ffHoldFire ? FF_RECHECK_HOLDING_S : FF_RECHECK_FIRING_S;
  }
}

function emitWeaponSalvo(
  ship: Ship, wx: number, wy: number, turretAngleRad: number,
  weapon: NonNullable<Ship['slots'][number]['def']['weapon']>,
  prng: SeededPrng, onSpawnProjectile: (params: ProjectileSpawnParams) => void,
  lockedProjectileId?: number, targetShipId?: number, shotIndex?: number,
): void {
  const mountVel = ship.body.velocityAtPoint({ x: wx, y: wy });
  const shipRot = ship.body.rotation();
  const count = weapon.salvoCount;
  const selfPropelled = isSelfPropelledOrdnance(weapon.projectileStyle);
  const start = shotIndex ?? 0;
  const end = shotIndex !== undefined ? shotIndex + 1 : count;
  for (let s = start; s < end; s += 1) {
    const fanOffset = count > 1 ? (s - (count - 1) * 0.5) * weapon.salvoSpreadRad : 0;
    const jitter = weapon.spreadRad > 0 ? prng.nextRange(-weapon.spreadRad, weapon.spreadRad) : 0;
    const dirX = Math.cos(shipRot + turretAngleRad + fanOffset + jitter);
    const dirY = Math.sin(shipRot + turretAngleRad + fanOffset + jitter);
    const launchSpeed = selfPropelled
      ? weapon.muzzleSpeed_MS + Math.min(Math.max(0, mountVel.x * dirX + mountVel.y * dirY), weapon.muzzleSpeed_MS * 0.25)
      : 0;
    onSpawnProjectile({
      ownerShipId: ship.id, faction: ship.faction,
      x_M: wx + dirX * weapon.barrelLength_M, y_M: wy + dirY * weapon.barrelLength_M,
      vx_MS: selfPropelled ? dirX * launchSpeed : mountVel.x + dirX * weapon.muzzleSpeed_MS,
      vy_MS: selfPropelled ? dirY * launchSpeed : mountVel.y + dirY * weapon.muzzleSpeed_MS,
      cruiseSpeed_MS: weapon.muzzleSpeed_MS,
      lifetimeS: weapon.lifetimeS, damage: weapon.damage, splashRadius_M: weapon.splashRadius_M,
      impulseKNS: weapon.impulseKNS, color: weapon.color, style: weapon.projectileStyle,
      homingTurnRateRadS: weapon.homingTurnRateRadS, homingRange_M: weapon.homingRange_M,
      homingFovRad: weapon.homingFovRad, fliesOverLand: weapon.fliesOverLand,
      pointDefense: weapon.pointDefense, interceptable: weapon.interceptable, projectileHp: weapon.projectileHp,
      pierceCount: weapon.pierceCount, sprintRange_M: weapon.sprintRange_M, sprintSpeedMult: weapon.sprintSpeedMult,
      canInterceptAir: canWeaponInterceptAir(weapon), lockedProjectileId, targetShipId,
    });
    if (weapon.impulseKNS > 0) {
      const recoil = weapon.impulseKNS / count;
      ship.body.applyImpulseAtPoint({ x: -dirX * recoil, y: -dirY * recoil }, { x: wx, y: wy }, true);
    }
  }
}

/**
 * Rotates live turrets, computes per-weapon AI ballistic lead & range gates, handles reaction-lag
 * Hardcore friendly-fire hold-fire, universal PD/SAM interception, burst volleys, and recoil.
 */
export function stepShipTurrets(
  ship: Ship, dt: number, prng: SeededPrng,
  onSpawnProjectile: (params: ProjectileSpawnParams) => void,
  activeProjectiles?: readonly InternalProjectile[],
  ships?: readonly Ship[], obstacles?: readonly ReadonlyObstacleView[], friendlyFire = false,
): void {
  const shipPos = ship.body.translation();
  const shipVel = ship.body.linvel();
  const shipRot = ship.body.rotation();
  const cos = Math.cos(shipRot);
  const sin = Math.sin(shipRot);

  let aiTarget: Ship | null = null;
  if (ship.aiControlled && ship.aiTargetId !== null && ships !== undefined) {
    for (let i = 0; i < ships.length; i += 1) {
      if (ships[i]?.id === ship.aiTargetId) { aiTarget = ships[i] ?? null; break; }
    }
  }
  updateAiFriendlyFireLag(ship, shipPos, aiTarget, ships, friendlyFire, dt);
  assignShipPdTargets(ship, activeProjectiles, ships, obstacles, friendlyFire, pdAssignmentsBuf);
  const ordnanceTargetId = resolveOrdnanceTargetShipId(ship, ships, aiTarget);
  let vlsLaunchedThisTick = 0;
  const aiTargetCom = aiTarget !== null ? aiTarget.body.worldCom() : null;
  const aiTargetVel = aiTarget !== null ? aiTarget.body.linvel() : null;

  for (let i = 0; i < ship.slots.length; i += 1) {
    const slot = ship.slots[i];
    if (slot === undefined || !slot.alive) continue;
    const weapon = slot.def.weapon;
    if (weapon === undefined) continue;
    if (slot.weaponCooldownS > 0) slot.weaponCooldownS = Math.max(0, slot.weaponCooldownS - dt);

    const wx = shipPos.x + slot.localX_M * cos - slot.localY_M * sin;
    const wy = shipPos.y + slot.localX_M * sin + slot.localY_M * cos;
    const groupBit = weaponGroupToBit(slot.fireGroup);
    let aimX = ship.aimWorldX_M;
    let aimY = ship.aimWorldY_M;
    let wantsFire = slot.fireGroup === 'auto' ? false : (ship.fireGroupsMask & groupBit) !== 0;

    if (ship.aiControlled && slot.fireGroup !== 'auto' && aiTargetCom !== null && aiTargetVel !== null) {
      const dist = Math.hypot(aiTargetCom.x - wx, aiTargetCom.y - wy);
      const wRange = weapon.muzzleSpeed_MS * weapon.lifetimeS * (weapon.sprintSpeedMult > 1 ? 1.15 : 0.98);
      if (dist > wRange) wantsFire = false;
      const tLead = Math.min(Math.min(weapon.lifetimeS * 0.9, 2.2), dist / Math.max(weapon.muzzleSpeed_MS, 1));
      aimX = aiTargetCom.x + (aiTargetVel.x - shipVel.x) * tLead;
      aimY = aiTargetCom.y + (aiTargetVel.y - shipVel.y) * tLead;
      if (!weapon.fliesOverLand && obstacles !== undefined && isSegmentBlockedByObstacle(wx, wy, aimX, aimY, obstacles, 0.3)) {
        wantsFire = false;
      }
      if (friendlyFire && ship.aiMem.ffHoldFire) wantsFire = false;
    }

    let intercepted = false;
    let lockedProjId: number | undefined;
    const autoMaxRange = weapon.muzzleSpeed_MS * weapon.lifetimeS * 0.95;
    const pdAssign = pdAssignmentsBuf.get(i);
    if (pdAssign !== undefined) {
      aimX = pdAssign.aimX; aimY = pdAssign.aimY; lockedProjId = pdAssign.targetProjId;
      wantsFire = true; intercepted = true;
    }

    if (!intercepted && !weapon.antiMissileOnly && slot.fireGroup === 'auto' && ships !== undefined) {
      const hullTarget = findNearestEnemyHullAim(ship.id, wx, wy, shipVel.x, shipVel.y, ship.faction, autoMaxRange, weapon.muzzleSpeed_MS, ships, obstacles, weapon.fliesOverLand, friendlyFire);
      if (hullTarget !== null) { aimX = hullTarget.aimX; aimY = hullTarget.aimY; wantsFire = true; }
    }
    if (weapon.antiMissileOnly && !intercepted) wantsFire = false;

    const desiredLocal = wrapAngleSigned(Math.atan2(aimY - wy, aimX - wx) - shipRot);
    if (weapon.omniFire) {
      slot.turretAngleRad = desiredLocal;
    } else {
      const diff = wrapAngleSigned(desiredLocal - slot.turretAngleRad);
      const maxTurn = weapon.turnRateRadS * dt;
      slot.turretAngleRad = Math.abs(diff) <= maxTurn
        ? desiredLocal
        : wrapAngleSigned(slot.turretAngleRad + Math.sign(diff) * maxTurn);
    }

    const remainingErr = weapon.omniFire ? 0 : Math.abs(wrapAngleSigned(desiredLocal - slot.turretAngleRad));
    const isAntiShipHoming = weapon.projectileStyle === 'missile' || weapon.projectileStyle === 'hypersonic' || weapon.projectileStyle === 'torpedo';
    const tgtShip = isAntiShipHoming ? ordnanceTargetId : undefined;
    if (slot.rippleRemaining > 0) {
      if ((weapon.antiMissileOnly && !intercepted) || (friendlyFire && ship.aiControlled && ship.aiMem.ffHoldFire) || (!weapon.omniFire && remainingErr > FIRE_ALIGNMENT_TOL_RAD * 2)) { slot.rippleRemaining = 0; continue; }
      slot.rippleTimerS -= dt;
      if (slot.rippleTimerS <= 0) {
        emitWeaponSalvo(ship, wx, wy, slot.turretAngleRad, weapon, prng, onSpawnProjectile, lockedProjId, tgtShip, slot.rippleIndex);
        slot.rippleIndex += 1; slot.rippleRemaining -= 1; slot.rippleTimerS = weapon.rippleIntervalS;
      }
      continue;
    }
    if (slot.burstRemaining > 0) {
      if ((weapon.antiMissileOnly && !intercepted) || (friendlyFire && ship.aiControlled && ship.aiMem.ffHoldFire) || remainingErr > FIRE_ALIGNMENT_TOL_RAD * 2) { slot.burstRemaining = 0; continue; }
      slot.burstTimerS -= dt;
      if (slot.burstTimerS <= 0) { emitWeaponSalvo(ship, wx, wy, slot.turretAngleRad, weapon, prng, onSpawnProjectile, lockedProjId, tgtShip); slot.burstRemaining -= 1; slot.burstTimerS = weapon.burstIntervalS; }
      continue;
    }
    if (!wantsFire || slot.weaponCooldownS > 0 || remainingErr > FIRE_ALIGNMENT_TOL_RAD) continue;
    if (weapon.omniFire && isAntiShipHoming && vlsLaunchedThisTick > 0) {
      slot.weaponCooldownS = Math.min(0.28, vlsLaunchedThisTick * 0.065);
      vlsLaunchedThisTick += 1;
      continue;
    }
    slot.weaponCooldownS = weapon.cooldownS;
    if (weapon.omniFire && isAntiShipHoming) vlsLaunchedThisTick += 1;
    if (weapon.rippleIntervalS > 0 && weapon.salvoCount > 1) {
      emitWeaponSalvo(ship, wx, wy, slot.turretAngleRad, weapon, prng, onSpawnProjectile, lockedProjId, tgtShip, 0);
      slot.rippleRemaining = weapon.salvoCount - 1; slot.rippleIndex = 1; slot.rippleTimerS = weapon.rippleIntervalS;
    } else {
      emitWeaponSalvo(ship, wx, wy, slot.turretAngleRad, weapon, prng, onSpawnProjectile, lockedProjId, tgtShip);
    }
    if (weapon.burstCount > 1) { slot.burstRemaining = weapon.burstCount - 1; slot.burstTimerS = weapon.burstIntervalS; }
  }
}
