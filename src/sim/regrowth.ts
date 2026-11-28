import { REGROW_STEP_S } from './constants';
import { areSlotsStructurallyConnected, type ShipSlot } from './shipTypes';

export interface ShipRegrowthHost {
  readonly slots: readonly ShipSlot[];
  getAliveCount(): number;
  attachSlotCollider(slotIndex: number): void;
  recomputeMassProperties(): void;
}

export interface RegrowthTimers {
  cooldownS: number;
  stepTimerS: number;
}

function findNextRegrowSlot(slots: readonly ShipSlot[]): number {
  let bestIndex = -1;
  let bestDist = Infinity;

  for (let i = 0; i < slots.length; i += 1) {
    const candidate = slots[i];
    if (candidate === undefined || candidate.alive || candidate.distFromCore >= bestDist) {
      continue;
    }
    for (let dir = 0; dir < 4; dir += 1) {
      const nIdx = candidate.neighbors[dir];
      if (nIdx === undefined || nIdx < 0) {
        continue;
      }
      const neighbor = slots[nIdx];
      if (
        neighbor !== undefined &&
        neighbor.alive &&
        areSlotsStructurallyConnected(candidate, dir, neighbor)
      ) {
        bestIndex = i;
        bestDist = candidate.distFromCore;
        break;
      }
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
  for (let i = 0; i < slots.length; i += 1) {
    const slot = slots[i];
    if (slot !== undefined && slot.justRegrewS > 0) {
      slot.justRegrewS = Math.max(0, slot.justRegrewS - dt);
    }
  }

  if (host.getAliveCount() >= slots.length) {
    timers.cooldownS = 0;
    timers.stepTimerS = 0;
    return false;
  }

  if (timers.cooldownS > 0) {
    timers.cooldownS = Math.max(0, timers.cooldownS - dt);
    if (timers.cooldownS > 0) {
      return false;
    }
  }

  let regrewAny = false;
  timers.stepTimerS += dt;
  while (timers.stepTimerS >= REGROW_STEP_S && host.getAliveCount() < slots.length) {
    timers.stepTimerS -= REGROW_STEP_S;
    const nextIndex = findNextRegrowSlot(slots);
    if (nextIndex < 0) {
      break;
    }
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
  return regrewAny;
}

export function repairAllShipSlots(host: ShipRegrowthHost, timers: RegrowthTimers): void {
  const slots = host.slots;
  let changed = false;
  for (let i = 0; i < slots.length; i += 1) {
    const slot = slots[i];
    if (slot !== undefined && !slot.alive) {
      host.attachSlotCollider(i);
      slot.justRegrewS = 0.35;
      changed = true;
    }
  }
  timers.cooldownS = 0;
  timers.stepTimerS = 0;
  if (changed) {
    host.recomputeMassProperties();
  }
}
