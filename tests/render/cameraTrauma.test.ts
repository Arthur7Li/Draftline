import { describe, expect, it } from 'vitest';
import { CameraTrauma } from '../../src/render/cameraTrauma';

describe('CameraTrauma', () => {
  it('clamps trauma and zoom punch, scales shake quadratically, and decays to rest', () => {
    const trauma = new CameraTrauma();
    const out = { dxM: 0, dyM: 0, zoomMult: 1 };

    trauma.addTrauma(0.6);
    trauma.addTrauma(0.8);
    expect(trauma.getTrauma()).toBe(1);

    trauma.addZoomPunch(0.015);
    trauma.addZoomPunch(0.02);
    expect(trauma.getZoomPunch()).toBeCloseTo(0.025);

    trauma.step(0.016, 10, false, out);
    const fullMag = Math.hypot(out.dxM, out.dyM);
    expect(fullMag).toBeGreaterThan(0.5);
    expect(out.zoomMult).toBeCloseTo(1.025);

    // Decay over 0.7 s (> 1.0 / 1.6 = 0.625 s) clears all trauma and zoom punch
    for (let i = 0; i < 45; i += 1) {
      trauma.step(0.016, 10, false, out);
    }
    expect(trauma.getTrauma()).toBe(0);
    expect(trauma.getZoomPunch()).toBe(0);

    trauma.step(0.016, 10, false, out);
    expect(out.dxM).toBe(0);
    expect(out.dyM).toBe(0);
    expect(out.zoomMult).toBe(1);
  });

  it('scales displacement quadratically with trauma and respects zoom-aware pixel cap', () => {
    const a = new CameraTrauma();
    const b = new CameraTrauma();
    const outA = { dxM: 0, dyM: 0, zoomMult: 1 };
    const outB = { dxM: 0, dyM: 0, zoomMult: 1 };

    a.addTrauma(0.5);
    b.addTrauma(1.0);
    a.step(0.02, 10, false, outA);
    b.step(0.02, 10, false, outB);

    expect(outA.dxM / outB.dxM).toBeCloseTo(0.25, 5);
    expect(outA.dyM / outB.dyM).toBeCloseTo(0.25, 5);

    // At 30 px/m max world offset is 18 / 30 = 0.6 m; at 2 px/m capped at 3.0 m
    const zoomedOut = new CameraTrauma();
    const zoomedIn = new CameraTrauma();
    const outFar = { dxM: 0, dyM: 0, zoomMult: 1 };
    const outNear = { dxM: 0, dyM: 0, zoomMult: 1 };
    zoomedOut.addTrauma(1.0);
    zoomedIn.addTrauma(1.0);
    zoomedOut.step(0.02, 2, false, outFar);
    zoomedIn.step(0.02, 30, false, outNear);
    expect(Math.hypot(outFar.dxM, outFar.dyM)).toBeGreaterThan(Math.hypot(outNear.dxM, outNear.dyM) * 4);
  });

  it('returns neutral output when paused and ignores impulses when disabled', () => {
    const trauma = new CameraTrauma();
    const out = { dxM: 0, dyM: 0, zoomMult: 1 };

    trauma.addTrauma(0.8);
    trauma.addZoomPunch(0.02);
    trauma.step(0.05, 10, true, out);
    expect(out).toEqual({ dxM: 0, dyM: 0, zoomMult: 1 });
    expect(trauma.getTrauma()).toBeCloseTo(0.8);

    trauma.setEnabled(false);
    expect(trauma.getTrauma()).toBe(0);
    expect(trauma.getZoomPunch()).toBe(0);
    trauma.addTrauma(0.9);
    trauma.addZoomPunch(0.02);
    expect(trauma.getTrauma()).toBe(0);
    expect(trauma.getZoomPunch()).toBe(0);
    trauma.step(0.016, 10, false, out);
    expect(out).toEqual({ dxM: 0, dyM: 0, zoomMult: 1 });
  });
});
