import type RAPIER from '@dimforge/rapier2d-compat';
import { getWedgeVertices, pointInTriangle } from '../data/blocks';
import { CELL_SIZE_M } from './constants';
import { packGridCoord, type ShipSlot } from './shipTypes';

export type HitTestSlot = Pick<ShipSlot, 'alive' | 'localX_M' | 'localY_M' | 'effW' | 'effH' | 'def' | 'rotation'>;

/** Analytical O(1) hit-test against a compound hull grid; works at Tick 0 and while paused. */
export function findAliveSlotAtWorldPoint(
  body: RAPIER.RigidBody,
  slots: readonly HitTestSlot[],
  coordToSlot: ReadonlyMap<number, number>,
  worldX_M: number,
  worldY_M: number,
): number {
  const pos = body.translation();
  const angle = body.rotation();
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);

  const dx = worldX_M - pos.x;
  const dy = worldY_M - pos.y;
  const lx = dx * cos + dy * sin;
  const ly = -dx * sin + dy * cos;

  const gx = Math.round(lx / CELL_SIZE_M);
  const gy = Math.round(ly / CELL_SIZE_M);
  const slotIndex = coordToSlot.get(packGridCoord(gx, gy));
  if (slotIndex === undefined) {
    return -1;
  }

  const slot = slots[slotIndex];
  if (slot === undefined || !slot.alive) {
    return -1;
  }

  const halfM = CELL_SIZE_M * 0.5;
  const cx = lx - slot.localX_M;
  const cy = ly - slot.localY_M;
  if (Math.abs(cx) > slot.effW * halfM || Math.abs(cy) > slot.effH * halfM) {
    return -1;
  }

  if (slot.def.shape === 'wedge') {
    const [v0, v1, v2] = getWedgeVertices(halfM, slot.rotation);
    if (!pointInTriangle(cx, cy, v0, v1, v2)) {
      return -1;
    }
  }

  return slotIndex;
}
