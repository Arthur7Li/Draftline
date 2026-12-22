import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { getBlockDef } from '../../src/data/blocks';
import { BARE_CORE_BLUEPRINT } from '../../src/data/blueprints';
import { applyActiveModPacks, resetActiveMods } from '../../src/mods/modLoader';
import { ClientWorldState } from '../../src/net/clientWorldState';
import { BlockDefSchema } from '../../src/schemas/block';
import { ShipBlueprintSchema } from '../../src/schemas/blueprint';
import { ModPackSchema, type ModPack } from '../../src/schemas/mod';
import { BlueprintEditor } from '../../src/sim/blueprintEditor';
import { analyzeBlueprint } from '../../src/sim/blueprintStats';
import { CELL_SIZE_M } from '../../src/sim/constants';
import { CoopWorld } from '../../src/sim/coopWorld';
import { SQUADRON_COLORS } from '../../src/schemas/coop';
import {
  getMirroredAnchorY,
  getRotatedFootprint,
  getSlotLocalGeometry,
  overlapsSelfMirror,
} from '../../src/sim/footprint';
import { initRapier } from '../../src/sim/rapier';
import { packGridCoord } from '../../src/sim/shipTypes';
import { World } from '../../src/sim/world';

const MULTICELL_MOD: ModPack = ModPackSchema.parse({
  manifestVersion: 1,
  id: 'mod:test_multicell',
  name: 'Multi-Cell Test Pack',
  version: '1.0.0',
  author: 'test',
  description: 'Injects 2x1, 2x2, 3x1, and utility countermeasure test blocks.',
  blocks: [
    {
      id: 'nato:test_slab_2x1',
      name: 'Test 2x1 Slab',
      category: 'armor',
      shape: 'square',
      gridW: 2,
      gridH: 1,
      massT: 14,
      maxHp: 420,
      fillColor: 0x334155,
      strokeColor: 0x94a3b8,
      faction: 'nato',
      paletteGroup: 'structure',
      pointCost: 14,
    },
    {
      id: 'nato:test_bank_2x2',
      name: 'Test 2x2 Bank',
      category: 'hull',
      shape: 'square',
      gridW: 2,
      gridH: 2,
      massT: 20,
      maxHp: 600,
      fillColor: 0x1e3a5f,
      strokeColor: 0x38bdf8,
      faction: 'nato',
      paletteGroup: 'structure',
      pointCost: 22,
    },
    {
      id: 'nato:test_spine_3x1',
      name: 'Test 3x1 Spine',
      category: 'thruster',
      shape: 'square',
      gridW: 3,
      gridH: 1,
      massT: 18,
      maxHp: 300,
      thrustKN: 900,
      fillColor: 0x102045,
      strokeColor: 0x60a5fa,
      faction: 'nato',
      paletteGroup: 'propulsion',
      pointCost: 30,
    },
  ],
});

describe('Phase 1 Multi-Cell Block Architecture (1x1..3x3) & Utility Schema', () => {
  beforeAll(async () => {
    await initRapier();
  });

  afterEach(() => {
    resetActiveMods();
  });

  it('validates gridW/gridH defaults, rejects multi-cell wedges/cores, and enforces utility spec schema', () => {
    expect(getBlockDef('core:hull').gridW).toBe(1);
    expect(getBlockDef('core:hull').gridH).toBe(1);

    expect(() => BlockDefSchema.parse({
      id: 'nato:bad_wedge', name: 'Bad Wedge', category: 'hull', shape: 'wedge', gridW: 2, gridH: 1,
      massT: 2, maxHp: 50, fillColor: 0x111111, strokeColor: 0xffffff,
    })).toThrow();

    expect(() => BlockDefSchema.parse({
      id: 'nato:command', name: 'Bad Core', category: 'core', shape: 'square', gridW: 2, gridH: 2,
      massT: 6, maxHp: 200, fillColor: 0x111111, strokeColor: 0xffffff,
    })).toThrow();

    const chaff = BlockDefSchema.parse({
      id: 'nato:test_chaff', name: 'Test Chaff', category: 'utility', shape: 'square',
      massT: 3, maxHp: 80, fillColor: 0x1e293b, strokeColor: 0x38bdf8, paletteGroup: 'utility',
      utility: {
        countermeasure: {
          cooldownS: 8, durationS: 4, decoyRadius_M: 22, spoofStrength: 0.75, affects: 'missile',
        },
        radarRangeBonus_M: 40,
      },
    });
    expect(chaff.utility?.countermeasure?.cloudCount).toBe(2);
    expect(chaff.utility?.radarRangeBonus_M).toBe(40);

    expect(() => BlockDefSchema.parse({
      id: 'nato:bad_util', name: 'Bad Util', category: 'utility', shape: 'square',
      massT: 3, maxHp: 80, fillColor: 0x1e293b, strokeColor: 0x38bdf8,
    })).toThrow();
  });

  it('computes rotated footprints, local centers, spine mirroring, and self-mirror overlaps', () => {
    expect(getRotatedFootprint({ gridW: 3, gridH: 1 }, 0)).toEqual({ effW: 3, effH: 1 });
    expect(getRotatedFootprint({ gridW: 3, gridH: 1 }, 1)).toEqual({ effW: 1, effH: 3 });

    const g22 = getSlotLocalGeometry(1, 1, { gridW: 2, gridH: 2 }, 0);
    expect(g22.localX_M).toBeCloseTo(1.5 * CELL_SIZE_M, 5);
    expect(g22.localY_M).toBeCloseTo(1.5 * CELL_SIZE_M, 5);
    expect(g22.halfW_M).toBeCloseTo(CELL_SIZE_M, 5);
    expect(g22.halfH_M).toBeCloseTo(CELL_SIZE_M, 5);

    expect(getMirroredAnchorY(1, 2)).toBe(-2);
    expect(getMirroredAnchorY(-1, 3)).toBe(-1);
    expect(getMirroredAnchorY(0, 1)).toBe(0);

    expect(overlapsSelfMirror(0, 2)).toBe(true);
    expect(overlapsSelfMirror(1, 2)).toBe(false);
    expect(overlapsSelfMirror(-1, 3)).toBe(false);
    expect(overlapsSelfMirror(0, 1)).toBe(false);
  });

  it('handles multi-cell Drydock placement, spine symmetry, overwrite, sub-cell erase/pick, rect tiling & stamps', () => {
    expect(applyActiveModPacks([MULTICELL_MOD]).diagnostics[0]?.ok).toBe(true);
    const ed = new BlueprintEditor(BARE_CORE_BLUEPRINT);
    ed.autoFair = false;
    ed.mirrorSymmetry = true;

    // 3x1 spine block centered at (2, 0) -> anchor (1, 0), self-symmetric (single placement)
    ed.setActiveBlock('nato:test_spine_3x1');
    ed.brushRotation = 0;
    expect(ed.paintCell(2, 0)).toBe(true);
    expect(ed.getCells().size).toBe(2);
    expect(ed.getCells().has(packGridCoord(1, 0))).toBe(true);

    // 2x2 block centered on spine at (2, 0) must be blocked due to self-mirror overlap
    ed.setActiveBlock('nato:test_bank_2x2');
    expect(ed.paintCell(2, 0)).toBe(false);

    // 2x2 block centered at (2, 2) -> anchor (1, 1) + mirror anchor (1, -2)
    expect(ed.paintCell(2, 2)).toBe(true);
    expect(ed.getCells().has(packGridCoord(1, 1))).toBe(true);
    expect(ed.getCells().has(packGridCoord(1, -2))).toBe(true);
    expect(ed.getCells().size).toBe(4);

    // Eyedropper & erase on non-anchor sub-cell (2, 2) targets (1, 1) and its mirror (1, -2)
    expect(ed.pickCell(2, 2)).toBe(true);
    expect(ed.activeBlockId).toBe('nato:test_bank_2x2');
    expect(ed.eraseCell(2, 2)).toBe(true);
    expect(ed.getCells().size).toBe(2);

    // Rect-fill tiles 2x1 without overlapping itself
    ed.mirrorSymmetry = false;
    ed.setActiveBlock('nato:test_slab_2x1');
    ed.brushRotation = 0;
    expect(ed.fillRect(1, 1, 4, 1)).toBe(2);
    expect(ed.getCells().has(packGridCoord(1, 1))).toBe(true);
    expect(ed.getCells().has(packGridCoord(3, 1))).toBe(true);

    // Overwrite BOTH 2x1 slabs cleanly with a 2x2 block centered at (3, 2) -> anchor (2, 1) occupying x=[2..3], y=[1..2]
    ed.setActiveBlock('nato:test_bank_2x2');
    expect(ed.paintCell(3, 2)).toBe(true);
    expect(ed.getCells().has(packGridCoord(2, 1))).toBe(true);
    expect(ed.getCells().has(packGridCoord(1, 1))).toBe(false); // overlapped at (2,1)
    expect(ed.getCells().has(packGridCoord(3, 1))).toBe(false); // overlapped at (3,1)

    // Verify stats include full footprint bounds & wetted area
    const stats = analyzeBlueprint(ed.getCells());
    expect(stats.disconnectedCount).toBe(0);
    expect(stats.length_M).toBe(4 * CELL_SIZE_M); // gx 0..3
    expect(stats.beam_M).toBe(3 * CELL_SIZE_M);   // gy 0..2

    // Rotate 2x2 stamp CW & stamp at (5, 0)
    ed.selectRect(2, 1, 3, 2);
    expect(ed.copySelection()).toBe(true);
    ed.rotateActive(1);
    expect(ed.stampAt(5, 0)).toBe(1);
  });

  it('simulates multi-cell Rapier ship physics, hit-testing, fracture, debris sub-fracture, regrowth & mod overlap rejection', () => {
    expect(applyActiveModPacks([MULTICELL_MOD]).diagnostics[0]?.ok).toBe(true);

    const overlapMod: ModPack = ModPackSchema.parse({
      manifestVersion: 1,
      id: 'mod:test_overlap',
      name: 'Overlap Mod',
      version: '1.0.0',
      author: 'test',
      description: 'Should be rejected for overlapping multi-cell blocks.',
      blueprints: [{
        id: 'custom:overlap_ship',
        name: 'Overlap Ship',
        blocks: [
          { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
          { gx: 1, gy: 0, blockId: 'nato:test_slab_2x1', rotation: 0 },
          { gx: 2, gy: 0, blockId: 'core:hull', rotation: 0 }, // overlaps (2,0) of test_slab_2x1!
        ],
      }],
    });
    const rep = applyActiveModPacks([MULTICELL_MOD, overlapMod]);
    expect(rep.diagnostics[1]?.ok).toBe(false);
    expect(rep.diagnostics[1]?.error).toContain('overlapping');

    const bp = ShipBlueprintSchema.parse({
      id: 'custom:mc_frigate',
      name: 'MultiCell Frigate',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'nato:test_slab_2x1', rotation: 0 },
        { gx: 3, gy: 0, blockId: 'core:hull', rotation: 0 },
        { gx: -3, gy: 0, blockId: 'nato:test_spine_3x1', rotation: 0 },
      ],
    });

    const world = new World({ sandbox: false, mode: 'arena' });
    try {
      const ship = world.spawnShip(bp, 0, 0, 0, 'player', false);
      expect(ship.slots.length).toBe(4);
      // Hit-test far edge cell (2, 0) of 2x1 slab anchored at (1, 0)
      const hitIdx = ship.findAliveSlotAtWorldPoint(2 * CELL_SIZE_M, 0);
      expect(hitIdx).toBeGreaterThan(0);
      expect(ship.slots[hitIdx]?.def.id).toBe('nato:test_slab_2x1');

      // Destroy 2x1 slab -> detaches bow hull (3,0) into DebrisChunk!
      expect(world.destroyShipSlot(ship.id, hitIdx)).toBe(true);
      expect(world.getState().debris.length).toBe(1);
      expect(ship.getView().aliveCount).toBe(2); // core + 3x1 stern spine

      // Block regrowth of 2x1 slab with a rock at (2, 0)
      const obs = world.spawnObstacle(2 * CELL_SIZE_M, 0, 1.0);
      expect(obs.radius_M).toBe(1.0);
      for (let i = 0; i < 240; i += 1) world.advanceTick();
      expect(ship.slots[hitIdx]?.alive).toBe(false);
    } finally {
      world.dispose();
    }

    // Co-op snapshot round-trip preserves multi-cell local centers without wire changes
    const coop = new CoopWorld({ worldSeed: 909, realmId: 'mc_test' });
    const client = new ClientWorldState();
    try {
      const p1 = { playerToken: 'mc1', callsign: 'MC1', colorHex: SQUADRON_COLORS[0]!.hex };
      coop.connectPlayer(p1);
      coop.getProgression().awardCredits(5000, 'test', 0);
      coop.getProgression().recordEnemyBlockDestroyed('nato:test_slab_2x1', true, 0);
      coop.getProgression().unlockBlock('nato:test_slab_2x1', 0, 'MC1');
      const coopShipBp = ShipBlueprintSchema.parse({
        id: 'custom:mc_coop',
        name: 'MC Coop',
        blocks: [
          { gx: 0, gy: 0, blockId: 'coalition:command', rotation: 0 },
          { gx: 1, gy: 0, blockId: 'nato:test_slab_2x1', rotation: 0 },
        ],
      });
      expect(coop.executeCommand(p1.playerToken, { type: 'replace_flagship', blueprint: coopShipBp })).toBe(true);
      client.applyWelcome(coop.buildWelcomeMessage(p1.playerToken, [MULTICELL_MOD]) as never);
      const built = coop.buildSnapshotMessage(new Map(), new Map(), 1, 0, p1.playerToken);
      expect(built.msg.type).toBe('snapshot');
      if (built.msg.type === 'snapshot') client.applySnapshot(built.msg, 100);
      const evaluated = client.evaluate(100);
      const slabSlot = evaluated.flagship?.slots.find((sl) => sl.def.id === 'nato:test_slab_2x1');
      expect(slabSlot?.effW).toBe(2);
      expect(slabSlot?.effH).toBe(1);
      expect(slabSlot?.localX_M).toBeCloseTo(1.5 * CELL_SIZE_M, 5);
    } finally {
      coop.dispose();
    }
  });
});
