import { useEffect, useRef, useState } from 'react';
import type { ReadonlyCameraView } from '../render/viewport';
import type { ReadonlyShipView } from '../sim/shipTypes';
import type {
  ReadonlyArenaBounds,
  ReadonlyFleetBlipView,
  ReadonlyObstacleView,
  ReadonlyPortView,
  ReadonlyShoalView,
  TheaterAlertLevel,
} from '../sim/worldTypes';

const ALERT_BADGES: Readonly<Record<TheaterAlertLevel, { readonly label: string; readonly cls: string }>> = {
  0: { label: 'CALM', cls: 'border-slate-700 bg-slate-900 text-slate-300' },
  1: { label: 'ELEVATED', cls: 'border-amber-600/70 bg-amber-950/70 text-amber-300' },
  2: { label: 'HIGH ALERT', cls: 'border-orange-500/70 bg-orange-950/70 text-orange-300' },
  3: { label: 'MOBILIZED', cls: 'border-red-500/80 bg-red-950/80 text-red-200' },
};

interface CampaignMinimapProps {
  readonly bounds: ReadonlyArenaBounds | null;
  readonly obstacles: readonly ReadonlyObstacleView[];
  readonly ports: readonly ReadonlyPortView[];
  readonly shoals: readonly ReadonlyShoalView[];
  readonly ships: readonly ReadonlyShipView[];
  readonly fleetBlips: readonly ReadonlyFleetBlipView[];
  readonly flagship: ReadonlyShipView | null;
  readonly wreckBuoy: { readonly x_M: number; readonly y_M: number; readonly valueR: number } | null;
  readonly theaterAlert?: TheaterAlertLevel;
  readonly camera: ReadonlyCameraView;
  readonly expanded: boolean;
  readonly onToggleExpanded: () => void;
  readonly onFastTransitPort: (portId: string) => void;
}

interface ChartViewState {
  readonly zoom: number;
  readonly panX_M: number;
  readonly panY_M: number;
  readonly selectedPortId: string | null;
}

function getTransform(size: number, pad: number, bounds: ReadonlyArenaBounds, view: ChartViewState, expanded: boolean) {
  const maxHalf = Math.max(bounds.halfWidth_M, bounds.halfHeight_M);
  const zoom = expanded ? view.zoom : 1;
  const cx_M = expanded ? view.panX_M : 0; const cy_M = expanded ? view.panY_M : 0;
  const scale = ((size - pad * 2) / (maxHalf * 2)) * zoom;
  return { scale, cx_M, cy_M, toPx: (x: number, y: number): [number, number] => [size * 0.5 + (x - cx_M) * scale, size * 0.5 + (y - cy_M) * scale] };
}

function drawChartCanvas(canvas: HTMLCanvasElement, props: CampaignMinimapProps, view: ChartViewState, isExpanded: boolean): void {
  const ctx = canvas.getContext('2d');
  if (ctx === null || props.bounds === null) return;
  const size = canvas.width; const pad = isExpanded ? 20 : 8;
  const hw = props.bounds.halfWidth_M; const hh = props.bounds.halfHeight_M;
  const { scale, toPx } = getTransform(size, pad, props.bounds, view, isExpanded);
  ctx.fillStyle = '#050d16'; ctx.fillRect(0, 0, size, size);

  if (isExpanded) {
    const [ox, oy] = toPx(0, 0);
    for (const frac of [0.36, 0.68]) {
      ctx.beginPath(); ctx.arc(ox, oy, hw * frac * scale, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)'; ctx.lineWidth = 1; ctx.stroke();
    }
  }
  const [bx0, by0] = toPx(-hw, -hh);
  ctx.strokeStyle = '#1e3a5f'; ctx.lineWidth = 1; ctx.strokeRect(bx0, by0, hw * 2 * scale, hh * 2 * scale);

  ctx.fillStyle = '#334155';
  for (let i = 0; i < props.obstacles.length; i += 1) {
    const obs = props.obstacles[i];
    if (obs === undefined) continue;
    const [ox, oy] = toPx(obs.x_M, obs.y_M);
    ctx.beginPath(); ctx.arc(ox, oy, Math.max(1.1, obs.radius_M * scale), 0, Math.PI * 2); ctx.fill();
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
    ctx.beginPath(); ctx.arc(px, py, Math.max(isExpanded ? 4 : 2.8, port.radius_M * scale), 0, Math.PI * 2);
    ctx.fillStyle = `${col}26`; ctx.fill();
    ctx.strokeStyle = isSelected ? '#ffffff' : col;
    ctx.lineWidth = isSelected ? 2 : port.isHomePort ? 1.8 : 1; ctx.stroke();
    if (isExpanded && (view.zoom >= 1.5 || port.isHomePort || port.faction === 'player' || isSelected)) {
      ctx.fillStyle = isSelected ? '#ffffff' : '#cbd5e1'; ctx.font = '10px monospace'; ctx.fillText(port.name, px + 7, py + 3);
    }
  }

  // Hardcore Wreck Recovery Buoy
  if (props.wreckBuoy !== null) {
    const [wx, wy] = toPx(props.wreckBuoy.x_M, props.wreckBuoy.y_M);
    ctx.strokeStyle = '#fb923c';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(wx - 4, wy - 4); ctx.lineTo(wx + 4, wy + 4);
    ctx.moveTo(wx + 4, wy - 4); ctx.lineTo(wx - 4, wy + 4);
    ctx.stroke();
  }

  // Fleet Blips
  for (let i = 0; i < props.fleetBlips.length; i += 1) {
    const b = props.fleetBlips[i];
    if (b === undefined) continue;
    const [fx, fy] = toPx(b.x_M, b.y_M);
    if (b.missionType === 'counter_attack') {
      if (b.targetX_M !== null && b.targetY_M !== null) {
        const [tx, ty] = toPx(b.targetX_M, b.targetY_M);
        ctx.save(); ctx.setLineDash([4, 3]); ctx.strokeStyle = 'rgba(244, 63, 94, 0.72)'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(tx, ty); ctx.stroke(); ctx.restore();
      }
      ctx.fillStyle = '#f43f5e';
      const r = isExpanded ? 5.2 : 3.5;
      ctx.beginPath(); ctx.moveTo(fx, fy - r); ctx.lineTo(fx + r, fy + r); ctx.lineTo(fx - r, fy + r); ctx.closePath(); ctx.fill();
    } else if (b.isElite) {
      ctx.fillStyle = b.active ? '#facc15' : '#ca8a04';
      const r = isExpanded ? 4.5 : 3;
      ctx.beginPath(); ctx.moveTo(fx, fy - r); ctx.lineTo(fx + r, fy); ctx.lineTo(fx, fy + r); ctx.lineTo(fx - r, fy); ctx.closePath(); ctx.fill();
    } else if (!b.active) {
      ctx.fillStyle = b.faction === 'player' ? 'rgba(56, 189, 248, 0.45)' : 'rgba(248, 113, 113, 0.45)';
      ctx.beginPath(); ctx.arc(fx, fy, 1.7, 0, Math.PI * 2); ctx.fill();
    }
  }

  // Active Ships
  for (let i = 0; i < props.ships.length; i += 1) {
    const s = props.ships[i];
    if (s === undefined) continue;
    const [sx, sy] = toPx(s.x_M, s.y_M);
    ctx.fillStyle = s.id === props.flagship?.id ? '#67e8f9' : s.faction === 'player' ? '#38bdf8' : '#ef4444';
    ctx.beginPath(); ctx.arc(sx, sy, s.id === props.flagship?.id ? 3.2 : 2.1, 0, Math.PI * 2); ctx.fill();
  }

  // Viewport rect
  const viewW_M = props.camera.viewportWidthPx / Math.max(0.5, props.camera.pixelsPerMeter);
  const viewH_M = props.camera.viewportHeightPx / Math.max(0.5, props.camera.pixelsPerMeter);
  const [vx0, vy0] = toPx(props.camera.centerX_M - viewW_M * 0.5, props.camera.centerY_M - viewH_M * 0.5);
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
  ctx.lineWidth = 1;
  ctx.strokeRect(vx0, vy0, viewW_M * scale, viewH_M * scale);
}

export function CampaignMinimap(props: CampaignMinimapProps) {
  const miniRef = useRef<HTMLCanvasElement | null>(null);
  const fullRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<{ active: boolean; moved: boolean; lx: number; ly: number }>({ active: false, moved: false, lx: 0, ly: 0 });
  const [view, setView] = useState<ChartViewState>({ zoom: 1, panX_M: 0, panY_M: 0, selectedPortId: null });

  useEffect(() => {
    if (miniRef.current !== null) drawChartCanvas(miniRef.current, props, view, false);
    if (props.expanded && fullRef.current !== null) drawChartCanvas(fullRef.current, props, view, true);
  }, [props, view]);

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
    setView((v) => ({ ...v, zoom: Math.min(6, Math.max(1, v.zoom * factor)) }));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    dragRef.current = { active: true, moved: false, lx: e.clientX, ly: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active || props.bounds === null || fullRef.current === null) return;
    const dx = e.clientX - dragRef.current.lx;
    const dy = e.clientY - dragRef.current.ly;
    dragRef.current.lx = e.clientX; dragRef.current.ly = e.clientY;
    if (Math.hypot(dx, dy) > 2) dragRef.current.moved = true;
    const { scale } = getTransform(fullRef.current.width, 20, props.bounds, view, true);
    const maxPan = Math.max(props.bounds.halfWidth_M, props.bounds.halfHeight_M);
    setView((v) => ({
      ...v,
      panX_M: Math.max(-maxPan, Math.min(maxPan, v.panX_M - dx / scale)),
      panY_M: Math.max(-maxPan, Math.min(maxPan, v.panY_M - dy / scale)),
    }));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    const wasClick = dragRef.current.active && !dragRef.current.moved;
    dragRef.current.active = false;
    if (!wasClick || props.bounds === null || fullRef.current === null) return;
    const rect = fullRef.current.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * fullRef.current.width;
    const py = ((e.clientY - rect.top) / rect.height) * fullRef.current.height;
    const { scale, cx_M, cy_M } = getTransform(fullRef.current.width, 20, props.bounds, view, true);
    const wx = cx_M + (px - fullRef.current.width * 0.5) / scale;
    const wy = cy_M + (py - fullRef.current.height * 0.5) / scale;
    let bestPort: ReadonlyPortView | null = null;
    let bestDist = 18 / scale;
    for (const port of props.ports) {
      const d = Math.hypot(port.x_M - wx, port.y_M - wy);
      if (d <= Math.max(bestDist, port.radius_M * 1.4)) { bestDist = d; bestPort = port; }
    }
    setView((v) => ({ ...v, selectedPortId: bestPort?.id ?? null }));
  };

  const selectedPort = props.ports.find((p) => p.id === view.selectedPortId) ?? null;
  const enemyBlockingTransit = props.flagship !== null && props.ships.some(
    (s) => s.faction === 'enemy' && Math.hypot(s.x_M - props.flagship!.x_M, s.y_M - props.flagship!.y_M) <= 220,
  );

  const alertBadge = ALERT_BADGES[props.theaterAlert ?? 0];
  return (
    <>
      <div className="pointer-events-auto fixed bottom-4 right-4 rounded-lg border border-slate-700/80 bg-slate-950/90 p-2 shadow-xl backdrop-blur-sm">
        <div className="mb-1 flex items-center justify-between font-mono text-[10px]">
          <span className="font-semibold text-sky-300">RADAR CHART</span>
          <button type="button" onClick={props.onToggleExpanded} className="cursor-pointer rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-slate-300 hover:bg-slate-800">
            {props.expanded ? 'Close (M)' : 'Expand (M)'}
          </button>
        </div>
        <canvas ref={miniRef} width={184} height={184} onClick={props.onToggleExpanded} className="block cursor-pointer rounded border border-slate-800" />
      </div>

      {props.expanded && (
        <div className="pointer-events-auto fixed inset-0 z-20 flex items-center justify-center bg-slate-950/75 p-4 font-mono backdrop-blur-xs">
          <div className="rounded-xl border border-sky-500/50 bg-slate-950/95 p-4 shadow-2xl">
            <div className="mb-2 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-sky-300">TACTICAL THEATER CHART</span>
                <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${alertBadge.cls}`}>ALERT: {alertBadge.label}</span>
                <span className="text-[11px] text-slate-400">{view.zoom.toFixed(1)}×</span>
              </div>
              <div className="flex items-center gap-1.5">
                <button type="button" onClick={() => setView((v) => ({ ...v, zoom: 1, panX_M: 0, panY_M: 0 }))} className="cursor-pointer rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-300 hover:bg-slate-800">Reset</button>
                <button type="button" onClick={props.onToggleExpanded} className="cursor-pointer rounded border border-slate-600 bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700">Close (M)</button>
              </div>
            </div>
            <canvas
              ref={fullRef} width={520} height={520}
              onWheel={handleWheel} onPointerDown={handlePointerDown} onPointerMove={handlePointerMove} onPointerUp={handlePointerUp}
              className="block cursor-grab rounded border border-slate-800 active:cursor-grabbing"
            />
            {selectedPort !== null && (
              <div className="mt-2 flex items-center justify-between rounded border border-slate-700 bg-slate-900/90 px-3 py-1.5 text-xs">
                <div>
                  <span className="font-bold text-slate-100">{selectedPort.name}</span>
                  <span className="ml-2 text-slate-400">Tier {selectedPort.tier} • {selectedPort.faction.toUpperCase()}</span>
                </div>
                {selectedPort.faction === 'player' ? (
                  <button
                    type="button"
                    disabled={props.flagship === null || enemyBlockingTransit}
                    onClick={() => props.onFastTransitPort(selectedPort.id)}
                    className="cursor-pointer rounded bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {enemyBlockingTransit ? 'In Combat (<220m)' : 'Fast-Transit to Port'}
                  </button>
                ) : (
                  <span className="text-[11px] text-amber-300">Clear garrison & capture to unlock Fast-Transit</span>
                )}
              </div>
            )}
            <div className="mt-2 flex flex-wrap justify-between gap-2 text-[11px] text-slate-400">
              <span><span className="text-sky-400">●</span> Allied Port / Ally</span>
              <span><span className="text-amber-400">●</span> Neutral Port</span>
              <span><span className="text-red-400">●</span> Enemy Port</span>
              <span><span className="text-emerald-400">●</span> Shoals</span>
              <span><span className="text-yellow-400">◆</span> Elite Agent</span>
              {props.wreckBuoy !== null && <span><span className="text-orange-400">✕</span> Wreck R ({props.wreckBuoy.valueR})</span>}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
