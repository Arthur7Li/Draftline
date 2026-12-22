import { describe, expect, it } from 'vitest';
import { ClientWorldState, INTERP_DELAY_MS } from '../../src/net/clientWorldState';
import { CoopServerMsgSchema, type CoopServerMsg, type NetProgressionSnapshot, type NetShipSnapshot } from '../../src/schemas/coopNet';

type SnapshotMsg = Extract<CoopServerMsg, { type: 'snapshot' }>;
type WelcomeMsg = Extract<CoopServerMsg, { type: 'welcome' }>;

function makeProg(): NetProgressionSnapshot {
  return {
    playerFaction: 'coalition',
    bankedC: 100,
    pCap: 150,
    rankTitle: 'Taskmaster',
    magnetRadius_M: 28,
    salvageYieldMult: 1,
    repairRateMult: 1,
    portLogisticsBonus: 0,
    maxEscorts: 2,
    portsControlled: 1,
    totalPorts: 3,
    theaterAlert: 0,
    portNetwork: {
      playerTaxShare: 0.4,
      distributionMode: 'equal',
      priorityOrder: ['defense', 'shipyard', 'trade'],
      alliedTreasuryC: 0,
      playerTradeRateCPerMin: 0,
      treasuryRateCPerMin: 0,
    },
    unlockedBlockIds: ['coalition:command', 'coalition:hull_modular'],
    reverseEngProgress: [],
    upgrades: [],
    wreckBuoys: [],
    toasts: [],
  };
}

function makeShip(overrides: Partial<NetShipSnapshot> = {}): NetShipSnapshot {
  return {
    id: 10,
    faction: 'player',
    ownerPlayerId: 'p1',
    blueprintId: 'coalition:pioneer_cutter',
    name: 'Pioneer Cutter',
    x_M: 0,
    y_M: 0,
    rotationRad: 0,
    vx_MS: 5,
    vy_MS: 0,
    angvelRadS: 0,
    massT: 20,
    inertiaTM2: 40,
    localComX_M: 0,
    localComY_M: 0,
    aimWorldX_M: 50,
    aimWorldY_M: 0,
    fireGroupsMask: 0,
    aiControlled: false,
    isElite: false,
    aiState: 'manual',
    aiRole: 'brawler',
    aiEvading: false,
    isTaskForceFlagship: false,
    isGrandArmada: false,
    aiTargetId: null,
    lockedTargetShipId: null,
    aliveCount: 2,
    totalCount: 2,
    regrowCooldownS: 0,
    isReconstructing: false,
    hullRevision: 1,
    slots: [
      { index: 0, gx: 0, gy: 0, blockId: 'coalition:command', rotation: 0, fireGroup: 'auto', alive: true, hp: 240 },
      { index: 1, gx: 1, gy: 0, blockId: 'coalition:hull_modular', rotation: 0, fireGroup: 'auto', alive: true, hp: 95 },
    ],
    turretAngles: [0, 0],
    weaponCooldowns: [0, 0],
    thrustRatios: [0, 0],
    gimbalRads: [0, 0],
    ...overrides,
  };
}

function makeWelcome(): WelcomeMsg {
  return {
    type: 'welcome',
    playerId: 'p1',
    realmId: 'alpha-realm',
    worldSeed: 1234,
    difficulty: 'casual',
    friendlyFire: false,
    modPacks: [],
    chunks: [
      {
        cx: 0,
        cy: 0,
        biomeFaction: 'coalition',
        obstacles: [{ id: 1, x_M: 300, y_M: -200, radius_M: 45 }],
        ports: [],
        shoals: [{ id: 's1', x_M: 200, y_M: 200, tier: 1, richness: 400, activeOrbs: 2 }],
      },
    ],
    ports: [],
  };
}

function makeSnap(tick: number, ship: NetShipSnapshot, visualEvents: SnapshotMsg['visualEvents'] = []): SnapshotMsg {
  return {
    type: 'snapshot',
    tick,
    simTimeS: tick / 60,
    portRevision: 1,
    ships: [ship],
    debris: [],
    projectiles: [],
    decoyClouds: [],
    salvageOrbs: [],
    fleetBlips: [],
    skirmishBlips: [],
    visualEvents,
    players: [
      {
        playerId: 'p1',
        callsign: 'Apex',
        colorHex: 0x38bdf8,
        online: true,
        flagshipId: ship.id,
        inDrydock: false,
        unbankedR: 25,
        cargoCapR: 180,
        dockedPortId: null,
        dockedPortName: null,
        x_M: ship.x_M,
        y_M: ship.y_M,
        aliveRatio: 1,
        activeEscorts: 0,
        maxEscorts: 2,
      },
    ],
    progression: makeProg(),
    activeCapturePort: null,
    pings: [],
    repairLinks: [],
  };
}

describe('ClientWorldState', () => {
  it('interpolates position and wraps rotation across pi with 75ms buffer', () => {
    const client = new ClientWorldState();
    client.applyWelcome(makeWelcome());
    client.applySnapshot(makeSnap(1, makeShip({ x_M: 0, y_M: 0, rotationRad: Math.PI - 0.1 })), 1000);
    client.applySnapshot(makeSnap(4, makeShip({ x_M: 100, y_M: 40, rotationRad: -Math.PI + 0.1, slots: undefined })), 1100);

    // At nowMs = 1050 + INTERP_DELAY_MS -> renderMs = 1050 (t = 0.5 between 1000 and 1100)
    const st = client.evaluate(1050 + INTERP_DELAY_MS);
    expect(st.flagship).not.toBeNull();
    expect(st.flagship?.x_M).toBeCloseTo(50, 3);
    expect(st.flagship?.y_M).toBeCloseTo(20, 3);
    expect(Math.abs(Math.abs(st.flagship?.rotationRad ?? 0) - Math.PI)).toBeLessThan(0.05);
    // Slot cache retained when second snapshot omitted slots
    expect(st.flagship?.slots.length).toBe(2);
    expect(client.getFlagshipBlueprint()?.blocks.length).toBe(2);
  });

  it('snaps teleports over 120m instead of smearing across the map', () => {
    const client = new ClientWorldState();
    client.applyWelcome(makeWelcome());
    client.applySnapshot(makeSnap(1, makeShip({ x_M: 0, y_M: 0 })), 1000);
    client.applySnapshot(makeSnap(4, makeShip({ x_M: 600, y_M: 0, slots: undefined })), 1100);

    const st = client.evaluate(1050 + INTERP_DELAY_MS);
    expect(st.flagship?.x_M).toBe(600);
  });

  it('ingests visualEvents monotonically and merges discovered chunks', () => {
    const client = new ClientWorldState();
    client.applyWelcome(makeWelcome());
    const initRev = client.getState().terrainRevision;

    client.applySnapshot(makeSnap(1, makeShip(), [
      { seq: 1, kind: 'muzzle', x_M: 10, y_M: 0, angleRad: 0, scale: 1, color: 0xffaa00, shipId: 10, armored: false },
      { seq: 2, kind: 'explosion', x_M: 20, y_M: 5, angleRad: 0, scale: 2, color: 0xff5500, shipId: -1, armored: false },
    ]), 1000);
    // Duplicate seq 2 + new seq 3
    client.applySnapshot(makeSnap(4, makeShip({ slots: undefined }), [
      { seq: 2, kind: 'explosion', x_M: 20, y_M: 5, angleRad: 0, scale: 2, color: 0xff5500, shipId: -1, armored: false },
      { seq: 3, kind: 'hull_hit', x_M: 30, y_M: 6, angleRad: 1, scale: 1, color: 0xffffff, shipId: 10, armored: true },
    ]), 1050);

    const st = client.evaluate(1200);
    expect(st.visualEvents.latestSeq).toBe(3);

    client.applyChunkDiscovered({
      type: 'chunk_discovered',
      chunk: {
        cx: 1,
        cy: 0,
        biomeFaction: 'nato',
        obstacles: [{ id: 2, x_M: 2100, y_M: 100, radius_M: 50 }],
        ports: [],
        shoals: [],
      },
    });
    expect(client.getState().terrainRevision).toBeGreaterThan(initRev);
    expect(client.getState().obstacles.length).toBe(2);
    expect(client.getOverlayData().discoveredChunks.length).toBe(2);
  });

  it('handles negative coastal turret projectiles, chunk-keyed obstacles, dynamic port updates, and banking beams', () => {
    const client = new ClientWorldState();
    const welcome = makeWelcome();
    welcome.chunks.push({
      cx: -1,
      cy: 0,
      biomeFaction: 'soviet',
      obstacles: [{ id: 1, x_M: -2100, y_M: -100, radius_M: 40 }], // same ID as chunk (0,0) obstacle!
      ports: [
        {
          id: 'p_home', name: 'Alpha Citadel', x_M: 0, y_M: 0, radius_M: 92, faction: 'player',
          portType: 'home', arsenalFaction: 'coalition', tier: 1, isHomePort: true,
          captureProgress: 1, captureState: 'secure', turrets: [], buildProgress: 0, buildingName: null,
          upgradeInvestedC: 0, upgradeCostC: 300, convoyBonusStacks: 0,
        },
      ],
      shoals: [],
    });
    client.applyWelcome(welcome);
    expect(client.hasReceivedSnapshot()).toBe(false);
    // Symmetric / duplicate negative/chunk IDs stay isolated per chunk (Bug 3)
    expect(client.getState().obstacles.length).toBe(2);

    const portProjSnap = makeSnap(2, makeShip({ x_M: 10, y_M: 0 }));
    if (portProjSnap.type === 'snapshot') {
      portProjSnap.projectiles.push({
        id: 77, ownerShipId: -1000, faction: 'enemy', x_M: 5, y_M: 5, vx_MS: 40, vy_MS: 0,
        ageS: 0.1, lifetimeS: 2, splashRadius_M: 0, color: 0xf87171, style: 'tracer', surfaced: true, sprinting: false,
      });
      portProjSnap.players[0]!.dockedPortId = 'p_home';
      portProjSnap.players[0]!.dockedPortName = 'Alpha Citadel';
      portProjSnap.ports = [
        {
          id: 'p_home', name: 'Alpha Citadel', x_M: 0, y_M: 0, radius_M: 92, faction: 'player',
          portType: 'home', arsenalFaction: 'coalition', tier: 1, isHomePort: true,
          captureProgress: 0.72, captureState: 'contested', turrets: [], buildProgress: 0, buildingName: null,
          upgradeInvestedC: 50, upgradeCostC: 300, convoyBonusStacks: 0,
        },
      ];
    }
    const validated = CoopServerMsgSchema.parse(portProjSnap);
    if (validated.type === 'snapshot') client.applySnapshot(validated, 1000);
    expect(client.hasReceivedSnapshot()).toBe(true);

    const portRevBefore = client.getState().portRevision;
    // Dynamic-only update (same faction/tier/portType/portRevision) updates state WITHOUT bumping structural portRevision
    const dynSnap = makeSnap(5, makeShip({ x_M: 10, y_M: 0, slots: undefined }));
    if (dynSnap.type === 'snapshot') {
      dynSnap.projectiles.push({
        id: 77, ownerShipId: -1000, faction: 'enemy', x_M: 9, y_M: 5, vx_MS: 40, vy_MS: 0,
        ageS: 0.15, lifetimeS: 2, splashRadius_M: 0, color: 0xf87171, style: 'tracer', surfaced: true, sprinting: false,
      });
      dynSnap.players[0]!.dockedPortId = 'p_home';
      dynSnap.players[0]!.dockedPortName = 'Alpha Citadel';
      dynSnap.ports = [
        {
          id: 'p_home', name: 'Alpha Citadel', x_M: 0, y_M: 0, radius_M: 92, faction: 'player',
          portType: 'home', arsenalFaction: 'coalition', tier: 1, isHomePort: true,
          captureProgress: 0.5, captureState: 'contested', turrets: [], buildProgress: 0, buildingName: null,
          upgradeInvestedC: 50, upgradeCostC: 300, convoyBonusStacks: 0,
        },
      ];
    }
    client.applySnapshot(dynSnap, 1050);
    const evaluated = client.evaluate(1200);
    expect(evaluated.portRevision).toBe(portRevBefore);
    expect(evaluated.ports[0]?.captureProgress).toBeCloseTo(0.5, 2);
    expect(evaluated.projectiles[0]?.ownerShipId).toBe(-1000);
    expect(evaluated.progression?.bankingBeam).not.toBeNull();
  });

  it('prunes dead slot caches, synthesizes impactBursts, tolerates unknown blockIds, and resets on welcome', () => {
    const state = new ClientWorldState();
    const ship1 = makeShip({
      id: 77,
      hullRevision: 1,
      slots: [
        { index: 0, gx: 0, gy: 0, blockId: 'coalition:command', rotation: 0, fireGroup: 1, alive: true, hp: 250 },
        { index: 1, gx: 1, gy: 0, blockId: 'unloaded_mod:mystery', rotation: 0, fireGroup: 'auto', alive: true, hp: 50 },
      ],
      turretAngles: [0, 0],
      thrustRatios: [0, 0],
      gimbalRads: [0, 0],
      weaponCooldowns: [0, 0],
    });
    const baseWelcome: WelcomeMsg = {
      type: 'welcome', playerId: 'p1', realmId: 'realm_x', worldSeed: 123,
      difficulty: 'casual', friendlyFire: false, modPacks: [],
      ports: [], chunks: [],
    };
    state.applyWelcome(baseWelcome);
    state.applySnapshot({
      type: 'snapshot', tick: 1, simTimeS: 1, portRevision: 1,
      ships: [ship1], debris: [], projectiles: [], decoyClouds: [], salvageOrbs: [],
      fleetBlips: [], skirmishBlips: [], players: [], pings: [], repairLinks: [],
      progression: makeProg(), activeCapturePort: null,
      visualEvents: [{ seq: 1, kind: 'explosion', x_M: 12, y_M: 4, angleRad: 0, scale: 1.5, color: 0xf59e0b, shipId: 77, armored: false }],
    }, 100);
    const evState = state.evaluate(100 + INTERP_DELAY_MS);
    expect(evState.ships[0]?.slots.length).toBe(1);
    expect(evState.impactBursts.length).toBe(1);

    // Pushing MAX_SNAPSHOT_BUFFER (8) snapshots without ship 77 prunes ship 77's slot cache
    for (let k = 2; k <= 10; k += 1) {
      state.applySnapshot({
        type: 'snapshot', tick: k, simTimeS: k * 0.1, portRevision: 1,
        ships: [], debris: [], projectiles: [], decoyClouds: [], salvageOrbs: [],
        fleetBlips: [], skirmishBlips: [], players: [], pings: [], repairLinks: [],
        progression: makeProg(), activeCapturePort: null, visualEvents: [],
      }, 100 + k * 50);
    }
    const cacheMap = (state as unknown as { shipSlotCache: Map<number, unknown> }).shipSlotCache;
    expect(cacheMap.has(77)).toBe(false);

    state.applyWelcome(baseWelcome);
    const resetEval = state.evaluate(2000);
    expect(resetEval.impactBursts.length).toBe(0);
    expect(state.getFlagshipBlueprint()).toBeNull();
  });
});
