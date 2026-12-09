import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { BUILTIN_BLUEPRINTS } from '../../src/data/blueprints';
import { EXAMPLE_MOD_PACK } from '../../src/mods/exampleModPack';
import { resetActiveMods } from '../../src/mods/modLoader';
import { CoopRealmSaveSchema, SQUADRON_COLORS } from '../../src/schemas/coop';
import { CoopServerMsgSchema, type CoopClientMsg, type CoopServerMsg } from '../../src/schemas/coopNet';
import { CoopRealmServer } from '../../src/server/coopServer';

interface TestClient {
  readonly ws: WebSocket;
  readonly inbox: CoopServerMsg[];
  send(msg: CoopClientMsg): void;
  waitFor(pred: (m: CoopServerMsg) => boolean, timeoutMs?: number): Promise<CoopServerMsg>;
  close(): Promise<void>;
}

function connectTestClient(url: string): Promise<TestClient> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const inbox: CoopServerMsg[] = [];
    const waiters: Array<{ pred: (m: CoopServerMsg) => boolean; resolve: (m: CoopServerMsg) => void }> = [];

    ws.on('message', (raw) => {
      const msg = CoopServerMsgSchema.parse(JSON.parse(raw.toString()));
      inbox.push(msg);
      for (let i = waiters.length - 1; i >= 0; i -= 1) {
        const w = waiters[i];
        if (w !== undefined && w.pred(msg)) {
          waiters.splice(i, 1);
          w.resolve(msg);
        }
      }
    });

    ws.once('open', () => {
      resolve({
        ws,
        inbox,
        send: (msg) => ws.send(JSON.stringify(msg)),
        waitFor: (pred, timeoutMs = 4000) => {
          const hit = inbox.find(pred);
          if (hit !== undefined) return Promise.resolve(hit);
          return new Promise<CoopServerMsg>((res, rej) => {
            const timer = setTimeout(() => rej(new Error('Timed out waiting for CoopServerMsg')), timeoutMs);
            waiters.push({ pred, resolve: (m) => { clearTimeout(timer); res(m); } });
          });
        },
        close: () => new Promise<void>((res) => {
          if (ws.readyState === WebSocket.CLOSED) { res(); return; }
          ws.once('close', () => res());
          ws.close();
        }),
      });
    });
    ws.once('error', reject);
  });
}

function httpGetJson(url: string): Promise<{ status: number; body: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += String(chunk); });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body: JSON.parse(data) as Record<string, unknown> }));
    }).on('error', reject);
  });
}

describe('Co-op Phase 4 Authoritative Auto-Hibernating Realm Server', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    resetActiveMods();
    for (const dir of tempDirs.splice(0, tempDirs.length)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('auto-hibernates at 0 players, serves /healthz, syncs mods, replicates 3 players & persists across restart', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'draftline-realm-'));
    tempDirs.push(tmpDir);
    fs.mkdirSync(path.join(tmpDir, 'mods'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'mods', 'nordic.json'), JSON.stringify(EXAMPLE_MOD_PACK), 'utf8');

    const server1 = new CoopRealmServer({
      host: '127.0.0.1', port: 0, dataDir: tmpDir, distDir: path.join(tmpDir, 'dist'),
      realmId: 'test_pacific_realm', worldSeed: 24680, realmPasscode: 'secret_pass',
    });

    let boundPort = 0;
    try {
      const bound = await server1.start();
      boundPort = bound.port;
      expect(server1.isHibernating()).toBe(true);

      // /healthz works without waking the 60 Hz simulation loop; malformed URL returns 400 safely
      const health = await httpGetJson(`http://127.0.0.1:${boundPort}/healthz`);
      expect(health.status).toBe(200);
      expect(health.body.hibernating).toBe(true);
      expect(health.body.onlinePlayers).toBe(0);
      expect(server1.isHibernating()).toBe(true);

      const badUrlRes = await httpGetJson(`http://127.0.0.1:${boundPort}/%E0%A4%A`);
      expect(badUrlRes.status).toBe(400);

      const wsUrl = `ws://127.0.0.1:${boundPort}/ws`;

      // Wrong passcode receives BAD_PASSCODE error
      const badClient = await connectTestClient(wsUrl);
      badClient.send({ type: 'hello', identity: { playerToken: 'bad_token_00', callsign: 'Bad', colorHex: 0xffffff, passcode: 'wrong' } });
      const err = await badClient.waitFor((m) => m.type === 'error');
      expect(err.type).toBe('error');
      if (err.type === 'error') expect(err.code).toBe('BAD_PASSCODE');
      await badClient.close();

      // Connect 3 concurrent players (NA, AU, CN) -> wakes server & syncs mod:nordic_corsairs
      const c1 = await connectTestClient(wsUrl);
      const c2 = await connectTestClient(wsUrl);
      const c3 = await connectTestClient(wsUrl);
      c1.send({ type: 'hello', identity: { playerToken: 'player_na_001', callsign: 'NA-Lead', colorHex: SQUADRON_COLORS[0]!.hex, passcode: 'secret_pass' } });
      c2.send({ type: 'hello', identity: { playerToken: 'player_au_002', callsign: 'AU-Wing', colorHex: SQUADRON_COLORS[1]!.hex, passcode: 'secret_pass' } });
      c3.send({ type: 'hello', identity: { playerToken: 'player_cn_003', callsign: 'CN-Spt', colorHex: SQUADRON_COLORS[2]!.hex, passcode: 'secret_pass' } });

      const w1 = await c1.waitFor((m) => m.type === 'welcome');
      await c2.waitFor((m) => m.type === 'welcome');
      await c3.waitFor((m) => m.type === 'welcome');
      expect(server1.isHibernating()).toBe(false);
      expect(server1.getOnlineCount()).toBe(3);
      if (w1.type === 'welcome') {
        expect(w1.modPacks.some((mp) => mp.id === 'mod:nordic_corsairs')).toBe(true);
      }

      // Replicate input, tactical ping, drydock, and flagship refit across all 3 clients
      const tenderBp = BUILTIN_BLUEPRINTS.find((b) => b.id === 'coalition:fleet_tender')!;
      c1.send({ type: 'command', cmd: { type: 'replace_flagship', blueprint: tenderBp } });
      c2.send({ type: 'set_drydock', inDrydock: true });
      c3.send({ type: 'ping_map', kind: 'attack', x_M: 420, y_M: -180 });
      c1.send({ type: 'input', seq: 1, throttle: 1, turn: 0, aimWorldX_M: 300, aimWorldY_M: 0, fireGroupsMask: 0 });

      const repSnap = await c2.waitFor(
        (m) => m.type === 'snapshot' && m.players.length === 3 && m.pings.some((p) => p.kind === 'attack') && m.ships.some((s) => s.blueprintId === 'coalition:fleet_tender'),
      );
      expect(repSnap.type).toBe('snapshot');
      if (repSnap.type === 'snapshot') {
        expect(repSnap.players.find((p) => p.playerId === 'player_au_002')?.inDrydock).toBe(true);
      }

      // Request backup JSON without re-sending passcode (authenticated session) + RTT ping echo
      c1.send({ type: 'ping_rtt', sentAtMs: 12345 });
      const pongMsg = await c1.waitFor((m) => m.type === 'pong_rtt');
      expect(pongMsg.type).toBe('pong_rtt');

      c1.send({ type: 'request_backup' });
      const backupMsg = await c1.waitFor((m) => m.type === 'backup_data');
      expect(backupMsg.type).toBe('backup_data');
      if (backupMsg.type === 'backup_data') {
        expect(CoopRealmSaveSchema.parse(backupMsg.save).worldSeed).toBe(24680);
      }

      // Disconnect all 3 clients -> auto-hibernates at 0 Hz and saves atomically to disk
      await c1.close();
      await c2.close();
      await c3.close();
      await new Promise((r) => setTimeout(r, 80));
      expect(server1.isHibernating()).toBe(true);
      expect(server1.getOnlineCount()).toBe(0);
      expect(fs.existsSync(path.join(tmpDir, 'coop-realm.json'))).toBe(true);
    } finally {
      await server1.stop();
    }

    // Boot a second server from the same dataDir and verify full state persistence
    const server2 = new CoopRealmServer({
      host: '127.0.0.1', port: 0, dataDir: tmpDir, distDir: path.join(tmpDir, 'dist'),
      realmPasscode: 'secret_pass',
    });
    try {
      const bound2 = await server2.start();
      const c1b = await connectTestClient(`ws://127.0.0.1:${bound2.port}/ws`);
      c1b.send({ type: 'hello', identity: { playerToken: 'player_na_001', callsign: 'NA-Lead', colorHex: SQUADRON_COLORS[0]!.hex, passcode: 'secret_pass' } });
      const w2 = await c1b.waitFor((m) => m.type === 'welcome');
      if (w2.type === 'welcome') expect(w2.worldSeed).toBe(24680);

      const s2 = await c1b.waitFor((m) => m.type === 'snapshot' && m.ships.some((sh) => sh.ownerPlayerId === 'player_na_001'));
      if (s2.type === 'snapshot') {
        expect(s2.tick).toBeGreaterThan(0);
        expect(s2.ships.find((sh) => sh.ownerPlayerId === 'player_na_001')?.blueprintId).toBe('coalition:fleet_tender');
      }
      await c1b.close();
    } finally {
      await server2.stop();
    }
  });
});
