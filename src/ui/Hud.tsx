import { useCallback, useEffect, useState } from 'react';
import { getAvailableFactions, getFactionPack } from '../data/blocks';
import { getPortTypeSpec } from '../data/portSpecs';
import type { SceneRenderer } from '../render/sceneRenderer';
import type { Viewport } from '../render/viewport';
import type { PortDistributionMode, PortType } from '../schemas/campaign';
import type { CampaignSave } from '../schemas/campaignSave';
import type { ArsenalFactionId } from '../schemas/faction';
import type { World } from '../sim/world';
import { CampaignMinimap } from './CampaignMinimap';
import { CampaignSavesModal } from './CampaignSavesModal';
import { CampaignObjectiveBar, CampaignVictoryModal } from './CampaignVictoryModal';
import { captureHudSnapshot, formatRepairLabel, type HudSnapshot } from './hudSnapshot';
import { HudWeaponGroups } from './HudWeaponGroups';
import { CicBadge } from './theme/CicBadge';
import { CicButton } from './theme/CicButton';
import { CicMeter } from './theme/CicMeter';
import { CicPanel } from './theme/CicPanel';

interface HudProps {
  readonly world: World; readonly viewport: Viewport; readonly sceneRenderer: SceneRenderer;
  readonly chartOpen: boolean; readonly onOpenDrydock: () => void; readonly onToggleChart: () => void; readonly onExitToMenu: () => void;
  readonly onSaveCampaign: (slotId: string, slotName: string) => CampaignSave | null;
  readonly onLoadCampaign: (save: CampaignSave) => void;
  readonly onModalPaused: (open: boolean) => void;
}

export function Hud({
  world, viewport, sceneRenderer, chartOpen, onOpenDrydock, onToggleChart, onExitToMenu, onSaveCampaign, onLoadCampaign, onModalPaused,
}: HudProps) {
  const [snap, setSnap] = useState<HudSnapshot>(() => captureHudSnapshot(world, viewport, sceneRenderer));
  const [arenaEnemyFaction, setArenaEnemyFaction] = useState<ArsenalFactionId | 'mixed'>('mixed');
  const [showSaves, setShowSaves] = useState(false);
  const refresh = useCallback(() => {
    setSnap(captureHudSnapshot(world, viewport, sceneRenderer));
  }, [world, viewport, sceneRenderer]);

  useEffect(() => {
    const id = window.setInterval(refresh, 100);
    return () => window.clearInterval(id);
  }, [refresh]);

  const handleTogglePause = () => { world.enqueueCommand({ type: 'set_paused', paused: !snap.paused }); world.drainCommands(); refresh(); };
  const handleStepOnce = () => { world.enqueueCommand({ type: 'set_paused', paused: true }); world.enqueueCommand({ type: 'step_once' }); world.advanceTick(); refresh(); };
  const handleSpawnWave = () => {
    world.enqueueCommand({ type: 'spawn_skirmish_wave', perSideCount: 4, enemyFaction: arenaEnemyFaction });
    world.drainCommands(); refresh();
  };
  const handleRepair = () => {
    world.enqueueCommand({ type: snap.mode === 'campaign' ? 'instant_dock_repair' : 'repair_ship' });
    world.drainCommands(); refresh();
  };
  const handleTakeCommand = () => {
    world.enqueueCommand({ type: 'take_command_allied' });
    world.drainCommands();
    if (world.getFlagship() !== null) viewport.setFollowEnabled(true);
    refresh();
  };
  const handleRespawnFlagship = () => {
    world.enqueueCommand({ type: 'respawn_flagship' });
    world.drainCommands();
    viewport.setFollowEnabled(true);
    refresh();
  };
  const handleTogglePilot = () => {
    world.enqueueCommand({ type: 'set_flagship_ai', enabled: !(snap.ship?.aiControlled ?? false) });
    world.drainCommands(); refresh();
  };
  const handleFastTransit = (portId: string) => {
    world.enqueueCommand({ type: 'fast_transit_port', portId });
    world.drainCommands();
    viewport.setFollowEnabled(true);
    if (chartOpen) onToggleChart();
    refresh();
  };
  const handleSetTradeTaxShare = (share: number) => {
    world.enqueueCommand({ type: 'set_trade_tax_share', share });
    world.drainCommands(); refresh();
  };
  const handleSetPortUpgradePolicy = (distributionMode: PortDistributionMode, priorityOrder?: readonly PortType[]) => {
    world.enqueueCommand({ type: 'set_port_upgrade_policy', distributionMode, priorityOrder });
    world.drainCommands(); refresh();
  };
  const pilotAi = snap.ship?.aiControlled ?? false;
  const isCampaign = snap.mode === 'campaign';
  const prog = snap.progression;
  const showVictory = isCampaign && prog !== null && prog.victory.phase === 'victory' && !prog.victory.dismissed;
  useEffect(() => {
    onModalPaused(showSaves || showVictory);
    return () => onModalPaused(false);
  }, [showSaves, showVictory, onModalPaused]);

  return (
    <div className="p-3 flex flex-col items-start gap-2">
      <CicPanel as="section" tone={snap.ship === null ? 'hostile' : snap.paused ? 'warn' : 'default'} className="pointer-events-auto max-h-[calc(100vh-1.5rem)] w-80 overflow-y-auto px-3 py-2">
        <header className="flex items-center justify-between border-b border-cic-line/70 pb-1.5 mb-1.5">
          <div className="flex items-center gap-1.5">
            <span className="cic-title text-sm font-bold text-cic-accent-bright">{isCampaign ? 'CAMPAIGN' : 'ARENA'}</span>
            <CicBadge tone={snap.difficulty === 'hardcore' ? 'hostile' : 'accent'}>
              {snap.difficulty === 'hardcore' ? 'HARDCORE (FF ON)' : 'CASUAL'}
            </CicBadge>
          </div>
          <CicBadge tone={snap.paused ? 'warn' : 'ok'}>
            {snap.paused ? 'PAUSED' : 'RUNNING'}
          </CicBadge>
        </header>

        <dl className="grid grid-cols-2 gap-y-0.5 text-xs leading-snug text-slate-300">
          <dt className="text-slate-400">Tick / Time</dt>
          <dd className="text-right tabular-nums text-slate-100">{snap.tick} ({snap.simTimeS.toFixed(1)} s)</dd>
          <dt className="text-slate-400">Active Ships</dt>
          <dd className="text-right tabular-nums text-slate-100">
            <span className="text-sky-300">{snap.allyCount}</span> vs <span className="text-red-300">{snap.enemyCount}</span>
          </dd>
          <dt className="text-slate-400">Shells / Debris</dt>
          <dd className="text-right tabular-nums text-slate-100">{snap.projectileCount} / {snap.debrisCount} • {snap.pixelsPerMeter.toFixed(1)} px/m</dd>
        </dl>

        {isCampaign && prog !== null && (
          <div className="mt-1.5 space-y-1">
            <CampaignObjectiveBar victory={prog.victory} portsControlled={prog.portsControlled} totalPorts={prog.totalPorts} />
            <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 rounded-sm border border-cic-line/70 bg-cic-bg/80 px-2 py-1.5 text-[11px]">
              <div>
                <span className="text-slate-400">Banked </span><span className="font-bold text-amber-300">{prog.bankedC} C</span>
                {prog.portNetwork.playerTradeRateCPerMin > 0 && <span className="ml-1 text-[10px] text-emerald-300">(+{prog.portNetwork.playerTradeRateCPerMin}/m)</span>}
              </div>
              <div className="text-right"><span className="text-slate-400">Hold </span><span className="font-bold text-cyan-300">{prog.unbankedR}/{prog.cargoCapR} R</span></div>
              <div><span className="text-slate-400">Budget </span><span className="font-semibold text-sky-200">{prog.pCap} P</span></div>
              <div className="text-right"><span className="text-slate-400">Ports </span><span className="text-emerald-300">{prog.portsControlled}/{prog.totalPorts}</span> <span className="text-slate-500">• Esc {prog.activeEscorts}/{prog.maxEscorts}</span></div>
            </div>
          </div>
        )}

        {isCampaign && snap.dockedPortName !== null && (
          <div className="mt-1.5 flex items-center justify-between rounded-sm border border-cyan-500/60 bg-cyan-950/60 px-2 py-1 text-[11px] text-cyan-200">
            <span>
              DOCKED: {snap.dockedPortName}
              {snap.dockedPortType !== null && snap.dockedPortTier !== null
                ? ` [${getPortTypeSpec(snap.dockedPortType).shortTag} T${snap.dockedPortTier} • ${getPortTypeSpec(snap.dockedPortType).repairMultByTier[snap.dockedPortTier]}×]`
                : ' (2×)'}
            </span>
            <CicButton variant="primary" size="xs" onClick={handleRepair} className="px-1.5 py-0.5 text-[10px]">Repair</CicButton>
          </div>
        )}

        {isCampaign && snap.activeCapturePort !== null && (
          <div className={`mt-1.5 rounded-sm border px-2 py-1 text-[11px] ${snap.activeCapturePort.state === 'contested' ? 'border-amber-500/70 bg-amber-950/60 text-amber-200' : 'border-sky-500/70 bg-sky-950/60 text-sky-200'}`}>
            <div className="flex items-center justify-between">
              <span className="cic-title font-semibold">
                {snap.activeCapturePort.state === 'contested' ? 'CONTESTED' : 'CAPTURING'} {snap.activeCapturePort.name} [{getPortTypeSpec(snap.activeCapturePort.portType).shortTag}]
              </span>
              <span>{Math.round(snap.activeCapturePort.progress * 100)}%</span>
            </div>
            <CicMeter ratio={snap.activeCapturePort.progress} tone={snap.activeCapturePort.state === 'contested' ? 'warn' : 'accent'} className="mt-1" />
          </div>
        )}

        <div className="mt-2 border-t border-cic-line/70 pt-1.5">
          {snap.ship !== null ? (
            <>
              <dl className="grid grid-cols-2 gap-y-0.5 text-xs leading-snug text-slate-300">
                <dt className="text-slate-400">Flagship</dt>
                <dd className="cic-title text-right font-bold text-cic-accent-bright">{snap.ship.name}</dd>
                <dt className="text-slate-400">Pilot / Speed</dt>
                <dd className="text-right tabular-nums text-slate-100">{pilotAi ? `AI:${snap.ship.aiState.toUpperCase()}` : 'MANUAL'} • {snap.ship.speed_MS.toFixed(1)} m/s</dd>
                <dt className="text-slate-400">Blocks / Mass</dt>
                <dd className="text-right tabular-nums text-slate-100">{snap.ship.aliveCount}/{snap.ship.totalCount} • {snap.ship.massT.toFixed(0)} t</dd>
                <dt className="text-slate-400">CoM Offset</dt>
                <dd className="text-right tabular-nums text-yellow-300">({snap.ship.localComX_M.toFixed(2)}, {snap.ship.localComY_M.toFixed(2)}) m</dd>
                <dt className="text-slate-400">Hull Repair</dt>
                <dd className="text-right tabular-nums text-cyan-300">{formatRepairLabel(snap.ship)}</dd>
              </dl>
              <CicMeter ratio={snap.ship.totalCount > 0 ? snap.ship.aliveCount / snap.ship.totalCount : 0} tone={snap.ship.aliveCount < snap.ship.totalCount * 0.5 ? 'warn' : 'ok'} className="mt-1.5" />
            </>
          ) : (
            <div className="space-y-1.5 rounded-sm bg-red-950/60 border border-red-700/60 p-2 text-center text-xs">
              <div className="cic-title font-bold text-red-300">FLAGSHIP LOST</div>
              <div className="flex gap-1.5">
                {snap.hasSpareAlly && <CicButton variant="primary" size="xs" onClick={handleTakeCommand} className="flex-1">Take Cmd (Tab)</CicButton>}
                <CicButton variant="ok" size="xs" onClick={handleRespawnFlagship} className="flex-1">{isCampaign ? 'Respawn Port' : 'Respawn Ship'}</CicButton>
              </div>
            </div>
          )}
          {snap.ship !== null && <HudWeaponGroups groups={snap.ship.weaponGroups} fireGroupsMask={snap.ship.fireGroupsMask} />}
        </div>

        <div className="mt-1.5 grid grid-cols-2 gap-1 text-[11px]">
          <CicButton variant="secondary" chamfer onClick={onOpenDrydock} className="col-span-2 border-cyan-500/70 bg-cyan-950/65 text-cyan-100 font-semibold">Open Ship Drydock (B)</CicButton>
          <CicButton variant="primary" onClick={handleTogglePause}>{snap.paused ? 'Resume' : 'Pause'}</CicButton>
          <CicButton variant="secondary" onClick={handleStepOnce}>Step +1</CicButton>
          {!isCampaign ? (
            <>
              <CicButton variant="warn" onClick={handleSpawnWave}>+4v4 Wave</CicButton>
              <CicButton variant="secondary" onClick={handleRepair} className="border-cyan-700/70 text-cyan-200">Repair Hull</CicButton>
              <select
                value={arenaEnemyFaction}
                onChange={(e) => setArenaEnemyFaction(e.target.value as ArsenalFactionId | 'mixed')}
                className="col-span-2 cursor-pointer rounded-sm border border-cic-line bg-cic-bg/95 px-2 py-1 text-[11px] text-amber-200 focus:border-amber-400 focus:outline-none"
              >
                <option value="mixed">Wave Opponent: Mixed 3-Faction</option>
                {getAvailableFactions().map((p) => (
                  <option key={p.meta.id} value={p.meta.id}>Wave Opponent: {p.meta.code} ({p.meta.name})</option>
                ))}
              </select>
            </>
          ) : (
            <>
              <CicButton variant="secondary" onClick={onToggleChart} className="border-sky-600/70 text-sky-200">{chartOpen ? 'Hide Chart (M)' : 'World Chart (M)'}</CicButton>
              <CicButton variant="ok" onClick={() => setShowSaves(true)}>Saves</CicButton>
            </>
          )}
          <CicButton variant="secondary" active={pilotAi} onClick={handleTogglePilot} className={`whitespace-nowrap px-1.5 text-[11px] ${pilotAi ? 'border-violet-500/80 bg-violet-950/65 text-violet-200' : ''}`}>Pilot: {pilotAi ? 'AI (G)' : 'Manual (G)'}</CicButton>
          <CicButton variant={snap.followEnabled ? 'ok' : 'secondary'} onClick={() => { viewport.toggleFollow(); refresh(); }} className="whitespace-nowrap px-1.5 text-[11px]">Cam: {snap.followEnabled ? 'Follow (C)' : 'Free (C)'}</CicButton>
          <CicButton variant="ghost" active={snap.debugEnabled} onClick={() => { sceneRenderer.toggleDebug(); refresh(); }} className="whitespace-nowrap px-1.5 text-[11px]">Debug (F1): {snap.debugEnabled ? 'ON' : 'OFF'}</CicButton>
          <CicButton variant="ghost" onClick={onExitToMenu} className="whitespace-nowrap px-1.5 text-[11px] hover:border-red-700/60 hover:text-red-200">Exit to Menu</CicButton>
        </div>

        <footer className="mt-1.5 border-t border-cic-line/60 pt-1 text-[10px] leading-tight text-slate-400 text-center">
          WASD: Helm • LMB/RMB/Space/R: Fire • Edge: Pan • B: Drydock{isCampaign ? ' • M: Chart' : ''}
        </footer>
      </CicPanel>

      {isCampaign && prog !== null && prog.toasts.length > 0 && (
        <div className="pointer-events-none fixed top-4 left-1/2 z-10 flex -translate-x-1/2 flex-col items-center gap-1 font-mono text-xs">
          {prog.toasts.map((t) => (
            <div key={t.id} className={`rounded border px-3 py-1 font-semibold shadow-lg backdrop-blur-sm ${
              t.tone === 'gold' ? 'border-amber-400/70 bg-amber-950/85 text-amber-200'
                : t.tone === 'good' ? 'border-emerald-400/70 bg-emerald-950/85 text-emerald-200'
                  : t.tone === 'warn' ? 'border-red-400/70 bg-red-950/85 text-red-200'
                    : 'border-sky-400/70 bg-slate-950/85 text-sky-200'
            }`}>
              {t.text}
            </div>
          ))}
        </div>
      )}

      {isCampaign && prog !== null && (
        <CampaignMinimap
          bounds={snap.state.arenaBounds} obstacles={snap.state.obstacles} ports={snap.state.ports} shoals={snap.state.shoals}
          ships={snap.state.ships} fleetBlips={snap.state.fleetBlips} skirmishBlips={snap.state.skirmishBlips}
          flagship={snap.state.flagship} wreckBuoy={prog.wreckBuoy} theaterAlert={prog.theaterAlert} portNetwork={prog.portNetwork}
          camera={snap.camera} expanded={chartOpen} onToggleExpanded={onToggleChart} onFastTransitPort={handleFastTransit}
          onSetTradeTaxShare={handleSetTradeTaxShare} onSetPortUpgradePolicy={handleSetPortUpgradePolicy}
        />
      )}
      {showVictory && prog !== null && (
        <CampaignVictoryModal
          victory={prog.victory} factionName={getFactionPack(prog.playerFaction).meta.name}
          portsControlled={prog.portsControlled} totalPorts={prog.totalPorts} bankedC={prog.bankedC} simTimeS={snap.simTimeS}
          onContinueSandbox={() => { world.enqueueCommand({ type: 'dismiss_victory' }); world.drainCommands(); refresh(); }}
          onOpenSaves={() => setShowSaves(true)} onExitToMenu={onExitToMenu}
        />
      )}
      {isCampaign && showSaves && (
        <CampaignSavesModal mode="ingame" canSave={snap.ship !== null} onSaveToSlot={onSaveCampaign} onLoadSave={onLoadCampaign} onClose={() => setShowSaves(false)} />
      )}
    </div>
  );
}
