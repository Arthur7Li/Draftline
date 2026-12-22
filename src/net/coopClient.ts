import { applyActiveModPacks } from '../mods/modLoader';
import type { CoopPingKind, CoopPlayerIdentity, CoopRealmSave } from '../schemas/coop';
import { CoopServerMsgSchema, type CoopClientMsg, type CoopCommand } from '../schemas/coopNet';
import type { ReadonlyWorldState } from '../sim/worldTypes';
import { downloadJsonFile, syncActiveModsFromStorage } from '../ui/modStorage';
import { ClientWorldState, type CoopOverlayData } from './clientWorldState';

export type CoopConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

const INPUT_INTERVAL_MS = 33;
const CONNECT_TIMEOUT_MS = 10_000;
const RTT_PROBE_INTERVAL_MS = 2500;
const RECONNECT_DELAYS_MS: readonly number[] = [1500, 3000, 5000];

/** Browser WebSocket client with RTT telemetry, bounded auto-reconnect & local mod sandbox isolation. */
export class CoopClient {
  readonly worldState = new ClientWorldState();

  private ws: WebSocket | null = null;
  private status: CoopConnectionStatus = 'disconnected';
  private lastError: string | null = null;
  private rttMs: number | null = null;
  private readonly listeners = new Set<() => void>();
  private readonly disconnectListeners = new Set<(reason: string) => void>();
  private readonly welcomeListeners = new Set<() => void>();

  private lastWsUrl: string | null = null;
  private lastIdentity: CoopPlayerIdentity | null = null;
  private manualDisconnect = false;
  private reconnectTimer: number | null = null;
  private connectTimer: number | null = null;
  private connectEpoch = 0;

  private inputSeq = 0;
  private throttle = 0;
  private turn = 0;
  private aimX = 0;
  private aimY = 0;
  private fireGroupsMask = 0;
  private lastInputSendMs = 0;
  private lastRttProbeMs = 0;
  private lastParseWarnMs = 0;
  private inputDirty = false;
  private disposed = false;

  getStatus(): CoopConnectionStatus { return this.status; }
  getLastError(): string | null { return this.lastError; }
  getRttMs(): number | null { return this.rttMs; }
  clearError(): void { if (this.lastError !== null) { this.lastError = null; this.emit(); } }

  subscribeStatus(fn: () => void): () => void { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  onDisconnect(fn: (reason: string) => void): () => void { this.disconnectListeners.add(fn); return () => this.disconnectListeners.delete(fn); }
  onWelcome(fn: () => void): () => void { this.welcomeListeners.add(fn); return () => this.welcomeListeners.delete(fn); }
  private emit(): void { for (const fn of this.listeners) fn(); }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) { window.clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
  }
  private clearConnectTimer(): void {
    if (this.connectTimer !== null) { window.clearTimeout(this.connectTimer); this.connectTimer = null; }
  }

  connect(wsUrl: string, identity: CoopPlayerIdentity): Promise<void> {
    this.disconnect(false);
    this.manualDisconnect = false;
    this.lastWsUrl = wsUrl;
    this.lastIdentity = identity;
    this.rttMs = null;
    this.status = 'connecting';
    this.lastError = null;
    this.emit();
    return this.openSocketAttempt(wsUrl, identity, true);
  }

  private openSocketAttempt(wsUrl: string, identity: CoopPlayerIdentity, isInitial: boolean): Promise<void> {
    const epoch = ++this.connectEpoch;
    return new Promise((resolve, reject) => {
      let settled = false;
      let socket: WebSocket;
      try {
        socket = new WebSocket(wsUrl);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Invalid WebSocket URL';
        this.status = 'error'; this.lastError = msg; this.emit();
        reject(new Error(msg));
        return;
      }
      this.ws = socket;

      this.clearConnectTimer();
      const timer = window.setTimeout(() => {
        if (settled || epoch !== this.connectEpoch || this.ws !== socket) return;
        settled = true;
        this.connectTimer = null;
        this.ws = null;
        try { socket.close(); } catch { /* ignore */ }
        if (isInitial) { this.status = 'error'; this.lastError = 'Connection timed out'; this.emit(); }
        reject(new Error('Connection timed out'));
      }, CONNECT_TIMEOUT_MS);
      this.connectTimer = timer;

      const failBeforeWelcome = (reason: string) => {
        if (settled) return;
        settled = true;
        if (this.connectTimer === timer) this.connectTimer = null;
        window.clearTimeout(timer);
        if (epoch === this.connectEpoch && this.ws === socket) this.ws = null;
        try { socket.close(); } catch { /* ignore */ }
        if (isInitial && epoch === this.connectEpoch) { this.status = 'error'; this.lastError = reason; this.emit(); }
        reject(new Error(reason));
      };

      socket.addEventListener('open', () => {
        if (epoch !== this.connectEpoch || this.ws !== socket) return;
        this.send({ type: 'hello', identity });
      });

      socket.addEventListener('message', (ev) => {
        if (epoch !== this.connectEpoch || this.ws !== socket || typeof ev.data !== 'string') return;
        let json: unknown;
        try { json = JSON.parse(ev.data); } catch { return; }
        const parsed = CoopServerMsgSchema.safeParse(json);
        if (!parsed.success) {
          const now = performance.now();
          if (now - this.lastParseWarnMs > 2000) {
            this.lastParseWarnMs = now;
            console.warn('[CoopClient] Invalid server message dropped:', parsed.error.issues[0]);
          }
          return;
        }
        const msg = parsed.data;
        if (msg.type === 'welcome') {
          applyActiveModPacks(msg.modPacks);
          this.worldState.applyWelcome(msg);
          this.status = 'connected'; this.lastError = null;
          this.lastRttProbeMs = 0;
          if (!settled) { settled = true; if (this.connectTimer === timer) this.connectTimer = null; window.clearTimeout(timer); resolve(); }
          for (const fn of this.welcomeListeners) fn();
          this.emit();
          return;
        }
        if (msg.type === 'pong_rtt') {
          const sample = Math.max(0, performance.now() - msg.sentAtMs);
          this.rttMs = this.rttMs === null ? Math.round(sample) : Math.round(this.rttMs * 0.7 + sample * 0.3);
          return;
        }
        if (msg.type === 'chunk_discovered') { this.worldState.applyChunkDiscovered(msg); return; }
        if (msg.type === 'snapshot') { this.worldState.applySnapshot(msg, performance.now()); return; }
        if (msg.type === 'backup_data') {
          const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
          downloadJsonFile(`draftline-realm-${msg.save.realmId}-${stamp}.json`, msg.save);
          return;
        }
        if (msg.type === 'error') {
          this.lastError = msg.message;
          if (!settled) { failBeforeWelcome(msg.message); return; }
          this.emit();
        }
      });

      socket.addEventListener('close', (ev) => {
        if (epoch !== this.connectEpoch || this.ws !== socket) {
          if (!settled) { window.clearTimeout(timer); failBeforeWelcome(ev.reason || 'Superseded'); }
          return;
        }
        this.ws = null;
        const reason = ev.reason || 'Disconnected from Realm';
        if (!settled) { failBeforeWelcome(reason); return; }
        if (this.manualDisconnect || this.disposed || ev.code === 1000 || ev.code === 4001 || ev.code === 4002) {
          this.finishDisconnect(reason);
          return;
        }
        this.attemptReconnect(0, reason, epoch);
      });

      socket.addEventListener('error', () => {
        if (epoch !== this.connectEpoch || this.ws !== socket || settled) return;
        failBeforeWelcome('Unable to reach Realm server');
      });
    });
  }

  private resetTransientState(): void {
    this.worldState.reset(); this.rttMs = null;
    this.throttle = 0; this.turn = 0; this.fireGroupsMask = 0; this.inputDirty = false;
  }

  private attemptReconnect(attemptIdx: number, reason: string, epoch: number): void {
    const delayMs = RECONNECT_DELAYS_MS[attemptIdx];
    const url = this.lastWsUrl;
    const id = this.lastIdentity;
    if (epoch !== this.connectEpoch || delayMs === undefined || url === null || id === null || this.manualDisconnect || this.disposed) {
      if (epoch === this.connectEpoch) this.finishDisconnect(reason);
      return;
    }
    this.status = 'connecting';
    this.emit();
    this.clearReconnectTimer();
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (epoch !== this.connectEpoch || this.manualDisconnect || this.disposed) return;
      const attemptEpoch = this.connectEpoch + 1;
      void this.openSocketAttempt(url, id, false).catch((err) => {
        if (this.manualDisconnect || this.disposed || this.connectEpoch !== attemptEpoch) return;
        const msg = err instanceof Error ? err.message : reason;
        const fatal = /passcode|replaced|full/i.test(msg);
        if (fatal) { this.finishDisconnect(msg); return; }
        this.attemptReconnect(attemptIdx + 1, msg, attemptEpoch);
      });
    }, delayMs);
  }

  private finishDisconnect(reason: string): void {
    this.clearReconnectTimer();
    this.resetTransientState();
    this.status = 'disconnected';
    syncActiveModsFromStorage();
    this.emit();
    for (const fn of this.disconnectListeners) fn(reason);
  }

  private send(msg: CoopClientMsg): void {
    if (this.ws === null || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify(msg));
  }

  setHelm(throttle: number, turn: number): void {
    if (this.throttle === throttle && this.turn === turn) return;
    this.throttle = throttle; this.turn = turn;
    this.flushInput(performance.now(), true);
  }

  setAim(worldX_M: number, worldY_M: number): void { this.aimX = worldX_M; this.aimY = worldY_M; this.inputDirty = true; }
  setFiring(groupsMask: number): void {
    if (this.fireGroupsMask === groupsMask) return;
    this.fireGroupsMask = groupsMask;
    this.flushInput(performance.now(), true);
  }

  private flushInput(nowMs: number, force = false): void {
    if (this.status !== 'connected') return;
    if (!force && (!this.inputDirty || nowMs - this.lastInputSendMs < INPUT_INTERVAL_MS)) return;
    this.inputDirty = false; this.lastInputSendMs = nowMs; this.inputSeq += 1;
    this.send({ type: 'input', seq: this.inputSeq, throttle: this.throttle, turn: this.turn, aimWorldX_M: this.aimX, aimWorldY_M: this.aimY, fireGroupsMask: this.fireGroupsMask });
  }

  stepFrame(nowMs: number): ReadonlyWorldState {
    this.flushInput(nowMs, false);
    if (this.status === 'connected' && nowMs - this.lastRttProbeMs >= RTT_PROBE_INTERVAL_MS) {
      this.lastRttProbeMs = nowMs;
      this.send({ type: 'ping_rtt', sentAtMs: performance.now() });
    }
    return this.worldState.evaluate(nowMs);
  }

  setDrydock(inDrydock: boolean): void { this.send({ type: 'set_drydock', inDrydock }); }
  sendCommand(cmd: CoopCommand): void { this.send({ type: 'command', cmd }); }
  sendPing(kind: CoopPingKind, x_M: number, y_M: number): void { this.send({ type: 'ping_map', kind, x_M, y_M }); }
  requestBackup(passcode?: string): void { this.send({ type: 'request_backup', passcode }); }
  sendAdminRestore(passcode: string, save: CoopRealmSave): void { this.send({ type: 'admin_restore_realm', passcode, save }); }
  sendAdminReset(passcode: string, seed?: number): void { this.send({ type: 'admin_reset_realm', passcode, seed }); }
  getOverlayData(): CoopOverlayData { return this.worldState.getOverlayData(); }

  disconnect(restoreLocalMods = true): void {
    this.connectEpoch += 1;
    this.manualDisconnect = true;
    this.clearConnectTimer();
    this.clearReconnectTimer();
    const socket = this.ws; this.ws = null;
    if (socket !== null) { try { socket.close(1000, 'Client disconnect'); } catch { /* ignore */ } }
    this.resetTransientState();
    this.status = 'disconnected';
    if (restoreLocalMods) syncActiveModsFromStorage();
    this.emit();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.disconnect(true);
    this.listeners.clear();
    this.disconnectListeners.clear();
    this.welcomeListeners.clear();
  }
}
