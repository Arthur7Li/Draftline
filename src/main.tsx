import '@fontsource/rajdhani/latin-500.css';
import '@fontsource/rajdhani/latin-600.css';
import '@fontsource/rajdhani/latin-700.css';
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
import { ErrorBoundary } from './ui/ErrorBoundary';
import { SettingsModal } from './ui/SettingsModal';

function AppRoot({ session }: { readonly session: AppSession }) {
  const [snap, setSnap] = useState<SessionSnapshot>(() => session.getSnapshot());
  useEffect(() => session.subscribe(() => setSnap(session.getSnapshot())), [session]);

  const settingsOverlay = snap.settingsOpen ? (
    <SettingsModal
      context={snap.screen === 'drydock' ? 'drydock' : snap.screen === 'playing' ? 'playing' : 'menu'}
      isCampaign={snap.world?.getState().mode === 'campaign' || snap.world?.getState().mode === 'coop'}
      isCoop={snap.world?.getState().mode === 'coop'}
      settings={snap.graphicsSettings}
      onUpdateSettings={session.updateGraphicsSettings}
      onTestAudio={() => session.audioEngine.playTestSample()}
      onExitToMenu={snap.screen === 'playing' ? session.backToMenu : undefined}
      onClose={() => session.setSettingsOpen(false)}
    />
  ) : null;

  if (snap.screen === 'menu') {
    return (
      <>
        <MainMenu
          onSelectCampaign={session.openCampaignSetup}
          onLoadCampaign={session.loadCampaignSave}
          onStartArena={session.startArena}
          onJoinCoop={session.joinCoopRealm}
          disconnectNotice={snap.lastDisconnectNotice}
          onDismissDisconnectNotice={session.dismissDisconnectNotice}
          onModsChanged={session.onModsChanged}
          onOpenSettings={() => session.setSettingsOpen(true)}
        />
        {settingsOverlay}
      </>
    );
  }
  if (snap.screen === 'campaign_setup') {
    return (
      <>
        <CampaignSetupScreen
          onBack={session.backToMenu}
          onLaunch={session.startCampaign}
        />
        {settingsOverlay}
      </>
    );
  }
  if (snap.screen === 'drydock' && snap.world !== null) {
    return (
      <>
        <DrydockPanel
          editor={session.editor}
          controller={session.editorController}
          world={snap.world}
          onLaunchFlagship={(bp) => session.leaveDrydock(bp)}
          onSpawnShip={session.spawnInArena}
          onCancelDrydock={() => session.leaveDrydock(null)}
          onResetView={() => session.viewport.setCamera(0, 0, 24, false)}
          onOpenSettings={() => session.setSettingsOpen(true)}
        />
        {settingsOverlay}
      </>
    );
  }
  if (snap.world === null) return null;
  return (
    <>
      <Hud
        key={snap.worldInstanceId}
        world={snap.world}
        viewport={session.viewport}
        sceneRenderer={session.sceneRenderer}
        chartOpen={snap.chartOpen}
        devConsoleOpen={snap.devConsoleOpen}
        graphicsSettings={snap.graphicsSettings}
        onUpdateGraphicsSettings={session.updateGraphicsSettings}
        onOpenDrydock={session.enterDrydock}
        onToggleChart={session.toggleChart}
        onOpenSettings={() => session.setSettingsOpen(true)}
        onToggleDevConsole={session.toggleDevConsole}
        onExitToMenu={session.backToMenu}
        onSaveCampaign={session.saveCampaignToSlot}
        onLoadCampaign={session.loadCampaignSave}
        onModalPaused={session.setModalPaused}
      />
      {settingsOverlay}
    </>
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
      <ErrorBoundary>
        <AppRoot session={session} />
      </ErrorBoundary>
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

void bootstrap().catch((err) => {
  console.error('[Draftline bootstrap failed]', err);
  const hudContainer = document.getElementById('hud-root');
  if (hudContainer !== null) {
    const msg = err instanceof Error ? err.message : 'Initialization failed';
    const box = document.createElement('div');
    box.className = 'fixed inset-0 flex items-center justify-center bg-slate-950 p-6 text-slate-200';
    box.innerHTML = '<div style="max-width:420px;border:1px solid #ef4444;background:#0f172a;padding:18px;font-family:monospace;font-size:13px;"><strong style="color:#fca5a5;">DRAFTLINE STARTUP ERROR</strong><p style="margin-top:8px;color:#cbd5e1;"></p></div>';
    const p = box.querySelector('p');
    if (p !== null) p.textContent = `Could not initialize WebGL2 / Rapier physics (${msg}). Ensure hardware acceleration / WebGL is enabled and reload.`;
    hudContainer.replaceChildren(box);
  }
});
