import { useEffect, useRef } from 'react';
import type { ReadonlyCameraView } from '../render/viewport';
import type { ReadonlyShipView } from '../sim/shipTypes';
import type {
  ReadonlyArenaBounds,
  ReadonlyFleetBlipView,
  ReadonlyObstacleView,
  ReadonlyPortView,
} from '../sim/worldTypes';

interface CampaignMinimapProps {
  readonly bounds: ReadonlyArenaBounds | null;
  readonly obstacles: readonly ReadonlyObstacleView[];
  readonly ports: readonly ReadonlyPortView[];
  readonly ships: readonly ReadonlyShipView[];
  readonly fleetBlips: readonly ReadonlyFleetBlipView[];
  readonly flagship: ReadonlyShipView | null;
  readonly camera: ReadonlyCameraView;
  readonly expanded: boolean;
  readonly onToggleExpanded: () => void;
}

function drawChartCanvas(
  canvas: HTMLCanvasElement,
  props: CampaignMinimapProps,
): void {
  const ctx = canvas.getContext('2d');
  if (ctx === null || props.bounds === null) return;
  const size = canvas.width;
  const pad = props.expanded ? 20 : 8;
  const hw = props.bounds.halfWidth_M;
  const hh = props.bounds.halfHeight_M;
  const maxHalf = Math.max(hw, hh);
  const scale = (size - pad * 2) / (maxHalf * 2);
  const toPx = (x: number, y: number): [number, number] => [size * 0.5 + x * scale, size * 0.5 + y * scale];

  ctx.fillStyle = '#050d16';
  ctx.fillRect(0, 0, size, size);

  const [bx0, by0] = toPx(-hw, -hh);
  ctx.strokeStyle = '#1e3a5f';
  ctx.lineWidth = 1;
  ctx.strokeRect(bx0, by0, hw * 2 * scale, hh * 2 * scale);

  // Islands
  ctx.fillStyle = '#334155';
  for (let i = 0; i < props.obstacles.length; i += 1) {
    const obs = props.obstacles[i];
    if (obs === undefined) continue;
    const [ox, oy] = toPx(obs.x_M, obs.y_M);
    ctx.beginPath();
    ctx.arc(ox, oy, Math.max(1.2, obs.radius_M * scale), 0, Math.PI * 2);
    ctx.fill();
  }

  // Naval Ports
  for (let i = 0; i < props.ports.length; i += 1) {
    const port = props.ports[i];
    if (port === undefined) continue;
    const [px, py] = toPx(port.x_M, port.y_M);
    const col = port.faction === 'player' ? '#38bdf8' : port.faction === 'neutral' ? '#f59e0b' : '#ef4444';
    ctx.beginPath();
    ctx.arc(px, py, Math.max(3, port.radius_M * scale), 0, Math.PI * 2);
    ctx.fillStyle = `${col}26`;
    ctx.fill();
    ctx.strokeStyle = col;
    ctx.lineWidth = port.isHomePort ? 1.8 : 1;
    ctx.stroke();
    if (props.expanded) {
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '10px monospace';
      ctx.fillText(port.name, px + 7, py + 3);
    }
  }

  // Dormant & Active Fleet Blips (Elite diamonds vs sector circles)
  for (let i = 0; i < props.fleetBlips.length; i += 1) {
    const b = props.fleetBlips[i];
    if (b === undefined) continue;
    const [fx, fy] = toPx(b.x_M, b.y_M);
    if (b.isElite) {
      ctx.fillStyle = b.active ? '#facc15' : '#ca8a04';
      const r = props.expanded ? 4.5 : 3;
      ctx.beginPath();
      ctx.moveTo(fx, fy - r);
      ctx.lineTo(fx + r, fy);
      ctx.lineTo(fx, fy + r);
      ctx.lineTo(fx - r, fy);
      ctx.closePath();
      ctx.fill();
    } else if (!b.active) {
      ctx.fillStyle = b.faction === 'player' ? 'rgba(56, 189, 248, 0.45)' : 'rgba(248, 113, 113, 0.45)';
      ctx.beginPath();
      ctx.arc(fx, fy, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Live Active Ships
  for (let i = 0; i < props.ships.length; i += 1) {
    const s = props.ships[i];
    if (s === undefined) continue;
    const [sx, sy] = toPx(s.x_M, s.y_M);
    ctx.fillStyle = s.id === props.flagship?.id ? '#67e8f9' : s.faction === 'player' ? '#38bdf8' : '#ef4444';
    ctx.beginPath();
    ctx.arc(sx, sy, s.id === props.flagship?.id ? 3.2 : 2.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // Camera viewport box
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

  useEffect(() => {
    if (miniRef.current !== null) drawChartCanvas(miniRef.current, { ...props, expanded: false });
    if (props.expanded && fullRef.current !== null) drawChartCanvas(fullRef.current, props);
  }, [props]);

  return (
    <>
      <div className="pointer-events-auto fixed bottom-4 right-4 rounded-lg border border-slate-700/80 bg-slate-950/90 p-2 shadow-xl backdrop-blur-sm">
        <div className="mb-1 flex items-center justify-between font-mono text-[10px]">
          <span className="font-semibold text-sky-300">RADAR CHART</span>
          <button
            type="button"
            onClick={props.onToggleExpanded}
            className="cursor-pointer rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-slate-300 hover:bg-slate-800"
          >
            {props.expanded ? 'Close (M)' : 'Expand (M)'}
          </button>
        </div>
        <canvas
          ref={miniRef}
          width={184}
          height={184}
          onClick={props.onToggleExpanded}
          className="block cursor-pointer rounded border border-slate-800"
        />
      </div>

      {props.expanded && (
        <div className="pointer-events-auto fixed inset-0 z-20 flex items-center justify-center bg-slate-950/75 p-4 font-mono backdrop-blur-xs">
          <div className="rounded-xl border border-sky-500/50 bg-slate-950/95 p-4 shadow-2xl">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-sm font-bold text-sky-300">TACTICAL THEATER CHART</span>
              <button
                type="button"
                onClick={props.onToggleExpanded}
                className="cursor-pointer rounded border border-slate-600 bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700"
              >
                Close (M)
              </button>
            </div>
            <canvas ref={fullRef} width={520} height={520} className="block rounded border border-slate-800" />
            <div className="mt-2 flex flex-wrap justify-between gap-2 text-[11px] text-slate-400">
              <span><span className="text-sky-400">●</span> Allied Port / Ally</span>
              <span><span className="text-amber-400">●</span> Neutral Port</span>
              <span><span className="text-red-400">●</span> Enemy Port / Ship</span>
              <span><span className="text-yellow-400">◆</span> Elite Agent Fleet</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
