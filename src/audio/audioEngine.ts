import type { AppScreen } from '../appSession';
import type { EnvironmentFrameState } from '../render/environment';
import type { ReadonlyCameraView } from '../render/viewport';
import { DEFAULT_AUDIO_SETTINGS, type AudioSettings } from '../schemas/graphicsSettings';
import type { ReadonlyWorldState } from '../sim/worldTypes';
import { AmbientAudioLoop } from './ambientLoop';
import { createNoiseBuffers, playCicAlertChirp, playCombatVoice, playThunderVoice, type NoiseBuffers } from './combatVoices';
import {
  computeSpatialAudio,
  getEventRefDistanceM,
  resolveEventSoundBucket,
  SoundCooldownGate,
  type SpatialAudioOut,
} from './soundProfiles';

export type UiSoundKind = 'click' | 'tab' | 'toggle' | 'confirm';

/**
 * Coordinates lazy Web Audio context unlock, master/channel gain buses, spatialized
 * VisualEventRing combat synthesis, weather-adaptive sea ambience, and workstation UI ticks.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private uiGain: GainNode | null = null;
  private noise: NoiseBuffers | null = null;
  private ambientLoop: AmbientAudioLoop | null = null;

  private settings: AudioSettings = DEFAULT_AUDIO_SETTINGS;
  private readonly cooldowns = new SoundCooldownGate(24);
  private readonly spatialOut: SpatialAudioOut = { gain: 0, pan: 0, audible: false };
  private lastVisualSeq = 0;
  private lastLightningId = 0;
  private lastCicAlertMs = 0;
  private destroyed = false;

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('pointerdown', this.onUserGesture, true);
      window.addEventListener('keydown', this.onUserGesture, true);
      window.addEventListener('click', this.onDocumentClick, true);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
    }
  }

  private readonly onVisibilityChange = (): void => {
    if (this.ctx === null || this.destroyed) return;
    if (document.hidden) {
      if (this.ctx.state === 'running') void this.ctx.suspend().catch(() => undefined);
    } else if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
  };

  private readonly onUserGesture = (): void => {
    this.ensureContext();
  };

  private readonly onDocumentClick = (e: MouseEvent): void => {
    const target = e.target as HTMLElement | null;
    if (target === null) return;
    const interactive = target.closest('button, [role="tab"], [role="switch"]');
    if (interactive === null || (interactive as HTMLButtonElement).disabled) return;
    const hint = interactive.getAttribute('data-ui-sound');
    const kind: UiSoundKind =
      hint === 'tab' || interactive.getAttribute('role') === 'tab'
        ? 'tab'
        : hint === 'toggle' || interactive.getAttribute('role') === 'switch'
          ? 'toggle'
          : hint === 'confirm'
            ? 'confirm'
            : 'click';
    this.playUiSound(kind);
  };

  private ensureContext(): AudioContext | null {
    if (this.destroyed || typeof window === 'undefined') return null;
    const AudioCtor = window.AudioContext;
    if (AudioCtor === undefined) return null;
    if (this.ctx === null) {
      const ctx = new AudioCtor();
      const master = ctx.createGain();
      const sfx = ctx.createGain();
      const ambient = ctx.createGain();
      const ui = ctx.createGain();
      master.gain.value = this.settings.muted ? 0 : this.settings.masterVolume;
      sfx.gain.value = this.settings.sfxVolume;
      ambient.gain.value = this.settings.ambientVolume;
      ui.gain.value = this.settings.uiVolume;
      sfx.connect(master);
      ambient.connect(master);
      ui.connect(master);
      master.connect(ctx.destination);
      const noise = createNoiseBuffers(ctx);
      this.ctx = ctx;
      this.masterGain = master;
      this.sfxGain = sfx;
      this.ambientGain = ambient;
      this.uiGain = ui;
      this.noise = noise;
      this.ambientLoop = new AmbientAudioLoop(ctx, ambient, noise);
      this.syncGains();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  applySettings(audio: AudioSettings): void {
    this.settings = audio;
    this.syncGains();
  }

  private syncGains(): void {
    if (this.ctx === null || this.masterGain === null || this.sfxGain === null || this.ambientGain === null || this.uiGain === null) {
      return;
    }
    const t = this.ctx.currentTime;
    const master = this.settings.muted ? 0 : this.settings.masterVolume;
    this.masterGain.gain.setTargetAtTime(master, t, 0.03);
    this.sfxGain.gain.setTargetAtTime(this.settings.sfxVolume, t, 0.03);
    this.ambientGain.gain.setTargetAtTime(this.settings.ambientVolume, t, 0.05);
    this.uiGain.gain.setTargetAtTime(this.settings.uiVolume, t, 0.03);
  }

  resetCursor(): void {
    this.lastVisualSeq = 0;
    this.lastLightningId = 0;
    this.lastCicAlertMs = 0;
    this.cooldowns.reset();
  }

  syncCursorToLatest(latestSeq: number): void {
    this.lastVisualSeq = latestSeq;
  }

  playUiSound(kind: UiSoundKind): void {
    if (this.settings.muted || this.settings.masterVolume <= 0.01 || this.settings.uiVolume <= 0.01) return;
    const ctx = this.ensureContext();
    if (ctx === null || this.uiGain === null) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().then(() => { if (!this.destroyed && ctx.state === 'running') this.triggerUiTone(ctx, kind); }).catch(() => { /* ignore autoplay policy */ });
      return;
    }
    if (ctx.state === 'running') this.triggerUiTone(ctx, kind);
  }
  private triggerUiTone(ctx: AudioContext, kind: UiSoundKind): void {
    if (this.uiGain === null) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    const dur = kind === 'confirm' ? 0.055 : 0.026;
    const freq0 = kind === 'tab' ? 620 : kind === 'toggle' ? 740 : kind === 'confirm' ? 520 : 480;
    const freq1 = kind === 'confirm' ? 780 : freq0 * 0.75;
    osc.frequency.setValueAtTime(freq0, t);
    osc.frequency.exponentialRampToValueAtTime(freq1, t + dur);
    g.gain.setValueAtTime(0.08, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g).connect(this.uiGain);
    osc.onended = () => { g.disconnect(); };
    osc.start(t);
    osc.stop(t + dur);
  }

  playTestSample(): void {
    this.ensureContext();
    this.playUiSound('confirm');
  }

  step(
    state: ReadonlyWorldState | null,
    screen: AppScreen,
    cam: ReadonlyCameraView,
    env: EnvironmentFrameState,
    chartOpen: boolean,
  ): void {
    if (this.destroyed) return;
    if (this.ctx === null) {
      if (state !== null) this.lastVisualSeq = state.visualEvents.latestSeq;
      return;
    }

    const inGame = state !== null && screen === 'playing';
    this.ambientLoop?.update(
      this.ctx,
      inGame,
      state?.paused ?? false,
      env,
      cam.pixelsPerMeter,
      chartOpen,
    );

    if (!inGame || state === null) return;

    const ring = state.visualEvents;
    if (ring.latestSeq < this.lastVisualSeq) {
      this.lastVisualSeq = 0;
      this.cooldowns.reset();
    }

    const sfxAudible =
      this.ctx.state === 'running' &&
      !this.settings.muted &&
      this.settings.masterVolume > 0.01 &&
      this.settings.sfxVolume > 0.01 &&
      this.sfxGain !== null &&
      this.noise !== null;

    const ambientAudible =
      this.ctx.state === 'running' &&
      !this.settings.muted &&
      this.settings.masterVolume > 0.01 &&
      this.settings.ambientVolume > 0.01 &&
      this.ambientGain !== null &&
      this.noise !== null;

    if (env.lightningTriggerId === 0) {
      this.lastLightningId = 0;
    } else if (env.lightningTriggerId > this.lastLightningId) {
      this.lastLightningId = env.lightningTriggerId;
      if (ambientAudible && this.noise !== null && this.ambientGain !== null) {
        playThunderVoice(this.ctx, this.ambientGain, this.noise);
      }
    }

    if (ring.latestSeq === this.lastVisualSeq) { this.maybePlayCicAlert(state); return; }
    const startSeq = Math.max(this.lastVisualSeq + 1, ring.latestSeq - ring.capacity + 1);
    const nowMs = performance.now();

    for (let seq = startSeq; seq <= ring.latestSeq; seq += 1) {
      const ev = ring.entries[seq % ring.capacity];
      if (ev === undefined || ev.seq !== seq || !sfxAudible || this.sfxGain === null || this.noise === null) continue;
      const refDist = getEventRefDistanceM(ev.kind, ev.scale);
      computeSpatialAudio(ev.x_M, ev.y_M, cam, refDist, this.spatialOut);
      if (!this.spatialOut.audible) continue;
      const bucket = resolveEventSoundBucket(ev);
      if (!this.cooldowns.canPlay(bucket, nowMs)) continue;
      playCombatVoice(
        this.ctx,
        this.sfxGain,
        this.noise,
        ev,
        this.spatialOut.gain,
        this.spatialOut.pan,
        () => this.cooldowns.releaseVoice(),
      );
    }
    this.lastVisualSeq = ring.latestSeq;
    this.maybePlayCicAlert(state);
  }

  private maybePlayCicAlert(state: ReadonlyWorldState): void {
    if (this.ctx === null || this.ctx.state !== 'running' || this.uiGain === null || state.paused || state.flagship === null) return;
    if (this.settings.muted || this.settings.masterVolume <= 0.01 || this.settings.uiVolume <= 0.01) return;
    const nowMs = performance.now();
    if (nowMs - this.lastCicAlertMs < 2200) return;
    const fs = state.flagship;
    for (let i = 0; i < state.projectiles.length; i += 1) {
      const p = state.projectiles[i];
      if (p === undefined || p.faction === fs.faction) continue;
      if (p.style !== 'missile' && p.style !== 'hypersonic' && p.style !== 'torpedo') continue;
      const isTorp = p.style === 'torpedo';
      const maxR = isTorp ? 110 : 185;
      const dx = fs.x_M - p.x_M;
      const dy = fs.y_M - p.y_M;
      if (dx * dx + dy * dy <= maxR * maxR && dx * p.vx_MS + dy * p.vy_MS > 0) {
        this.lastCicAlertMs = nowMs;
        playCicAlertChirp(this.ctx, this.uiGain, isTorp);
        return;
      }
    }
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', this.onUserGesture, true);
      window.removeEventListener('keydown', this.onUserGesture, true);
      window.removeEventListener('click', this.onDocumentClick, true);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    }
    this.ambientLoop?.destroy();
    this.ambientLoop = null;
    if (this.ctx !== null) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
  }
}
