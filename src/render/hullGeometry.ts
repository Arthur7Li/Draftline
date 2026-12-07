import {
  DIR_DX,
  DIR_DY,
  DIR_EAST,
  DIR_NORTH,
  DIR_SOUTH,
  DIR_WEST,
  getSolidFaces,
  getWedgeVertices,
  OPPOSITE_DIR,
} from '../data/blocks';
import type { BlockCategory, BlockRotation, BlockShape } from '../schemas/block';
import type { CamoPattern } from '../schemas/visualTheme';
import { CELL_SIZE_M } from '../sim/constants';

export interface HullCell {
  readonly gx: number;
  readonly gy: number;
  readonly shape: BlockShape;
  readonly rotation: BlockRotation;
  readonly category: BlockCategory;
  readonly alive: boolean;
}

export interface HullEdge {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  readonly nx: number;
  readonly ny: number;
}

const ISQRT2 = Math.SQRT1_2;

const HYPOTENUSE_NORMALS: readonly [readonly [number, number], readonly [number, number], readonly [number, number], readonly [number, number]] = [
  [ISQRT2, -ISQRT2],  // rot 0: NE
  [ISQRT2, ISQRT2],   // rot 1: SE
  [-ISQRT2, ISQRT2],  // rot 2: SW
  [-ISQRT2, -ISQRT2], // rot 3: NW
];

function packCoord(gx: number, gy: number): number {
  return (gx + 512) * 2048 + (gy + 512);
}

function buildAliveCellMap(cells: readonly HullCell[], map: Map<number, HullCell>): void {
  map.clear();
  for (let i = 0; i < cells.length; i += 1) {
    const c = cells[i];
    if (c !== undefined && c.alive) map.set(packCoord(c.gx, c.gy), c);
  }
}

function makeCardinalEdge(cx: number, cy: number, half: number, dir: number): HullEdge {
  switch (dir) {
    case DIR_EAST: return { x0: cx + half, y0: cy - half, x1: cx + half, y1: cy + half, nx: 1, ny: 0 };
    case DIR_SOUTH: return { x0: cx + half, y0: cy + half, x1: cx - half, y1: cy + half, nx: 0, ny: 1 };
    case DIR_WEST: return { x0: cx - half, y0: cy + half, x1: cx - half, y1: cy - half, nx: -1, ny: 0 };
    case DIR_NORTH:
    default: return { x0: cx - half, y0: cy - half, x1: cx + half, y1: cy - half, nx: 0, ny: -1 };
  }
}

const sharedCellMap = new Map<number, HullCell>();

/**
 * Extracts all exposed outer hull edges (cardinal faces lacking a solid neighbor face,
 * plus every wedge hypotenuse) in local meter coordinates.
 */
export function computeExposedEdges(cells: readonly HullCell[], out: HullEdge[]): HullEdge[] {
  out.length = 0;
  buildAliveCellMap(cells, sharedCellMap);
  const half = CELL_SIZE_M * 0.5;

  for (let i = 0; i < cells.length; i += 1) {
    const cell = cells[i];
    if (cell === undefined || !cell.alive) continue;
    const cx = cell.gx * CELL_SIZE_M;
    const cy = cell.gy * CELL_SIZE_M;
    const faces = getSolidFaces(cell.shape, cell.rotation);

    for (let dir = 0; dir < 4; dir += 1) {
      if (!faces[dir]) continue;
      const dx = DIR_DX[dir] ?? 0;
      const dy = DIR_DY[dir] ?? 0;
      const opp = OPPOSITE_DIR[dir] ?? 0;
      const neighbor = sharedCellMap.get(packCoord(cell.gx + dx, cell.gy + dy));
      if (neighbor !== undefined && getSolidFaces(neighbor.shape, neighbor.rotation)[opp]) {
        continue;
      }
      out.push(makeCardinalEdge(cx, cy, half, dir));
    }

    if (cell.shape === 'wedge') {
      const [v0, v1] = getWedgeVertices(half, cell.rotation);
      const [nx, ny] = HYPOTENUSE_NORMALS[cell.rotation];
      out.push({ x0: cx + v0.x, y0: cy + v0.y, x1: cx + v1.x, y1: cy + v1.y, nx, ny });
    }
  }
  sharedCellMap.clear();
  return out;
}

/**
 * Extracts interior shared solid edges (once per shared boundary) for subtle deck panel lines.
 */
export function computeInteriorEdges(cells: readonly HullCell[], out: HullEdge[]): HullEdge[] {
  out.length = 0;
  buildAliveCellMap(cells, sharedCellMap);
  const half = CELL_SIZE_M * 0.5;

  for (let i = 0; i < cells.length; i += 1) {
    const cell = cells[i];
    if (cell === undefined || !cell.alive) continue;
    const cx = cell.gx * CELL_SIZE_M;
    const cy = cell.gy * CELL_SIZE_M;
    const faces = getSolidFaces(cell.shape, cell.rotation);

    for (let dir = 0; dir < 2; dir += 1) {
      if (!faces[dir]) continue;
      const dx = DIR_DX[dir] ?? 0;
      const dy = DIR_DY[dir] ?? 0;
      const opp = OPPOSITE_DIR[dir] ?? 0;
      const neighbor = sharedCellMap.get(packCoord(cell.gx + dx, cell.gy + dy));
      if (neighbor !== undefined && getSolidFaces(neighbor.shape, neighbor.rotation)[opp]) {
        out.push(makeCardinalEdge(cx, cy, half, dir));
      }
    }
  }
  sharedCellMap.clear();
  return out;
}

function hashInts(a: number, b: number, c: number): number {
  let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return h >>> 0;
}

/** Deterministic integer camo tone (0 = base, 1 = alt, 2 = deck/dark) per cell & sub-polygon. */
export function camoTone(gx: number, gy: number, subIndex: number, pattern: CamoPattern): 0 | 1 | 2 {
  if (pattern === 'none') return 0;
  if (pattern === 'dazzle') {
    const band = (((gx + gy + subIndex) % 4) + 4) % 4;
    return band === 0 ? 1 : band === 2 ? 2 : 0;
  }
  if (pattern === 'splinter') {
    return (hashInts(gx, gy, subIndex) % 3) as 0 | 1 | 2;
  }
  const bx = Math.floor(gx / 2);
  const by = Math.floor(gy / 2);
  return (hashInts(bx, by, subIndex & 1) % 3) as 0 | 1 | 2;
}
