import { BUILTIN_BLUEPRINTS, GUNBOAT_STRIKER_BLUEPRINT } from '../data/blueprints';
import type { ShipBlueprint } from '../schemas/blueprint';
import type { CampaignWaypoint, CampaignWorldPlan } from '../schemas/campaign';
import type { SeededPrng } from './prng';
import type { Ship } from './ship';
import type { FactionId } from './shipTypes';
import type { ReadonlyFleetBlipView, ReadonlyObstacleView, ReadonlyPortView } from './worldTypes';

export interface CampaignWorldHost {
  getPrng(): SeededPrng;
  getFlagship(): Ship | null;
  getShips(): readonly Ship[];
  getObstacles(): readonly ReadonlyObstacleView[];
  getPorts(): readonly ReadonlyPortView[];
  spawnShip(
    blueprint: ShipBlueprint, x_M?: number, y_M?: number, rotationRad?: number,
    faction?: FactionId, aiControlled?: boolean, orbitSign?: 1 | -1,
  ): Ship;
  removeShip(shipId: number): boolean;
  spawnObstacle(x_M: number, y_M: number, radius_M: number): unknown;
  setArenaBounds(halfWidth_M: number, halfHeight_M: number, wallThickness_M?: number): unknown;
  addPort(port: ReadonlyPortView): void;
  setFlagshipId(shipId: number | null): void;
}

interface FleetRecord {
  readonly id: string;
  readonly name: string;
  readonly faction: 'player' | 'enemy';
  readonly isElite: boolean;
  readonly tier: 1 | 2 | 3;
  readonly waypoints: readonly CampaignWaypoint[];
  blueprints: ShipBlueprint[];
  activeShipIds: number[];
  x_M: number;
  y_M: number;
  headingRad: number;
  wpIndex: number;
  state: 'dormant' | 'active' | 'cleared';
  respawnTimerS: number;
}

const SPAWN_RADIUS_M = 420;
const DESPAWN_RADIUS_M = 620;
const HARD_DESPAWN_RADIUS_M = 760;
const MAX_ACTIVE_AI_SHIPS = 18;
const STREAM_INTERVAL_S = 0.25;
const CLEAR_RESPAWN_DELAY_S = 120;

export function lookupBlueprintById(id: string): ShipBlueprint {
  return BUILTIN_BLUEPRINTS.find((b) => b.id === id) ?? GUNBOAT_STRIKER_BLUEPRINT;
}

function isClearSpot(x: number, y: number, obstacles: readonly ReadonlyObstacleView[], halfW: number, halfH: number): boolean {
  if (Math.abs(x) > halfW - 28 || Math.abs(y) > halfH - 28) return false;
  for (let i = 0; i < obstacles.length; i += 1) {
    const o = obstacles[i];
    if (o !== undefined && Math.hypot(x - o.x_M, y - o.y_M) < o.radius_M + 20) return false;
  }
  return true;
}

/**
 * Streams generated Campaign fleets inside an Active Simulation Bubble while advancing
 * dormant Elite Agent fleets smoothly along their patrol waypoints at zero Rapier cost.
 */
export class CampaignDirector {
  private readonly plan: CampaignWorldPlan;
  private readonly fleets: FleetRecord[];
  private playerBlueprint: ShipBlueprint;
  private dockedPortName: string | null = null;
  private focusX_M: number;
  private focusY_M: number;
  private streamTimerS = 0;

  constructor(plan: CampaignWorldPlan, host: CampaignWorldHost) {
    this.plan = plan;
    this.focusX_M = plan.spawnX_M;
    this.focusY_M = plan.spawnY_M;
    this.playerBlueprint = lookupBlueprintById(plan.config.starterShipId);

    host.setArenaBounds(plan.halfWidth_M, plan.halfHeight_M);
    for (const port of plan.ports) host.addPort(port);
    for (const isl of plan.islands) host.spawnObstacle(isl.x_M, isl.y_M, isl.radius_M);

    const flagship = host.spawnShip(
      this.playerBlueprint, plan.spawnX_M, plan.spawnY_M, plan.spawnRotRad, 'player', false, 1,
    );
    host.setFlagshipId(flagship.id);

    this.fleets = plan.fleets.map((f) => ({
      id: f.id,
      name: f.name,
      faction: f.faction,
      isElite: f.isElite,
      tier: f.tier,
      waypoints: f.patrolWaypoints,
      blueprints: f.blueprintIds.map(lookupBlueprintById),
      activeShipIds: [],
      x_M: f.x_M,
      y_M: f.y_M,
      headingRad: f.headingRad,
      wpIndex: Math.min(1, Math.max(0, f.patrolWaypoints.length - 1)),
      state: 'dormant',
      respawnTimerS: 0,
    }));
    this.reconcileActiveBubble(host);
    this.updateDockedPort(host);
  }

  setPlayerBlueprint(bp: ShipBlueprint): void { this.playerBlueprint = bp; }
  getDockedPortName(): string | null { return this.dockedPortName; }
  getSpawnCoords(): { readonly x_M: number; readonly y_M: number; readonly rotRad: number; readonly blueprint: ShipBlueprint } {
    return { x_M: this.plan.spawnX_M, y_M: this.plan.spawnY_M, rotRad: this.plan.spawnRotRad, blueprint: this.playerBlueprint };
  }

  updateDockedPort(host: CampaignWorldHost): Ship | null {
    const flagship = host.getFlagship();
    this.dockedPortName = null;
    if (flagship === null) return null;
    const pos = flagship.body.translation();
    this.focusX_M = pos.x;
    this.focusY_M = pos.y;
    const ports = host.getPorts();
    for (let i = 0; i < ports.length; i += 1) {
      const port = ports[i];
      if (port === undefined || port.faction !== 'player') continue;
      if (Math.hypot(pos.x - port.x_M, pos.y - port.y_M) <= port.radius_M) {
        this.dockedPortName = port.name;
        break;
      }
    }
    return flagship;
  }

  step(host: CampaignWorldHost, dt: number): void {
    const flagship = this.updateDockedPort(host);
    if (flagship !== null && this.dockedPortName !== null) {
      flagship.stepRegrowth(dt);
    }

    // Advance dormant fleets along patrol routes & tick cleared respawn cooldowns
    const liveShips = host.getShips();
    for (let i = 0; i < this.fleets.length; i += 1) {
      const f = this.fleets[i];
      if (f === undefined) continue;
      if (f.state === 'dormant') {
        const wp = f.waypoints[f.wpIndex];
        if (wp !== undefined) {
          const dx = wp.x_M - f.x_M;
          const dy = wp.y_M - f.y_M;
          const dist = Math.hypot(dx, dy);
          const speed = f.isElite ? 14 : 8;
          if (dist < 18) {
            f.wpIndex = (f.wpIndex + 1) % f.waypoints.length;
          } else {
            f.headingRad = Math.atan2(dy, dx);
            f.x_M += (dx / dist) * speed * dt;
            f.y_M += (dy / dist) * speed * dt;
          }
        }
      } else if (f.state === 'cleared') {
        f.respawnTimerS += dt;
        if (f.respawnTimerS >= CLEAR_RESPAWN_DELAY_S && Math.hypot(f.x_M - this.focusX_M, f.y_M - this.focusY_M) > DESPAWN_RADIUS_M) {
          f.state = 'dormant';
          f.respawnTimerS = 0;
        }
      } else {
        this.syncActiveFleetShips(f, liveShips);
      }
    }

    this.streamTimerS -= dt;
    if (this.streamTimerS <= 0) {
      this.streamTimerS = STREAM_INTERVAL_S;
      this.reconcileActiveBubble(host);
    }
  }

  private syncActiveFleetShips(f: FleetRecord, liveShips: readonly Ship[]): void {
    let sx = 0;
    let sy = 0;
    let alive = 0;
    const wp = f.waypoints[f.wpIndex];
    for (let k = f.activeShipIds.length - 1; k >= 0; k -= 1) {
      const id = f.activeShipIds[k];
      const ship = liveShips.find((s) => s.id === id);
      if (ship === undefined) {
        f.activeShipIds.splice(k, 1);
        continue;
      }
      const p = ship.body.translation();
      sx += p.x;
      sy += p.y;
      alive += 1;
      if (wp !== undefined && ship.aiControlled) {
        ship.patrolX_M = wp.x_M;
        ship.patrolY_M = wp.y_M;
      }
    }
    if (alive === 0) {
      f.state = 'cleared';
      f.respawnTimerS = 0;
      return;
    }
    f.x_M = sx / alive;
    f.y_M = sy / alive;
    if (wp !== undefined && Math.hypot(wp.x_M - f.x_M, wp.y_M - f.y_M) < 48) {
      f.wpIndex = (f.wpIndex + 1) % f.waypoints.length;
    }
  }

  private reconcileActiveBubble(host: CampaignWorldHost): void {
    const liveShips = host.getShips();
    for (let i = 0; i < this.fleets.length; i += 1) {
      const f = this.fleets[i];
      if (f === undefined || f.state !== 'active') continue;
      const dist = Math.hypot(f.x_M - this.focusX_M, f.y_M - this.focusY_M);
      if (dist <= DESPAWN_RADIUS_M) continue;

      let fighting = false;
      for (const id of f.activeShipIds) {
        const s = liveShips.find((ls) => ls.id === id);
        if (s !== undefined && s.aiTargetId !== null) {
          fighting = true;
          break;
        }
      }
      if (!fighting || dist > HARD_DESPAWN_RADIUS_M) {
        for (const id of f.activeShipIds) host.removeShip(id);
        f.activeShipIds = [];
        f.state = 'dormant';
      }
    }

    let activeAiCount = 0;
    for (const s of host.getShips()) if (s.aiControlled) activeAiCount += 1;
    if (activeAiCount >= MAX_ACTIVE_AI_SHIPS) return;

    const obstacles = host.getObstacles();
    for (let i = 0; i < this.fleets.length; i += 1) {
      const f = this.fleets[i];
      if (f === undefined || f.state !== 'dormant') continue;
      if (Math.hypot(f.x_M - this.focusX_M, f.y_M - this.focusY_M) > SPAWN_RADIUS_M) continue;
      if (activeAiCount + f.blueprints.length > MAX_ACTIVE_AI_SHIPS && activeAiCount > 0) continue;

      f.state = 'active';
      f.activeShipIds = [];
      const wp = f.waypoints[f.wpIndex];
      for (let bIdx = 0; bIdx < f.blueprints.length; bIdx += 1) {
        const bp = f.blueprints[bIdx];
        if (bp === undefined) continue;
        const offset = (bIdx - (f.blueprints.length - 1) * 0.5) * 26;
        let sx = f.x_M - Math.sin(f.headingRad) * offset;
        let sy = f.y_M + Math.cos(f.headingRad) * offset;
        if (!isClearSpot(sx, sy, obstacles, this.plan.halfWidth_M, this.plan.halfHeight_M)) {
          sx = f.x_M;
          sy = f.y_M;
        }
        const ship = host.spawnShip(bp, sx, sy, f.headingRad, f.faction, true, bIdx % 2 === 0 ? 1 : -1);
        ship.isElite = f.isElite && bIdx === 0;
        if (wp !== undefined) { ship.patrolX_M = wp.x_M; ship.patrolY_M = wp.y_M; }
        f.activeShipIds.push(ship.id);
        activeAiCount += 1;
      }
    }
  }

  fillBlipViews(out: ReadonlyFleetBlipView[]): void {
    out.length = 0;
    for (let i = 0; i < this.fleets.length; i += 1) {
      const f = this.fleets[i];
      if (f === undefined || f.state === 'cleared') continue;
      out.push({
        id: f.id,
        name: f.name,
        faction: f.faction,
        isElite: f.isElite,
        tier: f.tier,
        x_M: f.x_M,
        y_M: f.y_M,
        active: f.state === 'active',
        shipCount: f.state === 'active' ? f.activeShipIds.length : f.blueprints.length,
      });
    }
  }
}
