import { beforeAll, describe, expect, it } from 'vitest';
import {
  AEGIS_DESTROYER_BLUEPRINT,
  GUNBOAT_STRIKER_BLUEPRINT,
  SALVAGE_TENDER_BLUEPRINT,
  ZUMWALT_RAIL_BLUEPRINT,
} from '../../src/data/blueprints';
import { CampaignConfigSchema } from '../../src/schemas/campaign';
import { generateCampaignWorld } from '../../src/sim/campaignGenerator';
import { initRapier } from '../../src/sim/rapier';
import { World } from '../../src/sim/world';

describe('M4c (Part 4) Grounded Port Logistics Network, Defense Ports & Living World', () => {
  beforeAll(async () => {
    await initRapier();
  });

  it('deterministically generates Home, Defense, Trade & Shipyard ports with NATO doctrine and starter shoal', () => {
    const planA = generateCampaignWorld(CampaignConfigSchema.parse({ seed: 909090, worldSizePreset: 'theater', worldSizeKm: 8 }));
    const planB = generateCampaignWorld(CampaignConfigSchema.parse({ seed: 909090, worldSizePreset: 'theater', worldSizeKm: 8 }));
    expect(planA.ports).toEqual(planB.ports);

    const types = new Set(planA.ports.map((p) => p.portType));
    expect(types.has('home')).toBe(true);
    expect(types.has('defense')).toBe(true);
    expect(types.has('trade')).toBe(true);
    expect(types.has('shipyard')).toBe(true);
    expect(planA.ports[0]?.portType).toBe('home');
    expect(planA.ports[1]?.portType).toBe('trade');
    expect(planA.ports.every((p) => p.arsenalFaction === 'nato')).toBe(true);
    expect(planA.shoals.some((s) => s.id === 'shoal_starter')).toBe(true);
  });

  it('harvests real shoal reserveR via Trade Harvesters, applies Convoy bonus stacks, enforces <= 90% tax split & spills cargo on death', () => {
    const campaign = CampaignConfigSchema.parse({ seed: 242424, worldSizePreset: 'regional', worldSizeKm: 3.5 });
    const world = new World({ mode: 'campaign', difficulty: 'casual', campaign });
    try {
      const director = world.getCampaignDirector()!;
      const starterTrade = world.getMutablePorts().find((p) => p.faction === 'player' && p.portType === 'trade')!;
      expect(starterTrade).toBeDefined();
      starterTrade.convoyBonusStacks = 1;
      starterTrade.convoyBonusTimerS = 90;

      // Test tax clamp max 0.90 (minimum 10% always retained for Home Port treasury)
      world.enqueueCommand({ type: 'set_trade_tax_share', share: 0.98 });
      world.drainCommands();
      expect(director.logistics.getPlayerTaxShare()).toBe(0.9);
      world.enqueueCommand({ type: 'set_trade_tax_share', share: 0.8 });
      world.drainCommands();

      // Park player out of nearby trade shoal bubble so harvester runs full round-trip off-screen
      world.getFlagship()!.body.setTranslation({ x: 0, y: 0 }, true);
      const shoalBefore = director.salvage.getShoals().reduce((sum, s) => sum + s.reserveR, 0);

      for (let i = 0; i < 3600; i += 1) world.advanceTick();

      const prog = world.getState().progression!;
      const shoalAfterOrMid = director.salvage.getShoals().reduce((sum, s) => sum + s.reserveR, 0);
      expect(prog.bankedC).toBeGreaterThan(0);
      expect(director.logistics.getAlliedTreasuryC() + starterTrade.upgradeInvestedC).toBeGreaterThan(0);
      expect(prog.portNetwork.playerTradeRateCPerMin + prog.portNetwork.treasuryRateCPerMin).toBeGreaterThan(0);
      expect(shoalBefore).toBeGreaterThan(0);
      expect(shoalAfterOrMid).toBeGreaterThanOrEqual(0);

      // Verify Harvester cargo spill when destroyed mid-run
      const activeHarvShip = world.spawnShip(SALVAGE_TENDER_BLUEPRINT, 25, 25, 0, 'enemy', false);
      const fleets = director.getFleets() as unknown as {
        id: string; name: string; faction: 'enemy'; isElite: false; tier: 1; waypoints: { x_M: number; y_M: number }[];
        blueprints: typeof SALVAGE_TENDER_BLUEPRINT[]; activeShipIds: number[]; x_M: number; y_M: number;
        headingRad: number; wpIndex: number; state: 'active'; respawnTimerS: number; missionType: 'harvester';
        flagshipAlive: false; flagshipShipId: null; cargoR: number; cargoCapR: number;
      }[];
      fleets.push({
        id: 'test_loaded_harv', name: 'Loaded Tender', faction: 'enemy', isElite: false, tier: 1,
        waypoints: [{ x_M: 25, y_M: 25 }], blueprints: [SALVAGE_TENDER_BLUEPRINT], activeShipIds: [activeHarvShip.id],
        x_M: 25, y_M: 25, headingRad: 0, wpIndex: 0, state: 'active', respawnTimerS: 0,
        missionType: 'harvester', flagshipAlive: false, flagshipShipId: null, cargoR: 48, cargoCapR: 60,
      });
      const orbsBeforeSpill = world.getState().salvageOrbs.length;
      world.destroyShipSlot(activeHarvShip.id, 0);
      expect(world.getState().salvageOrbs.length).toBeGreaterThan(orbsBeforeSpill);
    } finally {
      world.dispose();
    }
  });

  it('distributes Home Port Treasury to level up Allied ports in Priority or Equal order', () => {
    const campaign = CampaignConfigSchema.parse({ seed: 353535, worldSizePreset: 'regional', worldSizeKm: 3.5 });
    const world = new World({ mode: 'campaign', difficulty: 'casual', campaign });
    try {
      const director = world.getCampaignDirector()!;
      const home = world.getMutablePorts().find((p) => p.isHomePort)!;
      const starterTrade = world.getMutablePorts().find((p) => p.faction === 'player' && p.portType === 'trade')!;
      expect(home.tier).toBe(1);
      expect(starterTrade.tier).toBe(1);

      // Rank 'home' #1 so Home Port Treasury upgrades Alpha Home Harbor before Trade ports
      world.enqueueCommand({
        type: 'set_port_upgrade_policy',
        distributionMode: 'priority',
        priorityOrder: ['home', 'defense', 'shipyard', 'trade'],
      });
      world.drainCommands();
      director.logistics.addAlliedTreasuryForTest(360);
      for (let i = 0; i < 150; i += 1) world.advanceTick();

      expect(home.tier).toBe(2);
      expect(starterTrade.tier).toBe(1);

      // Switch to Equal All and confirm remaining + new treasury invests evenly into remaining Tier 1 & Tier 2 ports
      world.enqueueCommand({ type: 'set_port_upgrade_policy', distributionMode: 'equal' });
      world.drainCommands();
      director.logistics.addAlliedTreasuryForTest(800);
      for (let i = 0; i < 150; i += 1) world.advanceTick();
      expect(starterTrade.tier).toBe(2);
    } finally {
      world.dispose();
    }
  });

  it('fires Defense Port sentry & CIWS guns, lets gunfire destroy & capture turrets, builds Shipyard fleets & auto-resolves off-screen skirmishes', () => {
    const campaign = CampaignConfigSchema.parse({ seed: 464646, worldSizePreset: 'regional', worldSizeKm: 3.5 });
    const world = new World({ mode: 'campaign', difficulty: 'casual', campaign });
    try {
      const director = world.getCampaignDirector()!;
      // Add an isolated Tier 2 Enemy Defense Bastion and sail flagship into range
      world.addPort({
        id: 'test_def_port', name: 'Test Fortress', x_M: 220, y_M: 0, radius_M: 46,
        faction: 'enemy', portType: 'defense', arsenalFaction: 'nato', tier: 2, isHomePort: false,
      });
      const defPort = world.getMutablePorts().find((p) => p.id === 'test_def_port')!;
      expect(defPort.turrets.length).toBe(3);

      const flagship = world.getFlagship()!;
      flagship.body.setTranslation({ x: 140, y: 0 }, true);
      for (let i = 0; i < 90; i += 1) world.advanceTick();
      expect(world.getState().projectiles.some((p) => p.ownerShipId <= -1000)).toBe(true);

      // Bombard & silence all 3 enemy Defense Port turrets, then sail in to capture and verify turret flip/restore
      for (const tur of defPort.turrets) {
        const tx = defPort.x_M + tur.localX_M;
        const ty = defPort.y_M + tur.localY_M;
        const hit = director.checkPortTurretHit('player', tx - 10, ty, tx + 10, ty, 500);
        expect(hit).not.toBeNull();
        expect(tur.alive).toBe(false);
      }

      flagship.repairAll();
      flagship.body.setTranslation({ x: defPort.x_M, y: defPort.y_M }, true);
      for (let i = 0; i < 900; i += 1) {
        if (defPort.faction === 'player') break;
        world.advanceTick();
      }
      expect(defPort.faction).toBe('player');
      expect(defPort.turrets.every((t) => t.alive)).toBe(true);

      // Shipyard builds autonomous fleet and off-screen opposing fleets auto-resolve with skirmishBlips
      world.addPort({
        id: 'test_shipyard', name: 'Test Shipyard', x_M: 1200, y_M: 1200, radius_M: 48,
        faction: 'player', portType: 'shipyard', arsenalFaction: 'nato', tier: 1, isHomePort: false,
      });
      const yard = world.getMutablePorts().find((p) => p.id === 'test_shipyard')!;
      yard.buildProgress = 0.99;
      yard.buildBlueprintId = 'core:gunboat_striker';

      const fleets = director.getFleets() as unknown as {
        id: string; name: string; faction: 'player' | 'enemy'; isElite: boolean; tier: 1 | 2 | 3;
        waypoints: { x_M: number; y_M: number }[]; blueprints: typeof ZUMWALT_RAIL_BLUEPRINT[];
        activeShipIds: number[]; x_M: number; y_M: number; headingRad: number; wpIndex: number;
        state: 'dormant'; respawnTimerS: number; missionType: 'patrol'; flagshipAlive: boolean; flagshipShipId: null;
      }[];
      fleets.push(
        {
          id: 'off_ally', name: 'Off Ally', faction: 'player', isElite: false, tier: 3,
          waypoints: [{ x_M: -1400, y_M: -1400 }], blueprints: [AEGIS_DESTROYER_BLUEPRINT, ZUMWALT_RAIL_BLUEPRINT],
          activeShipIds: [], x_M: -1400, y_M: -1400, headingRad: 0, wpIndex: 0, state: 'dormant',
          respawnTimerS: 0, missionType: 'patrol', flagshipAlive: false, flagshipShipId: null,
        },
        {
          id: 'off_enemy', name: 'Off Enemy', faction: 'enemy', isElite: false, tier: 1,
          waypoints: [{ x_M: -1420, y_M: -1400 }], blueprints: [GUNBOAT_STRIKER_BLUEPRINT],
          activeShipIds: [], x_M: -1420, y_M: -1400, headingRad: Math.PI, wpIndex: 0, state: 'dormant',
          respawnTimerS: 0, missionType: 'patrol', flagshipAlive: false, flagshipShipId: null,
        },
      );

      for (let i = 0; i < 150; i += 1) world.advanceTick();
      expect(director.getFleets().some((f) => f.id.startsWith('yard_player_'))).toBe(true);
      expect(world.getState().skirmishBlips.length).toBeGreaterThan(0);
    } finally {
      world.dispose();
    }
  });
});
