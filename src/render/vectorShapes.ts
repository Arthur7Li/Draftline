import type { Graphics } from 'pixi.js';
import { getWedgeVertices } from '../data/blocks';
import type { BlockDef, BlockRotation } from '../schemas/block';
import type { FactionId } from '../sim/shipTypes';
import type { ReadonlyArenaBounds } from '../sim/worldTypes';

export interface BlockDrawOptions {
  readonly hpRatio?: number;
  readonly faction?: FactionId;
}

export function drawBlockGeometry(
  g: Graphics,
  def: BlockDef,
  rotation: BlockRotation,
  cx: number,
  cy: number,
  halfM: number,
  fillAlpha: number,
  strokeColor: number,
  strokeWidthM: number,
  opts?: BlockDrawOptions,
): void {
  const inset = halfM - 0.04;
  if (def.shape === 'wedge') {
    const [v0, v1, v2] = getWedgeVertices(inset, rotation);
    g.poly([cx + v0.x, cy + v0.y, cx + v1.x, cy + v1.y, cx + v2.x, cy + v2.y]);
  } else {
    g.rect(cx - inset, cy - inset, inset * 2, inset * 2);
  }

  g.fill({ color: def.fillColor, alpha: fillAlpha });
  g.stroke({ width: strokeWidthM, color: strokeColor, alpha: 0.95 });

  if (def.category === 'core') {
    const d = inset * 0.48;
    const coreColor = opts?.faction === 'enemy' ? 0xf87171 : 0x38bdf8;
    g.poly([cx, cy - d, cx + d, cy, cx, cy + d, cx - d, cy]);
    g.fill({ color: coreColor, alpha: 0.92 });
  } else if (def.category === 'armor') {
    const a = inset * 0.55;
    g.moveTo(cx - a, cy - a);
    g.lineTo(cx + a, cy + a);
    g.moveTo(cx + a, cy - a);
    g.lineTo(cx - a, cy + a);
    g.stroke({ width: 0.07, color: 0x94a3b8, alpha: 0.65 });
  } else if (def.category === 'thruster') {
    const r = inset * 0.45;
    g.rect(cx - r, cy - r, r * 2, r * 2);
    g.fill({ color: 0x0ea5e9, alpha: 0.35 });
    g.stroke({ width: 0.07, color: 0x22d3ee, alpha: 0.85 });
  } else if (def.category === 'turret' && def.weapon !== undefined) {
    const ringR = inset * 0.52;
    g.circle(cx, cy, ringR);
    g.fill({ color: 0x0f172a, alpha: 0.85 });
    g.stroke({ width: 0.08, color: def.weapon.color, alpha: 0.9 });
  }

  const hpRatio = opts?.hpRatio ?? 1;
  if (hpRatio > 0 && hpRatio < 0.999) {
    const dmgAlpha = (1 - hpRatio) * 0.55;
    const c = inset * 0.65;
    g.rect(cx - inset, cy - inset, inset * 2, inset * 2);
    g.fill({ color: 0x020617, alpha: dmgAlpha });
    g.moveTo(cx - c, cy - c * 0.4);
    g.lineTo(cx - c * 0.1, cy + c * 0.15);
    g.lineTo(cx + c * 0.8, cy - c * 0.6);
    g.stroke({ width: 0.08, color: 0xf87171, alpha: 0.4 + (1 - hpRatio) * 0.5 });
  }
}

export function drawGhostBlock(
  g: Graphics,
  def: BlockDef,
  rotation: BlockRotation,
  cx: number,
  cy: number,
  halfM: number,
): void {
  const inset = halfM - 0.1;
  if (def.shape === 'wedge') {
    const [v0, v1, v2] = getWedgeVertices(inset, rotation);
    g.poly([cx + v0.x, cy + v0.y, cx + v1.x, cy + v1.y, cx + v2.x, cy + v2.y]);
  } else {
    g.rect(cx - inset, cy - inset, inset * 2, inset * 2);
  }
  g.stroke({ width: 0.07, color: 0x38bdf8, alpha: 0.32 });
}

export function drawArrow(
  g: Graphics,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: number,
  widthM: number,
): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  if (len < 0.15) {
    return;
  }
  const ux = dx / len;
  const uy = dy / len;
  const head = Math.min(0.8, len * 0.3);
  const wx = -uy * head * 0.5;
  const wy = ux * head * 0.5;

  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.moveTo(x1 - ux * head + wx, y1 - uy * head + wy);
  g.lineTo(x1, y1);
  g.lineTo(x1 - ux * head - wx, y1 - uy * head - wy);
  g.stroke({ width: widthM, color, alpha: 0.95 });
}

export function drawTurretBarrel(
  g: Graphics,
  def: BlockDef,
  cx: number,
  cy: number,
  turretAngleRad: number,
  alpha = 0.98,
): void {
  if (def.weapon === undefined) return;
  const cos = Math.cos(turretAngleRad);
  const sin = Math.sin(turretAngleRad);
  const barrelLen = def.weapon.barrelLength_M;
  const barrelWidth = def.weapon.splashRadius_M > 0 ? 0.28 : 0.16;
  g.moveTo(cx + cos * 0.15, cy + sin * 0.15);
  g.lineTo(cx + cos * barrelLen, cy + sin * barrelLen);
  g.stroke({ width: barrelWidth, color: def.weapon.color, alpha });
}

export function drawArenaPerimeter(g: Graphics, bounds: ReadonlyArenaBounds): void {
  const hw = bounds.halfWidth_M;
  const hh = bounds.halfHeight_M;
  const t = bounds.wallThickness_M;

  // Outer physical seawall bulkhead bands
  g.rect(-(hw + t), -(hh + t), (hw + t) * 2, t);
  g.rect(-(hw + t), hh, (hw + t) * 2, t);
  g.rect(-(hw + t), -hh, t, hh * 2);
  g.rect(hw, -hh, t, hh * 2);
  g.fill({ color: 0x0f172a, alpha: 0.92 });

  // Outer wall trim & crisp inner containment line
  g.rect(-(hw + t), -(hh + t), (hw + t) * 2, (hh + t) * 2);
  g.stroke({ width: 0.25, color: 0x334155, alpha: 0.9 });

  g.rect(-hw, -hh, hw * 2, hh * 2);
  g.stroke({ width: 0.35, color: 0x38bdf8, alpha: 0.85 });

  const inset = 1.6;
  g.rect(-(hw - inset), -(hh - inset), (hw - inset) * 2, (hh - inset) * 2);
  g.stroke({ width: 0.14, color: 0xf59e0b, alpha: 0.32 });
}
