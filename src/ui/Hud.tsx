import { useCallback, useEffect, useState } from 'react';
import { getAvailableFactions, getFactionPack } from '../data/blocks';
import { getPortTypeSpec } from '../data/portSpecs';
import type { CombatRenderer } from '../render/combatRenderer';
import type { ShipRenderer } from '../render/shipRenderer';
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

interface HudProps {
  readonly world: World; readonly viewport: Viewport; readonly shipRenderer: ShipRenderer; readonly combatRenderer: CombatRenderer;
  readonly chartOpen: boolean; readonly onOpenDrydock: () => void; readonly onToggleChart: () => void; readonly onExitToMenu: () => void;
  readonly onSaveCampaign: (slotId: string, slotName: string) => CampaignSave | null;
  readonly onLoadCampaign: (save: CampaignSave) => void;
  readonly onModalPaused: (open: boolean) => void;
}

export function Hud({
  world, viewport, shipRenderer, combatRenderer, chartOpen, onOpenDrydock, onToggleChart, onExitToMenu, onSaveCampaign, onLoadCampaign, onModalPaused,
}: HudProps) {
  const [snap, setSnap] = useState<HudSnapshot>(() => captureHudSnapshot(world, viewport, shipRenderer));
  const [arenaEnemyFaction, setArenaEnemyFaction] = useState<ArsenalFactionId | 'mixed'>('mixed');
  const [showSaves, setShowSaves] = useState(false);
  const refresh = useCallback(() => {
    setSnap(captureHudSnapshot(world, viewport, shipRenderer));
  }, [world, viewport, shipRenderer]);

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
    <div className="p-4 flex flex-col items-start gap-2">
      <section className="pointer-events-auto max-h-[calc(100vh-2rem)] w-80 overflow-y-auto rounded-lg border border-slate-700/70 bg-slate-950/88 px-4 py-3 shadow-xl backdrop-blur-sm">
        <header className="flex items-center justify-between border-b border-slate-800 pb-2 mb-2.5">
          <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold">
            <span className="text-sky-300">{isCampaign ? 'CAMPAIGN' : 'ARENA'}</span>
            <span className={`rounded px-1.5 py-0.5 text-[9px] ${
              snap.difficulty === 'hardcore'
                ? 'border border-red-500/50 bg-red-950/60 text-red-300'
                : 'border border-sky-500/40 bg-sky-950/50 text-sky-300'
            }`}>
              {snap.difficulty === 'hardcore' ? 'HARDCORE (FF ON)' : 'CASUAL'}
            </span>
          </div>
          <span className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
            snap.paused ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40' : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
          }`}>
            {snap.paused ? 'PAUSED' : 'RUNNING'}
          </span>
        </header>

        <dl className="grid grid-cols-2 gap-y-1 font-mono text-xs text-slate-300">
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
          <div className="mt-2 space-y-1.5">
            <CampaignObjectiveBar victory={prog.victory} portsControlled={prog.portsControlled} totalPorts={prog.totalPorts} />
            <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 rounded border border-slate-800 bg-slate-900/75 px-2 py-1.5 font-mono text-[11px]">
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
          <div className="mt-2 flex items-center justify-between rounded border border-cyan-500/60 bg-cyan-950/60 px-2 py-1 font-mono text-[11px] text-cyan-200">
            <span>
              DOCKED: {snap.dockedPortName}
              {snap.dockedPortType !== null && snap.dockedPortTier !== null
                ? ` [${getPortTypeSpec(snap.dockedPortType).shortTag} T${snap.dockedPortTier} • ${getPortTypeSpec(snap.dockedPortType).repairMultByTier[snap.dockedPortTier]}×]`
                : ' (2×)'}
            </span>
            <button type="button" onClick={handleRepair} className="cursor-pointer rounded bg-cyan-600 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-cyan-500">
              Repair
            </button>
          </div>
        )}

        {isCampaign && snap.activeCapturePort !== null && (
          <div className={`mt-2 rounded border px-2 py-1 font-mono text-[11px] ${snap.activeCapturePort.state === 'contested' ? 'border-amber-500/70 bg-amber-950/60 text-amber-200' : 'border-sky-500/70 bg-sky-950/60 text-sky-200'}`}>
            <div className="flex items-center justify-between">
              <span className="font-semibold">
                {snap.activeCapturePort.state === 'contested' ? 'CONTESTED' : 'CAPTURING'} {snap.activeCapturePort.name} [{getPortTypeSpec(snap.activeCapturePort.portType).shortTag}]
              </span>
              <span>{Math.round(snap.activeCapturePort.progress * 100)}%</span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded bg-slate-900">
              <div className={`h-full ${snap.activeCapturePort.state === 'contested' ? 'bg-amber-400' : 'bg-sky-400'}`} style={{ width: `${snap.activeCapturePort.progress * 100}%` }} />
            </div>
          </div>
        )}

        <div className="mt-2.5 border-t border-slate-800 pt-2">
          {snap.ship !== null ? (
            <dl className="grid grid-cols-2 gap-y-1 font-mono text-xs text-slate-300">
              <dt className="text-slate-400">Flagship</dt>
              <dd className="text-right font-semibold text-sky-200">{snap.ship.name}</dd>
              <dt className="text-slate-400">Pilot / Speed</dt>
              <dd className="text-right tabular-nums text-slate-100">{pilotAi ? `AI:${snap.ship.aiState.toUpperCase()}` : 'MANUAL'} • {snap.ship.speed_MS.toFixed(1)} m/s</dd>
              <dt className="text-slate-400">Blocks / Mass</dt>
              <dd className="text-right tabular-nums text-slate-100">{snap.ship.aliveCount}/{snap.ship.totalCount} • {snap.ship.massT.toFixed(0)} t</dd>
              <dt className="text-slate-400">CoM Offset</dt>
              <dd className="text-right tabular-nums text-yellow-300">({snap.ship.localComX_M.toFixed(2)}, {snap.ship.localComY_M.toFixed(2)}) m</dd>
              <dt className="text-slate-400">Hull Repair</dt>
              <dd className="text-right tabular-nums text-cyan-300">{formatRepairLabel(snap.ship)}</dd>
            </dl>
          ) : (
            <div className="space-y-1.5 rounded bg-red-950/60 border border-red-700/50 p-2 text-center font-mono text-xs">
              <div className="font-semibold text-red-300">FLAGSHIP LOST</div>
              <div className="flex gap-1.5">
                {snap.hasSpareAlly && (
                  <button type="button" onClick={handleTakeCommand} className="flex-1 cursor-pointer rounded bg-sky-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-sky-500">
                    Take Cmd (Tab)
                  </button>
                )}
                <button type="button" onClick={handleRespawnFlagship} className="flex-1 cursor-pointer rounded bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500">
                  {isCampaign ? 'Respawn Port' : 'Respawn Ship'}
                </button>
              </div>
            </div>
          )}
          {snap.ship !== null && (
            <HudWeaponGroups groups={snap.ship.weaponGroups} fireGroupsMask={snap.ship.fireGroupsMask} />
          )}
        </div>

        <div className="mt-3 grid grid-cols-2 gap-1.5 font-mono text-xs">
          <button type="button" onClick={onOpenDrydock} className="col-span-2 cursor-pointer rounded border border-cyan-500/70 bg-cyan-900/50 px-2.5 py-1.5 font-semibold text-cyan-100 hover:bg-cyan-800/70">
            Open Ship Drydock (B)
          </button>
          <button type="button" onClick={handleTogglePause} className="cursor-pointer rounded bg-sky-600/80 px-2.5 py-1.5 font-medium text-white hover:bg-sky-500">
            {snap.paused ? 'Resume' : 'Pause'}
          </button>
          <button type="button" onClick={handleStepOnce} className="cursor-pointer rounded border border-slate-600 bg-slate-800/80 px-2.5 py-1.5 font-medium text-slate-200 hover:bg-slate-700">
            Step +1
          </button>
          {!isCampaign ? (
            <>
              <button type="button" onClick={handleSpawnWave} className="cursor-pointer rounded border border-orange-700/70 bg-orange-950/60 px-2.5 py-1.5 font-medium text-orange-200 hover:bg-orange-900/70">
                +4v4 Wave
              </button>
              <button type="button" onClick={handleRepair} className="cursor-pointer rounded border border-cyan-700/70 bg-cyan-950/60 px-2.5 py-1.5 font-medium text-cyan-200 hover:bg-cyan-900/70">
                Repair Hull
              </button>
              <select
                value={arenaEnemyFaction}
                onChange={(e) => setArenaEnemyFaction(e.target.value as ArsenalFactionId | 'mixed')}
                className="col-span-2 cursor-pointer rounded border border-slate-700 bg-slate-900/90 px-2 py-1 text-[11px] text-orange-200 focus:border-orange-400 focus:outline-none"
              >
                <option value="mixed">Wave Opponent: Mixed 3-Faction</option>
                {getAvailableFactions().map((p) => (
                  <option key={p.meta.id} value={p.meta.id}>Wave Opponent: {p.meta.code} ({p.meta.name})</option>
                ))}
              </select>
            </>
          ) : (
            <>
              <button type="button" onClick={onToggleChart} className="cursor-pointer rounded border border-sky-700/70 bg-sky-950/60 px-2.5 py-1.5 font-medium text-sky-200 hover:bg-sky-900/70">
                {chartOpen ? 'Hide Chart (M)' : 'World Chart (M)'}
              </button>
              <button type="button" onClick={() => setShowSaves(true)} className="cursor-pointer rounded border border-emerald-700/70 bg-emerald-950/60 px-2.5 py-1.5 font-medium text-emerald-200 hover:bg-emerald-900/70">
                Saves
              </button>
            </>
          )}
          <button type="button" onClick={handleTogglePilot} className={`cursor-pointer rounded border px-2.5 py-1.5 font-medium ${pilotAi ? 'border-violet-600/70 bg-violet-950/60 text-violet-200 hover:bg-violet-900/70' : 'border-slate-600 bg-slate-800/80 text-slate-200 hover:bg-slate-700'}`}>
            Pilot: {pilotAi ? 'AI (G)' : 'Manual (G)'}
          </button>
          <button type="button" onClick={() => { viewport.toggleFollow(); refresh(); }} className={`cursor-pointer rounded border px-2.5 py-1.5 font-medium ${snap.followEnabled ? 'border-emerald-600/70 bg-emerald-950/60 text-emerald-200 hover:bg-emerald-900/70' : 'border-slate-600 bg-slate-800/80 text-slate-200 hover:bg-slate-700'}`}>
            Cam: {snap.followEnabled ? 'Follow (C)' : 'Free (C)'}
          </button>
          <button type="button" onClick={() => { const n = shipRenderer.toggleDebug(); combatRenderer.setDebugEnabled(n); refresh(); }} className="cursor-pointer rounded border border-slate-600 bg-slate-800/80 px-2.5 py-1.5 font-medium text-slate-200 hover:bg-slate-700">
            Debug (F1): {snap.debugEnabled ? 'ON' : 'OFF'}
          </button>
          <button type="button" onClick={onExitToMenu} className="cursor-pointer rounded border border-slate-600 bg-slate-800/80 px-2.5 py-1.5 font-medium text-slate-200 hover:bg-red-950/60 hover:border-red-700/60 hover:text-red-200">
            Exit to Menu
          </button>
        </div>

        <footer className="mt-2.5 border-t border-slate-800 pt-2 font-mono text-[10px] text-slate-400 text-center">
          WASD: Helm • LMB/RMB/Space/R: Fire • Edge: Pan • B: Drydock{isCampaign ? ' • M: Chart' : ''}
        </footer>
      </section>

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
