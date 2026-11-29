import { z } from 'zod';
import { ArsenalFactionIdSchema } from './faction';
import { NamespacedIdSchema } from './identifiers';

/**
 * Clockwise 90-degree rotation steps in Y-down world space:
 * 0 = +X (East/Bow), 1 = +Y (South/Starboard), 2 = -X (West/Stern), 3 = -Y (North/Port).
 */
export const BlockRotationSchema = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
  z.literal(3),
]);
export type BlockRotation = z.infer<typeof BlockRotationSchema>;

export const BlockShapeSchema = z.enum(['square', 'wedge']);
export type BlockShape = z.infer<typeof BlockShapeSchema>;

export const BlockCategorySchema = z.enum(['core', 'hull', 'armor', 'thruster', 'turret']);
export type BlockCategory = z.infer<typeof BlockCategorySchema>;

export const PaletteGroupSchema = z.enum(['structure', 'propulsion', 'guns', 'missiles']);
export type PaletteGroup = z.infer<typeof PaletteGroupSchema>;

export const BlockEmblemSchema = z.enum([
  'default',
  'aegis_core',
  'composite_ribs',
  'citadel_hex',
  'gas_turbine',
  'azimuth_pod',
]);
export type BlockEmblem = z.infer<typeof BlockEmblemSchema>;

export const WeaponMountStyleSchema = z.enum([
  'autocannon',
  'deck_gun',
  'ciws_dome',
  'railgun',
  'vls_hatch',
  'torpedo_tubes',
]);
export type WeaponMountStyle = z.infer<typeof WeaponMountStyleSchema>;

export const ProjectileStyleSchema = z.enum([
  'tracer',
  'he_shell',
  'ciws_tracer',
  'rail_slug',
  'missile',
  'torpedo',
]);
export type ProjectileStyle = z.infer<typeof ProjectileStyleSchema>;

export const WeaponSpecSchema = z.object({
  cooldownS: z.number().positive(),
  turnRateRadS: z.number().positive(),
  muzzleSpeed_MS: z.number().positive(),
  lifetimeS: z.number().positive(),
  damage: z.number().positive(),
  splashRadius_M: z.number().nonnegative().default(0),
  impulseKNS: z.number().nonnegative().default(0),
  spreadRad: z.number().nonnegative().default(0),
  barrelLength_M: z.number().positive(),
  color: z.number().int().nonnegative(),
  mountStyle: WeaponMountStyleSchema.default('autocannon'),
  projectileStyle: ProjectileStyleSchema.default('tracer'),
  salvoCount: z.number().int().min(1).max(6).default(1),
  salvoSpreadRad: z.number().nonnegative().default(0),
  omniFire: z.boolean().default(false),
  fliesOverLand: z.boolean().default(false),
  homingTurnRateRadS: z.number().nonnegative().default(0),
  homingRange_M: z.number().positive().optional(),
  homingFovRad: z.number().positive().optional(),
  pointDefense: z.boolean().default(false),
  interceptable: z.boolean().default(false),
  projectileHp: z.number().nonnegative().default(0),
  preferredRange_M: z.number().positive().optional(),
});
export type WeaponSpec = z.infer<typeof WeaponSpecSchema>;

export const BlockDefSchema = z.object({
  id: NamespacedIdSchema,
  name: z.string().min(1),
  category: BlockCategorySchema,
  shape: BlockShapeSchema,
  massT: z.number().positive(),
  maxHp: z.number().positive(),
  thrustKN: z.number().nonnegative().default(0),
  fillColor: z.number().int().nonnegative(),
  strokeColor: z.number().int().nonnegative(),
  faction: ArsenalFactionIdSchema.default('nato'),
  paletteGroup: PaletteGroupSchema.optional(),
  emblem: BlockEmblemSchema.default('default'),
  summary: z.string().default(''),
  pointCost: z.number().int().nonnegative().default(10),
  unlockCost: z.number().int().nonnegative().default(0),
  techTier: z.union([z.literal(1), z.literal(2), z.literal(3)]).default(1),
  weapon: WeaponSpecSchema.optional(),
});
export type BlockDef = z.infer<typeof BlockDefSchema>;
