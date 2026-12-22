import type { GraphicsQuality } from '../../schemas/graphicsSettings';
import { FIXED_DT } from '../../sim/constants';
import type { ReadonlyWorldState } from '../../sim/worldTypes';
import { isCircleVisible, isPointVisible, type CameraBounds } from '../cameraBounds';
import type { FxSystem } from './fxSystem';

interface EmitterProfile {
  readonly damageIntervalS: number;
  readonly damageCap: number;
  readonly bubbleIntervalS: number;
  readonly bubbleCap: number;
}

const PROFILES: Readonly<Record<GraphicsQuality, EmitterProfile>> = {
  low: { damageIntervalS: 0.32, damageCap: 5, bubbleIntervalS: 0.40, bubbleCap: 3 },
  medium: { damageIntervalS: 0.20, damageCap: 10, bubbleIntervalS: 0.26, bubbleCap: 5 },
  high: { damageIntervalS: 0.14, damageCap: 18, bubbleIntervalS: 0.18, bubbleCap: 8 },
};

/**
 * Rate-limited continuous emitter turning damaged hull slots (< 50% smoke, < 25% fire)
 * and sinking DebrisChunks into FxSystem particles locked strictly to simulation time.
 */
export class DamageEmitter {
  private quality: GraphicsQuality;
  private lastSimTimeS = -1;
  private damageAccumS = 0;
  private bubbleAccumS = 0;
  private shipCursor = 0;
  private debrisCursor = 0;

  constructor(initialQuality: GraphicsQuality = 'high') {
    this.quality = initialQuality;
  }

  setQuality(quality: GraphicsQuality): void {
    this.quality = quality;
  }

  resetCaches(): void {
    this.lastSimTimeS = -1;
    this.damageAccumS = 0;
    this.bubbleAccumS = 0;
    this.shipCursor = 0;
    this.debrisCursor = 0;
  }

  step(state: ReadonlyWorldState, alpha: number, fxSystem: FxSystem, camBounds?: CameraBounds): void {
    const simTimeS = state.simTimeS;
    if (this.lastSimTimeS < 0 || simTimeS < this.lastSimTimeS) {
      if (simTimeS < this.lastSimTimeS) this.resetCaches();
      this.lastSimTimeS = simTimeS;
      return;
    }

    const dtSim = Math.min(0.1, simTimeS - this.lastSimTimeS);
    this.lastSimTimeS = simTimeS;
    if (state.paused || dtSim <= 0) return;

    const prof = PROFILES[this.quality];
    const lagS = (1 - alpha) * FIXED_DT;

    this.damageAccumS += dtSim;
    if (this.damageAccumS >= prof.damageIntervalS) {
      this.damageAccumS %= prof.damageIntervalS;
      this.emitDamagedShips(state, lagS, prof.damageCap, fxSystem, camBounds);
    }

    this.bubbleAccumS += dtSim;
    if (this.bubbleAccumS >= prof.bubbleIntervalS) {
      this.bubbleAccumS %= prof.bubbleIntervalS;
      this.emitSinkingDebris(state, lagS, prof.bubbleCap, fxSystem, camBounds);
    }
  }

  private emitDamagedShips(
    state: ReadonlyWorldState,
    lagS: number,
    cap: number,
    fxSystem: FxSystem,
    camBounds?: CameraBounds,
  ): void {
    const shipCount = state.ships.length;
    if (shipCount === 0) return;
    let emitted = 0;

    for (let stepIdx = 0; stepIdx < shipCount && emitted < cap; stepIdx += 1) {
      const idx = (this.shipCursor + stepIdx) % shipCount;
      const ship = state.ships[idx];
      if (ship === undefined) continue;
      const drawX = ship.x_M - ship.vx_MS * lagS;
      const drawY = ship.y_M - ship.vy_MS * lagS;
      if (camBounds !== undefined && !isCircleVisible(camBounds, drawX, drawY, 32)) continue;
      const drawRot = ship.rotationRad - ship.angvelRadS * lagS;
      const cos = Math.cos(drawRot);
      const sin = Math.sin(drawRot);

      for (let s = 0; s < ship.slots.length && emitted < cap; s += 1) {
        const slot = ship.slots[s];
        if (slot === undefined || !slot.alive || slot.hp <= 0) continue;
        const hpRatio = slot.hp / slot.def.maxHp;
        if (hpRatio >= 0.5) continue;
        const wx = drawX + slot.localX_M * cos - slot.localY_M * sin;
        const wy = drawY + slot.localX_M * sin + slot.localY_M * cos;
        fxSystem.emitDamagePlume(wx, wy, hpRatio < 0.25);
        emitted += 1;
      }
    }
    this.shipCursor = (this.shipCursor + 1) % shipCount;
  }

  private emitSinkingDebris(
    state: ReadonlyWorldState,
    lagS: number,
    cap: number,
    fxSystem: FxSystem,
    camBounds?: CameraBounds,
  ): void {
    const debrisCount = state.debris.length;
    if (debrisCount === 0) return;
    let emitted = 0;

    for (let stepIdx = 0; stepIdx < debrisCount && emitted < cap; stepIdx += 1) {
      const idx = (this.debrisCursor + stepIdx) % debrisCount;
      const chunk = state.debris[idx];
      if (chunk === undefined || chunk.fadeAlpha >= 0.94) continue;
      const cx = chunk.x_M - chunk.vx_MS * lagS;
      const cy = chunk.y_M - chunk.vy_MS * lagS;
      if (camBounds !== undefined && !isPointVisible(camBounds, cx, cy)) continue;
      fxSystem.emitDebrisBubble(cx, cy);
      emitted += 1;
    }
    this.debrisCursor = (this.debrisCursor + 1) % debrisCount;
  }
}
