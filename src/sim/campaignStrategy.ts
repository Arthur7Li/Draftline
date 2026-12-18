import { getFactionPortDoctrine } from '../data/portSpecs';
import type { ArsenalFactionId } from '../schemas/faction';
import type { MutablePortRecord } from './arena';
import { lookupBlueprintById, type FleetRecord } from './campaignBubble';
import type { CampaignProgression } from './campaignProgression';
import type { SeededPrng } from './prng';
import type { Ship } from './ship';
import type { ReadonlyPortView, TheaterAlertLevel } from './worldTypes';

const SCRAMBLE_RADIUS_M = 650;
const ELITE_HUNT_RADIUS_M = 750;
const COUNTER_ATTACK_INTERVAL_S = 165;

function selectCounterAttackBlueprints(
  arsenalFaction: ArsenalFactionId, tier: 1 | 2 | 3, alert: TheaterAlertLevel, prng: SeededPrng,
) {
  const effectiveTier = Math.max(tier, alert) as 1 | 2 | 3;
  const rosters = getFactionPortDoctrine(arsenalFaction).counterAttackRosters[effectiveTier];
  const ids = rosters[Math.floor(prng.next() * rosters.length)] ?? rosters[0] ?? ['core:corvette_mk1'];
  return ids.map(lookupBlueprintById);
}

/**
 * Pure headless strategic director managing Theater Alert escalation, reactive Garrison Scramble
 * toward besieged ports, Flagship-led Counter-Attack Task Forces, and Elite sector hunts.
 */
export class CampaignStrategy {
  private capturedPortCount = 0;
  private eliteKills = 0;
  private scrambleTimerS = 1.5;
  private counterAttackTimerS = COUNTER_ATTACK_INTERVAL_S;
  private nextTaskForceSeq = 1;

  getTheaterAlert(): TheaterAlertLevel {
    if (this.capturedPortCount >= 4 || this.eliteKills >= 3) return 3;
    if (this.capturedPortCount >= 2 || this.eliteKills >= 2) return 2;
    if (this.capturedPortCount >= 1 || this.eliteKills >= 1) return 1;
    return 0;
  }

  exportState() {
    return { capturedPortCount: this.capturedPortCount, eliteKills: this.eliteKills, nextTaskForceSeq: this.nextTaskForceSeq };
  }

  importState(s: { readonly capturedPortCount: number; readonly eliteKills: number; readonly nextTaskForceSeq: number }): void {
    this.capturedPortCount = s.capturedPortCount; this.eliteKills = s.eliteKills; this.nextTaskForceSeq = s.nextTaskForceSeq;
  }

  onPortCaptured(
    capturedPort: MutablePortRecord,
    fleets: FleetRecord[],
    ports: readonly ReadonlyPortView[],
    prng: SeededPrng,
    progression: CampaignProgression,
    simTimeS: number,
  ): void {
    this.capturedPortCount += 1;
    for (let i = 0; i < fleets.length; i += 1) {
      const f = fleets[i];
      if (f !== undefined && f.targetPortId === capturedPort.id && f.missionType === 'scramble') {
        f.missionType = 'patrol';
        f.targetPortId = undefined;
        f.targetX_M = undefined;
        f.targetY_M = undefined;
      }
    }
    this.tryDispatchCounterAttack(fleets, ports, prng, progression, simTimeS, capturedPort);
  }

  onPortReclaimed(portId: string, fleets: FleetRecord[]): void {
    for (let i = 0; i < fleets.length; i += 1) {
      const f = fleets[i];
      if (f !== undefined && f.targetPortId === portId && f.missionType === 'counter_attack') {
        f.missionType = 'patrol';
        f.templateBlueprintIds = undefined;
        f.targetPortId = undefined;
        f.targetX_M = undefined;
        f.targetY_M = undefined;
      }
    }
  }

  onEnemyCoreKilled(ship: Ship, fleets: readonly FleetRecord[], progression: CampaignProgression, simTimeS: number): void {
    if (ship.isElite) this.eliteKills += 1;
    if (!ship.aiMem.isTaskForceFlagship || ship.aiMem.isGrandArmada) return;
    for (let i = 0; i < fleets.length; i += 1) {
      const f = fleets[i];
      if (f === undefined) continue;
      if (f.flagshipShipId === ship.id || (f.missionType === 'counter_attack' && f.activeShipIds.includes(ship.id))) {
        f.flagshipAlive = false;
        f.flagshipShipId = null;
        f.missionType = 'patrol';
        f.templateBlueprintIds = undefined;
        f.targetPortId = undefined;
        f.targetX_M = undefined;
        f.targetY_M = undefined;
        progression.pushToast('TASK FORCE FLAGSHIP SUNK — Outpost Safe!', 'gold', simTimeS);
        break;
      }
    }
  }

  tryDispatchCounterAttack(
    fleets: FleetRecord[],
    ports: readonly ReadonlyPortView[],
    prng: SeededPrng,
    progression: CampaignProgression,
    simTimeS: number,
    preferredTarget?: ReadonlyPortView,
  ): boolean {
    if (fleets.some((f) => f.missionType === 'counter_attack' && f.state !== 'cleared')) return false;
    let target = preferredTarget !== undefined && !preferredTarget.isHomePort && preferredTarget.faction === 'player'
      ? preferredTarget
      : undefined;
    if (target === undefined) {
      let bestFrontScore = Infinity;
      for (const ap of ports) {
        if (ap.faction !== 'player' || ap.isHomePort) continue;
        let minEnemyD = Infinity;
        for (const ep of ports) {
          if (ep.faction !== 'enemy') continue;
          minEnemyD = Math.min(minEnemyD, Math.hypot(ep.x_M - ap.x_M, ep.y_M - ap.y_M) * (ep.portType === 'shipyard' ? 0.65 : 1));
        }
        if (minEnemyD < bestFrontScore) { bestFrontScore = minEnemyD; target = ap; }
      }
    }
    if (target === undefined) return false;

    let origin: ReadonlyPortView | null = null;
    let bestScore = Infinity;
    for (let i = 0; i < ports.length; i += 1) {
      const p = ports[i];
      if (p === undefined || p.faction !== 'enemy') continue;
      const dist = Math.hypot(p.x_M - target.x_M, p.y_M - target.y_M);
      const score = p.portType === 'shipyard' ? dist * 0.45 : dist;
      if (score < bestScore) { bestScore = score; origin = p; }
    }
    if (origin === null) return false;

    const bps = selectCounterAttackBlueprints(origin.arsenalFaction, origin.tier, this.getTheaterAlert(), prng);
    const id = `counter_attack_${this.nextTaskForceSeq}`;
    this.nextTaskForceSeq += 1;
    fleets.push({
      id,
      name: `${origin.name} Strike Force`,
      faction: 'enemy',
      arsenalFaction: origin.arsenalFaction,
      isElite: false,
      tier: origin.tier,
      waypoints: [{ x_M: target.x_M, y_M: target.y_M }],
      templateBlueprintIds: bps.map((b) => b.id),
      blueprints: bps,
      activeShipIds: [],
      x_M: origin.x_M,
      y_M: origin.y_M,
      headingRad: Math.atan2(target.y_M - origin.y_M, target.x_M - origin.x_M),
      wpIndex: 0,
      state: 'dormant',
      respawnTimerS: 0,
      missionType: 'counter_attack',
      targetPortId: target.id,
      targetX_M: target.x_M,
      targetY_M: target.y_M,
      flagshipAlive: true,
      flagshipShipId: null,
    });
    this.counterAttackTimerS = COUNTER_ATTACK_INTERVAL_S;
    progression.pushToast(`ALERT: Counter-Attack from ${origin.name} -> ${target.name}!`, 'warn', simTimeS);
    return true;
  }

  step(
    dt: number,
    fleets: FleetRecord[],
    ports: readonly ReadonlyPortView[],
    flagshipPos: { readonly x: number; readonly y: number } | null,
    pCap: number,
    prng: SeededPrng,
    progression: CampaignProgression,
    simTimeS: number,
    focusPoints?: readonly { readonly x_M: number; readonly y_M: number }[],
  ): void {
    this.scrambleTimerS -= dt;
    if (this.scrambleTimerS <= 0) {
      this.scrambleTimerS = 2.0;
      this.updateGarrisonScrambles(fleets, ports);
      this.updateEliteSectorHunt(fleets, flagshipPos, pCap, focusPoints);
    }

    if (this.getTheaterAlert() >= 1) {
      this.counterAttackTimerS -= dt;
      if (this.counterAttackTimerS <= 0) {
        this.counterAttackTimerS = COUNTER_ATTACK_INTERVAL_S;
        this.tryDispatchCounterAttack(fleets, ports, prng, progression, simTimeS);
      }
    }
  }

  private updateGarrisonScrambles(fleets: FleetRecord[], ports: readonly ReadonlyPortView[]): void {
    for (let i = 0; i < fleets.length; i += 1) {
      const f = fleets[i];
      if (f === undefined || f.missionType !== 'scramble') continue;
      const tp = ports.find((p) => p.id === f.targetPortId);
      if (tp === undefined || tp.faction === 'player' || tp.captureState === 'secure') {
        f.missionType = 'patrol';
        f.targetPortId = undefined;
        f.targetX_M = undefined;
        f.targetY_M = undefined;
      }
    }

    for (let pIdx = 0; pIdx < ports.length; pIdx += 1) {
      const port = ports[pIdx];
      if (port === undefined || port.faction === 'player' || port.captureState === 'secure') continue;
      for (let i = 0; i < fleets.length; i += 1) {
        const f = fleets[i];
        if (f === undefined || f.faction !== 'enemy' || f.isElite || f.missionType !== 'patrol' || f.state === 'cleared') continue;
        if (Math.hypot(f.x_M - port.x_M, f.y_M - port.y_M) <= SCRAMBLE_RADIUS_M) {
          f.missionType = 'scramble';
          f.targetPortId = port.id;
          f.targetX_M = port.x_M;
          f.targetY_M = port.y_M;
        }
      }
    }
  }

  private updateEliteSectorHunt(
    fleets: FleetRecord[],
    flagshipPos: { readonly x: number; readonly y: number } | null,
    pCap: number,
    focusPoints?: readonly { readonly x_M: number; readonly y_M: number }[],
  ): void {
    const hasMulti = focusPoints !== undefined && focusPoints.length > 0;
    if ((!hasMulti && flagshipPos === null) || (this.getTheaterAlert() < 2 && pCap < 650)) return;
    for (let i = 0; i < fleets.length; i += 1) {
      const f = fleets[i];
      if (f === undefined || !f.isElite || f.isGrandArmada || f.state !== 'dormant') continue;
      let tx = flagshipPos?.x ?? 0; let ty = flagshipPos?.y ?? 0; let dist = flagshipPos !== null ? Math.hypot(f.x_M - tx, f.y_M - ty) : Infinity;
      if (hasMulti) {
        dist = Infinity;
        for (const fp of focusPoints) {
          const d = Math.hypot(f.x_M - fp.x_M, f.y_M - fp.y_M);
          if (d < dist) { dist = d; tx = fp.x_M; ty = fp.y_M; }
        }
      }
      if (dist <= ELITE_HUNT_RADIUS_M && dist > 260) {
        f.targetX_M = tx;
        f.targetY_M = ty;
      } else if (f.targetX_M !== undefined) {
        f.targetX_M = undefined;
        f.targetY_M = undefined;
      }
    }
  }
}
