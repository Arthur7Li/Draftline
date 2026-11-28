import { Application, Graphics } from 'pixi.js';
import { CELL_SIZE_M, MAJOR_GRID_SIZE_M } from '../sim/constants';
import type { ReadonlyWorldState } from '../sim/world';

export interface ReadonlyCameraView {
  readonly centerX_M: number;
  readonly centerY_M: number;
  readonly pixelsPerMeter: number;
  readonly viewportWidthPx: number;
  readonly viewportHeightPx: number;
}

const DEFAULT_PPM = 16;
const MIN_PPM = 2;
const MAX_PPM = 80;
const ZOOM_STEP_FACTOR = 1.12;
const AXIS_ARROW_LENGTH_M = CELL_SIZE_M * 3;
const AXIS_HEAD_LENGTH_PX = 8;
const AXIS_HEAD_HALF_WIDTH_PX = 4;

/**
 * PixiJS v8 viewport rendering world-space meter reference lines and origin axes.
 * Handles pointer pan and cursor-centered wheel zoom.
 */
export class Viewport {
  private readonly app: Application;
  private readonly container: HTMLElement;
  private readonly gridGraphics: Graphics;
  private readonly resizeObserver: ResizeObserver;

  private centerX_M = 0;
  private centerY_M = 0;
  private pixelsPerMeter = DEFAULT_PPM;
  private dirty = true;
  private destroyed = false;

  private dragging = false;
  private activePointerId: number | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;

  private readonly cameraView = {
    centerX_M: 0,
    centerY_M: 0,
    pixelsPerMeter: DEFAULT_PPM,
    viewportWidthPx: 0,
    viewportHeightPx: 0,
  };

  private constructor(app: Application, container: HTMLElement) {
    this.app = app;
    this.container = container;
    this.gridGraphics = new Graphics();
    this.app.stage.addChild(this.gridGraphics);

    this.resizeObserver = new ResizeObserver(() => {
      this.dirty = true;
    });
    this.resizeObserver.observe(this.container);

    this.bindInputListeners();
    this.syncCameraView();
  }

  static async create(container: HTMLElement): Promise<Viewport> {
    const app = new Application();
    await app.init({
      resizeTo: container,
      antialias: true,
      autoStart: false,
      backgroundColor: 0x07111a,
      autoDensity: true,
      resolution: window.devicePixelRatio || 1,
    });
    container.appendChild(app.canvas);
    return new Viewport(app, container);
  }

  private bindInputListeners(): void {
    const canvas = this.app.canvas;
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointercancel', this.onPointerUp);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
  }

  private unbindInputListeners(): void {
    const canvas = this.app.canvas;
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    canvas.removeEventListener('pointermove', this.onPointerMove);
    canvas.removeEventListener('pointerup', this.onPointerUp);
    canvas.removeEventListener('pointercancel', this.onPointerUp);
    canvas.removeEventListener('wheel', this.onWheel);
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) {
      return;
    }
    this.dragging = true;
    this.activePointerId = event.pointerId;
    this.lastPointerX = event.clientX;
    this.lastPointerY = event.clientY;
    this.app.canvas.setPointerCapture(event.pointerId);
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (!this.dragging || event.pointerId !== this.activePointerId) {
      return;
    }
    const dxPx = event.clientX - this.lastPointerX;
    const dyPx = event.clientY - this.lastPointerY;
    this.lastPointerX = event.clientX;
    this.lastPointerY = event.clientY;

    this.centerX_M -= dxPx / this.pixelsPerMeter;
    this.centerY_M -= dyPx / this.pixelsPerMeter;
    this.dirty = true;
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    if (event.pointerId !== this.activePointerId) {
      return;
    }
    this.dragging = false;
    this.activePointerId = null;
    if (this.app.canvas.hasPointerCapture(event.pointerId)) {
      this.app.canvas.releasePointerCapture(event.pointerId);
    }
  };

  private readonly onWheel = (event: WheelEvent): void => {
    event.preventDefault();
    if (event.deltaY === 0) {
      return;
    }
    const rect = this.app.canvas.getBoundingClientRect();
    const cursorX = event.clientX - rect.left;
    const cursorY = event.clientY - rect.top;

    const worldBeforeX = this.screenToWorldX(cursorX);
    const worldBeforeY = this.screenToWorldY(cursorY);

    const factor = event.deltaY < 0 ? ZOOM_STEP_FACTOR : 1 / ZOOM_STEP_FACTOR;
    const nextPpm = Math.min(MAX_PPM, Math.max(MIN_PPM, this.pixelsPerMeter * factor));
    if (nextPpm === this.pixelsPerMeter) {
      return;
    }
    this.pixelsPerMeter = nextPpm;

    const halfW = this.app.screen.width * 0.5;
    const halfH = this.app.screen.height * 0.5;
    this.centerX_M = worldBeforeX - (cursorX - halfW) / this.pixelsPerMeter;
    this.centerY_M = worldBeforeY - (cursorY - halfH) / this.pixelsPerMeter;
    this.dirty = true;
  };

  worldToScreenX(worldX_M: number): number {
    return this.app.screen.width * 0.5 + (worldX_M - this.centerX_M) * this.pixelsPerMeter;
  }

  worldToScreenY(worldY_M: number): number {
    return this.app.screen.height * 0.5 + (worldY_M - this.centerY_M) * this.pixelsPerMeter;
  }

  screenToWorldX(screenX_Px: number): number {
    return this.centerX_M + (screenX_Px - this.app.screen.width * 0.5) / this.pixelsPerMeter;
  }

  screenToWorldY(screenY_Px: number): number {
    return this.centerY_M + (screenY_Px - this.app.screen.height * 0.5) / this.pixelsPerMeter;
  }

  private syncCameraView(): void {
    this.cameraView.centerX_M = this.centerX_M;
    this.cameraView.centerY_M = this.centerY_M;
    this.cameraView.pixelsPerMeter = this.pixelsPerMeter;
    this.cameraView.viewportWidthPx = this.app.screen.width;
    this.cameraView.viewportHeightPx = this.app.screen.height;
  }

  private drawGrid(): void {
    const g = this.gridGraphics;
    const widthPx = this.app.screen.width;
    const heightPx = this.app.screen.height;
    g.clear();
    if (widthPx <= 0 || heightPx <= 0) {
      return;
    }

    const minX_M = this.screenToWorldX(0);
    const maxX_M = this.screenToWorldX(widthPx);
    const minY_M = this.screenToWorldY(0);
    const maxY_M = this.screenToWorldY(heightPx);

    if (this.pixelsPerMeter >= 6) {
      this.strokeGridLines(g, CELL_SIZE_M, minX_M, maxX_M, minY_M, maxY_M, widthPx, heightPx);
      g.stroke({ width: 1, color: 0x102538, alpha: 0.65 });
    }

    this.strokeGridLines(g, MAJOR_GRID_SIZE_M, minX_M, maxX_M, minY_M, maxY_M, widthPx, heightPx);
    g.stroke({ width: 1, color: 0x1d3f5e, alpha: 0.85 });

    this.drawOriginAxes(g);
  }

  private strokeGridLines(
    g: Graphics,
    stepM: number,
    minX_M: number,
    maxX_M: number,
    minY_M: number,
    maxY_M: number,
    widthPx: number,
    heightPx: number,
  ): void {
    g.beginPath();
    const startX = Math.floor(minX_M / stepM) * stepM;
    for (let x = startX; x <= maxX_M; x += stepM) {
      const sx = this.worldToScreenX(x);
      g.moveTo(sx, 0);
      g.lineTo(sx, heightPx);
    }

    const startY = Math.floor(minY_M / stepM) * stepM;
    for (let y = startY; y <= maxY_M; y += stepM) {
      const sy = this.worldToScreenY(y);
      g.moveTo(0, sy);
      g.lineTo(widthPx, sy);
    }
  }

  private drawOriginAxes(g: Graphics): void {
    const ox = this.worldToScreenX(0);
    const oy = this.worldToScreenY(0);
    const arrowLenPx = AXIS_ARROW_LENGTH_M * this.pixelsPerMeter;

    // +X East axis (coral red)
    const tipX = ox + arrowLenPx;
    g.beginPath();
    g.moveTo(ox, oy);
    g.lineTo(tipX, oy);
    g.moveTo(tipX - AXIS_HEAD_LENGTH_PX, oy - AXIS_HEAD_HALF_WIDTH_PX);
    g.lineTo(tipX, oy);
    g.lineTo(tipX - AXIS_HEAD_LENGTH_PX, oy + AXIS_HEAD_HALF_WIDTH_PX);
    g.stroke({ width: 2, color: 0xef4444, alpha: 0.95 });

    // +Y South axis (emerald)
    const tipY = oy + arrowLenPx;
    g.beginPath();
    g.moveTo(ox, oy);
    g.lineTo(ox, tipY);
    g.moveTo(ox - AXIS_HEAD_HALF_WIDTH_PX, tipY - AXIS_HEAD_LENGTH_PX);
    g.lineTo(ox, tipY);
    g.lineTo(ox + AXIS_HEAD_HALF_WIDTH_PX, tipY - AXIS_HEAD_LENGTH_PX);
    g.stroke({ width: 2, color: 0x10b981, alpha: 0.95 });

    // Origin pivot marker
    g.beginPath();
    g.circle(ox, oy, 3.5);
    g.fill({ color: 0xe2e8f0, alpha: 0.95 });
  }

  render(_worldState: ReadonlyWorldState): void {
    if (this.destroyed) {
      return;
    }
    if (this.dirty) {
      this.drawGrid();
      this.dirty = false;
    }
    this.syncCameraView();
    this.app.render();
  }

  resetCamera(): void {
    this.centerX_M = 0;
    this.centerY_M = 0;
    this.pixelsPerMeter = DEFAULT_PPM;
    this.dirty = true;
  }

  getCameraView(): ReadonlyCameraView {
    return this.cameraView;
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    this.resizeObserver.disconnect();
    this.unbindInputListeners();
    this.app.destroy(true);
  }
}
