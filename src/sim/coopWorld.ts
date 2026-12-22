import type RAPIER from '@dimforge/rapier2d-compat';
import { getFactionPack } from '../data/blocks';
import type { ShipBlueprint } from '../schemas/blueprint';
import type { DifficultyMode } from '../schemas/campaign';
import type { CoopPingKind, CoopPlayerIdentity, CoopRealmSave, CoopRepairAuraLink } from '../schemas/coop';
import type { CoopCommand, CoopServerMsg, NetChunkPayload } from '../schemas/coopNet';
import type { ModPack } from '../schemas/mod';
import { stepFleetAi } from './ai';
import { ArenaTerrain, type MutablePortRecord } from './arena';
import { lookupBlueprintById } from './campaignBubble';
import { DEFAULT_WORLD_SEED, FIXED_DT } from './constants';
import { CountermeasureManager, type ReadonlyDecoyCloudView } from './countermeasures';
import { CoopDirector, type CoopDirectorHost } from './coopDirector';
import { CoopPlayerManager, type CoopPlayerHost, type CoopPlayerRecord } from './coopPlayers';
import { stepCoopRepairAuras } from './coopRepairAura';
import { buildCoopRealmSave, buildCoopSnapshotMsg, buildWelcomePayload, hydrateSavedFleets } from './coopSnapshots';
import { DebrisManager } from './debrisManager';
import { destroyShipSlotAndFracture } from './fracture';
import { applyShipHelm } from './helm';
import { applyHydrodynamicDrag } from './hydrodynamics';
import { SeededPrng } from './prng';
import { ProjectileManager, type DebrisDamageHost, type ReadonlyImpactBurstView, type ReadonlyProjectileView } from './projectiles';
import { getRapier } from './rapier';
import { Ship } from './ship';
import type { ColliderRegistryCallbacks, FactionId } from './shipTypes';
import { stepShipTurrets, type ProjectileSpawnParams } from './turrets';
import { emitSlotDestroyedVisualEvents, VisualEventRing } from './visualEvents';
import type {
  ColliderSlotRef, ReadonlyFleetBlipView, ReadonlyObstacleView, ReadonlyPortView,
  ReadonlySalvageOrbView, ReadonlyShoalView, ReadonlySkirmishBlipView,
} from './worldTypes';

export interface CoopWorldOptions {
  readonly realmId?: string;
  readonly worldSeed?: number;
  readonly difficulty?: DifficultyMode;
  readonly friendlyFire?: boolean;
}

const CAMPAIGN_SENSOR_RANGE_M = 420;
const LOCAL_OBSTACLE_RADIUS_M = 950;

/**
 * Headless 60 Hz authoritative Co-op Realm simulation world:
 * infinite 2×2 km chunked ocean, multi-player independent bubbles, safe real-time Drydock,
 * Squad Repair-Aura, Dual-Path Master Faction assimilation, and sparse Realm persistence.
 */
export class CoopWorld implements CoopDirectorHost, CoopPlayerHost {
  readonly realmId: string;
  readonly worldSeed: number;
  readonly difficulty: DifficultyMode;
  readonly friendlyFire: boolean;

  private readonly rapier: typeof RAPIER;
  private readonly rapierWorld: RAPIER.World;
  private readonly prng: SeededPrng;
  private tick = 0;
  private simTimeS = 0;
  private disposed = false;
  private nextEntityId = 1;
  private readonly ships: Ship[] = [];
  private readonly debrisManager = new DebrisManager();
  private readonly colliderToSlot = new Map<number, ColliderSlotRef>();
  private readonly terrain = new ArenaTerrain(); private readonly projectileManager = new ProjectileManager();
  private readonly countermeasures = new CountermeasureManager(); private readonly visualEvents = new VisualEventRing();
  private readonly players = new CoopPlayerManager(); private readonly director: CoopDirector;
  private readonly repairLinks: CoopRepairAuraLink[] = []; private readonly nearbyObstacles: ReadonlyObstacleView[] = [];
  private readonly obsQueryBuf: ReadonlyObstacleView[] = []; private readonly seenObsIds = new Set<number>();
  private readonly obsViews: ReadonlyObstacleView[] = []; private readonly fleetBlips: ReadonlyFleetBlipView[] = [];
  private readonly skirmishBlips: ReadonlySkirmishBlipView[] = []; private readonly salvageOrbs: ReadonlySalvageOrbView[] = [];
  private readonly shoalViews: ReadonlyShoalView[] = []; private readonly projViews: ReadonlyProjectileView[] = [];
  private readonly decoyViews: ReadonlyDecoyCloudView[] = []; private readonly burstViews: ReadonlyImpactBurstView[] = [];

  private readonly handleSpawnProjectile = (params: ProjectileSpawnParams): void => {
    this.projectileManager.spawn(this.allocId(), params);
  };
  private readonly debrisDamageHost: DebrisDamageHost = {
    getChunks: () => this.debrisManager.getChunks(),
    lookupByCollider: (h) => this.debrisManager.lookupByCollider(h),
    damageSlot: (debrisId, slotIndex, dmg) => {
      this.debrisManager.damageSlot(debrisId, slotIndex, dmg, this.rapier, this.rapierWorld, this.allocId, (def, wx, wy, fac, isElite) => {
        if (fac === 'enemy') this.director.onEnemyDebrisDestroyed(def, wx, wy, isElite, this.prng);
      });
    },
  };

  constructor(opts: CoopWorldOptions = {}, skipInitialOrigin = false) {
    this.realmId = opts.realmId ?? 'realm_coop_default'; this.worldSeed = opts.worldSeed ?? DEFAULT_WORLD_SEED;
    this.difficulty = opts.difficulty ?? 'casual'; this.friendlyFire = opts.friendlyFire ?? this.difficulty === 'hardcore';
    this.rapier = getRapier(); this.rapierWorld = new this.rapier.World({ x: 0, y: 0 }); this.rapierWorld.timestep = FIXED_DT;
    this.prng = new SeededPrng(this.worldSeed); this.projectileManager.setVisualEvents(this.visualEvents);
    this.director = new CoopDirector(this.worldSeed, this, skipInitialOrigin); this.terrain.fillObstacleViews(this.obsViews);
  }

  static fromRealmSave(save: CoopRealmSave): CoopWorld {
    const world = new CoopWorld({ realmId: save.realmId, worldSeed: save.worldSeed, difficulty: save.difficulty, friendlyFire: save.friendlyFire }, true);
    world.tick = save.tick; world.simTimeS = save.simTimeS; world.prng.setState(save.prngState);
    world.director.progression.importState(save.progression); world.director.logistics.importState(save.logistics);
    world.director.strategy.importState(save.strategy); world.director.ecosystem.setNextFleetSeq(save.ecosystemFleetSeq);
    world.director.chunks.hydrateDiscoveredChunks(save.discoveredChunks, save.modifiedPorts, world.director.buildChunkHost(world), true);
    world.director.salvage.importShoalReserves(save.shoalReserves); world.director.salvage.importWreckBuoys(save.wreckBuoys);
    hydrateSavedFleets(save, world.director.getFleets()); world.players.importProfiles(save.players);
    const loadedPorts = world.terrain.getMutablePorts();
    world.director.progression.setPortCounts(loadedPorts.filter((p) => p.faction === 'player').length, loadedPorts.length);
    world.terrain.bumpPortRevision(); return world;
  }

  private allocId = (): number => { const id = this.nextEntityId; this.nextEntityId += 1; return id; };
  private assertNotDisposed(): void { if (this.disposed) throw new Error('Cannot operate on a disposed CoopWorld.'); }
  getPrng(): SeededPrng { return this.prng; } getTick(): number { return this.tick; } getSimTimeS(): number { return this.simTimeS; }
  getBodyCount(): number { return this.rapierWorld.bodies.len(); } getColliderCount(): number { return this.rapierWorld.colliders.len(); }
  getShips(): readonly Ship[] { return this.ships; } getPorts(): readonly ReadonlyPortView[] { return this.terrain.getMutablePorts(); }
  getMutablePorts(): MutablePortRecord[] { return this.terrain.getMutablePorts(); } getObstacles(): readonly ReadonlyObstacleView[] { return this.obsViews; }
  getShoalViews(): readonly ReadonlyShoalView[] { this.director.salvage.fillViews(this.salvageOrbs, this.shoalViews); return this.shoalViews; }
  getRepairLinks(): readonly CoopRepairAuraLink[] { return this.repairLinks; } getDirector(): CoopDirector { return this.director; }
  getPlayers(): CoopPlayerManager { return this.players; } getProgression() { return this.director.progression; }
  getSalvage() { return this.director.salvage; } bumpPortRevision(): void { this.terrain.bumpPortRevision(); }
  findShip(shipId: number): Ship | null { return this.ships.find((s) => s.id === shipId) ?? null; }
  addPort(port: Parameters<ArenaTerrain['addPort']>[0]): void { this.assertNotDisposed(); this.terrain.addPort(port); }

  spawnObstacle(x_M: number, y_M: number, radius_M: number): ReadonlyObstacleView {
    this.assertNotDisposed();
    const view = this.terrain.spawnObstacle(this.allocId(), this.rapier, this.rapierWorld, x_M, y_M, radius_M);
    this.terrain.fillObstacleViews(this.obsViews);
    return view;
  }
  removeObstacles(obstacleIds: ReadonlySet<number>): number {
    this.assertNotDisposed();
    const n = this.terrain.removeObstacles(obstacleIds, this.rapierWorld);
    if (n > 0) this.terrain.fillObstacleViews(this.obsViews);
    return n;
  }

  spawnShip(
    blueprint: ShipBlueprint, x_M = 0, y_M = 0, rotationRad = 0,
    faction: FactionId = 'player', aiControlled = false, orbitSign: 1 | -1 = 1,
  ): Ship {
    this.assertNotDisposed();
    const id = this.allocId();
    const reg: ColliderRegistryCallbacks = {
      onAttach: (h, shipId, slotIndex) => this.colliderToSlot.set(h, { shipId, faction, slotIndex }),
      onDetach: (h) => this.colliderToSlot.delete(h),
    };
    const ship = new Ship(id, blueprint, this.rapier, this.rapierWorld, reg, x_M, y_M, rotationRad, faction, aiControlled, orbitSign);
    this.ships.push(ship);
    return ship;
  }
  private clearLocksOn(shipId: number): void { for (const s of this.ships) if (s.lockedTargetShipId === shipId) s.lockedTargetShipId = null; }
  removeShip(shipId: number): boolean {
    this.assertNotDisposed();
    const idx = this.ships.findIndex((s) => s.id === shipId);
    if (idx < 0) return false;
    this.ships[idx]?.dispose(); this.ships.splice(idx, 1); this.clearLocksOn(shipId);
    return true;
  }

  private damageShipSlot = (shipId: number, slotIndex: number, dmg: number): boolean => {
    const ship = this.findShip(shipId);
    return ship === null ? false : ship.applySlotDamage(slotIndex, dmg) ? this.destroyShipSlot(shipId, slotIndex) : false;
  };
  destroyShipSlot(shipId: number, slotIndex: number): boolean {
    this.assertNotDisposed();
    const idx = this.ships.findIndex((s) => s.id === shipId); if (idx < 0) return false;
    const ship = this.ships[idx]; if (ship === undefined) return false;
    const slot = ship.slots[slotIndex]; if (slot === undefined || !slot.alive) return false;
    const pos = ship.body.translation(); const rot = ship.body.rotation();
    const hx = pos.x + slot.localX_M * Math.cos(rot) - slot.localY_M * Math.sin(rot);
    const hy = pos.y + slot.localX_M * Math.sin(rot) + slot.localY_M * Math.cos(rot);
    const res = destroyShipSlotAndFracture(ship, slotIndex, this.rapier, this.rapierWorld, this.allocId, this.debrisManager.registry);
    this.debrisManager.addChunks(res.spawnedDebris);
    this.director.onShipSlotDestroyed(ship, slot.def, hx, hy, res.coreDestroyed, this.prng, this.simTimeS, this.players, this);
    emitSlotDestroyedVisualEvents(this.visualEvents, shipId, hx, hy, pos.x, pos.y, rot, ship.slots.length, slot.def, res.coreDestroyed);
    if (res.coreDestroyed) { ship.dispose(); this.ships.splice(idx, 1); this.clearLocksOn(shipId); }
    return true;
  }

  connectPlayer(identity: CoopPlayerIdentity): CoopPlayerRecord {
    const starterId = getFactionPack('coalition').starterShipIds[0] ?? 'coalition:pioneer_cutter';
    const rec = this.players.connectPlayer(identity, this, lookupBlueprintById(starterId), this.simTimeS);
    const focus = this.players.getOnlineFocusPoints(this.ships);
    this.director.pushDiscoveredChunks(this.director.chunks.updateStreaming(focus, this.director.buildChunkHost(this)));
    this.director.reconcileBubbles(this, this.players);
    return rec;
  }
  disconnectPlayer(playerId: string): void {
    this.players.disconnectPlayer(playerId, this, this.simTimeS);
    const focus = this.players.getOnlineFocusPoints(this.ships);
    this.director.chunks.updateStreaming(focus, this.director.buildChunkHost(this));
    this.director.reconcileBubbles(this, this.players);
  }
  applyInput(playerId: string, throttle: number, turn: number, aimX: number, aimY: number, fireMask: number): void {
    this.players.applyInput(playerId, throttle, turn, aimX, aimY, fireMask, this);
  }
  setDrydock(playerId: string, inDrydock: boolean): boolean { return this.players.setDrydock(playerId, inDrydock, this); }
  addPing(playerId: string, kind: CoopPingKind, x_M: number, y_M: number) {
    const rec = this.players.getRecord(playerId);
    if (rec === undefined || !rec.online) return null;
    return this.director.addPing(playerId, rec.callsign, rec.colorHex, kind, x_M, y_M, this.simTimeS);
  }
  private streamOnMove(ok: boolean): boolean { if (ok) this.director.streamNow(this, this.players); return ok; }
  executeCommand(playerId: string, cmd: CoopCommand): boolean {
    const rec = this.players.getRecord(playerId);
    if (rec === undefined || !rec.online) return false;
    switch (cmd.type) {
      case 'replace_flagship': return this.players.replaceFlagship(playerId, cmd.blueprint, this, this.simTimeS);
      case 'update_flagship_bindings': return this.players.updateBindings(playerId, cmd.blueprint, this);
      case 'respawn_flagship': return this.streamOnMove(this.players.respawnFlagship(playerId, this, cmd.portId, cmd.blueprint, this.simTimeS));
      case 'squad_rally': return this.streamOnMove(this.players.squadRally(playerId, cmd.targetPlayerId, this, this.simTimeS));
      case 'instant_dock_repair': return this.players.instantDockRepair(playerId, this);
      case 'unlock_block': return this.director.unlockBlock(rec.callsign, cmd.blockId, this.simTimeS);
      case 'buy_admiralty_upgrade': return this.director.buyUpgrade(rec.callsign, cmd.upgradeId, this.simTimeS);
      case 'commission_escort': return this.players.commissionPersonalEscort(playerId, cmd.blueprint, this, this.simTimeS);
      case 'fast_transit_port': return this.streamOnMove(this.players.fastTransitPort(playerId, cmd.portId, this, this.simTimeS));
      case 'bank_salvage_now': this.players.bankAllAtPort(playerId, this, this.simTimeS); return true;
      case 'set_trade_tax_share': this.director.logistics.setPlayerTaxShare(cmd.share); return true;
      case 'set_port_upgrade_policy': this.director.logistics.setUpgradePolicy(cmd.distributionMode, cmd.priorityOrder); return true;
      case 'take_command_allied': return this.players.takeCommandAllied(playerId, this);
      case 'set_flagship_ai': this.players.setFlagshipAi(playerId, cmd.enabled, this); return true;
      case 'deploy_countermeasures': { const s = rec.flagshipId !== null ? this.findShip(rec.flagshipId) : null; return s !== null && this.countermeasures.deployForShip(s, this.prng, this.allocId, this.visualEvents); }
      case 'set_target_lock': {
        const s = rec.flagshipId !== null ? this.findShip(rec.flagshipId) : null;
        if (s === null || (cmd.targetShipId !== null && !this.ships.some((t) => t.id === cmd.targetShipId && t.faction !== s.faction))) return false;
        s.lockedTargetShipId = cmd.targetShipId; return true;
      }
    }
  }

  advanceTick(): boolean {
    this.assertNotDisposed();
    this.nearbyObstacles.length = 0; this.seenObsIds.clear();
    const focusPoints = this.players.getOnlineFocusPoints(this.ships);
    for (let f = 0; f < focusPoints.length; f += 1) {
      const fp = focusPoints[f]; if (fp === undefined) continue;
      this.terrain.fillNearbyObstacles(fp.x_M, fp.y_M, LOCAL_OBSTACLE_RADIUS_M, this.obsQueryBuf);
      for (let i = 0; i < this.obsQueryBuf.length; i += 1) {
        const obs = this.obsQueryBuf[i];
        if (obs !== undefined && !this.seenObsIds.has(obs.id)) { this.seenObsIds.add(obs.id); this.nearbyObstacles.push(obs); }
      }
    }
    const activeProj = this.projectileManager.getActiveProjectiles();
    this.players.stepDrydockAnchorHold(this.ships);
    stepFleetAi(this.ships, this.nearbyObstacles, null, CAMPAIGN_SENSOR_RANGE_M, activeProj, this.getPorts(), null, FIXED_DT, (id) => this.players.getOwnerFlagshipForShip(id, this.ships));
    for (let i = 0; i < this.ships.length; i += 1) {
      const s = this.ships[i]; if (s === undefined) continue;
      s.body.resetForces(true); s.body.resetTorques(true);
      applyShipHelm(s.body, s.slots, s.throttleInput, s.turnInput); applyHydrodynamicDrag(s.body, s.slots);
      stepShipTurrets(s, FIXED_DT, this.prng, this.handleSpawnProjectile, activeProj, this.ships, this.nearbyObstacles, this.friendlyFire);
    }
    this.debrisManager.applyDragAll(); this.rapierWorld.step();
    this.tick += 1; this.simTimeS = this.tick * FIXED_DT;
    this.projectileManager.step(FIXED_DT, this.rapier, this.rapierWorld, this.ships, (h) => this.colliderToSlot.get(h), this.damageShipSlot, this.allocId, this.friendlyFire, this.debrisDamageHost, this.terrain.isObstacleCollider, this.director.checkPortTurretHit, this.countermeasures.getCloudPosition);
    this.countermeasures.stepAutoDeploy(this.ships, activeProj, FIXED_DT, this.prng, this.allocId, this.visualEvents);
    this.countermeasures.stepCloudsAndSpoof(FIXED_DT, activeProj, this.prng);
    const repairMult = this.director.progression.getRepairRateMult();
    for (let i = 0; i < this.ships.length; i += 1) { const s = this.ships[i]; if (s !== undefined) s.stepRegrowth(FIXED_DT * (s.faction === 'player' ? repairMult : 1)); }
    stepCoopRepairAuras(this.ships, FIXED_DT, this.repairLinks);
    this.director.step(this, this.players, FIXED_DT, this.simTimeS, activeProj, this.nearbyObstacles, this.friendlyFire, this.handleSpawnProjectile);
    this.debrisManager.stepExpiry(this.rapierWorld, FIXED_DT);
    return true;
  }

  drainNewlyDiscoveredChunks(): NetChunkPayload[] { return this.director.drainDiscoveredChunks(); }
  buildWelcomeMessage(playerId: string, modPacks: readonly ModPack[]): CoopServerMsg {
    return buildWelcomePayload({
      playerId, realmId: this.realmId, worldSeed: this.worldSeed, difficulty: this.difficulty,
      friendlyFire: this.friendlyFire, modPacks, director: this.director, terrain: this.terrain, shoals: this.getShoalViews(),
    });
  }
  buildSnapshotMessage(hullCache: Map<number, number>, debrisCache: Map<number, number>, lastPortRev: number, lastEventSeq: number, recipientPlayerId?: string, forceDynamicPorts = false) {
    this.director.fillBlipViews(this.fleetBlips); this.director.ecosystem.fillSkirmishBlips(this.skirmishBlips);
    this.director.salvage.fillViews(this.salvageOrbs, this.shoalViews); this.projectileManager.fillViews(this.projViews, this.burstViews); this.countermeasures.fillViews(this.decoyViews);
    return buildCoopSnapshotMsg({
      realmId: this.realmId, tick: this.tick, simTimeS: this.simTimeS, terrain: this.terrain, ships: this.ships,
      debris: this.debrisManager.getChunks(), projectiles: this.projViews, decoyClouds: this.decoyViews, salvageOrbs: this.salvageOrbs,
      fleetBlips: this.fleetBlips, skirmishBlips: this.skirmishBlips, visualEvents: this.visualEvents,
      players: this.players, director: this.director, repairLinks: this.repairLinks,
      clientHullRevCache: hullCache, clientDebrisRevCache: debrisCache, lastPortRevision: lastPortRev, lastEventSeq,
      recipientPlayerId, forceDynamicPorts,
    });
  }
  exportRealmSave(activeModPacks: readonly ModPack[]): CoopRealmSave {
    return buildCoopRealmSave({
      realmId: this.realmId, difficulty: this.difficulty, friendlyFire: this.friendlyFire,
      tick: this.tick, simTimeS: this.simTimeS, prng: this.prng, activeModPacks,
      ships: this.ships, ports: this.terrain.getMutablePorts(), director: this.director, players: this.players,
    });
  }
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const s of this.ships) s.dispose();
    this.ships.length = 0; this.debrisManager.clear(); this.terrain.clear();
    this.colliderToSlot.clear(); this.projectileManager.clear(); this.countermeasures.clear(); this.rapierWorld.free();
  }
}
