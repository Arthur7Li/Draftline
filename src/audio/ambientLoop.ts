import type { EnvironmentFrameState } from '../render/environment';
import type { NoiseBuffers } from './combatVoices';

/**
 * Low-CPU continuous Web Audio ambient synthesizer for zoom- & weather-reactive ocean surf,
 * Storm rain/wind hiss, and subtle World Chart CIC radar hum.
 */
export class AmbientAudioLoop {
  private readonly seaGain: GainNode;
  private readonly seaFilter: BiquadFilterNode;
  private readonly rainGain: GainNode;
  private readonly rainFilter: BiquadFilterNode;
  private readonly chartGain: GainNode;
  private readonly seaSource: AudioBufferSourceNode;
  private readonly rainSource: AudioBufferSourceNode;
  private readonly chartOsc: OscillatorNode;
  private started = false;

  constructor(ctx: AudioContext, ambientDest: AudioNode, noise: NoiseBuffers) {
    this.seaFilter = ctx.createBiquadFilter();
    this.seaFilter.type = 'lowpass';
    this.seaFilter.frequency.value = 340;
    this.seaGain = ctx.createGain();
    this.seaGain.gain.value = 0;

    this.rainFilter = ctx.createBiquadFilter();
    this.rainFilter.type = 'bandpass';
    this.rainFilter.frequency.value = 1800;
    this.rainFilter.Q.value = 0.7;
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0;

    this.chartGain = ctx.createGain();
    this.chartGain.gain.value = 0;

    this.seaSource = ctx.createBufferSource();
    this.seaSource.buffer = noise.brown;
    this.seaSource.loop = true;
    this.seaSource.connect(this.seaFilter).connect(this.seaGain).connect(ambientDest);

    this.rainSource = ctx.createBufferSource();
    this.rainSource.buffer = noise.white;
    this.rainSource.loop = true;
    this.rainSource.connect(this.rainFilter).connect(this.rainGain).connect(ambientDest);

    this.chartOsc = ctx.createOscillator();
    this.chartOsc.type = 'sine';
    this.chartOsc.frequency.value = 110;
    this.chartOsc.connect(this.chartGain).connect(ambientDest);
  }

  ensureStarted(): void {
    if (this.started) return;
    this.started = true;
    this.seaSource.start();
    this.rainSource.start();
    this.chartOsc.start();
  }

  update(
    ctx: AudioContext,
    active: boolean,
    paused: boolean,
    env: EnvironmentFrameState,
    pixelsPerMeter: number,
    chartOpen: boolean,
  ): void {
    this.ensureStarted();
    const t = ctx.currentTime;
    const zoomPresence = Math.max(0.35, Math.min(1.15, pixelsPerMeter / 11));
    const pauseMult = paused ? 0.35 : 1.0;

    const targetSea = active ? 0.14 * env.windGainMult * zoomPresence * pauseMult : 0;
    const targetSeaHz = 240 + zoomPresence * 160 + (env.windGainMult - 0.8) * 180;
    const targetRain = active ? 0.085 * env.rainIntensity * pauseMult : 0;
    const targetChart = active && chartOpen ? 0.022 : 0;

    this.seaGain.gain.setTargetAtTime(targetSea, t, 0.18);
    this.seaFilter.frequency.setTargetAtTime(Math.max(160, Math.min(750, targetSeaHz)), t, 0.25);
    this.rainGain.gain.setTargetAtTime(targetRain, t, 0.2);
    this.chartGain.gain.setTargetAtTime(targetChart, t, 0.12);
  }

  destroy(): void {
    if (this.started) {
      try {
        this.seaSource.stop();
        this.rainSource.stop();
        this.chartOsc.stop();
      } catch {
        // Ignore already stopped sources
      }
    }
    this.seaSource.disconnect();
    this.seaFilter.disconnect();
    this.seaGain.disconnect();
    this.rainSource.disconnect();
    this.rainFilter.disconnect();
    this.rainGain.disconnect();
    this.chartOsc.disconnect();
    this.chartGain.disconnect();
  }
}
