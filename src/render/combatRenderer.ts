import { Container, Graphics } from 'pixi.js';
import { FIXED_DT } from '../sim/constants';
import type { AiState, ReadonlyShipView } from '../sim/shipTypes';
import type { ReadonlyWorldState } from '../sim/worldTypes';
import { isCircleVisible, isPointVisible, type CameraBounds } from './cameraBounds';

const AI_STATE_COLORS: Readonly<Record<AiState, number>> = {
  manual: 0x38bdf8, patrol: 0x94a3b8, approach: 0x38bdf8,
  orbit: 0x10b981, kite: 0xf59e0b, regroup: 0xc084fc,
};
const WIDTH_BUCKET_VALUES: readonly number[] = [0.18, 0.26, 0.30, 0.34];

/** Procedural PixiJS v8 renderer with frustum culling & style/color-batched projectile strokes. */
export class CombatRenderer {
  private readonly rootLayer = new Container();
  private readonly graphics = new Graphics();
  private readonly shipById = new Map<number, ReadonlyShipView>();
  private readonly visIndices: number[] = [];
  private readonly colorBuckets = new Map<number, number[]>();
  private readonly usedColorKeys: number[] = [];
  private readonly coreThin: number[] = [];
  private readonly coreMed: number[] = [];
  private debugEnabled = false;
  private colorblindTeams = false;

  constructor(worldLayer: Container) { this.rootLayer.addChild(this.graphics); worldLayer.addChild(this.rootLayer); }
  setDebugEnabled(enabled: boolean): void { this.debugEnabled = enabled; }
  setColorblindTeams(enabled: boolean): void { this.colorblindTeams = enabled; }
  setVisible(visible: boolean): void { this.rootLayer.visible = visible; }

  private pushColorBucket(color: number, widthBucket: number, projIdx: number): void {
    const key = color * 4 + widthBucket;
    let list = this.colorBuckets.get(key);
    if (list === undefined) { list = []; this.colorBuckets.set(key, list); }
    if (list.length === 0) this.usedColorKeys.push(key);
    list.push(projIdx);
  }

  render(state: ReadonlyWorldState, alpha = 1, camBounds?: CameraBounds): void {
    const g = this.graphics; g.clear();
    const lagS = (1 - alpha) * FIXED_DT;
    if (this.debugEnabled) this.drawAiDebug(g, state, lagS);

    for (let i = 0; i < state.ships.length; i += 1) {
      const s = state.ships[i];
      if (s === undefined || (!s.isTaskForceFlagship && !s.isGrandArmada && !s.isElite)) continue;
      const sx = s.x_M - s.vx_MS * lagS; const sy = s.y_M - s.vy_MS * lagS;
      if (camBounds !== undefined && !isCircleVisible(camBounds, sx, sy, 20)) continue;
      const pulse = 0.6 + 0.35 * Math.sin(state.simTimeS * 6);
      if (s.isGrandArmada) { g.circle(sx, sy, 16.5); g.stroke({ width: 0.42, color: 0xfacc15, alpha: pulse }); }
      if (s.isElite && !s.isTaskForceFlagship && !s.isGrandArmada) { g.circle(sx, sy, 14); g.stroke({ width: 0.22, color: 0xfacc15, alpha: 0.72 }); }
      if (s.isTaskForceFlagship || s.isGrandArmada) {
        g.circle(sx, sy, 13.5); g.stroke({ width: 0.32, color: this.colorblindTeams ? 0xf59e0b : 0xef4444, alpha: pulse });
        g.circle(sx, sy, 11.2); g.stroke({ width: 0.2, color: 0xfacc15, alpha: 0.9 });
      }
    }

    if (state.flagship !== null && !state.flagship.aiControlled) {
      const ax = state.flagship.aimWorldX_M; const ay = state.flagship.aimWorldY_M; const r = 1.0;
      g.circle(ax, ay, r);
      g.moveTo(ax - r * 1.4, ay); g.lineTo(ax - r * 0.4, ay); g.moveTo(ax + r * 0.4, ay); g.lineTo(ax + r * 1.4, ay);
      g.moveTo(ax, ay - r * 1.4); g.lineTo(ax, ay - r * 0.4); g.moveTo(ax, ay + r * 0.4); g.lineTo(ax, ay + r * 1.4);
      g.stroke({ width: 0.09, color: 0x38bdf8, alpha: 0.65 });
    }

    this.drawProjectilesBatched(g, state, lagS, camBounds);

    for (let i = 0; i < state.impactBursts.length; i += 1) {
      const b = state.impactBursts[i];
      if (b === undefined || b.durationS <= 0) continue;
      if (camBounds !== undefined && !isCircleVisible(camBounds, b.x_M, b.y_M, b.radius_M)) continue;
      const progress = Math.min(1, b.ageS / b.durationS);
      g.circle(b.x_M, b.y_M, b.radius_M * (0.25 + 0.75 * progress));
      g.stroke({ width: 0.09, color: b.color, alpha: Math.max(0, 1 - progress) * 0.32 });
    }
  }

  private strokeFixedTail(
    g: Graphics, projs: ReadonlyWorldState['projectiles'], lagS: number,
    style: string, len: number, width: number, color: number, alpha: number, subOnly = false,
  ): void {
    g.beginPath();
    for (let k = 0; k < this.visIndices.length; k += 1) {
      const p = projs[this.visIndices[k] ?? 0];
      if (p === undefined || p.style !== style || (subOnly && p.surfaced)) continue;
      const spd = Math.hypot(p.vx_MS, p.vy_MS); const px = p.x_M - p.vx_MS * lagS; const py = p.y_M - p.vy_MS * lagS;
      g.moveTo(px - (p.vx_MS / spd) * len, py - (p.vy_MS / spd) * len); g.lineTo(px, py);
    }
    g.stroke({ width, color, alpha });
  }

  private drawProjectilesBatched(g: Graphics, state: ReadonlyWorldState, lagS: number, camBounds?: CameraBounds): void {
    const projs = state.projectiles;
    this.visIndices.length = 0; this.coreThin.length = 0; this.coreMed.length = 0;
    for (let i = 0; i < this.usedColorKeys.length; i += 1) {
      const key = this.usedColorKeys[i]; const list = key === undefined ? undefined : this.colorBuckets.get(key);
      if (list !== undefined) list.length = 0;
    }
    this.usedColorKeys.length = 0;
    let hasCiws = false; let hasSam = false; let hasRail = false; let hasSubTorp = false; let hasSurfTorp = false;

    for (let i = 0; i < projs.length; i += 1) {
      const p = projs[i];
      if (p === undefined || Math.hypot(p.vx_MS, p.vy_MS) < 1e-3) continue;
      const px = p.x_M - p.vx_MS * lagS; const py = p.y_M - p.vy_MS * lagS;
      if (camBounds !== undefined && !isPointVisible(camBounds, px, py)) continue;
      this.visIndices.push(i);
      const st = p.style;
      if (st === 'ciws_tracer') { hasCiws = true; this.coreThin.push(i); }
      else if (st === 'sam_interceptor') { hasSam = true; }
      else if (st === 'rail_slug') { hasRail = true; this.coreThin.push(i); }
      else if (st === 'torpedo') {
        if (p.surfaced) { hasSurfTorp = true; this.pushColorBucket(p.color, 2, i); }
        else hasSubTorp = true;
      } else if (st === 'missile' || st === 'rocket') {
        this.pushColorBucket(p.color, p.sprinting ? 3 : 1, i); this.coreMed.push(i);
      } else if (st === 'hypersonic') {
        this.pushColorBucket(p.color, 2, i); this.coreMed.push(i);
      } else if (st === 'laser_bolt') {
        this.pushColorBucket(p.color, 1, i); this.coreThin.push(i);
      } else {
        const heavy = p.splashRadius_M > 0;
        this.pushColorBucket(p.color, heavy ? 3 : 0, i);
        if (heavy) this.coreMed.push(i); else this.coreThin.push(i);
      }
    }
    if (this.visIndices.length === 0) return;

    // 1. Fixed-color batched passes
    if (hasCiws) this.strokeFixedTail(g, projs, lagS, 'ciws_tracer', 1.05, 0.12, 0xfef08a, 0.9);
    if (hasSam) {
      this.strokeFixedTail(g, projs, lagS, 'sam_interceptor', 1.9, 0.2, 0x34d399, 0.9);
      for (let k = 0; k < this.visIndices.length; k += 1) {
        const p = projs[this.visIndices[k] ?? 0];
        if (p !== undefined && p.style === 'sam_interceptor') g.rect(p.x_M - p.vx_MS * lagS - 0.22, p.y_M - p.vy_MS * lagS - 0.22, 0.44, 0.44);
      }
      g.fill({ color: 0xfef08a, alpha: 0.95 });
    }
    if (hasRail) this.strokeFixedTail(g, projs, lagS, 'rail_slug', 5.6, 0.32, 0x22d3ee, 0.9);
    if (hasSubTorp) {
      this.strokeFixedTail(g, projs, lagS, 'torpedo', 1.05, 0.22, 0x0d9488, 0.38, true);
      for (let k = 0; k < this.visIndices.length; k += 1) {
        const p = projs[this.visIndices[k] ?? 0];
        if (p === undefined || p.style !== 'torpedo' || p.surfaced) continue;
        const spd = Math.hypot(p.vx_MS, p.vy_MS); const ux = p.vx_MS / spd; const uy = p.vy_MS / spd;
        const px = p.x_M - p.vx_MS * lagS; const py = p.y_M - p.vy_MS * lagS;
        g.rect(px - ux * 1.6 - 0.18, py - uy * 1.6 - 0.18, 0.36, 0.36);
        g.rect(px - ux * 2.7 - 0.13, py - uy * 2.7 - 0.13, 0.26, 0.26);
      }
      g.fill({ color: 0x5eead4, alpha: 0.22 });
    }
    if (hasSurfTorp) {
      g.beginPath();
      for (let k = 0; k < this.visIndices.length; k += 1) {
        const p = projs[this.visIndices[k] ?? 0];
        if (p === undefined || p.style !== 'torpedo' || !p.surfaced) continue;
        const spd = Math.hypot(p.vx_MS, p.vy_MS); const ux = p.vx_MS / spd; const uy = p.vy_MS / spd;
        const px = p.x_M - p.vx_MS * lagS; const py = p.y_M - p.vy_MS * lagS;
        g.moveTo(px - ux * 2.8 - uy * 0.65, py - uy * 2.8 + ux * 0.65);
        g.lineTo(px - ux * 0.6, py - uy * 0.6);
        g.lineTo(px - ux * 2.8 + uy * 0.65, py - uy * 2.8 - ux * 0.65);
      }
      g.stroke({ width: 0.14, color: 0xe0f2fe, alpha: 0.72 });
    }

    // 2. Variable-color batched outer tails
    for (let b = 0; b < this.usedColorKeys.length; b += 1) {
      const key = this.usedColorKeys[b]; if (key === undefined) continue;
      const list = this.colorBuckets.get(key); if (list === undefined || list.length === 0) continue;
      g.beginPath();
      for (let k = 0; k < list.length; k += 1) {
        const p = projs[list[k] ?? 0]; if (p === undefined) continue;
        const spd = Math.hypot(p.vx_MS, p.vy_MS); const ux = p.vx_MS / spd; const uy = p.vy_MS / spd;
        const px = p.x_M - p.vx_MS * lagS; const py = p.y_M - p.vy_MS * lagS;
        if (p.style === 'missile' || p.style === 'rocket') {
          const tailLen = p.sprinting ? 3.2 : p.style === 'rocket' ? 1.55 : 2.1;
          g.moveTo(px - ux * tailLen, py - uy * tailLen); g.lineTo(px - ux * 0.6, py - uy * 0.6);
        } else if (p.style === 'hypersonic' || p.style === 'laser_bolt') {
          const tailLen = p.style === 'hypersonic' ? 4.4 : 4.2;
          g.moveTo(px - ux * tailLen, py - uy * tailLen); g.lineTo(px, py);
        } else {
          const tailLen = p.style === 'torpedo' ? 1.2 : Math.min(3.4, Math.max(0.95, spd * 0.032));
          g.moveTo(px - ux * tailLen, py - uy * tailLen); g.lineTo(px, py);
        }
      }
      g.stroke({ width: WIDTH_BUCKET_VALUES[key & 3] ?? 0.22, color: Math.floor(key / 4), alpha: 0.92 });
    }

    // 3. White-hot batched core passes
    this.strokeCoreBatch(g, projs, this.coreThin, lagS, 0.08);
    this.strokeCoreBatch(g, projs, this.coreMed, lagS, 0.18);
  }

  private strokeCoreBatch(g: Graphics, projs: ReadonlyWorldState['projectiles'], list: readonly number[], lagS: number, width: number): void {
    if (list.length === 0) return;
    g.beginPath();
    for (let k = 0; k < list.length; k += 1) {
      const p = projs[list[k] ?? 0]; if (p === undefined) continue;
      const spd = Math.hypot(p.vx_MS, p.vy_MS); const ux = p.vx_MS / spd; const uy = p.vy_MS / spd;
      const px = p.x_M - p.vx_MS * lagS; const py = p.y_M - p.vy_MS * lagS;
      if (p.style === 'hypersonic') {
        g.moveTo(px - ux * 1.5 - uy * 0.7, py - uy * 1.5 + ux * 0.7);
        g.lineTo(px, py);
        g.lineTo(px - ux * 1.5 + uy * 0.7, py - uy * 1.5 - ux * 0.7);
      } else {
        const len = p.style === 'missile' || p.style === 'rocket' ? 0.85
          : p.style === 'rail_slug' || p.style === 'laser_bolt' ? 3.0
            : p.style === 'ciws_tracer' ? 0.47 : Math.min(3.4, Math.max(0.95, spd * 0.032)) * 0.45;
        g.moveTo(px - ux * len, py - uy * len); g.lineTo(px, py);
      }
    }
    g.stroke({ width, color: 0xf8fafc, alpha: 0.96 });
  }

  private drawAiDebug(g: Graphics, state: ReadonlyWorldState, lagS: number): void {
    this.shipById.clear();
    for (let i = 0; i < state.ships.length; i += 1) {
      const s = state.ships[i]; if (s !== undefined) this.shipById.set(s.id, s);
    }
    for (let i = 0; i < state.ships.length; i += 1) {
      const s = state.ships[i]; if (s === undefined || !s.aiControlled) continue;
      const ringColor = AI_STATE_COLORS[s.aiState];
      const sx = s.x_M - s.vx_MS * lagS; const sy = s.y_M - s.vy_MS * lagS;
      g.circle(sx, sy, 2.2); g.stroke({ width: 0.14, color: ringColor, alpha: 0.8 });
      if (s.aiEvading) { g.circle(sx, sy, 4.2); g.stroke({ width: 0.22, color: 0xf59e0b, alpha: 0.9 }); }
      if (s.aiTargetId !== null) {
        const target = this.shipById.get(s.aiTargetId);
        if (target !== undefined) {
          g.moveTo(sx, sy); g.lineTo(target.x_M - target.vx_MS * lagS, target.y_M - target.vy_MS * lagS);
          g.stroke({ width: 0.08, color: ringColor, alpha: 0.22 });
        }
      }
    }
  }

  destroy(): void {
    this.rootLayer.destroy({ children: true, context: true });
    this.shipById.clear(); this.colorBuckets.clear();
  }
}
