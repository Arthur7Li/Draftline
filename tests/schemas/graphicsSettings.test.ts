import { describe, expect, it } from 'vitest';
import { DEFAULT_AUDIO_SETTINGS, DEFAULT_GRAPHICS_SETTINGS, GraphicsSettingsSchema } from '../../src/schemas/graphicsSettings';

describe('GraphicsSettingsSchema: Backwards-Compatible Audio & Environment Defaults', () => {
  it('migrates legacy v1 settings JSON cleanly without losing fields', () => {
    const legacy = { quality: 'medium', reduceMotion: true, colorblindTeams: true };
    const parsed = GraphicsSettingsSchema.parse(legacy);

    expect(parsed.quality).toBe('medium');
    expect(parsed.reduceMotion).toBe(true);
    expect(parsed.colorblindTeams).toBe(true);
    expect(parsed.environment).toBe('auto');
    expect(parsed.audio).toEqual(DEFAULT_AUDIO_SETTINGS);
    expect(DEFAULT_GRAPHICS_SETTINGS.environment).toBe('auto');
  });
});
