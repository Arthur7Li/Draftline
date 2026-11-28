import './styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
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

  const world = new World();
  const viewport = await Viewport.create(viewportContainer);

  const hudRoot = createRoot(hudContainer);
  hudRoot.render(
    <StrictMode>
      <Hud world={world} viewport={viewport} />
    </StrictMode>,
  );

  let lastTimeMs = performance.now();
  let accumulatorS = 0;
  let rafId = 0;

  const frame = (nowMs: number): void => {
    const frameDeltaS = Math.min((nowMs - lastTimeMs) / 1000, MAX_FRAME_DELTA_S);
    lastTimeMs = nowMs;
    accumulatorS += frameDeltaS;

    while (accumulatorS >= FIXED_DT) {
      world.advanceTick();
      accumulatorS -= FIXED_DT;
    }

    viewport.render(world.getState());
    rafId = window.requestAnimationFrame(frame);
  };

  rafId = window.requestAnimationFrame(frame);

  window.addEventListener('beforeunload', () => {
    window.cancelAnimationFrame(rafId);
    hudRoot.unmount();
    viewport.destroy();
    world.dispose();
  });
}

void bootstrap();
