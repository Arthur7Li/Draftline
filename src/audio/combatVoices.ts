import type { VisualEvent } from '../sim/visualEvents';

export interface NoiseBuffers {
  readonly white: AudioBuffer;
  readonly brown: AudioBuffer;
}

export function createNoiseBuffers(ctx: AudioContext): NoiseBuffers {
  const len = Math.floor(ctx.sampleRate * 1.5);
  const white = ctx.createBuffer(1, len, ctx.sampleRate);
  const brown = ctx.createBuffer(1, len, ctx.sampleRate);
  const wData = white.getChannelData(0);
  const bData = brown.getChannelData(0);
  let seed = 0x9e3779b9;
  let lastBrown = 0;

  for (let i = 0; i < len; i += 1) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    const u = ((seed >>> 0) / 0x100000000) * 2 - 1;
    wData[i] = u;
    lastBrown = (lastBrown + 0.04 * u) / 1.04;
    bData[i] = Math.max(-1, Math.min(1, lastBrown * 3.2));
  }
  return { white, brown };
}

function connectVoice(
  ctx: AudioContext,
  dest: AudioNode,
  pan: number,
  onDone?: () => void,
): { readonly bus: GainNode; readonly finish: (node: AudioScheduledSourceNode) => void } {
  const bus = ctx.createGain();
  const panner = ctx.createStereoPanner();
  panner.pan.value = pan;
  bus.connect(panner);
  panner.connect(dest);
  let notified = false;
  return {
    bus,
    finish: (node: AudioScheduledSourceNode) => {
      node.onended = () => {
        bus.disconnect();
        panner.disconnect();
        if (!notified && onDone !== undefined) {
          notified = true;
          onDone();
        }
      };
    },
  };
}

/** Synthesizes spatialized Web Audio combat voices directly from VisualEventRing events. */
export function playCombatVoice(
  ctx: AudioContext,
  dest: AudioNode,
  noise: NoiseBuffers,
  ev: VisualEvent,
  gain: number,
  pan: number,
  onDone: () => void,
): void {
  const t = ctx.currentTime;
  const gVal = Math.max(0.01, Math.min(0.8, gain));
  const { bus, finish } = connectVoice(ctx, dest, pan, onDone);

  switch (ev.kind) {
    case 'muzzle': {
      const s = ev.scale;
      const isLight = s < 0.85;
      const isHeavy = s >= 1.5;
      const dur = isLight ? 0.065 : isHeavy ? 0.25 : 0.14;

      const osc = ctx.createOscillator();
      osc.type = isLight ? 'triangle' : 'sine';
      const f0 = isLight ? 240 : isHeavy ? 115 : 170;
      const f1 = isLight ? 85 : isHeavy ? 32 : 48;
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.85);
      const oGain = ctx.createGain();
      oGain.gain.setValueAtTime(gVal * (isHeavy ? 0.55 : 0.4), t);
      oGain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(oGain).connect(bus);

      const src = ctx.createBufferSource();
      src.buffer = isHeavy ? noise.brown : noise.white;
      const filt = ctx.createBiquadFilter();
      filt.type = isLight ? 'bandpass' : 'lowpass';
      filt.frequency.setValueAtTime(isLight ? 1600 : isHeavy ? 2100 : 1050, t);
      filt.frequency.exponentialRampToValueAtTime(isLight ? 700 : 240, t + dur);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(gVal * (isLight ? 0.28 : 0.42), t);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      src.connect(filt).connect(nGain).connect(bus);

      finish(src);
      osc.start(t); osc.stop(t + dur);
      src.start(t); src.stop(t + dur);
      return;
    }

    case 'launch': {
      const dur = 0.28;
      const src = ctx.createBufferSource();
      src.buffer = noise.white;
      const filt = ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.Q.value = 2.2;
      filt.frequency.setValueAtTime(340, t);
      filt.frequency.exponentialRampToValueAtTime(1450, t + dur * 0.8);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.01, t);
      nGain.gain.linearRampToValueAtTime(gVal * 0.36, t + 0.04);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      src.connect(filt).connect(nGain).connect(bus);
      finish(src);
      src.start(t); src.stop(t + dur);
      return;
    }

    case 'hull_hit': {
      const dur = ev.armored ? 0.14 : 0.11;
      const osc = ctx.createOscillator();
      osc.type = ev.armored ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(ev.armored ? 1850 : 195, t);
      osc.frequency.exponentialRampToValueAtTime(ev.armored ? 1050 : 68, t + dur);
      const oGain = ctx.createGain();
      oGain.gain.setValueAtTime(gVal * (ev.armored ? 0.28 : 0.36), t);
      oGain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(oGain).connect(bus);

      const src = ctx.createBufferSource();
      src.buffer = noise.white;
      const filt = ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.value = ev.armored ? 2600 : 620;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(gVal * 0.25, t);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + dur * 0.7);
      src.connect(filt).connect(nGain).connect(bus);

      finish(osc);
      osc.start(t); osc.stop(t + dur);
      src.start(t); src.stop(t + dur * 0.7);
      return;
    }

    case 'water_splash':
    case 'terrain_hit': {
      const dur = ev.kind === 'water_splash' ? 0.18 : 0.1;
      const src = ctx.createBufferSource();
      src.buffer = noise.white;
      const filt = ctx.createBiquadFilter();
      filt.type = ev.kind === 'water_splash' ? 'lowpass' : 'bandpass';
      filt.frequency.setValueAtTime(ev.kind === 'water_splash' ? 480 : 820, t);
      filt.frequency.exponentialRampToValueAtTime(160, t + dur);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(gVal * 0.28, t);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      src.connect(filt).connect(nGain).connect(bus);
      finish(src);
      src.start(t); src.stop(t + dur);
      return;
    }

    case 'intercept': {
      const dur = 0.12;
      const src = ctx.createBufferSource();
      src.buffer = noise.white;
      const filt = ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.value = 1750;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(gVal * 0.34, t);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      src.connect(filt).connect(nGain).connect(bus);
      finish(src);
      src.start(t); src.stop(t + dur);
      return;
    }

    case 'block_destroyed': {
      const dur = 0.14;
      const src = ctx.createBufferSource();
      src.buffer = noise.white;
      const filt = ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.setValueAtTime(980, t);
      filt.frequency.exponentialRampToValueAtTime(220, t + dur);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(gVal * 0.34, t);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      src.connect(filt).connect(nGain).connect(bus);
      finish(src);
      src.start(t); src.stop(t + dur);
      return;
    }

    case 'explosion':
    case 'ship_sunk': {
      const isSunk = ev.kind === 'ship_sunk';
      const dur = isSunk ? 0.78 : Math.min(0.46, 0.28 + ev.scale * 0.04);
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(isSunk ? 66 : 92, t);
      osc.frequency.exponentialRampToValueAtTime(isSunk ? 20 : 28, t + dur * 0.9);
      const oGain = ctx.createGain();
      oGain.gain.setValueAtTime(gVal * (isSunk ? 0.72 : 0.56), t);
      oGain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(oGain).connect(bus);

      const src = ctx.createBufferSource();
      src.buffer = noise.brown;
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(isSunk ? 420 : 680, t);
      filt.frequency.exponentialRampToValueAtTime(85, t + dur);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(gVal * (isSunk ? 0.65 : 0.48), t);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      src.connect(filt).connect(nGain).connect(bus);

      finish(src);
      osc.start(t); osc.stop(t + dur);
      src.start(t); src.stop(t + dur);
      return;
    }
  }
}

export function playThunderVoice(ctx: AudioContext, dest: AudioNode, noise: NoiseBuffers): void {
  const t = ctx.currentTime;
  const dur = 1.35;
  const src = ctx.createBufferSource();
  src.buffer = noise.brown;
  const filt = ctx.createBiquadFilter();
  filt.type = 'lowpass';
  filt.frequency.setValueAtTime(220, t);
  filt.frequency.exponentialRampToValueAtTime(65, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.01, t);
  g.gain.linearRampToValueAtTime(0.26, t + 0.14);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(filt).connect(g).connect(dest);
  src.onended = () => { filt.disconnect(); g.disconnect(); };
  src.start(t);
  src.stop(t + dur);
}

/** Plays a subtle 2-tone CIC alert chirp for incoming closing missiles or torpedoes. */
export function playCicAlertChirp(ctx: AudioContext, dest: AudioNode, isTorpedo: boolean): void {
  const t = ctx.currentTime;
  const f0 = isTorpedo ? 520 : 880;
  const f1 = isTorpedo ? 660 : 1180;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(f0, t);
  osc.frequency.setValueAtTime(f1, t + 0.085);
  g.gain.setValueAtTime(0.001, t);
  g.gain.linearRampToValueAtTime(0.085, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
  osc.connect(g).connect(dest);
  osc.onended = () => { g.disconnect(); };
  osc.start(t);
  osc.stop(t + 0.18);
}
