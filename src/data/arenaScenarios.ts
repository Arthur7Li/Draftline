export type ArenaScenarioId =
  | 'patrol_skirmish'
  | 'capital_clash'
  | 'vls_saturation'
  | 'littoral_ambush'
  | 'clean_range';

export interface ArenaScenarioShipSpec {
  readonly blueprintId: string;
  readonly x_M: number;
  readonly y_M: number;
  readonly rotationRad: number;
  readonly orbitSign: 1 | -1;
}

export interface ArenaScenarioObstacleSpec {
  readonly x_M: number;
  readonly y_M: number;
  readonly radius_M: number;
}

export interface ArenaScenarioSpec {
  readonly id: ArenaScenarioId;
  readonly name: string;
  readonly summary: string;
  readonly flagshipBlueprintId: string;
  readonly obstacles: readonly ArenaScenarioObstacleSpec[];
  readonly allies: readonly ArenaScenarioShipSpec[];
  readonly enemies: readonly ArenaScenarioShipSpec[];
}

export const DEFAULT_ARENA_SCENARIO_ID: ArenaScenarioId = 'patrol_skirmish';

const PATROL_SKIRMISH_SCENARIO: ArenaScenarioSpec = {
  id: 'patrol_skirmish',
  name: '4v4 Fleet Patrol',
  summary: 'Balanced 4v4 corvettes, gunboats, and frigates across channel rocks.',
  flagshipBlueprintId: 'core:corvette_mk1',
  obstacles: [
    { x_M: 0, y_M: -34, radius_M: 6.5 },
    { x_M: 8, y_M: 38, radius_M: 7.0 },
    { x_M: 72, y_M: -6, radius_M: 6.0 },
  ],
  allies: [
    { blueprintId: 'core:gunboat_striker', x_M: -32, y_M: -26, rotationRad: 0, orbitSign: 1 },
    { blueprintId: 'core:gunboat_striker', x_M: -32, y_M: 26, rotationRad: 0, orbitSign: -1 },
    { blueprintId: 'core:frigate_artillery', x_M: -62, y_M: 12, rotationRad: 0, orbitSign: 1 },
  ],
  enemies: [
    { blueprintId: 'core:corvette_mk1', x_M: 56, y_M: -8, rotationRad: Math.PI, orbitSign: 1 },
    { blueprintId: 'core:gunboat_striker', x_M: 46, y_M: -32, rotationRad: Math.PI, orbitSign: -1 },
    { blueprintId: 'core:gunboat_striker', x_M: 46, y_M: 28, rotationRad: Math.PI, orbitSign: 1 },
    { blueprintId: 'core:frigate_artillery', x_M: 76, y_M: 18, rotationRad: Math.PI, orbitSign: -1 },
  ],
};

export const ARENA_SCENARIOS: readonly ArenaScenarioSpec[] = [
  PATROL_SKIRMISH_SCENARIO,
  {
    id: 'capital_clash',
    name: 'Capital Cruiser Clash',
    summary: 'Ticonderoga + Zumwalt vs Kirov + Type 055 heavy fleet gunnery duel.',
    flagshipBlueprintId: 'nato:ticonderoga_cruiser',
    obstacles: [
      { x_M: -4, y_M: -44, radius_M: 8.0 },
      { x_M: 6, y_M: 42, radius_M: 8.5 },
    ],
    allies: [
      { blueprintId: 'nato:zumwalt_rail', x_M: -66, y_M: 28, rotationRad: 0, orbitSign: -1 },
      { blueprintId: 'nato:visby_stealth', x_M: -46, y_M: -34, rotationRad: 0, orbitSign: 1 },
    ],
    enemies: [
      { blueprintId: 'soviet:kirov_battlecruiser', x_M: 74, y_M: -10, rotationRad: Math.PI, orbitSign: 1 },
      { blueprintId: 'pacific:type055_cruiser', x_M: 68, y_M: 30, rotationRad: Math.PI, orbitSign: -1 },
      { blueprintId: 'soviet:grisha_patrol', x_M: 48, y_M: -34, rotationRad: Math.PI, orbitSign: 1 },
    ],
  },
  {
    id: 'vls_saturation',
    name: 'VLS & SAM Saturation',
    summary: 'Aegis + Sejong air-defense screen against supersonic missile salvos.',
    flagshipBlueprintId: 'nato:aegis_destroyer',
    obstacles: [
      { x_M: -12, y_M: -20, radius_M: 9.0 },
      { x_M: 14, y_M: 22, radius_M: 9.5 },
      { x_M: 4, y_M: -68, radius_M: 7.5 },
    ],
    allies: [
      { blueprintId: 'pacific:sejong_aegis', x_M: -64, y_M: 28, rotationRad: 0, orbitSign: -1 },
      { blueprintId: 'nato:visby_stealth', x_M: -44, y_M: -32, rotationRad: 0, orbitSign: 1 },
    ],
    enemies: [
      { blueprintId: 'soviet:slava_cruiser', x_M: 76, y_M: -12, rotationRad: Math.PI, orbitSign: 1 },
      { blueprintId: 'soviet:sovremenny_dd', x_M: 66, y_M: 28, rotationRad: Math.PI, orbitSign: -1 },
      { blueprintId: 'pacific:type022_catamaran', x_M: 46, y_M: -38, rotationRad: Math.PI, orbitSign: 1 },
      { blueprintId: 'pacific:type022_catamaran', x_M: 52, y_M: 44, rotationRad: Math.PI, orbitSign: -1 },
    ],
  },
  {
    id: 'littoral_ambush',
    name: 'Littoral Torpedo Brawl',
    summary: 'Close-quarters hydrofoils and fast attack craft in dense archipelago rocks.',
    flagshipBlueprintId: 'nato:visby_stealth',
    obstacles: [
      { x_M: -18, y_M: -28, radius_M: 7.5 },
      { x_M: 20, y_M: -24, radius_M: 8.0 },
      { x_M: 0, y_M: 4, radius_M: 6.5 },
      { x_M: -22, y_M: 34, radius_M: 7.5 },
      { x_M: 24, y_M: 36, radius_M: 8.0 },
    ],
    allies: [
      { blueprintId: 'pacific:hayabusa_skiff', x_M: -44, y_M: -26, rotationRad: 0, orbitSign: 1 },
      { blueprintId: 'pacific:type056_corvette', x_M: -56, y_M: 22, rotationRad: 0, orbitSign: -1 },
      { blueprintId: 'core:gunboat_striker', x_M: -38, y_M: 40, rotationRad: 0, orbitSign: 1 },
    ],
    enemies: [
      { blueprintId: 'soviet:tarantul_corvette', x_M: 52, y_M: -18, rotationRad: Math.PI, orbitSign: 1 },
      { blueprintId: 'soviet:grisha_patrol', x_M: 64, y_M: 18, rotationRad: Math.PI, orbitSign: -1 },
      { blueprintId: 'soviet:osa_gunboat', x_M: 44, y_M: 42, rotationRad: Math.PI, orbitSign: 1 },
      { blueprintId: 'pacific:type022_catamaran', x_M: 48, y_M: -44, rotationRad: Math.PI, orbitSign: -1 },
    ],
  },
  {
    id: 'clean_range',
    name: 'Clear Sea Trials',
    summary: 'Open obstacle-free basin with solo flagship for Drydock & helm tuning.',
    flagshipBlueprintId: 'core:corvette_mk1',
    obstacles: [],
    allies: [],
    enemies: [],
  },
];

export function getArenaScenarioSpec(id: ArenaScenarioId): ArenaScenarioSpec {
  return ARENA_SCENARIOS.find((s) => s.id === id) ?? PATROL_SKIRMISH_SCENARIO;
}
