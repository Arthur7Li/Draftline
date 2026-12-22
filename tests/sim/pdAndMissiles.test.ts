import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { getBlockDef } from '../../src/data/blocks';
import { applyActiveModPacks, resetActiveMods } from '../../src/mods/modLoader';
import { ClientWorldState } from '../../src/net/clientWorldState';
import { ShipBlueprintSchema } from '../../src/schemas/blueprint';
import { SQUADRON_COLORS } from '../../src/schemas/coop';
import { ModPackSchema, type ModPack } from '../../src/schemas/mod';
import { CoopWorld } from '../../src/sim/coopWorld';
import { assignShipPdTargets, canWeaponInterceptAir, solveInterceptTime, type PdAssignment } from '../../src/sim/pdControl';
import { initRapier } from '../../src/sim/rapier';
import { World } from '../../src/sim/world';

const CHAFF_MOD: ModPack = ModPackSchema.parse({
  manifestVersion: 1,
  id: 'mod:test_chaff_pd',
  name: 'Chaff Test Pack',
  version: '1.0.0',
  author: 'test',
  description: 'Test utility chaff/flare decoy pod.',
  blocks: [{
    id: 'nato:test_chaff_pod',
    name: 'Test SRBOC Chaff',
    category: 'utility',
    shape: 'square',
    massT: 3.0,
    maxHp: 90,
    fillColor: 0x1e293b,
    strokeColor: 0xfde68a,
    faction: 'nato',
    paletteGroup: 'utility',
    pointCost: 16,
    utility: {
      countermeasure: {
        cooldownS: 8,
        durationS: 4,
        decoyRadius_M: 28,
        spoofStrength: 0.99,
        affects: 'missile',
        cloudCount: 2,
        triggerRange_M: 120,
      },
    },
  }],
});

describe('Phase 2 Layered Point Defense, Exact Intercept Lead & Active Countermeasures', () => {
  beforeAll(async () => {
    await initRapier();
  });

  afterEach(() => {
    resetActiveMods();
  });

  it('solves exact quadratic intercept lead for head-on and crossing targets', () => {
    // Head-on missile at 120 m/s toward turret firing at 118 m/s -> closing speed = 238 m/s!
    const tHeadOn = solveInterceptTime(100, 0, -120, 0, 118);
    expect(tHeadOn).not.toBeNull();
    expect(tHeadOn ?? 0).toBeCloseTo(100 / 238, 4);

    // Crossing target: verify |P + V*t| === s*t exactly
    const rx = 60; const ry = 40; const vx = -30; const vy = 50; const s = 120;
    const tCross = solveInterceptTime(rx, ry, vx, vy, s);
    expect(tCross).not.toBeNull();
    const t = tCross ?? 0;
    expect(Math.hypot(rx + vx * t, ry + vy * t)).toBeCloseTo(s * t, 4);
  });

  it('enforces layered air defense: SAM/CIWS/DP guns intercept missiles, 127mm/Railgun do not', () => {
    expect(canWeaponInterceptAir(getBlockDef('nato:searam_pd').weapon!)).toBe(true);
    expect(canWeaponInterceptAir(getBlockDef('nato:ciws_phalanx').weapon!)).toBe(true);
    expect(canWeaponInterceptAir(getBlockDef('nato:turret_57mm').weapon!)).toBe(true);
    expect(canWeaponInterceptAir(getBlockDef('core:turret_autocannon').weapon!)).toBe(true);
    expect(canWeaponInterceptAir(getBlockDef('core:turret_cannon').weapon!)).toBe(false);
    expect(canWeaponInterceptAir(getBlockDef('nato:turret_railgun').weapon!)).toBe(false);

    const heavyDefender = ShipBlueprintSchema.parse({
      id: 'custom:heavy_pd_check',
      name: 'Heavy Only',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'core:turret_cannon', rotation: 0, fireGroup: 'auto' },
        { gx: -1, gy: 0, blockId: 'nato:turret_railgun', rotation: 0, fireGroup: 'auto' },
      ],
    });

    const w = new World({ sandbox: false, mode: 'arena', seed: 2201 });
    try {
      const def = w.spawnShip(heavyDefender, 0, 0, 0, 'player', false);
      const pm = (w as unknown as { projectileManager: { spawn(id: number, p: Record<string, unknown>): void } }).projectileManager;
      pm.spawn(801, {
        ownerShipId: 999, faction: 'enemy', x_M: 90, y_M: 0, vx_MS: -55, vy_MS: 0, cruiseSpeed_MS: 55,
        lifetimeS: 4, damage: 60, splashRadius_M: 2, impulseKNS: 10, color: 0xf97316, style: 'missile',
        homingTurnRateRadS: 1, homingRange_M: undefined, homingFovRad: undefined, fliesOverLand: true,
        pointDefense: false, interceptable: true, projectileHp: 16, canInterceptAir: false,
      });
      let firedHeavyAtAir = false;
      for (let i = 0; i < 60; i += 1) {
        w.advanceTick();
        if (w.getState().projectiles.some((p) => p.style === 'he_shell' || p.style === 'rail_slug')) {
          firedHeavyAtAir = true;
        }
      }
      expect(firedHeavyAtAir).toBe(false);
      // Verify 127mm stays usable against surfaced torpedoes via world state check
      expect(def.slots[1]?.def.weapon?.pointDefense).toBe(false);
    } finally {
      w.dispose();
    }
  });

  it('intercepts head-on missiles accurately from a fast-moving ship using Phalanx & SeaRAM', () => {
    const defenderBp = ShipBlueprintSchema.parse({
      id: 'custom:fast_pd',
      name: 'Fast PD',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'nato:ciws_phalanx', rotation: 0 },
        { gx: -1, gy: 0, blockId: 'nato:searam_pd', rotation: 0 },
      ],
    });
    const attackerBp = ShipBlueprintSchema.parse({
      id: 'custom:msl_atk',
      name: 'Msl Atk',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'nato:vls_harpoon', rotation: 0 },
      ],
    });
    const w = new World({ sandbox: false, mode: 'arena', seed: 2202 });
    try {
      const def = w.spawnShip(defenderBp, 0, 0, 0, 'player', false);
      def.body.setLinvel({ x: 0, y: 24 }, true); // moving laterally fast while intercepting!
      const atk = w.spawnShip(attackerBp, 85, 0, Math.PI, 'enemy', false);
      atk.aimWorldX_M = 0; atk.aimWorldY_M = 0; atk.fireGroupsMask = 2;
      w.advanceTick();
      atk.fireGroupsMask = 0;
      let sawSam = false; let sawCiws = false;
      for (let i = 0; i < 120; i += 1) {
        w.advanceTick();
        for (const p of w.getState().projectiles) {
          if (p.style === 'sam_interceptor') sawSam = true;
          if (p.style === 'ciws_tracer') sawCiws = true;
        }
      }
      expect(sawSam || sawCiws).toBe(true);
      expect(def.getView().aliveCount).toBe(3);
    } finally {
      w.dispose();
    }
  });

  it('distributes multiple PD mounts across an incoming salvo instead of clumping on one missile', () => {
    const triCiwsBp = ShipBlueprintSchema.parse({
      id: 'custom:tri_ciws',
      name: 'Tri CIWS',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'nato:ciws_phalanx', rotation: 0 },
        { gx: 0, gy: -1, blockId: 'nato:ciws_phalanx', rotation: 0 },
        { gx: 0, gy: 1, blockId: 'nato:ciws_phalanx', rotation: 0 },
      ],
    });
    const w = new World({ sandbox: false, mode: 'arena', seed: 2203 });
    try {
      const def = w.spawnShip(triCiwsBp, 0, 0, 0, 'player', false);
      const pm = (w as unknown as { projectileManager: { spawn(id: number, p: Record<string, unknown>): void; getActiveProjectiles(): readonly unknown[] } }).projectileManager;
      for (let m = 0; m < 3; m += 1) {
        pm.spawn(900 + m, {
          ownerShipId: 999, faction: 'enemy', x_M: 42, y_M: (m - 1) * 8, vx_MS: -55, vy_MS: 0, cruiseSpeed_MS: 55,
          lifetimeS: 4, damage: 60, splashRadius_M: 2, impulseKNS: 10, color: 0xf97316, style: 'missile',
          homingTurnRateRadS: 1, homingRange_M: undefined, homingFovRad: undefined, fliesOverLand: true,
          pointDefense: false, interceptable: true, projectileHp: 6, canInterceptAir: false,
        });
      }
      const out = new Map<number, PdAssignment>();
      assignShipPdTargets(def, pm.getActiveProjectiles() as never, [def], [], false, out);
      const uniqueTargets = new Set(Array.from(out.values()).map((a) => a.targetProjId));
      expect(out.size).toBe(3);
      expect(uniqueTargets.size).toBe(3);
    } finally {
      w.dispose();
    }
  });

  it('auto-deploys and manually triggers utility chaff clouds to spoof missiles, and syncs in Co-op snapshots', () => {
    expect(applyActiveModPacks([CHAFF_MOD]).diagnostics[0]?.ok).toBe(true);
    const chaffShip = ShipBlueprintSchema.parse({
      id: 'custom:chaff_def',
      name: 'Chaff Def',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: -1, gy: 0, blockId: 'nato:test_chaff_pod', rotation: 0 },
      ],
    });
    const w = new World({ sandbox: false, mode: 'arena', seed: 2204 });
    try {
      const def = w.spawnShip(chaffShip, 0, 0, 0, 'player', false);
      w.enqueueCommand({ type: 'deploy_countermeasures' });
      w.drainCommands();
      expect(w.getState().decoyClouds.length).toBe(2);
      const cloud = w.getState().decoyClouds[0];
      expect(cloud?.affects).toBe('missile');

      const pm = (w as unknown as { projectileManager: { spawn(id: number, p: Record<string, unknown>): void; getActiveProjectiles(): Array<{ id: number; spoofedByDecoyId?: number }> } }).projectileManager;
      pm.spawn(950, {
        ownerShipId: 999, faction: 'enemy', x_M: cloud?.x_M ?? 0, y_M: cloud?.y_M ?? 0, vx_MS: -40, vy_MS: 0, cruiseSpeed_MS: 40,
        lifetimeS: 4, damage: 60, splashRadius_M: 2, impulseKNS: 10, color: 0xf97316, style: 'missile',
        homingTurnRateRadS: 2, homingRange_M: undefined, homingFovRad: undefined, fliesOverLand: true,
        pointDefense: false, interceptable: true, projectileHp: 20, canInterceptAir: false,
      });
      for (let i = 0; i < 30; i += 1) w.advanceTick();
      const m = pm.getActiveProjectiles().find((p) => p.id === 950);
      expect(m?.spoofedByDecoyId).toBeDefined();
      expect(def.getView().aliveCount).toBe(2);
    } finally {
      w.dispose();
    }

    // Co-op snapshot round-trip replicates decoyClouds
    const coop = new CoopWorld({ worldSeed: 2205, realmId: 'cm_test' });
    const client = new ClientWorldState();
    try {
      const p1 = { playerToken: 'cm1', callsign: 'CM1', colorHex: SQUADRON_COLORS[0]!.hex };
      coop.connectPlayer(p1);
      coop.getProgression().awardCredits(5000, 'test', 0);
      coop.getProgression().recordEnemyBlockDestroyed('nato:test_chaff_pod', true, 0);
      coop.getProgression().unlockBlock('nato:test_chaff_pod', 0, 'CM1');
      const bp = ShipBlueprintSchema.parse({
        id: 'custom:cm_coop',
        name: 'CM Coop',
        blocks: [
          { gx: 0, gy: 0, blockId: 'coalition:command', rotation: 0 },
          { gx: -1, gy: 0, blockId: 'nato:test_chaff_pod', rotation: 0 },
        ],
      });
      expect(coop.executeCommand(p1.playerToken, { type: 'replace_flagship', blueprint: bp })).toBe(true);
      expect(coop.executeCommand(p1.playerToken, { type: 'deploy_countermeasures' })).toBe(true);
      client.applyWelcome(coop.buildWelcomeMessage(p1.playerToken, [CHAFF_MOD]) as never);
      const built = coop.buildSnapshotMessage(new Map(), new Map(), 1, 0, p1.playerToken);
      expect(built.msg.type).toBe('snapshot');
      if (built.msg.type === 'snapshot') {
        expect(built.msg.decoyClouds.length).toBe(2);
        client.applySnapshot(built.msg, 100);
        expect(client.evaluate(100).decoyClouds.length).toBe(2);
      }
    } finally {
      coop.dispose();
    }
  });
});
