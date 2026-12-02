(() => {
const i18n = window.ChatManagerI18n;
const ALL_TAB_ID = '__all__';
const NO_PROJECT_ID = '__no_project__';

const TIME_GROUP_KEYS = [
  { key: 'today', i18nKey: 'group.today' },
  { key: 'yesterday', i18nKey: 'group.yesterday' },
  { key: 'day_before_yesterday', i18nKey: 'group.dayBeforeYesterday' },
  { key: 'three_days_ago', i18nKey: 'group.threeDaysAgo' },
];

const $ = (id) => document.getElementById(id);

function detectInitialLocale() {
  try {
    const saved = localStorage.getItem('chatManager.language');
    if (saved) return i18n.resolveLocale(saved, navigator.language);
  } catch {
    // Ignore storage errors
  }
  return i18n.resolveLocale('auto', navigator.language);
}

const state = {
  locale: detectInitialLocale(),
  conversations: [],
  tabs: [],
  activeTab: ALL_TAB_ID,
  searchQuery: '',
  showArchived: false,
  selectedIds: new Set(),
  lastCheckedId: null,
  currentConversationId: null,
  loading: false,
  busy: false,
  pendingDeleteIds: [],
};

const t = (key, params) => i18n.t(state.locale, key, params);
const esc = i18n.escapeHtml;
const getTimeGroupKey = i18n.getTimeGroupKey;
const formatRelativeLocalized = (isoOrMs, nowMs) => i18n.formatRelativeTime(state.locale, isoOrMs, nowMs);
const formatFullDateTime = i18n.formatFullDateTime;

function applyStaticLocale() {
  document.documentElement.lang = state.locale;
  $('search-input').placeholder = t('search.placeholder');
  $('archived-toggle').textContent = t('filter.archived');
  $('archived-toggle').title = t('filter.archivedTitle');
  $('refresh-btn').title = t('action.refresh');
  $('refresh-btn').setAttribute('aria-label', t('action.refresh'));
  $('select-all-btn').textContent = t('action.selectAll');
  $('clear-select-btn').textContent = t('action.clear');
  $('modal-title').textContent = t('modal.deleteTitle');
  $('modal-cancel').textContent = t('modal.cancel');
  $('modal-confirm').textContent = t('modal.confirmDelete');
  if (state.pendingDeleteIds.length > 0 && !$('confirm-modal').classList.contains('hidden')) {
    renderDeleteModalContent();
  }
}

function syncScheme() {
  const probe = document.createElement('span');
  probe.style.cssText = 'position:absolute;visibility:hidden;color:var(--background, #f7f7f8)';
  document.documentElement.appendChild(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  const nums = (color.match(/[\d.]+/g) || []).map(Number);
  if (nums.length < 3) return;
  const scale = color.startsWith('color(') ? 1 : 255;
  const [r, g, b] = nums.slice(0, 3).map((v) => v / scale);
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  document.documentElement.dataset.theme = lum < 0.5 ? 'dark' : 'light';
}

syncScheme();
new MutationObserver(syncScheme).observe(document.documentElement, {
  attributes: true,
  attributeFilter: ['style'],
});

async function apiFetch(path, options = {}, timeoutMs = 15000) {
  const fetchFn = window.sidecar?.fetch ? window.sidecar.fetch.bind(window.sidecar) : fetch;
  let timer = 0;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Request timed out (${timeoutMs}ms): ${path}`)), timeoutMs);
  });
  let res;
  try {
    res = await Promise.race([fetchFn(path, options), timeoutPromise]);
  } finally {
    clearTimeout(timer);
  }
  const text = await res.text();
  let json = {};
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error(text.slice(0, 200));
    }
  }
  if (!res.ok || json.ok === false) {
    throw new Error(json.error || `HTTP ${res.status}`);
  }
  return json;
}

let toastTimer = 0;
function showToast(message) {
  const el = $('toast');
  el.textContent = message;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2600);
}

function getScopedConversations() {
  return state.conversations.filter((c) => Boolean(c.archived) === state.showArchived);
}

function computeTabs(scopedList) {
  const counts = new Map();
  const latestMs = new Map();
  const names = new Map();

  for (const item of scopedList) {
    counts.set(item.projectKey, (counts.get(item.projectKey) || 0) + 1);
    latestMs.set(item.projectKey, Math.max(latestMs.get(item.projectKey) || 0, item.updateMs || 0));
    if (!names.has(item.projectKey)) names.set(item.projectKey, item.projectName);
  }

  const projectTabs = [];
  for (const [key, count] of counts.entries()) {
    if (key === NO_PROJECT_ID) continue;
    projectTabs.push({
      id: key,
      label: names.get(key) || key.slice(0, 8),
      count,
      latestMs: latestMs.get(key) || 0,
    });
  }
  projectTabs.sort((a, b) => b.latestMs - a.latestMs || a.label.localeCompare(b.label));

  return [
    { id: ALL_TAB_ID, label: t('tab.all'), count: scopedList.length },
    ...projectTabs,
    { id: NO_PROJECT_ID, label: t('tab.noProject'), count: counts.get(NO_PROJECT_ID) || 0 },
  ];
}

function getVisibleConversations() {
  const q = state.searchQuery.trim().toLowerCase();
  return getScopedConversations().filter((c) => {
    if (state.activeTab !== ALL_TAB_ID && c.projectKey !== state.activeTab) return false;
    if (q && !c.title.toLowerCase().includes(q) && !c.id.toLowerCase().includes(q)) return false;
    return true;
  });
}

function groupConversationsByTime(items) {
  const nowMs = Date.now();
  const buckets = new Map(TIME_GROUP_KEYS.map((g) => [g.key, []]));
  for (const item of items) {
    const key = getTimeGroupKey(item.updateTime || item.updateMs, nowMs);
    buckets.get(key).push(item);
  }
  return TIME_GROUP_KEYS.map((g) => ({
    key: g.key,
    label: t(g.i18nKey),
    items: buckets.get(g.key) || [],
  })).filter((g) => g.items.length > 0);
}

function renderTabs() {
  const scoped = getScopedConversations();
  const tabs = computeTabs(scoped);
  state.tabs = tabs;

  if (!tabs.some((tab) => tab.id === state.activeTab)) {
    state.activeTab = ALL_TAB_ID;
  }

  $('project-tabs').innerHTML = tabs
    .map(
      (tab) => `
      <button
        type="button"
        role="tab"
        class="tab-btn${tab.id === state.activeTab ? ' active' : ''}"
        aria-selected="${tab.id === state.activeTab ? 'true' : 'false'}"
        data-tab-id="${esc(tab.id)}"
      >
        <span>${esc(tab.label)}</span>
        <span class="tab-count">${tab.count}</span>
      </button>`,
    )
    .join('');
}

function renderBatchBar(visibleItems) {
  const visibleIdSet = new Set(visibleItems.map((c) => c.id));
  for (const id of [...state.selectedIds]) {
    if (!visibleIdSet.has(id)) state.selectedIds.delete(id);
  }

  const count = state.selectedIds.size;
  const bar = $('batch-bar');
  if (count === 0) {
    bar.classList.add('hidden');
    return;
  }

  bar.classList.remove('hidden');
  $('batch-count').textContent = t('batch.selected', { count });
  const archiveLabel = state.showArchived
    ? t('batch.unarchiveCount', { count })
    : t('batch.archiveCount', { count });
  const deleteLabel = t('batch.deleteCount', { count });
  $('batch-archive-btn').title = archiveLabel;
  $('batch-archive-btn').setAttribute('aria-label', archiveLabel);
  $('batch-delete-btn').title = deleteLabel;
  $('batch-delete-btn').setAttribute('aria-label', deleteLabel);
  $('batch-archive-btn').disabled = state.busy;
  $('batch-delete-btn').disabled = state.busy;
}

function renderList() {
  renderTabs();
  const visible = getVisibleConversations();
  renderBatchBar(visible);

  const statusEl = $('status-state');
  const listEl = $('group-list');

  if (visible.length === 0) {
    listEl.classList.add('hidden');
    statusEl.classList.remove('hidden');
    statusEl.textContent = state.searchQuery.trim()
      ? t('state.emptySearch')
      : state.showArchived
        ? t('state.emptyArchived')
        : t('state.empty');
    return;
  }

  statusEl.classList.add('hidden');
  listEl.classList.remove('hidden');

  const nowMs = Date.now();
  const groups = groupConversationsByTime(visible);
  const archiveLabel = state.showArchived ? t('action.unarchive') : t('action.archive');
  const deleteLabel = t('action.delete');
  const runningLabel = t('badge.running');

  listEl.innerHTML = groups
    .map((group) => {
      const selectedCount = group.items.filter((i) => state.selectedIds.has(i.id)).length;
      const allChecked = selectedCount === group.items.length;
      const indeterminate = selectedCount > 0 && !allChecked;

      const rowsHtml = group.items
        .map((conv) => {
          const checked = state.selectedIds.has(conv.id);
          const isCurrent = conv.id === (window.sidecar?.conversationId || state.currentConversationId);
          const relTime = formatRelativeLocalized(conv.updateTime || conv.updateMs, nowMs);
          const fullTime = formatFullDateTime(conv.updateTime || conv.updateMs);
          const showProjectBadge = state.activeTab === ALL_TAB_ID && conv.projectKey !== NO_PROJECT_ID;
          const isRunning = conv.runState === 'RUN_STATE_RUNNING';
          const tooltip = fullTime ? `${conv.title}\n${t('tooltip.updatedAt', { time: fullTime })}` : conv.title;

          return `
            <div
              class="conv-row${checked ? ' selected' : ''}${isCurrent ? ' current' : ''}"
              data-conv-id="${esc(conv.id)}"
              title="${esc(tooltip)}"
            >
              <input
                type="checkbox"
                class="checkbox row-checkbox"
                data-conv-id="${esc(conv.id)}"
                ${checked ? 'checked' : ''}
                aria-label="${esc(conv.title)}"
              >
              <div class="conv-main">
                <span class="conv-title">${esc(conv.title)}</span>
                ${isRunning ? `<span class="conv-badge running">${esc(runningLabel)}</span>` : ''}
                ${showProjectBadge ? `<span class="conv-badge">${esc(conv.projectName)}</span>` : ''}
                <span class="conv-time" title="${esc(fullTime)}">${esc(relTime)}</span>
              </div>
              <div class="row-actions">
                <button
                  type="button"
                  class="row-action-btn archive"
                  data-action="archive"
                  data-conv-id="${esc(conv.id)}"
                  title="${esc(archiveLabel)}"
                  aria-label="${esc(archiveLabel)}"
                >
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
                    <rect x="2" y="2.5" width="12" height="3" rx="0.8"/>
                    <path d="M3 5.5v7a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-7M6.5 8.5h3"/>
                  </svg>
                </button>
                <button
                  type="button"
                  class="row-action-btn delete"
                  data-action="delete"
                  data-conv-id="${esc(conv.id)}"
                  title="${esc(deleteLabel)}"
                  aria-label="${esc(deleteLabel)}"
                >
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M2.5 4.5h11M6 4.5V3a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1.5M4.5 4.5l.6 8.5a1 1 0 0 0 1 .9h3.8a1 1 0 0 0 1-.9l.6-8.5"/>
                  </svg>
                </button>
              </div>
            </div>`;
        })
        .join('');

      return `
        <section class="group-section" data-group-key="${esc(group.key)}">
          <div class="group-header">
            <input
              type="checkbox"
              class="checkbox group-checkbox"
              data-group-key="${esc(group.key)}"
              ${allChecked ? 'checked' : ''}
              data-indeterminate="${indeterminate ? '1' : '0'}"
              aria-label="${esc(group.label)}"
            >
            <span class="group-title">
              <span>${esc(group.label)}</span>
              <span class="group-count">(${group.items.length})</span>
            </span>
          </div>
          <div class="conv-list">${rowsHtml}</div>
        </section>`;
    })
    .join('');

  for (const el of listEl.querySelectorAll('.group-checkbox[data-indeterminate="1"]')) {
    el.indeterminate = true;
  }
}

async function loadConversations() {
  state.loading = true;
  $('refresh-btn').classList.add('spinning');
  if (state.conversations.length === 0) {
    $('group-list').classList.add('hidden');
    $('status-state').classList.remove('hidden');
    $('status-state').textContent = t('state.loading');
  }

  try {
    const data = await apiFetch('/api/conversations?includeArchived=1', { method: 'GET' });
    state.conversations = Array.isArray(data.conversations) ? data.conversations : [];
    state.currentConversationId = data.currentConversationId || null;
    renderList();
  } catch (err) {
    $('group-list').classList.add('hidden');
    $('status-state').classList.remove('hidden');
    $('status-state').innerHTML = `
      <div>${esc(t('state.loadFailed'))}</div>
      <div class="error-detail">${esc(err instanceof Error ? err.message : String(err))}</div>
    `;
  } finally {
    state.loading = false;
    $('refresh-btn').classList.remove('spinning');
  }
}

function openConversation(convId) {
  if (!convId) return;
  if (window.sidecar?.ui?.toggleConversation) {
    window.sidecar.ui.toggleConversation(convId);
    return;
  }
  showToast(t('toast.openInPanel', { id: convId.slice(0, 8) }));
}

async function runArchive(ids) {
  if (state.busy || ids.length === 0) return;
  const targetArchived = !state.showArchived;
  state.busy = true;
  renderBatchBar(getVisibleConversations());

  try {
    const res = await apiFetch('/api/conversations/archive', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids, archived: targetArchived }),
    });
    const okSet = new Set(res.succeeded || []);
    for (const conv of state.conversations) {
      if (okSet.has(conv.id)) conv.archived = targetArchived;
    }
    for (const id of okSet) state.selectedIds.delete(id);

    const label = targetArchived ? t('action.archive') : t('action.unarchive');
    showToast(
      res.failed?.length
        ? t('toast.archivedPartial', { label, ok: okSet.size, failed: res.failed.length })
        : t('toast.archived', { label, ok: okSet.size }),
    );
    renderList();
  } catch (err) {
    showToast(`${t('state.operationFailed')}: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    state.busy = false;
    renderBatchBar(getVisibleConversations());
  }
}

function renderDeleteModalContent() {
  const ids = state.pendingDeleteIds;
  const map = new Map(state.conversations.map((c) => [c.id, c]));
  const preview = ids.slice(0, 5).map((id) => map.get(id)?.title || id.slice(0, 8));

  $('modal-desc').textContent = t('modal.deleteDesc', { count: ids.length });
  $('modal-preview').innerHTML =
    preview.map((title) => `<li>${esc(title)}</li>`).join('') +
    (ids.length > 5 ? `<li>${esc(t('modal.moreCount', { count: ids.length }))}</li>` : '');
}

function openDeleteModal(ids) {
  if (state.busy || ids.length === 0) return;
  state.pendingDeleteIds = [...ids];
  renderDeleteModalContent();
  $('confirm-modal').classList.remove('hidden');
}

function closeDeleteModal() {
  state.pendingDeleteIds = [];
  $('confirm-modal').classList.add('hidden');
}

async function confirmDelete() {
  const ids = [...state.pendingDeleteIds];
  closeDeleteModal();
  if (state.busy || ids.length === 0) return;

  state.busy = true;
  renderBatchBar(getVisibleConversations());

  try {
    const res = await apiFetch('/api/conversations/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
    });
    const okSet = new Set(res.succeeded || []);
    state.conversations = state.conversations.filter((c) => !okSet.has(c.id));
    for (const id of okSet) state.selectedIds.delete(id);

    showToast(
      res.failed?.length
        ? t('toast.deletedPartial', { ok: okSet.size, failed: res.failed.length })
        : t('toast.deleted', { ok: okSet.size }),
    );
    renderList();
  } catch (err) {
    showToast(`${t('state.operationFailed')}: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    state.busy = false;
    renderBatchBar(getVisibleConversations());
  }
}

$('project-tabs').addEventListener('click', (e) => {
  const btn = e.target.closest('.tab-btn');
  if (!btn) return;
  const tabId = btn.dataset.tabId;
  if (!tabId || tabId === state.activeTab) return;
  state.activeTab = tabId;
  state.selectedIds.clear();
  state.lastCheckedId = null;
  renderList();
});

$('search-input').addEventListener('input', (e) => {
  state.searchQuery = e.target.value;
  renderList();
});

$('archived-toggle').addEventListener('click', () => {
  state.showArchived = !state.showArchived;
  $('archived-toggle').setAttribute('aria-pressed', state.showArchived ? 'true' : 'false');
  state.selectedIds.clear();
  state.lastCheckedId = null;
  renderList();
});

$('refresh-btn').addEventListener('click', () => loadConversations());

$('select-all-btn').addEventListener('click', () => {
  for (const conv of getVisibleConversations()) {
    state.selectedIds.add(conv.id);
  }
  renderList();
});

$('clear-select-btn').addEventListener('click', () => {
  state.selectedIds.clear();
  state.lastCheckedId = null;
  renderList();
});

$('batch-archive-btn').addEventListener('click', () => runArchive([...state.selectedIds]));
$('batch-delete-btn').addEventListener('click', () => openDeleteModal([...state.selectedIds]));

$('modal-cancel').addEventListener('click', closeDeleteModal);
$('modal-confirm').addEventListener('click', confirmDelete);
$('confirm-modal').addEventListener('click', (e) => {
  if (e.target === $('confirm-modal')) closeDeleteModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('confirm-modal').classList.contains('hidden')) {
    closeDeleteModal();
  }
});

$('group-list').addEventListener('click', (e) => {
  const actionBtn = e.target.closest('.row-action-btn');
  if (actionBtn) {
    e.stopPropagation();
    const id = actionBtn.dataset.convId;
    if (actionBtn.dataset.action === 'archive') runArchive([id]);
    if (actionBtn.dataset.action === 'delete') openDeleteModal([id]);
    return;
  }

  const groupCb = e.target.closest('.group-checkbox');
  if (groupCb) {
    e.stopPropagation();
    const key = groupCb.dataset.groupKey;
    const nowMs = Date.now();
    const groupItems = getVisibleConversations().filter(
      (c) => getTimeGroupKey(c.updateTime || c.updateMs, nowMs) === key,
    );
    const shouldCheck = groupCb.checked;
    for (const item of groupItems) {
      if (shouldCheck) state.selectedIds.add(item.id);
      else state.selectedIds.delete(item.id);
    }
    renderList();
    return;
  }

  const rowCb = e.target.closest('.row-checkbox');
  if (rowCb) {
    e.stopPropagation();
    const id = rowCb.dataset.convId;
    const shouldCheck = rowCb.checked;

    if (e.shiftKey && state.lastCheckedId) {
      const visible = getVisibleConversations();
      const start = visible.findIndex((c) => c.id === state.lastCheckedId);
      const end = visible.findIndex((c) => c.id === id);
      if (start !== -1 && end !== -1) {
        const [lo, hi] = start < end ? [start, end] : [end, start];
        for (let i = lo; i <= hi; i++) {
          if (shouldCheck) state.selectedIds.add(visible[i].id);
          else state.selectedIds.delete(visible[i].id);
        }
      }
    } else if (shouldCheck) {
      state.selectedIds.add(id);
    } else {
      state.selectedIds.delete(id);
    }

    state.lastCheckedId = id;
    renderList();
    return;
  }

  const row = e.target.closest('.conv-row');
  if (row) {
    openConversation(row.dataset.convId);
  }
});

try {
  applyStaticLocale();
  loadConversations();
} catch (err) {
  const statusEl = $('status-state');
  if (statusEl) {
    statusEl.classList.remove('hidden');
    statusEl.textContent = `Init failed: ${err instanceof Error ? err.message : String(err)}`;
  }
}
})();
