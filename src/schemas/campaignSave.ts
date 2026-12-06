import { z } from 'zod';
import { ShipBlueprintSchema } from './blueprint';
import {
  CampaignConfigSchema,
  PortDistributionModeSchema,
  PortTypeSchema,
} from './campaign';
import { ArsenalFactionIdSchema } from './faction';

export const CAMPAIGN_SAVE_VERSION = 1 as const;

export const SavedPortStateSchema = z.object({
  id: z.string(),
  faction: z.enum(['player', 'neutral', 'enemy']),
  arsenalFaction: ArsenalFactionIdSchema,
  tier: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  radius_M: z.number().positive(),
  captureProgress: z.number().min(0).max(1),
  captureState: z.enum(['secure', 'capturing', 'contested']),
  upgradeInvestedC: z.number().min(0),
  upgradeCostC: z.number().min(0).nullable(),
  turretsAlive: z.array(z.boolean()),
  buildProgress: z.number().min(0).max(1).optional(),
  buildBlueprintId: z.string().nullable().optional(),
  buildingName: z.string().nullable().optional(),
  convoyBonusStacks: z.number().int().min(0).optional(),
  convoyBonusTimerS: z.number().min(0).optional(),
  turretHp: z.array(z.number().min(0)).optional(),
  turretRegenDelayS: z.array(z.number().min(0)).optional(),
});

export const SavedFleetStateSchema = z.object({
  id: z.string(),
  name: z.string(),
  faction: z.enum(['player', 'enemy']),
  arsenalFaction: ArsenalFactionIdSchema.optional(),
  isElite: z.boolean(),
  isGrandArmada: z.boolean().optional(),
  tier: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  waypoints: z.array(z.object({ x_M: z.number(), y_M: z.number() })),
  blueprintIds: z.array(z.string()),
  x_M: z.number(),
  y_M: z.number(),
  headingRad: z.number(),
  wpIndex: z.number().int().min(0),
  state: z.enum(['dormant', 'active', 'cleared']),
  respawnTimerS: z.number().min(0),
  missionType: z.enum(['patrol', 'scramble', 'counter_attack', 'harvester', 'convoy', 'reinforce', 'assault', 'grand_armada']),
  flagshipAlive: z.boolean().optional(),
  templateBlueprintIds: z.array(z.string()).optional(),
  targetPortId: z.string().optional(),
  targetX_M: z.number().optional(),
  targetY_M: z.number().optional(),
  homePortId: z.string().optional(),
  targetShoalId: z.string().optional(),
  harvesterPhase: z.enum(['to_shoal', 'harvesting', 'returning']).optional(),
  cargoR: z.number().optional(),
  cargoCapR: z.number().optional(),
  convoyManifestR: z.number().optional(),
});

export const SavedProgressionStateSchema = z.object({
  bankedC: z.number().min(0),
  unbankedR: z.number().min(0),
  levels: z.object({
    pCap: z.number().int().min(1),
    repair: z.number().int().min(1),
    salvage: z.number().int().min(1),
    escorts: z.number().int().min(1),
  }),
  unlockedBlockIds: z.array(z.string()),
  reverseEng: z.array(z.tuple([z.string(), z.number()])),
  capturedOncePortIds: z.array(z.string()).optional(),
  wreckBuoy: z.object({ x_M: z.number(), y_M: z.number(), valueR: z.number() }).nullable(),
});

export const SavedLogisticsStateSchema = z.object({
  playerTaxShare: z.number().min(0).max(0.9),
  distributionMode: PortDistributionModeSchema,
  priorityOrder: z.array(PortTypeSchema),
  alliedTreasuryC: z.number().min(0),
  enemyTreasuryC: z.number().min(0),
  nextFleetSeq: z.number().int().min(1),
});

export const SavedStrategyStateSchema = z.object({
  capturedPortCount: z.number().int().min(0),
  eliteKills: z.number().int().min(0),
  nextTaskForceSeq: z.number().int().min(1),
});

export const SavedVictoryStateSchema = z.object({
  phase: z.enum(['expanding', 'grand_armada', 'victory']),
  dismissed: z.boolean(),
  enemyShipsSunk: z.number().int().min(0),
  elitesSunk: z.number().int().min(0),
  armadas: z.array(z.object({
    fleetId: z.string(),
    name: z.string(),
    arsenalFaction: ArsenalFactionIdSchema,
    alive: z.boolean(),
  })),
});

export const CampaignSaveSchema = z.object({
  saveVersion: z.literal(CAMPAIGN_SAVE_VERSION),
  slotId: z.string().min(1).max(64),
  slotName: z.string().min(1).max(80),
  savedAtIso: z.string(),
  requiredModIds: z.array(z.string()).default([]),
  tick: z.number().int().min(0),
  simTimeS: z.number().min(0),
  prngState: z.number().int(),
  campaignConfig: CampaignConfigSchema,
  playerBlueprint: ShipBlueprintSchema,
  flagshipAlive: z.boolean().default(true),
  flagshipPos: z.object({ x_M: z.number(), y_M: z.number(), rotRad: z.number() }),
  lastDeathPos: z.object({ x_M: z.number(), y_M: z.number() }).optional(),
  flagshipSlotHp: z.array(z.number().min(0)).optional(),
  escortBlueprints: z.array(ShipBlueprintSchema),
  escortSlotHp: z.array(z.array(z.number().min(0))).optional(),
  progression: SavedProgressionStateSchema,
  logistics: SavedLogisticsStateSchema,
  strategy: SavedStrategyStateSchema,
  victory: SavedVictoryStateSchema,
  ecosystemFleetSeq: z.number().int().min(1).optional(),
  ports: z.array(SavedPortStateSchema),
  fleets: z.array(SavedFleetStateSchema),
  shoalReserves: z.array(z.tuple([z.string(), z.number()])),
  wreckBuoys: z.array(z.object({ x_M: z.number(), y_M: z.number(), valueR: z.number().positive() })).optional(),
});

export type SavedPortState = z.infer<typeof SavedPortStateSchema>;
export type SavedFleetState = z.infer<typeof SavedFleetStateSchema>;
export type CampaignSave = z.infer<typeof CampaignSaveSchema>;
