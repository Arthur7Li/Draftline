import { weaponGroupToBit } from '../data/weaponGroups';
import type { ProjectileStyle } from '../schemas/block';
import {
  findNearestThreatOrdnance,
  wrapAngleSigned,
  type InternalProjectile,
} from './ordnance';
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
}

const FIRE_ALIGNMENT_TOL_RAD = 0.18;
const autoHullAimOut = { aimX: 0, aimY: 0 };

function findNearestEnemyHullAim(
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
    bestDistSq = dSq;
    target = other;
  }
  if (target === null) return null;
  const dist = Math.sqrt(bestDistSq);
  const tLead = Math.min(1.4, dist / Math.max(muzzleSpeedMS, 1));
  const com = target.body.worldCom();
  const vel = target.body.linvel();
  autoHullAimOut.aimX = com.x + (vel.x - shipVx) * tLead;
  autoHullAimOut.aimY = com.y + (vel.y - shipVy) * tLead;
  return autoHullAimOut;
}

/**
 * Rotates live turrets, handles universal battery PD priority & AUTO hull engagement,
 * supports omni-directional VLS hatches & salvos, and imparts physical recoil impulses.
 */
export function stepShipTurrets(
  ship: Ship,
  dt: number,
  prng: SeededPrng,
  onSpawnProjectile: (params: ProjectileSpawnParams) => void,
  activeProjectiles?: readonly InternalProjectile[],
  ships?: readonly Ship[],
  obstacles?: readonly ReadonlyObstacleView[],
): void {
  const shipPos = ship.body.translation();
  const shipVel = ship.body.linvel();
  const shipRot = ship.body.rotation();
  const cos = Math.cos(shipRot);
  const sin = Math.sin(shipRot);

  for (let i = 0; i < ship.slots.length; i += 1) {
    const slot = ship.slots[i];
    if (slot === undefined || !slot.alive) continue;
    const weapon = slot.def.weapon;
    if (weapon === undefined) continue;

    if (slot.weaponCooldownS > 0) {
      slot.weaponCooldownS = Math.max(0, slot.weaponCooldownS - dt);
    }

    const wx = shipPos.x + slot.localX_M * cos - slot.localY_M * sin;
    const wy = shipPos.y + slot.localX_M * sin + slot.localY_M * cos;

    const groupBit = weaponGroupToBit(slot.fireGroup);
    let aimX = ship.aimWorldX_M;
    let aimY = ship.aimWorldY_M;
    let wantsFire = slot.fireGroup === 'auto' ? false : (ship.fireGroupsMask & groupBit) !== 0;
    let intercepted = false;
    const isBattery = weapon.projectileStyle !== 'missile' && weapon.projectileStyle !== 'torpedo';
    const autoMaxRange = weapon.muzzleSpeed_MS * weapon.lifetimeS * 0.95;

    if (isBattery && (slot.fireGroup === 'auto' || weapon.pointDefense) && activeProjectiles !== undefined) {
      const threat = findNearestThreatOrdnance(
        wx, wy, shipVel.x, shipVel.y, ship.faction, autoMaxRange, weapon.muzzleSpeed_MS, activeProjectiles, obstacles,
      );
      if (threat !== null) {
        aimX = threat.aimX;
        aimY = threat.aimY;
        wantsFire = true;
        intercepted = true;
      }
    }

    if (!intercepted && slot.fireGroup === 'auto' && ships !== undefined) {
      const hullTarget = findNearestEnemyHullAim(
        wx, wy, shipVel.x, shipVel.y, ship.faction, autoMaxRange, weapon.muzzleSpeed_MS, ships, obstacles, weapon.fliesOverLand,
      );
      if (hullTarget !== null) {
        aimX = hullTarget.aimX;
        aimY = hullTarget.aimY;
        wantsFire = true;
      }
    }

    const desiredWorld = Math.atan2(aimY - wy, aimX - wx);
    const desiredLocal = wrapAngleSigned(desiredWorld - shipRot);

    if (weapon.omniFire) {
      slot.turretAngleRad = desiredLocal;
    } else {
      const diff = wrapAngleSigned(desiredLocal - slot.turretAngleRad);
      const maxTurn = weapon.turnRateRadS * dt;
      slot.turretAngleRad =
        Math.abs(diff) <= maxTurn
          ? desiredLocal
          : wrapAngleSigned(slot.turretAngleRad + Math.sign(diff) * maxTurn);
    }

    const remainingErr = weapon.omniFire
      ? 0
      : Math.abs(wrapAngleSigned(desiredLocal - slot.turretAngleRad));
    if (!wantsFire || slot.weaponCooldownS > 0 || remainingErr > FIRE_ALIGNMENT_TOL_RAD) {
      continue;
    }

    slot.weaponCooldownS = weapon.cooldownS;
    const mountVel = ship.body.velocityAtPoint({ x: wx, y: wy });
    const count = weapon.salvoCount;

    for (let s = 0; s < count; s += 1) {
      const fanOffset = count > 1 ? (s - (count - 1) * 0.5) * weapon.salvoSpreadRad : 0;
      const jitter = weapon.spreadRad > 0 ? prng.nextRange(-weapon.spreadRad, weapon.spreadRad) : 0;
      const shotWorldAngle = shipRot + slot.turretAngleRad + fanOffset + jitter;
      const dirX = Math.cos(shotWorldAngle);
      const dirY = Math.sin(shotWorldAngle);

      const mx = wx + dirX * weapon.barrelLength_M;
      const my = wy + dirY * weapon.barrelLength_M;

      onSpawnProjectile({
        ownerShipId: ship.id,
        faction: ship.faction,
        x_M: mx,
        y_M: my,
        vx_MS: mountVel.x + dirX * weapon.muzzleSpeed_MS,
        vy_MS: mountVel.y + dirY * weapon.muzzleSpeed_MS,
        lifetimeS: weapon.lifetimeS,
        damage: weapon.damage,
        splashRadius_M: weapon.splashRadius_M,
        impulseKNS: weapon.impulseKNS,
        color: weapon.color,
        style: weapon.projectileStyle,
        homingTurnRateRadS: weapon.homingTurnRateRadS,
        homingRange_M: weapon.homingRange_M,
        homingFovRad: weapon.homingFovRad,
        fliesOverLand: weapon.fliesOverLand,
        pointDefense: weapon.pointDefense,
        interceptable: weapon.interceptable,
        projectileHp: weapon.projectileHp,
      });

      if (weapon.impulseKNS > 0) {
        const recoil = weapon.impulseKNS / count;
        ship.body.applyImpulseAtPoint(
          { x: -dirX * recoil, y: -dirY * recoil },
          { x: wx, y: wy },
          true,
        );
      }
    }
  }
}
