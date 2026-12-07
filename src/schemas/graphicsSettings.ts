import { z } from 'zod';

export const GraphicsQualitySchema = z.enum(['low', 'medium', 'high']);
export type GraphicsQuality = z.infer<typeof GraphicsQualitySchema>;

export const GraphicsSettingsSchema = z.object({
  quality: GraphicsQualitySchema.default('high'),
  reduceMotion: z.boolean().default(false),
  colorblindTeams: z.boolean().default(false),
});

export type GraphicsSettings = z.infer<typeof GraphicsSettingsSchema>;

export const DEFAULT_GRAPHICS_SETTINGS: GraphicsSettings = GraphicsSettingsSchema.parse({});
