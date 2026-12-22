import { AudioEngine } from './audio/audioEngine';
import type { ArenaScenarioId } from './data/arenaScenarios';
import { STARTER_KEEL_BLUEPRINT } from './data/blueprints';
import { InputController } from './input/controller';
import { EditorController } from './input/editorController';
import { getActiveModIds } from './mods/modLoader';
import { CoopClient } from './net/coopClient';
import { CoopWorldAdapter, createLocalWorldHandle, type GameWorldHandle } from './net/worldHandle';
import { EditorRenderer } from './render/editorRenderer';
import { SceneRenderer } from './render/sceneRenderer';
import { Viewport } from './render/viewport';
import type { ShipBlueprint } from './schemas/blueprint';
import type { CampaignConfig, DifficultyMode } from './schemas/campaign';
import type { CampaignSave } from './schemas/campaignSave';
import type { CoopPlayerIdentity } from './schemas/coop';
import type { GraphicsSettings } from './schemas/graphicsSettings';
import { BlueprintEditor } from './sim/blueprintEditor';
import { blueprintSnapshotsEqual, blueprintStructureEqual } from './sim/blueprintStamp';
import { FIXED_DT, MAX_FRAME_DELTA_S } from './sim/constants';
import type { FactionId } from './sim/shipTypes';
import { World } from './sim/world';
import type { CampaignVictoryPhase } from './sim/worldTypes';
import { saveCampaignSlot } from './ui/campaignSaveStorage';
import { loadGraphicsSettings, saveGraphicsSettings } from './ui/graphicsSettingsStorage';
import { loadWorkingDraft } from './ui/hangarStorage';

export type AppScreen = 'menu' | 'campaign_setup' | 'playing' | 'drydock';

export interface SessionSnapshot {
  readonly screen: AppScreen;
  readonly world: GameWorldHandle | null;
  readonly worldInstanceId: number;
  readonly chartOpen: boolean;
  readonly settingsOpen: boolean;
  readonly devConsoleOpen: boolean;
  readonly graphicsSettings: GraphicsSettings;
  readonly lastDisconnectNotice: string | null;
}

/** Coordinates Menu, Campaign Setup, Live Simulation, Drydock, AudioEngine, Settings & Dev Console. */
export class AppSession {
  readonly viewport: Viewport;
  readonly sceneRenderer: SceneRenderer;
  readonly editorRenderer: EditorRenderer;
  readonly audioEngine: AudioEngine;
  readonly editor: BlueprintEditor;
  readonly inputController: InputController;
  readonly editorController: EditorController;

  private world: GameWorldHandle | null = null;
  private worldInstanceId = 0;
  private screen: AppScreen = 'menu';
  private chartOpen = false; private settingsOpen = false; private devConsoleOpen = false;
  private hudModalOpen = false; private worldPauseLocked = false;
  private wasPausedBeforeDrydock = false; private wasPausedBeforeModal = false; private hadFlagship = false;
  private savedSkirmishCam = { x: 0, y: 0, ppm: 10, follow: true };
  private savedDrydockCam = { x: 0, y: 0, ppm: 24 };
  private accumulatorS = 0;
  private graphicsSettings: GraphicsSettings = loadGraphicsSettings();
  private lastAutosaveDocked = false; private lastAutosavePorts = 0;
  private lastAutosaveVictoryPhase: CampaignVictoryPhase = 'expanding';
  private lastDisconnectNotice: string | null = null; private lastSeenCoopPingId = 0;
  private readonly listeners = new Set<() => void>();

  constructor(viewport: Viewport) {
    this.viewport = viewport; this.sceneRenderer = new SceneRenderer(viewport, this.graphicsSettings);
    this.editorRenderer = new EditorRenderer(viewport.worldLayer); this.editorRenderer.setColorblindTeams(this.graphicsSettings.colorblindTeams);
    this.audioEngine = new AudioEngine(); this.audioEngine.applySettings(this.graphicsSettings.audio);
    this.editor = new BlueprintEditor(loadWorkingDraft() ?? STARTER_KEEL_BLUEPRINT);
    this.inputController = new InputController(null, viewport, this.sceneRenderer, this.enterDrydock, this.toggleChart, this.takeCommandAllied, this.toggleSettings);
    this.editorController = new EditorController(this.editor, viewport, { onLaunchFlagship: () => this.leaveDrydock(this.editor.buildLaunchBlueprint()), onCancelDrydock: () => this.leaveDrydock(null) });
    if (typeof window !== 'undefined') window.addEventListener('keydown', this.onGlobalKeyDown);
    this.hideAllWorldLayers();
  }

  private readonly onGlobalKeyDown = (e: KeyboardEvent): void => {
    if (this.screen !== 'playing' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.code === 'Backquote') { e.preventDefault(); this.toggleDevConsole(); }
  };

  subscribe(fn: () => void): () => void { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  private emit(): void { for (const fn of this.listeners) fn(); }
  getSnapshot(): SessionSnapshot {
    return {
      screen: this.screen, world: this.world, worldInstanceId: this.worldInstanceId, chartOpen: this.chartOpen,
      settingsOpen: this.settingsOpen, devConsoleOpen: this.devConsoleOpen, graphicsSettings: this.graphicsSettings, lastDisconnectNotice: this.lastDisconnectNotice,
    };
  }
  dismissDisconnectNotice = (): void => { this.lastDisconnectNotice = null; this.emit(); };
  updateGraphicsSettings = (next: GraphicsSettings): void => {
    this.graphicsSettings = next; saveGraphicsSettings(next); this.sceneRenderer.applySettings(next);
    this.audioEngine.applySettings(next.audio); this.editorRenderer.setColorblindTeams(next.colorblindTeams); this.emit();
  };
  private syncModalLock(): void {
    const locked = this.hudModalOpen || this.settingsOpen;
    if (this.screen === 'drydock') { this.editorController.setEnabled(!locked); return; }
    if (this.screen !== 'playing' || this.world === null || locked === this.worldPauseLocked) return;
    this.worldPauseLocked = locked;
    if (locked) {
      this.viewport.resetInteraction(); this.inputController.setEnabled(false);
      if (!this.world.isCoop) { this.wasPausedBeforeModal = this.world.getState().paused; this.world.setPaused(true); }
    } else {
      if (!this.world.isCoop) this.world.setPaused(this.wasPausedBeforeModal);
      this.inputController.setEnabled(true);
    }
  }
  setModalPaused = (open: boolean): void => { this.hudModalOpen = open; this.syncModalLock(); };
  setSettingsOpen = (open: boolean): void => { if (this.settingsOpen !== open) { this.settingsOpen = open; this.syncModalLock(); this.emit(); } };
  toggleSettings = (): void => { this.setSettingsOpen(!this.settingsOpen); };
  toggleDevConsole = (): void => { if (this.screen === 'playing') { this.devConsoleOpen = !this.devConsoleOpen; this.emit(); } };
  private hideAllWorldLayers(): void { this.sceneRenderer.setVisible(false); this.editorRenderer.setVisible(false); }
  openCampaignSetup = (): void => { this.screen = 'campaign_setup'; this.emit(); };
  onModsChanged = (): void => { this.editor.sanitizeForRegistry(); this.emit(); };

  backToMenu = (): void => {
    this.quickAutosave(); this.hudModalOpen = false; this.settingsOpen = false; this.devConsoleOpen = false; this.worldPauseLocked = false;
    this.viewport.resetInteraction(); this.inputController.setChartOpen(false);
    this.inputController.setEnabled(false); this.editorController.setEnabled(false); this.inputController.setWorld(null);
    if (this.world !== null) { this.world.dispose(); this.world = null; }
    this.sceneRenderer.resetCaches(); this.audioEngine.resetCursor();
    this.hideAllWorldLayers(); this.viewport.renderBlank(); this.chartOpen = false; this.screen = 'menu'; this.emit();
  };

  startCampaign = (config: CampaignConfig): void => {
    this.editor.setActiveFaction(config.playerFaction); this.editor.sanitizeForRegistry();
    this.launchWorld(createLocalWorldHandle(new World({ mode: 'campaign', difficulty: config.difficulty, friendlyFire: config.difficulty === 'hardcore', campaign: config })), 9);
  };
  loadCampaignSave = (save: CampaignSave): void => {
    this.editor.setActiveFaction(save.campaignConfig.playerFaction); this.editor.sanitizeForRegistry();
    this.launchWorld(createLocalWorldHandle(new World({ campaignSave: save })), 9);
  };
  saveCampaignToSlot = (slotId: string, slotName: string): CampaignSave | null => {
    if (this.world === null || this.world.getState().mode !== 'campaign') return null;
    const save = this.world.exportCampaignSave(slotId, slotName, getActiveModIds());
    if (save !== null) saveCampaignSlot(save);
    return save;
  };
  private quickAutosave(): void {
    if (this.world !== null && this.world.getState().mode === 'campaign' && this.world.getFlagshipPosition() !== null) {
      this.saveCampaignToSlot('autosave', 'Quick Autosave');
    }
  }
  startArena = (difficulty: DifficultyMode, arenaScenario?: ArenaScenarioId): void => {
    this.launchWorld(createLocalWorldHandle(new World({ sandbox: true, mode: 'arena', difficulty, friendlyFire: difficulty === 'hardcore', arenaScenario })), 10);
  };
  joinCoopRealm = async (serverUrl: string, identity: CoopPlayerIdentity): Promise<void> => {
    const client = new CoopClient();
    const adapter = new CoopWorldAdapter(client);
    let disconnectedBeforeLaunch: string | null = null;
    client.onDisconnect((reason) => {
      if (this.world === adapter) { this.lastDisconnectNotice = reason; this.backToMenu(); }
      else disconnectedBeforeLaunch = reason;
    });
    client.onWelcome(() => { if (this.world === adapter) { this.editor.sanitizeForRegistry(); this.emit(); } });
    try { await client.connect(serverUrl, identity); } catch (err) { adapter.dispose(); throw err; }
    if (disconnectedBeforeLaunch !== null) { adapter.dispose(); throw new Error(disconnectedBeforeLaunch); }
    this.lastDisconnectNotice = null;
    client.stepFrame(performance.now());
    this.editor.setActiveFaction('coalition'); this.editor.sanitizeForRegistry();
    this.launchWorld(adapter, 9);
  };

  private launchWorld(nextWorld: GameWorldHandle, initialPpm: number): void {
    if (this.world !== null) this.world.dispose();
    this.world = nextWorld; this.worldInstanceId += 1; this.hudModalOpen = false; this.settingsOpen = false;
    this.worldPauseLocked = false; this.accumulatorS = 0; this.chartOpen = false; this.inputController.setChartOpen(false);
    this.sceneRenderer.resetCaches(); this.audioEngine.resetCursor(); this.editorRenderer.setVisible(false);
    this.viewport.setMode('skirmish'); this.sceneRenderer.setVisible(true);

    const pos = nextWorld.getFlagshipPosition(); const bp = nextWorld.getFlagshipBlueprint();
    this.viewport.setCamera(pos?.x ?? 0, pos?.y ?? 0, initialPpm, true);
    if (bp !== null) this.editor.loadBlueprint(bp);
    this.hadFlagship = pos !== null;
    const st = nextWorld.getState();
    this.lastSeenCoopPingId = 0;
    this.lastAutosaveDocked = st.dockedPortName !== null;
    this.lastAutosavePorts = st.progression?.portsControlled ?? 0;
    this.lastAutosaveVictoryPhase = st.progression?.victory.phase ?? 'expanding';

    this.inputController.setWorld(nextWorld); this.editorController.setEnabled(false); this.inputController.setEnabled(true);
    this.screen = 'playing'; this.emit();
  }

  toggleChart = (): void => {
    const mode = this.world?.getState().mode;
    if (this.screen !== 'playing' || (mode !== 'campaign' && mode !== 'coop')) return;
    this.chartOpen = !this.chartOpen; this.inputController.setChartOpen(this.chartOpen); this.emit();
  };
  takeCommandAllied = (): void => {
    if (this.screen !== 'playing' || this.world === null) return;
    this.world.enqueueCommand({ type: 'take_command_allied' }); this.world.drainCommands();
    if (this.world.getFlagshipPosition() !== null) this.viewport.setFollowEnabled(true);
  };
  enterDrydock = (): void => {
    if (this.screen !== 'playing' || this.world === null) return;
    this.chartOpen = false; this.inputController.setChartOpen(false); this.hudModalOpen = false; this.settingsOpen = false;
    this.worldPauseLocked = false; this.world.enqueueCommand({ type: 'bank_salvage_now' }); this.world.drainCommands();
    const cam = this.viewport.getCameraView();
    this.savedSkirmishCam = { x: cam.centerX_M, y: cam.centerY_M, ppm: cam.pixelsPerMeter, follow: cam.followEnabled };
    if (this.world.coop !== undefined) this.world.coop.setDrydock(true);
    else { this.wasPausedBeforeDrydock = this.world.getState().paused; this.world.setPaused(true); }
    const flagshipBp = this.world.getFlagshipBlueprint();
    if (flagshipBp !== null) this.editor.loadBlueprint(flagshipBp); else this.editor.sanitizeForRegistry();
    this.inputController.setEnabled(false); this.editorController.setEnabled(true); this.sceneRenderer.setVisible(false);
    this.viewport.setMode('drydock'); this.viewport.setCamera(this.savedDrydockCam.x, this.savedDrydockCam.y, this.savedDrydockCam.ppm, false);
    this.editorRenderer.setVisible(true); this.screen = 'drydock'; this.emit();
  };

  leaveDrydock = (launchBp: ShipBlueprint | null): void => {
    if (this.screen !== 'drydock' || this.world === null) return;
    const liveBp = this.world.getFlagshipBlueprint();
    const liveShipAlive = this.world.getState().flagship !== null;
    const structureSame = liveShipAlive && launchBp !== null && liveBp !== null && blueprintStructureEqual(liveBp.blocks, launchBp.blocks);
    const exactSame = structureSame && liveBp.name === launchBp.name && blueprintSnapshotsEqual(liveBp.blocks, launchBp.blocks);
    if (launchBp !== null && !structureSame && !this.world.validateFlagshipRefit(launchBp, !liveShipAlive).ok) return;

    const cam = this.viewport.getCameraView();
    this.savedDrydockCam = { x: cam.centerX_M, y: cam.centerY_M, ppm: cam.pixelsPerMeter };
    this.editorController.setEnabled(false); this.editorRenderer.setVisible(false);
    this.viewport.setMode('skirmish'); this.sceneRenderer.setVisible(true);
    if (this.world.coop !== undefined) {
      this.world.coop.setDrydock(false);
      const latestSeq = this.world.getState().visualEvents.latestSeq;
      this.sceneRenderer.syncEventCursor(latestSeq); this.audioEngine.syncCursorToLatest(latestSeq);
    }

    const changed = launchBp !== null && (!structureSame || !exactSame);
    if (changed) {
      this.world.enqueueCommand({ type: structureSame ? 'update_flagship_bindings' : liveShipAlive ? 'replace_flagship' : 'respawn_flagship', blueprint: launchBp });
      this.world.drainCommands(); this.world.setPaused(false); this.quickAutosave();
    } else if (!this.world.isCoop) {
      this.world.setPaused(this.wasPausedBeforeDrydock);
    }
    this.viewport.setCamera(this.savedSkirmishCam.x, this.savedSkirmishCam.y, this.savedSkirmishCam.ppm, changed && !structureSame ? true : this.savedSkirmishCam.follow);
    this.settingsOpen = false; this.worldPauseLocked = false;
    this.inputController.setEnabled(true); this.screen = 'playing'; this.emit();
  };

  spawnInArena = (bp: ShipBlueprint, faction: FactionId): void => {
    if (this.world === null || this.world.getState().mode !== 'arena') return;
    this.world.enqueueCommand({ type: 'spawn_blueprint_ship', blueprint: bp, faction }); this.world.drainCommands();
  };

  private pollCoopPingAudio(pings: readonly { readonly id: number; readonly playerId: string }[], localPlayerId: string): void {
    for (const pg of pings) if (pg.id > this.lastSeenCoopPingId) {
      this.lastSeenCoopPingId = pg.id; if (pg.playerId !== localPlayerId) this.audioEngine.playUiSound('confirm');
    }
  }

  stepFrame(nowMs: number, frameDeltaS: number): void {
    const clampedDt = Math.min(frameDeltaS, MAX_FRAME_DELTA_S);
    if (this.screen === 'playing' && this.world !== null) {
      this.viewport.updateEdgePan(clampedDt);
      const current = this.world.getState();
      if (current.flagship !== null) this.viewport.updateFollowTarget(current.flagship.x_M, current.flagship.y_M);
      this.inputController.syncFrameAim();

      let state = current; let lagS = 0; let renderAlpha = 1;
      let coopOverlay: ReturnType<NonNullable<typeof this.world.coop>['getOverlayData']> | null = null;
      if (this.world.coop !== undefined) {
        state = this.world.coop.stepClient(nowMs);
        coopOverlay = this.world.coop.getOverlayData();
        this.pollCoopPingAudio(coopOverlay.pings, coopOverlay.localPlayerId);
      } else {
        this.accumulatorS += clampedDt;
        while (this.accumulatorS >= FIXED_DT) { this.world.advanceTick(); this.accumulatorS -= FIXED_DT; }
        state = this.world.getState();
        renderAlpha = state.paused ? 1 : Math.max(0, Math.min(1, this.accumulatorS / FIXED_DT));
        lagS = (1 - renderAlpha) * FIXED_DT;
        if (state.mode === 'campaign' && state.progression !== null) {
          const dockedNow = state.dockedPortName !== null; const portsNow = state.progression.portsControlled; const victoryNow = state.progression.victory.phase;
          if ((dockedNow && !this.lastAutosaveDocked) || portsNow > this.lastAutosavePorts || (victoryNow === 'victory' && this.lastAutosaveVictoryPhase !== 'victory')) this.quickAutosave();
          this.lastAutosaveDocked = dockedNow; this.lastAutosavePorts = portsNow; this.lastAutosaveVictoryPhase = victoryNow;
        }
      }
      if (this.hadFlagship && state.flagship === null) this.viewport.setFollowEnabled(false);
      this.hadFlagship = state.flagship !== null;
      if (state.flagship !== null) this.viewport.updateFollowTarget(state.flagship.x_M - state.flagship.vx_MS * lagS, state.flagship.y_M - state.flagship.vy_MS * lagS);
      this.sceneRenderer.render(state, renderAlpha, coopOverlay);
      this.audioEngine.step(state, this.screen, this.viewport.getCameraView(), this.sceneRenderer.getEnvironmentState(), this.chartOpen);
      this.viewport.render(state);
    } else if (this.screen === 'drydock' && this.world !== null) {
      if (this.world.coop !== undefined) this.world.coop.stepClient(nowMs);
      this.audioEngine.step(null, this.screen, this.viewport.getCameraView(), this.sceneRenderer.getEnvironmentState(), false);
      this.editorController.updateFramePan(clampedDt);
      this.editorRenderer.render(this.editor, this.editorController.getOverlayState(), nowMs * 0.001);
      this.viewport.render(this.world.getState());
    } else this.audioEngine.step(null, this.screen, this.viewport.getCameraView(), this.sceneRenderer.getEnvironmentState(), false);
  }

  destroy(): void {
    if (typeof window !== 'undefined') window.removeEventListener('keydown', this.onGlobalKeyDown);
    this.audioEngine.destroy(); this.editorController.destroy(); this.inputController.destroy();
    this.editorRenderer.destroy(); this.sceneRenderer.destroy(); this.viewport.destroy(); this.world?.dispose();
  }
}
