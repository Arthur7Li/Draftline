import { getPortTypeSpec, PORT_CONVOY_BONUS_PER_STACK } from '../data/portSpecs';
import type { ShipBlueprint } from '../schemas/blueprint';
import type { ArsenalFactionId } from '../schemas/faction';
import type { MutablePortRecord } from './arena';
import { lookupBlueprintById, type BubbleHost, type FleetRecord } from './campaignBubble';
import type { CampaignProgression } from './campaignProgression';
import { applyRivalPortCaptureAssimilation } from './coopAssimilation';
import type { CoopPlayerManager } from './coopPlayers';
import { scaleCoopFleetBlueprints } from './coopScaling';
import { resetPortTurretsOnCapture } from './portDefenses';
import type { Ship } from './ship';
import type { ReadonlyActiveCaptureView, ReadonlyObstacleView } from './worldTypes';

export interface CoopFleetRecord extends FleetRecord {
  isSuperFlagship?: boolean;
}

const SPAWN_RADIUS_M = 420;
const DESPAWN_RADIUS_M = 620;
const HARD_DESPAWN_RADIUS_M = 760;
const CLEAR_RESPAWN_DELAY_S = 120;
const PORT_CAPTURE_DURATION_S: Readonly<Record<1 | 2 | 3, number>> = { 1: 8, 2: 12, 3: 16 };
const PORT_CAPTURE_BOUNTY_C: Readonly<Record<1 | 2 | 3, number>> = { 1: 150, 2: 350, 3: 700 };
const PORT_RECLAIM_DURATION_S = 18;

function minDistFocus(x: number, y: number, focusPoints: readonly { readonly x_M: number; readonly y_M: number }[]): number {
  let minD = Infinity;
  for (let i = 0; i < focusPoints.length; i += 1) {
    const fp = focusPoints[i];
    if (fp === undefined) continue;
    const d = Math.hypot(x - fp.x_M, y - fp.y_M);
    if (d < minD) minD = d;
  }
  return minD;
}

function findClearSpot(x: number, y: number, idx: number, obstacles: readonly ReadonlyObstacleView[]): { readonly x: number; readonly y: number } {
  const clear = (px: number, py: number) => {
    for (let i = 0; i < obstacles.length; i += 1) {
      const o = obstacles[i];
      if (o !== undefined && Math.hypot(px - o.x_M, py - o.y_M) < o.radius_M + 20) return false;
    }
    return true;
  };
  if (clear(x, y)) return { x, y };
  for (let ring = 1; ring <= 6; ring += 1) {
    const r = ring * 26;
    for (let k = 0; k < 8; k += 1) {
      const a = (k / 8) * Math.PI * 2 + idx * 0.7;
      const px = x + Math.cos(a) * r; const py = y + Math.sin(a) * r;
      if (clear(px, py)) return { x: px, y: py };
    }
  }
  return { x, y };
}

export function stepCoopFleetRecords(
  fleets: readonly CoopFleetRecord[],
  liveShips: readonly Ship[],
  focusPoints: readonly { readonly x_M: number; readonly y_M: number }[],
  dt: number,
): void {
  for (let i = 0; i < fleets.length; i += 1) {
    const f = fleets[i];
    if (f === undefined) continue;
    if (f.state === 'dormant') {
      const tx = f.targetX_M ?? f.waypoints[f.wpIndex]?.x_M;
      const ty = f.targetY_M ?? f.waypoints[f.wpIndex]?.y_M;
      if (tx !== undefined && ty !== undefined) {
        const dx = tx - f.x_M; const dy = ty - f.y_M; const dist = Math.hypot(dx, dy);
        const speed = f.missionType === 'counter_attack' ? 15 : f.isElite ? 14 : f.missionType === 'reinforce' ? 13
          : f.missionType === 'scramble' || f.missionType === 'assault' ? 12 : f.missionType === 'harvester' ? 11 : f.missionType === 'convoy' ? 10 : 8;
        if (dist < 18) { if (f.targetX_M === undefined && f.waypoints.length > 0) f.wpIndex = (f.wpIndex + 1) % f.waypoints.length; }
        else { f.headingRad = Math.atan2(dy, dx); f.x_M += (dx / dist) * speed * dt; f.y_M += (dy / dist) * speed * dt; }
      }
    } else if (f.state === 'cleared') {
      f.respawnTimerS += dt;
      if (
        f.respawnTimerS >= CLEAR_RESPAWN_DELAY_S && f.missionType === 'patrol'
        && !f.id.startsWith('yard_') && !f.id.startsWith('counter_attack_') && !f.id.startsWith('grand_armada_')
        && minDistFocus(f.x_M, f.y_M, focusPoints) > DESPAWN_RADIUS_M
      ) {
        if (f.templateBlueprintIds !== undefined && f.templateBlueprintIds.length > 0) f.blueprints = f.templateBlueprintIds.map(lookupBlueprintById);
        if (f.blueprints.length > 0) { f.state = 'dormant'; f.respawnTimerS = 0; }
      }
    } else {
      let sx = 0; let sy = 0; let alive = 0;
      const wp = f.waypoints[f.wpIndex]; const tx = f.targetX_M ?? wp?.x_M; const ty = f.targetY_M ?? wp?.y_M;
      for (let k = f.activeShipIds.length - 1; k >= 0; k -= 1) {
        const id = f.activeShipIds[k]; const ship = liveShips.find((s) => s.id === id);
        if (ship === undefined) { if (id === f.flagshipShipId) { f.flagshipAlive = false; f.flagshipShipId = null; } f.activeShipIds.splice(k, 1); continue; }
        const p = ship.body.translation(); sx += p.x; sy += p.y; alive += 1;
        if (tx !== undefined && ty !== undefined && ship.aiControlled) { ship.patrolX_M = tx; ship.patrolY_M = ty; }
      }
      if (alive === 0) { f.state = 'cleared'; f.respawnTimerS = 0; continue; }
      f.x_M = sx / alive; f.y_M = sy / alive;
      if (f.targetX_M === undefined && wp !== undefined && Math.hypot(wp.x_M - f.x_M, wp.y_M - f.y_M) < 48) f.wpIndex = (f.wpIndex + 1) % f.waypoints.length;
    }
  }
}

export function reconcileCoopBubbles(
  host: BubbleHost,
  fleets: readonly CoopFleetRecord[],
  focusPoints: readonly { readonly x_M: number; readonly y_M: number }[],
  protectedShipIds: ReadonlySet<number>,
  maxActiveAiShips: number,
  extraPatrolEscorts: number,
): void {
  const liveShips = host.getShips();
  for (let i = 0; i < fleets.length; i += 1) {
    const f = fleets[i];
    if (f === undefined || f.state !== 'active') continue;
    const dist = minDistFocus(f.x_M, f.y_M, focusPoints);
    if (dist <= DESPAWN_RADIUS_M) continue;
    const fighting = f.activeShipIds.some((id) => liveShips.find((ls) => ls.id === id)?.aiTargetId !== null);
    if (!fighting || dist > HARD_DESPAWN_RADIUS_M) {
      if (f.missionType !== 'harvester' && f.missionType !== 'convoy') {
        const survivingBps: ShipBlueprint[] = [];
        for (const id of f.activeShipIds) { const ls = liveShips.find((s) => s.id === id); if (ls !== undefined) survivingBps.push(ls.blueprint); }
        if (survivingBps.length > 0) { f.blueprints = survivingBps; if (!f.flagshipAlive) f.flagshipStripped = true; }
      }
      for (const id of f.activeShipIds) if (!protectedShipIds.has(id)) host.removeShip(id);
      f.activeShipIds = []; f.flagshipShipId = null; f.state = 'dormant';
    }
  }

  let activeAiCount = 0;
  for (const s of host.getShips()) if (s.aiControlled) activeAiCount += 1;
  const obstacles = host.getObstacles();
  const spawnPass = (priorityOnly: boolean) => {
    for (let i = 0; i < fleets.length; i += 1) {
      const f = fleets[i];
      if (f === undefined || f.state !== 'dormant' || f.blueprints.length === 0) continue;
      const isHighPri = Boolean(f.isSuperFlagship) || f.missionType === 'counter_attack';
      if (priorityOnly ? !isHighPri : isHighPri) continue;
      if (minDistFocus(f.x_M, f.y_M, focusPoints) > SPAWN_RADIUS_M) continue;
      const scaled = f.faction === 'enemy' && f.missionType === 'patrol' && extraPatrolEscorts > 0 && !f.isSuperFlagship
        ? scaleCoopFleetBlueprints(f.blueprints, extraPatrolEscorts)
        : f.blueprints;
      if (!f.isSuperFlagship && activeAiCount + scaled.length > maxActiveAiShips && activeAiCount > 0) continue;

      f.state = 'active'; f.activeShipIds = []; f.flagshipShipId = null;
      const wp = f.waypoints[f.wpIndex]; const tx = f.targetX_M ?? wp?.x_M; const ty = f.targetY_M ?? wp?.y_M;
      for (let bIdx = 0; bIdx < scaled.length; bIdx += 1) {
        const bp = scaled[bIdx]; if (bp === undefined) continue;
        if (bIdx === 0 && f.missionType === 'counter_attack' && !f.flagshipAlive && !f.flagshipStripped) continue;
        const offset = (bIdx - (scaled.length - 1) * 0.5) * 26;
        const spot = findClearSpot(f.x_M - Math.sin(f.headingRad) * offset, f.y_M + Math.cos(f.headingRad) * offset, bIdx, obstacles);
        const ship = host.spawnShip(bp, spot.x, spot.y, f.headingRad, f.faction, true, bIdx % 2 === 0 ? 1 : -1);
        ship.isElite = f.isElite && bIdx === 0;
        if (bIdx === 0 && (f.missionType === 'harvester' || f.missionType === 'convoy')) ship.aiMem.isCivilian = true;
        if (bIdx === 0 && f.missionType === 'counter_attack' && f.flagshipAlive) { ship.aiMem.isTaskForceFlagship = true; f.flagshipShipId = ship.id; }
        if (bIdx === 0 && f.isSuperFlagship) { ship.aiMem.isGrandArmada = true; f.flagshipShipId = ship.id; }
        if (tx !== undefined && ty !== undefined) { ship.patrolX_M = tx; ship.patrolY_M = ty; }
        f.activeShipIds.push(ship.id); activeAiCount += 1;
      }
    }
  };
  spawnPass(true);
  spawnPass(false);
}

export function stepCoopPortsAndDocking(
  ports: MutablePortRecord[],
  ships: readonly Ship[],
  players: CoopPlayerManager,
  progression: CampaignProgression,
  dt: number,
  simTimeS: number,
  bumpPortRevision: () => void,
  onPortCaptured: (port: MutablePortRecord) => void,
  onPortReclaimed: (port: MutablePortRecord) => void,
): ReadonlyActiveCaptureView | null {
  const flagshipIds = players.getOnlineFlagshipIds();
  for (const rec of players.getRecords()) {
    rec.dockedPortId = null; rec.dockedPortName = null;
    if (!rec.online || rec.flagshipId === null) continue;
    const fShip = ships.find((s) => s.id === rec.flagshipId);
    if (fShip === undefined) continue;
    const fPos = fShip.body.translation();
    for (let i = 0; i < ports.length; i += 1) {
      const p = ports[i];
      if (p !== undefined && p.faction === 'player' && Math.hypot(fPos.x - p.x_M, fPos.y - p.y_M) <= p.radius_M) {
        rec.dockedPortId = p.id; rec.dockedPortName = p.name;
        const spec = getPortTypeSpec(p.portType);
        fShip.stepRegrowth(dt * Math.max(0.5, spec.repairMultByTier[p.tier] - 1));
        const extraTrade = spec.localTradeBonusByTier[p.tier] + p.convoyBonusStacks * PORT_CONVOY_BONUS_PER_STACK;
        players.bankPlayerSalvage(rec, dt, simTimeS, false, extraTrade, progression);
        break;
      }
    }
  }

  let activeCapturePort: ReadonlyActiveCaptureView | null = null;
  let portsControlled = 0;
  for (let i = 0; i < ports.length; i += 1) {
    const port = ports[i]; if (port === undefined) continue;
    let alliesInside = 0; let anyFlagshipInside = false; let enemiesDefending = 0;
    let claimingFaction: ArsenalFactionId | null = null;
    const capR = port.radius_M + 10; const defR = port.radius_M + 85;
    for (let s = 0; s < ships.length; s += 1) {
      const ship = ships[s]; if (ship === undefined || ship.aiMem.isCivilian) continue;
      const pos = ship.body.translation(); const d = Math.hypot(pos.x - port.x_M, pos.y - port.y_M);
      if (ship.faction === 'player' && d <= capR) { alliesInside += 1; if (flagshipIds.has(ship.id)) anyFlagshipInside = true; }
      else if (ship.faction === 'enemy') {
        if (d <= defR) enemiesDefending += 1;
        if (d <= capR + 8 && ship.aiMem.isTaskForceFlagship) claimingFaction = ship.slots[0]?.def.faction ?? port.arsenalFaction;
      }
    }

    if (port.faction === 'player') {
      if (!port.isHomePort && claimingFaction !== null) {
        if (alliesInside === 0) {
          port.captureProgress = Math.max(0, port.captureProgress - dt / PORT_RECLAIM_DURATION_S);
          if (port.captureState !== 'contested') { port.captureState = 'contested'; bumpPortRevision(); }
          if (port.captureProgress <= 0) {
            port.faction = 'enemy'; port.arsenalFaction = claimingFaction; port.captureState = 'secure';
            port.buildProgress = 0; port.buildBlueprintId = null; port.buildingName = null;
            port.upgradeInvestedC = 0; port.convoyBonusStacks = 0;
            resetPortTurretsOnCapture(port); bumpPortRevision();
            progression.pushToast(`OUTPOST LOST: ${port.name} reclaimed!`, 'warn', simTimeS);
            onPortReclaimed(port);
            continue;
          }
        } else if (port.captureState !== 'contested') { port.captureState = 'contested'; bumpPortRevision(); }
      } else if (port.captureProgress < 1 || port.captureState !== 'secure') {
        port.captureProgress = Math.min(1, port.captureProgress + dt * 0.25);
        if (port.captureState !== 'secure') { port.captureState = 'secure'; bumpPortRevision(); }
      }
      portsControlled += 1; continue;
    }

    if (alliesInside > 0) {
      if (enemiesDefending > 0) {
        if (port.captureState !== 'contested') { port.captureState = 'contested'; bumpPortRevision(); }
      } else {
        const prevState = port.captureState; port.captureState = 'capturing';
        const mult = (anyFlagshipInside ? 1 : 0.5) * (1 + Math.min(3, alliesInside - 1) * 0.35) * (port.turrets.some((t) => t.alive) ? 0.35 : 1);
        port.captureProgress = Math.min(1, port.captureProgress + (dt * mult) / PORT_CAPTURE_DURATION_S[port.tier]);
        if (prevState !== 'capturing') bumpPortRevision();
        if (port.captureProgress >= 1) {
          const prevFaction = port.arsenalFaction;
          port.faction = 'player'; port.arsenalFaction = 'coalition'; port.captureProgress = 1; port.captureState = 'secure';
          port.buildProgress = 0; port.buildBlueprintId = null; port.buildingName = null;
          port.upgradeInvestedC = 0; port.convoyBonusStacks = 0;
          resetPortTurretsOnCapture(port); portsControlled += 1; bumpPortRevision();
          for (const sh of ships) {
            if (flagshipIds.has(sh.id)) {
              const sp = sh.body.translation();
              if (Math.hypot(sp.x - port.x_M, sp.y - port.y_M) <= capR) sh.repairAll();
            }
          }
          progression.setPortCounts(portsControlled, ports.length);
          const bounty = Math.round(PORT_CAPTURE_BOUNTY_C[port.tier] * (anyFlagshipInside ? 1 : 0.5));
          progression.claimPortCaptureBounty(port.id, bounty, anyFlagshipInside ? `CAPTURED ${port.name}` : `ALLIED FLEET CAPTURED ${port.name}`, simTimeS);
          applyRivalPortCaptureAssimilation(progression, prevFaction, port.portType, port.tier, simTimeS);
          onPortCaptured(port);
          continue;
        }
      }
      activeCapturePort = { portId: port.id, name: port.name, portType: port.portType, tier: port.tier, progress: port.captureProgress, state: port.captureState };
    } else if (port.captureState !== 'secure' || port.captureProgress > 0) {
      const was = port.captureState !== 'secure'; port.captureState = 'secure';
      port.captureProgress = Math.max(0, port.captureProgress - dt * 0.08);
      if (was || port.captureProgress === 0) bumpPortRevision();
    }
  }
  progression.setPortCounts(portsControlled, ports.length);
  return activeCapturePort;
}
