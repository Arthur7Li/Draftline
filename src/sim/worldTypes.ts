import type { ReadonlyDebrisView } from './debris';
import type { ReadonlyImpactBurstView, ReadonlyProjectileView } from './projectiles';
import type { FactionId, ReadonlyShipView } from './shipTypes';

export interface WorldOptions {
  readonly seed?: number;
  readonly sandbox?: boolean;
  /** Default false (same-faction pass-through). Set true for M4+ Hardcore/Realistic Mode. */
  readonly friendlyFire?: boolean;
}

export interface ReadonlyObstacleView {
  readonly id: number;
  readonly x_M: number;
  readonly y_M: number;
  readonly radius_M: number;
}

export interface ReadonlyArenaBounds {
  readonly halfWidth_M: number;
  readonly halfHeight_M: number;
  readonly wallThickness_M: number;
}

export interface ColliderSlotRef {
  readonly shipId: number;
  readonly faction: FactionId;
  readonly slotIndex: number;
}

export interface ReadonlyWorldState {
  readonly tick: number;
  readonly simTimeS: number;
  readonly seed: number;
  readonly paused: boolean;
  readonly bodyCount: number;
  readonly colliderCount: number;
  readonly arenaBounds: ReadonlyArenaBounds | null;
  readonly flagship: ReadonlyShipView | null;
  readonly ships: readonly ReadonlyShipView[];
  readonly debris: readonly ReadonlyDebrisView[];
  readonly obstacles: readonly ReadonlyObstacleView[];
  readonly projectiles: readonly ReadonlyProjectileView[];
  readonly impactBursts: readonly ReadonlyImpactBurstView[];
}

export interface MutableWorldState {
  tick: number;
  simTimeS: number;
  seed: number;
  paused: boolean;
  bodyCount: number;
  colliderCount: number;
  arenaBounds: ReadonlyArenaBounds | null;
  flagship: ReadonlyShipView | null;
  ships: ReadonlyShipView[];
  debris: ReadonlyDebrisView[];
  obstacles: ReadonlyObstacleView[];
  projectiles: ReadonlyProjectileView[];
  impactBursts: ReadonlyImpactBurstView[];
}
