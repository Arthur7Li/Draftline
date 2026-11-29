import type RAPIER from '@dimforge/rapier2d-compat';
import type { ShipBlueprint } from '../schemas/blueprint';
import { stepFleetAi } from './ai';
import { ArenaTerrain, createInitialWorldState, syncWorldStateView } from './arena';
import type { SimCommand } from './commands';
import { DEFAULT_WORLD_SEED, FIXED_DT } from './constants';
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
import { executeWorldCommand, type WorldCommandHost } from './worldCommands';
import type { ColliderSlotRef, MutableWorldState, ReadonlyArenaBounds, ReadonlyObstacleView, ReadonlyWorldState, WorldOptions } from './worldTypes';

export type { ReadonlyImpactBurstView, ReadonlyProjectileView } from './projectiles';
export type { ColliderSlotRef, ReadonlyArenaBounds, ReadonlyObstacleView, ReadonlyWorldState, WorldOptions } from './worldTypes';

/** Headless deterministic simulation root coordinating Rapier2D physics, arena terrain, AI, and combat. */
export class World implements WorldCommandHost {
  private readonly rapier: typeof RAPIER;
  private readonly sandbox: boolean;
  private readonly friendlyFire: boolean;
  private rapierWorld: RAPIER.World;
  private prng: SeededPrng;
  private tick = 0;
  private simTimeS = 0;
  private paused = false;
  private pendingStepOnce = false;
  private disposed = false;
  private nextEntityId = 1;
  private flagshipId: number | null = null;
  private readonly commandQueue: SimCommand[] = [];
  private readonly ships: Ship[] = [];
  private readonly debrisManager = new DebrisManager();
  private readonly colliderToSlot = new Map<number, ColliderSlotRef>();
  private readonly arena = new ArenaTerrain();
  private readonly projectileManager = new ProjectileManager();
  private readonly stateView: MutableWorldState;

  private readonly handleSpawnProjectile = (params: ProjectileSpawnParams): void => {
    this.projectileManager.spawn(this.allocId(), params);
  };
  private readonly debrisDamageHost: DebrisDamageHost = {
    getChunks: () => this.debrisManager.getChunks(),
    lookupByCollider: (handle) => this.debrisManager.lookupByCollider(handle),
    damageSlot: (debrisId, slotIndex, damage) => {
      this.debrisManager.damageSlot(debrisId, slotIndex, damage, this.rapier, this.rapierWorld, this.allocId);
    },
  };

  constructor(seedOrOptions: number | WorldOptions = DEFAULT_WORLD_SEED) {
    const seed = typeof seedOrOptions === 'number' ? seedOrOptions : (seedOrOptions.seed ?? DEFAULT_WORLD_SEED);
    this.sandbox = typeof seedOrOptions === 'number' ? false : Boolean(seedOrOptions.sandbox);
    this.friendlyFire = typeof seedOrOptions === 'number' ? false : Boolean(seedOrOptions.friendlyFire);
    this.rapier = getRapier();
    this.rapierWorld = this.createRapierWorld();
    this.prng = new SeededPrng(seed);
    this.stateView = createInitialWorldState(this.prng.getSeed());
    if (this.sandbox) this.flagshipId = populateSandboxArena(this);
    this.syncStateView();
  }

  private createRapierWorld(): RAPIER.World {
    const world = new this.rapier.World({ x: 0, y: 0 });
    world.timestep = FIXED_DT;
    return world;
  }
  private allocId = (): number => {
    const id = this.nextEntityId;
    this.nextEntityId += 1;
    return id;
  };
  private assertNotDisposed(): void {
    if (this.disposed) throw new Error('Cannot operate on a disposed World.');
  }
  private syncStateView(): void {
    syncWorldStateView(
      this.stateView, this.tick, this.simTimeS, this.prng.getSeed(), this.paused,
      this.rapierWorld, this.flagshipId, this.ships, this.debrisManager.getChunks(), this.arena, this.projectileManager,
    );
  }
  private findShipById(shipId: number): { readonly index: number; readonly ship: Ship } | null {
    for (let i = 0; i < this.ships.length; i += 1) {
      const ship = this.ships[i];
      if (ship !== undefined && ship.id === shipId) return { index: i, ship };
    }
    return null;
  }
  getFlagship(): Ship | null {
    return this.flagshipId === null ? null : (this.findShipById(this.flagshipId)?.ship ?? null);
  }
  setFlagshipId(shipId: number | null): void {
    this.flagshipId = shipId;
  }
  setPaused(paused: boolean): void {
    this.paused = paused;
    if (!paused) this.pendingStepOnce = false;
  }
  requestStepOnce(): void {
    if (this.paused) this.pendingStepOnce = true;
  }

  resetWorld(seed?: number): void {
    const nextSeed = seed ?? this.prng.getSeed();
    this.ships.length = 0;
    this.debrisManager.clear();
    this.arena.clear();
    this.colliderToSlot.clear();
    this.projectileManager.clear();
    this.flagshipId = null;
    this.nextEntityId = 1;
    this.rapierWorld.free();
    this.rapierWorld = this.createRapierWorld();
    this.prng = new SeededPrng(nextSeed);
    this.tick = 0;
    this.simTimeS = 0;
    this.paused = false;
    this.pendingStepOnce = false;
    if (this.sandbox) this.flagshipId = populateSandboxArena(this);
  }

  enqueueCommand(command: SimCommand): void {
    this.assertNotDisposed();
    this.commandQueue.push(command);
  }

  drainCommands(): void {
    this.assertNotDisposed();
    for (let i = 0; i < this.commandQueue.length; i += 1) {
      const cmd = this.commandQueue[i];
      if (cmd !== undefined) executeWorldCommand(this, cmd);
    }
    this.commandQueue.length = 0;
    this.syncStateView();
  }

  destroyBlockAtPoint(worldX_M: number, worldY_M: number): boolean {
    for (let i = 0; i < this.ships.length; i += 1) {
      const ship = this.ships[i];
      if (ship === undefined) continue;
      const slotIndex = ship.findAliveSlotAtWorldPoint(worldX_M, worldY_M);
      if (slotIndex >= 0) return this.destroyShipSlot(ship.id, slotIndex);
    }
    if (this.debrisManager.destroyBlockAtPoint(worldX_M, worldY_M, this.rapier, this.rapierWorld, this.allocId)) {
      this.syncStateView();
      return true;
    }
    return false;
  }

  spawnShip(
    blueprint: ShipBlueprint,
    x_M = 0,
    y_M = 0,
    rotationRad = 0,
    faction: FactionId = 'player',
    aiControlled = false,
    orbitSign: 1 | -1 = 1,
  ): Ship {
    this.assertNotDisposed();
    const id = this.allocId();
    const registry: ColliderRegistryCallbacks = {
      onAttach: (handle, shipId, slotIndex) => this.colliderToSlot.set(handle, { shipId, faction, slotIndex }),
      onDetach: (handle) => this.colliderToSlot.delete(handle),
    };
    const ship = new Ship(
      id, blueprint, this.rapier, this.rapierWorld, registry,
      x_M, y_M, rotationRad, faction, aiControlled, orbitSign,
    );
    this.ships.push(ship);
    if (this.flagshipId === null && faction === 'player') this.flagshipId = ship.id;
    this.syncStateView();
    return ship;
  }

  removeShip(shipId: number): boolean {
    this.assertNotDisposed();
    const found = this.findShipById(shipId);
    if (found === null) return false;
    found.ship.dispose();
    this.ships.splice(found.index, 1);
    if (this.flagshipId === shipId) this.flagshipId = null;
    this.syncStateView();
    return true;
  }

  removeEnemyShips(): void {
    for (let i = this.ships.length - 1; i >= 0; i -= 1) {
      const ship = this.ships[i];
      if (ship !== undefined && ship.faction === 'enemy') {
        ship.dispose();
        this.ships.splice(i, 1);
      }
    }
    this.syncStateView();
  }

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
    if (found === null) return false;
    return found.ship.applySlotDamage(slotIndex, damage) ? this.destroyShipSlot(shipId, slotIndex) : false;
  };

  destroyShipSlot(shipId: number, slotIndex: number): boolean {
    this.assertNotDisposed();
    const found = this.findShipById(shipId);
    if (found === null) return false;
    const result = destroyShipSlotAndFracture(
      found.ship, slotIndex, this.rapier, this.rapierWorld, this.allocId, this.debrisManager.registry,
    );
    this.debrisManager.addChunks(result.spawnedDebris);
    if (result.coreDestroyed) {
      found.ship.dispose();
      this.ships.splice(found.index, 1);
      if (this.flagshipId === shipId) this.flagshipId = null;
    }
    this.syncStateView();
    return true;
  }

  lookupSlotByCollider = (colliderHandle: number): ColliderSlotRef | undefined =>
    this.colliderToSlot.get(colliderHandle);

  advanceTick(): boolean {
    this.drainCommands();
    if (this.paused && !this.pendingStepOnce) return false;
    this.pendingStepOnce = false;

    stepFleetAi(this.ships, this.stateView.obstacles, this.arena.getBounds());
    const activeProj = this.projectileManager.getActiveProjectiles();
    for (let i = 0; i < this.ships.length; i += 1) {
      const ship = this.ships[i];
      if (ship === undefined) continue;
      ship.body.resetForces(true);
      ship.body.resetTorques(true);
      applyShipHelm(ship.body, ship.slots, ship.throttleInput, ship.turnInput);
      applyHydrodynamicDrag(ship.body, ship.slots);
      stepShipTurrets(ship, FIXED_DT, this.prng, this.handleSpawnProjectile, activeProj, this.ships, this.stateView.obstacles);
    }
    this.debrisManager.applyDragAll();

    this.rapierWorld.step();
    this.tick += 1;
    this.simTimeS = this.tick * FIXED_DT;

    this.projectileManager.step(
      FIXED_DT, this.rapier, this.rapierWorld, this.ships,
      this.lookupSlotByCollider, this.damageShipSlot, this.allocId, this.friendlyFire, this.debrisDamageHost, this.arena.isObstacleCollider,
    );
    for (let i = 0; i < this.ships.length; i += 1) this.ships[i]?.stepRegrowth(FIXED_DT);
    this.debrisManager.stepExpiry(this.rapierWorld, FIXED_DT);
    this.syncStateView();
    return true;
  }
  createDynamicBody(desc: RAPIER.RigidBodyDesc): RAPIER.RigidBody { this.assertNotDisposed(); return this.rapierWorld.createRigidBody(desc); }
  createCollider(desc: RAPIER.ColliderDesc, parent?: RAPIER.RigidBody): RAPIER.Collider { this.assertNotDisposed(); return this.rapierWorld.createCollider(desc, parent); }
  removeBody(body: RAPIER.RigidBody): void { this.assertNotDisposed(); this.rapierWorld.removeRigidBody(body); }
  removeCollider(collider: RAPIER.Collider): void { this.assertNotDisposed(); this.rapierWorld.removeCollider(collider, true); }
  getPrng(): SeededPrng {
    return this.prng;
  }
  getState(): ReadonlyWorldState {
    if (!this.disposed) this.syncStateView();
    return this.stateView;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.commandQueue.length = 0;
    this.ships.length = 0;
    this.debrisManager.clear();
    this.arena.clear();
    this.colliderToSlot.clear();
    this.projectileManager.clear();
    this.rapierWorld.free();
  }
}
