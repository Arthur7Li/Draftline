import type { CountermeasureSpec } from '../schemas/block';
import type { InternalProjectile } from './ordnance';
import type { SeededPrng } from './prng';
import type { Ship } from './ship';
import type { FactionId } from './shipTypes';
import type { VisualEventRing } from './visualEvents';

export interface ReadonlyDecoyCloudView {
  readonly id: number;
  readonly faction: FactionId;
  readonly x_M: number;
  readonly y_M: number;
  readonly vx_MS: number;
  readonly vy_MS: number;
  readonly radius_M: number;
  readonly ageS: number;
  readonly durationS: number;
  readonly affects: 'missile' | 'torpedo' | 'both';
}

interface InternalDecoyCloud {
  id: number;
  faction: FactionId;
  x_M: number;
  y_M: number;
  vx_MS: number;
  vy_MS: number;
  radius_M: number;
  ageS: number;
  durationS: number;
  spoofStrength: number;
  affects: 'missile' | 'torpedo' | 'both';
}

function matchesAffects(affects: 'missile' | 'torpedo' | 'both', p: InternalProjectile): boolean {
  const isTorp = p.style === 'torpedo';
  if (affects === 'torpedo') return isTorp;
  if (affects === 'missile') return !isTorp;
  return true;
}

const decoyPosOut = { x_M: 0, y_M: 0 };

/**
 * Pure headless Active Countermeasures manager (Chaff/Flare clouds & Acoustic Decoys).
 * Spawns blooming decoy clouds and rolls deterministic spoof checks against homing ordnance.
 */
export class CountermeasureManager {
  private readonly clouds: InternalDecoyCloud[] = [];

  private deploySlot(
    ship: Ship,
    slot: Ship['slots'][number],
    cm: CountermeasureSpec,
    pos: { readonly x: number; readonly y: number },
    vel: { readonly x: number; readonly y: number },
    rot: number,
    prng: SeededPrng,
    allocId: () => number,
    visualEvents?: VisualEventRing,
  ): void {
    slot.weaponCooldownS = cm.cooldownS;
    const count = cm.cloudCount;
    for (let c = 0; c < count; c += 1) {
      const side = count === 1 ? (prng.next() < 0.5 ? -1 : 1) : (c % 2 === 0 ? -1 : 1);
      const spreadAngle = rot + side * (Math.PI * 0.55 + prng.nextRange(-0.22, 0.22));
      const offsetM = prng.nextRange(10, 16);
      const bloomSpeed = prng.nextRange(8, 14);
      const cx = pos.x + Math.cos(spreadAngle) * offsetM;
      const cy = pos.y + Math.sin(spreadAngle) * offsetM;
      this.clouds.push({
        id: allocId(),
        faction: ship.faction,
        x_M: cx,
        y_M: cy,
        vx_MS: vel.x * 0.4 + Math.cos(spreadAngle) * bloomSpeed,
        vy_MS: vel.y * 0.4 + Math.sin(spreadAngle) * bloomSpeed,
        radius_M: cm.decoyRadius_M,
        ageS: 0,
        durationS: cm.durationS,
        spoofStrength: cm.spoofStrength,
        affects: cm.affects,
      });
      visualEvents?.push(
        'intercept',
        cx,
        cy,
        spreadAngle,
        0.85,
        cm.affects === 'torpedo' ? 0x2dd4bf : 0xfde68a,
        ship.id,
        false,
      );
    }
  }

  deployForShip(
    ship: Ship,
    prng: SeededPrng,
    allocId: () => number,
    visualEvents?: VisualEventRing,
  ): boolean {
    const pos = ship.body.translation();
    const vel = ship.body.linvel();
    const rot = ship.body.rotation();
    let deployed = false;

    for (let i = 0; i < ship.slots.length; i += 1) {
      const slot = ship.slots[i];
      if (slot === undefined || !slot.alive) continue;
      const cm = slot.def.utility?.countermeasure;
      if (cm === undefined || slot.weaponCooldownS > 0) continue;
      this.deploySlot(ship, slot, cm, pos, vel, rot, prng, allocId, visualEvents);
      deployed = true;
    }
    return deployed;
  }

  private hasClosingThreat(ship: Ship, cm: CountermeasureSpec, activeProjectiles: readonly InternalProjectile[]): boolean {
    const pos = ship.body.translation();
    const maxSq = cm.triggerRange_M * cm.triggerRange_M;
    for (let i = 0; i < activeProjectiles.length; i += 1) {
      const p = activeProjectiles[i];
      if (p === undefined || !p.interceptable || p.projectileHp <= 0 || p.faction === ship.faction) continue;
      if (!matchesAffects(cm.affects, p)) continue;
      const dx = pos.x - p.x_M;
      const dy = pos.y - p.y_M;
      if (dx * dx + dy * dy > maxSq) continue;
      if (dx * p.vx_MS + dy * p.vy_MS > 0) return true;
    }
    return false;
  }

  stepAutoDeploy(
    ships: readonly Ship[],
    activeProjectiles: readonly InternalProjectile[],
    dt: number,
    prng: SeededPrng,
    allocId: () => number,
    visualEvents?: VisualEventRing,
  ): void {
    for (let i = 0; i < ships.length; i += 1) {
      const ship = ships[i];
      if (ship === undefined) continue;
      let pos: { readonly x: number; readonly y: number } | undefined;
      let vel: { readonly x: number; readonly y: number } | undefined;
      let rot = 0;
      for (let s = 0; s < ship.slots.length; s += 1) {
        const slot = ship.slots[s];
        if (slot === undefined || !slot.alive) continue;
        const cm = slot.def.utility?.countermeasure;
        if (cm === undefined) continue;
        if (slot.weaponCooldownS > 0) slot.weaponCooldownS = Math.max(0, slot.weaponCooldownS - dt);
        if (slot.weaponCooldownS <= 0 && this.hasClosingThreat(ship, cm, activeProjectiles)) {
          if (pos === undefined || vel === undefined) {
            pos = ship.body.translation();
            vel = ship.body.linvel();
            rot = ship.body.rotation();
          }
          this.deploySlot(ship, slot, cm, pos, vel, rot, prng, allocId, visualEvents);
        }
      }
    }
  }

  stepCloudsAndSpoof(
    dt: number,
    activeProjectiles: readonly InternalProjectile[],
    prng: SeededPrng,
  ): void {
    const drag = Math.pow(0.25, dt);
    for (let i = this.clouds.length - 1; i >= 0; i -= 1) {
      const c = this.clouds[i];
      if (c === undefined) continue;
      c.x_M += c.vx_MS * dt;
      c.y_M += c.vy_MS * dt;
      c.vx_MS *= drag;
      c.vy_MS *= drag;
      c.ageS += dt;
      if (c.ageS >= c.durationS) {
        const last = this.clouds.pop();
        if (last !== undefined && i < this.clouds.length) this.clouds[i] = last;
      }
    }

    if (this.clouds.length === 0) {
      for (let i = 0; i < activeProjectiles.length; i += 1) {
        const p = activeProjectiles[i];
        if (p !== undefined && p.spoofedByDecoyId !== undefined) p.spoofedByDecoyId = undefined;
      }
      return;
    }

    for (let i = 0; i < activeProjectiles.length; i += 1) {
      const p = activeProjectiles[i];
      if (p === undefined || p.homingTurnRateRadS <= 0 || !p.interceptable || p.projectileHp <= 0 || p.style === 'sam_interceptor') {
        continue;
      }
      if (p.spoofedByDecoyId !== undefined) {
        let alive = false;
        for (let k = 0; k < this.clouds.length; k += 1) {
          if (this.clouds[k]?.id === p.spoofedByDecoyId) { alive = true; break; }
        }
        if (!alive) p.spoofedByDecoyId = undefined;
        continue;
      }
      for (let k = 0; k < this.clouds.length; k += 1) {
        const c = this.clouds[k];
        if (c === undefined || c.faction === p.faction || !matchesAffects(c.affects, p)) continue;
        const r = c.radius_M * 1.45;
        if ((p.x_M - c.x_M) ** 2 + (p.y_M - c.y_M) ** 2 > r * r) continue;
        const resist = p.style === 'hypersonic' ? 0.45 : p.sprinting ? 0.65 : 1.0;
        const pTick = 1 - Math.pow(Math.max(0.01, 1 - c.spoofStrength * resist), dt * 3.0);
        if (prng.next() < pTick) {
          p.spoofedByDecoyId = c.id;
          break;
        }
      }
    }
  }

  readonly getCloudPosition = (decoyId: number): { readonly x_M: number; readonly y_M: number } | null => {
    for (let i = 0; i < this.clouds.length; i += 1) {
      const c = this.clouds[i];
      if (c !== undefined && c.id === decoyId) {
        decoyPosOut.x_M = c.x_M;
        decoyPosOut.y_M = c.y_M;
        return decoyPosOut;
      }
    }
    return null;
  };

  fillViews(out: ReadonlyDecoyCloudView[]): void {
    out.length = 0;
    for (let i = 0; i < this.clouds.length; i += 1) {
      const c = this.clouds[i];
      if (c !== undefined) out.push(c);
    }
  }

  clear(): void {
    this.clouds.length = 0;
  }
}
