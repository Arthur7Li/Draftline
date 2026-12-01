import { beforeAll, describe, expect, it } from 'vitest';
import {
  CORVETTE_MK1_BLUEPRINT,
  GUNBOAT_STRIKER_BLUEPRINT,
  TARGET_BARGE_BLUEPRINT,
} from '../../src/data/blueprints';
import { ShipBlueprintSchema } from '../../src/schemas/blueprint';
import { CampaignConfigSchema } from '../../src/schemas/campaign';
import { FIXED_DT } from '../../src/sim/constants';
import { initRapier } from '../../src/sim/rapier';
import { wrapAngleSigned } from '../../src/sim/turrets';
import { World } from '../../src/sim/world';

function totalHp(slots: readonly { readonly alive: boolean; readonly hp: number }[]): number {
  let sum = 0;
  for (let i = 0; i < slots.length; i += 1) {
    const s = slots[i];
    if (s !== undefined && s.alive) sum += s.hp;
  }
  return sum;
}

describe('M4c (Part 3) Campaign Tactical & Strategic AI Overhaul', () => {
  beforeAll(async () => {
    await initRapier();
  });

  it('aims mixed armaments with per-weapon ballistic lead and withholds out-of-range guns', () => {
    const mixedBp = ShipBlueprintSchema.parse({
      id: 'core:mixed_lead_test',
      name: 'Mixed Lead Vessel',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'nato:turret_railgun', rotation: 0 },
        { gx: 2, gy: 0, blockId: 'nato:torpedo_mk32', rotation: 0 },
        { gx: -1, gy: 0, blockId: 'core:turret_autocannon', rotation: 0 },
      ],
    });
    const world = new World(801);
    try {
      const shooter = world.spawnShip(mixedBp, 0, 0, 0, 'player', true, 1);
      // Orient target facing South (+Y) moving bow-first at 24 m/s so keel drag doesn't immediately brake it
      const movingTarget = world.spawnShip(TARGET_BARGE_BLUEPRINT, 150, 0, Math.PI * 0.5, 'enemy', false);
      movingTarget.body.setLinvel({ x: 0, y: 24 }, true);

      for (let i = 0; i < 16; i += 1) {
        movingTarget.body.setLinvel({ x: 0, y: 24 }, true);
        world.advanceTick();
      }

      const view = shooter.getView();
      const railSlot = view.slots.find((s) => s.def.id === 'nato:turret_railgun')!;
      const torpSlot = view.slots.find((s) => s.def.id === 'nato:torpedo_mk32')!;
      expect(torpSlot.turretAngleRad).toBeGreaterThan(railSlot.turretAngleRad + 0.12);

      // Move target to 175 m (inside 222 m railgun range, outside 142 m autocannon range)
      movingTarget.body.setTranslation({ x: shooter.getView().x_M + 175, y: shooter.getView().y_M }, true);
      for (let i = 0; i < 15; i += 1) world.advanceTick();
      const fired = world.getState().projectiles;
      expect(fired.some((p) => p.style === 'tracer')).toBe(false);
    } finally {
      world.dispose();
    }
  });

  it('prevents deliberate Hardcore friendly fire while permitting lagged accidental crossing hits', () => {
    const shooterBp = ShipBlueprintSchema.parse({
      id: 'core:ff_ai_shooter',
      name: 'FF AI Shooter',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'core:turret_autocannon', rotation: 0 },
      ],
    });

    // 1. Static ally already in the firing corridor -> AI holds fire immediately (0 friendly damage)
    const staticWorld = new World({ seed: 802, friendlyFire: true });
    try {
      staticWorld.spawnShip(shooterBp, 0, 0, 0, 'player', true, 1);
      const blockingAlly = staticWorld.spawnShip(TARGET_BARGE_BLUEPRINT, 30, 0, 0, 'player', false);
      const enemy = staticWorld.spawnShip(TARGET_BARGE_BLUEPRINT, 65, 0, 0, 'enemy', false);
      const allyHp0 = totalHp(blockingAlly.slots);
      const enemyHp0 = totalHp(enemy.slots);

      for (let i = 0; i < 40; i += 1) worldStepKeepStatic(staticWorld, blockingAlly, 30, 0);
      expect(totalHp(blockingAlly.slots)).toBe(allyHp0);
      expect(staticWorld.getState().projectiles.length).toBe(0);

      // Clear the lane -> AI opens fire immediately and hits enemy
      blockingAlly.body.setTranslation({ x: 30, y: 55 }, true);
      for (let i = 0; i < 90; i += 1) {
        blockingAlly.body.setTranslation({ x: 30, y: 55 }, true);
        staticWorld.advanceTick();
      }
      expect(totalHp(enemy.slots)).toBeLessThan(enemyHp0);
    } finally {
      staticWorld.dispose();
    }

    // 2. Sudden crossing mid-burst -> reaction lag (~0.34 s) allows brief accidental hit, then AI holds fire!
    const crossingWorld = new World({ seed: 803, friendlyFire: true });
    try {
      const shooter = crossingWorld.spawnShip(shooterBp, 0, 0, 0, 'player', true, 1);
      crossingWorld.spawnShip(TARGET_BARGE_BLUEPRINT, 70, 0, 0, 'enemy', false);
      const ally = crossingWorld.spawnShip(TARGET_BARGE_BLUEPRINT, 32, 35, 0, 'player', false);

      // Establish active firing first (0.2s)
      for (let i = 0; i < 15; i += 1) crossingWorld.advanceTick();
      expect(shooter.aiMem.wasFiringManual).toBe(true);
      expect(shooter.aiMem.ffHoldFire).toBe(false);

      // Ally suddenly dashes directly across the firing line
      ally.body.setTranslation({ x: 32, y: 0 }, true);
      ally.body.setLinvel({ x: 0, y: 0 }, true);
      const hpAtCross = totalHp(ally.slots);

      for (let i = 0; i < 36; i += 1) {
        ally.body.setTranslation({ x: 32, y: 0 }, true);
        ally.body.setLinvel({ x: 0, y: 0 }, true);
        crossingWorld.advanceTick();
      }
      // During the brief reaction lag bullets clipped the ally, AND the AI then engaged ffHoldFire
      expect(totalHp(ally.slots)).toBeLessThan(hpAtCross);
      expect(shooter.aiMem.ffHoldFire).toBe(true);

      // Over the next 0.5 s while holding, no further shots are fired into the ally
      for (let i = 0; i < 15; i += 1) crossingWorld.advanceTick();
      const hpAfterHold = totalHp(ally.slots);
      for (let i = 0; i < 30; i += 1) {
        ally.body.setTranslation({ x: 32, y: 0 }, true);
        ally.body.setLinvel({ x: 0, y: 0 }, true);
        crossingWorld.advanceTick();
      }
      expect(totalHp(ally.slots)).toBe(hpAfterHold);
    } finally {
      crossingWorld.dispose();
    }
  });

  it('evades incoming torpedoes, navigates around archipelago islands, and retreats to friendly ports', () => {
    // 1. Torpedo evasion + 3-ray archipelago lookahead steering
    const evadeWorld = new World(804);
    try {
      const gunboat = evadeWorld.spawnShip(GUNBOAT_STRIKER_BLUEPRINT, 0, 0, 0, 'player', true, 1);
      const launcherBp = ShipBlueprintSchema.parse({
        id: 'core:torp_launcher',
        name: 'Torp Launcher',
        blocks: [
          { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
          { gx: 1, gy: 0, blockId: 'nato:torpedo_mk32', rotation: 0 },
        ],
      });
      const sub = evadeWorld.spawnShip(launcherBp, 46, 0, Math.PI, 'enemy', false);
      sub.aimWorldX_M = 0;
      sub.aimWorldY_M = 0;
      sub.fireGroupsMask = 4;
      evadeWorld.advanceTick();
      evadeWorld.removeShip(sub.id);

      let sawEvading = false;
      for (let i = 0; i < 45; i += 1) {
        evadeWorld.advanceTick();
        if (gunboat.getView().aiEvading) sawEvading = true;
      }
      expect(sawEvading).toBe(true);
    } finally {
      evadeWorld.dispose();
    }

    // Archipelago 3-ray lookahead clears a blocking rock island cleanly
    const navWorld = new World(8041);
    try {
      const cruiser = navWorld.spawnShip(GUNBOAT_STRIKER_BLUEPRINT, 0, 0, 0, 'player', true, 1);
      cruiser.patrolX_M = 120;
      cruiser.patrolY_M = 0;
      navWorld.spawnObstacle(46, 0, 14);
      for (let i = 0; i < 660; i += 1) navWorld.advanceTick();
      expect(cruiser.getView().x_M).toBeGreaterThan(75);
    } finally {
      navWorld.dispose();
    }

    // 2. Tactical port retreat & Escort role doctrine in Campaign
    const campaign = CampaignConfigSchema.parse({ seed: 805, worldSizePreset: 'regional', worldSizeKm: 3.5, eliteFleetScale: 0 });
    const campWorld = new World({ mode: 'campaign', difficulty: 'casual', campaign });
    try {
      const gunboat = campWorld.spawnShip(GUNBOAT_STRIKER_BLUEPRINT, 150, 0, -Math.PI * 0.5, 'player', true, 1);
      gunboat.aiMem.isEscort = true;
      campWorld.addPort({ id: 'port_fob', name: 'North FOB', x_M: 150, y_M: -100, radius_M: 48, faction: 'player', tier: 1, isHomePort: false });
      campWorld.spawnShip(TARGET_BARGE_BLUEPRINT, 195, 0, 0, 'enemy', false);

      const coords: readonly [number, number][] = [
        [3, -1], [3, 0], [3, 1], [2, -1], [2, 0], [2, 1], [1, -2], [1, 2], [0, -2], [0, 2],
      ];
      for (const [gx, gy] of coords) {
        const wx = 150 + gy * 2;
        const wy = -gx * 2;
        const idx = gunboat.findAliveSlotAtWorldPoint(wx, wy);
        if (idx > 0) campWorld.destroyShipSlot(gunboat.id, idx);
      }
      for (let i = 0; i < 120; i += 1) campWorld.advanceTick();
      expect(gunboat.getView().aiRole).toBe('escort');
      expect(gunboat.getView().aiState).toBe('regroup');
      expect(gunboat.getView().y_M).toBeLessThan(-10);
    } finally {
      campWorld.dispose();
    }
  });

  it('scrambles garrisons, dispatches Flagship Counter-Attacks, and gates Port Reclamation on Flagship survival', () => {
    const campaign = CampaignConfigSchema.parse({ seed: 806, worldSizePreset: 'regional', worldSizeKm: 3.5, eliteFleetScale: 0 });
    const world = new World({ mode: 'campaign', difficulty: 'casual', campaign });
    try {
      const director = world.getCampaignDirector()!;
      const outpost = world.getState().ports.find((p) => p.faction === 'player' && !p.isHomePort);
      const enemyPort = world.getState().ports.find((p) => p.faction === 'enemy')!;
      expect(enemyPort).toBeDefined();

      // If no initial second player port, capture a neutral one first
      const capTarget = outpost ?? world.getState().ports.find((p) => p.faction === 'neutral')!;
      if (capTarget.faction !== 'player') {
        const flag = world.getFlagship()!;
        for (const s of [...world.getShips()]) if (s.faction === 'enemy') world.removeShip(s.id);
        flag.body.setTranslation({ x: capTarget.x_M, y: capTarget.y_M }, true);
        flag.body.setLinvel({ x: 0, y: 0 }, true);
        for (let i = 0; i < Math.ceil(9 / FIXED_DT); i += 1) world.advanceTick();
      }
      const defendedOutpost = world.getState().ports.find((p) => p.faction === 'player' && !p.isHomePort)!;
      expect(defendedOutpost).toBeDefined();

      // Trigger enemy counter-attack if not already dispatched by port capture
      if (!world.getState().fleetBlips.some((b) => b.missionType === 'counter_attack')) {
        director.strategy.onPortCaptured(
          world.getMutablePorts().find((p) => p.id === defendedOutpost.id)!,
          director.getFleets() as never,
          world.getPorts(),
          world.getPrng(),
          director.progression,
          world.getSimTimeS(),
        );
      }
      expect(director.strategy.getTheaterAlert()).toBeGreaterThanOrEqual(1);
      expect(world.getState().fleetBlips.some((b) => b.missionType === 'counter_attack')).toBe(true);

      // Verify Garrison Scramble diverts dormant patrols when an Enemy Port is threatened
      const mEnemyPort = world.getMutablePorts().find((p) => p.faction === 'enemy');
      if (mEnemyPort !== undefined) {
        mEnemyPort.captureState = 'capturing';
        for (let i = 0; i < Math.ceil(2.2 / FIXED_DT); i += 1) world.advanceTick();
        expect(world.getState().fleetBlips.some((b) => b.missionType === 'scramble' || b.missionType === 'counter_attack')).toBe(true);
        mEnemyPort.captureState = 'secure';
      }

      // 1. Place an enemy Task Force Flagship unopposed inside defendedOutpost -> captureProgress drops & flips port to 'enemy'
      for (const s of [...world.getShips()]) if (s.faction === 'player' && s.id !== world.getFlagship()?.id) world.removeShip(s.id);
      const flagship = world.getFlagship()!;
      flagship.body.setTranslation({ x: defendedOutpost.x_M + 260, y: defendedOutpost.y_M }, true);

      const enemyTfFlagship = world.spawnShip(CORVETTE_MK1_BLUEPRINT, defendedOutpost.x_M, defendedOutpost.y_M, 0, 'enemy', false);
      enemyTfFlagship.aiMem.isTaskForceFlagship = true;
      const enemyTfEscort = world.spawnShip(GUNBOAT_STRIKER_BLUEPRINT, defendedOutpost.x_M + 8, defendedOutpost.y_M, 0, 'enemy', false);

      // Kill TF Flagship first -> surviving escort CANNOT reclaim port!
      const pBefore = world.getState().ports.find((p) => p.id === defendedOutpost.id)!.captureProgress;
      for (let i = 0; i < 60; i += 1) {
        enemyTfFlagship.body.setTranslation({ x: defendedOutpost.x_M, y: defendedOutpost.y_M }, true);
        world.advanceTick();
      }
      const pMid = world.getState().ports.find((p) => p.id === defendedOutpost.id)!;
      const midProgress = pMid.captureProgress;
      expect(midProgress).toBeLessThan(pBefore);
      expect(pMid.captureState).toBe('contested');

      world.destroyShipSlot(enemyTfFlagship.id, 0);
      for (let i = 0; i < 120; i += 1) {
        enemyTfEscort.body.setTranslation({ x: defendedOutpost.x_M, y: defendedOutpost.y_M }, true);
        world.advanceTick();
      }
      const pRecovered = world.getState().ports.find((p) => p.id === defendedOutpost.id)!;
      expect(pRecovered.faction).toBe('player');
      expect(pRecovered.captureProgress).toBeGreaterThan(midProgress);

      // Clear active ships so unopposed TF Flagship capture isn't shot down mid-loop, then verify Flagship-only reclamation
      for (const s of [...world.getShips()]) if (s.id !== flagship.id) world.removeShip(s.id);
      const liveTfFlagship = world.spawnShip(CORVETTE_MK1_BLUEPRINT, defendedOutpost.x_M, defendedOutpost.y_M, 0, 'enemy', false);
      liveTfFlagship.aiMem.isTaskForceFlagship = true;
      for (let i = 0; i < Math.ceil(19 / FIXED_DT); i += 1) {
        if (world.getState().ships.some((s) => s.id === liveTfFlagship.id)) {
          liveTfFlagship.body.setTranslation({ x: defendedOutpost.x_M, y: defendedOutpost.y_M }, true);
          liveTfFlagship.body.setLinvel({ x: 0, y: 0 }, true);
        }
        world.advanceTick();
      }
      expect(world.getState().ports.find((p) => p.id === defendedOutpost.id)!.faction).toBe('enemy');
      void wrapAngleSigned;
    } finally {
      world.dispose();
    }
  });
});

function worldStepKeepStatic(world: World, ship: { body: { setTranslation: (v: { x: number; y: number }, w: boolean) => void } }, x: number, y: number): void {
  ship.body.setTranslation({ x, y }, true);
  world.advanceTick();
}
