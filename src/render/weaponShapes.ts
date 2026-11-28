import type { Graphics } from 'pixi.js';
import type { BlockDef, BlockRotation } from '../schemas/block';
import type { FactionId } from '../sim/shipTypes';

/** Draws Reassembly-style structural emblems inside square/wedge cells. */
export function drawBlockEmblem(
  g: Graphics,
  def: BlockDef,
  rotation: BlockRotation,
  cx: number,
  cy: number,
  inset: number,
  faction?: FactionId,
): void {
  if (def.category === 'core') {
    const coreColor = faction === 'enemy' ? 0xf87171 : 0x38bdf8;
    const o = inset * 0.72;
    const s = inset * 0.34;
    if (def.emblem === 'aegis_core') {
      g.poly([
        cx - s, cy - o, cx + s, cy - o, cx + o, cy - s, cx + o, cy + s,
        cx + s, cy + o, cx - s, cy + o, cx - o, cy + s, cx - o, cy - s,
      ]);
      g.stroke({ width: 0.08, color: coreColor, alpha: 0.85 });
    }
    const d = inset * 0.44;
    g.poly([cx, cy - d, cx + d, cy, cx, cy + d, cx - d, cy]);
    g.fill({ color: coreColor, alpha: 0.94 });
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
    const r = inset * 0.68;
    const h = r * 0.55;
    g.poly([cx - h, cy - r, cx + h, cy - r, cx + r, cy, cx + h, cy + r, cx - h, cy + r, cx - r, cy]);
    g.fill({ color: 0x0f172a, alpha: 0.55 });
    g.stroke({ width: 0.09, color: 0xcbd5e1, alpha: 0.75 });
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

/** Draws static turret deck ring or flush 2x2 VLS hatch base. */
export function drawWeaponBase(g: Graphics, def: BlockDef, cx: number, cy: number, inset: number): void {
  const w = def.weapon;
  if (w === undefined) return;
  if (w.mountStyle === 'vls_hatch') {
    const cell = inset * 0.36;
    const gap = inset * 0.14;
    for (const sx of [-1, 1] as const) {
      for (const sy of [-1, 1] as const) {
        const vx = cx + sx * (cell * 0.5 + gap) - cell * 0.5;
        const vy = cy + sy * (cell * 0.5 + gap) - cell * 0.5;
        g.rect(vx, vy, cell, cell);
      }
    }
    g.fill({ color: 0x0f172a, alpha: 0.92 });
    g.stroke({ width: 0.07, color: w.color, alpha: 0.92 });
    return;
  }
  const ringR = inset * (w.mountStyle === 'railgun' ? 0.62 : 0.52);
  g.circle(cx, cy, ringR);
  g.fill({ color: 0x0f172a, alpha: 0.88 });
  g.stroke({ width: 0.08, color: w.color, alpha: 0.9 });
}

/** Draws rotating weapon silhouette (CIWS dome, stealth 5" cupola, twin railgun, 3x torpedo rack). */
export function drawTurretBarrel(
  g: Graphics,
  def: BlockDef,
  cx: number,
  cy: number,
  turretAngleRad: number,
  alpha = 0.98,
): void {
  const w = def.weapon;
  if (w === undefined || w.mountStyle === 'vls_hatch') return;
  const cos = Math.cos(turretAngleRad);
  const sin = Math.sin(turretAngleRad);
  const px = -sin;
  const py = cos;
  const len = w.barrelLength_M;

  if (w.mountStyle === 'ciws_dome') {
    g.moveTo(cx + cos * 0.1, cy + sin * 0.1);
    g.lineTo(cx + cos * len, cy + sin * len);
    g.stroke({ width: 0.14, color: w.color, alpha });
    g.circle(cx - cos * 0.12, cy - sin * 0.12, 0.34);
    g.fill({ color: 0xf8fafc, alpha });
    return;
  }

  if (w.mountStyle === 'railgun') {
    const off = 0.16;
    for (const side of [-1, 1] as const) {
      const sx = px * off * side;
      const sy = py * off * side;
      g.moveTo(cx + sx + cos * 0.12, cy + sy + sin * 0.12);
      g.lineTo(cx + sx + cos * len, cy + sy + sin * len);
    }
    g.stroke({ width: 0.13, color: 0x67e8f9, alpha });
    return;
  }

  if (w.mountStyle === 'torpedo_tubes') {
    for (const side of [-1, 0, 1] as const) {
      const sx = px * 0.2 * side;
      const sy = py * 0.2 * side;
      g.moveTo(cx + sx - cos * 0.35, cy + sy - sin * 0.35);
      g.lineTo(cx + sx + cos * 0.55, cy + sy + sin * 0.55);
    }
    g.stroke({ width: 0.12, color: w.color, alpha });
    return;
  }

  const width = w.mountStyle === 'deck_gun' ? (w.splashRadius_M >= 2.5 ? 0.26 : 0.2) : 0.16;
  g.moveTo(cx + cos * 0.15, cy + sin * 0.15);
  g.lineTo(cx + cos * len, cy + sin * len);
  g.stroke({ width, color: w.color, alpha });
}
