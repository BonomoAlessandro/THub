// MCP-Aufrufe an `/mcp` der lokalen Schnittstelle (Ticket 42), so wie Claude Code 2.1.333 sie schickt: echte
// HTTP-Anfragen mit Token, Tab in `X-THub-Tab` und den Kopfzeilen aus dem Mitschnitt in spikes/claude-mcp/samples/.

import type { ApiClient, ApiResponse } from './apiClient';

/** Ergebnis eines Werkzeugs: der Text für das Modell und ob es ein Fehler ist. */
export interface ToolCallResult {
  text: string;
  isError: boolean;
}

export class McpClient {
  private nextId = 1;

  constructor(
    private readonly api: ApiClient,
    /** Tab in `X-THub-Tab`; ohne Angabe fehlt die Kopfzeile. */
    private readonly tabId?: string,
  ) {}

  /** Schickt eine Nachricht unverändert (ein Text geht roh hinaus). */
  post(message: unknown): Promise<ApiResponse> {
    const headers: Record<string, string> = {
      Accept: 'application/json, text/event-stream',
      'MCP-Protocol-Version': '2025-11-25',
      'User-Agent': 'claude-code/2.1.333 (cli)',
    };
    if (this.tabId !== undefined) headers['X-THub-Tab'] = this.tabId;
    return this.api.post('/mcp', message, headers);
  }

  /** Eine Anfrage mit Kennung; liefert die HTTP-Antwort und das JSON-RPC-Objekt. */
  async request(method: string, params?: unknown): Promise<{ res: ApiResponse; body: any }> {
    const message: Record<string, unknown> = { jsonrpc: '2.0', id: this.nextId++, method };
    if (params !== undefined) message.params = params;
    const res = await this.post(message);
    return { res, body: res.body ? JSON.parse(res.body) : undefined };
  }

  /** `tools/call` wie von Claude, mit `_meta`; liefert Text und `isError` des Ergebnisses. */
  async callTool(name: string, args: Record<string, unknown> = {}): Promise<ToolCallResult> {
    const { res, body } = await this.request('tools/call', {
      name,
      arguments: args,
      _meta: { 'claudecode/toolUseId': 'toolu_test', progressToken: this.nextId },
    });
    if (res.status !== 200 || !body?.result) throw new Error(`tools/call ${name}: ${res.status} ${res.body}`);
    const { content, isError } = body.result as { content: { type: string; text: string }[]; isError?: boolean };
    return { text: content.map((c) => c.text).join('\n'), isError: isError === true };
  }
}
