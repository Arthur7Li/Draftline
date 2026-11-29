import { beforeAll, describe, expect, it } from 'vitest';
import { BARE_CORE_BLUEPRINT, TARGET_BARGE_BLUEPRINT } from '../../src/data/blueprints';
import { ShipBlueprintSchema } from '../../src/schemas/blueprint';
import { initRapier } from '../../src/sim/rapier';
import { World } from '../../src/sim/world';

describe('M4a.7 Missile Overflight, Submerged Torpedo Latch & 3x3 Interception Matrix', () => {
  beforeAll(async () => {
    await initRapier();
  });

  it('allows VLS missiles to fly over rock islands while gun shells and torpedoes stop on land', () => {
    const gunAttacker = ShipBlueprintSchema.parse({
      id: 'nato:gun_rock_test',
      name: 'Gun Rock Test',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'core:turret_cannon', rotation: 0 },
        { gx: -1, gy: 0, blockId: 'nato:torpedo_mk32', rotation: 0 },
      ],
    });
    const vlsAttacker = ShipBlueprintSchema.parse({
      id: 'nato:vls_rock_test',
      name: 'VLS Rock Test',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'nato:vls_harpoon', rotation: 0 },
      ],
    });

    // Gun + Torpedo are blocked by central island
    const wBlocked = new World(901);
    try {
      wBlocked.spawnObstacle(40, 0, 12);
      wBlocked.spawnShip(gunAttacker, 0, 0, 0, 'player', false);
      const target = wBlocked.spawnShip(TARGET_BARGE_BLUEPRINT, 80, 0, 0, 'enemy', false);
      const hp0 = target.slots.reduce((s, b) => s + (b.alive ? b.hp : 0), 0);
      wBlocked.enqueueCommand({ type: 'set_aim', worldX_M: 80, worldY_M: 0 });
      wBlocked.enqueueCommand({ type: 'set_firing', groupsMask: 0b111 });
      for (let i = 0; i < 160; i += 1) {
        wBlocked.advanceTick();
      }
      const hp1 = target.slots.reduce((s, b) => s + (b.alive ? b.hp : 0), 0);
      expect(hp1).toBe(hp0);
    } finally {
      wBlocked.dispose();
    }

    // Harpoon missile flies over the rock island at (40, 0) and hits target at (80, 0)
    const wOver = new World(902);
    try {
      wOver.spawnObstacle(40, 0, 12);
      wOver.spawnShip(vlsAttacker, 0, 0, 0, 'player', false);
      const target = wOver.spawnShip(TARGET_BARGE_BLUEPRINT, 80, 0, 0, 'enemy', false);
      const hp0 = target.slots.reduce((s, b) => s + (b.alive ? b.hp : 0), 0);
      wOver.enqueueCommand({ type: 'set_aim', worldX_M: 80, worldY_M: 0 });
      wOver.enqueueCommand({ type: 'set_firing', groupsMask: 2 });
      wOver.advanceTick();
      expect(wOver.getState().projectiles.some((p) => p.style === 'missile')).toBe(true);
      wOver.enqueueCommand({ type: 'set_firing', groupsMask: 0 });
      for (let i = 0; i < 110; i += 1) {
        wOver.advanceTick();
      }
      const hp1 = target.slots.reduce((s, b) => s + (b.alive ? b.hp : 0), 0);
      expect(hp1).toBeLessThan(hp0);
    } finally {
      wOver.dispose();
    }
  });

  it('keeps torpedoes submerged & immune until <=30m, latches surfaced permanently, and acoustic-homes in cone', () => {
    const torpBoat = ShipBlueprintSchema.parse({
      id: 'nato:torp_latch',
      name: 'Torp Latch',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'nato:torpedo_mk32', rotation: 0 },
      ],
    });
    const pdDefender = ShipBlueprintSchema.parse({
      id: 'nato:auto_25mm_pd',
      name: '25mm PD',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'core:turret_autocannon', rotation: 0, fireGroup: 'auto' },
      ],
    });

    // Part A: Submerged torpedoes stay surfaced=false beyond 30m,
    // surface inside 30m passing (-35, 29) outside homing cone, AND stay surfaced permanently past 30m!
    const wLatch = new World(903);
    try {
      wLatch.spawnShip(torpBoat, -70, 0, 0, 'player', false);
      wLatch.spawnShip(BARE_CORE_BLUEPRINT, -35, 29, Math.PI, 'enemy', false);
      wLatch.enqueueCommand({ type: 'set_aim', worldX_M: 120, worldY_M: 0 });
      wLatch.enqueueCommand({ type: 'set_firing', groupsMask: 4 });
      wLatch.advanceTick();
      wLatch.enqueueCommand({ type: 'set_firing', groupsMask: 0 });

      const tSpawn = wLatch.getState().projectiles.find((p) => p.style === 'torpedo');
      expect(tSpawn?.surfaced).toBe(false);

      // Advance 0.15 s (~x = -61, dist ~39 m > 30 m): still submerged
      for (let i = 0; i < 9; i += 1) wLatch.advanceTick();
      expect(wLatch.getState().projectiles.every((p) => !p.surfaced)).toBe(true);

      // Advance past closest approach (29 m <= 30 m at x = -35): center torpedo surfaces cleanly
      for (let i = 0; i < 65; i += 1) wLatch.advanceTick();
      expect(wLatch.getState().projectiles.some((p) => p.style === 'torpedo' && p.surfaced)).toBe(true);

      // Continue cruising out beyond +30 m (dist > 70 m > 30 m): surfaced MUST remain latched true!
      for (let i = 0; i < 95; i += 1) wLatch.advanceTick();
      const pastSurfaced = wLatch
        .getState()
        .projectiles.some((p) => p.style === 'torpedo' && p.x_M > 30 && p.surfaced);
      expect(pastSurfaced).toBe(true);
    } finally {
      wLatch.dispose();
    }

    // Part B: With torpBoat outside 25mm's 135m hull range (-145m), 25mm AUTO stays silent while
    // torpedoes cruise submerged inside gun range (135m -> 31m), then engages once surfaced <= 30m
    const wPd = new World(904);
    try {
      wPd.spawnShip(torpBoat, -145, 0, 0, 'player', false);
      wPd.spawnShip(pdDefender, 0, 0, Math.PI, 'enemy', false);
      wPd.enqueueCommand({ type: 'set_aim', worldX_M: 100, worldY_M: 0 });
      wPd.enqueueCommand({ type: 'set_firing', groupsMask: 4 });
      wPd.advanceTick();
      wPd.enqueueCommand({ type: 'set_firing', groupsMask: 0 });

      // Over first 150 ticks (2.5 s -> x ~ -47 m): torpedoes are well inside 135m gun range, yet submerged (> 30m)
      for (let i = 0; i < 150; i += 1) wPd.advanceTick();
      expect(wPd.getState().projectiles.some((p) => p.style === 'tracer')).toBe(false);

      // Once torpedoes enter <= 30 m and surface, 25mm AUTO immediately opens fire at the surfaced torpedoes
      let sawPdTracer = false;
      for (let i = 0; i < 70; i += 1) {
        wPd.advanceTick();
        if (wPd.getState().projectiles.some((p) => p.style === 'tracer')) sawPdTracer = true;
      }
      expect(sawPdTracer).toBe(true);
    } finally {
      wPd.dispose();
    }

    // Part C: Close-cone acoustic homing turns toward ship inside 48m & ±0.72 rad, ignores 90-deg off-axis ship
    const wCone = new World(905);
    try {
      wCone.spawnShip(torpBoat, 0, 0, 0, 'player', false);
      const offAxisShip = wCone.spawnShip(BARE_CORE_BLUEPRINT, 20, -40, Math.PI, 'enemy', false);
      const deadAheadShip = wCone.spawnShip(BARE_CORE_BLUEPRINT, 42, 6, Math.PI, 'enemy', false);
      wCone.enqueueCommand({ type: 'set_aim', worldX_M: 100, worldY_M: 0 });
      wCone.enqueueCommand({ type: 'set_firing', groupsMask: 4 });
      wCone.advanceTick();
      wCone.enqueueCommand({ type: 'set_firing', groupsMask: 0 });

      for (let i = 0; i < 80; i += 1) wCone.advanceTick();
      expect(deadAheadShip.slots[0]?.hp ?? 250).toBeLessThan(250);
      expect(offAxisShip.slots[0]?.hp).toBe(250);
    } finally {
      wCone.dispose();
    }
  });

  it('enforces 3x3 interception matrix: all batteries intercept, missiles pass through, submerged torpedoes collide', () => {
    const vlsShip = ShipBlueprintSchema.parse({
      id: 'nato:vls_mat',
      name: 'VLS Matrix',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'nato:vls_harpoon', rotation: 0 },
      ],
    });
    const auto57Ship = ShipBlueprintSchema.parse({
      id: 'nato:auto_57_pd',
      name: '57mm Auto PD',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'nato:turret_57mm', rotation: 0, fireGroup: 'auto' },
      ],
    });
    const torpShip = ShipBlueprintSchema.parse({
      id: 'nato:torp_mat',
      name: 'Torp Matrix',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'nato:torpedo_mk32', rotation: 0 },
      ],
    });

    // 1) Non-CIWS 57mm battery on AUTO intercepts inbound VLS missiles (Priority 1)
    const w57 = new World(906);
    try {
      const attacker = w57.spawnShip(vlsShip, 0, 0, 0, 'player', false);
      const defender = w57.spawnShip(auto57Ship, 90, 0, Math.PI, 'enemy', false);
      attacker.aimWorldX_M = 90;
      attacker.aimWorldY_M = 0;
      attacker.fireGroupsMask = 2;
      w57.advanceTick();
      attacker.fireGroupsMask = 0;
      expect(w57.getState().projectiles.filter((p) => p.style === 'missile').length).toBe(2);

      let intercepted = false;
      for (let i = 0; i < 120; i += 1) {
        w57.advanceTick();
        if (w57.getState().projectiles.filter((p) => p.style === 'missile').length === 0) {
          intercepted = true;
          break;
        }
      }
      expect(intercepted).toBe(true);
      expect(defender.slots[0]?.hp).toBe(250);
    } finally {
      w57.dispose();
    }

    // 2) Head-on VLS missiles (including AUTO-bound) pass cleanly through each other without mid-air collision
    const wMissilePass = new World(907);
    try {
      const a = wMissilePass.spawnShip(vlsShip, -55, 0, 0, 'player', false);
      const b = wMissilePass.spawnShip(vlsShip, 55, 0, Math.PI, 'enemy', false);
      a.aimWorldX_M = 55; a.aimWorldY_M = 0; a.fireGroupsMask = 2;
      b.aimWorldX_M = -55; b.aimWorldY_M = 0; b.fireGroupsMask = 2;
      wMissilePass.advanceTick();
      a.fireGroupsMask = 0; b.fireGroupsMask = 0;

      // Advance ~1.1 s past midpoint crossing (x=0) -> all 4 missiles survive crossing and reach targets
      for (let i = 0; i < 70; i += 1) wMissilePass.advanceTick();
      expect(wMissilePass.getState().projectiles.filter((p) => p.style === 'missile').length).toBe(4);
    } finally {
      wMissilePass.dispose();
    }

    // 3) Opposing submerged torpedoes fired head-on collide underwater (> 50 m from ships) and detonate
    const wTorpClash = new World(908);
    try {
      const a = wTorpClash.spawnShip(torpShip, -65, 0, 0, 'player', false);
      const b = wTorpClash.spawnShip(torpShip, 65, 0, Math.PI, 'enemy', false);
      a.aimWorldX_M = 65; a.aimWorldY_M = 0; a.fireGroupsMask = 4;
      b.aimWorldX_M = -65; b.aimWorldY_M = 0; b.fireGroupsMask = 4;
      wTorpClash.advanceTick();
      a.fireGroupsMask = 0; b.fireGroupsMask = 0;
      expect(wTorpClash.getState().projectiles.filter((p) => p.style === 'torpedo').length).toBe(6);

      // Step past center crossing (~1.9 s) -> center torpedoes collide underwater before reaching 30 m surfacing!
      for (let i = 0; i < 120; i += 1) wTorpClash.advanceTick();
      const survivingTorps = wTorpClash.getState().projectiles.filter((p) => p.style === 'torpedo').length;
      expect(survivingTorps).toBeLessThan(6);
    } finally {
      wTorpClash.dispose();
    }
  });
});
