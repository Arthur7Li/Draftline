import { Container } from 'pixi.js';
import type { GraphicsQuality } from '../../schemas/graphicsSettings';
import type { VisualEvent } from '../../sim/visualEvents';
import { QUALITY_PROFILES } from '../qualityProfiles';
import { createFxAtlas, type FxAtlas } from './fxTextures';
import { FxPrng, ParticlePool, type FxSpriteKind } from './particlePool';

interface MutableParticleSpawnParams {
  kind: FxSpriteKind;
  x_M: number;
  y_M: number;
  vx_MS: number;
  vy_MS: number;
  drag: number;
  lifeS: number;
  sizeStart_M: number;
  sizeEnd_M: number;
  alphaStart: number;
  alphaEnd: number;
  color: number;
  rotationRad: number;
  spinRadS: number;
  windFactor: number;
}

/**
 * Maps headless VisualEventRing combat events into single-atlas ParticleContainer VFX
 * synchronized to simulation time (freezes cleanly on Pause).
 */
export class FxSystem {
  readonly layer = new Container();
  private readonly atlas: FxAtlas;
  private readonly pool: ParticlePool;
  private readonly prng = new FxPrng();
  private readonly spawnBuf: MutableParticleSpawnParams = {
    kind: 'softDot',
    x_M: 0,
    y_M: 0,
    vx_MS: 0,
    vy_MS: 0,
    drag: 0,
    lifeS: 0.1,
    sizeStart_M: 1,
    sizeEnd_M: 1,
    alphaStart: 1,
    alphaEnd: 0,
    color: 0xffffff,
    rotationRad: 0,
    spinRadS: 0,
    windFactor: 0,
  };
  private lastSimTimeS = -1;

  constructor(worldLayer: Container, initialQuality: GraphicsQuality = 'high') {
    worldLayer.addChild(this.layer);
    this.atlas = createFxAtlas();
    this.pool = new ParticlePool(this.layer, this.atlas, QUALITY_PROFILES[initialQuality].particleCap);
  }

  setQuality(quality: GraphicsQuality): void {
    this.pool.setCapacity(QUALITY_PROFILES[quality].particleCap);
  }

  setVisible(visible: boolean): void {
    this.layer.visible = visible;
    this.pool.setVisible(visible);
  }

  resetCaches(): void {
    this.lastSimTimeS = -1;
    this.pool.clear();
    this.prng.reset();
  }

  step(simTimeS: number): void {
    if (this.lastSimTimeS < 0 || simTimeS < this.lastSimTimeS) {
      if (simTimeS < this.lastSimTimeS) this.pool.clear();
      this.lastSimTimeS = simTimeS;
      return;
    }
    const dtSim = Math.min(0.1, simTimeS - this.lastSimTimeS);
    this.lastSimTimeS = simTimeS;
    this.pool.step(dtSim);
  }

  private emit(
    kind: FxSpriteKind,
    x_M: number,
    y_M: number,
    vx_MS: number,
    vy_MS: number,
    drag: number,
    lifeS: number,
    sizeStart_M: number,
    sizeEnd_M: number,
    alphaStart: number,
    alphaEnd: number,
    color: number,
    rotationRad: number,
    spinRadS: number,
    windFactor: number,
  ): void {
    const b = this.spawnBuf;
    b.kind = kind;
    b.x_M = x_M;
    b.y_M = y_M;
    b.vx_MS = vx_MS;
    b.vy_MS = vy_MS;
    b.drag = drag;
    b.lifeS = lifeS;
    b.sizeStart_M = sizeStart_M;
    b.sizeEnd_M = sizeEnd_M;
    b.alphaStart = alphaStart;
    b.alphaEnd = alphaEnd;
    b.color = color;
    b.rotationRad = rotationRad;
    b.spinRadS = spinRadS;
    b.windFactor = windFactor;
    this.pool.spawn(b);
  }

  emitEvent(ev: VisualEvent): void {
    const s = Math.max(0.5, ev.scale);
    const cos = Math.cos(ev.angleRad);
    const sin = Math.sin(ev.angleRad);

    switch (ev.kind) {
      case 'muzzle': {
        this.emit('streak', ev.x_M + cos * 0.5, ev.y_M + sin * 0.5, cos * 8, sin * 8, 8, 0.08, 1.4 * s, 2.1 * s, 0.95, 0, 0xfef08a, ev.angleRad, 0, 0);
        this.emit('softDot', ev.x_M, ev.y_M, 0, 0, 0, 0.07, 1.1 * s, 0.4 * s, 0.9, 0, ev.color, 0, 0, 0);
        const puffs = s > 1.2 ? 2 : 1;
        for (let i = 0; i < puffs; i += 1) {
          const spd = this.prng.range(3, 8) * s;
          const a = ev.angleRad + this.prng.range(-0.45, 0.45);
          this.emit('smokePuff', ev.x_M, ev.y_M, Math.cos(a) * spd, Math.sin(a) * spd, 2.8, this.prng.range(0.55, 0.95), 0.9 * s, 2.6 * s, 0.36, 0, 0xcbd5e1, this.prng.range(0, 6.28), this.prng.range(-1, 1), 1.0);
        }
        return;
      }
      case 'launch': {
        this.emit('softDot', ev.x_M, ev.y_M, 0, 0, 0, 0.14, 1.4 * s, 0.5, 0.95, 0, 0xfdba74, 0, 0, 0);
        for (let i = 0; i < 3; i += 1) {
          const a = ev.angleRad + Math.PI + this.prng.range(-0.7, 0.7);
          const spd = this.prng.range(2.5, 7.5);
          this.emit('smokePuff', ev.x_M, ev.y_M, Math.cos(a) * spd, Math.sin(a) * spd, 2.4, this.prng.range(0.7, 1.25), 1.1 * s, 3.2 * s, 0.46, 0, 0xe2e8f0, this.prng.range(0, 6.28), this.prng.range(-1.2, 1.2), 1.0);
        }
        return;
      }
      case 'hull_hit': {
        this.emit('softDot', ev.x_M, ev.y_M, 0, 0, 0, 0.1, 1.2 * s, 0.3, 0.95, 0, ev.armored ? 0xfef08a : 0xffffff, 0, 0, 0);
        const count = ev.armored ? 3 : 5;
        const baseA = ev.armored ? ev.angleRad + Math.PI * 0.65 : ev.angleRad + Math.PI;
        for (let i = 0; i < count; i += 1) {
          const a = baseA + this.prng.range(-0.9, 0.9);
          const spd = this.prng.range(10, 24) * (ev.armored ? 1.3 : 1.0);
          this.emit('streak', ev.x_M, ev.y_M, Math.cos(a) * spd, Math.sin(a) * spd, 4.5, this.prng.range(0.14, 0.28), 1.1 * s, 0.4, 0.95, 0, ev.armored ? 0xfef08a : ev.color, a, 0, 0);
        }
        return;
      }
      case 'water_splash': {
        this.emit('ring', ev.x_M, ev.y_M, 0, 0, 0, 0.45, 0.6 * s, 2.6 * s, 0.55, 0, 0xe0f2fe, 0, 0, 0);
        for (let i = 0; i < 4; i += 1) {
          const a = this.prng.range(0, 6.283);
          const spd = this.prng.range(2.5, 7.0) * s;
          this.emit('softDot', ev.x_M, ev.y_M, Math.cos(a) * spd, Math.sin(a) * spd, 4.0, this.prng.range(0.24, 0.38), 0.55 * s, 0.15, 0.72, 0, 0xf0f9ff, 0, 0, 0.2);
        }
        return;
      }
      case 'terrain_hit': {
        for (let i = 0; i < 3; i += 1) {
          const a = ev.angleRad + Math.PI + this.prng.range(-0.9, 0.9);
          const spd = this.prng.range(2, 6);
          this.emit('smokePuff', ev.x_M, ev.y_M, Math.cos(a) * spd, Math.sin(a) * spd, 2.5, 0.6, 1.0, 2.5, 0.45, 0, 0x64748b, this.prng.range(0, 6.28), 0.8, 0.8);
          this.emit('shard', ev.x_M, ev.y_M, Math.cos(a) * spd * 2.2, Math.sin(a) * spd * 2.2, 4.2, 0.35, 0.55, 0.2, 0.9, 0, 0x475569, this.prng.range(0, 6.28), this.prng.range(-6, 6), 0);
        }
        return;
      }
      case 'explosion': {
        const r = Math.max(1.2, ev.scale);
        this.emit('softDot', ev.x_M, ev.y_M, 0, 0, 0, 0.22, r * 1.15, r * 0.35, 0.95, 0, 0xfdba74, 0, 0, 0);
        this.emit('ring', ev.x_M, ev.y_M, 0, 0, 0, 0.38, r * 0.45, r * 2.15, 0.85, 0, ev.color, 0, 0, 0);
        for (let i = 0; i < 5; i += 1) {
          const a = this.prng.range(0, 6.283);
          const spd = this.prng.range(1.8, 5.5) * Math.min(2, r * 0.45);
          this.emit('smokePuff', ev.x_M, ev.y_M, Math.cos(a) * spd, Math.sin(a) * spd, 1.8, this.prng.range(0.95, 1.65), r * 0.65, r * 1.75, 0.55, 0, 0x334155, this.prng.range(0, 6.28), this.prng.range(-1.2, 1.2), 1.0);
        }
        return;
      }
      case 'intercept': {
        if (Math.abs(ev.scale - 0.85) < 1e-3) {
          this.emit('softDot', ev.x_M, ev.y_M, 0, 0, 0, 0.2, 1.5, 0.5, 0.9, 0, ev.color, 0, 0, 0);
          for (let i = 0; i < 5; i += 1) {
            const a = this.prng.range(0, 6.283);
            this.emit('streak', ev.x_M, ev.y_M, Math.cos(a) * 14, Math.sin(a) * 14, 3.8, 0.32, 1.0, 0.3, 0.95, 0, ev.color, a, 0, 0.2);
          }
          for (let i = 0; i < 2; i += 1) {
            const a = this.prng.range(0, 6.283);
            this.emit('smokePuff', ev.x_M, ev.y_M, Math.cos(a) * 3, Math.sin(a) * 3, 1.6, 0.85, 1.2, 3.4, 0.36, 0, 0xe2e8f0, this.prng.range(0, 6.28), 0.7, 0.8);
          }
          return;
        }
        const isKill = Math.abs(ev.scale - 1.0) < 1e-3;
        this.emit('softDot', ev.x_M, ev.y_M, 0, 0, 0, isKill ? 0.2 : 0.14, (isKill ? 1.8 : 1.2) * s, 0.3, 0.95, 0, 0xfef08a, 0, 0, 0);
        this.emit('ring', ev.x_M, ev.y_M, 0, 0, 0, isKill ? 0.32 : 0.24, 0.5 * s, (isKill ? 2.8 : 1.9) * s, 0.85, 0, isKill ? 0x34d399 : ev.color, 0, 0, 0);
        const sparks = isKill ? 5 : 3;
        for (let i = 0; i < sparks; i += 1) {
          const a = this.prng.range(0, 6.283);
          this.emit('streak', ev.x_M, ev.y_M, Math.cos(a) * (isKill ? 16 : 12), Math.sin(a) * (isKill ? 16 : 12), 4.5, isKill ? 0.28 : 0.2, 0.95, 0.3, 0.9, 0, 0xfef08a, a, 0, 0);
        }
        if (isKill) this.emit('smokePuff', ev.x_M, ev.y_M, 0, 0, 1.8, 0.75, 1.2, 3.0, 0.5, 0, 0x334155, this.prng.range(0, 6.28), 0.9, 0.9);
        return;
      }
      case 'block_destroyed': {
        for (let i = 0; i < 4; i += 1) {
          const a = this.prng.range(0, 6.283);
          const spd = this.prng.range(4.5, 13.5);
          this.emit('shard', ev.x_M, ev.y_M, Math.cos(a) * spd, Math.sin(a) * spd, 3.2, this.prng.range(0.35, 0.55), 0.65 * s, 0.25, 0.92, 0, ev.color, this.prng.range(0, 6.28), this.prng.range(-8, 8), 0);
        }
        for (let i = 0; i < 2; i += 1) {
          const a = this.prng.range(0, 6.283);
          const spd = this.prng.range(3, 9);
          this.emit('shard', ev.x_M, ev.y_M, Math.cos(a) * spd, Math.sin(a) * spd, 3.4, 0.48, 0.55 * s, 0.2, 0.85, 0, 0x334155, this.prng.range(0, 6.28), this.prng.range(-7, 7), 0);
        }
        this.emit('softDot', ev.x_M, ev.y_M, 0, 0, 0, 0.15, 1.3 * s, 0.35, 0.9, 0, 0xfb923c, 0, 0, 0);
        this.emit('smokePuff', ev.x_M, ev.y_M, 0, 0, 1.2, 1.1, 1.1 * s, 2.9 * s, 0.52, 0, 0x1e293b, this.prng.range(0, 6.28), 0.7, 1.0);
        return;
      }
      case 'ship_sunk': {
        const blastR = Math.max(3.5, s * 2.4);
        this.emit('softDot', ev.x_M, ev.y_M, 0, 0, 0, 0.36, blastR * 0.9, blastR * 0.25, 0.95, 0, 0xfdba74, 0, 0, 0);
        this.emit('ring', ev.x_M, ev.y_M, 0, 0, 0, 0.55, blastR * 0.3, blastR, 0.9, 0, 0xf97316, 0, 0, 0);
        this.emit('ring', ev.x_M, ev.y_M, 0, 0, 0, 0.9, blastR * 0.35, blastR * 1.25, 0.52, 0, 0xe0f2fe, 0, 0, 0);
        for (let i = 0; i < 8; i += 1) {
          const a = this.prng.range(0, 6.283);
          const spd = this.prng.range(5, 16);
          this.emit('shard', ev.x_M, ev.y_M, Math.cos(a) * spd, Math.sin(a) * spd, 2.8, this.prng.range(0.5, 0.85), 0.75 * Math.min(2.2, s * 0.6), 0.25, 0.95, 0, i % 2 === 0 ? ev.color : 0x334155, this.prng.range(0, 6.28), this.prng.range(-9, 9), 0);
        }
        for (let i = 0; i < 6; i += 1) {
          const a = this.prng.range(0, 6.283);
          const spd = this.prng.range(10, 22);
          this.emit('streak', ev.x_M, ev.y_M, Math.cos(a) * spd, Math.sin(a) * spd, 4.0, this.prng.range(0.2, 0.36), 1.3 * Math.min(2, s * 0.5), 0.4, 0.95, 0, 0xfef08a, a, 0, 0);
        }
        for (let i = 0; i < 6; i += 1) {
          const a = this.prng.range(0, 6.283);
          const spd = this.prng.range(1.4, 5.2);
          this.emit('smokePuff', ev.x_M, ev.y_M, Math.cos(a) * spd, Math.sin(a) * spd, 1.5, this.prng.range(1.4, 2.3), 1.5 * Math.min(2.4, s * 0.55), 3.8 * Math.min(2.4, s * 0.55), 0.56, 0, 0x1e293b, this.prng.range(0, 6.28), this.prng.range(-1, 1), 1.0);
        }
        for (let i = 0; i < 10; i += 1) {
          const a = this.prng.range(0, 6.283);
          const dist = this.prng.range(0.5, blastR * 0.45);
          const spd = this.prng.range(1.0, 3.8);
          this.emit('softDot', ev.x_M + Math.cos(a) * dist, ev.y_M + Math.sin(a) * dist, Math.cos(a) * spd, Math.sin(a) * spd, 2.2, this.prng.range(1.2, 2.2), this.prng.range(0.45, 0.85), 0.15, 0.58, 0, i % 2 === 0 ? 0xbae6fd : 0xe0f2fe, 0, 0, 0.25);
        }
        return;
      }
    }
  }

  /** Emits a rate-limited damage smoke/fire plume at a burning ship block world position. */
  emitDamagePlume(x_M: number, y_M: number, severeFire: boolean): void {
    const ox = x_M + this.prng.range(-0.45, 0.45);
    const oy = y_M + this.prng.range(-0.45, 0.45);
    this.emit(
      'smokePuff', ox, oy,
      this.prng.range(-0.5, 0.5), this.prng.range(-0.5, 0.5),
      1.2, this.prng.range(0.85, 1.45),
      severeFire ? 1.15 : 0.85, severeFire ? 2.9 : 2.2,
      severeFire ? 0.44 : 0.3, 0,
      severeFire ? 0x1e293b : 0x475569,
      this.prng.range(0, 6.28), this.prng.range(-0.9, 0.9), 1.0,
    );
    if (severeFire) {
      this.emit(
        'softDot', ox, oy,
        this.prng.range(-1.2, 1.2), this.prng.range(-1.2, 1.2),
        2.0, this.prng.range(0.18, 0.34),
        0.95, 0.25, 0.85, 0,
        this.prng.range(0, 1) > 0.4 ? 0xfb923c : 0xfef08a,
        0, 0, 0.4,
      );
    }
  }

  /** Emits subtle surfacing bubbles around sinking hull wreckage. */
  emitDebrisBubble(x_M: number, y_M: number): void {
    this.emit(
      'softDot',
      x_M + this.prng.range(-1.4, 1.4), y_M + this.prng.range(-1.4, 1.4),
      this.prng.range(-0.8, 0.8), this.prng.range(-0.8, 0.8),
      2.2, this.prng.range(0.65, 1.15),
      this.prng.range(0.32, 0.58), 0.12,
      0.42, 0, 0xbae6fd, 0, 0, 0.15,
    );
  }

  destroy(): void {
    this.pool.destroy();
    this.atlas.destroy();
    this.layer.destroy();
  }
}
