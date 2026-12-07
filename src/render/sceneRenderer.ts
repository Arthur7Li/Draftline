import { BlurFilter, Container, Text, TextStyle } from 'pixi.js';
import { DEFAULT_GRAPHICS_SETTINGS, type GraphicsSettings } from '../schemas/graphicsSettings';
import type { ReadonlyWorldState } from '../sim/worldTypes';
import { CombatRenderer } from './combatRenderer';
import { FxSystem } from './fx/fxSystem';
import { TrailRenderer } from './fx/trailRenderer';
import { QUALITY_PROFILES } from './qualityProfiles';
import { ShipRenderer } from './shipRenderer';
import { TerrainRenderer } from './terrainRenderer';
import type { Viewport } from './viewport';
import { WakeRenderer } from './wakeRenderer';
import { WaterMesh } from './water/waterMesh';

/**
 * Unified world & overlay scene coordinator. Owns WaterMesh, TerrainRenderer, WakeRenderer,
 * TrailRenderer (underwater/airband), ShipRenderer, FxSystem, CombatRenderer, split shadow layers,
 * interpolation clamping, and F1 FPS readout.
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
  readonly trailRenderer: TrailRenderer;
  readonly shipRenderer: ShipRenderer;
  readonly fxSystem: FxSystem;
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
    this.trailRenderer = new TrailRenderer();
    viewport.worldLayer.addChild(this.trailRenderer.waterLayer);
    this.shipRenderer = new ShipRenderer(viewport.worldLayer, this.shipShadowLayer);
    viewport.worldLayer.addChild(this.trailRenderer.airLayer);
    this.fxSystem = new FxSystem(viewport.worldLayer, initialSettings.quality);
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
    this.trailRenderer.setVisible(visible);
    this.shipRenderer.setVisible(visible);
    this.fxSystem.setVisible(visible);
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
    this.trailRenderer.setQuality(settings.quality);
    this.fxSystem.setQuality(settings.quality);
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
    this.trailRenderer.resetCaches();
    this.shipRenderer.resetCaches();
    this.fxSystem.resetCaches();
  }

  render(state: ReadonlyWorldState, alpha: number): void {
    const effectiveAlpha = state.paused ? 1 : Math.max(0, Math.min(1, alpha));
    this.drainVisualEvents(state);
    this.waterMesh.update(state, this.viewport.getCameraView(), this.settings.quality);
    this.terrainRenderer.render(state);
    this.wakeRenderer.render(state, effectiveAlpha);
    this.trailRenderer.render(state);
    this.shipRenderer.render(state, effectiveAlpha);
    this.fxSystem.step(state.simTimeS);
    this.combatRenderer.render(state, effectiveAlpha);
    if (this.debugEnabled && this.visible) {
      this.updateFpsReadout(state);
    }
  }

  private drainVisualEvents(state: ReadonlyWorldState): void {
    const ring = state.visualEvents;
    if (ring.latestSeq < this.lastVisualSeq) {
      this.lastVisualSeq = 0;
      this.fxSystem.resetCaches();
      this.trailRenderer.resetCaches();
    }
    if (ring.latestSeq === this.lastVisualSeq) return;
    const startSeq = Math.max(this.lastVisualSeq + 1, ring.latestSeq - ring.capacity + 1);
    for (let seq = startSeq; seq <= ring.latestSeq; seq += 1) {
      const ev = ring.entries[seq % ring.capacity];
      if (ev === undefined || ev.seq !== seq) continue;
      this.fxSystem.emitEvent(ev);
      if (ev.kind === 'muzzle' && ev.shipId >= 0) {
        for (let s = 0; s < state.ships.length; s += 1) {
          const ship = state.ships[s];
          if (ship !== undefined && ship.id === ev.shipId) {
            this.shipRenderer.triggerMuzzleRecoil(ship, ev.x_M, ev.y_M, state.simTimeS);
            break;
          }
        }
      }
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
    this.fxSystem.destroy();
    this.shipRenderer.destroy();
    this.trailRenderer.destroy();
    this.wakeRenderer.destroy();
    this.terrainRenderer.destroy();
    this.waterMesh.destroy();
    this.terrainShadowLayer.destroy();
  }
}
