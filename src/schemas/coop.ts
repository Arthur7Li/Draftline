import { z } from 'zod';
import { ShipBlueprintSchema } from './blueprint';
import { DifficultyModeSchema } from './campaign';
import {
  SavedFleetStateSchema,
  SavedLogisticsStateSchema,
  SavedPortStateSchema,
  SavedProgressionStateSchema,
  SavedStrategyStateSchema,
} from './campaignSave';
import { ModPackSchema } from './mod';

export const COOP_REALM_SAVE_VERSION = 1 as const;
export const COOP_CHUNK_SIZE_M = 2000;
export const COOP_REPAIR_AURA_RADIUS_M = 50;

export interface SquadronColorOption {
  readonly id: string;
  readonly label: string;
  readonly hex: number;
}

export const SQUADRON_COLORS: readonly SquadronColorOption[] = [
  { id: 'cyan', label: 'Cyan', hex: 0x38bdf8 },
  { id: 'emerald', label: 'Emerald', hex: 0x34d399 },
  { id: 'amber', label: 'Amber', hex: 0xfbbf24 },
  { id: 'violet', label: 'Violet', hex: 0xc084fc },
  { id: 'coral', label: 'Coral', hex: 0xfb7185 },
  { id: 'orange', label: 'Orange', hex: 0xf97316 },
];

export const CoopPlayerIdentitySchema = z.object({
  playerToken: z.string().trim().min(8).max(64),
  callsign: z.string().trim().min(1).max(16),
  colorHex: z.number().int().nonnegative().max(0xffffff),
  passcode: z.string().max(64).optional(),
});
export type CoopPlayerIdentity = z.infer<typeof CoopPlayerIdentitySchema>;

export const CoopPingKindSchema = z.enum(['attack', 'defend', 'rally']);
export type CoopPingKind = z.infer<typeof CoopPingKindSchema>;

export const CoopTacticalPingSchema = z.object({
  id: z.number().int().positive(),
  playerId: z.string().min(1),
  callsign: z.string().min(1),
  colorHex: z.number().int().nonnegative().max(0xffffff),
  kind: CoopPingKindSchema,
  x_M: z.number(),
  y_M: z.number(),
  createdAtSimTimeS: z.number().min(0),
  expiresAtSimTimeS: z.number().min(0),
});
export type CoopTacticalPing = z.infer<typeof CoopTacticalPingSchema>;

export const CoopChunkCoordSchema = z.object({
  cx: z.number().int(),
  cy: z.number().int(),
});
export type CoopChunkCoord = z.infer<typeof CoopChunkCoordSchema>;

export const CoopRepairAuraLinkSchema = z.object({
  sourceShipId: z.number().int().positive(),
  targetShipId: z.number().int().positive(),
  fromX_M: z.number(),
  fromY_M: z.number(),
  toX_M: z.number(),
  toY_M: z.number(),
  bonusMult: z.number().positive(),
});
export type CoopRepairAuraLink = z.infer<typeof CoopRepairAuraLinkSchema>;

export const CoopPlayerPublicViewSchema = z.object({
  playerId: z.string().min(1),
  callsign: z.string().min(1),
  colorHex: z.number().int().nonnegative().max(0xffffff),
  online: z.boolean(),
  flagshipId: z.number().int().positive().nullable(),
  inDrydock: z.boolean(),
  unbankedR: z.number().min(0),
  cargoCapR: z.number().min(0),
  dockedPortId: z.string().nullable(),
  dockedPortName: z.string().nullable(),
  x_M: z.number(),
  y_M: z.number(),
  aliveRatio: z.number().min(0).max(1),
  activeEscorts: z.number().int().min(0),
  maxEscorts: z.number().int().min(0),
});
export type CoopPlayerPublicView = z.infer<typeof CoopPlayerPublicViewSchema>;

export const SavedCoopPlayerProfileSchema = z.object({
  playerId: z.string().min(1),
  callsign: z.string().trim().min(1).max(16),
  colorHex: z.number().int().nonnegative().max(0xffffff),
  blueprint: ShipBlueprintSchema,
  flagshipAlive: z.boolean().default(true),
  lastPos: z.object({ x_M: z.number(), y_M: z.number(), rotRad: z.number() }),
  lastDeathPos: z.object({ x_M: z.number(), y_M: z.number() }),
  slotHp: z.array(z.number().min(0)).optional(),
  unbankedR: z.number().min(0).default(0),
  escortBlueprints: z.array(ShipBlueprintSchema).default([]),
  escortSlotHp: z.array(z.array(z.number().min(0))).optional(),
});
export type SavedCoopPlayerProfile = z.infer<typeof SavedCoopPlayerProfileSchema>;

export const CoopRealmSaveSchema = z.object({
  saveVersion: z.literal(COOP_REALM_SAVE_VERSION),
  realmId: z.string().min(1).max(64),
  savedAtIso: z.string(),
  worldSeed: z.number().int(),
  difficulty: DifficultyModeSchema.default('casual'),
  friendlyFire: z.boolean().default(false),
  tick: z.number().int().min(0),
  simTimeS: z.number().min(0),
  prngState: z.number().int(),
  activeModPacks: z.array(ModPackSchema).default([]),
  progression: SavedProgressionStateSchema,
  logistics: SavedLogisticsStateSchema,
  strategy: SavedStrategyStateSchema,
  ecosystemFleetSeq: z.number().int().min(1).default(1),
  discoveredChunks: z.array(CoopChunkCoordSchema),
  modifiedPorts: z.array(SavedPortStateSchema),
  fleets: z.array(SavedFleetStateSchema),
  shoalReserves: z.array(z.tuple([z.string(), z.number()])),
  wreckBuoys: z.array(z.object({ x_M: z.number(), y_M: z.number(), valueR: z.number().positive() })).default([]),
  players: z.record(z.string(), SavedCoopPlayerProfileSchema),
});
export type CoopRealmSave = z.infer<typeof CoopRealmSaveSchema>;
