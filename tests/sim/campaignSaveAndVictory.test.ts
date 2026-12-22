import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { EXAMPLE_MOD_PACK } from '../../src/mods/exampleModPack';
import { applyActiveModPacks, resetActiveMods } from '../../src/mods/modLoader';
import { DEFAULT_CAMPAIGN_CONFIG } from '../../src/schemas/campaign';
import { CampaignSaveSchema } from '../../src/schemas/campaignSave';
import { CampaignProgression } from '../../src/sim/campaignProgression';
import { initRapier } from '../../src/sim/rapier';
import { World } from '../../src/sim/world';

describe('Campaign Save/Load Round-Trip & Rival Grand Armada Victory Loop', () => {
  beforeAll(async () => {
    await initRapier();
  });

  afterEach(() => {
    resetActiveMods();
  });

  it('round-trips full Campaign World state across exportCampaignSave -> new World({ campaignSave })', () => {
    applyActiveModPacks([EXAMPLE_MOD_PACK]);

    const world = new World({
      mode: 'campaign',
      difficulty: 'casual',
      friendlyFire: false,
      campaign: {
        ...DEFAULT_CAMPAIGN_CONFIG,
        seed: 551122,
        playerFaction: 'nordic',
        starterShipId: 'nordic:skjold_starter',
        worldSizePreset: 'regional',
        worldSizeKm: 3.5,
      },
    });

    const director = world.getCampaignDirector()!;
    director.progression.awardCredits(450, null, 0);
    // Move flagship outside Home Harbor radius before adding unbanked R so port doesn't auto-bank it
    const f0 = world.getFlagship()!;
    f0.body.setTranslation({ x: 250, y: 120 }, true);
    director.progression.addSalvageR(55, false);
    director.logistics.setPlayerTaxShare(0.75);
    for (let i = 0; i < 30; i += 1) world.advanceTick();

    const flagship = world.getFlagship()!;
    const fPosBefore = flagship.body.translation();
    const rawSave = world.exportCampaignSave('slot_1', 'Test Save', ['mod:nordic_corsairs']);
    expect(rawSave).not.toBeNull();
    const parsedSave = CampaignSaveSchema.parse(rawSave);
    expect(parsedSave.requiredModIds).toEqual(['mod:nordic_corsairs']);

    world.dispose();

    const restored = new World({ campaignSave: parsedSave });
    const restState = restored.getState();
    expect(restState.tick).toBe(parsedSave.tick);
    expect(restState.simTimeS).toBeCloseTo(parsedSave.simTimeS, 5);
    expect(restState.progression?.playerFaction).toBe('nordic');
    expect(restState.progression?.bankedC).toBe(parsedSave.progression.bankedC);
    expect(restState.progression?.unbankedR).toBe(55);
    expect(restState.progression?.portNetwork.playerTaxShare).toBe(0.75);

    const restFlagship = restored.getFlagship()!;
    expect(restFlagship.blueprint.id).toBe('nordic:skjold_starter');
    expect(restFlagship.body.translation().x).toBeCloseTo(fPosBefore.x, 2);
    expect(restFlagship.body.translation().y).toBeCloseTo(fPosBefore.y, 2);

    // Stepping restored world runs deterministically with zero leaks
    for (let i = 0; i < 15; i += 1) restored.advanceTick();
    expect(restored.getState().tick).toBe(parsedSave.tick + 15);
    restored.dispose();
  });

  it('triggers Rival Grand Armadas at 60% port control and reaches Theater Victory when all Grand Flagships sink', () => {
    const world = new World({
      mode: 'campaign',
      difficulty: 'casual',
      friendlyFire: false,
      campaign: {
        ...DEFAULT_CAMPAIGN_CONFIG,
        seed: 90210,
        playerFaction: 'nato',
        worldSizePreset: 'regional',
        worldSizeKm: 3.5,
        islandScale: 0,
        portScale: 0.7,
      },
    });

    const director = world.getCampaignDirector()!;
    const ports = world.getMutablePorts();
    const rawSixtyPct = Math.ceil(ports.length * 0.6);
    for (let i = 0; i < rawSixtyPct; i += 1) {
      const p = ports[i];
      if (p !== undefined) { p.faction = 'player'; p.captureProgress = 1; p.captureState = 'secure'; }
    }
    world.advanceTick();
    if (rawSixtyPct < Math.min(ports.length, 4)) {
      expect(world.getState().progression!.victory.phase).toBe('expanding');
    }

    const targetNeeded = Math.min(ports.length, Math.max(Math.min(4, ports.length), rawSixtyPct));
    for (let i = rawSixtyPct; i < targetNeeded; i += 1) {
      const p = ports[i];
      if (p !== undefined) {
        p.faction = 'player';
        p.captureProgress = 1;
        p.captureState = 'secure';
      }
    }

    // Advance simulation until >=4 ports / 60% Grand Armada phase triggers
    for (let i = 0; i < 10; i += 1) world.advanceTick();
    const armadaPhase = world.getState().progression!.victory;
    expect(armadaPhase.phase).toBe('grand_armada');
    expect(armadaPhase.armadas.length).toBeGreaterThanOrEqual(1);
    const nonHomeAllies = ports.filter((p) => p.faction === 'player' && !p.isHomePort).map((p) => p.id);
    if (nonHomeAllies.length > 0) {
      expect(director.getFleets().filter((f) => f.isGrandArmada).some((f) => nonHomeAllies.includes(f.targetPortId ?? ''))).toBe(true);
    }

    // Pull Grand Armada fleets into active simulation bubble to materialize their flagships
    const flagshipPos = world.getFlagship()!.body.translation();
    for (const f of director.getFleets()) {
      if (f.isGrandArmada) {
        f.x_M = flagshipPos.x + 120;
        f.y_M = flagshipPos.y;
      }
    }
    for (let i = 0; i < 20; i += 1) world.advanceTick();

    const armadaShips = world.getShips().filter((s) => s.faction === 'enemy' && s.aiMem.isGrandArmada);
    expect(armadaShips.length).toBe(armadaPhase.armadas.length);

    const bankBeforeBounty = world.getState().progression!.bankedC;
    for (const boss of armadaShips) {
      world.destroyShipSlot(boss.id, 0);
    }

    const victoryView = world.getState().progression!.victory;
    expect(victoryView.phase).toBe('victory');
    expect(victoryView.dismissed).toBe(false);
    expect(victoryView.armadas.every((a) => !a.alive)).toBe(true);
    expect(world.getState().progression!.bankedC).toBeGreaterThanOrEqual(bankBeforeBounty + 500 * armadaShips.length);

    world.enqueueCommand({ type: 'dismiss_victory' });
    world.drainCommands();
    expect(world.getState().progression!.victory.dismissed).toBe(true);

    world.dispose();
  });

  it('persists flagshipAlive=false, slotHp damage, port state, capturedOncePortIds & multi-buoys across save/load', () => {
    const world = new World({
      mode: 'campaign',
      difficulty: 'hardcore',
      friendlyFire: true,
      campaign: { ...DEFAULT_CAMPAIGN_CONFIG, seed: 334455, worldSizeKm: 3.5, islandScale: 0 },
    });

    const director = world.getCampaignDirector()!;
    const ports = world.getMutablePorts();
    const defPort = ports.find((p) => p.turrets.length > 0)!;
    defPort.convoyBonusStacks = 2;
    defPort.buildProgress = 0.6;
    defPort.turrets[0]!.hp = 42;
    defPort.turrets[0]!.alive = true;
    if (defPort.turrets[1] !== undefined) {
      defPort.turrets[1].alive = false;
      defPort.turrets[1].hp = 0;
      defPort.turrets[1].regenDelayS = 19;
    }

    expect(director.progression.claimPortCaptureBounty('port_2', 150, 'CAPTURED Test', 1)).toBe(true);
    expect(director.progression.claimPortCaptureBounty('port_2', 150, 'RECLAIMED Test', 2)).toBe(false);

    // Damage flagship non-core block, add extra wreck buoy, and kill flagship core
    const f = world.getFlagship()!;
    world.damageShipSlot(f.id, 1, 12);
    const dmgHpBeforeDeath = f.slots[1]!.hp;
    expect(dmgHpBeforeDeath).toBeGreaterThan(0);

    director.salvage.spawnWreckBuoy(120, -40, 35);
    director.salvage.spawnWreckBuoy(-80, 95, 22);

    const aliveSaveRaw = world.exportCampaignSave('slot_2', 'Damaged Alive', []);
    expect(aliveSaveRaw?.flagshipAlive).toBe(true);
    expect(aliveSaveRaw?.flagshipSlotHp?.[1]).toBe(dmgHpBeforeDeath);

    // Now sink flagship in Hardcore -> flagshipAlive must save as false (no reload resurrection)
    world.destroyShipSlot(f.id, 0);
    expect(world.getFlagship()).toBeNull();
    const deadSaveRaw = world.exportCampaignSave('slot_3', 'Dead Hardcore', []);
    expect(deadSaveRaw?.flagshipAlive).toBe(false);
    world.dispose();

    const restoredAlive = new World({ campaignSave: CampaignSaveSchema.parse(aliveSaveRaw) });
    const restPort = restoredAlive.getMutablePorts().find((p) => p.id === defPort.id)!;
    expect(restPort.convoyBonusStacks).toBe(2);
    expect(restPort.buildProgress).toBeCloseTo(0.6, 4);
    expect(restPort.turrets[0]!.hp).toBeCloseTo(42, 4);
    if (restPort.turrets[1] !== undefined) expect(restPort.turrets[1].regenDelayS).toBeCloseTo(19, 4);
    expect(restoredAlive.getFlagship()!.slots[1]!.hp).toBeCloseTo(dmgHpBeforeDeath, 4);
    expect(restoredAlive.getCampaignDirector()!.salvage.exportWreckBuoys().length).toBe(2);
    expect(restoredAlive.getCampaignDirector()!.progression.claimPortCaptureBounty('port_2', 150, 'NO FARM', 5)).toBe(false);
    restoredAlive.dispose();

    const restoredDead = new World({ campaignSave: CampaignSaveSchema.parse(deadSaveRaw) });
    expect(restoredDead.getFlagship()).toBeNull();
    restoredDead.dispose();
  });

  it('re-unlocks 0 C faction starter blocks on importState and preserves stripped/active fleets on hydrate', () => {
    const prog = new CampaignProgression('coalition');
    const saved = prog.exportState();
    const strippedUnlocked = saved.unlockedBlockIds.filter((id) => id !== 'coalition:chaff_decoy');
    prog.importState({ ...saved, unlockedBlockIds: strippedUnlocked });
    expect(prog.isBlockUnlocked('coalition:chaff_decoy')).toBe(true);

    const world = new World({ mode: 'campaign', difficulty: 'casual', campaign: { ...DEFAULT_CAMPAIGN_CONFIG, seed: 778899, worldSizeKm: 3.5, islandScale: 0 } });
    try {
      const save = world.exportCampaignSave('slot_hyd', 'Hydrate', [])!;
      const modified = CampaignSaveSchema.parse({
        ...save,
        fleets: save.fleets.map((f, idx) => idx === 0 ? { ...f, state: 'active', flagshipAlive: false, x_M: 1200, y_M: 1200 } : f),
      });
      const restored = new World({ campaignSave: modified });
      try {
        const f0 = restored.getCampaignDirector()!.getFleets()[0]!;
        expect(f0.state).toBe('dormant');
        expect(f0.flagshipAlive).toBe(false);
        expect(f0.flagshipStripped).toBe(true);
      } finally { restored.dispose(); }
    } finally { world.dispose(); }
  });
});
