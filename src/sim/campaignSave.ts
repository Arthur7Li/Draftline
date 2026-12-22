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
  const escortSlotHp: number[][] = [];
  for (let i = 0; i < escortIds.length; i += 1) {
    const es = ships.find((s) => s.id === escortIds[i] && s.faction === 'player');
    if (es !== undefined) { escortBlueprints.push(es.blueprint); escortSlotHp.push(es.exportSlotDamage()); }
  }

  const savedPorts: SavedPortState[] = input.ports.map((p) => ({
    id: p.id, faction: p.faction, arsenalFaction: p.arsenalFaction, tier: p.tier, radius_M: p.radius_M,
    captureProgress: p.captureProgress, captureState: p.captureState,
    upgradeInvestedC: p.upgradeInvestedC, upgradeCostC: p.upgradeCostC,
    turretsAlive: p.turrets.map((t) => t.alive),
    buildProgress: p.buildProgress, buildBlueprintId: p.buildBlueprintId, buildingName: p.buildingName,
    convoyBonusStacks: p.convoyBonusStacks, convoyBonusTimerS: p.convoyBonusTimerS,
    turretHp: p.turrets.map((t) => t.hp), turretRegenDelayS: p.turrets.map((t) => t.regenDelayS),
  }));

  const savedFleets: SavedFleetState[] = director.getFleets().map((f) => {
    const liveShips = f.state === 'active'
      ? f.activeShipIds.map((id) => ships.find((s) => s.id === id)).filter((s): s is Ship => s !== undefined)
      : [];
    const bpIds = f.state === 'active' ? liveShips.map((s) => s.blueprint.id) : f.blueprints.map((b) => b.id);
    return {
      id: f.id, name: f.name, faction: f.faction, arsenalFaction: f.arsenalFaction,
      isElite: f.isElite, isGrandArmada: f.isGrandArmada, tier: f.tier,
      waypoints: f.waypoints.map((w) => ({ x_M: w.x_M, y_M: w.y_M })),
      blueprintIds: bpIds,
      templateBlueprintIds: f.templateBlueprintIds ? [...f.templateBlueprintIds] : undefined,
      flagshipAlive: f.state === 'active' ? liveShips.some((s) => s.id === f.flagshipShipId) : f.flagshipAlive,
      x_M: f.x_M, y_M: f.y_M, headingRad: f.headingRad, wpIndex: f.wpIndex,
      state: f.state === 'cleared' || (f.state === 'active' && bpIds.length === 0) ? 'cleared' : 'dormant',
      respawnTimerS: f.respawnTimerS, missionType: f.missionType,
      targetPortId: f.targetPortId, targetX_M: f.targetX_M, targetY_M: f.targetY_M,
      homePortId: f.homePortId, targetShoalId: f.targetShoalId, harvesterPhase: f.harvesterPhase,
      cargoR: f.cargoR, cargoCapR: f.cargoCapR, convoyManifestR: f.convoyManifestR,
    };
  });

  const lastDeath = director.getLastDeathCoords();
  const vState = director.victory.exportState();
  return {
    saveVersion: 1, slotId: input.slotId, slotName: input.slotName,
    savedAtIso: new Date().toISOString(), requiredModIds: [...input.requiredModIds],
    tick: input.tick, simTimeS: input.simTimeS, prngState: input.prng.getState(),
    campaignConfig: { ...input.campaignConfig }, playerBlueprint: playerBp,
    flagshipAlive: flagship !== null,
    flagshipPos: { x_M: fPos.x, y_M: fPos.y, rotRad: fRot },
    lastDeathPos: { x_M: lastDeath.x, y_M: lastDeath.y },
    flagshipSlotHp: flagship !== null ? flagship.exportSlotDamage() : undefined,
    escortBlueprints, escortSlotHp,
    progression: director.progression.exportState(), logistics: director.logistics.exportState(),
    strategy: director.strategy.exportState(),
    victory: { ...vState, armadas: vState.armadas.map((a) => ({ ...a })) },
    ecosystemFleetSeq: director.ecosystem.getNextFleetSeq(),
    ports: savedPorts, fleets: savedFleets,
    shoalReserves: director.salvage.exportShoalReserves(),
    wreckBuoys: director.salvage.exportWreckBuoys(),
  };
}

export function hydrateCampaignSave(
  save: CampaignSave,
  director: CampaignDirector,
  host: CampaignWorldHost,
): FleetRecord[] {
  director.setPlayerBlueprint(save.playerBlueprint);
  director.progression.importState(save.progression);
  director.progression.ensureBlueprintUnlocked(save.playerBlueprint);
  director.logistics.importState(save.logistics);
  director.strategy.importState(save.strategy);
  director.victory.importState(save.victory);
  if (save.ecosystemFleetSeq !== undefined) director.ecosystem.setNextFleetSeq(save.ecosystemFleetSeq);
  if (save.lastDeathPos !== undefined) director.setLastDeathCoords(save.lastDeathPos.x_M, save.lastDeathPos.y_M);
  director.salvage.importShoalReserves(save.shoalReserves);

  if (save.wreckBuoys !== undefined && save.wreckBuoys.length > 0) {
    director.salvage.importWreckBuoys(save.wreckBuoys);
  } else {
    const buoy = director.progression.wreckBuoy;
    if (buoy !== null && buoy.valueR > 0) director.salvage.spawnWreckBuoy(buoy.x_M, buoy.y_M, buoy.valueR);
  }

  const savedPortMap = new Map(save.ports.map((p) => [p.id, p]));
  const mutablePorts = host.getMutablePorts();
  let controlled = 0;
  for (let i = 0; i < mutablePorts.length; i += 1) {
    const mp = mutablePorts[i];
    const sp = mp !== undefined ? savedPortMap.get(mp.id) : undefined;
    if (mp !== undefined && sp !== undefined) {
      mp.faction = sp.faction; mp.arsenalFaction = sp.arsenalFaction; mp.tier = sp.tier; mp.radius_M = sp.radius_M;
      mp.captureProgress = sp.captureProgress; mp.captureState = sp.captureState;
      mp.upgradeInvestedC = sp.upgradeInvestedC; mp.upgradeCostC = sp.upgradeCostC;
      mp.buildProgress = sp.buildProgress ?? 0; mp.buildBlueprintId = sp.buildBlueprintId ?? null;
      mp.buildingName = sp.buildingName ?? null;
      mp.convoyBonusStacks = sp.convoyBonusStacks ?? 0; mp.convoyBonusTimerS = sp.convoyBonusTimerS ?? 0;
      mp.turrets = createPortTurrets(mp.portType, mp.tier, mp.arsenalFaction);
      for (let t = 0; t < mp.turrets.length; t += 1) {
        const turret = mp.turrets[t];
        if (turret === undefined) continue;
        const alive = sp.turretsAlive[t] !== false;
        turret.alive = alive;
        turret.hp = sp.turretHp?.[t] ?? (alive ? turret.maxHp : 0);
        turret.regenDelayS = sp.turretRegenDelayS?.[t] ?? (alive ? 0 : 35);
      }
    }
    if (mp?.faction === 'player') controlled += 1;
  }
  host.bumpPortRevision();
  director.progression.setPortCounts(controlled, mutablePorts.length);

  if (save.flagshipAlive) {
    const flagship = host.spawnShip(save.playerBlueprint, save.flagshipPos.x_M, save.flagshipPos.y_M, save.flagshipPos.rotRad, 'player', false, 1);
    if (save.flagshipSlotHp !== undefined) flagship.importSlotDamage(save.flagshipSlotHp);
    host.setFlagshipId(flagship.id);
  } else {
    host.setFlagshipId(null);
  }
  director.setFocus(save.flagshipPos.x_M, save.flagshipPos.y_M);

  const escortIds: number[] = [];
  const rot = save.flagshipPos.rotRad;
  for (let i = 0; i < save.escortBlueprints.length; i += 1) {
    const bp = save.escortBlueprints[i];
    if (bp === undefined) continue;
    const side = i % 2 === 0 ? 1 : -1;
    const rank = Math.floor(i / 2) + 1;
    const ex = save.flagshipPos.x_M + Math.cos(rot) * (-28 * rank) - Math.sin(rot) * (26 * side * rank);
    const ey = save.flagshipPos.y_M + Math.sin(rot) * (-28 * rank) + Math.cos(rot) * (26 * side * rank);
    const es = host.spawnShip(bp, ex, ey, rot, 'player', true, side);
    const slotHp = save.escortSlotHp?.[i];
    if (slotHp !== undefined) es.importSlotDamage(slotHp);
    es.aiMem.isEscort = true; escortIds.push(es.id);
  }
  director.setEscortShipIds(escortIds);

  return save.fleets.map((f) => ({
    id: f.id, name: f.name, faction: f.faction, arsenalFaction: f.arsenalFaction,
    isElite: f.isElite, isGrandArmada: f.isGrandArmada, tier: f.tier,
    waypoints: f.waypoints, templateBlueprintIds: f.templateBlueprintIds,
    blueprints: f.blueprintIds.map(lookupBlueprintById),
    activeShipIds: [], x_M: f.x_M, y_M: f.y_M, headingRad: f.headingRad,
    wpIndex: f.wpIndex, state: f.state === 'active' ? 'dormant' : f.state, respawnTimerS: f.respawnTimerS, missionType: f.missionType,
    targetPortId: f.targetPortId, targetX_M: f.targetX_M, targetY_M: f.targetY_M,
    homePortId: f.homePortId, targetShoalId: f.targetShoalId, harvesterPhase: f.harvesterPhase,
    cargoR: f.cargoR, cargoCapR: f.cargoCapR, convoyManifestR: f.convoyManifestR,
    flagshipAlive: f.flagshipAlive ?? true, flagshipStripped: f.flagshipAlive === false, flagshipShipId: null,
  }));
}
