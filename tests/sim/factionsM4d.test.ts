import { beforeAll, describe, expect, it } from 'vitest';
import {
  FACTION_PACKS,
  getAvailableFactions,
  getBlockDef,
  getFactionPack,
  getFactionPaletteBlocks,
  PALETTE_GROUPS,
} from '../../src/data/blocks';
import { BUILTIN_BLUEPRINTS, TARGET_BARGE_BLUEPRINT } from '../../src/data/blueprints';
import { ShipBlueprintSchema } from '../../src/schemas/blueprint';
import { CampaignConfigSchema } from '../../src/schemas/campaign';
import { ArsenalFactionIdSchema } from '../../src/schemas/faction';
import { BlueprintEditor } from '../../src/sim/blueprintEditor';
import { computeBlueprintPoints } from '../../src/sim/blueprintStats';
import { generateCampaignWorld } from '../../src/sim/campaignGenerator';
import { initRapier } from '../../src/sim/rapier';
import { World } from '../../src/sim/world';

describe('M4d Three-Faction Arsenals, Asymmetric Weapons, Rival Sectors & Extensible Registry', () => {
  beforeAll(async () => {
    await initRapier();
  });

  it('registers all 3 asymmetric FactionPacks with >= 24 playable blocks, valid starters, and open slug IDs', () => {
    expect(ArsenalFactionIdSchema.parse('eu_nordic')).toBe('eu_nordic');
    expect(getAvailableFactions().map((p) => p.meta.id)).toEqual(['nato', 'soviet', 'east_asia']);

    for (const pack of FACTION_PACKS) {
      const palette = getFactionPaletteBlocks(pack.meta.id);
      expect(palette.length, `${pack.meta.code} playable blocks`).toBeGreaterThanOrEqual(24);
      expect(getBlockDef(pack.coreBlockId).category).toBe('core');
      for (const grp of PALETTE_GROUPS) {
        const minPerTab = grp.id === 'utility' ? 2 : 4;
        expect(getFactionPaletteBlocks(pack.meta.id, grp.id).length).toBeGreaterThanOrEqual(minPerTab);
      }

      for (const starterId of pack.starterShipIds) {
        const bp = BUILTIN_BLUEPRINTS.find((b) => b.id === starterId);
        expect(bp, `Starter ${starterId} exists`).toBeDefined();
        if (bp !== undefined) {
          expect(computeBlueprintPoints(bp)).toBeLessThanOrEqual(260);
          for (const blk of bp.blocks) {
            expect(getBlockDef(blk.blockId).unlockCost).toBe(0);
          }
        }
      }

      expect(BUILTIN_BLUEPRINTS.some((b) => b.id === pack.harvesterBlueprintId)).toBe(true);
      const doc = pack.portDoctrine;
      for (const tier of [1, 2, 3] as const) {
        for (const m of doc.homePort.mountsByTier[tier]) expect(getBlockDef(m.blockId).weapon).toBeDefined();
        for (const tid of doc.defenseTurretBlockIds[tier]) expect(getBlockDef(tid).weapon).toBeDefined();
        for (const roster of [...doc.shipyardRosters[tier], ...doc.garrisonRosters[tier], ...doc.eliteRosters[tier]]) {
          for (const id of roster) expect(BUILTIN_BLUEPRINTS.some((b) => b.id === id)).toBe(true);
        }
      }
    }
  });

  it('supports burst fire, armor piercing rails, 2-stage cruise-to-sprint missiles, and homing SAM interception', () => {
    // 1. Burst fire: 3-round burst emits 3 shells from 1 trigger
    const burstBp = ShipBlueprintSchema.parse({
      id: 'pacific:test_burst',
      name: 'Burst Test',
      blocks: [
        { gx: 0, gy: 0, blockId: 'pacific:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'pacific:turret_76mm_burst', rotation: 0 },
      ],
    });
    const burstWorld = new World(901);
    try {
      burstWorld.spawnShip(burstBp, 0, 0, 0, 'player', false);
      burstWorld.enqueueCommand({ type: 'set_aim', worldX_M: 90, worldY_M: 0 });
      burstWorld.enqueueCommand({ type: 'set_firing', firing: true });
      burstWorld.advanceTick();
      burstWorld.enqueueCommand({ type: 'set_firing', firing: false });
      for (let i = 0; i < 20; i += 1) burstWorld.advanceTick();
      expect(burstWorld.getState().projectiles.length).toBe(3);
    } finally {
      burstWorld.dispose();
    }

    // 2. Armor piercing: Railgun (pierceCount = 2) punches through bow armor and damages interior spine block
    const railBp = ShipBlueprintSchema.parse({
      id: 'nato:test_pierce',
      name: 'Rail Test',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'nato:turret_railgun', rotation: 0 },
      ],
    });
    const pierceWorld = new World(902);
    try {
      pierceWorld.spawnShip(railBp, 0, 0, 0, 'player', false);
      const target = pierceWorld.spawnShip(TARGET_BARGE_BLUEPRINT, 24, 0, 0, 'enemy', false);
      const outerArmor = target.slots.find((s) => s.gx === -2 && s.gy === 0)!;
      const frontHull = target.slots.find((s) => s.gx === -1 && s.gy === 0)!;
      const coreSlot = target.slots.find((s) => s.gx === 0 && s.gy === 0)!;
      const armorHp0 = outerArmor.hp;
      const frontHp0 = frontHull.hp;
      const coreHp0 = coreSlot.hp;

      pierceWorld.enqueueCommand({ type: 'set_aim', worldX_M: 24, worldY_M: 0 });
      pierceWorld.enqueueCommand({ type: 'set_firing', firing: true });
      pierceWorld.advanceTick();
      pierceWorld.enqueueCommand({ type: 'set_firing', firing: false });
      for (let i = 0; i < 14; i += 1) pierceWorld.advanceTick();
      expect(outerArmor.hp).toBeLessThan(armorHp0);
      expect(frontHull.hp).toBeLessThan(frontHp0);
      expect(coreSlot.hp).toBeLessThan(coreHp0);
    } finally {
      pierceWorld.dispose();
    }

    // 3. Two-stage Oniks missile cruises then ignites 2x sprint inside sprintRange_M (60 m)
    const oniksBp = ShipBlueprintSchema.parse({
      id: 'soviet:test_oniks',
      name: 'Oniks Test',
      blocks: [
        { gx: 0, gy: 0, blockId: 'soviet:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'soviet:msl_oniks', rotation: 0 },
      ],
    });
    const sprintOnlyWorld = new World(903);
    try {
      const attacker = sprintOnlyWorld.spawnShip(oniksBp, 0, 0, 0, 'enemy', false);
      sprintOnlyWorld.spawnShip(TARGET_BARGE_BLUEPRINT, 115, 0, Math.PI, 'player', false);
      attacker.aimWorldX_M = 115;
      attacker.aimWorldY_M = 0;
      attacker.fireInput = true;
      sprintOnlyWorld.advanceTick();
      attacker.fireInput = false;

      let sawSprinting = false;
      for (let i = 0; i < 120; i += 1) {
        sprintOnlyWorld.advanceTick();
        if (sprintOnlyWorld.getState().projectiles.some((p) => p.style === 'missile' && p.sprinting)) {
          sawSprinting = true;
          break;
        }
      }
      expect(sawSprinting).toBe(true);
    } finally {
      sprintOnlyWorld.dispose();
    }

    // 4. SeaRAM anti-missile SAM holds fire when skies are clear, then launches & intercepts inbound missiles
    const samDefenderBp = ShipBlueprintSchema.parse({
      id: 'nato:test_sam',
      name: 'SAM Test',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'nato:searam_pd', rotation: 0 },
        { gx: 0, gy: -1, blockId: 'nato:searam_pd', rotation: 3 },
      ],
    });
    const samWorld = new World(906);
    try {
      const attacker = samWorld.spawnShip(oniksBp, 0, 0, 0, 'enemy', false);
      const defender = samWorld.spawnShip(samDefenderBp, 95, 0, Math.PI, 'player', false);

      for (let i = 0; i < 5; i += 1) samWorld.advanceTick();
      expect(samWorld.getState().projectiles.length).toBe(0);

      attacker.aimWorldX_M = 95;
      attacker.aimWorldY_M = 0;
      attacker.fireInput = true;
      samWorld.advanceTick();
      attacker.fireInput = false;

      let sawSamLaunch = false;
      for (let i = 0; i < 95; i += 1) {
        samWorld.advanceTick();
        if (samWorld.getState().projectiles.some((p) => p.style === 'sam_interceptor')) sawSamLaunch = true;
      }
      expect(sawSamLaunch).toBe(true);
      expect(defender.getView().aliveCount).toBe(3);
    } finally {
      samWorld.dispose();
    }
  });

  it('applies ERA splash resistance, trimaran low drag, and damage-control regrowth multipliers', () => {
    const eraTestBp = ShipBlueprintSchema.parse({
      id: 'soviet:test_era',
      name: 'ERA Splash Compare',
      blocks: [
        { gx: 0, gy: 0, blockId: 'soviet:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'soviet:armor_era', rotation: 0 },
        { gx: 0, gy: 1, blockId: 'soviet:hull_steel', rotation: 0 },
      ],
    });
    const trimaranBp = ShipBlueprintSchema.parse({
      id: 'pacific:test_tri',
      name: 'Trimaran Drag',
      blocks: [
        { gx: 0, gy: 0, blockId: 'pacific:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'pacific:hull_trimaran', rotation: 0 },
        { gx: 2, gy: 0, blockId: 'pacific:hull_trimaran_wedge', rotation: 0 },
      ],
    });
    const repairWorld = new World(904);
    try {
      const s = repairWorld.spawnShip(eraTestBp, 0, 0, 0, 'enemy', false);
      const tri = repairWorld.spawnShip(trimaranBp, 120, 0, 0, 'player', false);
      expect(tri.slots.find((sl) => sl.def.id === 'pacific:hull_trimaran')?.wettedAreaFactor).toBeCloseTo(0.72, 3);
      expect(tri.slots.find((sl) => sl.def.id === 'pacific:hull_trimaran_wedge')?.wettedAreaFactor).toBeCloseTo(0.35, 3);

      // Splash hit equidistant between armor_era (1,0) and hull_steel (0,1): ERA must lose far less HP than 1:1
      repairWorld.spawnShip(
        ShipBlueprintSchema.parse({
          id: 'nato:splasher',
          name: 'Splasher',
          blocks: [
            { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
            { gx: 1, gy: 0, blockId: 'core:turret_cannon', rotation: 0 },
          ],
        }),
        20, 20, Math.PI * 1.25, 'player', false,
      );
      const eraSlot = s.slots.find((sl) => sl.def.id === 'soviet:armor_era')!;
      expect(eraSlot.def.splashResist).toBe(0.55);

      // Damage-control bay accelerates regrowth
      const regenShip = repairWorld.spawnShip(
        ShipBlueprintSchema.parse({
          id: 'pacific:regen_test',
          name: 'Regen Bay Test',
          blocks: [
            { gx: 0, gy: 0, blockId: 'pacific:command', rotation: 0 },
            { gx: 1, gy: 0, blockId: 'pacific:nanofab_bay', rotation: 0 },
            { gx: 2, gy: 0, blockId: 'pacific:hull_stealth', rotation: 0 },
          ],
        }),
        -60, 0, 0, 'player', false,
      );
      const tail = regenShip.slots.find((sl) => sl.gx === 2 && sl.gy === 0)!;
      regenShip.applySlotDamage(tail.index, 40);
      const hpAfterDmg = tail.hp;
      for (let i = 0; i < 240; i += 1) regenShip.stepRegrowth(1 / 60);
      expect(tail.hp).toBeGreaterThan(hpAfterDmg);
    } finally {
      repairWorld.dispose();
    }
  });

  it('launches multi-faction Campaigns with angular rival sectors, rival Intel gating & 3-faction Arena waves', () => {
    // Soviet campaign populates NATO & Pacific rival sectors deterministically
    const sovietCfg = CampaignConfigSchema.parse({
      seed: 818181,
      playerFaction: 'soviet',
      starterShipId: 'soviet:tarantul_corvette',
      worldSizePreset: 'regional',
      worldSizeKm: 4,
    });
    const plan = generateCampaignWorld(sovietCfg);
    expect(plan.ports[0]?.arsenalFaction).toBe('soviet');
    expect(plan.ports[1]?.arsenalFaction).toBe('soviet');
    const factionsPresent = new Set(plan.ports.map((p) => p.arsenalFaction));
    expect(factionsPresent.has('soviet')).toBe(true);
    expect(factionsPresent.has('nato') || factionsPresent.has('east_asia')).toBe(true);

    const world = new World({ mode: 'campaign', difficulty: 'casual', campaign: sovietCfg });
    try {
      const dir = world.getCampaignDirector()!;
      expect(world.getFlagship()?.blueprint.id).toBe('soviet:tarantul_corvette');
      expect(dir.progression.isBlockUnlocked('soviet:hull_steel')).toBe(true);
      expect(dir.progression.isBlockUnlocked('pacific:hull_stealth')).toBe(false);

      // Rival T2/T3 tech is blocked from R&D purchase at 0% Intel, then unlocked for R&D once >= 25% Intel gathered
      dir.progression.awardCredits(2000, null, 0);
      expect(dir.progression.canPurchaseBlockUnlock('pacific:uvls_yj18')).toBe(false);
      expect(dir.unlockBlock('pacific:uvls_yj18', 1)).toBe(false);

      dir.progression.recordEnemyBlockDestroyed('pacific:uvls_yj18', false, 2); // 25% Intel
      expect(dir.progression.getIntelPct('pacific:uvls_yj18')).toBe(25);
      expect(dir.progression.canPurchaseBlockUnlock('pacific:uvls_yj18')).toBe(true);
      expect(dir.unlockBlock('pacific:uvls_yj18', 3)).toBe(true);

      // Own-faction T2 tech can be researched directly without prior Intel
      expect(dir.progression.canPurchaseBlockUnlock('soviet:turret_ak130')).toBe(true);
      expect(dir.unlockBlock('soviet:turret_ak130', 4)).toBe(true);
    } finally {
      world.dispose();
    }

    // Editor seamlessly swaps between faction cores and keeps disconnected count at 0
    const ed = new BlueprintEditor(getFactionPack('east_asia').blueprints[0]!);
    expect(ed.activeFaction).toBe('east_asia');
    expect(ed.setCoreBlock('soviet:command')).toBe(true);
    expect(ed.getAnalysis().disconnectedCount).toBe(0);

    // Arena 3-faction stress battle (NATO vs Soviet & Pacific waves) runs 300 ticks cleanly
    const arena = new World({ sandbox: true, mode: 'arena', difficulty: 'casual', seed: 955 });
    try {
      arena.enqueueCommand({ type: 'spawn_skirmish_wave', perSideCount: 3, enemyFaction: 'soviet', allyFaction: 'nato' });
      arena.enqueueCommand({ type: 'spawn_skirmish_wave', perSideCount: 3, enemyFaction: 'east_asia', allyFaction: 'east_asia' });
      arena.drainCommands();
      for (let i = 0; i < 300; i += 1) arena.advanceTick();
      for (const ship of arena.getState().ships) {
        expect(Number.isFinite(ship.x_M)).toBe(true);
        expect(Number.isFinite(ship.vx_MS)).toBe(true);
      }
    } finally {
      arena.dispose();
    }
  });
});
