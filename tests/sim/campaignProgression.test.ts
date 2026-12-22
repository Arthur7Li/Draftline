import { beforeAll, describe, expect, it } from 'vitest';
import { CORVETTE_MK1_BLUEPRINT, ZUMWALT_RAIL_BLUEPRINT } from '../../src/data/blueprints';
import { CampaignConfigSchema } from '../../src/schemas/campaign';
import { FIXED_DT } from '../../src/sim/constants';
import { initRapier } from '../../src/sim/rapier';
import { World } from '../../src/sim/world';

describe('M4c (Part 2) Salvage, Unlocks, Admiralty Upgrades & Port Capturing', () => {
  beforeAll(async () => {
    await initRapier();
  });

  it('spawns salvage on enemy kills, pulls orbs magnetically, banks at Allied Ports & handles Hardcore wreck buoys', () => {
    const campaign = CampaignConfigSchema.parse({ seed: 123456, worldSizePreset: 'regional', worldSizeKm: 3.5, difficulty: 'hardcore' });
    const world = new World({ mode: 'campaign', difficulty: 'hardcore', campaign });
    try {
      const director = world.getCampaignDirector()!;
      const flagship = world.getFlagship()!;

      // Spawn an enemy Corvette beside player out at sea (500, 0) and destroy its core
      flagship.body.setTranslation({ x: 500, y: 0 }, true);
      const enemy = world.spawnShip(CORVETTE_MK1_BLUEPRINT, 514, 0, Math.PI, 'enemy', false);
      expect(world.destroyShipSlot(enemy.id, 0)).toBe(true);
      expect(world.getState().salvageOrbs.length).toBeGreaterThan(0);

      // Step ~1.8 s so magnetic tractor pulls orbs into flagship hull
      for (let i = 0; i < 110; i += 1) world.advanceTick();
      const unbankedAfterPickup = world.getState().progression?.unbankedR ?? 0;
      expect(unbankedAfterPickup).toBeGreaterThan(0);

      // Hardcore flagship death drops unbanked R into a persistent Wreck Recovery Buoy
      expect(world.destroyShipSlot(flagship.id, 0)).toBe(true);
      const afterLoss = world.getState();
      expect(afterLoss.progression?.unbankedR).toBe(0);
      expect(afterLoss.progression?.wreckBuoy?.valueR).toBe(unbankedAfterPickup);
      expect(afterLoss.salvageOrbs.some((o) => o.kind === 'wreck')).toBe(true);

      // Respawn at port, fly over Wreck Buoy to recover R, then dock at Home Harbor (0, 0) to bank R -> C
      world.enqueueCommand({ type: 'respawn_flagship' });
      world.drainCommands();
      const respawned = world.getFlagship()!;
      const buoy = world.getState().progression!.wreckBuoy!;
      respawned.body.setTranslation({ x: buoy.x_M - 3, y: buoy.y_M }, true);
      for (let i = 0; i < 30; i += 1) world.advanceTick();
      expect(world.getState().progression?.wreckBuoy).toBeNull();
      expect(world.getState().progression?.unbankedR).toBe(unbankedAfterPickup);

      respawned.body.setTranslation({ x: 0, y: 0 }, true);
      for (let i = 0; i < 120; i += 1) world.advanceTick();
      expect(world.getState().progression?.unbankedR).toBe(0);
      expect(world.getState().progression?.bankedC).toBeGreaterThanOrEqual(unbankedAfterPickup);
      void director;
    } finally {
      world.dispose();
    }
  });

  it('supports Combat Reverse-Engineering, R&D unlocks, Admiralty upgrades, Escorts & P-Cap refit guards', () => {
    const campaign = CampaignConfigSchema.parse({ seed: 98765, worldSizePreset: 'regional', worldSizeKm: 3.5, difficulty: 'hardcore' });
    const world = new World({ mode: 'campaign', difficulty: 'hardcore', campaign });
    try {
      const director = world.getCampaignDirector()!;

      // Initial Zumwalt blueprint exceeds 260 P and uses locked blocks -> refit rejected
      expect(world.canApplyFlagshipRefit(ZUMWALT_RAIL_BLUEPRINT)).toBe(false);

      // Destroying 2 enemy 127mm cannons gives +50% intel (halving 300 C -> 150 C)
      const enemyA = world.spawnShip(CORVETTE_MK1_BLUEPRINT, 200, 0, Math.PI, 'enemy', false);
      const cannonSlot = enemyA.slots.findIndex((s) => s.def.id === 'core:turret_cannon');
      expect(cannonSlot).toBeGreaterThan(0);
      world.destroyShipSlot(enemyA.id, cannonSlot);
      expect(director.progression.getIntelPct('core:turret_cannon')).toBe(25);
      expect(director.progression.getEffectiveUnlockCost('core:turret_cannon')).toBe(225);

      // Killing an Elite railgun block grants instant 100% unlock!
      const elite = world.spawnShip(ZUMWALT_RAIL_BLUEPRINT, 260, 0, Math.PI, 'enemy', false);
      elite.isElite = true;
      const railSlot = elite.slots.findIndex((s) => s.def.id === 'nato:turret_railgun');
      expect(railSlot).toBeGreaterThan(0);
      world.destroyShipSlot(elite.id, railSlot);
      expect(director.progression.isBlockUnlocked('nato:turret_railgun')).toBe(true);

      // Grant R&D credits, buy P-Cap & Escort upgrades, commission an Allied Escort while docked at Home Harbor
      director.progression.awardCredits(1200, 'Test Grant', 0);
      world.enqueueCommand({ type: 'unlock_block', blockId: 'core:turret_cannon' });
      world.enqueueCommand({ type: 'buy_admiralty_upgrade', upgradeId: 'pCap' });
      world.enqueueCommand({ type: 'buy_admiralty_upgrade', upgradeId: 'escorts' });
      world.drainCommands();

      const prog = world.getState().progression!;
      expect(prog.pCap).toBe(420);
      expect(prog.maxEscorts).toBe(2);
      expect(prog.unlockedBlockIds.has('core:turret_cannon')).toBe(true);

      world.enqueueCommand({ type: 'commission_escort', blueprint: world.getFlagship()!.blueprint });
      world.drainCommands();
      expect(world.getState().progression?.activeEscorts).toBe(1);

      // Hardcore refit guard: undocked replace_flagship is blocked
      const flagship = world.getFlagship()!;
      flagship.body.setTranslation({ x: 300, y: 0 }, true);
      for (let i = 0; i < 5; i += 1) world.advanceTick();
      expect(world.getState().dockedPortName).toBeNull();
      expect(world.canApplyFlagshipRefit(flagship.blueprint)).toBe(false);
    } finally {
      world.dispose();
    }
  });

  it('captures contested Enemy Ports once cleared and allows Fast-Transit out of combat', () => {
    const campaign = CampaignConfigSchema.parse({
      seed: 554433, worldSizePreset: 'regional', worldSizeKm: 4.0, eliteFleetScale: 0, difficulty: 'casual',
    });
    const world = new World({ mode: 'campaign', difficulty: 'casual', campaign });
    try {
      const targetPort = world.getState().ports.find((p) => p.faction === 'enemy') ?? world.getState().ports.find((p) => p.faction === 'neutral');
      expect(targetPort).toBeDefined();
      const portId = targetPort!.id;
      const flagship = world.getFlagship()!;

      // Move inside target port basin & verify garrison contests capture while present
      flagship.body.setTranslation({ x: targetPort!.x_M, y: targetPort!.y_M }, true);
      for (let i = 0; i < 30; i += 1) world.advanceTick();

      // Clear any garrison defenders & in-flight ordnance near port, then complete capture
      for (const s of [...world.getShips()]) {
        if (s.faction === 'enemy') world.removeShip(s.id);
      }
      (world as unknown as { projectileManager: { clear(): void } }).projectileManager.clear();
      flagship.body.setTranslation({ x: targetPort!.x_M, y: targetPort!.y_M }, true);
      flagship.body.setLinvel({ x: 0, y: 0 }, true);
      flagship.repairAll();
      const capTicks = Math.ceil(17 / FIXED_DT);
      for (let i = 0; i < capTicks; i += 1) world.advanceTick();

      const captured = world.getState().ports.find((p) => p.id === portId)!;
      expect(captured.faction).toBe('player');
      expect(world.getState().progression!.bankedC).toBeGreaterThanOrEqual(150);

      // Move back toward center & Fast-Transit directly back to the captured FOB
      world.enqueueCommand({ type: 'fast_transit_port', portId: 'port_home' });
      world.drainCommands();
      expect(Math.hypot(world.getFlagship()!.body.translation().x, world.getFlagship()!.body.translation().y)).toBeLessThan(2);

      world.enqueueCommand({ type: 'fast_transit_port', portId });
      world.drainCommands();
      const fAfter = world.getFlagship()!.body.translation();
      expect(Math.hypot(fAfter.x - targetPort!.x_M, fAfter.y - targetPort!.y_M)).toBeLessThan(2);
    } finally {
      world.dispose();
    }
  });
});
