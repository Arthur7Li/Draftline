import { describe, expect, it } from 'vitest';
import {
  computeSpatialAudio,
  resolveEventSoundBucket,
  SoundCooldownGate,
  type SpatialAudioOut,
} from '../../src/audio/soundProfiles';
import type { ReadonlyCameraView } from '../../src/render/viewport';

const CAM: ReadonlyCameraView = {
  centerX_M: 0,
  centerY_M: 0,
  pixelsPerMeter: 10,
  viewportWidthPx: 1280,
  viewportHeightPx: 720,
  followEnabled: true,
};

describe('soundProfiles: Spatial Pan/Attenuation & Polyphony Cooldown Gate', () => {
  it('computes clamped stereo pan and distance culling accurately', () => {
    const out: SpatialAudioOut = { gain: 0, pan: 0, audible: false };

    computeSpatialAudio(0, 0, CAM, 100, out);
    expect(out.pan).toBeCloseTo(0, 5);
    expect(out.gain).toBeCloseTo(1, 5);
    expect(out.audible).toBe(true);

    computeSpatialAudio(500, 0, CAM, 100, out);
    expect(out.pan).toBe(0.85);

    computeSpatialAudio(-500, 0, CAM, 100, out);
    expect(out.pan).toBe(-0.85);

    // Very far offscreen explosion is culled
    computeSpatialAudio(2000, 0, CAM, 100, out);
    expect(out.audible).toBe(false);
    expect(out.gain).toBeLessThan(0.02);
  });

  it('enforces per-bucket cooldowns and polyphony voice limits', () => {
    const gate = new SoundCooldownGate(4);

    expect(resolveEventSoundBucket({ kind: 'muzzle', scale: 0.6 })).toBe('muzzle_light');
    expect(resolveEventSoundBucket({ kind: 'muzzle', scale: 1.8 })).toBe('muzzle_heavy');

    expect(gate.canPlay('muzzle_light', 1000)).toBe(true);
    // Same bucket within 42 ms cooldown rejected
    expect(gate.canPlay('muzzle_light', 1015)).toBe(false);
    // Different bucket accepted
    expect(gate.canPlay('explosion', 1015)).toBe(true);
    expect(gate.canPlay('ship_sunk', 1020)).toBe(true);
    // Above 80% load (3/4), low-priority water_splash rejected while release frees room
    expect(gate.canPlay('water_splash', 1030)).toBe(false);
    expect(gate.getActiveVoices()).toBe(3);

    gate.releaseVoice();
    expect(gate.canPlay('water_splash', 1030)).toBe(true);
    gate.reset();
    expect(gate.getActiveVoices()).toBe(0);
  });
});
