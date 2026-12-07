import { Container, Graphics } from 'pixi.js';
import { CELL_SIZE_M, FIXED_DT } from '../sim/constants';
import type { ReadonlyDebrisView } from '../sim/debris';
import { drawBlockGeometry, drawTurretBarrel } from './vectorShapes';

interface DebrisVisualEntry {
  readonly graphics: Graphics;
  renderedRevision: number;
}

const SINK_TINT_COLOR = 0x0f3b4c;

function lerpTint(darkColor: number, lightColor: number, t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  const r0 = (darkColor >> 16) & 0xff;
  const g0 = (darkColor >> 8) & 0xff;
  const b0 = darkColor & 0xff;
  const r1 = (lightColor >> 16) & 0xff;
  const g1 = (lightColor >> 8) & 0xff;
  const b1 = lightColor & 0xff;
  const r = Math.round(r0 + (r1 - r0) * clamped);
  const g = Math.round(g0 + (g1 - g0) * clamped);
  const b = Math.round(b0 + (b1 - b0) * clamped);
  return (r << 16) | (g << 8) | b;
}

/**
 * Cached Graphics renderer for fractured sinking DebrisChunks with sub-tick
 * velocity interpolation, water-depth darkening tint, and subtle sink squash.
 */
export class DebrisRenderer {
  readonly layer = new Container();
  private readonly visuals = new Map<number, DebrisVisualEntry>();
  private readonly activeIds = new Set<number>();

  render(debris: readonly ReadonlyDebrisView[], alpha: number): void {
    const active = this.activeIds;
    active.clear();
    const halfM = CELL_SIZE_M * 0.5;
    const lagS = (1 - alpha) * FIXED_DT;

    for (let i = 0; i < debris.length; i += 1) {
      const chunk = debris[i];
      if (chunk === undefined) continue;
      active.add(chunk.id);
      let entry = this.visuals.get(chunk.id);
      if (entry === undefined) {
        const graphics = new Graphics();
        entry = { graphics, renderedRevision: -1 };
        this.visuals.set(chunk.id, entry);
        this.layer.addChild(graphics);
      }
      if (entry.renderedRevision !== chunk.revision) {
        const g = entry.graphics;
        g.clear();
        for (let b = 0; b < chunk.blocks.length; b += 1) {
          const blk = chunk.blocks[b];
          if (blk === undefined || !blk.alive) continue;
          drawBlockGeometry(
            g, blk.def, blk.rotation, blk.localX_M, blk.localY_M, halfM,
            0.78, 0x94a3b8, 0.1, { hpRatio: blk.hp / blk.def.maxHp },
          );
          if (blk.def.category === 'turret') {
            drawTurretBarrel(g, blk.def, blk.localX_M, blk.localY_M, blk.rotation * (Math.PI * 0.5), 0.78);
          }
        }
        entry.renderedRevision = chunk.revision;
      }

      const fade = chunk.fadeAlpha;
      entry.graphics.position.set(chunk.x_M - chunk.vx_MS * lagS, chunk.y_M - chunk.vy_MS * lagS);
      entry.graphics.rotation = chunk.rotationRad - chunk.angvelRadS * lagS;
      entry.graphics.alpha = fade;
      entry.graphics.tint = lerpTint(SINK_TINT_COLOR, 0xffffff, fade);
      entry.graphics.scale.set(1, 0.78 + 0.22 * fade);
    }

    for (const [id, entry] of this.visuals.entries()) {
      if (!active.has(id)) {
        this.layer.removeChild(entry.graphics);
        entry.graphics.destroy();
        this.visuals.delete(id);
      }
    }
  }

  resetCaches(): void {
    for (const entry of this.visuals.values()) {
      this.layer.removeChild(entry.graphics);
      entry.graphics.destroy();
    }
    this.visuals.clear();
  }

  destroy(): void {
    this.resetCaches();
    this.layer.destroy({ children: true });
  }
}
