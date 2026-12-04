import { Container, Graphics } from 'pixi.js';
import { getBlockDef } from '../data/blocks';
import { getWeaponGroupMeta, resolveBlockWeaponGroup } from '../data/weaponGroups';
import { isCoreBlockId, type WeaponGroup } from '../schemas/blueprint';
import { BlueprintEditor, DRY_MAX_GX, DRY_MAX_GY } from '../sim/blueprintEditor';
import { CELL_SIZE_M } from '../sim/constants';
import { drawArrow, drawBlockGeometry, drawTurretBarrel } from './vectorShapes';

export interface DrydockOverlayState {
  readonly hoverGx: number;
  readonly hoverGy: number;
  readonly hasHover: boolean;
  readonly rectStart: { readonly gx: number; readonly gy: number } | null;
  readonly rectMode: 'none' | 'paint' | 'erase' | 'select';
}

/**
 * PixiJS v8 Drydock renderer: cell-aligned grid, gy=0 symmetry spine, cached ship hull,
 * live BFS structural warnings, CoM/CoT naval diagnostics, range rings, and dual ghost previews.
 */
export class EditorRenderer {
  private readonly rootLayer = new Container();
  private readonly gridGraphics = new Graphics();
  private readonly hullGraphics = new Graphics();
  private readonly overlayGraphics = new Graphics();
  private drawnRevision = -1;

  constructor(worldLayer: Container) {
    this.rootLayer.visible = false;
    this.rootLayer.addChild(this.gridGraphics, this.hullGraphics, this.overlayGraphics);
    worldLayer.addChild(this.rootLayer);
    this.drawDrydockGrid();
  }

  setVisible(visible: boolean): void {
    this.rootLayer.visible = visible;
    if (visible) this.drawnRevision = -1;
  }

  private drawDrydockGrid(): void {
    const g = this.gridGraphics;
    g.clear();
    const minX = (-DRY_MAX_GX - 0.5) * CELL_SIZE_M;
    const maxX = (DRY_MAX_GX + 0.5) * CELL_SIZE_M;
    const minY = (-DRY_MAX_GY - 0.5) * CELL_SIZE_M;
    const maxY = (DRY_MAX_GY + 0.5) * CELL_SIZE_M;

    // Highlight centerline spine row (gy = 0) and Bow (+X) heading band
    g.rect(minX, -CELL_SIZE_M * 0.5, maxX - minX, CELL_SIZE_M);
    g.fill({ color: 0x0c243b, alpha: 0.45 });

    // Cell grid at half-cell boundaries so each 2.0 m block sits cleanly inside a square
    g.beginPath();
    for (let gx = -DRY_MAX_GX; gx <= DRY_MAX_GX + 1; gx += 1) {
      const wx = (gx - 0.5) * CELL_SIZE_M;
      g.moveTo(wx, minY);
      g.lineTo(wx, maxY);
    }
    for (let gy = -DRY_MAX_GY; gy <= DRY_MAX_GY + 1; gy += 1) {
      const wy = (gy - 0.5) * CELL_SIZE_M;
      g.moveTo(minX, wy);
      g.lineTo(maxX, wy);
    }
    g.stroke({ width: 0.05, color: 0x1e3a5f, alpha: 0.72 });

    // Major 5-cell guide lines
    g.beginPath();
    for (let gx = -DRY_MAX_GX; gx <= DRY_MAX_GX; gx += 5) {
      const wx = (gx - 0.5) * CELL_SIZE_M;
      g.moveTo(wx, minY);
      g.lineTo(wx, maxY);
    }
    for (let gy = -DRY_MAX_GY; gy <= DRY_MAX_GY; gy += 5) {
      const wy = (gy - 0.5) * CELL_SIZE_M;
      g.moveTo(minX, wy);
      g.lineTo(maxX, wy);
    }
    g.stroke({ width: 0.08, color: 0x2a527a, alpha: 0.65 });

    g.rect(minX, minY, maxX - minX, maxY - minY);
    g.stroke({ width: 0.25, color: 0x38bdf8, alpha: 0.55 });

    const bowX = maxX + 3.0;
    g.poly([bowX + 3.2, 0, bowX - 1.0, -2.4, bowX - 1.0, 2.4]);
    g.fill({ color: 0x38bdf8, alpha: 0.5 });
  }

  render(editor: BlueprintEditor, uiState: DrydockOverlayState, timeS: number): void {
    if (!this.rootLayer.visible) return;
    if (this.drawnRevision !== editor.revision) {
      this.drawHull(editor);
      this.drawnRevision = editor.revision;
    }
    this.drawOverlay(editor, uiState, timeS);
  }

  private drawHull(editor: BlueprintEditor): void {
    const g = this.hullGraphics;
    g.clear();
    const halfM = CELL_SIZE_M * 0.5;
    const analysis = editor.getAnalysis();

    for (const [key, b] of editor.getCells().entries()) {
      const def = getBlockDef(b.blockId);
      const cx = b.gx * CELL_SIZE_M;
      const cy = b.gy * CELL_SIZE_M;
      const disconnected = analysis.disconnectedCoords.has(key);
      const stroke = disconnected ? 0xf59e0b : isCoreBlockId(b.blockId) ? 0x67e8f9 : def.strokeColor;
      drawBlockGeometry(g, def, b.rotation, cx, cy, halfM, 0.96, stroke, disconnected ? 0.18 : 0.1, { faction: 'player' });
      if (def.category === 'turret') {
        drawTurretBarrel(g, def, cx, cy, b.rotation * (Math.PI * 0.5), 0.96);
      }
      if (def.weapon !== undefined) {
        this.drawWeaponGroupBadge(g, cx, cy, resolveBlockWeaponGroup(def, b.fireGroup), editor.bindingMode);
      }
    }
  }

  private drawWeaponGroupBadge(
    g: Graphics,
    cx: number,
    cy: number,
    group: WeaponGroup,
    prominent: boolean,
  ): void {
    const meta = getWeaponGroupMeta(group);
    if (!prominent) {
      g.rect(cx - 0.88, cy - 0.88, 0.36, 0.36);
      g.fill({ color: meta.color, alpha: 0.92 });
      return;
    }
    const r = 0.52;
    g.rect(cx - r, cy - r, r * 2, r * 2);
    g.fill({ color: 0x020617, alpha: 0.86 });
    g.stroke({ width: 0.1, color: meta.color, alpha: 0.98 });
    const gw = 0.2;
    const gh = 0.3;
    g.beginPath();
    if (group === 1) {
      g.moveTo(cx - 0.08, cy - gh * 0.5);
      g.lineTo(cx, cy - gh);
      g.lineTo(cx, cy + gh);
      g.moveTo(cx - 0.14, cy + gh);
      g.lineTo(cx + 0.14, cy + gh);
    } else if (group === 2) {
      g.moveTo(cx - gw, cy - gh * 0.65);
      g.lineTo(cx + gw, cy - gh * 0.65);
      g.lineTo(cx + gw, cy);
      g.lineTo(cx - gw, cy);
      g.lineTo(cx - gw, cy + gh);
      g.lineTo(cx + gw, cy + gh);
    } else if (group === 3) {
      g.moveTo(cx - gw, cy - gh);
      g.lineTo(cx + gw, cy - gh);
      g.lineTo(cx + gw, cy);
      g.lineTo(cx - gw * 0.3, cy);
      g.moveTo(cx + gw, cy);
      g.lineTo(cx + gw, cy + gh);
      g.lineTo(cx - gw, cy + gh);
    } else {
      g.moveTo(cx - gw, cy + gh);
      g.lineTo(cx, cy - gh);
      g.lineTo(cx + gw, cy + gh);
      g.moveTo(cx - gw * 0.55, cy + 0.06);
      g.lineTo(cx + gw * 0.55, cy + 0.06);
    }
    g.stroke({ width: 0.11, color: meta.color, alpha: 1 });
  }

  private drawOverlay(editor: BlueprintEditor, ui: DrydockOverlayState, timeS: number): void {
    const g = this.overlayGraphics;
    g.clear();
    const halfM = CELL_SIZE_M * 0.5;
    const analysis = editor.getAnalysis();
    const pulse = 0.45 + 0.45 * Math.sin(timeS * 6.0);
    const minX = (-DRY_MAX_GX - 0.5) * CELL_SIZE_M;
    const maxX = (DRY_MAX_GX + 0.5) * CELL_SIZE_M;

    // Dynamic gy = 0 symmetry laser (bright cyan when Sym ON, muted slate when OFF)
    g.moveTo(minX, 0);
    g.lineTo(maxX, 0);
    g.stroke({
      width: editor.mirrorSymmetry ? 0.14 : 0.06,
      color: editor.mirrorSymmetry ? 0x38bdf8 : 0x475569,
      alpha: editor.mirrorSymmetry ? 0.78 : 0.28,
    });

    // Disconnected BFS structural warning boxes
    for (const key of analysis.disconnectedCoords) {
      const b = editor.getCells().get(key);
      if (b === undefined) continue;
      const cx = b.gx * CELL_SIZE_M;
      const cy = b.gy * CELL_SIZE_M;
      g.rect(cx - halfM + 0.08, cy - halfM + 0.08, CELL_SIZE_M - 0.16, CELL_SIZE_M - 0.16);
      g.stroke({ width: 0.15, color: 0xef4444, alpha: pulse });
    }

    // Selected cell outlines
    for (const key of editor.selection) {
      const b = editor.getCells().get(key);
      if (b === undefined) continue;
      g.rect(b.gx * CELL_SIZE_M - halfM, b.gy * CELL_SIZE_M - halfM, CELL_SIZE_M, CELL_SIZE_M);
      g.stroke({ width: 0.16, color: 0x22d3ee, alpha: 0.95 });
    }

    // Active drag marquee box
    if (ui.rectMode === 'select' && ui.rectStart !== null && ui.hasHover) {
      const minX = (Math.min(ui.rectStart.gx, ui.hoverGx) - 0.5) * CELL_SIZE_M;
      const minY = (Math.min(ui.rectStart.gy, ui.hoverGy) - 0.5) * CELL_SIZE_M;
      const w = (Math.abs(ui.hoverGx - ui.rectStart.gx) + 1) * CELL_SIZE_M;
      const h = (Math.abs(ui.hoverGy - ui.rectStart.gy) + 1) * CELL_SIZE_M;
      g.rect(minX, minY, w, h);
      g.fill({ color: 0x38bdf8, alpha: 0.12 });
      g.stroke({ width: 0.14, color: 0x38bdf8, alpha: 0.9 });
    }

    // Hover / Mirror / Rect / Stamp Ghosts
    if (ui.hasHover && editor.bindingMode) {
      const cx = ui.hoverGx * CELL_SIZE_M;
      const cy = ui.hoverGy * CELL_SIZE_M;
      g.rect(cx - halfM, cy - halfM, CELL_SIZE_M, CELL_SIZE_M);
      g.stroke({ width: 0.16, color: 0xfacc15, alpha: 0.95 });
    } else if (ui.hasHover && ui.rectMode !== 'select') {
      const erasing = ui.rectMode === 'erase';
      const rectArg = ui.rectMode === 'paint' || ui.rectMode === 'erase' ? ui.rectStart ?? undefined : undefined;
      const previews = editor.computePreview(ui.hoverGx, ui.hoverGy, rectArg, erasing);
      for (let i = 0; i < previews.length; i += 1) {
        const p = previews[i];
        if (p === undefined) continue;
        const cx = p.gx * CELL_SIZE_M;
        const cy = p.gy * CELL_SIZE_M;
        if (erasing) {
          g.rect(cx - halfM + 0.08, cy - halfM + 0.08, CELL_SIZE_M - 0.16, CELL_SIZE_M - 0.16);
          g.fill({ color: 0xef4444, alpha: p.blocked ? 0.08 : 0.28 });
          g.stroke({ width: 0.12, color: 0xf87171, alpha: p.blocked ? 0.35 : 0.9 });
        } else {
          const def = getBlockDef(p.blockId);
          const stroke = p.blocked ? 0xef4444 : 0x38bdf8;
          drawBlockGeometry(g, def, p.rotation, cx, cy, halfM, 0.42, stroke, 0.11, { faction: 'player' });
          if (def.category === 'turret') {
            drawTurretBarrel(g, def, cx, cy, p.rotation * (Math.PI * 0.5), 0.55);
          }
        }
      }
    }

    // Live CoM, CoT & weapon range rings
    if (editor.showVectors) {
      if (analysis.maxWeaponRange_M > 0) {
        g.circle(0, 0, analysis.preferredRange_M);
        g.stroke({ width: 0.12, color: 0x10b981, alpha: 0.2 });
        g.circle(0, 0, analysis.maxWeaponRange_M);
        g.stroke({ width: 0.12, color: 0x38bdf8, alpha: 0.14 });
      }
      if (analysis.forwardThrustKN > 0) {
        const len = Math.min(18, Math.max(4, analysis.forwardThrustKN / 120));
        drawArrow(g, analysis.cotX_M, analysis.cotY_M, analysis.cotX_M + len, analysis.cotY_M, 0xf97316, 0.16);
      }
      const r = 0.65;
      g.circle(analysis.comX_M, analysis.comY_M, r);
      g.moveTo(analysis.comX_M - r * 1.6, analysis.comY_M);
      g.lineTo(analysis.comX_M + r * 1.6, analysis.comY_M);
      g.moveTo(analysis.comX_M, analysis.comY_M - r * 1.6);
      g.lineTo(analysis.comX_M, analysis.comY_M + r * 1.6);
      g.stroke({ width: 0.14, color: 0xfacc15, alpha: 0.95 });
    }
  }

  destroy(): void {
    this.rootLayer.destroy({ children: true });
  }
}
