import '@fontsource/rajdhani/500.css';
import '@fontsource/rajdhani/600.css';
import '@fontsource/rajdhani/700.css';
import '@fontsource-variable/jetbrains-mono';
import './styles.css';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AppSession, type SessionSnapshot } from './appSession';
import { Viewport } from './render/viewport';
import { initRapier } from './sim/rapier';
import { CampaignSetupScreen } from './ui/CampaignSetupScreen';
import { DrydockPanel } from './ui/DrydockPanel';
import { Hud } from './ui/Hud';
import { MainMenu } from './ui/MainMenu';
import { syncActiveModsFromStorage } from './ui/modStorage';

function AppRoot({ session }: { readonly session: AppSession }) {
  const [snap, setSnap] = useState<SessionSnapshot>(() => session.getSnapshot());
  useEffect(() => session.subscribe(() => setSnap(session.getSnapshot())), [session]);

  if (snap.screen === 'menu') {
    return (
      <MainMenu
        onSelectCampaign={session.openCampaignSetup}
        onLoadCampaign={session.loadCampaignSave}
        onStartArena={session.startArena}
        onModsChanged={session.onModsChanged}
        graphicsSettings={snap.graphicsSettings}
        onUpdateGraphicsSettings={session.updateGraphicsSettings}
      />
    );
  }
  if (snap.screen === 'campaign_setup') {
    return (
      <CampaignSetupScreen
        onBack={session.backToMenu}
        onLaunch={session.startCampaign}
      />
    );
  }
  if (snap.screen === 'drydock' && snap.world !== null) {
    return (
      <DrydockPanel
        editor={session.editor}
        controller={session.editorController}
        world={snap.world}
        onLaunchFlagship={(bp) => session.leaveDrydock(bp)}
        onSpawnShip={session.spawnInArena}
        onCancelDrydock={() => session.leaveDrydock(null)}
        onResetView={() => session.viewport.setCamera(0, 0, 24, false)}
      />
    );
  }
  if (snap.world === null) return null;
  return (
    <Hud
      key={snap.worldInstanceId}
      world={snap.world}
      viewport={session.viewport}
      sceneRenderer={session.sceneRenderer}
      chartOpen={snap.chartOpen}
      onOpenDrydock={session.enterDrydock}
      onToggleChart={session.toggleChart}
      onExitToMenu={session.backToMenu}
      onSaveCampaign={session.saveCampaignToSlot}
      onLoadCampaign={session.loadCampaignSave}
      onModalPaused={session.setModalPaused}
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
  syncActiveModsFromStorage();
  const viewport = await Viewport.create(viewportContainer);
  const session = new AppSession(viewport);
  const hudRoot = createRoot(hudContainer);
  hudRoot.render(
    <StrictMode>
      <AppRoot session={session} />
    </StrictMode>,
  );

  let lastTimeMs = performance.now();
  let rafId = 0;
  let alive = true;
  const frame = (nowMs: number): void => {
    const dt = (nowMs - lastTimeMs) / 1000;
    lastTimeMs = nowMs;
    try {
      session.stepFrame(nowMs, dt);
    } catch (err) {
      console.error(err);
    } finally {
      if (alive) rafId = window.requestAnimationFrame(frame);
    }
  };
  rafId = window.requestAnimationFrame(frame);

  window.addEventListener('beforeunload', () => {
    alive = false;
    window.cancelAnimationFrame(rafId);
    hudRoot.unmount();
    session.destroy();
  });
}

void bootstrap();
