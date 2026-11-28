import type RAPIER from '@dimforge/rapier2d-compat';
import { CORVETTE_MK1_BLUEPRINT } from '../data/blueprints';
import type { ShipBlueprint } from '../schemas/blueprint';
import type { SimCommand } from './commands';
import { DEFAULT_WORLD_SEED, FIXED_DT } from './constants';
import type { DebrisChunk } from './debris';
import { destroyShipSlotAndFracture } from './fracture';
import { applyShipHelm } from './helm';
import { applyHydrodynamicDrag } from './hydrodynamics';
import { SeededPrng } from './prng';
import { getRapier } from './rapier';
import { Ship } from './ship';
import type { ReadonlyShipView } from './shipTypes';
import type {
  ColliderSlotRef,
  MutableWorldState,
  ReadonlyObstacleView,
  ReadonlyWorldState,
  WorldOptions,
} from './worldTypes';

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
 * Coordinates command queuing, fixed-timestep Rapier2D physics, ships, fracture, and PRNG.
 */
export class World {
  private readonly rapier: typeof RAPIER;
  private readonly sandbox: boolean;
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
  private readonly stateView: MutableWorldState;

  constructor(seedOrOptions: number | WorldOptions = DEFAULT_WORLD_SEED) {
    const seed =
      typeof seedOrOptions === 'number'
        ? seedOrOptions
        : (seedOrOptions.seed ?? DEFAULT_WORLD_SEED);
    this.sandbox = typeof seedOrOptions === 'number' ? false : Boolean(seedOrOptions.sandbox);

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
    };

    if (this.sandbox) {
      this.populateSandbox();
    }
    this.syncStateView();
  }

  private createRapierWorld(): RAPIER.World {
    const world = new this.rapier.World({ x: 0, y: 0 });
    world.timestep = FIXED_DT;
    return world;
  }

  private populateSandbox(): void {
    const flagship = this.spawnShip(CORVETTE_MK1_BLUEPRINT, 0, 0, 0);
    this.flagshipId = flagship.id;
    this.spawnObstacle(55, -24, 5.5);
    this.spawnObstacle(-48, 42, 6.5);
    this.spawnObstacle(88, 36, 7.5);
  }

  private assertNotDisposed(): void {
    if (this.disposed) {
      throw new Error('Cannot operate on a disposed World.');
    }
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
      if (ship === undefined) {
        continue;
      }
      const view = ship.getView();
      this.stateView.ships.push(view);
      if (ship.id === this.flagshipId) {
        flagshipView = view;
      }
    }
    this.stateView.flagship = flagshipView;

    this.stateView.debris.length = 0;
    for (let i = 0; i < this.debris.length; i += 1) {
      const chunk = this.debris[i];
      if (chunk !== undefined) {
        this.stateView.debris.push(chunk.getView());
      }
    }

    this.stateView.obstacles.length = 0;
    for (let i = 0; i < this.obstacles.length; i += 1) {
      const obs = this.obstacles[i];
      if (obs !== undefined) {
        this.stateView.obstacles.push(obs.view);
      }
    }
  }

  private getFlagship(): Ship | null {
    if (this.flagshipId === null) {
      return null;
    }
    for (let i = 0; i < this.ships.length; i += 1) {
      const ship = this.ships[i];
      if (ship !== undefined && ship.id === this.flagshipId) {
        return ship;
      }
    }
    return null;
  }

  enqueueCommand(command: SimCommand): void {
    this.assertNotDisposed();
    this.commandQueue.push(command);
  }

  drainCommands(): void {
    this.assertNotDisposed();
    for (let i = 0; i < this.commandQueue.length; i += 1) {
      const cmd = this.commandQueue[i];
      if (cmd === undefined) {
        continue;
      }
      switch (cmd.type) {
        case 'set_paused': {
          this.paused = cmd.paused;
          if (!cmd.paused) {
            this.pendingStepOnce = false;
          }
          break;
        }
        case 'step_once': {
          if (this.paused) {
            this.pendingStepOnce = true;
          }
          break;
        }
        case 'reset_world': {
          this.resetInternal(cmd.seed ?? this.prng.getSeed());
          break;
        }
        case 'set_helm': {
          const flagship = this.getFlagship();
          if (flagship !== null) {
            flagship.throttleInput = cmd.throttle;
            flagship.turnInput = cmd.turn;
          }
          break;
        }
        case 'destroy_block_at_point': {
          this.destroyBlockAtPoint(cmd.worldX_M, cmd.worldY_M);
          break;
        }
        case 'repair_ship': {
          const flagship = this.getFlagship();
          if (flagship !== null) {
            flagship.repairAll();
          }
          break;
        }
      }
    }
    this.commandQueue.length = 0;
    this.syncStateView();
  }

  private resetInternal(seed: number): void {
    this.ships.length = 0;
    this.debris.length = 0;
    this.obstacles.length = 0;
    this.colliderToSlot.clear();
    this.flagshipId = null;
    this.nextEntityId = 1;

    this.rapierWorld.free();
    this.rapierWorld = this.createRapierWorld();
    this.prng = new SeededPrng(seed);
    this.tick = 0;
    this.simTimeS = 0;
    this.paused = false;
    this.pendingStepOnce = false;

    if (this.sandbox) {
      this.populateSandbox();
    }
  }

  private destroyBlockAtPoint(worldX_M: number, worldY_M: number): boolean {
    for (let i = 0; i < this.ships.length; i += 1) {
      const ship = this.ships[i];
      if (ship === undefined) {
        continue;
      }
      const slotIndex = ship.findAliveSlotAtWorldPoint(worldX_M, worldY_M);
      if (slotIndex >= 0) {
        return this.destroyShipSlot(ship.id, slotIndex);
      }
    }
    return false;
  }

  spawnShip(blueprint: ShipBlueprint, x_M = 0, y_M = 0, rotationRad = 0): Ship {
    this.assertNotDisposed();
    const id = this.nextEntityId;
    this.nextEntityId += 1;

    const ship = new Ship(
      id,
      blueprint,
      this.rapier,
      this.rapierWorld,
      {
        onAttach: (handle, shipId, slotIndex) => {
          this.colliderToSlot.set(handle, { shipId, slotIndex });
        },
        onDetach: (handle) => {
          this.colliderToSlot.delete(handle);
        },
      },
      x_M,
      y_M,
      rotationRad,
    );
    this.ships.push(ship);
    if (this.flagshipId === null) {
      this.flagshipId = ship.id;
    }
    this.syncStateView();
    return ship;
  }

  spawnObstacle(x_M: number, y_M: number, radius_M: number): ReadonlyObstacleView {
    this.assertNotDisposed();
    const id = this.nextEntityId;
    this.nextEntityId += 1;

    const bodyDesc = this.rapier.RigidBodyDesc.fixed().setTranslation(x_M, y_M);
    const body = this.rapierWorld.createRigidBody(bodyDesc);
    const colDesc = this.rapier.ColliderDesc.ball(radius_M).setFriction(0.1).setRestitution(0.25);
    this.rapierWorld.createCollider(colDesc, body);

    const view: ReadonlyObstacleView = { id, x_M, y_M, radius_M };
    this.obstacles.push({ view, body });
    this.syncStateView();
    return view;
  }

  destroyShipSlot(shipId: number, slotIndex: number): boolean {
    this.assertNotDisposed();
    let shipIdx = -1;
    for (let i = 0; i < this.ships.length; i += 1) {
      const candidate = this.ships[i];
      if (candidate !== undefined && candidate.id === shipId) {
        shipIdx = i;
        break;
      }
    }
    if (shipIdx < 0) {
      return false;
    }
    const ship = this.ships[shipIdx];
    if (ship === undefined) {
      return false;
    }

    const result = destroyShipSlotAndFracture(
      ship,
      slotIndex,
      this.rapier,
      this.rapierWorld,
      () => {
        const id = this.nextEntityId;
        this.nextEntityId += 1;
        return id;
      },
    );

    for (let i = 0; i < result.spawnedDebris.length; i += 1) {
      const chunk = result.spawnedDebris[i];
      if (chunk !== undefined) {
        this.debris.push(chunk);
      }
    }

    if (result.coreDestroyed) {
      ship.dispose();
      this.ships.splice(shipIdx, 1);
      if (this.flagshipId === shipId) {
        this.flagshipId = null;
      }
    }

    this.syncStateView();
    return true;
  }

  lookupSlotByCollider(colliderHandle: number): ColliderSlotRef | undefined {
    return this.colliderToSlot.get(colliderHandle);
  }

  advanceTick(): boolean {
    this.drainCommands();
    if (this.paused && !this.pendingStepOnce) {
      return false;
    }
    this.pendingStepOnce = false;

    for (let i = 0; i < this.ships.length; i += 1) {
      const ship = this.ships[i];
      if (ship === undefined) {
        continue;
      }
      ship.body.resetForces(true);
      ship.body.resetTorques(true);
      applyShipHelm(ship.body, ship.slots, ship.throttleInput, ship.turnInput);
      applyHydrodynamicDrag(ship.body, ship.slots);
    }

    for (let i = 0; i < this.debris.length; i += 1) {
      const chunk = this.debris[i];
      if (chunk !== undefined) {
        chunk.applyDrag();
      }
    }

    this.rapierWorld.step();
    this.tick += 1;
    this.simTimeS = this.tick * FIXED_DT;

    for (let i = 0; i < this.ships.length; i += 1) {
      const ship = this.ships[i];
      if (ship !== undefined) {
        ship.stepRegrowth(FIXED_DT);
      }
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
    if (!this.disposed) {
      this.syncStateView();
    }
    return this.stateView;
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.commandQueue.length = 0;
    this.ships.length = 0;
    this.debris.length = 0;
    this.obstacles.length = 0;
    this.colliderToSlot.clear();
    this.rapierWorld.free();
  }
}
