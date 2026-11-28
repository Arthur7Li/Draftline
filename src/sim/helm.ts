import type RAPIER from '@dimforge/rapier2d-compat';
import type { BlockDef, BlockRotation } from '../schemas/block';
import {
  HELM_YAW_DAMP_GAIN,
  HELM_YAW_DAMP_MAX,
  THRUSTER_MAX_GIMBAL_RAD,
  THRUSTER_REVERSE_RATIO,
} from './constants';

export interface HelmThrusterSlot {
  readonly alive: boolean;
  readonly localX_M: number;
  readonly localY_M: number;
  readonly rotation: BlockRotation;
  readonly def: BlockDef;
  thrustRatio: number;
  gimbalRad: number;
}

function clamp(value: number, min: number, max: number): number {
  if (value < min) {
    return min;
  }
  if (value > max) {
    return max;
  }
  return value;
}

function getLocalDirection(rotation: BlockRotation): { readonly dx: number; readonly dy: number } {
  switch (rotation) {
    case 0:
      return { dx: 1, dy: 0 };
    case 1:
      return { dx: 0, dy: 1 };
    case 2:
      return { dx: -1, dy: 0 };
    case 3:
      return { dx: 0, dy: -1 };
  }
}

/**
 * Physical thruster allocator using Rapier addForceAtPoint.
 * Combines axial throttle, port/starboard differential thrust, +/-30 deg nozzle gimbal,
 * and a capped 35% yaw-rate stabilizer when no manual turn input is active.
 */
export function applyShipHelm(
  body: RAPIER.RigidBody,
  slots: readonly HelmThrusterSlot[],
  throttleInput: number,
  turnInput: number,
): void {
  const throttle = clamp(throttleInput, -1, 1);
  const turn = clamp(turnInput, -1, 1);

  let effectiveTurn = 0;
  if (Math.abs(turn) > 1e-3) {
    effectiveTurn = turn;
  } else if (Math.abs(throttle) > 1e-3) {
    effectiveTurn = clamp(
      -body.angvel() * HELM_YAW_DAMP_GAIN,
      -HELM_YAW_DAMP_MAX,
      HELM_YAW_DAMP_MAX,
    );
  }

  const pos = body.translation();
  const angle = body.rotation();
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const localCom = body.localCom();

  for (let i = 0; i < slots.length; i += 1) {
    const slot = slots[i];
    if (slot === undefined) {
      continue;
    }
    if (!slot.alive || slot.def.thrustKN <= 0) {
      slot.thrustRatio = 0;
      slot.gimbalRad = 0;
      continue;
    }

    const dir = getLocalDirection(slot.rotation);
    const rx = slot.localX_M - localCom.x;
    const ry = slot.localY_M - localCom.y;

    // Yaw lever from axial force (rx * dy - ry * dx) and from lateral gimbal (rx * dx + ry * dy)
    const tauAxial = rx * dir.dy - ry * dir.dx;
    const tauLat = rx * dir.dx + ry * dir.dy;

    const axialBase = throttle * dir.dx;
    const diffMix = Math.abs(tauAxial) > 0.25 ? Math.sign(tauAxial) * effectiveTurn * 0.75 : 0;
    let power = axialBase + diffMix;

    // Zero-speed pivot boost for centerline thrusters that lack an off-axis yaw arm
    if (
      Math.abs(throttle) < 1e-3 &&
      Math.abs(effectiveTurn) > 1e-3 &&
      Math.abs(tauAxial) <= 0.25 &&
      Math.abs(tauLat) > 0.25
    ) {
      power = 0.45 * Math.abs(effectiveTurn);
    }

    power = clamp(power, -THRUSTER_REVERSE_RATIO, 1.0);

    let gimbalRad = 0;
    if (Math.abs(power) > 1e-3 && Math.abs(effectiveTurn) > 1e-3 && Math.abs(tauLat) > 0.25) {
      const gimbalSign = Math.sign(tauLat) * Math.sign(power);
      gimbalRad = gimbalSign * effectiveTurn * THRUSTER_MAX_GIMBAL_RAD;
    }

    slot.thrustRatio = power;
    slot.gimbalRad = gimbalRad;

    if (Math.abs(power) <= 1e-4) {
      continue;
    }

    const cg = Math.cos(gimbalRad);
    const sg = Math.sin(gimbalRad);
    const ldx = dir.dx * cg - dir.dy * sg;
    const ldy = dir.dx * sg + dir.dy * cg;

    const magKN = power * slot.def.thrustKN;
    const fxLocal = ldx * magKN;
    const fyLocal = ldy * magKN;

    const worldFx = fxLocal * cos - fyLocal * sin;
    const worldFy = fxLocal * sin + fyLocal * cos;
    const worldPx = pos.x + slot.localX_M * cos - slot.localY_M * sin;
    const worldPy = pos.y + slot.localX_M * sin + slot.localY_M * cos;

    body.addForceAtPoint({ x: worldFx, y: worldFy }, { x: worldPx, y: worldPy }, true);
  }
}
