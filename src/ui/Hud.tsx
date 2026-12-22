import { useCallback, useEffect, useState } from 'react';
import { type ArenaScenarioId } from '../data/arenaScenarios';
import { getFactionPack } from '../data/blocks';
import { getPortTypeSpec } from '../data/portSpecs';
import type { GameWorldHandle } from '../net/worldHandle';
import type { SceneRenderer } from '../render/sceneRenderer';
import type { Viewport } from '../render/viewport';
import type { PortDistributionMode, PortType } from '../schemas/campaign';
import type { CampaignSave } from '../schemas/campaignSave';
import type { CoopPingKind } from '../schemas/coop';
import type { ArsenalFactionId } from '../schemas/faction';
import type { EnvironmentPreset, GraphicsSettings } from '../schemas/graphicsSettings';
import { CampaignMinimap } from './CampaignMinimap';
import { CampaignSavesModal } from './CampaignSavesModal';
import { CampaignObjectiveBar, CampaignVictoryModal } from './CampaignVictoryModal';
import { CoopAdminModal } from './CoopAdminModal';
import { CoopRespawnModal } from './CoopRespawnModal';
import { CoopSquadBar } from './CoopSquadBar';
import { DevConsolePanel } from './DevConsolePanel';
import { HudArenaBox } from './HudArenaBox';
import { captureHudSnapshot, formatRepairLabel, type HudSnapshot } from './hudSnapshot';
import { HudToastStack } from './HudToastStack';
import { HudWeaponGroups } from './HudWeaponGroups';
import { CicBadge } from './theme/CicBadge';
import { CicButton } from './theme/CicButton';
import { CicMeter } from './theme/CicMeter';
import { CicPanel } from './theme/CicPanel';
import { CicTabs, type CicTabItem } from './theme/CicTabs';

type HudTabId = 'combat' | 'operations';
const HUD_TABS: readonly CicTabItem<HudTabId>[] = [
  { id: 'combat', label: 'Combat' },
  { id: 'operations', label: 'Operations' },
];
const QUICK_ENV_ITEMS: readonly CicTabItem<EnvironmentPreset>[] = [
  { id: 'auto', label: 'Auto' }, { id: 'day', label: 'Day' }, { id: 'dusk', label: 'Dusk' },
  { id: 'night', label: 'Night' }, { id: 'storm', label: 'Storm' },
];

interface HudProps {
  readonly world: GameWorldHandle; readonly viewport: Viewport; readonly sceneRenderer: SceneRenderer;
  readonly chartOpen: boolean; readonly devConsoleOpen: boolean; readonly graphicsSettings: GraphicsSettings;
  readonly onUpdateGraphicsSettings: (next: GraphicsSettings) => void;
  readonly onOpenDrydock: () => void; readonly onToggleChart: () => void;
  readonly onOpenSettings: () => void; readonly onToggleDevConsole: () => void;
  readonly onExitToMenu: () => void;
  readonly onSaveCampaign: (slotId: string, slotName: string) => CampaignSave | null;
  readonly onLoadCampaign: (save: CampaignSave) => void;
  readonly onModalPaused: (open: boolean) => void;
}

export function Hud({
  world, viewport, sceneRenderer, chartOpen, devConsoleOpen, graphicsSettings,
  onUpdateGraphicsSettings, onOpenDrydock, onToggleChart, onOpenSettings,
  onToggleDevConsole, onExitToMenu, onSaveCampaign, onLoadCampaign, onModalPaused,
}: HudProps) {
  const [snap, setSnap] = useState<HudSnapshot>(() => captureHudSnapshot(world, viewport, sceneRenderer));
  const [hudTab, setHudTab] = useState<HudTabId>('combat');
  const [arenaEnemyFaction, setArenaEnemyFaction] = useState<ArsenalFactionId | 'mixed'>('mixed');
  const [showSaves, setShowSaves] = useState(false);
  const [showCoopAdmin, setShowCoopAdmin] = useState(false);

  const refresh = useCallback(() => { setSnap(captureHudSnapshot(world, viewport, sceneRenderer)); }, [world, viewport, sceneRenderer]);
  useEffect(() => { const id = window.setInterval(refresh, 100); return () => window.clearInterval(id); }, [refresh]);

  const handleTogglePause = () => { world.enqueueCommand({ type: 'set_paused', paused: !snap.paused }); world.drainCommands(); refresh(); };
  const handleStepOnce = () => { world.enqueueCommand({ type: 'set_paused', paused: true }); world.enqueueCommand({ type: 'step_once' }); world.advanceTick(); refresh(); };
  const handleSpawnWave = () => { world.enqueueCommand({ type: 'spawn_skirmish_wave', perSideCount: 4, enemyFaction: arenaEnemyFaction }); world.drainCommands(); refresh(); };
  const handleLoadScenario = (nextId: ArenaScenarioId) => {
    world.enqueueCommand({ type: 'load_arena_scenario', scenarioId: nextId });
    world.drainCommands();
    const pos = world.getFlagshipPosition();
    viewport.setCamera(pos?.x ?? 0, pos?.y ?? 0, 10, true);
    refresh();
  };
  const handleRepair = () => { world.enqueueCommand({ type: snap.mode === 'arena' ? 'repair_ship' : 'instant_dock_repair' }); world.drainCommands(); refresh(); };
  const handleTakeCommand = () => { world.enqueueCommand({ type: 'take_command_allied' }); world.drainCommands(); if (world.getFlagshipPosition() !== null) viewport.setFollowEnabled(true); refresh(); };
  const handleRespawnFlagship = () => { world.enqueueCommand({ type: 'respawn_flagship' }); world.drainCommands(); viewport.setFollowEnabled(true); refresh(); };
  const handleTogglePilot = () => { world.enqueueCommand({ type: 'set_flagship_ai', enabled: !(snap.ship?.aiControlled ?? false) }); world.drainCommands(); refresh(); };
  const handleFastTransit = (portId: string) => { world.enqueueCommand({ type: 'fast_transit_port', portId }); world.drainCommands(); viewport.setFollowEnabled(true); if (chartOpen) onToggleChart(); refresh(); };
  const handleSetTradeTaxShare = (share: number) => { world.enqueueCommand({ type: 'set_trade_tax_share', share }); world.drainCommands(); refresh(); };
  const handleSetPortUpgradePolicy = (distributionMode: PortDistributionMode, priorityOrder?: readonly PortType[]) => { world.enqueueCommand({ type: 'set_port_upgrade_policy', distributionMode, priorityOrder }); world.drainCommands(); refresh(); };

  const pilotAi = snap.ship?.aiControlled ?? false;
  const isCampaign = snap.mode === 'campaign';
  const isCoop = snap.mode === 'coop';
  const isTheater = isCampaign || isCoop;
  const prog = snap.progression;
  const showVictory = isCampaign && prog !== null && prog.victory.phase === 'victory' && !prog.victory.dismissed;
  const showCoopRespawn = isCoop && snap.ship === null && (snap.coop?.hasReceivedSnapshot ?? false);
  useEffect(() => {
    onModalPaused(showSaves || showVictory || showCoopAdmin || showCoopRespawn);
    return () => onModalPaused(false);
  }, [showSaves, showVictory, showCoopAdmin, showCoopRespawn, onModalPaused]);

  return (
    <div className="flex items-start gap-3 p-3">
      <CicPanel as="section" tone={snap.ship === null ? 'hostile' : snap.paused ? 'warn' : 'default'} className="pointer-events-auto max-h-[calc(100vh-1.5rem)] w-80 overflow-y-auto px-3 py-2.5">
        <header className="flex items-center justify-between gap-1.5 pb-2">
          <div className="flex items-center gap-1 min-w-0">
            <span className="cic-title text-sm font-bold text-slate-100 whitespace-nowrap">{isCoop ? 'CO-OP REALM' : isCampaign ? 'CAMPAIGN' : 'ARENA'}</span>
            <CicBadge tone={snap.difficulty === 'hardcore' ? 'hostile' : 'accent'} className="whitespace-nowrap">
              {snap.difficulty === 'hardcore' ? 'HC' : 'CASUAL'}
            </CicBadge>
            <CicBadge tone="muted" className="whitespace-nowrap">{snap.environmentKind.toUpperCase()}</CicBadge>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {snap.paused && <CicBadge tone="warn" className="whitespace-nowrap">PAUSED</CicBadge>}
            <CicButton variant="ghost" size="xs" onClick={onOpenSettings} className="px-2 whitespace-nowrap">
              Menu <span className="cic-kbd">Esc</span>
            </CicButton>
          </div>
        </header>

        <CicTabs items={HUD_TABS} value={hudTab} onChange={setHudTab} variant="underline" size="xs" fullWidth />

        {hudTab === 'combat' && (
          <div className="mt-2.5 space-y-2.5">
            <div className="flex items-center justify-between rounded border border-slate-800 bg-slate-950/70 px-2.5 py-1.5 text-xs">
              <span className="text-slate-400">Theater Strength</span>
              <span className="font-mono tabular-nums font-semibold">
                <span className="text-sky-300">{snap.allyCount} Allied</span>
                <span className="mx-1.5 text-slate-600">vs</span>
                <span className="text-red-300">{snap.enemyCount} Hostile</span>
              </span>
            </div>

            {isTheater && prog !== null && (
              <div className="space-y-1.5">
                {isCampaign ? <CampaignObjectiveBar victory={prog.victory} portsControlled={prog.portsControlled} totalPorts={prog.totalPorts} /> : (
                  <div className="flex items-center justify-between rounded border border-emerald-500/40 bg-emerald-950/35 px-2.5 py-1 text-[10px] text-emerald-200">
                    <span className="font-semibold">CF-0 FRONTIER</span><span className="font-mono">{snap.coop?.discoveredChunks.length ?? 1} Sectors Explored</span>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 rounded border border-slate-800 bg-slate-950/70 px-2.5 py-1.5 text-[11px]">
                  <div>
                    <span className="text-slate-400">Banked </span><span className="font-mono font-bold text-amber-300">{prog.bankedC} C</span>
                    {prog.portNetwork.playerTradeRateCPerMin > 0 && <span className="font-mono ml-1 text-[10px] text-emerald-300">(+{prog.portNetwork.playerTradeRateCPerMin}/m)</span>}
                  </div>
                  <div className="text-right"><span className="text-slate-400">Hold </span><span className="font-mono font-bold text-cyan-300">{prog.unbankedR}/{prog.cargoCapR} R</span></div>
                  <div><span className="text-slate-400">Budget </span><span className="font-mono font-semibold text-sky-200">{prog.pCap} P</span></div>
                  <div className="text-right"><span className="text-slate-400">Ports </span><span className="font-mono text-emerald-300">{prog.portsControlled}/{prog.totalPorts}</span> <span className="font-mono text-slate-500">• {prog.activeEscorts}/{prog.maxEscorts} Esc</span></div>
                </div>
              </div>
            )}

            {isTheater && snap.dockedPortName !== null && (
              <div className="flex items-center justify-between gap-2 rounded border border-cyan-500/50 bg-cyan-950/50 px-2.5 py-1.5 text-[11px] text-cyan-100">
                <span className="truncate">
                  DOCKED: {snap.dockedPortName}
                  {snap.dockedPortType !== null && snap.dockedPortTier !== null ? ` [${getPortTypeSpec(snap.dockedPortType).shortTag} T${snap.dockedPortTier}]` : ''}
                </span>
                <CicButton variant="primary" size="xs" onClick={handleRepair} className="h-6 shrink-0 px-2 text-[10px]">Repair</CicButton>
              </div>
            )}

            {isTheater && snap.activeCapturePort !== null && (
              <div className={`rounded border px-2.5 py-1.5 text-[11px] ${snap.activeCapturePort.state === 'contested' ? 'border-amber-500/60 bg-amber-950/50 text-amber-200' : 'border-sky-500/60 bg-sky-950/50 text-sky-200'}`}>
                <div className="flex items-center justify-between">
                  <span className="cic-title font-semibold">{snap.activeCapturePort.state === 'contested' ? 'CONTESTED' : 'CAPTURING'} {snap.activeCapturePort.name}</span>
                  <span className="font-mono">{Math.round(snap.activeCapturePort.progress * 100)}%</span>
                </div>
                <CicMeter ratio={snap.activeCapturePort.progress} tone={snap.activeCapturePort.state === 'contested' ? 'warn' : 'accent'} className="mt-1" />
              </div>
            )}

            {snap.ship !== null ? (
              <div className="rounded border border-slate-800 bg-slate-950/60 p-2.5">
                <div className="flex items-center justify-between pb-1.5">
                  <span className="cic-title text-sm font-bold text-sky-200">{snap.ship.name}</span>
                  <CicBadge tone={pilotAi ? 'warn' : 'ok'}>{pilotAi ? `AI:${snap.ship.aiState}` : 'MANUAL'}</CicBadge>
                </div>
                <dl className="grid grid-cols-2 gap-y-0.5 text-[11px] text-slate-300">
                  <dt className="text-slate-400">Speed</dt>
                  <dd className="font-mono text-right tabular-nums text-slate-100">{snap.ship.speed_MS.toFixed(1)} m/s</dd>
                  <dt className="text-slate-400">Hull / Mass</dt>
                  <dd className="font-mono text-right tabular-nums text-slate-100">{snap.ship.aliveCount}/{snap.ship.totalCount} • {snap.ship.massT.toFixed(0)} t</dd>
                  <dt className="text-slate-400">Integrity</dt>
                  <dd className="font-mono text-right tabular-nums text-cyan-300">{formatRepairLabel(snap.ship)}</dd>
                </dl>
                <CicMeter ratio={snap.ship.totalCount > 0 ? snap.ship.aliveCount / snap.ship.totalCount : 0} tone={snap.ship.aliveCount < snap.ship.totalCount * 0.5 ? 'warn' : 'ok'} className="mt-1.5" />
                <HudWeaponGroups
                  groups={snap.ship.weaponGroups} fireGroupsMask={snap.ship.fireGroupsMask} countermeasures={snap.ship.countermeasures} lockedTargetName={snap.ship.lockedTargetName} rangeRingsEnabled={snap.rangeRingsEnabled}
                  onDeployCountermeasures={() => { world.enqueueCommand({ type: 'deploy_countermeasures' }); if (world.getState().paused) world.drainCommands(); refresh(); }} onClearTargetLock={() => { world.enqueueCommand({ type: 'set_target_lock', targetShipId: null }); if (world.getState().paused) world.drainCommands(); refresh(); }} onToggleRangeRings={() => { sceneRenderer.toggleRangeRings(); refresh(); }}
                />
              </div>
            ) : (
              <div className="space-y-2 rounded border border-red-500/60 bg-red-950/50 p-2.5 text-center text-xs">
                <div className="cic-title font-bold text-red-300">FLAGSHIP LOST</div>
                <div className="flex gap-1.5">
                  {snap.hasSpareAlly && <CicButton variant="primary" size="xs" onClick={handleTakeCommand} className="flex-1">Take Cmd (Tab)</CicButton>}
                  <CicButton variant="ok" size="xs" onClick={handleRespawnFlagship} className="flex-1">{isTheater ? 'Respawn Port' : 'Respawn Ship'}</CicButton>
                </div>
              </div>
            )}
          </div>
        )}

        {hudTab === 'operations' && (
          <div className="mt-2.5 space-y-2.5 text-xs">
            <CicButton variant="primary" size="sm" onClick={onOpenDrydock} className="w-full justify-between">
              <span>Open Ship Drydock</span><span className="cic-kbd">B</span>
            </CicButton>

            <div className="grid grid-cols-2 gap-1.5">
              <CicButton variant="secondary" size="xs" active={pilotAi} onClick={handleTogglePilot}>Pilot: {pilotAi ? 'AI (G)' : 'Manual (G)'}</CicButton>
              <CicButton variant={snap.followEnabled ? 'ok' : 'secondary'} size="xs" onClick={() => { viewport.toggleFollow(); refresh(); }}>Cam: {snap.followEnabled ? 'Follow (C)' : 'Free (C)'}</CicButton>
            </div>

            {isTheater ? (
              <div className="grid grid-cols-2 gap-1.5">
                <CicButton variant="secondary" size="xs" onClick={onToggleChart}>{chartOpen ? 'Hide Chart (M)' : 'World Chart (M)'}</CicButton>
                {isCoop ? (
                  <CicButton variant="ok" size="xs" onClick={() => world.coop?.requestBackup()}>Realm Backup (.json)</CicButton>
                ) : (
                  <CicButton variant="ok" size="xs" onClick={() => setShowSaves(true)}>Campaign Saves</CicButton>
                )}
                <CicButton variant="secondary" size="xs" disabled={snap.dockedPortName === null} onClick={handleRepair}>Dock Repair</CicButton>
                <CicButton variant="secondary" size="xs" disabled={!snap.hasSpareAlly} onClick={handleTakeCommand}>Switch Ally (Tab)</CicButton>
              </div>
            ) : (
              <HudArenaBox
                scenarioId={snap.arenaScenarioId} enemyFaction={arenaEnemyFaction}
                onChangeScenario={handleLoadScenario} onChangeEnemyFaction={setArenaEnemyFaction}
                onSpawnWave={handleSpawnWave} onRepair={handleRepair}
              />
            )}

            <div className="space-y-1 rounded border border-slate-800 bg-slate-950/60 p-2.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Sea &amp; Weather Preset</div>
              <CicTabs items={QUICK_ENV_ITEMS} value={graphicsSettings.environment} onChange={(environment) => onUpdateGraphicsSettings({ ...graphicsSettings, environment })} variant="segmented" size="xs" fullWidth />
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {!isCoop && <CicButton variant="secondary" size="xs" onClick={handleTogglePause}>{snap.paused ? 'Resume' : 'Pause'}</CicButton>}
              <CicButton variant={devConsoleOpen ? 'warn' : 'ghost'} size="xs" onClick={onToggleDevConsole}>Dev Console (~)</CicButton>
              <CicButton variant="ghost" size="xs" onClick={onOpenSettings}>Settings (Esc)</CicButton>
              <CicButton variant="hostile" size="xs" onClick={onExitToMenu}>Exit to Menu</CicButton>
            </div>
          </div>
        )}

        <footer className="mt-2.5 flex items-center justify-between border-t border-slate-800 pt-2 text-[10px] text-slate-400">
          <span><span className="cic-kbd">WASD</span> Helm • <span className="cic-kbd">T</span> Lock • <span className="cic-kbd">F</span> CM • <span className="cic-kbd">X</span> Rings</span>
          <span><span className="cic-kbd">~</span> Dev</span>
        </footer>
      </CicPanel>

      {devConsoleOpen && (
        <DevConsolePanel
          snap={snap} environment={graphicsSettings.environment}
          onTogglePause={handleTogglePause} onStepOnce={handleStepOnce}
          onToggleDebug={() => { sceneRenderer.toggleDebug(); refresh(); }} onRepair={handleRepair}
          onSpawnWave={handleSpawnWave} onSetEnvironment={(environment) => onUpdateGraphicsSettings({ ...graphicsSettings, environment })}
          onClose={onToggleDevConsole}
        />
      )}

      {isTheater && prog !== null && <HudToastStack toasts={prog.toasts} />}

      {isCoop && snap.coop !== null && (
        <CoopSquadBar
          players={snap.coop.players} localPlayerId={snap.coop.localPlayerId} realmId={snap.coop.realmId}
          status={snap.coop.status} rttMs={snap.coop.rttMs} lastError={snap.coop.lastError}
          localFlagship={snap.state.flagship} ships={snap.state.ships}
          onSquadRally={(id) => { world.coop?.sendSquadRally(id); viewport.setFollowEnabled(true); refresh(); }}
          onDismissError={() => { world.coop?.clearError(); refresh(); }}
          onOpenAdmin={() => setShowCoopAdmin(true)}
        />
      )}
      {showCoopRespawn && (
        <CoopRespawnModal ports={snap.state.ports} onRespawnAtPort={(portId) => { world.coop?.sendRespawnAtPort(portId); viewport.setFollowEnabled(true); refresh(); }} onOpenDrydock={onOpenDrydock} />
      )}
      {isCoop && showCoopAdmin && snap.coop !== null && (
        <CoopAdminModal realmId={snap.coop.realmId} onRestore={(pass, save) => world.coop?.sendAdminRestore(pass, save)} onReset={(pass, seed) => world.coop?.sendAdminReset(pass, seed)} onClose={() => setShowCoopAdmin(false)} />
      )}
      {isTheater && prog !== null && (
        <CampaignMinimap
          bounds={snap.state.arenaBounds} obstacles={snap.state.obstacles} ports={snap.state.ports} shoals={snap.state.shoals}
          ships={snap.state.ships} fleetBlips={snap.state.fleetBlips} skirmishBlips={snap.state.skirmishBlips}
          flagship={snap.state.flagship} wreckBuoy={prog.wreckBuoy} theaterAlert={prog.theaterAlert} portNetwork={prog.portNetwork}
          camera={snap.camera} expanded={chartOpen} onToggleExpanded={onToggleChart} onFastTransitPort={handleFastTransit}
          onSetTradeTaxShare={handleSetTradeTaxShare} onSetPortUpgradePolicy={handleSetPortUpgradePolicy}
          coopPlayers={snap.coop?.players} coopPings={snap.coop?.pings} discoveredChunks={snap.coop?.discoveredChunks}
          localPlayerId={snap.coop?.localPlayerId} onPlacePing={isCoop ? (kind: CoopPingKind, x: number, y: number) => world.coop?.sendPing(kind, x, y) : undefined}
        />
      )}
      {showVictory && prog !== null && (
        <CampaignVictoryModal
          victory={prog.victory} factionName={getFactionPack(prog.playerFaction).meta.name} portsControlled={prog.portsControlled} totalPorts={prog.totalPorts} bankedC={prog.bankedC} simTimeS={snap.simTimeS}
          onContinueSandbox={() => { world.enqueueCommand({ type: 'dismiss_victory' }); world.drainCommands(); refresh(); }} onOpenSaves={() => setShowSaves(true)} onExitToMenu={onExitToMenu}
        />
      )}
      {isCampaign && showSaves && (
        <CampaignSavesModal mode="ingame" canSave={snap.ship !== null} onSaveToSlot={onSaveCampaign} onLoadSave={onLoadCampaign} onClose={() => setShowSaves(false)} />
      )}
    </div>
  );
}
