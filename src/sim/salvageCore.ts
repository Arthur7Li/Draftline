import type { CampaignShoalPlan, SalvageOrbKind } from '../schemas/campaign';
import type { SeededPrng } from './prng';
import type { ReadonlySalvageOrbView, ReadonlyShoalView } from './worldTypes';

export interface InternalOrb {
  readonly id: number;
  x_M: number;
  y_M: number;
  vx_MS: number;
  vy_MS: number;
  valueR: number;
  readonly kind: SalvageOrbKind;
  ageS: number;
  readonly maxAgeS: number;
  attractedToShipId: number | null;
  readonly shoalIdx: number;
}

export interface InternalShoal {
  readonly id: string;
  readonly x_M: number;
  readonly y_M: number;
  readonly tier: 1 | 2 | 3;
  readonly richness: number;
  reserveR: number;
  readonly maxReserveR: number;
  activeOrbs: number;
  respawnTimerS: number;
}

export interface MutableOrbView {
  id: number; x_M: number; y_M: number; vx_MS: number; vy_MS: number;
  valueR: number; kind: SalvageOrbKind; attractedToShipId: number | null;
}

export interface MutableShoalView {
  id: string; x_M: number; y_M: number; tier: 1 | 2 | 3; richness: number; activeOrbs: number;
}

export const ORB_LIFETIME_S = 45;
export const SHOAL_RESPAWN_S = 18;
export const SHOAL_MAX_ORBS = 4;
export const SHOAL_STREAM_RADIUS_M = 520;
export const ORB_PICKUP_RADIUS_M = 6.5;

export function swapPop<T>(arr: T[], idx: number): void {
  const last = arr.pop();
  if (last !== undefined && idx < arr.length) arr[idx] = last;
}

export function addShoalsToList(shoals: InternalShoal[], plans: readonly CampaignShoalPlan[]): void {
  const existing = new Set(shoals.map((s) => s.id));
  for (let i = 0; i < plans.length; i += 1) {
    const p = plans[i];
    if (p === undefined || existing.has(p.id)) continue;
    existing.add(p.id);
    const maxReserveR = Math.round(45 * p.richness);
    shoals.push({
      id: p.id, x_M: p.x_M, y_M: p.y_M, tier: p.tier, richness: p.richness,
      reserveR: maxReserveR, maxReserveR, activeOrbs: 0, respawnTimerS: 0,
    });
  }
}

export function harvestShoalFromList(shoals: readonly InternalShoal[], shoalId: string, maxR: number): number {
  if (maxR <= 0) return 0;
  for (let i = 0; i < shoals.length; i += 1) {
    const shoal = shoals[i];
    if (shoal !== undefined && shoal.id === shoalId) {
      const take = Math.min(shoal.reserveR, maxR);
      shoal.reserveR = Math.max(0, shoal.reserveR - take);
      return take;
    }
  }
  return 0;
}

export function releaseOrbShoalSlot(orb: InternalOrb, shoals: readonly InternalShoal[], refundRatio: number): void {
  if (orb.shoalIdx < 0) return;
  const sh = shoals[orb.shoalIdx];
  if (sh === undefined) return;
  sh.activeOrbs = Math.max(0, sh.activeOrbs - 1);
  if (refundRatio > 0) sh.reserveR = Math.min(sh.maxReserveR, sh.reserveR + orb.valueR * refundRatio);
}

/** Pushes an orb while enforcing FIFO non-wreck eviction; always admits wreck buoys cleanly. */
export function pushOrbCapped(
  orbs: InternalOrb[], shoals: readonly InternalShoal[], maxOrbs: number, idRef: { nextId: number },
  x_M: number, y_M: number, vx_MS: number, vy_MS: number,
  valueR: number, kind: SalvageOrbKind, maxAgeS: number, shoalIdx = -1,
): boolean {
  if (valueR <= 0) return false;
  if (orbs.length >= maxOrbs) {
    let oldestIdx = -1;
    let oldestAge = -1;
    for (let i = 0; i < orbs.length; i += 1) {
      const o = orbs[i];
      if (o !== undefined && o.kind !== 'wreck' && o.ageS >= oldestAge) {
        oldestAge = o.ageS;
        oldestIdx = i;
      }
    }
    if (oldestIdx >= 0) {
      const rem = orbs[oldestIdx];
      if (rem !== undefined) releaseOrbShoalSlot(rem, shoals, 0.5);
      swapPop(orbs, oldestIdx);
    } else if (kind !== 'wreck') {
      return false;
    }
  }
  orbs.push({ id: idRef.nextId++, x_M, y_M, vx_MS, vy_MS, valueR, kind, ageS: 0, maxAgeS, attractedToShipId: null, shoalIdx });
  const sh = shoalIdx >= 0 ? shoals[shoalIdx] : undefined;
  if (sh !== undefined) sh.activeOrbs += 1;
  return true;
}

export function spawnCombatOrbs(
  orbs: InternalOrb[], shoals: readonly InternalShoal[], maxOrbs: number, idRef: { nextId: number },
  x_M: number, y_M: number, totalValueR: number, kind: 'scrap' | 'elite', prng: SeededPrng, count = 1,
): void {
  const exactTotal = Math.round(totalValueR);
  if (exactTotal <= 0) return;
  const orbsToSpawn = Math.max(1, Math.min(exactTotal, count));
  const base = Math.floor(exactTotal / orbsToSpawn);
  const rem = exactTotal - base * orbsToSpawn;
  for (let i = 0; i < orbsToSpawn; i += 1) {
    const a = prng.nextRange(0, Math.PI * 2);
    const spd = prng.nextRange(3, 8.5);
    pushOrbCapped(orbs, shoals, maxOrbs, idRef, x_M, y_M, Math.cos(a) * spd, Math.sin(a) * spd, base + (i < rem ? 1 : 0), kind, ORB_LIFETIME_S);
  }
}

export function stepShoalStreaming(
  shoals: readonly InternalShoal[], orbs: InternalOrb[], maxOrbs: number, idRef: { nextId: number },
  dt: number, prng: SeededPrng, isInRange: (s: InternalShoal) => boolean,
): void {
  for (let i = 0; i < shoals.length; i += 1) {
    const shoal = shoals[i];
    if (shoal === undefined) continue;
    shoal.reserveR = Math.min(shoal.maxReserveR, shoal.reserveR + 1.8 * shoal.richness * dt);
    if (shoal.activeOrbs >= SHOAL_MAX_ORBS || !isInRange(shoal)) continue;
    const orbVal = Math.round(9 * shoal.richness);
    if (shoal.reserveR < orbVal) continue;
    if (shoal.activeOrbs === 0 && shoal.respawnTimerS <= 0) {
      for (let k = 0; k < 2 && shoal.reserveR >= orbVal; k += 1) {
        const a = prng.nextRange(0, Math.PI * 2);
        const dist = prng.nextRange(4, 14);
        if (pushOrbCapped(orbs, shoals, maxOrbs, idRef, shoal.x_M + Math.cos(a) * dist, shoal.y_M + Math.sin(a) * dist, Math.cos(a) * 1.5, Math.sin(a) * 1.5, orbVal, 'shoal', ORB_LIFETIME_S * 1.6, i)) {
          shoal.reserveR -= orbVal;
        }
      }
      shoal.respawnTimerS = SHOAL_RESPAWN_S;
    } else {
      shoal.respawnTimerS -= dt;
      if (shoal.respawnTimerS <= 0) {
        shoal.respawnTimerS = SHOAL_RESPAWN_S;
        const a = prng.nextRange(0, Math.PI * 2);
        const dist = prng.nextRange(4, 15);
        if (pushOrbCapped(orbs, shoals, maxOrbs, idRef, shoal.x_M + Math.cos(a) * dist, shoal.y_M + Math.sin(a) * dist, 0, 0, orbVal, 'shoal', ORB_LIFETIME_S * 1.6, i)) {
          shoal.reserveR -= orbVal;
        }
      }
    }
  }
}

export function fillSalvageViewsPooled(
  orbs: readonly InternalOrb[], shoals: readonly InternalShoal[],
  orbPool: MutableOrbView[], shoalPool: MutableShoalView[],
  outOrbs: ReadonlySalvageOrbView[], outShoals: ReadonlyShoalView[],
): void {
  outOrbs.length = 0;
  for (let i = 0; i < orbs.length; i += 1) {
    const o = orbs[i]; if (o === undefined) continue;
    let v = orbPool[i];
    if (v === undefined) { v = { id: 0, x_M: 0, y_M: 0, vx_MS: 0, vy_MS: 0, valueR: 0, kind: o.kind, attractedToShipId: null }; orbPool[i] = v; }
    v.id = o.id; v.x_M = o.x_M; v.y_M = o.y_M; v.vx_MS = o.vx_MS; v.vy_MS = o.vy_MS;
    v.valueR = o.valueR; v.kind = o.kind; v.attractedToShipId = o.attractedToShipId;
    outOrbs.push(v);
  }
  outShoals.length = 0;
  for (let i = 0; i < shoals.length; i += 1) {
    const s = shoals[i]; if (s === undefined) continue;
    let v = shoalPool[i];
    if (v === undefined) { v = { id: s.id, x_M: 0, y_M: 0, tier: s.tier, richness: 0, activeOrbs: 0 }; shoalPool[i] = v; }
    v.id = s.id; v.x_M = s.x_M; v.y_M = s.y_M; v.tier = s.tier; v.richness = s.richness; v.activeOrbs = s.activeOrbs;
    outShoals.push(v);
  }
}
