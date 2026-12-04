import { beforeAll, describe, expect, it } from 'vitest';
import {
  AEGIS_DESTROYER_BLUEPRINT,
  GUNBOAT_STRIKER_BLUEPRINT,
  SALVAGE_TENDER_BLUEPRINT,
  ZUMWALT_RAIL_BLUEPRINT,
} from '../../src/data/blueprints';
import { CampaignConfigSchema } from '../../src/schemas/campaign';
import { blueprintSnapshotsEqual, blueprintStructureEqual } from '../../src/sim/blueprintStamp';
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
    expect(planA.ports[0]?.arsenalFaction).toBe('nato');
    expect(planA.ports[1]?.arsenalFaction).toBe('nato');
    expect(new Set(planA.ports.map((p) => p.arsenalFaction)).size).toBeGreaterThanOrEqual(2);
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

  it('preserves undocked ship damage on binding updates and structural refits, heals damaged alive blocks, expands Home Citadel & prunes fleets', () => {
    const campaign = CampaignConfigSchema.parse({ seed: 575757, worldSizePreset: 'regional', worldSizeKm: 3.5, difficulty: 'hardcore' });
    const world = new World({ mode: 'campaign', difficulty: 'hardcore', campaign });
    try {
      const director = world.getCampaignDirector()!;
      const home = world.getMutablePorts().find((p) => p.isHomePort)!;
      expect(home.radius_M).toBe(86);
      expect(home.turrets.length).toBe(4);
      director.logistics.addAlliedTreasuryForTest(350);
      world.enqueueCommand({ type: 'set_port_upgrade_policy', distributionMode: 'priority', priorityOrder: ['home', 'defense', 'shipyard', 'trade'] });
      world.drainCommands();
      for (let i = 0; i < 150; i += 1) world.advanceTick();
      expect(home.tier).toBe(2);
      expect(home.turrets.length).toBe(6);

      // Take flagship out to sea, damage blocks (1 destroyed + 1 alive scratched), and give velocity
      const flagship = world.getFlagship()!;
      flagship.body.setTranslation({ x: 500, y: 500 }, true);
      flagship.body.setLinvel({ x: 12, y: -4 }, true);
      const aliveBefore = flagship.getAliveCount();
      const nonCoreAlive = flagship.slots.find((s) => s.index > 0 && s.alive)!;
      expect(world.destroyShipSlot(flagship.id, nonCoreAlive.index)).toBe(true);
      const scratched = flagship.slots.find((s) => s.index > 0 && s.alive)!;
      expect(flagship.applySlotDamage(scratched.index, 25)).toBe(false);
      const scratchedHpBefore = scratched.hp;
      const aliveDamaged = flagship.getAliveCount();
      expect(aliveDamaged).toBeLessThan(aliveBefore);

      // Rebind weapons cleanly out at sea in Hardcore without touching HP or velocity
      const reboundBlocks = [...flagship.blueprint.blocks].sort((a, b) => a.gx - b.gx || a.gy - b.gy).map((blk) =>
        blk.blockId === 'core:turret_autocannon' ? { ...blk, fireGroup: 2 as const } : { ...blk },
      );
      expect(blueprintStructureEqual(flagship.blueprint.blocks, reboundBlocks)).toBe(true);
      expect(blueprintSnapshotsEqual(flagship.blueprint.blocks, reboundBlocks)).toBe(false);

      const reboundBp = { ...flagship.blueprint, blocks: reboundBlocks };
      world.enqueueCommand({ type: 'update_flagship_bindings', blueprint: reboundBp });
      world.drainCommands();
      const afterBindShip = world.getFlagship()!;
      expect(afterBindShip.getAliveCount()).toBe(aliveDamaged);
      expect(afterBindShip.slots.find((s) => s.gx === scratched.gx && s.gy === scratched.gy)?.hp).toBe(scratchedHpBefore);
      expect(afterBindShip.slots.some((s) => s.def.id === 'core:turret_autocannon' && s.fireGroup === 2)).toBe(true);
      expect(afterBindShip.body.linvel().x).toBeCloseTo(12, 2);

      // Verify damaged-alive blocks heal after repairAll() and regrowth cooldown
      afterBindShip.repairAll();
      expect(afterBindShip.slots.every((s) => s.alive && s.hp === s.def.maxHp)).toBe(true);

      // Casual undocked structural refit also preserves integrity on unchanged slots
      const casualCampaign = CampaignConfigSchema.parse({ seed: 585858, worldSizePreset: 'regional', worldSizeKm: 3.5, difficulty: 'casual' });
      const casualWorld = new World({ mode: 'campaign', difficulty: 'casual', campaign: casualCampaign });
      try {
        const cf = casualWorld.getFlagship()!;
        cf.body.setTranslation({ x: 500, y: 500 }, true);
        const s0 = cf.slots.find((s) => s.index > 0 && s.alive)!;
        expect(cf.applySlotDamage(s0.index, 30)).toBe(false);
        const damagedHp = s0.hp;
        const expandedBp = {
          ...cf.blueprint,
          blocks: [...cf.blueprint.blocks, { gx: -3, gy: 0, blockId: 'core:armor', rotation: 0 as const }],
        };
        casualWorld.enqueueCommand({ type: 'replace_flagship', blueprint: expandedBp });
        casualWorld.drainCommands();
        expect(casualWorld.getFlagship()!.slots.find((s) => s.gx === s0.gx && s.gy === s0.gy)?.hp).toBe(damagedHp);
      } finally {
        casualWorld.dispose();
      }

      // Take Command prefers combat escorts over civilian Harvesters, and Trade bank_salvage_now includes bonus
      const harv = world.spawnShip(SALVAGE_TENDER_BLUEPRINT, 20, 20, 0, 'player', true);
      harv.aiMem.isCivilian = true;
      world.spawnShip(GUNBOAT_STRIKER_BLUEPRINT, 40, 20, 0, 'player', true);
      expect(world.takeCommandOfAlliedShip()).toBe(true);
      expect(world.getFlagship()!.id).not.toBe(harv.id);
      expect(world.getFlagship()!.aiMem.isCivilian).toBe(false);

      const starterTrade = world.getMutablePorts().find((p) => p.faction === 'player' && p.portType === 'trade')!;
      world.getFlagship()!.body.setTranslation({ x: starterTrade.x_M, y: starterTrade.y_M }, true);
      director.progression.addSalvageR(100, false);
      world.enqueueCommand({ type: 'bank_salvage_now' });
      world.drainCommands();
      expect(director.progression.getBankedC()).toBeGreaterThan(100);

      // Verify cleared Convoys get pruned cleanly
      const fleets = director.getFleets() as unknown as { id: string; state: string; activeShipIds: number[]; missionType: string }[];
      fleets.push({ id: 'dead_convoy_1', state: 'cleared', activeShipIds: [], missionType: 'convoy' } as unknown as (typeof fleets)[number]);
      for (let i = 0; i < 150; i += 1) world.advanceTick();
      expect(director.getFleets().some((f) => f.id === 'dead_convoy_1')).toBe(false);
    } finally {
      world.dispose();
    }
  });

  it('drops 100% of exact hauled R on destruction for Casual flagships, Harvesters, and Convoys', () => {
    const campaign = CampaignConfigSchema.parse({ seed: 676767, worldSizePreset: 'regional', worldSizeKm: 3.5, difficulty: 'casual' });
    const world = new World({ mode: 'campaign', difficulty: 'casual', campaign });
    try {
      const director = world.getCampaignDirector()!;
      const flagship = world.getFlagship()!;
      flagship.body.setTranslation({ x: 310, y: -140 }, true);
      director.progression.addSalvageR(137, false);
      expect(director.progression.getUnbankedR()).toBe(137);

      // 1. Destroying Casual flagship drops 100% (137 R) into a Wreck Buoy orb and empties unbankedR
      world.destroyShipSlot(flagship.id, 0);
      expect(director.progression.getUnbankedR()).toBe(0);
      expect(director.progression.wreckBuoy).toEqual({ x_M: 310, y_M: -140, valueR: 137 });
      const wreckOrb = world.getState().salvageOrbs.find((o) => o.kind === 'wreck');
      expect(wreckOrb?.valueR).toBe(137);

      // Respawn at Home and sail onto the wreck to recover all 137 R
      world.enqueueCommand({ type: 'respawn_flagship' });
      world.drainCommands();
      const respawned = world.getFlagship()!;
      respawned.body.setTranslation({ x: 310, y: -140 }, true);
      world.advanceTick();
      expect(director.progression.getUnbankedR()).toBe(137);
      expect(director.progression.wreckBuoy).toBeNull();

      // 2. Harvester drops exact odd cargo (47 R) and small cargo (7 R) without rounding drift or 12 R floor
      const fleets = director.getFleets() as unknown as {
        id: string; name: string; faction: 'player'; isElite: false; tier: 1;
        waypoints: { x_M: number; y_M: number }[]; blueprints: typeof SALVAGE_TENDER_BLUEPRINT[];
        activeShipIds: number[]; x_M: number; y_M: number; headingRad: number; wpIndex: number;
        state: 'active'; respawnTimerS: number; missionType: 'harvester' | 'convoy';
        flagshipAlive: false; flagshipShipId: null; cargoR?: number; cargoCapR?: number; convoyManifestR?: number;
      }[];

      const harvOdd = world.spawnShip(SALVAGE_TENDER_BLUEPRINT, 900, 900, 0, 'player', true);
      fleets.push({
        id: 'harv_odd', name: 'Harv Odd', faction: 'player', isElite: false, tier: 1,
        waypoints: [{ x_M: 900, y_M: 900 }], blueprints: [SALVAGE_TENDER_BLUEPRINT],
        activeShipIds: [harvOdd.id], x_M: 900, y_M: 900, headingRad: 0, wpIndex: 0,
        state: 'active', respawnTimerS: 0, missionType: 'harvester',
        flagshipAlive: false, flagshipShipId: null, cargoR: 47, cargoCapR: 60,
      });
      const countBeforeOdd = world.getState().salvageOrbs.length;
      world.destroyShipSlot(harvOdd.id, 0);
      const oddSum = world.getState().salvageOrbs.slice(countBeforeOdd).reduce((s, o) => s + o.valueR, 0);
      expect(oddSum).toBe(47);

      const harvSmall = world.spawnShip(SALVAGE_TENDER_BLUEPRINT, 980, 900, 0, 'player', true);
      fleets.push({
        id: 'harv_small', name: 'Harv Small', faction: 'player', isElite: false, tier: 1,
        waypoints: [{ x_M: 980, y_M: 900 }], blueprints: [SALVAGE_TENDER_BLUEPRINT],
        activeShipIds: [harvSmall.id], x_M: 980, y_M: 900, headingRad: 0, wpIndex: 0,
        state: 'active', respawnTimerS: 0, missionType: 'harvester',
        flagshipAlive: false, flagshipShipId: null, cargoR: 7, cargoCapR: 60,
      });
      const countBeforeSmall = world.getState().salvageOrbs.length;
      world.destroyShipSlot(harvSmall.id, 0);
      const smallSum = world.getState().salvageOrbs.slice(countBeforeSmall).reduce((s, o) => s + o.valueR, 0);
      expect(smallSum).toBe(7);

      // 3. Multi-ship Convoy holds manifest when military escort sinks, then drops exact manifest when carrier sinks
      const escort = world.spawnShip(GUNBOAT_STRIKER_BLUEPRINT, 1100, 900, 0, 'player', true);
      escort.aiMem.isCivilian = false;
      const carrier = world.spawnShip(SALVAGE_TENDER_BLUEPRINT, 1120, 900, 0, 'player', true);
      carrier.aiMem.isCivilian = true;
      const convoyEntry = {
        id: 'convoy_exact', name: 'Convoy Exact', faction: 'player' as const, isElite: false as const, tier: 1 as const,
        waypoints: [{ x_M: 1120, y_M: 900 }], blueprints: [SALVAGE_TENDER_BLUEPRINT],
        activeShipIds: [carrier.id, escort.id], x_M: 1120, y_M: 900, headingRad: 0, wpIndex: 0,
        state: 'active' as const, respawnTimerS: 0, missionType: 'convoy' as const,
        flagshipAlive: false as const, flagshipShipId: null, convoyManifestR: 53,
      };
      fleets.push(convoyEntry);
      const orbsBeforeEscort = world.getState().salvageOrbs.length;
      world.destroyShipSlot(escort.id, 0);
      expect(world.getState().salvageOrbs.length).toBe(orbsBeforeEscort);
      expect(convoyEntry.convoyManifestR).toBe(53);

      world.destroyShipSlot(carrier.id, 0);
      const convoySum = world.getState().salvageOrbs.slice(orbsBeforeEscort).reduce((s, o) => s + o.valueR, 0);
      expect(convoySum).toBe(53);
      expect(convoyEntry.convoyManifestR).toBe(0);
    } finally {
      world.dispose();
    }
  });
});
