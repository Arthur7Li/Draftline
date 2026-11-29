import { beforeAll, describe, expect, it } from 'vitest';
import { CampaignConfigSchema } from '../../src/schemas/campaign';
import { generateCampaignWorld } from '../../src/sim/campaignGenerator';
import { FIXED_DT, REGROW_COOLDOWN_S } from '../../src/sim/constants';
import { initRapier } from '../../src/sim/rapier';
import { World } from '../../src/sim/world';

describe('M4b + M4c (Part 1) Campaign World Generator, Active Bubble & Survival Loop', () => {
  beforeAll(async () => {
    await initRapier();
  });

  it('deterministically generates scaled worlds with port-clear archipelago channels', () => {
    const cfgA = CampaignConfigSchema.parse({ seed: 771122, worldSize: 'standard' });
    const planA1 = generateCampaignWorld(cfgA);
    const planA2 = generateCampaignWorld(cfgA);
    expect(planA1).toEqual(planA2);

    const planDiffSeed = generateCampaignWorld({ ...cfgA, seed: 881133 });
    expect(planDiffSeed.ports[1]).not.toEqual(planA1.ports[1]);

    const compact = generateCampaignWorld({ seed: 101, worldSize: 'compact', islandDensity: 'low', portDensity: 'low', eliteFleetDensity: 'low' });
    const vast = generateCampaignWorld({ seed: 101, worldSize: 'vast', islandDensity: 'high', portDensity: 'high', eliteFleetDensity: 'high' });

    expect(compact.halfWidth_M).toBe(800);
    expect(planA1.halfWidth_M).toBe(1400);
    expect(vast.halfWidth_M).toBe(2100);
    expect(vast.islands.length).toBeGreaterThan(compact.islands.length);
    expect(vast.ports.length).toBeGreaterThan(compact.ports.length);
    expect(vast.fleets.filter((f) => f.isElite).length).toBeGreaterThan(compact.fleets.filter((f) => f.isElite).length);

    // Every generated island clears all port basins and the central (0,0) Home Harbor spawn
    for (const isl of vast.islands) {
      expect(Math.hypot(isl.x_M, isl.y_M)).toBeGreaterThan(52 + isl.radius_M + 40);
      for (const port of vast.ports) {
        const dist = Math.hypot(isl.x_M - port.x_M, isl.y_M - port.y_M);
        expect(dist).toBeGreaterThan(port.radius_M + isl.radius_M + 40);
      }
    }
  });

  it('streams fleets inside Active Bubble and roams dormant Elite Agents at zero Rapier cost', () => {
    const campaign = CampaignConfigSchema.parse({
      seed: 424242,
      worldSize: 'standard',
      eliteFleetDensity: 'high',
    });
    const world = new World({ mode: 'campaign', difficulty: 'casual', campaign });
    try {
      const start = world.getState();
      expect(start.mode).toBe('campaign');
      expect(start.difficulty).toBe('casual');
      expect(start.friendlyFire).toBe(false);
      expect(start.flagship?.name).toBe('Gunboat Striker');
      expect(start.dockedPortName).toBe('Alpha Home Harbor');
      expect(start.ports.length).toBeGreaterThanOrEqual(8);
      expect(start.ships.length).toBeLessThan(12);

      // Find an initially dormant Elite Agent blip far outside the 420m spawn bubble
      const eliteBefore = start.fleetBlips.find((b) => b.isElite && !b.active);
      expect(eliteBefore).toBeDefined();
      const bx0 = eliteBefore?.x_M ?? 0;
      const by0 = eliteBefore?.y_M ?? 0;

      // Advance 2.0 s: dormant Elite Agent moves along patrol loop without spawning Rapier bodies
      const initialShipCount = start.ships.length;
      for (let i = 0; i < 120; i += 1) {
        world.advanceTick();
      }
      const afterWait = world.getState();
      const eliteMoved = afterWait.fleetBlips.find((b) => b.id === eliteBefore?.id);
      expect(eliteMoved).toBeDefined();
      expect(eliteMoved?.active).toBe(false);
      expect(Math.hypot((eliteMoved?.x_M ?? bx0) - bx0, (eliteMoved?.y_M ?? by0) - by0)).toBeGreaterThan(10);
      expect(afterWait.ships.length).toBe(initialShipCount);

      // Move flagship within 250 m of that Elite Agent -> materializes seamlessly on next stream cycle!
      const flagship = world.getFlagship();
      expect(flagship).not.toBeNull();
      flagship?.body.setTranslation({ x: (eliteMoved?.x_M ?? 0) - 220, y: eliteMoved?.y_M ?? 0 }, true);
      for (let i = 0; i < 20; i += 1) {
        world.advanceTick();
      }
      const afterApproach = world.getState();
      const eliteActive = afterApproach.fleetBlips.find((b) => b.id === eliteBefore?.id);
      expect(eliteActive?.active).toBe(true);
      expect(afterApproach.ships.some((s) => s.isElite)).toBe(true);

      // Move flagship back to Home Harbor (dist > 760m) -> Elite fleet hibernates cleanly!
      flagship?.body.setTranslation({ x: 0, y: 0 }, true);
      for (let i = 0; i < 25; i += 1) {
        world.advanceTick();
      }
      const afterReturn = world.getState();
      const eliteDormant = afterReturn.fleetBlips.find((b) => b.id === eliteBefore?.id);
      expect(eliteDormant?.active).toBe(false);
    } finally {
      world.dispose();
    }
  });

  it('enforces Hardcore friendlyFire, 2x Port repair aura, Allied Re-Possession & Home Port Respawn', () => {
    const campaign = CampaignConfigSchema.parse({
      seed: 314159,
      worldSize: 'compact',
      difficulty: 'hardcore',
      starterShipId: 'core:starter_keel',
    });
    const world = new World({ mode: 'campaign', difficulty: 'hardcore', campaign });
    try {
      const s0 = world.getState();
      expect(s0.difficulty).toBe('hardcore');
      expect(s0.friendlyFire).toBe(true);
      expect(s0.flagship?.name).toBe('Starter Keel');
      expect(s0.dockedPortName).toBe('Alpha Home Harbor');

      // Destroy 4 outer blocks while docked at Home Harbor -> 2x regrowth restores faster than 3s+1.2s
      const flagship = world.getFlagship();
      expect(flagship).not.toBeNull();
      const fId = flagship?.id ?? 0;
      const bowIdx = flagship?.findAliveSlotAtWorldPoint(4, 0) ?? -1;
      expect(bowIdx).toBeGreaterThan(0);
      expect(world.destroyShipSlot(fId, bowIdx)).toBe(true);

      // In open water cooldown is 3.0 s; docked 2x cuts wait in half (~1.6 s)
      const halfCooldownTicks = Math.ceil((REGROW_COOLDOWN_S * 0.55) / FIXED_DT);
      for (let i = 0; i < halfCooldownTicks; i += 1) {
        world.advanceTick();
      }
      expect(world.getFlagship()?.getView().aliveCount).toBe(world.getFlagship()?.getView().totalCount);

      // Test Allied Re-Possession after Command Core loss
      const allyBefore = world.getState().ships.find((s) => s.faction === 'player' && s.id !== fId);
      expect(allyBefore).toBeDefined();
      expect(world.destroyShipSlot(fId, 0)).toBe(true);
      expect(world.getFlagship()).toBeNull();

      world.enqueueCommand({ type: 'take_command_allied' });
      world.drainCommands();
      expect(world.getFlagship()?.id).toBe(allyBefore?.id);
      expect(world.getFlagship()?.aiControlled).toBe(false);

      // Test Home Port Respawn (preserves world ports & terrain!)
      const portCountBefore = world.getState().ports.length;
      world.enqueueCommand({ type: 'respawn_flagship' });
      world.drainCommands();
      const sRespawn = world.getState();
      expect(sRespawn.flagship).not.toBeNull();
      expect(sRespawn.flagship?.name).toBe('Starter Keel');
      expect(Math.hypot(sRespawn.flagship?.x_M ?? 99, sRespawn.flagship?.y_M ?? 99)).toBeLessThan(1);
      expect(sRespawn.ports.length).toBe(portCountBefore);
    } finally {
      world.dispose();
    }
  });
});
