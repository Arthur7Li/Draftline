import { z } from 'zod';

export const GraphicsQualitySchema = z.enum(['low', 'medium', 'high']);
export type GraphicsQuality = z.infer<typeof GraphicsQualitySchema>;

export const EnvironmentPresetSchema = z.enum(['auto', 'day', 'dusk', 'night', 'storm']);
export type EnvironmentPreset = z.infer<typeof EnvironmentPresetSchema>;

export const AudioSettingsSchema = z.object({
  muted: z.boolean().default(false),
  masterVolume: z.number().min(0).max(1).default(0.8),
  sfxVolume: z.number().min(0).max(1).default(0.85),
  ambientVolume: z.number().min(0).max(1).default(0.55),
  uiVolume: z.number().min(0).max(1).default(0.6),
});
export type AudioSettings = z.infer<typeof AudioSettingsSchema>;
export const DEFAULT_AUDIO_SETTINGS: AudioSettings = AudioSettingsSchema.parse({});

export const GraphicsSettingsSchema = z.object({
  quality: GraphicsQualitySchema.default('high'),
  environment: EnvironmentPresetSchema.default('auto'),
  reduceMotion: z.boolean().default(false),
  colorblindTeams: z.boolean().default(false),
  audio: AudioSettingsSchema.default(DEFAULT_AUDIO_SETTINGS),
});

export type GraphicsSettings = z.infer<typeof GraphicsSettingsSchema>;

export const DEFAULT_GRAPHICS_SETTINGS: GraphicsSettings = GraphicsSettingsSchema.parse({});
