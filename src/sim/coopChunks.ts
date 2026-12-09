import type { CampaignPortPlan, CampaignShoalPlan } from '../schemas/campaign';
import type { SavedPortState } from '../schemas/campaignSave';
import type { CoopChunkCoord } from '../schemas/coop';
import type { NetChunkPayload, NetPortDynamic } from '../schemas/coopNet';
import type { ArsenalFactionId } from '../schemas/faction';
import type { MutablePortRecord } from './arena';
import { chunkBounds, generateCoopSectorChunk, hashChunkSeed, worldToChunkCoord, type CoopChunkPlan, type CoopFleetPlan } from './coopWorldGen';
import { createPortTurrets } from './portDefenses';
import type { ReadonlyObstacleView, ReadonlyPortView, ReadonlyShoalView } from './worldTypes';

export const COOP_CHUNK_LOAD_RADIUS_M = 1500;
export const COOP_CHUNK_UNLOAD_RADIUS_M = 2400;

export interface CoopChunkHost {
  spawnObstacle(x_M: number, y_M: number, radius_M: number): ReadonlyObstacleView;
  removeObstacles(obstacleIds: ReadonlySet<number>): number;
  addPort(port: Partial<ReadonlyPortView> & Pick<ReadonlyPortView, 'id' | 'name' | 'x_M' | 'y_M' | 'radius_M' | 'faction' | 'tier' | 'isHomePort'>): void;
  addShoals(shoals: readonly CampaignShoalPlan[]): void;
  addFleetPlan(fleet: CoopFleetPlan): void;
  getMutablePorts(): MutablePortRecord[];
  getShoalViews(): readonly ReadonlyShoalView[];
}

interface CoopChunkRecord {
  readonly key: string;
  readonly plan: CoopChunkPlan;
  physicsLoaded: boolean;
  obstacleIds: number[];
  obstacleViews: ReadonlyObstacleView[];
}

export function toNetPortDynamic(p: MutablePortRecord): NetPortDynamic {
  return {
    id: p.id, name: p.name, x_M: p.x_M, y_M: p.y_M, radius_M: p.radius_M,
    faction: p.faction, portType: p.portType, arsenalFaction: p.arsenalFaction,
    tier: p.tier, isHomePort: p.isHomePort, captureProgress: p.captureProgress, captureState: p.captureState,
    turrets: p.turrets.map((t) => ({
      slotIndex: t.slotIndex, localX_M: t.localX_M, localY_M: t.localY_M, blockId: t.blockId,
      aimRad: t.aimRad, hp: t.hp, maxHp: t.maxHp, alive: t.alive, pointDefense: t.pointDefense,
    })),
    buildProgress: p.buildProgress, buildingName: p.buildingName,
    upgradeInvestedC: p.upgradeInvestedC, upgradeCostC: p.upgradeCostC, convoyBonusStacks: p.convoyBonusStacks,
  };
}

function isPortModifiedFromBaseline(live: MutablePortRecord, base: CampaignPortPlan): boolean {
  if (
    live.faction !== base.faction || live.arsenalFaction !== base.arsenalFaction ||
    live.tier !== base.tier || live.radius_M !== base.radius_M ||
    live.captureState !== 'secure' || Math.abs(live.captureProgress - (base.faction === 'player' ? 1 : 0)) > 1e-4 ||
    live.upgradeInvestedC > 0 || live.buildProgress > 0 || live.convoyBonusStacks > 0
  ) return true;
  for (let i = 0; i < live.turrets.length; i += 1) {
    const t = live.turrets[i];
    if (t !== undefined && (!t.alive || t.hp < t.maxHp || t.regenDelayS > 0)) return true;
  }
  return false;
}

function applySavedPortState(port: MutablePortRecord, sp: SavedPortState): void {
  port.faction = sp.faction;
  port.arsenalFaction = sp.arsenalFaction;
  port.tier = sp.tier;
  port.radius_M = sp.radius_M;
  port.captureProgress = sp.captureProgress;
  port.captureState = sp.captureState;
  port.upgradeInvestedC = sp.upgradeInvestedC;
  port.upgradeCostC = sp.upgradeCostC;
  port.buildProgress = sp.buildProgress ?? 0;
  port.buildBlueprintId = sp.buildBlueprintId ?? null;
  port.buildingName = sp.buildingName ?? null;
  port.convoyBonusStacks = sp.convoyBonusStacks ?? 0;
  port.convoyBonusTimerS = sp.convoyBonusTimerS ?? 0;
  port.turrets = createPortTurrets(port.portType, port.tier, port.arsenalFaction);
  for (let t = 0; t < port.turrets.length; t += 1) {
    const tur = port.turrets[t];
    if (tur === undefined) continue;
    tur.alive = sp.turretsAlive[t] ?? true;
    tur.hp = sp.turretHp?.[t] ?? (tur.alive ? tur.maxHp : 0);
    tur.regenDelayS = sp.turretRegenDelayS?.[t] ?? 0;
  }
}

/**
 * Streams 2x2 km Voronoi ocean chunks around active player focus positions,
 * hibernating distant Rapier island bodies while preserving sparse Realm deltas.
 */
export class CoopChunkManager {
  private readonly worldSeed: number;
  private readonly rivalFactionIds: readonly ArsenalFactionId[] | undefined;
  private readonly chunks = new Map<string, CoopChunkRecord>();
  private readonly baselinePorts = new Map<string, CampaignPortPlan>();

  constructor(worldSeed: number, rivalFactionIds?: readonly ArsenalFactionId[]) {
    this.worldSeed = worldSeed;
    this.rivalFactionIds = rivalFactionIds;
  }

  private static key(cx: number, cy: number): string {
    return `${cx},${cy}`;
  }

  getDiscoveredChunkCount(): number {
    return this.chunks.size;
  }

  getLoadedChunkCount(): number {
    let count = 0;
    for (const rec of this.chunks.values()) if (rec.physicsLoaded) count += 1;
    return count;
  }

  isChunkPhysicsLoaded(cx: number, cy: number): boolean {
    return this.chunks.get(CoopChunkManager.key(cx, cy))?.physicsLoaded ?? false;
  }

  private minDistToChunk(focusPoints: readonly { readonly x_M: number; readonly y_M: number }[], cx: number, cy: number): number {
    const b = chunkBounds(cx, cy);
    let minD = Infinity;
    for (let i = 0; i < focusPoints.length; i += 1) {
      const p = focusPoints[i];
      if (p === undefined) continue;
      const dx = p.x_M < b.minX ? b.minX - p.x_M : p.x_M > b.maxX ? p.x_M - b.maxX : 0;
      const dy = p.y_M < b.minY ? b.minY - p.y_M : p.y_M > b.maxY ? p.y_M - b.maxY : 0;
      const d = Math.hypot(dx, dy);
      if (d < minD) minD = d;
    }
    return minD;
  }

  private loadChunkIslands(rec: CoopChunkRecord, host: CoopChunkHost): void {
    if (rec.physicsLoaded) return;
    rec.obstacleIds.length = 0;
    rec.obstacleViews.length = 0;
    for (let i = 0; i < rec.plan.islands.length; i += 1) {
      const isl = rec.plan.islands[i];
      if (isl === undefined) continue;
      const view = host.spawnObstacle(isl.x_M, isl.y_M, isl.radius_M);
      rec.obstacleIds.push(view.id);
      rec.obstacleViews.push(view);
    }
    rec.physicsLoaded = true;
  }

  private registerNewChunk(cx: number, cy: number, host: CoopChunkHost, skipFleets = false): CoopChunkRecord {
    const k = CoopChunkManager.key(cx, cy);
    const existing = this.chunks.get(k);
    if (existing !== undefined) return existing;
    const plan = generateCoopSectorChunk(this.worldSeed, cx, cy, this.rivalFactionIds);
    for (const p of plan.ports) {
      this.baselinePorts.set(p.id, p);
      host.addPort(p);
    }
    if (plan.shoals.length > 0) host.addShoals(plan.shoals);
    if (!skipFleets) {
      for (const fl of plan.fleets) host.addFleetPlan(fl);
    }
    const baseObsId = ((hashChunkSeed(this.worldSeed, cx, cy) & 0x1fffff) * 64) + 1;
    const rec: CoopChunkRecord = {
      key: k, plan, physicsLoaded: false, obstacleIds: [],
      obstacleViews: plan.islands.map((isl, idx) => ({ id: -(baseObsId + idx), ...isl })),
    };
    this.chunks.set(k, rec);
    return rec;
  }

  ensureOriginChunk(host: CoopChunkHost): NetChunkPayload | null {
    const existed = this.chunks.has(CoopChunkManager.key(0, 0));
    const rec = this.registerNewChunk(0, 0, host);
    this.loadChunkIslands(rec, host);
    if (existed) return null;
    return this.buildNetChunkPayload(0, 0, host.getMutablePorts(), host.getShoalViews());
  }

  updateStreaming(
    focusPoints: readonly { readonly x_M: number; readonly y_M: number }[],
    host: CoopChunkHost,
  ): NetChunkPayload[] {
    const newlyDiscoveredCoords: CoopChunkCoord[] = [];
    if (focusPoints.length > 0) {
      const candidates = new Map<string, CoopChunkCoord>();
      for (let i = 0; i < focusPoints.length; i += 1) {
        const p = focusPoints[i];
        if (p === undefined) continue;
        const base = worldToChunkCoord(p.x_M, p.y_M);
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            const cx = base.cx + dx;
            const cy = base.cy + dy;
            candidates.set(CoopChunkManager.key(cx, cy), { cx, cy });
          }
        }
      }
      for (const { cx, cy } of candidates.values()) {
        if (this.minDistToChunk(focusPoints, cx, cy) > COOP_CHUNK_LOAD_RADIUS_M) continue;
        const k = CoopChunkManager.key(cx, cy);
        const isNew = !this.chunks.has(k);
        const rec = this.registerNewChunk(cx, cy, host);
        this.loadChunkIslands(rec, host);
        if (isNew) newlyDiscoveredCoords.push({ cx, cy });
      }
    }

    const removeIds = new Set<number>();
    for (const rec of this.chunks.values()) {
      if (!rec.physicsLoaded) continue;
      if (focusPoints.length === 0 || this.minDistToChunk(focusPoints, rec.plan.cx, rec.plan.cy) > COOP_CHUNK_UNLOAD_RADIUS_M) {
        for (const id of rec.obstacleIds) removeIds.add(id);
        rec.obstacleIds.length = 0;
        rec.physicsLoaded = false;
      }
    }
    if (removeIds.size > 0) host.removeObstacles(removeIds);

    if (newlyDiscoveredCoords.length === 0) return [];
    const livePorts = host.getMutablePorts();
    const liveShoals = host.getShoalViews();
    const out: NetChunkPayload[] = [];
    for (const { cx, cy } of newlyDiscoveredCoords) {
      const payload = this.buildNetChunkPayload(cx, cy, livePorts, liveShoals);
      if (payload !== null) out.push(payload);
    }
    return out;
  }

  hydrateDiscoveredChunks(
    coords: readonly CoopChunkCoord[],
    modifiedPorts: readonly SavedPortState[],
    host: CoopChunkHost,
    skipFleets = true,
  ): void {
    this.chunks.clear();
    this.baselinePorts.clear();
    for (const { cx, cy } of coords) this.registerNewChunk(cx, cy, host, skipFleets);
    if (!this.chunks.has(CoopChunkManager.key(0, 0))) this.registerNewChunk(0, 0, host, skipFleets);

    const modMap = new Map(modifiedPorts.map((p) => [p.id, p]));
    for (const port of host.getMutablePorts()) {
      const saved = modMap.get(port.id);
      if (saved !== undefined) applySavedPortState(port, saved);
    }
  }

  exportDiscoveredCoords(): CoopChunkCoord[] {
    const coords: CoopChunkCoord[] = [];
    for (const rec of this.chunks.values()) coords.push({ cx: rec.plan.cx, cy: rec.plan.cy });
    coords.sort((a, b) => a.cx - b.cx || a.cy - b.cy);
    return coords;
  }

  exportModifiedPorts(livePorts: readonly MutablePortRecord[]): SavedPortState[] {
    const out: SavedPortState[] = [];
    for (let i = 0; i < livePorts.length; i += 1) {
      const p = livePorts[i];
      if (p === undefined) continue;
      const base = this.baselinePorts.get(p.id);
      if (base !== undefined && !isPortModifiedFromBaseline(p, base)) continue;
      out.push({
        id: p.id, faction: p.faction, arsenalFaction: p.arsenalFaction, tier: p.tier, radius_M: p.radius_M,
        captureProgress: p.captureProgress, captureState: p.captureState,
        upgradeInvestedC: p.upgradeInvestedC, upgradeCostC: p.upgradeCostC,
        turretsAlive: p.turrets.map((t) => t.alive),
        buildProgress: p.buildProgress, buildBlueprintId: p.buildBlueprintId, buildingName: p.buildingName,
        convoyBonusStacks: p.convoyBonusStacks, convoyBonusTimerS: p.convoyBonusTimerS,
        turretHp: p.turrets.map((t) => t.hp), turretRegenDelayS: p.turrets.map((t) => t.regenDelayS),
      });
    }
    return out;
  }

  buildNetChunkPayload(
    cx: number,
    cy: number,
    livePorts: readonly MutablePortRecord[],
    liveShoals: readonly ReadonlyShoalView[],
  ): NetChunkPayload | null {
    const rec = this.chunks.get(CoopChunkManager.key(cx, cy));
    if (rec === undefined) return null;
    const portIds = new Set(rec.plan.ports.map((p) => p.id));
    const shoalIds = new Set(rec.plan.shoals.map((s) => s.id));
    return {
      cx, cy, biomeFaction: rec.plan.biomeFaction,
      obstacles: rec.obstacleViews.map((o) => ({ id: o.id, x_M: o.x_M, y_M: o.y_M, radius_M: o.radius_M })),
      ports: livePorts.filter((p) => portIds.has(p.id)).map(toNetPortDynamic),
      shoals: liveShoals.filter((s) => shoalIds.has(s.id)).map((s) => ({
        id: s.id, x_M: s.x_M, y_M: s.y_M, tier: s.tier, richness: s.richness, activeOrbs: s.activeOrbs,
      })),
    };
  }

  getAllDiscoveredNetChunks(livePorts: readonly MutablePortRecord[], liveShoals: readonly ReadonlyShoalView[]): NetChunkPayload[] {
    const out: NetChunkPayload[] = [];
    for (const rec of this.chunks.values()) {
      const payload = this.buildNetChunkPayload(rec.plan.cx, rec.plan.cy, livePorts, liveShoals);
      if (payload !== null) out.push(payload);
    }
    return out;
  }
}
