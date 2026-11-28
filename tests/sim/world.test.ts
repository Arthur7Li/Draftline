import { beforeAll, describe, expect, it } from 'vitest';
import { FIXED_DT } from '../../src/sim/constants';
import { getRapier, initRapier } from '../../src/sim/rapier';
import { World } from '../../src/sim/world';

describe('Headless World & Rapier2D unit consistency', () => {
  beforeAll(async () => {
    await initRapier();
  });

  it('runs in a pure headless Node environment without DOM globals', () => {
    expect(typeof window).toBe('undefined');
    expect(typeof document).toBe('undefined');
  });

  it('handles pause, single-step, and reset commands deterministically', () => {
    const world = new World(99);
    try {
      expect(world.advanceTick()).toBe(true);
      expect(world.getState().tick).toBe(1);
      expect(world.getState().simTimeS).toBeCloseTo(FIXED_DT, 8);

      world.enqueueCommand({ type: 'set_paused', paused: true });
      expect(world.advanceTick()).toBe(false);
      expect(world.getState().paused).toBe(true);
      expect(world.getState().tick).toBe(1);

      world.enqueueCommand({ type: 'step_once' });
      expect(world.advanceTick()).toBe(true);
      expect(world.getState().tick).toBe(2);
      expect(world.getState().paused).toBe(true);

      // Should remain paused after single-step completes
      expect(world.advanceTick()).toBe(false);
      expect(world.getState().tick).toBe(2);

      world.enqueueCommand({ type: 'reset_world', seed: 777 });
      world.drainCommands();
      expect(world.getState().tick).toBe(0);
      expect(world.getState().simTimeS).toBe(0);
      expect(world.getState().paused).toBe(false);
      expect(world.getState().seed).toBe(777);
    } finally {
      world.dispose();
    }
  });

  it('matches (m, t, s -> kN) dynamics for a 100 t body under 200 kN thrust and cleans up cleanly', () => {
    const RAPIER = getRapier();
    const world = new World(1);
    try {
      const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(0, 0)
        .setLinearDamping(0)
        .setAngularDamping(0);
      const body = world.createDynamicBody(bodyDesc);

      // 2.0 m x 2.0 m block (half-extents 1.0 m x 1.0 m -> area 4.0 m^2).
      // Density 25.0 t/m^2 yields 100.0 t total mass.
      const colliderDesc = RAPIER.ColliderDesc.cuboid(1.0, 1.0).setDensity(25.0);
      world.createCollider(colliderDesc, body);

      expect(body.mass()).toBeCloseTo(100.0, 3);
      expect(world.getState().bodyCount).toBe(1);
      expect(world.getState().colliderCount).toBe(1);

      // Apply 200 kN along +X for 60 fixed ticks (1.0 s) -> a = 2.0 m/s^2 -> v = 2.0 m/s
      for (let i = 0; i < 60; i += 1) {
        body.resetForces(true);
        body.addForce({ x: 200.0, y: 0.0 }, true);
        world.advanceTick();
      }

      expect(world.getState().tick).toBe(60);
      expect(world.getState().simTimeS).toBeCloseTo(1.0, 6);
      expect(body.linvel().x).toBeCloseTo(2.0, 2);
      expect(body.linvel().y).toBeCloseTo(0.0, 6);
      // Analytical displacement 0.5 * a * t^2 = 1.0 m (Rapier discrete step yields ~1.004 m)
      expect(body.translation().x).toBeCloseTo(1.0, 2);

      world.removeBody(body);
      expect(world.getState().bodyCount).toBe(0);
      expect(world.getState().colliderCount).toBe(0);
    } finally {
      world.dispose();
    }
  });
});
