import { Container, Graphics } from 'pixi.js';

interface OilSlickSlot {
  active: boolean;
  x_M: number;
  y_M: number;
  birthTimeS: number;
  radius_M: number;
  angleRad: number;
  seed: number;
}

const MAX_SLICKS = 24;
const OIL_SLICK_LIFETIME_S = 30;

/**
 * Fixed-ring water-surface oil slick decal renderer for sunken ships.
 * Draws slowly expanding dark petroleum lobes and subtle sheen arcs below ship hulls,
 * keyed strictly to simTimeS so decals freeze on pause and expire cleanly after 30 s.
 */
export class OilSlickRenderer {
  readonly layer = new Container();
  private readonly graphics = new Graphics();
  private readonly slots: OilSlickSlot[] = [];
  private head = 0;
  private lastSimTimeS = -1;
  private hasDrawn = false;

  constructor() {
    this.layer.addChild(this.graphics);
    for (let i = 0; i < MAX_SLICKS; i += 1) {
      this.slots.push({
        active: false, x_M: 0, y_M: 0, birthTimeS: 0, radius_M: 4, angleRad: 0, seed: 1,
      });
    }
  }

  setVisible(visible: boolean): void {
    this.layer.visible = visible;
  }

  resetCaches(): void {
    for (let i = 0; i < MAX_SLICKS; i += 1) {
      const slot = this.slots[i];
      if (slot !== undefined) slot.active = false;
    }
    this.head = 0;
    this.lastSimTimeS = -1;
    if (this.hasDrawn) {
      this.graphics.clear();
      this.hasDrawn = false;
    }
  }

  spawnSlick(x_M: number, y_M: number, radius_M: number, angleRad: number, simTimeS: number): void {
    const slot = this.slots[this.head];
    if (slot === undefined) return;
    slot.active = true;
    slot.x_M = x_M;
    slot.y_M = y_M;
    slot.birthTimeS = simTimeS;
    slot.radius_M = Math.max(4, radius_M);
    slot.angleRad = angleRad;
    slot.seed = ((Math.round(x_M * 13) ^ Math.round(y_M * 29)) + this.head * 7) & 0xff;
    this.head = (this.head + 1) % MAX_SLICKS;
  }

  render(simTimeS: number): void {
    if (simTimeS < this.lastSimTimeS) {
      this.resetCaches();
    }
    this.lastSimTimeS = simTimeS;

    let anyLive = false;
    for (let i = 0; i < MAX_SLICKS; i += 1) {
      const slot = this.slots[i];
      if (slot === undefined || !slot.active) continue;
      const age = simTimeS - slot.birthTimeS;
      if (age < 0 || age >= OIL_SLICK_LIFETIME_S) {
        slot.active = false;
      } else {
        anyLive = true;
      }
    }

    if (!anyLive) {
      if (this.hasDrawn) {
        this.graphics.clear();
        this.hasDrawn = false;
      }
      return;
    }

    const g = this.graphics;
    g.clear();
    this.hasDrawn = true;

    for (let i = 0; i < MAX_SLICKS; i += 1) {
      const slot = this.slots[i];
      if (slot === undefined || !slot.active) continue;
      const age = simTimeS - slot.birthTimeS;
      const expand = 0.45 + 0.7 * Math.min(1, age / 5.0);
      const fade = age < 2.0 ? age / 2.0 : Math.max(0, 1 - (age - 2.0) / (OIL_SLICK_LIFETIME_S - 2.0));
      if (fade <= 0.01) continue;

      const r = slot.radius_M * expand;
      const cos = Math.cos(slot.angleRad);
      const sin = Math.sin(slot.angleRad);
      const skew = ((slot.seed & 0x7) / 7 - 0.5) * 0.6;
      const dx1 = (cos * 0.42 - sin * skew) * r;
      const dy1 = (sin * 0.42 + cos * skew) * r;

      // Outer wind-drifted petroleum lobes
      g.ellipse(slot.x_M + dx1 + age * 0.14, slot.y_M + dy1 + age * 0.05, r * 0.92, r * 0.56);
      g.ellipse(slot.x_M - dx1 * 0.7 + age * 0.18, slot.y_M - dy1 * 0.7 + age * 0.07, r * 0.72, r * 0.48);
      g.fill({ color: 0x1e293b, alpha: fade * 0.34 });

      // Dense central slick pool
      g.ellipse(slot.x_M + age * 0.1, slot.y_M + age * 0.04, r * 0.68, r * 0.44);
      g.fill({ color: 0x0b1220, alpha: fade * 0.48 });

      // Subtle iridescent petrol-sheen arcs
      g.beginPath();
      g.arc(slot.x_M + age * 0.12, slot.y_M + age * 0.05, r * 0.56, slot.angleRad - 0.7, slot.angleRad + 0.8);
      g.stroke({ width: 0.32, color: 0x38bdf8, alpha: fade * 0.15 });
      g.beginPath();
      g.arc(slot.x_M - dx1 * 0.4 + age * 0.16, slot.y_M - dy1 * 0.4 + age * 0.06, r * 0.42, slot.angleRad + 1.4, slot.angleRad + 2.8);
      g.stroke({ width: 0.26, color: 0xa855f7, alpha: fade * 0.12 });
    }
  }

  destroy(): void {
    this.layer.destroy({ children: true, context: true });
  }
}
