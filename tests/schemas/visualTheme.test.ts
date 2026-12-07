import { describe, expect, it } from 'vitest';
import { EAST_ASIA_PACK } from '../../src/data/factions/eastAsiaPack';
import { NATO_PACK } from '../../src/data/factions/natoPack';
import { SOVIET_PACK } from '../../src/data/factions/sovietPack';
import { EXAMPLE_MOD_PACK } from '../../src/mods/exampleModPack';
import { FactionMetaSchema } from '../../src/schemas/faction';
import { GraphicsSettingsSchema } from '../../src/schemas/graphicsSettings';
import { ModPackSchema } from '../../src/schemas/mod';
import { FactionVisualThemeSchema } from '../../src/schemas/visualTheme';

describe('Visual Theme & Graphics Settings Schemas', () => {
  it('applies FactionVisualThemeSchema and GraphicsSettingsSchema defaults cleanly', () => {
    const theme = FactionVisualThemeSchema.parse({
      hullBase: 0x334155,
      deck: 0x1e293b,
      trim: 0x0f172a,
    });
    expect(theme.camo).toBe('none');
    expect(theme.edgeStyle).toBe('chined');

    const gfx = GraphicsSettingsSchema.parse({});
    expect(gfx.quality).toBe('high');
    expect(gfx.reduceMotion).toBe(false);
    expect(gfx.colorblindTeams).toBe(false);
  });

  it('parses FactionMetaSchema both with and without optional visual theme', () => {
    const withoutVisual = FactionMetaSchema.parse({
      id: 'custom_test',
      code: 'CT-1',
      name: 'Custom Test',
      subtitle: 'Test Fleet',
      doctrineSummary: 'Test summary',
      available: true,
      accentColor: 0x38bdf8,
    });
    expect(withoutVisual.visual).toBeUndefined();

    expect(NATO_PACK.meta.visual?.camo).toBe('splinter');
    expect(SOVIET_PACK.meta.visual?.camo).toBe('dazzle');
    expect(EAST_ASIA_PACK.meta.visual?.camo).toBe('digital');
    expect(EXAMPLE_MOD_PACK.factions[0]?.meta.visual?.edgeStyle).toBe('chined');
  });

  it('preserves meta.visual through ModPackSchema parsing', () => {
    const mod = ModPackSchema.parse({
      ...EXAMPLE_MOD_PACK,
      factions: [
        {
          ...EXAMPLE_MOD_PACK.factions[0]!,
          meta: {
            ...EXAMPLE_MOD_PACK.factions[0]!.meta,
            visual: {
              hullBase: 0x112233,
              deck: 0x223344,
              trim: 0x050a0f,
              camo: 'splinter',
              camoAlt: 0x445566,
              edgeStyle: 'rounded',
            },
          },
        },
      ],
    });
    expect(mod.factions[0]?.meta.visual?.camo).toBe('splinter');
    expect(mod.factions[0]?.meta.visual?.edgeStyle).toBe('rounded');
    expect(mod.factions[0]?.meta.visual?.hullBase).toBe(0x112233);
  });
});
