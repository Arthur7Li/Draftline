import { getBlockDef } from '../data/blocks';
import type { BlockDef, BlockRotation, BlockShape } from '../schemas/block';
import { isCoreBlockId, type BlueprintBlock, type WeaponGroup } from '../schemas/blueprint';
import {
  footprintCoversCell,
  forEachOccupiedCell,
  getMirroredAnchorY,
  getRotatedFootprint,
  isFootprintInGridBounds,
  overlapsSelfMirror,
} from './footprint';
import { packGridCoord } from './shipTypes';

/** Mirrors block rotation across the gy = 0 centerline spine (Port <-> Starboard). */
export function mirrorRotationAcrossSpine(shape: BlockShape, rot: BlockRotation): BlockRotation {
  if (shape === 'wedge') return (rot ^ 1) as BlockRotation;
  return rot === 1 ? 3 : rot === 3 ? 1 : rot;
}

/** Rebuilds cell-coord -> anchor-key occupancy map for all placed blueprint blocks. */
export function rebuildOccupancy(
  cells: ReadonlyMap<number, BlueprintBlock>,
  out: Map<number, number>,
): void {
  out.clear();
  for (const [anchorKey, b] of cells.entries()) {
    const { effW, effH } = getRotatedFootprint(getBlockDef(b.blockId), b.rotation);
    forEachOccupiedCell(b.gx, b.gy, effW, effH, (cx, cy) => {
      out.set(packGridCoord(cx, cy), anchorKey);
    });
  }
}

/** Resolves min-X/min-Y anchor centering a multi-cell block under the hovered cursor cell. */
export function resolveHoverAnchor(
  hoverGx: number,
  hoverGy: number,
  def: Pick<BlockDef, 'gridW' | 'gridH'>,
  rot: BlockRotation,
): { readonly ax: number; readonly ay: number; readonly effW: number; readonly effH: number } {
  const { effW, effH } = getRotatedFootprint(def, rot);
  return {
    ax: hoverGx - Math.floor(effW / 2),
    ay: hoverGy - Math.floor(effH / 2),
    effW,
    effH,
  };
}

/** Returns mirrored placement anchor & rotation across gy=0, or null if self-symmetric on spine. */
export function getMirrorPlacement(
  ax: number,
  ay: number,
  def: Pick<BlockDef, 'gridW' | 'gridH' | 'shape'>,
  rot: BlockRotation,
): { readonly mx: number; readonly my: number; readonly mRot: BlockRotation } | null {
  const { effH } = getRotatedFootprint(def, rot);
  const my = getMirroredAnchorY(ay, effH);
  if (my === ay) return null;
  return { mx: ax, my, mRot: mirrorRotationAcrossSpine(def.shape, rot) };
}

/** Validates grid bounds, (0, 0) Command Core exclusion, and mirror self-overlap rules. */
export function canPlaceMultiCell(
  ax: number,
  ay: number,
  effW: number,
  effH: number,
  mirrorSymmetry: boolean,
  maxGx: number,
  maxGy: number,
): boolean {
  if (!isFootprintInGridBounds(ax, ay, effW, effH, maxGx, maxGy)) return false;
  if (footprintCoversCell(ax, ay, effW, effH, 0, 0)) return false;
  if (mirrorSymmetry) {
    if (overlapsSelfMirror(ay, effH)) return false;
    const my = getMirroredAnchorY(ay, effH);
    if (!isFootprintInGridBounds(ax, my, effW, effH, maxGx, maxGy)) return false;
    if (footprintCoversCell(ax, my, effW, effH, 0, 0)) return false;
  }
  return true;
}

/** Deletes a block anchored at `anchorKey` and clears all of its occupied cells & selection. */
export function deleteBlockByAnchor(
  cells: Map<number, BlueprintBlock>,
  occupancy: Map<number, number>,
  selection: Set<number>,
  anchorKey: number,
): boolean {
  const existing = cells.get(anchorKey);
  if (existing === undefined || (existing.gx === 0 && existing.gy === 0)) return false;
  const { effW, effH } = getRotatedFootprint(getBlockDef(existing.blockId), existing.rotation);
  forEachOccupiedCell(existing.gx, existing.gy, effW, effH, (cx, cy) => {
    occupancy.delete(packGridCoord(cx, cy));
  });
  cells.delete(anchorKey);
  selection.delete(anchorKey);
  return true;
}

/** Deletes whichever non-core block occupies cell `(gx, gy)`. */
export function eraseAtCell(
  cells: Map<number, BlueprintBlock>,
  occupancy: Map<number, number>,
  selection: Set<number>,
  gx: number,
  gy: number,
): boolean {
  const anchorKey = occupancy.get(packGridCoord(gx, gy));
  if (anchorKey === undefined) return false;
  return deleteBlockByAnchor(cells, occupancy, selection, anchorKey);
}

/** Places a multi-cell block at `(ax, ay)`, cleanly removing any overlapped non-core blocks. */
export function placeBlockWithOverwrite(
  cells: Map<number, BlueprintBlock>,
  occupancy: Map<number, number>,
  selection: Set<number>,
  ax: number,
  ay: number,
  blockId: string,
  rotation: BlockRotation,
  maxGx: number,
  maxGy: number,
  fireGroup?: WeaponGroup,
): boolean {
  const def = getBlockDef(blockId);
  const { effW, effH } = getRotatedFootprint(def, rotation);
  if (!isFootprintInGridBounds(ax, ay, effW, effH, maxGx, maxGy)) return false;
  if (footprintCoversCell(ax, ay, effW, effH, 0, 0)) return false;

  const toRemove = new Set<number>();
  forEachOccupiedCell(ax, ay, effW, effH, (cx, cy) => {
    const owner = occupancy.get(packGridCoord(cx, cy));
    if (owner !== undefined) toRemove.add(owner);
  });
  for (const owner of toRemove) {
    deleteBlockByAnchor(cells, occupancy, selection, owner);
  }

  const anchorKey = packGridCoord(ax, ay);
  cells.set(anchorKey, {
    gx: ax,
    gy: ay,
    blockId,
    rotation,
    ...(fireGroup !== undefined ? { fireGroup } : {}),
  });
  forEachOccupiedCell(ax, ay, effW, effH, (cx, cy) => {
    occupancy.set(packGridCoord(cx, cy), anchorKey);
  });
  return true;
}

/** Removes any overlapping non-core blocks (preserving core and earlier entries) and rebuilds occupancy. */
export function pruneOverlappingBlocks(
  cells: Map<number, BlueprintBlock>,
  occupancy: Map<number, number>,
  selection: Set<number>,
): boolean {
  occupancy.clear();
  const coreKey = packGridCoord(0, 0);
  const core = cells.get(coreKey);
  if (core !== undefined) occupancy.set(coreKey, coreKey);

  let removed = false;
  for (const [key, b] of Array.from(cells.entries())) {
    if (key === coreKey) continue;
    const { effW, effH } = getRotatedFootprint(getBlockDef(b.blockId), b.rotation);
    let collides = false;
    forEachOccupiedCell(b.gx, b.gy, effW, effH, (cx, cy) => {
      if (occupancy.has(packGridCoord(cx, cy))) collides = true;
    });
    if (collides) {
      cells.delete(key);
      selection.delete(key);
      removed = true;
      continue;
    }
    forEachOccupiedCell(b.gx, b.gy, effW, effH, (cx, cy) => {
      occupancy.set(packGridCoord(cx, cy), key);
    });
  }
  return removed;
}

/** Finds all edge-connected blocks of the same type starting at any occupied cell `(gx, gy)`. */
export function findConnectedCluster(
  cells: ReadonlyMap<number, BlueprintBlock>,
  gx: number,
  gy: number,
  occupancy?: ReadonlyMap<number, number>,
): Set<number> {
  const result = new Set<number>();
  const startKey = occupancy?.get(packGridCoord(gx, gy)) ?? packGridCoord(gx, gy);
  const start = cells.get(startKey);
  if (start === undefined || isCoreBlockId(start.blockId)) return result;
  const queue: BlueprintBlock[] = [start];
  result.add(startKey);
  for (let i = 0; i < queue.length; i += 1) {
    const cur = queue[i];
    if (cur === undefined) continue;
    const { effW, effH } = getRotatedFootprint(getBlockDef(cur.blockId), cur.rotation);
    for (let cx = cur.gx; cx < cur.gx + effW; cx += 1) {
      for (let cy = cur.gy; cy < cur.gy + effH; cy += 1) {
        for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) {
          const nk = occupancy?.get(packGridCoord(cx + dx, cy + dy)) ?? packGridCoord(cx + dx, cy + dy);
          if (result.has(nk)) continue;
          const nb = cells.get(nk);
          if (nb !== undefined && nb.blockId === start.blockId) { result.add(nk); queue.push(nb); }
        }
      }
    }
  }
  return result;
}
