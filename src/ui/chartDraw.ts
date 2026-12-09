import { getFactionPack } from '../data/blocks';
import type { ReadonlyCameraView } from '../render/viewport';
import type { PortType } from '../schemas/campaign';
import type { ReadonlyShipView } from '../sim/shipTypes';
import type {
  ReadonlyArenaBounds,
  ReadonlyFleetBlipView,
  ReadonlyObstacleView,
  ReadonlyPortView,
  ReadonlyShoalView,
  ReadonlySkirmishBlipView,
} from '../sim/worldTypes';

export interface ChartViewState {
  readonly zoom: number;
  readonly panX_M: number;
  readonly panY_M: number;
  readonly selectedPortId: string | null;
}

export interface ChartDrawInput {
  readonly bounds: ReadonlyArenaBounds | null;
  readonly obstacles: readonly ReadonlyObstacleView[];
  readonly ports: readonly ReadonlyPortView[];
  readonly shoals: readonly ReadonlyShoalView[];
  readonly ships: readonly ReadonlyShipView[];
  readonly fleetBlips: readonly ReadonlyFleetBlipView[];
  readonly skirmishBlips: readonly ReadonlySkirmishBlipView[];
  readonly flagship: ReadonlyShipView | null;
  readonly wreckBuoy: { readonly x_M: number; readonly y_M: number; readonly valueR: number } | null;
  readonly camera: ReadonlyCameraView;
}

export function getChartTransform(size: number, pad: number, bounds: ReadonlyArenaBounds, view: ChartViewState, expanded: boolean) {
  const maxHalf = Math.max(bounds.halfWidth_M, bounds.halfHeight_M);
  const zoom = expanded ? view.zoom : 1;
  const cx_M = expanded ? view.panX_M : 0;
  const cy_M = expanded ? view.panY_M : 0;
  const scale = ((size - pad * 2) / (maxHalf * 2)) * zoom;
  return { scale, cx_M, cy_M, toPx: (x: number, y: number): [number, number] => [size * 0.5 + (x - cx_M) * scale, size * 0.5 + (y - cy_M) * scale] };
}

export function drawPortIcon(ctx: CanvasRenderingContext2D, px: number, py: number, r: number, type: PortType): void {
  ctx.beginPath();
  if (type === 'defense') {
    ctx.rect(px - r, py - r, r * 2, r * 2);
  } else if (type === 'trade') {
    ctx.moveTo(px, py - r * 1.15); ctx.lineTo(px + r * 1.15, py);
    ctx.lineTo(px, py + r * 1.15); ctx.lineTo(px - r * 1.15, py); ctx.closePath();
  } else if (type === 'shipyard') {
    ctx.moveTo(px, py - r * 1.2); ctx.lineTo(px + r * 1.1, py + r); ctx.lineTo(px - r * 1.1, py + r); ctx.closePath();
  } else {
    ctx.arc(px, py, r * 1.15, 0, Math.PI * 2);
    ctx.moveTo(px + r * 0.55, py);
    ctx.arc(px, py, r * 0.55, 0, Math.PI * 2);
  }
}

export function drawChartCanvas(canvas: HTMLCanvasElement, props: ChartDrawInput, view: ChartViewState, isExpanded: boolean): void {
  const ctx = canvas.getContext('2d');
  if (ctx === null || props.bounds === null) return;
  const size = canvas.width; const pad = isExpanded ? 20 : 8;
  const hw = props.bounds.halfWidth_M; const hh = props.bounds.halfHeight_M;
  const { scale, toPx } = getChartTransform(size, pad, props.bounds, view, isExpanded);
  ctx.fillStyle = '#040c15'; ctx.fillRect(0, 0, size, size);

  const [ox, oy] = toPx(0, 0);
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.1)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(0, oy); ctx.lineTo(size, oy); ctx.moveTo(ox, 0); ctx.lineTo(ox, size); ctx.stroke();

  if (isExpanded) {
    for (const frac of [0.36, 0.68]) {
      ctx.beginPath(); ctx.arc(ox, oy, hw * frac * scale, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)'; ctx.lineWidth = 1; ctx.stroke();
    }
  }
  const [bx0, by0] = toPx(-hw, -hh);
  ctx.strokeStyle = '#245075'; ctx.lineWidth = 1; ctx.strokeRect(bx0, by0, hw * 2 * scale, hh * 2 * scale);

  drawChartEntities(ctx, props, scale, toPx, view, isExpanded);
}

export function drawChartEntities(
  ctx: CanvasRenderingContext2D,
  props: ChartDrawInput,
  scale: number,
  toPx: (x: number, y: number) => [number, number],
  view: ChartViewState,
  isExpanded: boolean,
): void {

  ctx.fillStyle = '#1a3044';
  ctx.strokeStyle = 'rgba(103, 232, 249, 0.25)';
  ctx.lineWidth = 0.8;
  for (let i = 0; i < props.obstacles.length; i += 1) {
    const obs = props.obstacles[i];
    if (obs === undefined) continue;
    const [oox, ooy] = toPx(obs.x_M, obs.y_M);
    ctx.beginPath(); ctx.arc(oox, ooy, Math.max(1.1, obs.radius_M * scale), 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(52, 211, 153, 0.65)';
  for (let i = 0; i < props.shoals.length; i += 1) {
    const sh = props.shoals[i];
    if (sh === undefined) continue;
    const [sx, sy] = toPx(sh.x_M, sh.y_M);
    ctx.beginPath(); ctx.arc(sx, sy, isExpanded ? 2.1 : 1.3, 0, Math.PI * 2); ctx.fill();
  }
  for (let i = 0; i < props.ports.length; i += 1) {
    const port = props.ports[i];
    if (port === undefined) continue;
    const [px, py] = toPx(port.x_M, port.y_M);
    const col = port.faction === 'player' ? '#38bdf8' : port.faction === 'neutral' ? '#f59e0b' : '#ef4444';
    const isSelected = isExpanded && view.selectedPortId === port.id;
    const r = Math.max(isExpanded ? 4.2 : 2.8, port.radius_M * scale);
    drawPortIcon(ctx, px, py, r, port.portType);
    ctx.fillStyle = `${col}26`; ctx.fill();
    ctx.strokeStyle = isSelected ? '#ffffff' : col;
    ctx.lineWidth = isSelected ? 2 : port.isHomePort ? 1.8 : 1.1; ctx.stroke();
    ctx.fillStyle = `#${getFactionPack(port.arsenalFaction).meta.accentColor.toString(16).padStart(6, '0')}`;
    ctx.beginPath(); ctx.arc(px, py, isExpanded ? 1.8 : 1.2, 0, Math.PI * 2); ctx.fill();
    if (isExpanded && (view.zoom >= 1.4 || port.isHomePort || port.faction === 'player' || isSelected)) {
      ctx.fillStyle = isSelected ? '#ffffff' : '#cbd5e1'; ctx.font = '10px monospace';
      ctx.fillText(`${port.name} T${port.tier}`, px + 7, py + 3);
    }
  }

  // Off-screen skirmish pulse rings
  for (let i = 0; i < props.skirmishBlips.length; i += 1) {
    const sk = props.skirmishBlips[i];
    if (sk === undefined) continue;
    const [sx, sy] = toPx(sk.x_M, sk.y_M);
    const alpha = Math.max(0.15, 1 - sk.ageS / sk.durationS);
    ctx.strokeStyle = `rgba(251, 146, 60, ${alpha.toFixed(2)})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(sx, sy, (isExpanded ? 5 : 3) + (sk.ageS / sk.durationS) * 8, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (props.wreckBuoy !== null) {
    const [wx, wy] = toPx(props.wreckBuoy.x_M, props.wreckBuoy.y_M);
    ctx.strokeStyle = '#fb923c'; ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(wx - 4, wy - 4); ctx.lineTo(wx + 4, wy + 4);
    ctx.moveTo(wx + 4, wy - 4); ctx.lineTo(wx - 4, wy + 4);
    ctx.stroke();
  }

  for (let i = 0; i < props.fleetBlips.length; i += 1) {
    const b = props.fleetBlips[i];
    if (b === undefined) continue;
    const [fx, fy] = toPx(b.x_M, b.y_M);
    if (b.isGrandArmada) {
      if (b.targetX_M !== null && b.targetY_M !== null) {
        const [tx, ty] = toPx(b.targetX_M, b.targetY_M);
        ctx.save(); ctx.setLineDash([5, 3]); ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
        ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(tx, ty); ctx.stroke(); ctx.restore();
      }
      const r = isExpanded ? 7.2 : 4.8;
      ctx.fillStyle = '#ef4444'; ctx.strokeStyle = '#facc15'; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.moveTo(fx, fy - r); ctx.lineTo(fx + r, fy); ctx.lineTo(fx, fy + r); ctx.lineTo(fx - r, fy); ctx.closePath();
      ctx.fill(); ctx.stroke();
    } else if (b.missionType === 'counter_attack' || b.missionType === 'assault') {
      if (b.targetX_M !== null && b.targetY_M !== null) {
        const [tx, ty] = toPx(b.targetX_M, b.targetY_M);
        ctx.save(); ctx.setLineDash([4, 3]);
        ctx.strokeStyle = b.faction === 'player' ? 'rgba(56, 189, 248, 0.55)' : 'rgba(244, 63, 94, 0.72)';
        ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(tx, ty); ctx.stroke(); ctx.restore();
      }
      ctx.fillStyle = b.faction === 'player' ? '#38bdf8' : '#f43f5e';
      const r = isExpanded ? 4.8 : 3.2;
      ctx.beginPath(); ctx.moveTo(fx, fy - r); ctx.lineTo(fx + r, fy + r); ctx.lineTo(fx - r, fy + r); ctx.closePath(); ctx.fill();
    } else if (b.missionType === 'harvester' || b.missionType === 'convoy') {
      if (isExpanded && b.missionType === 'convoy' && b.targetX_M !== null && b.targetY_M !== null) {
        const [tx, ty] = toPx(b.targetX_M, b.targetY_M);
        ctx.save(); ctx.setLineDash([2, 3]); ctx.strokeStyle = 'rgba(251, 191, 36, 0.42)';
        ctx.lineWidth = 0.9; ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(tx, ty); ctx.stroke(); ctx.restore();
      }
      ctx.fillStyle = b.missionType === 'convoy' ? '#fbbf24' : (b.faction === 'player' ? '#2dd4bf' : '#fb7185');
      ctx.fillRect(fx - 1.8, fy - 1.8, 3.6, 3.6);
    } else if (b.isElite) {
      ctx.fillStyle = b.active ? '#facc15' : '#ca8a04';
      const r = isExpanded ? 4.5 : 3;
      ctx.beginPath(); ctx.moveTo(fx, fy - r); ctx.lineTo(fx + r, fy); ctx.lineTo(fx, fy + r); ctx.lineTo(fx - r, fy); ctx.closePath(); ctx.fill();
    } else if (!b.active) {
      ctx.fillStyle = b.faction === 'player' ? 'rgba(56, 189, 248, 0.45)' : 'rgba(248, 113, 113, 0.45)';
      ctx.beginPath(); ctx.arc(fx, fy, 1.7, 0, Math.PI * 2); ctx.fill();
    }
  }

  for (let i = 0; i < props.ships.length; i += 1) {
    const s = props.ships[i];
    if (s === undefined) continue;
    const [sx, sy] = toPx(s.x_M, s.y_M);
    ctx.fillStyle = s.id === props.flagship?.id ? '#67e8f9' : s.faction === 'player' ? '#38bdf8' : '#ef4444';
    ctx.beginPath(); ctx.arc(sx, sy, s.id === props.flagship?.id ? 3.2 : 2.1, 0, Math.PI * 2); ctx.fill();
  }

  const viewW_M = props.camera.viewportWidthPx / Math.max(0.5, props.camera.pixelsPerMeter);
  const viewH_M = props.camera.viewportHeightPx / Math.max(0.5, props.camera.pixelsPerMeter);
  const [vx0, vy0] = toPx(props.camera.centerX_M - viewW_M * 0.5, props.camera.centerY_M - viewH_M * 0.5);
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)'; ctx.lineWidth = 1;
  ctx.strokeRect(vx0, vy0, viewW_M * scale, viewH_M * scale);
}
