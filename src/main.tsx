import './styles.css';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { STARTER_KEEL_BLUEPRINT } from './data/blueprints';
import { InputController } from './input/controller';
import { EditorController } from './input/editorController';
import { CombatRenderer } from './render/combatRenderer';
import { EditorRenderer } from './render/editorRenderer';
import { ShipRenderer } from './render/shipRenderer';
import { Viewport } from './render/viewport';
import type { ShipBlueprint } from './schemas/blueprint';
import { BlueprintEditor } from './sim/blueprintEditor';
import { blueprintSnapshotsEqual } from './sim/blueprintStamp';
import { FIXED_DT, MAX_FRAME_DELTA_S } from './sim/constants';
import { initRapier } from './sim/rapier';
import type { FactionId } from './sim/shipTypes';
import { World } from './sim/world';
import { DrydockPanel } from './ui/DrydockPanel';
import { Hud } from './ui/Hud';
import { loadWorkingDraft } from './ui/hangarStorage';

type AppMode = 'skirmish' | 'drydock';

interface AppOverlayProps {
  readonly world: World;
  readonly viewport: Viewport;
  readonly shipRenderer: ShipRenderer;
  readonly combatRenderer: CombatRenderer;
  readonly editor: BlueprintEditor;
  readonly editorController: EditorController;
  readonly subscribeMode: (cb: (m: AppMode) => void) => () => void;
  readonly onOpenDrydock: () => void;
  readonly onLaunchFlagship: (bp: ShipBlueprint) => void;
  readonly onSpawnShip: (bp: ShipBlueprint, faction: FactionId) => void;
  readonly onCancelDrydock: () => void;
  readonly onResetDrydockView: () => void;
}

function AppOverlay({
  world, viewport, shipRenderer, combatRenderer, editor, editorController,
  subscribeMode, onOpenDrydock, onLaunchFlagship, onSpawnShip, onCancelDrydock, onResetDrydockView,
}: AppOverlayProps) {
  const [mode, setMode] = useState<AppMode>('skirmish');
  useEffect(() => subscribeMode(setMode), [subscribeMode]);

  if (mode === 'drydock') {
    return (
      <DrydockPanel
        editor={editor}
        controller={editorController}
        onLaunchFlagship={onLaunchFlagship}
        onSpawnShip={onSpawnShip}
        onCancelDrydock={onCancelDrydock}
        onResetView={onResetDrydockView}
      />
    );
  }
  return (
    <Hud
      world={world}
      viewport={viewport}
      shipRenderer={shipRenderer}
      combatRenderer={combatRenderer}
      onOpenDrydock={onOpenDrydock}
    />
  );
}

async function bootstrap(): Promise<void> {
  const viewportContainer = document.getElementById('viewport-root');
  const hudContainer = document.getElementById('hud-root');
  if (viewportContainer === null || hudContainer === null) {
    throw new Error('Missing #viewport-root or #hud-root container in index.html');
  }

  await initRapier();
  const world = new World({ sandbox: true });
  const viewport = await Viewport.create(viewportContainer);
  const shipRenderer = new ShipRenderer(viewport.worldLayer);
  const combatRenderer = new CombatRenderer(viewport.worldLayer);
  const editorRenderer = new EditorRenderer(viewport.worldLayer);
  const initialDraft = world.getFlagship()?.blueprint ?? loadWorkingDraft() ?? STARTER_KEEL_BLUEPRINT;
  const editor = new BlueprintEditor(initialDraft);

  let mode: AppMode = 'skirmish';
  let wasPausedBeforeDrydock = false;
  let savedSkirmishCam = { x: 0, y: 0, ppm: 10, follow: true };
  let savedDrydockCam = { x: 0, y: 0, ppm: 24 };
  const modeListeners = new Set<(m: AppMode) => void>();

  const setAppMode = (next: AppMode): void => {
    mode = next;
    for (const cb of modeListeners) cb(next);
  };

  const enterDrydock = (): void => {
    if (mode === 'drydock') return;
    const cam = viewport.getCameraView();
    savedSkirmishCam = { x: cam.centerX_M, y: cam.centerY_M, ppm: cam.pixelsPerMeter, follow: cam.followEnabled };
    wasPausedBeforeDrydock = world.getState().paused;
    world.setPaused(true);
    const flagshipBp = world.getFlagship()?.blueprint;
    if (flagshipBp !== undefined) editor.loadBlueprint(flagshipBp);
    inputController.setEnabled(false);
    editorController.setEnabled(true);
    shipRenderer.setVisible(false);
    combatRenderer.setVisible(false);
    viewport.setGridVisible(false);
    viewport.setMode('drydock');
    viewport.setCamera(savedDrydockCam.x, savedDrydockCam.y, savedDrydockCam.ppm, false);
    editorRenderer.setVisible(true);
    setAppMode('drydock');
  };

  const leaveDrydock = (launchBp: ShipBlueprint | null): void => {
    if (mode !== 'drydock') return;
    const cam = viewport.getCameraView();
    savedDrydockCam = { x: cam.centerX_M, y: cam.centerY_M, ppm: cam.pixelsPerMeter };
    editorController.setEnabled(false);
    editorRenderer.setVisible(false);
    viewport.setMode('skirmish');
    viewport.setGridVisible(true);
    shipRenderer.setVisible(true);
    combatRenderer.setVisible(true);
    const liveFlagship = world.getFlagship();
    const sameAsLive =
      launchBp !== null &&
      liveFlagship !== null &&
      liveFlagship.blueprint.name === launchBp.name &&
      blueprintSnapshotsEqual(liveFlagship.blueprint.blocks, launchBp.blocks);

    if (launchBp !== null && !sameAsLive) {
      world.enqueueCommand({ type: 'replace_flagship', blueprint: launchBp });
      world.drainCommands();
      world.setPaused(false);
      viewport.setCamera(savedSkirmishCam.x, savedSkirmishCam.y, savedSkirmishCam.ppm, true);
    } else {
      world.setPaused(launchBp !== null ? false : wasPausedBeforeDrydock);
      viewport.setCamera(savedSkirmishCam.x, savedSkirmishCam.y, savedSkirmishCam.ppm, savedSkirmishCam.follow);
    }
    inputController.setEnabled(true);
    setAppMode('skirmish');
  };

  const spawnInArena = (bp: ShipBlueprint, faction: FactionId): void => {
    world.enqueueCommand({ type: 'spawn_blueprint_ship', blueprint: bp, faction });
    world.drainCommands();
  };

  const inputController = new InputController(world, viewport, shipRenderer, combatRenderer, enterDrydock);
  const editorController = new EditorController(editor, viewport, {
    onLaunchFlagship: () => leaveDrydock(editor.buildLaunchBlueprint()),
    onCancelDrydock: () => leaveDrydock(null),
  });

  const hudRoot = createRoot(hudContainer);
  hudRoot.render(
    <StrictMode>
      <AppOverlay
        world={world}
        viewport={viewport}
        shipRenderer={shipRenderer}
        combatRenderer={combatRenderer}
        editor={editor}
        editorController={editorController}
        subscribeMode={(cb) => {
          modeListeners.add(cb);
          return () => modeListeners.delete(cb);
        }}
        onOpenDrydock={enterDrydock}
        onLaunchFlagship={(bp) => leaveDrydock(bp)}
        onSpawnShip={spawnInArena}
        onCancelDrydock={() => leaveDrydock(null)}
        onResetDrydockView={() => viewport.setCamera(0, 0, 24, false)}
      />
    </StrictMode>,
  );

  let lastTimeMs = performance.now();
  let accumulatorS = 0;
  let rafId = 0;
  let hadFlagship = world.getState().flagship !== null;

  const frame = (nowMs: number): void => {
    const frameDeltaS = Math.min((nowMs - lastTimeMs) / 1000, MAX_FRAME_DELTA_S);
    lastTimeMs = nowMs;

    if (mode === 'skirmish') {
      accumulatorS += frameDeltaS;
      viewport.updateEdgePan(frameDeltaS);
      const current = world.getState();
      if (current.flagship !== null) viewport.updateFollowTarget(current.flagship.x_M, current.flagship.y_M);
      inputController.syncFrameAim();
      while (accumulatorS >= FIXED_DT) {
        world.advanceTick();
        accumulatorS -= FIXED_DT;
      }
      const state = world.getState();
      const hasFlagship = state.flagship !== null;
      if (hadFlagship && !hasFlagship) viewport.setFollowEnabled(false);
      hadFlagship = hasFlagship;
      if (state.flagship !== null) viewport.updateFollowTarget(state.flagship.x_M, state.flagship.y_M);
      shipRenderer.render(state);
      combatRenderer.render(state);
      viewport.render(state);
    } else {
      editorController.updateFramePan(frameDeltaS);
      editorRenderer.render(editor, editorController.getOverlayState(), nowMs * 0.001);
      viewport.render(world.getState());
    }
    rafId = window.requestAnimationFrame(frame);
  };

  rafId = window.requestAnimationFrame(frame);
  window.addEventListener('beforeunload', () => {
    window.cancelAnimationFrame(rafId);
    editorController.destroy();
    inputController.destroy();
    hudRoot.unmount();
    editorRenderer.destroy();
    combatRenderer.destroy();
    shipRenderer.destroy();
    viewport.destroy();
    world.dispose();
  });
}

void bootstrap();
