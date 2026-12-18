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

const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
};

function sendJson(res: http.ServerResponse, status: number, body: string, headOnly = false, cacheControl = 'no-store'): void {
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body, 'utf8'),
    'Cache-Control': cacheControl,
  });
  res.end(headOnly ? undefined : body);
}

function sendFile(res: http.ServerResponse, filePath: string, size: number, cacheControl: string, headOnly: boolean): void {
  const ext = path.extname(filePath).toLowerCase();
  const mime = MIME_TYPES[ext] ?? 'application/octet-stream';
  res.writeHead(200, {
    ...SECURITY_HEADERS,
    'Content-Type': mime,
    'Content-Length': size,
    'Cache-Control': cacheControl,
  });
  if (headOnly) {
    res.end();
    return;
  }
  const stream = fs.createReadStream(filePath);
  stream.on('error', () => {
    stream.destroy();
    if (!res.headersSent) {
      sendJson(res, 500, JSON.stringify({ ok: false, error: 'Failed to read static asset.' }));
    } else if (!res.destroyed) {
      res.destroy();
    }
  });
  res.on('close', () => {
    if (!stream.destroyed) stream.destroy();
  });
  stream.pipe(res);
}

async function tryStatFile(filePath: string): Promise<fs.Stats | null> {
  try {
    const stat = await fs.promises.stat(filePath);
    return stat.isFile() ? stat : null;
  } catch {
    return null;
  }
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
    void (async () => {
      const rawUrl = req.url ?? '/';
      let pathname: string;
      try {
        pathname = decodeURIComponent(rawUrl.split('?')[0] ?? '/');
      } catch {
        sendJson(res, 400, JSON.stringify({ ok: false, error: 'Malformed URL' }));
        return;
      }

      if (req.method !== 'GET' && req.method !== 'HEAD') {
        sendJson(res, 405, JSON.stringify({ error: 'Method not allowed' }));
        return;
      }
      const headOnly = req.method === 'HEAD';

      if (pathname === '/healthz') {
        sendJson(res, 200, JSON.stringify(getHealth()), headOnly, 'no-store');
        return;
      }

      const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      const candidate = path.resolve(resolvedDist, rel);
      const insideDist = candidate === resolvedDist || candidate.startsWith(`${resolvedDist}${path.sep}`);

      if (insideDist) {
        const assetStat = await tryStatFile(candidate);
        if (assetStat !== null) {
          const isImmutable = rel.startsWith('assets/');
          sendFile(res, candidate, assetStat.size, isImmutable ? 'public, max-age=31536000, immutable' : 'no-cache', headOnly);
          return;
        }
      }

      const indexStat = await tryStatFile(indexHtml);
      if (indexStat !== null) {
        sendFile(res, indexHtml, indexStat.size, 'no-cache', headOnly);
        return;
      }

      sendJson(res, 404, JSON.stringify({ ok: false, error: 'Client dist/ not built. Run npm run build.' }), headOnly);
    })().catch(() => {
      if (!res.headersSent) sendJson(res, 500, JSON.stringify({ ok: false, error: 'Internal server error' }));
    });
  };
}
