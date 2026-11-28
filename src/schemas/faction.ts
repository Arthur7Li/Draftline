import { z } from 'zod';

/**
 * Campaign naval factions (shipbuilding arsenals & doctrine styles).
 * Intentionally separate from tactical combat allegiance (`FactionId = 'player' | 'enemy'`).
 */
export const ArsenalFactionIdSchema = z.enum(['nato', 'soviet', 'east_asia']);

export type ArsenalFactionId = z.infer<typeof ArsenalFactionIdSchema>;

export const FactionMetaSchema = z.object({
  id: ArsenalFactionIdSchema,
  code: z.string().min(1),
  name: z.string().min(1),
  subtitle: z.string().min(1),
  doctrineSummary: z.string().min(1),
  available: z.boolean(),
  accentColor: z.number().int().nonnegative(),
});

export type FactionMeta = z.infer<typeof FactionMetaSchema>;
