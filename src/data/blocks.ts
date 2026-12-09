import type { BlockRotation, BlockShape } from '../schemas/block';
export {
  ALL_BLOCKS,
  COOP_FACTION_PACKS,
  CORE_BLOCKS,
  FACTION_METAS,
  FACTION_PACKS,
  getAvailableFactions,
  getBlockDef,
  getCoopArsenalFactions,
  getCoopRivalFactions,
  getFactionBlueprints,
  getFactionPack,
  getFactionPaletteBlocks,
  getFactionStarterBlueprints,
  getRegistryRevision,
  hasBlockDef,
  isHarvesterBlueprintId,
  PALETTE_GROUPS,
} from './factions/index';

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

export function getSolidFaces(shape: BlockShape, rotation: BlockRotation): CardinalFaces {
  return shape === 'square' ? SQUARE_FACES : WEDGE_FACES[rotation];
}

/**
 * Returns local triangle vertices for a wedge of half-size `halfM` rotated CW by `rotation * 90 deg`.
 * Shared by both Rapier triangle colliders and PixiJS vector rendering.
 */
export function getWedgeVertices(halfM: number, rotation: BlockRotation): readonly [Vec2, Vec2, Vec2] {
  const rotatePoint = (x: number, y: number): Vec2 => {
    switch (rotation) {
      case 0: return { x, y };
      case 1: return { x: -y, y: x };
      case 2: return { x: -x, y: -y };
      case 3: return { x: y, y: -x };
    }
  };
  return [rotatePoint(-halfM, -halfM), rotatePoint(halfM, halfM), rotatePoint(-halfM, halfM)];
}

function edgeCross(ax: number, ay: number, bx: number, by: number, px: number, py: number): number {
  return (px - ax) * (by - ay) - (py - ay) * (bx - ax);
}

/** Checks whether local point (px, py) lies inside or on triangle (v0, v1, v2). */
export function pointInTriangle(px: number, py: number, v0: Vec2, v1: Vec2, v2: Vec2): boolean {
  const d0 = edgeCross(v0.x, v0.y, v1.x, v1.y, px, py);
  const d1 = edgeCross(v1.x, v1.y, v2.x, v2.y, px, py);
  const d2 = edgeCross(v2.x, v2.y, v0.x, v0.y, px, py);
  return !((d0 < 0 || d1 < 0 || d2 < 0) && (d0 > 0 || d1 > 0 || d2 > 0));
}
