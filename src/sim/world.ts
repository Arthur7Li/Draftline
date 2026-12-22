import type RAPIER from '@dimforge/rapier2d-compat';
import { DEFAULT_ARENA_SCENARIO_ID, type ArenaScenarioId } from '../data/arenaScenarios';
import { CORVETTE_MK1_BLUEPRINT } from '../data/blueprints';
import type { ShipBlueprint } from '../schemas/blueprint';
import type { CampaignConfig, DifficultyMode, GameMode } from '../schemas/campaign';
import type { CampaignSave } from '../schemas/campaignSave';
import { stepFleetAi } from './ai';
import { ArenaTerrain, createInitialWorldState, syncWorldStateView, type MutablePortRecord } from './arena';
import { CampaignDirector, type CampaignWorldHost } from './campaignDirector';
import { generateCampaignWorld } from './campaignGenerator';
import { buildCampaignSave } from './campaignSave';
import type { SimCommand } from './commands';
import { DEFAULT_WORLD_SEED, FIXED_DT } from './constants';
import { CountermeasureManager } from './countermeasures';
import { DebrisManager } from './debrisManager';
import { destroyShipSlotAndFracture } from './fracture';
import { applyShipHelm } from './helm';
import { applyHydrodynamicDrag } from './hydrodynamics';
import { SeededPrng } from './prng';
import { ProjectileManager, type DebrisDamageHost } from './projectiles';
import { getRapier } from './rapier';
import { populateSandboxArena } from './sandbox';
import { Ship } from './ship';
import type { ColliderRegistryCallbacks, FactionId } from './shipTypes';
import { stepShipTurrets, type ProjectileSpawnParams } from './turrets';
import { emitSlotDestroyedVisualEvents } from './visualEvents';
import { executeWorldCommand, type WorldCommandHost } from './worldCommands';
import type { ColliderSlotRef, MutableWorldState, ReadonlyArenaBounds, ReadonlyObstacleView, ReadonlyPortView, ReadonlyWorldState, WorldOptions } from './worldTypes';
export type { ReadonlyImpactBurstView, ReadonlyProjectileView } from './projectiles';
export type { ReadonlyVisualEventRing, VisualEvent, VisualEventKind } from './visualEvents';
export type { ColliderSlotRef, ReadonlyActiveCaptureView, ReadonlyArenaBounds, ReadonlyCampaignProgressionView, ReadonlyFleetBlipView, ReadonlyObstacleView, ReadonlyPortNetworkView, ReadonlyPortView, ReadonlySalvageOrbView, ReadonlyShoalView, ReadonlySkirmishBlipView, ReadonlyWorldState, WorldOptions } from './worldTypes';

const CAMPAIGN_SENSOR_RANGE_M = 420;
const LOCAL_OBSTACLE_RADIUS_M = 950;

/** Headless deterministic simulation root for both Arena sandbox and open-world Campaign Mode. */
export class World implements WorldCommandHost, CampaignWorldHost {
  private readonly rapier: typeof RAPIER; private readonly sandbox: boolean;
  private readonly mode: GameMode; private readonly difficulty: DifficultyMode;
  private readonly friendlyFire: boolean; private readonly campaignConfig: CampaignConfig | null;
  private campaignSaveOpt: CampaignSave | null; private arenaScenarioId: ArenaScenarioId;
  private rapierWorld: RAPIER.World; private prng: SeededPrng;
  private tick = 0; private simTimeS = 0; private paused = false; private pendingStepOnce = false;
  private disposed = false; private nextEntityId = 1; private flagshipId: number | null = null;
  private lastPlayerBlueprint: ShipBlueprint | null = null; private campaignDirector: CampaignDirector | null = null;
  private readonly commandQueue: SimCommand[] = []; private readonly ships: Ship[] = [];
  private readonly nearbyObstacles: ReadonlyObstacleView[] = []; private readonly debrisManager = new DebrisManager();
  private readonly colliderToSlot = new Map<number, ColliderSlotRef>(); private readonly arena = new ArenaTerrain();
  private readonly projectileManager = new ProjectileManager(); private readonly countermeasures = new CountermeasureManager();
  private readonly stateView: MutableWorldState;

  private readonly handleSpawnProjectile = (p: ProjectileSpawnParams): void => { this.projectileManager.spawn(this.allocId(), p); };
  private readonly debrisDamageHost: DebrisDamageHost = {
    getChunks: () => this.debrisManager.getChunks(), lookupByCollider: (h) => this.debrisManager.lookupByCollider(h),
    damageSlot: (id, s, d) => { this.debrisManager.damageSlot(id, s, d, this.rapier, this.rapierWorld, this.allocId, (def, wx, wy, f, e) => { if (f === 'enemy') this.campaignDirector?.onEnemyDebrisDestroyed(def, wx, wy, e, this.prng); }); },
  };

  constructor(seedOrOptions: number | WorldOptions = DEFAULT_WORLD_SEED) {
    const opts = typeof seedOrOptions === 'number' ? undefined : seedOrOptions;
    const seed = typeof seedOrOptions === 'number' ? seedOrOptions : (opts?.campaign?.seed ?? opts?.seed ?? DEFAULT_WORLD_SEED);
    this.campaignConfig = opts?.campaignSave?.campaignConfig ?? opts?.campaign ?? null;
    this.campaignSaveOpt = opts?.campaignSave ?? null;
    this.mode = opts?.mode ?? (this.campaignConfig !== null ? 'campaign' : 'arena');
    this.difficulty = opts?.difficulty ?? this.campaignConfig?.difficulty ?? 'casual';
    this.sandbox = Boolean(opts?.sandbox) && this.campaignConfig === null;
    this.arenaScenarioId = opts?.arenaScenario ?? DEFAULT_ARENA_SCENARIO_ID;
    this.friendlyFire = opts?.friendlyFire ?? this.difficulty === 'hardcore';
    this.rapier = getRapier();
    this.rapierWorld = this.createRapierWorld();
    this.prng = new SeededPrng(opts?.campaignSave?.campaignConfig.seed ?? seed);
    this.stateView = createInitialWorldState(this.prng.getSeed(), this.mode, this.difficulty, this.friendlyFire);
    this.projectileManager.setVisualEvents(this.stateView.visualEvents);
    this.initPopulation();
    this.syncStateView();
  }

  private initPopulation(): void {
    if (this.campaignConfig !== null) {
      if (this.campaignSaveOpt !== null) this.prng.setState(this.campaignSaveOpt.prngState);
      this.campaignDirector = new CampaignDirector(generateCampaignWorld(this.campaignConfig), this, this.campaignSaveOpt ?? undefined);
      if (this.campaignSaveOpt !== null) {
        this.tick = this.campaignSaveOpt.tick; this.simTimeS = this.campaignSaveOpt.simTimeS;
        this.lastPlayerBlueprint = this.campaignSaveOpt.playerBlueprint;
        this.campaignSaveOpt = null;
      } else this.lastPlayerBlueprint = this.campaignDirector.getSpawnCoords(this).blueprint;
    } else if (this.sandbox) {
      this.flagshipId = populateSandboxArena(this, this.arenaScenarioId, this.lastPlayerBlueprint);
      this.lastPlayerBlueprint = this.getFlagship()?.blueprint ?? CORVETTE_MK1_BLUEPRINT;
    }
  }
  private createRapierWorld(): RAPIER.World { const w = new this.rapier.World({ x: 0, y: 0 }); w.timestep = FIXED_DT; return w; }
  private allocId = (): number => { const id = this.nextEntityId; this.nextEntityId += 1; return id; };
  private assertNotDisposed(): void { if (this.disposed) throw new Error('Cannot operate on a disposed World.'); }
  private syncStateView(): void {
    syncWorldStateView(
      this.stateView, this.tick, this.simTimeS, this.prng.getSeed(), this.paused, this.rapierWorld, this.flagshipId,
      this.campaignDirector?.getDockedPortName() ?? null, this.ships, this.debrisManager.getChunks(), this.arena, this.projectileManager,
    );
    if (this.campaignDirector !== null) {
      this.campaignDirector.fillBlipViews(this.stateView.fleetBlips);
      this.campaignDirector.ecosystem.fillSkirmishBlips(this.stateView.skirmishBlips);
      this.campaignDirector.salvage.fillViews(this.stateView.salvageOrbs, this.stateView.shoals);
      this.stateView.activeCapturePort = this.campaignDirector.getActiveCapturePort();
      this.stateView.progression = this.campaignDirector.progression.getView(
        this.campaignDirector.getActiveEscortCount(), this.campaignDirector.strategy.getTheaterAlert(),
        this.campaignDirector.logistics.getNetworkView(this.simTimeS),
        this.campaignDirector.victory.getView(this.campaignDirector.progression.getPortsControlled(), this.campaignDirector.progression.getTotalPorts(), this.campaignDirector.getFleets()),
      );
    } else {
      this.stateView.fleetBlips.length = 0; this.stateView.skirmishBlips.length = 0; this.stateView.salvageOrbs.length = 0;
      this.stateView.shoals.length = 0; this.stateView.activeCapturePort = null; this.stateView.progression = null;
    }
    this.countermeasures.fillViews(this.stateView.decoyClouds);
  }
  private clearLocksOn(shipId: number): void { for (const s of this.ships) if (s.lockedTargetShipId === shipId) s.lockedTargetShipId = null; }
  private findShipById(shipId: number): { readonly index: number; readonly ship: Ship } | null {
    for (let i = 0; i < this.ships.length; i += 1) { const s = this.ships[i]; if (s !== undefined && s.id === shipId) return { index: i, ship: s }; }
    return null;
  }
  getFlagship(): Ship | null { return this.flagshipId === null ? null : (this.findShipById(this.flagshipId)?.ship ?? null); }
  setFlagshipId(shipId: number | null): void { this.flagshipId = shipId; }
  getShips(): readonly Ship[] { return this.ships; } getObstacles(): readonly ReadonlyObstacleView[] { return this.stateView.obstacles; }
  getPorts(): readonly ReadonlyPortView[] { return this.stateView.ports; } getMutablePorts(): MutablePortRecord[] { return this.arena.getMutablePorts(); }
  bumpPortRevision(): void { this.arena.bumpPortRevision(); } getSimTimeS(): number { return this.simTimeS; }
  getCampaignDirector(): CampaignDirector | null { return this.campaignDirector; } getArenaScenarioId(): ArenaScenarioId { return this.arenaScenarioId; }
  exportCampaignSave(slotId: string, slotName: string, requiredModIds: readonly string[]): CampaignSave | null {
    if (this.campaignConfig === null || this.campaignDirector === null) return null;
    return buildCampaignSave({
      slotId, slotName, requiredModIds, tick: this.tick, simTimeS: this.simTimeS, prng: this.prng,
      campaignConfig: this.campaignConfig, flagship: this.getFlagship(),
      lastPlayerBlueprint: this.lastPlayerBlueprint ?? CORVETTE_MK1_BLUEPRINT, ships: this.ships,
      director: this.campaignDirector, ports: this.arena.getMutablePorts(),
    });
  }
  setPaused(paused: boolean): void { this.paused = paused; if (!paused) this.pendingStepOnce = false; }
  requestStepOnce(): void { if (this.paused) this.pendingStepOnce = true; }
  private suppressMidTickSync = false;
  onPlayerBlueprintChanged(bp: ShipBlueprint): void { this.lastPlayerBlueprint = bp; this.campaignDirector?.setPlayerBlueprint(bp); }
  canApplyFlagshipRefit(bp: ShipBlueprint, assumeDocked = false): boolean { return this.campaignDirector === null || this.campaignDirector.validateRefit(this, bp, assumeDocked).ok; }
  loadArenaScenario(scenarioId: ArenaScenarioId): void { if (this.mode === 'arena') { this.arenaScenarioId = scenarioId; this.resetWorld(); } }
  deployCountermeasures(): boolean { const f = this.getFlagship(); return f !== null && this.countermeasures.deployForShip(f, this.prng, this.allocId, this.stateView.visualEvents); }

  takeCommandOfAlliedShip(): boolean {
    const combatPool = this.ships.filter((s) => s.faction === 'player' && s.id !== this.flagshipId && !s.aiMem.isCivilian);
    const pool = combatPool.length > 0 ? combatPool : this.ships.filter((s) => s.faction === 'player' && s.id !== this.flagshipId);
    const chosen = pool.find((s) => s.id > (this.flagshipId ?? 0)) ?? pool[0];
    if (chosen === undefined) return false;
    const prev = this.getFlagship();
    if (prev !== null) prev.setAiControlled(true);
    chosen.aiMem.isCivilian = false; chosen.setAiControlled(false);
    this.campaignDirector?.onPlayerTakeCommand(prev?.id ?? null, chosen.id);
    this.flagshipId = chosen.id; this.campaignDirector?.updateDockedPort(this); this.syncStateView(); return true;
  }
  respawnFlagship(blueprint?: ShipBlueprint): Ship | null {
    const bp = blueprint ?? this.lastPlayerBlueprint ?? CORVETTE_MK1_BLUEPRINT;
    if (this.campaignDirector !== null && !this.campaignDirector.validateRefit(this, bp, true).ok) return null;
    this.onPlayerBlueprintChanged(bp);
    const prev = this.getFlagship(); if (prev !== null) this.removeShip(prev.id);
    const s = this.campaignDirector?.getSpawnCoords(this);
    const next = this.spawnShip(bp, s?.x_M ?? -42, s?.y_M ?? 0, s?.rotRad ?? 0, 'player', false, 1);
    this.flagshipId = next.id;
    this.campaignDirector?.recallEscortsToPort(this, next.body.translation());
    this.campaignDirector?.updateDockedPort(this); this.syncStateView(); return next;
  }
  instantDockRepair(): boolean {
    const flagship = this.getFlagship();
    if (flagship === null || (this.mode === 'campaign' && this.campaignDirector?.getDockedPortName() === null)) return false;
    flagship.repairAll(); this.syncStateView(); return true;
  }
  resetWorld(seed?: number): void {
    const nextSeed = seed ?? this.prng.getSeed();
    this.campaignSaveOpt = null;
    this.ships.length = 0; this.debrisManager.clear(); this.arena.clear(); this.colliderToSlot.clear(); this.projectileManager.clear(); this.countermeasures.clear();
    this.flagshipId = null; this.nextEntityId = 1; this.rapierWorld.free(); this.rapierWorld = this.createRapierWorld();
    this.prng = new SeededPrng(nextSeed); this.tick = 0; this.simTimeS = 0; this.paused = false; this.pendingStepOnce = false;
    this.initPopulation();
  }
  enqueueCommand(command: SimCommand): void { this.assertNotDisposed(); this.commandQueue.push(command); }
  drainCommands(): void {
    this.assertNotDisposed();
    const batch = this.commandQueue.splice(0, this.commandQueue.length);
    for (let i = 0; i < batch.length; i += 1) { const cmd = batch[i]; if (cmd !== undefined) executeWorldCommand(this, cmd); }
    this.syncStateView();
  }
  destroyBlockAtPoint(worldX_M: number, worldY_M: number): boolean {
    for (let i = 0; i < this.ships.length; i += 1) {
      const ship = this.ships[i];
      const slotIndex = ship !== undefined ? ship.findAliveSlotAtWorldPoint(worldX_M, worldY_M) : -1;
      if (ship !== undefined && slotIndex >= 0) return this.destroyShipSlot(ship.id, slotIndex);
    }
    if (this.debrisManager.destroyBlockAtPoint(worldX_M, worldY_M, this.rapier, this.rapierWorld, this.allocId)) { this.syncStateView(); return true; }
    return false;
  }
  spawnShip(
    blueprint: ShipBlueprint, x_M = 0, y_M = 0, rotationRad = 0,
    faction: FactionId = 'player', aiControlled = false, orbitSign: 1 | -1 = 1,
  ): Ship {
    this.assertNotDisposed();
    const id = this.allocId();
    const registry: ColliderRegistryCallbacks = {
      onAttach: (handle, shipId, slotIndex) => this.colliderToSlot.set(handle, { shipId, faction, slotIndex }),
      onDetach: (handle) => this.colliderToSlot.delete(handle),
    };
    const ship = new Ship(id, blueprint, this.rapier, this.rapierWorld, registry, x_M, y_M, rotationRad, faction, aiControlled, orbitSign);
    this.ships.push(ship);
    if (this.flagshipId === null && faction === 'player' && !aiControlled) this.flagshipId = ship.id;
    this.syncStateView(); return ship;
  }
  removeShip(shipId: number): boolean {
    this.assertNotDisposed();
    const found = this.findShipById(shipId);
    if (found === null) return false;
    found.ship.dispose(); this.ships.splice(found.index, 1); this.clearLocksOn(shipId);
    if (this.flagshipId === shipId) this.flagshipId = null;
    this.syncStateView();
    return true;
  }
  removeEnemyShips(): void {
    for (let i = this.ships.length - 1; i >= 0; i -= 1) {
      const ship = this.ships[i];
      if (ship !== undefined && ship.faction === 'enemy') { ship.dispose(); this.ships.splice(i, 1); this.clearLocksOn(ship.id); }
    }
    this.syncStateView();
  }
  addPort(port: Partial<ReadonlyPortView> & Pick<ReadonlyPortView, 'id' | 'name' | 'x_M' | 'y_M' | 'radius_M' | 'faction' | 'tier' | 'isHomePort'>): void { this.assertNotDisposed(); this.arena.addPort(port); }
  spawnObstacle(x_M: number, y_M: number, radius_M: number): ReadonlyObstacleView {
    this.assertNotDisposed();
    const view = this.arena.spawnObstacle(this.allocId(), this.rapier, this.rapierWorld, x_M, y_M, radius_M);
    this.syncStateView();
    return view;
  }
  setArenaBounds(halfWidth_M: number, halfHeight_M: number, wallThickness_M?: number): ReadonlyArenaBounds {
    this.assertNotDisposed();
    const bounds = this.arena.setBounds(this.rapier, this.rapierWorld, halfWidth_M, halfHeight_M, wallThickness_M);
    this.syncStateView();
    return bounds;
  }
  damageShipSlot = (shipId: number, slotIndex: number, damage: number): boolean => {
    const found = this.findShipById(shipId);
    return found === null ? false : found.ship.applySlotDamage(slotIndex, damage) ? this.destroyShipSlot(shipId, slotIndex) : false;
  };
  destroyShipSlot(shipId: number, slotIndex: number): boolean {
    this.assertNotDisposed();
    const found = this.findShipById(shipId); if (found === null) return false;
    const ship = found.ship; const slot = ship.slots[slotIndex]; if (slot === undefined || !slot.alive) return false;
    const shipPos = ship.body.translation(); const shipRot = ship.body.rotation();
    const hitWx = shipPos.x + slot.localX_M * Math.cos(shipRot) - slot.localY_M * Math.sin(shipRot);
    const hitWy = shipPos.y + slot.localX_M * Math.sin(shipRot) + slot.localY_M * Math.cos(shipRot);
    const result = destroyShipSlotAndFracture(ship, slotIndex, this.rapier, this.rapierWorld, this.allocId, this.debrisManager.registry);
    this.debrisManager.addChunks(result.spawnedDebris);
    this.campaignDirector?.onShipSlotDestroyed(ship, slot.def, hitWx, hitWy, result.coreDestroyed, this.prng, this.simTimeS, this.flagshipId === shipId);
    emitSlotDestroyedVisualEvents(this.stateView.visualEvents, shipId, hitWx, hitWy, shipPos.x, shipPos.y, shipRot, ship.slots.length, slot.def, result.coreDestroyed);
    if (result.coreDestroyed) { ship.dispose(); this.ships.splice(found.index, 1); this.clearLocksOn(shipId); if (this.flagshipId === shipId) this.flagshipId = null; }
    if (!this.suppressMidTickSync) this.syncStateView();
    return true;
  }
  lookupSlotByCollider = (colliderHandle: number): ColliderSlotRef | undefined => this.colliderToSlot.get(colliderHandle);

  advanceTick(): boolean {
    this.drainCommands(); if (this.paused && !this.pendingStepOnce) return false; this.pendingStepOnce = false;
    let obsForTick = this.stateView.obstacles;
    if (this.mode === 'campaign') {
      const fPos = this.getFlagship()?.body.translation() ?? this.campaignDirector?.getFocusCoords();
      this.arena.fillNearbyObstacles(fPos?.x ?? 0, fPos?.y ?? 0, LOCAL_OBSTACLE_RADIUS_M, this.nearbyObstacles);
      obsForTick = this.nearbyObstacles;
    }
    const activeProj = this.projectileManager.getActiveProjectiles();
    stepFleetAi(this.ships, obsForTick, this.arena.getBounds(), this.mode === 'campaign' ? CAMPAIGN_SENSOR_RANGE_M : Infinity, activeProj, this.stateView.ports, this.flagshipId, FIXED_DT);
    for (let i = 0; i < this.ships.length; i += 1) {
      const s = this.ships[i]; if (s === undefined) continue;
      s.body.resetForces(true); s.body.resetTorques(true);
      applyShipHelm(s.body, s.slots, s.throttleInput, s.turnInput); applyHydrodynamicDrag(s.body, s.slots);
      stepShipTurrets(s, FIXED_DT, this.prng, this.handleSpawnProjectile, activeProj, this.ships, obsForTick, this.friendlyFire);
    }
    this.debrisManager.applyDragAll(); this.rapierWorld.step();
    this.tick += 1; this.simTimeS = this.tick * FIXED_DT;
    this.suppressMidTickSync = true;
    try { this.projectileManager.step(FIXED_DT, this.rapier, this.rapierWorld, this.ships, this.lookupSlotByCollider, this.damageShipSlot, this.allocId, this.friendlyFire, this.debrisDamageHost, this.arena.isObstacleCollider, this.campaignDirector?.checkPortTurretHit, this.countermeasures.getCloudPosition); }
    finally { this.suppressMidTickSync = false; }
    this.countermeasures.stepAutoDeploy(this.ships, activeProj, FIXED_DT, this.prng, this.allocId, this.stateView.visualEvents);
    this.countermeasures.stepCloudsAndSpoof(FIXED_DT, activeProj, this.prng);
    const repairMult = this.campaignDirector?.progression.getRepairRateMult() ?? 1;
    for (let i = 0; i < this.ships.length; i += 1) { const s = this.ships[i]; if (s !== undefined) s.stepRegrowth(FIXED_DT * (s.faction === 'player' ? repairMult : 1)); }
    this.campaignDirector?.step(this, FIXED_DT, this.simTimeS, activeProj, obsForTick, this.friendlyFire, this.handleSpawnProjectile);
    this.debrisManager.stepExpiry(this.rapierWorld, FIXED_DT); this.syncStateView(); return true;
  }
  createDynamicBody(desc: RAPIER.RigidBodyDesc): RAPIER.RigidBody { this.assertNotDisposed(); return this.rapierWorld.createRigidBody(desc); }
  createCollider(desc: RAPIER.ColliderDesc, parent?: RAPIER.RigidBody): RAPIER.Collider { this.assertNotDisposed(); return this.rapierWorld.createCollider(desc, parent); }
  removeBody(body: RAPIER.RigidBody): void { this.assertNotDisposed(); this.rapierWorld.removeRigidBody(body); }
  removeCollider(collider: RAPIER.Collider): void { this.assertNotDisposed(); this.rapierWorld.removeCollider(collider, true); }
  getPrng(): SeededPrng { return this.prng; }
  getState(): ReadonlyWorldState { if (!this.disposed) this.syncStateView(); return this.stateView; }
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true; this.commandQueue.length = 0; this.ships.length = 0; this.debrisManager.clear();
    this.arena.clear(); this.colliderToSlot.clear(); this.projectileManager.clear(); this.countermeasures.clear(); this.rapierWorld.free();
  }
}
