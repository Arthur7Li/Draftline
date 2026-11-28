import { getBlockDef } from '../data/blocks';
import type { BlockRotation } from '../schemas/block';
import type { BlueprintBlock } from '../schemas/blueprint';
import { computeSmartBlockRotation, mirrorRotationAcrossSpine } from './blueprintStats';
import { packGridCoord } from './shipTypes';

export const DRY_MAX_GX = 32;
export const DRY_MAX_GY = 24;

export interface StampBlock {
  readonly dx: number;
  readonly dy: number;
  readonly blockId: string;
  readonly rotation: BlockRotation;
}

export interface PreviewGhostBlock {
  readonly gx: number;
  readonly gy: number;
  readonly blockId: string;
  readonly rotation: BlockRotation;
  readonly blocked: boolean;
}

export function isInGridBounds(gx: number, gy: number): boolean {
  return Math.abs(gx) <= DRY_MAX_GX && Math.abs(gy) <= DRY_MAX_GY;
}

export function blueprintSnapshotsEqual(
  a: readonly BlueprintBlock[],
  b: readonly BlueprintBlock[],
): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const ba = a[i];
    const bb = b[i];
    if (
      ba === undefined || bb === undefined ||
      ba.gx !== bb.gx || ba.gy !== bb.gy ||
      ba.blockId !== bb.blockId || ba.rotation !== bb.rotation
    ) return false;
  }
  return true;
}

export function rotateStampBlocks(clipboard: readonly StampBlock[], delta: 1 | -1): StampBlock[] {
  return clipboard.map((s) => {
    const def = getBlockDef(s.blockId);
    const dx = delta > 0 ? -s.dy : s.dy;
    const dy = delta > 0 ? s.dx : -s.dx;
    const rot =
      def.shape === 'wedge' || def.thrustKN > 0 || def.category === 'turret'
        ? (((s.rotation + (delta > 0 ? 1 : 3)) & 3) as BlockRotation)
        : s.rotation;
    return { dx, dy, blockId: s.blockId, rotation: rot };
  });
}

export function flipStampBlocksMirrorY(clipboard: readonly StampBlock[]): StampBlock[] {
  return clipboard.map((s) => ({
    dx: s.dx,
    dy: -s.dy,
    blockId: s.blockId,
    rotation: mirrorRotationAcrossSpine(getBlockDef(s.blockId).shape, s.rotation),
  }));
}

export function buildClipboardFromSelection(
  cells: ReadonlyMap<number, BlueprintBlock>,
  selection: ReadonlySet<number>,
): StampBlock[] {
  const picked: BlueprintBlock[] = [];
  let sx = 0;
  let sy = 0;
  for (const k of selection) {
    const b = cells.get(k);
    if (b !== undefined) {
      picked.push(b);
      sx += b.gx;
      sy += b.gy;
    }
  }
  if (picked.length === 0) return [];
  const cx = Math.round(sx / picked.length);
  const cy = Math.round(sy / picked.length);
  return picked.map((b) => ({ dx: b.gx - cx, dy: b.gy - cy, blockId: b.blockId, rotation: b.rotation }));
}

export function findConnectedCluster(
  cells: ReadonlyMap<number, BlueprintBlock>,
  gx: number,
  gy: number,
): Set<number> {
  const result = new Set<number>();
  const startKey = packGridCoord(gx, gy);
  const start = cells.get(startKey);
  if (start === undefined || start.blockId === 'core:command') return result;
  const queue: BlueprintBlock[] = [start];
  result.add(startKey);
  for (let i = 0; i < queue.length; i += 1) {
    const cur = queue[i];
    if (cur === undefined) continue;
    for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) {
      const k = packGridCoord(cur.gx + dx, cur.gy + dy);
      if (result.has(k)) continue;
      const nb = cells.get(k);
      if (nb !== undefined && nb.blockId === start.blockId) {
        result.add(k);
        queue.push(nb);
      }
    }
  }
  return result;
}

export function computeDrydockPreview(
  cells: ReadonlyMap<number, BlueprintBlock>,
  activeBlockId: string,
  brushRotation: BlockRotation,
  autoFair: boolean,
  manualRotOverride: boolean,
  mirrorSymmetry: boolean,
  stampActive: boolean,
  clipboard: readonly StampBlock[],
  gx: number,
  gy: number,
  rectStart?: { readonly gx: number; readonly gy: number },
  erasing = false,
): PreviewGhostBlock[] {
  const out: PreviewGhostBlock[] = [];
  const pushGhost = (px: number, py: number, blockId: string, rot: BlockRotation) => {
    out.push({
      gx: px,
      gy: py,
      blockId,
      rotation: rot,
      blocked: (px === 0 && py === 0) || !isInGridBounds(px, py),
    });
  };
  if (stampActive && clipboard.length > 0 && rectStart === undefined) {
    for (const s of clipboard) {
      const tx = gx + s.dx;
      const ty = gy + s.dy;
      pushGhost(tx, ty, s.blockId, s.rotation);
      if (mirrorSymmetry && ty !== 0) {
        pushGhost(tx, -ty, s.blockId, mirrorRotationAcrossSpine(getBlockDef(s.blockId).shape, s.rotation));
      }
    }
    return out;
  }
  const minX = rectStart ? Math.min(rectStart.gx, gx) : gx;
  const maxX = rectStart ? Math.max(rectStart.gx, gx) : gx;
  const minY = rectStart ? Math.min(rectStart.gy, gy) : gy;
  const maxY = rectStart ? Math.max(rectStart.gy, gy) : gy;
  const bid = erasing ? 'core:hull' : activeBlockId;
  const shape = getBlockDef(bid).shape;
  for (let x = minX; x <= maxX; x += 1) {
    for (let y = minY; y <= maxY; y += 1) {
      const rot = erasing ? 0 : (!autoFair || manualRotOverride ? brushRotation : computeSmartBlockRotation(cells, x, y, bid, brushRotation));
      pushGhost(x, y, bid, rot);
      if (mirrorSymmetry && y !== 0) pushGhost(x, -y, bid, mirrorRotationAcrossSpine(shape, rot));
    }
  }
  return out;
}
