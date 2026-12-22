import type { ShipBlueprint } from '../schemas/blueprint';
import type { DifficultyMode } from '../schemas/campaign';
import type { CoopPlayerPublicView, CoopRepairAuraLink, CoopTacticalPing } from '../schemas/coop';
import type { CoopServerMsg, NetChunkPayload, NetPortDynamic, NetShipSlotStatic, NetShipSnapshot } from '../schemas/coopNet';
import type { ArsenalFactionId } from '../schemas/faction';
import type { ReadonlyDebrisView } from '../sim/debris';
import type { ReadonlyShipView } from '../sim/shipTypes';
import { VisualEventRing } from '../sim/visualEvents';
import type {
  ReadonlyObstacleView,
  ReadonlyPortView,
  ReadonlyShoalView,
  ReadonlyWorldState,
} from '../sim/worldTypes';
import {
  blueprintFromShipView,
  buildCoopProgressionView,
  interpolateDebris, interpolateDecoyClouds, interpolateProjectiles, interpolateSalvageOrbs,
  interpolateShip, lerp, lerpAngleRad, pruneSnapshotCaches, stepAndBuildBursts,
  type MutableSyntheticBurst,
  type NetDebrisBlock,
  type NetDebrisSnap,
  type SnapshotMsg,
} from './clientInterp';

export { lerpAngleRad };
export const INTERP_DELAY_MS = 75;
const MAX_SNAPSHOT_BUFFER = 8;

type WelcomeMsg = Extract<CoopServerMsg, { type: 'welcome' }>;
type ChunkMsg = Extract<CoopServerMsg, { type: 'chunk_discovered' }>;

interface TimestampedSnapshot {
  readonly recvMs: number;
  readonly msg: SnapshotMsg;
}

export interface CoopDiscoveredChunkInfo {
  readonly cx: number;
  readonly cy: number;
  readonly biomeFaction: ArsenalFactionId;
}

export interface CoopOverlayData {
  readonly localPlayerId: string;
  readonly realmId: string;
  readonly worldSeed: number;
  readonly players: readonly CoopPlayerPublicView[];
  readonly pings: readonly CoopTacticalPing[];
  readonly repairLinks: readonly CoopRepairAuraLink[];
  readonly discoveredChunks: readonly CoopDiscoveredChunkInfo[];
  readonly lastSnapshotMs: number;
}

function toPortView(p: NetPortDynamic): ReadonlyPortView {
  return {
    id: p.id, name: p.name, x_M: p.x_M, y_M: p.y_M, radius_M: p.radius_M, faction: p.faction,
    portType: p.portType, arsenalFaction: p.arsenalFaction, tier: p.tier, isHomePort: p.isHomePort,
    captureProgress: p.captureProgress, captureState: p.captureState,
    turrets: p.turrets.map((t) => ({ ...t })),
    buildProgress: p.buildProgress, buildingName: p.buildingName,
    upgradeInvestedC: p.upgradeInvestedC, upgradeCostC: p.upgradeCostC, convoyBonusStacks: p.convoyBonusStacks,
  };
}

/** Headless Co-op client world state & 75 ms buffered snapshot interpolator. */
export class ClientWorldState {
  private localPlayerId = '';
  private realmId = 'coop';
  private worldSeed = 1;
  private difficulty: DifficultyMode = 'casual';
  private friendlyFire = false;
  private terrainRevision = 1;
  private portRevision = 1;
  private serverPortRevision = 1;
  private lastVisualEventSeq = 0;

  private readonly discoveredChunks = new Map<string, CoopDiscoveredChunkInfo>();
  private readonly obstaclesByChunk = new Map<string, readonly ReadonlyObstacleView[]>();
  private readonly shoalById = new Map<string, ReadonlyShoalView>();
  private readonly portById = new Map<string, ReadonlyPortView>();
  private obstaclesCache: ReadonlyObstacleView[] = [];
  private shoalsCache: ReadonlyShoalView[] = [];
  private portsCache: ReadonlyPortView[] = [];
  private chunkInfoCache: CoopDiscoveredChunkInfo[] = [];

  private readonly shipSlotCache = new Map<number, { revision: number; slots: readonly NetShipSlotStatic[] }>();
  private readonly debrisBlockCache = new Map<number, { revision: number; blocks: readonly NetDebrisBlock[] }>();
  private readonly prevShipsBuf = new Map<number, NetShipSnapshot>();
  private readonly prevDebrisBuf = new Map<number, NetDebrisSnap>();
  private readonly snapshots: TimestampedSnapshot[] = [];
  private readonly visualEvents = new VisualEventRing();
  private readonly syntheticBursts: MutableSyntheticBurst[] = [];
  private nextSyntheticBurstId = 1;
  private lastEvalMs = 0;

  private players: readonly CoopPlayerPublicView[] = [];
  private pings: readonly CoopTacticalPing[] = [];
  private repairLinks: readonly CoopRepairAuraLink[] = [];
  private lastSnapshotMs = 0;
  private lastKnownFlagshipBp: ShipBlueprint | null = null;
  private currentState: ReadonlyWorldState;

  constructor() {
    this.currentState = this.createEmptyState();
  }

  private createEmptyState(): ReadonlyWorldState {
    return {
      tick: 0, simTimeS: 0, seed: this.worldSeed, mode: 'coop', difficulty: this.difficulty, friendlyFire: this.friendlyFire,
      terrainRevision: this.terrainRevision, portRevision: this.portRevision, paused: false, bodyCount: 0, colliderCount: 0,
      arenaBounds: null, flagship: null, dockedPortName: null, activeCapturePort: null, progression: null,
      ships: [], debris: [], obstacles: this.obstaclesCache, ports: this.portsCache, shoals: this.shoalsCache,
      salvageOrbs: [], fleetBlips: [], skirmishBlips: [], projectiles: [], decoyClouds: [], impactBursts: [], visualEvents: this.visualEvents,
    };
  }

  reset(): void {
    this.discoveredChunks.clear(); this.obstaclesByChunk.clear(); this.shoalById.clear();
    this.portById.clear(); this.shipSlotCache.clear(); this.debrisBlockCache.clear();
    this.snapshots.length = 0; this.lastVisualEventSeq = 0; this.serverPortRevision = 1;
    this.players = []; this.pings = []; this.repairLinks = [];
    this.lastSnapshotMs = 0; this.lastKnownFlagshipBp = null;
    this.syntheticBursts.length = 0; this.lastEvalMs = 0;
    this.currentState = this.createEmptyState();
  }

  applyWelcome(msg: WelcomeMsg): void {
    this.localPlayerId = msg.playerId; this.realmId = msg.realmId; this.worldSeed = msg.worldSeed;
    this.difficulty = msg.difficulty; this.friendlyFire = msg.friendlyFire; this.reset();
    for (const c of msg.chunks) this.ingestChunk(c);
    for (const p of msg.ports) this.portById.set(p.id, toPortView(p));
    this.rebuildStaticCaches(); this.terrainRevision += 1; this.portRevision += 1;
    this.currentState = this.createEmptyState();
  }

  applyChunkDiscovered(msg: ChunkMsg): void {
    this.ingestChunk(msg.chunk);
    this.rebuildStaticCaches();
    this.terrainRevision += 1;
    this.portRevision += 1;
    this.currentState = {
      ...this.currentState,
      terrainRevision: this.terrainRevision,
      portRevision: this.portRevision,
      obstacles: this.obstaclesCache,
      shoals: this.shoalsCache,
      ports: this.portsCache,
    };
  }

  private ingestChunk(chunk: NetChunkPayload): void {
    const key = `${chunk.cx},${chunk.cy}`;
    this.discoveredChunks.set(key, { cx: chunk.cx, cy: chunk.cy, biomeFaction: chunk.biomeFaction });
    this.obstaclesByChunk.set(key, chunk.obstacles.map((obs) => ({ ...obs })));
    for (const sh of chunk.shoals) this.shoalById.set(sh.id, { ...sh });
    for (const pt of chunk.ports) this.portById.set(pt.id, toPortView(pt));
  }

  private rebuildStaticCaches(): void {
    const allObs: ReadonlyObstacleView[] = [];
    for (const list of this.obstaclesByChunk.values()) for (const o of list) allObs.push(o);
    this.obstaclesCache = allObs;
    this.shoalsCache = Array.from(this.shoalById.values());
    this.portsCache = Array.from(this.portById.values());
    this.chunkInfoCache = Array.from(this.discoveredChunks.values());
  }

  applySnapshot(msg: SnapshotMsg, recvMs: number): void {
    for (const sh of msg.ships) if (sh.slots !== undefined) this.shipSlotCache.set(sh.id, { revision: sh.hullRevision, slots: sh.slots });
    for (const db of msg.debris) if (db.blocks !== undefined) this.debrisBlockCache.set(db.id, { revision: db.revision, blocks: db.blocks });
    if (msg.ports !== undefined) {
      let structuralChange = msg.portRevision !== this.serverPortRevision;
      for (const p of msg.ports) {
        const prev = this.portById.get(p.id);
        if (prev === undefined || prev.faction !== p.faction || prev.tier !== p.tier || prev.portType !== p.portType) structuralChange = true;
        this.portById.set(p.id, toPortView(p));
      }
      this.portsCache = Array.from(this.portById.values());
      if (structuralChange) this.portRevision += 1;
    }
    this.serverPortRevision = msg.portRevision;
    for (const ev of msg.visualEvents) {
      if (ev.seq <= this.lastVisualEventSeq) continue;
      this.lastVisualEventSeq = ev.seq;
      this.visualEvents.push(ev.kind, ev.x_M, ev.y_M, ev.angleRad, ev.scale, ev.color, ev.shipId, ev.armored);
      if (ev.kind === 'hull_hit' || ev.kind === 'explosion' || ev.kind === 'intercept') {
        const radius = ev.kind === 'explosion' ? Math.max(1.2, ev.scale * 2.2) : Math.max(0.85, ev.scale * 1.1);
        const durationS = ev.kind === 'explosion' ? 0.34 : 0.18;
        this.syntheticBursts.push({ id: this.nextSyntheticBurstId++, x_M: ev.x_M, y_M: ev.y_M, radius_M: radius, ageS: 0, durationS, color: ev.color });
        if (this.syntheticBursts.length > 32) this.syntheticBursts.shift();
      }
    }
    this.players = msg.players;
    this.pings = msg.pings;
    this.repairLinks = msg.repairLinks;
    this.lastSnapshotMs = recvMs;
    this.snapshots.push({ recvMs, msg });
    if (this.snapshots.length > MAX_SNAPSHOT_BUFFER) this.snapshots.shift();
    pruneSnapshotCaches(this.snapshots, this.shipSlotCache, this.debrisBlockCache);
  }

  private pickFrames(nowMs: number): { readonly frameA: TimestampedSnapshot; readonly frameB: TimestampedSnapshot; readonly t: number } | null {
    const latest = this.snapshots[this.snapshots.length - 1];
    if (latest === undefined) return null;
    const renderMs = nowMs - INTERP_DELAY_MS;
    if (renderMs >= latest.recvMs) return { frameA: latest, frameB: latest, t: 1 };
    const first = this.snapshots[0] ?? latest;
    if (renderMs <= first.recvMs) return { frameA: first, frameB: first, t: 0 };
    for (let i = 0; i < this.snapshots.length - 1; i += 1) {
      const a = this.snapshots[i];
      const b = this.snapshots[i + 1];
      if (a !== undefined && b !== undefined && renderMs >= a.recvMs && renderMs <= b.recvMs) {
        return { frameA: a, frameB: b, t: Math.max(0, Math.min(1, (renderMs - a.recvMs) / Math.max(1, b.recvMs - a.recvMs))) };
      }
    }
    return { frameA: latest, frameB: latest, t: 1 };
  }

  evaluate(nowMs: number): ReadonlyWorldState {
    const picked = this.pickFrames(nowMs);
    if (picked === null) return this.currentState;
    const { frameA, frameB, t } = picked;
    const msgA = frameA.msg;
    const msgB = frameB.msg;

    this.prevShipsBuf.clear();
    for (const s of msgA.ships) this.prevShipsBuf.set(s.id, s);
    const localRec = msgB.players.find((p) => p.playerId === this.localPlayerId) ?? null;
    const localFlagshipId = localRec?.flagshipId ?? null;
    let flagshipView: ReadonlyShipView | null = null;
    const ships: ReadonlyShipView[] = msgB.ships.map((sb) => {
      const v = interpolateShip(this.prevShipsBuf.get(sb.id), sb, t, this.shipSlotCache);
      if (localFlagshipId !== null && v.id === localFlagshipId) flagshipView = v;
      return v;
    });
    if (flagshipView !== null && (flagshipView as ReadonlyShipView).slots.length > 0) this.lastKnownFlagshipBp = blueprintFromShipView(flagshipView);

    this.prevDebrisBuf.clear();
    for (const d of msgA.debris) this.prevDebrisBuf.set(d.id, d);
    const debris: ReadonlyDebrisView[] = msgB.debris.map((db) => interpolateDebris(this.prevDebrisBuf.get(db.id), db, t, this.debrisBlockCache));
    const projectiles = interpolateProjectiles(msgA.projectiles, msgB.projectiles, t);
    const decoyClouds = interpolateDecoyClouds(msgA.decoyClouds, msgB.decoyClouds, t);
    const salvageOrbs = interpolateSalvageOrbs(msgA.salvageOrbs, msgB.salvageOrbs, t);

    const burstDt = this.lastEvalMs > 0 && nowMs >= this.lastEvalMs ? Math.min(0.1, (nowMs - this.lastEvalMs) * 0.001) : 0;
    this.lastEvalMs = nowMs;
    const impactBursts = stepAndBuildBursts(this.syntheticBursts, burstDt);

    this.currentState = {
      tick: Math.round(lerp(msgA.tick, msgB.tick, t)),
      simTimeS: lerp(msgA.simTimeS, msgB.simTimeS, t),
      seed: this.worldSeed,
      mode: 'coop',
      difficulty: this.difficulty,
      friendlyFire: this.friendlyFire,
      terrainRevision: this.terrainRevision,
      portRevision: this.portRevision,
      paused: false,
      bodyCount: ships.length + debris.length,
      colliderCount: ships.reduce((acc, s) => acc + s.aliveCount, 0),
      arenaBounds: null,
      flagship: flagshipView,
      dockedPortName: localRec?.dockedPortName ?? null,
      activeCapturePort: msgB.activeCapturePort,
      progression: buildCoopProgressionView(msgB, localRec, flagshipView, this.portsCache),
      ships,
      debris,
      obstacles: this.obstaclesCache,
      ports: this.portsCache,
      shoals: this.shoalsCache,
      salvageOrbs,
      fleetBlips: msgB.fleetBlips,
      skirmishBlips: msgB.skirmishBlips,
      projectiles, decoyClouds, impactBursts, visualEvents: this.visualEvents,
    };
    return this.currentState;
  }

  hasReceivedSnapshot(): boolean { return this.snapshots.length > 0; }
  getState(): ReadonlyWorldState { return this.currentState; }
  getFlagshipBlueprint(): ShipBlueprint | null { return this.lastKnownFlagshipBp; }
  getDockedPortId(): string | null { return this.players.find((p) => p.playerId === this.localPlayerId)?.dockedPortId ?? null; }
  getOverlayData(): CoopOverlayData {
    return {
      localPlayerId: this.localPlayerId, realmId: this.realmId, worldSeed: this.worldSeed,
      players: this.players, pings: this.pings, repairLinks: this.repairLinks,
      discoveredChunks: this.chunkInfoCache, lastSnapshotMs: this.lastSnapshotMs,
    };
  }
}
