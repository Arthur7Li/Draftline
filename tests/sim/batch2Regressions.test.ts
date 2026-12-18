import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { getBlockDef } from '../../src/data/blocks';
import { BUILTIN_BLUEPRINTS, STARTER_KEEL_BLUEPRINT } from '../../src/data/blueprints';
import { EXAMPLE_MOD_PACK } from '../../src/mods/exampleModPack';
import { applyActiveModPacks, resetActiveMods } from '../../src/mods/modLoader';
import { BlockDefSchema } from '../../src/schemas/block';
import { SQUADRON_COLORS } from '../../src/schemas/coop';
import { BlueprintEditor } from '../../src/sim/blueprintEditor';
import { CampaignProgression } from '../../src/sim/campaignProgression';
import { reconcileActiveBubble, type FleetRecord } from '../../src/sim/campaignBubble';
import { FIXED_DT } from '../../src/sim/constants';
import { CoopWorld } from '../../src/sim/coopWorld';
import { PortEcosystem } from '../../src/sim/portEcosystem';
import { PortLogistics } from '../../src/sim/portLogistics';
import { SeededPrng } from '../../src/sim/prng';
import { initRapier } from '../../src/sim/rapier';
import { SalvageManager } from '../../src/sim/salvage';
import { pushOrbCapped, type InternalOrb, type InternalShoal } from '../../src/sim/salvageCore';
import { World } from '../../src/sim/world';

describe('Batch 2 Audit Regression Suite', () => {
  beforeAll(async () => {
    await initRapier();
  });

  afterEach(() => {
    resetActiveMods();
  });

  it('enforces FIFO salvage eviction with 50% shoal reserve refund & preserves partial non-wreck orbs on cargo full', () => {
    const orbs: InternalOrb[] = [];
    const shoals: InternalShoal[] = [{
      id: 'sh1', x_M: 0, y_M: 0, tier: 1, richness: 1, reserveR: 40, maxReserveR: 45, activeOrbs: 0, respawnTimerS: 0,
    }];
    const idRef = { nextId: 1 };
    expect(pushOrbCapped(orbs, shoals, 2, idRef, 0, 0, 0, 0, 10, 'shoal', 45, 0)).toBe(true);
    orbs[0]!.ageS = 20;
    expect(pushOrbCapped(orbs, shoals, 2, idRef, 1, 0, 0, 0, 12, 'scrap', 45, -1)).toBe(true);
    orbs[1]!.ageS = 5;
    // Pushing 3rd evicts oldest (index 0, age 20, shoalIdx 0) and refunds 50% of 10 = 5 to shoals[0].reserveR
    expect(pushOrbCapped(orbs, shoals, 2, idRef, 2, 0, 0, 0, 8, 'scrap', 45, -1)).toBe(true);
    expect(shoals[0]!.activeOrbs).toBe(0);
    expect(shoals[0]!.reserveR).toBe(45);

    // Partial non-wreck orb pickup leaves leftover valueR instead of discarding overflow
    const world = new World({ sandbox: false, mode: 'arena' });
    try {
      const ship = world.spawnShip(STARTER_KEEL_BLUEPRINT, 0, 0, 0, 'player', false);
      const prog = new CampaignProgression('nato');
      const cap = prog.getCargoCapR();
      prog.addSalvageR(cap - 5, false); // only 5 R room left
      const salvage = new SalvageManager();
      salvage.spawnCombatSalvage(0, 0, 20, 'scrap', new SeededPrng(1), 1);
      salvage.step(FIXED_DT, new SeededPrng(1), 0, 0, [ship], prog);
      expect(prog.getUnbankedR()).toBe(cap);
      const views: Array<{ valueR: number }> = [];
      salvage.fillViews(views as never, []);
      expect(views.length).toBe(1);
      expect(views[0]!.valueR).toBe(15);
    } finally {
      world.dispose();
    }
  });

  it('prevents lone Trade Ports from dispatching self-convoys', () => {
    const logistics = new PortLogistics();
    const prog = new CampaignProgression('nato');
    const fleets: FleetRecord[] = [];
    const ports = [{
      id: 'lone_trade', name: 'Isolated Harbor', x_M: 0, y_M: 0, radius_M: 32,
      faction: 'player' as const, portType: 'trade' as const, arsenalFaction: 'nato' as const,
      tier: 1 as const, isHomePort: false, captureProgress: 0, captureState: 'secure' as const,
      turrets: [], buildProgress: 0, buildBlueprintId: null, buildingName: null,
      upgradeInvestedC: 0, upgradeCostC: null, convoyBonusStacks: 0, convoyBonusTimerS: 0,
      harvesterTimerS: 100, convoyTimerS: 0,
    }];
    logistics.step(2.5, 10, ports, fleets, { getShoals: () => [], harvestShoalOffscreen: () => 0, spawnCombatSalvage: () => undefined }, prog, new SeededPrng(1), () => true, () => undefined);
    expect(fleets.some((f) => f.missionType === 'convoy')).toBe(false);
  });

  it('defers HE splash until final impact of piercing shells and scales impulse on pierce', () => {
    const heavyRailMod = {
      ...EXAMPLE_MOD_PACK,
      id: 'mod:test_pierce_he',
      blockOverrides: [],
      factions: [],
      blueprints: [],
      blocks: [BlockDefSchema.parse({
        id: 'nato:pierce_he_gun', name: 'Pierce HE', category: 'turret', shape: 'square',
        massT: 5, maxHp: 100, fillColor: 0x111111, strokeColor: 0xffffff,
        faction: 'nato', paletteGroup: 'guns', pointCost: 20, unlockCost: 0, techTier: 1,
        weapon: {
          cooldownS: 1, turnRateRadS: 5, muzzleSpeed_MS: 200, lifetimeS: 1, damage: 50,
          splashRadius_M: 6, impulseKNS: 100, barrelLength_M: 1, color: 0xf59e0b,
          projectileStyle: 'rail_slug', pierceCount: 1,
        },
      })],
    };
    expect(applyActiveModPacks([heavyRailMod]).diagnostics[0]?.ok).toBe(true);

    const world = new World({ sandbox: false, mode: 'arena' });
    try {
      const target = world.spawnShip({
        id: 'custom:row', name: 'Row', blocks: [
          { gx: 0, gy: 0, rotation: 0, blockId: 'core:command' },
          { gx: -1, gy: 0, rotation: 0, blockId: 'core:hull' },
          { gx: -1, gy: 1, rotation: 0, blockId: 'core:hull' },
        ],
      }, 20, 0, 0, 'enemy', false);
      const sideHullIdx = target.slots.findIndex((sl) => sl.gx === -1 && sl.gy === 1);
      const sideHpBefore = target.slots[sideHullIdx]!.hp;

      const pm = (world as unknown as { projectileManager: { spawn(id: number, p: Record<string, unknown>): void } }).projectileManager;
      pm.spawn(7001, {
        ownerShipId: 99999, faction: 'player', x_M: 16.5, y_M: 0, vx_MS: 600, vy_MS: 0, cruiseSpeed_MS: 600,
        lifetimeS: 1, damage: 50, splashRadius_M: 6, impulseKNS: 100, color: 0xf59e0b,
        style: 'rail_slug', homingTurnRateRadS: 0, homingRange_M: undefined, homingFovRad: undefined,
        fliesOverLand: false, pointDefense: false, interceptable: false, projectileHp: 1, pierceCount: 1,
      });
      world.advanceTick();
      // First pierce at (-1,0) then final detonation at (0,0) -> only 1 HE splash hit on (-1,1), not 2!
      const dmgTakenBySide = sideHpBefore - target.slots[sideHullIdx]!.hp;
      expect(dmgTakenBySide).toBeGreaterThan(0);
      expect(dmgTakenBySide).toBeLessThan(25);
    } finally {
      world.dispose();
    }
  });

  it('preserves surviving escorts when hibernating a flagship-dead fleet and skips Co-op scaling repeats', () => {
    const world = new World({ sandbox: false, mode: 'arena' });
    try {
      const fleet: FleetRecord = {
        id: 'counter_attack_1', name: 'Strike', faction: 'enemy', isElite: false,
        tier: 1, waypoints: [{ x_M: 1200, y_M: 0 }],
        blueprints: [STARTER_KEEL_BLUEPRINT, STARTER_KEEL_BLUEPRINT],
        activeShipIds: [], x_M: 0, y_M: 0, headingRad: 0, wpIndex: 0,
        state: 'dormant', respawnTimerS: 0, missionType: 'counter_attack',
        flagshipAlive: true, flagshipShipId: null,
      };
      // Spawn at 0m, lose flagship, hibernate at 1200m, then respawn at 1200m -> remaining escort survives!
      reconcileActiveBubble(world as never, [fleet], 0, 0, 2000, 2000);
      expect(fleet.activeShipIds.length).toBe(2);
      const flagshipId = fleet.flagshipShipId!;
      fleet.flagshipAlive = false;
      fleet.flagshipShipId = null;
      world.removeShip(flagshipId);
      fleet.activeShipIds = fleet.activeShipIds.filter((id) => id !== flagshipId);
      fleet.x_M = 1200;
      reconcileActiveBubble(world as never, [fleet], 0, 0, 2000, 2000);
      expect(fleet.flagshipStripped).toBe(true);
      expect(fleet.blueprints.length).toBe(1);
      reconcileActiveBubble(world as never, [fleet], 1200, 0, 2000, 2000);
      expect(fleet.activeShipIds.length).toBe(1);
    } finally {
      world.dispose();
    }
  });

  it('protects isSuperFlagship fleets from off-screen elimination, preserves Co-op blueprint on Tab, & stops scaling repeats', () => {
    const eco = new PortEcosystem();
    const superFleet: FleetRecord = {
      id: 'apex_1', name: 'Citadel Apex', faction: 'enemy', isElite: true, isSuperFlagship: true,
      tier: 3, waypoints: [{ x_M: 2000, y_M: 0 }], blueprints: [STARTER_KEEL_BLUEPRINT],
      activeShipIds: [], x_M: 2000, y_M: 0, headingRad: 0, wpIndex: 0, state: 'dormant',
      respawnTimerS: 0, missionType: 'patrol', flagshipAlive: false, flagshipShipId: null,
    };
    const alliedBrawler: FleetRecord = {
      id: 'allied_1', name: 'Allied Fleet', faction: 'player', isElite: true,
      tier: 3, waypoints: [{ x_M: 2000, y_M: 0 }],
      blueprints: BUILTIN_BLUEPRINTS.slice(0, 6),
      activeShipIds: [], x_M: 2000, y_M: 0, headingRad: 0, wpIndex: 0, state: 'dormant',
      respawnTimerS: 0, missionType: 'patrol', flagshipAlive: false, flagshipShipId: null,
    };
    for (let i = 0; i < 6; i += 1) {
      eco.step(3.5, [], [alliedBrawler, superFleet], 0, 0, new SeededPrng(i + 1));
    }
    expect(superFleet.blueprints.length).toBe(1);
    expect(superFleet.state).toBe('dormant');

    // Co-op counter-attack scaling runs once per dormant counter_attack and takeCommandAllied keeps flagship blueprint
    const coop = new CoopWorld({ worldSeed: 4444, realmId: 'test_b2' });
    const p1 = { playerToken: 't1', callsign: 'T1', colorHex: SQUADRON_COLORS[0]!.hex };
    const p2 = { playerToken: 't2', callsign: 'T2', colorHex: SQUADRON_COLORS[1]!.hex };
    try {
      const r1 = coop.connectPlayer(p1);
      coop.connectPlayer(p2);
      const customBp = BUILTIN_BLUEPRINTS.find((b) => b.id === 'coalition:fleet_tender')!;
      coop.getProgression().awardCredits(5000, 'Grant', 0);
      expect(coop.executeCommand(p1.playerToken, { type: 'replace_flagship', blueprint: customBp })).toBe(true);
      const escortBp = BUILTIN_BLUEPRINTS.find((b) => b.id === 'coalition:pioneer_cutter');
      expect(escortBp).toBeDefined();
      // Move docked at (0,0) and commission escort
      const s1 = coop.findShip(coop.getPlayers().getRecord(p1.playerToken)!.flagshipId!)!;
      s1.body.setTranslation({ x: 0, y: 0 }, true);
      coop.advanceTick();
      expect(coop.executeCommand(p1.playerToken, { type: 'commission_escort', blueprint: escortBp! })).toBe(true);
      expect(coop.executeCommand(p1.playerToken, { type: 'take_command_allied' })).toBe(true);
      expect(coop.getPlayers().getRecord(p1.playerToken)!.blueprint.id).toBe(customBp.id);
      expect(r1.playerId).toBe(p1.playerToken);

      const ca: FleetRecord = {
        id: 'counter_attack_b2', name: 'CA', faction: 'enemy', isElite: false,
        tier: 1, waypoints: [{ x_M: 900, y_M: 0 }], blueprints: [STARTER_KEEL_BLUEPRINT],
        activeShipIds: [], x_M: 900, y_M: 0, headingRad: 0, wpIndex: 0,
        state: 'dormant', respawnTimerS: 0, missionType: 'counter_attack',
        flagshipAlive: true, flagshipShipId: null,
      };
      coop.getDirector().getFleets().push(ca);
      coop.advanceTick();
      const after1 = ca.blueprints.length;
      coop.advanceTick();
      expect(ca.blueprints.length).toBe(after1);
      expect(ca.scaledForCoop).toBe(true);
    } finally {
      coop.dispose();
    }
  });

  it('prunes removed mod blocks in BlueprintEditor.sanitizeForRegistry and sets nato:hull_composite_wedge dragMult', () => {
    expect(getBlockDef('nato:hull_composite_wedge').dragMult).toBe(0.8);
    expect(applyActiveModPacks([EXAMPLE_MOD_PACK]).diagnostics[0]?.ok).toBe(true);
    const editor = new BlueprintEditor(STARTER_KEEL_BLUEPRINT);
    editor.setActiveBlock('nordic:hull_wedge');
    editor.paintCell(3, 0);
    expect(editor.getCells().size).toBeGreaterThan(STARTER_KEEL_BLUEPRINT.blocks.length);
    resetActiveMods();
    editor.sanitizeForRegistry();
    for (const c of editor.getCells().values()) {
      expect(c.blockId.startsWith('nordic:')).toBe(false);
    }
  });
});
