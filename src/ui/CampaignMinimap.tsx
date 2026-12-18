import { useEffect, useRef, useState } from 'react';
import { getPortTypeSpec } from '../data/portSpecs';
import type { CoopDiscoveredChunkInfo } from '../net/clientWorldState';
import type { ReadonlyCameraView } from '../render/viewport';
import type { PortDistributionMode, PortType } from '../schemas/campaign';
import type { CoopPingKind, CoopPlayerPublicView, CoopTacticalPing } from '../schemas/coop';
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
import { drawCoopChartCanvas, getCoopChartTransform } from './coopChartDraw';
import { PortLogisticsBar } from './PortLogisticsBar';
import { CicBadge, type CicBadgeTone } from './theme/CicBadge';
import { CicButton } from './theme/CicButton';
import { CicPanel } from './theme/CicPanel';
import { CicTabs, type CicTabItem } from './theme/CicTabs';

const ALERT_BADGES: Readonly<Record<TheaterAlertLevel, { readonly label: string; readonly tone: CicBadgeTone }>> = {
  0: { label: 'CALM', tone: 'muted' },
  1: { label: 'ELEVATED', tone: 'warn' },
  2: { label: 'HIGH ALERT', tone: 'warn' },
  3: { label: 'MOBILIZED', tone: 'hostile' },
};

type PingToolMode = 'select' | CoopPingKind;
const PING_TOOL_TABS: readonly CicTabItem<PingToolMode>[] = [
  { id: 'select', label: 'Inspect' },
  { id: 'attack', label: 'Ping: Attack' },
  { id: 'defend', label: 'Ping: Defend' },
  { id: 'rally', label: 'Ping: Rally' },
];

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
  readonly coopPlayers?: readonly CoopPlayerPublicView[];
  readonly coopPings?: readonly CoopTacticalPing[];
  readonly discoveredChunks?: readonly CoopDiscoveredChunkInfo[];
  readonly localPlayerId?: string;
  readonly onPlacePing?: (kind: CoopPingKind, x_M: number, y_M: number) => void;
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
    const mult = getPortTypeSpec('shipyard').repairMultByTier[port.tier];
    return `${build} • ${mult}× Repair • ${upgrade}`;
  }
  const aliveGuns = port.turrets.filter((t) => t.alive).length;
  return `${aliveGuns}/${port.turrets.length} Bastion Guns • ${upgrade}`;
}

export function CampaignMinimap(props: CampaignMinimapProps) {
  const miniRef = useRef<HTMLCanvasElement | null>(null);
  const fullRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<{ active: boolean; moved: boolean; lx: number; ly: number }>({ active: false, moved: false, lx: 0, ly: 0 });
  const [view, setView] = useState<ChartViewState>({ zoom: 1, panX_M: 0, panY_M: 0, selectedPortId: null });
  const [pingMode, setPingMode] = useState<PingToolMode>('select');
  const isCoop = props.bounds === null;
  const coopExtra = {
    players: props.coopPlayers,
    pings: props.coopPings,
    discoveredChunks: props.discoveredChunks,
    localPlayerId: props.localPlayerId,
  };

  useEffect(() => {
    if (isCoop) {
      if (miniRef.current !== null) drawCoopChartCanvas(miniRef.current, props, coopExtra, view, false);
      if (props.expanded && fullRef.current !== null) drawCoopChartCanvas(fullRef.current, props, coopExtra, view, true);
    } else {
      if (miniRef.current !== null) drawChartCanvas(miniRef.current, props, view, false);
      if (props.expanded && fullRef.current !== null) drawChartCanvas(fullRef.current, props, view, true);
    }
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
      setView((v) => ({ ...v, zoom: Math.min(10, Math.max(0.75, v.zoom * factor)) }));
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => { window.removeEventListener('keydown', onKey); canvas.removeEventListener('wheel', onWheel); };
  }, [props.expanded, props.onToggleExpanded]);

  const getTransform = (canvasWidth: number) =>
    props.bounds !== null
      ? getChartTransform(canvasWidth, 20, props.bounds, view, true)
      : getCoopChartTransform(canvasWidth, 20, props, coopExtra, view, true);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    dragRef.current = { active: true, moved: false, lx: e.clientX, ly: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active || fullRef.current === null) return;
    const dx = e.clientX - dragRef.current.lx;
    const dy = e.clientY - dragRef.current.ly;
    dragRef.current.lx = e.clientX; dragRef.current.ly = e.clientY;
    if (Math.hypot(dx, dy) > 2) dragRef.current.moved = true;
    const { scale } = getTransform(fullRef.current.width);
    const maxPan = props.bounds !== null ? Math.max(props.bounds.halfWidth_M, props.bounds.halfHeight_M) : 120_000;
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
    if (!wasClick || fullRef.current === null) return;
    const rect = fullRef.current.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * fullRef.current.width;
    const py = ((e.clientY - rect.top) / rect.height) * fullRef.current.height;
    const { scale, cx_M, cy_M } = getTransform(fullRef.current.width);
    const wx = cx_M + (px - fullRef.current.width * 0.5) / scale;
    const wy = cy_M + (py - fullRef.current.height * 0.5) / scale;

    if (isCoop && props.onPlacePing !== undefined && (e.button === 2 || e.altKey || pingMode !== 'select')) {
      const kind: CoopPingKind = pingMode !== 'select' ? pingMode : e.button === 2 ? 'attack' : 'rally';
      props.onPlacePing(kind, wx, wy);
      return;
    }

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
      <CicPanel className="pointer-events-auto fixed bottom-4 right-4 p-2">
        <div className="mb-1 flex items-center justify-between text-[10px]">
          <span className="cic-title font-semibold text-cic-accent-bright">{isCoop ? 'SECTOR RADAR' : 'RADAR CHART'}</span>
          <CicButton variant="ghost" size="xs" onClick={props.onToggleExpanded} className="px-1.5 py-0.5 text-[10px]">
            {props.expanded ? 'Close (M)' : 'Expand (M)'}
          </CicButton>
        </div>
        <canvas ref={miniRef} width={184} height={184} onClick={props.onToggleExpanded} className="block cursor-pointer rounded-xs border border-cic-line/80" />
      </CicPanel>

      {props.expanded && (
        <div
          onClick={(e) => { if (e.target === e.currentTarget) props.onToggleExpanded(); }}
          className="pointer-events-auto fixed inset-0 z-20 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-xs"
        >
          <CicPanel tone="accent" className="max-h-[96vh] overflow-y-auto p-4">
            <div className="mb-2 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="cic-title text-base font-bold text-cic-accent-bright">
                  {isCoop ? 'COALITION INFINITE CHART' : 'TACTICAL THEATER CHART'}
                </span>
                <CicBadge tone={alertBadge.tone}>ALERT: {alertBadge.label}</CicBadge>
                <span className="text-[11px] tabular-nums text-slate-400">{view.zoom.toFixed(1)}×</span>
              </div>
              <div className="flex items-center gap-1.5">
                <CicButton variant="ghost" size="xs" onClick={() => setView((v) => ({ ...v, zoom: 1, panX_M: 0, panY_M: 0 }))}>Reset</CicButton>
                <CicButton variant="secondary" size="xs" onClick={props.onToggleExpanded}>Close (M)</CicButton>
              </div>
            </div>
            {isCoop && props.onPlacePing !== undefined && (
              <div className="mb-2 flex items-center justify-between gap-2">
                <CicTabs items={PING_TOOL_TABS} value={pingMode} onChange={setPingMode} variant="segmented" size="xs" />
                <span className="text-[10px] text-slate-400">RMB / Alt+Click pings instantly</span>
              </div>
            )}
            <canvas
              ref={fullRef} width={500} height={500}
              onContextMenu={(e) => e.preventDefault()}
              onPointerDown={handlePointerDown} onPointerMove={handlePointerMove} onPointerUp={handlePointerUp} onPointerCancel={handlePointerUp}
              className="mx-auto block max-h-[55vh] w-auto aspect-square cursor-grab rounded-sm border border-cic-line active:cursor-grabbing"
            />
            {selectedPort !== null && (
              <div className="mt-2 flex items-center justify-between gap-2 rounded-sm border border-cic-line bg-cic-bg/90 px-3 py-1.5 text-xs">
                <div>
                  <span className="font-bold text-slate-100">{selectedPort.name}</span>
                  <span className="ml-2 text-amber-300">[{getPortTypeSpec(selectedPort.portType).shortTag} T{selectedPort.tier}]</span>
                  <div className="text-[10px] text-slate-400">{summarizeSelectedPort(selectedPort)}</div>
                </div>
                {selectedPort.faction === 'player' ? (
                  <CicButton
                    variant="primary"
                    size="xs"
                    disabled={props.flagship === null || enemyBlockingTransit}
                    onClick={() => props.onFastTransitPort(selectedPort.id)}
                  >
                    {enemyBlockingTransit ? 'In Combat (<220m)' : 'Fast-Transit'}
                  </CicButton>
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
          </CicPanel>
        </div>
      )}
    </>
  );
}
