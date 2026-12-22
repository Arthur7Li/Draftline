import { Container, Graphics } from 'pixi.js';
import type { GraphicsQuality } from '../schemas/graphicsSettings';
import { CELL_SIZE_M, FIXED_DT } from '../sim/constants';
import type { ReadonlyShipView } from '../sim/shipTypes';
import type { ReadonlyWorldState } from '../sim/worldTypes';
import { isCircleVisible, type CameraBounds } from './cameraBounds';
import { getShipArsenalFaction, resolveFactionTheme } from './factionTheme';
import { QUALITY_PROFILES } from './qualityProfiles';
import {
  computeForwardSpeed,
  computeKelvinWakePoint,
  isWakeSegmentContinuous,
  WakeTrailBuffer,
  type KelvinWakeMetrics,
} from './wakeTrail';

interface ShipWakeEntry {
  readonly buffer: WakeTrailBuffer;
  wakeTint: number;
  sternOffset_M: number;
  bowOffset_M: number;
  halfBeam_M: number;
  hullRevision: number;
  alive: boolean;
}

const BUCKET_COUNT = 4;
const BUCKET_ALPHAS: readonly number[] = [0.85, 0.56, 0.30, 0.12];

function updateHullDimensions(entry: ShipWakeEntry, ship: ReadonlyShipView): void {
  const halfCell = CELL_SIZE_M * 0.5;
  let minX = Infinity;
  let maxX = -Infinity;
  let maxAbsY = 0;
  let anyAlive = false;
  for (let i = 0; i < ship.slots.length; i += 1) {
    const s = ship.slots[i];
    if (s === undefined || !s.alive) continue;
    anyAlive = true;
    const x0 = s.localX_M - s.effW * halfCell;
    const x1 = s.localX_M + s.effW * halfCell;
    if (x0 < minX) minX = x0;
    if (x1 > maxX) maxX = x1;
    const ay = Math.abs(s.localY_M) + (s.effH - 1) * halfCell;
    if (ay > maxAbsY) maxAbsY = ay;
  }
  entry.sternOffset_M = anyAlive ? minX : -halfCell;
  entry.bowOffset_M = anyAlive ? maxX : halfCell;
  entry.halfBeam_M = maxAbsY + halfCell * 0.85;
  entry.hullRevision = ship.hullRevision;
}

/**
 * Renders persistent Kelvin V-wake foam arms, non-overlapping stern wash quads, and bow waves
 * batched by fade bucket into one pooled Graphics object with zero per-frame allocations.
 */
export class WakeRenderer {
  private readonly rootLayer = new Container();
  private readonly graphics = new Graphics();
  private readonly shipWakes = new Map<number, ShipWakeEntry>();
  private readonly metricsA: KelvinWakeMetrics = { lateral_M: 0, alpha: 0, washHalfWidth_M: 0 };
  private readonly metricsB: KelvinWakeMetrics = { lateral_M: 0, alpha: 0, washHalfWidth_M: 0 };
  private quality: GraphicsQuality = 'high';
  private lastRenderedSimTimeS = -1;
  private lastQuality: GraphicsQuality = 'high';
  private lastMinX = NaN; private lastMaxX = NaN; private lastMinY = NaN; private lastMaxY = NaN;

  constructor(worldLayer: Container) {
    this.rootLayer.addChild(this.graphics);
    worldLayer.addChild(this.rootLayer);
  }

  setVisible(visible: boolean): void {
    this.rootLayer.visible = visible;
  }

  setQuality(quality: GraphicsQuality): void {
    this.quality = quality;
  }

  resetCaches(): void {
    this.shipWakes.clear();
    this.lastRenderedSimTimeS = -1;
    this.graphics.clear();
  }

  render(state: ReadonlyWorldState, alpha = 1, camBounds?: CameraBounds): void {
    if (!this.rootLayer.visible) { this.graphics.clear(); return; }
    const sameBounds = camBounds === undefined
      ? Number.isNaN(this.lastMinX)
      : this.lastMinX === camBounds.minX_M && this.lastMaxX === camBounds.maxX_M && this.lastMinY === camBounds.minY_M && this.lastMaxY === camBounds.maxY_M;
    if (state.paused && this.lastRenderedSimTimeS === state.simTimeS && this.lastQuality === this.quality && sameBounds) return;
    this.lastRenderedSimTimeS = state.simTimeS;
    this.lastQuality = this.quality;
    if (camBounds !== undefined) {
      this.lastMinX = camBounds.minX_M; this.lastMaxX = camBounds.maxX_M; this.lastMinY = camBounds.minY_M; this.lastMaxY = camBounds.maxY_M;
    } else {
      this.lastMinX = NaN;
    }
    const g = this.graphics;
    g.clear();

    const maxSamples = QUALITY_PROFILES[this.quality].wakeSamples;
    const maxAgeS = this.quality === 'low' ? 5.5 : this.quality === 'medium' ? 7.0 : 8.5;
    const lagS = (1 - alpha) * FIXED_DT;

    for (const entry of this.shipWakes.values()) {
      entry.alive = false;
    }

    for (let i = 0; i < state.ships.length; i += 1) {
      const ship = state.ships[i];
      if (ship === undefined) continue;
      let entry = this.shipWakes.get(ship.id);
      if (entry === undefined) {
        const theme = resolveFactionTheme(getShipArsenalFaction(ship));
        entry = {
          buffer: new WakeTrailBuffer(),
          wakeTint: theme.wakeTint ?? 0xe0f2fe,
          sternOffset_M: -CELL_SIZE_M,
          bowOffset_M: CELL_SIZE_M,
          halfBeam_M: CELL_SIZE_M,
          hullRevision: -1,
          alive: true,
        };
        this.shipWakes.set(ship.id, entry);
      }
      entry.alive = true;
      if (entry.hullRevision !== ship.hullRevision) {
        updateHullDimensions(entry, ship);
      }

      const simCos = Math.cos(ship.rotationRad);
      const simSin = Math.sin(ship.rotationRad);
      const sternX = ship.x_M + simCos * entry.sternOffset_M;
      const sternY = ship.y_M + simSin * entry.sternOffset_M;
      entry.buffer.record(
        sternX, sternY, simCos, simSin, ship.speed_MS,
        state.simTimeS, entry.halfBeam_M, maxSamples,
      );

      const fwdSpeed = computeForwardSpeed(ship.vx_MS, ship.vy_MS, simCos, simSin);
      if (fwdSpeed > 1.8) {
        const drawX = ship.x_M - ship.vx_MS * lagS;
        const drawY = ship.y_M - ship.vy_MS * lagS;
        if (camBounds !== undefined && !isCircleVisible(camBounds, drawX, drawY, Math.max(24, entry.bowOffset_M + 12))) continue;
        const drawRot = ship.rotationRad - ship.angvelRadS * lagS;
        const cos = Math.cos(drawRot);
        const sin = Math.sin(drawRot);
        const px = -sin;
        const py = cos;
        const bx = drawX + cos * (entry.bowOffset_M + 0.35);
        const by = drawY + sin * (entry.bowOffset_M + 0.35);
        const bowSpread = entry.halfBeam_M * 1.1;
        const bowBack = Math.min(4.2, 1.4 + fwdSpeed * 0.15);
        const bowAlpha = Math.min(0.36, (fwdSpeed - 1.5) * 0.035);

        g.moveTo(bx - cos * bowBack + px * bowSpread, by - sin * bowBack + py * bowSpread);
        g.lineTo(bx, by);
        g.lineTo(bx - cos * bowBack - px * bowSpread, by - sin * bowBack - py * bowSpread);
        g.stroke({ width: 0.28, color: 0xe0f2fe, alpha: bowAlpha, cap: 'butt', join: 'bevel' });
      }
    }

    for (const [id, entry] of this.shipWakes.entries()) {
      if (!entry.alive && !entry.buffer.hasLiveSamples(state.simTimeS, maxAgeS)) {
        this.shipWakes.delete(id);
        continue;
      }
      const sampleCount = entry.buffer.getSampleCount(maxSamples);
      if (camBounds !== undefined && sampleCount > 0) {
        const off0 = entry.buffer.getSlotOffset(0);
        const offL = entry.buffer.getSlotOffset(sampleCount - 1);
        const x0 = entry.buffer.data[off0] ?? 0; const y0 = entry.buffer.data[off0 + 1] ?? 0;
        const xL = entry.buffer.data[offL] ?? 0; const yL = entry.buffer.data[offL + 1] ?? 0;
        if (!isCircleVisible(camBounds, (x0 + xL) * 0.5, (y0 + yL) * 0.5, Math.hypot(x0 - xL, y0 - yL) * 0.5 + 24)) continue;
      }
      this.drawWakeEntry(g, entry, state.simTimeS, maxSamples, maxAgeS);
    }
  }

  private drawWakeEntry(
    g: Graphics,
    entry: ShipWakeEntry,
    simTimeS: number,
    maxSamples: number,
    maxAgeS: number,
  ): void {
    const count = entry.buffer.getSampleCount(maxSamples);
    if (count < 2) return;
    const data = entry.buffer.data;
    const times = entry.buffer.times;
    const tint = entry.wakeTint;

    for (let bucket = 0; bucket < BUCKET_COUNT; bucket += 1) {
      const minAge = (bucket / BUCKET_COUNT) * maxAgeS;
      const maxAge = ((bucket + 1) / BUCKET_COUNT) * maxAgeS;
      const bucketFade = BUCKET_ALPHAS[bucket] ?? 0.12;
      let hasWash = false;

      g.beginPath();
      for (let k = 0; k < count - 1; k += 1) {
        const idxA = entry.buffer.getSlotIndex(k);
        const idxB = entry.buffer.getSlotIndex(k + 1);
        const offA = idxA * 7;
        const offB = idxB * 7;
        const tA = times[idxA] ?? 0;
        const tB = times[idxB] ?? 0;
        const xA = data[offA] ?? 0; const yA = data[offA + 1] ?? 0;
        const xB = data[offB] ?? 0; const yB = data[offB + 1] ?? 0;
        if (!isWakeSegmentContinuous(xA, yA, tA, xB, yB, tB)) continue;
        const ageA = Math.max(0, simTimeS - tA);
        if (ageA < minAge || ageA >= maxAge) continue;
        const ageB = Math.max(0, simTimeS - tB);
        if (ageB >= maxAgeS) continue;

        const dxA = data[offA + 2] ?? 1; const dyA = data[offA + 3] ?? 0;
        const spdA = data[offA + 4] ?? 0; const beamA = data[offA + 6] ?? 1;

        const dxB = data[offB + 2] ?? 1; const dyB = data[offB + 3] ?? 0;
        const spdB = data[offB + 4] ?? 0; const beamB = data[offB + 6] ?? 1;

        computeKelvinWakePoint(spdA, ageA, maxAgeS, beamA, this.metricsA);
        computeKelvinWakePoint(spdB, ageB, maxAgeS, beamB, this.metricsB);

        const pxA = -dyA; const pyA = dxA;
        const pxB = -dyB; const pyB = dxB;
        const wA = this.metricsA.washHalfWidth_M;
        const wB = this.metricsB.washHalfWidth_M;

        // Non-overlapping tiled quad strip for turbulent stern wash
        g.moveTo(xA + pxA * wA, yA + pyA * wA);
        g.lineTo(xB + pxB * wB, yB + pyB * wB);
        g.lineTo(xB - pxB * wB, yB - pyB * wB);
        g.lineTo(xA - pxA * wA, yA - pyA * wA);
        g.closePath();
        hasWash = true;
      }
      if (hasWash) {
        g.fill({ color: tint, alpha: bucketFade * 0.14 });
      }

      let hasArms = false;
      g.beginPath();
      for (const side of [1, -1] as const) {
        let penDown = false;
        for (let k = 0; k < count - 1; k += 1) {
          const idxA = entry.buffer.getSlotIndex(k);
          const idxB = entry.buffer.getSlotIndex(k + 1);
          const offA = idxA * 7;
          const offB = idxB * 7;
          const tA = times[idxA] ?? 0;
          const tB = times[idxB] ?? 0;
          const xA = data[offA] ?? 0; const yA = data[offA + 1] ?? 0;
          const xB = data[offB] ?? 0; const yB = data[offB + 1] ?? 0;
          if (!isWakeSegmentContinuous(xA, yA, tA, xB, yB, tB)) { penDown = false; continue; }
          const ageA = Math.max(0, simTimeS - tA);
          const ageB = Math.max(0, simTimeS - tB);
          if (ageA < minAge || ageA >= maxAge || ageB >= maxAgeS) { penDown = false; continue; }

          const dxB = data[offB + 2] ?? 1; const dyB = data[offB + 3] ?? 0;
          const spdB = data[offB + 4] ?? 0; const beamB = data[offB + 6] ?? 1;
          computeKelvinWakePoint(spdB, ageB, maxAgeS, beamB, this.metricsB);
          const pxB = -dyB * side; const pyB = dxB * side;
          const latB = this.metricsB.lateral_M;

          if (!penDown) {
            const dxA = data[offA + 2] ?? 1; const dyA = data[offA + 3] ?? 0;
            const spdA = data[offA + 4] ?? 0; const beamA = data[offA + 6] ?? 1;
            computeKelvinWakePoint(spdA, ageA, maxAgeS, beamA, this.metricsA);
            const pxA = -dyA * side; const pyA = dxA * side;
            g.moveTo(xA + pxA * this.metricsA.lateral_M, yA + pyA * this.metricsA.lateral_M);
            penDown = true;
          }
          g.lineTo(xB + pxB * latB, yB + pyB * latB);
          hasArms = true;
        }
      }
      if (hasArms) {
        g.stroke({ width: 0.28 + bucket * 0.08, color: 0xe0f2fe, alpha: bucketFade * 0.28, cap: 'butt', join: 'bevel' });
      }
    }
  }

  destroy(): void {
    this.shipWakes.clear();
    this.rootLayer.destroy({ children: true, context: true });
  }
}
