import { z } from 'zod';
import { BlockDefSchema, WeaponSpecBaseSchema } from './block';
import { ShipBlueprintSchema } from './blueprint';
import { FactionMetaSchema } from './faction';
import { NamespacedIdSchema } from './identifiers';

export const ModWeaponPatchSchema = WeaponSpecBaseSchema.partial();

export const ModBlockPatchSchema = z.object({
  name: z.string().min(1).optional(),
  massT: z.number().positive().optional(),
  maxHp: z.number().positive().optional(),
  thrustKN: z.number().nonnegative().optional(),
  splashResist: z.number().min(0).max(0.75).optional(),
  dragMult: z.number().min(0.5).max(1.5).optional(),
  regrowBonus: z.number().min(0).max(0.35).optional(),
  fillColor: z.number().int().nonnegative().max(0xffffff).optional(),
  strokeColor: z.number().int().nonnegative().max(0xffffff).optional(),
  pointCost: z.number().int().nonnegative().optional(),
  unlockCost: z.number().int().nonnegative().optional(),
  techTier: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  summary: z.string().optional(),
  weapon: ModWeaponPatchSchema.optional(),
});

export const ModBlockOverrideSchema = z.object({
  targetId: NamespacedIdSchema,
  patch: ModBlockPatchSchema,
});
export type ModBlockOverride = z.infer<typeof ModBlockOverrideSchema>;

export const ModHomeTurretMountSchema = z.object({
  blockId: NamespacedIdSchema,
  ring: z.enum(['inner', 'outer']),
  angleRad: z.number(),
});

const TieredTurretsSchema = z.object({
  1: z.array(NamespacedIdSchema).min(1),
  2: z.array(NamespacedIdSchema).min(1),
  3: z.array(NamespacedIdSchema).min(1),
});

const TieredRostersSchema = z.object({
  1: z.array(z.array(NamespacedIdSchema).min(1)).min(1),
  2: z.array(z.array(NamespacedIdSchema).min(1)).min(1),
  3: z.array(z.array(NamespacedIdSchema).min(1)).min(1),
});

export const ModFactionDoctrineSchema = z.object({
  citadelStyle: z.enum(['nato_star', 'soviet_bastion', 'pacific_hex']).default('pacific_hex'),
  homeRadius_M: z.number().min(60).max(120).default(86),
  homeTurretBlockIds: TieredTurretsSchema,
  defenseTurretBlockIds: TieredTurretsSchema,
  homeMountsByTier: z
    .object({
      1: z.array(ModHomeTurretMountSchema).min(1),
      2: z.array(ModHomeTurretMountSchema).min(1),
      3: z.array(ModHomeTurretMountSchema).min(1),
    })
    .optional(),
  turretHpByTier: z
    .object({
      1: z.number().positive(),
      2: z.number().positive(),
      3: z.number().positive(),
    })
    .default({ 1: 180, 2: 260, 3: 340 }),
  alliedPatrolBlueprintId: NamespacedIdSchema,
  convoyEscortByTier: z
    .object({
      1: z.array(NamespacedIdSchema).min(1),
      2: z.array(NamespacedIdSchema).min(1),
      3: z.array(NamespacedIdSchema).min(1),
    })
    .optional(),
  shipyardRosters: TieredRostersSchema,
  garrisonRosters: TieredRostersSchema,
  eliteRosters: TieredRostersSchema,
  counterAttackRosters: TieredRostersSchema.optional(),
  buildSpeedMult: z.number().min(0.4).max(2.5).default(1.0),
  tradeIncomeMult: z.number().min(0.4).max(2.5).default(1.0),
  turretHpMult: z.number().min(0.4).max(2.5).default(1.0),
});

export const ModFactionInputSchema = z.object({
  meta: FactionMetaSchema,
  coreBlockId: NamespacedIdSchema,
  starterShipIds: z.array(NamespacedIdSchema).min(1),
  harvesterBlueprintId: NamespacedIdSchema,
  arenaWaveIds: z.array(NamespacedIdSchema).default([]),
  portDoctrine: ModFactionDoctrineSchema,
});
export type ModFactionInput = z.infer<typeof ModFactionInputSchema>;

export const ModPackSchema = z.object({
  manifestVersion: z.literal(1),
  id: NamespacedIdSchema,
  name: z.string().min(1),
  version: z.string().min(1).default('1.0.0'),
  author: z.string().default('Community'),
  description: z.string().default(''),
  blocks: z.array(BlockDefSchema).default([]),
  blockOverrides: z.array(ModBlockOverrideSchema).default([]),
  blueprints: z.array(ShipBlueprintSchema).default([]),
  factions: z.array(ModFactionInputSchema).default([]),
});
export type ModPack = z.infer<typeof ModPackSchema>;
