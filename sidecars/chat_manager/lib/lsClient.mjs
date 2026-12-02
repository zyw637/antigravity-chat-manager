const SERVICE_PREFIX = '/product.v1.ConversationService';

export class ConversationServiceClient {
  constructor({ address, csrfToken, fetchImpl } = {}) {
    this.address = address ?? process.env.ANTIGRAVITY_LS_ADDRESS ?? '';
    this.csrfToken = csrfToken ?? process.env.ANTIGRAVITY_CSRF_TOKEN ?? '';
    this.fetchImpl = fetchImpl ?? globalThis.fetch;
  }

  getConnectionStatus() {
    return {
      connected: Boolean(this.address && this.csrfToken),
      hasAddress: Boolean(this.address),
      hasCsrfToken: Boolean(this.csrfToken),
      address: this.address || null,
    };
  }

  async call(method, body = {}) {
    const address = this.address || process.env.ANTIGRAVITY_LS_ADDRESS || '';
    const csrfToken = this.csrfToken || process.env.ANTIGRAVITY_CSRF_TOKEN || '';
    if (!address || !csrfToken) {
      throw new Error('Missing ANTIGRAVITY_LS_ADDRESS or ANTIGRAVITY_CSRF_TOKEN in sidecar environment.');
    }

    const url = `http://${address}${SERVICE_PREFIX}/${method}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    let res;
    try {
      res = await this.fetchImpl(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Connect-Protocol-Version': '1',
          'x-antigravity-csrf-token': csrfToken,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (err) {
      if (err?.name === 'AbortError') {
        throw new Error(`${method} timed out after 15000ms (${address})`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }

    const text = await res.text();
    let json = {};
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        if (!res.ok) {
          throw new Error(`${method} failed (${res.status}): ${text.slice(0, 200)}`);
        }
      }
    }

    if (!res.ok) {
      const msg = json?.message || json?.error || text.slice(0, 200) || `HTTP ${res.status}`;
      throw new Error(`${method} failed (${res.status}): ${msg}`);
    }
    return json;
  }

  listConversations({ pageSize = 100, pageToken, includeArchived = false, projectId } = {}) {
    const payload = { pageSize, includeArchived };
    if (pageToken) payload.pageToken = pageToken;
    if (projectId) payload.projectId = projectId;
    return this.call('ListConversations', payload);
  }

  updateConversation(conversationId, annotations) {
    return this.call('UpdateConversation', { conversationId, annotations });
  }

  deleteConversation(conversationId) {
    return this.call('DeleteConversation', { conversationId });
  }
}
