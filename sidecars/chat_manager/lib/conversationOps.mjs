import { NO_PROJECT_ID, loadProjectMap, normalizeProjectId } from './projectStore.mjs';

const MAX_PAGES = 50;
const PAGE_SIZE = 100;
const DEFAULT_CONCURRENCY = 5;

function parseTimestamp(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return typeof value === 'string' && value ? Date.parse(value) : NaN;
}

export function extractTitle(conv) {
  const custom = typeof conv?.annotations?.title === 'string' ? conv.annotations.title.trim() : '';
  if (custom) return custom;
  const summary = typeof conv?.state?.summary === 'string' ? conv.state.summary.trim() : '';
  if (summary) return summary.split(/\r?\n/)[0].slice(0, 120);
  return (conv?.id || 'Untitled').slice(0, 8);
}

export function normalizeConversation(conv, projectMap) {
  const projectKey = normalizeProjectId(conv?.metadata?.projectId);
  const projectName =
    projectKey === NO_PROJECT_ID
      ? 'No Project'
      : projectMap.get(projectKey)?.name || projectKey.slice(0, 8);

  const updateTime = conv?.state?.updateTime || conv?.metadata?.createTime || '';
  const updateMs = parseTimestamp(updateTime);

  return {
    id: conv.id,
    title: extractTitle(conv),
    summary: typeof conv?.state?.summary === 'string' ? conv.state.summary : '',
    projectKey,
    projectName,
    archived: Boolean(conv?.annotations?.archived),
    pinned: Boolean(conv?.annotations?.pinned),
    starred: Boolean(conv?.annotations?.starred),
    runState: conv?.state?.runState || 'RUN_STATE_IDLE',
    createTime: conv?.metadata?.createTime || '',
    updateTime,
    updateMs: Number.isFinite(updateMs) ? updateMs : 0,
  };
}

export async function listAllConversations(client, { includeArchived = false, projectsDir } = {}) {
  const projectMap = loadProjectMap(projectsDir);
  const rawList = [];
  let pageToken = '';

  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await client.listConversations({
      pageSize: PAGE_SIZE,
      pageToken: pageToken || undefined,
      includeArchived,
    });
    const batch = Array.isArray(res?.conversations) ? res.conversations : [];
    rawList.push(...batch);
    pageToken = typeof res?.nextPageToken === 'string' ? res.nextPageToken : '';
    if (!pageToken || batch.length === 0) break;
  }

  const deduped = new Map();
  for (const conv of rawList) {
    if (!conv?.id) continue;
    deduped.set(conv.id, normalizeConversation(conv, projectMap));
  }

  const conversations = [...deduped.values()].sort((a, b) => b.updateMs - a.updateMs);
  return {
    conversations,
    fetchedAt: new Date().toISOString(),
  };
}

export async function runWithConcurrency(ids, worker, concurrency = DEFAULT_CONCURRENCY) {
  const uniqueIds = [...new Set((Array.isArray(ids) ? ids : []).filter((id) => typeof id === 'string' && id.trim()))];
  const succeeded = [];
  const failed = [];
  let cursor = 0;

  async function next() {
    while (cursor < uniqueIds.length) {
      const idx = cursor++;
      const id = uniqueIds[idx];
      try {
        await worker(id);
        succeeded.push(id);
      } catch (err) {
        failed.push({ id, error: err instanceof Error ? err.message : String(err) });
      }
    }
  }

  const runners = Array.from({ length: Math.min(concurrency, Math.max(1, uniqueIds.length)) }, () => next());
  await Promise.all(runners);
  return { succeeded, failed };
}

export function batchArchiveConversations(client, ids, archived = true) {
  return runWithConcurrency(ids, (id) => client.updateConversation(id, { archived: Boolean(archived) }));
}

export function batchDeleteConversations(client, ids) {
  return runWithConcurrency(ids, (id) => client.deleteConversation(id));
}
