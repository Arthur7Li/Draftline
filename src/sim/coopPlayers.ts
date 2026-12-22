import { hasBlockDef } from '../data/blocks';
import { getPortTypeSpec } from '../data/portSpecs';
import type { ShipBlueprint } from '../schemas/blueprint';
import type { CoopPlayerIdentity, CoopPlayerPublicView, SavedCoopPlayerProfile } from '../schemas/coop';
import { computeBlueprintPoints } from './blueprintStats';
import { findNearestAlliedPort, isEnemyWithinRadius } from './campaignPorts';
import type { CampaignProgression, RefitValidation } from './campaignProgression';
import {
  applySavedDamageIfMatch, bankPlayerAllAtPort, bankPlayerSalvageStep, buildCoopPlayerPublicViews,
  createRecordFromProfile, executeFastTransit, executeSquadRally, exportCoopPlayerProfiles,
  pruneAllPlayerEscorts, recallPlayerEscorts, spawnSavedPersonalEscorts,
  type CoopPlayerHost, type CoopPlayerRecord,
} from './coopPlayerTypes';
import type { Ship } from './ship';

export type { CoopPlayerHost, CoopPlayerRecord };

/** Manages multi-player identities, live flagships, safe real-time Drydock, disconnect storage & Squad Rally. */
export class CoopPlayerManager {
  private readonly players = new Map<string, CoopPlayerRecord>();
  private readonly shipToOwner = new Map<number, string>();

  getRecord(playerId: string): CoopPlayerRecord | undefined { return this.players.get(playerId); }
  getRecords(): IterableIterator<CoopPlayerRecord> { return this.players.values(); }
  getShipOwnerPlayerId(shipId: number): string | null { return this.shipToOwner.get(shipId) ?? null; }
  getOwnerFlagshipForShip(shipId: number, ships: readonly Ship[]): Ship | null {
    const ownerId = this.shipToOwner.get(shipId);
    const fid = ownerId !== undefined ? this.players.get(ownerId)?.flagshipId : null;
    return fid !== null && fid !== undefined ? (ships.find((s) => s.id === fid) ?? null) : null;
  }
  getMaxPersonalEscorts(prog: CampaignProgression): number { return Math.min(2, prog.getMaxEscorts()); }

  getOnlineCount(): number { let n = 0; for (const p of this.players.values()) if (p.online) n += 1; return n; }

  getOnlineFocusPoints(ships: readonly Ship[]): Array<{ readonly x_M: number; readonly y_M: number }> {
    const out: Array<{ readonly x_M: number; readonly y_M: number }> = [];
    for (const rec of this.players.values()) {
      if (!rec.online) continue;
      const ship = rec.flagshipId !== null ? ships.find((s) => s.id === rec.flagshipId) : undefined;
      if (ship !== undefined) { const pos = ship.body.translation(); out.push({ x_M: pos.x, y_M: pos.y }); }
      else out.push({ x_M: rec.lastDeathPos.x_M, y_M: rec.lastDeathPos.y_M });
    }
    return out;
  }

  getOnlineFlagshipIds(): ReadonlySet<number> {
    const ids = new Set<number>();
    for (const rec of this.players.values()) if (rec.online && rec.flagshipId !== null) ids.add(rec.flagshipId);
    return ids;
  }

  private spawnPersonalEscorts(rec: CoopPlayerRecord, host: CoopPlayerHost, fPos: { x: number; y: number }, rot: number): void {
    spawnSavedPersonalEscorts(rec, host, fPos, rot, this.getMaxPersonalEscorts(host.getProgression()), this.shipToOwner);
  }

  connectPlayer(identity: CoopPlayerIdentity, host: CoopPlayerHost, defaultBp: ShipBlueprint, simTimeS: number): CoopPlayerRecord {
    let rec = this.players.get(identity.playerToken);
    if (rec === undefined) {
      const ang = (this.players.size * 2.094) % (Math.PI * 2);
      rec = {
        playerId: identity.playerToken, callsign: identity.callsign, colorHex: identity.colorHex,
        online: true, flagshipId: null, inDrydock: false, blueprint: defaultBp, flagshipAlive: true,
        lastPos: { x_M: Math.round(Math.cos(ang) * 28), y_M: Math.round(Math.sin(ang) * 28), rotRad: 0 },
        lastDeathPos: { x_M: 0, y_M: 0 }, unbankedR: 0, dockedPortId: null, dockedPortName: null,
        escortShipIds: [], savedEscortBlueprints: [], savedEscortSlotHp: [],
        bankTransferRemainder: 0, bankCreditRemainder: 0, pendingBankToastC: 0,
      };
      this.players.set(rec.playerId, rec);
    } else { rec.callsign = identity.callsign; rec.colorHex = identity.colorHex; rec.online = true; rec.inDrydock = false; }

    if (rec.flagshipAlive && rec.flagshipId === null) {
      const unsafe = isEnemyWithinRadius(host.getShips(), rec.lastPos.x_M, rec.lastPos.y_M, 180);
      const safePort = unsafe ? findNearestAlliedPort(host.getPorts(), rec.lastPos.x_M, rec.lastPos.y_M) : null;
      const sx = safePort !== null ? safePort.x_M : rec.lastPos.x_M;
      const sy = safePort !== null ? safePort.y_M : rec.lastPos.y_M;
      const shipBp = rec.blueprint.blocks.every((b) => hasBlockDef(b.blockId)) ? rec.blueprint : defaultBp;
      rec.blueprint = shipBp;
      const ship = host.spawnShip(shipBp, sx, sy, rec.lastPos.rotRad, 'player', false, 1);
      applySavedDamageIfMatch(ship, rec.savedSlotHp);
      rec.flagshipId = ship.id; this.shipToOwner.set(ship.id, rec.playerId);
      this.spawnPersonalEscorts(rec, host, { x: sx, y: sy }, rec.lastPos.rotRad);
    }
    host.getProgression().pushToast(`${rec.callsign} joined the Coalition`, 'info', simTimeS);
    return rec;
  }

  disconnectPlayer(playerId: string, host: CoopPlayerHost, simTimeS: number): void {
    const rec = this.players.get(playerId);
    if (rec === undefined || !rec.online) return;
    const ship = rec.flagshipId !== null ? host.findShip(rec.flagshipId) : null;
    if (ship !== null) {
      const p = ship.body.translation();
      rec.lastPos = { x_M: p.x, y_M: p.y, rotRad: ship.body.rotation() };
      rec.blueprint = ship.blueprint; rec.savedSlotHp = ship.exportSlotDamage(); rec.flagshipAlive = true;
      this.shipToOwner.delete(ship.id); host.removeShip(ship.id);
    } else { rec.flagshipAlive = false; rec.savedSlotHp = undefined; }
    if (rec.escortShipIds.length > 0 || rec.flagshipAlive) {
      rec.savedEscortBlueprints = []; rec.savedEscortSlotHp = [];
      for (const eid of rec.escortShipIds) {
        const es = host.findShip(eid);
        if (es !== null) { rec.savedEscortBlueprints.push(es.blueprint); rec.savedEscortSlotHp.push(es.exportSlotDamage()); }
        this.shipToOwner.delete(eid); host.removeShip(eid);
      }
      rec.escortShipIds.length = 0;
    }
    rec.flagshipId = null; rec.inDrydock = false; rec.online = false;
    rec.dockedPortId = null; rec.dockedPortName = null;
    host.getProgression().pushToast(`${rec.callsign} docked offline`, 'info', simTimeS);
  }

  setDrydock(playerId: string, inDrydock: boolean, host: CoopPlayerHost): boolean {
    const rec = this.players.get(playerId);
    if (rec === undefined || !rec.online) return false;
    rec.inDrydock = inDrydock;
    const ship = rec.flagshipId !== null ? host.findShip(rec.flagshipId) : null;
    if (ship !== null && inDrydock) { ship.throttleInput = 0; ship.turnInput = 0; ship.fireGroupsMask = 0; ship.setAiControlled(false); }
    return true;
  }

  stepDrydockAnchorHold(ships: readonly Ship[]): void {
    for (const rec of this.players.values()) {
      if (!rec.online || !rec.inDrydock || rec.flagshipId === null) continue;
      const ship = ships.find((s) => s.id === rec.flagshipId);
      if (ship === undefined) continue;
      ship.throttleInput = 0; ship.turnInput = 0; ship.fireGroupsMask = 0;
      const lv = ship.body.linvel();
      ship.body.setLinvel({ x: lv.x * 0.85, y: lv.y * 0.85 }, true);
      ship.body.setAngvel(ship.body.angvel() * 0.8, true);
    }
  }

  applyInput(playerId: string, throttle: number, turn: number, aimX: number, aimY: number, fireMask: number, host: CoopPlayerHost): void {
    const rec = this.players.get(playerId);
    if (rec === undefined || !rec.online || rec.inDrydock || rec.flagshipId === null) return;
    const ship = host.findShip(rec.flagshipId);
    if (ship === null || ship.aiControlled) return;
    ship.throttleInput = Math.max(-1, Math.min(1, throttle)); ship.turnInput = Math.max(-1, Math.min(1, turn));
    ship.aimWorldX_M = aimX; ship.aimWorldY_M = aimY; ship.fireGroupsMask = fireMask & 0b111;
  }

  validateRefit(playerId: string, bp: ShipBlueprint, host: CoopPlayerHost, assumeDocked = false): RefitValidation {
    const rec = this.players.get(playerId);
    const ship = rec?.flagshipId !== null && rec?.flagshipId !== undefined ? host.findShip(rec.flagshipId) : null;
    const pos = ship?.body.translation() ?? rec?.lastPos;
    const x = pos !== undefined && 'x' in pos ? pos.x : (pos?.x_M ?? 0);
    const y = pos !== undefined && 'y' in pos ? pos.y : (pos?.y_M ?? 0);
    const docked = assumeDocked || (rec?.dockedPortId !== null && rec?.dockedPortId !== undefined);
    const enemyNear = !assumeDocked && isEnemyWithinRadius(host.getShips(), x, y, 140);
    return host.getProgression().validateRefit(bp, host.difficulty, docked, enemyNear);
  }

  replaceFlagship(playerId: string, bp: ShipBlueprint, host: CoopPlayerHost, simTimeS = 0): boolean {
    const rec = this.players.get(playerId);
    if (rec === undefined || !rec.online) return false;
    const prev = rec.flagshipId !== null ? host.findShip(rec.flagshipId) : null;
    if (!this.validateRefit(playerId, bp, host, prev === null).ok) return false;
    rec.blueprint = bp; rec.inDrydock = false;
    if (prev === null) return this.respawnFlagship(playerId, host, undefined, bp, simTimeS, true);
    const pos = prev.body.translation(); const rot = prev.body.rotation();
    const lv = prev.body.linvel(); const av = prev.body.angvel();
    const docked = rec.dockedPortId !== null;
    const next = host.spawnShip(bp, pos.x, pos.y, rot, 'player', false, 1);
    if (!docked) next.copyDamageStateFrom(prev);
    else { next.body.setLinvel(lv, true); next.body.setAngvel(av, true); }
    this.shipToOwner.delete(prev.id); host.removeShip(prev.id);
    rec.flagshipId = next.id; rec.flagshipAlive = true; this.shipToOwner.set(next.id, rec.playerId);
    return true;
  }

  updateBindings(playerId: string, bp: ShipBlueprint, host: CoopPlayerHost): boolean {
    const rec = this.players.get(playerId);
    const ship = rec?.flagshipId !== null && rec?.flagshipId !== undefined ? host.findShip(rec.flagshipId) : null;
    if (rec === undefined || ship === null) return false;
    ship.applyBlueprintWeaponBindings(bp); rec.blueprint = ship.blueprint; rec.inDrydock = false;
    return true;
  }

  respawnFlagship(playerId: string, host: CoopPlayerHost, portId?: string, bp?: ShipBlueprint, simTimeS = 0, allowWhenAlive = false): boolean {
    const rec = this.players.get(playerId);
    if (rec === undefined || !rec.online) return false;
    if (!allowWhenAlive && rec.flagshipId !== null && host.findShip(rec.flagshipId) !== null) return false;
    const chosenBp = bp ?? rec.blueprint;
    if (!this.validateRefit(playerId, chosenBp, host, true).ok) return false;
    rec.blueprint = chosenBp; rec.inDrydock = false;
    if (rec.flagshipId !== null) { this.shipToOwner.delete(rec.flagshipId); host.removeShip(rec.flagshipId); }
    const ports = host.getPorts();
    const chosen = portId !== undefined ? ports.find((p) => p.id === portId && p.faction === 'player') : undefined;
    const pt = chosen !== undefined ? { x_M: chosen.x_M, y_M: chosen.y_M } : findNearestAlliedPort(ports, rec.lastDeathPos.x_M, rec.lastDeathPos.y_M);
    const dockedPort = chosen ?? ports.find((p) => p.faction === 'player' && Math.hypot(p.x_M - pt.x_M, p.y_M - pt.y_M) <= p.radius_M);
    const next = host.spawnShip(chosenBp, pt.x_M, pt.y_M, 0, 'player', false, 1);
    rec.flagshipId = next.id; rec.flagshipAlive = true; this.shipToOwner.set(next.id, rec.playerId);
    rec.dockedPortId = dockedPort?.id ?? null; rec.dockedPortName = dockedPort?.name ?? null;
    if (rec.escortShipIds.length === 0 && rec.savedEscortBlueprints.length > 0) this.spawnPersonalEscorts(rec, host, { x: pt.x_M, y: pt.y_M }, 0);
    else recallPlayerEscorts(rec, host, pt.x_M, pt.y_M);
    host.getProgression().pushToast(`${rec.callsign} launched at ${dockedPort?.name ?? 'Allied Port'}`, 'info', simTimeS);
    return true;
  }

  squadRally(playerId: string, targetPlayerId: string, host: CoopPlayerHost, simTimeS: number): boolean {
    const rec = this.players.get(playerId); const target = this.players.get(targetPlayerId);
    return rec !== undefined && target !== undefined ? executeSquadRally(rec, target, host, simTimeS) : false;
  }

  fastTransitPort(playerId: string, portId: string, host: CoopPlayerHost, simTimeS: number): boolean {
    const rec = this.players.get(playerId);
    return rec !== undefined ? executeFastTransit(rec, portId, host, simTimeS) : false;
  }

  commissionPersonalEscort(playerId: string, bp: ShipBlueprint, host: CoopPlayerHost, simTimeS: number): boolean {
    const rec = this.players.get(playerId); const prog = host.getProgression();
    if (rec === undefined || !rec.online || rec.dockedPortId === null || rec.escortShipIds.length >= this.getMaxPersonalEscorts(prog)) return false;
    if (!this.validateRefit(playerId, bp, host).ok) return false;
    const port = host.getPorts().find((p) => p.faction === 'player' && p.id === rec.dockedPortId);
    const costC = Math.max(40, Math.round(computeBlueprintPoints(bp) * 0.65 * (port !== undefined ? getPortTypeSpec(port.portType).escortCostMult : 1)));
    if (!prog.spendCredits(costC)) return false;
    const flag = rec.flagshipId !== null ? host.findShip(rec.flagshipId) : null;
    const fPos = flag?.body.translation() ?? { x: rec.lastPos.x_M, y: rec.lastPos.y_M };
    const rot = flag?.body.rotation() ?? 0; const idx = rec.escortShipIds.length;
    const side: 1 | -1 = idx % 2 === 0 ? 1 : -1; const rank = Math.floor(idx / 2) + 1;
    const es = host.spawnShip(bp, fPos.x + Math.cos(rot) * (-24 * rank) - Math.sin(rot) * (24 * side * rank), fPos.y + Math.sin(rot) * (-24 * rank) + Math.cos(rot) * (24 * side * rank), rot, 'player', true, side);
    es.aiMem.isEscort = true; rec.escortShipIds.push(es.id); this.shipToOwner.set(es.id, rec.playerId);
    prog.pushToast(`${rec.callsign} commissioned ${bp.name} (-${costC} C)`, 'good', simTimeS);
    return true;
  }

  instantDockRepair(playerId: string, host: CoopPlayerHost): boolean {
    const rec = this.players.get(playerId);
    const ship = rec?.flagshipId !== null && rec?.flagshipId !== undefined ? host.findShip(rec.flagshipId) : null;
    if (rec === undefined || ship === null || rec.dockedPortId === null) return false;
    ship.repairAll(); return true;
  }

  setFlagshipAi(playerId: string, enabled: boolean, host: CoopPlayerHost): void {
    const rec = this.players.get(playerId);
    const ship = rec?.flagshipId !== null && rec?.flagshipId !== undefined ? host.findShip(rec.flagshipId) : null;
    if (ship !== null && !(rec?.inDrydock ?? false)) ship.setAiControlled(enabled);
  }

  takeCommandAllied(playerId: string, host: CoopPlayerHost): boolean {
    const rec = this.players.get(playerId); if (rec === undefined || !rec.online) return false;
    const idx = rec.escortShipIds.findIndex((id) => host.findShip(id) !== null); if (idx < 0) return false;
    const nextId = rec.escortShipIds.splice(idx, 1)[0];
    if (nextId === undefined) return false;
    const next = host.findShip(nextId); if (next === null) return false;
    const prev = rec.flagshipId !== null ? host.findShip(rec.flagshipId) : null;
    if (prev !== null) { prev.aiMem.isEscort = true; prev.setAiControlled(true); rec.escortShipIds.push(prev.id); }
    next.aiMem.isEscort = false; next.setAiControlled(false); rec.flagshipId = next.id; rec.flagshipAlive = true;
    return true;
  }

  getShipCargoRoom(shipId: number, prog: CampaignProgression): number {
    const ownerId = this.shipToOwner.get(shipId);
    const rec = ownerId !== undefined ? this.players.get(ownerId) : undefined;
    return rec === undefined ? 0 : Math.max(0, prog.getCargoCapR() - rec.unbankedR);
  }
  addSalvageForShip(shipId: number, rawR: number, applyYield: boolean, prog: CampaignProgression): number {
    const ownerId = this.shipToOwner.get(shipId);
    const rec = ownerId !== undefined ? this.players.get(ownerId) : undefined;
    if (rec === undefined || rawR <= 0) return 0;
    const gained = Math.min(Math.max(0, prog.getCargoCapR() - rec.unbankedR), Math.round(rawR * (applyYield ? prog.getSalvageYieldMult() : 1)));
    rec.unbankedR += gained; return gained;
  }
  bankPlayerSalvage(rec: CoopPlayerRecord, dt: number, simTimeS: number, instant: boolean, extraBonus: number, prog: CampaignProgression): number {
    return bankPlayerSalvageStep(rec, dt, simTimeS, instant, extraBonus, prog);
  }
  bankAllAtPort(playerId: string, host: CoopPlayerHost, simTimeS: number): void {
    const rec = this.players.get(playerId); if (rec !== undefined) bankPlayerAllAtPort(rec, host, simTimeS);
  }
  onShipDestroyed(shipId: number, x_M: number, y_M: number, host: CoopPlayerHost, simTimeS: number): void {
    const ownerId = this.shipToOwner.get(shipId); this.shipToOwner.delete(shipId);
    if (ownerId === undefined) return;
    const rec = this.players.get(ownerId); if (rec === undefined) return;
    const eIdx = rec.escortShipIds.indexOf(shipId);
    if (eIdx >= 0) { rec.escortShipIds.splice(eIdx, 1); return; }
    if (rec.flagshipId !== shipId) return;
    rec.flagshipId = null; rec.flagshipAlive = false; rec.inDrydock = false;
    rec.lastDeathPos = { x_M: Math.round(x_M), y_M: Math.round(y_M) };
    const dropped = rec.unbankedR; rec.unbankedR = 0;
    if (dropped > 0) {
      host.getSalvage().spawnWreckBuoy(x_M, y_M, dropped);
      host.getProgression().pushToast(`${rec.callsign} SUNK: ${dropped} R at Wreck Buoy!`, 'warn', simTimeS);
    }
  }
  pruneEscorts(liveShips: readonly Ship[]): void {
    pruneAllPlayerEscorts(this.players.values(), liveShips, (id) => { this.shipToOwner.delete(id); });
  }
  getPublicViews(liveShips: readonly Ship[], prog: CampaignProgression): CoopPlayerPublicView[] {
    return buildCoopPlayerPublicViews(this.players.values(), liveShips, prog, this.getMaxPersonalEscorts(prog));
  }
  exportProfiles(liveShips: readonly Ship[]): Record<string, SavedCoopPlayerProfile> {
    return exportCoopPlayerProfiles(this.players.values(), liveShips);
  }
  importProfiles(saved: Readonly<Record<string, SavedCoopPlayerProfile>>): void {
    this.players.clear(); this.shipToOwner.clear();
    for (const [id, p] of Object.entries(saved)) this.players.set(id, createRecordFromProfile(id, p));
  }
}
