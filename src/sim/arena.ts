import type RAPIER from '@dimforge/rapier2d-compat';
import type { DifficultyMode, GameMode } from '../schemas/campaign';
import { ARENA_WALL_THICKNESS_M } from './constants';
import type { DebrisChunk } from './debris';
import type { ProjectileManager } from './projectiles';
import type { Ship } from './ship';
import type { ReadonlyShipView } from './shipTypes';
import type {
  MutableWorldState,
  ReadonlyArenaBounds,
  ReadonlyObstacleView,
  ReadonlyPortView,
} from './worldTypes';

interface InternalObstacle {
  readonly view: ReadonlyObstacleView;
  readonly body: RAPIER.RigidBody;
}

/**
 * Manages static rock obstacles, Naval Ports, Arena/Theater perimeter walls,
 * and zero-allocation World state view synchronization.
 */
export class ArenaTerrain {
  private readonly obstacles: InternalObstacle[] = [];
  private readonly obstacleColliderHandles = new Set<number>();
  private readonly ports: ReadonlyPortView[] = [];
  private arenaBounds: ReadonlyArenaBounds | null = null;
  private perimeterBody: RAPIER.RigidBody | null = null;
  private terrainRevision = 1;

  getBounds(): ReadonlyArenaBounds | null {
    return this.arenaBounds;
  }

  getTerrainRevision(): number {
    return this.terrainRevision;
  }

  readonly isObstacleCollider = (colliderHandle: number): boolean =>
    this.obstacleColliderHandles.has(colliderHandle);

  addPort(port: ReadonlyPortView): void {
    this.ports.push(port);
    this.terrainRevision += 1;
  }

  spawnObstacle(
    id: number,
    rapier: typeof RAPIER,
    rapierWorld: RAPIER.World,
    x_M: number,
    y_M: number,
    radius_M: number,
  ): ReadonlyObstacleView {
    const body = rapierWorld.createRigidBody(
      rapier.RigidBodyDesc.fixed().setTranslation(x_M, y_M),
    );
    const collider = rapierWorld.createCollider(
      rapier.ColliderDesc.ball(radius_M).setFriction(0.1).setRestitution(0.25),
      body,
    );
    this.obstacleColliderHandles.add(collider.handle);
    const view: ReadonlyObstacleView = { id, x_M, y_M, radius_M };
    this.obstacles.push({ view, body });
    this.terrainRevision += 1;
    return view;
  }

  setBounds(
    rapier: typeof RAPIER,
    rapierWorld: RAPIER.World,
    halfWidth_M: number,
    halfHeight_M: number,
    wallThickness_M = ARENA_WALL_THICKNESS_M,
  ): ReadonlyArenaBounds {
    if (this.perimeterBody !== null) {
      rapierWorld.removeRigidBody(this.perimeterBody);
      this.perimeterBody = null;
    }

    const hw = Math.max(20, halfWidth_M);
    const hh = Math.max(20, halfHeight_M);
    const t = Math.max(1, wallThickness_M);
    const ht = t * 0.5;

    const body = rapierWorld.createRigidBody(rapier.RigidBodyDesc.fixed().setTranslation(0, 0));
    const wallSpecs: readonly { readonly hx: number; readonly hy: number; readonly x: number; readonly y: number }[] = [
      { hx: hw + t, hy: ht, x: 0, y: -(hh + ht) },
      { hx: hw + t, hy: ht, x: 0, y: hh + ht },
      { hx: ht, hy: hh, x: -(hw + ht), y: 0 },
      { hx: ht, hy: hh, x: hw + ht, y: 0 },
    ];
    for (let i = 0; i < wallSpecs.length; i += 1) {
      const w = wallSpecs[i];
      if (w === undefined) continue;
      rapierWorld.createCollider(
        rapier.ColliderDesc.cuboid(w.hx, w.hy)
          .setTranslation(w.x, w.y)
          .setFriction(0.05)
          .setRestitution(0.3),
        body,
      );
    }

    this.perimeterBody = body;
    this.arenaBounds = { halfWidth_M: hw, halfHeight_M: hh, wallThickness_M: t };
    this.terrainRevision += 1;
    return this.arenaBounds;
  }

  fillObstacleViews(out: ReadonlyObstacleView[]): void {
    out.length = 0;
    for (let i = 0; i < this.obstacles.length; i += 1) {
      const obs = this.obstacles[i];
      if (obs !== undefined) out.push(obs.view);
    }
  }

  fillPortViews(out: ReadonlyPortView[]): void {
    out.length = 0;
    for (let i = 0; i < this.ports.length; i += 1) {
      const port = this.ports[i];
      if (port !== undefined) out.push(port);
    }
  }

  clear(): void {
    this.obstacles.length = 0;
    this.obstacleColliderHandles.clear();
    this.ports.length = 0;
    this.arenaBounds = null;
    this.perimeterBody = null;
    this.terrainRevision += 1;
  }
}

export function createInitialWorldState(
  seed: number,
  mode: GameMode,
  difficulty: DifficultyMode,
  friendlyFire: boolean,
): MutableWorldState {
  return {
    tick: 0,
    simTimeS: 0,
    seed,
    mode,
    difficulty,
    friendlyFire,
    terrainRevision: 1,
    paused: false,
    bodyCount: 0,
    colliderCount: 0,
    arenaBounds: null,
    flagship: null,
    dockedPortName: null,
    ships: [],
    debris: [],
    obstacles: [],
    ports: [],
    fleetBlips: [],
    projectiles: [],
    impactBursts: [],
  };
}

export function syncWorldStateView(
  stateView: MutableWorldState,
  tick: number,
  simTimeS: number,
  seed: number,
  paused: boolean,
  rapierWorld: RAPIER.World,
  flagshipId: number | null,
  dockedPortName: string | null,
  ships: readonly Ship[],
  debris: readonly DebrisChunk[],
  arena: ArenaTerrain,
  projectiles: ProjectileManager,
): void {
  stateView.tick = tick;
  stateView.simTimeS = simTimeS;
  stateView.seed = seed;
  stateView.terrainRevision = arena.getTerrainRevision();
  stateView.paused = paused;
  stateView.bodyCount = rapierWorld.bodies.len();
  stateView.colliderCount = rapierWorld.colliders.len();
  stateView.arenaBounds = arena.getBounds();
  stateView.dockedPortName = dockedPortName;

  stateView.ships.length = 0;
  let flagshipView: ReadonlyShipView | null = null;
  for (let i = 0; i < ships.length; i += 1) {
    const ship = ships[i];
    if (ship === undefined) continue;
    const view = ship.getView();
    stateView.ships.push(view);
    if (ship.id === flagshipId) flagshipView = view;
  }
  stateView.flagship = flagshipView;

  stateView.debris.length = 0;
  for (let i = 0; i < debris.length; i += 1) {
    const chunk = debris[i];
    if (chunk !== undefined) stateView.debris.push(chunk.getView());
  }

  arena.fillObstacleViews(stateView.obstacles);
  arena.fillPortViews(stateView.ports);
  projectiles.fillViews(stateView.projectiles, stateView.impactBursts);
}
