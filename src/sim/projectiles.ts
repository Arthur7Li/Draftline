import type RAPIER from '@dimforge/rapier2d-compat';
import type { Ship } from './ship';
import type { FactionId } from './shipTypes';
import type { ProjectileSpawnParams } from './turrets';
import type { ColliderSlotRef } from './worldTypes';

export interface ReadonlyProjectileView {
  readonly id: number;
  readonly ownerShipId: number;
  readonly faction: FactionId;
  readonly x_M: number;
  readonly y_M: number;
  readonly vx_MS: number;
  readonly vy_MS: number;
  readonly ageS: number;
  readonly lifetimeS: number;
  readonly splashRadius_M: number;
  readonly color: number;
}

export interface ReadonlyImpactBurstView {
  readonly id: number;
  readonly x_M: number;
  readonly y_M: number;
  readonly radius_M: number;
  readonly ageS: number;
  readonly durationS: number;
  readonly color: number;
}

interface InternalProjectile {
  id: number;
  ownerShipId: number;
  faction: FactionId;
  x_M: number;
  y_M: number;
  vx_MS: number;
  vy_MS: number;
  ageS: number;
  lifetimeS: number;
  damage: number;
  splashRadius_M: number;
  impulseKNS: number;
  color: number;
}

interface InternalImpactBurst {
  id: number;
  x_M: number;
  y_M: number;
  radius_M: number;
  ageS: number;
  durationS: number;
  color: number;
}

interface SplashHit {
  readonly shipId: number;
  readonly slotIndex: number;
  readonly damage: number;
}

const SPLASH_SHIP_BROAD_MARGIN_M = 24;
const SPLASH_DAMAGE_FACTOR = 0.75;

/**
 * Swept-raycast projectile & HE shockwave manager.
 * Ignores owner ship colliders always; ignores same-faction colliders unless friendlyFire is true.
 */
export class ProjectileManager {
  private readonly projectiles: InternalProjectile[] = [];
  private readonly bursts: InternalImpactBurst[] = [];
  private readonly splashBuffer: SplashHit[] = [];

  spawn(id: number, params: ProjectileSpawnParams): void {
    this.projectiles.push({
      id,
      ownerShipId: params.ownerShipId,
      faction: params.faction,
      x_M: params.x_M,
      y_M: params.y_M,
      vx_MS: params.vx_MS,
      vy_MS: params.vy_MS,
      ageS: 0,
      lifetimeS: params.lifetimeS,
      damage: params.damage,
      splashRadius_M: params.splashRadius_M,
      impulseKNS: params.impulseKNS,
      color: params.color,
    });
  }

  step(
    dt: number,
    rapier: typeof RAPIER,
    rapierWorld: RAPIER.World,
    ships: readonly Ship[],
    lookupSlot: (colliderHandle: number) => ColliderSlotRef | undefined,
    damageSlot: (shipId: number, slotIndex: number, damage: number) => void,
    nextEntityId: () => number,
    friendlyFire = false,
  ): void {
    for (let i = this.bursts.length - 1; i >= 0; i -= 1) {
      const burst = this.bursts[i];
      if (burst === undefined) continue;
      burst.ageS += dt;
      if (burst.ageS >= burst.durationS) this.bursts.splice(i, 1);
    }

    for (let i = this.projectiles.length - 1; i >= 0; i -= 1) {
      const proj = this.projectiles[i];
      if (proj === undefined) continue;

      const stepX = proj.vx_MS * dt;
      const stepY = proj.vy_MS * dt;
      const stepDist = Math.hypot(stepX, stepY);

      if (stepDist > 1e-6) {
        const ux = stepX / stepDist;
        const uy = stepY / stepDist;
        const ray = new rapier.Ray({ x: proj.x_M, y: proj.y_M }, { x: ux, y: uy });

        const hit = rapierWorld.castRay(
          ray,
          stepDist,
          true,
          undefined,
          undefined,
          undefined,
          undefined,
          (collider) => {
            const ref = lookupSlot(collider.handle);
            if (ref === undefined) return true;
            if (ref.shipId === proj.ownerShipId) return false;
            if (!friendlyFire && ref.faction === proj.faction) return false;
            return true;
          },
        );

        if (hit !== null) {
          const hx = proj.x_M + ux * hit.timeOfImpact;
          const hy = proj.y_M + uy * hit.timeOfImpact;
          this.resolveHit(
            proj,
            ux,
            uy,
            hx,
            hy,
            hit.collider,
            ships,
            lookupSlot,
            damageSlot,
            nextEntityId,
            friendlyFire,
          );
          this.projectiles.splice(i, 1);
          continue;
        }
      }

      proj.x_M += stepX;
      proj.y_M += stepY;
      proj.ageS += dt;
      if (proj.ageS >= proj.lifetimeS) {
        this.projectiles.splice(i, 1);
      }
    }
  }

  private resolveHit(
    proj: InternalProjectile,
    ux: number,
    uy: number,
    hx: number,
    hy: number,
    collider: RAPIER.Collider,
    ships: readonly Ship[],
    lookupSlot: (colliderHandle: number) => ColliderSlotRef | undefined,
    damageSlot: (shipId: number, slotIndex: number, damage: number) => void,
    nextEntityId: () => number,
    friendlyFire: boolean,
  ): void {
    const parentBody = collider.parent();
    if (proj.impulseKNS > 0 && parentBody !== null && parentBody.isDynamic()) {
      parentBody.applyImpulseAtPoint(
        { x: ux * proj.impulseKNS, y: uy * proj.impulseKNS },
        { x: hx, y: hy },
        true,
      );
    }

    const directRef = lookupSlot(collider.handle);
    const directShipId = directRef?.shipId ?? -1;
    const directSlotIdx = directRef?.slotIndex ?? -1;

    if (proj.splashRadius_M > 0) {
      this.collectSplashHits(proj, hx, hy, directShipId, directSlotIdx, ships, friendlyFire);
    }

    if (directRef !== undefined) {
      damageSlot(directRef.shipId, directRef.slotIndex, proj.damage);
    }

    if (proj.splashRadius_M > 0) {
      for (let i = 0; i < this.splashBuffer.length; i += 1) {
        const s = this.splashBuffer[i];
        if (s !== undefined) damageSlot(s.shipId, s.slotIndex, s.damage);
      }
      this.splashBuffer.length = 0;
    }

    const hasSplash = proj.splashRadius_M > 0;
    this.bursts.push({
      id: nextEntityId(),
      x_M: hx,
      y_M: hy,
      radius_M: hasSplash ? proj.splashRadius_M : 0.9,
      ageS: 0,
      durationS: hasSplash ? 0.34 : 0.16,
      color: proj.color,
    });
  }

  private collectSplashHits(
    proj: InternalProjectile,
    hx: number,
    hy: number,
    directShipId: number,
    directSlotIdx: number,
    ships: readonly Ship[],
    friendlyFire: boolean,
  ): void {
    this.splashBuffer.length = 0;
    const broadLimit = proj.splashRadius_M + SPLASH_SHIP_BROAD_MARGIN_M;

    for (let s = 0; s < ships.length; s += 1) {
      const ship = ships[s];
      if (ship === undefined || ship.id === proj.ownerShipId) continue;
      if (!friendlyFire && ship.faction === proj.faction) continue;

      const pos = ship.body.translation();
      if (Math.hypot(pos.x - hx, pos.y - hy) > broadLimit) continue;

      const rot = ship.body.rotation();
      const cos = Math.cos(rot);
      const sin = Math.sin(rot);

      for (let i = 0; i < ship.slots.length; i += 1) {
        if (ship.id === directShipId && i === directSlotIdx) continue;
        const slot = ship.slots[i];
        if (slot === undefined || !slot.alive) continue;
        const sx = pos.x + slot.localX_M * cos - slot.localY_M * sin;
        const sy = pos.y + slot.localX_M * sin + slot.localY_M * cos;
        const dist = Math.hypot(sx - hx, sy - hy);
        if (dist < proj.splashRadius_M) {
          const falloff = 1 - dist / proj.splashRadius_M;
          this.splashBuffer.push({
            shipId: ship.id,
            slotIndex: i,
            damage: proj.damage * falloff * SPLASH_DAMAGE_FACTOR,
          });
        }
      }
    }
  }

  fillViews(
    outProjectiles: ReadonlyProjectileView[],
    outBursts: ReadonlyImpactBurstView[],
  ): void {
    outProjectiles.length = 0;
    for (let i = 0; i < this.projectiles.length; i += 1) {
      const p = this.projectiles[i];
      if (p !== undefined) outProjectiles.push(p);
    }
    outBursts.length = 0;
    for (let i = 0; i < this.bursts.length; i += 1) {
      const b = this.bursts[i];
      if (b !== undefined) outBursts.push(b);
    }
  }

  clear(): void {
    this.projectiles.length = 0;
    this.bursts.length = 0;
    this.splashBuffer.length = 0;
  }
}
