import { Container, Particle, ParticleContainer, type Texture } from 'pixi.js';
import type { FxAtlas } from './fxTextures';

export type FxSpriteKind = 'softDot' | 'streak' | 'smokePuff' | 'ring' | 'shard';

export interface ParticleSpawnParams {
  readonly kind: FxSpriteKind;
  readonly x_M: number;
  readonly y_M: number;
  readonly vx_MS: number;
  readonly vy_MS: number;
  readonly drag: number;
  readonly lifeS: number;
  readonly sizeStart_M: number;
  readonly sizeEnd_M: number;
  readonly alphaStart: number;
  readonly alphaEnd: number;
  readonly color: number;
  readonly rotationRad: number;
  readonly spinRadS: number;
  readonly windFactor: number;
}

const ATLAS_TILE_PX = 64;
export const AMBIENT_WIND_X_MS = 1.6;
export const AMBIENT_WIND_Y_MS = 0.6;

/** Deterministic render-only xorshift32 PRNG (never touches sim state). */
export class FxPrng {
  private state = 0x6d2b79f5;

  next(): number {
    let x = this.state | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.state = x >>> 0;
    return (this.state & 0xffffff) / 0x1000000;
  }

  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }

  reset(seed = 0x6d2b79f5): void {
    this.state = seed >>> 0 || 1;
  }
}

/**
 * Fixed-capacity, zero-allocation ParticleContainer pool for combat VFX.
 * Overwrites oldest ring slot when full and freezes cleanly when dtSim === 0.
 */
export class ParticlePool {
  private readonly parentLayer: Container;
  private readonly atlas: FxAtlas;
  private container: ParticleContainer;
  private particles: Particle[] = [];
  private capacity = 0;
  private cursor = 0;
  private activeCount = 0;
  private visible = true;

  private active = new Uint8Array(0);
  private x = new Float32Array(0);
  private y = new Float32Array(0);
  private vx = new Float32Array(0);
  private vy = new Float32Array(0);
  private drag = new Float32Array(0);
  private ageS = new Float32Array(0);
  private lifeS = new Float32Array(0);
  private sizeStart = new Float32Array(0);
  private sizeEnd = new Float32Array(0);
  private alphaStart = new Float32Array(0);
  private alphaEnd = new Float32Array(0);
  private rot = new Float32Array(0);
  private spin = new Float32Array(0);
  private windFactor = new Float32Array(0);

  constructor(parentLayer: Container, atlas: FxAtlas, initialCap: number) {
    this.parentLayer = parentLayer;
    this.atlas = atlas;
    this.container = this.createContainer();
    this.parentLayer.addChild(this.container);
    this.allocatePool(initialCap);
  }

  private createContainer(): ParticleContainer {
    return new ParticleContainer({
      texture: this.atlas.baseTexture,
      dynamicProperties: {
        position: true,
        rotation: true,
        vertex: true,
        uvs: true,
        color: true,
      },
    });
  }

  private allocatePool(cap: number): void {
    this.capacity = Math.max(64, cap);
    this.cursor = 0;
    this.activeCount = 0;
    this.container.visible = false;
    this.container.removeParticles();
    this.particles.length = 0;

    this.active = new Uint8Array(this.capacity);
    this.x = new Float32Array(this.capacity);
    this.y = new Float32Array(this.capacity);
    this.vx = new Float32Array(this.capacity);
    this.vy = new Float32Array(this.capacity);
    this.drag = new Float32Array(this.capacity);
    this.ageS = new Float32Array(this.capacity);
    this.lifeS = new Float32Array(this.capacity);
    this.sizeStart = new Float32Array(this.capacity);
    this.sizeEnd = new Float32Array(this.capacity);
    this.alphaStart = new Float32Array(this.capacity);
    this.alphaEnd = new Float32Array(this.capacity);
    this.rot = new Float32Array(this.capacity);
    this.spin = new Float32Array(this.capacity);
    this.windFactor = new Float32Array(this.capacity);

    for (let i = 0; i < this.capacity; i += 1) {
      const p = new Particle({
        texture: this.atlas.softDot,
        anchorX: 0.5,
        anchorY: 0.5,
        x: 0,
        y: 0,
        scaleX: 0,
        scaleY: 0,
        alpha: 0,
      });
      this.particles.push(p);
      this.container.addParticle(p);
    }
  }

  setCapacity(nextCap: number): void {
    const normalized = Math.max(64, nextCap);
    if (normalized === this.capacity) return;
    const vis = this.container.visible;
    this.parentLayer.removeChild(this.container);
    this.container.destroy();
    this.container = this.createContainer();
    this.container.visible = vis;
    this.parentLayer.addChild(this.container);
    this.allocatePool(normalized);
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    this.container.visible = visible && this.activeCount > 0;
  }

  clear(): void {
    this.active.fill(0);
    this.activeCount = 0;
    this.container.visible = false;
    for (let i = 0; i < this.particles.length; i += 1) {
      const p = this.particles[i];
      if (p !== undefined) {
        p.alpha = 0;
        p.scaleX = 0;
        p.scaleY = 0;
      }
    }
  }

  private resolveTexture(kind: FxSpriteKind): Texture {
    switch (kind) {
      case 'streak': return this.atlas.streak;
      case 'smokePuff': return this.atlas.smokePuff;
      case 'ring': return this.atlas.ring;
      case 'shard': return this.atlas.shard;
      case 'softDot':
      default: return this.atlas.softDot;
    }
  }

  spawn(params: ParticleSpawnParams): void {
    const idx = this.cursor;
    this.cursor = (this.cursor + 1) % this.capacity;
    const p = this.particles[idx];
    if (p === undefined) return;

    if (this.active[idx] === 0) this.activeCount += 1;
    this.active[idx] = 1;
    this.container.visible = this.visible;
    this.x[idx] = params.x_M;
    this.y[idx] = params.y_M;
    this.vx[idx] = params.vx_MS;
    this.vy[idx] = params.vy_MS;
    this.drag[idx] = params.drag;
    this.ageS[idx] = 0;
    this.lifeS[idx] = Math.max(0.02, params.lifeS);
    this.sizeStart[idx] = params.sizeStart_M;
    this.sizeEnd[idx] = params.sizeEnd_M;
    this.alphaStart[idx] = params.alphaStart;
    this.alphaEnd[idx] = params.alphaEnd;
    this.rot[idx] = params.rotationRad;
    this.spin[idx] = params.spinRadS;
    this.windFactor[idx] = params.windFactor;

    p.texture = this.resolveTexture(params.kind);
    p.tint = params.color;
    p.x = params.x_M;
    p.y = params.y_M;
    p.rotation = params.rotationRad;
    const s = params.sizeStart_M / ATLAS_TILE_PX;
    p.scaleX = s;
    p.scaleY = s;
    p.alpha = params.alphaStart;
  }

  step(dtSim: number): void {
    if (dtSim <= 0 || this.activeCount === 0) return;
    const windDx = AMBIENT_WIND_X_MS * dtSim;
    const windDy = AMBIENT_WIND_Y_MS * dtSim;

    for (let i = 0; i < this.capacity; i += 1) {
      if (this.active[i] === 0) continue;
      const nextAge = (this.ageS[i] ?? 0) + dtSim;
      const life = this.lifeS[i] ?? 0.1;
      const p = this.particles[i];
      if (p === undefined) continue;

      if (nextAge >= life) {
        this.active[i] = 0;
        this.activeCount = Math.max(0, this.activeCount - 1);
        p.alpha = 0;
        p.scaleX = 0;
        p.scaleY = 0;
        continue;
      }

      this.ageS[i] = nextAge;
      const damp = Math.max(0, 1 - (this.drag[i] ?? 0) * dtSim);
      const nvx = (this.vx[i] ?? 0) * damp;
      const nvy = (this.vy[i] ?? 0) * damp;
      this.vx[i] = nvx;
      this.vy[i] = nvy;

      const wf = this.windFactor[i] ?? 0;
      const nx = (this.x[i] ?? 0) + nvx * dtSim + windDx * wf;
      const ny = (this.y[i] ?? 0) + nvy * dtSim + windDy * wf;
      const nr = (this.rot[i] ?? 0) + (this.spin[i] ?? 0) * dtSim;
      this.x[i] = nx;
      this.y[i] = ny;
      this.rot[i] = nr;

      const t = nextAge / life;
      const s0 = this.sizeStart[i] ?? 1;
      const s1 = this.sizeEnd[i] ?? 1;
      const a0 = this.alphaStart[i] ?? 1;
      const a1 = this.alphaEnd[i] ?? 0;
      const scale = (s0 + (s1 - s0) * t) / ATLAS_TILE_PX;

      p.x = nx;
      p.y = ny;
      p.rotation = nr;
      p.scaleX = scale;
      p.scaleY = scale;
      p.alpha = a0 + (a1 - a0) * t;
    }
    this.container.visible = this.visible && this.activeCount > 0;
  }

  destroy(): void {
    this.clear();
    this.parentLayer.removeChild(this.container);
    this.container.destroy();
    this.particles.length = 0;
  }
}
