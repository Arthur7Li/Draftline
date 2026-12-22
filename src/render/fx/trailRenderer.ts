import { Container, Graphics } from 'pixi.js';
import type { ProjectileStyle } from '../../schemas/block';
import type { GraphicsQuality } from '../../schemas/graphicsSettings';
import type { ReadonlyWorldState } from '../../sim/worldTypes';
import { isCircleVisible, type CameraBounds } from '../cameraBounds';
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
 * and submerged/surfaced torpedo bubble tracks (waterLayer, below ships) using
 * contiguous butt-capped polylines, fast quad bubbles, trail caps, and frustum culling.
 */
export class TrailRenderer {
  readonly waterLayer = new Container();
  readonly airLayer = new Container();
  private readonly waterGraphics = new Graphics();
  private readonly airGraphics = new Graphics();
  private readonly trails = new Map<number, ProjectileTrailEntry>();
  private readonly visibleTrails: ProjectileTrailEntry[] = [];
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
    this.visibleTrails.length = 0;
    this.waterGraphics.clear();
    this.airGraphics.clear();
  }

  private evictForCapacity(maxTrails: number): void {
    if (this.trails.size < maxTrails) return;
    let fallbackKey: number | undefined;
    for (const [id, entry] of this.trails.entries()) {
      if (!entry.alive) {
        this.trails.delete(id);
        return;
      }
      if (fallbackKey === undefined) fallbackKey = id;
    }
    if (fallbackKey !== undefined) this.trails.delete(fallbackKey);
  }

  render(state: ReadonlyWorldState, camBounds?: CameraBounds): void {
    this.waterGraphics.clear();
    this.airGraphics.clear();
    if (!this.airLayer.visible && !this.waterLayer.visible) return;

    const q = this.quality;
    const airMaxAgeS = q === 'low' ? 0.9 : q === 'medium' ? 1.25 : 1.7;
    const torpMaxAgeS = q === 'low' ? 1.6 : q === 'medium' ? 2.2 : 2.8;
    const airIntervalS = q === 'low' ? 0.1 : q === 'medium' ? 0.075 : 0.055;
    const torpIntervalS = q === 'low' ? 0.1 : q === 'medium' ? 0.075 : 0.06;
    const maxTrails = q === 'low' ? 60 : q === 'medium' ? 110 : 180;

    this.visibleTrails.length = 0;
    for (const entry of this.trails.values()) {
      entry.alive = false;
    }

    for (let i = 0; i < state.projectiles.length; i += 1) {
      const p = state.projectiles[i];
      if (p === undefined) continue;
      const isTorp = p.style === 'torpedo';
      if (!isTorp && !isAirSmokeStyle(p.style)) continue;
      const entry = this.trails.get(p.id);
      if (entry === undefined) continue;
      entry.alive = true;
      entry.buffer.record(
        p.x_M, p.y_M, state.simTimeS,
        isTorp ? (p.surfaced ? 1 : 0) : (p.sprinting ? 1 : 0),
        isTorp ? torpIntervalS : airIntervalS,
      );
    }

    for (const [id, entry] of this.trails.entries()) {
      const maxAge = entry.isTorpedo ? torpMaxAgeS : airMaxAgeS;
      if (!entry.alive && !entry.buffer.hasLiveSamples(state.simTimeS, maxAge)) {
        this.trails.delete(id);
      }
    }

    for (let i = 0; i < state.projectiles.length; i += 1) {
      const p = state.projectiles[i];
      if (p === undefined) continue;
      const isTorp = p.style === 'torpedo';
      if (!isTorp && !isAirSmokeStyle(p.style)) continue;
      if (this.trails.has(p.id)) continue;
      this.evictForCapacity(maxTrails);
      const entry: ProjectileTrailEntry = {
        buffer: new ProjectileTrailBuffer(),
        isTorpedo: isTorp,
        isSam: p.style === 'sam_interceptor',
        alive: true,
      };
      this.trails.set(p.id, entry);
      entry.buffer.record(
        p.x_M, p.y_M, state.simTimeS,
        isTorp ? (p.surfaced ? 1 : 0) : (p.sprinting ? 1 : 0),
        isTorp ? torpIntervalS : airIntervalS,
      );
    }

    for (const entry of this.trails.values()) {
      const count = entry.buffer.getCount();
      if (count === 0) continue;
      if (camBounds !== undefined) {
        const off0 = entry.buffer.getSlotOffset(0);
        const offL = entry.buffer.getSlotOffset(count - 1);
        const x0 = entry.buffer.data[off0] ?? 0; const y0 = entry.buffer.data[off0 + 1] ?? 0;
        const xL = entry.buffer.data[offL] ?? 0; const yL = entry.buffer.data[offL + 1] ?? 0;
        const r = Math.hypot(x0 - xL, y0 - yL) * 0.5 + 35;
        if (!isCircleVisible(camBounds, (x0 + xL) * 0.5, (y0 + yL) * 0.5, r)) continue;
      }
      this.visibleTrails.push(entry);
    }

    if (this.visibleTrails.length === 0) return;
    for (let bucket = 0; bucket < BUCKET_COUNT; bucket += 1) {
      const fade = BUCKET_FADES[bucket] ?? 0.2;
      this.drawAirPass(bucket, fade, state.simTimeS, airMaxAgeS, 'standard');
      this.drawAirPass(bucket, fade, state.simTimeS, airMaxAgeS, 'sam');
      this.drawAirPass(bucket, fade, state.simTimeS, airMaxAgeS, 'sprint');
      this.drawTorpPass(bucket, fade, state.simTimeS, torpMaxAgeS, false);
      this.drawTorpPass(bucket, fade, state.simTimeS, torpMaxAgeS, true);
    }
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
    for (let i = 0; i < this.visibleTrails.length; i += 1) {
      const entry = this.visibleTrails[i];
      if (entry === undefined || entry.isTorpedo) continue;
      if (mode === 'sam' && !entry.isSam) continue;
      if (mode !== 'sam' && entry.isSam) continue;
      const count = entry.buffer.getCount();
      if (count < 2) continue;
      const data = entry.buffer.data;
      const times = entry.buffer.times;
      let penDown = false;

      for (let k = 0; k < count - 1; k += 1) {
        const idxA = entry.buffer.getSlotIndex(k);
        const idxB = entry.buffer.getSlotIndex(k + 1);
        const offA = idxA * 4;
        const offB = idxB * 4;
        if (mode === 'sprint' && (data[offA + 3] ?? 0) < 0.5) { penDown = false; continue; }
        if (mode === 'standard' && (data[offA + 3] ?? 0) >= 0.5) { penDown = false; continue; }
        const ageA = Math.max(0, simTimeS - (times[idxA] ?? 0));
        const ageB = Math.max(0, simTimeS - (times[idxB] ?? 0));
        if (ageA < minAge || ageA >= maxAge || ageB >= maxAgeS) { penDown = false; continue; }

        computeWindDriftedPos(data[offB] ?? 0, data[offB + 1] ?? 0, ageB, AMBIENT_WIND_X_MS, AMBIENT_WIND_Y_MS, this.ptB);
        if (!penDown) {
          computeWindDriftedPos(data[offA] ?? 0, data[offA + 1] ?? 0, ageA, AMBIENT_WIND_X_MS, AMBIENT_WIND_Y_MS, this.ptA);
          g.moveTo(this.ptA.x_M, this.ptA.y_M);
          penDown = true;
        }
        g.lineTo(this.ptB.x_M, this.ptB.y_M);
        hasSegments = true;
      }
    }
    if (!hasSegments) return;
    const width = mode === 'sam' ? 0.24 + bucket * 0.16 : mode === 'sprint' ? 0.44 + bucket * 0.24 : 0.34 + bucket * 0.22;
    const color = mode === 'sam' ? 0xd1fae5 : mode === 'sprint' ? 0xfef3c7 : 0xcbd5e1;
    const alphaMult = mode === 'sam' ? 0.48 : mode === 'sprint' ? 0.52 : 0.42;
    g.stroke({ width, color, alpha: fade * alphaMult, cap: 'butt', join: 'bevel' });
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
    const r = surfacedPass ? 0.22 + bucket * 0.08 : 0.14 + bucket * 0.05;
    const d = r * 2;
    let hasQuads = false;

    for (let i = 0; i < this.visibleTrails.length; i += 1) {
      const entry = this.visibleTrails[i];
      if (entry === undefined || !entry.isTorpedo) continue;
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
        g.rect((data[off] ?? 0) - r, (data[off + 1] ?? 0) - r, d, d);
        hasQuads = true;
      }
    }
    if (hasQuads) {
      g.fill({
        color: surfacedPass ? 0xe0f2fe : 0x5eead4,
        alpha: fade * (surfacedPass ? 0.48 : 0.24),
      });
    }
  }

  destroy(): void {
    this.trails.clear();
    this.visibleTrails.length = 0;
    this.waterLayer.destroy({ children: true, context: true });
    this.airLayer.destroy({ children: true, context: true });
  }
}
