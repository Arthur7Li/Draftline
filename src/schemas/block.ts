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

export const BlockCategorySchema = z.enum(['core', 'hull', 'armor', 'thruster']);

export type BlockCategory = z.infer<typeof BlockCategorySchema>;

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
});

export type BlockDef = z.infer<typeof BlockDefSchema>;
