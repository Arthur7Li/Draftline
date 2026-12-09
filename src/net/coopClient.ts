import { applyActiveModPacks } from '../mods/modLoader';
import type { CoopPingKind, CoopPlayerIdentity } from '../schemas/coop';
import { CoopServerMsgSchema, type CoopClientMsg, type CoopCommand } from '../schemas/coopNet';
import type { ReadonlyWorldState } from '../sim/worldTypes';
import { downloadJsonFile, syncActiveModsFromStorage } from '../ui/modStorage';
import { ClientWorldState, type CoopOverlayData } from './clientWorldState';

export type CoopConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

const INPUT_INTERVAL_MS = 33;
const CONNECT_TIMEOUT_MS = 10_000;

/** Browser WebSocket client managing the Realm-Lite server link and local mod sandbox isolation. */
export class CoopClient {
  readonly worldState = new ClientWorldState();

  private ws: WebSocket | null = null;
  private status: CoopConnectionStatus = 'disconnected';
  private lastError: string | null = null;
  private readonly listeners = new Set<() => void>();
  private readonly disconnectListeners = new Set<(reason: string) => void>();

  private inputSeq = 0;
  private throttle = 0;
  private turn = 0;
  private aimX = 0;
  private aimY = 0;
  private fireGroupsMask = 0;
  private lastInputSendMs = 0;
  private inputDirty = false;
  private disposed = false;

  getStatus(): CoopConnectionStatus { return this.status; }
  getLastError(): string | null { return this.lastError; }

  subscribeStatus(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  onDisconnect(fn: (reason: string) => void): () => void {
    this.disconnectListeners.add(fn);
    return () => this.disconnectListeners.delete(fn);
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }

  connect(wsUrl: string, identity: CoopPlayerIdentity): Promise<void> {
    this.disconnect(false);
    this.status = 'connecting';
    this.lastError = null;
    this.emit();

    return new Promise((resolve, reject) => {
      let settled = false;
      let socket: WebSocket;
      try {
        socket = new WebSocket(wsUrl);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Invalid WebSocket URL';
        this.status = 'error';
        this.lastError = msg;
        this.emit();
        reject(new Error(msg));
        return;
      }
      this.ws = socket;

      const timer = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        this.disconnect(false);
        this.status = 'error';
        this.lastError = 'Connection timed out';
        this.emit();
        reject(new Error('Connection timed out'));
      }, CONNECT_TIMEOUT_MS);

      const failConnect = (reason: string) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        this.status = 'error';
        this.lastError = reason;
        this.ws = null;
        try { socket.close(); } catch { /* ignore */ }
        this.emit();
        reject(new Error(reason));
      };

      socket.addEventListener('open', () => {
        if (this.ws !== socket) return;
        this.send({ type: 'hello', identity });
      });

      socket.addEventListener('message', (ev) => {
        if (this.ws !== socket || typeof ev.data !== 'string') return;
        let json: unknown;
        try { json = JSON.parse(ev.data); } catch { return; }
        const parsed = CoopServerMsgSchema.safeParse(json);
        if (!parsed.success) return;
        const msg = parsed.data;

        if (msg.type === 'welcome') {
          applyActiveModPacks(msg.modPacks);
          this.worldState.applyWelcome(msg);
          this.status = 'connected';
          this.lastError = null;
          if (!settled) {
            settled = true;
            window.clearTimeout(timer);
            resolve();
          }
          this.emit();
          return;
        }
        if (msg.type === 'chunk_discovered') {
          this.worldState.applyChunkDiscovered(msg);
          return;
        }
        if (msg.type === 'snapshot') {
          this.worldState.applySnapshot(msg, performance.now());
          return;
        }
        if (msg.type === 'backup_data') {
          const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
          downloadJsonFile(`draftline-realm-${msg.save.realmId}-${stamp}.json`, msg.save);
          return;
        }
        if (msg.type === 'error') {
          this.lastError = msg.message;
          if (!settled) {
            failConnect(msg.message);
            return;
          }
          this.emit();
        }
      });

      socket.addEventListener('close', (ev) => {
        if (this.ws !== socket) return;
        this.ws = null;
        if (!settled) {
          failConnect(ev.reason || 'Server closed connection');
          return;
        }
        this.status = 'disconnected';
        syncActiveModsFromStorage();
        this.emit();
        for (const fn of this.disconnectListeners) fn(ev.reason || 'Disconnected from Realm');
      });

      socket.addEventListener('error', () => {
        if (this.ws !== socket || settled) return;
        failConnect('Unable to reach Realm server');
      });
    });
  }

  private send(msg: CoopClientMsg): void {
    if (this.ws === null || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify(msg));
  }

  setHelm(throttle: number, turn: number): void {
    if (this.throttle === throttle && this.turn === turn) return;
    this.throttle = throttle;
    this.turn = turn;
    this.flushInput(performance.now(), true);
  }

  setAim(worldX_M: number, worldY_M: number): void {
    this.aimX = worldX_M;
    this.aimY = worldY_M;
    this.inputDirty = true;
  }

  setFiring(groupsMask: number): void {
    if (this.fireGroupsMask === groupsMask) return;
    this.fireGroupsMask = groupsMask;
    this.flushInput(performance.now(), true);
  }

  private flushInput(nowMs: number, force = false): void {
    if (this.status !== 'connected') return;
    if (!force && (!this.inputDirty || nowMs - this.lastInputSendMs < INPUT_INTERVAL_MS)) return;
    this.inputDirty = false;
    this.lastInputSendMs = nowMs;
    this.inputSeq += 1;
    this.send({
      type: 'input',
      seq: this.inputSeq,
      throttle: this.throttle,
      turn: this.turn,
      aimWorldX_M: this.aimX,
      aimWorldY_M: this.aimY,
      fireGroupsMask: this.fireGroupsMask,
    });
  }

  stepFrame(nowMs: number): ReadonlyWorldState {
    this.flushInput(nowMs, false);
    return this.worldState.evaluate(nowMs);
  }

  setDrydock(inDrydock: boolean): void {
    this.send({ type: 'set_drydock', inDrydock });
  }

  sendCommand(cmd: CoopCommand): void {
    this.send({ type: 'command', cmd });
  }

  sendPing(kind: CoopPingKind, x_M: number, y_M: number): void {
    this.send({ type: 'ping_map', kind, x_M, y_M });
  }

  requestBackup(passcode?: string): void {
    this.send({ type: 'request_backup', passcode });
  }

  getOverlayData(): CoopOverlayData {
    return this.worldState.getOverlayData();
  }

  disconnect(restoreLocalMods = true): void {
    const socket = this.ws;
    this.ws = null;
    if (socket !== null) {
      try { socket.close(); } catch { /* ignore */ }
    }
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
  }
}
