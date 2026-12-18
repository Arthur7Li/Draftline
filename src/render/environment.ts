import type { GameMode } from '../schemas/campaign';
import type { EnvironmentPreset } from '../schemas/graphicsSettings';

export type ResolvedEnvironmentKind = 'day' | 'dusk' | 'night' | 'storm';

export interface EnvironmentProfile {
  readonly kind: ResolvedEnvironmentKind;
  readonly label: string;
  readonly deepOcean: readonly [number, number, number];
  readonly midWater: readonly [number, number, number];
  readonly shallowWater: readonly [number, number, number];
  readonly harborWater: readonly [number, number, number];
  readonly lightDir: readonly [number, number, number];
  readonly specColor: readonly [number, number, number];
  readonly swellScale: number;
  readonly shadowAlpha: number;
  readonly veilColor: number;
  readonly veilAlpha: number;
  readonly rainIntensity: number;
  readonly windGainMult: number;
}

export interface EnvironmentFrameState {
  activeKind: ResolvedEnvironmentKind;
  label: string;
  deepOcean: [number, number, number];
  midWater: [number, number, number];
  shallowWater: [number, number, number];
  harborWater: [number, number, number];
  lightDir: [number, number, number];
  specColor: [number, number, number];
  swellScale: number;
  shadowAlpha: number;
  veilColor: number;
  veilAlpha: number;
  rainIntensity: number;
  lightningFlash: number;
  lightningTriggerId: number;
  windGainMult: number;
}

const CYCLE_PHASE_DURATION_S = 90;
const BLEND_WINDOW_S = 22;
const LIGHTNING_PERIOD_S = 17;

const PROFILES: Readonly<Record<ResolvedEnvironmentKind, EnvironmentProfile>> = {
  day: {
    kind: 'day',
    label: 'CLEAR DAY',
    deepOcean: [0.028, 0.082, 0.132],
    midWater: [0.042, 0.128, 0.192],
    shallowWater: [0.078, 0.275, 0.325],
    harborWater: [0.022, 0.068, 0.115],
    lightDir: [-0.48, -0.68, 0.55],
    specColor: [0.24, 0.44, 0.56],
    swellScale: 1.0,
    shadowAlpha: 0.34,
    veilColor: 0x020617,
    veilAlpha: 0.0,
    rainIntensity: 0.0,
    windGainMult: 0.85,
  },
  dusk: {
    kind: 'dusk',
    label: 'GOLDEN DUSK',
    deepOcean: [0.030, 0.052, 0.098],
    midWater: [0.058, 0.094, 0.148],
    shallowWater: [0.088, 0.205, 0.245],
    harborWater: [0.024, 0.046, 0.086],
    lightDir: [-0.84, -0.34, 0.42],
    specColor: [0.76, 0.45, 0.20],
    swellScale: 1.08,
    shadowAlpha: 0.40,
    veilColor: 0xf59e0b,
    veilAlpha: 0.045,
    rainIntensity: 0.0,
    windGainMult: 0.95,
  },
  night: {
    kind: 'night',
    label: 'NIGHT OPS',
    deepOcean: [0.011, 0.028, 0.052],
    midWater: [0.019, 0.048, 0.086],
    shallowWater: [0.034, 0.116, 0.158],
    harborWater: [0.008, 0.022, 0.042],
    lightDir: [0.32, -0.58, 0.75],
    specColor: [0.16, 0.30, 0.46],
    swellScale: 0.92,
    shadowAlpha: 0.46,
    veilColor: 0x020617,
    veilAlpha: 0.22,
    rainIntensity: 0.0,
    windGainMult: 0.8,
  },
  storm: {
    kind: 'storm',
    label: 'SQUALL STORM',
    deepOcean: [0.020, 0.048, 0.070],
    midWater: [0.038, 0.086, 0.116],
    shallowWater: [0.062, 0.168, 0.196],
    harborWater: [0.016, 0.040, 0.060],
    lightDir: [-0.25, -0.52, 0.82],
    specColor: [0.34, 0.48, 0.56],
    swellScale: 1.55,
    shadowAlpha: 0.24,
    veilColor: 0x0f172a,
    veilAlpha: 0.15,
    rainIntensity: 1.0,
    windGainMult: 1.65,
  },
};

const CYCLE_ORDER: readonly ResolvedEnvironmentKind[] = ['day', 'dusk', 'night', 'storm'];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpVec3(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number,
  out: [number, number, number],
): void {
  out[0] = lerp(a[0], b[0], t);
  out[1] = lerp(a[1], b[1], t);
  out[2] = lerp(a[2], b[2], t);
}

function lerpColor(c0: number, c1: number, t: number): number {
  const r = Math.round(lerp((c0 >> 16) & 0xff, (c1 >> 16) & 0xff, t));
  const g = Math.round(lerp((c0 >> 8) & 0xff, (c1 >> 8) & 0xff, t));
  const b = Math.round(lerp(c0 & 0xff, c1 & 0xff, t));
  return (r << 16) | (g << 8) | b;
}

export function createEnvironmentFrameState(): EnvironmentFrameState {
  const p = PROFILES.day;
  return {
    activeKind: 'day',
    label: p.label,
    deepOcean: [...p.deepOcean],
    midWater: [...p.midWater],
    shallowWater: [...p.shallowWater],
    harborWater: [...p.harborWater],
    lightDir: [...p.lightDir],
    specColor: [...p.specColor],
    swellScale: p.swellScale,
    shadowAlpha: p.shadowAlpha,
    veilColor: p.veilColor,
    veilAlpha: p.veilAlpha,
    rainIntensity: p.rainIntensity,
    lightningFlash: 0,
    lightningTriggerId: 0,
    windGainMult: p.windGainMult,
  };
}

/**
 * Evaluates zero-allocation frame atmospheric, shader, weather, and storm-audio state.
 * Campaign 'auto' smoothly cosine-cycles Day -> Dusk -> Night -> Storm -> Day over 360 s of simTimeS.
 */
export function evaluateEnvironment(
  preset: EnvironmentPreset,
  mode: GameMode,
  simTimeS: number,
  reduceMotion: boolean,
  out: EnvironmentFrameState,
): EnvironmentFrameState {
  let pA = PROFILES.day;
  let pB = PROFILES.day;
  let blend = 0;

  if (preset !== 'auto') {
    pA = PROFILES[preset];
    pB = pA;
  } else if (mode === 'campaign' || mode === 'coop') {
    const t = Math.max(0, simTimeS);
    const totalCycle = CYCLE_PHASE_DURATION_S * CYCLE_ORDER.length;
    const cyclePos = t % totalCycle;
    const phaseIdx = Math.floor(cyclePos / CYCLE_PHASE_DURATION_S) % CYCLE_ORDER.length;
    const nextIdx = (phaseIdx + 1) % CYCLE_ORDER.length;
    const phaseTime = cyclePos - phaseIdx * CYCLE_PHASE_DURATION_S;
    pA = PROFILES[CYCLE_ORDER[phaseIdx] ?? 'day'];
    pB = PROFILES[CYCLE_ORDER[nextIdx] ?? 'day'];
    const raw = (phaseTime - (CYCLE_PHASE_DURATION_S - BLEND_WINDOW_S)) / BLEND_WINDOW_S;
    if (raw > 0) {
      const clamped = Math.min(1, raw);
      blend = clamped * clamped * (3 - 2 * clamped);
    }
  }

  const dominant = blend >= 0.5 ? pB : pA;
  out.activeKind = dominant.kind;
  out.label = dominant.label;

  lerpVec3(pA.deepOcean, pB.deepOcean, blend, out.deepOcean);
  lerpVec3(pA.midWater, pB.midWater, blend, out.midWater);
  lerpVec3(pA.shallowWater, pB.shallowWater, blend, out.shallowWater);
  lerpVec3(pA.harborWater, pB.harborWater, blend, out.harborWater);
  lerpVec3(pA.lightDir, pB.lightDir, blend, out.lightDir);
  const len = Math.hypot(out.lightDir[0], out.lightDir[1], out.lightDir[2]) || 1;
  out.lightDir[0] /= len;
  out.lightDir[1] /= len;
  out.lightDir[2] /= len;
  lerpVec3(pA.specColor, pB.specColor, blend, out.specColor);

  out.swellScale = lerp(pA.swellScale, pB.swellScale, blend);
  out.shadowAlpha = lerp(pA.shadowAlpha, pB.shadowAlpha, blend);
  out.veilColor = lerpColor(pA.veilColor, pB.veilColor, blend);
  out.veilAlpha = lerp(pA.veilAlpha, pB.veilAlpha, blend);
  out.rainIntensity = lerp(pA.rainIntensity, pB.rainIntensity, blend);
  out.windGainMult = lerp(pA.windGainMult, pB.windGainMult, blend);

  if (out.rainIntensity > 0.45 && !reduceMotion && simTimeS > 0.2) {
    const slot = Math.floor(simTimeS / LIGHTNING_PERIOD_S) + 1;
    const localT = simTimeS % LIGHTNING_PERIOD_S;
    if (localT < 0.24) {
      const p1 = Math.max(0, 1 - Math.abs(localT - 0.04) / 0.05);
      const p2 = Math.max(0, 1 - Math.abs(localT - 0.14) / 0.07) * 0.75;
      out.lightningFlash = Math.min(0.18, (p1 + p2) * 0.16 * out.rainIntensity);
      out.lightningTriggerId = slot;
    } else {
      out.lightningFlash = 0;
    }
  } else {
    out.lightningFlash = 0;
    out.lightningTriggerId = 0;
  }

  return out;
}
