import type { ReadonlyCameraView } from '../render/viewport';
import type { VisualEvent, VisualEventKind } from '../sim/visualEvents';

export interface SpatialAudioOut {
  gain: number;
  pan: number;
  audible: boolean;
}

export type SoundBucketId =
  | 'muzzle_light'
  | 'muzzle_heavy'
  | 'launch'
  | 'hull_hit'
  | 'water_splash'
  | 'terrain_hit'
  | 'intercept'
  | 'explosion'
  | 'block_destroyed'
  | 'ship_sunk';

const COOLDOWN_MS: Readonly<Record<SoundBucketId, number>> = {
  muzzle_light: 42,
  muzzle_heavy: 28,
  launch: 50,
  hull_hit: 28,
  water_splash: 55,
  terrain_hit: 55,
  intercept: 38,
  explosion: 45,
  block_destroyed: 38,
  ship_sunk: 110,
};

const PRIORITY_HIGH: ReadonlySet<SoundBucketId> = new Set([
  'explosion',
  'ship_sunk',
  'launch',
  'muzzle_heavy',
]);

/**
 * Computes camera-relative stereo pan [-0.85, +0.85] and inverse-square distance attenuation.
 * Culls faint off-screen combat noise below 0.02 linear gain.
 */
export function computeSpatialAudio(
  worldX_M: number,
  worldY_M: number,
  cam: ReadonlyCameraView,
  refDist_M: number,
  out: SpatialAudioOut,
): SpatialAudioOut {
  const dx = worldX_M - cam.centerX_M;
  const dy = worldY_M - cam.centerY_M;
  const distSq = dx * dx + dy * dy;
  const viewZoomScale = Math.max(0.45, Math.min(2.2, 10 / Math.max(1.5, cam.pixelsPerMeter)));
  const effRef = Math.max(20, refDist_M * viewZoomScale);
  const gain = 1 / (1 + distSq / (effRef * effRef));

  const halfScreenM = Math.max(120, cam.viewportWidthPx * 0.5) / Math.max(1, cam.pixelsPerMeter);
  const rawPan = dx / Math.max(10, halfScreenM);
  out.pan = Math.max(-0.85, Math.min(0.85, rawPan));
  out.gain = gain;
  out.audible = gain >= 0.02;
  return out;
}

export function resolveEventSoundBucket(ev: Pick<VisualEvent, 'kind' | 'scale'>): SoundBucketId {
  if (ev.kind === 'muzzle') {
    return ev.scale >= 1.25 ? 'muzzle_heavy' : 'muzzle_light';
  }
  return ev.kind;
}

export function getEventRefDistanceM(kind: VisualEventKind, scale: number): number {
  switch (kind) {
    case 'ship_sunk': return 220;
    case 'explosion': return 155 + scale * 12;
    case 'muzzle': return scale >= 1.4 ? 145 : 85;
    case 'launch': return 130;
    case 'intercept': return 105;
    case 'hull_hit': return 100;
    case 'block_destroyed': return 95;
    case 'water_splash':
    case 'terrain_hit':
    default: return 75;
  }
}

/**
 * Zero-allocation cooldown gate & polyphony limiter preventing Web Audio starvation
 * or harsh clipping during dense 20-ship fleet battles.
 */
export class SoundCooldownGate {
  private readonly lastMs = new Map<SoundBucketId, number>();
  private activeVoices = 0;
  private readonly maxVoices: number;

  constructor(maxVoices = 24) {
    this.maxVoices = maxVoices;
  }

  getActiveVoices(): number {
    return this.activeVoices;
  }

  canPlay(bucket: SoundBucketId, nowMs: number): boolean {
    if (this.activeVoices >= this.maxVoices) return false;
    if (this.activeVoices >= Math.floor(this.maxVoices * 0.8) && !PRIORITY_HIGH.has(bucket)) {
      return false;
    }
    const prev = this.lastMs.get(bucket);
    const minGap = COOLDOWN_MS[bucket];
    if (prev !== undefined && nowMs - prev < minGap) return false;
    this.lastMs.set(bucket, nowMs);
    this.activeVoices += 1;
    return true;
  }

  releaseVoice(): void {
    if (this.activeVoices > 0) this.activeVoices -= 1;
  }

  reset(): void {
    this.lastMs.clear();
    this.activeVoices = 0;
  }
}
