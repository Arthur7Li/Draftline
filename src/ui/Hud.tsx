import { useCallback, useEffect, useState } from 'react';
import type { CombatRenderer } from '../render/combatRenderer';
import type { ShipRenderer } from '../render/shipRenderer';
import type { ReadonlyCameraView, Viewport } from '../render/viewport';
import type { AiState, ReadonlyShipView } from '../sim/shipTypes';
import type { ReadonlyWorldState, World } from '../sim/world';
import {
  HudWeaponGroups,
  summarizeShipWeaponGroups,
  type HudWeaponGroupSummary,
} from './HudWeaponGroups';

interface HudProps {
  readonly world: World;
  readonly viewport: Viewport;
  readonly shipRenderer: ShipRenderer;
  readonly combatRenderer: CombatRenderer;
  readonly onOpenDrydock: () => void;
}

interface HudShipSummary {
  readonly name: string;
  readonly speed_MS: number;
  readonly aliveCount: number;
  readonly totalCount: number;
  readonly massT: number;
  readonly localComX_M: number;
  readonly localComY_M: number;
  readonly regrowCooldownS: number;
  readonly isReconstructing: boolean;
  readonly aiControlled: boolean;
  readonly aiState: AiState;
  readonly fireGroupsMask: number;
  readonly weaponGroups: readonly HudWeaponGroupSummary[];
}

interface HudSnapshot {
  readonly tick: number;
  readonly simTimeS: number;
  readonly paused: boolean;
  readonly debrisCount: number;
  readonly allyCount: number;
  readonly enemyCount: number;
  readonly projectileCount: number;
  readonly pixelsPerMeter: number;
  readonly followEnabled: boolean;
  readonly debugEnabled: boolean;
  readonly ship: HudShipSummary | null;
}

function summarizeShip(ship: ReadonlyShipView | null): HudShipSummary | null {
  if (ship === null) return null;
  return {
    name: ship.name, speed_MS: ship.speed_MS, aliveCount: ship.aliveCount, totalCount: ship.totalCount,
    massT: ship.massT, localComX_M: ship.localComX_M, localComY_M: ship.localComY_M,
    regrowCooldownS: ship.regrowCooldownS, isReconstructing: ship.isReconstructing,
    aiControlled: ship.aiControlled, aiState: ship.aiState,
    fireGroupsMask: ship.fireGroupsMask, weaponGroups: summarizeShipWeaponGroups(ship),
  };
}

function captureSnapshot(
  world: World,
  viewport: Viewport,
  shipRenderer: ShipRenderer,
): HudSnapshot {
  const w: ReadonlyWorldState = world.getState();
  const c: ReadonlyCameraView = viewport.getCameraView();
  let allyCount = 0;
  let enemyCount = 0;
  for (let i = 0; i < w.ships.length; i += 1) {
    const s = w.ships[i];
    if (s?.faction === 'player') allyCount += 1;
    else if (s?.faction === 'enemy') enemyCount += 1;
  }
  return {
    tick: w.tick,
    simTimeS: w.simTimeS,
    paused: w.paused,
    debrisCount: w.debris.length,
    allyCount,
    enemyCount,
    projectileCount: w.projectiles.length,
    pixelsPerMeter: c.pixelsPerMeter,
    followEnabled: c.followEnabled,
    debugEnabled: shipRenderer.isDebugEnabled(),
    ship: summarizeShip(w.flagship),
  };
}

function formatRepairLabel(ship: HudShipSummary): string {
  if (ship.aliveCount >= ship.totalCount) return 'INTACT';
  if (ship.isReconstructing) return 'RECONSTRUCTING';
  return `COOLDOWN ${ship.regrowCooldownS.toFixed(1)}s`;
}

export function Hud({ world, viewport, shipRenderer, combatRenderer, onOpenDrydock }: HudProps) {
  const [snap, setSnap] = useState<HudSnapshot>(() => captureSnapshot(world, viewport, shipRenderer));
  const refresh = useCallback(() => {
    setSnap(captureSnapshot(world, viewport, shipRenderer));
  }, [world, viewport, shipRenderer]);
  useEffect(() => {
    const id = window.setInterval(refresh, 100);
    return () => window.clearInterval(id);
  }, [refresh]);
  const handleTogglePause = () => {
    world.enqueueCommand({ type: 'set_paused', paused: !snap.paused });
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
    viewport.resetCamera();
    refresh();
  };
  const handleSpawnWave = () => {
    world.enqueueCommand({ type: 'spawn_skirmish_wave', perSideCount: 4 });
    world.drainCommands();
    refresh();
  };
  const handleRepairHull = () => {
    world.enqueueCommand({ type: 'repair_ship' });
    world.drainCommands();
    refresh();
  };
  const handleTogglePilot = () => {
    const next = !(snap.ship?.aiControlled ?? false);
    world.enqueueCommand({ type: 'set_flagship_ai', enabled: next });
    world.drainCommands();
    refresh();
  };
  const handleToggleCameraMode = () => {
    viewport.toggleFollow();
    refresh();
  };
  const handleToggleDebug = () => {
    const next = shipRenderer.toggleDebug();
    combatRenderer.setDebugEnabled(next);
    refresh();
  };

  const pilotAi = snap.ship?.aiControlled ?? false;

  return (
    <div className="p-4 flex flex-col items-start gap-2">
      <section className="pointer-events-auto w-80 rounded-lg border border-slate-700/70 bg-slate-950/85 px-4 py-3 shadow-xl backdrop-blur-sm">
        <header className="flex items-center justify-between border-b border-slate-800 pb-2 mb-2.5">
          <span className="font-mono text-xs font-semibold tracking-wider text-sky-300">
            DRAFTLINE // M4a.6
          </span>
          <span
            className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
              snap.paused
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
            }`}
          >
            {snap.paused ? 'PAUSED' : 'RUNNING'}
          </span>
        </header>

        <dl className="grid grid-cols-2 gap-y-1 font-mono text-xs text-slate-300">
          <dt className="text-slate-400">Tick / Time</dt>
          <dd className="text-right tabular-nums text-slate-100">{snap.tick} ({snap.simTimeS.toFixed(1)} s)</dd>
          <dt className="text-slate-400">Fleet (Ally vs Enemy)</dt>
          <dd className="text-right tabular-nums text-slate-100">
            <span className="text-sky-300">{snap.allyCount}</span> vs <span className="text-red-300">{snap.enemyCount}</span>
          </dd>
          <dt className="text-slate-400">Shells / Debris</dt>
          <dd className="text-right tabular-nums text-slate-100">
            {snap.projectileCount} / {snap.debrisCount} • {snap.pixelsPerMeter.toFixed(1)} px/m
          </dd>
        </dl>

        <div className="mt-2.5 border-t border-slate-800 pt-2">
          {snap.ship !== null ? (
            <dl className="grid grid-cols-2 gap-y-1 font-mono text-xs text-slate-300">
              <dt className="text-slate-400">Flagship</dt>
              <dd className="text-right font-semibold text-sky-200">{snap.ship.name}</dd>
              <dt className="text-slate-400">Pilot / Speed</dt>
              <dd className="text-right tabular-nums text-slate-100">
                {pilotAi ? `AI:${snap.ship.aiState.toUpperCase()}` : 'MANUAL'} • {snap.ship.speed_MS.toFixed(1)} m/s
              </dd>
              <dt className="text-slate-400">Blocks / Mass</dt>
              <dd className="text-right tabular-nums text-slate-100">{snap.ship.aliveCount}/{snap.ship.totalCount} • {snap.ship.massT.toFixed(0)} t</dd>
              <dt className="text-slate-400">CoM Offset</dt>
              <dd className="text-right tabular-nums text-yellow-300">({snap.ship.localComX_M.toFixed(2)}, {snap.ship.localComY_M.toFixed(2)}) m</dd>
              <dt className="text-slate-400">Hull Repair</dt>
              <dd className="text-right tabular-nums text-cyan-300">{formatRepairLabel(snap.ship)}</dd>
            </dl>
          ) : (
            <p className="rounded bg-red-950/60 border border-red-700/50 px-2 py-1.5 text-center font-mono text-xs font-semibold text-red-300">
              FLAGSHIP LOST — FREE CAM (RESET TO RESPAWN)
            </p>
          )}
          {snap.ship !== null && (
            <HudWeaponGroups groups={snap.ship.weaponGroups} fireGroupsMask={snap.ship.fireGroupsMask} />
          )}
        </div>

        <div className="mt-3 grid grid-cols-2 gap-1.5 font-mono text-xs">
          <button
            type="button"
            onClick={onOpenDrydock}
            className="col-span-2 cursor-pointer rounded border border-cyan-500/70 bg-cyan-900/50 px-2.5 py-1.5 font-semibold text-cyan-100 hover:bg-cyan-800/70"
          >
            Open Ship Drydock (B)
          </button>
          <button
            type="button"
            onClick={handleTogglePause}
            className="cursor-pointer rounded bg-sky-600/80 px-2.5 py-1.5 font-medium text-white hover:bg-sky-500"
          >
            {snap.paused ? 'Resume' : 'Pause'}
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
            onClick={handleSpawnWave}
            className="cursor-pointer rounded border border-orange-700/70 bg-orange-950/60 px-2.5 py-1.5 font-medium text-orange-200 hover:bg-orange-900/70"
          >
            +4v4 Wave
          </button>
          <button
            type="button"
            onClick={handleRepairHull}
            className="cursor-pointer rounded border border-cyan-700/70 bg-cyan-950/60 px-2.5 py-1.5 font-medium text-cyan-200 hover:bg-cyan-900/70"
          >
            Repair Hull
          </button>
          <button
            type="button"
            onClick={handleTogglePilot}
            className={`cursor-pointer rounded border px-2.5 py-1.5 font-medium ${
              pilotAi
                ? 'border-violet-600/70 bg-violet-950/60 text-violet-200 hover:bg-violet-900/70'
                : 'border-slate-600 bg-slate-800/80 text-slate-200 hover:bg-slate-700'
            }`}
          >
            Pilot: {pilotAi ? 'AI (G)' : 'Manual (G)'}
          </button>
          <button
            type="button"
            onClick={handleToggleCameraMode}
            className={`cursor-pointer rounded border px-2.5 py-1.5 font-medium ${
              snap.followEnabled
                ? 'border-emerald-600/70 bg-emerald-950/60 text-emerald-200 hover:bg-emerald-900/70'
                : 'border-slate-600 bg-slate-800/80 text-slate-200 hover:bg-slate-700'
            }`}
          >
            Cam: {snap.followEnabled ? 'Follow (C)' : 'Free (C)'}
          </button>
          <button
            type="button"
            onClick={handleToggleDebug}
            className="cursor-pointer rounded border border-slate-600 bg-slate-800/80 px-2.5 py-1.5 font-medium text-slate-200 hover:bg-slate-700"
          >
            Debug (F1): {snap.debugEnabled ? 'ON' : 'OFF'}
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="cursor-pointer rounded border border-slate-600 bg-slate-800/80 px-2.5 py-1.5 font-medium text-slate-200 hover:bg-slate-700"
          >
            Reset Skirmish
          </button>
        </div>

        <footer className="mt-2.5 border-t border-slate-800 pt-2 font-mono text-[10px] text-slate-400 text-center">
          WASD: Helm • LMB/RMB/Space/R: Weapons • Edge: Pan • B: Drydock
        </footer>
      </section>
    </div>
  );
}
