import { BlockDefSchema, type BlockDef, type BlockRotation, type BlockShape } from '../schemas/block';

export const DIR_EAST = 0;
export const DIR_SOUTH = 1;
export const DIR_WEST = 2;
export const DIR_NORTH = 3;

export const DIR_DX: readonly [number, number, number, number] = [1, 0, -1, 0];
export const DIR_DY: readonly [number, number, number, number] = [0, 1, 0, -1];
export const OPPOSITE_DIR: readonly [number, number, number, number] = [2, 3, 0, 1];

/** Cardinal solid edges ordered [east, south, west, north]. */
export type CardinalFaces = readonly [boolean, boolean, boolean, boolean];

export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

const SQUARE_FACES: CardinalFaces = [true, true, true, true];

const WEDGE_FACES: readonly [CardinalFaces, CardinalFaces, CardinalFaces, CardinalFaces] = [
  [false, true, true, false], // rot 0: West + South solid (Port-Bow taper)
  [false, false, true, true], // rot 1: West + North solid (Starboard-Bow taper)
  [true, false, false, true], // rot 2: East + North solid (Starboard-Stern taper)
  [true, true, false, false], // rot 3: East + South solid (Port-Stern taper)
];

const RAW_BLOCK_DEFS: readonly BlockDef[] = [
  BlockDefSchema.parse({
    id: 'core:command',
    name: 'Command Core',
    category: 'core',
    shape: 'square',
    massT: 6.0,
    maxHp: 250,
    thrustKN: 0,
    fillColor: 0x0f2942,
    strokeColor: 0x38bdf8,
  }),
  BlockDefSchema.parse({
    id: 'core:hull',
    name: 'Standard Hull',
    category: 'hull',
    shape: 'square',
    massT: 4.0,
    maxHp: 100,
    thrustKN: 0,
    fillColor: 0x1e3a5f,
    strokeColor: 0x64748b,
  }),
  BlockDefSchema.parse({
    id: 'core:hull_wedge',
    name: 'Hull Wedge',
    category: 'hull',
    shape: 'wedge',
    massT: 2.0,
    maxHp: 75,
    thrustKN: 0,
    fillColor: 0x1e3a5f,
    strokeColor: 0x64748b,
  }),
  BlockDefSchema.parse({
    id: 'core:armor',
    name: 'Heavy Armor',
    category: 'armor',
    shape: 'square',
    massT: 8.0,
    maxHp: 240,
    thrustKN: 0,
    fillColor: 0x334155,
    strokeColor: 0x94a3b8,
  }),
  BlockDefSchema.parse({
    id: 'core:thruster',
    name: 'Waterjet Thruster',
    category: 'thruster',
    shape: 'square',
    massT: 5.0,
    maxHp: 90,
    thrustKN: 280.0,
    fillColor: 0x172554,
    strokeColor: 0x22d3ee,
  }),
  BlockDefSchema.parse({
    id: 'core:turret_autocannon',
    name: 'Rapid Autocannon',
    category: 'turret',
    shape: 'square',
    massT: 5.5,
    maxHp: 120,
    thrustKN: 0,
    fillColor: 0x16304d,
    strokeColor: 0x38bdf8,
    weapon: {
      cooldownS: 0.16,
      turnRateRadS: 4.2,
      muzzleSpeed_MS: 95,
      lifetimeS: 1.5,
      damage: 28,
      splashRadius_M: 0,
      impulseKNS: 12,
      spreadRad: 0.03,
      barrelLength_M: 1.35,
      color: 0x38bdf8,
    },
  }),
  BlockDefSchema.parse({
    id: 'core:turret_cannon',
    name: '127mm Deck Cannon',
    category: 'turret',
    shape: 'square',
    massT: 9.0,
    maxHp: 180,
    thrustKN: 0,
    fillColor: 0x2c2438,
    strokeColor: 0xf97316,
    weapon: {
      cooldownS: 1.1,
      turnRateRadS: 1.8,
      muzzleSpeed_MS: 68,
      lifetimeS: 2.2,
      damage: 95,
      splashRadius_M: 3.2,
      impulseKNS: 85,
      spreadRad: 0.012,
      barrelLength_M: 1.75,
      color: 0xf97316,
    },
  }),
];

export const CORE_BLOCKS: Readonly<Record<string, BlockDef>> = Object.fromEntries(
  RAW_BLOCK_DEFS.map((def) => [def.id, def]),
);

export function getBlockDef(blockId: string): BlockDef {
  const def = CORE_BLOCKS[blockId];
  if (def === undefined) {
    throw new Error(`Unknown block definition "${blockId}"`);
  }
  return def;
}

export function getSolidFaces(shape: BlockShape, rotation: BlockRotation): CardinalFaces {
  if (shape === 'square') {
    return SQUARE_FACES;
  }
  return WEDGE_FACES[rotation];
}

/**
 * Returns local triangle vertices for a wedge of half-size `halfM` rotated CW by `rotation * 90 deg`.
 * Shared by both Rapier triangle colliders and PixiJS vector rendering.
 */
export function getWedgeVertices(
  halfM: number,
  rotation: BlockRotation,
): readonly [Vec2, Vec2, Vec2] {
  const rotatePoint = (x: number, y: number): Vec2 => {
    switch (rotation) {
      case 0:
        return { x, y };
      case 1:
        return { x: -y, y: x };
      case 2:
        return { x: -x, y: -y };
      case 3:
        return { x: y, y: -x };
    }
  };
  return [
    rotatePoint(-halfM, -halfM),
    rotatePoint(halfM, halfM),
    rotatePoint(-halfM, halfM),
  ];
}

function edgeCross(ax: number, ay: number, bx: number, by: number, px: number, py: number): number {
  return (px - ax) * (by - ay) - (py - ay) * (bx - ax);
}

/** Checks whether local point (px, py) lies inside or on triangle (v0, v1, v2). */
export function pointInTriangle(
  px: number,
  py: number,
  v0: Vec2,
  v1: Vec2,
  v2: Vec2,
): boolean {
  const d0 = edgeCross(v0.x, v0.y, v1.x, v1.y, px, py);
  const d1 = edgeCross(v1.x, v1.y, v2.x, v2.y, px, py);
  const d2 = edgeCross(v2.x, v2.y, v0.x, v0.y, px, py);
  const hasNeg = d0 < 0 || d1 < 0 || d2 < 0;
  const hasPos = d0 > 0 || d1 > 0 || d2 > 0;
  return !(hasNeg && hasPos);
}
