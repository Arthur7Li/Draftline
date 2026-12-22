import { BlurFilter, Container, Text, TextStyle } from 'pixi.js';
import type { CoopOverlayData } from '../net/clientWorldState';
import { DEFAULT_GRAPHICS_SETTINGS, type GraphicsSettings } from '../schemas/graphicsSettings';
import type { ReadonlyWorldState } from '../sim/worldTypes';
import { CameraTrauma } from './cameraTrauma';
import { computeCameraBounds, createCameraBounds } from './cameraBounds';
import { CombatRenderer } from './combatRenderer';
import { CoopOverlayRenderer } from './coopOverlayRenderer';
import { createEnvironmentFrameState, evaluateEnvironment, type EnvironmentFrameState } from './environment';
import { DamageEmitter } from './fx/damageEmitter';
import { FxSystem } from './fx/fxSystem';
import { OilSlickRenderer } from './fx/oilSlickRenderer';
import { TrailRenderer } from './fx/trailRenderer';
import { QUALITY_PROFILES } from './qualityProfiles';
import { SceneEventDrainer, type SceneEventConsumerDeps } from './sceneEvents';
import { ShipRenderer } from './shipRenderer';
import { TacticalOverlayRenderer } from './tacticalOverlay';
import { TerrainRenderer } from './terrainRenderer';
import type { Viewport } from './viewport';
import { WakeRenderer } from './wakeRenderer';
import { WaterMesh } from './water/waterMesh';
import { WeatherOverlay } from './weatherOverlay';

/**
 * Unified world & overlay scene coordinator. Owns WaterMesh, TerrainRenderer, WakeRenderer,
 * OilSlickRenderer, TrailRenderer, ShipRenderer, DamageEmitter, FxSystem, CombatRenderer,
 * CameraTrauma, split shadow layers, interpolation clamping, and F1 FPS readout.
 */
export class SceneRenderer {
  private readonly viewport: Viewport;
  private readonly terrainShadowLayer = new Container();
  private readonly shipShadowLayer = new Container();
  private readonly terrainBlurFilter = new BlurFilter({ strength: 5, quality: 1, resolution: 0.25 });
  private readonly shipBlurFilter = new BlurFilter({ strength: 4, quality: 1, resolution: 0.25 });
  readonly waterMesh: WaterMesh;
  readonly terrainRenderer: TerrainRenderer;
  readonly wakeRenderer: WakeRenderer;
  readonly oilSlickRenderer: OilSlickRenderer;
  readonly trailRenderer: TrailRenderer;
  readonly shipRenderer: ShipRenderer;
  private readonly damageEmitter: DamageEmitter;
  readonly fxSystem: FxSystem;
  readonly combatRenderer: CombatRenderer;
  readonly tacticalOverlay: TacticalOverlayRenderer;
  readonly coopOverlayRenderer: CoopOverlayRenderer;
  private readonly cameraTrauma = new CameraTrauma();
  private readonly shakeOut = { dxM: 0, dyM: 0, zoomMult: 1 };
  private readonly envState = createEnvironmentFrameState();
  private readonly eventDrainer = new SceneEventDrainer();
  private readonly camBounds = createCameraBounds();
  private readonly eventDeps: SceneEventConsumerDeps;
  private readonly weatherOverlay: WeatherOverlay;
  private readonly fpsText: Text;

  private settings: GraphicsSettings;
  private debugEnabled = false;
  private visible = false;
  private lastFrameMs = 0;
  private emaFrameMs = 16.67;
  private fpsUpdateCooldownS = 0;
  private lastSimTimeS = -1;

  constructor(viewport: Viewport, initialSettings: GraphicsSettings = DEFAULT_GRAPHICS_SETTINGS) {
    this.viewport = viewport;
    this.settings = initialSettings;
    this.waterMesh = new WaterMesh(viewport.backgroundLayer);
    viewport.worldLayer.addChild(this.terrainShadowLayer);
    this.terrainRenderer = new TerrainRenderer(viewport.worldLayer, this.terrainShadowLayer);
    this.wakeRenderer = new WakeRenderer(viewport.worldLayer);
    this.oilSlickRenderer = new OilSlickRenderer();
    viewport.worldLayer.addChild(this.oilSlickRenderer.layer);
    this.trailRenderer = new TrailRenderer();
    viewport.worldLayer.addChild(this.trailRenderer.waterLayer);
    this.shipRenderer = new ShipRenderer(viewport.worldLayer, this.shipShadowLayer);
    this.damageEmitter = new DamageEmitter(initialSettings.quality);
    viewport.worldLayer.addChild(this.trailRenderer.airLayer);
    this.fxSystem = new FxSystem(viewport.worldLayer, initialSettings.quality);
    this.combatRenderer = new CombatRenderer(viewport.worldLayer);
    this.tacticalOverlay = new TacticalOverlayRenderer(viewport.worldLayer, viewport.screenOverlayLayer);
    this.coopOverlayRenderer = new CoopOverlayRenderer(viewport.worldLayer, viewport.screenOverlayLayer);
    this.weatherOverlay = new WeatherOverlay(viewport.screenOverlayLayer);

    this.fpsText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'JetBrains Mono Variable',
        fontSize: 12,
        fill: 0x67e8f9,
        stroke: { color: 0x020617, width: 3 },
      }),
    });
    this.fpsText.position.set(348, 16);
    this.fpsText.visible = false;
    viewport.screenOverlayLayer.addChild(this.fpsText);
    this.eventDeps = {
      fxSystem: this.fxSystem,
      trailRenderer: this.trailRenderer,
      oilSlickRenderer: this.oilSlickRenderer,
      damageEmitter: this.damageEmitter,
      shipRenderer: this.shipRenderer,
      cameraTrauma: this.cameraTrauma,
      viewport: this.viewport,
    };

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

  isRangeRingsEnabled(): boolean { return this.tacticalOverlay.isRangeRingsEnabled(); }
  toggleRangeRings(): boolean { return this.tacticalOverlay.toggleRangeRings(); }

  setVisible(visible: boolean): void {
    this.visible = visible;
    this.waterMesh.setVisible(visible);
    this.terrainRenderer.setVisible(visible);
    this.wakeRenderer.setVisible(visible);
    this.oilSlickRenderer.setVisible(visible);
    this.trailRenderer.setVisible(visible);
    this.shipRenderer.setVisible(visible);
    this.fxSystem.setVisible(visible);
    this.combatRenderer.setVisible(visible);
    this.tacticalOverlay.setVisible(visible);
    this.coopOverlayRenderer.setVisible(visible);
    this.weatherOverlay.setVisible(visible);
    this.fpsText.visible = visible && this.debugEnabled;
    this.viewport.setGridVisible(visible && this.debugEnabled);
    if (!visible) {
      this.cameraTrauma.reset();
      this.viewport.setShakeOffset(0, 0, 1);
    }
  }

  applySettings(settings: GraphicsSettings): void {
    this.settings = settings;
    const profile = QUALITY_PROFILES[settings.quality];
    this.terrainShadowLayer.filters = profile.shadowBlur ? [this.terrainBlurFilter] : [];
    this.shipShadowLayer.filters = profile.shadowBlur ? [this.shipBlurFilter] : [];
    this.wakeRenderer.setQuality(settings.quality);
    this.trailRenderer.setQuality(settings.quality);
    this.damageEmitter.setQuality(settings.quality);
    this.fxSystem.setQuality(settings.quality);
    this.cameraTrauma.setEnabled(profile.shakeScale > 0 && !settings.reduceMotion);
    this.terrainRenderer.setColorblindTeams(settings.colorblindTeams);
    this.shipRenderer.setColorblindTeams(settings.colorblindTeams);
    this.combatRenderer.setColorblindTeams(settings.colorblindTeams);
    this.tacticalOverlay.setColorblindTeams(settings.colorblindTeams);
  }

  getSettings(): GraphicsSettings {
    return this.settings;
  }

  getEnvironmentState(): Readonly<EnvironmentFrameState> {
    return this.envState;
  }

  resetCaches(): void {
    this.eventDrainer.reset();
    this.lastSimTimeS = -1;
    this.envState.lightningTriggerId = 0;
    this.envState.lightningFlash = 0;
    this.waterMesh.resetCaches();
    this.terrainRenderer.resetCaches();
    this.wakeRenderer.resetCaches();
    this.oilSlickRenderer.resetCaches();
    this.trailRenderer.resetCaches();
    this.shipRenderer.resetCaches();
    this.damageEmitter.resetCaches();
    this.fxSystem.resetCaches();
    this.tacticalOverlay.resetCaches();
    this.coopOverlayRenderer.resetCaches();
    this.cameraTrauma.reset();
    this.viewport.setShakeOffset(0, 0, 1);
  }

  syncEventCursor(latestSeq: number): void {
    this.eventDrainer.syncCursorToLatest(latestSeq);
  }

  render(state: ReadonlyWorldState, alpha: number, coopOverlay?: CoopOverlayData | null): void {
    const effectiveAlpha = state.paused ? 1 : Math.max(0, Math.min(1, alpha));
    const dtSim = this.lastSimTimeS >= 0 && state.simTimeS >= this.lastSimTimeS
      ? Math.min(0.1, state.simTimeS - this.lastSimTimeS)
      : 0;
    if (state.simTimeS < this.lastSimTimeS) {
      this.cameraTrauma.reset();
      this.damageEmitter.resetCaches();
      this.oilSlickRenderer.resetCaches();
      this.wakeRenderer.resetCaches();
      this.trailRenderer.resetCaches();
    }
    this.lastSimTimeS = state.simTimeS;

    const preCam = this.viewport.getCameraView();
    computeCameraBounds(preCam, 64, this.camBounds);
    this.eventDrainer.drain(state, this.eventDeps, this.camBounds);
    this.cameraTrauma.step(dtSim, preCam.pixelsPerMeter, state.paused, this.shakeOut);
    this.viewport.setShakeOffset(this.shakeOut.dxM, this.shakeOut.dyM, this.shakeOut.zoomMult);

    evaluateEnvironment(
      this.settings.environment,
      state.mode,
      state.simTimeS,
      this.settings.reduceMotion,
      this.envState,
    );
    const renderCam = this.viewport.getRenderCameraView();
    computeCameraBounds(renderCam, 80, this.camBounds);
    const shadowAlpha = Math.min(1, this.envState.shadowAlpha / 0.34);
    this.shipShadowLayer.alpha = shadowAlpha;
    this.terrainShadowLayer.alpha = shadowAlpha;
    this.waterMesh.update(state, renderCam, this.settings.quality, this.envState);
    this.terrainRenderer.render(state, this.camBounds);
    this.wakeRenderer.render(state, effectiveAlpha, this.camBounds);
    this.oilSlickRenderer.render(state.simTimeS);
    this.trailRenderer.render(state, this.camBounds);
    this.shipRenderer.render(state, effectiveAlpha, this.camBounds);
    this.damageEmitter.step(state, effectiveAlpha, this.fxSystem, this.camBounds);
    this.fxSystem.step(state.simTimeS);
    this.combatRenderer.render(state, effectiveAlpha, this.camBounds);
    this.tacticalOverlay.render(state, renderCam, effectiveAlpha, this.camBounds);
    this.coopOverlayRenderer.render(state, renderCam, coopOverlay ?? null);
    this.weatherOverlay.render(
      this.envState,
      renderCam.viewportWidthPx,
      renderCam.viewportHeightPx,
      state.simTimeS,
      this.settings.quality,
    );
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
    this.weatherOverlay.destroy();
    this.viewport.screenOverlayLayer.removeChild(this.fpsText);
    this.fpsText.destroy();
    this.terrainShadowLayer.filters = [];
    this.shipShadowLayer.filters = [];
    this.terrainBlurFilter.destroy();
    this.shipBlurFilter.destroy();
    this.combatRenderer.destroy();
    this.tacticalOverlay.destroy();
    this.coopOverlayRenderer.destroy();
    this.fxSystem.destroy();
    this.shipRenderer.destroy();
    this.trailRenderer.destroy();
    this.oilSlickRenderer.destroy();
    this.wakeRenderer.destroy();
    this.terrainRenderer.destroy();
    this.waterMesh.destroy();
    this.terrainShadowLayer.destroy();
  }
}
