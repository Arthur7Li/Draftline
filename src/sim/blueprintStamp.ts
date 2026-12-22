import { DIR_DX, DIR_DY, getBlockDef, getSolidFaces, OPPOSITE_DIR } from '../data/blocks';
import { cycleWeaponGroup, resolveBlockWeaponGroup } from '../data/weaponGroups';
import type { BlockRotation } from '../schemas/block';
import type { BlueprintBlock, WeaponGroup } from '../schemas/blueprint';
import {
  canPlaceMultiCell,
  findConnectedCluster,
  getMirrorPlacement,
  mirrorRotationAcrossSpine,
  resolveHoverAnchor,
} from './blueprintOccupancy';
import {
  footprintCoversCell,
  getMirroredAnchorY,
  getRotatedFootprint,
  isFootprintInGridBounds,
  overlapsSelfMirror,
} from './footprint';
import { packGridCoord } from './shipTypes';

export { findConnectedCluster, mirrorRotationAcrossSpine };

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
  occupancy?: ReadonlyMap<number, number>,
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
    const nbKey = packGridCoord(gx + dx, gy + dy);
    const nb = cells.get(occupancy?.get(nbKey) ?? nbKey);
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
    const { effW, effH } = getRotatedFootprint(def, s.rotation);
    const dx = delta > 0 ? -(s.dy + effH - 1) : s.dy;
    const dy = delta > 0 ? s.dx : -(s.dx + effW - 1);
    const rot =
      def.shape === 'wedge' || def.thrustKN > 0 || def.category === 'turret' || def.gridW !== def.gridH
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
  return clipboard.map((s) => {
    const def = getBlockDef(s.blockId);
    const { effH } = getRotatedFootprint(def, s.rotation);
    return {
      dx: s.dx,
      dy: getMirroredAnchorY(s.dy, effH),
      blockId: s.blockId,
      rotation: mirrorRotationAcrossSpine(def.shape, s.rotation),
      ...(s.fireGroup !== undefined ? { fireGroup: s.fireGroup } : {}),
    };
  });
}

export function buildClipboardFromSelection(
  cells: ReadonlyMap<number, BlueprintBlock>,
  selection: ReadonlySet<number>,
): StampBlock[] {
  const picked: BlueprintBlock[] = [];
  let sx = 0; let sy = 0;
  for (const k of selection) { const b = cells.get(k); if (b !== undefined) { picked.push(b); sx += b.gx; sy += b.gy; } }
  if (picked.length === 0) return [];
  const cx = Math.round(sx / picked.length); const cy = Math.round(sy / picked.length);
  return picked.map((b) => ({ dx: b.gx - cx, dy: b.gy - cy, blockId: b.blockId, rotation: b.rotation, ...(b.fireGroup !== undefined ? { fireGroup: b.fireGroup } : {}) }));
}

function setWeaponCellGroup(
  cells: Map<number, BlueprintBlock>,
  gx: number,
  gy: number,
  group: WeaponGroup,
  mirrorSymmetry: boolean,
  occupancy?: ReadonlyMap<number, number>,
): boolean {
  const key = occupancy?.get(packGridCoord(gx, gy)) ?? packGridCoord(gx, gy);
  const b = cells.get(key);
  if (b === undefined) return false;
  const def = getBlockDef(b.blockId);
  if (def.weapon === undefined) return false;
  cells.set(key, { ...b, fireGroup: group });
  if (mirrorSymmetry) {
    const mirror = getMirrorPlacement(b.gx, b.gy, def, b.rotation);
    if (mirror !== null) {
      const mKey = packGridCoord(mirror.mx, mirror.my);
      const mb = cells.get(mKey);
      if (mb !== undefined && getBlockDef(mb.blockId).weapon !== undefined) {
        cells.set(mKey, { ...mb, fireGroup: group });
      }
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
  occupancy?: ReadonlyMap<number, number>,
): boolean {
  if (target !== 'cycle' && selection.size > 0) {
    let changed = false;
    for (const k of selection) {
      const b = cells.get(k);
      if (b !== undefined && setWeaponCellGroup(cells, b.gx, b.gy, target, mirrorSymmetry, occupancy)) changed = true;
    }
    if (changed) return true;
  }
  const key = occupancy?.get(packGridCoord(gx, gy)) ?? packGridCoord(gx, gy);
  const b = cells.get(key);
  if (b === undefined) return false;
  const def = getBlockDef(b.blockId);
  if (def.weapon === undefined) return false;
  const nextGroup = target === 'cycle' ? cycleWeaponGroup(resolveBlockWeaponGroup(def, b.fireGroup)) : target;
  return setWeaponCellGroup(cells, b.gx, b.gy, nextGroup, mirrorSymmetry, occupancy);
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
  occupancy?: ReadonlyMap<number, number>,
): PreviewGhostBlock[] {
  const out: PreviewGhostBlock[] = [];
  const pushGhost = (px: number, py: number, blockId: string, rot: BlockRotation, forceBlocked = false) => {
    const def = getBlockDef(blockId);
    const { effW, effH } = getRotatedFootprint(def, rot);
    const blocked = forceBlocked || !isFootprintInGridBounds(px, py, effW, effH, DRY_MAX_GX, DRY_MAX_GY) || footprintCoversCell(px, py, effW, effH, 0, 0);
    out.push({ gx: px, gy: py, blockId, rotation: rot, blocked });
  };
  if (stampActive && clipboard.length > 0 && rectStart === undefined) {
    for (const s of clipboard) {
      const def = getBlockDef(s.blockId);
      const { effW, effH } = getRotatedFootprint(def, s.rotation);
      const tx = gx + s.dx; const ty = gy + s.dy;
      const selfOverlap = mirrorSymmetry && overlapsSelfMirror(ty, effH);
      pushGhost(tx, ty, s.blockId, s.rotation, selfOverlap || !canPlaceMultiCell(tx, ty, effW, effH, mirrorSymmetry, DRY_MAX_GX, DRY_MAX_GY));
      if (mirrorSymmetry) {
        const mirror = getMirrorPlacement(tx, ty, def, s.rotation);
        if (mirror !== null) pushGhost(mirror.mx, mirror.my, s.blockId, mirror.mRot, selfOverlap);
      }
    }
    return out;
  }
  const minX = rectStart ? Math.min(rectStart.gx, gx) : gx;
  const maxX = rectStart ? Math.max(rectStart.gx, gx) : gx;
  const minY = rectStart ? Math.min(rectStart.gy, gy) : gy;
  const maxY = rectStart ? Math.max(rectStart.gy, gy) : gy;
  const bid = erasing ? 'core:hull' : activeBlockId;
  const def = getBlockDef(bid);
  const baseRot = erasing ? 0 : brushRotation;
  const { effW, effH } = erasing ? { effW: 1, effH: 1 } : getRotatedFootprint(def, baseRot);
  for (let x = minX; x <= maxX; x += effW) {
    for (let y = minY; y <= maxY; y += effH) {
      if (erasing) {
        pushGhost(x, y, bid, 0);
        if (mirrorSymmetry && y !== 0) pushGhost(x, -y, bid, 0);
        continue;
      }
      const rot = !autoFair || manualRotOverride ? baseRot : computeSmartBlockRotation(cells, x, y, bid, baseRot, occupancy);
      const anchor = rectStart ? { ax: x, ay: y, effW, effH } : resolveHoverAnchor(x, y, def, rot);
      const blocked = !canPlaceMultiCell(anchor.ax, anchor.ay, anchor.effW, anchor.effH, mirrorSymmetry, DRY_MAX_GX, DRY_MAX_GY);
      pushGhost(anchor.ax, anchor.ay, bid, rot, blocked);
      if (mirrorSymmetry) {
        const mirror = getMirrorPlacement(anchor.ax, anchor.ay, def, rot);
        if (mirror !== null) pushGhost(mirror.mx, mirror.my, bid, mirror.mRot, blocked);
      }
    }
  }
  return out;
}
