import {
  CampaignConfigSchema,
  DENSITY_MULTIPLIER,
  WORLD_SIZE_SPECS,
  type CampaignConfig,
  type CampaignFleetPlan,
  type CampaignIslandPlan,
  type CampaignPortPlan,
  type CampaignWaypoint,
  type CampaignWorldPlan,
  type PortFactionId,
} from '../schemas/campaign';
import { SeededPrng } from './prng';

const PORT_NAMES: readonly string[] = [
  'Bravo Outpost',
  'Kestrel Anchorage',
  'Trident Cay',
  'Ironclad Cove',
  'Vanguard Reef',
  'Corsair Sound',
  'Bastion Atoll',
  'Sentinel Haven',
  'Meridian Point',
  'Polaris Base',
  'Sovereign Shoal',
  'Valkyrie Pier',
  'Aegis Berth',
  'Tempest Dock',
  'Redoubt Isle',
  'Horizon Quay',
  'Dreadnought Bay',
  'Siren Harbor',
];

const ELITE_NAMES: readonly string[] = [
  'TF Vanguard Agent',
  'Apex Rail Hunter',
  'Aegis Hunter-Killer',
  'Stealth Raider Alpha',
  'Task Force Nemesis',
  'Trident Enforcer',
  'Iron Horizon Elite',
  'Phantom Strike Grp',
  'Tempest Spearhead',
  'Redline Interceptor',
  'Blackwater Flotilla',
  'Monarch Hunter Grp',
];

function isClearOfPortsAndBounds(
  x: number,
  y: number,
  radius: number,
  ports: readonly CampaignPortPlan[],
  halfExtent: number,
  portMargin: number,
  wallMargin: number,
): boolean {
  if (Math.abs(x) > halfExtent - radius - wallMargin || Math.abs(y) > halfExtent - radius - wallMargin) {
    return false;
  }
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

function isClearOfIslands(
  x: number,
  y: number,
  radius: number,
  islands: readonly CampaignIslandPlan[],
  gapM: number,
  stopIndex = islands.length,
): boolean {
  for (let i = 0; i < stopIndex; i += 1) {
    const isl = islands[i];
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
    return prng.next() < 0.5
      ? ['core:corvette_mk1', 'nato:visby_stealth']
      : ['core:frigate_artillery', 'core:gunboat_striker'];
  }
  return prng.next() < 0.5
    ? ['nato:zumwalt_rail', 'core:corvette_mk1']
    : ['nato:aegis_destroyer', 'nato:visby_stealth'];
}

function selectEliteBlueprints(tier: 1 | 2 | 3, prng: SeededPrng): readonly string[] {
  if (tier === 1) return ['nato:visby_stealth', 'core:gunboat_striker'];
  if (tier === 2) return ['nato:zumwalt_rail', 'nato:visby_stealth'];
  return prng.next() < 0.5
    ? ['nato:aegis_destroyer', 'nato:visby_stealth', 'core:corvette_mk1']
    : ['nato:zumwalt_rail', 'core:frigate_artillery', 'nato:visby_stealth'];
}

/**
 * Pure deterministic procedural Campaign theater generator (ports, archipelago chains,
 * home guard, port garrisons, and roaming Elite "Agent" patrol loops).
 */
export function generateCampaignWorld(rawConfig: Partial<CampaignConfig> = {}): CampaignWorldPlan {
  const config = CampaignConfigSchema.parse(rawConfig);
  const prng = new SeededPrng(config.seed);
  const spec = WORLD_SIZE_SPECS[config.worldSize];
  const half = spec.halfExtent_M;

  // 1. Naval Ports (Home Harbor anchored at center (0, 0) + radial outer ports)
  const ports: CampaignPortPlan[] = [
    {
      id: 'port_home',
      name: 'Alpha Home Harbor',
      x_M: 0,
      y_M: 0,
      radius_M: 52,
      faction: 'player',
      tier: 1,
      isHomePort: true,
    },
  ];

  const extraPorts = Math.max(3, Math.round((spec.basePorts - 1) * DENSITY_MULTIPLIER[config.portDensity]));
  const portMargin = Math.min(200, Math.round(half * 0.14));
  for (let pIdx = 0; pIdx < extraPorts; pIdx += 1) {
    let minSpacing = 320;
    for (let attempt = 0; attempt < 90; attempt += 1) {
      if (attempt === 45) minSpacing = 240;
      const x = prng.nextRange(-half + portMargin, half - portMargin);
      const y = prng.nextRange(-half + portMargin, half - portMargin);
      let ok = true;
      for (let j = 0; j < ports.length; j += 1) {
        const other = ports[j];
        if (other === undefined) continue;
        const dx = x - other.x_M;
        const dy = y - other.y_M;
        if (dx * dx + dy * dy < minSpacing * minSpacing) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;

      const rNorm = Math.hypot(x, y) / half;
      const tier: 1 | 2 | 3 = rNorm < 0.42 ? 1 : rNorm < 0.72 ? 2 : 3;
      const faction: PortFactionId =
        pIdx === 0 ? 'player' : tier === 1 ? 'neutral' : tier === 2 && prng.next() < 0.45 ? 'neutral' : 'enemy';
      const name = PORT_NAMES[pIdx % PORT_NAMES.length] ?? `Sector Port ${pIdx + 1}`;
      ports.push({
        id: `port_${pIdx + 1}`,
        name,
        x_M: Math.round(x),
        y_M: Math.round(y),
        radius_M: tier === 1 ? 44 : tier === 2 ? 48 : 54,
        faction,
        tier,
        isHomePort: false,
      });
      break;
    }
  }

  // 2. Clustered Archipelago Island Chains with guaranteed shipping channels & port basins
  const islands: CampaignIslandPlan[] = [];
  const chainCount = Math.max(6, Math.round(spec.baseIslandChains * DENSITY_MULTIPLIER[config.islandDensity]));
  for (let c = 0; c < chainCount; c += 1) {
    const chainStart = islands.length;
    const originX = prng.nextRange(-half + 100, half - 100);
    const originY = prng.nextRange(-half + 100, half - 100);
    let angle = prng.nextRange(0, Math.PI * 2);
    const len = prng.nextInt(2, 5);
    let cx = originX;
    let cy = originY;

    for (let step = 0; step < len; step += 1) {
      const radius_M = Math.round(prng.nextRange(10, 32));
      if (
        isClearOfPortsAndBounds(cx, cy, radius_M, ports, half, 56, 65) &&
        isClearOfIslands(cx, cy, radius_M, islands, 44, chainStart) &&
        isClearOfIslands(cx, cy, radius_M, islands.slice(chainStart), 6)
      ) {
        islands.push({ x_M: Math.round(cx), y_M: Math.round(cy), radius_M });
      }
      angle += prng.nextRange(-0.55, 0.55);
      const hop = radius_M * 1.8 + prng.nextRange(12, 34);
      cx += Math.cos(angle) * hop;
      cy += Math.sin(angle) * hop;
    }
  }

  // 3. Fleets: Allied Home Escort + Port Garrisons + Roaming Elite "Agents"
  const fleets: CampaignFleetPlan[] = [
    {
      id: 'fleet_home_guard',
      name: 'Alpha Harbor Patrol',
      faction: 'player',
      isElite: false,
      tier: 1,
      blueprintIds: ['core:gunboat_striker'],
      x_M: 92,
      y_M: 0,
      headingRad: Math.PI * 0.5,
      patrolWaypoints: [
        { x_M: 92, y_M: 0 },
        { x_M: 0, y_M: 92 },
        { x_M: -92, y_M: 0 },
        { x_M: 0, y_M: -92 },
      ],
    },
  ];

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
      id: `garrison_${port.id}`,
      name: `${port.name} Guard`,
      faction: port.faction === 'player' ? 'player' : 'enemy',
      isElite: false,
      tier: port.tier,
      blueprintIds: port.faction === 'player' ? ['core:gunboat_striker'] : selectGarrisonBlueprints(port.tier, prng),
      x_M: start.x_M,
      y_M: start.y_M,
      headingRad: offsetAngle + Math.PI * 0.5,
      patrolWaypoints: wp,
    });
  }

  const eliteCount = Math.max(1, Math.round(spec.baseEliteFleets * DENSITY_MULTIPLIER[config.eliteFleetDensity]));
  for (let e = 0; e < eliteCount; e += 1) {
    const baseAngle = (e / eliteCount) * Math.PI * 2 + prng.nextRange(-0.25, 0.25);
    const waypoints: CampaignWaypoint[] = [];
    for (let w = 0; w < 4; w += 1) {
      const wa = baseAngle + w * 0.85 + prng.nextRange(-0.2, 0.2);
      const wr = half * prng.nextRange(0.42, 0.82);
      waypoints.push({ x_M: Math.round(Math.cos(wa) * wr), y_M: Math.round(Math.sin(wa) * wr) });
    }
    const spawnPt = waypoints[0] ?? { x_M: half * 0.6, y_M: 0 };
    const rNorm = Math.hypot(spawnPt.x_M, spawnPt.y_M) / half;
    const tier: 1 | 2 | 3 = rNorm < 0.5 ? 1 : rNorm < 0.68 ? 2 : 3;
    fleets.push({
      id: `elite_agent_${e + 1}`,
      name: ELITE_NAMES[e % ELITE_NAMES.length] ?? `Elite Agent ${e + 1}`,
      faction: 'enemy',
      isElite: true,
      tier,
      blueprintIds: selectEliteBlueprints(tier, prng),
      x_M: spawnPt.x_M,
      y_M: spawnPt.y_M,
      headingRad: baseAngle + Math.PI * 0.5,
      patrolWaypoints: waypoints,
    });
  }

  return {
    config,
    halfWidth_M: half,
    halfHeight_M: half,
    islands,
    ports,
    fleets,
    spawnX_M: 0,
    spawnY_M: 0,
    spawnRotRad: 0,
  };
}
