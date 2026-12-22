import crypto from 'node:crypto';
import type http from 'node:http';
import type { WebSocket } from 'ws';
import type { DifficultyMode } from '../schemas/campaign';
import type { CoopPlayerIdentity } from '../schemas/coop';

export interface CoopRealmServerOptions {
  readonly port?: number; readonly host?: string; readonly dataDir?: string; readonly distDir?: string;
  readonly realmId?: string; readonly worldSeed?: number; readonly difficulty?: DifficultyMode;
  readonly friendlyFire?: boolean; readonly realmPasscode?: string; readonly adminPasscode?: string;
  readonly autosaveIntervalS?: number; readonly snapshotHz?: number;
}

export const MAX_CLIENTS = 32;
export const BACKUP_COOLDOWN_MS = 15_000;
export const ADMIN_COOLDOWN_MS = 2_000;
export const COMMAND_WINDOW_MS = 1_000;
export const MAX_COMMANDS_PER_WINDOW = 25;

export interface ClientConn {
  readonly ws: WebSocket;
  playerId: string | null;
  identity: CoopPlayerIdentity | null;
  readonly hullCache: Map<number, number>;
  readonly debrisCache: Map<number, number>;
  lastPortRev: number;
  lastEventSeq: number;
  lastInputSeq: number;
  lastPingMs: number;
  lastBackupMs: number;
  lastAdminMs: number;
  cmdWindowStartMs: number;
  cmdWindowCount: number;
  isAlive: boolean;
}

export function createClientConn(ws: WebSocket): ClientConn {
  return {
    ws, playerId: null, identity: null, hullCache: new Map(), debrisCache: new Map(),
    lastPortRev: -1, lastEventSeq: 0, lastInputSeq: -1, lastPingMs: 0,
    lastBackupMs: 0, lastAdminMs: 0, cmdWindowStartMs: 0, cmdWindowCount: 0, isAlive: true,
  };
}

export function listenHttpServer(server: http.Server, port: number, host: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.removeListener('error', reject);
      resolve();
    });
  });
}

/** Decodes raw ws payload frames (`string | Buffer | Buffer[] | ArrayBuffer`) safely to UTF-8 text. */
export function decodeWsRawData(raw: unknown): string {
  if (typeof raw === 'string') return raw;
  if (Buffer.isBuffer(raw)) return raw.toString('utf8');
  if (Array.isArray(raw)) {
    const bufs: Buffer[] = [];
    for (let i = 0; i < raw.length; i += 1) {
      const part: unknown = raw[i];
      if (Buffer.isBuffer(part)) bufs.push(part);
      else if (part instanceof ArrayBuffer) bufs.push(Buffer.from(part));
      else if (ArrayBuffer.isView(part)) bufs.push(Buffer.from(part.buffer, part.byteOffset, part.byteLength));
    }
    return Buffer.concat(bufs).toString('utf8');
  }
  if (raw instanceof ArrayBuffer) return Buffer.from(raw).toString('utf8');
  if (ArrayBuffer.isView(raw)) return Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength).toString('utf8');
  return '';
}

/** Constant-time UTF-8 string comparison for realm & admin passcodes. */
export function timingSafeEqualStr(a: string | undefined, b: string | undefined): boolean {
  if (a === undefined || b === undefined) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  const maxLen = Math.max(bufA.length, bufB.length, 1);
  const padA = Buffer.alloc(maxLen);
  const padB = Buffer.alloc(maxLen);
  bufA.copy(padA);
  bufB.copy(padB);
  return crypto.timingSafeEqual(padA, padB) && bufA.length === bufB.length;
}

export interface CommandRateState {
  cmdWindowStartMs: number;
  cmdWindowCount: number;
}

/** Sliding fixed-window limiter blocking command floods per WebSocket connection. */
export function checkCommandRateLimit(conn: CommandRateState, nowMs: number): boolean {
  if (nowMs - conn.cmdWindowStartMs >= COMMAND_WINDOW_MS) {
    conn.cmdWindowStartMs = nowMs;
    conn.cmdWindowCount = 1;
    return true;
  }
  conn.cmdWindowCount += 1;
  return conn.cmdWindowCount <= MAX_COMMANDS_PER_WINDOW;
}
