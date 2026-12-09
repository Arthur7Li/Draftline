import { beforeAll, describe, expect, it } from 'vitest';
import { getBlockDef } from '../../src/data/blocks';
import { BUILTIN_BLUEPRINTS } from '../../src/data/blueprints';
import { ShipBlueprintSchema } from '../../src/schemas/blueprint';
import { CoopRealmSaveSchema, SQUADRON_COLORS } from '../../src/schemas/coop';
import { CoopServerMsgSchema } from '../../src/schemas/coopNet';
import { computeCoopThreatScaling, scaleCoopFleetBlueprints } from '../../src/sim/coopScaling';
import { CoopWorld } from '../../src/sim/coopWorld';
import { initRapier } from '../../src/sim/rapier';

const idA = { playerToken: 'alpha_token_01', callsign: 'Alpha', colorHex: SQUADRON_COLORS[0]!.hex };
const idB = { playerToken: 'bravo_token_02', callsign: 'Bravo', colorHex: SQUADRON_COLORS[1]!.hex };
const idC = { playerToken: 'charlie_token_03', callsign: 'Charlie', colorHex: SQUADRON_COLORS[2]!.hex };

describe('Co-op Phase 3 Headless Multi-Player Simulation & Gameplay Tweaks', () => {
  beforeAll(async () => {
    await initRapier();
  });

  it('runs 3 separated player bubbles, compact hullRevision snapshots, safe Drydock & disconnect restore', () => {
    const world = new CoopWorld({ worldSeed: 4242, realmId: 'test_realm_1' });
    try {
      const recA = world.connectPlayer(idA);
      const recB = world.connectPlayer(idB);
      const recC = world.connectPlayer(idC);

      const shipA = world.findShip(recA.flagshipId!)!;
      const shipB = world.findShip(recB.flagshipId!)!;
      const shipC = world.findShip(recC.flagshipId!)!;
      shipA.body.setTranslation({ x: 0, y: 0 }, true);
      shipB.body.setTranslation({ x: 3500, y: 0 }, true);
      shipC.body.setTranslation({ x: -3500, y: 0 }, true);

      // Step ticks across streaming interval so all 3 separated bubbles discover chunks & reconcile
      for (let i = 0; i < 20; i += 1) world.advanceTick();
      expect(world.getDirector().chunks.getDiscoveredChunkCount()).toBeGreaterThanOrEqual(3);

      // Snapshot omits slots on second send when hullRevision hasn't changed
      const hullCache = new Map<number, number>();
      const debrisCache = new Map<number, number>();
      const snap1 = world.buildSnapshotMessage(hullCache, debrisCache, -1, 0);
      expect(CoopServerMsgSchema.parse(snap1.msg).type).toBe('snapshot');
      if (snap1.msg.type === 'snapshot') {
        expect(snap1.msg.ships.find((s) => s.id === shipA.id)?.slots).toBeDefined();
        expect(snap1.msg.ports).toBeDefined();
      }
      const snap2 = world.buildSnapshotMessage(hullCache, debrisCache, snap1.nextPortRevision, snap1.nextEventSeq);
      if (snap2.msg.type === 'snapshot') {
        expect(snap2.msg.ships.find((s) => s.id === shipA.id)?.slots).toBeUndefined();
        expect(snap2.msg.ports).toBeUndefined();
      }

      // Safe real-time Drydock damps Alpha while Bravo keeps accelerating
      shipA.body.setLinvel({ x: 18, y: 0 }, true);
      world.setDrydock(idA.playerToken, true);
      for (let i = 0; i < 25; i += 1) {
        world.applyInput(idA.playerToken, 1, 1, 200, 0, 1); // ignored in Drydock
        world.applyInput(idB.playerToken, 1, 0, 3800, 0, 0);
        world.advanceTick();
      }
      expect(Math.hypot(shipA.body.linvel().x, shipA.body.linvel().y)).toBeLessThan(1.5);
      expect(shipA.fireGroupsMask).toBe(0);
      expect(shipB.body.linvel().x).toBeGreaterThan(1.5);

      // Clean disconnect despawns Bravo from Rapier while preserving unbanked R & coords
      world.getPlayers().addSalvageForShip(shipB.id, 65, false, world.getProgression());
      const bxBefore = shipB.body.translation().x;
      world.disconnectPlayer(idB.playerToken);
      expect(world.findShip(recB.flagshipId ?? -1)).toBeNull();
      expect(world.getPlayers().getOnlineCount()).toBe(2);

      // Reconnecting restores Bravo cleanly at saved position & unbanked R
      const reconnectedB = world.connectPlayer(idB);
      expect(reconnectedB.flagshipId).not.toBeNull();
      expect(reconnectedB.unbankedR).toBe(65);
      expect(world.findShip(reconnectedB.flagshipId!)!.body.translation().x).toBeCloseTo(bxBefore, 1);
    } finally {
      world.dispose();
    }
  });

  it('assimilates superpower Command Cores & R&D via Rival Shipyard capture + supports hybrid refits', () => {
    const world = new CoopWorld({ worldSeed: 777, realmId: 'assimilation_test' });
    try {
      const recA = world.connectPlayer(idA);
      world.connectPlayer(idB);
      const prog = world.getProgression();
      prog.awardCredits(2000, null, 0);

      // Combat Intel path: destroying enemy block gives +25% Intel
      prog.recordEnemyBlockDestroyed('nato:turret_railgun', false, 1);
      expect(prog.getIntelPct('nato:turret_railgun')).toBe(25);

      // Find or convert a non-Coalition Shipyard and capture it via Player A
      const shipyard = world.getMutablePorts().find((p) => p.portType === 'shipyard' && p.arsenalFaction !== 'coalition');
      expect(shipyard).toBeDefined();
      if (shipyard !== undefined) {
        const rivalFaction = shipyard.arsenalFaction;
        const rivalCoreId = getBlockDef(`${rivalFaction === 'east_asia' ? 'pacific' : rivalFaction === 'nato' ? 'core' : rivalFaction}:command`).id;
        shipyard.faction = 'enemy';
        shipyard.tier = 2;
        shipyard.captureProgress = 0.96;
        for (const t of shipyard.turrets) { t.alive = false; t.hp = 0; }

        const shipA = world.findShip(recA.flagshipId!)!;
        shipA.body.setTranslation({ x: shipyard.x_M, y: shipyard.y_M }, true);
        for (let i = 0; i < 40; i += 1) world.advanceTick();

        expect(shipyard.faction).toBe('player');
        expect(prog.isBlockUnlocked(rivalCoreId)).toBe(true);

        // Hybrid Master Faction refit combining assimilated core + coalition block succeeds!
        const hybridBp = ShipBlueprintSchema.parse({
          id: 'coalition:hybrid_test',
          name: 'Hybrid Master Ship',
          blocks: [
            { gx: 0, gy: 0, blockId: rivalCoreId, rotation: 0 },
            { gx: 1, gy: 0, blockId: 'coalition:hull_modular', rotation: 0 },
            { gx: -1, gy: 0, blockId: 'coalition:thruster_marine', rotation: 0 },
          ],
        });
        expect(world.executeCommand(idA.playerToken, { type: 'replace_flagship', blueprint: hybridBp })).toBe(true);
        expect(world.findShip(world.getPlayers().getRecord(idA.playerToken)!.flagshipId!)!.blueprint.id).toBe('coalition:hybrid_test');
      }
    } finally {
      world.dispose();
    }
  });

  it('projects 50 m Squad Repair-Aura, scales threat by online count, handles Rally/Respawn/Pings & Save round-trip', () => {
    expect(computeCoopThreatScaling(1).maxActiveAiShips).toBe(18);
    expect(computeCoopThreatScaling(3).maxActiveAiShips).toBe(32);
    expect(computeCoopThreatScaling(3).extraPatrolEscorts).toBe(2);
    expect(computeCoopThreatScaling(3).maxConcurrentCounterAttacks).toBe(2);

    const cutter = BUILTIN_BLUEPRINTS.find((b) => b.id === 'coalition:pioneer_cutter')!;
    const tender = BUILTIN_BLUEPRINTS.find((b) => b.id === 'coalition:fleet_tender')!;
    expect(scaleCoopFleetBlueprints([cutter], 2).length).toBe(3);

    const world = new CoopWorld({ worldSeed: 9090, realmId: 'coop_features' });
    try {
      const recA = world.connectPlayer(idA);
      const recB = world.connectPlayer(idB);
      const recC = world.connectPlayer(idC);
      world.executeCommand(idB.playerToken, { type: 'replace_flagship', blueprint: tender });

      const shipA = world.findShip(recA.flagshipId!)!;
      const shipB = world.findShip(world.getPlayers().getRecord(idB.playerToken)!.flagshipId!)!;
      const shipC = world.findShip(recC.flagshipId!)!;

      // Place A within 30 m of B (Support Tender) and C 130 m away (open water, outside Alpha Citadel); damage identical outer slots
      shipB.body.setTranslation({ x: 0, y: 400 }, true);
      shipA.body.setTranslation({ x: 30, y: 400 }, true);
      shipC.body.setTranslation({ x: 130, y: 400 }, true);
      const slotA = shipA.slots.find((s) => s.gx === 1 && s.gy === 0)!;
      const slotC = shipC.slots.find((s) => s.gx === 1 && s.gy === 0)!;
      shipA.applySlotDamage(slotA.index, 75);
      shipC.applySlotDamage(slotC.index, 75);
      const hpA0 = slotA.hp;
      const hpC0 = slotC.hp;

      // Wait cooldown (3.0 s = 180 ticks) + partial regrowth (60 ticks)
      let sawRepairLink = false;
      for (let i = 0; i < 240; i += 1) {
        world.advanceTick();
        if (world.getRepairLinks().some((l) => l.targetShipId === shipA.id)) sawRepairLink = true;
      }
      expect(sawRepairLink).toBe(true);
      expect(slotA.hp - hpA0).toBeGreaterThan(slotC.hp - hpC0);

      // Tactical Ping & out-of-combat Squad Rally
      const ping = world.addPing(idA.playerToken, 'rally', 500, -300);
      expect(ping?.kind).toBe('rally');
      shipB.body.setTranslation({ x: 2400, y: 0 }, true);
      expect(world.executeCommand(idA.playerToken, { type: 'squad_rally', targetPlayerId: idB.playerToken })).toBe(true);
      expect(Math.hypot(shipA.body.translation().x - 2400, shipA.body.translation().y)).toBeLessThan(200);

      // Pick-any-Allied-Port respawn when sunk (and blocked while still alive — Bug 7)
      const tradePort = world.getPorts().find((p) => p.id === 'port_0_0_trade')!;
      expect(world.executeCommand(idA.playerToken, { type: 'respawn_flagship', portId: tradePort.id })).toBe(false);
      const coreSlot = shipA.slots[0]!;
      world.destroyShipSlot(shipA.id, coreSlot.index);
      expect(world.getPlayers().getRecord(idA.playerToken)!.flagshipId).toBeNull();
      expect(world.executeCommand(idA.playerToken, { type: 'respawn_flagship', portId: tradePort.id })).toBe(true);
      const respawnedA = world.findShip(world.getPlayers().getRecord(idA.playerToken)!.flagshipId!)!;
      expect(Math.hypot(respawnedA.body.translation().x - tradePort.x_M, respawnedA.body.translation().y - tradePort.y_M)).toBeLessThan(5);

      // Co-op escorts upgrade caps at Lv 2 (Bug 6)
      world.getProgression().awardCredits(5000, null, 0);
      expect(world.executeCommand(idA.playerToken, { type: 'buy_admiralty_upgrade', upgradeId: 'escorts' })).toBe(true);
      expect(world.executeCommand(idA.playerToken, { type: 'buy_admiralty_upgrade', upgradeId: 'escorts' })).toBe(false);

      // Spatial interest management filters distant non-flagships while keeping global human flagships
      shipB.body.setTranslation({ x: 3500, y: 0 }, true);
      const farEnemy = world.spawnShip(cutter, 3600, 0, 0, 'enemy', true);
      const filtered = world.buildSnapshotMessage(new Map(), new Map(), -1, 0, idA.playerToken, true);
      if (filtered.msg.type === 'snapshot') {
        expect(filtered.msg.ships.some((s) => s.id === shipB.id)).toBe(true);
        expect(filtered.msg.ships.some((s) => s.id === farEnemy.id)).toBe(false);
      }

      // Full CoopRealmSave round-trip preserves exact port counts immediately (Bug 9)
      world.getProgression().awardCredits(450, null, 0);
      world.getPlayers().addSalvageForShip(respawnedA.id, 33, false, world.getProgression());
      const rawSave = world.exportRealmSave([]);
      const parsedSave = CoopRealmSaveSchema.parse(rawSave);

      const restored = CoopWorld.fromRealmSave(parsedSave);
      try {
        expect(restored.getProgression().getBankedC()).toBe(world.getProgression().getBankedC());
        expect(restored.getProgression().getTotalPorts()).toBe(world.getProgression().getTotalPorts());
        expect(restored.getProgression().getPortsControlled()).toBe(world.getProgression().getPortsControlled());
        expect(restored.getDirector().chunks.getDiscoveredChunkCount()).toBe(world.getDirector().chunks.getDiscoveredChunkCount());
        const rA = restored.connectPlayer(idA);
        expect(rA.unbankedR).toBe(33);
        expect(restored.findShip(rA.flagshipId!)).not.toBeNull();
      } finally {
        restored.dispose();
      }
    } finally {
      world.dispose();
    }
  });
});
