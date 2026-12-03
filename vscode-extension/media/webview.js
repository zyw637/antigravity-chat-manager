(() => {
  const vscode = acquireVsCodeApi();
  const i18n = window.ChatManagerI18n;
  const $ = (id) => document.getElementById(id);

  const ALL_TAB_ID = '__all__';
  const NO_PROJECT_ID = '__no_project__';

  const TIME_GROUP_KEYS = [
    { key: 'today', i18nKey: 'group.today' },
    { key: 'yesterday', i18nKey: 'group.yesterday' },
    { key: 'day_before_yesterday', i18nKey: 'group.dayBeforeYesterday' },
    { key: 'three_days_ago', i18nKey: 'group.threeDaysAgo' },
  ];

  const state = {
    locale: document.documentElement.dataset.locale || 'en',
    conversations: [],
    activeTab: ALL_TAB_ID,
    searchQuery: '',
    showArchived: false,
    selectedIds: new Set(),
    lastCheckedId: null,
    loading: false,
    busy: false,
    pendingDeleteIds: [],
    dataSource: 'bridge',
    lastError: '',
  };

  const t = (key, params) => i18n.t(state.locale, key, params);
  const esc = i18n.escapeHtml;
  const getTimeGroupKey = i18n.getTimeGroupKey;
  const formatRelativeShort = (val, nowMs) => i18n.formatRelativeTime(state.locale, val, nowMs);
  const formatFullDateTime = i18n.formatFullDateTime;

  function applyStaticLocale() {
    document.documentElement.lang = state.locale;
    document.documentElement.dataset.locale = state.locale;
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

  let toastTimer = 0;
  function showToast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2800);
  }

  function getScoped() {
    return state.conversations.filter((c) => Boolean(c.archived) === state.showArchived);
  }

  function computeTabs(scoped) {
    const counts = new Map();
    const latestMs = new Map();
    const names = new Map();
    for (const item of scoped) {
      counts.set(item.projectKey, (counts.get(item.projectKey) || 0) + 1);
      latestMs.set(item.projectKey, Math.max(latestMs.get(item.projectKey) || 0, item.updateMs || 0));
      if (!names.has(item.projectKey)) names.set(item.projectKey, item.projectName);
    }
    const projects = [];
    for (const [key, count] of counts.entries()) {
      if (key === NO_PROJECT_ID) continue;
      projects.push({ id: key, label: names.get(key) || key.slice(0, 8), count, latestMs: latestMs.get(key) || 0 });
    }
    projects.sort((a, b) => b.latestMs - a.latestMs || a.label.localeCompare(b.label));
    return [
      { id: ALL_TAB_ID, label: t('tab.all'), count: scoped.length },
      ...projects,
      { id: NO_PROJECT_ID, label: t('tab.noProject'), count: counts.get(NO_PROJECT_ID) || 0 },
    ];
  }

  function getVisible() {
    const q = state.searchQuery.trim().toLowerCase();
    return getScoped().filter((c) => {
      if (state.activeTab !== ALL_TAB_ID && c.projectKey !== state.activeTab) return false;
      if (q && !c.title.toLowerCase().includes(q) && !c.id.toLowerCase().includes(q)) return false;
      return true;
    });
  }

  function renderTabs() {
    const tabs = computeTabs(getScoped());
    if (!tabs.some((tItem) => tItem.id === state.activeTab)) state.activeTab = ALL_TAB_ID;
    $('project-tabs').innerHTML = tabs
      .map(
        (tItem) => `
        <button type="button" role="tab" class="tab-btn${tItem.id === state.activeTab ? ' active' : ''}" data-tab-id="${esc(tItem.id)}">
          <span>${esc(tItem.label)}</span>
          <span class="tab-count">${tItem.count}</span>
        </button>`,
      )
      .join('');
  }

  function renderBatchBar(visible) {
    const visibleSet = new Set(visible.map((c) => c.id));
    for (const id of [...state.selectedIds]) {
      if (!visibleSet.has(id)) state.selectedIds.delete(id);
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

  function render() {
    renderTabs();
    const visible = getVisible();
    renderBatchBar(visible);

    const statusEl = $('status-state');
    const listEl = $('group-list');

    if (state.loading && state.conversations.length === 0) {
      listEl.classList.add('hidden');
      statusEl.classList.remove('hidden');
      statusEl.textContent = t('state.loading');
      return;
    }

    if (state.lastError && state.conversations.length === 0) {
      listEl.classList.add('hidden');
      statusEl.classList.remove('hidden');
      statusEl.innerHTML = `<div>${esc(t('state.loadFailed'))}</div><div class="error-detail">${esc(state.lastError)}</div>`;
      return;
    }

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
    const buckets = new Map(TIME_GROUP_KEYS.map((g) => [g.key, []]));
    for (const c of visible) {
      buckets.get(getTimeGroupKey(c.updateTime || c.updateMs, nowMs)).push(c);
    }
    const groups = TIME_GROUP_KEYS.map((g) => ({
      key: g.key,
      label: t(g.i18nKey),
      items: buckets.get(g.key) || [],
    })).filter((g) => g.items.length > 0);
    const archiveLabel = state.showArchived ? t('action.unarchive') : t('action.archive');
    const deleteLabel = t('action.delete');

    listEl.innerHTML = groups
      .map((group) => {
        const selCount = group.items.filter((i) => state.selectedIds.has(i.id)).length;
        const allChecked = selCount === group.items.length;
        const indeterminate = selCount > 0 && !allChecked;

        const rows = group.items
          .map((conv) => {
            const checked = state.selectedIds.has(conv.id);
            const relTime = formatRelativeShort(conv.updateTime || conv.updateMs, nowMs);
            const fullTime = formatFullDateTime(conv.updateTime || conv.updateMs);
            const showProj = state.activeTab === ALL_TAB_ID && conv.projectKey !== NO_PROJECT_ID;
            const tooltip = fullTime ? `${conv.title}\n${t('tooltip.updatedAt', { time: fullTime })}` : conv.title;
            return `
              <div class="conv-row${checked ? ' selected' : ''}" data-conv-id="${esc(conv.id)}" title="${esc(tooltip)}">
                <input type="checkbox" class="checkbox row-checkbox" data-conv-id="${esc(conv.id)}" ${checked ? 'checked' : ''}>
                <div class="conv-main">
                  <span class="conv-title">${esc(conv.title)}</span>
                  ${showProj ? `<span class="conv-badge">${esc(conv.projectName)}</span>` : ''}
                  <span class="conv-time" title="${esc(fullTime)}">${esc(relTime)}</span>
                </div>
                <div class="row-actions">
                  <button type="button" class="row-action-btn archive" data-action="archive" data-conv-id="${esc(conv.id)}" title="${esc(archiveLabel)}">
                    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
                      <rect x="2" y="2.5" width="12" height="3" rx="0.8"/>
                      <path d="M3 5.5v7a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-7M6.5 8.5h3"/>
                    </svg>
                  </button>
                  <button type="button" class="row-action-btn delete" data-action="delete" data-conv-id="${esc(conv.id)}" title="${esc(deleteLabel)}">
                    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
                      <path d="M2.5 4.5h11M6 4.5V3a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1.5M4.5 4.5l.6 8.5a1 1 0 0 0 1 .9h3.8a1 1 0 0 0 1-.9l.6-8.5"/>
                    </svg>
                  </button>
                </div>
              </div>`;
          })
          .join('');

        return `
          <section class="group-section">
            <div class="group-header">
              <input type="checkbox" class="checkbox group-checkbox" data-group-key="${esc(group.key)}" ${allChecked ? 'checked' : ''} data-indeterminate="${indeterminate ? '1' : '0'}">
              <span>${esc(group.label)} <span class="group-count">(${group.items.length})</span></span>
            </div>
            <div class="conv-list">${rows}</div>
          </section>`;
      })
      .join('');

    for (const el of listEl.querySelectorAll('.group-checkbox[data-indeterminate="1"]')) {
      el.indeterminate = true;
    }
  }

  function requestLoad() {
    state.loading = true;
    state.lastError = '';
    $('refresh-btn').classList.add('spinning');
    if (state.conversations.length === 0) {
      $('group-list').classList.add('hidden');
      $('status-state').classList.remove('hidden');
      $('status-state').textContent = t('state.loading');
    }
    vscode.postMessage({ type: 'load' });
  }

  function renderDeleteModalContent() {
    const ids = state.pendingDeleteIds;
    const map = new Map(state.conversations.map((c) => [c.id, c]));
    const preview = ids.slice(0, 5).map((id) => map.get(id)?.title || id.slice(0, 8));
    $('modal-desc').textContent = t('modal.deleteDesc', { count: ids.length });
    const noticeEl = $('modal-local-notice');
    if (noticeEl) {
      if (state.dataSource === 'local') {
        noticeEl.textContent = t('modal.localDeleteNotice');
        noticeEl.classList.remove('hidden');
      } else {
        noticeEl.textContent = '';
        noticeEl.classList.add('hidden');
      }
    }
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

  window.addEventListener('message', (event) => {
    const msg = event.data || {};
    if (msg.type === 'setLocale' && msg.locale) {
      state.locale = msg.locale;
      applyStaticLocale();
      render();
    } else if (msg.type === 'conversations') {
      state.loading = false;
      state.lastError = '';
      $('refresh-btn').classList.remove('spinning');
      state.conversations = Array.isArray(msg.conversations) ? msg.conversations : [];
      state.dataSource = msg.source === 'local' ? 'local' : 'bridge';
      render();
    } else if (msg.type === 'error') {
      state.loading = false;
      state.busy = false;
      state.lastError = msg.error || t('state.operationFailed');
      $('refresh-btn').classList.remove('spinning');
      if (state.conversations.length === 0) {
        render();
      } else {
        showToast(state.lastError);
        renderBatchBar(getVisible());
      }
    } else if (msg.type === 'archiveResult') {
      state.busy = false;
      const okSet = new Set(msg.succeeded || []);
      for (const c of state.conversations) {
        if (okSet.has(c.id)) c.archived = Boolean(msg.archived);
      }
      for (const id of okSet) state.selectedIds.delete(id);
      const label = msg.archived ? t('action.archive') : t('action.unarchive');
      showToast(
        msg.failed?.length
          ? t('toast.archivedPartial', { label, ok: okSet.size, failed: msg.failed.length })
          : t('toast.archived', { label, ok: okSet.size }),
      );
      render();
    } else if (msg.type === 'deleteResult') {
      state.busy = false;
      const okSet = new Set(msg.succeeded || []);
      state.conversations = state.conversations.filter((c) => !okSet.has(c.id));
      for (const id of okSet) state.selectedIds.delete(id);
      showToast(
        msg.failed?.length
          ? t('toast.deletedPartial', { ok: okSet.size, failed: msg.failed.length })
          : t('toast.deleted', { ok: okSet.size }),
      );
      render();
    } else if (msg.type === 'toast') {
      showToast(msg.message || '');
    } else if (msg.type === 'triggerRefresh') {
      requestLoad();
    }
  });

  $('project-tabs').addEventListener('click', (e) => {
    const btn = e.target.closest('.tab-btn');
    if (!btn || btn.dataset.tabId === state.activeTab) return;
    state.activeTab = btn.dataset.tabId;
    state.selectedIds.clear();
    state.lastCheckedId = null;
    render();
  });

  $('search-input').addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    render();
  });

  $('archived-toggle').addEventListener('click', () => {
    state.showArchived = !state.showArchived;
    $('archived-toggle').setAttribute('aria-pressed', state.showArchived ? 'true' : 'false');
    state.selectedIds.clear();
    state.lastCheckedId = null;
    render();
  });

  $('refresh-btn').addEventListener('click', requestLoad);

  $('select-all-btn').addEventListener('click', () => {
    for (const c of getVisible()) state.selectedIds.add(c.id);
    render();
  });

  $('clear-select-btn').addEventListener('click', () => {
    state.selectedIds.clear();
    state.lastCheckedId = null;
    render();
  });

  $('batch-archive-btn').addEventListener('click', () => {
    if (state.busy || state.selectedIds.size === 0) return;
    state.busy = true;
    renderBatchBar(getVisible());
    vscode.postMessage({ type: 'archive', ids: [...state.selectedIds], archived: !state.showArchived });
  });

  $('batch-delete-btn').addEventListener('click', () => openDeleteModal([...state.selectedIds]));

  $('modal-cancel').addEventListener('click', closeDeleteModal);
  $('modal-confirm').addEventListener('click', () => {
    const ids = [...state.pendingDeleteIds];
    closeDeleteModal();
    if (state.busy || ids.length === 0) return;
    state.busy = true;
    renderBatchBar(getVisible());
    vscode.postMessage({ type: 'delete', ids });
  });
  $('confirm-modal').addEventListener('click', (e) => {
    if (e.target === $('confirm-modal')) closeDeleteModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('confirm-modal').classList.contains('hidden')) closeDeleteModal();
  });

  $('group-list').addEventListener('click', (e) => {
    const actionBtn = e.target.closest('.row-action-btn');
    if (actionBtn) {
      e.stopPropagation();
      const id = actionBtn.dataset.convId;
      if (actionBtn.dataset.action === 'archive') {
        state.busy = true;
        renderBatchBar(getVisible());
        vscode.postMessage({ type: 'archive', ids: [id], archived: !state.showArchived });
      } else if (actionBtn.dataset.action === 'delete') {
        openDeleteModal([id]);
      }
      return;
    }

    const groupCb = e.target.closest('.group-checkbox');
    if (groupCb) {
      e.stopPropagation();
      const key = groupCb.dataset.groupKey;
      const nowMs = Date.now();
      const items = getVisible().filter((c) => getTimeGroupKey(c.updateTime || c.updateMs, nowMs) === key);
      for (const item of items) {
        if (groupCb.checked) state.selectedIds.add(item.id);
        else state.selectedIds.delete(item.id);
      }
      render();
      return;
    }

    const rowCb = e.target.closest('.row-checkbox');
    if (rowCb) {
      e.stopPropagation();
      const id = rowCb.dataset.convId;
      const shouldCheck = rowCb.checked;
      if (e.shiftKey && state.lastCheckedId) {
        const visible = getVisible();
        const s = visible.findIndex((c) => c.id === state.lastCheckedId);
        const tIdx = visible.findIndex((c) => c.id === id);
        if (s !== -1 && tIdx !== -1) {
          const [lo, hi] = s < tIdx ? [s, tIdx] : [tIdx, s];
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
      render();
      return;
    }

    const row = e.target.closest('.conv-row');
    if (row) {
      vscode.postMessage({ type: 'openConversation', id: row.dataset.convId });
    }
  });

  applyStaticLocale();
  requestLoad();
})();
