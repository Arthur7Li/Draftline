import { getBlockDef } from '../data/blocks';
import { getFactionPortDoctrine, getHomePortLayout, getPortTurretBlockIds } from '../data/portSpecs';
import type { PortType } from '../schemas/campaign';
import type { ArsenalFactionId } from '../schemas/faction';
import type { MutablePortRecord } from './arena';
import { wrapAngleSigned, type InternalProjectile } from './ordnance';
import { canWeaponInterceptAir, findPortPdTarget } from './pdControl';
import type { SeededPrng } from './prng';
import type { Ship } from './ship';
import type { FactionId } from './shipTypes';
import { isSegmentBlockedByObstacle } from './splash';
import { isLineOfFireBlockedByAlly, type ProjectileSpawnParams } from './turrets';
import type { ReadonlyObstacleView } from './worldTypes';

export interface MutablePortTurret {
  readonly slotIndex: number;
  readonly localX_M: number;
  readonly localY_M: number;
  readonly blockId: string;
  aimRad: number;
  cooldownS: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  regenDelayS: number;
  burstRemaining: number;
  burstTimerS: number;
  readonly pointDefense: boolean;
}

const TURRET_HIT_RADIUS_M = 2.6;
const PORT_ACTIVE_DEFENSE_DIST_M = 680;
const PORT_SAFE_REGEN_RADIUS_M = 160;
const TURRET_REGEN_DELAY_S = 35;

export function createPortTurrets(
  portType: PortType,
  tier: 1 | 2 | 3,
  arsenalFaction: ArsenalFactionId,
): MutablePortTurret[] {
  const doc = getFactionPortDoctrine(arsenalFaction);
  const maxHp = Math.round(doc.turretHpByTier[tier] * doc.turretHpMult);
  const out: MutablePortTurret[] = [];
  if (portType === 'home') {
    const layout = getHomePortLayout(arsenalFaction);
    const mounts = layout.mountsByTier[tier];
    for (let i = 0; i < mounts.length; i += 1) {
      const m = mounts[i];
      if (m === undefined) continue;
      const def = getBlockDef(m.blockId);
      const ringR = m.ring === 'inner' ? layout.innerTurretRing_M : layout.outerTurretRing_M;
      out.push({
        slotIndex: i, localX_M: Math.cos(m.angleRad) * ringR, localY_M: Math.sin(m.angleRad) * ringR,
        blockId: m.blockId, aimRad: m.angleRad, cooldownS: 0, hp: maxHp, maxHp, alive: true,
        regenDelayS: 0, burstRemaining: 0, burstTimerS: 0, pointDefense: Boolean(def.weapon?.pointDefense),
      });
    }
    return out;
  }
  const blockIds = getPortTurretBlockIds(portType, tier, arsenalFaction);
  if (blockIds.length === 0) return out;
  const ringR = 10.5;
  for (let i = 0; i < blockIds.length; i += 1) {
    const blockId = blockIds[i];
    if (blockId === undefined) continue;
    const def = getBlockDef(blockId);
    const angle = (i / blockIds.length) * Math.PI * 2 + Math.PI * 0.25;
    out.push({
      slotIndex: i,
      localX_M: Math.cos(angle) * ringR,
      localY_M: Math.sin(angle) * ringR,
      blockId,
      aimRad: angle,
      cooldownS: 0,
      hp: maxHp,
      maxHp,
      alive: true,
      regenDelayS: 0,
      burstRemaining: 0,
      burstTimerS: 0,
      pointDefense: Boolean(def.weapon?.pointDefense),
    });
  }
  return out;
}

export function resetPortTurretsOnCapture(port: MutablePortRecord): void {
  port.turrets = createPortTurrets(port.portType, port.tier, port.arsenalFaction);
}

function findLeadShipAim(
  wx: number, wy: number, maxRangeM: number, muzzleSpeedMS: number,
  portFaction: FactionId, fliesOverLand: boolean, friendlyFire: boolean,
  ships: readonly Ship[], obstacles: readonly ReadonlyObstacleView[],
): { readonly aimX: number; readonly aimY: number } | null {
  let bestDistSq = maxRangeM * maxRangeM;
  let target: Ship | null = null;
  for (let i = 0; i < ships.length; i += 1) {
    const s = ships[i];
    if (s === undefined || s.faction === portFaction) continue;
    const com = s.body.worldCom();
    const dSq = (com.x - wx) ** 2 + (com.y - wy) ** 2;
    if (dSq >= bestDistSq) continue;
    if (!fliesOverLand && isSegmentBlockedByObstacle(wx, wy, com.x, com.y, obstacles, 0.3)) continue;
    bestDistSq = dSq;
    target = s;
  }
  if (target === null) return null;
  const com = target.body.worldCom();
  const vel = target.body.linvel();
  const t = Math.sqrt(bestDistSq) / Math.max(1, muzzleSpeedMS);
  const aimX = com.x + vel.x * t;
  const aimY = com.y + vel.y * t;
  if (friendlyFire && isLineOfFireBlockedByAlly(wx, wy, aimX, aimY, -1, portFaction, ships, 7.0)) {
    return null;
  }
  return { aimX, aimY };
}

/** Steps coastal sentry batteries on active Allied/Enemy Home and Defense ports within 680 m of focus. */
export function stepPortDefenses(
  ports: readonly MutablePortRecord[],
  ships: readonly Ship[],
  activeProjectiles: readonly InternalProjectile[],
  obstacles: readonly ReadonlyObstacleView[],
  focusX_M: number,
  focusY_M: number,
  dt: number,
  prng: SeededPrng,
  friendlyFire: boolean,
  spawnProjectile: (params: ProjectileSpawnParams) => void,
  focusPoints?: readonly { readonly x_M: number; readonly y_M: number }[],
): void {
  for (let pIdx = 0; pIdx < ports.length; pIdx += 1) {
    const port = ports[pIdx];
    if (port === undefined || port.faction === 'neutral' || port.turrets.length === 0) continue;
    const active = focusPoints !== undefined && focusPoints.length > 0
      ? focusPoints.some((fp) => Math.hypot(port.x_M - fp.x_M, port.y_M - fp.y_M) <= PORT_ACTIVE_DEFENSE_DIST_M)
      : Math.hypot(port.x_M - focusX_M, port.y_M - focusY_M) <= PORT_ACTIVE_DEFENSE_DIST_M;
    if (!active) continue;

    const portFaction: FactionId = port.faction;
    let hostileClose = false;
    for (let s = 0; s < ships.length; s += 1) {
      const sh = ships[s];
      if (sh === undefined || sh.faction === portFaction) continue;
      const pos = sh.body.translation();
      if (Math.hypot(pos.x - port.x_M, pos.y - port.y_M) <= PORT_SAFE_REGEN_RADIUS_M) {
        hostileClose = true;
        break;
      }
    }

    for (let tIdx = 0; tIdx < port.turrets.length; tIdx += 1) {
      const turret = port.turrets[tIdx];
      if (turret === undefined) continue;
      if (turret.cooldownS > 0) turret.cooldownS = Math.max(0, turret.cooldownS - dt);
      if (turret.burstTimerS > 0) turret.burstTimerS = Math.max(0, turret.burstTimerS - dt);

      if (!turret.alive || turret.hp < turret.maxHp) {
        if (!hostileClose) {
          if (turret.regenDelayS > 0) turret.regenDelayS = Math.max(0, turret.regenDelayS - dt);
          else {
            turret.hp = Math.min(turret.maxHp, turret.hp + 12 * dt);
            if (!turret.alive && turret.hp >= turret.maxHp * 0.5) turret.alive = true;
          }
        }
        if (!turret.alive) {
          turret.burstRemaining = 0;
          continue;
        }
      }

      const weapon = getBlockDef(turret.blockId).weapon;
      if (weapon === undefined) continue;
      const wx = port.x_M + turret.localX_M;
      const wy = port.y_M + turret.localY_M;
      const maxRangeM = weapon.muzzleSpeed_MS * weapon.lifetimeS;

      let aimX: number | null = null;
      let aimY: number | null = null;
      let lockedProjId: number | undefined;
      const isAntiShipOrdnance =
        weapon.projectileStyle === 'missile' || weapon.projectileStyle === 'hypersonic' || weapon.projectileStyle === 'torpedo';
      if (!isAntiShipOrdnance) {
        const threat = findPortPdTarget(wx, wy, portFaction, weapon, activeProjectiles, ships, obstacles, friendlyFire);
        if (threat !== null) { aimX = threat.aimX; aimY = threat.aimY; lockedProjId = threat.targetProjId; }
      }
      if (aimX === null && !weapon.antiMissileOnly && (!weapon.pointDefense || port.portType === 'defense')) {
        const shipAim = findLeadShipAim(
          wx, wy, maxRangeM * 0.96, weapon.muzzleSpeed_MS, portFaction, weapon.fliesOverLand, friendlyFire, ships, obstacles,
        );
        if (shipAim !== null) { aimX = shipAim.aimX; aimY = shipAim.aimY; }
      }
      if (aimX === null || aimY === null) {
        turret.burstRemaining = 0;
        continue;
      }

      const desiredAngle = Math.atan2(aimY - wy, aimX - wx);
      const err = wrapAngleSigned(desiredAngle - turret.aimRad);
      const maxStep = weapon.turnRateRadS * dt;
      turret.aimRad = wrapAngleSigned(turret.aimRad + Math.max(-maxStep, Math.min(maxStep, err)));
      const aligned = weapon.omniFire || Math.abs(wrapAngleSigned(desiredAngle - turret.aimRad)) <= 0.22;
      const continuingBurst = turret.burstRemaining > 0 && turret.burstTimerS <= 0 && aligned;
      const startingSalvo = turret.burstRemaining <= 0 && turret.cooldownS <= 0 && aligned;
      if (!continuingBurst && !startingSalvo) continue;

      const count = weapon.salvoCount;
      const spreadStep = count > 1 ? weapon.salvoSpreadRad / (count - 1) : 0;
      const projColor = isAntiShipOrdnance ? 0xf59e0b : portFaction === 'player' ? 0x67e8f9 : 0xf87171;
      for (let k = 0; k < count; k += 1) {
        const spread = (count > 1 ? -weapon.salvoSpreadRad * 0.5 + k * spreadStep : 0)
          + (weapon.spreadRad > 0 ? prng.nextRange(-weapon.spreadRad, weapon.spreadRad) : 0);
        const fireAngle = (weapon.omniFire ? desiredAngle : turret.aimRad) + spread;
        spawnProjectile({
          ownerShipId: -(pIdx + 1000),
          faction: portFaction,
          x_M: wx + Math.cos(fireAngle) * 1.4,
          y_M: wy + Math.sin(fireAngle) * 1.4,
          vx_MS: Math.cos(fireAngle) * weapon.muzzleSpeed_MS,
          vy_MS: Math.sin(fireAngle) * weapon.muzzleSpeed_MS,
          lifetimeS: weapon.lifetimeS,
          damage: weapon.damage,
          splashRadius_M: weapon.splashRadius_M,
          impulseKNS: weapon.impulseKNS,
          color: projColor,
          style: weapon.projectileStyle,
          homingTurnRateRadS: weapon.homingTurnRateRadS,
          homingRange_M: weapon.homingRange_M,
          homingFovRad: weapon.homingFovRad,
          fliesOverLand: weapon.fliesOverLand,
          pointDefense: weapon.pointDefense,
          interceptable: weapon.interceptable,
          projectileHp: weapon.projectileHp,
          pierceCount: weapon.pierceCount,
          sprintRange_M: weapon.sprintRange_M,
          sprintSpeedMult: weapon.sprintSpeedMult,
          canInterceptAir: canWeaponInterceptAir(weapon),
          lockedProjectileId: lockedProjId,
        });
      }
      if (startingSalvo) {
        turret.cooldownS = weapon.cooldownS;
        turret.burstRemaining = Math.max(0, weapon.burstCount - 1);
        turret.burstTimerS = turret.burstRemaining > 0 ? weapon.burstIntervalS : 0;
      } else {
        turret.burstRemaining -= 1;
        turret.burstTimerS = turret.burstRemaining > 0 ? weapon.burstIntervalS : 0;
      }
    }
  }
}

/** Pure 2D segment-circle hit detection for bombardable Defense/HQ coastal turrets. */
export function hitPortTurretAlongSegment(
  ports: readonly MutablePortRecord[],
  projFaction: FactionId,
  x0: number, y0: number, x1: number, y1: number,
  damage: number,
  friendlyFire: boolean,
  projOwnerShipId?: number,
): { readonly hx: number; readonly hy: number } | null {
  const abx = x1 - x0;
  const aby = y1 - y0;
  const abLenSq = abx * abx + aby * aby;
  if (abLenSq < 1e-8) return null;
  const hitR = TURRET_HIT_RADIUS_M + 0.35;
  const rSq = hitR * hitR;

  for (let pIdx = 0; pIdx < ports.length; pIdx += 1) {
    const port = ports[pIdx];
    if (port === undefined || port.faction === 'neutral' || port.turrets.length === 0) continue;
    if (projOwnerShipId !== undefined && projOwnerShipId === -(pIdx + 1000)) continue;
    if (!friendlyFire && port.faction === projFaction) continue;
    const portDistSq = (port.x_M - x0) ** 2 + (port.y_M - y0) ** 2;
    if (portDistSq > (port.radius_M + 60) ** 2) continue;

    for (let tIdx = 0; tIdx < port.turrets.length; tIdx += 1) {
      const t = port.turrets[tIdx];
      if (t === undefined || !t.alive) continue;
      const cx = port.x_M + t.localX_M;
      const cy = port.y_M + t.localY_M;
      const rawT = Math.max(0, Math.min(1, ((cx - x0) * abx + (cy - y0) * aby) / abLenSq));
      const hx = x0 + abx * rawT;
      const hy = y0 + aby * rawT;
      if ((hx - cx) ** 2 + (hy - cy) ** 2 <= rSq) {
        t.hp = Math.max(0, t.hp - damage);
        if (t.hp <= 0) {
          t.alive = false;
          t.regenDelayS = TURRET_REGEN_DELAY_S;
        }
        return { hx, hy };
      }
    }
  }
  return null;
}
