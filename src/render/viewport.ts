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
const MIN_PPM = 2;
const MAX_PPM = 80;
const ZOOM_STEP_FACTOR = 1.12;
const PAN_THRESHOLD_PX = 3;

/** PixiJS v8 viewport: meter grid, origin axes, Follow/Free camera, and pointer routing. */
export class Viewport {
  private readonly app: Application;
  private readonly container: HTMLElement;
  private readonly gridGraphics: Graphics;
  readonly worldLayer: Container;
  private readonly resizeObserver: ResizeObserver;
  private centerX_M = 0;
  private centerY_M = 0;
  private pixelsPerMeter = DEFAULT_PPM;
  private followEnabled = true;
  private mode: 'skirmish' | 'drydock' = 'skirmish';
  private dirty = true;
  private destroyed = false;
  private panning = false;
  private panPointerId: number | null = null;
  private panStartX = 0;
  private panStartY = 0;
  private lastPanX = 0;
  private lastPanY = 0;
  private firePointerId: number | null = null;
  private cursorScreenX = 0;
  private cursorScreenY = 0;
  private hasCursor = false;
  private onPrimaryFireChange: ((firing: boolean) => void) | null = null;
  private onDebugBreakClick: ((worldX_M: number, worldY_M: number) => void) | null = null;
  private readonly cameraView = {
    centerX_M: 0,
    centerY_M: 0,
    pixelsPerMeter: DEFAULT_PPM,
    viewportWidthPx: 0,
    viewportHeightPx: 0,
    followEnabled: true,
  };

  private constructor(app: Application, container: HTMLElement) {
    this.app = app;
    this.container = container;
    this.gridGraphics = new Graphics();
    this.worldLayer = new Container();
    this.app.stage.addChild(this.gridGraphics, this.worldLayer);

    this.resizeObserver = new ResizeObserver(() => {
      this.dirty = true;
    });
    this.resizeObserver.observe(this.container);

    const canvas = this.app.canvas;
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointercancel', this.onPointerUp);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    canvas.addEventListener('contextmenu', this.onContextMenu);
    this.syncCameraView();
    this.syncWorldLayerTransform();
  }

  static async create(container: HTMLElement): Promise<Viewport> {
    const app = new Application();
    await app.init({
      resizeTo: container, antialias: true, autoStart: false,
      backgroundColor: 0x07111a, autoDensity: true, resolution: window.devicePixelRatio || 1,
    });
    container.appendChild(app.canvas);
    return new Viewport(app, container);
  }

  setPrimaryFireHandler(handler: ((firing: boolean) => void) | null): void {
    this.onPrimaryFireChange = handler;
  }
  setDebugBreakHandler(handler: ((worldX_M: number, worldY_M: number) => void) | null): void {
    this.onDebugBreakClick = handler;
  }
  getCanvas(): HTMLCanvasElement {
    return this.app.canvas;
  }
  setGridVisible(visible: boolean): void {
    this.gridGraphics.visible = visible;
  }
  setMode(mode: 'skirmish' | 'drydock'): void {
    this.mode = mode;
    if (mode === 'drydock') {
      this.panning = false;
      if (this.firePointerId !== null) {
        this.firePointerId = null;
        this.onPrimaryFireChange?.(false);
      }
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
    this.centerX_M -= dxPx / this.pixelsPerMeter;
    this.centerY_M -= dyPx / this.pixelsPerMeter;
    this.dirty = true;
  }

  isFollowEnabled(): boolean {
    return this.followEnabled;
  }

  setFollowEnabled(enabled: boolean): void {
    this.followEnabled = enabled;
    this.syncCameraView();
  }

  toggleFollow(): boolean {
    this.setFollowEnabled(!this.followEnabled);
    return this.followEnabled;
  }

  updateFollowTarget(worldX_M: number, worldY_M: number): void {
    if (!this.followEnabled || this.panning) return;
    if (
      Math.abs(this.centerX_M - worldX_M) > 1e-4 ||
      Math.abs(this.centerY_M - worldY_M) > 1e-4
    ) {
      this.centerX_M = worldX_M;
      this.centerY_M = worldY_M;
      this.dirty = true;
    }
  }

  getCursorWorldPosition(): { readonly worldX_M: number; readonly worldY_M: number } | null {
    return this.hasCursor
      ? {
          worldX_M: this.screenToWorldX(this.cursorScreenX),
          worldY_M: this.screenToWorldY(this.cursorScreenY),
        }
      : null;
  }

  private readonly onContextMenu = (event: MouseEvent): void => {
    event.preventDefault();
  };

  private updateCursorFromEvent(event: PointerEvent): void {
    const rect = this.app.canvas.getBoundingClientRect();
    this.cursorScreenX = event.clientX - rect.left;
    this.cursorScreenY = event.clientY - rect.top;
    this.hasCursor = true;
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    this.updateCursorFromEvent(event);
    if (this.mode === 'drydock') return;
    if (event.button === 2 || event.button === 1) {
      this.panning = true;
      this.panPointerId = event.pointerId;
      this.panStartX = event.clientX;
      this.panStartY = event.clientY;
      this.lastPanX = event.clientX;
      this.lastPanY = event.clientY;
      this.app.canvas.setPointerCapture(event.pointerId);
      return;
    }
    if (event.button === 0) {
      if (event.altKey) {
        this.onDebugBreakClick?.(
          this.screenToWorldX(this.cursorScreenX),
          this.screenToWorldY(this.cursorScreenY),
        );
        return;
      }
      this.firePointerId = event.pointerId;
      this.app.canvas.setPointerCapture(event.pointerId);
      this.onPrimaryFireChange?.(true);
    }
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    this.updateCursorFromEvent(event);
    if (!this.panning || event.pointerId !== this.panPointerId) return;
    if (Math.hypot(event.clientX - this.panStartX, event.clientY - this.panStartY) >= PAN_THRESHOLD_PX) {
      this.followEnabled = false;
    }
    const dxPx = event.clientX - this.lastPanX;
    const dyPx = event.clientY - this.lastPanY;
    this.lastPanX = event.clientX;
    this.lastPanY = event.clientY;
    if (!this.followEnabled) {
      this.centerX_M -= dxPx / this.pixelsPerMeter;
      this.centerY_M -= dyPx / this.pixelsPerMeter;
      this.dirty = true;
    }
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    if (event.pointerId === this.panPointerId) {
      this.panning = false; this.panPointerId = null;
      if (this.app.canvas.hasPointerCapture(event.pointerId)) this.app.canvas.releasePointerCapture(event.pointerId);
    }
    if (event.pointerId === this.firePointerId) {
      this.firePointerId = null;
      if (this.app.canvas.hasPointerCapture(event.pointerId)) this.app.canvas.releasePointerCapture(event.pointerId);
      this.onPrimaryFireChange?.(false);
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
  readonly worldToScreenX = (worldX_M: number): number =>
    this.app.screen.width * 0.5 + (worldX_M - this.centerX_M) * this.pixelsPerMeter;
  readonly worldToScreenY = (worldY_M: number): number =>
    this.app.screen.height * 0.5 + (worldY_M - this.centerY_M) * this.pixelsPerMeter;
  readonly screenToWorldX = (screenX_Px: number): number =>
    this.centerX_M + (screenX_Px - this.app.screen.width * 0.5) / this.pixelsPerMeter;
  readonly screenToWorldY = (screenY_Px: number): number =>
    this.centerY_M + (screenY_Px - this.app.screen.height * 0.5) / this.pixelsPerMeter;
  private syncCameraView(): void {
    this.cameraView.centerX_M = this.centerX_M; this.cameraView.centerY_M = this.centerY_M;
    this.cameraView.pixelsPerMeter = this.pixelsPerMeter;
    this.cameraView.viewportWidthPx = this.app.screen.width;
    this.cameraView.viewportHeightPx = this.app.screen.height;
    this.cameraView.followEnabled = this.followEnabled;
  }
  private syncWorldLayerTransform(): void {
    this.worldLayer.scale.set(this.pixelsPerMeter, this.pixelsPerMeter);
    this.worldLayer.position.set(
      this.app.screen.width * 0.5 - this.centerX_M * this.pixelsPerMeter,
      this.app.screen.height * 0.5 - this.centerY_M * this.pixelsPerMeter,
    );
  }
  render(_worldState: ReadonlyWorldState): void {
    if (this.destroyed) return;
    if (this.dirty) {
      drawReferenceGrid(this.gridGraphics, {
        widthPx: this.app.screen.width, heightPx: this.app.screen.height, pixelsPerMeter: this.pixelsPerMeter,
        worldToScreenX: this.worldToScreenX, worldToScreenY: this.worldToScreenY,
        screenToWorldX: this.screenToWorldX, screenToWorldY: this.screenToWorldY,
      });
      this.syncWorldLayerTransform(); this.dirty = false;
    }
    this.syncCameraView(); this.app.render();
  }
  resetCamera(): void {
    this.centerX_M = 0; this.centerY_M = 0; this.pixelsPerMeter = DEFAULT_PPM;
    this.followEnabled = true; this.dirty = true;
  }
  getCameraView(): ReadonlyCameraView { return this.cameraView; }
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true; this.resizeObserver.disconnect();
    const canvas = this.app.canvas;
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    canvas.removeEventListener('pointermove', this.onPointerMove);
    canvas.removeEventListener('pointerup', this.onPointerUp);
    canvas.removeEventListener('pointercancel', this.onPointerUp);
    canvas.removeEventListener('wheel', this.onWheel);
    canvas.removeEventListener('contextmenu', this.onContextMenu);
    this.app.destroy(true);
  }
}
