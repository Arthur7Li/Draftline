import type { Graphics, GraphicsContext } from 'pixi.js';
import type { BlockDef, BlockRotation } from '../schemas/block';
import { getRotatedFootprint } from '../sim/footprint';
import type { FactionId } from '../sim/shipTypes';

export type VectorTarget = Graphics | GraphicsContext;

/** Draws structural, propulsion, core, and utility countermeasure emblems scaled to cell footprint. */
export function drawBlockEmblem(
  g: VectorTarget,
  def: BlockDef,
  rotation: BlockRotation,
  cx: number,
  cy: number,
  inset: number,
  faction?: FactionId,
): void {
  if (def.category === 'core') {
    const coreColor = faction === 'enemy'
      ? 0xf87171
      : def.emblem === 'soviet_core'
        ? 0xfb923c
        : def.emblem === 'pacific_core'
          ? 0x10b981
          : def.emblem === 'aegis_core'
            ? 0x38bdf8
            : def.strokeColor;
    const o = inset * 0.72;
    const s = inset * 0.34;
    if (def.emblem === 'aegis_core' || def.emblem === 'soviet_core') {
      g.poly([
        cx - s, cy - o, cx + s, cy - o, cx + o, cy - s, cx + o, cy + s,
        cx + s, cy + o, cx - s, cy + o, cx - o, cy + s, cx - o, cy - s,
      ]);
      g.stroke({ width: 0.08, color: coreColor, alpha: 0.85 });
    } else if (def.emblem === 'pacific_core') {
      g.poly([cx - s, cy - o, cx + s, cy - o, cx + o, cy, cx + s, cy + o, cx - s, cy + o, cx - o, cy]);
      g.stroke({ width: 0.08, color: coreColor, alpha: 0.9 });
    }
    const d = inset * 0.44;
    g.poly([cx, cy - d, cx + d, cy, cx, cy + d, cx - d, cy]);
    g.fill({ color: coreColor, alpha: 0.94 });
    return;
  }

  const cm = def.utility?.countermeasure;
  if (cm !== undefined) {
    const tint = cm.affects === 'torpedo' ? 0x2dd4bf : 0xfde68a;
    const r = inset * 0.54;
    g.circle(cx, cy, r * 0.58);
    g.fill({ color: 0x0f172a, alpha: 0.85 });
    g.stroke({ width: 0.08, color: tint, alpha: 0.9 });
    for (const sx of [-1, 1] as const) {
      g.moveTo(cx + sx * r * 0.32, cy - r * 0.78);
      g.lineTo(cx + sx * r * 0.88, cy - r * 0.18);
      g.moveTo(cx + sx * r * 0.32, cy + r * 0.78);
      g.lineTo(cx + sx * r * 0.88, cy + r * 0.18);
    }
    g.stroke({ width: 0.12, color: tint, alpha: 0.92 });
    return;
  }

  if (def.emblem === 'era_bricks') {
    for (const sy of [-0.42, 0, 0.42] as const) {
      g.rect(cx - inset * 0.56, cy + inset * sy - inset * 0.13, inset * 1.12, inset * 0.24);
    }
    g.fill({ color: 0xfb923c, alpha: 0.25 });
    g.stroke({ width: 0.06, color: 0xfb923c, alpha: 0.85 });
    return;
  }

  if (def.emblem === 'nuclear_core') {
    const isTwin = def.gridW >= 2 && def.gridH >= 2;
    if (isTwin) {
      for (const sx of [-0.42, 0.42] as const) {
        g.circle(cx + inset * sx, cy, inset * 0.34);
        g.fill({ color: 0x090d16, alpha: 0.82 });
        g.stroke({ width: 0.1, color: 0xfacc15, alpha: 0.94 });
        g.circle(cx + inset * sx, cy, inset * 0.14);
        g.fill({ color: 0xfacc15, alpha: 0.92 });
      }
      return;
    }
    g.circle(cx, cy, inset * 0.62);
    g.fill({ color: 0x090d16, alpha: 0.8 });
    g.stroke({ width: 0.09, color: 0xfacc15, alpha: 0.92 });
    g.circle(cx, cy, inset * 0.26);
    g.fill({ color: 0xfacc15, alpha: 0.9 });
    return;
  }

  if (def.emblem === 'repair_cross') {
    const r = inset * 0.55;
    const t = inset * 0.18;
    g.rect(cx - t, cy - r, t * 2, r * 2);
    g.rect(cx - r, cy - t, r * 2, t * 2);
    g.fill({ color: 0x34d399, alpha: 0.88 });
    return;
  }

  if (def.emblem === 'trimaran_vane') {
    const r = inset * 0.58;
    g.moveTo(cx - r * 0.6, cy - r * 0.7);
    g.lineTo(cx + r * 0.7, cy);
    g.lineTo(cx - r * 0.6, cy + r * 0.7);
    g.stroke({ width: 0.08, color: 0x2dd4bf, alpha: 0.78 });
    return;
  }

  if (def.emblem === 'composite_ribs') {
    const r = inset * 0.52;
    g.moveTo(cx - r, cy + r * 0.4);
    g.lineTo(cx + r * 0.4, cy - r);
    g.moveTo(cx - r * 0.4, cy + r);
    g.lineTo(cx + r, cy - r * 0.4);
    g.stroke({ width: 0.06, color: 0x38bdf8, alpha: 0.4 });
    return;
  }

  if (def.emblem === 'citadel_hex') {
    const r = inset * 0.7;
    const h = r * 0.55;
    g.poly([cx - h, cy - r, cx + h, cy - r, cx + r, cy, cx + h, cy + r, cx - h, cy + r, cx - r, cy]);
    g.fill({ color: 0x0f172a, alpha: 0.55 });
    g.stroke({ width: def.gridW >= 2 ? 0.14 : 0.09, color: def.strokeColor, alpha: 0.82 });
    return;
  }

  if (def.category === 'armor') {
    const a = inset * 0.55;
    g.moveTo(cx - a, cy - a);
    g.lineTo(cx + a, cy + a);
    g.moveTo(cx + a, cy - a);
    g.lineTo(cx - a, cy + a);
    g.stroke({ width: 0.07, color: 0x94a3b8, alpha: 0.65 });
    return;
  }

  if (def.emblem === 'gas_turbine') {
    const isMulti = def.gridW >= 2 || def.gridH >= 2;
    if (isMulti) {
      const fp = getRotatedFootprint(def, rotation);
      const vertical = fp.effH > fp.effW;
      for (const s of [-0.42, 0.42] as const) {
        const tx = vertical ? cx : cx + inset * s;
        const ty = vertical ? cy + inset * s : cy;
        g.circle(tx, ty, inset * 0.34);
        g.fill({ color: 0x020617, alpha: 0.78 });
        g.stroke({ width: 0.09, color: def.strokeColor, alpha: 0.9 });
        g.circle(tx, ty, inset * 0.16);
        g.fill({ color: def.strokeColor, alpha: 0.68 });
      }
      return;
    }
    g.circle(cx, cy, inset * 0.56);
    g.fill({ color: 0x020617, alpha: 0.75 });
    g.stroke({ width: 0.08, color: 0x38bdf8, alpha: 0.9 });
    g.circle(cx, cy, inset * 0.28);
    g.fill({ color: 0x38bdf8, alpha: 0.65 });
    return;
  }

  if (def.emblem === 'azimuth_pod') {
    const a = rotation * (Math.PI * 0.5);
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    g.circle(cx, cy, inset * 0.52);
    g.stroke({ width: 0.09, color: 0x67e8f9, alpha: 0.9 });
    g.moveTo(cx - dx * 0.25, cy - dy * 0.25);
    g.lineTo(cx + dx * inset * 0.68, cy + dy * inset * 0.68);
    g.stroke({ width: 0.14, color: 0x22d3ee, alpha: 0.95 });
    return;
  }

  if (def.category === 'thruster') {
    const r = inset * 0.45;
    g.rect(cx - r, cy - r, r * 2, r * 2);
    g.fill({ color: 0x0ea5e9, alpha: 0.35 });
    g.stroke({ width: 0.07, color: 0x22d3ee, alpha: 0.85 });
  }
}
