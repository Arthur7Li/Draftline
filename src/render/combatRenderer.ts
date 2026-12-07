import { Container, Graphics } from 'pixi.js';
import { FIXED_DT } from '../sim/constants';
import type { AiState, ReadonlyShipView } from '../sim/shipTypes';
import type { ReadonlyWorldState } from '../sim/worldTypes';

const AI_STATE_COLORS: Readonly<Record<AiState, number>> = {
  manual: 0x38bdf8,
  patrol: 0x94a3b8,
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
  private debugEnabled = false;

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

  render(state: ReadonlyWorldState, alpha = 1): void {
    const g = this.graphics;
    g.clear();
    const lagS = (1 - alpha) * FIXED_DT;

    if (this.debugEnabled) {
      this.drawAiDebug(g, state, lagS);
    }

    for (let i = 0; i < state.ships.length; i += 1) {
      const s = state.ships[i];
      if (s === undefined || (!s.isTaskForceFlagship && !s.isGrandArmada && !s.isElite)) continue;
      const sx = s.x_M - s.vx_MS * lagS;
      const sy = s.y_M - s.vy_MS * lagS;
      const pulse = 0.6 + 0.35 * Math.sin(state.simTimeS * 6);
      if (s.isGrandArmada) {
        g.circle(sx, sy, 16.5);
        g.stroke({ width: 0.42, color: 0xfacc15, alpha: pulse });
      }
      if (s.isElite && !s.isTaskForceFlagship && !s.isGrandArmada) {
        g.circle(sx, sy, 14);
        g.stroke({ width: 0.22, color: 0xfacc15, alpha: 0.72 });
      }
      if (s.isTaskForceFlagship || s.isGrandArmada) {
        g.circle(sx, sy, 13.5);
        g.stroke({ width: 0.32, color: 0xef4444, alpha: pulse });
        g.circle(sx, sy, 11.2);
        g.stroke({ width: 0.2, color: 0xfacc15, alpha: 0.9 });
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
      g.stroke({ width: 0.09, color: 0x38bdf8, alpha: 0.65 });
    }

    for (let i = 0; i < state.projectiles.length; i += 1) {
      const p = state.projectiles[i];
      if (p === undefined) continue;
      const speed = Math.hypot(p.vx_MS, p.vy_MS);
      if (speed < 1e-3) continue;
      const ux = p.vx_MS / speed;
      const uy = p.vy_MS / speed;
      const px = p.x_M - p.vx_MS * lagS;
      const py = p.y_M - p.vy_MS * lagS;

      if (p.style === 'missile' || p.style === 'rocket') {
        const tailLen = p.sprinting ? 3.2 : p.style === 'rocket' ? 1.55 : 2.1;
        g.moveTo(px - ux * tailLen, py - uy * tailLen);
        g.lineTo(px - ux * 0.6, py - uy * 0.6);
        g.stroke({ width: p.sprinting ? 0.34 : 0.26, color: p.color, alpha: 0.9 });
        g.moveTo(px - ux * 0.85, py - uy * 0.85);
        g.lineTo(px, py);
        g.stroke({ width: 0.22, color: 0xf8fafc, alpha: 0.98 });
        continue;
      }

      if (p.style === 'sam_interceptor') {
        g.moveTo(px - ux * 1.9, py - uy * 1.9);
        g.lineTo(px, py);
        g.stroke({ width: 0.2, color: 0x34d399, alpha: 0.9 });
        g.circle(px, py, 0.22);
        g.fill({ color: 0xfef08a, alpha: 0.95 });
        continue;
      }

      if (p.style === 'hypersonic') {
        g.moveTo(px - ux * 4.4, py - uy * 4.4);
        g.lineTo(px, py);
        g.stroke({ width: 0.32, color: p.color, alpha: 0.92 });
        g.moveTo(px - ux * 1.5 - uy * 0.7, py - uy * 1.5 + ux * 0.7);
        g.lineTo(px, py);
        g.lineTo(px - ux * 1.5 + uy * 0.7, py - uy * 1.5 - ux * 0.7);
        g.stroke({ width: 0.16, color: 0xf8fafc, alpha: 0.95 });
        continue;
      }

      if (p.style === 'laser_bolt') {
        g.moveTo(px - ux * 4.2, py - uy * 4.2);
        g.lineTo(px, py);
        g.stroke({ width: 0.26, color: p.color, alpha: 0.88 });
        g.moveTo(px - ux * 3.0, py - uy * 3.0);
        g.lineTo(px, py);
        g.stroke({ width: 0.11, color: 0xffffff, alpha: 0.98 });
        continue;
      }

      if (p.style === 'torpedo') {
        if (p.surfaced) {
          g.moveTo(px - ux * 2.8 - uy * 0.65, py - uy * 2.8 + ux * 0.65);
          g.lineTo(px - ux * 0.6, py - uy * 0.6);
          g.lineTo(px - ux * 2.8 + uy * 0.65, py - uy * 2.8 - ux * 0.65);
          g.stroke({ width: 0.14, color: 0xe0f2fe, alpha: 0.72 });
          g.moveTo(px - ux * 1.2, py - uy * 1.2);
          g.lineTo(px, py);
          g.stroke({ width: 0.3, color: p.color, alpha: 0.98 });
        } else {
          g.circle(px - ux * 1.6, py - uy * 1.6, 0.2);
          g.circle(px - ux * 2.7, py - uy * 2.7, 0.14);
          g.fill({ color: 0x5eead4, alpha: 0.22 });
          g.moveTo(px - ux * 1.05, py - uy * 1.05);
          g.lineTo(px, py);
          g.stroke({ width: 0.22, color: 0x0d9488, alpha: 0.38 });
        }
        continue;
      }

      if (p.style === 'rail_slug') {
        g.moveTo(px - ux * 5.6, py - uy * 5.6);
        g.lineTo(px, py);
        g.stroke({ width: 0.32, color: 0x22d3ee, alpha: 0.9 });
        g.moveTo(px - ux * 3.0, py - uy * 3.0);
        g.lineTo(px, py);
        g.stroke({ width: 0.14, color: 0xffffff, alpha: 0.98 });
        continue;
      }

      const isCiws = p.style === 'ciws_tracer';
      const isHeavy = p.splashRadius_M > 0;
      const streakLen = isCiws ? 1.05 : Math.min(3.4, Math.max(0.95, speed * 0.032));
      g.moveTo(px - ux * streakLen, py - uy * streakLen);
      g.lineTo(px, py);
      g.stroke({ width: isCiws ? 0.12 : isHeavy ? 0.34 : 0.18, color: p.color, alpha: 0.9 });
      g.moveTo(px - ux * (streakLen * 0.45), py - uy * (streakLen * 0.45));
      g.lineTo(px, py);
      g.stroke({ width: isCiws ? 0.06 : isHeavy ? 0.16 : 0.08, color: 0xffffff, alpha: 0.95 });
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

  private drawAiDebug(g: Graphics, state: ReadonlyWorldState, lagS: number): void {
    this.shipById.clear();
    for (let i = 0; i < state.ships.length; i += 1) {
      const s = state.ships[i];
      if (s !== undefined) this.shipById.set(s.id, s);
    }

    for (let i = 0; i < state.ships.length; i += 1) {
      const s = state.ships[i];
      if (s === undefined || !s.aiControlled) continue;
      const ringColor = AI_STATE_COLORS[s.aiState];
      const sx = s.x_M - s.vx_MS * lagS;
      const sy = s.y_M - s.vy_MS * lagS;

      g.circle(sx, sy, 2.2);
      g.stroke({ width: 0.14, color: ringColor, alpha: 0.8 });

      if (s.aiEvading) {
        g.circle(sx, sy, 4.2);
        g.stroke({ width: 0.22, color: 0xf59e0b, alpha: 0.9 });
      }

      if (s.aiTargetId !== null) {
        const target = this.shipById.get(s.aiTargetId);
        if (target !== undefined) {
          g.moveTo(sx, sy);
          g.lineTo(target.x_M - target.vx_MS * lagS, target.y_M - target.vy_MS * lagS);
          g.stroke({ width: 0.08, color: ringColor, alpha: 0.22 });
        }
      }
    }
  }

  destroy(): void {
    this.rootLayer.destroy({ children: true });
    this.shipById.clear();
  }
}
