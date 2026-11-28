import { z } from 'zod';

export const NAMESPACED_ID_REGEX = /^[a-z][a-z0-9_]*:[a-z][a-z0-9_]*$/;

export const NamespacedIdSchema = z
  .string()
  .regex(NAMESPACED_ID_REGEX, 'Expected "namespace:id" in lowercase snake_case');

export type NamespacedId = z.infer<typeof NamespacedIdSchema>;

export const GridCoordSchema = z.object({
  gx: z.number().int(),
  gy: z.number().int(),
});

export type GridCoord = z.infer<typeof GridCoordSchema>;
