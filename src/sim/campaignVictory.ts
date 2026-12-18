import { getAvailableFactions, getFactionPack } from '../data/blocks';
import type { ArsenalFactionId } from '../schemas/faction';
import type { MutablePortRecord } from './arena';
import { lookupBlueprintById, type FleetRecord } from './campaignBubble';
import type { CampaignProgression } from './campaignProgression';
import type { Ship } from './ship';
import type { CampaignVictoryPhase, ReadonlyCampaignVictoryView, ReadonlyGrandArmadaEntry } from './worldTypes';

export const GRAND_ARMADA_PORT_THRESHOLD = 0.6;
const GRAND_ARMADA_BOUNTY_C = 500;

interface InternalArmadaEntry {
  readonly fleetId: string;
  readonly name: string;
  readonly arsenalFaction: ArsenalFactionId;
  alive: boolean;
}

export interface SerializedVictoryState {
  readonly phase: CampaignVictoryPhase;
  readonly dismissed: boolean;
  readonly enemyShipsSunk: number;
  readonly elitesSunk: number;
  readonly armadas: readonly {
    readonly fleetId: string;
    readonly name: string;
    readonly arsenalFaction: ArsenalFactionId;
    readonly alive: boolean;
  }[];
}

/**
 * Manages the Rival Grand Armada Finale (triggered at 60% Port Control) and Theater Victory state.
 */
export class CampaignVictoryTracker {
  private phase: CampaignVictoryPhase = 'expanding';
  private dismissed = false;
  private enemyShipsSunk = 0;
  private elitesSunk = 0;
  private armadas: InternalArmadaEntry[] = [];

  getPhase(): CampaignVictoryPhase { return this.phase; }
  dismissVictory(): void { this.dismissed = true; }

  onEnemyCoreKilled(
    ship: Ship,
    fleets: readonly FleetRecord[],
    progression: CampaignProgression,
    simTimeS: number,
  ): void {
    this.enemyShipsSunk += 1;
    if (ship.isElite) this.elitesSunk += 1;
    if (!ship.aiMem.isGrandArmada) return;

    for (let i = 0; i < fleets.length; i += 1) {
      const f = fleets[i];
      if (f === undefined || !f.isGrandArmada) continue;
      if (f.flagshipShipId === ship.id || f.activeShipIds.includes(ship.id)) {
        f.flagshipAlive = false;
        f.flagshipShipId = null;
        f.missionType = 'patrol';
        f.templateBlueprintIds = undefined;
        f.targetPortId = undefined;
        f.targetX_M = undefined;
        f.targetY_M = undefined;
        const entry = this.armadas.find((a) => a.fleetId === f.id);
        if (entry !== undefined) entry.alive = false;
        progression.awardCredits(GRAND_ARMADA_BOUNTY_C, 'GRAND FLAGSHIP SUNK', simTimeS);
        break;
      }
    }
    this.checkVictoryTransition(progression, simTimeS);
  }

  step(
    ports: readonly MutablePortRecord[],
    fleets: FleetRecord[],
    playerFaction: ArsenalFactionId,
    halfWidth_M: number,
    halfHeight_M: number,
    progression: CampaignProgression,
    simTimeS: number,
  ): void {
    let controlled = 0;
    for (let i = 0; i < ports.length; i += 1) {
      if (ports[i]?.faction === 'player') controlled += 1;
    }
    const total = Math.max(1, ports.length);

    const minPorts = Math.min(total, Math.max(Math.min(4, total), Math.ceil(total * GRAND_ARMADA_PORT_THRESHOLD)));
    if (this.phase === 'expanding' && controlled >= minPorts) {
      this.triggerGrandArmadas(ports, fleets, playerFaction, halfWidth_M, halfHeight_M, progression, simTimeS);
    }
    if (this.phase !== 'grand_armada') return;

    for (let i = 0; i < this.armadas.length; i += 1) {
      const entry = this.armadas[i];
      if (entry === undefined || !entry.alive) continue;
      const fleet = fleets.find((f) => f.id === entry.fleetId);
      if (fleet === undefined || fleet.state === 'cleared' || !fleet.flagshipAlive) {
        entry.alive = false;
        continue;
      }
      const target = this.pickTargetPort(ports, fleet.x_M, fleet.y_M, fleet.targetPortId);
      if (target !== undefined) {
        fleet.targetPortId = target.id;
        fleet.targetX_M = target.x_M;
        fleet.targetY_M = target.y_M;
      }
    }
    this.checkVictoryTransition(progression, simTimeS);
  }

  private pickTargetPort(ports: readonly MutablePortRecord[], fromX: number, fromY: number, currentId?: string): MutablePortRecord | undefined {
    if (currentId !== undefined) {
      const existing = ports.find((p) => p.id === currentId && p.faction === 'player');
      if (existing !== undefined && (!existing.isHomePort || !ports.some((p) => p.faction === 'player' && !p.isHomePort))) {
        return existing;
      }
    }
    let bestOutpost: MutablePortRecord | undefined;
    let bestDist = Infinity;
    for (const p of ports) {
      if (p.faction === 'player' && !p.isHomePort) {
        const d = Math.hypot(p.x_M - fromX, p.y_M - fromY);
        if (d < bestDist) { bestDist = d; bestOutpost = p; }
      }
    }
    return bestOutpost ?? ports.find((p) => p.isHomePort);
  }

  private triggerGrandArmadas(
    ports: readonly MutablePortRecord[],
    fleets: FleetRecord[],
    playerFaction: ArsenalFactionId,
    halfWidth_M: number,
    halfHeight_M: number,
    progression: CampaignProgression,
    simTimeS: number,
  ): void {
    const rivalSet = new Set<ArsenalFactionId>();
    for (const p of ports) if (p.faction === 'enemy' && p.arsenalFaction !== playerFaction) rivalSet.add(p.arsenalFaction);
    for (const f of fleets) {
      if (f.faction === 'enemy' && f.arsenalFaction !== undefined && f.arsenalFaction !== playerFaction) rivalSet.add(f.arsenalFaction);
    }
    if (rivalSet.size === 0) {
      for (const pack of getAvailableFactions()) {
        if (pack.meta.id !== playerFaction) rivalSet.add(pack.meta.id);
      }
    }
    const rivals = Array.from(rivalSet);
    if (rivals.length === 0) rivals.push(playerFaction);

    const edgeR = Math.min(halfWidth_M, halfHeight_M) * 0.85;
    this.armadas = [];
    for (let i = 0; i < rivals.length; i += 1) {
      const rFaction = rivals[i];
      if (rFaction === undefined) continue;
      const pack = getFactionPack(rFaction);
      const doc = pack.portDoctrine;
      const originPort = ports
        .filter((p) => p.faction === 'enemy' && p.arsenalFaction === rFaction)
        .sort((a, b) => b.tier - a.tier)[0];
      const ang = (i / rivals.length) * Math.PI * 2 + 0.4;
      const sx = originPort?.x_M ?? Math.round(Math.cos(ang) * edgeR);
      const sy = originPort?.y_M ?? Math.round(Math.sin(ang) * edgeR);
      const target = this.pickTargetPort(ports, sx, sy) ?? ports[0];
      const leadRoster = doc.eliteRosters[3][0] ?? [pack.starterShipIds[0] ?? 'core:corvette_mk1'];
      const escortId = doc.counterAttackRosters[2][0]?.[0];
      const bpIds = escortId !== undefined ? [...leadRoster, escortId] : [...leadRoster];
      const fleetId = `grand_armada_${rFaction}`;
      const fleetName = `${pack.meta.code} Grand Armada`;

      fleets.push({
        id: fleetId,
        name: fleetName,
        faction: 'enemy',
        arsenalFaction: rFaction,
        isElite: true,
        isGrandArmada: true,
        tier: 3,
        waypoints: [{ x_M: target?.x_M ?? 0, y_M: target?.y_M ?? 0 }],
        templateBlueprintIds: bpIds,
        blueprints: bpIds.map(lookupBlueprintById),
        activeShipIds: [],
        x_M: sx,
        y_M: sy,
        headingRad: Math.atan2((target?.y_M ?? 0) - sy, (target?.x_M ?? 0) - sx),
        wpIndex: 0,
        state: 'dormant',
        respawnTimerS: 0,
        missionType: 'grand_armada',
        targetPortId: target?.id,
        targetX_M: target?.x_M ?? 0,
        targetY_M: target?.y_M ?? 0,
        flagshipAlive: true,
        flagshipShipId: null,
      });
      this.armadas.push({ fleetId, name: fleetName, arsenalFaction: rFaction, alive: true });
    }
    this.phase = 'grand_armada';
    progression.pushToast(`GRAND ARMADA INBOUND: ${rivals.length} Rival Super-Flagships marching on Allied Harbors!`, 'warn', simTimeS);
  }

  private checkVictoryTransition(progression: CampaignProgression, simTimeS: number): void {
    if (this.phase === 'grand_armada' && this.armadas.length > 0 && this.armadas.every((a) => !a.alive)) {
      this.phase = 'victory';
      progression.pushToast('THEATER VICTORY: All Rival Grand Armadas Defeated!', 'gold', simTimeS);
    }
  }

  getView(portsControlled: number, totalPorts: number, fleets: readonly FleetRecord[]): ReadonlyCampaignVictoryView {
    const safeTotal = Math.max(1, totalPorts);
    const armadas: ReadonlyGrandArmadaEntry[] = this.armadas.map((a) => {
      const f = fleets.find((fl) => fl.id === a.fleetId);
      return {
        fleetId: a.fleetId,
        name: a.name,
        arsenalFaction: a.arsenalFaction,
        alive: a.alive,
        x_M: f?.x_M ?? 0,
        y_M: f?.y_M ?? 0,
      };
    });
    const needed = Math.max(0, Math.ceil(safeTotal * GRAND_ARMADA_PORT_THRESHOLD) - portsControlled);
    return {
      phase: this.phase,
      dismissed: this.dismissed,
      portControlRatio: portsControlled / safeTotal,
      triggerThreshold: GRAND_ARMADA_PORT_THRESHOLD,
      portsNeededForFinale: this.phase === 'expanding' ? needed : 0,
      armadas,
      enemyShipsSunk: this.enemyShipsSunk,
      elitesSunk: this.elitesSunk,
    };
  }

  exportState(): SerializedVictoryState {
    return {
      phase: this.phase,
      dismissed: this.dismissed,
      enemyShipsSunk: this.enemyShipsSunk,
      elitesSunk: this.elitesSunk,
      armadas: this.armadas.map((a) => ({ ...a })),
    };
  }

  importState(state: SerializedVictoryState): void {
    this.phase = state.phase;
    this.dismissed = state.dismissed;
    this.enemyShipsSunk = state.enemyShipsSunk;
    this.elitesSunk = state.elitesSunk;
    this.armadas = state.armadas.map((a) => ({ ...a }));
  }
}
