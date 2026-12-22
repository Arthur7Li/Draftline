import { Application, Container, Graphics } from 'pixi.js';
import type { ReadonlyWorldState } from '../sim/worldTypes';
import { drawReferenceGrid } from './gridOverlay';

export interface ReadonlyCameraView {
  readonly centerX_M: number;
  readonly centerY_M: number;
  readonly pixelsPerMeter: number;
  readonly viewportWidthPx: number;
  readonly viewportHeightPx: number;
  readonly followEnabled: boolean;
}

const DEFAULT_PPM = 10;
const MIN_PPM = 0.60;
const MAX_PPM = 80;
const ZOOM_STEP_FACTOR = 1.12;
const PAN_THRESHOLD_PX = 3;
const EDGE_MARGIN_PX = 32;
const EDGE_PAN_SPEED_PX_S = 680;
const EDGE_DWELL_S = 0.1;

/** PixiJS v8 viewport: meter grid, origin axes, Follow/Free camera, edge pan & pointer routing. */
export class Viewport {
  private readonly app: Application;
  private readonly container: HTMLElement;
  private readonly gridGraphics: Graphics;
  readonly backgroundLayer: Container;
  readonly worldLayer: Container;
  readonly screenOverlayLayer: Container;
  private readonly resizeObserver: ResizeObserver;
  private centerX_M = 0;
  private centerY_M = 0;
  private maxPanX_M = 320;
  private maxPanY_M = 260;
  private pixelsPerMeter = DEFAULT_PPM;
  private followEnabled = true;
  private mode: 'skirmish' | 'drydock' = 'skirmish';
  private dirty = true;
  private destroyed = false;
  private panning = false;
  private panPointerId: number | null = null;
  private lastPanX = 0;
  private lastPanY = 0;
  private primaryFiring = false;
  private secondaryFiring = false;
  private cursorScreenX = 0;
  private cursorScreenY = 0;
  private hasCursor = false;
  private cursorOverCanvas = false;
  private edgeDwellS = 0;
  private onPrimaryFireChange: ((firing: boolean) => void) | null = null;
  private onSecondaryFireChange: ((firing: boolean) => void) | null = null;
  private onDebugBreakClick: ((worldX_M: number, worldY_M: number) => void) | null = null;
  private readonly cameraView = { centerX_M: 0, centerY_M: 0, pixelsPerMeter: DEFAULT_PPM, viewportWidthPx: 0, viewportHeightPx: 0, followEnabled: true };
  private readonly renderCameraView = { centerX_M: 0, centerY_M: 0, pixelsPerMeter: DEFAULT_PPM, viewportWidthPx: 0, viewportHeightPx: 0, followEnabled: true };
  private shakeX_M = 0;
  private shakeY_M = 0;
  private shakeZoomMult = 1;

  private constructor(app: Application, container: HTMLElement) {
    this.app = app;
    this.container = container;
    this.backgroundLayer = new Container();
    this.gridGraphics = new Graphics();
    this.gridGraphics.visible = false;
    this.worldLayer = new Container();
    this.screenOverlayLayer = new Container();
    this.app.stage.addChild(this.backgroundLayer, this.gridGraphics, this.worldLayer, this.screenOverlayLayer);
    this.resizeObserver = new ResizeObserver(() => { this.dirty = true; });
    this.resizeObserver.observe(this.container);

    const canvas = this.app.canvas;
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointercancel', this.onPointerUp);
    canvas.addEventListener('pointerleave', this.onPointerLeave);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    canvas.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('pointermove', this.onWindowPointerMove);
    window.addEventListener('blur', this.onWindowBlur);
    this.syncCameraView();
    this.syncWorldLayerTransform();
  }

  static async create(container: HTMLElement): Promise<Viewport> {
    const app = new Application();
    await app.init({ resizeTo: container, preference: 'webgl', antialias: true, autoStart: false, backgroundColor: 0x07111a, autoDensity: true, resolution: window.devicePixelRatio || 1 });
    container.appendChild(app.canvas);
    return new Viewport(app, container);
  }
  setPrimaryFireHandler(handler: ((firing: boolean) => void) | null): void { this.onPrimaryFireChange = handler; }
  setSecondaryFireHandler(handler: ((firing: boolean) => void) | null): void { this.onSecondaryFireChange = handler; }
  setDebugBreakHandler(handler: ((worldX_M: number, worldY_M: number) => void) | null): void { this.onDebugBreakClick = handler; }
  getCanvas(): HTMLCanvasElement { return this.app.canvas; }
  isCursorOverCanvas(): boolean { return this.cursorOverCanvas; }
  setGridVisible(visible: boolean): void { this.gridGraphics.visible = visible; if (visible) this.dirty = true; else this.gridGraphics.clear(); }
  private clampCenter(): void {
    const limX = this.mode === 'drydock' ? 120 : this.maxPanX_M;
    const limY = this.mode === 'drydock' ? 120 : this.maxPanY_M;
    this.centerX_M = Math.max(-limX, Math.min(limX, this.centerX_M));
    this.centerY_M = Math.max(-limY, Math.min(limY, this.centerY_M));
  }
  resetInteraction(): void {
    this.cursorOverCanvas = false; this.edgeDwellS = 0; this.panning = false; this.panPointerId = null; this.syncFireButtons(0);
  }
  renderBlank(): void { if (!this.destroyed) this.app.render(); }
  private syncFireButtons(buttons: number): void {
    const nextPrimary = (buttons & 1) !== 0;
    const nextSecondary = (buttons & 2) !== 0;
    if (nextPrimary !== this.primaryFiring) { this.primaryFiring = nextPrimary; this.onPrimaryFireChange?.(nextPrimary); }
    if (nextSecondary !== this.secondaryFiring) { this.secondaryFiring = nextSecondary; this.onSecondaryFireChange?.(nextSecondary); }
  }
  setMode(mode: 'skirmish' | 'drydock'): void {
    this.mode = mode; this.edgeDwellS = 0;
    if (mode === 'drydock') { this.resetInteraction(); this.setShakeOffset(0, 0, 1); }
  }
  setShakeOffset(dxM: number, dyM: number, zoomMult: number): void {
    if (Math.abs(this.shakeX_M - dxM) > 1e-6 || Math.abs(this.shakeY_M - dyM) > 1e-6 || Math.abs(this.shakeZoomMult - zoomMult) > 1e-6) {
      this.shakeX_M = dxM; this.shakeY_M = dyM; this.shakeZoomMult = zoomMult; this.dirty = true;
    }
  }
  setCamera(x_M: number, y_M: number, ppm: number, followEnabled: boolean): void {
    this.centerX_M = x_M;
    this.centerY_M = y_M;
    this.pixelsPerMeter = Math.min(MAX_PPM, Math.max(MIN_PPM, ppm));
    this.followEnabled = followEnabled;
    this.dirty = true;
    this.syncCameraView();
  }
  panByPixels(dxPx: number, dyPx: number): void {
    this.followEnabled = false;
    this.centerX_M -= dxPx / this.pixelsPerMeter; this.centerY_M -= dyPx / this.pixelsPerMeter;
    this.clampCenter(); this.dirty = true;
  }

  isFollowEnabled(): boolean { return this.followEnabled; }
  setFollowEnabled(enabled: boolean): void { this.followEnabled = enabled; this.syncCameraView(); }
  toggleFollow(): boolean { this.setFollowEnabled(!this.followEnabled); return this.followEnabled; }

  updateFollowTarget(worldX_M: number, worldY_M: number): void {
    if (!this.followEnabled || this.panning) return;
    if (Math.abs(this.centerX_M - worldX_M) > 1e-4 || Math.abs(this.centerY_M - worldY_M) > 1e-4) {
      this.centerX_M = worldX_M; this.centerY_M = worldY_M; this.dirty = true;
    }
  }

  getCursorWorldPosition(): { readonly worldX_M: number; readonly worldY_M: number } | null {
    return this.hasCursor ? { worldX_M: this.screenToWorldX(this.cursorScreenX), worldY_M: this.screenToWorldY(this.cursorScreenY) } : null;
  }
  private readonly onContextMenu = (event: MouseEvent): void => { event.preventDefault(); };
  private syncCameraView(): void { this.writeCameraView(this.cameraView, this.centerX_M, this.centerY_M, this.pixelsPerMeter); }

  private updateCursorFromEvent(event: PointerEvent): void {
    const rect = this.app.canvas.getBoundingClientRect();
    this.cursorScreenX = event.clientX - rect.left;
    this.cursorScreenY = event.clientY - rect.top;
    this.hasCursor = true;
    this.cursorOverCanvas = event.target === this.app.canvas;
  }

  private readonly onWindowPointerMove = (event: PointerEvent): void => {
    this.updateCursorFromEvent(event);
    if (!this.cursorOverCanvas) this.edgeDwellS = 0;
  };
  private readonly onPointerLeave = (): void => { this.cursorOverCanvas = false; this.edgeDwellS = 0; };
  private readonly onWindowBlur = (): void => { this.resetInteraction(); };

  updateEdgePan(dt: number): void {
    if (this.mode !== 'skirmish' || !this.cursorOverCanvas || this.panning || dt <= 0) return;
    const w = this.app.screen.width;
    const h = this.app.screen.height;
    if (w <= EDGE_MARGIN_PX * 2 || h <= EDGE_MARGIN_PX * 2) return;
    const vx = this.cursorScreenX < EDGE_MARGIN_PX ? -(1 - Math.max(0, this.cursorScreenX) / EDGE_MARGIN_PX)
      : this.cursorScreenX > w - EDGE_MARGIN_PX ? 1 - Math.max(0, w - this.cursorScreenX) / EDGE_MARGIN_PX : 0;
    const vy = this.cursorScreenY < EDGE_MARGIN_PX ? -(1 - Math.max(0, this.cursorScreenY) / EDGE_MARGIN_PX)
      : this.cursorScreenY > h - EDGE_MARGIN_PX ? 1 - Math.max(0, h - this.cursorScreenY) / EDGE_MARGIN_PX : 0;
    if (vx === 0 && vy === 0) { this.edgeDwellS = 0; return; }
    if (this.followEnabled) {
      this.edgeDwellS += dt;
      if (this.edgeDwellS < EDGE_DWELL_S) return;
      this.followEnabled = false;
    }
    const stepM = (EDGE_PAN_SPEED_PX_S * dt) / this.pixelsPerMeter;
    this.centerX_M += vx * stepM; this.centerY_M += vy * stepM;
    this.clampCenter(); this.dirty = true;
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    this.updateCursorFromEvent(event);
    if (this.mode === 'drydock') return;
    if (event.button === 1 || (event.buttons & 4) !== 0) {
      this.panning = true; this.panPointerId = event.pointerId;
      this.lastPanX = event.clientX; this.lastPanY = event.clientY;
      this.app.canvas.setPointerCapture(event.pointerId);
    }
    if (event.button === 0 && event.altKey) {
      this.onDebugBreakClick?.(this.screenToWorldX(this.cursorScreenX), this.screenToWorldY(this.cursorScreenY));
      return;
    }
    if (event.button === 0 || event.button === 2) {
      this.app.canvas.setPointerCapture(event.pointerId); this.syncFireButtons(event.buttons);
    }
  };
  private readonly onPointerMove = (event: PointerEvent): void => {
    this.updateCursorFromEvent(event);
    if (this.primaryFiring || this.secondaryFiring) this.syncFireButtons(event.buttons);
    const mmbHeld = (event.buttons & 4) !== 0;
    if (!mmbHeld && this.panning) { this.panning = false; this.panPointerId = null; }
    if (!this.panning || (this.panPointerId !== null && event.pointerId !== this.panPointerId && !mmbHeld)) return;
    const dxPx = event.clientX - this.lastPanX; const dyPx = event.clientY - this.lastPanY;
    this.lastPanX = event.clientX; this.lastPanY = event.clientY;
    if (Math.hypot(dxPx, dyPx) >= PAN_THRESHOLD_PX || !this.followEnabled) {
      this.followEnabled = false; this.centerX_M -= dxPx / this.pixelsPerMeter; this.centerY_M -= dyPx / this.pixelsPerMeter;
      this.clampCenter(); this.dirty = true;
    }
  };
  private readonly onPointerUp = (event: PointerEvent): void => {
    if (this.mode !== 'skirmish') return;
    if (event.button === 1 || (event.buttons & 4) === 0 || event.pointerId === this.panPointerId) { this.panning = false; this.panPointerId = null; }
    this.syncFireButtons(event.buttons);
    if (!this.panning && !this.primaryFiring && !this.secondaryFiring && this.app.canvas.hasPointerCapture(event.pointerId)) {
      this.app.canvas.releasePointerCapture(event.pointerId);
    }
  };
  private readonly onWheel = (event: WheelEvent): void => {
    event.preventDefault();
    if (event.deltaY === 0) return;
    const rect = this.app.canvas.getBoundingClientRect();
    const cursorX = event.clientX - rect.left; const cursorY = event.clientY - rect.top;
    this.cursorScreenX = cursorX; this.cursorScreenY = cursorY; this.hasCursor = true;
    const worldBeforeX = this.screenToWorldX(cursorX); const worldBeforeY = this.screenToWorldY(cursorY);
    const factor = event.deltaY < 0 ? ZOOM_STEP_FACTOR : 1 / ZOOM_STEP_FACTOR;
    const nextPpm = Math.min(MAX_PPM, Math.max(MIN_PPM, this.pixelsPerMeter * factor));
    if (nextPpm === this.pixelsPerMeter) return;
    this.pixelsPerMeter = nextPpm;
    if (!this.followEnabled) {
      this.centerX_M = worldBeforeX - (cursorX - this.app.screen.width * 0.5) / this.pixelsPerMeter;
      this.centerY_M = worldBeforeY - (cursorY - this.app.screen.height * 0.5) / this.pixelsPerMeter;
    }
    this.dirty = true;
  };
  readonly worldToScreenX = (worldX_M: number): number => this.app.screen.width * 0.5 + (worldX_M - this.centerX_M) * this.pixelsPerMeter;
  readonly worldToScreenY = (worldY_M: number): number => this.app.screen.height * 0.5 + (worldY_M - this.centerY_M) * this.pixelsPerMeter;
  readonly screenToWorldX = (screenX_Px: number): number => this.centerX_M + (screenX_Px - this.app.screen.width * 0.5) / this.pixelsPerMeter;
  readonly screenToWorldY = (screenY_Px: number): number => this.centerY_M + (screenY_Px - this.app.screen.height * 0.5) / this.pixelsPerMeter;
  private writeCameraView(
    t: { centerX_M: number; centerY_M: number; pixelsPerMeter: number; viewportWidthPx: number; viewportHeightPx: number; followEnabled: boolean },
    cx: number, cy: number, ppm: number,
  ): void { t.centerX_M = cx; t.centerY_M = cy; t.pixelsPerMeter = ppm; t.viewportWidthPx = this.app.screen.width; t.viewportHeightPx = this.app.screen.height; t.followEnabled = this.followEnabled; }
  private syncWorldLayerTransform(): void {
    const ppm = this.pixelsPerMeter * this.shakeZoomMult;
    this.worldLayer.scale.set(ppm, ppm);
    this.worldLayer.position.set(this.app.screen.width * 0.5 - (this.centerX_M + this.shakeX_M) * ppm, this.app.screen.height * 0.5 - (this.centerY_M + this.shakeY_M) * ppm);
  }
  getRenderCameraView(): ReadonlyCameraView {
    this.writeCameraView(this.renderCameraView, this.centerX_M + this.shakeX_M, this.centerY_M + this.shakeY_M, this.pixelsPerMeter * this.shakeZoomMult);
    return this.renderCameraView;
  }
  render(worldState: ReadonlyWorldState): void {
    if (this.destroyed) return;
    if (worldState.arenaBounds !== null) {
      this.maxPanX_M = worldState.arenaBounds.halfWidth_M + 140;
      this.maxPanY_M = worldState.arenaBounds.halfHeight_M + 140;
    } else {
      this.maxPanX_M = Number.POSITIVE_INFINITY;
      this.maxPanY_M = Number.POSITIVE_INFINITY;
    }
    if (this.dirty) {
      if (this.gridGraphics.visible) {
        drawReferenceGrid(this.gridGraphics, {
          widthPx: this.app.screen.width, heightPx: this.app.screen.height, pixelsPerMeter: this.pixelsPerMeter,
          worldToScreenX: this.worldToScreenX, worldToScreenY: this.worldToScreenY, screenToWorldX: this.screenToWorldX, screenToWorldY: this.screenToWorldY,
        });
      }
      this.syncWorldLayerTransform(); this.dirty = false;
    }
    this.writeCameraView(this.cameraView, this.centerX_M, this.centerY_M, this.pixelsPerMeter); this.app.render();
  }
  resetCamera(): void { this.centerX_M = 0; this.centerY_M = 0; this.pixelsPerMeter = DEFAULT_PPM; this.followEnabled = true; this.shakeX_M = 0; this.shakeY_M = 0; this.shakeZoomMult = 1; this.dirty = true; }
  getCameraView(): ReadonlyCameraView { this.syncCameraView(); return this.cameraView; }
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true; this.resizeObserver.disconnect();
    const canvas = this.app.canvas;
    canvas.removeEventListener('pointerdown', this.onPointerDown); canvas.removeEventListener('pointermove', this.onPointerMove);
    canvas.removeEventListener('pointerup', this.onPointerUp); canvas.removeEventListener('pointercancel', this.onPointerUp);
    canvas.removeEventListener('pointerleave', this.onPointerLeave); canvas.removeEventListener('wheel', this.onWheel);
    canvas.removeEventListener('contextmenu', this.onContextMenu); window.removeEventListener('pointermove', this.onWindowPointerMove);
    window.removeEventListener('blur', this.onWindowBlur); this.app.destroy(true);
  }
}
