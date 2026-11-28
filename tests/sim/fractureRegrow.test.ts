import { beforeAll, describe, expect, it } from 'vitest';
import { CORVETTE_MK1_BLUEPRINT } from '../../src/data/blueprints';
import { ShipBlueprintSchema } from '../../src/schemas/blueprint';
import { DEBRIS_LIFETIME_S, FIXED_DT, REGROW_COOLDOWN_S } from '../../src/sim/constants';
import { initRapier } from '../../src/sim/rapier';
import { World } from '../../src/sim/world';

describe('BFS Hull Fracture, Debris Cleanup & Reconstruction', () => {
  beforeAll(async () => {
    await initRapier();
  });

  it('severs the 4-block Port Propulsion Pod via BFS, shifts CoM, and cleans up expired debris', () => {
    const world = new World(201);
    try {
      const ship = world.spawnShip(CORVETTE_MK1_BLUEPRINT, 0, 0, 0);
      expect(ship.getView().aliveCount).toBe(61);

      // Sever neck blocks (-4, -2) and (-4, -1) holding pod (-5,-2), (-5,-1), (-6,-2), (-6,-1)
      const neckA = ship.findAliveSlotAtWorldPoint(-4 * 2, -2 * 2);
      const neckB = ship.findAliveSlotAtWorldPoint(-4 * 2, -1 * 2);
      expect(neckA).toBeGreaterThan(0);
      expect(neckB).toBeGreaterThan(0);

      expect(world.destroyShipSlot(ship.id, neckA)).toBe(true);
      expect(world.getState().debris.length).toBe(0);

      expect(world.destroyShipSlot(ship.id, neckB)).toBe(true);
      const afterSplit = world.getState();
      expect(afterSplit.flagship?.aliveCount).toBe(55);
      expect(afterSplit.debris.length).toBe(1);
      expect(afterSplit.debris[0]?.blocks.length).toBe(4);
      // Remaining starboard pod shifts CoM toward +Y
      expect(afterSplit.flagship?.localComY_M).toBeGreaterThan(0.1);

      // Step past debris lifetime (8.5 s) -> debris expires with zero leaked Rapier bodies/colliders
      const totalTicks = Math.ceil((DEBRIS_LIFETIME_S + 0.5) / FIXED_DT);
      for (let i = 0; i < totalTicks; i += 1) {
        world.advanceTick();
      }

      const finalState = world.getState();
      expect(finalState.debris.length).toBe(0);
      expect(finalState.flagship?.aliveCount).toBe(61);
      expect(finalState.bodyCount).toBe(1);
      expect(finalState.colliderCount).toBe(61);
      expect(finalState.flagship?.localComY_M).toBeCloseTo(0, 4);
    } finally {
      world.dispose();
    }
  });

  it('does not falsely bridge BFS connectivity across a wedge non-solid hypotenuse edge', () => {
    const wedgeBridgeBlueprint = ShipBlueprintSchema.parse({
      id: 'core:wedge_test',
      name: 'Wedge Bridge Test',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        // Wedge at (1, 0) rot=0 has solid West & South, non-solid East (+X) and North (-Y)
        { gx: 1, gy: 0, blockId: 'core:hull_wedge', rotation: 0 },
        // Support path around South -> East to reach (2, 0)
        { gx: 0, gy: 1, blockId: 'core:hull', rotation: 0 },
        { gx: 1, gy: 1, blockId: 'core:hull', rotation: 0 },
        { gx: 2, gy: 1, blockId: 'core:hull', rotation: 0 },
        { gx: 2, gy: 0, blockId: 'core:hull', rotation: 0 },
      ],
    });

    const world = new World(202);
    try {
      const ship = world.spawnShip(wedgeBridgeBlueprint, 0, 0, 0);
      // Destroy (1, 1): (2, 1) and (2, 0) now only touch (1, 0)'s NON-solid East face!
      const bridgeSlot = ship.findAliveSlotAtWorldPoint(1 * 2, 1 * 2);
      expect(bridgeSlot).toBeGreaterThan(0);

      expect(world.destroyShipSlot(ship.id, bridgeSlot)).toBe(true);
      const state = world.getState();
      expect(state.flagship?.aliveCount).toBe(3); // (0,0), (1,0), (0,1)
      expect(state.debris.length).toBe(1);
      expect(state.debris[0]?.blocks.length).toBe(2); // (2,1) and (2,0) severed!
    } finally {
      world.dispose();
    }
  });

  it('reconstructs missing blocks outward after cooldown and shatters completely if Core dies', () => {
    const world = new World(203);
    try {
      const ship = world.spawnShip(CORVETTE_MK1_BLUEPRINT, 0, 0, 0);
      const initialMass = ship.getView().massT;

      // Destroy bow tip (5, 0)
      const bowIdx = ship.findAliveSlotAtWorldPoint(5 * 2, 0);
      expect(world.destroyShipSlot(ship.id, bowIdx)).toBe(true);
      expect(ship.getView().aliveCount).toBe(60);

      // Should NOT regrow during 3.0 s cooldown (test at 2.5 s)
      const cooldownCheckTicks = Math.floor((REGROW_COOLDOWN_S - 0.5) / FIXED_DT);
      for (let i = 0; i < cooldownCheckTicks; i += 1) {
        world.advanceTick();
      }
      expect(ship.getView().aliveCount).toBe(60);

      // Advance another 1.0 s -> block regrows cleanly
      for (let i = 0; i < 60; i += 1) {
        world.advanceTick();
      }
      expect(ship.getView().aliveCount).toBe(61);
      expect(ship.getView().massT).toBeCloseTo(initialMass, 4);

      // Now destroy Command Core at (0, 0) -> ship removed, hull becomes debris, then cleans up
      expect(world.destroyShipSlot(ship.id, 0)).toBe(true);
      expect(world.getState().flagship).toBeNull();
      expect(world.getState().ships.length).toBe(0);
      expect(world.getState().debris.length).toBeGreaterThanOrEqual(1);

      const expiryTicks = Math.ceil((DEBRIS_LIFETIME_S + 0.5) / FIXED_DT);
      for (let i = 0; i < expiryTicks; i += 1) {
        world.advanceTick();
      }
      expect(world.getState().debris.length).toBe(0);
      expect(world.getState().bodyCount).toBe(0);
      expect(world.getState().colliderCount).toBe(0);
    } finally {
      world.dispose();
    }
  });
});
