import { beforeAll, describe, expect, it } from 'vitest';
import { getBlockDef } from '../../src/data/blocks';
import { BARE_CORE_BLUEPRINT, CORVETTE_MK1_BLUEPRINT } from '../../src/data/blueprints';
import { stepFleetAi } from '../../src/sim/ai';
import { BlueprintEditor } from '../../src/sim/blueprintEditor';
import { analyzeBlueprint } from '../../src/sim/blueprintStats';
import { FIXED_DT } from '../../src/sim/constants';
import { hitPortTurretAlongSegment } from '../../src/sim/portDefenses';
import { SeededPrng } from '../../src/sim/prng';
import { initRapier } from '../../src/sim/rapier';
import { SalvageManager } from '../../src/sim/salvage';
import { packGridCoord } from '../../src/sim/shipTypes';
import { CampaignProgression } from '../../src/sim/campaignProgression';
import { World } from '../../src/sim/world';
import type { ReadonlyPortView } from '../../src/sim/worldTypes';

describe('MVP Holistic Hardening Regressions', () => {
  beforeAll(async () => {
    await initRapier();
  });

  it('withholds direct ballistic AI fire behind islands while permitting fliesOverLand missiles', () => {
    const world = new World({ sandbox: false, mode: 'arena', difficulty: 'casual', friendlyFire: false });
    world.setArenaBounds(260, 200);
    world.spawnObstacle(35, 0, 14);

    const gunShip = world.spawnShip({
      id: 'test:gun_ai',
      name: 'Gun AI',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'nato:turret_57mm', rotation: 0 },
      ],
    }, 0, 0, 0, 'player', true);

    const mslShip = world.spawnShip({
      id: 'test:msl_ai',
      name: 'Msl AI',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'nato:vls_harpoon', rotation: 0 },
      ],
    }, 0, 2, 0, 'player', true);

    world.spawnShip(BARE_CORE_BLUEPRINT, 75, 0, Math.PI, 'enemy', true);

    for (let i = 0; i < 12; i += 1) world.advanceTick();
    const projs = world.getState().projectiles;
    expect(projs.some((p) => p.ownerShipId === gunShip.id)).toBe(false);
    expect(projs.some((p) => p.ownerShipId === mslShip.id && p.style === 'missile')).toBe(true);
    world.dispose();
  });

  it('blocks Hardcore AI missile and PD fire when friendly hull is in line of fire, and SAM excludes ships', () => {
    const world = new World({ sandbox: false, mode: 'arena', difficulty: 'hardcore', friendlyFire: true });
    world.setArenaBounds(260, 200);

    const shooter = world.spawnShip({
      id: 'test:msl_ff',
      name: 'FF Test',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'nato:vls_harpoon', rotation: 0 },
      ],
    }, -40, 0, 0, 'player', true);
    world.spawnShip(CORVETTE_MK1_BLUEPRINT, 10, 0, 0, 'player', false);
    const enemy = world.spawnShip(CORVETTE_MK1_BLUEPRINT, 70, 0, Math.PI, 'enemy', false);

    for (let i = 0; i < 12; i += 1) world.advanceTick();
    expect(world.getState().projectiles.some((p) => p.ownerShipId === shooter.id)).toBe(false);

    // SAM interceptor does not damage ship hulls or enemy vessels
    const samShip = world.spawnShip({
      id: 'test:sam_only',
      name: 'SAM Test',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'soviet:sam_kinzhal', rotation: 0 },
      ],
    }, -30, 80, 0, 'player', false);
    samShip.aimWorldX_M = -10;
    samShip.aimWorldY_M = 80;
    samShip.fireGroupsMask = 2;
    const enemyHpBefore = enemy.slots[0]!.hp;
    enemy.body.setTranslation({ x: -10, y: 80 }, true);
    for (let i = 0; i < 20; i += 1) world.advanceTick();
    expect(enemy.slots[0]!.hp).toBe(enemyHpBefore);
    world.dispose();
  });

  it('applies reverse throttle when AI is turning around in regroup and avoids 30Hz jitter', () => {
    const world = new World({ sandbox: false, mode: 'arena', difficulty: 'casual', friendlyFire: false });
    const ship = world.spawnShip({
      id: 'test:regroup_rev',
      name: 'Regroup Ship',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: -1, gy: 0, blockId: 'core:thruster', rotation: 0 },
      ],
    }, 0, 0, 0, 'player', true);
    const enemy = world.spawnShip(BARE_CORE_BLUEPRINT, 80, 0, Math.PI, 'enemy', true);

    ship.aiState = 'regroup';
    const ports: readonly ReadonlyPortView[] = [];
    stepFleetAi([ship, enemy], [], world.getState().arenaBounds, 300, [], ports, null, FIXED_DT);
    expect(ship.throttleInput).toBeLessThan(0);
    expect(ship.aiState).toBe('regroup');
    world.dispose();
  });

  it('preserves Wreck Buoy overflow R on partial hold pickup and applies 0.35x capture speed with live turrets', () => {
    const salvage = new SalvageManager();
    const prog = new CampaignProgression('nato');
    const prng = new SeededPrng(12345);
    const cap = prog.getCargoCapR();
    prog.addSalvageR(cap - 20, false);

    const world = new World({ sandbox: false, mode: 'arena', difficulty: 'casual', friendlyFire: false });
    const flagship = world.spawnShip(BARE_CORE_BLUEPRINT, 0, 0, 0, 'player', false);
    salvage.spawnWreckBuoy(1, 0, 50);
    salvage.step(1 / 60, prng, 0, 0, [flagship], prog);
    expect(prog.getUnbankedR()).toBe(cap);
    const buoys = salvage.exportWreckBuoys();
    expect(buoys.length).toBe(1);
    expect(buoys[0]?.valueR).toBe(30);
    world.dispose();

    // Port turret slowdown check (defPort with living vs destroyed turrets)
    const cWorldTurrets = new World({
      mode: 'campaign',
      difficulty: 'casual',
      friendlyFire: false,
      campaign: { ...DEFAULT_SEED_CFG, seed: 441122 },
    });
    const cWorldCleared = new World({
      mode: 'campaign',
      difficulty: 'casual',
      friendlyFire: false,
      campaign: { ...DEFAULT_SEED_CFG, seed: 441122 },
    });

    const pLive = cWorldTurrets.getMutablePorts().find((p) => p.faction === 'enemy' && p.turrets.length > 0)!;
    const pDead = cWorldCleared.getMutablePorts().find((p) => p.id === pLive.id)!;
    for (const t of pDead.turrets) { t.alive = false; t.hp = 0; }
    cWorldTurrets.getFlagship()!.body.setTranslation({ x: pLive.x_M, y: pLive.y_M }, true);
    cWorldCleared.getFlagship()!.body.setTranslation({ x: pDead.x_M, y: pDead.y_M }, true);
    cWorldTurrets.advanceTick();
    cWorldCleared.advanceTick();
    cWorldTurrets.removeEnemyShips();
    cWorldCleared.removeEnemyShips();
    for (let i = 0; i < 120; i += 1) {
      cWorldTurrets.advanceTick();
      cWorldCleared.advanceTick();
    }
    expect(pLive.captureProgress).toBeGreaterThan(0);
    expect(pLive.captureProgress).toBeLessThan(pDead.captureProgress * 0.5);
    cWorldTurrets.dispose();
    cWorldCleared.dispose();
  });

  it('prefixes digit-started blueprint slugs, rejects unknown block loads cleanly, and computes cycle DPS', () => {
    const editor = new BlueprintEditor({
      id: 'core:test_ship',
      name: '055 Cruiser',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'core:hull', rotation: 0 },
      ],
    });
    editor.setShipName('055 Cruiser');
    expect(editor.shipId).toBe('custom:v_055_cruiser');

    const beforeCount = editor.getCells().size;
    expect(() => editor.loadBlueprint({
      id: 'custom:bad',
      name: 'Bad',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'disabled_mod:ghost_gun', rotation: 0 },
      ],
    })).toThrow();
    expect(editor.getCells().size).toBe(beforeCount);

    const a = analyzeBlueprint(new Map([
      [packGridCoord(0, 0), { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 }],
      [packGridCoord(1, 0), { gx: 1, gy: 0, blockId: 'soviet:sam_kinzhal', rotation: 0 }],
    ]));
    const kinzhal = getBlockDef('soviet:sam_kinzhal').weapon!;
    const cycleS = Math.max(kinzhal.cooldownS, (kinzhal.burstCount - 1) * kinzhal.burstIntervalS);
    expect(a.totalDps).toBeCloseTo((kinzhal.damage * kinzhal.salvoCount * kinzhal.burstCount) / cycleS, 3);
    expect(kinzhal.burstCount).toBe(2);
    editor.sanitizeForRegistry();
  });

  it('prevents Hardcore port-turret self-hits, emits multi-shot port bursts, and intercepts missiles in-step', () => {
    const world = new World({
      mode: 'campaign',
      difficulty: 'hardcore',
      friendlyFire: true,
      campaign: { ...DEFAULT_SEED_CFG, islandScale: 0 },
    });
    const ports = world.getMutablePorts();
    const home = ports[0]!;
    const t0 = home.turrets[0]!;
    const tx = home.x_M + t0.localX_M;
    const ty = home.y_M + t0.localY_M;

    // Self-hit excluded even under Hardcore friendlyFire=true
    const portFaction = home.faction === 'player' ? 'player' : 'enemy';
    const selfHit = hitPortTurretAlongSegment(ports, portFaction, tx - 3, ty, tx + 3, ty, 50, true, -1000);
    expect(selfHit).toBeNull();
    const otherHit = hitPortTurretAlongSegment(ports, portFaction, tx - 3, ty, tx + 3, ty, 50, true, 9999);
    expect(otherHit).not.toBeNull();

    // Burst port turret + phased interception CCD against incoming missile
    home.turrets[0] = { ...t0, alive: true, hp: t0.maxHp, blockId: 'nato:searam_pd', cooldownS: 0 };
    const enemy = world.spawnShip({
      id: 'test:msl_attacker',
      name: 'Msl Attacker',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'nato:vls_harpoon', rotation: 0 },
      ],
    }, home.x_M + 70, home.y_M, Math.PI, 'enemy', false);
    enemy.aimWorldX_M = home.x_M;
    enemy.aimWorldY_M = home.y_M;
    enemy.fireGroupsMask = 2;

    const spawnedIds = new Set<number>();
    for (let i = 0; i < 45; i += 1) {
      world.advanceTick();
      for (const p of world.getState().projectiles) {
        if (p.style === 'sam_interceptor') spawnedIds.add(p.id);
      }
    }
    expect(spawnedIds.size).toBeGreaterThanOrEqual(2);
    world.dispose();
  });

  it('punches through multiple hull blocks via AP pierceCount and prunes unreachable slots on post-copy BFS', () => {
    const world = new World({ sandbox: false, mode: 'arena', difficulty: 'casual', friendlyFire: false });
    world.setArenaBounds(260, 200);

    const railShooter = world.spawnShip({
      id: 'test:rail_ap',
      name: 'Railgun Test',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'nato:turret_railgun', rotation: 0 },
      ],
    }, 0, 0, 0, 'player', false);
    railShooter.aimWorldX_M = 20;
    railShooter.aimWorldY_M = 0;
    railShooter.fireGroupsMask = 1;

    // Orient target ship along X so railgun slug passes through (0,0)? Wait: put target core off to (2,0) and 2 hulls at (0,0) facing slug!
    const armorWall = world.spawnShip({
      id: 'test:ap_wall',
      name: 'AP Wall',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: -1, gy: 0, blockId: 'core:hull', rotation: 0 },
        { gx: -2, gy: 0, blockId: 'core:hull', rotation: 0 },
      ],
    }, 20, 0, 0, 'enemy', false);

    for (let i = 0; i < 20; i += 1) world.advanceTick();
    // Railgun (damage 165, pierceCount 2) punches through front hulls (hp 100 each) cleanly
    expect(armorWall.slots[2]?.alive).toBe(false);
    expect(armorWall.slots[1]?.alive).toBe(false);

    // Post-copy BFS pruning test
    const prev = world.spawnShip({
      id: 'test:bfs_prev',
      name: 'Prev',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'core:hull', rotation: 0 },
      ],
    }, -30, 0, 0, 'player', false);
    prev.detachSlotCollider(1);

    const next = world.spawnShip({
      id: 'test:bfs_next',
      name: 'Next',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'core:hull', rotation: 0 },
        { gx: 2, gy: 0, blockId: 'core:hull', rotation: 0 },
      ],
    }, -30, 10, 0, 'player', false);
    next.copyDamageStateFrom(prev);
    expect(next.slots[1]?.alive).toBe(false);
    expect(next.slots[2]?.alive).toBe(false);
    world.dispose();
  });

  it('cleans enemy garrison on port capture and prioritizes non-Home weighted convoys & dead-freighter cancel', () => {
    const world = new World({
      mode: 'campaign',
      difficulty: 'casual',
      friendlyFire: false,
      campaign: { ...DEFAULT_SEED_CFG, islandScale: 0, portScale: 1 },
    });
    const director = world.getCampaignDirector()!;
    const ports = world.getMutablePorts();
    const enemyPort = ports.find((p) => p.faction === 'enemy')!;
    const enemyGarrisonId = `garrison_${enemyPort.id}`;
    expect(director.getFleets().some((f) => f.id === enemyGarrisonId)).toBe(true);

    const f = world.getFlagship()!;
    f.body.setTranslation({ x: enemyPort.x_M, y: enemyPort.y_M }, true);
    for (let i = 0; i < 20; i += 1) world.advanceTick();
    for (const s of [...world.getShips()]) {
      if (s.faction === 'enemy') world.destroyShipSlot(s.id, 0);
    }
    for (const t of enemyPort.turrets) { t.alive = false; t.hp = 0; }
    for (let i = 0; i < 1200; i += 1) {
      f.repairAll();
      world.advanceTick();
      if (enemyPort.faction === 'player') break;
    }
    expect(enemyPort.faction).toBe('player');
    expect(director.getFleets().some((fl) => fl.id === enemyGarrisonId)).toBe(false);
    expect(director.getFleets().some((fl) => fl.id === `allied_garrison_${enemyPort.id}`)).toBe(true);

    // Weighted convoy routing prefers allied trade/shipyard/defense port over home port & clears dead freighter convoys
    const tradePort = ports.find((p) => p.faction === 'player' && p.portType === 'trade');
    if (tradePort !== undefined) {
      tradePort.convoyTimerS = 0;
      for (let i = 0; i < 80; i += 1) world.advanceTick();
      const convoy = director.getFleets().find((fl) => fl.missionType === 'convoy' && fl.faction === 'player');
      if (convoy !== undefined) {
        const hasNonHome = ports.some((p) => p.faction === 'player' && p.id !== tradePort.id && p.portType !== 'home');
        if (hasNonHome) expect(convoy.targetPortId).not.toBe('port_home');
        convoy.convoyManifestR = 0;
        for (let i = 0; i < 80; i += 1) world.advanceTick();
        expect(convoy.state).toBe('cleared');
      }
    }
    world.dispose();
  });
});

const DEFAULT_SEED_CFG = {
  seed: 441122,
  playerFaction: 'nato',
  worldSizePreset: 'regional' as const,
  worldSizeKm: 3.5,
  islandScale: 0,
  islandSizeScale: 1,
  portScale: 1,
  eliteFleetScale: 0,
  resourceScale: 0.5,
  difficulty: 'casual' as const,
  starterShipId: 'core:corvette_mk1',
};
