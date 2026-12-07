import type { Graphics } from 'pixi.js';
import { FIXED_DT } from '../sim/constants';
import type { ReadonlyShipView } from '../sim/shipTypes';
import { drawArrow } from './vectorShapes';

/** Renders F1 physics debug vectors (CoM crosshair, velocity vector, and active thruster gimbal vectors). */
export function drawShipDebugOverlay(g: Graphics, ships: readonly ReadonlyShipView[], alpha = 1): void {
  g.clear();
  const lagS = (1 - alpha) * FIXED_DT;
  for (let i = 0; i < ships.length; i += 1) {
    const ship = ships[i];
    if (ship === undefined) continue;
    const drawX = ship.x_M - ship.vx_MS * lagS;
    const drawY = ship.y_M - ship.vy_MS * lagS;
    const drawRot = ship.rotationRad - ship.angvelRadS * lagS;
    const drawComX = ship.worldComX_M - ship.vx_MS * lagS;
    const drawComY = ship.worldComY_M - ship.vy_MS * lagS;

    g.moveTo(drawX, drawY);
    g.lineTo(drawComX, drawComY);
    g.stroke({ width: 0.08, color: 0xfacc15, alpha: 0.75 });
    drawArrow(g, drawComX, drawComY, drawComX + ship.vx_MS * 0.45, drawComY + ship.vy_MS * 0.45, 0x10b981, 0.12);
    const cos = Math.cos(drawRot);
    const sin = Math.sin(drawRot);
    for (let s = 0; s < ship.slots.length; s += 1) {
      const slot = ship.slots[s];
      if (slot === undefined || !slot.alive || Math.abs(slot.thrustRatio) <= 0.02) continue;
      const wx = drawX + slot.localX_M * cos - slot.localY_M * sin;
      const wy = drawY + slot.localX_M * sin + slot.localY_M * cos;
      const forceAngle = drawRot + slot.rotation * (Math.PI * 0.5) + slot.gimbalRad;
      drawArrow(g, wx, wy, wx + Math.cos(forceAngle) * (slot.thrustRatio * 4.5), wy + Math.sin(forceAngle) * (slot.thrustRatio * 4.5), 0xf97316, 0.11);
    }
    const r = 0.55;
    g.circle(drawComX, drawComY, r);
    g.moveTo(drawComX - r * 1.6, drawComY);
    g.lineTo(drawComX + r * 1.6, drawComY);
    g.moveTo(drawComX, drawComY - r * 1.6);
    g.lineTo(drawComX, drawComY + r * 1.6);
    g.stroke({ width: 0.12, color: 0xfacc15, alpha: 0.95 });
  }
}
