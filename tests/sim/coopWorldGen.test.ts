import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { EXAMPLE_MOD_PACK } from '../../src/mods/exampleModPack';
import { applyActiveModPacks, resetActiveMods } from '../../src/mods/modLoader';
import { ArenaTerrain } from '../../src/sim/arena';
import { CoopChunkManager, type CoopChunkHost } from '../../src/sim/coopChunks';
import {
  classifyThreatRing,
  generateCoopSectorChunk,
  type CoopFleetPlan,
} from '../../src/sim/coopWorldGen';
import { getRapier, initRapier } from '../../src/sim/rapier';
import { SalvageManager } from '../../src/sim/salvage';
import type { ReadonlyObstacleView, ReadonlyShoalView } from '../../src/sim/worldTypes';

function createTestHost(rapierWorld: ReturnType<typeof createRapierWorld>): {
  host: CoopChunkHost;
  arena: ArenaTerrain;
  salvage: SalvageManager;
  fleets: CoopFleetPlan[];
} {
  const rapier = getRapier();
  const arena = new ArenaTerrain();
  const salvage = new SalvageManager();
  const fleets: CoopFleetPlan[] = [];
  let nextObsId = 1;
  const shoalViews: ReadonlyShoalView[] = [];

  const host: CoopChunkHost = {
    spawnObstacle: (x_M, y_M, radius_M): ReadonlyObstacleView =>
      arena.spawnObstacle(nextObsId++, rapier, rapierWorld, x_M, y_M, radius_M),
    removeObstacles: (ids) => arena.removeObstacles(ids, rapierWorld),
    addPort: (port) => arena.addPort(port),
    addShoals: (shoals) => salvage.addShoals(shoals),
    addFleetPlan: (fleet) => { fleets.push(fleet); },
    getMutablePorts: () => arena.getMutablePorts(),
    getShoalViews: () => {
      salvage.fillViews([], shoalViews);
      return shoalViews;
    },
  };
  return { host, arena, salvage, fleets };
}

function createRapierWorld() {
  const rapier = getRapier();
  return new rapier.World({ x: 0, y: 0 });
}

describe('Co-op Phase 2 Infinite 2x2 km Voronoi Ocean & Chunk Streamer', () => {
  beforeAll(async () => {
    await initRapier();
  });

  afterEach(() => {
    resetActiveMods();
  });

  it('generates order-independent deterministic chunks with distinct world seeds', () => {
    const coords = [[0, 0], [2, -1], [-3, 4], [6, 2]] as const;
    const forward = coords.map(([cx, cy]) => generateCoopSectorChunk(424242, cx, cy));
    const reverse = [...coords].reverse().map(([cx, cy]) => generateCoopSectorChunk(424242, cx, cy)).reverse();
    expect(forward).toEqual(reverse);

    const otherSeed = generateCoopSectorChunk(999999, 2, -1);
    expect(otherSeed.islands).not.toEqual(forward[1]!.islands);
  });

  it('guarantees zero overlapping islands or ports across 5x5 adjacent chunk borders', () => {
    const allIslands: { x_M: number; y_M: number; radius_M: number }[] = [];
    const allPorts: { x_M: number; y_M: number; radius_M: number }[] = [];

    for (let cy = -2; cy <= 2; cy += 1) {
      for (let cx = -2; cx <= 2; cx += 1) {
        const plan = generateCoopSectorChunk(13579, cx, cy);
        allIslands.push(...plan.islands);
        allPorts.push(...plan.ports);
      }
    }

    for (let i = 0; i < allIslands.length; i += 1) {
      for (let j = i + 1; j < allIslands.length; j += 1) {
        const a = allIslands[i]!;
        const b = allIslands[j]!;
        expect(Math.hypot(a.x_M - b.x_M, a.y_M - b.y_M)).toBeGreaterThanOrEqual(a.radius_M + b.radius_M + 20);
      }
      for (const p of allPorts) {
        const a = allIslands[i]!;
        expect(Math.hypot(a.x_M - p.x_M, a.y_M - p.y_M)).toBeGreaterThanOrEqual(a.radius_M + p.radius_M + 20);
      }
    }
    for (let i = 0; i < allPorts.length; i += 1) {
      for (let j = i + 1; j < allPorts.length; j += 1) {
        const a = allPorts[i]!;
        const b = allPorts[j]!;
        expect(Math.hypot(a.x_M - b.x_M, a.y_M - b.y_M)).toBeGreaterThanOrEqual(a.radius_M + b.radius_M + 100);
      }
    }
  });

  it('populates Alpha Citadel at (0,0), all superpower Voronoi biomes, mod factions & Deep Frontier Citadels', () => {
    const origin = generateCoopSectorChunk(777, 0, 0);
    expect(origin.threatRing).toBe('safe');
    expect(origin.biomeFaction).toBe('coalition');
    expect(origin.ports[0]?.id).toBe('port_home');
    expect(origin.ports[0]?.name).toBe('Alpha Coalition Citadel');
    expect(origin.ports[0]?.faction).toBe('player');
    expect(origin.ports[0]?.arsenalFaction).toBe('coalition');
    expect(origin.ports.some((p) => p.faction === 'player' && p.portType === 'trade')).toBe(true);
    expect(origin.shoals.length).toBeGreaterThanOrEqual(2);

    const contestedBiomes = new Set<string>();
    for (let cy = -3; cy <= 3; cy += 1) {
      for (let cx = -3; cx <= 3; cx += 1) {
        if (cx === 0 && cy === 0) continue;
        const plan = generateCoopSectorChunk(777, cx, cy);
        contestedBiomes.add(plan.biomeFaction);
      }
    }
    expect(contestedBiomes.has('nato')).toBe(true);
    expect(contestedBiomes.has('soviet')).toBe(true);
    expect(contestedBiomes.has('east_asia')).toBe(true);

    // Mod pack superpower joins Voronoi biomes automatically
    applyActiveModPacks([EXAMPLE_MOD_PACK]);
    const modBiomes = new Set<string>();
    for (let cy = -3; cy <= 3; cy += 1) {
      for (let cx = -3; cx <= 3; cx += 1) {
        if (cx === 0 && cy === 0) continue;
        modBiomes.add(generateCoopSectorChunk(777, cx, cy).biomeFaction);
      }
    }
    expect(modBiomes.has('nordic')).toBe(true);
    resetActiveMods();

    // 8 km+ Deep Frontier contains mega-shoals and Regional Citadels with Apex Super-Flagship battlegroups
    expect(classifyThreatRing(9000)).toBe('deep_frontier');
    let foundCitadel = false;
    let foundMegaShoal = false;
    for (let cx = 5; cx <= 16; cx += 1) {
      const deep = generateCoopSectorChunk(777, cx, 0);
      expect(deep.threatRing).toBe('deep_frontier');
      if (deep.shoals.some((s) => s.richness >= 2.8)) foundMegaShoal = true;
      if (deep.hasRegionalCitadel && deep.fleets.some((f) => f.isSuperFlagship)) foundCitadel = true;
    }
    expect(foundMegaShoal).toBe(true);
    expect(foundCitadel).toBe(true);
  });

  it('streams & hibernates Rapier terrain with zero leaked bodies and round-trips sparse port deltas', () => {
    const rw = createRapierWorld();
    try {
      const { host, arena, salvage } = createTestHost(rw);
      const chunks = new CoopChunkManager(5150);

      const newFromMulti = chunks.updateStreaming([{ x_M: 0, y_M: 0 }, { x_M: 4200, y_M: 0 }], host);
      expect(newFromMulti.length).toBeGreaterThanOrEqual(2);
      expect(chunks.isChunkPhysicsLoaded(0, 0)).toBe(true);
      expect(chunks.isChunkPhysicsLoaded(2, 0)).toBe(true);
      expect(rw.bodies.len()).toBeGreaterThan(0);
      expect(rw.colliders.len()).toBeGreaterThan(0);

      const portsAfterDiscovery = arena.getMutablePorts().length;
      const shoalsAfterDiscovery = salvage.getShoals().length;

      // Capture & modify 1 armed port (with turrets) while leaving all other discovered ports untouched
      const targetPort = arena.getMutablePorts().find((p) => !p.isHomePort && p.turrets.length > 0);
      expect(targetPort).toBeDefined();
      if (targetPort !== undefined) {
        targetPort.faction = 'player';
        targetPort.captureProgress = 1;
        targetPort.tier = 2;
        const firstTurret = targetPort.turrets[0];
        if (firstTurret !== undefined) {
          firstTurret.alive = false;
          firstTurret.hp = 0;
        }
      }
      const discoveredCoords = chunks.exportDiscoveredCoords();
      const modifiedPorts = chunks.exportModifiedPorts(arena.getMutablePorts());
      expect(modifiedPorts.length).toBe(1);
      expect(modifiedPorts[0]?.id).toBe(targetPort?.id);

      // Moving both players far away hibernates (0,0) and (2,0) cleanly
      chunks.updateStreaming([{ x_M: 10000, y_M: 10000 }], host);
      expect(chunks.isChunkPhysicsLoaded(0, 0)).toBe(false);
      expect(chunks.isChunkPhysicsLoaded(2, 0)).toBe(false);
      const portsAfterTrip = arena.getMutablePorts().length;
      const shoalsAfterTrip = salvage.getShoals().length;
      expect(portsAfterTrip).toBeGreaterThan(portsAfterDiscovery);

      // Returning to (0,0) reloads Rapier islands without duplicating ports or shoals
      chunks.updateStreaming([{ x_M: 0, y_M: 0 }], host);
      expect(chunks.isChunkPhysicsLoaded(0, 0)).toBe(true);
      expect(arena.getMutablePorts().length).toBe(portsAfterTrip);
      expect(salvage.getShoals().length).toBe(shoalsAfterTrip);
      expect(arena.getMutablePorts().filter((p) => p.id === 'port_home').length).toBe(1);

      // Emptying focusPoints (Realm hibernation) leaves ZERO leaked Rapier bodies or colliders!
      chunks.updateStreaming([], host);
      expect(chunks.getLoadedChunkCount()).toBe(0);
      expect(rw.bodies.len()).toBe(0);
      expect(rw.colliders.len()).toBe(0);

      // Hydrate a fresh manager from sparse coords + modifiedPorts delta
      const rw2 = createRapierWorld();
      try {
        const h2 = createTestHost(rw2);
        const chunks2 = new CoopChunkManager(5150);
        chunks2.hydrateDiscoveredChunks(discoveredCoords, modifiedPorts, h2.host, true);
        expect(chunks2.getDiscoveredChunkCount()).toBe(discoveredCoords.length);
        const restored = h2.arena.getMutablePorts().find((p) => p.id === targetPort?.id);
        expect(restored?.faction).toBe('player');
        expect(restored?.tier).toBe(2);
        expect(restored?.turrets[0]?.alive).toBe(false);
        expect(h2.fleets.length).toBe(0); // skipFleets=true avoids re-adding generated patrols on save load
      } finally {
        rw2.free();
      }
    } finally {
      rw.free();
    }
  });
});
