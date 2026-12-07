import {
  DEFAULT_GRAPHICS_SETTINGS,
  GraphicsSettingsSchema,
  type GraphicsSettings,
} from '../schemas/graphicsSettings';

const GRAPHICS_STORAGE_KEY = 'draftline.graphicsSettings.v1';

export function loadGraphicsSettings(): GraphicsSettings {
  if (typeof localStorage === 'undefined') return DEFAULT_GRAPHICS_SETTINGS;
  try {
    const raw = localStorage.getItem(GRAPHICS_STORAGE_KEY);
    if (raw === null) return DEFAULT_GRAPHICS_SETTINGS;
    const parsed = GraphicsSettingsSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : DEFAULT_GRAPHICS_SETTINGS;
  } catch {
    return DEFAULT_GRAPHICS_SETTINGS;
  }
}

export function saveGraphicsSettings(settings: GraphicsSettings): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const valid = GraphicsSettingsSchema.parse(settings);
    localStorage.setItem(GRAPHICS_STORAGE_KEY, JSON.stringify(valid));
  } catch {
    // Ignore storage quota or serialization errors
  }
}
