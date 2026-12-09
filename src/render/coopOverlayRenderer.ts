import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import type { CoopOverlayData } from '../net/clientWorldState';
import { COOP_REPAIR_AURA_RADIUS_M, type CoopPingKind } from '../schemas/coop';
import type { ReadonlyShipView } from '../sim/shipTypes';
import type { ReadonlyWorldState } from '../sim/worldTypes';
import type { ReadonlyCameraView } from './viewport';

const PING_COLORS: Readonly<Record<CoopPingKind, number>> = {
  attack: 0xef4444,
  defend: 0xf59e0b,
  rally: 0x22d3ee,
};

const COMPASS_MARGIN_PX = 34;

/** Renders Co-op callsign plates, 50m Repair-Aura rings/tethers, Tactical Pings, and off-screen compass arrows. */
export class CoopOverlayRenderer {
  private readonly worldGraphics = new Graphics();
  private readonly screenLayer = new Container();
  private readonly screenGraphics = new Graphics();
  private readonly labelPool: Text[] = [];
  private readonly shipById = new Map<number, ReadonlyShipView>();
  private readonly drawnEmitters = new Set<number>();
  private readonly worldLayer: Container;
  private readonly screenOverlayLayer: Container;
  private visible = false;

  private readonly labelStyle = new TextStyle({
    fontFamily: 'JetBrains Mono Variable, monospace',
    fontSize: 11,
    fontWeight: '600',
    fill: 0xe2e8f0,
    stroke: { color: 0x020617, width: 3 },
  });

  constructor(worldLayer: Container, screenOverlayLayer: Container) {
    this.worldLayer = worldLayer;
    this.screenOverlayLayer = screenOverlayLayer;
    this.worldLayer.addChild(this.worldGraphics);
    this.screenLayer.addChild(this.screenGraphics);
    this.screenOverlayLayer.addChild(this.screenLayer);
    this.setVisible(false);
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    this.worldGraphics.visible = visible;
    this.screenLayer.visible = visible;
    if (!visible) this.clear();
  }

  resetCaches(): void {
    this.clear();
  }

  private clear(): void {
    this.worldGraphics.clear();
    this.screenGraphics.clear();
    for (const t of this.labelPool) t.visible = false;
  }

  private allocLabel(idx: number, text: string, color: number, x: number, y: number, anchorY: number): number {
    let label = this.labelPool[idx];
    if (label === undefined) {
      label = new Text({ text: '', style: this.labelStyle });
      label.anchor.set(0.5, anchorY);
      this.labelPool.push(label);
      this.screenLayer.addChild(label);
    }
    label.anchor.set(0.5, anchorY);
    if (label.text !== text) label.text = text;
    if (label.style.fill !== color) label.style.fill = color;
    label.position.set(x, y);
    label.visible = true;
    return idx + 1;
  }

  render(state: ReadonlyWorldState, cam: ReadonlyCameraView, coop: CoopOverlayData | null): void {
    if (!this.visible || coop === null) {
      this.clear();
      return;
    }

    const wg = this.worldGraphics;
    const sg = this.screenGraphics;
    wg.clear();
    sg.clear();
    let labelIdx = 0;

    const w = cam.viewportWidthPx;
    const h = cam.viewportHeightPx;
    const ppm = cam.pixelsPerMeter;
    const toSx = (wx: number) => w * 0.5 + (wx - cam.centerX_M) * ppm;
    const toSy = (wy: number) => h * 0.5 + (wy - cam.centerY_M) * ppm;
    const shipById = this.shipById;
    shipById.clear();
    for (let i = 0; i < state.ships.length; i += 1) {
      const sh = state.ships[i];
      if (sh !== undefined) shipById.set(sh.id, sh);
    }
    const pulse = 0.55 + 0.35 * Math.sin(state.simTimeS * 5);

    // 1. Repair-Aura rings & tethers (dedupe emitter rings by sourceShipId)
    const drawnEmitters = this.drawnEmitters;
    drawnEmitters.clear();
    for (const link of coop.repairLinks) {
      if (!drawnEmitters.has(link.sourceShipId)) {
        drawnEmitters.add(link.sourceShipId);
        const emitter = shipById.get(link.sourceShipId);
        const ex = emitter?.x_M ?? link.fromX_M;
        const ey = emitter?.y_M ?? link.fromY_M;
        wg.circle(ex, ey, COOP_REPAIR_AURA_RADIUS_M);
        wg.stroke({ width: 0.45, color: 0x2dd4bf, alpha: 0.28 + 0.14 * pulse });
      }
      const src = shipById.get(link.sourceShipId);
      const dst = shipById.get(link.targetShipId);
      wg.moveTo(src?.x_M ?? link.fromX_M, src?.y_M ?? link.fromY_M);
      wg.lineTo(dst?.x_M ?? link.toX_M, dst?.y_M ?? link.toY_M);
      wg.stroke({ width: 0.65, color: 0x5eead4, alpha: 0.5 + 0.3 * pulse });
    }

    // 2. Player Callsigns, Drydock anchor tags & off-screen teammate compass markers
    for (const p of coop.players) {
      if (!p.online) continue;
      const ship = p.flagshipId !== null ? shipById.get(p.flagshipId) : undefined;
      const wx = ship?.x_M ?? p.x_M;
      const wy = ship?.y_M ?? p.y_M;
      const sx = toSx(wx);
      const sy = toSy(wy);
      const onScreen = sx >= 16 && sx <= w - 16 && sy >= 16 && sy <= h - 16;

      if (ship !== undefined) {
        if (onScreen) {
          const cy = sy - Math.max(20, ppm * 2.2);
          sg.moveTo(sx, cy + 5).lineTo(sx - 4.5, cy - 2).lineTo(sx + 4.5, cy - 2).closePath();
          sg.fill({ color: p.colorHex, alpha: 0.92 });
          const text = p.inDrydock ? `${p.callsign} [DRYDOCK]` : p.callsign;
          const fill = p.inDrydock ? 0xfbbf24 : p.colorHex;
          labelIdx = this.allocLabel(labelIdx, text, fill, sx, cy - 5, 1);
        } else if (p.playerId !== coop.localPlayerId) {
          labelIdx = this.drawCompassArrow(sg, labelIdx, cam, wx, wy, p.colorHex, `${p.callsign} ${formatDist(wx - cam.centerX_M, wy - cam.centerY_M)}`);
        }
      }
    }

    // 3. In-world Tactical Pings + off-screen Ping compass arrows
    for (const ping of coop.pings) {
      const color = PING_COLORS[ping.kind];
      const ageFrac = Math.max(0.25, Math.min(1, (ping.expiresAtSimTimeS - state.simTimeS) / 20));
      const ringR = 14 + Math.sin(state.simTimeS * 6 + ping.id) * 4;
      wg.circle(ping.x_M, ping.y_M, ringR);
      wg.stroke({ width: 0.85, color, alpha: 0.78 * ageFrac });
      wg.circle(ping.x_M, ping.y_M, 4.5);
      wg.fill({ color, alpha: 0.45 * ageFrac });

      const sx = toSx(ping.x_M);
      const sy = toSy(ping.y_M);
      if (sx >= 16 && sx <= w - 16 && sy >= 16 && sy <= h - 16) {
        labelIdx = this.allocLabel(labelIdx, `${ping.kind.toUpperCase()} • ${ping.callsign}`, color, sx, sy - Math.max(16, ringR * ppm * 0.65), 1);
      } else {
        labelIdx = this.drawCompassArrow(sg, labelIdx, cam, ping.x_M, ping.y_M, color, `${ping.kind.toUpperCase()} ${formatDist(ping.x_M - cam.centerX_M, ping.y_M - cam.centerY_M)}`);
      }
    }

    for (let i = labelIdx; i < this.labelPool.length; i += 1) {
      const unused = this.labelPool[i];
      if (unused !== undefined) unused.visible = false;
    }
  }

  private drawCompassArrow(
    sg: Graphics, labelIdx: number, cam: ReadonlyCameraView, wx: number, wy: number, color: number, caption: string,
  ): number {
    const w = cam.viewportWidthPx;
    const h = cam.viewportHeightPx;
    if (w <= COMPASS_MARGIN_PX * 2 || h <= COMPASS_MARGIN_PX * 2) return labelIdx;
    const dx = wx - cam.centerX_M;
    const dy = wy - cam.centerY_M;
    const ang = Math.atan2(dy, dx);
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);
    const halfW = w * 0.5 - COMPASS_MARGIN_PX;
    const halfH = h * 0.5 - COMPASS_MARGIN_PX;
    const tx = Math.abs(cos) > 1e-4 ? halfW / Math.abs(cos) : Infinity;
    const ty = Math.abs(sin) > 1e-4 ? halfH / Math.abs(sin) : Infinity;
    const t = Math.min(tx, ty);
    const px = w * 0.5 + cos * t;
    const py = h * 0.5 + sin * t;

    const tipX = px + cos * 7;
    const tipY = py + sin * 7;
    const leftX = px - cos * 5 - sin * 5;
    const leftY = py - sin * 5 + cos * 5;
    const rightX = px - cos * 5 + sin * 5;
    const rightY = py - sin * 5 - cos * 5;
    sg.moveTo(tipX, tipY).lineTo(leftX, leftY).lineTo(rightX, rightY).closePath();
    sg.fill({ color, alpha: 0.92 });
    return this.allocLabel(labelIdx, caption, color, px - cos * 16, py - sin * 14, 0.5);
  }

  destroy(): void {
    this.worldLayer.removeChild(this.worldGraphics);
    this.worldGraphics.destroy();
    this.screenOverlayLayer.removeChild(this.screenLayer);
    this.screenLayer.destroy({ children: true });
    this.labelPool.length = 0;
  }
}

function formatDist(dx: number, dy: number): string {
  const d = Math.hypot(dx, dy);
  return d >= 1000 ? `${(d / 1000).toFixed(1)}km` : `${Math.round(d)}m`;
}
