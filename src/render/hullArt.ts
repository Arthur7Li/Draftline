import type { GraphicsContext } from 'pixi.js';
import { getWedgeVertices } from '../data/blocks';
import type { BlockDef, BlockRotation } from '../schemas/block';
import type { FactionVisualTheme } from '../schemas/visualTheme';
import { CELL_SIZE_M } from '../sim/constants';
import { getRotatedFootprint } from '../sim/footprint';
import type { FactionId } from '../sim/shipTypes';
import { getTeamColor } from './factionTheme';
import {
  camoTone,
  computeExposedEdges,
  computeInteriorEdges,
  type HullCell,
  type HullEdge,
} from './hullGeometry';
import { drawGhostBlock } from './vectorShapes';
import { drawBlockEmblem, drawWeaponBase } from './weaponShapes';

export interface HullSlotInput {
  readonly gx: number;
  readonly gy: number;
  readonly effW?: number;
  readonly effH?: number;
  readonly localX_M: number;
  readonly localY_M: number;
  readonly def: BlockDef;
  readonly rotation: BlockRotation;
  readonly alive: boolean;
  readonly hp: number;
  readonly justRegrewS: number;
}

export interface HullArtOptions {
  readonly colorblind: boolean;
  readonly debug: boolean;
}

const cellsScratch: HullCell[] = [];
const exposedScratch: HullEdge[] = [];
const interiorScratch: HullEdge[] = [];

function fillCellPolygon(
  ctx: GraphicsContext,
  shape: BlockDef['shape'],
  rotation: BlockRotation,
  cx: number,
  cy: number,
  halfW: number,
  halfH = halfW,
): void {
  if (shape === 'wedge') {
    const [v0, v1, v2] = getWedgeVertices(halfW, rotation);
    ctx.poly([cx + v0.x, cy + v0.y, cx + v1.x, cy + v1.y, cx + v2.x, cy + v2.y]);
  } else {
    ctx.rect(cx - halfW, cy - halfH, halfW * 2, halfH * 2);
  }
}

function drawCellCamo(
  ctx: GraphicsContext,
  shape: HullSlotInput['def']['shape'],
  rotation: HullSlotInput['rotation'],
  gx: number,
  gy: number,
  cx: number,
  cy: number,
  theme: FactionVisualTheme,
  halfM: number,
): void {
  if (theme.camo === 'none') return;
  const altColor = theme.camoAlt ?? theme.deck;

  if (shape === 'wedge') {
    const tone = camoTone(gx, gy, 0, theme.camo);
    if (tone === 0) return;
    fillCellPolygon(ctx, 'wedge', rotation, cx, cy, halfM);
    ctx.fill({ color: tone === 1 ? altColor : theme.deck, alpha: tone === 1 ? 0.65 : 0.55 });
    return;
  }

  if (theme.camo === 'splinter') {
    const t0 = camoTone(gx, gy, 0, 'splinter');
    const t1 = camoTone(gx, gy, 1, 'splinter');
    const flip = ((gx + gy) & 1) !== 0;
    const x0 = cx - halfM;
    const y0 = cy - halfM;
    const x1 = cx + halfM;
    const y1 = cy + halfM;
    if (t0 !== 0) {
      ctx.poly(flip ? [x0, y0, x1, y0, x0, y1] : [x0, y0, x1, y0, x1, y1]);
      ctx.fill({ color: t0 === 1 ? altColor : theme.deck, alpha: t0 === 1 ? 0.65 : 0.55 });
    }
    if (t1 !== 0) {
      ctx.poly(flip ? [x1, y0, x1, y1, x0, y1] : [x0, y0, x1, y1, x0, y1]);
      ctx.fill({ color: t1 === 1 ? altColor : theme.deck, alpha: t1 === 1 ? 0.65 : 0.55 });
    }
    return;
  }

  const subSize = halfM;
  for (let sx = 0; sx < 2; sx += 1) {
    for (let sy = 0; sy < 2; sy += 1) {
      const tone = camoTone(gx, gy, sx * 2 + sy, theme.camo);
      if (tone === 0) continue;
      ctx.rect(cx - halfM + sx * subSize, cy - halfM + sy * subSize, subSize, subSize);
      ctx.fill({ color: tone === 1 ? altColor : theme.deck, alpha: tone === 1 ? 0.62 : 0.5 });
    }
  }
}

const EDGE_STYLE_CONFIG = {
  slab: { insetM: 0.15, bevelColor: 0x000000, bevelAlpha: 0.24, bevelWidth: 0.14, trimWidth: 0.20, trimCap: 'square', rimWidth: 0.11, rimCap: 'square', rimOffset: 0.15 },
  chined: { insetM: 0.13, bevelColor: 0xffffff, bevelAlpha: 0.18, bevelWidth: 0.08, trimWidth: 0.14, trimCap: 'butt', rimWidth: 0.10, rimCap: 'round', rimOffset: 0.12 },
  rounded: { insetM: 0.12, bevelColor: 0xe2e8f0, bevelAlpha: 0.16, bevelWidth: 0.10, trimWidth: 0.14, trimCap: 'round', rimWidth: 0.10, rimCap: 'round', rimOffset: 0.12 },
} as const;

/** Builds a white hull-only silhouette (tinted per consumer for shadows & hit flashes) with no chevrons/rims. */
export function buildHullShadowContext(ctx: GraphicsContext, slots: readonly HullSlotInput[]): void {
  ctx.clear();
  const halfM = CELL_SIZE_M * 0.5;
  for (let i = 0; i < slots.length; i += 1) {
    const slot = slots[i];
    if (slot === undefined || !slot.alive) continue;
    const fp = getRotatedFootprint(slot.def, slot.rotation);
    const ew = slot.effW ?? fp.effW;
    const eh = slot.effH ?? fp.effH;
    fillCellPolygon(ctx, slot.def.shape, slot.rotation, slot.localX_M, slot.localY_M, ew * halfM + 0.015, eh * halfM + 0.015);
    ctx.fill({ color: 0xffffff, alpha: 1 });
  }
}

/**
 * Builds continuous merged-hull procedural warship art into a GraphicsContext.
 */
export function buildHullContext(
  ctx: GraphicsContext,
  slots: readonly HullSlotInput[],
  theme: FactionVisualTheme,
  team: FactionId,
  opts: HullArtOptions,
): void {
  ctx.clear();
  const halfM = CELL_SIZE_M * 0.5;
  const fillHalf = halfM + 0.015;
  const teamColor = getTeamColor(team, opts.colorblind);

  cellsScratch.length = 0;
  let maxBowX = -Infinity;
  let bowYSum = 0;
  let bowCount = 0;

  // 1. Continuous base hull fills + faction camo
  for (let i = 0; i < slots.length; i += 1) {
    const slot = slots[i];
    if (slot === undefined) continue;
    const fp = getRotatedFootprint(slot.def, slot.rotation);
    const ew = slot.effW ?? fp.effW; const eh = slot.effH ?? fp.effH;
    for (let dx = 0; dx < ew; dx += 1) for (let dy = 0; dy < eh; dy += 1) {
      cellsScratch.push({ gx: slot.gx + dx, gy: slot.gy + dy, shape: slot.def.shape, rotation: slot.rotation, category: slot.def.category, alive: slot.alive });
    }
    if (!slot.alive) continue;
    if (slot.localX_M + ew * halfM > maxBowX + 1e-3) { maxBowX = slot.localX_M + ew * halfM; bowYSum = slot.localY_M; bowCount = 1; }
    else if (Math.abs(slot.localX_M + ew * halfM - maxBowX) <= 1e-3) { bowYSum += slot.localY_M; bowCount += 1; }
    const baseColor = slot.def.category === 'armor' || slot.def.category === 'core' ? theme.deck : theme.hullBase;
    fillCellPolygon(ctx, slot.def.shape, slot.rotation, slot.localX_M, slot.localY_M, ew * halfM + 0.015, eh * halfM + 0.015);
    ctx.fill({ color: baseColor, alpha: 0.98 });
    for (let dx = 0; dx < ew; dx += 1) for (let dy = 0; dy < eh; dy += 1) {
      drawCellCamo(ctx, slot.def.shape, slot.rotation, slot.gx + dx, slot.gy + dy, (slot.gx + dx) * CELL_SIZE_M, (slot.gy + dy) * CELL_SIZE_M, theme, fillHalf);
    }
  }

  // 2. Deck emblems & weapon bases (scaled per multi-cell footprint)
  for (let i = 0; i < slots.length; i += 1) {
    const slot = slots[i];
    if (slot === undefined || !slot.alive) continue;
    const fp = getRotatedFootprint(slot.def, slot.rotation);
    const slotInset = Math.min(slot.effW ?? fp.effW, slot.effH ?? fp.effH) * halfM - 0.08;
    if (slot.def.category === 'turret') {
      drawWeaponBase(ctx, slot.def, slot.localX_M, slot.localY_M, slotInset, slot.rotation);
    } else {
      drawBlockEmblem(ctx, slot.def, slot.rotation, slot.localX_M, slot.localY_M, slotInset, team);
    }
  }

  // 3. Subtle interior deck panel lines
  computeInteriorEdges(cellsScratch, interiorScratch);
  if (interiorScratch.length > 0) {
    ctx.beginPath();
    for (let i = 0; i < interiorScratch.length; i += 1) {
      const e = interiorScratch[i];
      if (e !== undefined) { ctx.moveTo(e.x0, e.y0); ctx.lineTo(e.x1, e.y1); }
    }
    ctx.stroke({ width: 0.06, color: theme.trim, alpha: 0.16 });
  }

  // 4. Heading-invariant inner hull chamfer + 5. Edge-styled outer trim & team IFF rim
  computeExposedEdges(cellsScratch, exposedScratch);
  if (exposedScratch.length > 0) {
    const es = EDGE_STYLE_CONFIG[theme.edgeStyle];

    ctx.beginPath();
    for (let i = 0; i < exposedScratch.length; i += 1) {
      const e = exposedScratch[i];
      if (e !== undefined) {
        ctx.moveTo(e.x0 - e.nx * es.insetM, e.y0 - e.ny * es.insetM);
        ctx.lineTo(e.x1 - e.nx * es.insetM, e.y1 - e.ny * es.insetM);
      }
    }
    ctx.stroke({ width: es.bevelWidth, color: es.bevelColor, alpha: es.bevelAlpha, cap: es.trimCap });

    ctx.beginPath();
    for (let i = 0; i < exposedScratch.length; i += 1) {
      const e = exposedScratch[i];
      if (e !== undefined) { ctx.moveTo(e.x0, e.y0); ctx.lineTo(e.x1, e.y1); }
    }
    ctx.stroke({ width: es.trimWidth, color: theme.trim, alpha: 0.96, cap: es.trimCap });

    ctx.beginPath();
    for (let i = 0; i < exposedScratch.length; i += 1) {
      const e = exposedScratch[i];
      if (e !== undefined) {
        ctx.moveTo(e.x0 + e.nx * es.rimOffset, e.y0 + e.ny * es.rimOffset);
        ctx.lineTo(e.x1 + e.nx * es.rimOffset, e.y1 + e.ny * es.rimOffset);
      }
    }
    ctx.stroke({ width: es.rimWidth, color: teamColor, alpha: 0.88, cap: es.rimCap });
  }

  // 6. Bow IFF chevron
  if (bowCount > 0) {
    const bowX = maxBowX + 0.55;
    const bowY = bowYSum / bowCount;
    ctx.poly([bowX + 0.45, bowY, bowX - 0.18, bowY - 0.36, bowX - 0.04, bowY, bowX - 0.18, bowY + 0.36]);
    ctx.fill({ color: teamColor, alpha: 0.9 });
  }

  // 7. Damage overlays, regrow flash, and debug ghosts
  for (let i = 0; i < slots.length; i += 1) {
    const slot = slots[i];
    if (slot === undefined) continue;
    if (!slot.alive) {
      if (opts.debug) drawGhostBlock(ctx, slot.def, slot.rotation, slot.localX_M, slot.localY_M, halfM);
      continue;
    }
    const fp = getRotatedFootprint(slot.def, slot.rotation);
    const hw = (slot.effW ?? fp.effW) * halfM;
    const hh = (slot.effH ?? fp.effH) * halfM;
    const hpRatio = slot.hp / slot.def.maxHp;
    if (hpRatio > 0 && hpRatio < 0.999) {
      const isWedge = slot.def.shape === 'wedge';
      let cx = slot.localX_M;
      let cy = slot.localY_M;
      if (isWedge) {
        const [v0, v1, v2] = getWedgeVertices(halfM - 0.06, slot.rotation);
        cx += (v0.x + v1.x + v2.x) / 3;
        cy += (v0.y + v1.y + v2.y) / 3;
      }
      if (hpRatio < 0.75) {
        const sev = Math.min(1, (0.75 - hpRatio) / 0.6);
        const h = Math.imul(slot.gx * 73 + 17, slot.gy * 131 + 29) >>> 0;
        const jx = (((h & 0xf) / 15) - 0.5) * 0.52;
        const jy = ((((h >> 4) & 0xf) / 15) - 0.5) * 0.52;
        const sx = isWedge ? cx : cx + jx;
        const sy = isWedge ? cy : cy + jy;
        const r1 = isWedge ? Math.min(0.24, 0.28 * sev) : 0.34 * sev;
        const r2 = isWedge ? r1 * 0.65 : 0.22 * sev;
        ctx.circle(sx, sy, r1);
        ctx.circle(sx - jx * 0.45, sy - jy * 0.45, r2);
        ctx.fill({ color: 0x090d16, alpha: 0.38 + 0.36 * sev });
        if (hpRatio < 0.35) {
          ctx.circle(sx, sy, r2 * 0.72);
          ctx.fill({ color: 0x7c2d12, alpha: 0.35 });
        }
      }
      const dmgAlpha = (1 - hpRatio) * 0.5;
      const c = (halfM - 0.08) * (isWedge ? 0.34 : 0.65);
      fillCellPolygon(ctx, slot.def.shape, slot.rotation, slot.localX_M, slot.localY_M, hw - 0.02, hh - 0.02);
      ctx.fill({ color: 0x020617, alpha: dmgAlpha });
      ctx.beginPath();
      ctx.moveTo(cx - c, cy - c * 0.4);
      ctx.lineTo(cx - c * 0.1, cy + c * 0.15);
      ctx.lineTo(cx + c * 0.8, cy - c * 0.6);
      ctx.stroke({ width: 0.08, color: 0xf87171, alpha: 0.4 + (1 - hpRatio) * 0.5 });
    }
    if (slot.justRegrewS > 0) {
      fillCellPolygon(ctx, slot.def.shape, slot.rotation, slot.localX_M, slot.localY_M, hw - 0.06, hh - 0.06);
      ctx.stroke({ width: 0.14, color: 0x67e8f9, alpha: 0.92 });
    }
  }
}
