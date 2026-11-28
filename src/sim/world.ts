import type RAPIER from '@dimforge/rapier2d-compat';
import type { SimCommand } from './commands';
import { DEFAULT_WORLD_SEED, FIXED_DT } from './constants';
import { SeededPrng } from './prng';
import { getRapier } from './rapier';

export interface ReadonlyWorldState {
  readonly tick: number;
  readonly simTimeS: number;
  readonly seed: number;
  readonly paused: boolean;
  readonly bodyCount: number;
  readonly colliderCount: number;
}

interface MutableWorldState {
  tick: number;
  simTimeS: number;
  seed: number;
  paused: boolean;
  bodyCount: number;
  colliderCount: number;
}

/**
 * Headless deterministic simulation root.
 * Coordinates command queuing, fixed-timestep Rapier2D physics, and seeded PRNG state.
 */
export class World {
  private readonly rapier: typeof RAPIER;
  private rapierWorld: RAPIER.World;
  private prng: SeededPrng;
  private tick = 0;
  private simTimeS = 0;
  private paused = false;
  private pendingStepOnce = false;
  private disposed = false;
  private readonly commandQueue: SimCommand[] = [];
  private readonly stateView: MutableWorldState;

  constructor(seed: number = DEFAULT_WORLD_SEED) {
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
    };
  }

  private createRapierWorld(): RAPIER.World {
    const world = new this.rapier.World({ x: 0, y: 0 });
    world.timestep = FIXED_DT;
    return world;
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
          const nextSeed = cmd.seed ?? this.prng.getSeed();
          this.rapierWorld.free();
          this.rapierWorld = this.createRapierWorld();
          this.prng = new SeededPrng(nextSeed);
          this.tick = 0;
          this.simTimeS = 0;
          this.paused = false;
          this.pendingStepOnce = false;
          break;
        }
      }
    }
    this.commandQueue.length = 0;
    this.syncStateView();
  }

  /**
   * Drains queued commands and advances one fixed tick if active or single-stepping.
   * Returns true if simulation physics stepped this call.
   */
  advanceTick(): boolean {
    this.drainCommands();
    if (this.paused && !this.pendingStepOnce) {
      return false;
    }
    this.pendingStepOnce = false;
    this.rapierWorld.step();
    this.tick += 1;
    this.simTimeS = this.tick * FIXED_DT;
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
    this.rapierWorld.free();
  }
}
