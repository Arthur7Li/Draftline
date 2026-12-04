import { DIR_DX, DIR_DY, getBlockDef, getSolidFaces, OPPOSITE_DIR } from '../data/blocks';
import { cycleWeaponGroup, resolveBlockWeaponGroup } from '../data/weaponGroups';
import type { BlockRotation, BlockShape } from '../schemas/block';
import { isCoreBlockId, type BlueprintBlock, type WeaponGroup } from '../schemas/blueprint';
import { packGridCoord } from './shipTypes';

export const DRY_MAX_GX = 32;
export const DRY_MAX_GY = 24;

export interface StampBlock {
  readonly dx: number;
  readonly dy: number;
  readonly blockId: string;
  readonly rotation: BlockRotation;
  readonly fireGroup?: WeaponGroup;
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

/** Mirrors block rotation across the gy = 0 centerline spine (Port <-> Starboard). */
export function mirrorRotationAcrossSpine(shape: BlockShape, rot: BlockRotation): BlockRotation {
  if (shape === 'wedge') return (rot ^ 1) as BlockRotation;
  return rot === 1 ? 3 : rot === 3 ? 1 : rot;
}

/**
 * Smart Wedge Auto-Fairing: scores all 4 rotations against neighboring solid edges
 * and hull quadrant taper so wedges snap flush along prows and sterns.
 */
export function computeSmartBlockRotation(
  cells: ReadonlyMap<number, BlueprintBlock>,
  gx: number,
  gy: number,
  blockId: string,
  fallbackRot: BlockRotation,
): BlockRotation {
  const def = getBlockDef(blockId);
  if (def.shape !== 'wedge') return fallbackRot;

  let hasAnySolidNeighbor = false;
  const neighborExists = [false, false, false, false];
  const neighborSolid = [false, false, false, false];

  for (let dir = 0; dir < 4; dir += 1) {
    const dx = DIR_DX[dir];
    const dy = DIR_DY[dir];
    const opp = OPPOSITE_DIR[dir];
    if (dx === undefined || dy === undefined || opp === undefined) continue;
    const nb = cells.get(packGridCoord(gx + dx, gy + dy));
    if (nb === undefined) continue;
    neighborExists[dir] = true;
    const nbFaces = getSolidFaces(getBlockDef(nb.blockId).shape, nb.rotation);
    if (nbFaces[opp]) {
      neighborSolid[dir] = true;
      hasAnySolidNeighbor = true;
    }
  }
  if (!hasAnySolidNeighbor) return fallbackRot;

  let bestRot: BlockRotation = fallbackRot;
  let bestScore = -Infinity;
  for (let r = 0; r < 4; r += 1) {
    const rot = r as BlockRotation;
    const faces = getSolidFaces('wedge', rot);
    let score = rot === fallbackRot ? 0.2 : 0;
    for (let dir = 0; dir < 4; dir += 1) {
      if (faces[dir] && neighborSolid[dir]) score += 10;
      else if (!faces[dir] && neighborExists[dir]) score -= 4;
    }
    if (gy < 0 && faces[1]) score += 2.0;
    else if (gy > 0 && faces[3]) score += 2.0;
    if (gx >= 0 && faces[2]) score += 1.5;
    else if (gx < 0 && faces[0]) score += 1.5;
    if (score > bestScore) {
      bestScore = score;
      bestRot = rot;
    }
  }
  return bestRot;
}

function matchBlueprintBlocks(a: readonly BlueprintBlock[], b: readonly BlueprintBlock[], checkGroups: boolean): boolean {
  if (a.length !== b.length) return false;
  const bByCoord = new Map<number, BlueprintBlock>();
  for (let i = 0; i < b.length; i += 1) {
    const bb = b[i];
    if (bb !== undefined) bByCoord.set(packGridCoord(bb.gx, bb.gy), bb);
  }
  for (let i = 0; i < a.length; i += 1) {
    const ba = a[i];
    if (ba === undefined) return false;
    const bb = bByCoord.get(packGridCoord(ba.gx, ba.gy));
    if (bb === undefined || ba.blockId !== bb.blockId || ba.rotation !== bb.rotation) return false;
    if (checkGroups) {
      const def = getBlockDef(ba.blockId);
      if (def.weapon !== undefined && resolveBlockWeaponGroup(def, ba.fireGroup) !== resolveBlockWeaponGroup(def, bb.fireGroup)) {
        return false;
      }
    }
  }
  return true;
}

export function blueprintStructureEqual(a: readonly BlueprintBlock[], b: readonly BlueprintBlock[]): boolean {
  return matchBlueprintBlocks(a, b, false);
}

export function blueprintSnapshotsEqual(a: readonly BlueprintBlock[], b: readonly BlueprintBlock[]): boolean {
  return matchBlueprintBlocks(a, b, true);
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
    return {
      dx,
      dy,
      blockId: s.blockId,
      rotation: rot,
      ...(s.fireGroup !== undefined ? { fireGroup: s.fireGroup } : {}),
    };
  });
}

export function flipStampBlocksMirrorY(clipboard: readonly StampBlock[]): StampBlock[] {
  return clipboard.map((s) => ({
    dx: s.dx,
    dy: -s.dy,
    blockId: s.blockId,
    rotation: mirrorRotationAcrossSpine(getBlockDef(s.blockId).shape, s.rotation),
    ...(s.fireGroup !== undefined ? { fireGroup: s.fireGroup } : {}),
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
  return picked.map((b) => ({
    dx: b.gx - cx,
    dy: b.gy - cy,
    blockId: b.blockId,
    rotation: b.rotation,
    ...(b.fireGroup !== undefined ? { fireGroup: b.fireGroup } : {}),
  }));
}

function setWeaponCellGroup(
  cells: Map<number, BlueprintBlock>,
  gx: number,
  gy: number,
  group: WeaponGroup,
  mirrorSymmetry: boolean,
): boolean {
  const key = packGridCoord(gx, gy);
  const b = cells.get(key);
  if (b === undefined || getBlockDef(b.blockId).weapon === undefined) return false;
  cells.set(key, { ...b, fireGroup: group });
  if (mirrorSymmetry && gy !== 0) {
    const mKey = packGridCoord(gx, -gy);
    const mb = cells.get(mKey);
    if (mb !== undefined && getBlockDef(mb.blockId).weapon !== undefined) {
      cells.set(mKey, { ...mb, fireGroup: group });
    }
  }
  return true;
}

export function applyWeaponGroupEdit(
  cells: Map<number, BlueprintBlock>,
  gx: number,
  gy: number,
  target: WeaponGroup | 'cycle',
  mirrorSymmetry: boolean,
  selection: ReadonlySet<number>,
): boolean {
  if (target !== 'cycle' && selection.size > 0) {
    let changed = false;
    for (const k of selection) {
      const b = cells.get(k);
      if (b !== undefined && setWeaponCellGroup(cells, b.gx, b.gy, target, mirrorSymmetry)) {
        changed = true;
      }
    }
    return changed;
  }
  const b = cells.get(packGridCoord(gx, gy));
  if (b === undefined) return false;
  const def = getBlockDef(b.blockId);
  if (def.weapon === undefined) return false;
  const nextGroup = target === 'cycle' ? cycleWeaponGroup(resolveBlockWeaponGroup(def, b.fireGroup)) : target;
  return setWeaponCellGroup(cells, gx, gy, nextGroup, mirrorSymmetry);
}

export function findConnectedCluster(
  cells: ReadonlyMap<number, BlueprintBlock>,
  gx: number,
  gy: number,
): Set<number> {
  const result = new Set<number>();
  const startKey = packGridCoord(gx, gy);
  const start = cells.get(startKey);
  if (start === undefined || isCoreBlockId(start.blockId)) return result;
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
    out.push({ gx: px, gy: py, blockId, rotation: rot, blocked: (px === 0 && py === 0) || !isInGridBounds(px, py) });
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
