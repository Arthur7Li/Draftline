import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  FACTION_METAS,
  FACTION_PACKS,
  getAvailableFactions,
  getBlockDef,
  getCoopArsenalFactions,
  getCoopRivalFactions,
  getFactionPack,
  getFactionStarterBlueprints,
  hasBlockDef,
  isHarvesterBlueprintId,
} from '../../src/data/blocks';
import { BUILTIN_BLUEPRINTS } from '../../src/data/blueprints';
import { EXAMPLE_MOD_PACK } from '../../src/mods/exampleModPack';
import { applyActiveModPacks, resetActiveMods } from '../../src/mods/modLoader';
import { resolveFactionTheme } from '../../src/render/factionTheme';
import { GameModeSchema } from '../../src/schemas/campaign';
import {
  COOP_REALM_SAVE_VERSION,
  CoopPlayerIdentitySchema,
  CoopRealmSaveSchema,
  SQUADRON_COLORS,
} from '../../src/schemas/coop';
import { CoopClientMsgSchema, CoopServerMsgSchema } from '../../src/schemas/coopNet';
import { BlueprintEditor } from '../../src/sim/blueprintEditor';
import { computeBlueprintPoints } from '../../src/sim/blueprintStats';
import { initRapier } from '../../src/sim/rapier';
import { World } from '../../src/sim/world';

describe('Co-op Phase 1 Schemas, Wire Protocol & CF-0 Coalition Starter Pack', () => {
  beforeAll(async () => {
    await initRapier();
  });

  afterEach(() => {
    resetActiveMods();
  });

  it('validates GameModeSchema, CoopPlayerIdentity, CoopRealmSave, and wire protocol messages', () => {
    expect(GameModeSchema.parse('arena')).toBe('arena');
    expect(GameModeSchema.parse('campaign')).toBe('campaign');
    expect(GameModeSchema.parse('coop')).toBe('coop');

    const identity = CoopPlayerIdentitySchema.parse({
      playerToken: 'player_token_001',
      callsign: '  Vanguard  ',
      colorHex: SQUADRON_COLORS[0]!.hex,
      passcode: 'alpha',
    });
    expect(identity.callsign).toBe('Vanguard');
    expect(() => CoopPlayerIdentitySchema.parse({ playerToken: 'short', callsign: 'A', colorHex: 0 })).toThrow();
    expect(() => CoopPlayerIdentitySchema.parse({ playerToken: 'valid_token_1234', callsign: '   ', colorHex: 0 })).toThrow();

    const save = CoopRealmSaveSchema.parse({
      saveVersion: COOP_REALM_SAVE_VERSION,
      realmId: 'realm_pacific_1',
      savedAtIso: '2026-12-09T12:00:00.000Z',
      worldSeed: 123456,
      tick: 120,
      simTimeS: 2.0,
      prngState: 987654,
      progression: {
        bankedC: 500,
        unbankedR: 0,
        levels: { pCap: 1, repair: 1, salvage: 1, escorts: 1 },
        unlockedBlockIds: ['coalition:command', 'coalition:hull_modular'],
        reverseEng: [['nato:turret_railgun', 25]],
        wreckBuoy: null,
      },
      logistics: {
        playerTaxShare: 0.5,
        distributionMode: 'priority',
        priorityOrder: ['shipyard', 'defense', 'trade', 'home'],
        alliedTreasuryC: 100,
        enemyTreasuryC: 200,
        nextFleetSeq: 1,
      },
      strategy: {
        capturedPortCount: 0,
        eliteKills: 0,
        nextTaskForceSeq: 1,
      },
      discoveredChunks: [{ cx: 0, cy: 0 }],
      modifiedPorts: [],
      fleets: [],
      shoalReserves: [['shoal_0_0_1', 250]],
      players: {
        player_token_001: {
          playerId: 'player_token_001',
          callsign: 'Vanguard',
          colorHex: SQUADRON_COLORS[0]!.hex,
          blueprint: getFactionStarterBlueprints('coalition', BUILTIN_BLUEPRINTS)[0]!,
          lastPos: { x_M: 0, y_M: 0, rotRad: 0 },
          lastDeathPos: { x_M: 0, y_M: 0 },
          unbankedR: 40,
        },
      },
    });
    expect(save.difficulty).toBe('casual');
    expect(save.friendlyFire).toBe(false);

    expect(CoopClientMsgSchema.parse({
      type: 'input',
      seq: 12,
      throttle: 1,
      turn: -0.5,
      aimWorldX_M: 120,
      aimWorldY_M: -40,
      fireGroupsMask: 5,
    }).type).toBe('input');
    const pingMsg = CoopClientMsgSchema.parse({ type: 'ping_map', kind: 'rally', x_M: 400, y_M: -200 });
    expect(pingMsg.type).toBe('ping_map');
    if (pingMsg.type === 'ping_map') expect(pingMsg.kind).toBe('rally');
    expect(() => CoopClientMsgSchema.parse({ type: 'ping_map', kind: 'invalid', x_M: 0, y_M: 0 })).toThrow();
    expect(() => CoopClientMsgSchema.parse({ type: 'command', cmd: { type: 'unknown_cmd' } })).toThrow();

    const welcome = CoopServerMsgSchema.parse({
      type: 'welcome',
      playerId: 'player_token_001',
      realmId: 'realm_pacific_1',
      worldSeed: 123456,
      difficulty: 'casual',
      friendlyFire: false,
      modPacks: [],
      chunks: [],
      ports: [],
    });
    expect(welcome.type).toBe('welcome');
  });

  it('keeps CF-0 Coalition isolated from Singleplayer FACTION_METAS while wiring Co-op registries & mods', () => {
    expect(FACTION_METAS.map((f) => f.id)).toEqual(['nato', 'soviet', 'east_asia']);
    expect(FACTION_PACKS.map((p) => p.meta.id)).toEqual(['nato', 'soviet', 'east_asia']);
    expect(getAvailableFactions().map((p) => p.meta.id)).toEqual(['nato', 'soviet', 'east_asia']);

    const coalition = getFactionPack('coalition');
    expect(coalition.meta.available).toBe(false);
    expect(coalition.meta.coopOnly).toBe(true);
    expect(coalition.coreBlockId).toBe('coalition:command');
    expect(isHarvesterBlueprintId('coalition:salvage_tender')).toBe(true);
    expect(hasBlockDef('coalition:repair_bay')).toBe(true);

    expect(getCoopArsenalFactions().map((p) => p.meta.id)).toEqual(['coalition', 'nato', 'soviet', 'east_asia']);
    expect(getCoopRivalFactions().map((p) => p.meta.id)).toEqual(['nato', 'soviet', 'east_asia']);

    applyActiveModPacks([EXAMPLE_MOD_PACK]);
    expect(getCoopArsenalFactions().map((p) => p.meta.id)).toEqual(['coalition', 'nato', 'soviet', 'east_asia', 'nordic']);
    expect(getCoopRivalFactions().map((p) => p.meta.id)).toEqual(['nato', 'soviet', 'east_asia', 'nordic']);
    expect(hasBlockDef('coalition:command')).toBe(true);
    expect(BUILTIN_BLUEPRINTS.some((b) => b.id === 'coalition:pioneer_cutter')).toBe(true);

    resetActiveMods();
    expect(getCoopArsenalFactions().map((p) => p.meta.id)).toEqual(['coalition', 'nato', 'soviet', 'east_asia']);
    expect(hasBlockDef('coalition:repair_bay')).toBe(true);
    expect(BUILTIN_BLUEPRINTS.some((b) => b.id === 'coalition:fleet_tender')).toBe(true);
  });

  it('validates CF-0 Coalition starter blueprints for budget, connectivity, symmetry, and World spawning', () => {
    const starters = getFactionStarterBlueprints('coalition', BUILTIN_BLUEPRINTS);
    expect(starters.length).toBe(2);
    for (const bp of starters) {
      expect(computeBlueprintPoints(bp)).toBeLessThanOrEqual(260);
      for (const blk of bp.blocks) {
        expect(getBlockDef(blk.blockId).unlockCost).toBe(0);
      }
      const ed = new BlueprintEditor(bp);
      const analysis = ed.getAnalysis();
      expect(analysis.disconnectedCount).toBe(0);
      expect(analysis.comY_M).toBeCloseTo(0, 3);
    }

    const theme = resolveFactionTheme('coalition');
    expect(theme.engineTint).toBe(0x2dd4bf);

    const world = new World(4201);
    try {
      const ship = world.spawnShip(starters[0]!, 0, 0, 0, 'player', false);
      expect(ship.slots.length).toBe(starters[0]!.blocks.length);
      expect(ship.slots[0]?.def.id).toBe('coalition:command');
    } finally {
      world.dispose();
    }
  });
});
