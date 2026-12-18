import type { CampaignShoalPlan } from '../schemas/campaign';
import type { CampaignProgression } from './campaignProgression';
import type { SeededPrng } from './prng';
import {
  addShoalsToList, fillSalvageViewsPooled, harvestShoalFromList, ORB_PICKUP_RADIUS_M, pushOrbCapped,
  releaseOrbShoalSlot, SHOAL_STREAM_RADIUS_M, spawnCombatOrbs, stepShoalStreaming, swapPop,
  type InternalOrb, type InternalShoal, type MutableOrbView, type MutableShoalView,
} from './salvageCore';
import type { Ship } from './ship';
import type { ReadonlySalvageOrbView, ReadonlyShoalView } from './worldTypes';

const MAX_ORBS = 220;

/**
 * Pooled headless Salvage Orb & Resource Shoal manager:
 * spawns block/core/shoal/wreck salvage, pulls orbs magnetically into allied hulls,
 * and deposits Salvage (R) into CampaignProgression with zero Rapier overhead.
 */
export class SalvageManager {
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
    for (let i = 0; i < this.shoals.length; i += 1) {
      const s = this.shoals[i];
      const saved = s !== undefined ? map.get(s.id) : undefined;
      if (s !== undefined && saved !== undefined) s.reserveR = Math.max(0, Math.min(s.maxReserveR, saved));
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

  step(
    dt: number, prng: SeededPrng, focusX_M: number, focusY_M: number,
    ships: readonly Ship[], progression: CampaignProgression,
    harvesterCheck?: (ship: Ship) => boolean,
    onHarvesterPickup?: (shipId: number, valueR: number) => boolean,
  ): void {
    stepShoalStreaming(
      this.shoals, this.orbs, MAX_ORBS, this.idRef, dt, prng,
      (shoal) => Math.hypot(shoal.x_M - focusX_M, shoal.y_M - focusY_M) <= SHOAL_STREAM_RADIUS_M,
    );

    const magnetR = progression.getMagnetRadiusM();
    const yieldMult = Math.max(1, progression.getSalvageYieldMult());
    const damp = Math.exp(-2.4 * dt);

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
      const room = Math.max(0, progression.getCargoCapR() - progression.getUnbankedR());
      let nearestShip: Ship | null = null;
      let nearestIsHarvester = false;
      let nearestDist = Infinity;
      const effMagnet = orb.kind === 'wreck' ? Math.max(magnetR, 44) : magnetR;
      const canPlayerAttract = room > 0;

      for (let s = 0; s < ships.length; s += 1) {
        const ship = ships[s];
        if (ship === undefined) continue;
        const isHarv = orb.kind === 'shoal' && harvesterCheck?.(ship) === true;
        if (!isHarv && (!canPlayerAttract || ship.faction !== 'player')) continue;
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
            if (room <= 0) continue;
            const take = Math.min(orb.valueR, room);
            progression.addSalvageR(take, false);
            orb.valueR -= take;
            if (orb.valueR > 0) {
              progression.wreckBuoy = { x_M: Math.round(orb.x_M), y_M: Math.round(orb.y_M), valueR: orb.valueR };
              continue;
            }
          } else {
            if (room <= 0) continue;
            const maxRaw = Math.max(1, Math.floor(room / yieldMult));
            const take = Math.min(orb.valueR, maxRaw);
            progression.addSalvageR(take, true);
            orb.valueR -= take;
            if (orb.valueR > 0) continue;
          }
          const wasWreck = orb.kind === 'wreck';
          releaseOrbShoalSlot(orb, this.shoals, 0);
          swapPop(this.orbs, i);
          if (wasWreck && !nearestIsHarvester) {
            const nextWreck = this.orbs.find((o) => o.kind === 'wreck');
            progression.wreckBuoy = nextWreck !== undefined ? { x_M: Math.round(nextWreck.x_M), y_M: Math.round(nextWreck.y_M), valueR: nextWreck.valueR } : null;
          }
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
