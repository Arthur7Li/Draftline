import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { EXAMPLE_MOD_PACK } from '../../src/mods/exampleModPack';
import { applyActiveModPacks, resetActiveMods } from '../../src/mods/modLoader';
import { DEFAULT_CAMPAIGN_CONFIG } from '../../src/schemas/campaign';
import { CampaignSaveSchema } from '../../src/schemas/campaignSave';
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
    const targetNeeded = Math.ceil(ports.length * 0.6);
    for (let i = 0; i < targetNeeded; i += 1) {
      const p = ports[i];
      if (p !== undefined) {
        p.faction = 'player';
        p.captureProgress = 1;
        p.captureState = 'secure';
      }
    }

    // Advance simulation until 60% Grand Armada phase triggers
    for (let i = 0; i < 10; i += 1) world.advanceTick();
    const armadaPhase = world.getState().progression!.victory;
    expect(armadaPhase.phase).toBe('grand_armada');
    expect(armadaPhase.armadas.length).toBeGreaterThanOrEqual(1);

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
});
