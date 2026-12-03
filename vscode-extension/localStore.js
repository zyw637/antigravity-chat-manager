const { execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const NO_PROJECT_ID = '__no_project__';
const OUTSIDE_PROJECT_ID = 'outside-of-project';
const SAFE_ID_RE = /^[a-zA-Z0-9_-]{4,128}$/;

function resolveDataDir(overrideDir) {
  if (overrideDir) return overrideDir;
  if (process.env.CHAT_MANAGER_DATA_DIR) return process.env.CHAT_MANAGER_DATA_DIR;
  const geminiDir = path.join(os.homedir(), '.gemini');
  const candidates = [
    path.join(geminiDir, 'antigravity'),
    path.join(geminiDir, 'antigravity-ide'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'conversations')) || fs.existsSync(path.join(dir, 'conversation_summaries.db'))) {
      return dir;
    }
  }
  return candidates[0];
}

function normalizeFolderUri(rawUri) {
  if (typeof rawUri !== 'string') return '';
  let uri = rawUri.trim();
  if (!uri) return '';
  try {
    uri = decodeURIComponent(uri);
  } catch {
    // Keep original URI if percent-decoding fails
  }
  uri = uri.replace(/\\/g, '/');
  uri = uri.replace(/^(file:\/\/\/)([a-zA-Z]):\//, (_, prefix, drive) => `${prefix}${drive.toLowerCase()}:/`);
  if (uri.length > 1 && !/^file:\/\/\/[a-zA-Z]:\/$/.test(uri) && uri !== 'file:///') {
    uri = uri.replace(/\/+$/, '');
  }
  return uri;
}

function resolveProjectsDir(overrideDir) {
  if (overrideDir) return overrideDir;
  if (process.env.CHAT_MANAGER_PROJECTS_DIR) return process.env.CHAT_MANAGER_PROJECTS_DIR;
  return path.join(os.homedir(), '.gemini', 'config', 'projects');
}

function normalizeProjectId(rawProjectId) {
  if (!rawProjectId || rawProjectId === OUTSIDE_PROJECT_ID) {
    return NO_PROJECT_ID;
  }
  return rawProjectId;
}

function loadProjectInfo(projectsDir = resolveProjectsDir()) {
  const projectMap = new Map();
  const folderUriToProjectId = new Map();
  const sidecarProjectIds = new Set();

  if (!projectsDir || !fs.existsSync(projectsDir)) {
    return { projectMap, folderUriToProjectId, sidecarProjectIds };
  }

  let entries = [];
  try {
    entries = fs.readdirSync(projectsDir, { withFileTypes: true });
  } catch {
    return { projectMap, folderUriToProjectId, sidecarProjectIds };
  }

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(projectsDir, entry.name), 'utf-8'));
      const id = typeof raw?.id === 'string' && raw.id ? raw.id : entry.name.slice(0, -5);
      if (!id || id === OUTSIDE_PROJECT_ID) continue;
      if (raw?.sidecar) {
        sidecarProjectIds.add(id);
        continue;
      }
      const name = typeof raw?.name === 'string' && raw.name.trim() ? raw.name.trim() : id.slice(0, 8);
      projectMap.set(id, { id, name });

      const resources = raw?.projectResources?.resources;
      if (Array.isArray(resources)) {
        for (const res of resources) {
          if (typeof res?.folderUri === 'string' && res.folderUri) {
            folderUriToProjectId.set(res.folderUri, id);
            const normalized = normalizeFolderUri(res.folderUri);
            if (normalized) folderUriToProjectId.set(normalized, id);
          }
        }
      }
    } catch {
      // Ignore malformed project JSON files
    }
  }

  return { projectMap, folderUriToProjectId, sidecarProjectIds };
}

function unescapePbtxtString(raw) {
  const bytes = [];
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch !== '\\' || i + 1 >= raw.length) {
      bytes.push(...Buffer.from(ch, 'utf-8'));
      continue;
    }
    const next = raw[++i];
    if (next === 'n') bytes.push(0x0a);
    else if (next === 'r') bytes.push(0x0d);
    else if (next === 't') bytes.push(0x09);
    else if (next === '"') bytes.push(0x22);
    else if (next === "'") bytes.push(0x27);
    else if (next === '\\') bytes.push(0x5c);
    else if (next === 'x' && i + 2 < raw.length && /^[0-9a-fA-F]{2}$/.test(raw.slice(i + 1, i + 3))) {
      bytes.push(parseInt(raw.slice(i + 1, i + 3), 16));
      i += 2;
    } else if (/^[0-7]$/.test(next)) {
      let oct = next;
      if (i + 1 < raw.length && /^[0-7]$/.test(raw[i + 1])) oct += raw[++i];
      if (i + 1 < raw.length && /^[0-7]$/.test(raw[i + 1])) oct += raw[++i];
      bytes.push(parseInt(oct, 8) & 0xff);
    } else {
      bytes.push(...Buffer.from(next, 'utf-8'));
    }
  }
  return Buffer.from(bytes).toString('utf-8');
}

function parseAnnotationPbtxt(text) {
  const result = {
    title: '',
    archived: false,
    pinned: false,
    starred: false,
    lastUserViewMs: 0,
  };
  if (typeof text !== 'string' || !text.trim()) return result;

  const titleMatch = text.match(/(?:^|[\s}])title\s*:\s*"((?:\\.|[^"\\])*)"/);
  if (titleMatch) {
    result.title = unescapePbtxtString(titleMatch[1]).trim();
  }

  const archivedMatch = text.match(/(?:^|[\s}])archived\s*:\s*(true|false)\b/);
  if (archivedMatch) {
    result.archived = archivedMatch[1] === 'true';
  }

  const pinnedMatch = text.match(/(?:^|[\s}])pinned\s*:\s*(true|false)\b/);
  if (pinnedMatch) {
    result.pinned = pinnedMatch[1] === 'true';
  }

  const starredMatch = text.match(/(?:^|[\s}])starred\s*:\s*(true|false)\b/);
  if (starredMatch) {
    result.starred = starredMatch[1] === 'true';
  }

  const viewMatch = text.match(/last_user_view_time\s*:\s*\{\s*seconds\s*:\s*(\d+)(?:\s+nanos\s*:\s*(\d+))?\s*\}/);
  if (viewMatch) {
    const sec = Number(viewMatch[1]);
    const nanos = Number(viewMatch[2] || 0);
    if (Number.isFinite(sec)) {
      result.lastUserViewMs = sec * 1000 + Math.floor((Number.isFinite(nanos) ? nanos : 0) / 1e6);
    }
  }

  return result;
}

function updateArchivedInPbtxt(text, archived) {
  const flag = archived ? 'true' : 'false';
  const input = typeof text === 'string' ? text : '';
  const re = /(^|[\s}])archived\s*:\s*(?:true|false)\b/;
  if (re.test(input)) {
    return input.replace(re, `$1archived:${flag}`);
  }
  const trimmed = input.trim();
  if (!trimmed) {
    return `archived:${flag}`;
  }
  return `${trimmed}  archived:${flag}`;
}

function parseSqliteDateTime(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'string' || !value.trim()) return 0;
  const normalized = value.trim().replace(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}:\d{2})/, '$1T$2');
  const ms = Date.parse(normalized);
  return Number.isFinite(ms) ? ms : 0;
}

function mapRunState(status) {
  const s = String(status || '').toUpperCase();
  if (s.includes('RUNNING')) return 'RUN_STATE_RUNNING';
  if (s.includes('CANCEL')) return 'RUN_STATE_CANCELLING';
  return 'RUN_STATE_IDLE';
}

function readSummariesViaNodeSqlite(dbPath, sql) {
  let sqliteMod;
  try {
    sqliteMod = require('node:sqlite');
  } catch {
    return null;
  }
  if (!sqliteMod?.DatabaseSync) return null;

  const db = new sqliteMod.DatabaseSync(dbPath, { readOnly: true });
  try {
    try {
      db.exec('PRAGMA busy_timeout = 3000;');
    } catch {
      // Ignore pragma errors in readOnly mode
    }
    return db.prepare(sql).all();
  } finally {
    db.close();
  }
}

function execSqliteCli(args) {
  return new Promise((resolve, reject) => {
    execFile(
      'sqlite3',
      args,
      { maxBuffer: 16 * 1024 * 1024, timeout: 8000, windowsHide: true },
      (err, stdout) => {
        if (err) return reject(err);
        resolve(stdout);
      },
    );
  });
}

async function querySummaryRows(summariesDbPath) {
  if (!summariesDbPath || !fs.existsSync(summariesDbPath)) return [];

  const sql =
    'SELECT conversation_id, title, preview, project_id, parent_conversation_id, nesting_depth, status, last_modified_time, last_user_input_time, workspace_uris FROM conversation_summaries;';

  try {
    const rows = readSummariesViaNodeSqlite(summariesDbPath, sql);
    if (Array.isArray(rows)) return rows;
  } catch {
    // Fall back to sqlite3 CLI
  }

  try {
    const out = await execSqliteCli(['-json', '-cmd', '.timeout 3000', summariesDbPath, sql]);
    const trimmed = String(out || '').trim();
    if (!trimmed) return [];
    const parsed = JSON.parse(trimmed);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function deleteSummaryRowsBestEffort(summariesDbPath, conversationIds) {
  if (!summariesDbPath || !fs.existsSync(summariesDbPath)) return 0;
  const ids = [...new Set((Array.isArray(conversationIds) ? conversationIds : [conversationIds])
    .filter((id) => typeof id === 'string' && SAFE_ID_RE.test(id)))];
  if (ids.length === 0) return 0;

  try {
    const sqliteMod = require('node:sqlite');
    if (sqliteMod?.DatabaseSync) {
      const db = new sqliteMod.DatabaseSync(summariesDbPath);
      try {
        db.exec('PRAGMA busy_timeout = 5000;');
        const delStmt = db.prepare(
          'DELETE FROM conversation_summaries WHERE conversation_id = ? OR parent_conversation_id = ?',
        );
        let removed = 0;
        for (const id of ids) {
          const info = delStmt.run(id, id);
          removed += Number(info?.changes || 0);
        }
        return removed;
      } finally {
        db.close();
      }
    }
  } catch {
    // Fall back to sqlite3 CLI
  }

  try {
    const sql = ids
      .map((id) => {
        const escaped = id.replace(/'/g, "''");
        return `DELETE FROM conversation_summaries WHERE conversation_id = '${escaped}' OR parent_conversation_id = '${escaped}';`;
      })
      .join(' ');
    await execSqliteCli(['-cmd', '.timeout 5000', summariesDbPath, sql]);
    return ids.length;
  } catch {
    return 0;
  }
}

async function deleteSummaryRowBestEffort(summariesDbPath, conversationId) {
  return deleteSummaryRowsBestEffort(summariesDbPath, [conversationId]);
}

function scanConversationFiles(conversationsDir) {
  const files = new Map();
  if (!conversationsDir || !fs.existsSync(conversationsDir)) return files;

  let entries = [];
  try {
    entries = fs.readdirSync(conversationsDir, { withFileTypes: true });
  } catch {
    return files;
  }

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    let id = '';
    if (entry.name.endsWith('.db')) {
      id = entry.name.slice(0, -3);
    } else if (entry.name.endsWith('.pb')) {
      id = entry.name.slice(0, -3);
    } else {
      continue;
    }
    if (!SAFE_ID_RE.test(id)) continue;

    let mtimeMs = 0;
    try {
      mtimeMs = fs.statSync(path.join(conversationsDir, entry.name)).mtimeMs;
    } catch {
      mtimeMs = 0;
    }
    if (entry.name.endsWith('.db')) {
      try {
        const walMtimeMs = fs.statSync(path.join(conversationsDir, `${entry.name}-wal`)).mtimeMs;
        mtimeMs = Math.max(mtimeMs, walMtimeMs);
      } catch {
        // No WAL sidecar file
      }
    }
    const existing = files.get(id);
    if (!existing || mtimeMs > existing.mtimeMs) {
      files.set(id, { id, mtimeMs });
    }
  }

  return files;
}

function inferProjectIdFromWorkspaces(workspaceUrisRaw, folderUriToProjectId) {
  if (!workspaceUrisRaw || folderUriToProjectId.size === 0) return '';
  let uris = [];
  if (typeof workspaceUrisRaw === 'string') {
    try {
      const parsed = JSON.parse(workspaceUrisRaw);
      if (Array.isArray(parsed)) uris = parsed;
    } catch {
      return '';
    }
  } else if (Array.isArray(workspaceUrisRaw)) {
    uris = workspaceUrisRaw;
  }
  for (const uri of uris) {
    if (typeof uri !== 'string') continue;
    if (folderUriToProjectId.has(uri)) {
      return folderUriToProjectId.get(uri);
    }
    const normalized = normalizeFolderUri(uri);
    if (normalized && folderUriToProjectId.has(normalized)) {
      return folderUriToProjectId.get(normalized);
    }
  }
  return '';
}

function writeFileAtomic(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}`;
  const isBuf = Buffer.isBuffer(content);
  fs.writeFileSync(tmpPath, content, isBuf ? undefined : 'utf-8');
  try {
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    // On Windows, replacing an existing file can throw EPERM/EBUSY/EEXIST
    try {
      fs.writeFileSync(filePath, content, isBuf ? undefined : 'utf-8');
    } finally {
      try {
        fs.rmSync(tmpPath, { force: true });
      } catch {
        // Ignore cleanup failure
      }
    }
    if (!fs.existsSync(filePath)) throw err;
  }
}

function readProtobufVarint(buf, offset) {
  let result = 0;
  let shift = 0;
  let pos = offset;
  while (pos < buf.length && shift <= 49) {
    const byte = buf[pos++];
    result += (byte & 0x7f) * 2 ** shift;
    if ((byte & 0x80) === 0) return { value: result, next: pos };
    shift += 7;
  }
  return null;
}

function extractSummaryProtoEntryId(entryBuf) {
  const tagInfo = readProtobufVarint(entryBuf, 0);
  if (!tagInfo || tagInfo.value >> 3 !== 1 || (tagInfo.value & 7) !== 2) return '';
  const lenInfo = readProtobufVarint(entryBuf, tagInfo.next);
  if (!lenInfo || lenInfo.next + lenInfo.value > entryBuf.length) return '';
  const id = entryBuf.subarray(lenInfo.next, lenInfo.next + lenInfo.value).toString('utf-8');
  return SAFE_ID_RE.test(id) ? id : '';
}

function pruneSummaryProtoEntries(protoPath, shouldRemoveId) {
  if (!protoPath || !fs.existsSync(protoPath)) return { removedIds: [] };
  let buf;
  try {
    buf = fs.readFileSync(protoPath);
  } catch {
    return { removedIds: [] };
  }
  if (!buf || buf.length === 0) return { removedIds: [] };

  const keptSlices = [];
  const removedIds = [];
  let pos = 0;

  while (pos < buf.length) {
    const start = pos;
    const tagInfo = readProtobufVarint(buf, pos);
    if (!tagInfo) return { removedIds: [] };
    const field = tagInfo.value >> 3;
    const wire = tagInfo.value & 7;
    pos = tagInfo.next;

    if (wire === 0) {
      const v = readProtobufVarint(buf, pos);
      if (!v) return { removedIds: [] };
      pos = v.next;
      keptSlices.push(buf.subarray(start, pos));
    } else if (wire === 1) {
      if (pos + 8 > buf.length) return { removedIds: [] };
      pos += 8;
      keptSlices.push(buf.subarray(start, pos));
    } else if (wire === 5) {
      if (pos + 4 > buf.length) return { removedIds: [] };
      pos += 4;
      keptSlices.push(buf.subarray(start, pos));
    } else if (wire === 2) {
      const lenInfo = readProtobufVarint(buf, pos);
      if (!lenInfo || lenInfo.next + lenInfo.value > buf.length) return { removedIds: [] };
      const bodyStart = lenInfo.next;
      const end = bodyStart + lenInfo.value;
      pos = end;

      if (field === 1) {
        const entryId = extractSummaryProtoEntryId(buf.subarray(bodyStart, end));
        if (entryId && shouldRemoveId(entryId)) {
          removedIds.push(entryId);
          continue;
        }
      }
      keptSlices.push(buf.subarray(start, end));
    } else {
      return { removedIds: [] };
    }
  }

  if (removedIds.length === 0) return { removedIds: [] };
  try {
    writeFileAtomic(protoPath, Buffer.concat(keptSlices));
  } catch {
    return { removedIds: [] };
  }
  return { removedIds };
}

class LocalConversationStore {
  constructor({ dataDir, projectsDir } = {}) {
    this.dataDir = resolveDataDir(dataDir);
    this.projectsDir = resolveProjectsDir(projectsDir);
    this.conversationsDir = path.join(this.dataDir, 'conversations');
    this.annotationsDir = path.join(this.dataDir, 'annotations');
    this.brainDir = path.join(this.dataDir, 'brain');
    this.summariesDbPath = path.join(this.dataDir, 'conversation_summaries.db');
    this.summariesProtoPath = path.join(this.dataDir, 'agyhub_summaries_proto.pb');
  }

  async listConversations({ includeArchived = true } = {}) {
    const diskFiles = scanConversationFiles(this.conversationsDir);
    const { projectMap, folderUriToProjectId, sidecarProjectIds } = loadProjectInfo(this.projectsDir);
    const summaryRows = await querySummaryRows(this.summariesDbPath);
    const summaryMap = new Map();
    for (const row of summaryRows) {
      if (row?.conversation_id) {
        summaryMap.set(row.conversation_id, row);
      }
    }

    const conversations = [];
    for (const [id, fileInfo] of diskFiles.entries()) {
      const summary = summaryMap.get(id);
      if (summary) {
        if (summary.parent_conversation_id) continue;
        if (Number(summary.nesting_depth) > 0) continue;
      }

      const rawProjectId =
        (summary?.project_id && String(summary.project_id).trim()) ||
        inferProjectIdFromWorkspaces(summary?.workspace_uris, folderUriToProjectId);
      if (rawProjectId && sidecarProjectIds.has(rawProjectId)) continue;

      const annPath = path.join(this.annotationsDir, `${id}.pbtxt`);
      let ann = { title: '', archived: false, pinned: false, starred: false, lastUserViewMs: 0 };
      if (fs.existsSync(annPath)) {
        try {
          ann = parseAnnotationPbtxt(fs.readFileSync(annPath, 'utf-8'));
        } catch {
          // Ignore unreadable annotation file
        }
      }

      if (!includeArchived && ann.archived) continue;

      const projectKey = normalizeProjectId(rawProjectId);
      const projectName =
        projectKey === NO_PROJECT_ID
          ? 'No Project'
          : projectMap.get(projectKey)?.name || projectKey.slice(0, 8);

      const summaryTitle = typeof summary?.title === 'string' ? summary.title.trim() : '';
      const previewLine =
        typeof summary?.preview === 'string' && summary.preview.trim()
          ? summary.preview.trim().split(/\r?\n/)[0].slice(0, 120)
          : '';
      const title = ann.title || summaryTitle || previewLine || id.slice(0, 8);

      const summaryModMs = parseSqliteDateTime(summary?.last_modified_time);
      const updateMs = Math.max(summaryModMs, fileInfo.mtimeMs || 0) || ann.lastUserViewMs || 0;
      const updateTime = updateMs > 0 ? new Date(updateMs).toISOString() : '';

      conversations.push({
        id,
        title,
        summary: summaryTitle || previewLine,
        projectKey,
        projectName,
        archived: Boolean(ann.archived),
        pinned: Boolean(ann.pinned),
        starred: Boolean(ann.starred),
        runState: mapRunState(summary?.status),
        createTime: updateTime,
        updateTime,
        updateMs,
      });
    }

    conversations.sort((a, b) => b.updateMs - a.updateMs);
    return {
      ok: true,
      source: 'local',
      conversations,
      fetchedAt: new Date().toISOString(),
    };
  }

  async _runBatch(ids, worker) {
    const uniqueIds = [...new Set((Array.isArray(ids) ? ids : []).filter((id) => typeof id === 'string' && id.trim()))];
    const succeeded = [];
    const failed = [];

    for (const id of uniqueIds) {
      if (!SAFE_ID_RE.test(id)) {
        failed.push({ id, error: 'Invalid conversation ID' });
        continue;
      }
      try {
        await worker(id);
        succeeded.push(id);
      } catch (err) {
        failed.push({ id, error: err instanceof Error ? err.message : String(err) });
      }
    }

    return { succeeded, failed };
  }

  async batchArchive(ids, archived = true) {
    const result = await this._runBatch(ids, (id) => {
      const annPath = path.join(this.annotationsDir, `${id}.pbtxt`);
      const hasConversation =
        fs.existsSync(path.join(this.conversationsDir, `${id}.db`)) ||
        fs.existsSync(path.join(this.conversationsDir, `${id}.pb`)) ||
        fs.existsSync(annPath);
      if (!hasConversation) {
        throw new Error('Conversation not found');
      }
      const current = fs.existsSync(annPath) ? fs.readFileSync(annPath, 'utf-8') : '';
      writeFileAtomic(annPath, updateArchivedInPbtxt(current, Boolean(archived)));
    });
    return { ok: true, source: 'local', archived: Boolean(archived), ...result };
  }

  _removeConversationDiskArtifacts(id) {
    if (!SAFE_ID_RE.test(id)) return;
    const targets = [
      path.join(this.conversationsDir, `${id}.db`),
      path.join(this.conversationsDir, `${id}.db-wal`),
      path.join(this.conversationsDir, `${id}.db-shm`),
      path.join(this.conversationsDir, `${id}.pb`),
      path.join(this.annotationsDir, `${id}.pbtxt`),
    ];
    for (const file of targets) {
      fs.rmSync(file, { force: true });
    }
    fs.rmSync(path.join(this.brainDir, id), { recursive: true, force: true });
  }

  async batchDelete(ids) {
    const summaryRows = await querySummaryRows(this.summariesDbPath);
    const childrenByParent = new Map();
    for (const row of summaryRows) {
      if (row?.parent_conversation_id && row?.conversation_id) {
        const list = childrenByParent.get(row.parent_conversation_id) || [];
        list.push(row.conversation_id);
        childrenByParent.set(row.parent_conversation_id, list);
      }
    }

    const result = await this._runBatch(ids, async (id) => {
      const toRemove = [id];
      const visited = new Set(toRemove);
      for (let i = 0; i < toRemove.length; i++) {
        const children = childrenByParent.get(toRemove[i]) || [];
        for (const childId of children) {
          if (!visited.has(childId) && SAFE_ID_RE.test(childId)) {
            visited.add(childId);
            toRemove.push(childId);
          }
        }
      }
      for (const targetId of toRemove) {
        this._removeConversationDiskArtifacts(targetId);
      }
      await deleteSummaryRowsBestEffort(this.summariesDbPath, toRemove);
      const removeSet = new Set(toRemove);
      pruneSummaryProtoEntries(this.summariesProtoPath, (entryId) => removeSet.has(entryId));
    });
    return { ok: true, source: 'local', ...result };
  }

  async deleteSummaryRows(ids) {
    const validIds = [...new Set((Array.isArray(ids) ? ids : []).filter((id) => typeof id === 'string' && SAFE_ID_RE.test(id)))];
    const removeSet = new Set(validIds);
    pruneSummaryProtoEntries(this.summariesProtoPath, (entryId) => removeSet.has(entryId));
    return deleteSummaryRowsBestEffort(this.summariesDbPath, validIds);
  }

  async pruneOrphanedSummaries() {
    if (!fs.existsSync(this.conversationsDir)) {
      return { prunedCount: 0, prunedIds: [] };
    }
    const diskFiles = scanConversationFiles(this.conversationsDir);
    const runningIds = new Set();
    const dbOrphanIds = [];
    if (fs.existsSync(this.summariesDbPath)) {
      const summaryRows = await querySummaryRows(this.summariesDbPath);
      for (const row of summaryRows) {
        const id = row?.conversation_id;
        if (!id || !SAFE_ID_RE.test(id)) continue;
        if (mapRunState(row?.status) === 'RUN_STATE_RUNNING') {
          runningIds.add(id);
          continue;
        }
        if (!diskFiles.has(id)) {
          dbOrphanIds.push(id);
        }
      }
      if (dbOrphanIds.length > 0) {
        await deleteSummaryRowsBestEffort(this.summariesDbPath, dbOrphanIds);
      }
    }

    const { removedIds: protoRemovedIds } = pruneSummaryProtoEntries(
      this.summariesProtoPath,
      (entryId) => !diskFiles.has(entryId) && !runningIds.has(entryId),
    );
    const allPruned = [...new Set([...dbOrphanIds, ...protoRemovedIds])];
    return { prunedCount: allPruned.length, prunedIds: allPruned };
  }
}

module.exports = {
  NO_PROJECT_ID,
  LocalConversationStore,
  parseAnnotationPbtxt,
  updateArchivedInPbtxt,
  parseSqliteDateTime,
  loadProjectInfo,
  resolveDataDir,
  normalizeFolderUri,
  deleteSummaryRowsBestEffort,
  pruneSummaryProtoEntries,
};
