import { hasBlockDef } from '../data/blocks';
import { getPortTypeSpec, PORT_CONVOY_BONUS_PER_STACK } from '../data/portSpecs';
import type { ShipBlueprint } from '../schemas/blueprint';
import type { DifficultyMode } from '../schemas/campaign';
import type { CoopPlayerPublicView, SavedCoopPlayerProfile } from '../schemas/coop';
import { isEnemyWithinRadius } from './campaignPorts';
import type { CampaignProgression } from './campaignProgression';
import type { CoopSalvageManager } from './coopSalvage';
import type { Ship } from './ship';
import type { FactionId } from './shipTypes';
import type { ReadonlyObstacleView, ReadonlyPortView } from './worldTypes';

export interface CoopPlayerRecord {
  readonly playerId: string;
  callsign: string;
  colorHex: number;
  online: boolean;
  flagshipId: number | null;
  inDrydock: boolean;
  blueprint: ShipBlueprint;
  flagshipAlive: boolean;
  lastPos: { x_M: number; y_M: number; rotRad: number };
  lastDeathPos: { x_M: number; y_M: number };
  savedSlotHp?: number[];
  unbankedR: number;
  dockedPortId: string | null;
  dockedPortName: string | null;
  escortShipIds: number[];
  savedEscortBlueprints: ShipBlueprint[];
  savedEscortSlotHp: number[][];
  bankTransferRemainder: number;
  bankCreditRemainder: number;
  pendingBankToastC: number;
}

export interface CoopPlayerHost {
  readonly difficulty: DifficultyMode;
  getShips(): readonly Ship[];
  getPorts(): readonly ReadonlyPortView[];
  getObstacles(): readonly ReadonlyObstacleView[];
  getProgression(): CampaignProgression;
  getSalvage(): CoopSalvageManager;
  findShip(shipId: number): Ship | null;
  spawnShip(bp: ShipBlueprint, x_M: number, y_M: number, rotRad: number, faction: FactionId, aiControlled: boolean, orbitSign?: 1 | -1): Ship;
  removeShip(shipId: number): boolean;
}

export function applySavedDamageIfMatch(ship: Ship, savedHp: readonly number[] | undefined): void {
  if (savedHp !== undefined && savedHp.length === ship.slots.length) ship.importSlotDamage(savedHp);
}

export function spawnSavedPersonalEscorts(
  rec: CoopPlayerRecord, host: CoopPlayerHost, fPos: { x: number; y: number },
  rot: number, cap: number, shipToOwner: Map<number, string>,
): void {
  rec.escortShipIds.length = 0;
  for (let i = 0; i < Math.min(cap, rec.savedEscortBlueprints.length); i += 1) {
    const bp = rec.savedEscortBlueprints[i];
    if (bp === undefined || !bp.blocks.every((b) => hasBlockDef(b.blockId))) continue;
    const side: 1 | -1 = i % 2 === 0 ? 1 : -1;
    const rank = Math.floor(i / 2) + 1;
    const es = host.spawnShip(bp, fPos.x + Math.cos(rot) * (-24 * rank) - Math.sin(rot) * (24 * side * rank), fPos.y + Math.sin(rot) * (-24 * rank) + Math.cos(rot) * (24 * side * rank), rot, 'player', true, side);
    es.aiMem.isEscort = true;
    applySavedDamageIfMatch(es, rec.savedEscortSlotHp[i]);
    rec.escortShipIds.push(es.id);
    shipToOwner.set(es.id, rec.playerId);
  }
  rec.savedEscortBlueprints.length = 0;
  rec.savedEscortSlotHp.length = 0;
}

export function buildCoopPlayerPublicViews(
  records: Iterable<CoopPlayerRecord>,
  liveShips: readonly Ship[],
  prog: CampaignProgression,
  maxPersonalEscorts: number,
): CoopPlayerPublicView[] {
  const out: CoopPlayerPublicView[] = [];
  for (const rec of records) {
    const ship = rec.flagshipId !== null ? liveShips.find((s) => s.id === rec.flagshipId) : undefined;
    const pos = ship?.body.translation();
    const view = ship?.getView();
    out.push({
      playerId: rec.playerId, callsign: rec.callsign, colorHex: rec.colorHex, online: rec.online,
      flagshipId: rec.flagshipId, inDrydock: rec.inDrydock, unbankedR: rec.unbankedR, cargoCapR: prog.getCargoCapR(),
      dockedPortId: rec.dockedPortId, dockedPortName: rec.dockedPortName,
      x_M: pos?.x ?? rec.lastPos.x_M, y_M: pos?.y ?? rec.lastPos.y_M,
      aliveRatio: view !== undefined && view.totalCount > 0 ? view.aliveCount / view.totalCount : 0,
      activeEscorts: rec.escortShipIds.length, maxEscorts: maxPersonalEscorts,
    });
  }
  return out;
}

export function exportCoopPlayerProfiles(
  records: Iterable<CoopPlayerRecord>,
  liveShips: readonly Ship[],
): Record<string, SavedCoopPlayerProfile> {
  const out: Record<string, SavedCoopPlayerProfile> = {};
  for (const rec of records) {
    const ship = rec.flagshipId !== null ? liveShips.find((s) => s.id === rec.flagshipId) : undefined;
    const pos = ship?.body.translation();
    const escortBps: ShipBlueprint[] = [];
    const escortHp: number[][] = [];
    for (const eid of rec.escortShipIds) {
      const es = liveShips.find((s) => s.id === eid);
      if (es !== undefined) { escortBps.push(es.blueprint); escortHp.push(es.exportSlotDamage()); }
    }
    out[rec.playerId] = {
      playerId: rec.playerId, callsign: rec.callsign, colorHex: rec.colorHex,
      blueprint: ship?.blueprint ?? rec.blueprint,
      flagshipAlive: ship !== undefined ? true : rec.flagshipAlive,
      lastPos: ship !== undefined && pos !== undefined ? { x_M: pos.x, y_M: pos.y, rotRad: ship.body.rotation() } : { ...rec.lastPos },
      lastDeathPos: { ...rec.lastDeathPos },
      slotHp: ship !== undefined ? ship.exportSlotDamage() : rec.savedSlotHp,
      unbankedR: rec.unbankedR,
      escortBlueprints: rec.online ? escortBps : rec.savedEscortBlueprints,
      escortSlotHp: rec.online ? escortHp : rec.savedEscortSlotHp,
    };
  }
  return out;
}

export function bankPlayerSalvageStep(
  rec: CoopPlayerRecord, dt: number, simTimeS: number, instant: boolean, extraBonus: number, prog: CampaignProgression,
): number {
  if (rec.unbankedR <= 0) {
    rec.bankTransferRemainder = 0; rec.bankCreditRemainder = 0;
    if (rec.pendingBankToastC > 0) { prog.pushToast(`${rec.callsign} banked +${rec.pendingBankToastC} C`, 'good', simTimeS); rec.pendingBankToastC = 0; }
    return 0;
  }
  const rawTake = instant ? rec.unbankedR : Math.min(rec.unbankedR, 190 * dt + rec.bankTransferRemainder);
  const takeR = instant ? rec.unbankedR : Math.min(rec.unbankedR, Math.floor(rawTake));
  rec.bankTransferRemainder = instant ? 0 : Math.max(0, rawTake - takeR);
  if (takeR <= 0) return 0;
  rec.unbankedR = Math.max(0, rec.unbankedR - takeR);
  const exactC = takeR * (1 + prog.getPortLogisticsBonus() + extraBonus) + rec.bankCreditRemainder;
  const earnedC = rec.unbankedR === 0 ? Math.max(1, Math.round(exactC)) : Math.floor(exactC);
  rec.bankCreditRemainder = rec.unbankedR === 0 ? 0 : Math.max(0, exactC - earnedC);
  prog.creditTradeRevenue(earnedC); rec.pendingBankToastC += earnedC;
  if (rec.unbankedR === 0 && rec.pendingBankToastC > 0) {
    prog.pushToast(`${rec.callsign} banked +${rec.pendingBankToastC} C`, 'good', simTimeS); rec.pendingBankToastC = 0;
  }
  return earnedC;
}

export function bankPlayerAllAtPort(rec: CoopPlayerRecord, host: CoopPlayerHost, simTimeS: number): void {
  if (rec.dockedPortId === null) return;
  const port = host.getPorts().find((p) => p.faction === 'player' && p.id === rec.dockedPortId);
  if (port === undefined) return;
  const extra = getPortTypeSpec(port.portType).localTradeBonusByTier[port.tier] + port.convoyBonusStacks * PORT_CONVOY_BONUS_PER_STACK;
  bankPlayerSalvageStep(rec, 0, simTimeS, true, extra, host.getProgression());
}

export function recallPlayerEscorts(rec: CoopPlayerRecord, host: CoopPlayerHost, x_M: number, y_M: number): void {
  for (let i = 0; i < rec.escortShipIds.length; i += 1) {
    const eid = rec.escortShipIds[i];
    if (eid === undefined) continue;
    const es = host.findShip(eid);
    if (es === null) continue;
    const a = (i / Math.max(1, rec.escortShipIds.length)) * Math.PI * 2;
    es.body.setTranslation({ x: x_M + Math.cos(a) * 26, y: y_M + Math.sin(a) * 26 }, true);
    es.body.setLinvel({ x: 0, y: 0 }, true);
    es.body.setAngvel(0, true);
  }
}

function findClearRallyPoint(x0: number, y0: number, rot: number, obstacles: readonly ReadonlyObstacleView[]): { readonly x_M: number; readonly y_M: number } {
  const offsets = [Math.PI, Math.PI * 0.75, -Math.PI * 0.75, Math.PI * 0.5, -Math.PI * 0.5, 0];
  const radii = [160, 120, 200];
  for (const r of radii) {
    for (const off of offsets) {
      const cx = x0 + Math.cos(rot + off) * r;
      const cy = y0 + Math.sin(rot + off) * r;
      if (!obstacles.some((o) => Math.hypot(cx - o.x_M, cy - o.y_M) < o.radius_M + 26)) return { x_M: cx, y_M: cy };
    }
  }
  return { x_M: x0 - Math.cos(rot) * 160, y_M: y0 - Math.sin(rot) * 160 };
}

export function executeSquadRally(rec: CoopPlayerRecord, target: CoopPlayerRecord, host: CoopPlayerHost, simTimeS: number): boolean {
  if (!rec.online || !target.online || rec.playerId === target.playerId) return false;
  const ship = rec.flagshipId !== null ? host.findShip(rec.flagshipId) : null;
  const tShip = target.flagshipId !== null ? host.findShip(target.flagshipId) : null;
  if (ship === null || tShip === null) return false;
  const sPos = ship.body.translation(); const tPos = tShip.body.translation();
  if (isEnemyWithinRadius(host.getShips(), sPos.x, sPos.y, 220) || isEnemyWithinRadius(host.getShips(), tPos.x, tPos.y, 220)) {
    host.getProgression().pushToast('Rally blocked: enemy within 220 m!', 'warn', simTimeS); return false;
  }
  const pt = findClearRallyPoint(tPos.x, tPos.y, tShip.body.rotation(), host.getObstacles());
  ship.body.setTranslation({ x: pt.x_M, y: pt.y_M }, true); ship.body.setLinvel({ x: 0, y: 0 }, true); ship.body.setAngvel(0, true);
  recallPlayerEscorts(rec, host, pt.x_M, pt.y_M);
  host.getProgression().pushToast(`${rec.callsign} rallied to ${target.callsign}`, 'good', simTimeS);
  return true;
}

export function executeFastTransit(rec: CoopPlayerRecord, portId: string, host: CoopPlayerHost, simTimeS: number): boolean {
  const ship = rec.flagshipId !== null ? host.findShip(rec.flagshipId) : null;
  const port = host.getPorts().find((p) => p.id === portId && p.faction === 'player');
  if (ship === null || port === undefined) return false;
  const pos = ship.body.translation();
  if (isEnemyWithinRadius(host.getShips(), pos.x, pos.y, 220)) {
    host.getProgression().pushToast('Cannot Fast-Transit while enemy is within 220 m!', 'warn', simTimeS); return false;
  }
  ship.body.setTranslation({ x: port.x_M, y: port.y_M }, true); ship.body.setLinvel({ x: 0, y: 0 }, true); ship.body.setAngvel(0, true);
  rec.dockedPortId = port.id; rec.dockedPortName = port.name;
  recallPlayerEscorts(rec, host, port.x_M, port.y_M);
  host.getProgression().pushToast(`${rec.callsign} transited to ${port.name}`, 'info', simTimeS);
  return true;
}

export function pruneAllPlayerEscorts(
  records: Iterable<CoopPlayerRecord>, liveShips: readonly Ship[], onPruneShipId: (id: number) => void,
): void {
  for (const rec of records) {
    const flag = rec.flagshipId !== null ? liveShips.find((s) => s.id === rec.flagshipId) : undefined;
    const fPos = flag?.body.translation(); const fRot = flag?.body.rotation() ?? 0; let eIdx = 0;
    for (let i = rec.escortShipIds.length - 1; i >= 0; i -= 1) {
      const eid = rec.escortShipIds[i];
      if (eid === undefined) continue;
      const es = liveShips.find((s) => s.id === eid && s.faction === 'player');
      if (es === undefined) { rec.escortShipIds.splice(i, 1); onPruneShipId(eid); continue; }
      if (fPos !== undefined && es.aiControlled) {
        const side = eIdx % 2 === 0 ? 1 : -1; const rank = Math.floor(eIdx / 2) + 1;
        es.patrolX_M = fPos.x + Math.cos(fRot) * (-28 * rank) - Math.sin(fRot) * (26 * side * rank);
        es.patrolY_M = fPos.y + Math.sin(fRot) * (-28 * rank) + Math.cos(fRot) * (26 * side * rank);
        eIdx += 1;
      }
    }
  }
}

export function createRecordFromProfile(id: string, p: SavedCoopPlayerProfile): CoopPlayerRecord {
  return {
    playerId: id, callsign: p.callsign, colorHex: p.colorHex, online: false, flagshipId: null, inDrydock: false,
    blueprint: p.blueprint, flagshipAlive: p.flagshipAlive, lastPos: { ...p.lastPos }, lastDeathPos: { ...p.lastDeathPos },
    savedSlotHp: p.slotHp ? [...p.slotHp] : undefined, unbankedR: p.unbankedR, dockedPortId: null, dockedPortName: null,
    escortShipIds: [], savedEscortBlueprints: [...p.escortBlueprints],
    savedEscortSlotHp: p.escortSlotHp ? p.escortSlotHp.map((a) => [...a]) : [],
    bankTransferRemainder: 0, bankCreditRemainder: 0, pendingBankToastC: 0,
  };
}
