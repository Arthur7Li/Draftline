import { afterEach, describe, expect, it } from 'vitest';
import { getAvailableFactions, getBlockDef, getFactionStarterBlueprints, getRegistryRevision } from '../../src/data/blocks';
import { BUILTIN_BLUEPRINTS } from '../../src/data/blueprints';
import { EXAMPLE_MOD_PACK } from '../../src/mods/exampleModPack';
import {
  applyActiveModPacks,
  checkSaveModCompatibility,
  getActiveModIds,
  parseModPackJson,
  resetActiveMods,
} from '../../src/mods/modLoader';
import { computeBlueprintPoints } from '../../src/sim/blueprintStats';
import { generateCampaignWorld } from '../../src/sim/campaignGenerator';

describe('M4e External Mod Pack Loader & Live Registry Overlay', () => {
  afterEach(() => {
    resetActiveMods();
  });

  it('parses EXAMPLE_MOD_PACK JSON cleanly and detects malformed JSON errors', () => {
    const valid = parseModPackJson(JSON.stringify(EXAMPLE_MOD_PACK));
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.pack.id).toBe('mod:nordic_corsairs');
      expect(valid.pack.factions[0]?.meta.id).toBe('nordic');
    }

    const badSyntax = parseModPackJson('{ invalid json');
    expect(badSyntax.ok).toBe(false);

    const badSchema = parseModPackJson(JSON.stringify({ manifestVersion: 2, id: 'bad id' }));
    expect(badSchema.ok).toBe(false);
  });

  it('applies NL-4 NORDIC faction, block overrides, and valid connected starters, then resets cleanly', () => {
    const baseRev = getRegistryRevision();
    const baseFactions = getAvailableFactions().map((f) => f.meta.id);
    expect(baseFactions).toEqual(['nato', 'soviet', 'east_asia']);
    expect(getBlockDef('nato:turret_57mm').weapon?.muzzleSpeed_MS).not.toBe(98);

    const report = applyActiveModPacks([EXAMPLE_MOD_PACK]);
    expect(report.activeModIds).toEqual(['mod:nordic_corsairs']);
    expect(report.diagnostics[0]?.ok).toBe(true);
    expect(report.registryRevision).toBeGreaterThan(baseRev);
    expect(getActiveModIds()).toEqual(['mod:nordic_corsairs']);

    // Faction registry expands to 4 factions
    expect(getAvailableFactions().map((f) => f.meta.id)).toEqual(['nato', 'soviet', 'east_asia', 'nordic']);
    // Existing block override merged non-destructively
    expect(getBlockDef('nato:turret_57mm').weapon?.muzzleSpeed_MS).toBe(98);
    expect(getBlockDef('nordic:command').faction).toBe('nordic');

    // Mod starter fits within starting 260 P budget & campaign generator accepts 4th faction
    const starters = getFactionStarterBlueprints('nordic', BUILTIN_BLUEPRINTS);
    expect(starters.length).toBeGreaterThanOrEqual(1);
    expect(computeBlueprintPoints(starters[0]!)).toBeLessThanOrEqual(260);

    const plan = generateCampaignWorld({
      seed: 777111,
      playerFaction: 'nordic',
      worldSizePreset: 'regional',
      worldSizeKm: 4,
      islandScale: 1,
      islandSizeScale: 1,
      portScale: 1,
      eliteFleetScale: 1,
      resourceScale: 1,
      difficulty: 'casual',
      starterShipId: starters[0]!.id,
    });
    expect(plan.ports.some((p) => p.faction === 'player' && p.arsenalFaction === 'nordic')).toBe(true);
    expect(plan.ports.some((p) => p.faction === 'enemy')).toBe(true);

    // Clean teardown restores baseline 3-faction registry
    resetActiveMods();
    expect(getAvailableFactions().map((f) => f.meta.id)).toEqual(['nato', 'soviet', 'east_asia']);
    expect(getActiveModIds()).toEqual([]);
  });

  it('performs staged rollback on broken mod packs and reports save mod compatibility states', () => {
    const brokenPack = {
      ...EXAMPLE_MOD_PACK,
      id: 'mod:broken_target',
      blockOverrides: [{ targetId: 'does_not:exist', patch: { maxHp: 999 } }],
    };
    const report = applyActiveModPacks([brokenPack]);
    expect(report.activeModIds).toEqual([]);
    expect(report.diagnostics[0]?.ok).toBe(false);
    expect(report.diagnostics[0]?.error).toContain('does_not:exist');
    expect(getAvailableFactions().map((f) => f.meta.id)).toEqual(['nato', 'soviet', 'east_asia']);

    const okCompat = checkSaveModCompatibility(['mod:a'], new Set(['mod:a']), new Set(['mod:a']));
    expect(okCompat.status).toBe('ok');

    const disabledCompat = checkSaveModCompatibility(['mod:a', 'mod:b'], new Set(['mod:a', 'mod:b']), new Set(['mod:a']));
    expect(disabledCompat.status).toBe('disabled_mods');
    expect(disabledCompat.disabledIds).toEqual(['mod:b']);

    const missingCompat = checkSaveModCompatibility(['mod:a', 'mod:missing'], new Set(['mod:a']), new Set(['mod:a']));
    expect(missingCompat.status).toBe('missing_mods');
    expect(missingCompat.missingIds).toEqual(['mod:missing']);
  });
});
