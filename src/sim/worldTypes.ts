import type { ArenaScenarioId } from '../data/arenaScenarios';
import type { CampaignSave } from '../schemas/campaignSave';
import type {
  AdmiraltyUpgradeId,
  CampaignConfig,
  DifficultyMode,
  GameMode,
  PortCaptureState,
  PortDistributionMode,
  PortFactionId,
  PortType,
  SalvageOrbKind,
} from '../schemas/campaign';
import type { ArsenalFactionId } from '../schemas/faction';
import type { ReadonlyDecoyCloudView } from './countermeasures';
import type { DebrisChunk, ReadonlyDebrisView } from './debris';
import type { ReadonlyImpactBurstView, ReadonlyProjectileView } from './projectiles';
import type { ReadonlyVisualEventRing, VisualEventRing } from './visualEvents';
import type { FactionId, ReadonlyShipView } from './shipTypes';

export interface WorldOptions {
  readonly seed?: number;
  readonly sandbox?: boolean;
  readonly mode?: GameMode;
  readonly difficulty?: DifficultyMode;
  /** Default false (same-faction pass-through). Set true for Hardcore/Realistic Mode. */
  readonly friendlyFire?: boolean;
  readonly campaign?: CampaignConfig;
  readonly campaignSave?: CampaignSave;
  readonly arenaScenario?: ArenaScenarioId;
}

export interface ReadonlyPortTurretView {
  readonly slotIndex: number;
  readonly localX_M: number;
  readonly localY_M: number;
  readonly blockId: string;
  readonly aimRad: number;
  readonly hp: number;
  readonly maxHp: number;
  readonly alive: boolean;
  readonly pointDefense: boolean;
}

export interface ReadonlyPortView {
  readonly id: string;
  readonly name: string;
  readonly x_M: number;
  readonly y_M: number;
  readonly radius_M: number;
  readonly faction: PortFactionId;
  readonly portType: PortType;
  readonly arsenalFaction: ArsenalFactionId;
  readonly tier: 1 | 2 | 3;
  readonly isHomePort: boolean;
  readonly captureProgress: number;
  readonly captureState: PortCaptureState;
  readonly turrets: readonly ReadonlyPortTurretView[];
  readonly buildProgress: number;
  readonly buildingName: string | null;
  readonly upgradeInvestedC: number;
  readonly upgradeCostC: number | null;
  readonly convoyBonusStacks: number;
}

export interface ReadonlyShoalView {
  readonly id: string;
  readonly x_M: number;
  readonly y_M: number;
  readonly tier: 1 | 2 | 3;
  readonly richness: number;
  readonly activeOrbs: number;
}

export interface ReadonlySalvageOrbView {
  readonly id: number;
  readonly x_M: number;
  readonly y_M: number;
  readonly vx_MS: number;
  readonly vy_MS: number;
  readonly valueR: number;
  readonly kind: SalvageOrbKind;
  readonly attractedToShipId: number | null;
}

export type FleetMissionType =
  | 'patrol'
  | 'scramble'
  | 'counter_attack'
  | 'grand_armada'
  | 'harvester'
  | 'convoy'
  | 'reinforce'
  | 'assault';
export type TheaterAlertLevel = 0 | 1 | 2 | 3;
export type CampaignVictoryPhase = 'expanding' | 'grand_armada' | 'victory';

export interface ReadonlyGrandArmadaEntry {
  readonly fleetId: string;
  readonly name: string;
  readonly arsenalFaction: ArsenalFactionId;
  readonly alive: boolean;
  readonly x_M: number;
  readonly y_M: number;
}

export interface ReadonlyCampaignVictoryView {
  readonly phase: CampaignVictoryPhase;
  readonly dismissed: boolean;
  readonly portControlRatio: number;
  readonly triggerThreshold: number;
  readonly portsNeededForFinale: number;
  readonly armadas: readonly ReadonlyGrandArmadaEntry[];
  readonly enemyShipsSunk: number;
  readonly elitesSunk: number;
}

export interface ReadonlySkirmishBlipView {
  readonly id: number;
  readonly x_M: number;
  readonly y_M: number;
  readonly ageS: number;
  readonly durationS: number;
  readonly winnerFaction: 'player' | 'enemy' | null;
}

export interface ReadonlyPortNetworkView {
  readonly playerTaxShare: number;
  readonly distributionMode: PortDistributionMode;
  readonly priorityOrder: readonly PortType[];
  readonly alliedTreasuryC: number;
  readonly playerTradeRateCPerMin: number;
  readonly treasuryRateCPerMin: number;
}

export interface ReadonlyFleetBlipView {
  readonly id: string;
  readonly name: string;
  readonly faction: 'player' | 'enemy';
  readonly isElite: boolean;
  readonly missionType: FleetMissionType;
  readonly tier: 1 | 2 | 3;
  readonly x_M: number;
  readonly y_M: number;
  readonly targetX_M: number | null;
  readonly targetY_M: number | null;
  readonly active: boolean;
  readonly isGrandArmada?: boolean;
  readonly shipCount: number;
}

export interface ReadonlyObstacleView {
  readonly id: number;
  readonly x_M: number;
  readonly y_M: number;
  readonly radius_M: number;
}

export interface ReadonlyArenaBounds {
  readonly halfWidth_M: number;
  readonly halfHeight_M: number;
  readonly wallThickness_M: number;
}

export interface ColliderSlotRef {
  readonly shipId: number;
  readonly faction: FactionId;
  readonly slotIndex: number;
}

export interface ReadonlyAdmiraltyUpgradeView {
  readonly id: AdmiraltyUpgradeId;
  readonly label: string;
  readonly level: number;
  readonly maxLevel: number;
  readonly summary: string;
  readonly nextCostC: number | null;
}

export interface ReadonlyCampaignToast {
  readonly id: number;
  readonly text: string;
  readonly tone: 'info' | 'good' | 'warn' | 'gold';
  readonly simTimeS: number;
}

export interface ReadonlyBankingBeamView {
  readonly fromX_M: number;
  readonly fromY_M: number;
  readonly toX_M: number;
  readonly toY_M: number;
}

export interface ReadonlyActiveCaptureView {
  readonly portId: string;
  readonly name: string;
  readonly portType: PortType;
  readonly tier: 1 | 2 | 3;
  readonly progress: number;
  readonly state: PortCaptureState;
}

export interface ReadonlyCampaignProgressionView {
  readonly playerFaction: ArsenalFactionId;
  readonly bankedC: number;
  readonly unbankedR: number;
  readonly cargoCapR: number;
  readonly pCap: number;
  readonly rankTitle: string;
  readonly magnetRadius_M: number;
  readonly salvageYieldMult: number;
  readonly repairRateMult: number;
  readonly portLogisticsBonus: number;
  readonly maxEscorts: number;
  readonly activeEscorts: number;
  readonly portsControlled: number;
  readonly totalPorts: number;
  readonly theaterAlert: TheaterAlertLevel;
  readonly portNetwork: ReadonlyPortNetworkView;
  readonly unlockedBlockIds: ReadonlySet<string>;
  readonly reverseEngProgress: ReadonlyMap<string, number>;
  readonly upgrades: readonly ReadonlyAdmiraltyUpgradeView[];
  readonly wreckBuoy: { readonly x_M: number; readonly y_M: number; readonly valueR: number } | null;
  readonly bankingBeam: ReadonlyBankingBeamView | null;
  readonly victory: ReadonlyCampaignVictoryView;
  readonly toasts: readonly ReadonlyCampaignToast[];
}

export interface ReadonlyWorldState {
  readonly tick: number;
  readonly simTimeS: number;
  readonly seed: number;
  readonly mode: GameMode;
  readonly difficulty: DifficultyMode;
  readonly friendlyFire: boolean;
  readonly terrainRevision: number;
  readonly portRevision: number;
  readonly paused: boolean;
  readonly bodyCount: number;
  readonly colliderCount: number;
  readonly arenaBounds: ReadonlyArenaBounds | null;
  readonly flagship: ReadonlyShipView | null;
  readonly dockedPortName: string | null;
  readonly activeCapturePort: ReadonlyActiveCaptureView | null;
  readonly progression: ReadonlyCampaignProgressionView | null;
  readonly ships: readonly ReadonlyShipView[];
  readonly debris: readonly ReadonlyDebrisView[];
  readonly obstacles: readonly ReadonlyObstacleView[];
  readonly ports: readonly ReadonlyPortView[];
  readonly shoals: readonly ReadonlyShoalView[];
  readonly salvageOrbs: readonly ReadonlySalvageOrbView[];
  readonly fleetBlips: readonly ReadonlyFleetBlipView[];
  readonly skirmishBlips: readonly ReadonlySkirmishBlipView[];
  readonly projectiles: readonly ReadonlyProjectileView[];
  readonly decoyClouds: readonly ReadonlyDecoyCloudView[];
  readonly impactBursts: readonly ReadonlyImpactBurstView[];
  readonly visualEvents: ReadonlyVisualEventRing;
}

export interface MutableWorldState {
  tick: number;
  simTimeS: number;
  seed: number;
  mode: GameMode;
  difficulty: DifficultyMode;
  friendlyFire: boolean;
  terrainRevision: number;
  portRevision: number;
  paused: boolean;
  bodyCount: number;
  colliderCount: number;
  arenaBounds: ReadonlyArenaBounds | null;
  flagship: ReadonlyShipView | null;
  dockedPortName: string | null;
  activeCapturePort: ReadonlyActiveCaptureView | null;
  progression: ReadonlyCampaignProgressionView | null;
  ships: ReadonlyShipView[];
  debris: ReadonlyDebrisView[];
  obstacles: ReadonlyObstacleView[];
  ports: ReadonlyPortView[];
  shoals: ReadonlyShoalView[];
  salvageOrbs: ReadonlySalvageOrbView[];
  fleetBlips: ReadonlyFleetBlipView[];
  skirmishBlips: ReadonlySkirmishBlipView[];
  projectiles: ReadonlyProjectileView[];
  decoyClouds: ReadonlyDecoyCloudView[];
  impactBursts: ReadonlyImpactBurstView[];
  visualEvents: VisualEventRing;
}

export type DebrisSlice = DebrisChunk;
