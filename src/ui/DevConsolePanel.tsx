import type { EnvironmentPreset } from '../schemas/graphicsSettings';
import type { HudSnapshot } from './hudSnapshot';
import { CicBadge } from './theme/CicBadge';
import { CicButton } from './theme/CicButton';
import { CicPanel } from './theme/CicPanel';
import { CicTabs, type CicTabItem } from './theme/CicTabs';

interface DevConsolePanelProps {
  readonly snap: HudSnapshot;
  readonly environment: EnvironmentPreset;
  readonly onTogglePause: () => void;
  readonly onStepOnce: () => void;
  readonly onToggleDebug: () => void;
  readonly onRepair: () => void;
  readonly onSpawnWave: () => void;
  readonly onSetEnvironment: (env: EnvironmentPreset) => void;
  readonly onClose: () => void;
}

const DEV_ENV_ITEMS: readonly CicTabItem<EnvironmentPreset>[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'day', label: 'Day' },
  { id: 'dusk', label: 'Dusk' },
  { id: 'night', label: 'Night' },
  { id: 'storm', label: 'Storm' },
];

/**
 * Developer Telemetry & Simulation Stepping Console (~), isolating low-level engine metrics,
 * single-tick stepping, Rapier counts, CoM vectors, and F1 debug overlays from player HUD.
 */
export function DevConsolePanel({
  snap,
  environment,
  onTogglePause,
  onStepOnce,
  onToggleDebug,
  onRepair,
  onSpawnWave,
  onSetEnvironment,
  onClose,
}: DevConsolePanelProps) {
  return (
    <CicPanel
      as="aside"
      tone="warn"
      className="pointer-events-auto w-80 p-3 text-xs text-slate-200"
    >
      <header className="mb-2 flex items-center justify-between border-b border-slate-800 pb-1.5">
        <div className="flex items-center gap-1.5">
          <span className="cic-title text-xs font-bold text-amber-300">DEV CONSOLE</span>
          <CicBadge tone="muted">~</CicBadge>
        </div>
        <CicButton variant="ghost" size="xs" onClick={onClose}>Hide</CicButton>
      </header>

      <dl className="grid grid-cols-2 gap-y-1 text-[11px]">
        <dt className="text-slate-400">Tick / Sim Time</dt>
        <dd className="font-mono text-right tabular-nums text-slate-100">
          {snap.tick} ({snap.simTimeS.toFixed(2)} s)
        </dd>
        <dt className="text-slate-400">Bodies / Colliders</dt>
        <dd className="font-mono text-right tabular-nums text-slate-100">
          {snap.state.bodyCount} / {snap.state.colliderCount}
        </dd>
        <dt className="text-slate-400">Projectiles / Debris</dt>
        <dd className="font-mono text-right tabular-nums text-slate-100">
          {snap.projectileCount} / {snap.debrisCount}
        </dd>
        <dt className="text-slate-400">Viewport Zoom</dt>
        <dd className="font-mono text-right tabular-nums text-slate-100">
          {snap.pixelsPerMeter.toFixed(1)} px/m
        </dd>
        {snap.ship !== null && (
          <>
            <dt className="text-slate-400">Flagship CoM</dt>
            <dd className="font-mono text-right tabular-nums text-amber-300">
              ({snap.ship.localComX_M.toFixed(2)}, {snap.ship.localComY_M.toFixed(2)}) m
            </dd>
          </>
        )}
      </dl>

      <div className="mt-2.5 grid grid-cols-2 gap-1.5">
        {snap.mode !== 'coop' && (
          <>
            <CicButton variant="primary" size="xs" onClick={onTogglePause}>
              {snap.paused ? 'Resume Sim' : 'Pause Sim'}
            </CicButton>
            <CicButton variant="secondary" size="xs" onClick={onStepOnce}>
              Step +1 Tick
            </CicButton>
          </>
        )}
        <CicButton
          variant={snap.debugEnabled ? 'ok' : 'ghost'}
          size="xs"
          onClick={onToggleDebug}
        >
          Vectors (F1): {snap.debugEnabled ? 'ON' : 'OFF'}
        </CicButton>
        <CicButton variant="secondary" size="xs" disabled={snap.mode !== 'arena' && snap.dockedPortName === null} onClick={onRepair}>
          {snap.mode === 'arena' ? 'Instant Repair' : 'Dock Repair'}
        </CicButton>
        {snap.mode === 'arena' && (
          <CicButton variant="warn" size="xs" onClick={onSpawnWave} className="col-span-2">
            +4v4 Skirmish Wave
          </CicButton>
        )}
      </div>

      <div className="mt-2.5 space-y-1 border-t border-slate-800 pt-2">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Atmosphere Override
        </div>
        <CicTabs
          items={DEV_ENV_ITEMS}
          value={environment}
          onChange={onSetEnvironment}
          variant="segmented"
          size="xs"
          fullWidth
        />
      </div>

      <div className="mt-2 text-[10px] text-slate-400">
        Tip: <span className="cic-kbd">Alt + LMB</span> fractures blocks directly under cursor.
      </div>
    </CicPanel>
  );
}
