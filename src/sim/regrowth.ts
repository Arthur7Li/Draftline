import type RAPIER from '@dimforge/rapier2d-compat';
import { CELL_SIZE_M, REGROW_STEP_S } from './constants';
import type { ShipSlot } from './shipTypes';

export interface ShipRegrowthHost {
  readonly slots: readonly ShipSlot[];
  getAliveCount(): number;
  canRegrowSlot(slotIndex: number): boolean;
  attachSlotCollider(slotIndex: number): void;
  recomputeMassProperties(): void;
  bumpHullRevision(): void;
}

export interface RegrowthTimers {
  cooldownS: number;
  stepTimerS: number;
}

const cachedProbeCuboids = new Map<number, RAPIER.Cuboid>();
const probePos = { x: 0, y: 0 };

/**
 * Checks whether a candidate block footprint is free of foreign colliders (rocks, walls, debris, other ships).
 */
export function isShipSlotClearForRegrowth(
  rapier: typeof RAPIER,
  rapierWorld: RAPIER.World,
  body: RAPIER.RigidBody,
  slot: Pick<ShipSlot, 'localX_M' | 'localY_M' | 'effW' | 'effH'>,
): boolean {
  const key = slot.effW * 8 + slot.effH;
  let probe = cachedProbeCuboids.get(key);
  if (probe === undefined) {
    probe = new rapier.Cuboid(slot.effW * CELL_SIZE_M * 0.44, slot.effH * CELL_SIZE_M * 0.44);
    cachedProbeCuboids.set(key, probe);
  }
  const bodyPos = body.translation();
  const bodyRot = body.rotation();
  const cos = Math.cos(bodyRot);
  const sin = Math.sin(bodyRot);
  probePos.x = bodyPos.x + slot.localX_M * cos - slot.localY_M * sin;
  probePos.y = bodyPos.y + slot.localX_M * sin + slot.localY_M * cos;

  const hit = rapierWorld.intersectionWithShape(
    probePos,
    bodyRot,
    probe,
    undefined,
    undefined,
    undefined,
    body,
  );
  return hit === null;
}

function findNextRegrowSlot(host: ShipRegrowthHost): number {
  const slots = host.slots;
  let bestIndex = -1;
  let bestDist = Infinity;

  for (let i = 0; i < slots.length; i += 1) {
    const candidate = slots[i];
    if (candidate === undefined || candidate.alive || candidate.distFromCore >= bestDist) {
      continue;
    }
    let connected = false;
    for (let k = 0; k < candidate.neighbors.length; k += 1) {
      const nIdx = candidate.neighbors[k];
      if (nIdx !== undefined && slots[nIdx]?.alive) {
        connected = true;
        break;
      }
    }
    if (connected && host.canRegrowSlot(i)) {
      bestIndex = i;
      bestDist = candidate.distFromCore;
    }
  }

  return bestIndex;
}

export function stepShipRegrowth(
  host: ShipRegrowthHost,
  timers: RegrowthTimers,
  dt: number,
): boolean {
  const slots = host.slots;
  let flashExpired = false;
  for (let i = 0; i < slots.length; i += 1) {
    const slot = slots[i];
    if (slot !== undefined && slot.justRegrewS > 0) {
      slot.justRegrewS = Math.max(0, slot.justRegrewS - dt);
      if (slot.justRegrewS === 0) flashExpired = true;
    }
  }
  if (flashExpired) {
    host.bumpHullRevision();
  }

  let hasDamagedAlive = false;
  let regrowBonus = 0;
  for (let i = 0; i < slots.length; i += 1) {
    const slot = slots[i];
    if (slot === undefined || !slot.alive) continue;
    if (slot.hp < slot.def.maxHp) hasDamagedAlive = true;
    regrowBonus += slot.def.regrowBonus;
  }

  if (host.getAliveCount() >= slots.length && !hasDamagedAlive) {
    timers.cooldownS = 0;
    timers.stepTimerS = 0;
    return false;
  }

  if (timers.cooldownS > 0) {
    timers.cooldownS = Math.max(0, timers.cooldownS - dt);
    if (timers.cooldownS > 0) return false;
  }

  const effDt = dt * (1 + Math.min(0.8, regrowBonus));
  let repairedAlive = false;
  let visualBucketChanged = false;
  if (hasDamagedAlive) {
    for (let i = 0; i < slots.length; i += 1) {
      const slot = slots[i];
      if (slot !== undefined && slot.alive && slot.hp < slot.def.maxHp) {
        const oldBucket = Math.floor((slot.hp / slot.def.maxHp) * 5);
        slot.hp = Math.min(slot.def.maxHp, slot.hp + slot.def.maxHp * 0.14 * effDt);
        const newBucket = Math.floor((slot.hp / slot.def.maxHp) * 5);
        if (slot.hp >= slot.def.maxHp) {
          slot.justRegrewS = 0.25;
          visualBucketChanged = true;
        } else if (newBucket !== oldBucket) {
          visualBucketChanged = true;
        }
        repairedAlive = true;
      }
    }
    if (visualBucketChanged) host.bumpHullRevision();
  }

  let regrewAny = false;
  timers.stepTimerS += effDt;
  while (timers.stepTimerS >= REGROW_STEP_S && host.getAliveCount() < slots.length) {
    const nextIndex = findNextRegrowSlot(host);
    if (nextIndex < 0) {
      timers.stepTimerS = REGROW_STEP_S;
      break;
    }
    timers.stepTimerS -= REGROW_STEP_S;
    host.attachSlotCollider(nextIndex);
    const regrown = slots[nextIndex];
    if (regrown !== undefined) {
      regrown.justRegrewS = 0.35;
    }
    regrewAny = true;
  }

  if (regrewAny) {
    host.recomputeMassProperties();
  }
  return regrewAny || repairedAlive;
}

export function repairAllShipSlots(host: ShipRegrowthHost, timers: RegrowthTimers): void {
  const slots = host.slots;
  let collidersChanged = false;
  let hpChanged = false;
  for (let i = 0; i < slots.length; i += 1) {
    const slot = slots[i];
    if (slot === undefined) continue;
    if (!slot.alive) {
      host.attachSlotCollider(i);
      slot.justRegrewS = 0.35;
      collidersChanged = true;
    } else if (slot.hp < slot.def.maxHp) {
      slot.hp = slot.def.maxHp;
      slot.justRegrewS = 0.25;
      hpChanged = true;
    }
  }
  timers.cooldownS = 0;
  timers.stepTimerS = 0;
  if (collidersChanged) host.recomputeMassProperties();
  else if (hpChanged) host.bumpHullRevision();
}
