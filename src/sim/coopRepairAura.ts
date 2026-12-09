import { COOP_REPAIR_AURA_RADIUS_M, type CoopRepairAuraLink } from '../schemas/coop';
import type { Ship } from './ship';

/** Counts living non-core repair bay blocks mounted on a ship. */
export function computeShipRepairBayCount(ship: Ship): number {
  let count = 0;
  for (let i = 0; i < ship.slots.length; i += 1) {
    const slot = ship.slots[i];
    if (slot !== undefined && slot.alive && slot.def.category !== 'core' && slot.def.regrowBonus > 0) {
      count += 1;
    }
  }
  return count;
}

function shipNeedsRepair(ship: Ship): boolean {
  let aliveCount = 0;
  for (let i = 0; i < ship.slots.length; i += 1) {
    const slot = ship.slots[i];
    if (slot === undefined) continue;
    if (slot.alive) {
      aliveCount += 1;
      if (slot.hp < slot.def.maxHp - 1e-3) return true;
    }
  }
  return aliveCount < ship.slots.length;
}

/**
 * Projects a 50 m Fleet Support Repair-Aura from allied ships mounting Repair Bays,
 * accelerating hull regrowth on nearby damaged teammates and recording visual aura links.
 */
export function stepCoopRepairAuras(
  ships: readonly Ship[],
  dt: number,
  outLinks: CoopRepairAuraLink[],
): void {
  outLinks.length = 0;
  const rSq = COOP_REPAIR_AURA_RADIUS_M * COOP_REPAIR_AURA_RADIUS_M;

  for (let i = 0; i < ships.length; i += 1) {
    const source = ships[i];
    if (source === undefined || source.faction !== 'player') continue;
    const bays = computeShipRepairBayCount(source);
    if (bays <= 0) continue;

    const bonusMult = Math.min(0.75, 0.35 + (bays - 1) * 0.2);
    const sPos = source.body.translation();

    for (let j = 0; j < ships.length; j += 1) {
      if (i === j) continue;
      const target = ships[j];
      if (target === undefined || target.faction !== 'player' || target.aiMem.isCivilian) continue;
      if (!shipNeedsRepair(target)) continue;
      const tPos = target.body.translation();
      const dx = tPos.x - sPos.x;
      const dy = tPos.y - sPos.y;
      if (dx * dx + dy * dy > rSq) continue;

      target.stepRegrowth(dt * bonusMult);
      outLinks.push({
        sourceShipId: source.id,
        targetShipId: target.id,
        fromX_M: sPos.x,
        fromY_M: sPos.y,
        toX_M: tPos.x,
        toY_M: tPos.y,
        bonusMult,
      });
    }
  }
}
