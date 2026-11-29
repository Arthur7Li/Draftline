import { z } from 'zod';

export const GameModeSchema = z.enum(['arena', 'campaign']);
export type GameMode = z.infer<typeof GameModeSchema>;

export const DifficultyModeSchema = z.enum(['casual', 'hardcore']);
export type DifficultyMode = z.infer<typeof DifficultyModeSchema>;

export const WorldSizeIdSchema = z.enum(['compact', 'standard', 'vast']);
export type WorldSizeId = z.infer<typeof WorldSizeIdSchema>;

export const DensityLevelSchema = z.enum(['low', 'medium', 'high']);
export type DensityLevel = z.infer<typeof DensityLevelSchema>;

export const StarterShipIdSchema = z.enum(['core:gunboat_striker', 'core:starter_keel']);
export type StarterShipId = z.infer<typeof StarterShipIdSchema>;

export const CampaignConfigSchema = z.object({
  seed: z.number().int().default(424242),
  worldSize: WorldSizeIdSchema.default('standard'),
  islandDensity: DensityLevelSchema.default('medium'),
  portDensity: DensityLevelSchema.default('medium'),
  eliteFleetDensity: DensityLevelSchema.default('medium'),
  difficulty: DifficultyModeSchema.default('casual'),
  starterShipId: StarterShipIdSchema.default('core:gunboat_striker'),
});
export type CampaignConfig = z.infer<typeof CampaignConfigSchema>;

export const DEFAULT_CAMPAIGN_CONFIG: CampaignConfig = CampaignConfigSchema.parse({});

export interface WorldSizeSpec {
  readonly id: WorldSizeId;
  readonly label: string;
  readonly halfExtent_M: number;
  readonly basePorts: number;
  readonly baseIslandChains: number;
  readonly baseEliteFleets: number;
}

export const WORLD_SIZE_SPECS: Readonly<Record<WorldSizeId, WorldSizeSpec>> = {
  compact: {
    id: 'compact',
    label: 'Compact (1.6 km)',
    halfExtent_M: 800,
    basePorts: 5,
    baseIslandChains: 14,
    baseEliteFleets: 3,
  },
  standard: {
    id: 'standard',
    label: 'Standard (2.8 km)',
    halfExtent_M: 1400,
    basePorts: 9,
    baseIslandChains: 26,
    baseEliteFleets: 5,
  },
  vast: {
    id: 'vast',
    label: 'Vast (4.2 km)',
    halfExtent_M: 2100,
    basePorts: 14,
    baseIslandChains: 42,
    baseEliteFleets: 8,
  },
};

export const DENSITY_MULTIPLIER: Readonly<Record<DensityLevel, number>> = {
  low: 0.55,
  medium: 1.0,
  high: 1.55,
};

export type PortFactionId = 'player' | 'neutral' | 'enemy';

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
  readonly tier: 1 | 2 | 3;
  readonly isHomePort: boolean;
}

export interface CampaignWaypoint {
  readonly x_M: number;
  readonly y_M: number;
}

export interface CampaignFleetPlan {
  readonly id: string;
  readonly name: string;
  readonly faction: 'player' | 'enemy';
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
  readonly fleets: readonly CampaignFleetPlan[];
  readonly spawnX_M: number;
  readonly spawnY_M: number;
  readonly spawnRotRad: number;
}
