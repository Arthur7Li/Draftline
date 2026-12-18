import { BUILTIN_BLUEPRINTS, GUNBOAT_STRIKER_BLUEPRINT } from '../data/blueprints';
import type { ShipBlueprint } from '../schemas/blueprint';
import type { CampaignWaypoint } from '../schemas/campaign';
import type { ArsenalFactionId } from '../schemas/faction';
import type { SeededPrng } from './prng';
import type { Ship } from './ship';
import type { FactionId } from './shipTypes';
import type { FleetMissionType, ReadonlyFleetBlipView, ReadonlyObstacleView } from './worldTypes';

export interface FleetRecord {
  readonly id: string;
  readonly name: string;
  readonly faction: 'player' | 'enemy';
  readonly arsenalFaction?: ArsenalFactionId;
  readonly isElite: boolean;
  readonly isGrandArmada?: boolean;
  readonly isSuperFlagship?: boolean;
  flagshipStripped?: boolean;
  scaledForCoop?: boolean;
  readonly tier: 1 | 2 | 3;
  readonly waypoints: readonly CampaignWaypoint[];
  templateBlueprintIds?: readonly string[];
  blueprints: ShipBlueprint[];
  activeShipIds: number[];
  x_M: number;
  y_M: number;
  headingRad: number;
  wpIndex: number;
  state: 'dormant' | 'active' | 'cleared';
  respawnTimerS: number;
  missionType: FleetMissionType;
  targetPortId?: string;
  targetX_M?: number;
  targetY_M?: number;
  flagshipAlive: boolean;
  flagshipShipId: number | null;
  homePortId?: string;
  targetShoalId?: string;
  harvesterPhase?: 'to_shoal' | 'harvesting' | 'returning';
  cargoR?: number;
  cargoCapR?: number;
  convoyManifestR?: number;
}

export interface BubbleHost {
  getPrng(): SeededPrng;
  getShips(): readonly Ship[];
  getObstacles(): readonly ReadonlyObstacleView[];
  spawnShip(
    blueprint: ShipBlueprint, x_M?: number, y_M?: number, rotationRad?: number,
    faction?: FactionId, aiControlled?: boolean, orbitSign?: 1 | -1,
  ): Ship;
  removeShip(shipId: number): boolean;
}

const SPAWN_RADIUS_M = 420;
const DESPAWN_RADIUS_M = 620;
const HARD_DESPAWN_RADIUS_M = 760;
const MAX_ACTIVE_AI_SHIPS = 18;
const CLEAR_RESPAWN_DELAY_S = 120;

export function lookupBlueprintById(id: string): ShipBlueprint {
  return BUILTIN_BLUEPRINTS.find((b) => b.id === id) ?? GUNBOAT_STRIKER_BLUEPRINT;
}

function findNearestClearSpot(
  x: number, y: number, idx: number, obstacles: readonly ReadonlyObstacleView[], halfW: number, halfH: number,
): { readonly x: number; readonly y: number } {
  const cx = Math.max(-halfW + 30, Math.min(halfW - 30, x));
  const cy = Math.max(-halfH + 30, Math.min(halfH - 30, y));
  if (isClearSpot(cx, cy, obstacles, halfW, halfH)) return { x: cx, y: cy };
  for (let ring = 1; ring <= 6; ring += 1) {
    const r = ring * 26;
    for (let k = 0; k < 8; k += 1) {
      const a = (k / 8) * Math.PI * 2 + idx * 0.7;
      const px = Math.max(-halfW + 30, Math.min(halfW - 30, cx + Math.cos(a) * r));
      const py = Math.max(-halfH + 30, Math.min(halfH - 30, cy + Math.sin(a) * r));
      if (isClearSpot(px, py, obstacles, halfW, halfH)) return { x: px, y: py };
    }
  }
  return { x: cx, y: cy };
}

function isClearSpot(x: number, y: number, obstacles: readonly ReadonlyObstacleView[], halfW: number, halfH: number): boolean {
  if (Math.abs(x) > halfW - 28 || Math.abs(y) > halfH - 28) return false;
  for (let i = 0; i < obstacles.length; i += 1) {
    const o = obstacles[i];
    if (o !== undefined && Math.hypot(x - o.x_M, y - o.y_M) < o.radius_M + 20) return false;
  }
  return true;
}

export function stepFleetRecords(
  fleets: readonly FleetRecord[],
  liveShips: readonly Ship[],
  focusX_M: number,
  focusY_M: number,
  dt: number,
): void {
  for (let i = 0; i < fleets.length; i += 1) {
    const f = fleets[i];
    if (f === undefined) continue;
    if (f.state === 'dormant') {
      const tx = f.targetX_M ?? f.waypoints[f.wpIndex]?.x_M;
      const ty = f.targetY_M ?? f.waypoints[f.wpIndex]?.y_M;
      if (tx !== undefined && ty !== undefined) {
        const dx = tx - f.x_M;
        const dy = ty - f.y_M;
        const dist = Math.hypot(dx, dy);
        const speed = f.missionType === 'counter_attack' ? 15
          : f.missionType === 'grand_armada' ? 13
            : f.isElite ? 14
              : f.missionType === 'reinforce' ? 13
                : f.missionType === 'scramble' || f.missionType === 'assault' ? 12
                  : f.missionType === 'harvester' ? 11
                    : f.missionType === 'convoy' ? 10 : 8;
        if (dist < 18) {
          if (f.targetX_M === undefined && f.waypoints.length > 0) f.wpIndex = (f.wpIndex + 1) % f.waypoints.length;
        } else {
          f.headingRad = Math.atan2(dy, dx);
          f.x_M += (dx / dist) * speed * dt;
          f.y_M += (dy / dist) * speed * dt;
        }
      }
    } else if (f.state === 'cleared') {
      f.respawnTimerS += dt;
      if (
        f.respawnTimerS >= CLEAR_RESPAWN_DELAY_S && f.missionType === 'patrol'
        && !f.id.startsWith('yard_') && !f.id.startsWith('counter_attack_') && !f.id.startsWith('grand_armada_')
        && Math.hypot(f.x_M - focusX_M, f.y_M - focusY_M) > DESPAWN_RADIUS_M
      ) {
        if (f.templateBlueprintIds !== undefined && f.templateBlueprintIds.length > 0) {
          f.blueprints = f.templateBlueprintIds.map(lookupBlueprintById);
        }
        if (f.blueprints.length > 0) {
          f.state = 'dormant';
          f.respawnTimerS = 0;
        }
      }
    } else {
      syncActiveFleetShips(f, liveShips);
    }
  }
}

function syncActiveFleetShips(f: FleetRecord, liveShips: readonly Ship[]): void {
  let sx = 0;
  let sy = 0;
  let alive = 0;
  const wp = f.waypoints[f.wpIndex];
  const tx = f.targetX_M ?? wp?.x_M;
  const ty = f.targetY_M ?? wp?.y_M;

  for (let k = f.activeShipIds.length - 1; k >= 0; k -= 1) {
    const id = f.activeShipIds[k];
    const ship = liveShips.find((s) => s.id === id);
    if (ship === undefined) {
      if (id === f.flagshipShipId) {
        f.flagshipAlive = false;
        f.flagshipShipId = null;
      }
      f.activeShipIds.splice(k, 1);
      continue;
    }
    const p = ship.body.translation();
    sx += p.x;
    sy += p.y;
    alive += 1;
    if (tx !== undefined && ty !== undefined && ship.aiControlled) {
      ship.patrolX_M = tx;
      ship.patrolY_M = ty;
    }
  }
  if (alive === 0) {
    f.state = 'cleared';
    f.respawnTimerS = 0;
    return;
  }
  f.x_M = sx / alive;
  f.y_M = sy / alive;
  if (f.targetX_M === undefined && wp !== undefined && Math.hypot(wp.x_M - f.x_M, wp.y_M - f.y_M) < 48) {
    f.wpIndex = (f.wpIndex + 1) % f.waypoints.length;
  }
}

export function reconcileActiveBubble(
  host: BubbleHost,
  fleets: readonly FleetRecord[],
  focusX_M: number,
  focusY_M: number,
  halfWidth_M: number,
  halfHeight_M: number,
  flagshipId: number | null = null,
): void {
  const liveShips = host.getShips();
  for (let i = 0; i < fleets.length; i += 1) {
    const f = fleets[i];
    if (f === undefined || f.state !== 'active') continue;
    const dist = Math.hypot(f.x_M - focusX_M, f.y_M - focusY_M);
    if (dist <= DESPAWN_RADIUS_M) continue;
    const fighting = f.activeShipIds.some((id) => liveShips.find((ls) => ls.id === id)?.aiTargetId !== null);
    if (!fighting || dist > HARD_DESPAWN_RADIUS_M) {
      if (f.missionType !== 'harvester' && f.missionType !== 'convoy') {
        const survivingBps: ShipBlueprint[] = [];
        for (const id of f.activeShipIds) {
          const aliveShip = liveShips.find((ls) => ls.id === id);
          if (aliveShip !== undefined) survivingBps.push(aliveShip.blueprint);
        }
        if (survivingBps.length > 0) {
          f.blueprints = survivingBps;
          if (!f.flagshipAlive) f.flagshipStripped = true;
        }
      }
      for (const id of f.activeShipIds) {
        if (id !== flagshipId) host.removeShip(id);
      }
      f.activeShipIds = [];
      f.flagshipShipId = null;
      f.state = 'dormant';
    }
  }

  let activeAiCount = 0;
  for (const s of host.getShips()) if (s.aiControlled) activeAiCount += 1;

  const obstacles = host.getObstacles();
  const spawnPass = (priorityOnly: boolean) => {
    for (let i = 0; i < fleets.length; i += 1) {
      const f = fleets[i];
      if (f === undefined || f.state !== 'dormant' || f.blueprints.length === 0) continue;
      const isHighPri = Boolean(f.isGrandArmada) || f.missionType === 'counter_attack';
      if (priorityOnly ? !isHighPri : isHighPri) continue;
      if (Math.hypot(f.x_M - focusX_M, f.y_M - focusY_M) > SPAWN_RADIUS_M) continue;
      if (!f.isGrandArmada && activeAiCount + f.blueprints.length > MAX_ACTIVE_AI_SHIPS && activeAiCount > 0) continue;

      f.state = 'active';
      f.activeShipIds = [];
      f.flagshipShipId = null;
      const wp = f.waypoints[f.wpIndex];
      const tx = f.targetX_M ?? wp?.x_M;
      const ty = f.targetY_M ?? wp?.y_M;

      for (let bIdx = 0; bIdx < f.blueprints.length; bIdx += 1) {
        const bp = f.blueprints[bIdx];
        if (bp === undefined) continue;
        if (bIdx === 0 && (f.missionType === 'counter_attack' || f.missionType === 'grand_armada') && !f.flagshipAlive && !f.flagshipStripped) continue;
        const offset = (bIdx - (f.blueprints.length - 1) * 0.5) * 26;
        const spot = findNearestClearSpot(
          f.x_M - Math.sin(f.headingRad) * offset, f.y_M + Math.cos(f.headingRad) * offset,
          bIdx, obstacles, halfWidth_M, halfHeight_M,
        );
        const ship = host.spawnShip(bp, spot.x, spot.y, f.headingRad, f.faction, true, bIdx % 2 === 0 ? 1 : -1);
        ship.isElite = f.isElite && bIdx === 0;
        if (bIdx === 0 && (f.missionType === 'harvester' || f.missionType === 'convoy')) ship.aiMem.isCivilian = true;
        if (bIdx === 0 && (f.missionType === 'counter_attack' || f.missionType === 'grand_armada') && f.flagshipAlive) {
          ship.aiMem.isTaskForceFlagship = true;
          if (f.isGrandArmada) ship.aiMem.isGrandArmada = true;
          f.flagshipShipId = ship.id;
        }
        if (tx !== undefined && ty !== undefined) { ship.patrolX_M = tx; ship.patrolY_M = ty; }
        f.activeShipIds.push(ship.id);
        activeAiCount += 1;
      }
    }
  };
  spawnPass(true);
  spawnPass(false);
}

export function fillFleetBlipViews(fleets: readonly FleetRecord[], out: ReadonlyFleetBlipView[]): void {
  out.length = 0;
  for (let i = 0; i < fleets.length; i += 1) {
    const f = fleets[i];
    if (f === undefined || f.state === 'cleared') continue;
    out.push({
      id: f.id, name: f.name, faction: f.faction, isElite: f.isElite, missionType: f.missionType, tier: f.tier,
      x_M: f.x_M, y_M: f.y_M, targetX_M: f.targetX_M ?? null, targetY_M: f.targetY_M ?? null,
      active: f.state === 'active', isGrandArmada: Boolean(f.isGrandArmada),
      shipCount: f.state === 'active' ? f.activeShipIds.length : f.blueprints.length,
    });
  }
}
