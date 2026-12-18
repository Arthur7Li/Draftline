import { isHarvesterBlueprintId } from '../data/blocks';
import { getFactionPortDoctrine, getPortTypeSpec } from '../data/portSpecs';
import { DEFAULT_PORT_PRIORITY_ORDER, type PortDistributionMode, type PortType } from '../schemas/campaign';
import type { MutablePortRecord } from './arena';
import { lookupBlueprintById, type FleetRecord } from './campaignBubble';
import type { CampaignProgression } from './campaignProgression';
import {
  applyConvoyArrivalEffects, distributeTreasuryUpgrades, settleTradeRevenue,
  sumRevenueWindow, type RevenueEvent, type TreasuryState,
} from './portUpgrades';
import type { SeededPrng } from './prng';
import type { SalvageManager } from './salvage';

export type LogisticsSalvageHost = Pick<SalvageManager, 'getShoals' | 'harvestShoalOffscreen' | 'spawnCombatSalvage'>;
import type { Ship } from './ship';
import type { ReadonlyPortNetworkView } from './worldTypes';

const MAX_HARVESTERS_PER_FACTION = 10;
const MAX_CONVOYS_PER_FACTION = 3;

/**
 * Manages Trade Port Salvage Harvesters, Inter-Port Supply Convoys,
 * Player/Home Port revenue splitting (<= 90% Player), and Port Leveling delegation.
 */
export class PortLogistics {
  private playerTaxShare = 0.5;
  private distributionMode: PortDistributionMode = 'priority';
  private priorityOrder: PortType[] = [...DEFAULT_PORT_PRIORITY_ORDER];
  private readonly treasury: TreasuryState = { alliedTreasuryC: 0, enemyTreasuryC: 0 };
  private readonly playerLog: RevenueEvent[] = [];
  private readonly treasuryLog: RevenueEvent[] = [];
  private macroTimerS = 1.0;
  private upgradeTimerS = 2.0;
  private nextFleetSeq = 1;

  getPlayerTaxShare(): number { return this.playerTaxShare; } getAlliedTreasuryC(): number { return this.treasury.alliedTreasuryC; }
  getEnemyTreasuryC(): number { return this.treasury.enemyTreasuryC; } addAlliedTreasuryForTest(c: number): void { this.treasury.alliedTreasuryC += Math.max(0, c); }
  exportState() {
    return {
      playerTaxShare: this.playerTaxShare, distributionMode: this.distributionMode, priorityOrder: [...this.priorityOrder],
      alliedTreasuryC: this.treasury.alliedTreasuryC, enemyTreasuryC: this.treasury.enemyTreasuryC, nextFleetSeq: this.nextFleetSeq,
    };
  }
  importState(s: ReturnType<PortLogistics['exportState']>): void {
    this.setPlayerTaxShare(s.playerTaxShare); this.setUpgradePolicy(s.distributionMode, s.priorityOrder);
    this.treasury.alliedTreasuryC = s.alliedTreasuryC; this.treasury.enemyTreasuryC = s.enemyTreasuryC; this.nextFleetSeq = s.nextFleetSeq;
  }

  setPlayerTaxShare(share: number): void {
    if (!Number.isFinite(share)) return;
    this.playerTaxShare = Math.max(0, Math.min(0.9, Math.round(share * 100) / 100));
  }

  setUpgradePolicy(mode: PortDistributionMode, priorityOrder?: readonly PortType[]): void {
    this.distributionMode = mode;
    if (priorityOrder !== undefined) {
      const next: PortType[] = [];
      for (const p of priorityOrder) {
        if ((p === 'trade' || p === 'shipyard' || p === 'defense' || p === 'home') && !next.includes(p)) next.push(p);
      }
      for (const p of DEFAULT_PORT_PRIORITY_ORDER) {
        if (!next.includes(p)) next.push(p);
      }
      this.priorityOrder = next;
    }
  }

  readonly canHarvesterAccept = (ship: Ship, fleets: readonly FleetRecord[]): boolean => {
    if (!ship.aiMem.isCivilian || !isHarvesterBlueprintId(ship.blueprint.id)) return false;
    for (let i = 0; i < fleets.length; i += 1) {
      const f = fleets[i];
      if (f !== undefined && f.missionType === 'harvester' && f.activeShipIds.includes(ship.id)) {
        return (f.cargoR ?? 0) < (f.cargoCapR ?? 60);
      }
    }
    return false;
  };

  tryPickupOrbForHarvester(fleets: readonly FleetRecord[], shipId: number, valueR: number): boolean {
    for (let i = 0; i < fleets.length; i += 1) {
      const f = fleets[i];
      if (f === undefined || f.missionType !== 'harvester' || !f.activeShipIds.includes(shipId)) continue;
      const cap = f.cargoCapR ?? 60;
      const cur = f.cargoR ?? 0;
      if (cur >= cap) return false;
      f.cargoR = Math.min(cap, cur + valueR);
      if (f.cargoR >= cap) f.harvesterPhase = 'returning';
      return true;
    }
    return false;
  }

  onFleetShipDestroyed(
    ship: Ship, wx_M: number, wy_M: number, fleets: readonly FleetRecord[],
    salvage: LogisticsSalvageHost, prng: SeededPrng,
  ): void {
    for (let i = 0; i < fleets.length; i += 1) {
      const f = fleets[i];
      if (f === undefined || !f.activeShipIds.includes(ship.id)) continue;
      if (f.missionType === 'convoy' && !ship.aiMem.isCivilian && f.activeShipIds.length > 1) break;
      const dropR = f.missionType === 'harvester' ? (f.cargoR ?? 0) : f.missionType === 'convoy' ? (f.convoyManifestR ?? 0) : 0;
      const exactR = Math.round(dropR);
      if (exactR > 0) {
        const orbCount = Math.min(5, Math.max(1, Math.ceil(exactR / 15)));
        salvage.spawnCombatSalvage(wx_M, wy_M, exactR, 'elite', prng, orbCount);
        f.cargoR = 0;
        f.convoyManifestR = 0;
      }
      break;
    }
  }

  getNetworkView(simTimeS: number): ReadonlyPortNetworkView {
    return {
      playerTaxShare: this.playerTaxShare, distributionMode: this.distributionMode, priorityOrder: this.priorityOrder.slice(),
      alliedTreasuryC: Math.round(this.treasury.alliedTreasuryC),
      playerTradeRateCPerMin: sumRevenueWindow(this.playerLog, simTimeS), treasuryRateCPerMin: sumRevenueWindow(this.treasuryLog, simTimeS),
    };
  }
  step(
    dt: number, simTimeS: number, ports: MutablePortRecord[], fleets: FleetRecord[],
    salvage: LogisticsSalvageHost, progression: CampaignProgression, prng: SeededPrng,
    removeShip: (shipId: number) => boolean, bumpPortRevision: () => void,
  ): void {
    this.stepHarvestersAndConvoys(dt, simTimeS, ports, fleets, salvage, progression, removeShip);
    this.macroTimerS -= dt;
    if (this.macroTimerS <= 0) { this.macroTimerS = 1.0; this.maintainTradeFleets(1.0, ports, fleets, salvage, prng); }
    this.upgradeTimerS -= dt;
    if (this.upgradeTimerS <= 0) {
      this.upgradeTimerS = 2.0;
      distributeTreasuryUpgrades('player', ports, this.treasury, this.distributionMode, this.priorityOrder, progression, simTimeS, bumpPortRevision);
      distributeTreasuryUpgrades('enemy', ports, this.treasury, this.distributionMode, this.priorityOrder, progression, simTimeS, bumpPortRevision);
      for (let i = fleets.length - 1; i >= 0; i -= 1) {
        const fl = fleets[i];
        if (
          fl !== undefined && fl.state === 'cleared' && fl.activeShipIds.length === 0
          && (fl.missionType !== 'patrol' || fl.id.startsWith('yard_') || fl.id.startsWith('counter_attack_') || fl.id.startsWith('grand_armada_'))
        ) fleets.splice(i, 1);
      }
    }
  }

  private stepHarvestersAndConvoys(
    dt: number, simTimeS: number, ports: readonly MutablePortRecord[], fleets: FleetRecord[],
    salvage: LogisticsSalvageHost, progression: CampaignProgression, removeShip: (id: number) => boolean,
  ): void {
    const shoals = salvage.getShoals();
    for (let i = 0; i < fleets.length; i += 1) {
      const f = fleets[i];
      if (f === undefined || f.state === 'cleared') continue;
      if (f.missionType === 'convoy') {
        if ((f.convoyManifestR ?? 0) <= 0) {
          for (const id of f.activeShipIds) removeShip(id);
          f.activeShipIds = []; f.state = 'cleared'; continue;
        }
        let dest = ports.find((p) => p.id === f.targetPortId);
        if (dest === undefined || dest.faction !== f.faction) {
          dest = pickConvoyDest(f.homePortId, f.faction, ports, f.targetPortId);
          if (dest !== undefined) f.targetPortId = dest.id;
          else {
            for (const id of f.activeShipIds) removeShip(id);
            f.activeShipIds = []; f.state = 'cleared'; continue;
          }
        }
        f.targetX_M = dest.x_M; f.targetY_M = dest.y_M;
        if (Math.hypot(f.x_M - dest.x_M, f.y_M - dest.y_M) <= dest.radius_M + 18) {
          applyConvoyArrivalEffects(f, dest, this.playerTaxShare, this.treasury, this.playerLog, this.treasuryLog, progression, simTimeS, removeShip);
        }
        continue;
      }
      if (f.missionType !== 'harvester') continue;
      const home = ports.find((p) => p.id === f.homePortId);
      if (home === undefined || home.faction !== f.faction) {
        for (const id of f.activeShipIds) removeShip(id);
        f.activeShipIds = []; f.state = 'cleared'; continue;
      }

      const cap = f.cargoCapR ?? 60;
      const cargo = f.cargoR ?? 0;
      const phase = f.harvesterPhase ?? 'to_shoal';
      if (phase === 'returning') {
        f.targetX_M = home.x_M; f.targetY_M = home.y_M;
        if (Math.hypot(f.x_M - home.x_M, f.y_M - home.y_M) <= home.radius_M + 16) {
          settleTradeRevenue(home, cargo, this.playerTaxShare, this.treasury, this.playerLog, this.treasuryLog, progression, simTimeS);
          f.cargoR = 0; f.harvesterPhase = 'to_shoal'; f.targetShoalId = undefined;
        }
        continue;
      }
      let shoal = shoals.find((s) => s.id === f.targetShoalId);
      if (shoal === undefined || (phase === 'to_shoal' && shoal.reserveR < 4)) {
        shoal = findBestShoal(home.x_M, home.y_M, shoals);
        f.targetShoalId = shoal?.id;
      }
      if (shoal === undefined) { f.harvesterPhase = cargo > 0 ? 'returning' : 'to_shoal'; continue; }
      f.targetX_M = shoal.x_M; f.targetY_M = shoal.y_M;
      const dist = Math.hypot(f.x_M - shoal.x_M, f.y_M - shoal.y_M);
      if (phase === 'to_shoal' && dist <= 28) f.harvesterPhase = 'harvesting';
      if (f.harvesterPhase === 'harvesting') {
        if (dist > 40) { f.harvesterPhase = 'to_shoal'; continue; }
        const rate = f.state === 'dormant' ? 12 : 6;
        const gained = salvage.harvestShoalOffscreen(shoal.id, Math.min(cap - cargo, rate * dt));
        f.cargoR = Math.min(cap, cargo + gained);
        if (f.cargoR >= cap - 0.5 || (gained <= 0.01 && shoal.activeOrbs === 0)) f.harvesterPhase = 'returning';
      }
    }
  }

  private maintainTradeFleets(
    dt: number, ports: readonly MutablePortRecord[], fleets: FleetRecord[],
    salvage: LogisticsSalvageHost, prng: SeededPrng,
  ): void {
    const shoals = salvage.getShoals();
    for (let i = 0; i < ports.length; i += 1) {
      const p = ports[i];
      if (p === undefined) continue;
      if (p.convoyBonusTimerS > 0) {
        p.convoyBonusTimerS = Math.max(0, p.convoyBonusTimerS - dt);
        if (p.convoyBonusTimerS === 0) p.convoyBonusStacks = 0;
      }
      if (p.faction === 'neutral' || p.portType !== 'trade') continue;

      const doc = getFactionPortDoctrine(p.arsenalFaction);
      const spec = getPortTypeSpec('trade');
      const liveH = fleets.filter((f) => f.missionType === 'harvester' && f.homePortId === p.id && f.state !== 'cleared').length;
      const factionH = fleets.filter((f) => f.missionType === 'harvester' && f.faction === p.faction && f.state !== 'cleared').length;
      p.harvesterTimerS -= dt;
      if (liveH < spec.harvesterCountByTier[p.tier] && factionH < MAX_HARVESTERS_PER_FACTION && p.harvesterTimerS <= 0 && shoals.length > 0) {
        p.harvesterTimerS = 35;
        const bestShoal = findBestShoal(p.x_M, p.y_M, shoals);
        const angle = bestShoal !== undefined ? Math.atan2(bestShoal.y_M - p.y_M, bestShoal.x_M - p.x_M) : prng.nextRange(0, Math.PI * 2);
        fleets.push({
          id: `harvester_${this.nextFleetSeq++}`, name: `${p.name} Tender`, faction: p.faction, arsenalFaction: p.arsenalFaction, isElite: false, tier: p.tier,
          waypoints: [{ x_M: p.x_M, y_M: p.y_M }], blueprints: [lookupBlueprintById(doc.harvesterBlueprintId)],
          activeShipIds: [], x_M: p.x_M + Math.cos(angle) * 24, y_M: p.y_M + Math.sin(angle) * 24, headingRad: angle,
          wpIndex: 0, state: 'dormant', respawnTimerS: 0, missionType: 'harvester',
          homePortId: p.id, targetShoalId: bestShoal?.id, targetX_M: bestShoal?.x_M ?? p.x_M, targetY_M: bestShoal?.y_M ?? p.y_M,
          harvesterPhase: 'to_shoal', cargoR: 0, cargoCapR: spec.harvesterCargoCapByTier[p.tier], flagshipAlive: false, flagshipShipId: null,
        });
      }

      p.convoyTimerS -= dt;
      const factionConvoys = fleets.filter((f) => f.missionType === 'convoy' && f.faction === p.faction && f.state !== 'cleared').length;
      if (p.convoyTimerS <= 0 && factionConvoys < MAX_CONVOYS_PER_FACTION) {
        p.convoyTimerS = 75;
        const dest = pickConvoyDest(p.id, p.faction, ports);
        if (dest !== undefined) {
          fleets.push({
            id: `convoy_${this.nextFleetSeq++}`, name: `${p.name} Convoy`, faction: p.faction, arsenalFaction: p.arsenalFaction, isElite: false, tier: p.tier,
            waypoints: [{ x_M: dest.x_M, y_M: dest.y_M }], blueprints: doc.convoyEscortByTier[p.tier].map(lookupBlueprintById),
            activeShipIds: [], x_M: p.x_M, y_M: p.y_M, headingRad: Math.atan2(dest.y_M - p.y_M, dest.x_M - p.x_M),
            wpIndex: 0, state: 'dormant', respawnTimerS: 0, missionType: 'convoy', homePortId: p.id,
            targetPortId: dest.id, targetX_M: dest.x_M, targetY_M: dest.y_M,
            convoyManifestR: 25 * p.tier, flagshipAlive: false, flagshipShipId: null,
          });
        }
      }
    }
  }
}

function pickConvoyDest(
  originId: string | undefined, faction: 'player' | 'enemy', ports: readonly MutablePortRecord[], excludeId?: string,
): MutablePortRecord | undefined {
  const rank: Record<PortType, number> = { trade: 0, shipyard: 1, defense: 2, home: 3 };
  let best: MutablePortRecord | undefined;
  let bestScore = Infinity;
  for (const p of ports) {
    if (p.faction !== faction || p.id === originId || p.id === excludeId) continue;
    const score = rank[p.portType] * 10 - (p.tier < 3 ? 1 : 0);
    if (score < bestScore) { bestScore = score; best = p; }
  }
  return best ?? ports.find((p) => p.faction === faction && p.id !== originId && p.id !== excludeId);
}

function findBestShoal<T extends { readonly id: string; readonly x_M: number; readonly y_M: number; readonly reserveR: number }>(
  x: number, y: number, shoals: readonly T[],
): T | undefined {
  let best: T | undefined;
  let bestScore = Infinity;
  let fallback: T | undefined;
  let fallbackDist = Infinity;
  for (let i = 0; i < shoals.length; i += 1) {
    const s = shoals[i];
    if (s === undefined) continue;
    const d = Math.hypot(s.x_M - x, s.y_M - y);
    if (d < fallbackDist) { fallbackDist = d; fallback = s; }
    if (d > 1400) continue;
    const score = d + (s.reserveR < 4 ? 1200 : 0);
    if (score < bestScore) { bestScore = score; best = s; }
  }
  return best ?? fallback;
}
