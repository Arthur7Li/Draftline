import type { CampaignShoalPlan } from '../schemas/campaign';
import type { SeededPrng } from './prng';
import {
  addShoalsToList, fillSalvageViewsPooled, harvestShoalFromList, ORB_PICKUP_RADIUS_M, pushOrbCapped,
  releaseOrbShoalSlot, SHOAL_STREAM_RADIUS_M, spawnCombatOrbs, stepShoalStreaming, swapPop,
  type InternalOrb, type InternalShoal, type MutableOrbView, type MutableShoalView,
} from './salvageCore';
import type { Ship } from './ship';
import type { ReadonlySalvageOrbView, ReadonlyShoalView } from './worldTypes';

const MAX_ORBS = 260;

/**
 * Multi-player headless Salvage & Shoal manager: streams shoal orbs near any online focus,
 * pulls orbs into nearest allied ship with personal cargo room, and shares Wreck Buoys.
 */
export class CoopSalvageManager {
  private readonly orbs: InternalOrb[] = [];
  private readonly shoals: InternalShoal[] = [];
  private readonly idRef = { nextId: 1 };
  private readonly orbViewPool: MutableOrbView[] = [];
  private readonly shoalViewPool: MutableShoalView[] = [];

  initShoals(plans: readonly CampaignShoalPlan[]): void {
    this.shoals.length = 0;
    addShoalsToList(this.shoals, plans);
  }

  addShoals(plans: readonly CampaignShoalPlan[]): void { addShoalsToList(this.shoals, plans); }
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
    return harvestShoalFromList(this.shoals, shoalId, maxR);
  }

  spawnCombatSalvage(x_M: number, y_M: number, totalValueR: number, kind: 'scrap' | 'elite', prng: SeededPrng, count = 1): void {
    spawnCombatOrbs(this.orbs, this.shoals, MAX_ORBS, this.idRef, x_M, y_M, totalValueR, kind, prng, count);
  }

  spawnWreckBuoy(x_M: number, y_M: number, valueR: number): void {
    const exactR = Math.round(valueR);
    if (exactR > 0) pushOrbCapped(this.orbs, this.shoals, MAX_ORBS, this.idRef, x_M, y_M, 0, 0, exactR, 'wreck', Number.POSITIVE_INFINITY);
  }

  stepMultiPlayer(
    dt: number, prng: SeededPrng, focusPoints: readonly { readonly x_M: number; readonly y_M: number }[],
    ships: readonly Ship[], magnetRadiusM: number,
    getShipCargoRoom: (shipId: number) => number,
    onShipPickup: (ship: Ship, valueR: number, isWreck: boolean) => number,
    harvesterCheck?: (ship: Ship) => boolean,
    onHarvesterPickup?: (shipId: number, valueR: number) => boolean,
    yieldMult = 1,
  ): void {
    stepShoalStreaming(
      this.shoals, this.orbs, MAX_ORBS, this.idRef, dt, prng,
      (shoal) => focusPoints.some((fp) => Math.hypot(shoal.x_M - fp.x_M, shoal.y_M - fp.y_M) <= SHOAL_STREAM_RADIUS_M),
    );

    const damp = Math.exp(-2.4 * dt);
    const effYield = Math.max(1, yieldMult);
    for (let i = this.orbs.length - 1; i >= 0; i -= 1) {
      const orb = this.orbs[i];
      if (orb === undefined) continue;
      if (Number.isFinite(orb.maxAgeS)) {
        orb.ageS += dt;
        if (orb.ageS >= orb.maxAgeS) {
          releaseOrbShoalSlot(orb, this.shoals, 0.5);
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
            const room = Math.max(0, getShipCargoRoom(nearestShip.id));
            if (room <= 0) continue;
            const take = Math.min(orb.valueR, Math.max(1, Math.floor(room / effYield)));
            const taken = onShipPickup(nearestShip, take, false);
            if (taken <= 0) continue;
            orb.valueR -= take;
            if (orb.valueR > 0) continue;
          }
          releaseOrbShoalSlot(orb, this.shoals, 0);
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
    fillSalvageViewsPooled(this.orbs, this.shoals, this.orbViewPool, this.shoalViewPool, outOrbs, outShoals);
  }
  clear(): void { this.orbs.length = 0; this.shoals.length = 0; }
}
