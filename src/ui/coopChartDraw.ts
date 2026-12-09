import { getFactionPack } from '../data/blocks';
import type { CoopDiscoveredChunkInfo } from '../net/clientWorldState';
import { COOP_CHUNK_SIZE_M, type CoopPingKind, type CoopPlayerPublicView, type CoopTacticalPing } from '../schemas/coop';
import { drawChartEntities, type ChartDrawInput, type ChartViewState } from './chartDraw';

export interface CoopChartExtra {
  readonly players?: readonly CoopPlayerPublicView[];
  readonly pings?: readonly CoopTacticalPing[];
  readonly discoveredChunks?: readonly CoopDiscoveredChunkInfo[];
  readonly localPlayerId?: string;
}

const PING_CSS: Readonly<Record<CoopPingKind, string>> = {
  attack: '#ef4444',
  defend: '#f59e0b',
  rally: '#22d3ee',
};

const CORNER_RADAR_HALF_M = 1100;

export function getCoopChartBounds(chunks: readonly CoopDiscoveredChunkInfo[]): {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
} {
  let minCx = -1;
  let maxCx = 1;
  let minCy = -1;
  let maxCy = 1;
  for (const c of chunks) {
    if (c.cx < minCx) minCx = c.cx;
    if (c.cx > maxCx) maxCx = c.cx;
    if (c.cy < minCy) minCy = c.cy;
    if (c.cy > maxCy) maxCy = c.cy;
  }
  const half = COOP_CHUNK_SIZE_M * 0.5;
  return {
    minX: minCx * COOP_CHUNK_SIZE_M - half,
    maxX: maxCx * COOP_CHUNK_SIZE_M + half,
    minY: minCy * COOP_CHUNK_SIZE_M - half,
    maxY: maxCy * COOP_CHUNK_SIZE_M + half,
  };
}

export function getCoopChartTransform(
  size: number,
  pad: number,
  props: ChartDrawInput,
  extra: CoopChartExtra,
  view: ChartViewState,
  expanded: boolean,
) {
  if (!expanded) {
    const cx_M = props.flagship?.x_M ?? props.camera.centerX_M;
    const cy_M = props.flagship?.y_M ?? props.camera.centerY_M;
    const scale = (size - pad * 2) / (CORNER_RADAR_HALF_M * 2);
    return {
      scale,
      cx_M,
      cy_M,
      toPx: (x: number, y: number): [number, number] => [size * 0.5 + (x - cx_M) * scale, size * 0.5 + (y - cy_M) * scale],
    };
  }
  const b = getCoopChartBounds(extra.discoveredChunks ?? []);
  const span = Math.max(b.maxX - b.minX, b.maxY - b.minY, COOP_CHUNK_SIZE_M * 2.5);
  const cx_M = (b.minX + b.maxX) * 0.5 + view.panX_M;
  const cy_M = (b.minY + b.maxY) * 0.5 + view.panY_M;
  const scale = ((size - pad * 2) / span) * view.zoom;
  return {
    scale,
    cx_M,
    cy_M,
    toPx: (x: number, y: number): [number, number] => [size * 0.5 + (x - cx_M) * scale, size * 0.5 + (y - cy_M) * scale],
  };
}

export function drawCoopChartCanvas(
  canvas: HTMLCanvasElement,
  props: ChartDrawInput,
  extra: CoopChartExtra,
  view: ChartViewState,
  isExpanded: boolean,
): void {
  const ctx = canvas.getContext('2d');
  if (ctx === null) return;
  const size = canvas.width;
  const pad = isExpanded ? 20 : 8;
  const { scale, toPx } = getCoopChartTransform(size, pad, props, extra, view, isExpanded);

  // Fog-of-war deep void background
  ctx.fillStyle = isExpanded ? '#02070d' : '#040c15';
  ctx.fillRect(0, 0, size, size);

  const chunks = extra.discoveredChunks ?? [];
  const halfChunk = COOP_CHUNK_SIZE_M * 0.5;
  const chunkPx = COOP_CHUNK_SIZE_M * scale;

  // Discovered 2x2 km Voronoi biome chunks lift the fog-of-war
  for (const ch of chunks) {
    const cxM = ch.cx * COOP_CHUNK_SIZE_M;
    const cyM = ch.cy * COOP_CHUNK_SIZE_M;
    const [x0, y0] = toPx(cxM - halfChunk, cyM - halfChunk);
    const accent = getFactionPack(ch.biomeFaction).meta.accentColor;
    const r = (accent >> 16) & 0xff;
    const g = (accent >> 8) & 0xff;
    const b = accent & 0xff;
    ctx.fillStyle = `rgba(${Math.round(r * 0.25 + 6)}, ${Math.round(g * 0.25 + 16)}, ${Math.round(b * 0.25 + 26)}, 0.72)`;
    ctx.fillRect(x0, y0, chunkPx, chunkPx);
    if (isExpanded) {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = 0.75;
      ctx.strokeRect(x0, y0, chunkPx, chunkPx);
    }
  }

  // Threat rings (2.5 km & 8 km) + origin axes
  const [ox, oy] = toPx(0, 0);
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.12)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, oy); ctx.lineTo(size, oy);
  ctx.moveTo(ox, 0); ctx.lineTo(ox, size);
  ctx.stroke();

  if (isExpanded) {
    ctx.save();
    ctx.setLineDash([4, 4]);
    for (const [radiusM, col] of [[2500, 'rgba(56, 189, 248, 0.28)'], [8000, 'rgba(248, 113, 113, 0.28)']] as const) {
      ctx.beginPath();
      ctx.arc(ox, oy, radiusM * scale, 0, Math.PI * 2);
      ctx.strokeStyle = col;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.restore();
  } else {
    for (const ringM of [450, 900]) {
      ctx.beginPath();
      ctx.arc(size * 0.5, size * 0.5, ringM * scale, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
      ctx.stroke();
    }
  }

  drawChartEntities(ctx, props, scale, toPx, view, isExpanded);

  // Teammate squadron markers + callsigns
  for (const p of extra.players ?? []) {
    if (!p.online) continue;
    const [px, py] = toPx(p.x_M, p.y_M);
    const col = `#${p.colorHex.toString(16).padStart(6, '0')}`;
    const isSelf = p.playerId === extra.localPlayerId;
    ctx.fillStyle = col;
    ctx.strokeStyle = '#020617';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(px, py, isSelf ? 4 : 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (isExpanded) {
      ctx.fillStyle = col;
      ctx.font = 'bold 10px monospace';
      ctx.fillText(p.inDrydock ? `${p.callsign} [D]` : p.callsign, px + 6, py - 4);
    }
  }

  // Tactical Pings
  for (const ping of extra.pings ?? []) {
    const [px, py] = toPx(ping.x_M, ping.y_M);
    const col = PING_CSS[ping.kind];
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(px, py, isExpanded ? 7 : 4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(px, py, 2, 0, Math.PI * 2);
    ctx.fill();
    if (isExpanded) {
      ctx.font = 'bold 9px monospace';
      ctx.fillText(ping.kind.toUpperCase(), px + 8, py + 3);
    }
  }
}
