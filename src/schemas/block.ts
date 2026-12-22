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

export const BlockCategorySchema = z.enum(['core', 'hull', 'armor', 'thruster', 'turret', 'utility']);
export type BlockCategory = z.infer<typeof BlockCategorySchema>;

export const PaletteGroupSchema = z.enum(['structure', 'propulsion', 'guns', 'missiles', 'utility']);
export type PaletteGroup = z.infer<typeof PaletteGroupSchema>;

export const BlockEmblemSchema = z.enum([
  'default',
  'aegis_core',
  'composite_ribs',
  'citadel_hex',
  'gas_turbine',
  'azimuth_pod',
  'soviet_core',
  'pacific_core',
  'era_bricks',
  'nuclear_core',
  'repair_cross',
  'trimaran_vane',
]);
export type BlockEmblem = z.infer<typeof BlockEmblemSchema>;

export const WeaponMountStyleSchema = z.enum([
  'autocannon',
  'deck_gun',
  'ciws_dome',
  'railgun',
  'vls_hatch',
  'torpedo_tubes',
  'twin_gun',
  'rocket_pod',
  'missile_rack',
  'uvls_cell',
  'laser_lens',
]);
export type WeaponMountStyle = z.infer<typeof WeaponMountStyleSchema>;

export const ProjectileStyleSchema = z.enum([
  'tracer',
  'he_shell',
  'ciws_tracer',
  'rail_slug',
  'missile',
  'torpedo',
  'rocket',
  'sam_interceptor',
  'hypersonic',
  'laser_bolt',
]);
export type ProjectileStyle = z.infer<typeof ProjectileStyleSchema>;

const WeaponSpecBaseFields = {
  cooldownS: z.number().positive(),
  turnRateRadS: z.number().positive(),
  muzzleSpeed_MS: z.number().positive(),
  lifetimeS: z.number().positive(),
  damage: z.number().positive(),
  splashRadius_M: z.number().nonnegative(),
  impulseKNS: z.number().nonnegative(),
  spreadRad: z.number().nonnegative(),
  barrelLength_M: z.number().positive(),
  color: z.number().int().nonnegative().max(0xffffff),
  mountStyle: WeaponMountStyleSchema,
  projectileStyle: ProjectileStyleSchema,
  salvoCount: z.number().int().min(1).max(8),
  salvoSpreadRad: z.number().nonnegative(),
  burstCount: z.number().int().min(1).max(8),
  burstIntervalS: z.number().nonnegative(),
  pierceCount: z.number().int().min(0).max(3),
  sprintRange_M: z.number().positive().optional(),
  sprintSpeedMult: z.number().min(1).max(3),
  antiMissileOnly: z.boolean(),
  omniFire: z.boolean(),
  fliesOverLand: z.boolean(),
  homingTurnRateRadS: z.number().nonnegative(),
  homingRange_M: z.number().positive().optional(),
  homingFovRad: z.number().positive().optional(),
  pointDefense: z.boolean(),
  interceptable: z.boolean(),
  projectileHp: z.number().nonnegative(),
  preferredRange_M: z.number().positive().optional(),
  canInterceptAir: z.boolean().optional(),
  rippleIntervalS: z.number().nonnegative(),
  areaDefenseRange_M: z.number().positive().optional(),
};

export const WeaponSpecBaseSchema = z.object(WeaponSpecBaseFields);

export const WeaponSpecSchema = z.object({
  ...WeaponSpecBaseFields,
  splashRadius_M: WeaponSpecBaseFields.splashRadius_M.default(0),
  impulseKNS: WeaponSpecBaseFields.impulseKNS.default(0),
  spreadRad: WeaponSpecBaseFields.spreadRad.default(0),
  mountStyle: WeaponSpecBaseFields.mountStyle.default('autocannon'),
  projectileStyle: WeaponSpecBaseFields.projectileStyle.default('tracer'),
  salvoCount: WeaponSpecBaseFields.salvoCount.default(1),
  salvoSpreadRad: WeaponSpecBaseFields.salvoSpreadRad.default(0),
  burstCount: WeaponSpecBaseFields.burstCount.default(1),
  burstIntervalS: WeaponSpecBaseFields.burstIntervalS.default(0),
  pierceCount: WeaponSpecBaseFields.pierceCount.default(0),
  sprintSpeedMult: WeaponSpecBaseFields.sprintSpeedMult.default(1),
  antiMissileOnly: WeaponSpecBaseFields.antiMissileOnly.default(false),
  omniFire: WeaponSpecBaseFields.omniFire.default(false),
  fliesOverLand: WeaponSpecBaseFields.fliesOverLand.default(false),
  homingTurnRateRadS: WeaponSpecBaseFields.homingTurnRateRadS.default(0),
  pointDefense: WeaponSpecBaseFields.pointDefense.default(false),
  interceptable: WeaponSpecBaseFields.interceptable.default(false),
  projectileHp: WeaponSpecBaseFields.projectileHp.default(0),
  rippleIntervalS: WeaponSpecBaseFields.rippleIntervalS.default(0),
});
export type WeaponSpec = z.infer<typeof WeaponSpecSchema>;

export const CountermeasureSpecSchema = z.object({
  cooldownS: z.number().positive(),
  durationS: z.number().positive(),
  decoyRadius_M: z.number().positive(),
  spoofStrength: z.number().min(0.1).max(1.0),
  affects: z.enum(['missile', 'torpedo', 'both']),
  cloudCount: z.number().int().min(1).max(4).default(2),
  triggerRange_M: z.number().positive().default(110),
});
export type CountermeasureSpec = z.infer<typeof CountermeasureSpecSchema>;

export const UtilitySpecSchema = z.object({
  countermeasure: CountermeasureSpecSchema.optional(),
  radarRangeBonus_M: z.number().nonnegative().optional(),
  sonarRangeBonus_M: z.number().nonnegative().optional(),
  powerOutputKW: z.number().nonnegative().optional(),
  jamRadius_M: z.number().nonnegative().optional(),
});
export type UtilitySpec = z.infer<typeof UtilitySpecSchema>;

export const BlockDefSchema = z.object({
  id: NamespacedIdSchema,
  name: z.string().min(1),
  category: BlockCategorySchema,
  shape: BlockShapeSchema,
  gridW: z.number().int().min(1).max(3).default(1),
  gridH: z.number().int().min(1).max(3).default(1),
  massT: z.number().positive(),
  maxHp: z.number().positive(),
  thrustKN: z.number().nonnegative().default(0),
  splashResist: z.number().min(0).max(0.75).default(0),
  dragMult: z.number().min(0.5).max(1.5).default(1.0),
  regrowBonus: z.number().min(0).max(0.35).default(0),
  fillColor: z.number().int().nonnegative().max(0xffffff),
  strokeColor: z.number().int().nonnegative().max(0xffffff),
  faction: ArsenalFactionIdSchema.default('nato'),
  paletteGroup: PaletteGroupSchema.optional(),
  emblem: BlockEmblemSchema.default('default'),
  summary: z.string().default(''),
  pointCost: z.number().int().nonnegative().default(10),
  unlockCost: z.number().int().nonnegative().default(0),
  techTier: z.union([z.literal(1), z.literal(2), z.literal(3)]).default(1),
  weapon: WeaponSpecSchema.optional(),
  utility: UtilitySpecSchema.optional(),
}).superRefine((blk, ctx) => {
  if (blk.shape === 'wedge' && (blk.gridW !== 1 || blk.gridH !== 1)) {
    ctx.addIssue({ code: 'custom', path: ['gridW'], message: 'Wedge blocks must have 1x1 footprint' });
  }
  if (blk.category === 'core' && (blk.gridW !== 1 || blk.gridH !== 1)) {
    ctx.addIssue({ code: 'custom', path: ['gridW'], message: 'Core blocks must have 1x1 footprint' });
  }
  if (blk.category === 'utility' && blk.utility === undefined) {
    ctx.addIssue({ code: 'custom', path: ['utility'], message: 'Utility blocks require utility spec' });
  } else if (blk.category !== 'utility' && blk.utility !== undefined) {
    ctx.addIssue({ code: 'custom', path: ['utility'], message: 'Only utility blocks may define utility' });
  }
  if (blk.category === 'turret' && blk.weapon === undefined) {
    ctx.addIssue({ code: 'custom', path: ['weapon'], message: 'Turret blocks require weapon spec' });
  } else if (blk.category !== 'turret' && blk.weapon !== undefined) {
    ctx.addIssue({ code: 'custom', path: ['weapon'], message: 'Only turret blocks may define weapon' });
  }
  const isCmdId = blk.id.endsWith(':command');
  if (blk.category === 'core' && (!isCmdId || blk.shape !== 'square' || blk.paletteGroup !== undefined)) {
    ctx.addIssue({ code: 'custom', path: ['id'], message: 'Core blocks must use *:command, square shape, and no paletteGroup' });
  } else if (blk.category !== 'core' && isCmdId) {
    ctx.addIssue({ code: 'custom', path: ['id'], message: 'Non-core block IDs may not end with :command' });
  }
  if (blk.category === 'thruster' && blk.thrustKN <= 0) {
    ctx.addIssue({ code: 'custom', path: ['thrustKN'], message: 'Thruster blocks require thrustKN > 0' });
  }
  if (blk.weapon !== undefined && blk.weapon.interceptable && blk.weapon.projectileHp <= 0) {
    ctx.addIssue({ code: 'custom', path: ['weapon', 'projectileHp'], message: 'Interceptable ordnance requires projectileHp > 0' });
  }
});
export type BlockDef = z.infer<typeof BlockDefSchema>;
