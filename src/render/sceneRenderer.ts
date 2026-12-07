import { BlurFilter, Container, Text, TextStyle } from 'pixi.js';
import { DEFAULT_GRAPHICS_SETTINGS, type GraphicsSettings } from '../schemas/graphicsSettings';
import type { ReadonlyWorldState } from '../sim/worldTypes';
import { CombatRenderer } from './combatRenderer';
import { QUALITY_PROFILES } from './qualityProfiles';
import { ShipRenderer } from './shipRenderer';
import type { Viewport } from './viewport';

/**
 * Unified world & overlay scene coordinator. Owns ShipRenderer, CombatRenderer,
 * drop-shadow layer filtering, render-only interpolation clamping, and F1 debug/FPS readout.
 */
export class SceneRenderer {
  private readonly viewport: Viewport;
  private readonly shadowLayer = new Container();
  private readonly shadowBlurFilter = new BlurFilter({ strength: 4, quality: 2 });
  readonly shipRenderer: ShipRenderer;
  readonly combatRenderer: CombatRenderer;
  private readonly fpsText: Text;

  private settings: GraphicsSettings;
  private debugEnabled = false;
  private visible = false;
  private lastFrameMs = 0;
  private emaFrameMs = 16.67;
  private fpsUpdateCooldownS = 0;

  constructor(viewport: Viewport, initialSettings: GraphicsSettings = DEFAULT_GRAPHICS_SETTINGS) {
    this.viewport = viewport;
    this.settings = initialSettings;
    this.shipRenderer = new ShipRenderer(viewport.worldLayer, this.shadowLayer);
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
    this.shipRenderer.setVisible(visible);
    this.combatRenderer.setVisible(visible);
    this.fpsText.visible = visible && this.debugEnabled;
    this.viewport.setGridVisible(visible && this.debugEnabled);
  }

  applySettings(settings: GraphicsSettings): void {
    this.settings = settings;
    const profile = QUALITY_PROFILES[settings.quality];
    this.shadowLayer.filters = profile.shadowBlur ? [this.shadowBlurFilter] : [];
    this.shipRenderer.setColorblindTeams(settings.colorblindTeams);
  }

  getSettings(): GraphicsSettings {
    return this.settings;
  }

  resetCaches(): void {
    this.shipRenderer.resetCaches();
  }

  render(state: ReadonlyWorldState, alpha: number): void {
    const effectiveAlpha = state.paused ? 1 : Math.max(0, Math.min(1, alpha));
    this.shipRenderer.render(state, effectiveAlpha);
    this.combatRenderer.render(state, effectiveAlpha);
    if (this.debugEnabled && this.visible) {
      this.updateFpsReadout(state);
    }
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
    this.shadowLayer.filters = [];
    this.shadowBlurFilter.destroy();
    this.combatRenderer.destroy();
    this.shipRenderer.destroy();
  }
}
