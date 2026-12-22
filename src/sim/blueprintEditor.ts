import { getBlockDef, getFactionPack, getFactionPaletteBlocks, hasBlockDef, PALETTE_GROUPS } from '../data/blocks';
import type { BlockRotation, PaletteGroup } from '../schemas/block';
import { isCoreBlockId, type BlueprintBlock, type ShipBlueprint, type WeaponGroup } from '../schemas/blueprint';
import type { ArsenalFactionId } from '../schemas/faction';
import {
  canPlaceMultiCell, deleteBlockByAnchor, eraseAtCell, getMirrorPlacement,
  placeBlockWithOverwrite, pruneOverlappingBlocks, rebuildOccupancy, resolveHoverAnchor,
} from './blueprintOccupancy';
import {
  applyWeaponGroupEdit, blueprintSnapshotsEqual, buildClipboardFromSelection, computeDrydockPreview,
  computeSmartBlockRotation, DRY_MAX_GX, DRY_MAX_GY, findConnectedCluster, flipStampBlocksMirrorY,
  mirrorRotationAcrossSpine, rotateStampBlocks, type PreviewGhostBlock, type StampBlock,
} from './blueprintStamp';
import { analyzeBlueprint, buildValidatedBlueprint, sanitizeSlugId, type BlueprintAnalysis } from './blueprintStats';
import { getRotatedFootprint } from './footprint';
import { packGridCoord } from './shipTypes';

export { DRY_MAX_GX, DRY_MAX_GY, type PreviewGhostBlock, type StampBlock };

const MAX_HISTORY = 64;

/** Headless ship blueprint editor engine (faction palette groups, gy=0 symmetry, smart wedges, stamps & undo). */
export class BlueprintEditor {
  private readonly cells = new Map<number, BlueprintBlock>();
  private readonly occupancy = new Map<number, number>();
  private readonly listeners = new Set<() => void>();
  private undoStack: BlueprintBlock[][] = [];
  private redoStack: BlueprintBlock[][] = [];
  private strokeSnapshot: BlueprintBlock[] | null = null;
  private analysis: BlueprintAnalysis;
  private hoverGx = 0;
  private hoverGy = 0;

  shipId: string;
  shipName: string;
  activeFaction: ArsenalFactionId = 'nato';
  activeGroup: PaletteGroup = 'structure';
  activeBlockId = 'core:hull';
  hoveredPaletteBlockId: string | null = null;
  brushRotation: BlockRotation = 0;
  manualRotOverride = false;
  mirrorSymmetry = true;
  autoFair = true;
  showVectors = true;
  showBlocksGrid = false;
  bindingMode = false;
  readonly selection = new Set<number>();
  clipboard: StampBlock[] = [];
  stampActive = false;
  revision = 1;
  draftRevision = 1;

  constructor(initial: ShipBlueprint) {
    this.shipId = initial.id; this.shipName = initial.name;
    this.applySnapshot(initial.blocks); this.syncFactionFromCore();
    this.analysis = analyzeBlueprint(this.cells);
  }
  private syncFactionFromCore(): void {
    const core = this.cells.get(packGridCoord(0, 0)); if (core === undefined) return;
    const f = getBlockDef(core.blockId).faction; if (f !== this.activeFaction) this.setActiveFaction(f, false);
  }
  subscribe(fn: () => void): () => void { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  private emitChange(gridChanged = true): void {
    if (gridChanged) { this.analysis = analyzeBlueprint(this.cells); this.draftRevision += 1; }
    this.revision += 1; for (const fn of this.listeners) fn();
  }
  private captureSnapshot(): BlueprintBlock[] {
    const out: BlueprintBlock[] = [];
    for (const b of this.cells.values()) out.push({ ...b });
    out.sort((a, b) => a.gx - b.gx || a.gy - b.gy);
    return out;
  }
  private applySnapshot(blocks: readonly BlueprintBlock[]): void {
    this.cells.clear();
    for (const b of blocks) this.cells.set(packGridCoord(b.gx, b.gy), { ...b });
    if (!this.cells.has(packGridCoord(0, 0))) this.cells.set(packGridCoord(0, 0), { gx: 0, gy: 0, blockId: getFactionPack(this.activeFaction).coreBlockId, rotation: 0 });
    rebuildOccupancy(this.cells, this.occupancy);
  }

  getCells(): ReadonlyMap<number, BlueprintBlock> { return this.cells; }
  getAnalysis(): BlueprintAnalysis { return this.analysis; }
  canUndo(): boolean { return this.undoStack.length > 0; }
  canRedo(): boolean { return this.redoStack.length > 0; }

  onHoverCell(gx: number, gy: number): void {
    if (gx !== this.hoverGx || gy !== this.hoverGy) { this.hoverGx = gx; this.hoverGy = gy; this.manualRotOverride = false; }
  }
  setHoveredPaletteBlock(blockId: string | null): void {
    if (this.hoveredPaletteBlockId !== blockId) { this.hoveredPaletteBlockId = blockId; this.emitChange(false); }
  }
  setShipName(name: string): void { this.shipName = name; this.shipId = sanitizeSlugId(name); this.draftRevision += 1; this.emitChange(false); }
  loadBlueprint(bp: ShipBlueprint): void {
    for (const b of bp.blocks) {
      if (!hasBlockDef(b.blockId)) throw new Error(`Unknown block "${b.blockId}" in blueprint "${bp.name}"`);
    }
    this.shipId = bp.id; this.shipName = bp.name; this.undoStack = []; this.redoStack = [];
    this.strokeSnapshot = null; this.selection.clear(); this.stampActive = false; this.hoveredPaletteBlockId = null;
    this.applySnapshot(bp.blocks); this.syncFactionFromCore(); this.emitChange(true);
  }
  sanitizeForRegistry(): void {
    this.hoveredPaletteBlockId = null; this.strokeSnapshot = null;
    let removed = false;
    for (const [k, c] of this.cells.entries()) if (!hasBlockDef(c.blockId)) { this.cells.delete(k); removed = true; }
    if (!this.cells.has(packGridCoord(0, 0))) {
      this.cells.set(packGridCoord(0, 0), { gx: 0, gy: 0, blockId: hasBlockDef('core:command') ? 'core:command' : 'coalition:command', rotation: 0 });
      removed = true;
    }
    if (!hasBlockDef(this.activeBlockId)) {
      const fb = getFactionPaletteBlocks(this.activeFaction, this.activeGroup)[0] ?? getFactionPaletteBlocks(this.activeFaction)[0] ?? getFactionPaletteBlocks('nato')[0];
      if (fb !== undefined) { this.activeBlockId = fb.id; this.activeFaction = fb.faction; }
    }
    this.clipboard = this.clipboard.filter((s) => hasBlockDef(s.blockId));
    if (this.clipboard.length === 0) this.stampActive = false;
    const okSnap = (snap: BlueprintBlock[]) => snap.every((b) => hasBlockDef(b.blockId));
    this.undoStack = this.undoStack.filter(okSnap); this.redoStack = this.redoStack.filter(okSnap);
    if (pruneOverlappingBlocks(this.cells, this.occupancy, this.selection)) removed = true;
    if (removed) this.emitChange(true);
  }
  private selectPaletteMatch(faction: ArsenalFactionId, group: PaletteGroup, unlockedIds?: ReadonlySet<string>, fallbackAll = false): void {
    const list = getFactionPaletteBlocks(faction, group);
    const all = fallbackAll ? getFactionPaletteBlocks(faction) : list;
    const pick = (unlockedIds !== undefined ? list.find((d) => unlockedIds.has(d.id)) ?? all.find((d) => unlockedIds.has(d.id)) : undefined) ?? list[0] ?? all[0];
    if (pick !== undefined && !list.some((d) => d.id === this.activeBlockId && (unlockedIds === undefined || unlockedIds.has(d.id)))) {
      this.activeBlockId = pick.id; this.manualRotOverride = false;
    }
  }
  setActiveFaction(faction: ArsenalFactionId, emit = true, unlockedIds?: ReadonlySet<string>): void {
    this.activeFaction = faction; this.hoveredPaletteBlockId = null;
    this.selectPaletteMatch(faction, this.activeGroup, unlockedIds, true);
    this.stampActive = false; if (emit) this.emitChange(false);
  }
  setCoreBlock(coreBlockId: string): boolean {
    if (!isCoreBlockId(coreBlockId)) return false;
    const cur = this.cells.get(packGridCoord(0, 0)); if (cur?.blockId === coreBlockId) return false;
    this.beginStroke(); this.cells.set(packGridCoord(0, 0), { gx: 0, gy: 0, blockId: coreBlockId, rotation: 0 });
    this.emitChange(true); this.commitStroke(); return true;
  }
  setActiveBlock(blockId: string): void {
    const def = getBlockDef(blockId); if (def.paletteGroup !== undefined) this.activeGroup = def.paletteGroup;
    this.activeBlockId = blockId; this.hoveredPaletteBlockId = null; this.manualRotOverride = false; this.stampActive = false; this.emitChange(false);
  }
  setActiveGroup(group: PaletteGroup, unlockedIds?: ReadonlySet<string>): void {
    this.activeGroup = group; this.hoveredPaletteBlockId = null;
    this.selectPaletteMatch(this.activeFaction, group, unlockedIds, false);
    this.stampActive = false; this.emitChange(false);
  }
  cyclePaletteGroup(delta: 1 | -1): void {
    const idx = PALETTE_GROUPS.findIndex((g) => g.id === this.activeGroup);
    const next = PALETTE_GROUPS[(Math.max(0, idx) + delta + PALETTE_GROUPS.length) % PALETTE_GROUPS.length];
    if (next !== undefined) this.setActiveGroup(next.id);
  }
  selectGroupSlot(slotIndex: number): boolean {
    const target = getFactionPaletteBlocks(this.activeFaction, this.activeGroup)[slotIndex];
    if (target === undefined) return false;
    this.setActiveBlock(target.id); return true;
  }
  stepPaletteBlock(delta: 1 | -1): void {
    const list = getFactionPaletteBlocks(this.activeFaction, this.activeGroup);
    if (list.length === 0) return;
    const next = list[(Math.max(0, list.findIndex((d) => d.id === this.activeBlockId)) + delta + list.length) % list.length];
    if (next !== undefined) this.setActiveBlock(next.id);
  }
  toggleMirrorSymmetry(): void { this.mirrorSymmetry = !this.mirrorSymmetry; this.emitChange(false); }
  toggleAutoFair(): void { this.autoFair = !this.autoFair; this.manualRotOverride = false; this.emitChange(false); }
  toggleVectors(): void { this.showVectors = !this.showVectors; this.emitChange(false); }
  toggleBlocksGrid(): void { this.showBlocksGrid = !this.showBlocksGrid; this.emitChange(false); }
  toggleBindingMode(): void { this.bindingMode = !this.bindingMode; this.stampActive = false; this.emitChange(false); }
  rotateActive(delta: 1 | -1, hoverGx = this.hoverGx, hoverGy = this.hoverGy): void {
    if (this.stampActive && this.clipboard.length > 0) { this.clipboard = rotateStampBlocks(this.clipboard, delta); this.emitChange(false); return; }
    this.brushRotation = (((this.resolvePlacementRotation(hoverGx, hoverGy) + (delta > 0 ? 1 : 3)) & 3) as BlockRotation);
    this.manualRotOverride = true; this.emitChange(false);
  }
  flipStampMirrorY(): boolean {
    if (this.clipboard.length === 0) return false;
    this.clipboard = flipStampBlocksMirrorY(this.clipboard); this.stampActive = true; this.emitChange(false); return true;
  }
  beginStroke(): void { if (this.strokeSnapshot === null) this.strokeSnapshot = this.captureSnapshot(); }
  commitStroke(): boolean {
    if (this.strokeSnapshot === null) return false;
    if (!blueprintSnapshotsEqual(this.strokeSnapshot, this.captureSnapshot())) {
      this.undoStack.push(this.strokeSnapshot);
      if (this.undoStack.length > MAX_HISTORY) this.undoStack.shift();
      this.redoStack = []; this.strokeSnapshot = null; return true;
    }
    this.strokeSnapshot = null; return false;
  }
  undo(): boolean {
    this.strokeSnapshot = null;
    const prev = this.undoStack.pop(); if (prev === undefined) return false;
    this.redoStack.push(this.captureSnapshot()); this.selection.clear(); this.applySnapshot(prev); this.emitChange(true); return true;
  }
  redo(): boolean {
    this.strokeSnapshot = null;
    const next = this.redoStack.pop(); if (next === undefined) return false;
    this.undoStack.push(this.captureSnapshot()); this.selection.clear(); this.applySnapshot(next); this.emitChange(true); return true;
  }

  resolvePlacementRotation(gx: number, gy: number): BlockRotation {
    return !this.autoFair || this.manualRotOverride ? this.brushRotation : computeSmartBlockRotation(this.cells, gx, gy, this.activeBlockId, this.brushRotation, this.occupancy);
  }
  getBlockAtCell(gx: number, gy: number): BlueprintBlock | undefined { const k = this.occupancy.get(packGridCoord(gx, gy)); return k !== undefined ? this.cells.get(k) : undefined; }
  private applyMirroredPlacement(ax: number, ay: number, blockId: string, rot: BlockRotation, fireGroup?: WeaponGroup): number {
    const def = getBlockDef(blockId); const { effW, effH } = getRotatedFootprint(def, rot);
    if (!canPlaceMultiCell(ax, ay, effW, effH, this.mirrorSymmetry, DRY_MAX_GX, DRY_MAX_GY)) return 0;
    let count = placeBlockWithOverwrite(this.cells, this.occupancy, this.selection, ax, ay, blockId, rot, DRY_MAX_GX, DRY_MAX_GY, fireGroup) ? 1 : 0;
    const m = this.mirrorSymmetry ? getMirrorPlacement(ax, ay, def, rot) : null;
    if (m !== null && placeBlockWithOverwrite(this.cells, this.occupancy, this.selection, m.mx, m.my, blockId, m.mRot, DRY_MAX_GX, DRY_MAX_GY, fireGroup)) count += 1;
    return count;
  }
  private editWeaponGroup(gx: number, gy: number, target: WeaponGroup | 'cycle'): boolean {
    this.beginStroke(); const changed = applyWeaponGroupEdit(this.cells, gx, gy, target, this.mirrorSymmetry, this.selection, this.occupancy);
    if (changed) { this.draftRevision += 1; this.emitChange(false); }
    this.commitStroke(); return changed;
  }
  cycleWeaponGroupAt(gx: number, gy: number): boolean { return this.editWeaponGroup(gx, gy, 'cycle'); }
  setWeaponGroupAt(gx: number, gy: number, group: WeaponGroup): boolean { return this.editWeaponGroup(gx, gy, group); }

  paintCell(gx: number, gy: number): boolean {
    const rot = this.resolvePlacementRotation(gx, gy);
    const { ax, ay } = resolveHoverAnchor(gx, gy, getBlockDef(this.activeBlockId), rot);
    const changed = this.applyMirroredPlacement(ax, ay, this.activeBlockId, rot) > 0;
    if (changed) this.emitChange(true); return changed;
  }
  eraseCell(gx: number, gy: number): boolean {
    let changed = eraseAtCell(this.cells, this.occupancy, this.selection, gx, gy);
    if (this.mirrorSymmetry && gy !== 0 && eraseAtCell(this.cells, this.occupancy, this.selection, gx, -gy)) changed = true;
    if (changed) this.emitChange(true); return changed;
  }
  fillRect(ax: number, ay: number, bx: number, by: number): number {
    this.beginStroke(); let placed = 0;
    const { effW, effH } = getRotatedFootprint(getBlockDef(this.activeBlockId), this.brushRotation);
    for (let x = Math.min(ax, bx); x <= Math.max(ax, bx); x += effW) for (let y = Math.min(ay, by); y <= Math.max(ay, by); y += effH) placed += this.applyMirroredPlacement(x, y, this.activeBlockId, this.resolvePlacementRotation(x, y));
    if (placed > 0) this.emitChange(true); this.commitStroke(); return placed;
  }
  eraseRect(ax: number, ay: number, bx: number, by: number): number {
    this.beginStroke(); let removed = 0;
    for (let x = Math.min(ax, bx); x <= Math.max(ax, bx); x += 1) for (let y = Math.min(ay, by); y <= Math.max(ay, by); y += 1) {
      if (eraseAtCell(this.cells, this.occupancy, this.selection, x, y)) removed += 1;
      if (this.mirrorSymmetry && y !== 0 && eraseAtCell(this.cells, this.occupancy, this.selection, x, -y)) removed += 1;
    }
    if (removed > 0) this.emitChange(true); this.commitStroke(); return removed;
  }
  pickCell(gx: number, gy: number): boolean {
    const key = this.occupancy.get(packGridCoord(gx, gy));
    const b = key !== undefined ? this.cells.get(key) : undefined;
    if (b === undefined || isCoreBlockId(b.blockId)) return false;
    const def = getBlockDef(b.blockId);
    if (def.faction !== this.activeFaction) this.activeFaction = def.faction;
    if (def.paletteGroup !== undefined) this.activeGroup = def.paletteGroup;
    this.activeBlockId = b.blockId; this.brushRotation = b.rotation;
    this.manualRotOverride = true; this.stampActive = false; this.emitChange(false); return true;
  }
  selectRect(ax: number, ay: number, bx: number, by: number, additive = false): void {
    if (!additive) this.selection.clear();
    const minX = Math.min(ax, bx); const maxX = Math.max(ax, bx); const minY = Math.min(ay, by); const maxY = Math.max(ay, by);
    for (const [key, b] of this.cells.entries()) {
      if (b.gx === 0 && b.gy === 0) continue;
      const { effW, effH } = getRotatedFootprint(getBlockDef(b.blockId), b.rotation);
      if (b.gx <= maxX && b.gx + effW - 1 >= minX && b.gy <= maxY && b.gy + effH - 1 >= minY) this.selection.add(key);
    }
    this.emitChange(false);
  }
  selectAll(): void { this.selection.clear(); for (const [k, b] of this.cells.entries()) if (!(b.gx === 0 && b.gy === 0)) this.selection.add(k); this.emitChange(false); }
  selectConnectedCluster(gx: number, gy: number): number { this.selection.clear(); for (const k of findConnectedCluster(this.cells, gx, gy, this.occupancy)) this.selection.add(k); this.emitChange(false); return this.selection.size; }
  clearSelectionAndStamp(): void { this.selection.clear(); this.stampActive = false; this.emitChange(false); }
  activateStamp(): boolean { if (this.clipboard.length === 0) return false; this.stampActive = true; this.emitChange(false); return true; }
  deleteSelection(): number {
    if (this.selection.size === 0) return 0;
    this.beginStroke(); let count = 0;
    for (const key of Array.from(this.selection)) {
      const b = this.cells.get(key);
      if (b === undefined || (b.gx === 0 && b.gy === 0)) continue;
      const m = this.mirrorSymmetry ? getMirrorPlacement(b.gx, b.gy, getBlockDef(b.blockId), b.rotation) : null;
      if (deleteBlockByAnchor(this.cells, this.occupancy, this.selection, key)) count += 1;
      if (m !== null && deleteBlockByAnchor(this.cells, this.occupancy, this.selection, packGridCoord(m.mx, m.my))) count += 1;
    }
    this.selection.clear(); if (count > 0) this.emitChange(true); this.commitStroke(); return count;
  }
  copySelection(): boolean { const built = buildClipboardFromSelection(this.cells, this.selection); if (built.length === 0) return false; this.clipboard = built; this.stampActive = true; this.emitChange(false); return true; }
  cutSelection(): boolean { if (!this.copySelection()) return false; this.deleteSelection(); this.stampActive = true; this.emitChange(false); return true; }
  stampAt(gx: number, gy: number): number {
    if (this.clipboard.length === 0) return 0;
    this.beginStroke(); let placed = 0;
    for (const s of this.clipboard) placed += this.applyMirroredPlacement(gx + s.dx, gy + s.dy, s.blockId, s.rotation, s.fireGroup);
    if (placed > 0) this.emitChange(true); this.commitStroke(); return placed;
  }
  pruneDisconnected(): number {
    if (this.analysis.disconnectedCount === 0) return 0;
    this.beginStroke(); let removed = 0;
    for (const k of this.analysis.disconnectedCoords) if (deleteBlockByAnchor(this.cells, this.occupancy, this.selection, k)) removed += 1;
    if (removed > 0) this.emitChange(true); this.commitStroke(); return removed;
  }
  computePreview(gx: number, gy: number, rectStart?: { readonly gx: number; readonly gy: number }, erasing = false): PreviewGhostBlock[] {
    return computeDrydockPreview(this.cells, this.activeBlockId, this.brushRotation, this.autoFair, this.manualRotOverride, this.mirrorSymmetry, this.stampActive, this.clipboard, gx, gy, rectStart, erasing, this.occupancy);
  }
  buildLaunchBlueprint(): ShipBlueprint { const n = this.shipName.trim() || 'Custom Vessel'; return buildValidatedBlueprint(sanitizeSlugId(n), n, this.cells, true, this.analysis.connectedCoords); }
  toDraftBlueprint(): ShipBlueprint { const n = this.shipName.trim() || 'Custom Vessel'; return buildValidatedBlueprint(sanitizeSlugId(n), n, this.cells, false, this.analysis.connectedCoords); }
}
