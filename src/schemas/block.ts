import { z } from 'zod';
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
  weapon: WeaponSpecSchema.optional(),
});

export type BlockDef = z.infer<typeof BlockDefSchema>;
