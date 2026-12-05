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
  captureProgress: z.number(),
  captureState: z.enum(['secure', 'capturing', 'contested']),
  upgradeInvestedC: z.number(),
  upgradeCostC: z.number().nullable(),
  turretsAlive: z.array(z.boolean()),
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
  wpIndex: z.number().int(),
  state: z.enum(['dormant', 'active', 'cleared']),
  respawnTimerS: z.number(),
  missionType: z.enum(['patrol', 'scramble', 'counter_attack', 'harvester', 'convoy', 'reinforce', 'assault', 'grand_armada']),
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
  bankedC: z.number(),
  unbankedR: z.number(),
  levels: z.object({
    pCap: z.number().int().min(1),
    repair: z.number().int().min(1),
    salvage: z.number().int().min(1),
    escorts: z.number().int().min(1),
  }),
  unlockedBlockIds: z.array(z.string()),
  reverseEng: z.array(z.tuple([z.string(), z.number()])),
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
  flagshipPos: z.object({ x_M: z.number(), y_M: z.number(), rotRad: z.number() }),
  escortBlueprints: z.array(ShipBlueprintSchema),
  progression: SavedProgressionStateSchema,
  logistics: SavedLogisticsStateSchema,
  strategy: SavedStrategyStateSchema,
  victory: SavedVictoryStateSchema,
  ports: z.array(SavedPortStateSchema),
  fleets: z.array(SavedFleetStateSchema),
  shoalReserves: z.array(z.tuple([z.string(), z.number()])),
});

export type SavedPortState = z.infer<typeof SavedPortStateSchema>;
export type SavedFleetState = z.infer<typeof SavedFleetStateSchema>;
export type CampaignSave = z.infer<typeof CampaignSaveSchema>;
