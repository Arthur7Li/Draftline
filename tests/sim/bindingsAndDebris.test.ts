import { beforeAll, describe, expect, it } from 'vitest';
import { BARE_CORE_BLUEPRINT } from '../../src/data/blueprints';
import { ShipBlueprintSchema } from '../../src/schemas/blueprint';
import { BlueprintEditor } from '../../src/sim/blueprintEditor';
import { DEBRIS_LIFETIME_S, FIXED_DT } from '../../src/sim/constants';
import { initRapier } from '../../src/sim/rapier';
import { packGridCoord } from '../../src/sim/shipTypes';
import { World } from '../../src/sim/world';

describe('M4a.6 Weapon Group Bindings & Destructible Sinking Debris', () => {
  beforeAll(async () => {
    await initRapier();
  });

  it('isolates manual fireGroupsMask (1/2/3/R) and autonomously fires AUTO-bound turrets', () => {
    const mixedBp = ShipBlueprintSchema.parse({
      id: 'nato:mixed_groups',
      name: 'Mixed Loadout',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'core:turret_cannon', rotation: 0 },
        { gx: 0, gy: -1, blockId: 'nato:vls_harpoon', rotation: 0 },
        { gx: 0, gy: 1, blockId: 'nato:torpedo_mk32', rotation: 0 },
        { gx: -1, gy: 0, blockId: 'core:turret_autocannon', rotation: 0, fireGroup: 'auto' },
      ],
    });

    // 1) Group 1 mask (LMB -> bit 1) fires only primary gun
    const w1 = new World(801);
    try {
      w1.spawnShip(mixedBp, 0, 0, 0, 'player', false);
      w1.enqueueCommand({ type: 'set_aim', worldX_M: 100, worldY_M: 0 });
      w1.enqueueCommand({ type: 'set_firing', groupsMask: 1 });
      w1.advanceTick();
      expect(w1.getState().projectiles.map((p) => p.style)).toEqual(['he_shell']);
    } finally {
      w1.dispose();
    }

    // 2) Group 2 mask (RMB -> bit 2) fires only Harpoon VLS
    const w2 = new World(802);
    try {
      w2.spawnShip(mixedBp, 0, 0, 0, 'player', false);
      w2.enqueueCommand({ type: 'set_aim', worldX_M: 100, worldY_M: 0 });
      w2.enqueueCommand({ type: 'set_firing', groupsMask: 2 });
      w2.advanceTick();
      expect(w2.getState().projectiles.map((p) => p.style)).toEqual(['missile', 'missile']);
    } finally {
      w2.dispose();
    }

    // 3) Group 3 mask (Space -> bit 4) fires only Mk 32 Torpedoes
    const w3 = new World(803);
    try {
      w3.spawnShip(mixedBp, 0, 0, 0, 'player', false);
      w3.enqueueCommand({ type: 'set_aim', worldX_M: 100, worldY_M: 0 });
      w3.enqueueCommand({ type: 'set_firing', groupsMask: 4 });
      w3.advanceTick();
      expect(w3.getState().projectiles.map((p) => p.style)).toEqual(['torpedo', 'torpedo', 'torpedo']);
    } finally {
      w3.dispose();
    }

    // 4) With groupsMask = 0, AUTO-bound 57mm turret still acquires and fires at in-range enemy ship
    const wAuto = new World(804);
    try {
      wAuto.spawnShip(mixedBp, 0, 0, 0, 'player', false);
      const enemy = wAuto.spawnShip(BARE_CORE_BLUEPRINT, 32, 0, Math.PI, 'enemy', false);
      const startHp = enemy.slots[0]?.hp ?? 0;
      for (let i = 0; i < 45; i += 1) {
        wAuto.advanceTick();
      }
      expect(wAuto.getState().projectiles.every((p) => p.style === 'tracer')).toBe(true);
      expect((enemy.slots[0]?.hp ?? startHp)).toBeLessThan(startHp);
    } finally {
      wAuto.dispose();
    }
  });

  it('cycles and assigns Drydock weapon groups with gy=0 symmetry, undo/redo, and spawn preservation', () => {
    const ed = new BlueprintEditor(BARE_CORE_BLUEPRINT);
    ed.mirrorSymmetry = true;
    ed.setActiveBlock('core:turret_cannon');
    ed.paintCell(0, -1); // Mirrors automatically to (0, +1)

    ed.toggleBindingMode();
    expect(ed.bindingMode).toBe(true);

    // Cycle Port turret at (0, -1): default 1 -> 2, and Starboard (0, +1) mirrors to 2
    expect(ed.cycleWeaponGroupAt(0, -1)).toBe(true);
    expect(ed.getCells().get(packGridCoord(0, -1))?.fireGroup).toBe(2);
    expect(ed.getCells().get(packGridCoord(0, 1))?.fireGroup).toBe(2);

    // Direct assign Group 'auto', then undo/redo
    expect(ed.setWeaponGroupAt(0, -1, 'auto')).toBe(true);
    expect(ed.getCells().get(packGridCoord(0, 1))?.fireGroup).toBe('auto');
    expect(ed.undo()).toBe(true);
    expect(ed.getCells().get(packGridCoord(0, 1))?.fireGroup).toBe(2);
    expect(ed.redo()).toBe(true);
    expect(ed.getCells().get(packGridCoord(0, 1))?.fireGroup).toBe('auto');

    const bp = ed.buildLaunchBlueprint();
    const world = new World(805);
    try {
      const ship = world.spawnShip(bp, 0, 0, 0, 'player', false);
      const starboardGun = ship.slots.find((s) => s.gx === 0 && s.gy === 1);
      expect(starboardGun?.fireGroup).toBe('auto');
    } finally {
      world.dispose();
    }
  });

  it('damages, sub-fractures (inheriting ageS), and completely destroys sinking DebrisChunks', () => {
    const barBp = ShipBlueprintSchema.parse({
      id: 'nato:debris_bar',
      name: 'Wreck Bar',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'core:hull', rotation: 0 },
        { gx: 2, gy: 0, blockId: 'core:hull', rotation: 0 },
        { gx: 3, gy: 0, blockId: 'core:hull', rotation: 0 },
      ],
    });
    const gunBp = ShipBlueprintSchema.parse({
      id: 'nato:shooter',
      name: 'Breaker Gun',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'nato:turret_railgun', rotation: 0 },
      ],
    });

    const world = new World(806);
    try {
      const shooter = world.spawnShip(gunBp, -30, 0, 0, 'player', false);
      const target = world.spawnShip(barBp, 10, 0, 0, 'enemy', false);

      // Pre-damage hull block at (3, 0) before Command Core is destroyed
      const endSlot = target.slots.findIndex((s) => s.gx === 3 && s.gy === 0);
      expect(target.applySlotDamage(endSlot, 40)).toBe(false);

      // Destroy Command Core -> (1..3, 0) detach as a 3-block sinking DebrisChunk carrying over damaged HP
      expect(world.destroyShipSlot(target.id, 0)).toBe(true);
      expect(world.getState().ships.length).toBe(1);
      expect(world.getState().debris.length).toBe(1);
      const initialChunk = world.getState().debris[0];
      expect(initialChunk?.aliveCount).toBe(3);
      const carriedEndHp = initialChunk?.blocks.find((b) => b.gx === 3 && b.gy === 0)?.hp;
      expect(carriedEndHp).toBe(60); // core:hull maxHp 100 - 40 = 60

      // Age the sinking wreck by 2.0 s before breaking its middle block
      const twoSecTicks = Math.round(2.0 / FIXED_DT);
      for (let i = 0; i < twoSecTicks; i += 1) {
        world.advanceTick();
      }
      const agedChunk = world.getState().debris[0];
      expect(agedChunk).toBeDefined();
      expect(agedChunk?.ageS).toBeCloseTo(2.0, 2);

      // Destroy middle block (2, 0) of sinking debris via point break -> splits into 2 chunks inheriting ageS!
      const middleBlk = agedChunk?.blocks.find((b) => b.gx === 2 && b.gy === 0);
      expect(middleBlk).toBeDefined();
      const rot = agedChunk?.rotationRad ?? 0;
      const midWx = (agedChunk?.x_M ?? 0) + (middleBlk?.localX_M ?? 0) * Math.cos(rot) - (middleBlk?.localY_M ?? 0) * Math.sin(rot);
      const midWy = (agedChunk?.y_M ?? 0) + (middleBlk?.localX_M ?? 0) * Math.sin(rot) + (middleBlk?.localY_M ?? 0) * Math.cos(rot);
      expect(world.destroyBlockAtPoint(midWx, midWy)).toBe(true);

      const afterSplit = world.getState();
      expect(afterSplit.debris.length).toBe(2);
      expect(afterSplit.debris[0]?.aliveCount).toBe(1);
      expect(afterSplit.debris[1]?.aliveCount).toBe(1);
      expect(afterSplit.debris[0]?.ageS).toBeCloseTo(2.0, 4);
      expect(afterSplit.debris[1]?.ageS).toBeCloseTo(2.0, 4);
      expect(afterSplit.debris[0]?.ageS).toBeLessThan(DEBRIS_LIFETIME_S);

      // Shoot and completely destroy both remaining debris chunks with live projectile fire
      world.enqueueCommand({ type: 'set_firing', groupsMask: 1 });
      for (let chunkPass = 0; chunkPass < 2; chunkPass += 1) {
        const chunk = world.getState().debris[0];
        if (chunk === undefined) break;
        const aliveBlk = chunk.blocks.find((b) => b.alive);
        if (aliveBlk === undefined) break;
        const cRot = chunk.rotationRad;
        const bx = chunk.x_M + aliveBlk.localX_M * Math.cos(cRot) - aliveBlk.localY_M * Math.sin(cRot);
        const by = chunk.y_M + aliveBlk.localX_M * Math.sin(cRot) + aliveBlk.localY_M * Math.cos(cRot);
        shooter.aimWorldX_M = bx;
        shooter.aimWorldY_M = by;
        for (let t = 0; t < 160; t += 1) {
          const cur = world.getState().debris.find((d) => d.id === chunk.id);
          if (cur === undefined) break;
          const b2 = cur.blocks.find((b) => b.alive);
          if (b2 !== undefined) {
            shooter.aimWorldX_M = cur.x_M + b2.localX_M * Math.cos(cur.rotationRad) - b2.localY_M * Math.sin(cur.rotationRad);
            shooter.aimWorldY_M = cur.y_M + b2.localX_M * Math.sin(cur.rotationRad) + b2.localY_M * Math.cos(cur.rotationRad);
          }
          world.advanceTick();
        }
      }

      // Destroyed completely well before 8s expiry, with only the shooter body remaining
      const endState = world.getState();
      expect(endState.debris.length).toBe(0);
      expect(endState.simTimeS).toBeLessThan(DEBRIS_LIFETIME_S - 1);
      expect(endState.bodyCount).toBe(1);
      expect(endState.colliderCount).toBe(2);
    } finally {
      world.dispose();
    }
  });
});
