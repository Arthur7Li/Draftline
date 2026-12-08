import { Container, Graphics } from 'pixi.js';
import type { GraphicsQuality } from '../schemas/graphicsSettings';
import type { EnvironmentFrameState } from './environment';

const RAIN_COUNT: Readonly<Record<GraphicsQuality, number>> = {
  low: 28,
  medium: 56,
  high: 90,
};

/**
 * Screen-space atmospheric veil, deterministic storm rain streaks, and subtle
 * sheet-lightning flashes synchronized strictly to simulation time.
 */
export class WeatherOverlay {
  private readonly parentLayer: Container;
  private readonly graphics = new Graphics();

  constructor(screenOverlayLayer: Container) {
    this.parentLayer = screenOverlayLayer;
    this.parentLayer.addChildAt(this.graphics, 0);
  }

  setVisible(visible: boolean): void {
    this.graphics.visible = visible;
    if (!visible) this.graphics.clear();
  }

  render(
    env: EnvironmentFrameState,
    widthPx: number,
    heightPx: number,
    simTimeS: number,
    quality: GraphicsQuality,
  ): void {
    const g = this.graphics;
    g.clear();
    if (!g.visible || widthPx <= 1 || heightPx <= 1) return;

    if (env.veilAlpha > 0.002) {
      g.rect(0, 0, widthPx, heightPx);
      g.fill({ color: env.veilColor, alpha: env.veilAlpha });
    }

    if (env.rainIntensity > 0.02) {
      const count = Math.round(RAIN_COUNT[quality] * Math.min(1, env.rainIntensity));
      const padW = widthPx + 120;
      const padH = heightPx + 80;
      const speedX = 240;
      const speedY = 760;
      const streakDx = -11;
      const streakDy = -34;
      g.beginPath();
      for (let i = 0; i < count; i += 1) {
        const s0 = ((Math.imul(i + 1, 73856093) >>> 0) % 10000) / 10000;
        const s1 = ((Math.imul(i + 7, 19349663) >>> 0) % 10000) / 10000;
        const spdMult = 0.85 + ((i & 3) * 0.1);
        const x = (((s0 * padW - simTimeS * speedX * spdMult) % padW) + padW) % padW - 60;
        const y = (((s1 * padH + simTimeS * speedY * spdMult) % padH) + padH) % padH - 40;
        g.moveTo(x, y);
        g.lineTo(x + streakDx, y + streakDy);
      }
      g.stroke({
        width: 1.0,
        color: 0xcbd5e1,
        alpha: Math.min(0.24, 0.2 * env.rainIntensity),
      });
    }

    if (env.lightningFlash > 0.002) {
      g.rect(0, 0, widthPx, heightPx);
      g.fill({ color: 0xe0f2fe, alpha: env.lightningFlash });
    }
  }

  destroy(): void {
    this.parentLayer.removeChild(this.graphics);
    this.graphics.destroy();
  }
}
