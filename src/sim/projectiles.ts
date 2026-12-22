import type RAPIER from '@dimforge/rapier2d-compat';
import type { ProjectileStyle } from '../schemas/block';
import type { DebrisChunk } from './debris';
import type { DebrisSlotRef } from './debrisManager';
import {
  steerHomingProjectile,
  tryInterceptOrdnance,
  updateMissileSprint,
  updateTorpedoSurfacing,
  type InternalProjectile,
} from './ordnance';
import type { Ship } from './ship';
import type { FactionId } from './shipTypes';
import { collectExplosionSplashHits, type DebrisSplashHit, type SplashHit } from './splash';
import type { ProjectileSpawnParams } from './turrets';
import {
  emitProjectileHitVisualEvents,
  emitProjectileSpawnVisualEvent,
  isShipSlotArmor,
  isWaterSplashOnExpiryStyle,
  type VisualEventRing,
} from './visualEvents';
import type { ColliderSlotRef } from './worldTypes';

export interface DebrisDamageHost {
  readonly getChunks: () => readonly DebrisChunk[];
  readonly lookupByCollider: (colliderHandle: number) => DebrisSlotRef | undefined;
  readonly damageSlot: (debrisId: number, slotIndex: number, damage: number) => void;
}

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
  readonly style: ProjectileStyle;
  readonly surfaced: boolean;
  readonly sprinting: boolean;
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

interface InternalImpactBurst {
  id: number;
  x_M: number;
  y_M: number;
  radius_M: number;
  ageS: number;
  durationS: number;
  color: number;
}

function swapPop<T>(arr: T[], index: number): void {
  const last = arr.pop();
  if (last !== undefined && index < arr.length) arr[index] = last;
}

/**
 * Swept-raycast projectile, homing missile/torpedo, CIWS interception & HE shockwave manager.
 */
export class ProjectileManager {
  private readonly projectiles: InternalProjectile[] = [];
  private readonly bursts: InternalImpactBurst[] = [];
  private readonly splashBuffer: SplashHit[] = [];
  private readonly debrisSplashBuffer: DebrisSplashHit[] = [];

  private cachedRay: RAPIER.Ray | null = null;
  private filterOwnerShipId = -1;
  private filterFaction: FactionId = 'player';
  private filterFriendlyFire = false;
  private filterFliesOverLand = false;
  private filterLookup: ((handle: number) => ColliderSlotRef | undefined) | null = null;
  private filterIsObstacle: ((handle: number) => boolean) | undefined;
  private filterPierced: readonly number[] | undefined;
  private filterSamOnly = false;
  private visualEvents: VisualEventRing | undefined;

  constructor(visualEvents?: VisualEventRing) { this.visualEvents = visualEvents; }
  setVisualEvents(visualEvents: VisualEventRing): void { this.visualEvents = visualEvents; }

  private readonly rayPredicate = (collider: RAPIER.Collider): boolean => {
    if (this.filterSamOnly) return false;
    if (this.filterPierced !== undefined && this.filterPierced.includes(collider.handle)) return false;
    if (this.filterFliesOverLand && this.filterIsObstacle?.(collider.handle) === true) return false;
    const ref = this.filterLookup?.(collider.handle);
    if (ref === undefined) return true;
    if (ref.shipId === this.filterOwnerShipId) return false;
    if (!this.filterFriendlyFire && ref.faction === this.filterFaction) return false;
    return true;
  };

  getActiveProjectiles(): readonly InternalProjectile[] {
    return this.projectiles;
  }

  spawn(id: number, params: ProjectileSpawnParams): void {
    this.projectiles.push({
      id, ownerShipId: params.ownerShipId, faction: params.faction,
      x_M: params.x_M, y_M: params.y_M, vx_MS: params.vx_MS, vy_MS: params.vy_MS,
      cruiseSpeed_MS: params.cruiseSpeed_MS ?? Math.hypot(params.vx_MS, params.vy_MS),
      ageS: 0, lifetimeS: params.lifetimeS, damage: params.damage,
      splashRadius_M: params.splashRadius_M, impulseKNS: params.impulseKNS,
      color: params.color, style: params.style,
      homingTurnRateRadS: params.homingTurnRateRadS, homingRange_M: params.homingRange_M,
      homingFovRad: params.homingFovRad, fliesOverLand: params.fliesOverLand,
      pointDefense: params.pointDefense, interceptable: params.interceptable,
      projectileHp: params.projectileHp, surfaced: params.style !== 'torpedo',
      pierceRemaining: params.pierceCount ?? 0,
      sprintRange_M: params.sprintRange_M, sprintSpeedMult: params.sprintSpeedMult ?? 1, sprinting: false,
      canInterceptAir: params.canInterceptAir ?? true, lockedProjectileId: params.lockedProjectileId, targetShipId: params.targetShipId, piercedHandles: [],
    });
    emitProjectileSpawnVisualEvent(this.visualEvents, params.style, params.x_M, params.y_M, params.vx_MS, params.vy_MS, params.damage, params.splashRadius_M, params.color, params.ownerShipId);
  }

  step(
    dt: number, rapier: typeof RAPIER, rapierWorld: RAPIER.World, ships: readonly Ship[],
    lookupSlot: (colliderHandle: number) => ColliderSlotRef | undefined,
    damageSlot: (shipId: number, slotIndex: number, damage: number) => void,
    nextEntityId: () => number, friendlyFire = false, debrisHost?: DebrisDamageHost,
    isObstacleCollider?: (colliderHandle: number) => boolean,
    onCheckPortTurretHit?: (faction: FactionId, x0: number, y0: number, x1: number, y1: number, damage: number, ownerShipId?: number) => { readonly hx: number; readonly hy: number } | null,
    resolveDecoyPos?: (decoyId: number) => { readonly x_M: number; readonly y_M: number } | null,
  ): void {
    for (let i = this.bursts.length - 1; i >= 0; i -= 1) {
      const burst = this.bursts[i];
      if (burst !== undefined) { burst.ageS += dt; if (burst.ageS >= burst.durationS) swapPop(this.bursts, i); }
    }
    if (this.cachedRay === null) this.cachedRay = new rapier.Ray({ x: 0, y: 0 }, { x: 1, y: 0 });
    this.filterLookup = lookupSlot; this.filterFriendlyFire = friendlyFire; this.filterIsObstacle = isObstacleCollider;

    // Phase 1: Synchronized velocity/surfacing/sprint/homing update at timestamp t
    for (let i = 0; i < this.projectiles.length; i += 1) {
      const p = this.projectiles[i];
      if (p === undefined) continue;
      if (!p.surfaced) updateTorpedoSurfacing(p, ships, friendlyFire);
      if (p.sprintRange_M !== undefined && !p.sprinting) updateMissileSprint(p, ships);
      if (p.homingTurnRateRadS > 0) steerHomingProjectile(p, dt, ships, this.projectiles, resolveDecoyPos);
    }
    // Phase 2: Swept ordnance interception across synchronized timestamp t positions (prevents index-order tunneling)
    for (let i = this.projectiles.length - 1; i >= 0; i -= 1) {
      const proj = this.projectiles[i];
      if (proj === undefined) continue;
      if (proj.interceptable && proj.projectileHp <= 0) {
        this.pushInterceptBurst(nextEntityId(), proj.x_M, proj.y_M, proj, 1.5, 0.22, 0xfef08a, 1.0);
        swapPop(this.projectiles, i); continue;
      }
      if (proj.style !== 'missile' && proj.style !== 'hypersonic') {
        const pdHit = tryInterceptOrdnance(proj, dt, this.projectiles, friendlyFire);
        if (pdHit !== null) {
          const isTorp = proj.style === 'torpedo';
          this.pushInterceptBurst(nextEntityId(), pdHit.hx, pdHit.hy, proj, isTorp ? 1.8 : 0.85, isTorp ? 0.24 : 0.14, isTorp ? 0x2dd4bf : 0xfef08a, isTorp ? 1.8 : 0.9);
          if (pdHit.destroySelf) { swapPop(this.projectiles, i); continue; }
        }
      }
    }
    // Phase 3: Raycasts (in-tick piercing continuation), port turret hits, integration & expiry
    for (let i = this.projectiles.length - 1; i >= 0; i -= 1) {
      const proj = this.projectiles[i];
      if (proj === undefined) continue;
      if (proj.interceptable && proj.projectileHp <= 0) {
        this.pushInterceptBurst(nextEntityId(), proj.x_M, proj.y_M, proj, 1.5, 0.22, 0xfef08a, 1.0);
        swapPop(this.projectiles, i); continue;
      }
      if (this.stepProjectileRay(proj, dt, rapierWorld, ships, lookupSlot, damageSlot, nextEntityId, friendlyFire, debrisHost, onCheckPortTurretHit)) {
        swapPop(this.projectiles, i); continue;
      }
      if (!proj.surfaced) updateTorpedoSurfacing(proj, ships, friendlyFire);
      proj.ageS += dt;
      if (proj.ageS >= proj.lifetimeS) {
        if (isWaterSplashOnExpiryStyle(proj.style)) this.visualEvents?.push('water_splash', proj.x_M, proj.y_M, Math.atan2(proj.vy_MS, proj.vx_MS), Math.max(0.6, Math.min(2.0, proj.damage / 30)), 0xe0f2fe, -1, false);
        swapPop(this.projectiles, i);
      }
    }
  }

  private stepProjectileRay(
    proj: InternalProjectile, dt: number, rapierWorld: RAPIER.World, ships: readonly Ship[],
    lookupSlot: (colliderHandle: number) => ColliderSlotRef | undefined,
    damageSlot: (shipId: number, slotIndex: number, damage: number) => void,
    nextEntityId: () => number, friendlyFire: boolean, debrisHost?: DebrisDamageHost,
    onCheckPortTurretHit?: (faction: FactionId, x0: number, y0: number, x1: number, y1: number, damage: number, ownerShipId?: number) => { readonly hx: number; readonly hy: number } | null,
  ): boolean {
    const stepX = proj.vx_MS * dt; const stepY = proj.vy_MS * dt;
    let remaining = Math.hypot(stepX, stepY);
    if (remaining <= 1e-6) return false;
    const ux = stepX / remaining; const uy = stepY / remaining;
    const isSam = proj.style === 'sam_interceptor';
    this.filterOwnerShipId = proj.ownerShipId; this.filterFaction = proj.faction;
    this.filterFliesOverLand = proj.fliesOverLand; this.filterSamOnly = isSam; this.filterPierced = proj.piercedHandles;
    const ray = this.cachedRay;
    if (ray === null) return false;
    for (let seg = 0; seg < 4 && remaining > 1e-6; seg += 1) {
      ray.origin.x = proj.x_M; ray.origin.y = proj.y_M;
      ray.dir.x = ux; ray.dir.y = uy;
      const hit = rapierWorld.castRay(ray, remaining, true, undefined, undefined, undefined, undefined, this.rayPredicate);
      const segEndX = proj.x_M + ux * (hit !== null ? hit.timeOfImpact : remaining);
      const segEndY = proj.y_M + uy * (hit !== null ? hit.timeOfImpact : remaining);
      const turretHit = isSam ? null : onCheckPortTurretHit?.(proj.faction, proj.x_M, proj.y_M, segEndX, segEndY, proj.damage, proj.ownerShipId);
      if (turretHit !== null && turretHit !== undefined) {
        this.pushBurst(nextEntityId(), turretHit.hx, turretHit.hy, 1.3, 0.22, proj.color);
        this.visualEvents?.push('hull_hit', turretHit.hx, turretHit.hy, Math.atan2(uy, ux), 1.2, proj.color, -1, true);
        return true;
      }
      if (hit === null) { proj.x_M = segEndX; proj.y_M = segEndY; return false; }
      const destroyed = this.resolveHit(proj, ux, uy, segEndX, segEndY, hit.collider, ships, lookupSlot, damageSlot, nextEntityId, friendlyFire, debrisHost);
      if (destroyed) return true;
      proj.x_M = segEndX; proj.y_M = segEndY;
      remaining -= hit.timeOfImpact;
    }
    return false;
  }

  private pushInterceptBurst(id: number, x_M: number, y_M: number, proj: InternalProjectile, radius_M: number, durationS: number, color: number, scale: number): void {
    this.pushBurst(id, x_M, y_M, radius_M, durationS, color);
    this.visualEvents?.push('intercept', x_M, y_M, Math.atan2(proj.vy_MS, proj.vx_MS), scale, color, proj.ownerShipId, false);
  }
  private pushBurst(id: number, x_M: number, y_M: number, radius_M: number, durationS: number, color: number): void {
    this.bursts.push({ id, x_M, y_M, radius_M, ageS: 0, durationS, color });
  }

  private resolveHit(
    proj: InternalProjectile, ux: number, uy: number, hx: number, hy: number, collider: RAPIER.Collider,
    ships: readonly Ship[], lookupSlot: (colliderHandle: number) => ColliderSlotRef | undefined,
    damageSlot: (shipId: number, slotIndex: number, damage: number) => void,
    nextEntityId: () => number, friendlyFire: boolean, debrisHost?: DebrisDamageHost,
  ): boolean {
    const parentBody = collider.parent();
    if (proj.impulseKNS > 0 && parentBody !== null && parentBody.isDynamic()) {
      parentBody.applyImpulseAtPoint({ x: ux * proj.impulseKNS, y: uy * proj.impulseKNS }, { x: hx, y: hy }, true);
    }
    const directRef = lookupSlot(collider.handle);
    const directDebris = directRef === undefined ? debrisHost?.lookupByCollider(collider.handle) : undefined;
    const willPierce = (directRef !== undefined || directDebris !== undefined) && proj.pierceRemaining > 0;
    const allowShipSplash = proj.splashRadius_M > 0 && proj.style !== 'sam_interceptor' && !willPierce;
    if (allowShipSplash) {
      collectExplosionSplashHits(
        proj.ownerShipId, proj.faction, proj.damage, proj.splashRadius_M, hx, hy,
        directRef?.shipId ?? -1, directRef?.slotIndex ?? -1,
        directDebris?.debrisId ?? -1, directDebris?.slotIndex ?? -1, ships, friendlyFire,
        debrisHost?.getChunks(), this.splashBuffer, this.debrisSplashBuffer,
      );
    }
    if (directRef !== undefined) damageSlot(directRef.shipId, directRef.slotIndex, proj.damage);
    if (directDebris !== undefined && debrisHost !== undefined) {
      debrisHost.damageSlot(directDebris.debrisId, directDebris.slotIndex, proj.damage);
    }
    if (allowShipSplash) {
      for (let i = 0; i < this.splashBuffer.length; i += 1) {
        const s = this.splashBuffer[i];
        if (s !== undefined) damageSlot(s.shipId, s.slotIndex, s.damage);
      }
      this.splashBuffer.length = 0;
      if (debrisHost !== undefined) {
        for (let i = 0; i < this.debrisSplashBuffer.length; i += 1) {
          const d = this.debrisSplashBuffer[i];
          if (d !== undefined) debrisHost.damageSlot(d.debrisId, d.slotIndex, d.damage);
        }
      }
      this.debrisSplashBuffer.length = 0;
    }
    const hasSplash = allowShipSplash;
    this.pushBurst(nextEntityId(), hx, hy, hasSplash ? proj.splashRadius_M : 0.9, hasSplash ? 0.34 : 0.16, proj.color);
    const armored = directRef !== undefined && isShipSlotArmor(ships, directRef.shipId, directRef.slotIndex);
    emitProjectileHitVisualEvents(this.visualEvents, hx, hy, ux, uy, proj.damage, allowShipSplash ? proj.splashRadius_M : 0, proj.color, directRef?.shipId ?? -1, directDebris !== undefined, armored);
    if (willPierce) {
      proj.pierceRemaining -= 1;
      proj.damage *= 0.65;
      proj.impulseKNS *= 0.65;
      proj.piercedHandles.push(collider.handle);
      return false;
    }
    return true;
  }

  fillViews(outProjectiles: ReadonlyProjectileView[], outBursts: ReadonlyImpactBurstView[]): void {
    outProjectiles.length = 0;
    for (let i = 0; i < this.projectiles.length; i += 1) { const p = this.projectiles[i]; if (p !== undefined) outProjectiles.push(p); }
    outBursts.length = 0;
    for (let i = 0; i < this.bursts.length; i += 1) { const b = this.bursts[i]; if (b !== undefined) outBursts.push(b); }
  }

  clear(): void { this.projectiles.length = 0; this.bursts.length = 0; this.splashBuffer.length = 0; this.debrisSplashBuffer.length = 0; }
}
