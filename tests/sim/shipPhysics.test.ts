import { beforeAll, describe, expect, it } from 'vitest';
import { CORVETTE_MK1_BLUEPRINT } from '../../src/data/blueprints';
import { initRapier } from '../../src/sim/rapier';
import { World } from '../../src/sim/world';

describe('Ship Physics, Water Keel Drag & Dynamic CoM', () => {
  beforeAll(async () => {
    await initRapier();
  });

  it('accelerates straight forward toward hydrodynamic terminal speed', () => {
    const world = new World(101);
    try {
      const ship = world.spawnShip(CORVETTE_MK1_BLUEPRINT, 0, 0, 0);
      world.enqueueCommand({ type: 'set_helm', throttle: 1, turn: 0 });

      for (let i = 0; i < 360; i += 1) {
        world.advanceTick();
      }

      const view = ship.getView();
      expect(view.speed_MS).toBeGreaterThan(18);
      expect(view.speed_MS).toBeLessThan(35);
      expect(Math.abs(view.y_M)).toBeLessThan(0.05);
      expect(Math.abs(view.angvelRadS)).toBeLessThan(0.01);
    } finally {
      world.dispose();
    }
  });

  it('pivots cleanly at zero initial forward speed under left and right turn commands', () => {
    const world = new World(102);
    try {
      const shipCw = world.spawnShip(CORVETTE_MK1_BLUEPRINT, 0, 0, 0);
      world.enqueueCommand({ type: 'set_helm', throttle: 0, turn: 1 });
      for (let i = 0; i < 60; i += 1) {
        world.advanceTick();
      }
      expect(shipCw.getView().angvelRadS).toBeGreaterThan(0.15);

      world.enqueueCommand({ type: 'set_helm', throttle: 0, turn: -1 });
      for (let i = 0; i < 120; i += 1) {
        world.advanceTick();
      }
      expect(shipCw.getView().angvelRadS).toBeLessThan(-0.15);
    } finally {
      world.dispose();
    }
  });

  it('applies much stronger lateral keel drag than longitudinal drag', () => {
    const world = new World(103);
    try {
      const forwardShip = world.spawnShip(CORVETTE_MK1_BLUEPRINT, 0, -40, 0);
      const sidewaysShip = world.spawnShip(CORVETTE_MK1_BLUEPRINT, 0, 40, 0);

      forwardShip.body.setLinvel({ x: 15, y: 0 }, true);
      sidewaysShip.body.setLinvel({ x: 0, y: 15 }, true);

      for (let i = 0; i < 60; i += 1) {
        world.advanceTick();
      }

      const fwdSpeed = forwardShip.getView().speed_MS;
      const latSpeed = sidewaysShip.getView().speed_MS;
      expect(fwdSpeed).toBeGreaterThan(8);
      expect(latSpeed).toBeLessThan(fwdSpeed * 0.35);
    } finally {
      world.dispose();
    }
  });

  it('shifts mass, inertia, and localCom immediately upon block loss without moving Core origin', () => {
    const world = new World(104);
    try {
      const ship = world.spawnShip(CORVETTE_MK1_BLUEPRINT, 10, 20, 0);
      const initialView = ship.getView();
      const initialMass = initialView.massT;
      const initialInertia = initialView.inertiaTM2;
      const initialComX = initialView.localComX_M;
      expect(initialView.localComY_M).toBeCloseTo(0, 4);

      // Find starboard bow shoulder at (4, 1) (world point 10 + 8 = 18, 20 + 2 = 22)
      const hitX = 10 + 4 * 2;
      const hitY = 20 + 1 * 2;
      const targetSlot = ship.findAliveSlotAtWorldPoint(hitX, hitY);
      expect(targetSlot).toBeGreaterThan(0);

      const liveCollider = ship.slots[targetSlot]?.collider;
      expect(liveCollider).not.toBeNull();
      if (liveCollider !== null && liveCollider !== undefined) {
        expect(world.lookupSlotByCollider(liveCollider.handle)).toEqual({
          shipId: ship.id,
          faction: 'player',
          slotIndex: targetSlot,
        });
      }

      world.enqueueCommand({
        type: 'destroy_block_at_point',
        worldX_M: hitX,
        worldY_M: hitY,
      });
      world.drainCommands();

      const afterView = ship.getView();
      expect(afterView.massT).toBeLessThan(initialMass);
      expect(afterView.inertiaTM2).toBeLessThan(initialInertia);
      // Losing a starboard (+Y) forward (+X) block shifts localCom toward port (-Y) and aft (-X)
      expect(afterView.localComY_M).toBeLessThan(-0.05);
      expect(afterView.localComX_M).toBeLessThan(initialComX);
      // Command Core rigid-body origin must NOT jump on screen
      expect(afterView.x_M).toBeCloseTo(10, 6);
      expect(afterView.y_M).toBeCloseTo(20, 6);
    } finally {
      world.dispose();
    }
  });
});
