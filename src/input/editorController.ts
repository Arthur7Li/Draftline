import { getFactionPaletteBlocks } from '../data/blocks';
import type { DrydockOverlayState } from '../render/editorRenderer';
import type { Viewport } from '../render/viewport';
import type { BlueprintEditor } from '../sim/blueprintEditor';
import { CELL_SIZE_M } from '../sim/constants';

export interface EditorControllerHooks {
  readonly onLaunchFlagship: () => void;
  readonly onCancelDrydock: () => void;
}

function isTypingTarget(target: EventTarget | null): boolean {
  const tag = (target as HTMLElement | null)?.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

/**
 * Drydock keyboard & smart mouse router:
 * 1-6 palette, Q/E rotate, M symmetry, F auto-fair, V vectors, Shift+Drag rect fill/erase,
 * Ctrl+Drag/DblClick select + C/X/V stamp, Alt/MMB eyedropper, Ctrl+Z/Y undo/redo, RMB erase-vs-pan.
 */
export class EditorController {
  private readonly editor: BlueprintEditor;
  private readonly viewport: Viewport;
  private readonly hooks: EditorControllerHooks;
  private readonly heldKeys = new Set<string>();
  private enabled = false;

  private activePointerId: number | null = null;
  private pointerMode: 'none' | 'paint' | 'erase' | 'rect_paint' | 'rect_erase' | 'select' | 'pan' = 'none';
  private startClientX = 0;
  private startClientY = 0;
  private lastClientX = 0;
  private lastClientY = 0;
  private movedPx = 0;
  private rectStart: { readonly gx: number; readonly gy: number } | null = null;
  private hoverGx = 0;
  private hoverGy = 0;
  private hasHover = false;
  private canSelectBlock: ((blockId: string) => boolean) | null = null;

  constructor(editor: BlueprintEditor, viewport: Viewport, hooks: EditorControllerHooks) {
    this.editor = editor;
    this.viewport = viewport;
    this.hooks = hooks;
    const canvas = viewport.getCanvas();
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointercancel', this.onPointerUp);
    canvas.addEventListener('dblclick', this.onDoubleClick);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  private readonly onVisibilityChange = (): void => { if (document.hidden) this.onBlur(); };

  setEnabled(enabled: boolean): void { this.enabled = enabled; if (!enabled) this.onBlur(); }
  setBlockUnlockFilter(fn: ((blockId: string) => boolean) | null): void { this.canSelectBlock = fn; }
  private isBlockUnlocked(blockId: string): boolean { return this.canSelectBlock === null || this.canSelectBlock(blockId); }

  getOverlayState(): DrydockOverlayState {
    const rectMode =
      this.pointerMode === 'rect_paint' ? 'paint'
        : this.pointerMode === 'rect_erase' ? 'erase'
          : this.pointerMode === 'select' ? 'select' : 'none';
    return { hoverGx: this.hoverGx, hoverGy: this.hoverGy, hasHover: this.hasHover, rectStart: this.rectStart, rectMode };
  }

  updateFramePan(dt: number): void {
    if (!this.enabled) return;
    const up = this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp') ? 1 : 0;
    const down = this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown') ? 1 : 0;
    const left = this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft') ? 1 : 0;
    const right = this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight') ? 1 : 0;
    const dx = left - right;
    const dy = up - down;
    if (dx !== 0 || dy !== 0) {
      const speedPx = 560 * dt;
      this.viewport.panByPixels(dx * speedPx, dy * speedPx);
    }
  }

  private clientToGrid(clientX: number, clientY: number): { readonly gx: number; readonly gy: number } {
    const rect = this.viewport.getCanvas().getBoundingClientRect();
    const wx = this.viewport.screenToWorldX(clientX - rect.left);
    const wy = this.viewport.screenToWorldY(clientY - rect.top);
    const gx = Math.floor(wx / CELL_SIZE_M + 0.5);
    const gy = Math.floor(wy / CELL_SIZE_M + 0.5);
    this.hoverGx = gx;
    this.hoverGy = gy;
    this.hasHover = true;
    this.editor.onHoverCell(gx, gy);
    return { gx, gy };
  }

  private hasCellAt(gx: number, gy: number): boolean {
    return this.editor.getAnalysis().totalCount > 0 && this.editor.getCells().get(((gx + 2048) << 12) | ((gy + 2048) & 0xfff)) !== undefined;
  }

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (!this.enabled) return;
    if (e.button !== 0 && e.button !== 1 && e.button !== 2) return;
    if (this.pointerMode === 'paint' || this.pointerMode === 'erase') this.editor.commitStroke();
    const { gx, gy } = this.clientToGrid(e.clientX, e.clientY);
    this.activePointerId = e.pointerId; this.startClientX = e.clientX; this.startClientY = e.clientY;
    this.lastClientX = e.clientX; this.lastClientY = e.clientY; this.movedPx = 0;
    try { this.viewport.getCanvas().setPointerCapture(e.pointerId); } catch { /* ignore unsupported */ }
    if (e.button === 1) {
      const cell = this.editor.getCells().get(((gx + 2048) << 12) | ((gy + 2048) & 0xfff));
      const canPick = cell !== undefined && this.isBlockUnlocked(cell.blockId) && this.editor.pickCell(gx, gy);
      this.pointerMode = canPick ? 'none' : 'pan';
      return;
    }
    if (e.button === 2) {
      if (e.shiftKey) { this.pointerMode = 'rect_erase'; this.rectStart = { gx, gy }; }
      else if (this.hasCellAt(gx, gy)) { this.pointerMode = 'erase'; this.editor.beginStroke(); this.editor.eraseCell(gx, gy); }
      else this.pointerMode = 'pan';
      return;
    }
    if (this.heldKeys.has('Space')) { this.pointerMode = 'pan'; return; }
    if (e.altKey) {
      const cell = this.editor.getCells().get(((gx + 2048) << 12) | ((gy + 2048) & 0xfff));
      if (cell !== undefined && this.isBlockUnlocked(cell.blockId)) this.editor.pickCell(gx, gy);
      this.pointerMode = 'none'; return;
    }
    if (e.ctrlKey || e.metaKey) { this.pointerMode = 'select'; this.rectStart = { gx, gy }; return; }
    if (this.editor.bindingMode) { this.editor.cycleWeaponGroupAt(gx, gy); this.pointerMode = 'none'; return; }
    if (this.editor.stampActive) { this.editor.stampAt(gx, gy); this.pointerMode = 'none'; return; }
    if (e.shiftKey) { this.pointerMode = 'rect_paint'; this.rectStart = { gx, gy }; return; }
    this.pointerMode = 'paint'; this.editor.beginStroke(); this.editor.paintCell(gx, gy);
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (!this.enabled) return;
    const prevGx = this.hoverGx;
    const prevGy = this.hoverGy;
    const { gx, gy } = this.clientToGrid(e.clientX, e.clientY);
    if (e.pointerId !== this.activePointerId || this.pointerMode === 'none') return;

    const dx = e.clientX - this.lastClientX;
    const dy = e.clientY - this.lastClientY;
    this.lastClientX = e.clientX;
    this.lastClientY = e.clientY;
    this.movedPx += Math.hypot(dx, dy);

    if (this.pointerMode === 'pan') {
      this.viewport.panByPixels(dx, dy);
    } else if (this.pointerMode === 'paint' && (gx !== prevGx || gy !== prevGy)) {
      this.editor.paintCell(gx, gy);
    } else if (this.pointerMode === 'erase' && (gx !== prevGx || gy !== prevGy)) {
      this.editor.eraseCell(gx, gy);
    }
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    if (!this.enabled || e.pointerId !== this.activePointerId) return;
    const { gx, gy } = this.clientToGrid(e.clientX, e.clientY);
    if (this.viewport.getCanvas().hasPointerCapture(e.pointerId)) {
      this.viewport.getCanvas().releasePointerCapture(e.pointerId);
    }

    if (this.pointerMode === 'paint' || this.pointerMode === 'erase') {
      this.editor.commitStroke();
    } else if (this.pointerMode === 'rect_paint' && this.rectStart !== null) {
      this.editor.fillRect(this.rectStart.gx, this.rectStart.gy, gx, gy);
    } else if (this.pointerMode === 'rect_erase' && this.rectStart !== null) {
      this.editor.eraseRect(this.rectStart.gx, this.rectStart.gy, gx, gy);
    } else if (this.pointerMode === 'select' && this.rectStart !== null) {
      this.editor.selectRect(this.rectStart.gx, this.rectStart.gy, gx, gy, e.shiftKey);
    } else if (this.pointerMode === 'pan' && e.button === 2 && this.movedPx < 4) {
      this.editor.clearSelectionAndStamp();
    }

    this.activePointerId = null;
    this.pointerMode = 'none';
    this.rectStart = null;
  };

  private readonly onDoubleClick = (e: MouseEvent): void => {
    if (!this.enabled || e.button !== 0) return;
    const { gx, gy } = this.clientToGrid(e.clientX, e.clientY);
    this.editor.selectConnectedCluster(gx, gy);
  };

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (!this.enabled || isTypingTarget(e.target)) return;
    if (e.key === 'Meta') { this.heldKeys.clear(); return; }
    if (e.code === 'Space') e.preventDefault();
    this.heldKeys.add(e.code);
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.code === 'KeyZ') { e.preventDefault(); if (e.shiftKey) this.editor.redo(); else this.editor.undo(); return; }
    if (mod && e.code === 'KeyY') { e.preventDefault(); this.editor.redo(); return; }
    if (mod && e.code === 'KeyC') { e.preventDefault(); this.editor.copySelection(); return; }
    if (mod && e.code === 'KeyX') { e.preventDefault(); this.editor.cutSelection(); return; }
    if (mod && e.code === 'KeyV') { if (this.editor.activateStamp()) e.preventDefault(); return; }
    if (mod && e.code === 'KeyA') { e.preventDefault(); this.editor.selectAll(); return; }
    if (mod || e.altKey) return;
    if (e.code === 'Tab') {
      e.preventDefault();
      const prevBlock = this.editor.activeBlockId;
      this.editor.cyclePaletteGroup(e.shiftKey ? -1 : 1);
      if (!this.isBlockUnlocked(this.editor.activeBlockId)) {
        const unlocked = getFactionPaletteBlocks(this.editor.activeFaction, this.editor.activeGroup).find((b) => this.isBlockUnlocked(b.id));
        if (unlocked !== undefined) this.editor.setActiveBlock(unlocked.id);
        else this.editor.setActiveBlock(prevBlock);
      }
      return;
    }
    if ((e.code === 'BracketLeft' || e.code === 'BracketRight') && !e.repeat) {
      const unlocked = getFactionPaletteBlocks(this.editor.activeFaction, this.editor.activeGroup).filter((b) => this.isBlockUnlocked(b.id));
      if (unlocked.length > 0) {
        const idx = unlocked.findIndex((b) => b.id === this.editor.activeBlockId);
        const pick = unlocked[(Math.max(0, idx) + (e.code === 'BracketRight' ? 1 : -1) + unlocked.length) % unlocked.length];
        if (pick !== undefined) this.editor.setActiveBlock(pick.id);
      }
      return;
    }
    if (e.code === 'KeyK' && !e.repeat) { this.editor.toggleBindingMode(); return; }
    if (e.code.startsWith('Digit')) {
      if (e.code === 'Digit0') { this.viewport.setCamera(0, 0, 24, false); return; }
      const digitNum = Number(e.code.slice(5));
      if (this.editor.bindingMode && digitNum >= 1 && digitNum <= 4) {
        this.editor.setWeaponGroupAt(this.hoverGx, this.hoverGy, digitNum === 4 ? 'auto' : (digitNum as 1 | 2 | 3));
        return;
      }
      const target = getFactionPaletteBlocks(this.editor.activeFaction, this.editor.activeGroup)[digitNum - 1];
      if (target !== undefined && this.isBlockUnlocked(target.id)) { this.editor.setActiveBlock(target.id); return; }
    }
    if (e.code === 'Home') { this.viewport.setCamera(0, 0, 24, false); return; }
    if (e.code === 'KeyQ' && !e.repeat) { this.editor.rotateActive(-1, this.hoverGx, this.hoverGy); return; }
    if ((e.code === 'KeyE' || e.code === 'KeyR') && !e.repeat) { this.editor.rotateActive(1, this.hoverGx, this.hoverGy); return; }
    if (e.code === 'KeyM' && !e.repeat) {
      if (this.editor.stampActive) this.editor.flipStampMirrorY(); else this.editor.toggleMirrorSymmetry();
      return;
    }
    if (e.code === 'KeyH' && !e.repeat) {
      if (this.editor.stampActive) this.editor.flipStampMirrorY();
      else if (this.editor.selection.size > 0 && this.editor.copySelection()) this.editor.flipStampMirrorY();
      return;
    }
    if (e.code === 'KeyF' && !e.repeat) { this.editor.toggleAutoFair(); return; }
    if (e.code === 'KeyV' && !e.repeat) { this.editor.toggleVectors(); return; }
    if (e.code === 'KeyG' && !e.repeat) { this.editor.toggleBlocksGrid(); return; }
    if (e.code === 'KeyX' || e.code === 'Delete' || e.code === 'Backspace') {
      e.preventDefault();
      if (this.editor.selection.size > 0) this.editor.deleteSelection();
      else if (this.hasHover) { this.editor.beginStroke(); this.editor.eraseCell(this.hoverGx, this.hoverGy); this.editor.commitStroke(); }
      return;
    }
    if (e.code === 'KeyB' && !e.repeat) { e.preventDefault(); e.stopImmediatePropagation(); this.hooks.onLaunchFlagship(); return; }
    if (e.code === 'Escape' && !e.repeat) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (this.editor.bindingMode) this.editor.toggleBindingMode();
      else if (this.editor.stampActive || this.editor.selection.size > 0) this.editor.clearSelectionAndStamp();
      else this.hooks.onCancelDrydock();
    }
  };
  private readonly onKeyUp = (e: KeyboardEvent): void => { this.heldKeys.delete(e.code); };
  private readonly onBlur = (): void => {
    this.heldKeys.clear();
    if (this.pointerMode === 'paint' || this.pointerMode === 'erase') this.editor.commitStroke();
    if (this.activePointerId !== null) {
      const c = this.viewport.getCanvas();
      if (c.hasPointerCapture(this.activePointerId)) c.releasePointerCapture(this.activePointerId);
    }
    this.activePointerId = null; this.pointerMode = 'none'; this.rectStart = null;
  };
  destroy(): void {
    const c = this.viewport.getCanvas();
    c.removeEventListener('pointerdown', this.onPointerDown); c.removeEventListener('pointermove', this.onPointerMove);
    c.removeEventListener('pointerup', this.onPointerUp); c.removeEventListener('pointercancel', this.onPointerUp);
    c.removeEventListener('dblclick', this.onDoubleClick); window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp); window.removeEventListener('blur', this.onBlur);
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.onVisibilityChange);
  }
}
