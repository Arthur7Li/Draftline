import type { BlockDef, BlockRotation } from '../schemas/block';
import { getRotatedFootprint } from '../sim/footprint';
import { drawBlockEmblem, type VectorTarget } from './blockEmblems';

export { drawBlockEmblem, type VectorTarget };

/** Draws static turret deck ring, 4x4/2x2 VLS/UVLS hatch matrices, or 3x1 spinal mounting rails. */
export function drawWeaponBase(
  g: VectorTarget,
  def: BlockDef,
  cx: number,
  cy: number,
  inset: number,
  rotation: BlockRotation = 0,
): void {
  const w = def.weapon;
  if (w === undefined) return;
  const isBank = def.gridW >= 2 && def.gridH >= 2;
  const isSpinal = def.gridW >= 3 || def.gridH >= 3;

  if (w.mountStyle === 'vls_hatch' || w.mountStyle === 'uvls_cell') {
    const grid = isBank ? 4 : 2;
    const step = (inset * 1.72) / grid;
    const cell = step * 0.72;
    const start = -(grid - 1) * step * 0.5;
    for (let ix = 0; ix < grid; ix += 1) {
      for (let iy = 0; iy < grid; iy += 1) {
        g.rect(cx + start + ix * step - cell * 0.5, cy + start + iy * step - cell * 0.5, cell, cell);
      }
    }
    g.fill({ color: 0x0f172a, alpha: 0.92 });
    g.stroke({ width: isBank ? 0.06 : 0.07, color: w.color, alpha: 0.92 });
    if (w.mountStyle === 'uvls_cell') {
      g.circle(cx, cy, inset * (isBank ? 0.34 : 0.24));
      g.stroke({ width: isBank ? 0.1 : 0.07, color: w.color, alpha: 0.85 });
      g.circle(cx, cy, inset * (isBank ? 0.18 : 0.16));
      g.fill({ color: w.color, alpha: 0.78 });
    }
    return;
  }

  if (isSpinal) {
    const { effW, effH } = getRotatedFootprint(def, rotation);
    const vertical = effH > effW;
    const trackHW = effW * inset * (vertical ? 0.42 : 0.92);
    const trackHH = effH * inset * (vertical ? 0.92 : 0.42);
    g.rect(cx - trackHW, cy - trackHH, trackHW * 2, trackHH * 2);
    g.fill({ color: 0x09131f, alpha: 0.88 });
    g.stroke({ width: 0.09, color: w.color, alpha: 0.78 });
  }

  const ringR = inset * (isBank ? 0.74 : w.mountStyle === 'railgun' || w.mountStyle === 'twin_gun' ? 0.62 : 0.52);
  g.circle(cx, cy, ringR);
  g.fill({ color: 0x0f172a, alpha: 0.88 });
  g.stroke({ width: isBank ? 0.11 : 0.08, color: w.color, alpha: 0.92 });
}

/** Draws rotating weapon silhouette with gun-house, multi-cell scaling, and recoil kickback. */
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
  const isBank = def.gridW >= 2 && def.gridH >= 2;
  const isSpinal = def.gridW >= 3 || def.gridH >= 3;
  const footScale = isBank ? 1.55 : isSpinal ? 1.32 : 1.0;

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
    const isTriple = !isRail && w.salvoCount >= 3;
    const offsets: readonly number[] = isTriple ? [-1, 0, 1] : [-1, 1];
    const spacing = (isRail ? 0.16 : isTriple ? 0.22 : 0.15) * footScale;
    for (const side of offsets) {
      const sx = px * spacing * side;
      const sy = py * spacing * side;
      g.moveTo(rx + sx + cos * 0.12, ry + sy + sin * 0.12);
      g.lineTo(rx + sx + cos * len, ry + sy + sin * len);
    }
    const barWidth = (isRail ? 0.13 : w.splashRadius_M >= 2.8 ? 0.18 : 0.12) * (isBank ? 1.35 : isSpinal ? 1.18 : 1);
    g.stroke({ width: barWidth, color: isRail ? 0x67e8f9 : w.color, alpha });
    if (isRail && isSpinal) {
      for (const frac of [0.42, 0.72] as const) {
        const tx = rx + cos * len * frac;
        const ty = ry + sin * len * frac;
        const hwC = spacing * 1.45;
        g.moveTo(tx - px * hwC, ty - py * hwC);
        g.lineTo(tx + px * hwC, ty + py * hwC);
      }
      g.stroke({ width: 0.12, color: 0xffffff, alpha: alpha * 0.8 });
    }
    const f = 0.36 * footScale;
    const bk = 0.44 * footScale;
    const hw = (isRail ? 0.34 : isTriple ? 0.46 : 0.38) * footScale;
    g.poly([
      cx + cos * f - px * hw * 0.72, cy + sin * f - py * hw * 0.72,
      cx + cos * f + px * hw * 0.72, cy + sin * f + py * hw * 0.72,
      cx - cos * bk + px * hw, cy - sin * bk + py * hw,
      cx - cos * bk - px * hw, cy - sin * bk - py * hw,
    ]);
    g.fill({ color: 0x1e293b, alpha });
    g.stroke({ width: 0.06 * footScale, color: isRail ? 0x67e8f9 : 0x94a3b8, alpha: alpha * 0.88 });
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
    const rails: readonly number[] = w.mountStyle === 'missile_rack' && isBank
      ? [-1.5, -0.5, 0.5, 1.5]
      : w.mountStyle === 'torpedo_tubes' ? [-1, 0, 1] : [-1, 1];
    const spacing = w.mountStyle === 'missile_rack' && isBank ? 0.36 : 0.2;
    const rcx = cx - cos * recoilM * 0.4;
    const rcy = cy - sin * recoilM * 0.4;
    const bLen = isBank ? 0.98 : 0.58;
    const bBack = isBank ? 0.88 : 0.35;
    for (const side of rails) {
      const sx = px * spacing * side;
      const sy = py * spacing * side;
      g.moveTo(rcx + sx - cos * bBack, rcy + sy - sin * bBack);
      g.lineTo(rcx + sx + cos * bLen, rcy + sy + sin * bLen);
    }
    g.stroke({ width: w.mountStyle === 'missile_rack' ? (isBank ? 0.26 : 0.18) : 0.12, color: w.color, alpha });
    const bxF = isBank ? 0.65 : 0.24;
    const bxB = isBank ? 0.78 : 0.3;
    const bxW = isBank ? 0.78 : 0.34;
    g.poly([
      cx + cos * bxF - px * bxW, cy + sin * bxF - py * bxW,
      cx + cos * bxF + px * bxW, cy + sin * bxF + py * bxW,
      cx - cos * bxB + px * bxW, cy - sin * bxB + py * bxW,
      cx - cos * bxB - px * bxW, cy - sin * bxB - py * bxW,
    ]);
    g.stroke({ width: isBank ? 0.09 : 0.06, color: 0x94a3b8, alpha: alpha * 0.78 });
    return;
  }

  const isHeavy = w.mountStyle === 'deck_gun' && w.splashRadius_M >= 2.5;
  const width = (w.mountStyle === 'deck_gun' ? (isHeavy ? 0.26 : 0.2) : 0.16) * footScale;
  g.moveTo(rx + cos * 0.15, ry + sin * 0.15);
  g.lineTo(rx + cos * len, ry + sin * len);
  g.stroke({ width, color: w.color, alpha });
  const gf = (w.mountStyle === 'deck_gun' ? 0.34 : 0.26) * footScale;
  const gb = (w.mountStyle === 'deck_gun' ? 0.4 : 0.32) * footScale;
  const gw = (w.mountStyle === 'deck_gun' ? 0.32 : 0.24) * footScale;
  g.poly([
    cx + cos * gf - px * gw * 0.68, cy + sin * gf - py * gw * 0.68,
    cx + cos * gf + px * gw * 0.68, cy + sin * gf + py * gw * 0.68,
    cx - cos * gb + px * gw, cy - sin * gb + py * gw,
    cx - cos * gb - px * gw, cy - sin * gb - py * gw,
  ]);
  g.fill({ color: 0x1e293b, alpha });
  g.stroke({ width: 0.06, color: 0x94a3b8, alpha: alpha * 0.8 });
}
