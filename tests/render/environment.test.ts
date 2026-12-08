import { describe, expect, it } from 'vitest';
import { createEnvironmentFrameState, evaluateEnvironment } from '../../src/render/environment';

describe('environment: Phase 8 Time-of-Day & Storm Evaluator', () => {
  it('applies manual environment presets deterministically in any game mode', () => {
    const out = createEnvironmentFrameState();

    evaluateEnvironment('day', 'arena', 45, false, out);
    expect(out.activeKind).toBe('day');
    expect(out.rainIntensity).toBe(0);

    evaluateEnvironment('dusk', 'arena', 45, false, out);
    expect(out.activeKind).toBe('dusk');
    expect(out.specColor[0]).toBeGreaterThan(0.6);

    evaluateEnvironment('night', 'campaign', 10, false, out);
    expect(out.activeKind).toBe('night');
    expect(out.veilAlpha).toBeGreaterThan(0.15);

    evaluateEnvironment('storm', 'arena', 17.04, false, out);
    expect(out.activeKind).toBe('storm');
    expect(out.rainIntensity).toBe(1);
    expect(out.swellScale).toBeGreaterThan(1.4);
    expect(out.lightningFlash).toBeGreaterThan(0);
  });

  it('smoothly cycles Day -> Dusk -> Night -> Storm over 360 s in Campaign auto mode and stays Day in Arena', () => {
    const out = createEnvironmentFrameState();

    evaluateEnvironment('auto', 'arena', 200, false, out);
    expect(out.activeKind).toBe('day');
    expect(out.rainIntensity).toBe(0);

    evaluateEnvironment('auto', 'campaign', 0, false, out);
    expect(out.activeKind).toBe('day');
    expect(out.label).toBe('CLEAR DAY');

    evaluateEnvironment('auto', 'campaign', 95, false, out);
    expect(out.activeKind).toBe('dusk');

    evaluateEnvironment('auto', 'campaign', 185, false, out);
    expect(out.activeKind).toBe('night');

    evaluateEnvironment('auto', 'campaign', 275, false, out);
    expect(out.activeKind).toBe('storm');
    expect(out.rainIntensity).toBe(1);

    // Wraps smoothly back to day at 360 s
    evaluateEnvironment('auto', 'campaign', 360, false, out);
    expect(out.activeKind).toBe('day');
  });

  it('suppresses lightning flashes completely when reduceMotion is true', () => {
    const out = createEnvironmentFrameState();
    evaluateEnvironment('storm', 'arena', 17.04, true, out);
    expect(out.activeKind).toBe('storm');
    expect(out.rainIntensity).toBe(1);
    expect(out.lightningFlash).toBe(0);
  });
});
