import type { Graphics } from 'pixi.js';
import { CELL_SIZE_M, MAJOR_GRID_SIZE_M } from '../sim/constants';

const AXIS_ARROW_LENGTH_M = CELL_SIZE_M * 3;
const AXIS_HEAD_LENGTH_PX = 8;
const AXIS_HEAD_HALF_WIDTH_PX = 4;

export interface GridViewportTransform {
  readonly widthPx: number;
  readonly heightPx: number;
  readonly pixelsPerMeter: number;
  worldToScreenX(worldX_M: number): number;
  worldToScreenY(worldY_M: number): number;
  screenToWorldX(screenX_Px: number): number;
  screenToWorldY(screenY_Px: number): number;
}

function strokeGridLines(
  g: Graphics,
  view: GridViewportTransform,
  stepM: number,
  minX_M: number,
  maxX_M: number,
  minY_M: number,
  maxY_M: number,
): void {
  g.beginPath();
  const startX = Math.floor(minX_M / stepM) * stepM;
  for (let x = startX; x <= maxX_M; x += stepM) {
    const sx = view.worldToScreenX(x);
    g.moveTo(sx, 0);
    g.lineTo(sx, view.heightPx);
  }

  const startY = Math.floor(minY_M / stepM) * stepM;
  for (let y = startY; y <= maxY_M; y += stepM) {
    const sy = view.worldToScreenY(y);
    g.moveTo(0, sy);
    g.lineTo(view.widthPx, sy);
  }
}

export function drawReferenceGrid(g: Graphics, view: GridViewportTransform): void {
  g.clear();
  if (view.widthPx <= 0 || view.heightPx <= 0) {
    return;
  }

  const minX_M = view.screenToWorldX(0);
  const maxX_M = view.screenToWorldX(view.widthPx);
  const minY_M = view.screenToWorldY(0);
  const maxY_M = view.screenToWorldY(view.heightPx);

  if (view.pixelsPerMeter >= 6) {
    strokeGridLines(g, view, CELL_SIZE_M, minX_M, maxX_M, minY_M, maxY_M);
    g.stroke({ width: 1, color: 0x102538, alpha: 0.65 });
  }

  if (view.pixelsPerMeter >= 2.0) {
    strokeGridLines(g, view, MAJOR_GRID_SIZE_M, minX_M, maxX_M, minY_M, maxY_M);
    g.stroke({ width: 1, color: 0x1d3f5e, alpha: view.pixelsPerMeter < 6 ? 0.35 : 0.85 });
  }

  if (view.pixelsPerMeter < 6) {
    strokeGridLines(g, view, MAJOR_GRID_SIZE_M * 5, minX_M, maxX_M, minY_M, maxY_M);
    g.stroke({ width: 1, color: 0x224b70, alpha: 0.72 });
  }
  if (view.pixelsPerMeter < 2.4) {
    strokeGridLines(g, view, MAJOR_GRID_SIZE_M * 12.5, minX_M, maxX_M, minY_M, maxY_M);
    g.stroke({ width: 1, color: 0x295b87, alpha: 0.85 });
  }

  const ox = view.worldToScreenX(0);
  const oy = view.worldToScreenY(0);
  const arrowLenPx = AXIS_ARROW_LENGTH_M * view.pixelsPerMeter;

  const tipX = ox + arrowLenPx;
  g.beginPath();
  g.moveTo(ox, oy);
  g.lineTo(tipX, oy);
  g.moveTo(tipX - AXIS_HEAD_LENGTH_PX, oy - AXIS_HEAD_HALF_WIDTH_PX);
  g.lineTo(tipX, oy);
  g.lineTo(tipX - AXIS_HEAD_LENGTH_PX, oy + AXIS_HEAD_HALF_WIDTH_PX);
  g.stroke({ width: 2, color: 0xef4444, alpha: 0.95 });

  const tipY = oy + arrowLenPx;
  g.beginPath();
  g.moveTo(ox, oy);
  g.lineTo(ox, tipY);
  g.moveTo(ox - AXIS_HEAD_HALF_WIDTH_PX, tipY - AXIS_HEAD_LENGTH_PX);
  g.lineTo(ox, tipY);
  g.lineTo(ox + AXIS_HEAD_HALF_WIDTH_PX, tipY - AXIS_HEAD_LENGTH_PX);
  g.stroke({ width: 2, color: 0x10b981, alpha: 0.95 });

  g.beginPath();
  g.circle(ox, oy, 3.5);
  g.fill({ color: 0xe2e8f0, alpha: 0.95 });
}
