import { randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export function resolveBridgeFilePath() {
  if (process.env.CHAT_MANAGER_BRIDGE_FILE) {
    return process.env.CHAT_MANAGER_BRIDGE_FILE;
  }
  const dataDir =
    process.env.ANTIGRAVITY_EXECUTABLE_DATA_DIR ||
    join(homedir(), '.gemini', 'antigravity', 'sidecar_data', 'chat-manager', 'chat_manager', 'data');
  return join(dataDir, 'bridge.json');
}

function constantTimeEquals(a, b) {
  const bufA = Buffer.from(String(a || ''));
  const bufB = Buffer.from(String(b || ''));
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

async function readJsonBody(req, maxBytes = 1024 * 1024) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) {
      throw new Error('Request body too large');
    }
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf-8').trim();
  if (!text) return {};
  return JSON.parse(text);
}

export async function startBridgeServer({ handlers, bridgeFile = resolveBridgeFilePath() }) {
  const token = randomBytes(32).toString('hex');

  const server = createServer(async (req, res) => {
    const auth = req.headers.authorization || '';
    const expected = `Bearer ${token}`;
    if (!constantTimeEquals(auth, expected)) {
      return sendJson(res, 401, { ok: false, error: 'Unauthorized' });
    }

    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const method = (req.method || 'GET').toUpperCase();

    try {
      if (method === 'GET' && url.pathname === '/api/health') {
        const result = await handlers.health();
        return sendJson(res, 200, result);
      }

      if (method === 'GET' && url.pathname === '/api/conversations') {
        const includeArchived =
          url.searchParams.get('includeArchived') === '1' ||
          url.searchParams.get('includeArchived') === 'true';
        const result = await handlers.list({ includeArchived });
        return sendJson(res, 200, result);
      }

      if (method === 'POST' && url.pathname === '/api/conversations/archive') {
        const body = await readJsonBody(req);
        const result = await handlers.archive(body);
        return sendJson(res, result.status || 200, result.payload || result);
      }

      if (method === 'POST' && url.pathname === '/api/conversations/delete') {
        const body = await readJsonBody(req);
        const result = await handlers.remove(body);
        return sendJson(res, result.status || 200, result.payload || result);
      }

      return sendJson(res, 404, { ok: false, error: 'Not found' });
    } catch (err) {
      return sendJson(res, 500, {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;

  if (bridgeFile) {
    mkdirSync(dirname(bridgeFile), { recursive: true });
    writeFileSync(
      bridgeFile,
      JSON.stringify(
        {
          host: '127.0.0.1',
          port,
          token,
          pid: process.pid,
          updatedAt: new Date().toISOString(),
        },
        null,
        2,
      ),
      { mode: 0o600 },
    );
  }

  const cleanup = () => {
    if (!bridgeFile) return;
    try {
      const current = JSON.parse(readFileSync(bridgeFile, 'utf-8'));
      if (current?.pid === process.pid) {
        rmSync(bridgeFile, { force: true });
      }
    } catch {
      // Ignore cleanup errors
    }
  };

  return {
    host: '127.0.0.1',
    port,
    token,
    bridgeFile,
    close: () =>
      new Promise((resolve) => {
        cleanup();
        server.close(() => resolve());
      }),
  };
}
