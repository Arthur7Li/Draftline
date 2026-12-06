import { useEffect, useRef, useState } from 'react';
import { getPortTypeSpec } from '../data/portSpecs';
import type { ReadonlyCameraView } from '../render/viewport';
import type { PortDistributionMode, PortType } from '../schemas/campaign';
import type { ReadonlyShipView } from '../sim/shipTypes';
import type {
  ReadonlyArenaBounds,
  ReadonlyFleetBlipView,
  ReadonlyObstacleView,
  ReadonlyPortNetworkView,
  ReadonlyPortView,
  ReadonlyShoalView,
  ReadonlySkirmishBlipView,
  TheaterAlertLevel,
} from '../sim/worldTypes';
import { drawChartCanvas, getChartTransform, type ChartViewState } from './chartDraw';
import { PortLogisticsBar } from './PortLogisticsBar';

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
  readonly skirmishBlips: readonly ReadonlySkirmishBlipView[];
  readonly flagship: ReadonlyShipView | null;
  readonly wreckBuoy: { readonly x_M: number; readonly y_M: number; readonly valueR: number } | null;
  readonly theaterAlert?: TheaterAlertLevel;
  readonly portNetwork: ReadonlyPortNetworkView;
  readonly camera: ReadonlyCameraView;
  readonly expanded: boolean;
  readonly onToggleExpanded: () => void;
  readonly onFastTransitPort: (portId: string) => void;
  readonly onSetTradeTaxShare: (share: number) => void;
  readonly onSetPortUpgradePolicy: (mode: PortDistributionMode, priorityOrder?: readonly PortType[]) => void;
}

function summarizeSelectedPort(port: ReadonlyPortView): string {
  const upgrade = port.upgradeCostC !== null ? `Upgrade ${port.upgradeInvestedC}/${port.upgradeCostC} C` : 'MAX TIER 3';
  if (port.portType === 'trade') {
    const spec = getPortTypeSpec('trade');
    const bonusPct = Math.round((spec.localTradeBonusByTier[port.tier] + port.convoyBonusStacks * 0.25) * 100);
    return `${spec.harvesterCountByTier[port.tier]} Harv • +${bonusPct}% Tariff • ${upgrade}`;
  }
  if (port.portType === 'shipyard') {
    const build = port.buildingName !== null ? `${port.buildingName} ${Math.round(port.buildProgress * 100)}%` : 'Slipway Ready';
    return `${build} • 3× Repair • ${upgrade}`;
  }
  const aliveGuns = port.turrets.filter((t) => t.alive).length;
  return `${aliveGuns}/${port.turrets.length} Bastion Guns • ${upgrade}`;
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

  useEffect(() => {
    if (!props.expanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); props.onToggleExpanded(); }
    };
    window.addEventListener('keydown', onKey);
    const canvas = fullRef.current;
    if (canvas === null) return () => window.removeEventListener('keydown', onKey);
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
      setView((v) => ({ ...v, zoom: Math.min(6, Math.max(1, v.zoom * factor)) }));
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      window.removeEventListener('keydown', onKey);
      canvas.removeEventListener('wheel', onWheel);
    };
  }, [props.expanded, props.onToggleExpanded]);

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
    const { scale } = getChartTransform(fullRef.current.width, 20, props.bounds, view, true);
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
    const { scale, cx_M, cy_M } = getChartTransform(fullRef.current.width, 20, props.bounds, view, true);
    const wx = cx_M + (px - fullRef.current.width * 0.5) / scale;
    const wy = cy_M + (py - fullRef.current.height * 0.5) / scale;
    let bestPort: ReadonlyPortView | null = null;
    let bestDist = Infinity;
    for (const port of props.ports) {
      const d = Math.hypot(port.x_M - wx, port.y_M - wy);
      const hitR = Math.max(18 / scale, port.radius_M * 1.2);
      if (d <= hitR && d < bestDist) { bestDist = d; bestPort = port; }
    }
    setView((v) => ({ ...v, selectedPortId: bestPort?.id ?? null }));
  };

  const selectedPort = props.ports.find((p) => p.id === view.selectedPortId) ?? null;
  const flagship = props.flagship;
  const enemyBlockingTransit = flagship !== null && props.ships.some(
    (s) => s.faction === 'enemy' && Math.hypot(s.x_M - flagship.x_M, s.y_M - flagship.y_M) <= 220,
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
        <div
          onClick={(e) => { if (e.target === e.currentTarget) props.onToggleExpanded(); }}
          className="pointer-events-auto fixed inset-0 z-20 flex items-center justify-center bg-slate-950/75 p-4 font-mono backdrop-blur-xs"
        >
          <div className="max-h-[96vh] overflow-y-auto rounded-xl border border-sky-500/50 bg-slate-950/95 p-4 shadow-2xl">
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
              ref={fullRef} width={500} height={500}
              onPointerDown={handlePointerDown} onPointerMove={handlePointerMove} onPointerUp={handlePointerUp} onPointerCancel={handlePointerUp}
              className="mx-auto block max-h-[55vh] w-auto aspect-square cursor-grab rounded border border-slate-800 active:cursor-grabbing"
            />
            {selectedPort !== null && (
              <div className="mt-2 flex items-center justify-between gap-2 rounded border border-slate-700 bg-slate-900/90 px-3 py-1.5 text-xs">
                <div>
                  <span className="font-bold text-slate-100">{selectedPort.name}</span>
                  <span className="ml-2 text-amber-300">[{getPortTypeSpec(selectedPort.portType).shortTag} T{selectedPort.tier}]</span>
                  <div className="text-[10px] text-slate-400">{summarizeSelectedPort(selectedPort)}</div>
                </div>
                {selectedPort.faction === 'player' ? (
                  <button
                    type="button"
                    disabled={props.flagship === null || enemyBlockingTransit}
                    onClick={() => props.onFastTransitPort(selectedPort.id)}
                    className="cursor-pointer rounded bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {enemyBlockingTransit ? 'In Combat (<220m)' : 'Fast-Transit'}
                  </button>
                ) : (
                  <span className="text-[10px] text-amber-300">Clear &amp; capture for Transit</span>
                )}
              </div>
            )}
            <PortLogisticsBar
              network={props.portNetwork}
              onSetTradeTaxShare={props.onSetTradeTaxShare}
              onSetPortUpgradePolicy={props.onSetPortUpgradePolicy}
            />
            <div className="mt-2 flex flex-wrap justify-between gap-2 text-[10px] text-slate-400">
              <span>● HQ • ■ Defense • ◆ Trade • ▲ Yard</span>
              <span><span className="text-teal-300">▪</span> Harvester • <span className="text-amber-300">▪</span> Convoy</span>
              <span><span className="text-emerald-400">●</span> Shoal • <span className="text-yellow-400">◆</span> Elite • <span className="text-orange-400">◎</span> Skirmish</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
