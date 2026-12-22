import type { Graphics } from 'pixi.js';
import { getBlockDef } from '../data/blocks';
import { isCoreBlockId, type BlueprintBlock } from '../schemas/blueprint';
import type { ArsenalFactionId } from '../schemas/faction';
import { DRY_MAX_GX, DRY_MAX_GY } from '../sim/blueprintStamp';
import { CELL_SIZE_M } from '../sim/constants';
import { getSlotLocalGeometry } from '../sim/footprint';
import type { HullSlotInput } from './hullArt';

/**
 * Draws the Drydock naval drafting sheet backdrop: deep blueprint paper, fine 1-cell grid,
 * 5-cell major guidelines, keel centerline band, double frame ticks, and Bow (+X) arrow.
 */
export function drawDrydockBackdrop(g: Graphics): void {
  g.clear();
  const minX = (-DRY_MAX_GX - 0.5) * CELL_SIZE_M;
  const maxX = (DRY_MAX_GX + 0.5) * CELL_SIZE_M;
  const minY = (-DRY_MAX_GY - 0.5) * CELL_SIZE_M;
  const maxY = (DRY_MAX_GY + 0.5) * CELL_SIZE_M;
  const sheetW = maxX - minX;
  const sheetH = maxY - minY;

  // Extended drafting table surround + recessed active sheet
  g.rect(minX - 90, minY - 70, sheetW + 180, sheetH + 140);
  g.fill({ color: 0x071829, alpha: 1 });
  g.rect(minX, minY, sheetW, sheetH);
  g.fill({ color: 0x091e33, alpha: 0.95 });

  // Centerline spine row (gy = 0)
  g.rect(minX, -CELL_SIZE_M * 0.5, sheetW, CELL_SIZE_M);
  g.fill({ color: 0x0e2f4d, alpha: 0.55 });

  // Fine 1-cell grid on half-cell boundaries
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
  g.stroke({ width: 0.05, color: 0x1e4b72, alpha: 0.58 });

  // Major 5-cell drafting guidelines
  g.beginPath();
  for (let gx = -30; gx <= 30; gx += 5) {
    const wx = (gx - 0.5) * CELL_SIZE_M;
    g.moveTo(wx, minY);
    g.lineTo(wx, maxY);
  }
  for (let gy = -20; gy <= 20; gy += 5) {
    const wy = (gy - 0.5) * CELL_SIZE_M;
    g.moveTo(minX, wy);
    g.lineTo(maxX, wy);
  }
  g.stroke({ width: 0.09, color: 0x38bdf8, alpha: 0.34 });

  // Double drafting border & corner registration ticks
  g.rect(minX, minY, sheetW, sheetH);
  g.stroke({ width: 0.24, color: 0x38bdf8, alpha: 0.65 });
  g.rect(minX - 1.2, minY - 1.2, sheetW + 2.4, sheetH + 2.4);
  g.stroke({ width: 0.08, color: 0x38bdf8, alpha: 0.28 });

  const tick = 1.6;
  g.beginPath();
  g.moveTo(minX - tick, 0); g.lineTo(minX, 0);
  g.moveTo(maxX, 0); g.lineTo(maxX + tick, 0);
  g.moveTo(0, minY - tick); g.lineTo(0, minY);
  g.moveTo(0, maxY); g.lineTo(0, maxY + tick);
  g.stroke({ width: 0.14, color: 0x67e8f9, alpha: 0.55 });

  // Bow (+X) heading marker
  const bowX = maxX + 3.0;
  g.poly([bowX + 3.2, 0, bowX - 1.0, -2.4, bowX - 1.0, 2.4]);
  g.fill({ color: 0x38bdf8, alpha: 0.55 });
}

/**
 * Converts Drydock blueprint cells into HullSlotInput entries for merged WYSIWYG hull rendering
 * and returns the core block's arsenal faction.
 */
export function buildBlueprintHullSlots(
  cells: ReadonlyMap<number, BlueprintBlock>,
  out: HullSlotInput[],
): ArsenalFactionId {
  out.length = 0;
  let faction: ArsenalFactionId = 'nato';

  for (const b of cells.values()) {
    const def = getBlockDef(b.blockId);
    const geom = getSlotLocalGeometry(b.gx, b.gy, def, b.rotation);
    if (isCoreBlockId(b.blockId)) {
      faction = def.faction;
    }
    out.push({
      gx: b.gx,
      gy: b.gy,
      effW: geom.effW,
      effH: geom.effH,
      localX_M: geom.localX_M,
      localY_M: geom.localY_M,
      def,
      rotation: b.rotation,
      alive: true,
      hp: def.maxHp,
      justRegrewS: 0,
    });
  }

  return faction;
}
