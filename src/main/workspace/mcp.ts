// MCP-Endpunkt der lokalen Schnittstelle (Ticket 42): das Protokoll von `POST /mcp` als reine Funktion. Streamable HTTP,
// zustandslos, Antworten als JSON, kein SSE, keine Session-Kennung (`Mcp-Session-Id`), keine Bündel. Was Claude Code
// 2.1.333 dabei schickt, steht in docs/spikes/claude-hooks.md, Abschnitt „MCP-Werkzeuge (Ticket 41)“, und in
// spikes/claude-mcp/samples/. Lädt nie Electron.

/** Protokollversionen, die der Endpunkt kennt; die erste nennt er, wenn Claude eine andere anfragt. */
export const MCP_PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'] as const;

/** JSON-RPC-Fehlercodes. */
const PARSE_ERROR = -32700;
const INVALID_REQUEST = -32600;
const METHOD_NOT_FOUND = -32601;
const INVALID_PARAMS = -32602;

/** Ein Werkzeug, wie `tools/list` es nennt. */
export interface McpTool {
  name: string;
  title?: string;
  description: string;
  inputSchema: object;
}

/** Was der Server kann: Name, Anleitung für das Modell, Werkzeuge und ihr Aufruf. */
export interface McpServer {
  name: string;
  title: string;
  version: string;
  /** Anleitung für das Modell (`instructions` der Antwort auf `initialize`). */
  instructions: string;
  tools: McpTool[];
  /** Ruft ein Werkzeug auf; auch ein unbekanntes, das mit einem Fehler als Ergebnis antwortet. */
  callTool(name: string, args: unknown): { text: string; isError: boolean };
}

/** Antwort für HTTP: Status und, ausser bei 202, ein JSON-RPC-Objekt. */
export interface McpReply {
  status: number;
  json?: object;
}

/**
 * Antwort auf den Inhalt einer Anfrage an `/mcp` (`undefined`: kein gültiges JSON).
 * - Benachrichtigungen (ohne `id`, auch unbekannte wie `notifications/cancelled`): 202 ohne Inhalt.
 * - `initialize`, `ping`, `tools/list`, `tools/call`: 200 mit dem Ergebnis.
 * - Jede andere Methode, auch `server/discover` (damit fragt Claude Code zuerst an und fällt dann auf `initialize`
 *   zurück): der JSON-RPC-Fehler -32601.
 */
export function mcpReply(body: unknown, server: McpServer): McpReply {
  if (body === undefined) return { status: 400, json: rpcError(null, PARSE_ERROR, 'Parse error') };
  if (!isRecord(body) || typeof body.method !== 'string') {
    // Auch Bündel (Arrays): Der Endpunkt muss sie nicht beherrschen, Claude Code schickt keine.
    return { status: 400, json: rpcError(isRecord(body) ? requestId(body) : null, INVALID_REQUEST, 'Invalid Request') };
  }
  if (!('id' in body)) return { status: 202 };
  const id = requestId(body);
  const params = isRecord(body.params) ? body.params : {};
  switch (body.method) {
    case 'initialize': {
      const asked = params.protocolVersion;
      const protocolVersion = MCP_PROTOCOL_VERSIONS.includes(asked as (typeof MCP_PROTOCOL_VERSIONS)[number])
        ? (asked as string)
        : MCP_PROTOCOL_VERSIONS[0];
      return result(id, {
        protocolVersion,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: server.name, title: server.title, version: server.version },
        instructions: server.instructions,
      });
    }
    case 'ping':
      return result(id, {});
    case 'tools/list':
      return result(id, { tools: server.tools });
    case 'tools/call': {
      if (typeof params.name !== 'string') return { status: 200, json: rpcError(id, INVALID_PARAMS, 'Missing tool name') };
      const { text, isError } = server.callTool(params.name, params.arguments ?? {});
      return result(id, { content: [{ type: 'text', text }], isError });
    }
    default:
      return { status: 200, json: rpcError(id, METHOD_NOT_FOUND, `Method not found: ${body.method}`) };
  }
}

function result(id: string | number | null, value: object): McpReply {
  return { status: 200, json: { jsonrpc: '2.0', id, result: value } };
}

function rpcError(id: string | number | null, code: number, message: string): object {
  return { jsonrpc: '2.0', id, error: { code, message } };
}

/** Die Kennung einer Anfrage, wie JSON-RPC sie zurückgibt: Text oder Zahl, sonst `null`. */
function requestId(body: Record<string, unknown>): string | number | null {
  return typeof body.id === 'string' || typeof body.id === 'number' ? body.id : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
