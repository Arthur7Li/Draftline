import { getArenaScenarioSpec, type ArenaScenarioId } from '../data/arenaScenarios';
import { getAvailableFactions, getFactionPack } from '../data/blocks';
import {
  BUILTIN_BLUEPRINTS,
  CORVETTE_MK1_BLUEPRINT,
  FRIGATE_ARTILLERY_BLUEPRINT,
  GUNBOAT_STRIKER_BLUEPRINT,
} from '../data/blueprints';
import type { ShipBlueprint } from '../schemas/blueprint';
import type { ArsenalFactionId } from '../schemas/faction';
import { lookupBlueprintById } from './campaignBubble';
import { ARENA_HALF_HEIGHT_M, ARENA_HALF_WIDTH_M } from './constants';
import type { SeededPrng } from './prng';
import type { FactionId } from './shipTypes';

export interface SandboxHost {
  spawnShip(
    blueprint: ShipBlueprint,
    x_M?: number,
    y_M?: number,
    rotationRad?: number,
    faction?: FactionId,
    aiControlled?: boolean,
    orbitSign?: 1 | -1,
  ): { readonly id: number };
  spawnObstacle(x_M: number, y_M: number, radius_M: number): unknown;
  setArenaBounds(halfWidth_M: number, halfHeight_M: number, wallThickness_M?: number): unknown;
  removeEnemyShips(): void;
}

const WAVE_BLUEPRINTS: readonly ShipBlueprint[] = [
  GUNBOAT_STRIKER_BLUEPRINT,
  CORVETTE_MK1_BLUEPRINT,
  GUNBOAT_STRIKER_BLUEPRINT,
  FRIGATE_ARTILLERY_BLUEPRINT,
];

export function spawnEnemySkirmishFlank(host: SandboxHost): void {
  host.spawnShip(CORVETTE_MK1_BLUEPRINT, 56, -8, Math.PI, 'enemy', true, 1);
  host.spawnShip(GUNBOAT_STRIKER_BLUEPRINT, 46, -32, Math.PI, 'enemy', true, -1);
  host.spawnShip(GUNBOAT_STRIKER_BLUEPRINT, 46, 28, Math.PI, 'enemy', true, 1);
  host.spawnShip(FRIGATE_ARTILLERY_BLUEPRINT, 76, 18, Math.PI, 'enemy', true, -1);
}

export function respawnSandboxTargets(host: SandboxHost): void {
  host.removeEnemyShips();
  spawnEnemySkirmishFlank(host);
}

function pickWaveBlueprint(faction: ArsenalFactionId | 'mixed', index: number, prng: SeededPrng): ShipBlueprint {
  const packs = getAvailableFactions();
  const pack = faction === 'mixed'
    ? (packs[(index + (packs.length > 1 ? prng.nextInt(0, packs.length) : 0)) % Math.max(1, packs.length)] ?? packs[0])
    : getFactionPack(faction);
  if (pack === undefined || pack.arenaWaveIds.length === 0) {
    return WAVE_BLUEPRINTS[index % WAVE_BLUEPRINTS.length] ?? GUNBOAT_STRIKER_BLUEPRINT;
  }
  const pool = pack.arenaWaveIds;
  const chosenId = pool[Math.min(pool.length - 1, Math.floor((index % pool.length) * 0.7 + prng.next() * pool.length * 0.45))];
  return BUILTIN_BLUEPRINTS.find((b) => b.id === chosenId) ?? GUNBOAT_STRIKER_BLUEPRINT;
}

export function spawnSkirmishWave(
  host: SandboxHost,
  prng: SeededPrng,
  perSideCount = 4,
  enemyFaction: ArsenalFactionId | 'mixed' = 'mixed',
  allyFaction: ArsenalFactionId | 'mixed' = 'mixed',
): void {
  const count = Math.max(1, Math.min(24, Math.floor(perSideCount)));
  for (let i = 0; i < count; i += 1) {
    const orbitSign: 1 | -1 = i % 2 === 0 ? 1 : -1;

    const allyBp = pickWaveBlueprint(allyFaction, i, prng);
    const allyX = prng.nextRange(-125, -80);
    const allyY = prng.nextRange(-75, 75);
    host.spawnShip(allyBp, allyX, allyY, prng.nextRange(-0.25, 0.25), 'player', true, orbitSign);

    const enemyBp = pickWaveBlueprint(enemyFaction, i, prng);
    const enemyX = prng.nextRange(80, 125);
    const enemyY = prng.nextRange(-75, 75);
    host.spawnShip(
      enemyBp,
      enemyX,
      enemyY,
      Math.PI + prng.nextRange(-0.25, 0.25),
      'enemy',
      true,
      orbitSign === 1 ? -1 : 1,
    );
  }
}

export function populateSandboxArena(
  host: SandboxHost,
  scenarioId: ArenaScenarioId = 'patrol_skirmish',
  customFlagshipBp?: ShipBlueprint | null,
): number {
  host.setArenaBounds(ARENA_HALF_WIDTH_M, ARENA_HALF_HEIGHT_M);
  if (scenarioId === 'patrol_skirmish') {
    host.spawnObstacle(0, -34, 6.5);
    host.spawnObstacle(8, 38, 7.0);
    host.spawnObstacle(72, -6, 6.0);

    // Allied 4-ship West flank (Player Corvette on Manual helm + 3 AI wingmen)
    const flagship = host.spawnShip(lookupBlueprintById(CORVETTE_MK1_BLUEPRINT.id), -42, 0, 0, 'player', false, 1);
    host.spawnShip(lookupBlueprintById(GUNBOAT_STRIKER_BLUEPRINT.id), -32, -26, 0, 'player', true, 1);
    host.spawnShip(lookupBlueprintById(GUNBOAT_STRIKER_BLUEPRINT.id), -32, 26, 0, 'player', true, -1);
    host.spawnShip(lookupBlueprintById(FRIGATE_ARTILLERY_BLUEPRINT.id), -62, 12, 0, 'player', true, 1);

    spawnEnemySkirmishFlank(host);
    return flagship.id;
  }

  const spec = getArenaScenarioSpec(scenarioId);
  for (let i = 0; i < spec.obstacles.length; i += 1) {
    const obs = spec.obstacles[i];
    if (obs !== undefined) host.spawnObstacle(obs.x_M, obs.y_M, obs.radius_M);
  }
  const flagshipBp = scenarioId === 'clean_range' && customFlagshipBp !== undefined && customFlagshipBp !== null
    ? customFlagshipBp
    : lookupBlueprintById(spec.flagshipBlueprintId);
  const flagshipX = scenarioId === 'clean_range' ? -40 : -62;
  const flagship = host.spawnShip(flagshipBp, flagshipX, 0, 0, 'player', false, 1);
  for (let i = 0; i < spec.allies.length; i += 1) {
    const a = spec.allies[i];
    if (a !== undefined) host.spawnShip(lookupBlueprintById(a.blueprintId), a.x_M, a.y_M, a.rotationRad, 'player', true, a.orbitSign);
  }
  for (let i = 0; i < spec.enemies.length; i += 1) {
    const e = spec.enemies[i];
    if (e !== undefined) host.spawnShip(lookupBlueprintById(e.blueprintId), e.x_M, e.y_M, e.rotationRad, 'enemy', true, e.orbitSign);
  }
  return flagship.id;
}
