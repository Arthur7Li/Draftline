import { getFactionPack } from '../data/blocks';
import { getPortTypeSpec, PORT_CONVOY_BONUS_PER_STACK } from '../data/portSpecs';
import type { BlockDef } from '../schemas/block';
import type { ShipBlueprint } from '../schemas/blueprint';
import type { AdmiraltyUpgradeId, CampaignWorldPlan } from '../schemas/campaign';
import type { CampaignSave } from '../schemas/campaignSave';
import type { MutablePortRecord } from './arena';
import { computeBlueprintPoints } from './blueprintStats';
import {
  fillFleetBlipViews, lookupBlueprintById, reconcileActiveBubble, stepFleetRecords,
  type BubbleHost, type FleetRecord,
} from './campaignBubble';
import { createAlliedGarrisonFleet, findNearestAlliedPort, isEnemyWithinRadius, stepPortCaptureAndDocking } from './campaignPorts';
import { CampaignProgression, type RefitValidation } from './campaignProgression';
import { hydrateCampaignSave } from './campaignSave';
import { CampaignStrategy } from './campaignStrategy';
import { CampaignVictoryTracker } from './campaignVictory';
import type { InternalProjectile } from './ordnance';
import { hitPortTurretAlongSegment, stepPortDefenses } from './portDefenses';
import { PortEcosystem } from './portEcosystem';
import { PortLogistics } from './portLogistics';
import type { SeededPrng } from './prng';
import { SalvageManager } from './salvage';
import type { Ship } from './ship';
import type { FactionId } from './shipTypes';
import type { ProjectileSpawnParams } from './turrets';
import type { ReadonlyActiveCaptureView, ReadonlyFleetBlipView, ReadonlyObstacleView, ReadonlyPortView } from './worldTypes';

export interface CampaignWorldHost extends BubbleHost {
  getFlagship(): Ship | null;
  getPorts(): readonly ReadonlyPortView[];
  getMutablePorts(): MutablePortRecord[];
  bumpPortRevision(): void;
  spawnObstacle(x_M: number, y_M: number, radius_M: number): unknown;
  setArenaBounds(halfWidth_M: number, halfHeight_M: number, wallThickness_M?: number): unknown;
  addPort(port: Partial<ReadonlyPortView> & Pick<ReadonlyPortView, 'id' | 'name' | 'x_M' | 'y_M' | 'radius_M' | 'faction' | 'tier' | 'isHomePort'>): void;
  setFlagshipId(shipId: number | null): void;
}

const STREAM_INTERVAL_S = 0.25;

/**
 * Coordinates Campaign progression, Salvage/Shoals, Naval Port Capture & Fast-Transit,
 * commissioned Allied Escorts, CampaignStrategy AI, and the Active Simulation Bubble.
 */
export class CampaignDirector {
  private readonly plan: CampaignWorldPlan;
  private readonly fleets: FleetRecord[];
  readonly progression: CampaignProgression;
  readonly salvage = new SalvageManager();
  readonly strategy = new CampaignStrategy();
  readonly logistics = new PortLogistics();
  readonly ecosystem = new PortEcosystem();
  readonly victory = new CampaignVictoryTracker();
  private readonly escortShipIds: number[] = [];
  private activeMutablePorts: readonly MutablePortRecord[] = [];
  private worldFriendlyFire = false;
  private playerBlueprint: ShipBlueprint;
  private dockedPortId: string | null = null;
  private dockedPortName: string | null = null;
  private activeCapturePort: ReadonlyActiveCaptureView | null = null;
  private focusX_M: number;
  private focusY_M: number;
  private lastDeathX_M: number;
  private lastDeathY_M: number;
  private streamTimerS = 0;

  constructor(plan: CampaignWorldPlan, host: CampaignWorldHost, save?: CampaignSave) {
    this.plan = plan;
    this.progression = new CampaignProgression(plan.config.playerFaction);
    this.focusX_M = plan.spawnX_M; this.focusY_M = plan.spawnY_M;
    this.lastDeathX_M = plan.spawnX_M; this.lastDeathY_M = plan.spawnY_M;
    const starterFallback = getFactionPack(plan.config.playerFaction).starterShipIds[0] ?? 'core:corvette_mk1';
    this.playerBlueprint = plan.config.starterShipId ? lookupBlueprintById(plan.config.starterShipId) : lookupBlueprintById(starterFallback);
    this.progression.ensureBlueprintUnlocked(this.playerBlueprint);

    host.setArenaBounds(plan.halfWidth_M, plan.halfHeight_M);
    for (const port of plan.ports) host.addPort(port);
    for (const isl of plan.islands) host.spawnObstacle(isl.x_M, isl.y_M, isl.radius_M);
    this.salvage.initShoals(plan.shoals);

    if (save !== undefined) {
      this.fleets = []; this.activeMutablePorts = host.getMutablePorts(); this.fleets.push(...hydrateCampaignSave(save, this, host));
    } else {
      const flagship = host.spawnShip(this.playerBlueprint, plan.spawnX_M, plan.spawnY_M, plan.spawnRotRad, 'player', false, 1);
      host.setFlagshipId(flagship.id);
      this.fleets = plan.fleets.map((f) => ({
        id: f.id, name: f.name, faction: f.faction, arsenalFaction: f.arsenalFaction, isElite: f.isElite, tier: f.tier,
        waypoints: f.patrolWaypoints, templateBlueprintIds: f.blueprintIds, blueprints: f.blueprintIds.map(lookupBlueprintById), activeShipIds: [],
        x_M: f.x_M, y_M: f.y_M, headingRad: f.headingRad, wpIndex: Math.min(1, Math.max(0, f.patrolWaypoints.length - 1)),
        state: 'dormant', respawnTimerS: 0, missionType: 'patrol', flagshipAlive: false, flagshipShipId: null,
      }));
      this.progression.setPortCounts(plan.ports.filter((p) => p.faction === 'player').length, plan.ports.length);
      this.activeMutablePorts = host.getMutablePorts();
    }
    this.reconcile(host); this.updateDockedPort(host);
  }

  readonly checkPortTurretHit = (
    faction: FactionId, x0: number, y0: number, x1: number, y1: number, damage: number, ownerShipId?: number,
  ): { readonly hx: number; readonly hy: number } | null =>
    hitPortTurretAlongSegment(this.activeMutablePorts, faction, x0, y0, x1, y1, damage, this.worldFriendlyFire, ownerShipId);

  setPlayerBlueprint(bp: ShipBlueprint): void { this.playerBlueprint = bp; }
  getDockedPortId(): string | null { return this.dockedPortId; } getDockedPortName(): string | null { return this.dockedPortName; }
  getActiveCapturePort(): ReadonlyActiveCaptureView | null { return this.activeCapturePort; }
  getActiveEscortCount(): number { return this.escortShipIds.length; } getFleets(): readonly FleetRecord[] { return this.fleets; }
  getEscortShipIds(): readonly number[] { return this.escortShipIds; }
  setEscortShipIds(ids: readonly number[]): void { this.escortShipIds.length = 0; this.escortShipIds.push(...ids); }
  setFocus(x_M: number, y_M: number): void { this.focusX_M = x_M; this.focusY_M = y_M; }
  getFocusCoords(): { readonly x: number; readonly y: number } { return { x: this.focusX_M, y: this.focusY_M }; }
  setLastDeathCoords(x_M: number, y_M: number): void { this.lastDeathX_M = x_M; this.lastDeathY_M = y_M; }
  getLastDeathCoords(): { readonly x: number; readonly y: number } { return { x: this.lastDeathX_M, y: this.lastDeathY_M }; }
  onPlayerTakeCommand(prevFlagshipId: number | null, nextFlagshipId: number): void {
    const eIdx = this.escortShipIds.indexOf(nextFlagshipId);
    if (eIdx >= 0) this.escortShipIds.splice(eIdx, 1);
    for (const f of this.fleets) {
      const aIdx = f.activeShipIds.indexOf(nextFlagshipId);
      if (aIdx >= 0) { f.activeShipIds.splice(aIdx, 1); if (f.flagshipShipId === nextFlagshipId) { f.flagshipShipId = null; f.flagshipAlive = false; } }
    }
    if (prevFlagshipId !== null && !this.escortShipIds.includes(prevFlagshipId)) this.escortShipIds.push(prevFlagshipId);
  }
  getSpawnCoords(host: CampaignWorldHost): { readonly x_M: number; readonly y_M: number; readonly rotRad: number; readonly blueprint: ShipBlueprint } {
    const p = findNearestAlliedPort(host.getPorts(), this.lastDeathX_M, this.lastDeathY_M);
    return { x_M: p.x_M, y_M: p.y_M, rotRad: this.plan.spawnRotRad, blueprint: this.playerBlueprint };
  }
  validateRefit(host: CampaignWorldHost, bp: ShipBlueprint, assumeDocked = false): RefitValidation {
    const pos = host.getFlagship()?.body.translation() ?? { x: this.focusX_M, y: this.focusY_M };
    const docked = assumeDocked || this.dockedPortName !== null;
    const enemyNear = !assumeDocked && isEnemyWithinRadius(host.getShips(), pos.x, pos.y, 140);
    return this.progression.validateRefit(bp, this.plan.config.difficulty, docked, enemyNear);
  }

  updateDockedPort(host: CampaignWorldHost): Ship | null {
    const flagship = host.getFlagship();
    this.dockedPortId = null; this.dockedPortName = null;
    if (flagship === null) return null;
    const pos = flagship.body.translation(); this.focusX_M = pos.x; this.focusY_M = pos.y;
    for (const port of host.getPorts()) {
      if (port.faction === 'player' && Math.hypot(pos.x - port.x_M, pos.y - port.y_M) <= port.radius_M) {
        this.dockedPortId = port.id; this.dockedPortName = port.name; break;
      }
    }
    return flagship;
  }

  onShipSlotDestroyed(
    ship: Ship, slotDef: BlockDef | undefined, wx_M: number, wy_M: number,
    coreDestroyed: boolean, prng: SeededPrng, simTimeS: number, isFlagship: boolean,
  ): void {
    if (ship.faction === 'enemy' && slotDef !== undefined) this.onEnemyBlockDestroyed(slotDef, wx_M, wy_M, ship.isElite, coreDestroyed, ship, prng, simTimeS);
    if (!coreDestroyed) return;
    const pos = ship.body.translation();
    this.logistics.onFleetShipDestroyed(ship, pos.x, pos.y, this.fleets, this.salvage, prng);
    if (isFlagship) this.onFlagshipDestroyed(pos.x, pos.y, simTimeS);
  }

  onEnemyBlockDestroyed(
    def: BlockDef, wx_M: number, wy_M: number, isElite: boolean, coreDestroyed: boolean,
    ship: Ship, prng: SeededPrng, simTimeS: number,
  ): void {
    const blockR = Math.max(4, Math.round(def.pointCost * 0.45 + (isElite ? 4 : 1)));
    this.salvage.spawnCombatSalvage(wx_M, wy_M, blockR, isElite ? 'elite' : 'scrap', prng, 1);
    this.progression.recordEnemyBlockDestroyed(def.id, isElite, simTimeS);
    if (coreDestroyed) {
      const corePos = ship.body.translation();
      const coreR = Math.max(16, Math.round(ship.slots.length * (isElite ? 2.4 : 1.15)));
      this.salvage.spawnCombatSalvage(corePos.x, corePos.y, coreR, isElite ? 'elite' : 'scrap', prng, isElite ? 4 : 2);
      if (isElite) for (const sl of ship.slots) if (sl.alive) this.progression.recordEnemyBlockDestroyed(sl.def.id, true, simTimeS);
      this.strategy.onEnemyCoreKilled(ship, this.fleets, this.progression, simTimeS);
      this.victory.onEnemyCoreKilled(ship, this.fleets, this.progression, simTimeS);
    }
  }
  onEnemyDebrisDestroyed(def: BlockDef, wx_M: number, wy_M: number, isElite: boolean, prng: SeededPrng): void {
    this.salvage.spawnCombatSalvage(wx_M, wy_M, Math.max(2, Math.round(def.pointCost * 0.25 + 1)), isElite ? 'elite' : 'scrap', prng, 1);
  }
  onFlagshipDestroyed(x_M: number, y_M: number, simTimeS: number): void {
    this.lastDeathX_M = x_M; this.lastDeathY_M = y_M;
    const dropped = this.progression.onFlagshipLost(this.plan.config.difficulty, x_M, y_M, simTimeS);
    if (dropped > 0) this.salvage.spawnWreckBuoy(x_M, y_M, dropped);
  }
  commissionEscort(host: CampaignWorldHost, bp: ShipBlueprint, simTimeS: number): boolean {
    this.pruneEscorts(host.getShips());
    if (this.dockedPortId === null || this.escortShipIds.length >= this.progression.getMaxEscorts()) return false;
    if (!this.validateRefit(host, bp).ok) return false;
    const dockedPort = host.getPorts().find((p) => p.faction === 'player' && p.id === this.dockedPortId);
    const escortMult = dockedPort !== undefined ? getPortTypeSpec(dockedPort.portType).escortCostMult : 1;
    const costC = Math.max(40, Math.round(computeBlueprintPoints(bp) * 0.65 * escortMult));
    if (!this.progression.spendCredits(costC)) return false;
    const flagship = host.getFlagship(); const fPos = flagship?.body.translation() ?? { x: this.focusX_M, y: this.focusY_M };
    const rot = flagship?.body.rotation() ?? 0; const idx = this.escortShipIds.length;
    const side = idx % 2 === 0 ? 1 : -1; const rank = Math.floor(idx / 2) + 1;
    const escort = host.spawnShip(bp, fPos.x + Math.cos(rot) * (-24 * rank) - Math.sin(rot) * (24 * side * rank), fPos.y + Math.sin(rot) * (-24 * rank) + Math.cos(rot) * (24 * side * rank), rot, 'player', true, side);
    escort.aiMem.isEscort = true; this.escortShipIds.push(escort.id);
    this.progression.pushToast(`ESCORT COMMISSIONED: ${bp.name}`, 'good', simTimeS); return true;
  }
  recallEscortsToPort(host: CampaignWorldHost, pos: { readonly x: number; readonly y: number }): void {
    const ships = host.getShips(); let eIdx = 0;
    for (const s of ships) {
      if (!this.escortShipIds.includes(s.id)) continue;
      const a = (eIdx++ / Math.max(1, this.escortShipIds.length)) * Math.PI * 2;
      s.body.setTranslation({ x: pos.x + Math.cos(a) * 26, y: pos.y + Math.sin(a) * 26 }, true);
      s.body.setLinvel({ x: 0, y: 0 }, true); s.body.setAngvel(0, true);
    }
    this.reconcile(host);
  }
  fastTransitToPort(host: CampaignWorldHost, portId: string, simTimeS: number): boolean {
    const flagship = host.getFlagship(); const port = host.getPorts().find((p) => p.id === portId && p.faction === 'player');
    if (flagship === null || port === undefined) return false;
    const pos = flagship.body.translation();
    if (isEnemyWithinRadius(host.getShips(), pos.x, pos.y, 220)) { this.progression.pushToast('Cannot Fast-Transit while enemy is within 220 m!', 'warn', simTimeS); return false; }
    flagship.body.setTranslation({ x: port.x_M, y: port.y_M }, true);
    flagship.body.setLinvel({ x: 0, y: 0 }, true); flagship.body.setAngvel(0, true);
    this.recallEscortsToPort(host, { x: port.x_M, y: port.y_M });
    this.focusX_M = port.x_M; this.focusY_M = port.y_M; this.updateDockedPort(host);
    this.progression.pushToast(`FAST-TRANSIT: ${port.name}`, 'info', simTimeS); return true;
  }
  buyUpgrade(id: AdmiraltyUpgradeId, simTimeS: number): boolean { return this.progression.buyUpgrade(id, simTimeS); }
  unlockBlock(blockId: string, simTimeS: number): boolean { return this.progression.unlockBlock(blockId, simTimeS); }
  bankSalvageNow(host: CampaignWorldHost, simTimeS: number): void {
    this.updateDockedPort(host);
    const port = host.getPorts().find((p) => p.faction === 'player' && p.id === this.dockedPortId);
    if (port === undefined) return;
    this.progression.bankSalvageStep(0, simTimeS, true, getPortTypeSpec(port.portType).localTradeBonusByTier[port.tier] + port.convoyBonusStacks * PORT_CONVOY_BONUS_PER_STACK);
  }

  private removeFleetRecordById(host: CampaignWorldHost, fleetId: string, flagshipId: number | null): void {
    for (let i = this.fleets.length - 1; i >= 0; i -= 1) {
      const fl = this.fleets[i];
      if (fl?.id !== fleetId) continue;
      for (const sid of fl.activeShipIds) if (sid !== flagshipId) host.removeShip(sid);
      this.fleets.splice(i, 1);
    }
  }

  private pruneEscorts(liveShips: readonly Ship[], flagship: Ship | null = null): void {
    let eIdx = 0;
    const fPos = flagship?.body.translation();
    const fRot = flagship?.body.rotation() ?? 0;
    for (let i = this.escortShipIds.length - 1; i >= 0; i -= 1) {
      const id = this.escortShipIds[i];
      const ship = liveShips.find((s) => s.id === id && s.faction === 'player');
      if (ship === undefined) { this.escortShipIds.splice(i, 1); continue; }
      if (fPos !== undefined && ship.aiControlled) {
        const side = eIdx % 2 === 0 ? 1 : -1;
        const rank = Math.floor(eIdx / 2) + 1;
        ship.patrolX_M = fPos.x + Math.cos(fRot) * (-28 * rank) - Math.sin(fRot) * (26 * side * rank);
        ship.patrolY_M = fPos.y + Math.sin(fRot) * (-28 * rank) + Math.cos(fRot) * (26 * side * rank);
        eIdx += 1;
      }
    }
  }
  private reconcile(host: CampaignWorldHost): void {
    reconcileActiveBubble(host, this.fleets, this.focusX_M, this.focusY_M, this.plan.halfWidth_M, this.plan.halfHeight_M);
  }

  step(
    host: CampaignWorldHost, dt: number, simTimeS: number, activeProjectiles: readonly InternalProjectile[] = [],
    obstacles: readonly ReadonlyObstacleView[] = [], friendlyFire = false, spawnProjectile?: (params: ProjectileSpawnParams) => void,
  ): void {
    this.progression.stepToasts(simTimeS);
    const flagship = this.updateDockedPort(host);
    const liveShips = host.getShips(); this.pruneEscorts(liveShips, flagship);
    const mutablePorts = host.getMutablePorts(); this.activeMutablePorts = mutablePorts; this.worldFriendlyFire = friendlyFire;
    const portRes = stepPortCaptureAndDocking(
      mutablePorts, liveShips, flagship, this.progression, dt, simTimeS, () => host.bumpPortRevision(),
      (cap) => { this.removeFleetRecordById(host, `garrison_${cap.id}`, flagship?.id ?? null); this.removeFleetRecordById(host, `allied_garrison_${cap.id}`, flagship?.id ?? null); this.fleets.push(createAlliedGarrisonFleet(cap, this.plan.config.playerFaction)); this.strategy.onPortCaptured(cap, this.fleets, host.getPorts(), host.getPrng(), this.progression, simTimeS); },
      (rec) => { this.removeFleetRecordById(host, `allied_garrison_${rec.id}`, flagship?.id ?? null); this.strategy.onPortReclaimed(rec.id, this.fleets); },
    );
    this.dockedPortId = portRes.dockedPortId; this.dockedPortName = portRes.dockedPortName; this.activeCapturePort = portRes.activeCapturePort;
    const prng = host.getPrng();
    if (spawnProjectile !== undefined) stepPortDefenses(mutablePorts, liveShips, activeProjectiles, obstacles, this.focusX_M, this.focusY_M, dt, prng, friendlyFire, spawnProjectile);
    this.salvage.step(dt, prng, this.focusX_M, this.focusY_M, liveShips, this.progression, (s) => this.logistics.canHarvesterAccept(s, this.fleets), (shipId, val) => this.logistics.tryPickupOrbForHarvester(this.fleets, shipId, val));
    this.logistics.step(dt, simTimeS, mutablePorts, this.fleets, this.salvage, this.progression, prng, (id) => (id === flagship?.id ? false : host.removeShip(id)), () => host.bumpPortRevision());
    this.ecosystem.step(dt, mutablePorts, this.fleets, this.focusX_M, this.focusY_M, prng);
    this.strategy.step(dt, this.fleets, host.getPorts(), flagship?.body.translation() ?? null, this.progression.getPCap(), prng, this.progression, simTimeS);
    this.victory.step(mutablePorts, this.fleets, this.plan.config.playerFaction, this.plan.halfWidth_M, this.plan.halfHeight_M, this.progression, simTimeS);
    stepFleetRecords(this.fleets, liveShips, this.focusX_M, this.focusY_M, dt);
    this.streamTimerS -= dt; if (this.streamTimerS <= 0) { this.streamTimerS = STREAM_INTERVAL_S; this.reconcile(host); }
  }
  fillBlipViews(out: ReadonlyFleetBlipView[]): void { fillFleetBlipViews(this.fleets, out); }
}
