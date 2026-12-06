import { afterEach, describe, expect, it } from 'vitest';
import { getAvailableFactions, getBlockDef, getFactionPack, getFactionStarterBlueprints, getRegistryRevision } from '../../src/data/blocks';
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

  it('preserves partial weapon patch fields, expands NL-4 NORDIC to 14 blocks, and rejects bad packs', () => {
    const orig57 = getBlockDef('nato:turret_57mm').weapon!;
    const partialPack = {
      manifestVersion: 1 as const,
      id: 'mod:partial_weapon_patch',
      name: 'Partial Weapon Patch',
      version: '1.0.0',
      author: 'Test',
      description: '',
      factions: [],
      blocks: [],
      blockOverrides: [{ targetId: 'nato:turret_57mm', patch: { weapon: { damage: 42 } } }],
      blueprints: [],
    };
    const rPartial = applyActiveModPacks([partialPack]);
    expect(rPartial.diagnostics[0]?.ok).toBe(true);
    const patched57 = getBlockDef('nato:turret_57mm').weapon!;
    expect(patched57.damage).toBe(42);
    expect(patched57.muzzleSpeed_MS).toBe(orig57.muzzleSpeed_MS);
    expect(patched57.burstCount).toBe(orig57.burstCount);
    expect(patched57.salvoCount).toBe(orig57.salvoCount);

    resetActiveMods();
    const rNordic = applyActiveModPacks([EXAMPLE_MOD_PACK]);
    expect(rNordic.diagnostics[0]?.ok).toBe(true);
    expect(EXAMPLE_MOD_PACK.blocks.length).toBe(14);
    expect(getBlockDef('nordic:turret_rail_155').techTier).toBe(3);
    expect(getBlockDef('nordic:vls_rbs15').techTier).toBe(3);
    expect(BUILTIN_BLUEPRINTS.some((b) => b.id === 'nordic:fjord_tender')).toBe(true);

    // Duplicate mod ID rejection
    const dupReport = applyActiveModPacks([EXAMPLE_MOD_PACK, EXAMPLE_MOD_PACK]);
    expect(dupReport.diagnostics[1]?.ok).toBe(false);
    expect(dupReport.diagnostics[1]?.error?.toLowerCase()).toContain('duplicate');

    // Category/shape/faction hijack rejection
    const hijackPack = {
      ...partialPack,
      id: 'mod:hijack_attempt',
      blockOverrides: [],
      blocks: [{ ...getBlockDef('core:hull'), faction: 'nordic' }],
    };
    const hijackReport = applyActiveModPacks([hijackPack]);
    expect(hijackReport.diagnostics[0]?.ok).toBe(false);

    // Disconnected blueprint rejection
    const disconnPack = {
      ...partialPack,
      id: 'mod:disconnected_bp',
      blockOverrides: [],
      blueprints: [{
        id: 'custom:broken_ship',
        name: 'Broken Ship',
        blocks: [
          { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 as const },
          { gx: 4, gy: 0, blockId: 'core:hull', rotation: 0 as const },
        ],
      }],
    };
    const disconnReport = applyActiveModPacks([disconnPack]);
    expect(disconnReport.diagnostics[0]?.ok).toBe(false);

    // Overriding existing NATO pack preserves NATO base blueprints
    resetActiveMods();
    const baseNatoCount = getFactionPack('nato').blueprints.length;
    const natoMod = {
      ...partialPack,
      id: 'mod:nato_patch_keep_bps',
      blockOverrides: [{ targetId: 'nato:turret_57mm', patch: { weapon: { damage: 55 } } }],
    };
    const natoReport = applyActiveModPacks([natoMod]);
    expect(natoReport.diagnostics[0]?.ok).toBe(true);
    expect(getFactionPack('nato').blueprints.length).toBe(baseNatoCount);
    expect(getBlockDef('nato:turret_57mm').weapon?.damage).toBe(55);
  });
});
