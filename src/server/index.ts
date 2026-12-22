import type { DifficultyMode } from '../schemas/campaign';
import { CoopRealmServer } from './coopServer';

function parseSeedEnv(raw: string | undefined): number | undefined {
  if (raw === undefined || raw.trim() === '') return undefined;
  const n = Number(raw);
  return Number.isInteger(n) ? n : undefined;
}

const port = Number(process.env.PORT ?? 8787);
const host = process.env.HOST ?? '0.0.0.0';
const dataDir = process.env.DATA_DIR ?? './data';
const distDir = process.env.DIST_DIR ?? './dist';
const realmId = process.env.REALM_ID ?? 'draftline_realm';
const difficulty: DifficultyMode = process.env.REALM_DIFFICULTY === 'hardcore' ? 'hardcore' : 'casual';

const server = new CoopRealmServer({
  port: Number.isFinite(port) && port > 0 ? port : 8787,
  host,
  dataDir,
  distDir,
  realmId,
  worldSeed: parseSeedEnv(process.env.REALM_SEED),
  difficulty,
  realmPasscode: process.env.REALM_PASSCODE || undefined,
  adminPasscode: process.env.ADMIN_PASSCODE || undefined,
});

const bound = await server.start();
console.log(`[CoopRealm] Listening on http://${bound.host}:${bound.port} (WS /ws, hibernating=${server.isHibernating()})`);

let stopping = false;
const shutdown = async (signal: string) => {
  if (stopping) return;
  stopping = true;
  console.log(`[CoopRealm] ${signal} received — saving Realm & shutting down...`);
  await server.stop();
  process.exit(0);
};

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
