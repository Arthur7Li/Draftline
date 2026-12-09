import type { ShipBlueprint } from '../schemas/blueprint';

export interface CoopThreatScaling {
  readonly onlinePlayers: number;
  readonly maxActiveAiShips: number;
  readonly extraPatrolEscorts: number;
  readonly extraCounterAttackEscorts: number;
  readonly maxConcurrentCounterAttacks: number;
}

/** Computes dynamic enemy bubble caps & escort counts scaled to currently online players. */
export function computeCoopThreatScaling(onlinePlayerCount: number): CoopThreatScaling {
  const n = Math.max(1, Math.floor(onlinePlayerCount));
  return {
    onlinePlayers: n,
    maxActiveAiShips: Math.min(38, 18 + (n - 1) * 7),
    extraPatrolEscorts: n <= 1 ? 0 : n === 2 ? 1 : 2,
    extraCounterAttackEscorts: n <= 1 ? 0 : Math.min(3, n - 1),
    maxConcurrentCounterAttacks: n <= 1 ? 1 : Math.min(3, Math.ceil(n / 2)),
  };
}

/** Appends extra escort ships drawn from trailing fleet roster entries for multi-player scaling. */
export function scaleCoopFleetBlueprints(
  base: readonly ShipBlueprint[],
  extraEscorts: number,
): ShipBlueprint[] {
  const out = [...base];
  if (extraEscorts <= 0 || base.length === 0) return out;
  const escortPool = base.length > 1 ? base.slice(1) : base;
  for (let i = 0; i < extraEscorts; i += 1) {
    const bp = escortPool[i % escortPool.length];
    if (bp !== undefined) out.push(bp);
  }
  return out;
}
