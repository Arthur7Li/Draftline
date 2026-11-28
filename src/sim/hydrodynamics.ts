import type RAPIER from '@dimforge/rapier2d-compat';
import {
  HYDRO_LIN_FWD,
  HYDRO_LIN_LAT,
  HYDRO_QUAD_FWD,
  HYDRO_QUAD_LAT,
} from './constants';

export interface HydroSlot {
  readonly alive: boolean;
  readonly localX_M: number;
  readonly localY_M: number;
  readonly wettedAreaFactor: number;
}

/**
 * Applies anisotropic per-block water drag to any compound rigid body (Ship or DebrisChunk).
 * Zero-allocation hot path: computes local forward (+X) vs lateral (+Y) keel resistance
 * at each live block center and submits net world force + torque in a single pass.
 */
export function applyHydrodynamicDrag(
  body: RAPIER.RigidBody,
  slots: readonly HydroSlot[],
): void {
  const angle = body.rotation();
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const pos = body.translation();
  const com = body.worldCom();
  const linvel = body.linvel();
  const omega = body.angvel();

  let netFx = 0;
  let netFy = 0;
  let netTorque = 0;

  for (let i = 0; i < slots.length; i += 1) {
    const slot = slots[i];
    if (slot === undefined || !slot.alive) {
      continue;
    }

    const wx = pos.x + slot.localX_M * cos - slot.localY_M * sin;
    const wy = pos.y + slot.localX_M * sin + slot.localY_M * cos;
    const rx = wx - com.x;
    const ry = wy - com.y;

    const vx = linvel.x - omega * ry;
    const vy = linvel.y + omega * rx;

    const vFwd = vx * cos + vy * sin;
    const vLat = -vx * sin + vy * cos;

    const area = slot.wettedAreaFactor;
    const fFwd = -area * (HYDRO_LIN_FWD + HYDRO_QUAD_FWD * Math.abs(vFwd)) * vFwd;
    const fLat = -area * (HYDRO_LIN_LAT + HYDRO_QUAD_LAT * Math.abs(vLat)) * vLat;

    const fx = fFwd * cos - fLat * sin;
    const fy = fFwd * sin + fLat * cos;

    netFx += fx;
    netFy += fy;
    netTorque += rx * fy - ry * fx;
  }

  if (netFx !== 0 || netFy !== 0) {
    body.addForce({ x: netFx, y: netFy }, true);
  }
  if (netTorque !== 0) {
    body.addTorque(netTorque, true);
  }
}
