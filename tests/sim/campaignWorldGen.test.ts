import { beforeAll, describe, expect, it } from 'vitest';
import { CampaignConfigSchema } from '../../src/schemas/campaign';
import { generateCampaignWorld } from '../../src/sim/campaignGenerator';
import { FIXED_DT, REGROW_COOLDOWN_S } from '../../src/sim/constants';
import { initRapier } from '../../src/sim/rapier';
import { SpatialCircleGrid, type SpatialCircle } from '../../src/sim/spatialObstacles';
import { World } from '../../src/sim/world';

describe('M4c Campaign Massive Worldgen, Spatial Hash Grid & Active Bubble', () => {
  beforeAll(async () => {
    await initRapier();
  });

  it('deterministically generates 4-20 km worlds, continuous sliders & spatial parity', () => {
    const cfgA = CampaignConfigSchema.parse({ seed: 771122, worldSizePreset: 'theater', worldSizeKm: 8 });
    const planA1 = generateCampaignWorld(cfgA);
    const planA2 = generateCampaignWorld(cfgA);
    expect(planA1).toEqual(planA2);

    const planDiffSeed = generateCampaignWorld({ ...cfgA, seed: 881133 });
    expect(planDiffSeed.ports[1]).not.toEqual(planA1.ports[1]);

    const t0 = performance.now();
    const massive = generateCampaignWorld({
      seed: 101, worldSizePreset: 'massive', worldSizeKm: 20,
      islandScale: 1.8, islandSizeScale: 1.2, portScale: 1.6, eliteFleetScale: 1.8, resourceScale: 1.6,
    });
    const genMs = performance.now() - t0;
    expect(genMs).toBeLessThan(200);
    expect(massive.halfWidth_M).toBe(10000);
    expect(massive.ports.length).toBeGreaterThan(planA1.ports.length);
    expect(massive.islands.length).toBeGreaterThan(planA1.islands.length);
    expect(massive.shoals.length).toBeGreaterThan(planA1.shoals.length);
    expect(massive.fleets.filter((f) => f.isElite).length).toBeGreaterThan(planA1.fleets.filter((f) => f.isElite).length);

    // Zero slider bounds
    const openSea = generateCampaignWorld({ seed: 55, worldSizeKm: 4, islandScale: 0, eliteFleetScale: 0 });
    expect(openSea.islands.length).toBe(0);
    expect(openSea.fleets.filter((f) => f.isElite).length).toBe(0);

    // Every generated island clears all port basins and Alpha Home Harbor (0, 0)
    for (const isl of massive.islands) {
      expect(Math.hypot(isl.x_M, isl.y_M)).toBeGreaterThan(52 + isl.radius_M + 40);
      for (const port of massive.ports) {
        expect(Math.hypot(isl.x_M - port.x_M, isl.y_M - port.y_M)).toBeGreaterThan(port.radius_M + isl.radius_M + 40);
      }
    }

    // SpatialCircleGrid radius query matches brute-force scan identically
    const grid = new SpatialCircleGrid<SpatialCircle>();
    for (const isl of massive.islands) grid.insert(isl);
    const out: SpatialCircle[] = [];
    grid.fillInRadius(1200, -900, 950, out);
    const brute = massive.islands.filter((isl) => Math.hypot(isl.x_M - 1200, isl.y_M + 900) <= 950 + isl.radius_M);
    expect(out.length).toBe(brute.length);
    expect(new Set(out)).toEqual(new Set(brute));
  });

  it('streams fleets inside Active Bubble and roams dormant Elite Agents at zero Rapier cost', () => {
    const campaign = CampaignConfigSchema.parse({
      seed: 424242, worldSizePreset: 'regional', worldSizeKm: 4, eliteFleetScale: 2.0,
    });
    const world = new World({ mode: 'campaign', difficulty: 'casual', campaign });
    try {
      const start = world.getState();
      expect(start.mode).toBe('campaign');
      expect(start.difficulty).toBe('casual');
      expect(start.friendlyFire).toBe(false);
      expect(start.flagship?.name).toBe('Gunboat Striker');
      expect(start.dockedPortName).toBe('Alpha Home Harbor');
      expect(start.ports.length).toBeGreaterThanOrEqual(4);

      const eliteBefore = start.fleetBlips.find((b) => b.isElite && !b.active);
      expect(eliteBefore).toBeDefined();
      const bx0 = eliteBefore?.x_M ?? 0;
      const by0 = eliteBefore?.y_M ?? 0;
      const initialShipCount = start.ships.length;

      for (let i = 0; i < 120; i += 1) world.advanceTick();
      const afterWait = world.getState();
      const eliteMoved = afterWait.fleetBlips.find((b) => b.id === eliteBefore?.id);
      expect(eliteMoved?.active).toBe(false);
      expect(Math.hypot((eliteMoved?.x_M ?? bx0) - bx0, (eliteMoved?.y_M ?? by0) - by0)).toBeGreaterThan(10);
      expect(afterWait.ships.length).toBe(initialShipCount);

      const flagship = world.getFlagship();
      flagship?.body.setTranslation({ x: (eliteMoved?.x_M ?? 0) - 220, y: eliteMoved?.y_M ?? 0 }, true);
      for (let i = 0; i < 20; i += 1) world.advanceTick();
      const afterApproach = world.getState();
      expect(afterApproach.fleetBlips.find((b) => b.id === eliteBefore?.id)?.active).toBe(true);
      expect(afterApproach.ships.some((s) => s.isElite)).toBe(true);

      flagship?.body.setTranslation({ x: 0, y: 0 }, true);
      for (let i = 0; i < 25; i += 1) world.advanceTick();
      expect(world.getState().fleetBlips.find((b) => b.id === eliteBefore?.id)?.active).toBe(false);
    } finally {
      world.dispose();
    }
  });

  it('enforces Hardcore friendlyFire, 2x Port repair aura, Allied Re-Possession & Port Respawn', () => {
    const campaign = CampaignConfigSchema.parse({
      seed: 314159, worldSizePreset: 'regional', worldSizeKm: 3.5, difficulty: 'hardcore', starterShipId: 'core:starter_keel',
    });
    const world = new World({ mode: 'campaign', difficulty: 'hardcore', campaign });
    try {
      const s0 = world.getState();
      expect(s0.difficulty).toBe('hardcore');
      expect(s0.friendlyFire).toBe(true);
      expect(s0.flagship?.name).toBe('Starter Keel');
      expect(s0.dockedPortName).toBe('Alpha Home Harbor');

      const flagship = world.getFlagship();
      const fId = flagship?.id ?? 0;
      const bowIdx = flagship?.findAliveSlotAtWorldPoint(4, 0) ?? -1;
      expect(bowIdx).toBeGreaterThan(0);
      expect(world.destroyShipSlot(fId, bowIdx)).toBe(true);

      const halfCooldownTicks = Math.ceil((REGROW_COOLDOWN_S * 0.55) / FIXED_DT);
      for (let i = 0; i < halfCooldownTicks; i += 1) world.advanceTick();
      expect(world.getFlagship()?.getView().aliveCount).toBe(world.getFlagship()?.getView().totalCount);

      const allyBefore = world.getState().ships.find((s) => s.faction === 'player' && s.id !== fId);
      expect(allyBefore).toBeDefined();
      expect(world.destroyShipSlot(fId, 0)).toBe(true);
      expect(world.getFlagship()).toBeNull();

      world.enqueueCommand({ type: 'take_command_allied' });
      world.drainCommands();
      expect(world.getFlagship()?.id).toBe(allyBefore?.id);
      expect(world.getFlagship()?.aiControlled).toBe(false);

      const portCountBefore = world.getState().ports.length;
      world.enqueueCommand({ type: 'respawn_flagship' });
      world.drainCommands();
      const sRespawn = world.getState();
      expect(sRespawn.flagship?.name).toBe('Starter Keel');
      expect(Math.hypot(sRespawn.flagship?.x_M ?? 99, sRespawn.flagship?.y_M ?? 99)).toBeLessThan(1);
      expect(sRespawn.ports.length).toBe(portCountBefore);
    } finally {
      world.dispose();
    }
  });
});
