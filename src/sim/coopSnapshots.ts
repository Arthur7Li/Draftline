import { COOP_REALM_SAVE_VERSION, type CoopRealmSave, type CoopRepairAuraLink } from '../schemas/coop';
import type { CoopServerMsg, NetPortDynamic, NetProgressionSnapshot, NetShipSnapshot } from '../schemas/coopNet';
import type { ModPack } from '../schemas/mod';
import type { ArenaTerrain, MutablePortRecord } from './arena';
import { lookupBlueprintById } from './campaignBubble';
import { toNetPortDynamic } from './coopChunks';
import type { CoopDirector } from './coopDirector';
import type { CoopFleetRecord } from './coopDirectorHelpers';
import type { CoopPlayerManager } from './coopPlayers';
import type { ReadonlyDecoyCloudView } from './countermeasures';
import type { DebrisChunk } from './debris';
import type { SeededPrng } from './prng';
import type { ReadonlyProjectileView } from './projectiles';
import type { Ship } from './ship';
import type { ReadonlyVisualEventRing, VisualEvent } from './visualEvents';
import type { ReadonlyActiveCaptureView, ReadonlyFleetBlipView, ReadonlySalvageOrbView, ReadonlyShoalView, ReadonlySkirmishBlipView } from './worldTypes';

const INTEREST_RADIUS_SQ_M = 1000 * 1000;
const DYNAMIC_PORT_RADIUS_SQ_M = 1200 * 1200;

export interface CoopSnapshotBuildInput {
  readonly realmId: string;
  readonly tick: number;
  readonly simTimeS: number;
  readonly terrain: ArenaTerrain;
  readonly ships: readonly Ship[];
  readonly debris: readonly DebrisChunk[];
  readonly projectiles: readonly ReadonlyProjectileView[];
  readonly decoyClouds?: readonly ReadonlyDecoyCloudView[];
  readonly salvageOrbs: readonly ReadonlySalvageOrbView[];
  readonly fleetBlips: readonly ReadonlyFleetBlipView[];
  readonly skirmishBlips: readonly ReadonlySkirmishBlipView[];
  readonly visualEvents: ReadonlyVisualEventRing;
  readonly players: CoopPlayerManager;
  readonly director: CoopDirector;
  readonly repairLinks: readonly CoopRepairAuraLink[];
  readonly clientHullRevCache: Map<number, number>;
  readonly clientDebrisRevCache: Map<number, number>;
  readonly lastPortRevision: number;
  readonly lastEventSeq: number;
  readonly recipientPlayerId?: string;
  readonly forceDynamicPorts?: boolean;
}

function buildNetProgression(director: CoopDirector, simTimeS: number): NetProgressionSnapshot {
  const v = director.progression.getView(0, director.strategy.getTheaterAlert(), director.logistics.getNetworkView(simTimeS));
  const cappedEscorts = Math.min(2, v.maxEscorts);
  return {
    playerFaction: v.playerFaction, bankedC: v.bankedC, pCap: v.pCap, rankTitle: v.rankTitle,
    magnetRadius_M: v.magnetRadius_M, salvageYieldMult: v.salvageYieldMult,
    repairRateMult: v.repairRateMult, portLogisticsBonus: v.portLogisticsBonus, maxEscorts: cappedEscorts,
    portsControlled: v.portsControlled, totalPorts: v.totalPorts, theaterAlert: v.theaterAlert,
    portNetwork: { ...v.portNetwork, priorityOrder: [...v.portNetwork.priorityOrder] },
    unlockedBlockIds: Array.from(v.unlockedBlockIds),
    reverseEngProgress: Array.from(v.reverseEngProgress.entries()),
    upgrades: v.upgrades.map((u) =>
      u.id === 'escorts' ? { ...u, level: Math.min(2, u.level), maxLevel: 2, nextCostC: u.level >= 2 ? null : u.nextCostC } : { ...u },
    ),
    wreckBuoys: director.salvage.exportWreckBuoys(),
    toasts: v.toasts.map((t) => ({ ...t })),
  };
}

function resolveRecipientFocus(players: CoopPlayerManager, ships: readonly Ship[], playerId: string | undefined): { readonly x_M: number; readonly y_M: number } | null {
  if (playerId === undefined) return null;
  const rec = players.getRecord(playerId);
  if (rec === undefined) return null;
  const flag = rec.flagshipId !== null ? ships.find((s) => s.id === rec.flagshipId) : undefined;
  if (flag !== undefined) { const p = flag.body.translation(); return { x_M: p.x, y_M: p.y }; }
  return rec.flagshipAlive ? { x_M: rec.lastPos.x_M, y_M: rec.lastPos.y_M } : { x_M: rec.lastDeathPos.x_M, y_M: rec.lastDeathPos.y_M };
}

function computeClientActiveCapturePort(ports: readonly MutablePortRecord[], focus: { readonly x_M: number; readonly y_M: number } | null, fallback: ReadonlyActiveCaptureView | null): ReadonlyActiveCaptureView | null {
  if (focus === null) return fallback;
  for (const p of ports) {
    const r = p.radius_M + 24;
    if ((p.x_M - focus.x_M) ** 2 + (p.y_M - focus.y_M) ** 2 <= r * r && (p.captureState !== 'secure' || (p.faction !== 'player' && p.captureProgress > 0.01))) {
      return { portId: p.id, name: p.name, portType: p.portType, tier: p.tier, progress: p.captureProgress, state: p.captureState };
    }
  }
  return null;
}

export function buildCoopSnapshotMsg(input: CoopSnapshotBuildInput): {
  readonly msg: CoopServerMsg;
  readonly nextPortRevision: number;
  readonly nextEventSeq: number;
} {
  const { terrain, ships, debris, director, players } = input;
  const portRev = terrain.getPortRevision();
  const focus = resolveRecipientFocus(players, ships, input.recipientPlayerId);
  const humanFlagshipIds = players.getOnlineFlagshipIds();
  const inRange = (x: number, y: number, rSq = INTEREST_RADIUS_SQ_M) => focus === null || (x - focus.x_M) ** 2 + (y - focus.y_M) ** 2 <= rSq;

  const netShips: NetShipSnapshot[] = [];
  const seenShips = new Set<number>();
  for (let i = 0; i < ships.length; i += 1) {
    const s = ships[i];
    if (s === undefined) continue;
    const v = s.getView();
    if (!humanFlagshipIds.has(v.id) && !inRange(v.x_M, v.y_M)) continue;
    seenShips.add(v.id);
    const sendSlots = input.clientHullRevCache.get(v.id) !== v.hullRevision;
    if (sendSlots) input.clientHullRevCache.set(v.id, v.hullRevision);
    netShips.push({
      id: v.id, faction: v.faction, ownerPlayerId: players.getShipOwnerPlayerId(v.id),
      blueprintId: v.blueprintId, name: v.name, x_M: v.x_M, y_M: v.y_M, rotationRad: v.rotationRad,
      vx_MS: v.vx_MS, vy_MS: v.vy_MS, angvelRadS: v.angvelRadS, massT: v.massT, inertiaTM2: v.inertiaTM2,
      localComX_M: v.localComX_M, localComY_M: v.localComY_M, aimWorldX_M: v.aimWorldX_M, aimWorldY_M: v.aimWorldY_M,
      fireGroupsMask: v.fireGroupsMask, aiControlled: v.aiControlled, isElite: v.isElite,
      aiState: v.aiState, aiRole: v.aiRole, aiEvading: v.aiEvading,
      isTaskForceFlagship: v.isTaskForceFlagship, isGrandArmada: v.isGrandArmada, aiTargetId: v.aiTargetId, lockedTargetShipId: v.lockedTargetShipId,
      aliveCount: v.aliveCount, totalCount: v.totalCount, regrowCooldownS: v.regrowCooldownS,
      isReconstructing: v.isReconstructing, hullRevision: v.hullRevision,
      slots: sendSlots ? v.slots.map((sl) => ({ index: sl.index, gx: sl.gx, gy: sl.gy, blockId: sl.def.id, rotation: sl.rotation, fireGroup: sl.fireGroup, alive: sl.alive, hp: sl.hp })) : undefined,
      turretAngles: v.slots.map((sl) => sl.turretAngleRad),
      weaponCooldowns: v.slots.map((sl) => sl.weaponCooldownS),
      thrustRatios: v.slots.map((sl) => sl.thrustRatio),
      gimbalRads: v.slots.map((sl) => sl.gimbalRad),
    });
  }
  for (const id of input.clientHullRevCache.keys()) if (!seenShips.has(id)) input.clientHullRevCache.delete(id);

  const seenDebris = new Set<number>();
  const netDebris = [];
  for (const d of debris) {
    const dv = d.getView();
    if (!inRange(dv.x_M, dv.y_M)) continue;
    seenDebris.add(dv.id);
    const sendBlocks = input.clientDebrisRevCache.get(dv.id) !== dv.revision;
    if (sendBlocks) input.clientDebrisRevCache.set(dv.id, dv.revision);
    netDebris.push({
      id: dv.id, x_M: dv.x_M, y_M: dv.y_M, rotationRad: dv.rotationRad,
      vx_MS: dv.vx_MS, vy_MS: dv.vy_MS, angvelRadS: dv.angvelRadS,
      ageS: dv.ageS, fadeAlpha: dv.fadeAlpha, aliveCount: dv.aliveCount, revision: dv.revision,
      blocks: sendBlocks ? dv.blocks.map((b) => ({ gx: b.gx, gy: b.gy, blockId: b.def.id, rotation: b.rotation, alive: b.alive, hp: b.hp })) : undefined,
    });
  }
  for (const id of input.clientDebrisRevCache.keys()) if (!seenDebris.has(id)) input.clientDebrisRevCache.delete(id);

  const events: VisualEvent[] = [];
  const ring = input.visualEvents;
  const startSeq = Math.max(input.lastEventSeq + 1, ring.latestSeq - ring.capacity + 1);
  for (let seq = startSeq; seq <= ring.latestSeq; seq += 1) {
    const ev = ring.entries[seq % ring.capacity];
    if (ev !== undefined && ev.seq === seq && inRange(ev.x_M, ev.y_M)) events.push({ ...ev });
  }

  const mutablePorts = terrain.getMutablePorts();
  let netPorts: NetPortDynamic[] | undefined;
  if (input.lastPortRevision !== portRev) {
    netPorts = mutablePorts.map(toNetPortDynamic);
  } else if (input.forceDynamicPorts) {
    const focusPts = players.getOnlineFocusPoints(ships);
    const active: NetPortDynamic[] = [];
    for (const p of mutablePorts) {
      const busy = p.captureState !== 'secure' || p.captureProgress > 0.01 && p.faction !== 'player' || p.turrets.length > 0 || p.buildProgress > 0 || p.upgradeInvestedC > 0 || p.convoyBonusStacks > 0;
      if (busy && focusPts.some((fp) => (p.x_M - fp.x_M) ** 2 + (p.y_M - fp.y_M) ** 2 <= DYNAMIC_PORT_RADIUS_SQ_M)) {
        active.push(toNetPortDynamic(p));
      }
    }
    if (active.length > 0) netPorts = active;
  }

  return {
    nextPortRevision: portRev,
    nextEventSeq: ring.latestSeq,
    msg: {
      type: 'snapshot', tick: input.tick, simTimeS: input.simTimeS, portRevision: portRev,
      ships: netShips, debris: netDebris,
      projectiles: input.projectiles.filter((p) => inRange(p.x_M, p.y_M)).map((p) => ({ ...p })),
      decoyClouds: (input.decoyClouds ?? []).filter((c) => inRange(c.x_M, c.y_M)).map((c) => ({ ...c })),
      salvageOrbs: input.salvageOrbs.filter((o) => o.kind === 'wreck' || inRange(o.x_M, o.y_M)).map((o) => ({ ...o })),
      fleetBlips: input.fleetBlips.map((b) => ({ ...b })),
      skirmishBlips: input.skirmishBlips.map((b) => ({ ...b })),
      ports: netPorts,
      visualEvents: events,
      players: players.getPublicViews(ships, director.progression),
      progression: buildNetProgression(director, input.simTimeS),
      activeCapturePort: computeClientActiveCapturePort(mutablePorts, focus, director.getActiveCapturePort()),
      pings: director.getPings().map((p) => ({ ...p })),
      repairLinks: input.repairLinks.map((l) => ({ ...l })),
    },
  };
}

export function buildCoopRealmSave(params: {
  readonly realmId: string; readonly difficulty: 'casual' | 'hardcore'; readonly friendlyFire: boolean;
  readonly tick: number; readonly simTimeS: number; readonly prng: SeededPrng;
  readonly activeModPacks: readonly ModPack[]; readonly ships: readonly Ship[];
  readonly ports: readonly MutablePortRecord[]; readonly director: CoopDirector; readonly players: CoopPlayerManager;
}): CoopRealmSave {
  const { director, ships } = params;
  const fleets = director.getFleets().map((f) => {
    const live = f.state === 'active' ? f.activeShipIds.map((id) => ships.find((s) => s.id === id)).filter((s): s is Ship => s !== undefined) : [];
    const bpIds = f.state === 'active' ? live.map((s) => s.blueprint.id) : f.blueprints.map((b) => b.id);
    return {
      id: f.id, name: f.name, faction: f.faction, arsenalFaction: f.arsenalFaction, isElite: f.isElite,
      isGrandArmada: Boolean(f.isSuperFlagship), tier: f.tier,
      waypoints: f.waypoints.map((w) => ({ x_M: w.x_M, y_M: w.y_M })), blueprintIds: bpIds,
      templateBlueprintIds: f.templateBlueprintIds ? [...f.templateBlueprintIds] : undefined,
      flagshipAlive: f.state === 'active' ? live.some((s) => s.id === f.flagshipShipId) : f.flagshipAlive,
      x_M: f.x_M, y_M: f.y_M, headingRad: f.headingRad, wpIndex: f.wpIndex,
      state: (f.state === 'cleared' || (f.state === 'active' && bpIds.length === 0) ? 'cleared' : 'dormant') as 'dormant' | 'cleared',
      respawnTimerS: f.respawnTimerS, missionType: f.missionType,
      targetPortId: f.targetPortId, targetX_M: f.targetX_M, targetY_M: f.targetY_M,
      homePortId: f.homePortId, targetShoalId: f.targetShoalId, harvesterPhase: f.harvesterPhase,
      cargoR: f.cargoR, cargoCapR: f.cargoCapR, convoyManifestR: f.convoyManifestR,
    };
  });
  return {
    saveVersion: COOP_REALM_SAVE_VERSION, realmId: params.realmId, savedAtIso: new Date().toISOString(),
    worldSeed: director.worldSeed, difficulty: params.difficulty, friendlyFire: params.friendlyFire,
    tick: params.tick, simTimeS: params.simTimeS, prngState: params.prng.getState(),
    activeModPacks: [...params.activeModPacks],
    progression: director.progression.exportState(), logistics: director.logistics.exportState(),
    strategy: director.strategy.exportState(), ecosystemFleetSeq: director.ecosystem.getNextFleetSeq(),
    discoveredChunks: director.chunks.exportDiscoveredCoords(),
    modifiedPorts: director.chunks.exportModifiedPorts(params.ports),
    fleets, shoalReserves: director.salvage.exportShoalReserves(),
    wreckBuoys: director.salvage.exportWreckBuoys(),
    players: params.players.exportProfiles(ships),
  };
}

export function hydrateSavedFleets(save: CoopRealmSave, out: CoopFleetRecord[]): void {
  out.length = 0;
  for (const sf of save.fleets) {
    out.push({
      id: sf.id, name: sf.name, faction: sf.faction, arsenalFaction: sf.arsenalFaction, isElite: sf.isElite,
      isSuperFlagship: Boolean(sf.isGrandArmada), tier: sf.tier,
      waypoints: sf.waypoints.map((w) => ({ x_M: w.x_M, y_M: w.y_M })),
      templateBlueprintIds: sf.templateBlueprintIds, blueprints: sf.blueprintIds.map(lookupBlueprintById),
      activeShipIds: [], x_M: sf.x_M, y_M: sf.y_M, headingRad: sf.headingRad, wpIndex: sf.wpIndex,
      state: sf.state === 'active' ? 'dormant' : sf.state, respawnTimerS: sf.respawnTimerS, missionType: sf.missionType,
      flagshipAlive: sf.flagshipAlive ?? true, flagshipStripped: sf.flagshipAlive === false, flagshipShipId: null,
      targetPortId: sf.targetPortId, targetX_M: sf.targetX_M, targetY_M: sf.targetY_M,
      homePortId: sf.homePortId, targetShoalId: sf.targetShoalId, harvesterPhase: sf.harvesterPhase,
      cargoR: sf.cargoR, cargoCapR: sf.cargoCapR, convoyManifestR: sf.convoyManifestR,
    });
  }
}

export function buildWelcomePayload(params: {
  readonly playerId: string; readonly realmId: string; readonly worldSeed: number;
  readonly difficulty: 'casual' | 'hardcore'; readonly friendlyFire: boolean;
  readonly modPacks: readonly ModPack[]; readonly director: CoopDirector;
  readonly terrain: ArenaTerrain; readonly shoals: readonly ReadonlyShoalView[];
}): CoopServerMsg {
  const ports = params.terrain.getMutablePorts();
  return {
    type: 'welcome', playerId: params.playerId, realmId: params.realmId, worldSeed: params.worldSeed,
    difficulty: params.difficulty, friendlyFire: params.friendlyFire, modPacks: [...params.modPacks],
    chunks: params.director.chunks.getAllDiscoveredNetChunks(ports, params.shoals),
    ports: ports.map(toNetPortDynamic),
  };
}
