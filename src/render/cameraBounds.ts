import type { ReadonlyCameraView } from './viewport';

export interface CameraBounds {
  minX_M: number;
  maxX_M: number;
  minY_M: number;
  maxY_M: number;
}

export function createCameraBounds(): CameraBounds {
  return { minX_M: -Infinity, maxX_M: Infinity, minY_M: -Infinity, maxY_M: Infinity };
}

/** Populates axis-aligned world-space viewport bounds (+ margin) into `out` without allocation. */
export function computeCameraBounds(cam: ReadonlyCameraView, marginM: number, out: CameraBounds): CameraBounds {
  const ppm = Math.max(0.25, cam.pixelsPerMeter);
  const hw = (cam.viewportWidthPx * 0.5) / ppm + marginM;
  const hh = (cam.viewportHeightPx * 0.5) / ppm + marginM;
  out.minX_M = cam.centerX_M - hw;
  out.maxX_M = cam.centerX_M + hw;
  out.minY_M = cam.centerY_M - hh;
  out.maxY_M = cam.centerY_M + hh;
  return out;
}

export function isPointVisible(b: CameraBounds, x_M: number, y_M: number): boolean {
  return x_M >= b.minX_M && x_M <= b.maxX_M && y_M >= b.minY_M && y_M <= b.maxY_M;
}

export function isCircleVisible(b: CameraBounds, x_M: number, y_M: number, r_M: number): boolean {
  return x_M + r_M >= b.minX_M && x_M - r_M <= b.maxX_M && y_M + r_M >= b.minY_M && y_M - r_M <= b.maxY_M;
}
