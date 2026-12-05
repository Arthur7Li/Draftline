import { beforeAll, describe, expect, it } from 'vitest';
import {
  CORVETTE_MK1_BLUEPRINT,
  FRIGATE_ARTILLERY_BLUEPRINT,
  GUNBOAT_STRIKER_BLUEPRINT,
  TARGET_BARGE_BLUEPRINT,
} from '../../src/data/blueprints';
import { ShipBlueprintSchema } from '../../src/schemas/blueprint';
import { FIXED_DT, REGROW_COOLDOWN_S } from '../../src/sim/constants';
import { initRapier } from '../../src/sim/rapier';
import { World } from '../../src/sim/world';

function totalHp(slots: readonly { readonly alive: boolean; readonly hp: number }[]): number {
  let sum = 0;
  for (let i = 0; i < slots.length; i += 1) {
    const s = slots[i];
    if (s !== undefined && s.alive) sum += s.hp;
  }
  return sum;
}

describe('M3 Fleet AI: State Transitions, Friendly-Fire Option, Cover & 24-Ship Skirmish', () => {
  beforeAll(async () => {
    await initRapier();
  });

  it('transitions across Approach, Orbit, Kite, and Regroup -> Reconstruct -> Re-Engage', () => {
    const world = new World(401);
    try {
      const frigate = world.spawnShip(FRIGATE_ARTILLERY_BLUEPRINT, 0, 0, 0, 'player', true, 1);

      // Far range (140 m > 1.22 * ~62 m) -> Approach
      const farEnemy = world.spawnShip(TARGET_BARGE_BLUEPRINT, 140, 0, 0, 'enemy', false);
      world.advanceTick();
      expect(frigate.getView().aiState).toBe('approach');
      world.removeShip(farEnemy.id);

      // Sweet spot (60 m) -> Orbit
      const midEnemy = world.spawnShip(TARGET_BARGE_BLUEPRINT, 60, 0, 0, 'enemy', false);
      world.advanceTick();
      expect(frigate.getView().aiState).toBe('orbit');
      world.removeShip(midEnemy.id);

      // Too close (30 m < 0.68 * ~62 m) -> Kite
      world.spawnShip(TARGET_BARGE_BLUEPRINT, 30, 0, 0, 'enemy', false);
      world.advanceTick();
      expect(frigate.getView().aiState).toBe('kite');
    } finally {
      world.dispose();
    }

    // Regroup -> Reconstruct -> Re-engage test on a nimble 25-block Gunboat Striker
    const regroupWorld = new World(4012);
    try {
      const gunboat = regroupWorld.spawnShip(GUNBOAT_STRIKER_BLUEPRINT, 0, 0, 0, 'player', true, 1);
      const enemy = regroupWorld.spawnShip(TARGET_BARGE_BLUEPRINT, 45, 0, 0, 'enemy', false);

      // Destroy 10 bow/sponson blocks (keeping 15/25 = 60% < 65% and both thrusters + autocannons)
      const coordsToBreak: readonly [number, number][] = [
        [3, -1],
        [3, 0],
        [3, 1],
        [2, -1],
        [2, 0],
        [2, 1],
        [1, -2],
        [1, 2],
        [0, -2],
        [0, 2],
      ];
      for (const [gx, gy] of coordsToBreak) {
        const idx = gunboat.findAliveSlotAtWorldPoint(gx * 2, gy * 2);
        expect(idx).toBeGreaterThan(0);
        regroupWorld.destroyShipSlot(gunboat.id, idx);
      }
      expect(gunboat.getView().aliveCount).toBe(15);

      const startDist = Math.hypot(
        enemy.getView().x_M - gunboat.getView().x_M,
        enemy.getView().y_M - gunboat.getView().y_M,
      );

      for (let i = 0; i < 90; i += 1) {
        regroupWorld.advanceTick();
      }
      expect(gunboat.getView().aiState).toBe('regroup');
      const fleeDist = Math.hypot(
        enemy.getView().x_M - gunboat.getView().x_M,
        enemy.getView().y_M - gunboat.getView().y_M,
      );
      expect(fleeDist).toBeGreaterThan(startDist + 3);

      // Wait through cooldown (3.0 s) + regrowth (10 * 0.3 s = 3.0 s) to reach >= 88% (22/25)
      const regrowTicks = Math.ceil((REGROW_COOLDOWN_S + 2.6) / FIXED_DT);
      for (let i = 0; i < regrowTicks; i += 1) {
        regroupWorld.advanceTick();
      }
      expect(gunboat.getView().aliveCount).toBeGreaterThanOrEqual(22);
      expect(gunboat.getView().aiState === 'approach' || gunboat.getView().aiState === 'orbit').toBe(
        true,
      );
    } finally {
      regroupWorld.dispose();
    }
  });

  it('skips friendly fire by default while supporting M4+ hardcore friendlyFire: true', () => {
    const shooterBp = ShipBlueprintSchema.parse({
      id: 'core:ff_shooter',
      name: 'FF Shooter',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'core:turret_autocannon', rotation: 0 },
      ],
    });

    // Default M3: friendlyFire = false
    const defaultWorld = new World(402);
    try {
      defaultWorld.spawnShip(shooterBp, 0, 0, 0, 'player', false);
      const allyVanguard = defaultWorld.spawnShip(TARGET_BARGE_BLUEPRINT, 18, 0, 0, 'player', false);
      const enemy = defaultWorld.spawnShip(TARGET_BARGE_BLUEPRINT, 40, 0, 0, 'enemy', false);

      const initialAllyHp = totalHp(allyVanguard.slots);
      const initialEnemyHp = totalHp(enemy.slots);

      defaultWorld.enqueueCommand({ type: 'set_aim', worldX_M: 40, worldY_M: 0 });
      defaultWorld.enqueueCommand({ type: 'set_firing', firing: true });
      for (let i = 0; i < 45; i += 1) {
        defaultWorld.advanceTick();
      }

      expect(totalHp(allyVanguard.slots)).toBe(initialAllyHp);
      expect(totalHp(enemy.slots)).toBeLessThan(initialEnemyHp);
    } finally {
      defaultWorld.dispose();
    }

    // M4+ Hardcore/Realistic Mode contract: friendlyFire = true
    const hardcoreWorld = new World({ seed: 402, friendlyFire: true });
    try {
      hardcoreWorld.spawnShip(shooterBp, 0, 0, 0, 'player', false);
      const allyVanguard = hardcoreWorld.spawnShip(TARGET_BARGE_BLUEPRINT, 18, 0, 0, 'player', false);
      const initialAllyHp = totalHp(allyVanguard.slots);

      hardcoreWorld.enqueueCommand({ type: 'set_aim', worldX_M: 40, worldY_M: 0 });
      hardcoreWorld.enqueueCommand({ type: 'set_firing', firing: true });
      for (let i = 0; i < 25; i += 1) {
        hardcoreWorld.advanceTick();
      }

      expect(totalHp(allyVanguard.slots)).toBeLessThan(initialAllyHp);
    } finally {
      hardcoreWorld.dispose();
    }
  });

  it('holds fire behind rock cover while steering to clear the obstacle', () => {
    const world = new World(403);
    try {
      const corvette = world.spawnShip(CORVETTE_MK1_BLUEPRINT, 0, 0, 0, 'player', true, 1);
      world.spawnObstacle(22, 0, 6.0);
      const enemy = world.spawnShip(TARGET_BARGE_BLUEPRINT, 48, 0, 0, 'enemy', false);
      const initialEnemyHp = totalHp(enemy.slots);

      for (let i = 0; i < 30; i += 1) {
        world.advanceTick();
        expect(world.getState().projectiles.length).toBe(0);
      }

      expect(totalHp(enemy.slots)).toBe(initialEnemyHp);
      expect(Math.abs(corvette.getView().angvelRadS)).toBeGreaterThan(0.05);
    } finally {
      world.dispose();
    }
  });

  it('simulates a 24-ship (12v12) mixed fleet skirmish deterministically and disposes cleanly', () => {
    const runSkirmish = (): {
      readonly tick: number;
      readonly shipCount: number;
      readonly debrisCount: number;
      readonly summary: readonly { id: number; x: number; y: number; alive: number }[];
    } => {
      const world = new World(777);
      try {
        world.spawnObstacle(0, -34, 6.5);
        world.spawnObstacle(8, 38, 7.0);
        world.enqueueCommand({ type: 'spawn_skirmish_wave', perSideCount: 12 });
        world.drainCommands();
        expect(world.getState().ships.length).toBe(24);

        for (let i = 0; i < 300; i += 1) {
          world.advanceTick();
        }

        const state = world.getState();
        return {
          tick: state.tick,
          shipCount: state.ships.length,
          debrisCount: state.debris.length,
          summary: state.ships.map((s) => ({
            id: s.id,
            x: s.x_M,
            y: s.y_M,
            alive: s.aliveCount,
          })),
        };
      } finally {
        world.dispose();
      }
    };

    const runA = runSkirmish();
    const runB = runSkirmish();

    expect(runA).toEqual(runB);
    expect(runA.tick).toBe(300);
    expect(runA.shipCount).toBeGreaterThan(0);
    // Confirm actual combat occurred (some ships took damage or fractured)
    const damagedShips = runA.summary.filter((s) => s.alive < 25).length;
    expect(damagedShips + (24 - runA.shipCount) + runA.debrisCount).toBeGreaterThan(0);
  }, 15000);
});
