import { BlurFilter, Container, Text, TextStyle } from 'pixi.js';
import { DEFAULT_GRAPHICS_SETTINGS, type GraphicsSettings } from '../schemas/graphicsSettings';
import type { ReadonlyVisualEventRing } from '../sim/visualEvents';
import type { ReadonlyWorldState } from '../sim/worldTypes';
import { CombatRenderer } from './combatRenderer';
import { QUALITY_PROFILES } from './qualityProfiles';
import { ShipRenderer } from './shipRenderer';
import { TerrainRenderer } from './terrainRenderer';
import type { Viewport } from './viewport';
import { WakeRenderer } from './wakeRenderer';
import { WaterMesh } from './water/waterMesh';

/**
 * Unified world & overlay scene coordinator. Owns WaterMesh, TerrainRenderer, WakeRenderer,
 * ShipRenderer, CombatRenderer, split shadow layers, interpolation clamping, and F1 FPS readout.
 */
export class SceneRenderer {
  private readonly viewport: Viewport;
  private readonly terrainShadowLayer = new Container();
  private readonly shipShadowLayer = new Container();
  private readonly terrainBlurFilter = new BlurFilter({ strength: 5, quality: 2 });
  private readonly shipBlurFilter = new BlurFilter({ strength: 4, quality: 2 });
  readonly waterMesh: WaterMesh;
  readonly terrainRenderer: TerrainRenderer;
  readonly wakeRenderer: WakeRenderer;
  readonly shipRenderer: ShipRenderer;
  readonly combatRenderer: CombatRenderer;
  private readonly fpsText: Text;

  private settings: GraphicsSettings;
  private debugEnabled = false;
  private visible = false;
  private lastFrameMs = 0;
  private emaFrameMs = 16.67;
  private fpsUpdateCooldownS = 0;
  private lastVisualSeq = 0;

  constructor(viewport: Viewport, initialSettings: GraphicsSettings = DEFAULT_GRAPHICS_SETTINGS) {
    this.viewport = viewport;
    this.settings = initialSettings;
    this.waterMesh = new WaterMesh(viewport.backgroundLayer);
    viewport.worldLayer.addChild(this.terrainShadowLayer);
    this.terrainRenderer = new TerrainRenderer(viewport.worldLayer, this.terrainShadowLayer);
    this.wakeRenderer = new WakeRenderer(viewport.worldLayer);
    this.shipRenderer = new ShipRenderer(viewport.worldLayer, this.shipShadowLayer);
    this.combatRenderer = new CombatRenderer(viewport.worldLayer);

    this.fpsText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'monospace',
        fontSize: 12,
        fill: 0x67e8f9,
        stroke: { color: 0x020617, width: 3 },
      }),
    });
    this.fpsText.position.set(348, 16);
    this.fpsText.visible = false;
    viewport.screenOverlayLayer.addChild(this.fpsText);

    this.applySettings(initialSettings);
    this.setDebugEnabled(false);
    this.setVisible(false);
  }

  isDebugEnabled(): boolean {
    return this.debugEnabled;
  }

  setDebugEnabled(enabled: boolean): void {
    this.debugEnabled = enabled;
    this.shipRenderer.setDebugEnabled(enabled);
    this.combatRenderer.setDebugEnabled(enabled);
    this.fpsText.visible = enabled && this.visible;
    this.viewport.setGridVisible(enabled && this.visible);
    if (!enabled) {
      this.lastFrameMs = 0;
      this.fpsText.text = '';
    }
  }

  toggleDebug(): boolean {
    this.setDebugEnabled(!this.debugEnabled);
    return this.debugEnabled;
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    this.waterMesh.setVisible(visible);
    this.terrainRenderer.setVisible(visible);
    this.wakeRenderer.setVisible(visible);
    this.shipRenderer.setVisible(visible);
    this.combatRenderer.setVisible(visible);
    this.fpsText.visible = visible && this.debugEnabled;
    this.viewport.setGridVisible(visible && this.debugEnabled);
  }

  applySettings(settings: GraphicsSettings): void {
    this.settings = settings;
    const profile = QUALITY_PROFILES[settings.quality];
    this.terrainShadowLayer.filters = profile.shadowBlur ? [this.terrainBlurFilter] : [];
    this.shipShadowLayer.filters = profile.shadowBlur ? [this.shipBlurFilter] : [];
    this.wakeRenderer.setQuality(settings.quality);
    this.terrainRenderer.setColorblindTeams(settings.colorblindTeams);
    this.shipRenderer.setColorblindTeams(settings.colorblindTeams);
  }

  getSettings(): GraphicsSettings {
    return this.settings;
  }

  resetCaches(): void {
    this.lastVisualSeq = 0;
    this.waterMesh.resetCaches();
    this.terrainRenderer.resetCaches();
    this.wakeRenderer.resetCaches();
    this.shipRenderer.resetCaches();
  }

  render(state: ReadonlyWorldState, alpha: number): void {
    const effectiveAlpha = state.paused ? 1 : Math.max(0, Math.min(1, alpha));
    this.syncVisualCursor(state.visualEvents);
    this.waterMesh.update(state, this.viewport.getCameraView(), this.settings.quality);
    this.terrainRenderer.render(state);
    this.wakeRenderer.render(state, effectiveAlpha);
    this.shipRenderer.render(state, effectiveAlpha);
    this.combatRenderer.render(state, effectiveAlpha);
    if (this.debugEnabled && this.visible) {
      this.updateFpsReadout(state);
    }
  }

  private syncVisualCursor(ring: ReadonlyVisualEventRing): void {
    if (ring.latestSeq < this.lastVisualSeq) {
      this.lastVisualSeq = ring.latestSeq;
      return;
    }
    this.lastVisualSeq = ring.latestSeq;
  }

  private updateFpsReadout(state: ReadonlyWorldState): void {
    const now = performance.now();
    if (this.lastFrameMs > 0) {
      const dtMs = Math.min(250, Math.max(0.5, now - this.lastFrameMs));
      this.emaFrameMs = this.emaFrameMs * 0.9 + dtMs * 0.1;
      this.fpsUpdateCooldownS -= dtMs * 0.001;
      if (this.fpsUpdateCooldownS <= 0) {
        const fps = Math.round(1000 / this.emaFrameMs);
        this.fpsText.text = `FPS ${fps} (${this.emaFrameMs.toFixed(1)} ms) | Ships ${state.ships.length} | Proj ${state.projectiles.length} | ${this.settings.quality.toUpperCase()}`;
        this.fpsUpdateCooldownS = 0.2;
      }
    }
    this.lastFrameMs = now;
  }

  destroy(): void {
    this.viewport.screenOverlayLayer.removeChild(this.fpsText);
    this.fpsText.destroy();
    this.terrainShadowLayer.filters = [];
    this.shipShadowLayer.filters = [];
    this.terrainBlurFilter.destroy();
    this.shipBlurFilter.destroy();
    this.combatRenderer.destroy();
    this.shipRenderer.destroy();
    this.wakeRenderer.destroy();
    this.terrainRenderer.destroy();
    this.waterMesh.destroy();
    this.terrainShadowLayer.destroy();
  }
}
