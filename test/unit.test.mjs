import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const {
  LocalConversationStore,
  normalizeFolderUri,
  parseAnnotationPbtxt,
  pruneSummaryProtoEntries,
  updateArchivedInPbtxt,
} = require('../vscode-extension/localStore.js');
const i18n = require('../vscode-extension/media/i18n.js');

import {
  NO_PROJECT_ID,
  loadProjectMap,
} from '../sidecars/chat_manager/lib/projectStore.mjs';
import {
  batchArchiveConversations,
  batchDeleteConversations,
  listAllConversations,
} from '../sidecars/chat_manager/lib/conversationOps.mjs';
import { startBridgeServer } from '../sidecars/chat_manager/lib/bridgeServer.mjs';

test('getTimeGroupKey classifies today, yesterday, day_before_yesterday, and 3+ days ago by local calendar day', () => {
  const now = new Date(2026, 10, 30, 12, 0, 0).getTime();
  assert.equal(i18n.getTimeGroupKey(new Date(2026, 10, 30, 11, 59, 0).getTime(), now), 'today');
  assert.equal(i18n.getTimeGroupKey(new Date(2026, 10, 30, 0, 1, 0).getTime(), now), 'today');
  assert.equal(i18n.getTimeGroupKey(new Date(2026, 10, 29, 23, 55, 0).getTime(), now), 'yesterday');
  assert.equal(i18n.getTimeGroupKey(new Date(2026, 10, 28, 10, 0, 0).getTime(), now), 'day_before_yesterday');
  assert.equal(i18n.getTimeGroupKey(new Date(2026, 10, 27, 23, 0, 0).getTime(), now), 'three_days_ago');
  assert.equal(i18n.getTimeGroupKey(new Date(2026, 9, 1, 8, 0, 0).getTime(), now), 'three_days_ago');
});

test('formatRelativeTime outputs localized short labels for zh-Hans and en', () => {
  const now = new Date(2026, 10, 30, 12, 0, 0).getTime();
  assert.equal(i18n.formatRelativeTime('zh-Hans', now - 10 * 1000, now), '1分钟');
  assert.equal(i18n.formatRelativeTime('zh-Hans', now - 45 * 60 * 1000, now), '45分钟');
  assert.equal(i18n.formatRelativeTime('zh-Hans', now - 5 * 60 * 60 * 1000, now), '5小时');
  assert.equal(i18n.formatRelativeTime('zh-Hans', new Date(2026, 10, 29, 10, 0, 0).getTime(), now), '1天');
  assert.equal(i18n.formatRelativeTime('zh-Hans', new Date(2026, 10, 20, 10, 0, 0).getTime(), now), '10天');

  assert.equal(i18n.formatRelativeTime('en', now - 10 * 1000, now), '1m');
  assert.equal(i18n.formatRelativeTime('en', now - 5 * 60 * 60 * 1000, now), '5h');
  assert.equal(i18n.formatRelativeTime('en', new Date(2026, 10, 28, 10, 0, 0).getTime(), now), '2d');
});

test('loadProjectMap maps project UUIDs to names and ignores sidecar/outside-of-project entries', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cm-proj-'));
  try {
    writeFileSync(join(dir, 'p1.json'), JSON.stringify({ id: 'p1', name: 'my-app' }));
    writeFileSync(join(dir, 'outside-of-project.json'), JSON.stringify({ id: 'outside-of-project', name: 'Outside' }));
    writeFileSync(join(dir, 'side.json'), JSON.stringify({ id: 'side', name: 'swarm', sidecar: { sidecarId: 'swarm/swarm_board' } }));

    const map = loadProjectMap(dir);
    assert.equal(map.get('p1')?.name, 'my-app');
    assert.equal(map.has('outside-of-project'), false);
    assert.equal(map.has('side'), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('listAllConversations paginates, resolves project names, sorts descending, and builds project tabs', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cm-ops-'));
  try {
    writeFileSync(join(dir, 'proj-1.json'), JSON.stringify({ id: 'proj-1', name: 'my-app' }));
    const pages = {
      '': {
        conversations: [
          {
            id: 'c1',
            metadata: { projectId: 'proj-1', createTime: '2026-11-30T01:00:00Z' },
            annotations: { title: 'My App Chat' },
            state: { updateTime: '2026-11-30T03:00:00Z', runState: 'RUN_STATE_IDLE' },
          },
          {
            id: 'c2',
            metadata: { projectId: 'outside-of-project', createTime: '2026-11-29T01:00:00Z' },
            annotations: {},
            state: { summary: 'Fallback summary title', updateTime: '2026-11-29T02:00:00Z' },
          },
        ],
        nextPageToken: 'page-2',
      },
      'page-2': {
        conversations: [
          {
            id: 'c3',
            metadata: { projectId: 'proj-1', createTime: '2026-11-30T03:30:00Z' },
            annotations: { title: 'Newest Chat', archived: true },
            state: { updateTime: '2026-11-30T04:00:00Z' },
          },
        ],
        nextPageToken: '',
      },
    };

    const fakeClient = {
      async listConversations({ pageToken = '' }) {
        return pages[pageToken];
      },
    };

    const { conversations } = await listAllConversations(fakeClient, {
      includeArchived: true,
      projectsDir: dir,
    });

    assert.deepEqual(conversations.map((c) => c.id), ['c3', 'c1', 'c2']);
    assert.equal(conversations[2].title, 'Fallback summary title');
    assert.equal(conversations[0].projectName, 'my-app');
    assert.equal(conversations[2].projectKey, NO_PROJECT_ID);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('batchArchiveConversations and batchDeleteConversations handle partial failures cleanly', async () => {
  const archiveCalls = [];
  const fakeClient = {
    async updateConversation(id, annotations) {
      archiveCalls.push({ id, annotations });
      if (id === 'bad') throw new Error('not found');
    },
    async deleteConversation(id) {
      if (id === 'locked') throw new Error('busy');
    },
  };

  const arc = await batchArchiveConversations(fakeClient, ['a', 'bad', 'a'], true);
  assert.deepEqual(arc.succeeded, ['a']);
  assert.equal(arc.failed.length, 1);
  assert.equal(arc.failed[0].id, 'bad');
  assert.deepEqual(archiveCalls[0], { id: 'a', annotations: { archived: true } });

  const del = await batchDeleteConversations(fakeClient, ['x', 'locked']);
  assert.deepEqual(del.succeeded, ['x']);
  assert.equal(del.failed.length, 1);
  assert.equal(del.failed[0].id, 'locked');
});

test('startBridgeServer enforces bearer auth and serves health/list/archive/delete', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cm-bridge-'));
  const bridgeFile = join(dir, 'bridge.json');
  const bridge = await startBridgeServer({
    bridgeFile,
    handlers: {
      health: () => ({ ok: true }),
      list: ({ includeArchived }) => ({ ok: true, includeArchived, conversations: [{ id: 'c1' }] }),
      archive: ({ ids, archived }) => ({ status: 200, payload: { ok: true, succeeded: ids, failed: [], archived } }),
      remove: ({ ids }) => ({ status: 200, payload: { ok: true, succeeded: ids, failed: [] } }),
    },
  });

  try {
    const base = `http://${bridge.host}:${bridge.port}`;
    const unauth = await fetch(`${base}/api/health`);
    assert.equal(unauth.status, 401);

    const headers = { Authorization: `Bearer ${bridge.token}`, 'Content-Type': 'application/json' };
    const listRes = await fetch(`${base}/api/conversations?includeArchived=1`, { headers });
    assert.equal(listRes.status, 200);
    const listJson = await listRes.json();
    assert.equal(listJson.includeArchived, true);
    assert.equal(listJson.conversations.length, 1);

    const arcRes = await fetch(`${base}/api/conversations/archive`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ ids: ['c1'], archived: true }),
    });
    assert.equal(arcRes.status, 200);
    assert.deepEqual((await arcRes.json()).succeeded, ['c1']);
  } finally {
    await bridge.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('parseAnnotationPbtxt and updateArchivedInPbtxt preserve metadata and handle UTF-8 / octal escapes', () => {
  const sample = 'title:"中文会话标题示例"  last_user_view_time:{seconds:1796032581  nanos:579000000}  pinned:false';
  const parsed = parseAnnotationPbtxt(sample);
  assert.equal(parsed.title, '中文会话标题示例');
  assert.equal(parsed.archived, false);
  assert.equal(parsed.pinned, false);
  assert.equal(parsed.lastUserViewMs, 1796032581579);

  const octal = 'title:"\\344\\270\\255\\346\\226\\207" archived:true';
  const parsedOctal = parseAnnotationPbtxt(octal);
  assert.equal(parsedOctal.title, '中文');
  assert.equal(parsedOctal.archived, true);

  const archivedText = updateArchivedInPbtxt(sample, true);
  assert.equal(parseAnnotationPbtxt(archivedText).archived, true);
  assert.equal(parseAnnotationPbtxt(archivedText).title, '中文会话标题示例');

  const unarchivedText = updateArchivedInPbtxt(archivedText, false);
  assert.equal(parseAnnotationPbtxt(unarchivedText).archived, false);
  assert.equal(parseAnnotationPbtxt(unarchivedText).pinned, false);

  // Adjacent brace-delimited fields with no whitespace
  const adjacent = 'last_user_view_time:{seconds:100}archived:true';
  assert.equal(parseAnnotationPbtxt(adjacent).archived, true);
  assert.equal(parseAnnotationPbtxt(updateArchivedInPbtxt(adjacent, false)).archived, false);
});

test('LocalConversationStore lists, archives, unarchives, and deletes conversations without sidecar', async () => {
  const root = mkdtempSync(join(tmpdir(), 'cm-local-'));
  const dataDir = join(root, 'antigravity');
  const projectsDir = join(root, 'projects');
  const convDir = join(dataDir, 'conversations');
  const annDir = join(dataDir, 'annotations');
  const brainDir = join(dataDir, 'brain');
  mkdirSync(convDir, { recursive: true });
  mkdirSync(annDir, { recursive: true });
  mkdirSync(join(brainDir, 'conv-1111'), { recursive: true });
  mkdirSync(projectsDir, { recursive: true });

  try {
    writeFileSync(
      join(projectsDir, 'proj-1.json'),
      JSON.stringify({
        id: 'proj-1',
        name: 'my-app',
        projectResources: { resources: [{ folderUri: 'file:///Users/test/my-app' }] },
      }),
    );
    writeFileSync(
      join(projectsDir, 'side-1.json'),
      JSON.stringify({ id: 'side-1', name: 'swarm', sidecar: { sidecarId: 'swarm/swarm_board' } }),
    );

    // Create conversation db placeholders on disk with deterministic mtimes
    const t1 = new Date('2026-12-01T01:00:00Z');
    const t2 = new Date('2026-11-30T01:00:00Z');
    writeFileSync(join(convDir, 'conv-1111.db'), '');
    writeFileSync(join(convDir, 'conv-2222.db'), '');
    writeFileSync(join(convDir, 'conv-child.db'), '');
    writeFileSync(join(convDir, 'conv-sidecar.db'), '');
    utimesSync(join(convDir, 'conv-1111.db'), t1, t1);
    utimesSync(join(convDir, 'conv-2222.db'), t2, t2);

    writeFileSync(join(annDir, 'conv-1111.pbtxt'), 'title:"My App Bug Fix"  pinned:true');
    writeFileSync(join(annDir, 'conv-2222.pbtxt'), 'title:"Archived Note"  archived:true');

    // Create SQLite conversation_summaries.db via node:sqlite
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(join(dataDir, 'conversation_summaries.db'));
    db.exec(`
      CREATE TABLE conversation_summaries (
        conversation_id text PRIMARY KEY,
        title text NOT NULL DEFAULT "",
        preview text NOT NULL DEFAULT "",
        project_id text NOT NULL DEFAULT "",
        parent_conversation_id text NOT NULL DEFAULT "",
        nesting_depth integer NOT NULL DEFAULT 0,
        status text NOT NULL DEFAULT "",
        last_modified_time datetime NOT NULL,
        last_user_input_time datetime NOT NULL,
        workspace_uris text NOT NULL DEFAULT ""
      );
    `);
    const ins = db.prepare(`
      INSERT INTO conversation_summaries
      (conversation_id, title, preview, project_id, parent_conversation_id, nesting_depth, status, last_modified_time, last_user_input_time, workspace_uris)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    ins.run('conv-1111', 'Old Title', '', 'proj-1', '', 0, 'CASCADE_RUN_STATUS_IDLE', '2026-12-01 01:00:00+00:00', '2026-12-01 01:00:00+00:00', '[]');
    ins.run('conv-2222', 'Summary 2', '', 'outside-of-project', '', 0, 'CASCADE_RUN_STATUS_IDLE', '2026-11-30 01:00:00+00:00', '2026-11-30 01:00:00+00:00', '');
    ins.run('conv-deleted', 'Deleted Stale Row', '', 'proj-1', '', 0, 'CASCADE_RUN_STATUS_IDLE', '2026-12-01 02:00:00+00:00', '2026-12-01 02:00:00+00:00', '');
    ins.run('conv-child', 'Subagent', '', 'proj-1', 'conv-1111', 1, 'CASCADE_RUN_STATUS_IDLE', '2026-12-01 01:10:00+00:00', '2026-12-01 01:10:00+00:00', '');
    ins.run('conv-sidecar', 'Sidecar Conv', '', 'side-1', '', 0, 'CASCADE_RUN_STATUS_IDLE', '2026-12-01 01:15:00+00:00', '2026-12-01 01:15:00+00:00', '');
    db.close();

    const store = new LocalConversationStore({ dataDir, projectsDir });
    const listed = await store.listConversations({ includeArchived: true });
    assert.equal(listed.source, 'local');
    assert.deepEqual(listed.conversations.map((c) => c.id), ['conv-1111', 'conv-2222']);
    assert.equal(listed.conversations[0].title, 'My App Bug Fix');
    assert.equal(listed.conversations[0].projectName, 'my-app');
    assert.equal(listed.conversations[0].pinned, true);
    assert.equal(listed.conversations[1].archived, true);
    assert.equal(listed.conversations[1].projectKey, NO_PROJECT_ID);

    // Archive conv-1111, reject traversal ID, and reject nonexistent conversation without creating orphan pbtxt
    const arc = await store.batchArchive(['conv-1111', '../escape', 'conv-nonexistent'], true);
    assert.deepEqual(arc.succeeded, ['conv-1111']);
    assert.equal(arc.failed.length, 2);
    assert.equal(arc.failed.find((f) => f.id === 'conv-nonexistent')?.error, 'Conversation not found');
    assert.equal(existsSync(join(annDir, 'conv-nonexistent.pbtxt')), false);
    assert.match(readFileSync(join(annDir, 'conv-1111.pbtxt'), 'utf-8'), /archived:true/);

    // Active WAL file mtime should take precedence over older .db mtime
    const tWal = new Date('2026-12-01T05:00:00Z');
    writeFileSync(join(convDir, 'conv-2222.db-wal'), 'wal');
    utimesSync(join(convDir, 'conv-2222.db-wal'), tWal, tWal);
    const afterWal = await store.listConversations({ includeArchived: true });
    assert.equal(afterWal.conversations[0].id, 'conv-2222');
    assert.equal(afterWal.conversations[0].updateMs, tWal.getTime());

    const afterArc = await store.listConversations({ includeArchived: false });
    assert.equal(afterArc.conversations.length, 0);

    // Delete conv-1111
    const del = await store.batchDelete(['conv-1111']);
    assert.deepEqual(del.succeeded, ['conv-1111']);
    assert.equal(existsSync(join(convDir, 'conv-1111.db')), false);
    assert.equal(existsSync(join(annDir, 'conv-1111.pbtxt')), false);
    assert.equal(existsSync(join(brainDir, 'conv-1111')), false);

    const afterDel = await store.listConversations({ includeArchived: true });
    assert.deepEqual(afterDel.conversations.map((c) => c.id), ['conv-2222']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('i18n supports 6 locales with complete keys, auto-detection, manual override, and interpolation', () => {
  assert.deepEqual(i18n.SUPPORTED_LOCALES, ['en', 'zh-Hans', 'zh-Hant', 'ja', 'ko', 'es']);

  const baseKeys = Object.keys(i18n.MESSAGES.en).sort();
  for (const locale of i18n.SUPPORTED_LOCALES) {
    const keys = Object.keys(i18n.MESSAGES[locale] || {}).sort();
    assert.deepEqual(keys, baseKeys, `Missing or extra i18n keys in locale "${locale}"`);
  }

  assert.equal(i18n.resolveLocale('auto', 'zh-cn'), 'zh-Hans');
  assert.equal(i18n.resolveLocale('auto', 'zh-HK'), 'zh-Hant');
  assert.equal(i18n.resolveLocale('auto', 'zh-Hant-TW'), 'zh-Hant');
  assert.equal(i18n.resolveLocale('zh-CN', 'en-US'), 'zh-Hans');
  assert.equal(i18n.resolveLocale('zh-TW', 'en-US'), 'zh-Hant');
  assert.equal(i18n.resolveLocale('auto', 'ja-JP'), 'ja');
  assert.equal(i18n.resolveLocale('auto', 'ko-KR'), 'ko');
  assert.equal(i18n.resolveLocale('auto', 'es-ES'), 'es');
  assert.equal(i18n.resolveLocale('auto', 'fr-FR'), 'en');
  assert.equal(i18n.resolveLocale('ja', 'en-US'), 'ja');

  assert.equal(i18n.t('en', 'batch.selected', { count: 3 }), '3 selected');
  assert.equal(i18n.t('zh-Hans', 'batch.selected', { count: 3 }), '已选 3 项');
  assert.equal(i18n.t('zh-Hant', 'batch.selected', { count: 3 }), '已選 3 項');
  assert.equal(i18n.t('ja', 'batch.selected', { count: 3 }), '3 件選択');
  assert.equal(i18n.t('ko', 'batch.selected', { count: 3 }), '3개 선택됨');
  assert.equal(i18n.t('es', 'batch.selected', { count: 3 }), '3 seleccionadas');

  // Ensure sidecar and extension i18n copies stay identical
  const extI18n = readFileSync(new URL('../vscode-extension/media/i18n.js', import.meta.url), 'utf-8');
  const sidecarI18n = readFileSync(new URL('../sidecars/chat_manager/web/i18n.js', import.meta.url), 'utf-8');
  assert.equal(sidecarI18n, extI18n);
});

test('normalizeFolderUri handles Windows drive casing, percent-encoded colons, and trailing slashes', () => {
  assert.equal(normalizeFolderUri('file:///H:/Projects/App/'), 'file:///h:/Projects/App');
  assert.equal(normalizeFolderUri('file:///h%3A/Projects/App'), 'file:///h:/Projects/App');
  assert.equal(normalizeFolderUri('file:///C:/'), 'file:///c:/');
  assert.equal(normalizeFolderUri('file:///Users/dev/work/'), 'file:///Users/dev/work');
});

test('LocalConversationStore prunes orphaned ghost rows and removes child summary rows on delete', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const root = mkdtempSync(join(tmpdir(), 'cm-ghost-'));
  try {
    const dataDir = join(root, 'antigravity');
    const convDir = join(dataDir, 'conversations');
    const projectsDir = join(root, 'projects');
    mkdirSync(convDir, { recursive: true });
    mkdirSync(projectsDir, { recursive: true });

    // Only conv-live exists on disk
    writeFileSync(join(convDir, 'conv-live.db'), 'sqlite-placeholder');
    writeFileSync(join(convDir, 'conv-del1.db'), 'sqlite-placeholder');

    const dbPath = join(dataDir, 'conversation_summaries.db');
    const db = new DatabaseSync(dbPath);
    db.exec(`
      CREATE TABLE conversation_summaries (
        conversation_id TEXT PRIMARY KEY,
        title TEXT,
        preview TEXT,
        project_id TEXT,
        parent_conversation_id TEXT,
        nesting_depth INTEGER,
        status TEXT,
        last_modified_time TEXT,
        last_user_input_time TEXT,
        workspace_uris TEXT
      );
    `);
    const ins = db.prepare(
      'INSERT INTO conversation_summaries VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    );
    ins.run('conv-live', 'Live Chat', '', '', '', 0, 'CASCADE_RUN_STATUS_IDLE', '2026-12-03T01:00:00Z', '', '[]');
    ins.run('conv-del1', 'Parent Chat', '', '', '', 0, 'CASCADE_RUN_STATUS_IDLE', '2026-12-03T01:00:00Z', '', '[]');
    ins.run('conv-child', 'Subagent Chat', '', '', 'conv-del1', 1, 'CASCADE_RUN_STATUS_IDLE', '2026-12-03T01:00:00Z', '', '[]');
    ins.run('conv-ghost', 'Ghost Chat', '', '', '', 0, 'CASCADE_RUN_STATUS_IDLE', '2026-12-02T01:00:00Z', '', '[]');
    ins.run('conv-run', 'Running Chat', '', '', '', 0, 'CASCADE_RUN_STATUS_RUNNING', '2026-12-03T02:00:00Z', '', '[]');
    db.close();

    const store = new LocalConversationStore({ dataDir, projectsDir });

    // batchDelete should remove both conv-del1 and its child row conv-child
    await store.batchDelete(['conv-del1']);
    // pruneOrphanedSummaries should remove conv-ghost but preserve conv-live and conv-run
    const pruned = await store.pruneOrphanedSummaries();
    assert.deepEqual(pruned.prunedIds, ['conv-ghost']);

    const checkDb = new DatabaseSync(dbPath, { readOnly: true });
    const remaining = checkDb.prepare('SELECT conversation_id FROM conversation_summaries ORDER BY conversation_id').all().map((r) => r.conversation_id);
    checkDb.close();
    assert.deepEqual(remaining, ['conv-live', 'conv-run']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('pruneSummaryProtoEntries removes ghost entries losslessly while preserving kept entry bytes', () => {
  const root = mkdtempSync(join(tmpdir(), 'cm-proto-'));
  try {
    const encodeVarint = (n) => {
      const out = [];
      let v = n;
      while (v >= 0x80) {
        out.push((v & 0x7f) | 0x80);
        v >>>= 7;
      }
      out.push(v);
      return Buffer.from(out);
    };
    const makeEntry = (id, payload) => {
      const idBuf = Buffer.from(id, 'utf-8');
      const valBuf = Buffer.from(payload, 'utf-8');
      const inner = Buffer.concat([
        Buffer.from([0x0a]),
        encodeVarint(idBuf.length),
        idBuf,
        Buffer.from([0x12]),
        encodeVarint(valBuf.length),
        valBuf,
      ]);
      return Buffer.concat([Buffer.from([0x0a]), encodeVarint(inner.length), inner]);
    };

    const keep1 = makeEntry('conv-keep-1111', 'summary-one');
    const ghost = makeEntry('conv-ghost-2222', 'stale-ghost');
    const keep2 = makeEntry('conv-keep-3333', 'summary-three');
    const protoPath = join(root, 'agyhub_summaries_proto.pb');
    writeFileSync(protoPath, Buffer.concat([keep1, ghost, keep2]));

    const res = pruneSummaryProtoEntries(protoPath, (id) => id === 'conv-ghost-2222');
    assert.deepEqual(res.removedIds, ['conv-ghost-2222']);
    assert.deepEqual(readFileSync(protoPath), Buffer.concat([keep1, keep2]));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
