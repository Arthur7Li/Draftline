import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { getBlockDef, hasBlockDef } from '../../src/data/blocks';
import { BUILTIN_BLUEPRINTS, STARTER_KEEL_BLUEPRINT } from '../../src/data/blueprints';
import { EXAMPLE_MOD_PACK } from '../../src/mods/exampleModPack';
import { applyActiveModPacks, resetActiveMods } from '../../src/mods/modLoader';
import { BlockDefSchema } from '../../src/schemas/block';
import { SQUADRON_COLORS } from '../../src/schemas/coop';
import type { ModPack } from '../../src/schemas/mod';
import { CampaignProgression } from '../../src/sim/campaignProgression';
import { CampaignStrategy } from '../../src/sim/campaignStrategy';
import { FIXED_DT } from '../../src/sim/constants';
import { CoopWorld } from '../../src/sim/coopWorld';
import { PortLogistics } from '../../src/sim/portLogistics';
import { SeededPrng } from '../../src/sim/prng';
import { stepPortDefenses } from '../../src/sim/portDefenses';
import { initRapier } from '../../src/sim/rapier';
import { World } from '../../src/sim/world';

describe('Batch 1 Audit Regression Suite', () => {
  beforeAll(async () => {
    await initRapier();
  });

  afterEach(() => {
    resetActiveMods();
  });

  it('guards stepPortDefenses when a coastal turret has spreadRad === 0', () => {
    const zeroSpreadMod: ModPack = {
      manifestVersion: 1, id: 'mod:zero_spread_turret', name: 'Zero Spread Test', version: '1.0.0', author: 'Test', description: 'Zero spread test mod',
      factions: [], blueprints: [], blocks: [],
      blockOverrides: [{ targetId: 'nato:turret_57mm', patch: { weapon: { spreadRad: 0 } } }],
    };
    expect(applyActiveModPacks([zeroSpreadMod]).diagnostics[0]?.ok).toBe(true);

    const world = new World({ sandbox: true, mode: 'arena', difficulty: 'casual' });
    try {
      const target = world.spawnShip(STARTER_KEEL_BLUEPRINT, 40, 0, Math.PI, 'enemy', false);
      expect(target.getAliveCount()).toBeGreaterThan(0);
      const ports = [{
        id: 'p_zero', name: 'Zero Spread Battery', x_M: 0, y_M: 0, radius_M: 32,
        faction: 'player' as const, arsenalFaction: 'nato' as const, isHomePort: false,
        portType: 'defense' as const, tier: 1 as const, captureProgress: 0, captureState: 'secure' as const,
        buildProgress: 0, buildBlueprintId: null, buildingName: null, upgradeInvestedC: 0, upgradeCostC: null,
        harvesterTimerS: 10, convoyTimerS: 10, convoyBonusStacks: 0, convoyBonusTimerS: 0,
        turrets: [{
          slotIndex: 0, localX_M: 0, localY_M: 0, blockId: 'nato:turret_57mm',
          aimRad: 0, cooldownS: 0, hp: 100, maxHp: 100, alive: true, regenDelayS: 0,
          burstRemaining: 0, burstTimerS: 0, pointDefense: false,
        }],
      }];
      let spawned = 0;
      expect(() => {
        stepPortDefenses(ports, [target], [], [], 0, 0, FIXED_DT, new SeededPrng(7), false, () => { spawned += 1; });
      }).not.toThrow();
      expect(spawned).toBeGreaterThan(0);
    } finally {
      world.dispose();
    }
  });

  it('prunes floating blocks across non-solid wedge faces during importSlotDamage', () => {
    const world = new World({ sandbox: true, mode: 'arena' });
    try {
      const bp = {
        id: 'custom:wedge_bridge',
        name: 'Wedge Bridge',
        blocks: [
          { gx: 0, gy: 0, rotation: 0 as const, blockId: 'core:command' },
          { gx: 1, gy: 0, rotation: 0 as const, blockId: 'nato:hull_composite_wedge' },
          { gx: 2, gy: 0, rotation: 0 as const, blockId: 'core:hull' },
        ],
      };
      const ship = world.spawnShip(bp, 0, 0, 0, 'player', false);
      expect(ship.slots.length).toBe(3);
      ship.importSlotDamage([250, 120, 100]);
      expect(ship.slots[2]?.alive).toBe(false);
      expect(ship.getAliveCount()).toBe(2);
    } finally {
      world.dispose();
    }
  });

  it('fires slow torpedoes and VLS missiles astern from a 48 m/s ship without stalling or reversing', () => {
    const world = new World({ sandbox: true, mode: 'arena' });
    try {
      const asternBp = {
        id: 'custom:astern_launcher',
        name: 'Astern Launcher',
        blocks: [
          { gx: 0, gy: 0, rotation: 0 as const, blockId: 'core:command' },
          { gx: -1, gy: 0, rotation: 0 as const, blockId: 'soviet:torp_533', fireGroup: 1 as const },
          { gx: 1, gy: 0, rotation: 0 as const, blockId: 'nato:vls_tomahawk', fireGroup: 2 as const },
        ],
      };
      const ship = world.spawnShip(asternBp, 0, 0, 0, 'player', false);
      ship.body.setLinvel({ x: 48, y: 0 }, true);
      ship.aimWorldX_M = -300;
      ship.aimWorldY_M = 0;
      ship.fireGroupsMask = 0b011;
      for (const sl of ship.slots) sl.turretAngleRad = Math.PI;
      world.spawnShip(STARTER_KEEL_BLUEPRINT, -140, 0, 0, 'enemy', false);

      for (let i = 0; i < 6; i += 1) world.advanceTick();
      const projs = world.getState().projectiles;
      const torp = projs.find((p) => p.style === 'torpedo');
      const vls = projs.find((p) => p.style === 'missile');
      expect(torp).toBeDefined();
      expect(vls).toBeDefined();
      expect(torp!.vx_MS).toBeLessThan(-30);
      expect(vls!.vx_MS).toBeLessThan(-40);
    } finally {
      world.dispose();
    }
  });

  it('sets fliesOverLand on all SAMs and prevents SAM splash/terrain hits from damaging ships', () => {
    expect(getBlockDef('nato:searam_pd').weapon?.fliesOverLand).toBe(true);
    expect(getBlockDef('soviet:sam_kinzhal').weapon?.fliesOverLand).toBe(true);
    expect(getBlockDef('pacific:sam_hq10').weapon?.fliesOverLand).toBe(true);

    const world = new World({ sandbox: true, mode: 'arena' });
    try {
      const target = world.spawnShip(STARTER_KEEL_BLUEPRINT, 20, 0, Math.PI, 'enemy', false);
      const hpBefore = target.slots.reduce((s, sl) => s + sl.hp, 0);
      const pm = (world as unknown as { projectileManager: { spawn(id: number, p: Record<string, unknown>): void } }).projectileManager;
      pm.spawn(9991, {
        ownerShipId: 1, faction: 'player', x_M: 18, y_M: 0, vx_MS: 60, vy_MS: 0, cruiseSpeed_MS: 60,
        lifetimeS: 1, damage: 30, splashRadius_M: 5, impulseKNS: 10, color: 0x34d399,
        style: 'sam_interceptor', homingTurnRateRadS: 0, homingRange_M: undefined, homingFovRad: undefined,
        fliesOverLand: true, pointDefense: true, interceptable: false, projectileHp: 1,
      });
      for (let i = 0; i < 6; i += 1) world.advanceTick();
      const hpAfter = target.slots.reduce((s, sl) => s + sl.hp, 0);
      expect(hpAfter).toBe(hpBefore);
    } finally {
      world.dispose();
    }
  });

  it('blocks coalition:* hijacks & coalition faction overrides in modLoader and safely rejects unknown blockIds', () => {
    const hijackBlockMod: ModPack = {
      manifestVersion: 1, id: 'mod:hijack_coalition_blk', name: 'Hijack', version: '1.0.0', author: 'Bad', description: 'Bad',
      blocks: [BlockDefSchema.parse({
        id: 'coalition:hull_modular', name: 'Hijacked', category: 'armor', shape: 'wedge',
        massT: 1, maxHp: 999, fillColor: 0x111111, strokeColor: 0xffffff,
        faction: 'nato', paletteGroup: 'structure', pointCost: 1, unlockCost: 0, techTier: 1,
      })],
      factions: [], blueprints: [], blockOverrides: [],
    };
    const r1 = applyActiveModPacks([hijackBlockMod]);
    expect(r1.diagnostics[0]?.ok).toBe(false);
    expect(getBlockDef('coalition:hull_modular').faction).toBe('coalition');

    const baseFac = EXAMPLE_MOD_PACK.factions[0]!;
    const hijackFactionMod: ModPack = {
      manifestVersion: 1, id: 'mod:hijack_coalition_fac', name: 'Hijack Fac', version: '1.0.0', author: 'Bad', description: 'Bad',
      blocks: [], blueprints: [], blockOverrides: [],
      factions: [{
        ...baseFac,
        meta: { ...baseFac.meta, id: 'coalition', name: 'Fake Coalition' },
      }],
    };
    const r2 = applyActiveModPacks([hijackFactionMod]);
    expect(r2.diagnostics[0]?.ok).toBe(false);

    const prog = new CampaignProgression('nato');
    expect(hasBlockDef('foo:nonexistent')).toBe(false);
    expect(prog.canPurchaseBlockUnlock('foo:nonexistent')).toBe(false);
    expect(prog.unlockBlock('foo:nonexistent', 0)).toBe(false);
    expect(prog.validateRefit({
      id: 'custom:bad', name: 'Bad', blocks: [
        { gx: 0, gy: 0, rotation: 0, blockId: 'core:command' },
        { gx: 1, gy: 0, rotation: 0, blockId: 'foo:nonexistent' },
      ],
    }, 'casual', true, false).ok).toBe(false);
  });

  it('prevents Ship.applyBlueprintWeaponBindings from replacing blocks or injecting unknown IDs', () => {
    const world = new World({ sandbox: true, mode: 'arena' });
    try {
      const ship = world.spawnShip(STARTER_KEEL_BLUEPRINT, 0, 0, 0, 'player', false);
      const origLen = ship.blueprint.blocks.length;
      ship.applyBlueprintWeaponBindings({
        id: 'hacked:id',
        name: 'Updated Name',
        blocks: [
          ...STARTER_KEEL_BLUEPRINT.blocks.map((b) => ({ ...b, fireGroup: 2 as const })),
          { gx: 4, gy: 0, rotation: 0 as const, blockId: 'nato:turret_railgun', fireGroup: 1 as const },
        ],
      });
      expect(ship.blueprint.id).toBe(STARTER_KEEL_BLUEPRINT.id);
      expect(ship.blueprint.name).toBe('Updated Name');
      expect(ship.blueprint.blocks.length).toBe(origLen);
    } finally {
      world.dispose();
    }
  });

  it('clears templateBlueprintIds and prunes defeated counter_attack fleets', () => {
    const strat = new CampaignStrategy();
    const logistics = new PortLogistics();
    const prog = new CampaignProgression('nato');
    const fleet = {
      id: 'counter_attack_1', name: 'Strike', faction: 'enemy' as const, isElite: false,
      tier: 1 as const, waypoints: [{ x_M: 0, y_M: 0 }], templateBlueprintIds: ['core:starter_keel'],
      blueprints: [STARTER_KEEL_BLUEPRINT], activeShipIds: [777], x_M: 0, y_M: 0, headingRad: 0,
      wpIndex: 0, state: 'cleared' as const, respawnTimerS: 0, missionType: 'counter_attack' as const,
      targetPortId: 'p1', flagshipAlive: true, flagshipShipId: 777,
    };
    strat.onPortReclaimed('p1', [fleet]);
    expect(fleet.missionType).toBe('patrol');
    expect(fleet.templateBlueprintIds).toBeUndefined();
    const fleets = [{ ...fleet, activeShipIds: [] }];
    logistics.step(2.5, 10, [], fleets, { getShoals: () => [], harvestShoalOffscreen: () => 0, spawnCombatSalvage: () => undefined }, prog, new SeededPrng(1), () => true, () => undefined);
    expect(fleets.length).toBe(0);
  });

  it('fixes Co-op zombie 0-HP colliders, undocked instant refit heal, and dead-player escort loss', () => {
    const world = new CoopWorld({ worldSeed: 9001, realmId: 'test_batch1' });
    const playerA = { playerToken: 'p_alpha', callsign: 'Alpha', colorHex: SQUADRON_COLORS[0]!.hex };
    try {
      const rec = world.connectPlayer(playerA);
      const ship = world.findShip(rec.flagshipId!)!;
      expect(ship.slots.length).toBeGreaterThanOrEqual(4);
      const lostIdx = ship.slots.length - 1;
      expect(world.destroyShipSlot(ship.id, lostIdx)).toBe(true);
      expect(ship.slots[lostIdx]?.alive).toBe(false);

      // Reconnect restores 0-HP slot as detached (!alive), never a zombie 0-HP collider
      world.disconnectPlayer(playerA.playerToken);
      const rec2 = world.connectPlayer(playerA);
      const reconnectedShip = world.findShip(rec2.flagshipId!)!;
      expect(reconnectedShip.slots[lostIdx]?.alive).toBe(false);
      expect(reconnectedShip.slots[lostIdx]?.collider).toBeNull();

      // Move far out to sea (undocked); undocked replace_flagship must preserve destroyed slots instead of full-healing
      reconnectedShip.body.setTranslation({ x: 350, y: 0 }, true);
      for (let i = 0; i < 10; i += 1) world.advanceTick();
      const s = world.findShip(rec2.flagshipId!)!;
      expect(s.slots[lostIdx]?.alive).toBe(false);
      expect(world.executeCommand(playerA.playerToken, { type: 'replace_flagship', blueprint: s.blueprint })).toBe(true);
      const refitShip = world.findShip(world.getPlayers().getRecord(playerA.playerToken)!.flagshipId!)!;
      expect(refitShip.slots[lostIdx]?.alive).toBe(false);

      // Move back to Home Port (0, 0) to dock, commission a personal escort, then sink flagship and disconnect -> reconnect -> respawn
      refitShip.body.setTranslation({ x: 0, y: 0 }, true);
      world.advanceTick();
      world.getProgression().awardCredits(5000, 'Test Grant', 0);
      const escortBp = BUILTIN_BLUEPRINTS.find((b) => b.id === 'coalition:fleet_tender')!;
      expect(world.executeCommand(playerA.playerToken, { type: 'commission_escort', blueprint: escortBp })).toBe(true);
      expect(world.getPlayers().getRecord(playerA.playerToken)!.escortShipIds.length).toBe(1);

      expect(world.destroyShipSlot(refitShip.id, 0)).toBe(true);
      world.disconnectPlayer(playerA.playerToken);
      world.connectPlayer(playerA);
      expect(world.executeCommand(playerA.playerToken, { type: 'respawn_flagship' })).toBe(true);
      expect(world.getPlayers().getRecord(playerA.playerToken)!.escortShipIds.length).toBe(1);
    } finally {
      world.dispose();
    }
  });
});
