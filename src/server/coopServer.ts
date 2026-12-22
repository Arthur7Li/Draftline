import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { WebSocket, WebSocketServer } from 'ws';
import type { CoopPlayerIdentity } from '../schemas/coop';
import { CoopClientMsgSchema, type CoopServerMsg } from '../schemas/coopNet';
import type { ModPack } from '../schemas/mod';
import { FIXED_DT } from '../sim/constants';
import { CoopWorld } from '../sim/coopWorld';
import { initRapier } from '../sim/rapier';
import { createHttpRequestHandler, type RealmHealthStats } from './httpStatic';
import { activateSavedModPacks, loadRealmSave, loadServerModPacks, quarantineCorruptSave, saveRealmAtomic } from './realmPersistence';
import {
  ADMIN_COOLDOWN_MS, BACKUP_COOLDOWN_MS, checkCommandRateLimit, createClientConn, decodeWsRawData,
  listenHttpServer, MAX_CLIENTS, timingSafeEqualStr, type ClientConn, type CoopRealmServerOptions,
} from './serverSecurity';

export type { CoopRealmServerOptions };

const FIXED_STEP_NS = BigInt(Math.round(FIXED_DT * 1_000_000_000));
const MAX_BACKPRESSURE_BYTES = 512_000;
const HEARTBEAT_INTERVAL_MS = 25_000;
const PING_COOLDOWN_MS = 1500;

/**
 * Single-port authoritative Node WebSocket + static HTTP server for Draftline Co-op Realms.
 * Auto-hibernates at 0% CPU when 0 players are online and wakes immediately on join.
 */
export class CoopRealmServer {
  private readonly options: Required<Omit<CoopRealmServerOptions, 'worldSeed' | 'realmPasscode' | 'adminPasscode'>> & {
    readonly worldSeed?: number; readonly realmPasscode?: string; readonly adminPasscode?: string;
  };
  private readonly savePath: string;
  private readonly modsDir: string;
  private readonly clients = new Set<ClientConn>();
  private world: CoopWorld | null = null;
  private activeModPacks: ModPack[] = [];
  private httpServer: http.Server | null = null;
  private wss: WebSocketServer | null = null;
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private lastHrNs = 0n; private accumNs = 0n;
  private ticksSinceSnapshot = 0; private snapshotSeq = 0; private autosaveAccumS = 0;
  private lastSavedPortsControlled = -1;
  private readonly snapshotStrideTicks: number;

  constructor(opts: CoopRealmServerOptions = {}) {
    const dataDir = opts.dataDir ?? './data';
    const difficulty = opts.difficulty ?? 'casual';
    this.options = {
      port: opts.port ?? 8787, host: opts.host ?? '0.0.0.0', dataDir,
      distDir: opts.distDir ?? './dist', realmId: opts.realmId ?? 'draftline_realm',
      difficulty, friendlyFire: opts.friendlyFire ?? difficulty === 'hardcore',
      autosaveIntervalS: opts.autosaveIntervalS ?? 30, snapshotHz: opts.snapshotHz ?? 20,
      worldSeed: opts.worldSeed, realmPasscode: opts.realmPasscode, adminPasscode: opts.adminPasscode,
    };
    this.savePath = path.join(dataDir, 'coop-realm.json');
    this.modsDir = path.join(dataDir, 'mods');
    this.snapshotStrideTicks = Math.max(1, Math.round(60 / Math.max(5, Math.min(60, this.options.snapshotHz))));
  }

  isHibernating(): boolean { return this.tickTimer === null; }
  getOnlineCount(): number { return this.world?.getPlayers().getOnlineCount() ?? 0; }
  getWorld(): CoopWorld { if (this.world === null) throw new Error('Server not started.'); return this.world; }
  getHealthStats(): RealmHealthStats {
    return {
      ok: true, realmId: this.world?.realmId ?? this.options.realmId,
      onlinePlayers: this.getOnlineCount(), hibernating: this.isHibernating(),
      tick: this.world?.getTick() ?? 0, discoveredChunks: this.world?.getDirector().chunks.getDiscoveredChunkCount() ?? 0,
    };
  }
  saveNow(): void {
    if (this.world === null) return;
    try { saveRealmAtomic(this.savePath, this.world.exportRealmSave(this.activeModPacks)); this.lastSavedPortsControlled = this.world.getProgression().getPortsControlled(); }
    catch (err) { console.error('[CoopServer] Failed to save Realm state:', err); }
  }

  async start(): Promise<{ readonly port: number; readonly host: string }> {
    await initRapier();
    this.activeModPacks = loadServerModPacks(this.modsDir);
    const saved = loadRealmSave(this.savePath);
    if (saved !== null) {
      if (this.activeModPacks.length === 0 && saved.activeModPacks.length > 0) this.activeModPacks = activateSavedModPacks(saved.activeModPacks);
      this.world = CoopWorld.fromRealmSave(saved);
    } else {
      if (fs.existsSync(this.savePath)) quarantineCorruptSave(this.savePath);
      const seed = this.options.worldSeed ?? crypto.randomInt(1, 0x7fffffff);
      this.world = new CoopWorld({ realmId: this.options.realmId, worldSeed: seed, difficulty: this.options.difficulty, friendlyFire: this.options.friendlyFire });
    }
    this.lastSavedPortsControlled = this.world.getProgression().getPortsControlled();

    const httpServer = http.createServer(createHttpRequestHandler(this.options.distDir, () => this.getHealthStats()));
    const wss = new WebSocketServer({ server: httpServer, path: '/ws', maxPayload: 1_048_576 });
    wss.on('connection', (ws) => this.onSocketConnect(ws));
    this.httpServer = httpServer;
    this.wss = wss;

    await listenHttpServer(httpServer, this.options.port, this.options.host);
    httpServer.on('error', (err) => console.error('[CoopServer] HTTP error:', err));
    this.heartbeatTimer = setInterval(() => this.sweepDeadSockets(), HEARTBEAT_INTERVAL_MS);
    const addr = httpServer.address();
    return { port: typeof addr === 'object' && addr !== null ? addr.port : this.options.port, host: this.options.host };
  }

  private sweepDeadSockets(): void {
    for (const conn of this.clients) {
      if (!conn.isAlive) { conn.ws.terminate(); continue; }
      conn.isAlive = false; if (conn.ws.readyState === WebSocket.OPEN) conn.ws.ping();
    }
  }
  private sendMsg(ws: WebSocket, msg: CoopServerMsg): void {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  }

  private onSocketConnect(ws: WebSocket): void {
    if (this.clients.size >= MAX_CLIENTS) {
      this.sendMsg(ws, { type: 'error', code: 'SERVER_FULL', message: 'Realm capacity reached.' });
      ws.close(1013, 'Server full');
      return;
    }
    const conn = createClientConn(ws);
    this.clients.add(conn);
    ws.on('pong', () => { conn.isAlive = true; });
    ws.on('message', (raw) => this.onSocketMessage(conn, raw));
    ws.on('close', () => this.onSocketClose(conn));
    ws.on('error', () => { /* close fires cleanly */ });
  }

  private onSocketMessage(conn: ClientConn, raw: unknown): void {
    if (this.world === null || !this.clients.has(conn)) return;
    const rawData = decodeWsRawData(raw); let parsedJson: unknown;
    try { parsedJson = JSON.parse(rawData); } catch { this.sendMsg(conn.ws, { type: 'error', code: 'BAD_JSON', message: 'Invalid JSON payload.' }); return; }
    const res = CoopClientMsgSchema.safeParse(parsedJson);
    if (!res.success) { this.sendMsg(conn.ws, { type: 'error', code: 'BAD_MSG', message: res.error.issues[0]?.message ?? 'Invalid message.' }); return; }
    const msg = res.data;
    if (msg.type === 'ping_rtt') { this.sendMsg(conn.ws, { type: 'pong_rtt', sentAtMs: msg.sentAtMs }); return; }
    if (msg.type === 'hello') { this.handleHello(conn, msg.identity); return; }
    if (conn.playerId === null) { this.sendMsg(conn.ws, { type: 'error', code: 'UNAUTHENTICATED', message: 'Send hello first.' }); return; }
    switch (msg.type) {
      case 'input': if (msg.seq >= conn.lastInputSeq) { conn.lastInputSeq = msg.seq; this.world.applyInput(conn.playerId, msg.throttle, msg.turn, msg.aimWorldX_M, msg.aimWorldY_M, msg.fireGroupsMask); } break;
      case 'set_drydock': this.world.setDrydock(conn.playerId, msg.inDrydock); break;
      case 'command':
        if (!checkCommandRateLimit(conn, Date.now())) { this.sendMsg(conn.ws, { type: 'error', code: 'RATE_LIMITED', message: 'Command rate limit exceeded.' }); return; }
        try { this.world.executeCommand(conn.playerId, msg.cmd); this.broadcastNewChunks(); }
        catch (err) { this.sendMsg(conn.ws, { type: 'error', code: 'CMD_FAILED', message: err instanceof Error ? err.message : 'Command failed.' }); }
        break;
      case 'ping_map': { const nowMs = Date.now(); if (nowMs - conn.lastPingMs >= PING_COOLDOWN_MS) { conn.lastPingMs = nowMs; this.world.addPing(conn.playerId, msg.kind, msg.x_M, msg.y_M); } break; }
      case 'request_backup': this.handleRequestBackup(conn, msg.passcode); break;
      case 'admin_restore_realm':
      case 'admin_reset_realm': {
        const nowMs = Date.now();
        if (nowMs - conn.lastAdminMs < ADMIN_COOLDOWN_MS) { this.sendMsg(conn.ws, { type: 'error', code: 'RATE_LIMITED', message: 'Wait before retrying admin action.' }); return; }
        conn.lastAdminMs = nowMs;
        if (this.options.adminPasscode === undefined || !timingSafeEqualStr(msg.passcode, this.options.adminPasscode)) { this.sendMsg(conn.ws, { type: 'error', code: 'UNAUTHORIZED', message: 'Valid ADMIN_PASSCODE required.' }); return; }
        if (msg.type === 'admin_restore_realm') this.handleAdminRestore(conn, msg.save);
        else this.replaceWorld(new CoopWorld({ realmId: this.options.realmId, worldSeed: msg.seed ?? crypto.randomInt(1, 0x7fffffff), difficulty: this.options.difficulty, friendlyFire: this.options.friendlyFire }));
        break;
      }
    }
  }

  private handleRequestBackup(conn: ClientConn, passcode: string | undefined): void {
    if (this.world === null) return;
    const passOk = this.options.realmPasscode === undefined || timingSafeEqualStr(passcode, this.options.realmPasscode) || timingSafeEqualStr(conn.identity?.passcode, this.options.realmPasscode);
    if (!passOk) { this.sendMsg(conn.ws, { type: 'error', code: 'BAD_PASSCODE', message: 'Invalid passcode for backup.' }); return; }
    const nowMs = Date.now();
    if (nowMs - conn.lastBackupMs < BACKUP_COOLDOWN_MS) { this.sendMsg(conn.ws, { type: 'error', code: 'RATE_LIMITED', message: 'Please wait before requesting another backup.' }); return; }
    conn.lastBackupMs = nowMs;
    this.sendMsg(conn.ws, { type: 'backup_data', save: this.world.exportRealmSave(this.activeModPacks) });
  }

  private handleAdminRestore(conn: ClientConn, save: Parameters<typeof CoopWorld.fromRealmSave>[0]): void {
    const prevMods = this.activeModPacks;
    let nextWorld: CoopWorld | null = null;
    try {
      const nextMods = save.activeModPacks.length > 0 ? activateSavedModPacks(save.activeModPacks) : loadServerModPacks(this.modsDir);
      nextWorld = CoopWorld.fromRealmSave(save);
      for (const c of this.clients) if (c.identity !== null) nextWorld.connectPlayer(c.identity);
      this.activeModPacks = nextMods; this.replaceWorld(nextWorld, true); nextWorld = null;
    } catch (err) {
      nextWorld?.dispose(); activateSavedModPacks(prevMods);
      this.sendMsg(conn.ws, { type: 'error', code: 'RESTORE_FAILED', message: err instanceof Error ? err.message : 'Failed to restore Realm save.' });
    }
  }

  private handleHello(conn: ClientConn, identity: CoopPlayerIdentity): void {
    if (this.world === null) return;
    if (this.options.realmPasscode !== undefined && !timingSafeEqualStr(identity.passcode, this.options.realmPasscode)) {
      this.sendMsg(conn.ws, { type: 'error', code: 'BAD_PASSCODE', message: 'Invalid Realm passcode.' });
      conn.ws.close(4001, 'Bad passcode');
      return;
    }
    if (conn.playerId !== null && conn.playerId !== identity.playerToken) this.world.disconnectPlayer(conn.playerId);
    for (const other of this.clients) {
      if (other !== conn && other.playerId === identity.playerToken) { this.clients.delete(other); other.playerId = null; other.ws.removeAllListeners('message'); other.ws.close(4002, 'Replaced by new connection'); }
    }
    try {
      this.world.connectPlayer(identity);
    } catch (err) {
      this.sendMsg(conn.ws, { type: 'error', code: 'JOIN_FAILED', message: err instanceof Error ? err.message : 'Failed to join Realm.' });
      conn.ws.close(1011, 'Join failed'); return;
    }
    conn.playerId = identity.playerToken; conn.identity = identity;
    conn.hullCache.clear(); conn.debrisCache.clear(); conn.lastPortRev = -1; conn.lastEventSeq = 0; conn.lastInputSeq = -1;
    this.sendMsg(conn.ws, this.world.buildWelcomeMessage(identity.playerToken, this.activeModPacks));
    this.broadcastNewChunks(conn);
    this.sendSnapshotToClient(conn);
    this.wakeLoop();
  }

  private replaceWorld(nextWorld: CoopWorld, playersAlreadyConnected = false): void {
    const old = this.world;
    this.world = nextWorld;
    old?.dispose();
    for (const conn of this.clients) {
      if (conn.identity === null) continue;
      conn.hullCache.clear(); conn.debrisCache.clear(); conn.lastPortRev = -1; conn.lastEventSeq = 0;
      if (!playersAlreadyConnected) nextWorld.connectPlayer(conn.identity);
      this.sendMsg(conn.ws, nextWorld.buildWelcomeMessage(conn.identity.playerToken, this.activeModPacks));
      this.sendSnapshotToClient(conn);
    }
    this.saveNow();
  }

  private onSocketClose(conn: ClientConn): void {
    this.clients.delete(conn);
    if (this.world !== null && conn.playerId !== null) {
      this.world.disconnectPlayer(conn.playerId);
      conn.playerId = null;
    }
    if (this.getOnlineCount() === 0) this.hibernateNow();
  }

  private wakeLoop(): void {
    if (this.tickTimer !== null || this.getOnlineCount() === 0) return;
    this.lastHrNs = process.hrtime.bigint(); this.accumNs = 0n; this.ticksSinceSnapshot = 0; this.autosaveAccumS = 0;
    this.tickTimer = setInterval(() => this.stepLoop(), 15);
  }
  private hibernateNow(): void {
    if (this.tickTimer !== null) { clearInterval(this.tickTimer); this.tickTimer = null; }
    this.saveNow();
  }
  private stepLoop(): void {
    if (this.world === null || this.getOnlineCount() === 0) { this.hibernateNow(); return; }
    const now = process.hrtime.bigint(); this.accumNs += now - this.lastHrNs; this.lastHrNs = now;
    let steps = 0;
    while (this.accumNs >= FIXED_STEP_NS && steps < 4) {
      this.world.advanceTick(); this.accumNs -= FIXED_STEP_NS; steps += 1;
      this.ticksSinceSnapshot += 1; this.autosaveAccumS += FIXED_DT; this.broadcastNewChunks();
      if (this.ticksSinceSnapshot >= this.snapshotStrideTicks) {
        this.ticksSinceSnapshot = 0; this.snapshotSeq += 1;
        const forceDynPorts = this.snapshotSeq % 5 === 0;
        for (const conn of this.clients) this.sendSnapshotToClient(conn, forceDynPorts);
      }
    }
    if (steps === 4 && this.accumNs > FIXED_STEP_NS * 4n) this.accumNs = 0n;
    const portsNow = this.world.getProgression().getPortsControlled();
    if (portsNow !== this.lastSavedPortsControlled || this.autosaveAccumS >= this.options.autosaveIntervalS) { this.autosaveAccumS = 0; this.saveNow(); }
  }

  private broadcastNewChunks(exclude?: ClientConn): void {
    if (this.world === null) return;
    const chunks = this.world.drainNewlyDiscoveredChunks(); if (chunks.length === 0) return;
    for (const chunk of chunks) {
      const payload = JSON.stringify({ type: 'chunk_discovered', chunk } satisfies CoopServerMsg);
      for (const conn of this.clients) if (conn !== exclude && conn.playerId !== null && conn.ws.readyState === WebSocket.OPEN) conn.ws.send(payload);
    }
  }
  private sendSnapshotToClient(conn: ClientConn, forceDynamicPorts = false): void {
    if (this.world === null || conn.playerId === null || conn.ws.readyState !== WebSocket.OPEN) return;
    if (conn.ws.bufferedAmount > MAX_BACKPRESSURE_BYTES) return;
    const res = this.world.buildSnapshotMessage(conn.hullCache, conn.debrisCache, conn.lastPortRev, conn.lastEventSeq, conn.playerId, forceDynamicPorts);
    conn.lastPortRev = res.nextPortRevision; conn.lastEventSeq = res.nextEventSeq; conn.ws.send(JSON.stringify(res.msg));
  }

  async stop(): Promise<void> {
    if (this.tickTimer !== null) { clearInterval(this.tickTimer); this.tickTimer = null; }
    if (this.heartbeatTimer !== null) { clearInterval(this.heartbeatTimer); this.heartbeatTimer = null; }
    const sockets = Array.from(this.clients, (c) => c.ws);
    for (const conn of this.clients) {
      if (this.world !== null && conn.playerId !== null) this.world.disconnectPlayer(conn.playerId);
      conn.playerId = null; conn.ws.close(1001, 'Server shutting down');
    }
    this.clients.clear(); this.saveNow();
    const wss = this.wss;
    if (wss !== null) {
      await Promise.race([new Promise<void>((r) => wss.close(() => r())), new Promise<void>((r) => setTimeout(r, 400))]);
      for (const s of sockets) if (s.readyState !== WebSocket.CLOSED) s.terminate();
      this.wss = null;
    }
    const httpServer = this.httpServer;
    if (httpServer !== null) { httpServer.closeAllConnections?.(); await new Promise<void>((r) => httpServer.close(() => r())); this.httpServer = null; }
    this.world?.dispose(); this.world = null;
  }
}
