import type RAPIER from '@dimforge/rapier2d-compat';
import { DebrisChunk, type DebrisBlockInput, type DebrisColliderCallbacks } from './debris';
import type { Ship } from './ship';
import { areSlotsStructurallyConnected } from './shipTypes';

export interface FractureResult {
  readonly coreDestroyed: boolean;
  readonly spawnedDebris: readonly DebrisChunk[];
}

let visitedBuf = new Uint8Array(512);
let queueBuf = new Int32Array(512);

function ensureBfsCapacity(size: number): void {
  if (visitedBuf.length >= size) {
    return;
  }
  let nextCap = visitedBuf.length;
  while (nextCap < size) {
    nextCap *= 2;
  }
  visitedBuf = new Uint8Array(nextCap);
  queueBuf = new Int32Array(nextCap);
}

function collectConnectedComponent(
  ship: Ship,
  startIndex: number,
  toDetach?: number[],
): DebrisBlockInput[] {
  const slots = ship.slots;
  const result: DebrisBlockInput[] = [];

  let head = 0;
  let tail = 0;
  visitedBuf[startIndex] = 1;
  queueBuf[tail] = startIndex;
  tail += 1;

  while (head < tail) {
    const idx = queueBuf[head];
    head += 1;
    if (idx === undefined) {
      continue;
    }
    const slot = slots[idx];
    if (slot === undefined || !slot.alive) {
      continue;
    }

    if (toDetach !== undefined) {
      toDetach.push(idx);
    }

    result.push({
      gx: slot.gx,
      gy: slot.gy,
      localX_M: slot.localX_M,
      localY_M: slot.localY_M,
      def: slot.def,
      rotation: slot.rotation,
      wettedAreaFactor: slot.wettedAreaFactor,
      hp: Math.max(1, slot.hp),
    });

    for (let dir = 0; dir < 4; dir += 1) {
      const nIdx = slot.neighbors[dir];
      if (nIdx === undefined || nIdx < 0 || visitedBuf[nIdx] !== 0) {
        continue;
      }
      const neighbor = slots[nIdx];
      if (
        neighbor !== undefined &&
        neighbor.alive &&
        areSlotsStructurallyConnected(slot, dir, neighbor)
      ) {
        visitedBuf[nIdx] = 1;
        queueBuf[tail] = nIdx;
        tail += 1;
      }
    }
  }

  return result;
}

/**
 * Destroys `targetSlotIndex` and runs single-root BFS from slot 0 (0,0 Command Core).
 * Disconnected components detach from the ship and spawn independent DebrisChunk bodies.
 */
export function destroyShipSlotAndFracture(
  ship: Ship,
  targetSlotIndex: number,
  rapier: typeof RAPIER,
  rapierWorld: RAPIER.World,
  nextDebrisId: () => number,
  debrisRegistry?: DebrisColliderCallbacks,
): FractureResult {
  const slots = ship.slots;
  const target = slots[targetSlotIndex];
  if (target === undefined || !target.alive) {
    return { coreDestroyed: false, spawnedDebris: [] };
  }

  ship.detachSlotCollider(targetSlotIndex);
  ship.triggerDamageCooldown();

  ensureBfsCapacity(slots.length);
  visitedBuf.fill(0, 0, slots.length);

  const spawnedDebris: DebrisChunk[] = [];

  if (targetSlotIndex === 0) {
    for (let i = 1; i < slots.length; i += 1) {
      const slot = slots[i];
      if (slot === undefined || !slot.alive || visitedBuf[i] !== 0) {
        continue;
      }
      const group = collectConnectedComponent(ship, i);
      if (group.length > 0) {
        spawnedDebris.push(new DebrisChunk(nextDebrisId(), rapier, rapierWorld, ship.body, group, debrisRegistry, 0, ship.faction, ship.isElite));
      }
    }
    return { coreDestroyed: true, spawnedDebris };
  }

  const coreSlot = slots[0];
  if (coreSlot !== undefined && coreSlot.alive) {
    let head = 0;
    let tail = 0;
    visitedBuf[0] = 1;
    queueBuf[tail] = 0;
    tail += 1;

    while (head < tail) {
      const idx = queueBuf[head];
      head += 1;
      if (idx === undefined) {
        continue;
      }
      const slot = slots[idx];
      if (slot === undefined || !slot.alive) {
        continue;
      }
      for (let dir = 0; dir < 4; dir += 1) {
        const nIdx = slot.neighbors[dir];
        if (nIdx === undefined || nIdx < 0 || visitedBuf[nIdx] !== 0) {
          continue;
        }
        const neighbor = slots[nIdx];
        if (
          neighbor !== undefined &&
          neighbor.alive &&
          areSlotsStructurallyConnected(slot, dir, neighbor)
        ) {
          visitedBuf[nIdx] = 1;
          queueBuf[tail] = nIdx;
          tail += 1;
        }
      }
    }
  }

  const toDetach: number[] = [];
  for (let i = 1; i < slots.length; i += 1) {
    const slot = slots[i];
    if (slot === undefined || !slot.alive || visitedBuf[i] !== 0) {
      continue;
    }
    const group = collectConnectedComponent(ship, i, toDetach);
    if (group.length > 0) {
      spawnedDebris.push(new DebrisChunk(nextDebrisId(), rapier, rapierWorld, ship.body, group, debrisRegistry, 0, ship.faction, ship.isElite));
    }
  }

  for (let i = 0; i < toDetach.length; i += 1) {
    const slotIdx = toDetach[i];
    if (slotIdx !== undefined) {
      ship.detachSlotCollider(slotIdx);
    }
  }

  ship.recomputeMassProperties();
  return { coreDestroyed: false, spawnedDebris };
}
