import { getFactionPack } from '../data/blocks';
import type { BlockDef } from '../schemas/block';
import type { AdmiraltyUpgradeId } from '../schemas/campaign';
import type { CoopPingKind, CoopTacticalPing } from '../schemas/coop';
import type { NetChunkPayload } from '../schemas/coopNet';
import type { MutablePortRecord } from './arena';
import { fillFleetBlipViews, lookupBlueprintById } from './campaignBubble';
import { createAlliedGarrisonFleet } from './campaignPorts';
import { CampaignProgression } from './campaignProgression';
import { CampaignStrategy } from './campaignStrategy';
import { CoopChunkManager, type CoopChunkHost } from './coopChunks';
import {
  reconcileCoopBubbles, stepCoopFleetRecords, stepCoopPortsAndDocking, type CoopFleetRecord,
} from './coopDirectorHelpers';
import type { CoopPlayerManager } from './coopPlayers';
import { CoopSalvageManager } from './coopSalvage';
import { computeCoopThreatScaling, scaleCoopFleetBlueprints } from './coopScaling';
import type { InternalProjectile } from './ordnance';
import { hitPortTurretAlongSegment, stepPortDefenses } from './portDefenses';
import { PortEcosystem } from './portEcosystem';
import { PortLogistics } from './portLogistics';
import type { SeededPrng } from './prng';
import type { Ship } from './ship';
import type { FactionId } from './shipTypes';
import type { ProjectileSpawnParams } from './turrets';
import type { ReadonlyActiveCaptureView, ReadonlyFleetBlipView, ReadonlyObstacleView, ReadonlyPortView, ReadonlySalvageOrbView, ReadonlyShoalView } from './worldTypes';

export interface CoopDirectorHost extends Pick<CoopChunkHost, 'spawnObstacle' | 'removeObstacles' | 'addPort' | 'getMutablePorts'> {
  getPrng(): SeededPrng;
  getShips(): readonly Ship[];
  getObstacles(): readonly ReadonlyObstacleView[];
  getPorts(): readonly ReadonlyPortView[];
  bumpPortRevision(): void;
  spawnShip(bp: ShipBlueprintLike, x_M?: number, y_M?: number, rotationRad?: number, faction?: FactionId, aiControlled?: boolean, orbitSign?: 1 | -1): Ship;
  removeShip(shipId: number): boolean;
}
type ShipBlueprintLike = Parameters<CoopPlayerManager['replaceFlagship']>[1];

const STREAM_INTERVAL_S = 0.25;
const PING_TTL_S = 18;
const MAX_PINGS = 12;

/**
 * Multi-player Co-op strategic coordinator: shared Coalition progression, multi-focus
 * 420 m simulation bubbles, infinite 2×2 km chunk streaming, Dual-Path assimilation, and tactical pings.
 */
export class CoopDirector {
  readonly worldSeed: number;
  readonly progression = new CampaignProgression('coalition');
  readonly salvage = new CoopSalvageManager();
  readonly strategy = new CampaignStrategy();
  readonly logistics = new PortLogistics();
  readonly ecosystem = new PortEcosystem();
  readonly chunks: CoopChunkManager;
  private readonly fleets: CoopFleetRecord[] = [];
  private readonly pings: CoopTacticalPing[] = [];
  private readonly newlyDiscoveredChunks: NetChunkPayload[] = [];
  private readonly shoalOrbScratch: ReadonlySalvageOrbView[] = [];
  private readonly shoalViewScratch: ReadonlyShoalView[] = [];
  private activeMutablePorts: readonly MutablePortRecord[] = [];
  private activeCapturePort: ReadonlyActiveCaptureView | null = null;
  private worldFriendlyFire = false;
  private streamTimerS = 0;
  private nextPingId = 1;

  constructor(worldSeed: number, host: CoopDirectorHost, skipInitialOrigin = false) {
    this.worldSeed = worldSeed;
    this.chunks = new CoopChunkManager(worldSeed);
    const starter = getFactionPack('coalition').starterShipIds[0] ?? 'coalition:pioneer_cutter';
    this.progression.ensureBlueprintUnlocked(lookupBlueprintById(starter));
    if (!skipInitialOrigin) {
      const origin = this.chunks.ensureOriginChunk(this.buildChunkHost(host));
      if (origin !== null) this.newlyDiscoveredChunks.push(origin);
    }
    this.activeMutablePorts = host.getMutablePorts();
  }

  buildChunkHost(host: CoopDirectorHost): CoopChunkHost {
    return {
      spawnObstacle: (x, y, r) => host.spawnObstacle(x, y, r),
      removeObstacles: (ids) => host.removeObstacles(ids),
      addPort: (p) => host.addPort(p),
      addShoals: (s) => this.salvage.addShoals(s),
      addFleetPlan: (f) => {
        if (this.fleets.some((existing) => existing.id === f.id)) return;
        this.fleets.push({
          id: f.id, name: f.name, faction: f.faction, arsenalFaction: f.arsenalFaction, isElite: f.isElite,
          isSuperFlagship: f.isSuperFlagship, tier: f.tier, waypoints: f.patrolWaypoints, templateBlueprintIds: f.blueprintIds,
          blueprints: f.blueprintIds.map(lookupBlueprintById), activeShipIds: [], x_M: f.x_M, y_M: f.y_M,
          headingRad: f.headingRad, wpIndex: Math.min(1, Math.max(0, f.patrolWaypoints.length - 1)),
          state: 'dormant', respawnTimerS: 0, missionType: 'patrol', flagshipAlive: false, flagshipShipId: null,
        });
      },
      getMutablePorts: () => host.getMutablePorts(),
      getShoalViews: () => { this.salvage.fillViews(this.shoalOrbScratch, this.shoalViewScratch); return this.shoalViewScratch; },
    };
  }

  readonly checkPortTurretHit = (
    faction: FactionId, x0: number, y0: number, x1: number, y1: number, damage: number, ownerShipId?: number,
  ): { readonly hx: number; readonly hy: number } | null =>
    hitPortTurretAlongSegment(this.activeMutablePorts, faction, x0, y0, x1, y1, damage, this.worldFriendlyFire, ownerShipId);

  getFleets(): CoopFleetRecord[] { return this.fleets; }
  getPings(): readonly CoopTacticalPing[] { return this.pings; }
  getActiveCapturePort(): ReadonlyActiveCaptureView | null { return this.activeCapturePort; }
  pushDiscoveredChunks(chunks: readonly NetChunkPayload[]): void { if (chunks.length > 0) this.newlyDiscoveredChunks.push(...chunks); }
  streamNow(host: CoopDirectorHost, players: CoopPlayerManager): void {
    const disc = this.chunks.updateStreaming(players.getOnlineFocusPoints(host.getShips()), this.buildChunkHost(host));
    if (disc.length === 0) return;
    this.newlyDiscoveredChunks.push(...disc);
    const ports = host.getMutablePorts();
    this.progression.setPortCounts(ports.filter((p) => p.faction === 'player').length, ports.length);
  }
  drainDiscoveredChunks(): NetChunkPayload[] { return this.newlyDiscoveredChunks.splice(0, this.newlyDiscoveredChunks.length); }

  addPing(playerId: string, callsign: string, colorHex: number, kind: CoopPingKind, x_M: number, y_M: number, simTimeS: number): CoopTacticalPing {
    const ping: CoopTacticalPing = { id: this.nextPingId++, playerId, callsign, colorHex, kind, x_M: Math.round(x_M), y_M: Math.round(y_M), createdAtSimTimeS: simTimeS, expiresAtSimTimeS: simTimeS + PING_TTL_S };
    this.pings.push(ping);
    if (this.pings.length > MAX_PINGS) this.pings.shift();
    return ping;
  }

  unlockBlock(callsign: string, blockId: string, simTimeS: number): boolean {
    return this.progression.unlockBlock(blockId, simTimeS, callsign);
  }

  buyUpgrade(callsign: string, upgradeId: AdmiraltyUpgradeId, simTimeS: number): boolean {
    if (upgradeId === 'escorts' && this.progression.getMaxEscorts() >= 2) return false;
    return this.progression.buyUpgrade(upgradeId, simTimeS, callsign);
  }

  onShipSlotDestroyed(
    ship: Ship, slotDef: BlockDef | undefined, wx_M: number, wy_M: number,
    coreDestroyed: boolean, prng: SeededPrng, simTimeS: number, players: CoopPlayerManager, host: Parameters<CoopPlayerManager['onShipDestroyed']>[3],
  ): void {
    if (ship.faction === 'enemy' && slotDef !== undefined) {
      const blockR = Math.max(4, Math.round(slotDef.pointCost * 0.45 + (ship.isElite ? 4 : 1)));
      this.salvage.spawnCombatSalvage(wx_M, wy_M, blockR, ship.isElite ? 'elite' : 'scrap', prng, 1);
      this.progression.recordEnemyBlockDestroyed(slotDef.id, ship.isElite, simTimeS);
      if (coreDestroyed) {
        const corePos = ship.body.translation();
        const coreR = Math.max(16, Math.round(ship.slots.length * (ship.isElite ? 2.4 : 1.15)));
        this.salvage.spawnCombatSalvage(corePos.x, corePos.y, coreR, ship.isElite ? 'elite' : 'scrap', prng, ship.isElite ? 4 : 2);
        if (ship.isElite) for (const sl of ship.slots) if (sl.alive) this.progression.recordEnemyBlockDestroyed(sl.def.id, true, simTimeS);
        this.strategy.onEnemyCoreKilled(ship, this.fleets, this.progression, simTimeS);
      }
    }
    if (!coreDestroyed) return;
    const pos = ship.body.translation();
    this.logistics.onFleetShipDestroyed(ship, pos.x, pos.y, this.fleets, this.salvage, prng);
    players.onShipDestroyed(ship.id, pos.x, pos.y, host, simTimeS);
  }

  onEnemyDebrisDestroyed(def: BlockDef, wx_M: number, wy_M: number, isElite: boolean, prng: SeededPrng): void {
    this.salvage.spawnCombatSalvage(wx_M, wy_M, Math.max(2, Math.round(def.pointCost * 0.25 + 1)), isElite ? 'elite' : 'scrap', prng, 1);
  }

  private removeFleetById(host: CoopDirectorHost, fleetId: string, protectedIds: ReadonlySet<number>): void {
    for (let i = this.fleets.length - 1; i >= 0; i -= 1) {
      const fl = this.fleets[i];
      if (fl?.id !== fleetId) continue;
      for (const sid of fl.activeShipIds) if (!protectedIds.has(sid)) host.removeShip(sid);
      this.fleets.splice(i, 1);
    }
  }

  reconcileBubbles(host: CoopDirectorHost, players: CoopPlayerManager): void {
    const liveShips = host.getShips();
    const focusPoints = players.getOnlineFocusPoints(liveShips);
    const scaling = computeCoopThreatScaling(players.getOnlineCount());
    reconcileCoopBubbles(host, this.fleets, focusPoints, players.getOnlineFlagshipIds(), scaling.maxActiveAiShips, scaling.extraPatrolEscorts);
  }

  step(
    host: CoopDirectorHost, players: CoopPlayerManager, dt: number, simTimeS: number,
    activeProjectiles: readonly InternalProjectile[], obstacles: readonly ReadonlyObstacleView[],
    friendlyFire: boolean, spawnProjectile: (params: ProjectileSpawnParams) => void,
  ): void {
    this.progression.stepToasts(simTimeS);
    for (let i = this.pings.length - 1; i >= 0; i -= 1) if ((this.pings[i]?.expiresAtSimTimeS ?? 0) <= simTimeS) this.pings.splice(i, 1);

    const liveShips = host.getShips();
    const focusPoints = players.getOnlineFocusPoints(liveShips);
    const protectedIds = players.getOnlineFlagshipIds();
    players.pruneEscorts(liveShips);
    const mutablePorts = host.getMutablePorts();
    this.activeMutablePorts = mutablePorts; this.worldFriendlyFire = friendlyFire;

    this.activeCapturePort = stepCoopPortsAndDocking(
      mutablePorts, liveShips, players, this.progression, dt, simTimeS, () => host.bumpPortRevision(),
      (cap) => {
        this.removeFleetById(host, `garrison_${cap.id}`, protectedIds);
        this.removeFleetById(host, `allied_garrison_${cap.id}`, protectedIds);
        this.fleets.push(createAlliedGarrisonFleet(cap, 'coalition'));
        this.strategy.onPortCaptured(cap, this.fleets, host.getPorts(), host.getPrng(), this.progression, simTimeS);
      },
      (rec) => {
        this.removeFleetById(host, `allied_garrison_${rec.id}`, protectedIds);
        this.strategy.onPortReclaimed(rec.id, this.fleets);
      },
    );

    const prng = host.getPrng();
    const f0 = focusPoints[0] ?? { x_M: 0, y_M: 0 };
    stepPortDefenses(mutablePorts, liveShips, activeProjectiles, obstacles, f0.x_M, f0.y_M, dt, prng, friendlyFire, spawnProjectile, focusPoints);

    this.salvage.stepMultiPlayer(
      dt, prng, focusPoints, liveShips, this.progression.getMagnetRadiusM(),
      (shipId) => players.getShipCargoRoom(shipId, this.progression),
      (ship, val, isWreck) => players.addSalvageForShip(ship.id, val, !isWreck, this.progression),
      (s) => this.logistics.canHarvesterAccept(s, this.fleets),
      (shipId, val) => this.logistics.tryPickupOrbForHarvester(this.fleets, shipId, val),
      this.progression.getSalvageYieldMult(),
    );
    this.logistics.step(dt, simTimeS, mutablePorts, this.fleets, this.salvage, this.progression, prng, (id) => (protectedIds.has(id) ? false : host.removeShip(id)), () => host.bumpPortRevision());
    this.ecosystem.step(dt, mutablePorts, this.fleets, f0.x_M, f0.y_M, prng, focusPoints);
    this.strategy.step(dt, this.fleets, host.getPorts(), focusPoints[0] ? { x: focusPoints[0].x_M, y: focusPoints[0].y_M } : null, this.progression.getPCap(), prng, this.progression, simTimeS, focusPoints);

    const scaling = computeCoopThreatScaling(players.getOnlineCount());
    if (scaling.extraCounterAttackEscorts > 0) {
      for (const fl of this.fleets) {
        if (fl.missionType === 'counter_attack' && fl.state === 'dormant' && !fl.scaledForCoop && fl.blueprints.length <= 3) {
          fl.blueprints = scaleCoopFleetBlueprints(fl.blueprints, scaling.extraCounterAttackEscorts);
          fl.scaledForCoop = true;
        }
      }
    }

    stepCoopFleetRecords(this.fleets, liveShips, focusPoints, dt);
    this.streamTimerS -= dt;
    if (this.streamTimerS <= 0) {
      this.streamTimerS = STREAM_INTERVAL_S;
      const chunkDisc = this.chunks.updateStreaming(focusPoints, this.buildChunkHost(host));
      if (chunkDisc.length > 0) this.newlyDiscoveredChunks.push(...chunkDisc);
      this.reconcileBubbles(host, players);
    }
  }

  fillBlipViews(out: ReadonlyFleetBlipView[]): void { fillFleetBlipViews(this.fleets, out); }
}
