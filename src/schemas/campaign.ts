import { z } from 'zod';
import { ArsenalFactionIdSchema, type ArsenalFactionId } from './faction';
import { NamespacedIdSchema } from './identifiers';

export const GameModeSchema = z.enum(['arena', 'campaign', 'coop']);
export type GameMode = z.infer<typeof GameModeSchema>;

export const DifficultyModeSchema = z.enum(['casual', 'hardcore']);
export type DifficultyMode = z.infer<typeof DifficultyModeSchema>;

export const WorldSizePresetIdSchema = z.enum(['regional', 'theater', 'oceanic', 'massive', 'custom']);
export type WorldSizePresetId = z.infer<typeof WorldSizePresetIdSchema>;

export const StarterShipIdSchema = NamespacedIdSchema;
export type StarterShipId = z.infer<typeof StarterShipIdSchema>;

export const CampaignConfigSchema = z.object({
  seed: z.number().int().default(424242),
  playerFaction: ArsenalFactionIdSchema.default('nato'),
  worldSizePreset: WorldSizePresetIdSchema.default('theater'),
  worldSizeKm: z.number().min(3).max(24).default(8),
  islandScale: z.number().min(0).max(2.5).default(1.0),
  islandSizeScale: z.number().min(0.6).max(2.0).default(1.0),
  portScale: z.number().min(0.3).max(2.5).default(1.0),
  eliteFleetScale: z.number().min(0).max(2.5).default(1.0),
  resourceScale: z.number().min(0.4).max(2.0).default(1.0),
  difficulty: DifficultyModeSchema.default('casual'),
  starterShipId: StarterShipIdSchema.default('core:gunboat_striker'),
});
export type CampaignConfig = z.infer<typeof CampaignConfigSchema>;

export const DEFAULT_CAMPAIGN_CONFIG: CampaignConfig = CampaignConfigSchema.parse({});

export interface WorldSizePresetSpec {
  readonly id: Exclude<WorldSizePresetId, 'custom'>;
  readonly label: string;
  readonly worldSizeKm: number;
}

export const WORLD_SIZE_PRESETS: readonly WorldSizePresetSpec[] = [
  { id: 'regional', label: 'Regional (4 km)', worldSizeKm: 4 },
  { id: 'theater', label: 'Theater (8 km)', worldSizeKm: 8 },
  { id: 'oceanic', label: 'Oceanic (14 km)', worldSizeKm: 14 },
  { id: 'massive', label: 'Massive (20 km)', worldSizeKm: 20 },
];

export const PortTypeSchema = z.enum(['home', 'defense', 'trade', 'shipyard']);
export type PortType = z.infer<typeof PortTypeSchema>;

export const PortDistributionModeSchema = z.enum(['equal', 'priority']);
export type PortDistributionMode = z.infer<typeof PortDistributionModeSchema>;

export const DEFAULT_PORT_PRIORITY_ORDER: readonly PortType[] = ['shipyard', 'defense', 'trade', 'home'];

export interface PortUpgradePolicy {
  readonly distributionMode: PortDistributionMode;
  readonly priorityOrder: readonly PortType[];
}

export type PortFactionId = 'player' | 'neutral' | 'enemy';
export type PortCaptureState = 'secure' | 'capturing' | 'contested';
export type SalvageOrbKind = 'scrap' | 'shoal' | 'elite' | 'wreck';
export type AdmiraltyUpgradeId = 'pCap' | 'repair' | 'salvage' | 'escorts';

export interface CampaignIslandPlan {
  readonly x_M: number;
  readonly y_M: number;
  readonly radius_M: number;
}

export interface CampaignPortPlan {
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
}

export interface CampaignShoalPlan {
  readonly id: string;
  readonly x_M: number;
  readonly y_M: number;
  readonly tier: 1 | 2 | 3;
  readonly richness: number;
}

export interface CampaignWaypoint {
  readonly x_M: number;
  readonly y_M: number;
}

export interface CampaignFleetPlan {
  readonly id: string;
  readonly name: string;
  readonly faction: 'player' | 'enemy';
  readonly arsenalFaction?: ArsenalFactionId;
  readonly isElite: boolean;
  readonly tier: 1 | 2 | 3;
  readonly blueprintIds: readonly string[];
  readonly x_M: number;
  readonly y_M: number;
  readonly headingRad: number;
  readonly patrolWaypoints: readonly CampaignWaypoint[];
}

export interface CampaignWorldPlan {
  readonly config: CampaignConfig;
  readonly halfWidth_M: number;
  readonly halfHeight_M: number;
  readonly islands: readonly CampaignIslandPlan[];
  readonly ports: readonly CampaignPortPlan[];
  readonly shoals: readonly CampaignShoalPlan[];
  readonly fleets: readonly CampaignFleetPlan[];
  readonly spawnX_M: number;
  readonly spawnY_M: number;
  readonly spawnRotRad: number;
}
