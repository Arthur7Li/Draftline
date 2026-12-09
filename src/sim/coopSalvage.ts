import type { CampaignShoalPlan, SalvageOrbKind } from '../schemas/campaign';
import type { SeededPrng } from './prng';
import type { Ship } from './ship';
import type { ReadonlySalvageOrbView, ReadonlyShoalView } from './worldTypes';

interface InternalOrb {
  readonly id: number; x_M: number; y_M: number; vx_MS: number; vy_MS: number;
  valueR: number; readonly kind: SalvageOrbKind; ageS: number; readonly maxAgeS: number;
  attractedToShipId: number | null; readonly shoalIdx: number;
}

interface InternalShoal {
  readonly id: string; readonly x_M: number; readonly y_M: number;
  readonly tier: 1 | 2 | 3; readonly richness: number;
  reserveR: number; readonly maxReserveR: number; activeOrbs: number; respawnTimerS: number;
}

const MAX_ORBS = 260;
const ORB_LIFETIME_S = 45;
const SHOAL_RESPAWN_S = 18;
const SHOAL_MAX_ORBS = 4;
const SHOAL_STREAM_RADIUS_M = 520;
const ORB_PICKUP_RADIUS_M = 6.5;

function swapPop<T>(arr: T[], idx: number): void {
  const last = arr.pop();
  if (last !== undefined && idx < arr.length) arr[idx] = last;
}

/**
 * Multi-player headless Salvage & Shoal manager: streams shoal orbs near any online focus,
 * pulls orbs into nearest allied ship with personal cargo room, and shares Wreck Buoys.
 */
export class CoopSalvageManager {
  private readonly orbs: InternalOrb[] = [];
  private readonly shoals: InternalShoal[] = [];
  private nextOrbId = 1;

  initShoals(plans: readonly CampaignShoalPlan[]): void {
    this.shoals.length = 0;
    this.addShoals(plans);
  }

  addShoals(plans: readonly CampaignShoalPlan[]): void {
    const seen = new Set(this.shoals.map((s) => s.id));
    for (let i = 0; i < plans.length; i += 1) {
      const p = plans[i];
      if (p === undefined || seen.has(p.id)) continue;
      seen.add(p.id);
      const maxReserveR = Math.round(45 * p.richness);
      this.shoals.push({
        id: p.id, x_M: p.x_M, y_M: p.y_M, tier: p.tier, richness: p.richness,
        reserveR: maxReserveR, maxReserveR, activeOrbs: 0, respawnTimerS: 0,
      });
    }
  }

  getShoals(): readonly InternalShoal[] { return this.shoals; }
  exportShoalReserves(): Array<[string, number]> { return this.shoals.map((s) => [s.id, s.reserveR]); }
  importShoalReserves(entries: readonly (readonly [string, number])[]): void {
    const map = new Map(entries);
    for (const s of this.shoals) {
      const saved = map.get(s.id);
      if (saved !== undefined) s.reserveR = Math.max(0, Math.min(s.maxReserveR, saved));
    }
  }

  harvestShoalOffscreen(shoalId: string, maxR: number): number {
    if (maxR <= 0) return 0;
    for (const shoal of this.shoals) {
      if (shoal.id === shoalId) {
        const take = Math.min(shoal.reserveR, maxR);
        shoal.reserveR = Math.max(0, shoal.reserveR - take);
        return take;
      }
    }
    return 0;
  }

  private pushOrb(
    x_M: number, y_M: number, vx_MS: number, vy_MS: number,
    valueR: number, kind: SalvageOrbKind, maxAgeS: number, shoalIdx = -1,
  ): void {
    if (valueR <= 0) return;
    if (this.orbs.length >= MAX_ORBS) {
      const oldest = this.orbs.findIndex((o) => o.kind !== 'wreck');
      if (oldest < 0) return;
      const rem = this.orbs[oldest];
      if (rem !== undefined && rem.shoalIdx >= 0 && this.shoals[rem.shoalIdx] !== undefined) {
        this.shoals[rem.shoalIdx]!.activeOrbs = Math.max(0, this.shoals[rem.shoalIdx]!.activeOrbs - 1);
      }
      swapPop(this.orbs, oldest);
    }
    this.orbs.push({ id: this.nextOrbId++, x_M, y_M, vx_MS, vy_MS, valueR, kind, ageS: 0, maxAgeS, attractedToShipId: null, shoalIdx });
    if (shoalIdx >= 0 && this.shoals[shoalIdx] !== undefined) this.shoals[shoalIdx]!.activeOrbs += 1;
  }

  spawnCombatSalvage(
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
      this.pushOrb(x_M, y_M, Math.cos(a) * spd, Math.sin(a) * spd, base + (i < rem ? 1 : 0), kind, ORB_LIFETIME_S);
    }
  }

  spawnWreckBuoy(x_M: number, y_M: number, valueR: number): void {
    const exactR = Math.round(valueR);
    if (exactR > 0) this.pushOrb(x_M, y_M, 0, 0, exactR, 'wreck', Number.POSITIVE_INFINITY);
  }

  stepMultiPlayer(
    dt: number, prng: SeededPrng, focusPoints: readonly { readonly x_M: number; readonly y_M: number }[],
    ships: readonly Ship[], magnetRadiusM: number,
    getShipCargoRoom: (shipId: number) => number,
    onShipPickup: (ship: Ship, valueR: number, isWreck: boolean) => number,
    harvesterCheck?: (ship: Ship) => boolean,
    onHarvesterPickup?: (shipId: number, valueR: number) => boolean,
  ): void {
    for (let i = 0; i < this.shoals.length; i += 1) {
      const shoal = this.shoals[i];
      if (shoal === undefined) continue;
      shoal.reserveR = Math.min(shoal.maxReserveR, shoal.reserveR + 1.8 * shoal.richness * dt);
      if (shoal.activeOrbs >= SHOAL_MAX_ORBS) continue;
      const inRange = focusPoints.some((fp) => Math.hypot(shoal.x_M - fp.x_M, shoal.y_M - fp.y_M) <= SHOAL_STREAM_RADIUS_M);
      if (!inRange) continue;
      const orbVal = Math.round(9 * shoal.richness);
      if (shoal.reserveR < orbVal) continue;
      if (shoal.activeOrbs === 0 && shoal.respawnTimerS <= 0) {
        for (let k = 0; k < 2 && shoal.reserveR >= orbVal; k += 1) {
          const a = prng.nextRange(0, Math.PI * 2); const dist = prng.nextRange(4, 14);
          shoal.reserveR -= orbVal;
          this.pushOrb(shoal.x_M + Math.cos(a) * dist, shoal.y_M + Math.sin(a) * dist, Math.cos(a) * 1.5, Math.sin(a) * 1.5, orbVal, 'shoal', ORB_LIFETIME_S * 1.6, i);
        }
        shoal.respawnTimerS = SHOAL_RESPAWN_S;
      } else {
        shoal.respawnTimerS -= dt;
        if (shoal.respawnTimerS <= 0) {
          shoal.respawnTimerS = SHOAL_RESPAWN_S;
          const a = prng.nextRange(0, Math.PI * 2); const dist = prng.nextRange(4, 15);
          shoal.reserveR -= orbVal;
          this.pushOrb(shoal.x_M + Math.cos(a) * dist, shoal.y_M + Math.sin(a) * dist, 0, 0, orbVal, 'shoal', ORB_LIFETIME_S * 1.6, i);
        }
      }
    }

    const damp = Math.exp(-2.4 * dt);
    for (let i = this.orbs.length - 1; i >= 0; i -= 1) {
      const orb = this.orbs[i];
      if (orb === undefined) continue;
      if (Number.isFinite(orb.maxAgeS)) {
        orb.ageS += dt;
        if (orb.ageS >= orb.maxAgeS) {
          if (orb.shoalIdx >= 0 && this.shoals[orb.shoalIdx] !== undefined) {
            const sh = this.shoals[orb.shoalIdx]!;
            sh.activeOrbs = Math.max(0, sh.activeOrbs - 1);
            sh.reserveR = Math.min(sh.maxReserveR, sh.reserveR + orb.valueR * 0.5);
          }
          swapPop(this.orbs, i);
          continue;
        }
      }
      orb.vx_MS *= damp; orb.vy_MS *= damp; orb.attractedToShipId = null;

      let nearestShip: Ship | null = null;
      let nearestIsHarvester = false;
      let nearestDist = Infinity;
      const effMagnet = orb.kind === 'wreck' ? Math.max(magnetRadiusM, 44) : magnetRadiusM;

      for (let s = 0; s < ships.length; s += 1) {
        const ship = ships[s];
        if (ship === undefined) continue;
        const isHarv = orb.kind === 'shoal' && harvesterCheck?.(ship) === true;
        if (!isHarv && (ship.faction !== 'player' || getShipCargoRoom(ship.id) <= 0)) continue;
        const capR = isHarv ? Math.max(effMagnet, 34) : effMagnet;
        const pos = ship.body.translation();
        const d = Math.hypot(pos.x - orb.x_M, pos.y - orb.y_M);
        if (d <= capR && d < nearestDist) { nearestDist = d; nearestShip = ship; nearestIsHarvester = isHarv; }
      }

      if (nearestShip !== null) {
        const pos = nearestShip.body.translation();
        const dist = Math.max(nearestDist, 1e-4);
        if (dist <= ORB_PICKUP_RADIUS_M) {
          if (nearestIsHarvester) {
            if (onHarvesterPickup?.(nearestShip.id, orb.valueR) !== true) continue;
          } else if (orb.kind === 'wreck') {
            const taken = onShipPickup(nearestShip, orb.valueR, true);
            orb.valueR -= taken;
            if (orb.valueR > 0) continue;
          } else {
            const taken = onShipPickup(nearestShip, orb.valueR, false);
            if (taken <= 0) continue;
          }
          if (orb.shoalIdx >= 0 && this.shoals[orb.shoalIdx] !== undefined) {
            this.shoals[orb.shoalIdx]!.activeOrbs = Math.max(0, this.shoals[orb.shoalIdx]!.activeOrbs - 1);
          }
          swapPop(this.orbs, i);
          continue;
        }
        orb.attractedToShipId = nearestShip.id;
        const pull = 125 * dt;
        orb.vx_MS += ((pos.x - orb.x_M) / dist) * pull; orb.vy_MS += ((pos.y - orb.y_M) / dist) * pull;
        const spd = Math.hypot(orb.vx_MS, orb.vy_MS);
        if (spd > 48) { orb.vx_MS = (orb.vx_MS / spd) * 48; orb.vy_MS = (orb.vy_MS / spd) * 48; }
      }
      orb.x_M += orb.vx_MS * dt; orb.y_M += orb.vy_MS * dt;
    }
  }

  exportWreckBuoys(): { x_M: number; y_M: number; valueR: number }[] {
    return this.orbs.filter((o) => o.kind === 'wreck').map((o) => ({ x_M: o.x_M, y_M: o.y_M, valueR: o.valueR }));
  }
  importWreckBuoys(buoys: readonly { readonly x_M: number; readonly y_M: number; readonly valueR: number }[]): void {
    for (const b of buoys) if (b.valueR > 0) this.spawnWreckBuoy(b.x_M, b.y_M, b.valueR);
  }
  fillViews(outOrbs: ReadonlySalvageOrbView[], outShoals: ReadonlyShoalView[]): void {
    outOrbs.length = 0;
    for (const o of this.orbs) {
      outOrbs.push({ id: o.id, x_M: o.x_M, y_M: o.y_M, vx_MS: o.vx_MS, vy_MS: o.vy_MS, valueR: o.valueR, kind: o.kind, attractedToShipId: o.attractedToShipId });
    }
    outShoals.length = 0;
    for (const s of this.shoals) {
      outShoals.push({ id: s.id, x_M: s.x_M, y_M: s.y_M, tier: s.tier, richness: s.richness, activeOrbs: s.activeOrbs });
    }
  }
  clear(): void { this.orbs.length = 0; this.shoals.length = 0; }
}
