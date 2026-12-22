import { DIR_DX, DIR_DY, getSolidFaces, OPPOSITE_DIR } from '../data/blocks';
import type { BlockDef, BlockRotation } from '../schemas/block';
import type { BlueprintBlock } from '../schemas/blueprint';
import { CELL_SIZE_M } from './constants';
import { packGridCoord } from './shipTypes';

export interface RotatedFootprint {
  readonly effW: number;
  readonly effH: number;
}

export interface SlotLocalGeometry {
  readonly effW: number;
  readonly effH: number;
  readonly localX_M: number;
  readonly localY_M: number;
  readonly halfW_M: number;
  readonly halfH_M: number;
}

/** Returns rotated grid footprint (effW along +X, effH along +Y) for a block definition. */
export function getRotatedFootprint(
  def: Pick<BlockDef, 'gridW' | 'gridH'>,
  rot: BlockRotation,
): RotatedFootprint {
  return rot === 1 || rot === 3
    ? { effW: def.gridH, effH: def.gridW }
    : { effW: def.gridW, effH: def.gridH };
}

/** Computes ship-local center and half-extents (meters) from min-X/min-Y anchor (gx, gy). */
export function getSlotLocalGeometry(
  gx: number,
  gy: number,
  def: Pick<BlockDef, 'gridW' | 'gridH'>,
  rot: BlockRotation,
): SlotLocalGeometry {
  const { effW, effH } = getRotatedFootprint(def, rot);
  return {
    effW,
    effH,
    localX_M: (gx + (effW - 1) * 0.5) * CELL_SIZE_M,
    localY_M: (gy + (effH - 1) * 0.5) * CELL_SIZE_M,
    halfW_M: effW * CELL_SIZE_M * 0.5,
    halfH_M: effH * CELL_SIZE_M * 0.5,
  };
}

/** Mirrors a min-Y anchor across the gy = 0 centerline spine. */
export function getMirroredAnchorY(gy: number, effH: number): number {
  const r = -(gy + effH - 1);
  return r === 0 ? 0 : r;
}

/** True when mirroring across gy = 0 overlaps the block itself (excluding self-symmetric spine mounts). */
export function overlapsSelfMirror(gy: number, effH: number): boolean {
  const my = getMirroredAnchorY(gy, effH);
  if (my === gy) return false;
  return Math.max(gy, my) <= Math.min(gy + effH - 1, my + effH - 1);
}

/** Checks whether the full occupied footprint [gx..gx+effW-1, gy..gy+effH-1] fits in grid bounds. */
export function isFootprintInGridBounds(
  gx: number,
  gy: number,
  effW: number,
  effH: number,
  maxGx: number,
  maxGy: number,
): boolean {
  return gx >= -maxGx && gx + effW - 1 <= maxGx && gy >= -maxGy && gy + effH - 1 <= maxGy;
}

/** True if cell (cx, cy) lies inside footprint [gx..gx+effW-1, gy..gy+effH-1]. */
export function footprintCoversCell(
  gx: number,
  gy: number,
  effW: number,
  effH: number,
  cx: number,
  cy: number,
): boolean {
  return cx >= gx && cx < gx + effW && cy >= gy && cy < gy + effH;
}

/** Iterates every grid cell occupied by a footprint anchored at (gx, gy). */
export function forEachOccupiedCell(
  gx: number,
  gy: number,
  effW: number,
  effH: number,
  fn: (cx: number, cy: number) => void,
): void {
  for (let dx = 0; dx < effW; dx += 1) {
    for (let dy = 0; dy < effH; dy += 1) {
      fn(gx + dx, gy + dy);
    }
  }
}

export interface AdjacencySlot {
  readonly gx: number;
  readonly gy: number;
  readonly effW: number;
  readonly effH: number;
  readonly def: Pick<BlockDef, 'shape'>;
  readonly rotation: BlockRotation;
  neighbors: number[];
}

/** Builds deduplicated structural perimeter adjacency lists across arbitrary rectangular & wedge slots. */
export function buildMultiCellAdjacency(
  slots: readonly AdjacencySlot[],
  coordToSlot: ReadonlyMap<number, number>,
): void {
  for (let i = 0; i < slots.length; i += 1) {
    const slot = slots[i];
    if (slot === undefined) continue;
    slot.neighbors.length = 0;
    const facesA = getSolidFaces(slot.def.shape, slot.rotation);
    for (let dx = 0; dx < slot.effW; dx += 1) {
      for (let dy = 0; dy < slot.effH; dy += 1) {
        const cx = slot.gx + dx;
        const cy = slot.gy + dy;
        for (let dir = 0; dir < 4; dir += 1) {
          if (!facesA[dir]) continue;
          const stepX = DIR_DX[dir];
          const stepY = DIR_DY[dir];
          const opp = OPPOSITE_DIR[dir];
          if (stepX === undefined || stepY === undefined || opp === undefined) continue;
          const nIdx = coordToSlot.get(packGridCoord(cx + stepX, cy + stepY));
          if (nIdx === undefined || nIdx === i) continue;
          const nb = slots[nIdx];
          if (nb === undefined) continue;
          if (getSolidFaces(nb.def.shape, nb.rotation)[opp] && !slot.neighbors.includes(nIdx)) {
            slot.neighbors.push(nIdx);
          }
        }
      }
    }
  }
}

export interface BlueprintIntegrityResult {
  readonly unknown: boolean;
  readonly overlap: boolean;
  readonly disconnected: boolean;
}

/** Validates block definitions, multi-cell overlaps, and single-root connectivity from (0, 0). */
export function hasBlueprintOverlapOrDisconnect(
  blocks: readonly BlueprintBlock[],
  lookupDef: (blockId: string) => BlockDef | undefined,
): BlueprintIntegrityResult {
  const coordToIdx = new Map<number, number>();
  const adjSlots: AdjacencySlot[] = [];
  let coreIdx = -1;
  let overlap = false;

  for (let i = 0; i < blocks.length; i += 1) {
    const b = blocks[i];
    if (b === undefined) continue;
    const def = lookupDef(b.blockId);
    if (def === undefined) return { unknown: true, overlap: false, disconnected: true };
    const { effW, effH } = getRotatedFootprint(def, b.rotation);
    const idx = adjSlots.length;
    if (b.gx === 0 && b.gy === 0) coreIdx = idx;
    adjSlots.push({ gx: b.gx, gy: b.gy, effW, effH, def, rotation: b.rotation, neighbors: [] });
    forEachOccupiedCell(b.gx, b.gy, effW, effH, (cx, cy) => {
      const k = packGridCoord(cx, cy);
      if (coordToIdx.has(k)) overlap = true;
      else coordToIdx.set(k, idx);
    });
  }

  if (coreIdx < 0) return { unknown: false, overlap, disconnected: true };
  buildMultiCellAdjacency(adjSlots, coordToIdx);

  const visited = new Set<number>([coreIdx]);
  const queue: number[] = [coreIdx];
  for (let head = 0; head < queue.length; head += 1) {
    const curIdx = queue[head];
    const cur = curIdx === undefined ? undefined : adjSlots[curIdx];
    if (cur === undefined) continue;
    for (let k = 0; k < cur.neighbors.length; k += 1) {
      const nIdx = cur.neighbors[k];
      if (nIdx !== undefined && !visited.has(nIdx)) {
        visited.add(nIdx);
        queue.push(nIdx);
      }
    }
  }
  return { unknown: false, overlap, disconnected: visited.size !== adjSlots.length };
}

/** Validates block definitions, full multi-cell grid bounds, overlaps, and connectivity from (0, 0). */
export function validateBlueprintGeometry(
  blocks: readonly BlueprintBlock[],
  lookupDef: (blockId: string) => BlockDef | undefined,
  maxHalfX = 32,
  maxHalfY = 24,
): string | null {
  for (let i = 0; i < blocks.length; i += 1) {
    const b = blocks[i];
    if (b === undefined) continue;
    const def = lookupDef(b.blockId);
    if (def === undefined) return `Unknown block: ${b.blockId}`;
    const { effW, effH } = getRotatedFootprint(def, b.rotation);
    if (!isFootprintInGridBounds(b.gx, b.gy, effW, effH, maxHalfX, maxHalfY)) {
      return `Block out of bounds: ${def.name}`;
    }
  }
  const integrity = hasBlueprintOverlapOrDisconnect(blocks, lookupDef);
  if (integrity.unknown) return 'Unknown block in blueprint';
  if (integrity.overlap) return 'Overlapping multi-cell blocks';
  if (integrity.disconnected) return 'Disconnected blocks (must connect to core)';
  return null;
}
