import { STARTER_KEEL_BLUEPRINT } from './data/blueprints';
import { InputController } from './input/controller';
import { EditorController } from './input/editorController';
import { EditorRenderer } from './render/editorRenderer';
import { SceneRenderer } from './render/sceneRenderer';
import { Viewport } from './render/viewport';
import { getActiveModIds } from './mods/modLoader';
import type { ShipBlueprint } from './schemas/blueprint';
import type { CampaignConfig, DifficultyMode } from './schemas/campaign';
import type { CampaignSave } from './schemas/campaignSave';
import type { GraphicsSettings } from './schemas/graphicsSettings';
import { BlueprintEditor } from './sim/blueprintEditor';
import { blueprintSnapshotsEqual, blueprintStructureEqual } from './sim/blueprintStamp';
import { FIXED_DT, MAX_FRAME_DELTA_S } from './sim/constants';
import type { FactionId } from './sim/shipTypes';
import type { CampaignVictoryPhase } from './sim/worldTypes';
import { World } from './sim/world';
import { saveCampaignSlot } from './ui/campaignSaveStorage';
import { loadGraphicsSettings, saveGraphicsSettings } from './ui/graphicsSettingsStorage';
import { loadWorkingDraft } from './ui/hangarStorage';

export type AppScreen = 'menu' | 'campaign_setup' | 'playing' | 'drydock';

export interface SessionSnapshot {
  readonly screen: AppScreen;
  readonly world: World | null;
  readonly worldInstanceId: number;
  readonly chartOpen: boolean;
  readonly graphicsSettings: GraphicsSettings;
}

/**
 * Coordinates top-level Menu, Campaign World Setup, Live Simulation (Campaign/Arena),
 * Drydock Editor, and clean World disposal when switching modes.
 */
export class AppSession {
  readonly viewport: Viewport;
  readonly sceneRenderer: SceneRenderer;
  readonly editorRenderer: EditorRenderer;
  readonly editor: BlueprintEditor;
  readonly inputController: InputController;
  readonly editorController: EditorController;

  private world: World | null = null;
  private worldInstanceId = 0;
  private screen: AppScreen = 'menu';
  private chartOpen = false;
  private wasPausedBeforeDrydock = false;
  private modalLocked = false;
  private wasPausedBeforeModal = false;
  private hadFlagship = false;
  private savedSkirmishCam = { x: 0, y: 0, ppm: 10, follow: true };
  private savedDrydockCam = { x: 0, y: 0, ppm: 24 };
  private accumulatorS = 0;
  private graphicsSettings: GraphicsSettings = loadGraphicsSettings();
  private lastAutosaveDocked = false;
  private lastAutosavePorts = 0;
  private lastAutosaveVictoryPhase: CampaignVictoryPhase = 'expanding';
  private readonly listeners = new Set<() => void>();

  constructor(viewport: Viewport) {
    this.viewport = viewport;
    this.sceneRenderer = new SceneRenderer(viewport, this.graphicsSettings);
    this.editorRenderer = new EditorRenderer(viewport.worldLayer);
    this.editorRenderer.setColorblindTeams(this.graphicsSettings.colorblindTeams);
    this.editor = new BlueprintEditor(loadWorkingDraft() ?? STARTER_KEEL_BLUEPRINT);

    this.inputController = new InputController(null, viewport, this.sceneRenderer, this.enterDrydock, this.toggleChart, this.takeCommandAllied);
    this.editorController = new EditorController(this.editor, viewport, {
      onLaunchFlagship: () => this.leaveDrydock(this.editor.buildLaunchBlueprint()),
      onCancelDrydock: () => this.leaveDrydock(null),
    });
    this.hideAllWorldLayers();
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private emit(): void {
    for (const fn of this.listeners) fn();
  }

  getSnapshot(): SessionSnapshot {
    return { screen: this.screen, world: this.world, worldInstanceId: this.worldInstanceId, chartOpen: this.chartOpen, graphicsSettings: this.graphicsSettings };
  }

  updateGraphicsSettings = (next: GraphicsSettings): void => {
    this.graphicsSettings = next; saveGraphicsSettings(next); this.sceneRenderer.applySettings(next);
    this.editorRenderer.setColorblindTeams(next.colorblindTeams); this.emit();
  };

  private hideAllWorldLayers(): void { this.sceneRenderer.setVisible(false); this.editorRenderer.setVisible(false); }
  openCampaignSetup = (): void => { this.screen = 'campaign_setup'; this.emit(); };
  onModsChanged = (): void => {
    this.editor.sanitizeForRegistry();
    this.emit();
  };
  setModalPaused = (open: boolean): void => {
    if (open === this.modalLocked) return;
    this.modalLocked = open;
    if (this.screen !== 'playing' || this.world === null) return;
    if (open) { this.viewport.resetInteraction(); this.inputController.setEnabled(false); this.wasPausedBeforeModal = this.world.getState().paused; this.world.setPaused(true); }
    else { this.world.setPaused(this.wasPausedBeforeModal); this.inputController.setEnabled(true); }
  };
  backToMenu = (): void => {
    this.quickAutosave(); this.modalLocked = false; this.viewport.resetInteraction();
    this.inputController.setChartOpen(false); this.inputController.setEnabled(false); this.editorController.setEnabled(false); this.inputController.setWorld(null);
    if (this.world !== null) { this.world.dispose(); this.world = null; }
    this.sceneRenderer.resetCaches(); this.hideAllWorldLayers(); this.viewport.renderBlank(); this.chartOpen = false; this.screen = 'menu'; this.emit();
  };
  startCampaign = (config: CampaignConfig): void => {
    this.editor.setActiveFaction(config.playerFaction);
    this.editor.sanitizeForRegistry();
    this.launchWorld(new World({ mode: 'campaign', difficulty: config.difficulty, friendlyFire: config.difficulty === 'hardcore', campaign: config }), 9);
  };
  loadCampaignSave = (save: CampaignSave): void => {
    this.editor.setActiveFaction(save.campaignConfig.playerFaction);
    this.editor.sanitizeForRegistry();
    this.launchWorld(new World({ campaignSave: save }), 9);
  };
  saveCampaignToSlot = (slotId: string, slotName: string): CampaignSave | null => {
    if (this.world === null || this.world.getState().mode !== 'campaign') return null;
    const save = this.world.exportCampaignSave(slotId, slotName, getActiveModIds());
    if (save !== null) saveCampaignSlot(save);
    return save;
  };
  private quickAutosave(): void {
    if (this.world !== null && this.world.getState().mode === 'campaign' && this.world.getFlagship() !== null) this.saveCampaignToSlot('autosave', 'Quick Autosave');
  }
  startArena = (difficulty: DifficultyMode): void => {
    this.launchWorld(new World({ sandbox: true, mode: 'arena', difficulty, friendlyFire: difficulty === 'hardcore' }), 10);
  };

  private launchWorld(nextWorld: World, initialPpm: number): void {
    if (this.world !== null) this.world.dispose();
    this.world = nextWorld; this.worldInstanceId += 1; this.modalLocked = false;
    this.accumulatorS = 0; this.chartOpen = false; this.inputController.setChartOpen(false);
    this.sceneRenderer.resetCaches();
    this.editorRenderer.setVisible(false);
    this.viewport.setMode('skirmish');
    this.sceneRenderer.setVisible(true);

    const flagship = nextWorld.getFlagship();
    const pos = flagship?.body.translation();
    this.viewport.setCamera(pos?.x ?? 0, pos?.y ?? 0, initialPpm, true);
    if (flagship !== null) this.editor.loadBlueprint(flagship.blueprint);
    this.hadFlagship = flagship !== null;
    const st = nextWorld.getState();
    this.lastAutosaveDocked = st.dockedPortName !== null;
    this.lastAutosavePorts = st.progression?.portsControlled ?? 0;
    this.lastAutosaveVictoryPhase = st.progression?.victory.phase ?? 'expanding';

    this.inputController.setWorld(nextWorld);
    this.editorController.setEnabled(false);
    this.inputController.setEnabled(true);
    this.screen = 'playing';
    this.emit();
  }

  toggleChart = (): void => {
    if (this.screen !== 'playing' || this.world === null || this.world.getState().mode !== 'campaign') return;
    this.chartOpen = !this.chartOpen; this.inputController.setChartOpen(this.chartOpen); this.emit();
  };

  takeCommandAllied = (): void => {
    if (this.screen !== 'playing' || this.world === null) return;
    this.world.enqueueCommand({ type: 'take_command_allied' });
    this.world.drainCommands();
    const next = this.world.getFlagship();
    if (next !== null) this.viewport.setFollowEnabled(true);
  };

  enterDrydock = (): void => {
    if (this.screen !== 'playing' || this.world === null) return;
    this.chartOpen = false; this.inputController.setChartOpen(false); this.modalLocked = false;
    this.world.enqueueCommand({ type: 'bank_salvage_now' });
    this.world.drainCommands();
    const cam = this.viewport.getCameraView();
    this.savedSkirmishCam = { x: cam.centerX_M, y: cam.centerY_M, ppm: cam.pixelsPerMeter, follow: cam.followEnabled };
    this.wasPausedBeforeDrydock = this.world.getState().paused;
    this.world.setPaused(true);
    const flagshipBp = this.world.getFlagship()?.blueprint;
    if (flagshipBp !== undefined) this.editor.loadBlueprint(flagshipBp);
    else this.editor.sanitizeForRegistry();
    this.inputController.setEnabled(false);
    this.editorController.setEnabled(true);
    this.sceneRenderer.setVisible(false);
    this.viewport.setMode('drydock');
    this.viewport.setCamera(this.savedDrydockCam.x, this.savedDrydockCam.y, this.savedDrydockCam.ppm, false);
    this.editorRenderer.setVisible(true); this.screen = 'drydock'; this.emit();
  };

  leaveDrydock = (launchBp: ShipBlueprint | null): void => {
    if (this.screen !== 'drydock' || this.world === null) return;
    const liveFlagship = this.world.getFlagship();
    const structureSame =
      launchBp !== null &&
      liveFlagship !== null &&
      blueprintStructureEqual(liveFlagship.blueprint.blocks, launchBp.blocks);
    const exactSame =
      structureSame &&
      liveFlagship.blueprint.name === launchBp.name &&
      blueprintSnapshotsEqual(liveFlagship.blueprint.blocks, launchBp.blocks);

    if (launchBp !== null && !structureSame && !this.world.canApplyFlagshipRefit(launchBp, liveFlagship === null)) {
      return;
    }

    const cam = this.viewport.getCameraView();
    this.savedDrydockCam = { x: cam.centerX_M, y: cam.centerY_M, ppm: cam.pixelsPerMeter };
    this.editorController.setEnabled(false);
    this.editorRenderer.setVisible(false);
    this.viewport.setMode('skirmish');
    this.sceneRenderer.setVisible(true);

    if (launchBp !== null && structureSame && !exactSame) {
      this.world.enqueueCommand({ type: 'update_flagship_bindings', blueprint: launchBp });
      this.world.drainCommands(); this.world.setPaused(false);
      this.viewport.setCamera(this.savedSkirmishCam.x, this.savedSkirmishCam.y, this.savedSkirmishCam.ppm, this.savedSkirmishCam.follow);
      this.quickAutosave();
    } else if (launchBp !== null && !structureSame) {
      this.world.enqueueCommand({ type: liveFlagship !== null ? 'replace_flagship' : 'respawn_flagship', blueprint: launchBp });
      this.world.drainCommands(); this.world.setPaused(false);
      this.viewport.setCamera(this.savedSkirmishCam.x, this.savedSkirmishCam.y, this.savedSkirmishCam.ppm, true);
      this.quickAutosave();
    } else {
      this.world.setPaused(launchBp !== null ? false : this.wasPausedBeforeDrydock);
      this.viewport.setCamera(this.savedSkirmishCam.x, this.savedSkirmishCam.y, this.savedSkirmishCam.ppm, this.savedSkirmishCam.follow);
    }
    this.inputController.setEnabled(true);
    this.screen = 'playing';
    this.emit();
  };

  spawnInArena = (bp: ShipBlueprint, faction: FactionId): void => {
    if (this.world === null || this.world.getState().mode !== 'arena') return;
    this.world.enqueueCommand({ type: 'spawn_blueprint_ship', blueprint: bp, faction });
    this.world.drainCommands();
  };

  stepFrame(nowMs: number, frameDeltaS: number): void {
    const clampedDt = Math.min(frameDeltaS, MAX_FRAME_DELTA_S);
    if (this.screen === 'playing' && this.world !== null) {
      this.accumulatorS += clampedDt;
      this.viewport.updateEdgePan(clampedDt);
      const current = this.world.getState();
      if (current.flagship !== null) this.viewport.updateFollowTarget(current.flagship.x_M, current.flagship.y_M);
      this.inputController.syncFrameAim();
      while (this.accumulatorS >= FIXED_DT) {
        this.world.advanceTick();
        this.accumulatorS -= FIXED_DT;
      }
      const state = this.world.getState();
      const alpha = state.paused ? 1 : Math.max(0, Math.min(1, this.accumulatorS / FIXED_DT));
      const lagS = (1 - alpha) * FIXED_DT;
      const hasFlagship = state.flagship !== null;
      if (this.hadFlagship && !hasFlagship) this.viewport.setFollowEnabled(false);
      this.hadFlagship = hasFlagship;
      if (state.flagship !== null) this.viewport.updateFollowTarget(state.flagship.x_M - state.flagship.vx_MS * lagS, state.flagship.y_M - state.flagship.vy_MS * lagS);
      if (state.mode === 'campaign' && state.progression !== null) {
        const dockedNow = state.dockedPortName !== null;
        const portsNow = state.progression.portsControlled;
        const victoryNow = state.progression.victory.phase;
        if ((dockedNow && !this.lastAutosaveDocked) || portsNow > this.lastAutosavePorts || (victoryNow === 'victory' && this.lastAutosaveVictoryPhase !== 'victory')) {
          this.quickAutosave();
        }
        this.lastAutosaveDocked = dockedNow;
        this.lastAutosavePorts = portsNow;
        this.lastAutosaveVictoryPhase = victoryNow;
      }
      this.sceneRenderer.render(state, alpha);
      this.viewport.render(state);
    } else if (this.screen === 'drydock' && this.world !== null) {
      this.editorController.updateFramePan(clampedDt);
      this.editorRenderer.render(this.editor, this.editorController.getOverlayState(), nowMs * 0.001);
      this.viewport.render(this.world.getState());
    }
  }

  destroy(): void {
    this.editorController.destroy(); this.inputController.destroy(); this.editorRenderer.destroy();
    this.sceneRenderer.destroy(); this.viewport.destroy(); this.world?.dispose();
  }
}
