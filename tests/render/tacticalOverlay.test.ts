import { beforeAll, describe, expect, it } from 'vitest';
import { TICONDEROGA_CRUISER_BLUEPRINT } from '../../src/data/factions/natoBlueprints';
import { computeEdgeWarningPlacement, computeShipRangeRings } from '../../src/render/tacticalOverlay';
import type { ReadonlyCameraView } from '../../src/render/viewport';
import { ShipBlueprintSchema } from '../../src/schemas/blueprint';
import { initRapier } from '../../src/sim/rapier';
import { World } from '../../src/sim/world';
import { summarizeShipCountermeasures } from '../../src/ui/HudWeaponGroups';

describe('Phase 5 Tactical Overlay & Readiness Helpers', () => {
  beforeAll(async () => {
    await initRapier();
  });

  it('computes layered CIWS, Area SAM, gun, and standoff missile range rings on upgraded cruiser', () => {
    const w = new World({ sandbox: false, mode: 'arena', seed: 5001 });
    try {
      const ship = w.spawnShip(TICONDEROGA_CRUISER_BLUEPRINT, 0, 0, 0, 'player', false);
      const rings = computeShipRangeRings(ship.getView());
      expect(rings.ciwsRange_M).toBeGreaterThan(45);
      expect(rings.samRange_M).toBeGreaterThanOrEqual(210);
      expect(rings.gunRange_M).toBeGreaterThanOrEqual(180);
      expect(rings.missileRange_M).toBeGreaterThanOrEqual(380);
    } finally {
      w.dispose();
    }
  });

  it('clamps off-screen threats to padded viewport border and ignores on-screen threats', () => {
    const cam: ReadonlyCameraView = {
      centerX_M: 0,
      centerY_M: 0,
      pixelsPerMeter: 5,
      viewportWidthPx: 1000,
      viewportHeightPx: 600,
      followEnabled: true,
    };
    // On-screen threat near center -> null
    expect(computeEdgeWarningPlacement(20, 10, cam, 28)).toBeNull();

    // Far East threat -> right border (972, 300), angle 0
    const east = computeEdgeWarningPlacement(300, 0, cam, 28);
    expect(east).not.toBeNull();
    expect(east?.screenX).toBeCloseTo(972, 1);
    expect(east?.screenY).toBeCloseTo(300, 1);
    expect(east?.angleRad).toBeCloseTo(0, 3);

    // Far North-West threat -> clamped within [28..972, 28..572]
    const nw = computeEdgeWarningPlacement(-250, -250, cam, 28);
    expect(nw).not.toBeNull();
    expect(nw!.screenX).toBeGreaterThanOrEqual(28);
    expect(nw!.screenY).toBeCloseTo(28, 1);
    expect(nw!.angleRad).toBeLessThan(-Math.PI * 0.5);
  });

  it('summarizes active countermeasure readiness and cooldowns accurately', () => {
    const bp = ShipBlueprintSchema.parse({
      id: 'nato:cm_hud_test',
      name: 'CM Test',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'nato:chaff_srboc', rotation: 0 },
        { gx: -1, gy: 0, blockId: 'nato:decoy_nixie', rotation: 0 },
      ],
    });
    const w = new World({ sandbox: false, mode: 'arena', seed: 5002 });
    try {
      const ship = w.spawnShip(bp, 0, 0, 0, 'player', false);
      const ready = summarizeShipCountermeasures(ship.getView());
      expect(ready.count).toBe(2);
      expect(ready.readyCount).toBe(2);
      expect(ready.readinessRatio).toBeCloseTo(1, 3);

      w.enqueueCommand({ type: 'deploy_countermeasures' });
      w.advanceTick();
      const cooling = summarizeShipCountermeasures(ship.getView());
      expect(cooling.count).toBe(2);
      expect(cooling.readyCount).toBe(0);
      expect(cooling.readinessRatio).toBeLessThan(0.1);
      expect(cooling.nextCooldownS).toBeGreaterThan(10);
    } finally {
      w.dispose();
    }
  });
});
