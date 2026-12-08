import type { ArenaScenarioId } from '../data/arenaScenarios';
import type { ResolvedEnvironmentKind } from '../render/environment';
import type { SceneRenderer } from '../render/sceneRenderer';
import type { ReadonlyCameraView, Viewport } from '../render/viewport';
import type { DifficultyMode, GameMode, PortType } from '../schemas/campaign';
import type { AiState, ReadonlyShipView } from '../sim/shipTypes';
import type {
  ReadonlyActiveCaptureView,
  ReadonlyCampaignProgressionView,
  ReadonlyWorldState,
  World,
} from '../sim/world';
import { summarizeShipWeaponGroups, type HudWeaponGroupSummary } from './HudWeaponGroups';

export interface HudShipSummary {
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

export interface HudSnapshot {
  readonly state: ReadonlyWorldState;
  readonly camera: ReadonlyCameraView;
  readonly mode: GameMode;
  readonly difficulty: DifficultyMode;
  readonly friendlyFire: boolean;
  readonly tick: number;
  readonly simTimeS: number;
  readonly paused: boolean;
  readonly debrisCount: number;
  readonly allyCount: number;
  readonly enemyCount: number;
  readonly hasSpareAlly: boolean;
  readonly dockedPortName: string | null;
  readonly dockedPortType: PortType | null;
  readonly dockedPortTier: (1 | 2 | 3) | null;
  readonly activeCapturePort: ReadonlyActiveCaptureView | null;
  readonly progression: ReadonlyCampaignProgressionView | null;
  readonly projectileCount: number;
  readonly pixelsPerMeter: number;
  readonly followEnabled: boolean;
  readonly debugEnabled: boolean;
  readonly environmentKind: ResolvedEnvironmentKind;
  readonly environmentLabel: string;
  readonly arenaScenarioId: ArenaScenarioId;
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

export function captureHudSnapshot(
  world: World,
  viewport: Viewport,
  sceneRenderer: SceneRenderer,
): HudSnapshot {
  const w: ReadonlyWorldState = world.getState();
  const c: ReadonlyCameraView = viewport.getCameraView();
  let allyCount = 0;
  let enemyCount = 0;
  let hasSpareAlly = false;
  for (let i = 0; i < w.ships.length; i += 1) {
    const s = w.ships[i];
    if (s?.faction === 'player') {
      allyCount += 1;
      if (s.id !== w.flagship?.id) hasSpareAlly = true;
    } else if (s?.faction === 'enemy') {
      enemyCount += 1;
    }
  }
  const dockedPortId = world.getCampaignDirector()?.getDockedPortId() ?? null;
  const dockedPort = w.dockedPortName !== null
    ? w.ports.find((p) => p.faction === 'player' && (dockedPortId !== null ? p.id === dockedPortId : p.name === w.dockedPortName))
    : undefined;
  return {
    state: w, camera: c, mode: w.mode, difficulty: w.difficulty, friendlyFire: w.friendlyFire,
    tick: w.tick, simTimeS: w.simTimeS, paused: w.paused,
    debrisCount: w.debris.length, allyCount, enemyCount, hasSpareAlly,
    dockedPortName: w.dockedPortName,
    dockedPortType: dockedPort?.portType ?? null,
    dockedPortTier: dockedPort?.tier ?? null,
    activeCapturePort: w.activeCapturePort,
    progression: w.progression, projectileCount: w.projectiles.length,
    pixelsPerMeter: c.pixelsPerMeter, followEnabled: c.followEnabled,
    debugEnabled: sceneRenderer.isDebugEnabled(),
    environmentKind: sceneRenderer.getEnvironmentState().activeKind,
    environmentLabel: sceneRenderer.getEnvironmentState().label,
    arenaScenarioId: world.getArenaScenarioId(),
    ship: summarizeShip(w.flagship),
  };
}

export function formatRepairLabel(ship: HudShipSummary): string {
  if (ship.aliveCount >= ship.totalCount) return 'INTACT';
  if (ship.isReconstructing) return 'RECONSTRUCTING';
  return `COOLDOWN ${ship.regrowCooldownS.toFixed(1)}s`;
}
