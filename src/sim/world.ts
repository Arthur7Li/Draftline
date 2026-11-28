import type RAPIER from '@dimforge/rapier2d-compat';
import type { ShipBlueprint } from '../schemas/blueprint';
import { stepFleetAi } from './ai';
import type { SimCommand } from './commands';
import { DEFAULT_WORLD_SEED, FIXED_DT } from './constants';
import type { DebrisChunk } from './debris';
import { destroyShipSlotAndFracture } from './fracture';
import { applyShipHelm } from './helm';
import { applyHydrodynamicDrag } from './hydrodynamics';
import { SeededPrng } from './prng';
import { ProjectileManager } from './projectiles';
import { getRapier } from './rapier';
import { populateSandboxArena } from './sandbox';
import { Ship } from './ship';
import type { FactionId, ReadonlyShipView } from './shipTypes';
import { stepShipTurrets } from './turrets';
import { executeWorldCommand, type WorldCommandHost } from './worldCommands';
import type {
  ColliderSlotRef,
  MutableWorldState,
  ReadonlyObstacleView,
  ReadonlyWorldState,
  WorldOptions,
} from './worldTypes';

export type { ReadonlyImpactBurstView, ReadonlyProjectileView } from './projectiles';
export type {
  ColliderSlotRef,
  ReadonlyObstacleView,
  ReadonlyWorldState,
  WorldOptions,
} from './worldTypes';

interface InternalObstacle {
  readonly view: ReadonlyObstacleView;
  readonly body: RAPIER.RigidBody;
}

/**
 * Headless deterministic simulation root.
 * Coordinates commands, Rapier2D physics, fleet AI, turrets, projectiles, and PRNG.
 */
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
  private readonly debris: DebrisChunk[] = [];
  private readonly obstacles: InternalObstacle[] = [];
  private readonly colliderToSlot = new Map<number, ColliderSlotRef>();
  private readonly projectileManager = new ProjectileManager();
  private readonly stateView: MutableWorldState;

  constructor(seedOrOptions: number | WorldOptions = DEFAULT_WORLD_SEED) {
    const seed =
      typeof seedOrOptions === 'number'
        ? seedOrOptions
        : (seedOrOptions.seed ?? DEFAULT_WORLD_SEED);
    this.sandbox = typeof seedOrOptions === 'number' ? false : Boolean(seedOrOptions.sandbox);
    this.friendlyFire =
      typeof seedOrOptions === 'number' ? false : Boolean(seedOrOptions.friendlyFire);

    this.rapier = getRapier();
    this.rapierWorld = this.createRapierWorld();
    this.prng = new SeededPrng(seed);
    this.stateView = {
      tick: 0,
      simTimeS: 0,
      seed: this.prng.getSeed(),
      paused: false,
      bodyCount: 0,
      colliderCount: 0,
      flagship: null,
      ships: [],
      debris: [],
      obstacles: [],
      projectiles: [],
      impactBursts: [],
    };

    if (this.sandbox) {
      this.flagshipId = populateSandboxArena(this);
    }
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
    this.stateView.tick = this.tick;
    this.stateView.simTimeS = this.simTimeS;
    this.stateView.seed = this.prng.getSeed();
    this.stateView.paused = this.paused;
    this.stateView.bodyCount = this.rapierWorld.bodies.len();
    this.stateView.colliderCount = this.rapierWorld.colliders.len();

    this.stateView.ships.length = 0;
    let flagshipView: ReadonlyShipView | null = null;
    for (let i = 0; i < this.ships.length; i += 1) {
      const ship = this.ships[i];
      if (ship === undefined) continue;
      const view = ship.getView();
      this.stateView.ships.push(view);
      if (ship.id === this.flagshipId) flagshipView = view;
    }
    this.stateView.flagship = flagshipView;

    this.stateView.debris.length = 0;
    for (let i = 0; i < this.debris.length; i += 1) {
      const chunk = this.debris[i];
      if (chunk !== undefined) this.stateView.debris.push(chunk.getView());
    }

    this.stateView.obstacles.length = 0;
    for (let i = 0; i < this.obstacles.length; i += 1) {
      const obs = this.obstacles[i];
      if (obs !== undefined) this.stateView.obstacles.push(obs.view);
    }

    this.projectileManager.fillViews(this.stateView.projectiles, this.stateView.impactBursts);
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
    this.debris.length = 0;
    this.obstacles.length = 0;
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
    const ship = new Ship(
      id,
      blueprint,
      this.rapier,
      this.rapierWorld,
      {
        onAttach: (handle, shipId, slotIndex) => {
          this.colliderToSlot.set(handle, { shipId, faction, slotIndex });
        },
        onDetach: (handle) => {
          this.colliderToSlot.delete(handle);
        },
      },
      x_M,
      y_M,
      rotationRad,
      faction,
      aiControlled,
      orbitSign,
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
    const id = this.allocId();
    const body = this.rapierWorld.createRigidBody(
      this.rapier.RigidBodyDesc.fixed().setTranslation(x_M, y_M),
    );
    this.rapierWorld.createCollider(
      this.rapier.ColliderDesc.ball(radius_M).setFriction(0.1).setRestitution(0.25),
      body,
    );
    const view: ReadonlyObstacleView = { id, x_M, y_M, radius_M };
    this.obstacles.push({ view, body });
    this.syncStateView();
    return view;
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
      found.ship,
      slotIndex,
      this.rapier,
      this.rapierWorld,
      this.allocId,
    );
    for (let i = 0; i < result.spawnedDebris.length; i += 1) {
      const chunk = result.spawnedDebris[i];
      if (chunk !== undefined) this.debris.push(chunk);
    }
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

    stepFleetAi(this.ships, this.stateView.obstacles);

    for (let i = 0; i < this.ships.length; i += 1) {
      const ship = this.ships[i];
      if (ship === undefined) continue;
      ship.body.resetForces(true);
      ship.body.resetTorques(true);
      applyShipHelm(ship.body, ship.slots, ship.throttleInput, ship.turnInput);
      applyHydrodynamicDrag(ship.body, ship.slots);
      stepShipTurrets(ship, FIXED_DT, this.prng, (params) => {
        this.projectileManager.spawn(this.allocId(), params);
      });
    }

    for (let i = 0; i < this.debris.length; i += 1) {
      this.debris[i]?.applyDrag();
    }

    this.rapierWorld.step();
    this.tick += 1;
    this.simTimeS = this.tick * FIXED_DT;

    this.projectileManager.step(
      FIXED_DT,
      this.rapier,
      this.rapierWorld,
      this.ships,
      this.lookupSlotByCollider,
      this.damageShipSlot,
      this.allocId,
      this.friendlyFire,
    );

    for (let i = 0; i < this.ships.length; i += 1) {
      this.ships[i]?.stepRegrowth(FIXED_DT);
    }
    for (let i = this.debris.length - 1; i >= 0; i -= 1) {
      const chunk = this.debris[i];
      if (chunk !== undefined && chunk.stepAge(FIXED_DT)) {
        chunk.dispose(this.rapierWorld);
        this.debris.splice(i, 1);
      }
    }

    this.syncStateView();
    return true;
  }

  createDynamicBody(desc: RAPIER.RigidBodyDesc): RAPIER.RigidBody {
    this.assertNotDisposed();
    return this.rapierWorld.createRigidBody(desc);
  }

  createCollider(desc: RAPIER.ColliderDesc, parent?: RAPIER.RigidBody): RAPIER.Collider {
    this.assertNotDisposed();
    return this.rapierWorld.createCollider(desc, parent);
  }

  removeBody(body: RAPIER.RigidBody): void {
    this.assertNotDisposed();
    this.rapierWorld.removeRigidBody(body);
  }

  removeCollider(collider: RAPIER.Collider): void {
    this.assertNotDisposed();
    this.rapierWorld.removeCollider(collider, true);
  }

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
    this.debris.length = 0;
    this.obstacles.length = 0;
    this.colliderToSlot.clear();
    this.projectileManager.clear();
    this.rapierWorld.free();
  }
}
