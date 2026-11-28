import { beforeAll, describe, expect, it } from 'vitest';
import { CORVETTE_MK1_BLUEPRINT, GUNBOAT_STRIKER_BLUEPRINT, TARGET_BARGE_BLUEPRINT } from '../../src/data/blueprints';
import { ShipBlueprintSchema } from '../../src/schemas/blueprint';
import { ARENA_HALF_HEIGHT_M, ARENA_HALF_WIDTH_M, FIXED_DT, REGROW_COOLDOWN_S } from '../../src/sim/constants';
import { initRapier } from '../../src/sim/rapier';
import { World } from '../../src/sim/world';

describe('M3.5 Arena Perimeter, Regrowth Overlap Guard & Hull Revision Caching', () => {
  beforeAll(async () => {
    await initRapier();
  });

  it('physically confines ships and intercepts projectiles inside bounded Arena perimeter walls', () => {
    const sandboxWorld = new World({ seed: 501, sandbox: true });
    try {
      const bounds = sandboxWorld.getState().arenaBounds;
      expect(bounds?.halfWidth_M).toBe(ARENA_HALF_WIDTH_M);
      expect(bounds?.halfHeight_M).toBe(ARENA_HALF_HEIGHT_M);
    } finally {
      sandboxWorld.dispose();
    }

    const shooterBp = ShipBlueprintSchema.parse({
      id: 'core:wall_shooter',
      name: 'Wall Shooter',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'core:turret_autocannon', rotation: 0 },
        { gx: -1, gy: 0, blockId: 'core:thruster', rotation: 0 },
      ],
    });

    const world = new World(502);
    try {
      world.setArenaBounds(45, 35, 6);
      const ship = world.spawnShip(shooterBp, 34, 0, 0, 'player', false);

      // Thrust straight into the East wall and fire shots directly into the East wall
      world.enqueueCommand({ type: 'set_helm', throttle: 1, turn: 0 });
      world.enqueueCommand({ type: 'set_aim', worldX_M: 100, worldY_M: 0 });
      world.enqueueCommand({ type: 'set_firing', firing: true });

      let observedBurst = false;
      for (let i = 0; i < 180; i += 1) {
        world.advanceTick();
        const state = world.getState();
        if (state.impactBursts.length > 0) observedBurst = true;
        for (let b = 0; b < state.impactBursts.length; b += 1) {
          const burst = state.impactBursts[b];
          if (burst !== undefined) {
            expect(burst.x_M).toBeLessThanOrEqual(45.5);
          }
        }
      }

      expect(observedBurst).toBe(true);
      expect(ship.getView().x_M).toBeLessThan(45);
      expect(Math.abs(ship.getView().y_M)).toBeLessThan(35);
    } finally {
      world.dispose();
    }
  });

  it('steers AI ships inward along Arena perimeter walls during Kite/Regroup', () => {
    const world = new World(503);
    try {
      world.setArenaBounds(80, 60, 6);
      // Place AI ship close to East wall while an enemy approaches from West -> would flee East without wall steering
      const runner = world.spawnShip(GUNBOAT_STRIKER_BLUEPRINT, 62, 0, 0, 'player', true, 1);
      world.spawnShip(TARGET_BARGE_BLUEPRINT, 20, 0, 0, 'enemy', false);

      // Damage runner into 'regroup' (< 65% blocks) so it tries to retreat away from enemy (+X toward East wall)
      const toBreak: readonly [number, number][] = [
        [3, -1], [3, 0], [3, 1],
        [2, -1], [2, 0], [2, 1],
        [1, -2], [1, 2], [0, -2], [0, 2],
      ];
      for (const [gx, gy] of toBreak) {
        const idx = runner.findAliveSlotAtWorldPoint(runner.getView().x_M + gx * 2, gy * 2);
        expect(idx).toBeGreaterThan(0);
        world.destroyShipSlot(runner.id, idx);
      }

      for (let i = 0; i < 150; i += 1) {
        world.advanceTick();
        const v = runner.getView();
        expect(Math.abs(v.x_M)).toBeLessThan(80);
        expect(Math.abs(v.y_M)).toBeLessThan(60);
      }
    } finally {
      world.dispose();
    }
  });

  it('defers regrowing a missing block while a rock obstacle overlaps its cell, then regrows once clear', () => {
    const world = new World(504);
    try {
      const ship = world.spawnShip(CORVETTE_MK1_BLUEPRINT, 0, 0, 0, 'player', false);
      // Destroy bow block (5, 0) located at world (10, 0)
      const bowIdx = ship.findAliveSlotAtWorldPoint(10, 0);
      expect(bowIdx).toBeGreaterThan(0);
      expect(world.destroyShipSlot(ship.id, bowIdx)).toBe(true);
      expect(ship.getView().aliveCount).toBe(60);

      // Pin ship stationary and place a fixed rock right on top of missing cell (10, 0)
      ship.body.setLinvel({ x: 0, y: 0 }, true);
      ship.body.setAngvel(0, true);
      world.spawnObstacle(10, 0, 1.8);

      // Advance well past regrowth cooldown -> missing cell must remain blocked (60/61)
      const waitTicks = Math.ceil((REGROW_COOLDOWN_S + 1.5) / FIXED_DT);
      for (let i = 0; i < waitTicks; i += 1) {
        ship.body.setTranslation({ x: 0, y: 0 }, true);
        ship.body.setRotation(0, true);
        ship.body.setLinvel({ x: 0, y: 0 }, true);
        ship.body.setAngvel(0, true);
        world.advanceTick();
      }
      expect(ship.getView().aliveCount).toBe(60);

      // Translate ship clear of the rock -> missing cell regrows promptly
      ship.body.setTranslation({ x: -30, y: 0 }, true);
      for (let i = 0; i < 10; i += 1) {
        world.advanceTick();
      }
      expect(ship.getView().aliveCount).toBe(61);
    } finally {
      world.dispose();
    }
  });

  it('keeps hullRevision stable across pure movement/turret aim and bumps on damage/fracture/regrow', () => {
    const world = new World(505);
    try {
      const ship = world.spawnShip(CORVETTE_MK1_BLUEPRINT, 0, 0, 0, 'player', false);
      const initialRev = ship.getView().hullRevision;

      // Pure thrust + turning turret aim -> hullRevision must NOT change
      world.enqueueCommand({ type: 'set_helm', throttle: 1, turn: 0.4 });
      world.enqueueCommand({ type: 'set_aim', worldX_M: 40, worldY_M: 50 });
      for (let i = 0; i < 30; i += 1) {
        world.advanceTick();
      }
      expect(ship.getView().hullRevision).toBe(initialRev);

      // Damage increments hullRevision
      const targetSlot = ship.slots.find((s) => s.gx === 5 && s.gy === 0)?.index ?? 1;
      world.damageShipSlot(ship.id, targetSlot, 10);
      const afterDmgRev = ship.getView().hullRevision;
      expect(afterDmgRev).toBeGreaterThan(initialRev);

      // Destroy slot increments hullRevision
      world.destroyShipSlot(ship.id, targetSlot);
      const afterDestroyRev = ship.getView().hullRevision;
      expect(afterDestroyRev).toBeGreaterThan(afterDmgRev);

      // Wait through cooldown + regrowth + 0.35 s flash expiry -> bumps on regrow and on flash end
      const fullRegrowTicks = Math.ceil((REGROW_COOLDOWN_S + 1.0) / FIXED_DT);
      for (let i = 0; i < fullRegrowTicks; i += 1) {
        world.advanceTick();
      }
      expect(ship.getView().aliveCount).toBe(61);
      expect(ship.getView().hullRevision).toBeGreaterThanOrEqual(afterDestroyRev + 2);
    } finally {
      world.dispose();
    }
  });
});
