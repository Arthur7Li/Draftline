import './styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { InputController } from './input/controller';
import { CombatRenderer } from './render/combatRenderer';
import { ShipRenderer } from './render/shipRenderer';
import { Viewport } from './render/viewport';
import { FIXED_DT, MAX_FRAME_DELTA_S } from './sim/constants';
import { initRapier } from './sim/rapier';
import { World } from './sim/world';
import { Hud } from './ui/Hud';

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
  const inputController = new InputController(world, viewport, shipRenderer, combatRenderer);

  const hudRoot = createRoot(hudContainer);
  hudRoot.render(
    <StrictMode>
      <Hud
        world={world}
        viewport={viewport}
        shipRenderer={shipRenderer}
        combatRenderer={combatRenderer}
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
    accumulatorS += frameDeltaS;

    const current = world.getState();
    if (current.flagship !== null) {
      viewport.updateFollowTarget(current.flagship.x_M, current.flagship.y_M);
    }
    inputController.syncFrameAim();

    while (accumulatorS >= FIXED_DT) {
      world.advanceTick();
      accumulatorS -= FIXED_DT;
    }

    const state = world.getState();
    const hasFlagship = state.flagship !== null;
    if (hadFlagship && !hasFlagship) {
      viewport.setFollowEnabled(false);
    }
    hadFlagship = hasFlagship;
    if (state.flagship !== null) {
      viewport.updateFollowTarget(state.flagship.x_M, state.flagship.y_M);
    }
    shipRenderer.render(state);
    combatRenderer.render(state);
    viewport.render(state);
    rafId = window.requestAnimationFrame(frame);
  };

  rafId = window.requestAnimationFrame(frame);

  window.addEventListener('beforeunload', () => {
    window.cancelAnimationFrame(rafId);
    inputController.destroy();
    hudRoot.unmount();
    combatRenderer.destroy();
    shipRenderer.destroy();
    viewport.destroy();
    world.dispose();
  });
}

void bootstrap();
