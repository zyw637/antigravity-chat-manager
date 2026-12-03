import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SidecarApp, Response } from 'sidecar_sdk';
import { ConversationServiceClient } from './lib/lsClient.mjs';
import {
  batchArchiveConversations,
  batchDeleteConversations,
  listAllConversations,
} from './lib/conversationOps.mjs';
import { startBridgeServer } from './lib/bridgeServer.mjs';

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{4,128}$/;

async function cleanupSummaryRowsBestEffort(ids) {
  const validIds = [...new Set((Array.isArray(ids) ? ids : []).filter((id) => typeof id === 'string' && SAFE_ID_RE.test(id)))];
  if (validIds.length === 0) return;
  const appDataDir = process.env.CHAT_MANAGER_DATA_DIR || process.env.ANTIGRAVITY_APP_DATA_DIR || join(homedir(), '.gemini', 'antigravity');
  const dbPath = join(appDataDir, 'conversation_summaries.db');
  if (!existsSync(dbPath)) return;
  try {
    const sqlite = await import('node:sqlite');
    if (!sqlite?.DatabaseSync) return;
    const db = new sqlite.DatabaseSync(dbPath);
    try {
      db.exec('PRAGMA busy_timeout = 5000;');
      const stmt = db.prepare(
        'DELETE FROM conversation_summaries WHERE conversation_id = ? OR parent_conversation_id = ?',
      );
      for (const id of validIds) {
        stmt.run(id, id);
      }
    } finally {
      db.close();
    }
  } catch {
    // Best-effort cleanup; ignore if node:sqlite is unavailable or DB is locked
  }
}

const __dirname = dirname(fileURLToPath(import.meta.url));
const client = new ConversationServiceClient();
const app = new SidecarApp();

const STATIC_FILES = {
  '/styles.css': [join(__dirname, 'web', 'styles.css'), 'text/css; charset=utf-8'],
  '/i18n.js': [join(__dirname, 'web', 'i18n.js'), 'application/javascript; charset=utf-8'],
  '/app.js': [join(__dirname, 'web', 'app.js'), 'application/javascript; charset=utf-8'],
};

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    contentType: 'application/json; charset=utf-8',
  });
}

function parseBody(data) {
  if (!data) return {};
  if (typeof data === 'string') {
    try {
      return JSON.parse(data);
    } catch {
      return {};
    }
  }
  return data;
}

const handlers = {
  health: () => ({
    ok: true,
    nodeVersion: process.version,
    ls: client.getConnectionStatus(),
    conversationId: app.config?.conversationId || null,
  }),
  list: async ({ includeArchived = false } = {}) => {
    const result = await listAllConversations(client, { includeArchived });
    return {
      ok: true,
      ...result,
      currentConversationId: app.config?.conversationId || null,
    };
  },
  archive: async (body) => {
    const ids = Array.isArray(body?.ids) ? body.ids : [];
    const archived = body?.archived !== false;
    if (ids.length === 0) {
      return { status: 400, payload: { ok: false, error: 'No conversation IDs provided.' } };
    }
    const result = await batchArchiveConversations(client, ids, archived);
    return { status: 200, payload: { ok: true, archived, ...result } };
  },
  remove: async (body) => {
    const ids = Array.isArray(body?.ids) ? body.ids : [];
    if (ids.length === 0) {
      return { status: 400, payload: { ok: false, error: 'No conversation IDs provided.' } };
    }
    const result = await batchDeleteConversations(client, ids);
    if (result.succeeded?.length > 0) {
      await cleanupSummaryRowsBestEffort(result.succeeded);
    }
    return { status: 200, payload: { ok: true, ...result } };
  },
};

app.page('/', () => readFileSync(join(__dirname, 'web', 'index.html'), 'utf-8'));

for (const [route, [filePath, contentType]] of Object.entries(STATIC_FILES)) {
  app.api(
    route,
    () => new Response(readFileSync(filePath, 'utf-8'), { contentType }),
    'GET',
  );
}

app.api('/api/health', () => handlers.health(), 'GET');

app.api(
  '/api/conversations',
  async (data) => {
    const query = parseBody(data);
    const includeArchived =
      query.includeArchived === '1' || query.includeArchived === 'true' || query.includeArchived === true;
    try {
      return await handlers.list({ includeArchived });
    } catch (err) {
      return jsonResponse(
        {
          ok: false,
          error: err instanceof Error ? err.message : String(err),
          ls: client.getConnectionStatus(),
        },
        500,
      );
    }
  },
  'GET',
);

app.api(
  '/api/conversations/archive',
  async (data) => {
    try {
      const res = await handlers.archive(parseBody(data));
      return res.status === 200 ? res.payload : jsonResponse(res.payload, res.status);
    } catch (err) {
      return jsonResponse({ ok: false, error: err instanceof Error ? err.message : String(err) }, 500);
    }
  },
  'POST',
);

app.api(
  '/api/conversations/delete',
  async (data) => {
    try {
      const res = await handlers.remove(parseBody(data));
      return res.status === 200 ? res.payload : jsonResponse(res.payload, res.status);
    } catch (err) {
      return jsonResponse({ ok: false, error: err instanceof Error ? err.message : String(err) }, 500);
    }
  },
  'POST',
);

startBridgeServer({ handlers })
  .then((bridge) => {
    console.log(`[chat-manager] local bridge listening on ${bridge.host}:${bridge.port}`);
    const shutdown = () => {
      bridge.close().finally(() => process.exit(0));
    };
    process.once('SIGTERM', shutdown);
    process.once('SIGINT', shutdown);
  })
  .catch((err) => {
    console.error('[chat-manager] failed to start local bridge:', err);
  });

app.run();
