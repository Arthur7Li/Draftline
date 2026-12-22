import type RAPIER from '@dimforge/rapier2d-compat';
import { getPortUpgradeCostC } from '../data/portSpecs';
import type { DifficultyMode, GameMode, PortCaptureState, PortFactionId, PortType } from '../schemas/campaign';
import type { ArsenalFactionId } from '../schemas/faction';
import { ARENA_WALL_THICKNESS_M } from './constants';
import type { DebrisChunk } from './debris';
import { createPortTurrets, type MutablePortTurret } from './portDefenses';
import type { ProjectileManager } from './projectiles';
import { VisualEventRing } from './visualEvents';
import type { Ship } from './ship';
import type { ReadonlyShipView } from './shipTypes';
import { SpatialCircleGrid } from './spatialObstacles';
import type {
  MutableWorldState,
  ReadonlyArenaBounds,
  ReadonlyObstacleView,
  ReadonlyPortView,
} from './worldTypes';

interface InternalObstacle {
  readonly view: ReadonlyObstacleView;
  readonly body: RAPIER.RigidBody;
  readonly colliderHandle: number;
}

export interface MutablePortRecord {
  readonly id: string;
  readonly name: string;
  readonly x_M: number;
  readonly y_M: number;
  radius_M: number;
  faction: PortFactionId;
  readonly portType: PortType;
  arsenalFaction: ArsenalFactionId;
  tier: 1 | 2 | 3;
  readonly isHomePort: boolean;
  captureProgress: number;
  captureState: PortCaptureState;
  turrets: MutablePortTurret[];
  buildProgress: number;
  buildBlueprintId: string | null;
  buildingName: string | null;
  upgradeInvestedC: number;
  upgradeCostC: number | null;
  convoyBonusStacks: number;
  convoyBonusTimerS: number;
  harvesterTimerS: number;
  convoyTimerS: number;
}

/**
 * Manages static rock obstacles (with spatial hash radius queries), Naval Ports,
 * Arena/Theater perimeter walls, and zero-allocation World state view synchronization.
 */
export class ArenaTerrain {
  private readonly obstacles: InternalObstacle[] = [];
  private readonly obstacleGrid = new SpatialCircleGrid<ReadonlyObstacleView>();
  private readonly obstacleColliderHandles = new Set<number>();
  private readonly ports: MutablePortRecord[] = [];
  private arenaBounds: ReadonlyArenaBounds | null = null;
  private perimeterBody: RAPIER.RigidBody | null = null;
  private terrainRevision = 1;
  private portRevision = 1;

  getBounds(): ReadonlyArenaBounds | null { return this.arenaBounds; }
  getTerrainRevision(): number { return this.terrainRevision; }
  getPortRevision(): number { return this.portRevision; }
  bumpPortRevision(): void { this.portRevision += 1; }
  getMutablePorts(): MutablePortRecord[] { return this.ports; }

  readonly isObstacleCollider = (colliderHandle: number): boolean =>
    this.obstacleColliderHandles.has(colliderHandle);

  addPort(port: Partial<ReadonlyPortView> & Pick<ReadonlyPortView, 'id' | 'name' | 'x_M' | 'y_M' | 'radius_M' | 'faction' | 'tier' | 'isHomePort'>): void {
    const baseProgress = port.faction === 'player' ? 1 : 0;
    const portType: PortType = port.portType ?? (port.isHomePort ? 'home' : 'trade');
    const arsenalFaction: ArsenalFactionId = port.arsenalFaction ?? 'nato';
    this.ports.push({
      id: port.id,
      name: port.name,
      x_M: port.x_M,
      y_M: port.y_M,
      radius_M: port.radius_M,
      faction: port.faction,
      portType,
      arsenalFaction,
      tier: port.tier,
      isHomePort: port.isHomePort,
      captureProgress: port.captureProgress ?? baseProgress,
      captureState: port.captureState ?? 'secure',
      turrets: createPortTurrets(portType, port.tier, arsenalFaction),
      buildProgress: port.buildProgress ?? 0,
      buildBlueprintId: null,
      buildingName: port.buildingName ?? null,
      upgradeInvestedC: port.upgradeInvestedC ?? 0,
      upgradeCostC: port.upgradeCostC !== undefined ? port.upgradeCostC : getPortUpgradeCostC(port.tier),
      convoyBonusStacks: port.convoyBonusStacks ?? 0,
      convoyBonusTimerS: 0,
      harvesterTimerS: 1,
      convoyTimerS: 28,
    });
    this.portRevision += 1;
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
    this.obstacles.push({ view, body, colliderHandle: collider.handle });
    this.obstacleGrid.insert(view);
    this.terrainRevision += 1;
    return view;
  }

  removeObstacle(obstacleId: number, rapierWorld: RAPIER.World): boolean {
    return this.removeObstacles(new Set([obstacleId]), rapierWorld) > 0;
  }

  removeObstacles(obstacleIds: ReadonlySet<number>, rapierWorld: RAPIER.World): number {
    if (obstacleIds.size === 0) return 0;
    let removed = 0;
    for (let i = this.obstacles.length - 1; i >= 0; i -= 1) {
      const obs = this.obstacles[i];
      if (obs === undefined || !obstacleIds.has(obs.view.id)) continue;
      rapierWorld.removeRigidBody(obs.body);
      this.obstacleColliderHandles.delete(obs.colliderHandle);
      this.obstacles.splice(i, 1);
      removed += 1;
    }
    if (removed > 0) {
      this.obstacleGrid.clear();
      for (let i = 0; i < this.obstacles.length; i += 1) {
        const obs = this.obstacles[i];
        if (obs !== undefined) this.obstacleGrid.insert(obs.view);
      }
      this.terrainRevision += 1;
    }
    return removed;
  }

  fillNearbyObstacles(cx_M: number, cy_M: number, radiusM: number, out: ReadonlyObstacleView[]): void {
    this.obstacleGrid.fillInRadius(cx_M, cy_M, radiusM, out);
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
        rapier.ColliderDesc.cuboid(w.hx, w.hy).setTranslation(w.x, w.y).setFriction(0.05).setRestitution(0.3),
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
    this.obstacleGrid.clear();
    this.obstacleColliderHandles.clear();
    this.ports.length = 0;
    this.arenaBounds = null;
    this.perimeterBody = null;
    this.terrainRevision += 1;
    this.portRevision += 1;
  }
}

export function createInitialWorldState(
  seed: number,
  mode: GameMode,
  difficulty: DifficultyMode,
  friendlyFire: boolean,
): MutableWorldState {
  return {
    tick: 0, simTimeS: 0, seed, mode, difficulty, friendlyFire,
    terrainRevision: 1, portRevision: 1, paused: false, bodyCount: 0, colliderCount: 0,
    arenaBounds: null, flagship: null, dockedPortName: null, activeCapturePort: null,
    progression: null, ships: [], debris: [], obstacles: [], ports: [],
    shoals: [], salvageOrbs: [], fleetBlips: [], skirmishBlips: [], projectiles: [], decoyClouds: [], impactBursts: [],
    visualEvents: new VisualEventRing(),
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
  const nextTerrainRev = arena.getTerrainRevision();
  const nextPortRev = arena.getPortRevision();
  stateView.tick = tick;
  stateView.simTimeS = simTimeS;
  stateView.seed = seed;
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

  if (stateView.terrainRevision !== nextTerrainRev || (stateView.obstacles.length === 0 && tick === 0)) {
    arena.fillObstacleViews(stateView.obstacles);
    stateView.terrainRevision = nextTerrainRev;
  }
  if (stateView.portRevision !== nextPortRev || (stateView.ports.length === 0 && tick === 0)) {
    arena.fillPortViews(stateView.ports);
    stateView.portRevision = nextPortRev;
  }
  projectiles.fillViews(stateView.projectiles, stateView.impactBursts);
}
