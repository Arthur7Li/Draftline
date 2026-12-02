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

const PORT_NAMES: readonly string[] = [
  'Bravo Outpost', 'Kestrel Anchorage', 'Trident Cay', 'Ironclad Cove',
  'Vanguard Reef', 'Corsair Sound', 'Bastion Atoll', 'Sentinel Haven',
  'Meridian Point', 'Polaris Base', 'Sovereign Shoal', 'Valkyrie Pier',
  'Aegis Berth', 'Tempest Dock', 'Redoubt Isle', 'Horizon Quay',
  'Dreadnought Bay', 'Siren Harbor', 'Harpoon Point', 'Atlas Anchorage',
  'Scylla Reach', 'Osprey Strait', 'Citadel Shoal', 'Halcyon Basin',
];

const ELITE_NAMES: readonly string[] = [
  'TF Vanguard Agent', 'Apex Rail Hunter', 'Aegis Hunter-Killer', 'Stealth Raider Alpha',
  'Task Force Nemesis', 'Trident Enforcer', 'Iron Horizon Elite', 'Phantom Strike Grp',
  'Tempest Spearhead', 'Redline Interceptor', 'Blackwater Flotilla', 'Monarch Hunter Grp',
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

function selectGarrisonBlueprints(tier: 1 | 2 | 3, prng: SeededPrng): readonly string[] {
  if (tier === 1) return ['core:gunboat_striker', 'core:gunboat_striker'];
  if (tier === 2) {
    return prng.next() < 0.5 ? ['core:corvette_mk1', 'nato:visby_stealth'] : ['core:frigate_artillery', 'core:gunboat_striker'];
  }
  return prng.next() < 0.5 ? ['nato:zumwalt_rail', 'core:corvette_mk1'] : ['nato:aegis_destroyer', 'nato:visby_stealth'];
}

function selectEliteBlueprints(tier: 1 | 2 | 3, prng: SeededPrng): readonly string[] {
  if (tier === 1) return ['nato:visby_stealth', 'core:gunboat_striker'];
  if (tier === 2) return ['nato:zumwalt_rail', 'nato:visby_stealth'];
  return prng.next() < 0.5
    ? ['nato:aegis_destroyer', 'nato:visby_stealth', 'core:corvette_mk1']
    : ['nato:zumwalt_rail', 'core:frigate_artillery', 'nato:visby_stealth'];
}

function formatPortName(index: number): string {
  const base = PORT_NAMES[index % PORT_NAMES.length] ?? `Sector Port ${index + 1}`;
  const cycle = Math.floor(index / PORT_NAMES.length);
  return cycle === 0 ? base : `${base} ${cycle === 1 ? 'II' : cycle === 2 ? 'III' : cycle + 1}`;
}

/**
 * Pure deterministic procedural Campaign theater generator (3-24 km scale):
 * radial Naval Ports, O(1)-checked archipelago chains, Resource Shoals, and roaming Elite Agents.
 */
export function generateCampaignWorld(rawConfig: Partial<CampaignConfig> = {}): CampaignWorldPlan {
  const config = CampaignConfigSchema.parse(rawConfig);
  const prng = new SeededPrng(config.seed);
  const half = Math.round(config.worldSizeKm * 500);
  const areaScale = Math.pow(config.worldSizeKm / 8, 1.45);

  // 1. Naval Ports (Home Citadel anchored at (0, 0) + Poisson-spaced radial ports)
  const homeRadius = getHomePortLayout('nato').baseRadius_M;
  const ports: CampaignPortPlan[] = [{
    id: 'port_home', name: 'Alpha Home Harbor', x_M: 0, y_M: 0,
    radius_M: homeRadius, faction: 'player', portType: 'home', arsenalFaction: 'nato', tier: 1, isHomePort: true,
  }];

  const earlyTypes: readonly PortType[] = ['shipyard', 'defense', 'trade'];
  const extraPorts = Math.max(3, Math.min(48, Math.round(11 * areaScale * config.portScale)));
  const portMargin = Math.min(260, Math.round(half * 0.1));
  const baseMinSpacing = Math.max(340, Math.min(720, half * 0.2));
  for (let pIdx = 0; pIdx < extraPorts; pIdx += 1) {
    let minSpacing = baseMinSpacing;
    for (let attempt = 0; attempt < 90; attempt += 1) {
      if (attempt === 45) minSpacing = baseMinSpacing * 0.72;
      const x = prng.nextRange(-half + portMargin, half - portMargin);
      const y = prng.nextRange(-half + portMargin, half - portMargin);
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
      ports.push({
        id: `port_${pIdx + 1}`,
        name: formatPortName(pIdx),
        x_M: Math.round(x),
        y_M: Math.round(y),
        radius_M: tier === 1 ? 44 : tier === 2 ? 48 : 54,
        faction,
        portType,
        arsenalFaction: 'nato',
        tier,
        isHomePort: false,
      });
      break;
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

  // 4. Fleets: Allied Home Escort + Port Garrisons + Roaming Elite "Agents"
  const homePatrolR = homeRadius + 44;
  const fleets: CampaignFleetPlan[] = [{
    id: 'fleet_home_guard', name: 'Alpha Harbor Patrol', faction: 'player', isElite: false, tier: 1,
    blueprintIds: ['core:gunboat_striker'], x_M: homePatrolR, y_M: 0, headingRad: Math.PI * 0.5,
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
    fleets.push({
      id: `garrison_${port.id}`, name: `${port.name} Guard`, faction: port.faction === 'player' ? 'player' : 'enemy',
      isElite: false, tier: port.tier,
      blueprintIds: port.faction === 'player' ? ['core:gunboat_striker'] : selectGarrisonBlueprints(port.tier, prng),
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
      const wa = baseAngle + w * 0.85 + prng.nextRange(-0.2, 0.2);
      const wr = half * prng.nextRange(0.38, 0.85);
      waypoints.push({ x_M: Math.round(Math.cos(wa) * wr), y_M: Math.round(Math.sin(wa) * wr) });
    }
    const spawnPt = waypoints[0] ?? { x_M: half * 0.6, y_M: 0 };
    const rNorm = Math.hypot(spawnPt.x_M, spawnPt.y_M) / half;
    const tier: 1 | 2 | 3 = rNorm < 0.44 ? 1 : rNorm < 0.68 ? 2 : 3;
    fleets.push({
      id: `elite_agent_${e + 1}`,
      name: ELITE_NAMES[e % ELITE_NAMES.length] ?? `Elite Agent ${e + 1}`,
      faction: 'enemy', isElite: true, tier,
      blueprintIds: selectEliteBlueprints(tier, prng),
      x_M: spawnPt.x_M, y_M: spawnPt.y_M, headingRad: baseAngle + Math.PI * 0.5, patrolWaypoints: waypoints,
    });
  }

  return {
    config, halfWidth_M: half, halfHeight_M: half,
    islands, ports, shoals, fleets, spawnX_M: 0, spawnY_M: 0, spawnRotRad: 0,
  };
}
