import { beforeAll, describe, expect, it } from 'vitest';
import {
  BARE_CORE_BLUEPRINT,
  CORVETTE_MK1_BLUEPRINT,
  STARTER_KEEL_BLUEPRINT,
} from '../../src/data/blueprints';
import { BlueprintEditor } from '../../src/sim/blueprintEditor';
import { analyzeBlueprint } from '../../src/sim/blueprintStats';
import { initRapier } from '../../src/sim/rapier';
import { packGridCoord } from '../../src/sim/shipTypes';
import { World } from '../../src/sim/world';

describe('M4a Interactive Blueprint Editor, Naval Stats & Arena Hot-Swap', () => {
  beforeAll(async () => {
    await initRapier();
  });

  it('mirrors wedge & lateral block placements across gy=0 and protects (0,0) Command Core', () => {
    const ed = new BlueprintEditor(BARE_CORE_BLUEPRINT);
    ed.autoFair = false;
    ed.mirrorSymmetry = true;

    ed.beginStroke();
    ed.setActiveBlock('core:hull_wedge');
    ed.brushRotation = 0; // Port-Bow wedge
    ed.paintCell(2, -1);
    ed.commitStroke();

    expect(ed.getCells().get(packGridCoord(2, -1))?.rotation).toBe(0);
    expect(ed.getCells().get(packGridCoord(2, 1))?.rotation).toBe(1);

    // Protect (0, 0) Command Core from overwrite or erase
    ed.setActiveBlock('core:armor');
    expect(ed.paintCell(0, 0)).toBe(false);
    expect(ed.eraseCell(0, 0)).toBe(false);
    ed.fillRect(-1, -1, 1, 1);
    expect(ed.getCells().size).toBe(11); // core + 8 around (0,0) + 2 wedges at (2, ±1)
    expect(ed.getCells().get(packGridCoord(0, 0))?.blockId).toBe('core:command');
    ed.eraseRect(-1, -1, 1, 1);
    expect(ed.getCells().size).toBe(3); // core + 2 wedges
    expect(ed.getCells().get(packGridCoord(0, 0))?.blockId).toBe('core:command');
  });

  it('auto-fairs hull wedges onto all four prow/stern corners when Auto-Fair is ON', () => {
    const ed = new BlueprintEditor(BARE_CORE_BLUEPRINT);
    ed.mirrorSymmetry = false;
    ed.autoFair = true;

    ed.setActiveBlock('core:hull');
    ed.fillRect(-1, -1, 1, 1);

    ed.setActiveBlock('core:hull_wedge');
    ed.paintCell(2, -1); // Port-Bow corner -> rot 0 (West+South solid)
    ed.paintCell(2, 1); // Starboard-Bow corner -> rot 1 (West+North solid)
    ed.paintCell(-2, 1); // Starboard-Stern corner -> rot 2 (East+North solid)
    ed.paintCell(-2, -1); // Port-Stern corner -> rot 3 (East+South solid)

    expect(ed.getCells().get(packGridCoord(2, -1))?.rotation).toBe(0);
    expect(ed.getCells().get(packGridCoord(2, 1))?.rotation).toBe(1);
    expect(ed.getCells().get(packGridCoord(-2, 1))?.rotation).toBe(2);
    expect(ed.getCells().get(packGridCoord(-2, -1))?.rotation).toBe(3);
  });

  it('groups rectangle strokes in Undo/Redo and rotates/flips multi-block clipboard stamps', () => {
    const ed = new BlueprintEditor(BARE_CORE_BLUEPRINT);
    ed.mirrorSymmetry = false;
    ed.autoFair = false;

    ed.setActiveBlock('core:hull');
    ed.fillRect(1, -1, 2, 1);
    expect(ed.getCells().size).toBe(7); // core + 2x3 rect
    expect(ed.undo()).toBe(true);
    expect(ed.getCells().size).toBe(1);
    expect(ed.redo()).toBe(true);
    expect(ed.getCells().size).toBe(7);

    // Box select (2,-1)..(2,1), copy, rotate CW, flip mirror, stamp at (4, 0)
    ed.selectRect(2, -1, 2, 1);
    expect(ed.copySelection()).toBe(true);
    ed.rotateActive(1); // vertical 1x3 -> horizontal 3x1
    ed.flipStampMirrorY();
    const placed = ed.stampAt(4, 0);
    expect(placed).toBe(3);
    expect(ed.getCells().has(packGridCoord(3, 0))).toBe(true);
    expect(ed.getCells().has(packGridCoord(5, 0))).toBe(true);
  });

  it('detects BFS disconnection across wedge hypotenuse and predicts top speed & yaw pull', () => {
    const ed = new BlueprintEditor(BARE_CORE_BLUEPRINT);
    ed.mirrorSymmetry = false;
    ed.autoFair = false;

    // Place rot=0 wedge at (1, 0) -> East (+X) is non-solid hypotenuse!
    ed.setActiveBlock('core:hull_wedge');
    ed.brushRotation = 0;
    ed.paintCell(1, 0);
    ed.setActiveBlock('core:hull');
    ed.paintCell(2, 0);

    const badAnalysis = ed.getAnalysis();
    expect(badAnalysis.disconnectedCount).toBe(1);
    expect(badAnalysis.disconnectedCoords.has(packGridCoord(2, 0))).toBe(true);
    const pruned = ed.buildLaunchBlueprint();
    expect(pruned.blocks.length).toBe(2);

    // Corvette Mk I telemetry vs verified physics terminal speed (~30.6 m/s)
    const corvetteEd = new BlueprintEditor(CORVETTE_MK1_BLUEPRINT);
    const corvStats = corvetteEd.getAnalysis();
    expect(corvStats.disconnectedCount).toBe(0);
    expect(corvStats.comY_M).toBeCloseTo(0, 4);
    expect(corvStats.netYawTorqueKNM).toBeCloseTo(0, 4);
    expect(corvStats.maxSpeed_MS).toBeGreaterThan(29);
    expect(corvStats.maxSpeed_MS).toBeLessThan(32);

    // Adding an attached off-center Port thruster produces clear asymmetric yaw torque warning
    const asymEd = new BlueprintEditor(STARTER_KEEL_BLUEPRINT);
    asymEd.mirrorSymmetry = false;
    asymEd.setActiveBlock('core:thruster');
    asymEd.brushRotation = 0;
    asymEd.paintCell(-2, -2);
    expect(asymEd.getAnalysis().netYawTorqueKNM).toBeGreaterThan(100);
    expect(analyzeBlueprint(asymEd.getCells()).thrusterCount).toBe(3);
  });

  it('hot-swaps Flagship and spawns custom AI allies/enemies in World with zero leaks', () => {
    const world = new World({ seed: 601, sandbox: true });
    try {
      const beforeShips = world.getState().ships.length;
      const customEd = new BlueprintEditor(STARTER_KEEL_BLUEPRINT);
      customEd.setShipName('Swordfish Mk I');
      const customBp = customEd.buildLaunchBlueprint();

      world.enqueueCommand({ type: 'replace_flagship', blueprint: customBp });
      world.enqueueCommand({ type: 'spawn_blueprint_ship', blueprint: customBp, faction: 'enemy' });
      world.drainCommands();

      const state = world.getState();
      expect(state.flagship?.blueprintId).toBe('custom:swordfish_mk_i');
      expect(state.flagship?.totalCount).toBe(15);
      expect(state.ships.length).toBe(beforeShips + 1);

      for (let i = 0; i < 60; i += 1) {
        world.advanceTick();
      }
      expect(world.getState().tick).toBe(60);
    } finally {
      world.dispose();
    }
  });
});
