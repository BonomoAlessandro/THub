import { describe, expect, it } from 'vitest';
import { startWorkspaceWithApi } from '../support/harness';

// MCP-Endpunkt der lokalen Schnittstelle (Ticket 42): das Protokoll, wie Claude Code 2.1.333 es benutzt (Mitschnitt in
// spikes/claude-mcp/samples/). Echte HTTP-Anfragen an /mcp mit Token und Tab.

const TOOLS = ['aufgabe_aendern', 'aufgabe_erfassen', 'aufgabe_erledigen', 'aufgaben_auflisten', 'listen_auflisten'];

describe('MCP-Endpunkt /mcp (Ticket 42): Protokoll', () => {
  it('initialize: angefragte Protokollversion, Werkzeuge ohne Listenänderungen, Name und Anleitung für das Modell', async () => {
    const h = await startWorkspaceWithApi();
    const mcp = h.mcp(h.activeTab()!.id);

    const { res, body } = await mcp.request('initialize', {
      protocolVersion: '2025-11-25',
      capabilities: { roots: { listChanged: true }, elicitation: { form: {}, url: {} } },
      clientInfo: { name: 'claude-code', title: 'Claude Code', version: '2.1.333' },
    });

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/json; charset=utf-8');
    expect(res.headers['mcp-session-id']).toBeUndefined();
    expect(body).toMatchObject({
      jsonrpc: '2.0',
      id: 1,
      result: {
        protocolVersion: '2025-11-25',
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'thub', version: expect.any(String) },
        instructions: expect.any(String),
      },
    });
  });

  it.each([
    ['2025-06-18', '2025-06-18'],
    ['2025-03-26', '2025-03-26'],
    ['2026-07-28', '2025-11-25'],
    [undefined, '2025-11-25'],
  ])('initialize mit Protokollversion %s antwortet mit %s', async (asked, answered) => {
    const h = await startWorkspaceWithApi();

    const { body } = await h.mcp().request('initialize', asked === undefined ? {} : { protocolVersion: asked });

    expect(body.result.protocolVersion).toBe(answered);
  });

  it('die Anleitung nennt die fünf Werkzeuge und bleibt unter 4096 Zeichen, sonst schnitte Claude sie ab', async () => {
    const h = await startWorkspaceWithApi();

    const { instructions } = (await h.mcp().request('initialize', { protocolVersion: '2025-11-25' })).body.result;

    for (const tool of TOOLS) expect(instructions).toContain(tool);
    expect(instructions.length).toBeLessThan(4096);
    expect(instructions).toMatch(/Löschen kannst du nicht/);
  });

  it('die Anleitung sagt: mehrere Zeitpunkte sind eine Aufgabe mit mehreren Terminen; dazu die ganze Liste (Ticket 51)', async () => {
    const h = await startWorkspaceWithApi();

    const { instructions } = (await h.mcp().request('initialize', { protocolVersion: '2025-11-25' })).body.result;

    expect(instructions).toContain('sind eine Aufgabe mit mehreren termine, nie mehrere Aufgaben');
    expect(instructions).toContain('termine ersetzt die ganze Liste');
  });

  it('tools/list: `termine` als Liste in aufgabe_erfassen und aufgabe_aendern, das alte `termin` nicht mehr (Ticket 51)', async () => {
    const h = await startWorkspaceWithApi();

    const { body } = await h.mcp().request('tools/list', {});

    const tools = body.result.tools as { name: string; inputSchema: { properties: Record<string, { type: unknown }> } }[];
    for (const name of ['aufgabe_erfassen', 'aufgabe_aendern']) {
      const { properties } = tools.find((t) => t.name === name)!.inputSchema;
      expect(properties.termine.type).toEqual(name === 'aufgabe_erfassen' ? 'array' : ['array', 'null']);
      expect(properties).not.toHaveProperty('termin');
    }
  });

  it('tools/list: genau die fünf Werkzeuge mit Schema, keines zum Löschen', async () => {
    const h = await startWorkspaceWithApi();

    const { body } = await h.mcp().request('tools/list', {});

    const tools = body.result.tools as { name: string; description: string; inputSchema: { type: string } }[];
    expect(tools.map((t) => t.name).sort()).toEqual(TOOLS);
    for (const tool of tools) {
      expect(tool.name).toMatch(/^[a-z_]+$/);
      expect(tool.description).not.toBe('');
      expect(tool.inputSchema.type).toBe('object');
    }
    expect(tools.some((t) => /l(oe|ö)sch|delete|entfern/i.test(t.name))).toBe(false);
  });

  it('ping antwortet leer', async () => {
    const h = await startWorkspaceWithApi();

    const { res, body } = await h.mcp().request('ping');

    expect(res.status).toBe(200);
    expect(body).toEqual({ jsonrpc: '2.0', id: 1, result: {} });
  });

  it.each(['notifications/initialized', 'notifications/cancelled', 'notifications/gibt-es-nicht'])(
    'Benachrichtigung %s: 202 ohne Inhalt',
    async (method) => {
      const h = await startWorkspaceWithApi();

      const res = await h.mcp().post({ jsonrpc: '2.0', method, params: { requestId: 3, reason: 'x' } });

      expect(res.status).toBe(202);
      expect(res.body).toBe('');
      expect(res.headers['content-length']).toBe('0');
    },
  );

  it.each(['server/discover', 'resources/list', 'gibt/es/nicht'])(
    'eine unbekannte Methode (%s) ergibt den JSON-RPC-Fehler -32601',
    async (method) => {
      const h = await startWorkspaceWithApi();

      const { res, body } = await h.mcp().request(method, {});

      expect(res.status).toBe(200);
      expect(body).toEqual({ jsonrpc: '2.0', id: 1, error: { code: -32601, message: expect.any(String) } });
    },
  );

  it('ohne oder mit falschem Token: 403 ohne Inhalt, und es entsteht keine Aufgabe', async () => {
    const h = await startWorkspaceWithApi();
    const call = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'aufgabe_erfassen', arguments: { titel: 'X' } } };

    for (const token of [null, 'falsch']) {
      const res = await h.api.withToken(token).post('/mcp', call);
      expect(res.status).toBe(403);
      expect(res.body).toBe('');
    }
    expect(h.storedTasks()).toBeNull();
  });

  it('GET: 405, auch mit dem Accept von Claude für einen Ereignisstrom', async () => {
    const h = await startWorkspaceWithApi();

    const res = await h.api.get('/mcp');

    expect(res.status).toBe(405);
    expect(res.body).toBe('');
  });

  it('kein gültiges JSON: der JSON-RPC-Fehler -32700', async () => {
    const h = await startWorkspaceWithApi();

    const res = await h.mcp().post('{ "jsonrpc": "2.0", ');

    expect(res.status).toBe(400);
    expect(JSON.parse(res.body)).toEqual({ jsonrpc: '2.0', id: null, error: { code: -32700, message: expect.any(String) } });
  });

  it('tools/call mit unbekanntem Werkzeug: ein Ergebnis mit isError und einem deutschen Satz', async () => {
    const h = await startWorkspaceWithApi();

    const result = await h.mcp().callTool('aufgabe_loeschen', { id: 't1' });

    expect(result.isError).toBe(true);
    expect(result.text).toMatch(/^Jetzt: /);
    expect(result.text).toContain('Das Werkzeug „aufgabe_loeschen“ gibt es nicht.');
  });

  it('kommt auch ohne Tab-Kopfzeile und von einem unbekannten Tab an', async () => {
    const h = await startWorkspaceWithApi();

    expect((await h.mcp().callTool('aufgabe_erfassen', { titel: 'Ohne Tab' })).isError).toBe(false);
    expect((await h.mcp('gibt-es-nicht').callTool('aufgabe_erfassen', { titel: 'Fremder Tab' })).isError).toBe(false);
    expect(h.storedTasks().tasks.map((t) => t.title)).toEqual(['Ohne Tab', 'Fremder Tab']);
  });
});
