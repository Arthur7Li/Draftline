export interface CameraShakeOut {
  dxM: number;
  dyM: number;
  zoomMult: number;
}

const TRAUMA_DECAY_PER_S = 1.6;
const ZOOM_PUNCH_DECAY_PER_S = 0.14;
const MAX_ZOOM_PUNCH = 0.025;
const MAX_WORLD_OFFSET_M = 3.0;
const MAX_SCREEN_OFFSET_PX = 18;

/**
 * Pure squared-trauma camera shake and subtle zoom-punch integrator.
 * Freezes cleanly on pause and honors quality/Reduce Motion toggles.
 */
export class CameraTrauma {
  private trauma = 0;
  private zoomPunch = 0;
  private timeS = 0;
  private enabled = true;

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.trauma = 0;
      this.zoomPunch = 0;
    }
  }

  reset(): void {
    this.trauma = 0;
    this.zoomPunch = 0;
    this.timeS = 0;
  }

  getTrauma(): number {
    return this.trauma;
  }

  getZoomPunch(): number {
    return this.zoomPunch;
  }

  addTrauma(amount: number): void {
    if (!this.enabled || amount <= 0) return;
    this.trauma = Math.min(1, this.trauma + amount);
  }

  addZoomPunch(amount: number): void {
    if (!this.enabled || amount <= 0) return;
    this.zoomPunch = Math.min(MAX_ZOOM_PUNCH, this.zoomPunch + amount);
  }

  step(dtSim: number, pixelsPerMeter: number, paused: boolean, out: CameraShakeOut): CameraShakeOut {
    if (!this.enabled || paused || (this.trauma <= 0 && this.zoomPunch <= 0)) {
      out.dxM = 0;
      out.dyM = 0;
      out.zoomMult = 1;
      return out;
    }

    const dt = Math.max(0, Math.min(0.1, dtSim));
    this.timeS += dt;

    const sq = this.trauma * this.trauma;
    const maxOffsetM = Math.min(MAX_WORLD_OFFSET_M, MAX_SCREEN_OFFSET_PX / Math.max(1, pixelsPerMeter));
    out.dxM = sq * maxOffsetM * (Math.sin(this.timeS * 47.3) * 0.65 + Math.sin(this.timeS * 83.1 + 1.4) * 0.35);
    out.dyM = sq * maxOffsetM * (Math.cos(this.timeS * 53.7 + 0.7) * 0.65 + Math.cos(this.timeS * 91.9 + 2.2) * 0.35);
    out.zoomMult = 1 + this.zoomPunch;

    this.trauma = Math.max(0, this.trauma - TRAUMA_DECAY_PER_S * dt);
    this.zoomPunch = Math.max(0, this.zoomPunch - ZOOM_PUNCH_DECAY_PER_S * dt);
    return out;
  }
}
