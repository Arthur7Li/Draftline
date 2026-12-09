import { getCoopRivalFactions, getFactionPack } from '../data/blocks';
import { getHomePortLayout } from '../data/portSpecs';
import type {
  CampaignFleetPlan,
  CampaignIslandPlan,
  CampaignPortPlan,
  CampaignShoalPlan,
  CampaignWaypoint,
  PortFactionId,
  PortType,
} from '../schemas/campaign';
import { COOP_CHUNK_SIZE_M } from '../schemas/coop';
import type { ArsenalFactionId } from '../schemas/faction';
import { SeededPrng } from './prng';
import { SpatialCircleGrid } from './spatialObstacles';

export type CoopThreatRing = 'safe' | 'contested' | 'deep_frontier';
export interface CoopFleetPlan extends CampaignFleetPlan { readonly isSuperFlagship?: boolean; }
export interface CoopChunkPlan {
  readonly cx: number; readonly cy: number; readonly biomeFaction: ArsenalFactionId;
  readonly threatRing: CoopThreatRing; readonly hasRegionalCitadel: boolean;
  readonly islands: readonly CampaignIslandPlan[]; readonly ports: readonly CampaignPortPlan[];
  readonly shoals: readonly CampaignShoalPlan[]; readonly fleets: readonly CoopFleetPlan[];
}
export interface CoopChunkBounds {
  readonly minX: number; readonly maxX: number; readonly minY: number; readonly maxY: number;
  readonly centerX: number; readonly centerY: number;
}

const VORONOI_CELL_M = 3800;

export function worldToChunkCoord(x_M: number, y_M: number): { readonly cx: number; readonly cy: number } {
  const half = COOP_CHUNK_SIZE_M * 0.5;
  return { cx: Math.floor((x_M + half) / COOP_CHUNK_SIZE_M), cy: Math.floor((y_M + half) / COOP_CHUNK_SIZE_M) };
}

export function chunkBounds(cx: number, cy: number): CoopChunkBounds {
  const half = COOP_CHUNK_SIZE_M * 0.5;
  const centerX = cx * COOP_CHUNK_SIZE_M;
  const centerY = cy * COOP_CHUNK_SIZE_M;
  return { minX: centerX - half, maxX: centerX + half, minY: centerY - half, maxY: centerY + half, centerX, centerY };
}

/** Order-independent 32-bit integer avalanche hash for (worldSeed, cx, cy). */
export function hashChunkSeed(worldSeed: number, cx: number, cy: number): number {
  let h = (worldSeed ^ 0x9e3779b9) | 0;
  h = Math.imul(h ^ (cx | 0), 0x85ebca6b);
  h = Math.imul((h ^ (h >>> 13)) ^ (cy | 0), 0xc2b2ae35);
  h = (h ^ (h >>> 16)) >>> 0;
  return h === 0 ? 1 : h;
}

export function classifyThreatRing(distFromOrigin_M: number): CoopThreatRing {
  if (distFromOrigin_M <= 2500) return 'safe';
  if (distFromOrigin_M <= 8000) return 'contested';
  return 'deep_frontier';
}

export function sampleVoronoiBiome(
  worldSeed: number,
  x_M: number,
  y_M: number,
  rivalFactionIds?: readonly ArsenalFactionId[],
): ArsenalFactionId {
  const pool = rivalFactionIds !== undefined && rivalFactionIds.length > 0 ? rivalFactionIds : getCoopRivalFactions().map((p) => p.meta.id);
  const rivals: readonly ArsenalFactionId[] = pool.length > 0 ? pool : ['nato', 'soviet', 'east_asia'];
  const gx = Math.floor(x_M / VORONOI_CELL_M); const gy = Math.floor(y_M / VORONOI_CELL_M);
  const seedPhase = ((worldSeed >>> 0) % rivals.length + rivals.length) % rivals.length;
  let bestDistSq = Infinity; let bestFaction = rivals[0] ?? 'nato';

  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const vx = gx + dx; const vy = gy + dy;
      const cellHash = hashChunkSeed(worldSeed ^ 0x51f15e5, vx, vy);
      const px = (vx + ((cellHash & 0xffff) / 65536) * 0.7 + 0.15) * VORONOI_CELL_M;
      const py = (vy + (((cellHash >>> 16) & 0xffff) / 65536) * 0.7 + 0.15) * VORONOI_CELL_M;
      const dSq = (x_M - px) * (x_M - px) + (y_M - py) * (y_M - py);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestFaction = rivals[(((vx + vy * 2 + seedPhase) % rivals.length) + rivals.length) % rivals.length] ?? bestFaction;
      }
    }
  }
  return bestFaction;
}

function isClearInChunk(x: number, y: number, r: number, b: CoopChunkBounds, margin: number, ports: readonly CampaignPortPlan[], portGap: number, chain?: readonly CampaignIslandPlan[]): boolean {
  if (x < b.minX + r + margin || x > b.maxX - r - margin || y < b.minY + r + margin || y > b.maxY - r - margin) return false;
  for (let i = 0; i < ports.length; i += 1) {
    const p = ports[i];
    if (p !== undefined && (x - p.x_M) ** 2 + (y - p.y_M) ** 2 < (p.radius_M + r + portGap) ** 2) return false;
  }
  if (chain !== undefined) {
    for (let i = 0; i < chain.length; i += 1) {
      const c = chain[i];
      if (c !== undefined && (x - c.x_M) ** 2 + (y - c.y_M) ** 2 < (c.radius_M + r + 20) ** 2) return false;
    }
  }
  return true;
}

function pickRoster(rosters: readonly (readonly string[])[], prng: SeededPrng): readonly string[] {
  return rosters[Math.floor(prng.next() * rosters.length)] ?? rosters[0] ?? ['core:gunboat_striker'];
}

function orbitWaypoints(x_M: number, y_M: number, orbitR: number, offsetAngle: number): CampaignWaypoint[] {
  const wp: CampaignWaypoint[] = [];
  for (let k = 0; k < 4; k += 1) {
    const a = offsetAngle + k * (Math.PI * 0.5);
    wp.push({ x_M: Math.round(x_M + Math.cos(a) * orbitR), y_M: Math.round(y_M + Math.sin(a) * orbitR) });
  }
  return wp;
}

function formatSectorPortName(faction: ArsenalFactionId, cx: number, cy: number, slot: number): string {
  const pool = getFactionPack(faction).meta.portNamePool;
  const idx = Math.abs(cx * 31 + cy * 17 + slot);
  const base = pool[idx % Math.max(1, pool.length)] ?? 'Sector Port';
  const sectorTag = `${cx >= 0 ? 'E' : 'W'}${Math.abs(cx)}-${cy >= 0 ? 'S' : 'N'}${Math.abs(cy)}`;
  return `${base} (${sectorTag})`;
}

/**
 * Generates an order-independent 2,000 m × 2,000 m Co-op ocean sector chunk.
 * Origin (0,0) hosts Alpha Coalition Citadel; radial rings scale into Deep Frontier Regional Citadels.
 */
export function generateCoopSectorChunk(worldSeed: number, cx: number, cy: number, rivalFactionIds?: readonly ArsenalFactionId[]): CoopChunkPlan {
  const prng = new SeededPrng(hashChunkSeed(worldSeed, cx, cy));
  const b = chunkBounds(cx, cy);
  const distCenter = Math.hypot(b.centerX, b.centerY);
  const threatRing = classifyThreatRing(distCenter);
  const isOrigin = cx === 0 && cy === 0;
  const biomeFaction: ArsenalFactionId = isOrigin ? 'coalition' : sampleVoronoiBiome(worldSeed, b.centerX, b.centerY, rivalFactionIds);
  const ports: CampaignPortPlan[] = []; const islands: CampaignIslandPlan[] = [];
  const islandGrid = new SpatialCircleGrid<CampaignIslandPlan>();
  const shoals: CampaignShoalPlan[] = []; const fleets: CoopFleetPlan[] = [];
  let hasRegionalCitadel = false;

  if (isOrigin) {
    const homePack = getFactionPack('coalition'); const homeR = getHomePortLayout('coalition').baseRadius_M;
    ports.push({ id: 'port_home', name: homePack.meta.homePortName, x_M: 0, y_M: 0, radius_M: homeR, faction: 'player', portType: 'home', arsenalFaction: 'coalition', tier: 1, isHomePort: true });
    const tAng = prng.nextRange(0, Math.PI * 2); const tDist = prng.nextRange(460, 620);
    ports.push({ id: 'port_0_0_trade', name: 'Coalition Supply Hub', x_M: Math.round(Math.cos(tAng) * tDist), y_M: Math.round(Math.sin(tAng) * tDist), radius_M: 46, faction: 'player', portType: 'trade', arsenalFaction: 'coalition', tier: 1, isHomePort: false });
    const nAng = tAng + Math.PI + prng.nextRange(-0.6, 0.6); const nDist = prng.nextRange(730, 820);
    const nFac = sampleVoronoiBiome(worldSeed, Math.cos(nAng) * 2800, Math.sin(nAng) * 2800, rivalFactionIds);
    ports.push({ id: 'port_0_0_outpost', name: formatSectorPortName(nFac, 0, 0, 2), x_M: Math.round(Math.cos(nAng) * nDist), y_M: Math.round(Math.sin(nAng) * nDist), radius_M: 44, faction: 'neutral', portType: 'shipyard', arsenalFaction: nFac, tier: 1, isHomePort: false });
    const homePatrolR = homeR + 44;
    fleets.push({ id: 'fleet_home_guard', name: `${homePack.meta.homePortName} Guard`, faction: 'player', arsenalFaction: 'coalition', isElite: false, tier: 1, blueprintIds: [homePack.portDoctrine.alliedPatrolBlueprintId], x_M: homePatrolR, y_M: 0, headingRad: Math.PI * 0.5, patrolWaypoints: orbitWaypoints(0, 0, homePatrolR, 0) });
  } else {
    hasRegionalCitadel = threatRing === 'deep_frontier' && prng.next() < 0.34;
    const portCount = threatRing === 'deep_frontier' && !hasRegionalCitadel && prng.next() < 0.35 ? 2 : 1;
    for (let pIdx = 0; pIdx < portCount; pIdx += 1) {
      const isCitadel = hasRegionalCitadel && pIdx === 0;
      const radius_M = isCitadel ? 64 : threatRing === 'deep_frontier' ? 54 : threatRing === 'contested' ? 48 : 44;
      for (let attempt = 0; attempt < 24; attempt += 1) {
        const px = Math.round(prng.nextRange(b.minX + radius_M + 115, b.maxX - radius_M - 115));
        const py = Math.round(prng.nextRange(b.minY + radius_M + 115, b.maxY - radius_M - 115));
        if (!isClearInChunk(px, py, radius_M, b, 115, ports, 340)) continue;
        const rDist = Math.hypot(px, py);
        const tier: 1 | 2 | 3 = isCitadel || threatRing === 'deep_frontier' ? 3 : threatRing === 'safe' ? 1 : rDist < 3800 ? 1 : rDist < 6000 ? 2 : 3;
        const faction: PortFactionId = isCitadel || threatRing === 'deep_frontier' ? 'enemy' : threatRing === 'safe' ? (prng.next() < 0.72 ? 'neutral' : 'enemy') : tier <= 2 && prng.next() < 0.22 ? 'neutral' : 'enemy';
        const roll = prng.next();
        const portType: PortType = isCitadel ? (roll < 0.5 ? 'defense' : 'shipyard') : roll < 0.34 ? 'trade' : roll < 0.67 ? 'defense' : 'shipyard';
        const pack = getFactionPack(biomeFaction);
        const name = isCitadel ? `${pack.meta.code} Regional Citadel` : formatSectorPortName(biomeFaction, cx, cy, pIdx);
        ports.push({ id: `port_${cx}_${cy}_${pIdx}`, name, x_M: px, y_M: py, radius_M, faction, portType, arsenalFaction: biomeFaction, tier, isHomePort: false });
        break;
      }
    }
  }

  // Archipelago island chains kept strictly >= 28 m inside chunk borders (zero cross-chunk overlap)
  const chainCount = threatRing === 'deep_frontier' ? prng.nextInt(4, 7) : prng.nextInt(3, 6);
  for (let c = 0; c < chainCount; c += 1) {
    const chain: CampaignIslandPlan[] = [];
    let ix = prng.nextRange(b.minX + 90, b.maxX - 90);
    let iy = prng.nextRange(b.minY + 90, b.maxY - 90);
    let angle = prng.nextRange(0, Math.PI * 2);
    const len = prng.nextInt(2, 5);
    for (let s = 0; s < len; s += 1) {
      const r = Math.round(prng.nextRange(12, threatRing === 'deep_frontier' ? 38 : 33));
      const clearHome = !isOrigin || Math.hypot(ix, iy) >= r + 220;
      if (clearHome && isClearInChunk(ix, iy, r, b, 28, ports, 58, chain) && islandGrid.isClear(ix, iy, r, 44)) {
        const isl: CampaignIslandPlan = { x_M: Math.round(ix), y_M: Math.round(iy), radius_M: r };
        islands.push(isl);
        chain.push(isl);
      }
      angle += prng.nextRange(-0.55, 0.55);
      const hop = r * 1.85 + prng.nextRange(12, 34);
      ix += Math.cos(angle) * hop;
      iy += Math.sin(angle) * hop;
    }
    for (const isl of chain) islandGrid.insert(isl);
  }

  // Regenerating Resource Shoals (guaranteed starter shoal near origin trade port)
  if (isOrigin && ports[1] !== undefined) {
    const tr = ports[1];
    for (let a = 0; a < 24; a += 1) {
      const ang = prng.nextRange(0, Math.PI * 2);
      const d = prng.nextRange(160, 240);
      const sx = Math.round(tr.x_M + Math.cos(ang) * d);
      const sy = Math.round(tr.y_M + Math.sin(ang) * d);
      if (isClearInChunk(sx, sy, 14, b, 60, ports, 40) && islandGrid.isClear(sx, sy, 14, 18)) {
        shoals.push({ id: 'shoal_0_0_starter', x_M: sx, y_M: sy, tier: 1, richness: 1.1 });
        break;
      }
    }
  }
  const shoalTarget = threatRing === 'deep_frontier' ? 4 : 3;
  for (let s = 0; s < shoalTarget; s += 1) {
    for (let a = 0; a < 20; a += 1) {
      const sx = Math.round(prng.nextRange(b.minX + 75, b.maxX - 75));
      const sy = Math.round(prng.nextRange(b.minY + 75, b.maxY - 75));
      if (!isClearInChunk(sx, sy, 14, b, 60, ports, 40) || !islandGrid.isClear(sx, sy, 14, 18)) continue;
      const tier: 1 | 2 | 3 = threatRing === 'deep_frontier' ? 3 : threatRing === 'safe' ? 1 : prng.next() < 0.45 ? 2 : 3;
      const richness = threatRing === 'deep_frontier' ? Number(prng.nextRange(2.8, 3.8).toFixed(2)) : tier === 1 ? 1.0 : tier === 2 ? 1.6 : 2.3;
      shoals.push({ id: `shoal_${cx}_${cy}_${s}`, x_M: sx, y_M: sy, tier, richness });
      break;
    }
  }

  // Port Garrisons, Roaming Elites & Deep Frontier Regional Citadel Super-Flagship Battlegroups
  for (let i = 0; i < ports.length; i += 1) {
    const port = ports[i];
    if (port === undefined || port.faction !== 'enemy') continue;
    const pDoc = getFactionPack(port.arsenalFaction).portDoctrine;
    const ang = prng.nextRange(0, Math.PI * 2);
    const orbitR = port.radius_M + 58;
    const wp = orbitWaypoints(port.x_M, port.y_M, orbitR, ang);
    const start = wp[0] ?? { x_M: port.x_M + orbitR, y_M: port.y_M };
    if (hasRegionalCitadel && i === 0) {
      const lead = pDoc.eliteRosters[3][0] ?? ['core:frigate_artillery'];
      const extra = pDoc.counterAttackRosters[3][0]?.[0];
      const bpIds = extra !== undefined ? [...lead, extra] : [...lead];
      fleets.push({
        id: `citadel_boss_${cx}_${cy}`, name: `${getFactionPack(port.arsenalFaction).meta.code} Apex Battlegroup`,
        faction: 'enemy', arsenalFaction: port.arsenalFaction, isElite: true, isSuperFlagship: true, tier: 3,
        blueprintIds: bpIds, x_M: start.x_M, y_M: start.y_M, headingRad: ang + Math.PI * 0.5, patrolWaypoints: wp,
      });
    } else {
      fleets.push({
        id: `garrison_${port.id}`, name: `${port.name} Guard`, faction: 'enemy', arsenalFaction: port.arsenalFaction,
        isElite: false, tier: port.tier, blueprintIds: pickRoster(pDoc.garrisonRosters[port.tier], prng),
        x_M: start.x_M, y_M: start.y_M, headingRad: ang + Math.PI * 0.5, patrolWaypoints: wp,
      });
    }
  }

  if (threatRing === 'contested' && prng.next() < 0.55) {
    const ePack = getFactionPack(biomeFaction);
    const eTier: 1 | 2 | 3 = distCenter < 4200 ? 1 : distCenter < 6200 ? 2 : 3;
    const wp: CampaignWaypoint[] = [];
    for (let k = 0; k < 4; k += 1) {
      const a = (k / 4) * Math.PI * 2 + prng.nextRange(-0.25, 0.25);
      wp.push({ x_M: Math.round(b.centerX + Math.cos(a) * 520), y_M: Math.round(b.centerY + Math.sin(a) * 520) });
    }
    const start = wp[0] ?? { x_M: b.centerX, y_M: b.centerY };
    const pool = ePack.meta.eliteNamePool;
    const eName = pool[Math.abs(cx * 13 + cy * 29) % Math.max(1, pool.length)] ?? 'Elite Hunter';
    fleets.push({
      id: `elite_${cx}_${cy}`, name: `${eName} (${cx},${cy})`, faction: 'enemy', arsenalFaction: biomeFaction,
      isElite: true, tier: eTier, blueprintIds: pickRoster(ePack.portDoctrine.eliteRosters[eTier], prng),
      x_M: start.x_M, y_M: start.y_M, headingRad: 0, patrolWaypoints: wp,
    });
  }

  return { cx, cy, biomeFaction, threatRing, hasRegionalCitadel, islands, ports, shoals, fleets };
}
