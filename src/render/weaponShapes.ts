import type { Graphics, GraphicsContext } from 'pixi.js';
import type { BlockDef, BlockRotation } from '../schemas/block';
import type { FactionId } from '../sim/shipTypes';

export type VectorTarget = Graphics | GraphicsContext;

/** Draws Reassembly-style structural emblems inside square/wedge cells. */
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

  if (def.emblem === 'era_bricks') {
    for (const sy of [-0.42, 0, 0.42] as const) {
      g.rect(cx - inset * 0.56, cy + inset * sy - inset * 0.13, inset * 1.12, inset * 0.24);
    }
    g.fill({ color: 0xfb923c, alpha: 0.25 });
    g.stroke({ width: 0.06, color: 0xfb923c, alpha: 0.85 });
    return;
  }

  if (def.emblem === 'nuclear_core') {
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

/** Draws static turret deck ring or flush VLS / UVLS / missile rack / rocket pod bases. */
export function drawWeaponBase(g: VectorTarget, def: BlockDef, cx: number, cy: number, inset: number): void {
  const w = def.weapon;
  if (w === undefined) return;
  if (w.mountStyle === 'vls_hatch' || w.mountStyle === 'uvls_cell') {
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
    if (w.mountStyle === 'uvls_cell') {
      g.circle(cx, cy, inset * 0.24);
      g.fill({ color: w.color, alpha: 0.72 });
    }
    return;
  }
  const ringR = inset * (w.mountStyle === 'railgun' || w.mountStyle === 'twin_gun' ? 0.62 : 0.52);
  g.circle(cx, cy, ringR);
  g.fill({ color: 0x0f172a, alpha: 0.88 });
  g.stroke({ width: 0.08, color: w.color, alpha: 0.9 });
}

/** Draws rotating weapon silhouette with gun-house and recoil kickback. */
export function drawTurretBarrel(
  g: VectorTarget,
  def: BlockDef,
  cx: number,
  cy: number,
  turretAngleRad: number,
  alpha = 0.98,
  recoilM = 0,
): void {
  const w = def.weapon;
  if (w === undefined || w.mountStyle === 'vls_hatch' || w.mountStyle === 'uvls_cell') return;
  const cos = Math.cos(turretAngleRad);
  const sin = Math.sin(turretAngleRad);
  const px = -sin;
  const py = cos;
  const len = w.barrelLength_M;
  const rx = cx - cos * recoilM;
  const ry = cy - sin * recoilM;

  if (w.mountStyle === 'ciws_dome') {
    g.moveTo(rx + cos * 0.1, ry + sin * 0.1);
    g.lineTo(rx + cos * len, ry + sin * len);
    g.stroke({ width: 0.14, color: w.color, alpha });
    g.circle(cx - cos * 0.12, cy - sin * 0.12, 0.36);
    g.fill({ color: 0xf8fafc, alpha });
    g.stroke({ width: 0.06, color: 0x334155, alpha: alpha * 0.85 });
    return;
  }

  if (w.mountStyle === 'laser_lens') {
    g.circle(cx, cy, 0.38);
    g.fill({ color: 0x0f172a, alpha });
    g.stroke({ width: 0.1, color: w.color, alpha });
    g.moveTo(cx + cos * 0.1, cy + sin * 0.1);
    g.lineTo(cx + cos * len, cy + sin * len);
    g.stroke({ width: 0.18, color: w.color, alpha });
    g.circle(cx + cos * 0.3, cy + sin * 0.3, 0.18);
    g.fill({ color: 0xffffff, alpha });
    return;
  }

  if (w.mountStyle === 'railgun' || w.mountStyle === 'twin_gun') {
    const isRail = w.mountStyle === 'railgun';
    const off = isRail ? 0.16 : 0.15;
    for (const side of [-1, 1] as const) {
      const sx = px * off * side;
      const sy = py * off * side;
      g.moveTo(rx + sx + cos * 0.12, ry + sy + sin * 0.12);
      g.lineTo(rx + sx + cos * len, ry + sy + sin * len);
    }
    g.stroke({ width: isRail ? 0.13 : w.splashRadius_M >= 2.8 ? 0.18 : 0.12, color: isRail ? 0x67e8f9 : w.color, alpha });
    // Angular gun-house turret shield
    const f = 0.36; const bk = 0.44; const hw = isRail ? 0.34 : 0.38;
    g.poly([
      cx + cos * f - px * hw * 0.72, cy + sin * f - py * hw * 0.72,
      cx + cos * f + px * hw * 0.72, cy + sin * f + py * hw * 0.72,
      cx - cos * bk + px * hw, cy - sin * bk + py * hw,
      cx - cos * bk - px * hw, cy - sin * bk - py * hw,
    ]);
    g.fill({ color: 0x1e293b, alpha });
    g.stroke({ width: 0.06, color: isRail ? 0x67e8f9 : 0x94a3b8, alpha: alpha * 0.85 });
    return;
  }

  if (w.mountStyle === 'rocket_pod') {
    g.circle(cx, cy, 0.46);
    g.fill({ color: 0x1e293b, alpha });
    g.stroke({ width: 0.1, color: w.color, alpha });
    g.moveTo(rx + cos * 0.05, ry + sin * 0.05);
    g.lineTo(rx + cos * (len * 0.72), ry + sin * (len * 0.72));
    g.stroke({ width: 0.28, color: w.color, alpha: alpha * 0.85 });
    return;
  }

  if (w.mountStyle === 'torpedo_tubes' || w.mountStyle === 'missile_rack') {
    const rails = w.mountStyle === 'torpedo_tubes' ? [-1, 0, 1] : [-1, 1];
    const rcx = cx - cos * recoilM * 0.4;
    const rcy = cy - sin * recoilM * 0.4;
    for (const side of rails) {
      const sx = px * 0.2 * side;
      const sy = py * 0.2 * side;
      g.moveTo(rcx + sx - cos * 0.35, rcy + sy - sin * 0.35);
      g.lineTo(rcx + sx + cos * 0.58, rcy + sy + sin * 0.58);
    }
    g.stroke({ width: w.mountStyle === 'missile_rack' ? 0.18 : 0.12, color: w.color, alpha });
    g.poly([
      cx + cos * 0.24 - px * 0.34, cy + sin * 0.24 - py * 0.34,
      cx + cos * 0.24 + px * 0.34, cy + sin * 0.24 + py * 0.34,
      cx - cos * 0.3 + px * 0.34, cy - sin * 0.3 + py * 0.34,
      cx - cos * 0.3 - px * 0.34, cy - sin * 0.3 - py * 0.34,
    ]);
    g.stroke({ width: 0.06, color: 0x94a3b8, alpha: alpha * 0.7 });
    return;
  }

  const isHeavy = w.mountStyle === 'deck_gun' && w.splashRadius_M >= 2.5;
  const width = w.mountStyle === 'deck_gun' ? (isHeavy ? 0.26 : 0.2) : 0.16;
  g.moveTo(rx + cos * 0.15, ry + sin * 0.15);
  g.lineTo(rx + cos * len, ry + sin * len);
  g.stroke({ width, color: w.color, alpha });
  const gf = w.mountStyle === 'deck_gun' ? 0.34 : 0.26;
  const gb = w.mountStyle === 'deck_gun' ? 0.4 : 0.32;
  const gw = w.mountStyle === 'deck_gun' ? 0.32 : 0.24;
  g.poly([
    cx + cos * gf - px * gw * 0.68, cy + sin * gf - py * gw * 0.68,
    cx + cos * gf + px * gw * 0.68, cy + sin * gf + py * gw * 0.68,
    cx - cos * gb + px * gw, cy - sin * gb + py * gw,
    cx - cos * gb - px * gw, cy - sin * gb - py * gw,
  ]);
  g.fill({ color: 0x1e293b, alpha });
  g.stroke({ width: 0.06, color: 0x94a3b8, alpha: alpha * 0.8 });
}
