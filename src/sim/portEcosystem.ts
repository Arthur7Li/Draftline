import { getFactionPortDoctrine, getPortTypeSpec } from '../data/portSpecs';
import type { CampaignWaypoint } from '../schemas/campaign';
import type { MutablePortRecord } from './arena';
import { computeBlueprintPoints } from './blueprintStats';
import { lookupBlueprintById, type FleetRecord } from './campaignBubble';
import type { SeededPrng } from './prng';
import type { ReadonlySkirmishBlipView } from './worldTypes';

interface MutableSkirmishBlip {
  readonly id: number;
  readonly x_M: number;
  readonly y_M: number;
  ageS: number;
  readonly durationS: number;
  readonly winnerFaction: 'player' | 'enemy' | null;
}

const OFFSCREEN_BUBBLE_SAFE_M = 480;
const SKIRMISH_ENGAGE_RADIUS_M = 95;
const DEFENSE_PORT_ENGAGE_M = 110;

/**
 * Manages autonomous Allied & Enemy Shipyard fleet construction and deterministic
 * off-screen skirmish auto-resolution so the wider 3-24 km theater stays alive.
 */
export class PortEcosystem {
  private readonly skirmishBlips: MutableSkirmishBlip[] = [];
  private nextBlipId = 1;
  private nextFleetSeq = 1;
  private skirmishTimerS = 2.0;

  getNextFleetSeq(): number { return this.nextFleetSeq; }
  setNextFleetSeq(seq: number): void { this.nextFleetSeq = Math.max(1, seq); }

  step(
    dt: number,
    ports: MutablePortRecord[],
    fleets: FleetRecord[],
    focusX_M: number,
    focusY_M: number,
    prng: SeededPrng,
    focusPoints?: readonly { readonly x_M: number; readonly y_M: number }[],
  ): void {
    this.stepShipyards(dt, ports, fleets, prng);
    for (let i = 0; i < fleets.length; i += 1) {
      const f = fleets[i];
      if (f === undefined || (f.missionType !== 'assault' && f.missionType !== 'reinforce')) continue;
      const target = ports.find((p) => p.id === f.targetPortId);
      const done = target === undefined || (f.missionType === 'assault' ? target.faction === f.faction : target.faction !== f.faction || target.captureState !== 'contested');
      if (done) { f.missionType = 'patrol'; f.targetPortId = undefined; f.targetX_M = undefined; f.targetY_M = undefined; }
    }

    for (let i = this.skirmishBlips.length - 1; i >= 0; i -= 1) {
      const b = this.skirmishBlips[i];
      if (b === undefined) continue;
      b.ageS += dt;
      if (b.ageS >= b.durationS) this.skirmishBlips.splice(i, 1);
    }

    this.skirmishTimerS -= dt;
    if (this.skirmishTimerS <= 0) {
      this.skirmishTimerS = 2.0;
      this.stepOffscreenSkirmishes(ports, fleets, focusX_M, focusY_M, prng, focusPoints);
    }
  }

  fillSkirmishBlips(out: ReadonlySkirmishBlipView[]): void {
    out.length = 0;
    for (let i = 0; i < this.skirmishBlips.length; i += 1) {
      const b = this.skirmishBlips[i];
      if (b !== undefined) out.push(b);
    }
  }

  private stepShipyards(dt: number, ports: readonly MutablePortRecord[], fleets: FleetRecord[], prng: SeededPrng): void {
    const fleetCap = Math.min(16, 6 + Math.round(ports.length * 0.55));
    let playerCombat = 0;
    let enemyCombat = 0;
    for (let i = 0; i < fleets.length; i += 1) {
      const f = fleets[i];
      if (f === undefined || f.state === 'cleared' || f.missionType === 'harvester' || f.missionType === 'convoy') continue;
      if (f.faction === 'player') playerCombat += 1;
      else enemyCombat += 1;
    }

    for (let i = 0; i < ports.length; i += 1) {
      const port = ports[i];
      if (port === undefined || port.faction === 'neutral') continue;
      if (port.portType !== 'shipyard' && port.portType !== 'home') continue;

      const spec = getPortTypeSpec(port.portType);
      const interval = spec.buildIntervalByTierS[port.tier];
      if (interval <= 0) continue;
      const doc = getFactionPortDoctrine(port.arsenalFaction);

      if (port.buildBlueprintId === null) {
        const rosters = doc.shipyardRosters[port.tier];
        const chosenIds = rosters[Math.floor(prng.next() * rosters.length)] ?? ['core:gunboat_striker'];
        const leadBp = lookupBlueprintById(chosenIds[0] ?? 'core:gunboat_striker');
        port.buildBlueprintId = chosenIds.join(',');
        port.buildingName = chosenIds.length > 1 ? `${leadBp.name} Wing` : leadBp.name;
      }

      const activeCount = port.faction === 'player' ? playerCombat : enemyCombat;
      if (port.buildProgress < 1.0) {
        port.buildProgress = Math.min(1.0, port.buildProgress + (dt * doc.buildSpeedMult) / interval);
      }
      if (port.buildProgress < 1.0 || activeCount >= fleetCap) continue;

      const bpIds = port.buildBlueprintId.split(',').filter((id) => id.length > 0);
      if (bpIds.length === 0) { port.buildProgress = 0; port.buildBlueprintId = null; port.buildingName = null; continue; }
      const bps = bpIds.map(lookupBlueprintById);
      const contestedAlly = ports.find((other) => other.faction === port.faction && other.captureState === 'contested');
      const enemyTarget = port.portType === 'shipyard' && activeCount >= 3
        ? findNearestAssaultTarget(port, ports)
        : undefined;

      const missionType = contestedAlly !== undefined ? 'reinforce' : enemyTarget !== undefined ? 'assault' : 'patrol';
      const targetPort = contestedAlly ?? enemyTarget;
      const orbitR = port.radius_M + 68;
      const wp: CampaignWaypoint[] = [0, 1, 2, 3].map((k) => {
        const a = k * Math.PI * 0.5;
        return { x_M: Math.round(port.x_M + Math.cos(a) * orbitR), y_M: Math.round(port.y_M + Math.sin(a) * orbitR) };
      });
      const angle = targetPort !== undefined
        ? Math.atan2(targetPort.y_M - port.y_M, targetPort.x_M - port.x_M)
        : prng.nextRange(0, Math.PI * 2);

      fleets.push({
        id: `yard_${port.faction}_${this.nextFleetSeq++}`,
        name: `${port.name} Flotilla`,
        faction: port.faction,
        arsenalFaction: port.arsenalFaction,
        isElite: false,
        tier: port.tier,
        waypoints: wp,
        templateBlueprintIds: bpIds,
        blueprints: bps,
        activeShipIds: [],
        x_M: port.x_M + Math.cos(angle) * 32,
        y_M: port.y_M + Math.sin(angle) * 32,
        headingRad: angle,
        wpIndex: 1,
        state: 'dormant',
        respawnTimerS: 0,
        missionType,
        targetPortId: targetPort?.id,
        targetX_M: targetPort?.x_M,
        targetY_M: targetPort?.y_M,
        flagshipAlive: false,
        flagshipShipId: null,
      });

      if (port.faction === 'player') playerCombat += 1;
      else enemyCombat += 1;
      port.buildProgress = 0;
      port.buildBlueprintId = null;
      port.buildingName = null;
    }
  }

  private stepOffscreenSkirmishes(
    ports: readonly MutablePortRecord[],
    fleets: readonly FleetRecord[],
    focusX_M: number,
    focusY_M: number,
    prng: SeededPrng,
    focusPoints?: readonly { readonly x_M: number; readonly y_M: number }[],
  ): void {
    const isNearAnyFocus = (x: number, y: number): boolean => {
      if (focusPoints !== undefined && focusPoints.length > 0) {
        return focusPoints.some((fp) => Math.hypot(x - fp.x_M, y - fp.y_M) < OFFSCREEN_BUBBLE_SAFE_M);
      }
      return Math.hypot(x - focusX_M, y - focusY_M) < OFFSCREEN_BUBBLE_SAFE_M;
    };
    for (let i = 0; i < fleets.length; i += 1) {
      const a = fleets[i];
      if (a === undefined || a.state !== 'dormant' || a.faction !== 'player') continue;
      if (isNearAnyFocus(a.x_M, a.y_M)) continue;

      for (let j = 0; j < fleets.length; j += 1) {
        const b = fleets[j];
        if (b === undefined || b.state !== 'dormant' || b.faction !== 'enemy') continue;
        if (isNearAnyFocus(b.x_M, b.y_M)) continue;
        if (Math.hypot(a.x_M - b.x_M, a.y_M - b.y_M) > SKIRMISH_ENGAGE_RADIUS_M) continue;

        const powA = computeFleetPower(a, ports);
        const powB = computeFleetPower(b, ports);
        const winProbA = powA / Math.max(1, powA + powB);
        const aWinsExchange = prng.next() < winProbA;
        const loser = aWinsExchange ? b : a;
        const floor = loser.isGrandArmada || loser.isSuperFlagship ? 1 : 0;
        if (loser.blueprints.length > floor) loser.blueprints.pop();
        if (loser.blueprints.length === 0) {
          loser.state = 'cleared';
          loser.respawnTimerS = 0;
        }
        this.pushBlip((a.x_M + b.x_M) * 0.5, (a.y_M + b.y_M) * 0.5, aWinsExchange ? 'player' : 'enemy');
        break;
      }
    }

    // Off-screen Defense/Home Ports bombard invading hostile fleets
    for (let pIdx = 0; pIdx < ports.length; pIdx += 1) {
      const port = ports[pIdx];
      if (port === undefined || port.faction === 'neutral' || (port.portType !== 'defense' && port.portType !== 'home')) continue;
      if (!port.turrets.some((t) => t.alive)) continue;
      if (isNearAnyFocus(port.x_M, port.y_M)) continue;
      for (let i = 0; i < fleets.length; i += 1) {
        const f = fleets[i];
        if (f === undefined || f.state !== 'dormant' || f.faction === port.faction) continue;
        if (Math.hypot(f.x_M - port.x_M, f.y_M - port.y_M) > DEFENSE_PORT_ENGAGE_M) continue;
        const floor = f.isGrandArmada || f.isSuperFlagship ? 1 : 0;
        if (prng.next() < 0.45 && f.blueprints.length > floor) f.blueprints.pop();
        if (f.blueprints.length === 0) { f.state = 'cleared'; f.respawnTimerS = 0; }
        this.pushBlip(port.x_M, port.y_M, port.faction);
      }
    }
  }

  private pushBlip(x_M: number, y_M: number, winnerFaction: 'player' | 'enemy' | null): void {
    this.skirmishBlips.push({
      id: this.nextBlipId++, x_M, y_M, ageS: 0, durationS: 4.0, winnerFaction,
    });
    if (this.skirmishBlips.length > 24) this.skirmishBlips.shift();
  }
}

function findNearestAssaultTarget(origin: MutablePortRecord, ports: readonly MutablePortRecord[]) {
  let best: MutablePortRecord | undefined;
  let bestDist = 2200;
  for (let i = 0; i < ports.length; i += 1) {
    const p = ports[i];
    if (p === undefined || p.faction === origin.faction || p.isHomePort) continue;
    const d = Math.hypot(p.x_M - origin.x_M, p.y_M - origin.y_M);
    if (d < bestDist) { bestDist = d; best = p; }
  }
  return best;
}

function computeFleetPower(f: FleetRecord, ports: readonly MutablePortRecord[]): number {
  let pts = 0;
  for (let i = 0; i < f.blueprints.length; i += 1) {
    const bp = f.blueprints[i];
    if (bp !== undefined) pts += computeBlueprintPoints(bp);
  }
  let mult = f.isElite ? 1.35 : 1.0;
  for (let i = 0; i < ports.length; i += 1) {
    const p = ports[i];
    if (p !== undefined && p.faction === f.faction && Math.hypot(p.x_M - f.x_M, p.y_M - f.y_M) <= 140) {
      mult = Math.max(mult, getPortTypeSpec(p.portType).offscreenDefenseMult);
    }
  }
  return Math.max(20, pts * mult);
}
