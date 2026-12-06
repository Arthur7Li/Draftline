import { getAvailableFactions, getFactionPack } from '../data/blocks';
import { getHomePortLayout } from '../data/portSpecs';
import {
  CampaignConfigSchema,
  type CampaignConfig,
  type CampaignFleetPlan,
  type CampaignIslandPlan,
  type CampaignPortPlan,
  type CampaignShoalPlan,
  type CampaignWaypoint,
  type CampaignWorldPlan,
  type PortFactionId,
  type PortType,
} from '../schemas/campaign';
import { SeededPrng } from './prng';
import { SpatialCircleGrid } from './spatialObstacles';

const FALLBACK_PORTS: readonly string[] = [
  'Bravo Outpost', 'Kestrel Anchorage', 'Trident Cay', 'Ironclad Cove', 'Vanguard Reef', 'Corsair Sound',
];

function isClearOfPortsAndBounds(
  x: number, y: number, radius: number,
  ports: readonly CampaignPortPlan[], halfExtent: number, portMargin: number, wallMargin: number,
): boolean {
  if (Math.abs(x) > halfExtent - radius - wallMargin || Math.abs(y) > halfExtent - radius - wallMargin) return false;
  for (let i = 0; i < ports.length; i += 1) {
    const p = ports[i];
    if (p === undefined) continue;
    const minDist = p.radius_M + radius + portMargin;
    const dx = x - p.x_M;
    const dy = y - p.y_M;
    if (dx * dx + dy * dy < minDist * minDist) return false;
  }
  return true;
}

function isClearOfLocal(x: number, y: number, radius: number, items: readonly CampaignIslandPlan[], gapM: number): boolean {
  for (let i = 0; i < items.length; i += 1) {
    const isl = items[i];
    if (isl === undefined) continue;
    const minDist = isl.radius_M + radius + gapM;
    const dx = x - isl.x_M;
    const dy = y - isl.y_M;
    if (dx * dx + dy * dy < minDist * minDist) return false;
  }
  return true;
}

function pickRoster(rosters: readonly (readonly string[])[], prng: SeededPrng): readonly string[] {
  return rosters[Math.floor(prng.next() * rosters.length)] ?? rosters[0] ?? ['core:gunboat_striker'];
}

function formatPoolName(pool: readonly string[], index: number, fallbackPrefix: string): string {
  const list = pool.length > 0 ? pool : FALLBACK_PORTS;
  const base = list[index % list.length] ?? `${fallbackPrefix} ${index + 1}`;
  const cycle = Math.floor(index / list.length);
  return cycle === 0 ? base : `${base} ${cycle === 1 ? 'II' : cycle === 2 ? 'III' : cycle + 1}`;
}

/**
 * Pure deterministic procedural Campaign theater generator (3-24 km scale):
 * radial Naval Ports across angular Rival Faction Sectors, archipelago chains, Shoals & Elite Agents.
 */
export function generateCampaignWorld(rawConfig: Partial<CampaignConfig> = {}): CampaignWorldPlan {
  const config = CampaignConfigSchema.parse(rawConfig);
  const prng = new SeededPrng(config.seed);
  const half = Math.round(config.worldSizeKm * 500);
  const areaScale = Math.pow(config.worldSizeKm / 8, 1.45);

  const playerPack = getFactionPack(config.playerFaction);
  const available = getAvailableFactions();
  const rivalPacks = available.filter((p) => p.meta.id !== playerPack.meta.id);
  const sectorPool = rivalPacks.length > 0 ? rivalPacks : [playerPack];
  const sectorPhase = prng.nextRange(0, Math.PI * 2);
  const pickSectorPack = (x: number, y: number) => {
    const normAngle = (((Math.atan2(y, x) - sectorPhase) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const idx = Math.floor((normAngle / (Math.PI * 2)) * sectorPool.length) % sectorPool.length;
    return sectorPool[idx] ?? playerPack;
  };

  // 1. Naval Ports (Player Home Citadel at (0, 0) + Starter Trade Hub + Rival Faction Sectors)
  const homeRadius = getHomePortLayout(playerPack.meta.id).baseRadius_M;
  const ports: CampaignPortPlan[] = [{
    id: 'port_home', name: playerPack.meta.homePortName, x_M: 0, y_M: 0,
    radius_M: homeRadius, faction: 'player', portType: 'home', arsenalFaction: playerPack.meta.id, tier: 1, isHomePort: true,
  }];

  const earlyTypes: readonly PortType[] = ['shipyard', 'defense', 'trade'];
  const extraPorts = Math.max(3, Math.min(48, Math.round(11 * areaScale * config.portScale)));
  const portMargin = Math.min(260, Math.round(half * 0.1));
  const baseMinSpacing = Math.max(340, Math.min(720, half * 0.2));
  const sectorPortCount = new Map<string, number>();

  for (let pIdx = 0; pIdx < extraPorts; pIdx += 1) {
    let minSpacing = baseMinSpacing;
    for (let attempt = 0; attempt < 90; attempt += 1) {
      if (attempt === 45) minSpacing = baseMinSpacing * 0.72;
      let x = 0;
      let y = 0;
      if (pIdx === 0) {
        const ang = prng.nextRange(0, Math.PI * 2);
        const dist = prng.nextRange(380, Math.min(Math.max(420, half * 0.28), 1200));
        x = Math.cos(ang) * dist;
        y = Math.sin(ang) * dist;
      } else {
        x = prng.nextRange(-half + portMargin, half - portMargin);
        y = prng.nextRange(-half + portMargin, half - portMargin);
      }
      if (Math.abs(x) > half - portMargin || Math.abs(y) > half - portMargin) continue;
      let ok = true;
      for (let j = 0; j < ports.length; j += 1) {
        const other = ports[j];
        if (other === undefined) continue;
        const dx = x - other.x_M;
        const dy = y - other.y_M;
        if (dx * dx + dy * dy < minSpacing * minSpacing) { ok = false; break; }
      }
      if (!ok) continue;

      const rNorm = Math.hypot(x, y) / half;
      const tier: 1 | 2 | 3 = pIdx === 0 ? 1 : rNorm < 0.36 ? 1 : rNorm < 0.68 ? 2 : 3;
      const faction: PortFactionId =
        pIdx === 0 ? 'player' : tier === 1 ? 'neutral' : tier === 2 && prng.next() < 0.45 ? 'neutral' : 'enemy';
      const roll = prng.next();
      const portType: PortType =
        pIdx === 0 ? 'trade'
          : pIdx <= 3 ? (earlyTypes[pIdx - 1] ?? 'trade')
            : tier === 3
              ? (roll < 0.4 ? 'defense' : roll < 0.75 ? 'shipyard' : 'trade')
              : (roll < 0.36 ? 'trade' : roll < 0.68 ? 'defense' : 'shipyard');
      const portPack = pIdx === 0 ? playerPack : pickSectorPack(x, y);
      const nameSeq = sectorPortCount.get(portPack.meta.id) ?? 0;
      sectorPortCount.set(portPack.meta.id, nameSeq + 1);
      ports.push({
        id: `port_${pIdx + 1}`,
        name: formatPoolName(portPack.meta.portNamePool, nameSeq, 'Sector Port'),
        x_M: Math.round(x),
        y_M: Math.round(y),
        radius_M: tier === 1 ? 44 : tier === 2 ? 48 : 54,
        faction,
        portType,
        arsenalFaction: portPack.meta.id,
        tier,
        isHomePort: false,
      });
      break;
    }
  }

  // Ensure >= 2 hostile enemy ports even on tiny 0.3× portScale maps.
  let enemyPortCount = ports.filter((p) => p.faction === 'enemy').length;
  if (enemyPortCount < 2) {
    const candidates = ports.slice(2).sort((a, b) => Math.hypot(b.x_M, b.y_M) - Math.hypot(a.x_M, a.y_M));
    for (const c of candidates) {
      if (c.faction === 'enemy') continue;
      ports[ports.indexOf(c)] = { ...c, faction: 'enemy' };
      enemyPortCount += 1;
      if (enemyPortCount >= 2) break;
    }
  }

  // 2. Clustered Archipelago Island Chains with O(1) spatial strait & harbor checks
  const islands: CampaignIslandPlan[] = [];
  const islandGrid = new SpatialCircleGrid<CampaignIslandPlan>();
  const chainCount = config.islandScale <= 0
    ? 0
    : Math.min(260, Math.max(2, Math.round(48 * areaScale * config.islandScale)));

  for (let c = 0; c < chainCount; c += 1) {
    const chainIslands: CampaignIslandPlan[] = [];
    let cx = prng.nextRange(-half + 100, half - 100);
    let cy = prng.nextRange(-half + 100, half - 100);
    let angle = prng.nextRange(0, Math.PI * 2);
    const len = prng.nextInt(2, 5);

    for (let step = 0; step < len; step += 1) {
      const radius_M = Math.max(8, Math.min(68, Math.round(prng.nextRange(12, 34) * config.islandSizeScale)));
      if (
        isClearOfPortsAndBounds(cx, cy, radius_M, ports, half, 58, 65) &&
        islandGrid.isClear(cx, cy, radius_M, 44) &&
        isClearOfLocal(cx, cy, radius_M, chainIslands, 6)
      ) {
        const isl: CampaignIslandPlan = { x_M: Math.round(cx), y_M: Math.round(cy), radius_M };
        islands.push(isl);
        chainIslands.push(isl);
      }
      angle += prng.nextRange(-0.55, 0.55);
      const hop = radius_M * 1.85 + prng.nextRange(12, 34);
      cx += Math.cos(angle) * hop;
      cy += Math.sin(angle) * hop;
    }
    for (let k = 0; k < chainIslands.length; k += 1) {
      const isl = chainIslands[k];
      if (isl !== undefined) islandGrid.insert(isl);
    }
  }

  // 3. Regenerating Resource Shoals distributed across Inner/Mid/Outer waters
  const shoals: CampaignShoalPlan[] = [];
  const tradeStarter = ports[1];
  if (tradeStarter !== undefined) {
    for (let attempt = 0; attempt < 32; attempt += 1) {
      const a = prng.nextRange(0, Math.PI * 2);
      const d = prng.nextRange(155, 275);
      const sx = tradeStarter.x_M + Math.cos(a) * d;
      const sy = tradeStarter.y_M + Math.sin(a) * d;
      if (!isClearOfPortsAndBounds(sx, sy, 14, ports, half, 38, 75)) continue;
      if (!islandGrid.isClear(sx, sy, 14, 18)) continue;
      shoals.push({ id: 'shoal_starter', x_M: Math.round(sx), y_M: Math.round(sy), tier: 1, richness: 1.1 });
      break;
    }
  }
  const shoalCount = Math.min(180, Math.max(4, Math.round(28 * areaScale * config.resourceScale)));
  for (let s = 0; s < shoalCount; s += 1) {
    for (let attempt = 0; attempt < 24; attempt += 1) {
      const sx = prng.nextRange(-half + 80, half - 80);
      const sy = prng.nextRange(-half + 80, half - 80);
      if (!isClearOfPortsAndBounds(sx, sy, 14, ports, half, 34, 75)) continue;
      if (!islandGrid.isClear(sx, sy, 14, 18)) continue;
      const rNorm = Math.hypot(sx, sy) / half;
      const tier: 1 | 2 | 3 = rNorm < 0.36 ? 1 : rNorm < 0.68 ? 2 : 3;
      shoals.push({
        id: `shoal_${s + 1}`,
        x_M: Math.round(sx),
        y_M: Math.round(sy),
        tier,
        richness: tier === 1 ? 1.0 : tier === 2 ? 1.6 : 2.5,
      });
      break;
    }
  }

  // 4. Fleets: Allied Home Escort + Sector Port Garrisons + Roaming Elite "Agents"
  const homePatrolR = homeRadius + 44;
  const fleets: CampaignFleetPlan[] = [{
    id: 'fleet_home_guard', name: `${playerPack.meta.homePortName} Guard`, faction: 'player', arsenalFaction: playerPack.meta.id, isElite: false, tier: 1,
    blueprintIds: [playerPack.portDoctrine.alliedPatrolBlueprintId], x_M: homePatrolR, y_M: 0, headingRad: Math.PI * 0.5,
    patrolWaypoints: [
      { x_M: homePatrolR, y_M: 0 }, { x_M: 0, y_M: homePatrolR },
      { x_M: -homePatrolR, y_M: 0 }, { x_M: 0, y_M: -homePatrolR },
    ],
  }];

  for (let i = 1; i < ports.length; i += 1) {
    const port = ports[i];
    if (port === undefined || port.faction === 'neutral') continue;
    const offsetAngle = prng.nextRange(0, Math.PI * 2);
    const orbitR = port.radius_M + 58;
    const wp: CampaignWaypoint[] = [];
    for (let k = 0; k < 4; k += 1) {
      const a = offsetAngle + k * (Math.PI * 0.5);
      wp.push({ x_M: Math.round(port.x_M + Math.cos(a) * orbitR), y_M: Math.round(port.y_M + Math.sin(a) * orbitR) });
    }
    const start = wp[0] ?? { x_M: port.x_M + orbitR, y_M: port.y_M };
    const pDoc = getFactionPack(port.arsenalFaction).portDoctrine;
    fleets.push({
      id: `garrison_${port.id}`, name: `${port.name} Guard`, faction: port.faction === 'player' ? 'player' : 'enemy',
      arsenalFaction: port.arsenalFaction, isElite: false, tier: port.tier,
      blueprintIds: port.faction === 'player' ? [playerPack.portDoctrine.alliedPatrolBlueprintId] : pickRoster(pDoc.garrisonRosters[port.tier], prng),
      x_M: start.x_M, y_M: start.y_M, headingRad: offsetAngle + Math.PI * 0.5, patrolWaypoints: wp,
    });
  }

  const eliteCount = config.eliteFleetScale <= 0
    ? 0
    : Math.min(24, Math.max(1, Math.round(7 * areaScale * config.eliteFleetScale)));
  for (let e = 0; e < eliteCount; e += 1) {
    const baseAngle = (e / eliteCount) * Math.PI * 2 + prng.nextRange(-0.25, 0.25);
    const waypoints: CampaignWaypoint[] = [];
    for (let w = 0; w < 4; w += 1) {
      let wx = 0;
      let wy = 0;
      for (let t = 0; t < 16; t += 1) {
        const wa = baseAngle + w * 0.85 + prng.nextRange(-0.2 + t * 0.08, 0.2 + t * 0.08);
        const wr = half * prng.nextRange(0.38, 0.85);
        wx = Math.round(Math.cos(wa) * wr);
        wy = Math.round(Math.sin(wa) * wr);
        if (isClearOfPortsAndBounds(wx, wy, 20, ports, half, 32, 85) && islandGrid.isClear(wx, wy, 14, 10)) break;
      }
      waypoints.push({ x_M: wx, y_M: wy });
    }
    const spawnPt = waypoints[0] ?? { x_M: half * 0.6, y_M: 0 };
    const rNorm = Math.hypot(spawnPt.x_M, spawnPt.y_M) / half;
    const tier: 1 | 2 | 3 = rNorm < 0.44 ? 1 : rNorm < 0.68 ? 2 : 3;
    const elitePack = pickSectorPack(spawnPt.x_M, spawnPt.y_M);
    fleets.push({
      id: `elite_agent_${e + 1}`,
      name: formatPoolName(elitePack.meta.eliteNamePool, e, 'Elite Agent'),
      faction: 'enemy', arsenalFaction: elitePack.meta.id, isElite: true, tier,
      blueprintIds: pickRoster(elitePack.portDoctrine.eliteRosters[tier], prng),
      x_M: spawnPt.x_M, y_M: spawnPt.y_M, headingRad: baseAngle + Math.PI * 0.5, patrolWaypoints: waypoints,
    });
  }

  return {
    config, halfWidth_M: half, halfHeight_M: half,
    islands, ports, shoals, fleets, spawnX_M: 0, spawnY_M: 0, spawnRotRad: 0,
  };
}
