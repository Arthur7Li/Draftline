import { useCallback, useEffect, useState } from 'react';
import type { ReadonlyCameraView, Viewport } from '../render/viewport';
import { CELL_SIZE_M } from '../sim/constants';
import type { ReadonlyWorldState, World } from '../sim/world';

interface HudProps {
  readonly world: World;
  readonly viewport: Viewport;
}

interface HudSnapshot {
  readonly world: ReadonlyWorldState;
  readonly camera: ReadonlyCameraView;
}

function captureSnapshot(world: World, viewport: Viewport): HudSnapshot {
  const w = world.getState();
  const c = viewport.getCameraView();
  return {
    world: { ...w },
    camera: { ...c },
  };
}

export function Hud({ world, viewport }: HudProps) {
  const [snapshot, setSnapshot] = useState<HudSnapshot>(() => captureSnapshot(world, viewport));

  const refresh = useCallback(() => {
    setSnapshot(captureSnapshot(world, viewport));
  }, [world, viewport]);

  useEffect(() => {
    const id = window.setInterval(refresh, 100);
    return () => {
      window.clearInterval(id);
    };
  }, [refresh]);

  const handleTogglePause = () => {
    world.enqueueCommand({ type: 'set_paused', paused: !snapshot.world.paused });
    world.drainCommands();
    refresh();
  };

  const handleStepOnce = () => {
    world.enqueueCommand({ type: 'set_paused', paused: true });
    world.enqueueCommand({ type: 'step_once' });
    world.advanceTick();
    refresh();
  };

  const handleReset = () => {
    world.enqueueCommand({ type: 'reset_world' });
    world.drainCommands();
    refresh();
  };

  const handleCenterCamera = () => {
    viewport.resetCamera();
    refresh();
  };

  const { world: w, camera: c } = snapshot;

  return (
    <div className="p-4 flex flex-col items-start gap-2">
      <section className="pointer-events-auto w-76 rounded-lg border border-slate-700/70 bg-slate-950/85 px-4 py-3 shadow-xl backdrop-blur-sm">
        <header className="flex items-center justify-between border-b border-slate-800 pb-2 mb-2.5">
          <span className="font-mono text-xs font-semibold tracking-wider text-sky-300">
            DRAFTLINE // M0
          </span>
          <span
            className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
              w.paused
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
            }`}
          >
            {w.paused ? 'PAUSED' : 'RUNNING'}
          </span>
        </header>

        <dl className="grid grid-cols-2 gap-y-1 font-mono text-xs text-slate-300">
          <dt className="text-slate-400">Tick</dt>
          <dd className="text-right tabular-nums text-slate-100">{w.tick}</dd>

          <dt className="text-slate-400">Sim Time</dt>
          <dd className="text-right tabular-nums text-slate-100">{w.simTimeS.toFixed(2)} s</dd>

          <dt className="text-slate-400">Bodies / Colliders</dt>
          <dd className="text-right tabular-nums text-slate-100">
            {w.bodyCount} / {w.colliderCount}
          </dd>

          <dt className="text-slate-400">Seed</dt>
          <dd className="text-right tabular-nums text-slate-100">
            0x{w.seed.toString(16).toUpperCase().padStart(8, '0')}
          </dd>

          <dt className="text-slate-400">Scale (1 cell={CELL_SIZE_M}m)</dt>
          <dd className="text-right tabular-nums text-slate-100">
            {c.pixelsPerMeter.toFixed(1)} px/m
          </dd>
        </dl>

        <div className="mt-3 grid grid-cols-2 gap-1.5 font-mono text-xs">
          <button
            type="button"
            onClick={handleTogglePause}
            className="cursor-pointer rounded bg-sky-600/80 px-2.5 py-1.5 font-medium text-white hover:bg-sky-500 active:bg-sky-700"
          >
            {w.paused ? 'Resume' : 'Pause'}
          </button>
          <button
            type="button"
            onClick={handleStepOnce}
            className="cursor-pointer rounded border border-slate-600 bg-slate-800/80 px-2.5 py-1.5 font-medium text-slate-200 hover:bg-slate-700"
          >
            Step +1
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="cursor-pointer rounded border border-slate-600 bg-slate-800/80 px-2.5 py-1.5 font-medium text-slate-200 hover:bg-slate-700"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={handleCenterCamera}
            className="cursor-pointer rounded border border-slate-600 bg-slate-800/80 px-2.5 py-1.5 font-medium text-slate-200 hover:bg-slate-700"
          >
            Center (0,0)
          </button>
        </div>

        <footer className="mt-2.5 border-t border-slate-800 pt-2 font-mono text-[10px] text-slate-400 flex items-center justify-between">
          <span>
            <span className="text-red-400">+X East</span> •{' '}
            <span className="text-emerald-400">+Y South</span>
          </span>
          <span>Drag: Pan • Wheel: Zoom</span>
        </footer>
      </section>
    </div>
  );
}
