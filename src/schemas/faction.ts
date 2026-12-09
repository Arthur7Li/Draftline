import { z } from 'zod';
import { FactionVisualThemeSchema } from './visualTheme';

/**
 * Campaign naval factions (shipbuilding arsenals & doctrine styles).
 * Open slug identifier so new built-in factions and M4e external mods drop in cleanly.
 */
export const CORE_FACTION_IDS = ['nato', 'soviet', 'east_asia'] as const;

export const ArsenalFactionIdSchema = z.string().regex(/^[a-z][a-z0-9_]*$/, {
  message: 'Faction ID must be a lowercase alphanumeric slug (e.g. "nato", "soviet")',
});

export type ArsenalFactionId = z.infer<typeof ArsenalFactionIdSchema>;

export const FactionMetaSchema = z.object({
  id: ArsenalFactionIdSchema,
  code: z.string().min(1),
  name: z.string().min(1),
  subtitle: z.string().min(1),
  doctrineSummary: z.string().min(1),
  available: z.boolean(),
  coopOnly: z.boolean().default(false),
  accentColor: z.number().int().nonnegative().max(0xffffff),
  secondaryColor: z.number().int().nonnegative().max(0xffffff).default(0x94a3b8),
  playstyleTags: z.array(z.string()).default([]),
  homePortName: z.string().min(1).default('Home Harbor'),
  portNamePool: z.array(z.string()).default([]),
  eliteNamePool: z.array(z.string()).default([]),
  visual: FactionVisualThemeSchema.optional(),
});

export type FactionMeta = z.infer<typeof FactionMetaSchema>;
