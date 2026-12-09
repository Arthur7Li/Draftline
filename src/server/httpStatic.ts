import fs from 'node:fs';
import type http from 'node:http';
import path from 'node:path';

export interface RealmHealthStats {
  readonly ok: true;
  readonly realmId: string;
  readonly onlinePlayers: number;
  readonly hibernating: boolean;
  readonly tick: number;
  readonly discoveredChunks: number;
}

const MIME_TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendFile(res: http.ServerResponse, filePath: string, cacheControl: string): void {
  const ext = path.extname(filePath).toLowerCase();
  const mime = MIME_TYPES[ext] ?? 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': cacheControl });
  fs.createReadStream(filePath).pipe(res);
}

/**
 * Zero-dependency Node HTTP static asset + `/healthz` handler.
 * Health probes return live Realm stats without waking the 60 Hz physics loop.
 */
export function createHttpRequestHandler(
  distDir: string,
  getHealth: () => RealmHealthStats,
): http.RequestListener {
  const resolvedDist = path.resolve(distDir);
  const indexHtml = path.join(resolvedDist, 'index.html');

  return (req, res) => {
    const rawUrl = req.url ?? '/';
    let pathname: string;
    try {
      pathname = decodeURIComponent(rawUrl.split('?')[0] ?? '/');
    } catch {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: 'Malformed URL' }));
      return;
    }

    if (req.method === 'GET' && pathname === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(getHealth()));
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Method not allowed' }));
      return;
    }

    const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const candidate = path.resolve(resolvedDist, rel);
    const insideDist = candidate === resolvedDist || candidate.startsWith(`${resolvedDist}${path.sep}`);

    if (insideDist && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      const isImmutable = rel.startsWith('assets/');
      sendFile(res, candidate, isImmutable ? 'public, max-age=31536000, immutable' : 'no-cache');
      return;
    }

    if (fs.existsSync(indexHtml)) {
      sendFile(res, indexHtml, 'no-cache');
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: false, error: 'Client dist/ not built. Run npm run build.' }));
  };
}
