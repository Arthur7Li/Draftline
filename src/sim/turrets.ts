import type { SeededPrng } from './prng';
import type { Ship } from './ship';
import type { FactionId } from './shipTypes';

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
}

const FIRE_ALIGNMENT_TOL_RAD = 0.18;

export function wrapAngleSigned(rad: number): number {
  let a = (rad + Math.PI) % (Math.PI * 2);
  if (a < 0) {
    a += Math.PI * 2;
  }
  return a - Math.PI;
}

/**
 * Rotates all live turret blocks toward ship aim coordinates, spawns projectiles
 * when aligned and firing, and applies equal-and-opposite physical recoil impulses.
 */
export function stepShipTurrets(
  ship: Ship,
  dt: number,
  prng: SeededPrng,
  onSpawnProjectile: (params: ProjectileSpawnParams) => void,
): void {
  const shipPos = ship.body.translation();
  const shipRot = ship.body.rotation();
  const cos = Math.cos(shipRot);
  const sin = Math.sin(shipRot);

  for (let i = 0; i < ship.slots.length; i += 1) {
    const slot = ship.slots[i];
    if (slot === undefined || !slot.alive) {
      continue;
    }
    const weapon = slot.def.weapon;
    if (weapon === undefined) {
      continue;
    }

    if (slot.weaponCooldownS > 0) {
      slot.weaponCooldownS = Math.max(0, slot.weaponCooldownS - dt);
    }

    const wx = shipPos.x + slot.localX_M * cos - slot.localY_M * sin;
    const wy = shipPos.y + slot.localX_M * sin + slot.localY_M * cos;

    const desiredWorld = Math.atan2(ship.aimWorldY_M - wy, ship.aimWorldX_M - wx);
    const desiredLocal = wrapAngleSigned(desiredWorld - shipRot);
    const diff = wrapAngleSigned(desiredLocal - slot.turretAngleRad);
    const maxTurn = weapon.turnRateRadS * dt;

    if (Math.abs(diff) <= maxTurn) {
      slot.turretAngleRad = desiredLocal;
    } else {
      slot.turretAngleRad = wrapAngleSigned(slot.turretAngleRad + Math.sign(diff) * maxTurn);
    }

    const remainingErr = Math.abs(wrapAngleSigned(desiredLocal - slot.turretAngleRad));
    if (!ship.fireInput || slot.weaponCooldownS > 0 || remainingErr > FIRE_ALIGNMENT_TOL_RAD) {
      continue;
    }

    slot.weaponCooldownS = weapon.cooldownS;

    const jitter = weapon.spreadRad > 0 ? prng.nextRange(-weapon.spreadRad, weapon.spreadRad) : 0;
    const shotWorldAngle = shipRot + slot.turretAngleRad + jitter;
    const dirX = Math.cos(shotWorldAngle);
    const dirY = Math.sin(shotWorldAngle);

    const mx = wx + dirX * weapon.barrelLength_M;
    const my = wy + dirY * weapon.barrelLength_M;
    const mountVel = ship.body.velocityAtPoint({ x: wx, y: wy });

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
    });

    if (weapon.impulseKNS > 0) {
      ship.body.applyImpulseAtPoint(
        { x: -dirX * weapon.impulseKNS, y: -dirY * weapon.impulseKNS },
        { x: wx, y: wy },
        true,
      );
    }
  }
}
