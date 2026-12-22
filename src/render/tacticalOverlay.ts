import { Container, Graphics } from 'pixi.js';
import { FIXED_DT } from '../sim/constants';
import type { ReadonlyShipView } from '../sim/shipTypes';
import type { ReadonlyWorldState } from '../sim/worldTypes';
import { isCircleVisible, type CameraBounds } from './cameraBounds';
import type { ReadonlyCameraView } from './viewport';

export interface ShipRangeRingSpec {
  readonly ciwsRange_M: number;
  readonly samRange_M: number;
  readonly gunRange_M: number;
  readonly missileRange_M: number;
}

export interface EdgeWarningPlacement {
  readonly screenX: number;
  readonly screenY: number;
  readonly angleRad: number;
}

/** Computes max effective weapon & PD ring radii for a ship's alive turret slots. */
export function computeShipRangeRings(ship: ReadonlyShipView): ShipRangeRingSpec {
  let ciwsRange_M = 0;
  let samRange_M = 0;
  let gunRange_M = 0;
  let missileRange_M = 0;
  for (let i = 0; i < ship.slots.length; i += 1) {
    const slot = ship.slots[i];
    if (slot === undefined || !slot.alive || slot.def.weapon === undefined) continue;
    const w = slot.def.weapon;
    const baseRange = w.muzzleSpeed_MS * w.lifetimeS;
    if (w.projectileStyle === 'sam_interceptor') {
      const r = Math.max(baseRange, w.areaDefenseRange_M ?? 0);
      if (r > samRange_M) samRange_M = r;
    } else if (w.pointDefense) {
      if (baseRange > ciwsRange_M) ciwsRange_M = baseRange;
    } else if (w.projectileStyle === 'missile' || w.projectileStyle === 'hypersonic' || w.projectileStyle === 'torpedo') {
      if (baseRange > missileRange_M) missileRange_M = baseRange;
    } else if (baseRange > gunRange_M) {
      gunRange_M = baseRange;
    }
  }
  return { ciwsRange_M, samRange_M, gunRange_M, missileRange_M };
}

/**
 * Projects a world threat to screen coordinates and clamps off-screen threats
 * to the padded viewport border rectangle. Returns null if already on-screen.
 */
export function computeEdgeWarningPlacement(
  threatX_M: number,
  threatY_M: number,
  cam: ReadonlyCameraView,
  marginPx = 28,
): EdgeWarningPlacement | null {
  const halfW = cam.viewportWidthPx * 0.5;
  const halfH = cam.viewportHeightPx * 0.5;
  if (halfW <= marginPx || halfH <= marginPx) return null;
  const sx = halfW + (threatX_M - cam.centerX_M) * cam.pixelsPerMeter;
  const sy = halfH + (threatY_M - cam.centerY_M) * cam.pixelsPerMeter;
  if (
    sx >= marginPx &&
    sx <= cam.viewportWidthPx - marginPx &&
    sy >= marginPx &&
    sy <= cam.viewportHeightPx - marginPx
  ) {
    return null;
  }
  const dx = sx - halfW;
  const dy = sy - halfH;
  const maxX = halfW - marginPx;
  const maxY = halfH - marginPx;
  const tx = Math.abs(dx) > 1e-4 ? maxX / Math.abs(dx) : Infinity;
  const ty = Math.abs(dy) > 1e-4 ? maxY / Math.abs(dy) : Infinity;
  const t = Math.min(tx, ty);
  return {
    screenX: halfW + dx * t,
    screenY: halfH + dy * t,
    angleRad: Math.atan2(dy, dx),
  };
}

function drawRingWithTicks(
  g: Graphics,
  cx: number,
  cy: number,
  radius: number,
  color: number,
  alpha: number,
  width: number,
): void {
  if (radius <= 0) return;
  g.circle(cx, cy, radius);
  const tick = Math.max(1.8, radius * 0.03);
  g.moveTo(cx + radius - tick, cy); g.lineTo(cx + radius + tick, cy);
  g.moveTo(cx - radius - tick, cy); g.lineTo(cx - radius + tick, cy);
  g.moveTo(cx, cy + radius - tick); g.lineTo(cx, cy + radius + tick);
  g.moveTo(cx, cy - radius - tick); g.lineTo(cx, cy - radius + tick);
  g.stroke({ width, color, alpha });
}

/**
 * Tactical world + screen-space overlay renderer: decoy clouds (chaff/flare & acoustic),
 * toggleable weapon/PD range rings (`X`), rotating target-lock diamond (`T`), and
 * off-screen incoming missile/torpedo edge warning chevrons.
 */
export class TacticalOverlayRenderer {
  private readonly worldRoot = new Container();
  private readonly screenRoot = new Container();
  private readonly worldGraphics = new Graphics();
  private readonly screenGraphics = new Graphics();
  private showRangeRings = false;
  private colorblindTeams = false;

  constructor(worldLayer: Container, screenOverlayLayer: Container) {
    this.worldRoot.addChild(this.worldGraphics);
    this.screenRoot.addChild(this.screenGraphics);
    worldLayer.addChild(this.worldRoot);
    screenOverlayLayer.addChild(this.screenRoot);
  }

  isRangeRingsEnabled(): boolean { return this.showRangeRings; }
  setRangeRingsEnabled(enabled: boolean): void { this.showRangeRings = enabled; }
  toggleRangeRings(): boolean {
    this.showRangeRings = !this.showRangeRings;
    return this.showRangeRings;
  }
  setColorblindTeams(enabled: boolean): void { this.colorblindTeams = enabled; }
  setVisible(visible: boolean): void {
    this.worldRoot.visible = visible;
    this.screenRoot.visible = visible;
  }
  resetCaches(): void {
    this.worldGraphics.clear();
    this.screenGraphics.clear();
  }

  render(state: ReadonlyWorldState, cam: ReadonlyCameraView, alpha = 1, camBounds?: CameraBounds): void {
    const wg = this.worldGraphics;
    const sg = this.screenGraphics;
    wg.clear();
    sg.clear();
    const lagS = (1 - alpha) * FIXED_DT;
    const t = state.simTimeS;

    // 1. Decoy clouds (Chaff/Flare & Acoustic torpedo noisemakers)
    for (let i = 0; i < state.decoyClouds.length; i += 1) {
      const c = state.decoyClouds[i];
      if (c === undefined || c.durationS <= 0) continue;
      const cx = c.x_M - c.vx_MS * lagS;
      const cy = c.y_M - c.vy_MS * lagS;
      const fade = Math.max(0, 1 - c.ageS / c.durationS);
      const bloom = 0.35 + 0.65 * Math.min(1, c.ageS * 1.4);
      const r = c.radius_M * bloom;
      if (camBounds !== undefined && !isCircleVisible(camBounds, cx, cy, r + 4)) continue;
      if (c.affects === 'torpedo') {
        const pulse = 0.55 + 0.45 * Math.sin(t * 7 + c.id);
        wg.circle(cx, cy, r);
        wg.stroke({ width: 0.2, color: 0x2dd4bf, alpha: fade * 0.42 });
        wg.circle(cx, cy, r * 0.55);
        wg.stroke({ width: 0.16, color: 0x5eead4, alpha: fade * 0.55 * pulse });
        wg.circle(cx, cy, 0.9);
        wg.fill({ color: 0x2dd4bf, alpha: fade * 0.72 * pulse });
      } else {
        wg.circle(cx, cy, r);
        wg.fill({ color: 0xe2e8f0, alpha: fade * 0.08 });
        wg.stroke({ width: 0.18, color: 0xe2e8f0, alpha: fade * 0.44 });
        wg.circle(cx, cy, r * 0.52);
        wg.stroke({ width: 0.16, color: 0xfde68a, alpha: fade * 0.52 });
        const baseA = t * 1.3 + c.id * 0.7;
        for (let k = 0; k < 4; k += 1) {
          const a = baseA + k * (Math.PI * 0.5);
          const gx = cx + Math.cos(a) * r * 0.65;
          const gy = cy + Math.sin(a) * r * 0.65;
          wg.poly([gx, gy - 0.65, gx + 0.65, gy, gx, gy + 0.65, gx - 0.65, gy]);
        }
        wg.fill({ color: 0xfde68a, alpha: fade * 0.68 });
      }
    }

    const flagship = state.flagship;
    if (flagship === null) return;
    const fx = flagship.x_M - flagship.vx_MS * lagS;
    const fy = flagship.y_M - flagship.vy_MS * lagS;

    // 2. Toggleable Weapon & PD Range Rings (X)
    if (this.showRangeRings) {
      const rings = computeShipRangeRings(flagship);
      const rw = Math.max(0.18, 1.35 / Math.max(0.6, cam.pixelsPerMeter));
      drawRingWithTicks(wg, fx, fy, rings.ciwsRange_M, 0xfacc15, 0.38, rw);
      drawRingWithTicks(wg, fx, fy, rings.samRange_M, 0x34d399, 0.34, rw);
      drawRingWithTicks(wg, fx, fy, rings.gunRange_M, 0x38bdf8, 0.28, rw);
      drawRingWithTicks(wg, fx, fy, rings.missileRange_M, 0xf97316, 0.24, rw);
    }

    // 3. Rotating Target-Lock Diamond (T)
    const lockId = flagship.lockedTargetShipId;
    if (lockId !== null) {
      let locked: ReadonlyShipView | undefined;
      for (let i = 0; i < state.ships.length; i += 1) {
        const s = state.ships[i];
        if (s !== undefined && s.id === lockId) { locked = s; break; }
      }
      if (locked !== undefined) {
        const lx = locked.x_M - locked.vx_MS * lagS;
        const ly = locked.y_M - locked.vy_MS * lagS;
        const pulse = 0.72 + 0.28 * Math.sin(t * 7.5);
        const lockCol = this.colorblindTeams ? 0xf59e0b : 0xef4444;
        const r = Math.max(8, locked.totalCount * 0.16 + 7);
        const a0 = t * 1.4;
        wg.moveTo(fx, fy);
        wg.lineTo(lx, ly);
        wg.stroke({ width: Math.max(0.14, 1.0 / Math.max(0.6, cam.pixelsPerMeter)), color: lockCol, alpha: 0.2 });
        wg.poly([
          lx + Math.cos(a0) * r, ly + Math.sin(a0) * r,
          lx + Math.cos(a0 + Math.PI * 0.5) * r, ly + Math.sin(a0 + Math.PI * 0.5) * r,
          lx + Math.cos(a0 + Math.PI) * r, ly + Math.sin(a0 + Math.PI) * r,
          lx + Math.cos(a0 + Math.PI * 1.5) * r, ly + Math.sin(a0 + Math.PI * 1.5) * r,
        ]);
        const cr = r * 1.18;
        const ct = r * 0.28;
        for (const sx of [-1, 1] as const) {
          for (const sy of [-1, 1] as const) {
            wg.moveTo(lx + sx * cr, ly + sy * (cr - ct));
            wg.lineTo(lx + sx * cr, ly + sy * cr);
            wg.lineTo(lx + sx * (cr - ct), ly + sy * cr);
          }
        }
        wg.stroke({ width: Math.max(0.24, 1.9 / Math.max(0.6, cam.pixelsPerMeter)), color: lockCol, alpha: pulse });
      }
    }

    // 4. Off-Screen Incoming Missile / Torpedo Warning Chevrons
    const warnPulse = 0.6 + 0.4 * Math.sin(t * 14);
    let drawn = 0;
    for (let i = 0; i < state.projectiles.length && drawn < 16; i += 1) {
      const p = state.projectiles[i];
      if (p === undefined || p.faction === flagship.faction) continue;
      if (p.style !== 'missile' && p.style !== 'hypersonic' && p.style !== 'torpedo') continue;
      const isTorp = p.style === 'torpedo';
      const maxRange = isTorp ? 160 : 280;
      const px = p.x_M - p.vx_MS * lagS;
      const py = p.y_M - p.vy_MS * lagS;
      const dx = fx - px;
      const dy = fy - py;
      if (dx * dx + dy * dy > maxRange * maxRange) continue;
      if (dx * p.vx_MS + dy * p.vy_MS <= 0) continue;
      const edge = computeEdgeWarningPlacement(px, py, cam, 28);
      if (edge === null) continue;
      const cos = Math.cos(edge.angleRad);
      const sin = Math.sin(edge.angleRad);
      const nx = -sin;
      const ny = cos;
      const col = isTorp ? 0x2dd4bf : this.colorblindTeams ? 0xf59e0b : 0xef4444;
      sg.circle(edge.screenX, edge.screenY, 12);
      sg.fill({ color: 0x020617, alpha: 0.65 });
      sg.stroke({ width: 1.5, color: col, alpha: warnPulse });
      sg.poly([
        edge.screenX + cos * 9, edge.screenY + sin * 9,
        edge.screenX - cos * 6 + nx * 6, edge.screenY - sin * 6 + ny * 6,
        edge.screenX - cos * 2, edge.screenY - sin * 2,
        edge.screenX - cos * 6 - nx * 6, edge.screenY - sin * 6 - ny * 6,
      ]);
      sg.fill({ color: col, alpha: warnPulse });
      drawn += 1;
    }
  }

  destroy(): void {
    this.worldRoot.destroy({ children: true });
    this.screenRoot.destroy({ children: true });
  }
}
