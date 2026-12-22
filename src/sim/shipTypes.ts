import type RAPIER from '@dimforge/rapier2d-compat';
import { getSolidFaces, OPPOSITE_DIR } from '../data/blocks';
import type { BlockDef, BlockRotation } from '../schemas/block';
import type { WeaponGroup } from '../schemas/blueprint';
import type { HelmThrusterSlot } from './helm';
import type { HydroSlot } from './hydrodynamics';

export type FactionId = 'player' | 'enemy';

export type AiState = 'manual' | 'patrol' | 'approach' | 'orbit' | 'kite' | 'regroup';
export type AiRole = 'brawler' | 'skirmisher' | 'sniper' | 'escort';

export interface ShipAiMemory {
  role: AiRole;
  evading: boolean;
  isEscort: boolean;
  isTaskForceFlagship: boolean;
  isGrandArmada: boolean;
  isCivilian: boolean;
  navStuckTimerS: number;
  unstuckTimerS: number;
  ffHoldFire: boolean;
  ffCheckTimerS: number;
  wasFiringManual: boolean;
}

export function createShipAiMemory(): ShipAiMemory {
  return {
    role: 'skirmisher',
    evading: false,
    isEscort: false,
    isTaskForceFlagship: false,
    isGrandArmada: false,
    isCivilian: false,
    navStuckTimerS: 0,
    unstuckTimerS: 0,
    ffHoldFire: false,
    ffCheckTimerS: 0,
    wasFiringManual: false,
  };
}

export interface ReadonlyShipSlotView {
  readonly index: number;
  readonly gx: number;
  readonly gy: number;
  readonly effW: number;
  readonly effH: number;
  readonly localX_M: number;
  readonly localY_M: number;
  readonly def: BlockDef;
  readonly rotation: BlockRotation;
  readonly fireGroup: WeaponGroup;
  readonly alive: boolean;
  readonly hp: number;
  readonly thrustRatio: number;
  readonly gimbalRad: number;
  readonly turretAngleRad: number;
  readonly weaponCooldownS: number;
  readonly justRegrewS: number;
}

export interface ReadonlyShipView {
  readonly id: number;
  readonly faction: FactionId;
  readonly blueprintId: string;
  readonly name: string;
  readonly x_M: number;
  readonly y_M: number;
  readonly rotationRad: number;
  readonly vx_MS: number;
  readonly vy_MS: number;
  readonly speed_MS: number;
  readonly angvelRadS: number;
  readonly massT: number;
  readonly inertiaTM2: number;
  readonly localComX_M: number;
  readonly localComY_M: number;
  readonly worldComX_M: number;
  readonly worldComY_M: number;
  readonly aimWorldX_M: number;
  readonly aimWorldY_M: number;
  readonly fireGroupsMask: number;
  readonly aiControlled: boolean;
  readonly isElite: boolean;
  readonly aiState: AiState;
  readonly aiRole: AiRole;
  readonly aiEvading: boolean;
  readonly isTaskForceFlagship: boolean;
  readonly isGrandArmada: boolean;
  readonly aiTargetId: number | null;
  readonly lockedTargetShipId: number | null;
  readonly aliveCount: number;
  readonly totalCount: number;
  readonly regrowCooldownS: number;
  readonly isReconstructing: boolean;
  readonly hullRevision: number;
  readonly slots: readonly ReadonlyShipSlotView[];
}

export interface MutableShipView {
  id: number;
  faction: FactionId;
  blueprintId: string;
  name: string;
  x_M: number;
  y_M: number;
  rotationRad: number;
  vx_MS: number;
  vy_MS: number;
  speed_MS: number;
  angvelRadS: number;
  massT: number;
  inertiaTM2: number;
  localComX_M: number;
  localComY_M: number;
  worldComX_M: number;
  worldComY_M: number;
  aimWorldX_M: number;
  aimWorldY_M: number;
  fireGroupsMask: number;
  aiControlled: boolean;
  isElite: boolean;
  aiState: AiState;
  aiRole: AiRole;
  aiEvading: boolean;
  isTaskForceFlagship: boolean;
  isGrandArmada: boolean;
  aiTargetId: number | null;
  lockedTargetShipId: number | null;
  aliveCount: number;
  totalCount: number;
  regrowCooldownS: number;
  isReconstructing: boolean;
  hullRevision: number;
  slots: readonly ReadonlyShipSlotView[];
}

export interface ShipSlot extends HydroSlot, HelmThrusterSlot {
  readonly index: number;
  readonly gx: number;
  readonly gy: number;
  readonly effW: number;
  readonly effH: number;
  readonly distFromCore: number;
  neighbors: number[];
  fireGroup: WeaponGroup;
  alive: boolean;
  hp: number;
  collider: RAPIER.Collider | null;
  turretAngleRad: number;
  weaponCooldownS: number;
  burstRemaining: number;
  burstTimerS: number;
  rippleRemaining: number;
  rippleTimerS: number;
  rippleIndex: number;
  justRegrewS: number;
}

export interface ColliderRegistryCallbacks {
  readonly onAttach: (colliderHandle: number, shipId: number, slotIndex: number) => void;
  readonly onDetach: (colliderHandle: number) => void;
}

const COORD_OFFSET = 2048;

export function packGridCoord(gx: number, gy: number): number {
  return ((gx + COORD_OFFSET) << 12) | ((gy + COORD_OFFSET) & 0xfff);
}

/** Checks whether slot A and adjacent slot B (at cardinal direction dirFromAToB) share solid faces. */
export function areSlotsStructurallyConnected(
  a: Pick<ShipSlot, 'def' | 'rotation'>,
  dirFromAToB: number,
  b: Pick<ShipSlot, 'def' | 'rotation'>,
): boolean {
  const facesA = getSolidFaces(a.def.shape, a.rotation);
  const facesB = getSolidFaces(b.def.shape, b.rotation);
  const opp = OPPOSITE_DIR[dirFromAToB];
  if (opp === undefined) {
    return false;
  }
  return Boolean(facesA[dirFromAToB] && facesB[opp]);
}
