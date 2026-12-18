import { Container, Graphics } from 'pixi.js';
import type { ProjectileStyle } from '../../schemas/block';
import type { GraphicsQuality } from '../../schemas/graphicsSettings';
import type { ReadonlyWorldState } from '../../sim/worldTypes';
import { AMBIENT_WIND_X_MS, AMBIENT_WIND_Y_MS } from './particlePool';
import { computeWindDriftedPos, ProjectileTrailBuffer, type TrailPointOut } from './trailBuffer';

interface ProjectileTrailEntry {
  readonly buffer: ProjectileTrailBuffer;
  readonly isTorpedo: boolean;
  readonly isSam: boolean;
  alive: boolean;
}

type AirPassMode = 'standard' | 'sam' | 'sprint';

const BUCKET_COUNT = 3;
const BUCKET_FADES: readonly number[] = [0.85, 0.48, 0.18];

function isAirSmokeStyle(style: ProjectileStyle): boolean {
  return (
    style === 'missile' ||
    style === 'rocket' ||
    style === 'hypersonic' ||
    style === 'sam_interceptor'
  );
}

/**
 * Renders persistent wind-drifted missile smoke ribbons (airLayer, above ships)
 * and submerged/surfaced torpedo bubble tracks (waterLayer, below ships).
 */
export class TrailRenderer {
  readonly waterLayer = new Container();
  readonly airLayer = new Container();
  private readonly waterGraphics = new Graphics();
  private readonly airGraphics = new Graphics();
  private readonly trails = new Map<number, ProjectileTrailEntry>();
  private readonly ptA: TrailPointOut = { x_M: 0, y_M: 0 };
  private readonly ptB: TrailPointOut = { x_M: 0, y_M: 0 };
  private quality: GraphicsQuality = 'high';

  constructor() {
    this.waterLayer.addChild(this.waterGraphics);
    this.airLayer.addChild(this.airGraphics);
  }

  setQuality(quality: GraphicsQuality): void {
    this.quality = quality;
  }

  setVisible(visible: boolean): void {
    this.waterLayer.visible = visible;
    this.airLayer.visible = visible;
  }

  resetCaches(): void {
    this.trails.clear();
    this.waterGraphics.clear();
    this.airGraphics.clear();
  }

  render(state: ReadonlyWorldState): void {
    this.waterGraphics.clear();
    this.airGraphics.clear();
    if (!this.airLayer.visible && !this.waterLayer.visible) return;

    const airMaxAgeS = this.quality === 'low' ? 1.2 : this.quality === 'medium' ? 1.6 : 2.2;
    const torpMaxAgeS = this.quality === 'low' ? 2.2 : this.quality === 'medium' ? 2.8 : 3.5;

    for (const entry of this.trails.values()) {
      entry.alive = false;
    }

    for (let i = 0; i < state.projectiles.length; i += 1) {
      const p = state.projectiles[i];
      if (p === undefined) continue;
      const isTorp = p.style === 'torpedo';
      if (!isTorp && !isAirSmokeStyle(p.style)) continue;

      let entry = this.trails.get(p.id);
      if (entry === undefined) {
        entry = {
          buffer: new ProjectileTrailBuffer(),
          isTorpedo: isTorp,
          isSam: p.style === 'sam_interceptor',
          alive: true,
        };
        this.trails.set(p.id, entry);
      }
      entry.alive = true;
      entry.buffer.record(
        p.x_M,
        p.y_M,
        state.simTimeS,
        isTorp ? (p.surfaced ? 1 : 0) : (p.sprinting ? 1 : 0),
        isTorp ? 0.05 : 0.035,
      );
    }

    // Draw torpedo bubbles in waterLayer & missile smoke ribbons in airLayer
    for (let bucket = 0; bucket < BUCKET_COUNT; bucket += 1) {
      const fade = BUCKET_FADES[bucket] ?? 0.2;
      this.drawAirBucket(bucket, fade, state.simTimeS, airMaxAgeS);
      this.drawTorpBucket(bucket, fade, state.simTimeS, torpMaxAgeS);
    }

    for (const [id, entry] of this.trails.entries()) {
      const maxAge = entry.isTorpedo ? torpMaxAgeS : airMaxAgeS;
      if (!entry.alive && !entry.buffer.hasLiveSamples(state.simTimeS, maxAge)) {
        this.trails.delete(id);
      }
    }
  }

  private drawAirBucket(bucket: number, fade: number, simTimeS: number, maxAgeS: number): void {
    this.drawAirPass(bucket, fade, simTimeS, maxAgeS, 'standard');
    this.drawAirPass(bucket, fade, simTimeS, maxAgeS, 'sam');
    this.drawAirPass(bucket, fade, simTimeS, maxAgeS, 'sprint');
  }

  private drawAirPass(
    bucket: number,
    fade: number,
    simTimeS: number,
    maxAgeS: number,
    mode: AirPassMode,
  ): void {
    const g = this.airGraphics;
    const minAge = (bucket / BUCKET_COUNT) * maxAgeS;
    const maxAge = ((bucket + 1) / BUCKET_COUNT) * maxAgeS;
    let hasSegments = false;

    g.beginPath();
    for (const entry of this.trails.values()) {
      if (entry.isTorpedo) continue;
      if (mode === 'sam' && !entry.isSam) continue;
      if (mode !== 'sam' && entry.isSam) continue;
      const count = entry.buffer.getCount();
      if (count < 2) continue;
      const data = entry.buffer.data;
      const times = entry.buffer.times;

      for (let k = 0; k < count - 1; k += 1) {
        const idxA = entry.buffer.getSlotIndex(k);
        const idxB = entry.buffer.getSlotIndex(k + 1);
        const offA = idxA * 4;
        const offB = idxB * 4;
        if (mode === 'sprint' && (data[offA + 3] ?? 0) < 0.5) continue;
        if (mode === 'standard' && (data[offA + 3] ?? 0) >= 0.5) continue;
        const ageA = Math.max(0, simTimeS - (times[idxA] ?? 0));
        const ageB = Math.max(0, simTimeS - (times[idxB] ?? 0));
        if (ageA < minAge || ageA >= maxAge || ageB >= maxAgeS) continue;

        computeWindDriftedPos(data[offA] ?? 0, data[offA + 1] ?? 0, ageA, AMBIENT_WIND_X_MS, AMBIENT_WIND_Y_MS, this.ptA);
        computeWindDriftedPos(data[offB] ?? 0, data[offB + 1] ?? 0, ageB, AMBIENT_WIND_X_MS, AMBIENT_WIND_Y_MS, this.ptB);
        g.moveTo(this.ptA.x_M, this.ptA.y_M);
        g.lineTo(this.ptB.x_M, this.ptB.y_M);
        hasSegments = true;
      }
    }
    if (!hasSegments) return;
    const width = mode === 'sam' ? 0.24 + bucket * 0.16 : mode === 'sprint' ? 0.44 + bucket * 0.24 : 0.34 + bucket * 0.22;
    const color = mode === 'sam' ? 0xd1fae5 : mode === 'sprint' ? 0xfef3c7 : 0xcbd5e1;
    const alphaMult = mode === 'sam' ? 0.48 : mode === 'sprint' ? 0.52 : 0.42;
    g.stroke({ width, color, alpha: fade * alphaMult, cap: 'round' });
  }

  private drawTorpBucket(bucket: number, fade: number, simTimeS: number, maxAgeS: number): void {
    this.drawTorpPass(bucket, fade, simTimeS, maxAgeS, false);
    this.drawTorpPass(bucket, fade, simTimeS, maxAgeS, true);
  }

  private drawTorpPass(
    bucket: number,
    fade: number,
    simTimeS: number,
    maxAgeS: number,
    surfacedPass: boolean,
  ): void {
    const g = this.waterGraphics;
    const minAge = (bucket / BUCKET_COUNT) * maxAgeS;
    const maxAge = ((bucket + 1) / BUCKET_COUNT) * maxAgeS;
    let hasCircles = false;

    for (const entry of this.trails.values()) {
      if (!entry.isTorpedo) continue;
      const count = entry.buffer.getCount();
      const data = entry.buffer.data;
      const times = entry.buffer.times;
      for (let k = 0; k < count; k += 1) {
        const idx = entry.buffer.getSlotIndex(k);
        const off = idx * 4;
        const age = Math.max(0, simTimeS - (times[idx] ?? 0));
        if (age < minAge || age >= maxAge) continue;
        const surfaced = (data[off + 3] ?? 0) > 0.5;
        if (surfaced !== surfacedPass) continue;
        const x = data[off] ?? 0;
        const y = data[off + 1] ?? 0;
        g.circle(x, y, surfaced ? 0.22 + bucket * 0.08 : 0.14 + bucket * 0.05);
        hasCircles = true;
      }
    }
    if (hasCircles) {
      g.fill({
        color: surfacedPass ? 0xe0f2fe : 0x5eead4,
        alpha: fade * (surfacedPass ? 0.48 : 0.24),
      });
    }
  }

  destroy(): void {
    this.trails.clear();
    this.waterLayer.destroy({ children: true, context: true });
    this.airLayer.destroy({ children: true, context: true });
  }
}
