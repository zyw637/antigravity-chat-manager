const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const vscode = require('vscode');
const { LocalConversationStore } = require('./localStore');
const i18n = require('./media/i18n');

function resolveBridgeFile() {
  if (process.env.CHAT_MANAGER_BRIDGE_FILE) {
    return process.env.CHAT_MANAGER_BRIDGE_FILE;
  }
  const geminiDir = path.join(os.homedir(), '.gemini');
  const candidates = [
    path.join(geminiDir, 'antigravity', 'sidecar_data', 'chat-manager', 'chat_manager', 'data', 'bridge.json'),
    path.join(geminiDir, 'antigravity-ide', 'sidecar_data', 'chat-manager', 'chat_manager', 'data', 'bridge.json'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return candidates[0];
}

const PREFERRED_OPEN_COMMANDS = [
  'antigravity.openConversation',
  'antigravity.loadConversation',
  'antigravity.selectConversation',
  'antigravity.focusConversation',
  'antigravity.switchConversation',
  'antigravity.chat.openConversation',
  'antigravity.prioritized.chat.openConversation',
];

function getConfiguredLanguage() {
  return vscode.workspace.getConfiguration('antigravityChatManager').get('language', 'auto');
}

function getCurrentLocale() {
  return i18n.resolveLocale(getConfiguredLanguage(), vscode.env.language);
}

function createBridgeUnavailableError(message) {
  const err = new Error(message);
  err.bridgeUnavailable = true;
  return err;
}

function readBridgeInfo() {
  const bridgeFile = resolveBridgeFile();
  if (!fs.existsSync(bridgeFile)) {
    throw createBridgeUnavailableError('bridge.json not found');
  }
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(bridgeFile, 'utf-8'));
  } catch (err) {
    throw createBridgeUnavailableError(`Failed to parse bridge.json: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (!raw?.port || !raw?.token) {
    throw createBridgeUnavailableError('bridge.json missing port or token');
  }
  return raw;
}

function bridgeRequest(method, apiPath, body) {
  return new Promise((resolve, reject) => {
    let info;
    try {
      info = readBridgeInfo();
    } catch (err) {
      return reject(err);
    }

    const payload = body !== undefined ? JSON.stringify(body) : null;
    const headers = {
      Authorization: `Bearer ${info.token}`,
    };
    if (payload !== null) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payload);
    }

    const req = http.request(
      {
        hostname: info.host || '127.0.0.1',
        port: info.port,
        path: apiPath,
        method,
        headers,
        timeout: 3000,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf-8');
          let json = {};
          try {
            json = text ? JSON.parse(text) : {};
          } catch {
            return reject(createBridgeUnavailableError(`Invalid response (${res.statusCode}): ${text.slice(0, 160)}`));
          }
          if (res.statusCode === 401 || res.statusCode >= 500) {
            return reject(createBridgeUnavailableError(json.error || `HTTP ${res.statusCode}`));
          }
          if (res.statusCode >= 400 || json.ok === false) {
            return reject(new Error(json.error || `HTTP ${res.statusCode}`));
          }
          resolve(json);
        });
      },
    );

    req.on('timeout', () => {
      req.destroy(createBridgeUnavailableError('Sidecar bridge request timed out'));
    });
    req.on('error', (err) => {
      reject(createBridgeUnavailableError(`Unable to connect to Sidecar bridge (${err.message})`));
    });
    if (payload !== null) req.write(payload);
    req.end();
  });
}

async function requestWithFallback(bridgeFn, localFn, outputChannel, actionName) {
  try {
    return await bridgeFn();
  } catch (err) {
    if (!err?.bridgeUnavailable) {
      throw err;
    }
    if (outputChannel) {
      outputChannel.appendLine(
        `[Chat Manager] ${actionName}: Sidecar bridge unavailable (${err.message}), using direct local store.`,
      );
    }
    return await localFn();
  }
}

async function discoverOpenCommands(outputChannel) {
  const all = await vscode.commands.getCommands(true);
  const convCandidates = all.filter((cmd) =>
    /^(antigravity|gemini|agy|agent).*(conv|session|trajectory|thread|history)/i.test(cmd),
  );
  if (outputChannel) {
    outputChannel.appendLine(`[Chat Manager] Discovered ${convCandidates.length} conversation commands:`);
    for (const c of convCandidates) outputChannel.appendLine(`  - ${c}`);
  }
  return { all: new Set(all), convCandidates };
}

async function openConversationInIde(convId, outputChannel) {
  const { all, convCandidates } = await discoverOpenCommands(outputChannel);

  const candidates = [];
  for (const preferred of PREFERRED_OPEN_COMMANDS) {
    if (all.has(preferred)) candidates.push(preferred);
  }
  for (const cmd of convCandidates) {
    if (/(open|load|select|focus|switch|show|resume)/i.test(cmd) && !/new/i.test(cmd) && !candidates.includes(cmd)) {
      candidates.push(cmd);
    }
  }

  for (const cmd of candidates) {
    try {
      await vscode.commands.executeCommand(cmd, convId);
      outputChannel.appendLine(`[Chat Manager] Executed ${cmd}(${convId})`);
      return { opened: true, command: cmd };
    } catch (err) {
      outputChannel.appendLine(`[Chat Manager] ${cmd} failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  await vscode.env.clipboard.writeText(convId);
  return { opened: false, candidates };
}

function getNonce() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  for (let i = 0; i < 24; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function buildWebviewHtml(webview, extensionUri, locale) {
  const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'media', 'styles.css'));
  const i18nUri = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'media', 'i18n.js'));
  const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'media', 'webview.js'));
  const nonce = getNonce();
  const tr = (key, params) => i18n.escapeHtml(i18n.t(locale, key, params));

  return `<!DOCTYPE html>
<html lang="${i18n.escapeHtml(locale)}" data-locale="${i18n.escapeHtml(locale)}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource}; script-src 'nonce-${nonce}';">
  <title>Chat Manager</title>
  <link rel="stylesheet" href="${styleUri}">
</head>
<body>
  <div class="shell">
    <header class="top-header">
      <nav id="project-tabs" class="tabs" role="tablist" aria-label="Projects"></nav>
      <div class="toolbar">
        <label class="search-box">
          <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true">
            <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" stroke-width="1.5"/>
            <path d="M10.5 10.5L14 14" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
          </svg>
          <input id="search-input" type="search" placeholder="${tr('search.placeholder')}" autocomplete="off">
        </label>
        <button id="archived-toggle" type="button" class="chip-btn" aria-pressed="false" title="${tr('filter.archivedTitle')}">${tr('filter.archived')}</button>
        <button id="refresh-btn" type="button" class="icon-btn" title="${tr('action.refresh')}" aria-label="${tr('action.refresh')}">
          <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M13.5 8a5.5 5.5 0 1 1-1.35-3.62M13.5 2.5v2.75h-2.75" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </button>
      </div>
      <div id="batch-bar" class="batch-bar hidden">
        <div class="batch-left">
          <span id="batch-count" class="batch-count">${tr('batch.selected', { count: 0 })}</span>
          <button id="select-all-btn" type="button" class="link-btn">${tr('action.selectAll')}</button>
          <button id="clear-select-btn" type="button" class="link-btn">${tr('action.clear')}</button>
        </div>
        <div class="batch-actions">
          <button id="batch-archive-btn" type="button" class="btn secondary batch-icon-btn" title="${tr('action.archive')}" aria-label="${tr('action.archive')}">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect x="2" y="2.5" width="12" height="3" rx="0.8"/>
              <path d="M3 5.5v7a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-7M6.5 8.5h3"/>
            </svg>
          </button>
          <button id="batch-delete-btn" type="button" class="btn danger batch-icon-btn" title="${tr('action.delete')}" aria-label="${tr('action.delete')}">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M2.5 4.5h11M6 4.5V3a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1.5M4.5 4.5l.6 8.5a1 1 0 0 0 1 .9h3.8a1 1 0 0 0 1-.9l.6-8.5"/>
            </svg>
          </button>
        </div>
      </div>
    </header>
    <main class="content">
      <div id="status-state" class="state-box">${tr('state.loading')}</div>
      <div id="group-list" class="group-list hidden"></div>
    </main>
  </div>

  <div id="confirm-modal" class="modal-backdrop hidden" role="dialog" aria-modal="true" aria-labelledby="modal-title">
    <div class="modal-card">
      <h2 id="modal-title" class="modal-title">${tr('modal.deleteTitle')}</h2>
      <p id="modal-desc" class="modal-desc"></p>
      <p id="modal-local-notice" class="modal-notice hidden"></p>
      <ul id="modal-preview" class="modal-preview"></ul>
      <div class="modal-footer">
        <button id="modal-cancel" type="button" class="btn secondary">${tr('modal.cancel')}</button>
        <button id="modal-confirm" type="button" class="btn danger">${tr('modal.confirmDelete')}</button>
      </div>
    </div>
  </div>

  <div id="toast" class="toast hidden" role="status" aria-live="polite"></div>
  <script nonce="${nonce}" src="${i18nUri}"></script>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
}

function attachWebviewHandlers(webview, outputChannel, localStore) {
  webview.onDidReceiveMessage(async (msg) => {
    if (!msg || typeof msg.type !== 'string') return;

    try {
      if (msg.type === 'load') {
        const res = await requestWithFallback(
          () => bridgeRequest('GET', '/api/conversations?includeArchived=1'),
          () => localStore.listConversations({ includeArchived: true }),
          outputChannel,
          'load',
        );
        localStore.pruneOrphanedSummaries().catch(() => {});
        webview.postMessage({
          type: 'conversations',
          conversations: res.conversations || [],
          source: res.source || 'bridge',
        });
        return;
      }

      if (msg.type === 'archive') {
        const ids = msg.ids || [];
        const archived = msg.archived !== false;
        const res = await requestWithFallback(
          () => bridgeRequest('POST', '/api/conversations/archive', { ids, archived }),
          () => localStore.batchArchive(ids, archived),
          outputChannel,
          'archive',
        );
        webview.postMessage({ type: 'archiveResult', ...res });
        return;
      }

      if (msg.type === 'delete') {
        const ids = msg.ids || [];
        const res = await requestWithFallback(
          () => bridgeRequest('POST', '/api/conversations/delete', { ids }),
          () => localStore.batchDelete(ids),
          outputChannel,
          'delete',
        );
        if (Array.isArray(res?.succeeded) && res.succeeded.length > 0) {
          localStore.deleteSummaryRows(res.succeeded).catch(() => {});
        }
        webview.postMessage({ type: 'deleteResult', ...res });
        return;
      }
    } catch (err) {
      webview.postMessage({ type: 'error', error: err instanceof Error ? err.message : String(err) });
      return;
    }

    if (msg.type === 'openConversation' && msg.id) {
      const locale = getCurrentLocale();
      const res = await openConversationInIde(msg.id, outputChannel);
      if (res.opened) {
        webview.postMessage({ type: 'toast', message: i18n.t(locale, 'toast.opening') });
      } else {
        webview.postMessage({
          type: 'toast',
          message: i18n.t(locale, 'toast.copiedId'),
        });
        const viewBtn = i18n.t(locale, 'dialog.viewCommands');
        const choice = await vscode.window.showInformationMessage(i18n.t(locale, 'dialog.copiedId'), viewBtn);
        if (choice === viewBtn) {
          outputChannel.show(true);
        }
      }
    }
  });
}

function activate(context) {
  const outputChannel = vscode.window.createOutputChannel('Chat Manager');
  const localStore = new LocalConversationStore();
  const activeWebviews = new Set();

  const broadcastLocale = () => {
    const locale = getCurrentLocale();
    for (const wv of activeWebviews) {
      wv.postMessage({ type: 'setLocale', locale });
    }
  };

  const mountWebview = (webview, onDispose) => {
    webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, 'media')],
    };
    webview.html = buildWebviewHtml(webview, context.extensionUri, getCurrentLocale());
    attachWebviewHandlers(webview, outputChannel, localStore);
    activeWebviews.add(webview);
    onDispose(() => activeWebviews.delete(webview));
  };

  const sidebarProvider = {
    resolveWebviewView(webviewView) {
      mountWebview(webviewView.webview, webviewView.onDidDispose.bind(webviewView));
    },
  };

  context.subscriptions.push(
    outputChannel,
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('antigravityChatManager.language')) {
        broadcastLocale();
      }
    }),
    vscode.window.registerWebviewViewProvider('antigravityChatManager.sidebarView', sidebarProvider, {
      webviewOptions: { retainContextWhenHidden: false },
    }),
    vscode.commands.registerCommand('antigravityChatManager.openPanel', () => {
      const panel = vscode.window.createWebviewPanel(
        'antigravityChatManager.panel',
        'Chat Manager',
        vscode.ViewColumn.Active,
        {
          enableScripts: true,
          localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, 'media')],
        },
      );
      mountWebview(panel.webview, panel.onDidDispose.bind(panel));
    }),
    vscode.commands.registerCommand('antigravityChatManager.refresh', () => {
      for (const wv of activeWebviews) {
        wv.postMessage({ type: 'triggerRefresh' });
      }
    }),
    vscode.commands.registerCommand('antigravityChatManager.switchLanguage', async () => {
      const currentConfig = getConfiguredLanguage();
      const activeConfig = currentConfig === 'auto' ? 'auto' : i18n.resolveLocale(currentConfig, vscode.env.language);
      const currentLocale = getCurrentLocale();
      const autoResolved = i18n.resolveLocale('auto', vscode.env.language);

      const items = [
        {
          label: `${activeConfig === 'auto' ? '$(check) ' : ''}${i18n.t(currentLocale, 'language.autoLabel')}`,
          detail: i18n.t(currentLocale, 'language.autoDetail', {
            resolved: i18n.LOCALE_LABELS[autoResolved] || autoResolved,
          }),
          value: 'auto',
        },
        ...i18n.SUPPORTED_LOCALES.map((code) => ({
          label: `${activeConfig === code ? '$(check) ' : ''}${i18n.LOCALE_LABELS[code]}`,
          value: code,
        })),
      ];

      const picked = await vscode.window.showQuickPick(items, {
        placeHolder: i18n.t(currentLocale, 'language.pickPlaceholder'),
      });
      if (!picked) return;

      await vscode.workspace
        .getConfiguration('antigravityChatManager')
        .update('language', picked.value, vscode.ConfigurationTarget.Global);
      broadcastLocale();
    }),
  );
}

function deactivate() {}

module.exports = { activate, deactivate };
