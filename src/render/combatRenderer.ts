import { Container, Graphics } from 'pixi.js';
import type { AiState, ReadonlyShipView } from '../sim/shipTypes';
import type { ReadonlyWorldState } from '../sim/worldTypes';

const AI_STATE_COLORS: Readonly<Record<AiState, number>> = {
  manual: 0x38bdf8,
  approach: 0x38bdf8,
  orbit: 0x10b981,
  kite: 0xf59e0b,
  regroup: 0xc084fc,
};

/**
 * Procedural PixiJS v8 vector renderer for tracer streaks, HE shockwaves,
 * aim reticle, and F1 AI state rings / target lines.
 */
export class CombatRenderer {
  private readonly rootLayer: Container;
  private readonly graphics = new Graphics();
  private readonly shipById = new Map<number, ReadonlyShipView>();
  private debugEnabled = true;

  constructor(worldLayer: Container) {
    this.rootLayer = new Container();
    this.rootLayer.addChild(this.graphics);
    worldLayer.addChild(this.rootLayer);
  }

  setDebugEnabled(enabled: boolean): void {
    this.debugEnabled = enabled;
  }

  setVisible(visible: boolean): void {
    this.rootLayer.visible = visible;
  }

  render(state: ReadonlyWorldState): void {
    const g = this.graphics;
    g.clear();

    if (this.debugEnabled) {
      this.drawAiDebug(g, state);
    }

    for (let i = 0; i < state.projectiles.length; i += 1) {
      const p = state.projectiles[i];
      if (p === undefined) continue;
      const speed = Math.hypot(p.vx_MS, p.vy_MS);
      if (speed < 1e-3) continue;
      const ux = p.vx_MS / speed;
      const uy = p.vy_MS / speed;
      const isHeavy = p.splashRadius_M > 0;
      const streakLen = Math.min(3.4, Math.max(0.95, speed * 0.032));

      g.moveTo(p.x_M - ux * streakLen, p.y_M - uy * streakLen);
      g.lineTo(p.x_M, p.y_M);
      g.stroke({ width: isHeavy ? 0.34 : 0.18, color: p.color, alpha: 0.9 });

      g.moveTo(p.x_M - ux * (streakLen * 0.45), p.y_M - uy * (streakLen * 0.45));
      g.lineTo(p.x_M, p.y_M);
      g.stroke({ width: isHeavy ? 0.16 : 0.08, color: 0xffffff, alpha: 0.95 });
    }

    for (let i = 0; i < state.impactBursts.length; i += 1) {
      const b = state.impactBursts[i];
      if (b === undefined || b.durationS <= 0) continue;
      const progress = Math.min(1, b.ageS / b.durationS);
      const ringR = b.radius_M * (0.25 + 0.75 * progress);
      const alpha = Math.max(0, 1 - progress);

      if (progress < 0.45) {
        const flashAlpha = (1 - progress / 0.45) * 0.65;
        g.circle(b.x_M, b.y_M, ringR * 0.55);
        g.fill({ color: 0xffffff, alpha: flashAlpha });
      }

      g.circle(b.x_M, b.y_M, ringR);
      g.stroke({ width: 0.16, color: b.color, alpha: alpha * 0.9 });
    }
  }

  private drawAiDebug(g: Graphics, state: ReadonlyWorldState): void {
    this.shipById.clear();
    for (let i = 0; i < state.ships.length; i += 1) {
      const s = state.ships[i];
      if (s !== undefined) this.shipById.set(s.id, s);
    }

    for (let i = 0; i < state.ships.length; i += 1) {
      const s = state.ships[i];
      if (s === undefined || !s.aiControlled) continue;
      const ringColor = AI_STATE_COLORS[s.aiState];

      g.circle(s.x_M, s.y_M, 2.2);
      g.stroke({ width: 0.14, color: ringColor, alpha: 0.8 });

      if (s.aiTargetId !== null) {
        const target = this.shipById.get(s.aiTargetId);
        if (target !== undefined) {
          g.moveTo(s.x_M, s.y_M);
          g.lineTo(target.x_M, target.y_M);
          g.stroke({ width: 0.08, color: ringColor, alpha: 0.22 });
        }
      }
    }

    if (state.flagship !== null && !state.flagship.aiControlled) {
      const ax = state.flagship.aimWorldX_M;
      const ay = state.flagship.aimWorldY_M;
      const r = 1.0;
      g.circle(ax, ay, r);
      g.moveTo(ax - r * 1.4, ay);
      g.lineTo(ax - r * 0.4, ay);
      g.moveTo(ax + r * 0.4, ay);
      g.lineTo(ax + r * 1.4, ay);
      g.moveTo(ax, ay - r * 1.4);
      g.lineTo(ax, ay - r * 0.4);
      g.moveTo(ax, ay + r * 0.4);
      g.lineTo(ax, ay + r * 1.4);
      g.stroke({ width: 0.09, color: 0x38bdf8, alpha: 0.6 });
    }
  }

  destroy(): void {
    this.rootLayer.destroy({ children: true });
    this.shipById.clear();
  }
}
