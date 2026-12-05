import type { CampaignSave, SavedFleetState, SavedPortState } from '../schemas/campaignSave';
import type { CampaignConfig } from '../schemas/campaign';
import type { ShipBlueprint } from '../schemas/blueprint';
import { lookupBlueprintById, type FleetRecord } from './campaignBubble';
import type { CampaignDirector, CampaignWorldHost } from './campaignDirector';
import { createPortTurrets } from './portDefenses';
import type { SeededPrng } from './prng';
import type { Ship } from './ship';

export interface SaveExportInput {
  readonly slotId: string;
  readonly slotName: string;
  readonly requiredModIds: readonly string[];
  readonly tick: number;
  readonly simTimeS: number;
  readonly prng: SeededPrng;
  readonly campaignConfig: CampaignConfig;
  readonly flagship: Ship | null;
  readonly lastPlayerBlueprint: ShipBlueprint;
  readonly ships: readonly Ship[];
  readonly director: CampaignDirector;
  readonly ports: ReturnType<CampaignWorldHost['getMutablePorts']>;
}

export function buildCampaignSave(input: SaveExportInput): CampaignSave {
  const { director, flagship, ships } = input;
  const fPos = flagship?.body.translation() ?? director.getLastDeathCoords();
  const fRot = flagship?.body.rotation() ?? 0;
  const playerBp = flagship?.blueprint ?? input.lastPlayerBlueprint;

  const escortIds = director.getEscortShipIds();
  const escortBlueprints: ShipBlueprint[] = [];
  for (let i = 0; i < escortIds.length; i += 1) {
    const es = ships.find((s) => s.id === escortIds[i] && s.faction === 'player');
    if (es !== undefined) escortBlueprints.push(es.blueprint);
  }

  const savedPorts: SavedPortState[] = input.ports.map((p) => ({
    id: p.id,
    faction: p.faction,
    arsenalFaction: p.arsenalFaction,
    tier: p.tier,
    radius_M: p.radius_M,
    captureProgress: p.captureProgress,
    captureState: p.captureState,
    upgradeInvestedC: p.upgradeInvestedC,
    upgradeCostC: p.upgradeCostC,
    turretsAlive: p.turrets.map((t) => t.alive),
  }));

  const savedFleets: SavedFleetState[] = director.getFleets().map((f) => ({
    id: f.id,
    name: f.name,
    faction: f.faction,
    arsenalFaction: f.arsenalFaction,
    isElite: f.isElite,
    isGrandArmada: f.isGrandArmada,
    tier: f.tier,
    waypoints: f.waypoints.map((w) => ({ x_M: w.x_M, y_M: w.y_M })),
    blueprintIds: f.blueprints.map((b) => b.id),
    x_M: f.x_M,
    y_M: f.y_M,
    headingRad: f.headingRad,
    wpIndex: f.wpIndex,
    state: f.state === 'cleared' ? 'cleared' : 'dormant',
    respawnTimerS: f.respawnTimerS,
    missionType: f.missionType,
    targetPortId: f.targetPortId,
    targetX_M: f.targetX_M,
    targetY_M: f.targetY_M,
    homePortId: f.homePortId,
    targetShoalId: f.targetShoalId,
    harvesterPhase: f.harvesterPhase,
    cargoR: f.cargoR,
    cargoCapR: f.cargoCapR,
    convoyManifestR: f.convoyManifestR,
  }));

  const vState = director.victory.exportState();
  return {
    saveVersion: 1,
    slotId: input.slotId,
    slotName: input.slotName,
    savedAtIso: new Date().toISOString(),
    requiredModIds: [...input.requiredModIds],
    tick: input.tick,
    simTimeS: input.simTimeS,
    prngState: input.prng.getState(),
    campaignConfig: { ...input.campaignConfig },
    playerBlueprint: playerBp,
    flagshipPos: { x_M: fPos.x, y_M: fPos.y, rotRad: fRot },
    escortBlueprints,
    progression: director.progression.exportState(),
    logistics: director.logistics.exportState(),
    strategy: director.strategy.exportState(),
    victory: { ...vState, armadas: vState.armadas.map((a) => ({ ...a })) },
    ports: savedPorts,
    fleets: savedFleets,
    shoalReserves: director.salvage.exportShoalReserves(),
  };
}

export function hydrateCampaignSave(
  save: CampaignSave,
  director: CampaignDirector,
  host: CampaignWorldHost,
): FleetRecord[] {
  director.setPlayerBlueprint(save.playerBlueprint);
  director.progression.importState(save.progression);
  director.logistics.importState(save.logistics);
  director.strategy.importState(save.strategy);
  director.victory.importState(save.victory);
  director.salvage.importShoalReserves(save.shoalReserves);

  const buoy = director.progression.wreckBuoy;
  if (buoy !== null && buoy.valueR > 0) director.salvage.spawnWreckBuoy(buoy.x_M, buoy.y_M, buoy.valueR);

  const savedPortMap = new Map(save.ports.map((p) => [p.id, p]));
  const mutablePorts = host.getMutablePorts();
  let controlled = 0;
  for (let i = 0; i < mutablePorts.length; i += 1) {
    const mp = mutablePorts[i];
    const sp = mp !== undefined ? savedPortMap.get(mp.id) : undefined;
    if (mp !== undefined && sp !== undefined) {
      mp.faction = sp.faction;
      mp.arsenalFaction = sp.arsenalFaction;
      mp.tier = sp.tier;
      mp.radius_M = sp.radius_M;
      mp.captureProgress = sp.captureProgress;
      mp.captureState = sp.captureState;
      mp.upgradeInvestedC = sp.upgradeInvestedC;
      mp.upgradeCostC = sp.upgradeCostC;
      mp.turrets = createPortTurrets(mp.portType, mp.tier, mp.arsenalFaction);
      for (let t = 0; t < mp.turrets.length; t += 1) {
        if (sp.turretsAlive[t] === false) { mp.turrets[t]!.alive = false; mp.turrets[t]!.hp = 0; }
      }
    }
    if (mp?.faction === 'player') controlled += 1;
  }
  host.bumpPortRevision();
  director.progression.setPortCounts(controlled, mutablePorts.length);

  const flagship = host.spawnShip(
    save.playerBlueprint, save.flagshipPos.x_M, save.flagshipPos.y_M, save.flagshipPos.rotRad, 'player', false, 1,
  );
  host.setFlagshipId(flagship.id);
  director.setFocus(save.flagshipPos.x_M, save.flagshipPos.y_M);

  const escortIds: number[] = [];
  for (let i = 0; i < save.escortBlueprints.length; i += 1) {
    const bp = save.escortBlueprints[i];
    if (bp === undefined) continue;
    const side = i % 2 === 0 ? 1 : -1;
    const rank = Math.floor(i / 2) + 1;
    const es = host.spawnShip(
      bp,
      save.flagshipPos.x_M - Math.cos(save.flagshipPos.rotRad) * 28 * rank,
      save.flagshipPos.y_M + Math.sin(save.flagshipPos.rotRad) * 26 * side * rank,
      save.flagshipPos.rotRad, 'player', true, side,
    );
    es.aiMem.isEscort = true;
    escortIds.push(es.id);
  }
  director.setEscortShipIds(escortIds);

  return save.fleets.map((f) => ({
    id: f.id, name: f.name, faction: f.faction, arsenalFaction: f.arsenalFaction,
    isElite: f.isElite, isGrandArmada: f.isGrandArmada, tier: f.tier,
    waypoints: f.waypoints, blueprints: f.blueprintIds.map(lookupBlueprintById),
    activeShipIds: [], x_M: f.x_M, y_M: f.y_M, headingRad: f.headingRad,
    wpIndex: f.wpIndex, state: f.state, respawnTimerS: f.respawnTimerS, missionType: f.missionType,
    targetPortId: f.targetPortId, targetX_M: f.targetX_M, targetY_M: f.targetY_M,
    homePortId: f.homePortId, targetShoalId: f.targetShoalId, harvesterPhase: f.harvesterPhase,
    cargoR: f.cargoR, cargoCapR: f.cargoCapR, convoyManifestR: f.convoyManifestR,
    flagshipAlive: false, flagshipShipId: null,
  }));
}
