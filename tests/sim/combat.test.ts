import { beforeAll, describe, expect, it } from 'vitest';
import { CORVETTE_MK1_BLUEPRINT, TARGET_BARGE_BLUEPRINT } from '../../src/data/blueprints';
import { ShipBlueprintSchema } from '../../src/schemas/blueprint';
import { initRapier } from '../../src/sim/rapier';
import { World } from '../../src/sim/world';

function totalShipHp(slots: readonly { readonly alive: boolean; readonly hp: number }[]): number {
  let sum = 0;
  for (let i = 0; i < slots.length; i += 1) {
    const s = slots[i];
    if (s !== undefined && s.alive) {
      sum += s.hp;
    }
  }
  return sum;
}

describe('M2 Combat: Turrets, Swept Raycast Projectiles, Splash & Cover', () => {
  beforeAll(async () => {
    await initRapier();
  });

  it('ignores owner ship hull colliders while damaging an enemy ship downrange', () => {
    const world = new World(301);
    try {
      // Player corvette turrets sit behind its own bow blocks; enemy barge sits directly downrange
      const player = world.spawnShip(CORVETTE_MK1_BLUEPRINT, 0, 0, 0, 'player');
      const target = world.spawnShip(TARGET_BARGE_BLUEPRINT, 36, 0, Math.PI * 0.5, 'enemy');

      const initialPlayerHp = totalShipHp(player.slots);
      const initialTargetHp = totalShipHp(target.slots);

      world.enqueueCommand({ type: 'set_aim', worldX_M: 36, worldY_M: 0 });
      world.enqueueCommand({ type: 'set_firing', firing: true });

      for (let i = 0; i < 60; i += 1) {
        world.advanceTick();
      }

      // Shooter never hits its own bow blocks
      expect(player.getView().aliveCount).toBe(61);
      expect(totalShipHp(player.slots)).toBe(initialPlayerHp);

      // Enemy barge took substantial damage
      expect(totalShipHp(target.slots)).toBeLessThan(initialTargetHp);
    } finally {
      world.dispose();
    }
  });

  it('depletes block HP with autocannon fire and triggers BFS pontoon fracture', () => {
    const singleAutocannonShooter = ShipBlueprintSchema.parse({
      id: 'core:test_ac_platform',
      name: 'AC Test Platform',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'core:turret_autocannon', rotation: 0 },
      ],
    });

    const world = new World(302);
    try {
      world.spawnShip(singleAutocannonShooter, 0, 0, 0, 'player');
      // Target barge rotated 0 rad: port strut (0, -2) is at world (30, -4)
      const target = world.spawnShip(TARGET_BARGE_BLUEPRINT, 30, 0, 0, 'enemy');
      const initialCount = target.getView().aliveCount;
      expect(initialCount).toBe(29);

      // Aim directly at port strut (30, -4)
      world.enqueueCommand({ type: 'set_aim', worldX_M: 30, worldY_M: -4 });
      world.enqueueCommand({ type: 'set_firing', firing: true });

      let fractured = false;
      for (let i = 0; i < 120; i += 1) {
        world.advanceTick();
        if (world.getState().debris.length > 0) {
          fractured = true;
          break;
        }
      }

      expect(fractured).toBe(true);
      expect(target.getView().aliveCount).toBeLessThan(initialCount);
    } finally {
      world.dispose();
    }
  });

  it('applies 127mm HE cannon recoil, target knockback impulse, and radial splash damage', () => {
    const singleCannonShooter = ShipBlueprintSchema.parse({
      id: 'core:test_cannon_platform',
      name: 'Cannon Test Platform',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'core:turret_cannon', rotation: 0 },
      ],
    });

    const world = new World(303);
    try {
      const shooter = world.spawnShip(singleCannonShooter, 0, 0, 0, 'player');
      // Rotation 0 presents the 3-block stern citadel wall (-2, -1..+1) facing the shooter
      const target = world.spawnShip(TARGET_BARGE_BLUEPRINT, 24, 0, 0, 'enemy');

      world.enqueueCommand({ type: 'set_aim', worldX_M: 24, worldY_M: 0 });
      world.enqueueCommand({ type: 'set_firing', firing: true });

      // Step 2 ticks so cannon fires once, then stop firing to isolate single salvo recoil & splash
      world.advanceTick();
      world.advanceTick();
      expect(shooter.getView().vx_MS).toBeLessThan(-0.5);

      world.enqueueCommand({ type: 'set_firing', firing: false });
      for (let i = 0; i < 40; i += 1) {
        world.advanceTick();
      }

      // Target received positive knockback impulse along +X
      expect(target.getView().vx_MS).toBeGreaterThan(0.05);

      // Multiple adjacent blocks took radial splash damage (hp < maxHp or destroyed)
      let damagedCount = 0;
      for (let i = 0; i < target.slots.length; i += 1) {
        const s = target.slots[i];
        if (s !== undefined && (!s.alive || s.hp < s.def.maxHp)) {
          damagedCount += 1;
        }
      }
      expect(damagedCount).toBeGreaterThanOrEqual(3);
    } finally {
      world.dispose();
    }
  });

  it('blocks projectiles cleanly when a static rock island provides cover', () => {
    const world = new World(304);
    try {
      world.spawnShip(CORVETTE_MK1_BLUEPRINT, 0, 0, 0, 'player');
      const target = world.spawnShip(TARGET_BARGE_BLUEPRINT, 46, 0, Math.PI * 0.5, 'enemy');
      world.spawnObstacle(22, 0, 5.5);

      const initialTargetHp = totalShipHp(target.slots);

      world.enqueueCommand({ type: 'set_aim', worldX_M: 46, worldY_M: 0 });
      world.enqueueCommand({ type: 'set_firing', firing: true });

      for (let i = 0; i < 90; i += 1) {
        world.advanceTick();
      }

      expect(target.getView().aliveCount).toBe(29);
      expect(totalShipHp(target.slots)).toBe(initialTargetHp);
    } finally {
      world.dispose();
    }
  });
});
