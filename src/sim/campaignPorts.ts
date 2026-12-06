import { getFactionPortDoctrine, getPortTypeSpec, PORT_CONVOY_BONUS_PER_STACK } from '../data/portSpecs';
import type { CampaignWaypoint } from '../schemas/campaign';
import type { ArsenalFactionId } from '../schemas/faction';
import type { MutablePortRecord } from './arena';
import { lookupBlueprintById, type FleetRecord } from './campaignBubble';
import type { CampaignProgression } from './campaignProgression';
import { resetPortTurretsOnCapture } from './portDefenses';
import type { Ship } from './ship';
import type { ReadonlyActiveCaptureView, ReadonlyPortView } from './worldTypes';

export function createAlliedGarrisonFleet(
  captured: MutablePortRecord,
  playerFaction: ArsenalFactionId = 'nato',
): FleetRecord {
  const r = captured.radius_M + 54;
  const wp: CampaignWaypoint[] = [0, 1, 2, 3].map((k) => ({
    x_M: Math.round(captured.x_M + Math.cos(k * Math.PI * 0.5) * r),
    y_M: Math.round(captured.y_M + Math.sin(k * Math.PI * 0.5) * r),
  }));
  const patrolBpId = getFactionPortDoctrine(playerFaction).alliedPatrolBlueprintId;
  return {
    id: `allied_garrison_${captured.id}`, name: `${captured.name} Guard`, faction: 'player',
    arsenalFaction: playerFaction, isElite: false,
    tier: captured.tier, waypoints: wp, blueprints: [lookupBlueprintById(patrolBpId)],
    activeShipIds: [], wpIndex: 1, x_M: wp[0]?.x_M ?? captured.x_M + 80, y_M: wp[0]?.y_M ?? captured.y_M,
    headingRad: 0, state: 'dormant', respawnTimerS: 0, missionType: 'patrol', flagshipAlive: false, flagshipShipId: null,
  };
}

const PORT_CAPTURE_DURATION_S: Readonly<Record<1 | 2 | 3, number>> = { 1: 8, 2: 12, 3: 16 };
const PORT_CAPTURE_BOUNTY_C: Readonly<Record<1 | 2 | 3, number>> = { 1: 150, 2: 350, 3: 700 };
const PORT_RECLAIM_DURATION_S = 18;

export interface PortStepResult {
  readonly dockedPortId: string | null;
  readonly dockedPortName: string | null;
  readonly activeCapturePort: ReadonlyActiveCaptureView | null;
}

/**
 * Updates Allied Port docking/banking beams, player harbor capture, and non-Home outpost
 * reclamation strictly gated on an active Enemy Counter-Attack Flagship inside the basin.
 */
export function stepPortCaptureAndDocking(
  ports: MutablePortRecord[],
  ships: readonly Ship[],
  flagship: Ship | null,
  progression: CampaignProgression,
  dt: number,
  simTimeS: number,
  bumpPortRevision: () => void,
  onPortCaptured: (port: MutablePortRecord) => void,
  onPortReclaimed?: (port: MutablePortRecord) => void,
): PortStepResult {
  let dockedPort: MutablePortRecord | null = null;
  if (flagship !== null) {
    const fPos = flagship.body.translation();
    for (let i = 0; i < ports.length; i += 1) {
      const p = ports[i];
      if (p !== undefined && p.faction === 'player' && Math.hypot(fPos.x - p.x_M, fPos.y - p.y_M) <= p.radius_M) {
        dockedPort = p;
        break;
      }
    }
  }

  if (dockedPort !== null && flagship !== null) {
    const spec = getPortTypeSpec(dockedPort.portType);
    const extraRepair = Math.max(0.5, spec.repairMultByTier[dockedPort.tier] - 1);
    flagship.stepRegrowth(dt * extraRepair);
    const hadR = progression.getUnbankedR() > 0;
    const extraTrade = spec.localTradeBonusByTier[dockedPort.tier] + dockedPort.convoyBonusStacks * PORT_CONVOY_BONUS_PER_STACK;
    progression.bankSalvageStep(dt, simTimeS, false, extraTrade);
    if (hadR) {
      const fPos = flagship.body.translation();
      progression.bankingBeam = { fromX_M: fPos.x, fromY_M: fPos.y, toX_M: dockedPort.x_M, toY_M: dockedPort.y_M };
    } else {
      progression.bankingBeam = null;
    }
  } else {
    progression.bankingBeam = null;
  }

  let activeCapturePort: ReadonlyActiveCaptureView | null = null;
  let portsControlled = 0;

  for (let i = 0; i < ports.length; i += 1) {
    const port = ports[i];
    if (port === undefined) continue;

    let alliesInside = 0;
    let flagshipInside = false;
    let enemiesDefending = 0;
    let claimingTaskForceFaction: ArsenalFactionId | null = null;
    const capR = port.radius_M + 10;
    const defR = port.radius_M + 85;
    for (let s = 0; s < ships.length; s += 1) {
      const ship = ships[s];
      if (ship === undefined || ship.aiMem.isCivilian) continue;
      const pos = ship.body.translation();
      const d = Math.hypot(pos.x - port.x_M, pos.y - port.y_M);
      if (ship.faction === 'player' && d <= capR) {
        alliesInside += 1;
        if (flagship !== null && ship.id === flagship.id) flagshipInside = true;
      } else if (ship.faction === 'enemy') {
        if (d <= defR) enemiesDefending += 1;
        if (d <= capR + 8 && ship.aiMem.isTaskForceFlagship) {
          claimingTaskForceFaction = ship.slots[0]?.def.faction ?? port.arsenalFaction;
        }
      }
    }

    if (port.faction === 'player') {
      if (!port.isHomePort && claimingTaskForceFaction !== null) {
        if (alliesInside === 0) {
          port.captureProgress = Math.max(0, port.captureProgress - dt / PORT_RECLAIM_DURATION_S);
          if (port.captureState !== 'contested') { port.captureState = 'contested'; bumpPortRevision(); }
          if (port.captureProgress <= 0) {
            port.faction = 'enemy';
            port.arsenalFaction = claimingTaskForceFaction;
            port.captureState = 'secure';
            port.buildProgress = 0;
            port.buildBlueprintId = null;
            port.buildingName = null;
            port.upgradeInvestedC = 0;
            port.convoyBonusStacks = 0;
            resetPortTurretsOnCapture(port);
            bumpPortRevision();
            progression.pushToast(`OUTPOST LOST: ${port.name} reclaimed by Enemy Flagship!`, 'warn', simTimeS);
            onPortReclaimed?.(port);
            if (dockedPort?.id === port.id) dockedPort = null;
            continue;
          }
        } else if (port.captureState !== 'contested') {
          port.captureState = 'contested';
          bumpPortRevision();
        }
      } else if (port.captureProgress < 1 || port.captureState !== 'secure') {
        port.captureProgress = Math.min(1, port.captureProgress + dt * 0.25);
        if (port.captureState !== 'secure') { port.captureState = 'secure'; bumpPortRevision(); }
      }
      portsControlled += 1;
      continue;
    }

    if (alliesInside > 0) {
      if (enemiesDefending > 0) {
        if (port.captureState !== 'contested') { port.captureState = 'contested'; bumpPortRevision(); }
      } else {
        const prevState = port.captureState;
        port.captureState = 'capturing';
        const dur = PORT_CAPTURE_DURATION_S[port.tier];
        const turretSlow = port.turrets.some((t) => t.alive) ? 0.35 : 1;
        const mult = (flagshipInside ? 1 : 0.5) * (1 + Math.min(2, alliesInside - 1) * 0.35) * turretSlow;
        port.captureProgress = Math.min(1, port.captureProgress + (dt * mult) / dur);
        if (prevState !== 'capturing') bumpPortRevision();

        if (port.captureProgress >= 1) {
          port.faction = 'player';
          port.arsenalFaction = progression.playerFaction;
          port.captureProgress = 1;
          port.captureState = 'secure';
          port.buildProgress = 0;
          port.buildBlueprintId = null;
          port.buildingName = null;
          port.upgradeInvestedC = 0;
          port.convoyBonusStacks = 0;
          resetPortTurretsOnCapture(port);
          portsControlled += 1;
          bumpPortRevision();
          if (flagshipInside) flagship?.repairAll();
          progression.setPortCounts(portsControlled, ports.length);
          const rawBounty = Math.round(PORT_CAPTURE_BOUNTY_C[port.tier] * (flagshipInside ? 1 : 0.5));
          const label = flagshipInside ? `CAPTURED ${port.name}` : `ALLIED FLEET CAPTURED ${port.name}`;
          progression.claimPortCaptureBounty(port.id, rawBounty, label, simTimeS);
          onPortCaptured(port);
          if (flagshipInside) dockedPort = port;
          continue;
        }
      }
      const fPos = flagship?.body.translation();
      if (flagship === null || (fPos !== undefined && Math.hypot(fPos.x - port.x_M, fPos.y - port.y_M) <= capR + 24)) {
        activeCapturePort = {
          portId: port.id, name: port.name, portType: port.portType, tier: port.tier,
          progress: port.captureProgress, state: port.captureState,
        };
      }
    } else if (port.captureState !== 'secure' || port.captureProgress > 0) {
      const wasNotSecure = port.captureState !== 'secure';
      port.captureState = 'secure';
      port.captureProgress = Math.max(0, port.captureProgress - dt * 0.08);
      if (wasNotSecure || port.captureProgress === 0) bumpPortRevision();
    }
  }

  progression.setPortCounts(portsControlled, ports.length);
  return { dockedPortId: dockedPort?.id ?? null, dockedPortName: dockedPort?.name ?? null, activeCapturePort };
}

export function findNearestAlliedPort(
  ports: readonly ReadonlyPortView[],
  x_M: number,
  y_M: number,
): { readonly x_M: number; readonly y_M: number } {
  let best: ReadonlyPortView | null = null;
  let bestDist = Infinity;
  for (let i = 0; i < ports.length; i += 1) {
    const p = ports[i];
    if (p === undefined || p.faction !== 'player') continue;
    const d = Math.hypot(p.x_M - x_M, p.y_M - y_M);
    if (d < bestDist) { bestDist = d; best = p; }
  }
  return best !== null ? { x_M: best.x_M, y_M: best.y_M } : { x_M: 0, y_M: 0 };
}

export function isEnemyWithinRadius(ships: readonly Ship[], x_M: number, y_M: number, radius_M: number): boolean {
  for (let i = 0; i < ships.length; i += 1) {
    const s = ships[i];
    if (s === undefined || s.faction !== 'enemy') continue;
    const p = s.body.translation();
    if (Math.hypot(p.x - x_M, p.y - y_M) <= radius_M) return true;
  }
  return false;
}
