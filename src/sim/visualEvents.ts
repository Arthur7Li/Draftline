import type { BlockDef, ProjectileStyle } from '../schemas/block';

export const VISUAL_EVENT_RING_CAPACITY = 512;

export type VisualEventKind =
  | 'muzzle'
  | 'launch'
  | 'hull_hit'
  | 'water_splash'
  | 'terrain_hit'
  | 'intercept'
  | 'explosion'
  | 'block_destroyed'
  | 'ship_sunk';

export interface VisualEvent {
  readonly seq: number;
  readonly kind: VisualEventKind;
  readonly x_M: number;
  readonly y_M: number;
  readonly angleRad: number;
  readonly scale: number;
  readonly color: number;
  readonly shipId: number;
  readonly armored: boolean;
}

interface MutableVisualEvent {
  seq: number;
  kind: VisualEventKind;
  x_M: number;
  y_M: number;
  angleRad: number;
  scale: number;
  color: number;
  shipId: number;
  armored: boolean;
}

export interface ReadonlyVisualEventRing {
  readonly latestSeq: number;
  readonly capacity: number;
  readonly entries: readonly VisualEvent[];
}

/**
 * Fixed-capacity, zero-allocation headless ring buffer for discrete visual/audio events.
 * Simulation writes monotonically; renderers/audio drain via their own cursor without mutating sim state.
 */
export class VisualEventRing implements ReadonlyVisualEventRing {
  readonly capacity = VISUAL_EVENT_RING_CAPACITY;
  private readonly mutableEntries: MutableVisualEvent[];
  latestSeq = 0;

  constructor() {
    this.mutableEntries = new Array<MutableVisualEvent>(this.capacity);
    for (let i = 0; i < this.capacity; i += 1) {
      this.mutableEntries[i] = {
        seq: 0,
        kind: 'muzzle',
        x_M: 0,
        y_M: 0,
        angleRad: 0,
        scale: 1,
        color: 0xffffff,
        shipId: -1,
        armored: false,
      };
    }
  }

  get entries(): readonly VisualEvent[] {
    return this.mutableEntries;
  }

  push(
    kind: VisualEventKind,
    x_M: number,
    y_M: number,
    angleRad: number,
    scale: number,
    color: number,
    shipId = -1,
    armored = false,
  ): void {
    const seq = this.latestSeq + 1;
    this.latestSeq = seq;
    const slot = this.mutableEntries[seq % this.capacity];
    if (slot === undefined) return;
    slot.seq = seq;
    slot.kind = kind;
    slot.x_M = x_M;
    slot.y_M = y_M;
    slot.angleRad = angleRad;
    slot.scale = scale;
    slot.color = color;
    slot.shipId = shipId;
    slot.armored = armored;
  }
}

export function isLaunchProjectileStyle(style: ProjectileStyle): boolean {
  return (
    style === 'missile' ||
    style === 'rocket' ||
    style === 'torpedo' ||
    style === 'sam_interceptor' ||
    style === 'hypersonic'
  );
}

export function isWaterSplashOnExpiryStyle(style: ProjectileStyle): boolean {
  return (
    style === 'tracer' ||
    style === 'he_shell' ||
    style === 'ciws_tracer' ||
    style === 'rail_slug'
  );
}

export function emitProjectileSpawnVisualEvent(
  ring: VisualEventRing | undefined,
  style: ProjectileStyle,
  x_M: number,
  y_M: number,
  vx_MS: number,
  vy_MS: number,
  damage: number,
  splashRadius_M: number,
  color: number,
  ownerShipId: number,
): void {
  if (ring === undefined) return;
  const kind: VisualEventKind = isLaunchProjectileStyle(style) ? 'launch' : 'muzzle';
  const angleRad = Math.atan2(vy_MS, vx_MS);
  const scale = Math.max(0.5, Math.min(3.0, damage / 25 + splashRadius_M * 0.2));
  ring.push(kind, x_M, y_M, angleRad, scale, color, ownerShipId, false);
}

export function emitSlotDestroyedVisualEvents(
  ring: VisualEventRing,
  shipId: number,
  hitWx: number,
  hitWy: number,
  shipX: number,
  shipY: number,
  shipRot: number,
  slotCount: number,
  def: BlockDef,
  coreDestroyed: boolean,
): void {
  ring.push('block_destroyed', hitWx, hitWy, shipRot, 1, def.fillColor, shipId, def.category === 'armor');
  if (coreDestroyed) {
    ring.push('ship_sunk', shipX, shipY, shipRot, Math.max(1, Math.sqrt(slotCount)), def.fillColor, shipId, false);
  }
}

export function isShipSlotArmor(
  ships: readonly { readonly id: number; readonly slots: readonly { readonly def: { readonly category: string } }[] }[],
  shipId: number,
  slotIndex: number,
): boolean {
  for (let i = 0; i < ships.length; i += 1) {
    const sh = ships[i];
    if (sh !== undefined && sh.id === shipId) return sh.slots[slotIndex]?.def.category === 'armor';
  }
  return false;
}

export function emitProjectileHitVisualEvents(
  ring: VisualEventRing | undefined,
  hx: number,
  hy: number,
  ux: number,
  uy: number,
  damage: number,
  splashRadius_M: number,
  color: number,
  hitShipId: number,
  isDebris: boolean,
  armored: boolean,
): void {
  if (ring === undefined) return;
  const hitAngle = Math.atan2(uy, ux);
  if (hitShipId >= 0) {
    ring.push('hull_hit', hx, hy, hitAngle, Math.max(0.6, Math.min(2.5, damage / 25)), color, hitShipId, armored);
  } else if (isDebris) {
    ring.push('hull_hit', hx, hy, hitAngle, 0.8, color, -1, false);
  } else {
    ring.push('terrain_hit', hx, hy, hitAngle, 1.0, color, -1, false);
  }
  if (splashRadius_M > 0) {
    ring.push('explosion', hx, hy, hitAngle, splashRadius_M, color, hitShipId, false);
  }
}
