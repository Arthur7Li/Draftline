import { beforeAll, describe, expect, it } from 'vitest';
import {
  FACTION_METAS,
  getBlockDef,
  getFactionPaletteBlocks,
  PALETTE_GROUPS,
} from '../../src/data/blocks';
import {
  AEGIS_DESTROYER_BLUEPRINT,
  BARE_CORE_BLUEPRINT,
  BUILTIN_BLUEPRINTS,
  VISBY_STEALTH_BLUEPRINT,
  ZUMWALT_RAIL_BLUEPRINT,
} from '../../src/data/blueprints';
import { TARGET_BARGE_BLUEPRINT } from '../../src/data/blueprints';
import { ShipBlueprintSchema } from '../../src/schemas/blueprint';
import { FactionMetaSchema } from '../../src/schemas/faction';
import { BlueprintEditor } from '../../src/sim/blueprintEditor';
import { analyzeBlueprint } from '../../src/sim/blueprintStats';
import { getRotatedFootprint, hasBlueprintOverlapOrDisconnect } from '../../src/sim/footprint';
import { initRapier } from '../../src/sim/rapier';
import { packGridCoord } from '../../src/sim/shipTypes';
import { World } from '../../src/sim/world';

describe('M4a.5 3-Faction Registry, Faction 1 NATO Arsenal & Ordnance Mechanics', () => {
  beforeAll(async () => {
    await initRapier();
  });

  it('validates 3 campaign factions, 18 NATO blocks, and all showcase NATO blueprints', () => {
    expect(FACTION_METAS.map((f) => f.id)).toEqual(['nato', 'soviet', 'east_asia']);
    for (const meta of FACTION_METAS) {
      expect(() => FactionMetaSchema.parse(meta)).not.toThrow();
    }
    expect(FACTION_METAS.find((f) => f.id === 'nato')?.available).toBe(true);
    expect(FACTION_METAS.find((f) => f.id === 'soviet')?.available).toBe(true);
    expect(FACTION_METAS.find((f) => f.id === 'east_asia')?.available).toBe(true);

    const natoPalette = getFactionPaletteBlocks('nato');
    expect(natoPalette.length).toBe(33); // + core:command = 34 blocks total
    expect(getBlockDef('core:command').emblem).toBe('aegis_core');

    for (const grp of PALETTE_GROUPS) {
      expect(getFactionPaletteBlocks('nato', grp.id).length).toBeGreaterThanOrEqual(2);
    }

    for (const bp of BUILTIN_BLUEPRINTS) {
      const integrity = hasBlueprintOverlapOrDisconnect(bp.blocks, (id) => getBlockDef(id));
      expect(integrity, `${bp.name} integrity`).toEqual({ unknown: false, overlap: false, disconnected: false });
      const ed = new BlueprintEditor(bp);
      const stats = ed.getAnalysis();
      expect(stats.disconnectedCount, `${bp.name} has disconnected blocks`).toBe(0);
      expect(stats.comY_M).toBeCloseTo(0, 3);
    }

    const aegisCells = AEGIS_DESTROYER_BLUEPRINT.blocks.reduce((sum, blk) => {
      const fp = getRotatedFootprint(getBlockDef(blk.blockId), blk.rotation);
      return sum + fp.effW * fp.effH;
    }, 0);
    expect(VISBY_STEALTH_BLUEPRINT.blocks.length).toBeGreaterThan(35);
    expect(ZUMWALT_RAIL_BLUEPRINT.blocks.length).toBeGreaterThan(50);
    expect(aegisCells).toBeGreaterThanOrEqual(75);
  });

  it('fires 360-deg omni VLS Harpoon homing salvos and Mk 32 triple torpedo spreads', () => {
    const vlsShipBp = ShipBlueprintSchema.parse({
      id: 'nato:test_vls',
      name: 'VLS Test',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'nato:vls_harpoon', rotation: 0 },
      ],
    });
    const torpShipBp = ShipBlueprintSchema.parse({
      id: 'nato:test_torp',
      name: 'Torp Test',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'nato:torpedo_mk32', rotation: 0 },
      ],
    });

    // VLS fires omni-directionally without barrel wait and homes onto off-axis enemy target
    const world = new World(701);
    try {
      world.spawnShip(vlsShipBp, 0, 0, 0, 'player', false);
      const enemy = world.spawnShip(TARGET_BARGE_BLUEPRINT, 10, 55, 0, 'enemy', false);
      const initialEnemyHp = enemy.slots.reduce((sum, s) => sum + (s.alive ? s.hp : 0), 0);

      // Aim 45 degrees off initial bow -> omniFire should launch 2 missiles immediately on tick 1
      world.enqueueCommand({ type: 'set_aim', worldX_M: 45, worldY_M: 45 });
      world.enqueueCommand({ type: 'set_firing', firing: true });
      world.advanceTick();
      expect(world.getState().projectiles.length).toBe(2);
      expect(world.getState().projectiles[0]?.style).toBe('missile');

      world.enqueueCommand({ type: 'set_firing', firing: false });
      for (let i = 0; i < 110; i += 1) {
        world.advanceTick();
      }
      const afterEnemyHp = enemy.slots.reduce((sum, s) => sum + (s.alive ? s.hp : 0), 0);
      expect(afterEnemyHp).toBeLessThan(initialEnemyHp);
    } finally {
      world.dispose();
    }

    // Triple Torpedo launches 3-torpedo spread in one trigger
    const torpWorld = new World(702);
    try {
      torpWorld.spawnShip(torpShipBp, 0, 0, 0, 'player', false);
      torpWorld.enqueueCommand({ type: 'set_aim', worldX_M: 100, worldY_M: 0 });
      torpWorld.enqueueCommand({ type: 'set_firing', firing: true });
      torpWorld.advanceTick();
      expect(torpWorld.getState().projectiles.length).toBe(3);
      expect(torpWorld.getState().projectiles[0]?.style).toBe('torpedo');
    } finally {
      torpWorld.dispose();
    }
  });

  it('autonomously tracks and intercepts inbound enemy Harpoons with Mk 15 Phalanx CIWS', () => {
    const pdDefenderBp = ShipBlueprintSchema.parse({
      id: 'nato:pd_defender',
      name: 'Phalanx Defender',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'nato:ciws_phalanx', rotation: 0 },
        { gx: 0, gy: -1, blockId: 'nato:ciws_phalanx', rotation: 3 },
        { gx: 0, gy: 1, blockId: 'nato:ciws_phalanx', rotation: 1 },
      ],
    });
    const attackerBp = ShipBlueprintSchema.parse({
      id: 'nato:vls_attacker',
      name: 'VLS Attacker',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: -1, gy: 0, blockId: 'nato:vls_harpoon', rotation: 2 },
      ],
    });

    const world = new World(703);
    try {
      const defender = world.spawnShip(pdDefenderBp, 0, 0, 0, 'player', false);
      const attacker = world.spawnShip(attackerBp, 65, 0, Math.PI, 'enemy', false);
      // Defender does NOT press fire — Phalanx PD must activate automatically!
      attacker.fireInput = true;
      attacker.aimWorldX_M = 0;
      attacker.aimWorldY_M = 0;

      // Let attacker launch one 2-missile salvo, then stop firing so we measure exact interception
      world.advanceTick();
      attacker.fireInput = false;
      expect(world.getState().projectiles.filter((p) => p.style === 'missile').length).toBe(2);

      let sawCiwsFire = false;
      for (let i = 0; i < 95; i += 1) {
        world.advanceTick();
        if (world.getState().projectiles.some((p) => p.style === 'ciws_tracer')) {
          sawCiwsFire = true;
        }
      }

      expect(sawCiwsFire).toBe(true);
      expect(defender.getView().aliveCount).toBe(4); // Zero hull damage from intercepted salvo
    } finally {
      world.dispose();
    }
  });

  it('supports lateral Azimuth Bow Thrusters, Glacis Wedge Auto-Fairing & Tab category cycling', () => {
    const ed = new BlueprintEditor(BARE_CORE_BLUEPRINT);
    ed.cyclePaletteGroup(1);
    expect(ed.activeGroup).toBe('propulsion');
    ed.selectGroupSlot(2); // 3rd propulsion block -> nato:thruster_azimuth
    expect(ed.activeBlockId).toBe('nato:thruster_azimuth');

    ed.setActiveBlock('core:hull');
    ed.mirrorSymmetry = false;
    ed.fillRect(-1, -1, 1, 1);
    ed.setActiveBlock('nato:armor_wedge');
    ed.paintCell(2, -1); // Auto-fair Port-Bow glacis wedge -> rot 0
    expect(ed.getCells().get(packGridCoord(2, -1))?.rotation).toBe(0);

    const shipBp = ShipBlueprintSchema.parse({
      id: 'nato:az_pivot',
      name: 'Azimuth Test',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'core:hull', rotation: 0 },
        { gx: 2, gy: 0, blockId: 'core:hull', rotation: 0 },
        { gx: 2, gy: -1, blockId: 'nato:thruster_azimuth', rotation: 3 },
      ],
    });
    const stats = analyzeBlueprint(new BlueprintEditor(shipBp).getCells());
    expect(stats.turnAuthorityKNM).toBeGreaterThan(350);
    expect(stats.forwardThrustKN).toBeCloseTo(0, 4);

    // Confirm lateral azimuth thruster spins ship cleanly on zero-speed turn input without firing on forward throttle
    const world = new World(704);
    try {
      const ship = world.spawnShip(shipBp, 0, 0, 0, 'player', false);
      world.enqueueCommand({ type: 'set_helm', throttle: 1, turn: 0 });
      world.advanceTick();
      expect(Math.abs(ship.slots.find((s) => s.def.id === 'nato:thruster_azimuth')?.thrustRatio ?? 1)).toBeLessThan(1e-3);

      world.enqueueCommand({ type: 'set_helm', throttle: 0, turn: 1 });
      for (let i = 0; i < 30; i += 1) {
        world.advanceTick();
      }
      expect(Math.abs(ship.getView().angvelRadS)).toBeGreaterThan(0.4);
    } finally {
      world.dispose();
    }
  });
});
