import { describe, expect, it } from 'vitest';
import { startWorkspaceWithApi, type TestWorkspace, type TestWorkspaceOptions } from '../support/harness';
import type { McpClient, ToolCallResult } from '../support/mcpClient';

// Projekt-Listen und ähnliche Listennamen (Ticket 43, Spezifikation „Aufgaben“, „Listen-Zuordnung“) über echte
// MCP-Aufrufe an /mcp, mit dem Tab in `X-THub-Tab`. Ob ein Ordner ein Git-Repository ist, sagt das nachgemachte System:
// `.git` als Ordner (`directories`) oder bei Worktrees als Datei (`files`).

/** Dienstag, 1. Dezember 2026, 10:15 Uhr (lokale Zeit). */
const NOW = new Date(2026, 11, 1, 10, 15).getTime();
const JETZT = 'Jetzt: Di 01.12.2026 10:15';

const HOME = 'C:\\Users\\anna';
const WEB = `${HOME}\\code\\web`;
const API = `${HOME}\\code\\api`;

/** Ordner `.git` in diesem Ordner: ein Git-Repository. */
const repo = (dir: string) => `${dir}\\.git`;

/** Ordner-Meldung, wie PowerShell und cmd sie schicken. */
const osc99 = (dir: string) => `\x1b]9;9;${dir}\x07`;

async function setup(options: TestWorkspaceOptions = {}): Promise<TestWorkspace> {
  return startWorkspaceWithApi({ now: NOW, homeDir: HOME, ...options });
}

/** Ein neuer Tab in diesem Ordner; MCP-Aufrufe mit seiner Kennung. */
function tabIn(h: TestWorkspace, cwd: string): McpClient {
  const id = h.workspace.createTab({ cwd });
  expect(h.workspace.tabFolder(id)).toBe(cwd);
  return h.mcp(id);
}

/** Text eines Ergebnisses, das kein Fehler sein darf. */
function ok(result: ToolCallResult): string {
  expect(result.isError, result.text).toBe(false);
  return result.text;
}

/** Die Liste, in der die zuletzt erfasste Aufgabe steht, wie die Antwort sie nennt. */
async function capture(mcp: McpClient, args: Record<string, unknown> = {}): Promise<string> {
  const text = ok(await mcp.callTool('aufgabe_erfassen', { titel: 'Etwas', ...args }));
  return /^Liste: (.*)$/m.exec(text)![1];
}

function lines(...rows: string[]): string {
  return rows.join('\n');
}

describe('Projekt-Listen (Ticket 43): Aufgaben ohne genannte Liste', () => {
  it('Tab im Repository und in einem Unterordner davon: dieselbe Liste mit dem Namen des Repositorys', async () => {
    const h = await setup({ directories: [WEB, `${WEB}\\src\\app`, repo(WEB)] });

    expect(await capture(tabIn(h, WEB))).toBe('web (neue Liste)');
    expect(await capture(tabIn(h, `${WEB}\\src\\app`))).toBe('web');

    expect(h.storedTasks().lists).toEqual([{ id: 'l1', name: 'web', folder: WEB, color: 'blue', createdAt: NOW }]);
    expect(h.storedTasks().tasks.map((t) => t.listId)).toEqual(['l1', 'l1']);
  });

  it('Tab ohne Repository: Liste mit dem Namen des Ordners', async () => {
    const h = await setup({ directories: ['D:\\Kunden\\Acme Portal', `${HOME}\\Notizen`] });

    expect(await capture(tabIn(h, 'D:\\Kunden\\Acme Portal'))).toBe('Acme Portal (neue Liste)');
    expect(await capture(tabIn(h, `${HOME}\\Notizen`))).toBe('Notizen (neue Liste)');

    expect(h.storedTasks().lists).toEqual([
      { id: 'l1', name: 'Acme Portal', folder: 'D:\\Kunden\\Acme Portal', color: 'blue', createdAt: NOW },
      { id: 'l2', name: 'Notizen', folder: `${HOME}\\Notizen`, color: 'green', createdAt: NOW },
    ]);
  });

  it('Worktree mit `.git`-Datei: eigene Liste des Worktree-Ordners', async () => {
    const worktree = `${WEB}\\.claude\\worktrees\\agent-1`;
    const h = await setup({ directories: [WEB, repo(WEB), worktree, `${worktree}\\src`], files: [repo(worktree)] });

    expect(await capture(tabIn(h, `${worktree}\\src`))).toBe('agent-1 (neue Liste)');
    expect(await capture(tabIn(h, WEB))).toBe('web (neue Liste)');

    expect(h.storedTasks().lists.map((l) => [l.name, l.folder])).toEqual([
      ['agent-1', worktree],
      ['web', WEB],
    ]);
  });

  it.each([
    ['Benutzerordner', HOME],
    ['Laufwerkswurzel', 'D:\\'],
    ['Aufgaben-Ordner', `${HOME}\\AppData\\Roaming\\THub\\aufgaben`],
  ])('%s: „Allgemein“', async (_name, dir) => {
    const h = await setup({ directories: ['D:\\', repo('D:\\')] });

    expect(await capture(tabIn(h, dir))).toBe('Allgemein (neue Liste)');
    expect(h.storedTasks().lists).toEqual([
      { id: 'l1', name: 'Allgemein', folder: h.tasksFolder, color: 'blue', createdAt: NOW },
    ]);
  });

  it('unbekannter Tab und Aufruf ohne Tab: „Allgemein“', async () => {
    const h = await setup({ directories: [WEB, repo(WEB)] });
    tabIn(h, WEB);

    expect(await capture(h.mcp('kein-solcher-tab'))).toBe('Allgemein (neue Liste)');
    expect(await capture(h.mcp())).toBe('Allgemein');
    expect(h.storedTasks().lists.map((l) => l.name)).toEqual(['Allgemein']);
  });

  it('Benutzerordner mit `.git`: ein Tab in ~\\Downloads ohne eigenes Repository erfasst nach „Allgemein“', async () => {
    const h = await setup({ directories: [repo(HOME), `${HOME}\\Downloads`, WEB, repo(WEB)] });

    expect(await capture(tabIn(h, `${HOME}\\Downloads`))).toBe('Allgemein (neue Liste)');
    expect(await capture(tabIn(h, HOME))).toBe('Allgemein');
    expect(await capture(tabIn(h, WEB))).toBe('web (neue Liste)');
    expect(h.storedTasks().lists.map((l) => l.name)).toEqual(['Allgemein', 'web']);
  });

  it('ohne Repository im Benutzerordner ist ~\\Downloads ein Projekt wie jeder andere Ordner', async () => {
    const h = await setup({ directories: [`${HOME}\\Downloads`] });

    expect(await capture(tabIn(h, `${HOME}\\Downloads`))).toBe('Downloads (neue Liste)');
  });

  it('der Ordner der Claude-Session geht dem letzten Ordner des Tabs vor, der letzte Ordner dem Startordner', async () => {
    const h = await setup({ directories: [WEB, repo(WEB), API, repo(API)] });
    const id = h.activeTab()!.id;
    h.workspace.viewReady(id, 120, 30);
    const mcp = h.mcp(id);

    expect(await capture(mcp)).toBe('Allgemein (neue Liste)');
    h.terminal.output(id, `PS ${WEB}> ${osc99(WEB)}`);
    expect(await capture(mcp)).toBe('web (neue Liste)');
    expect((await h.api.launch({ tabId: id, case: 'new', cwd: API })).status).toBe(200);
    expect(await capture(mcp)).toBe('api (neue Liste)');
  });

  it('eine freie Liste „web“ bekommt beim ersten Erfassen im Repository web den Ordner; danach gibt es nur eine Liste „web“', async () => {
    const h = await setup({ directories: [WEB, repo(WEB)] });
    expect(await capture(h.mcp(h.activeTab()!.id), { liste: 'Web' })).toBe('Web (neue Liste)');
    expect(h.storedTasks().lists).toEqual([{ id: 'l1', name: 'Web', color: 'blue', createdAt: NOW }]);

    expect(await capture(tabIn(h, WEB))).toBe('Web');
    expect(await capture(tabIn(h, `${WEB}\\`))).toBe('Web');

    expect(h.storedTasks().lists).toEqual([{ id: 'l1', name: 'Web', folder: WEB, color: 'blue', createdAt: NOW }]);
    expect(h.storedTasks().tasks.map((t) => t.listId)).toEqual(['l1', 'l1', 'l1']);
  });

  it('gleicher Ordnername in zwei Repositories: „web“ und „web (kunde-b)“', async () => {
    const a = 'D:\\kunde-a\\web';
    const b = 'D:\\kunde-b\\web';
    const h = await setup({ directories: [a, repo(a), b, repo(b)] });

    expect(await capture(tabIn(h, a))).toBe('web (neue Liste)');
    expect(await capture(tabIn(h, b))).toBe('web (kunde-b) (neue Liste)');
    expect(await capture(tabIn(h, b))).toBe('web (kunde-b)');
    expect(await capture(tabIn(h, a))).toBe('web');

    expect(h.storedTasks().lists.map((l) => [l.name, l.folder])).toEqual([
      ['web', a],
      ['web (kunde-b)', b],
    ]);
  });

  it('ist auch „<Name> (<übergeordneter Ordner>)“ vergeben, kommt eine Nummer dazu', async () => {
    const dirs = ['D:\\kunde-a\\web', 'D:\\kunde-b\\web', 'E:\\kunde-b\\web'];
    const h = await setup({ directories: dirs });

    for (const dir of dirs) await capture(tabIn(h, dir));

    expect(h.storedTasks().lists.map((l) => [l.name, l.folder])).toEqual([
      ['web', dirs[0]],
      ['web (kunde-b)', dirs[1]],
      ['web (kunde-b) 2', dirs[2]],
    ]);
  });

  it('heisst ein Projekt „Allgemein“, bekommt die Liste „Allgemein“ des Aufgaben-Ordners den übergeordneten Ordner dazu', async () => {
    const h = await setup({ directories: ['D:\\Allgemein'] });

    expect(await capture(tabIn(h, 'D:\\Allgemein'))).toBe('Allgemein (neue Liste)');
    expect(await capture(tabIn(h, HOME))).toBe('Allgemein (THub) (neue Liste)');

    expect(h.storedTasks().lists.map((l) => [l.name, l.folder])).toEqual([
      ['Allgemein', 'D:\\Allgemein'],
      ['Allgemein (THub)', h.tasksFolder],
    ]);
  });

  it('Pfade in anderer Schreibweise und mit abschliessendem Trenner treffen dieselbe Liste', async () => {
    const h = await setup({ directories: [WEB, repo(WEB)] });

    expect(await capture(tabIn(h, WEB))).toBe('web (neue Liste)');
    expect(await capture(tabIn(h, 'c:\\users\\ANNA\\Code\\WEB\\'))).toBe('web');
    expect(await capture(tabIn(h, 'C:/Users/anna/code/web/'))).toBe('web');

    expect(h.storedTasks().lists).toEqual([{ id: 'l1', name: 'web', folder: WEB, color: 'blue', createdAt: NOW }]);
  });

  it('eine genannte Liste gilt in jedem Tab, auch im Projekt', async () => {
    const h = await setup({ directories: [WEB, repo(WEB)] });

    expect(await capture(tabIn(h, WEB), { liste: 'Post' })).toBe('Post (neue Liste)');
    expect(h.storedTasks().lists.map((l) => l.name)).toEqual(['Post']);
  });
});

describe('Ähnliche Listennamen (Ticket 43)', () => {
  /** Ein Kern mit diesen freien Listen (je eine Aufgabe darin), Aufrufe aus dem Tab im Benutzerordner. */
  async function withLists(...names: string[]): Promise<{ h: TestWorkspace; mcp: McpClient }> {
    const h = await setup();
    const mcp = h.mcp(h.activeTab()!.id);
    for (const name of names) await capture(mcp, { liste: name, neueListe: true });
    return { h, mcp };
  }

  it.each(['Admn', 'Admins', 'amdin'])('„%s“ neben „Admin“ wird abgelehnt; es entsteht nichts, und der Satz nennt „Admin“', async (name) => {
    const { h, mcp } = await withLists('Admin');
    const before = h.storedTasks();

    const result = await mcp.callTool('aufgabe_erfassen', { titel: 'Zertifikat erneuern', liste: name });

    expect(result).toEqual({
      isError: true,
      text: lines(
        JETZT,
        `Es gibt schon die Liste „Admin“. Meinst du diese? Noch ist nichts gespeichert. Frag den Nutzer; meint er „Admin“, rufe erneut mit liste „Admin“ auf, für eine neue Liste „${name}“ erneut mit neueListe: true.`,
      ),
    });
    expect(h.storedTasks()).toEqual(before);
  });

  it('„admin“ ist keine Ablehnung, sondern dieselbe Liste', async () => {
    const { h, mcp } = await withLists('Admin');

    expect(await capture(mcp, { liste: 'admin' })).toBe('Admin');
    expect(h.storedTasks().lists.map((l) => l.name)).toEqual(['Admin']);
  });

  it('„Weiterbildung“ neben „Weiterbldung“ abgelehnt, neben „Bildung“ nicht', async () => {
    const typo = await withLists('Weiterbldung');
    const rejected = await typo.mcp.callTool('aufgabe_erfassen', { titel: 'Kurs buchen', liste: 'Weiterbildung' });
    expect(rejected.isError).toBe(true);
    expect(rejected.text).toContain('Es gibt schon die Liste „Weiterbldung“.');

    const other = await withLists('Bildung');
    expect(await capture(other.mcp, { liste: 'Weiterbildung' })).toBe('Weiterbildung (neue Liste)');
  });

  it('„Pos“ neben „Post“ abgelehnt (Anfang), „Po“ nicht', async () => {
    const { h, mcp } = await withLists('Post');

    const rejected = await mcp.callTool('aufgabe_erfassen', { titel: 'Etwas', liste: 'Pos' });
    expect(rejected.isError).toBe(true);
    expect(rejected.text).toContain('Es gibt schon die Liste „Post“.');

    expect(await capture(mcp, { liste: 'Po' })).toBe('Po (neue Liste)');
    expect(h.storedTasks().lists.map((l) => l.name)).toEqual(['Post', 'Po']);
  });

  it('mehrere ähnliche Listen nennt der Satz alle', async () => {
    const { mcp } = await withLists('Admin', 'Post', 'Admins');

    const result = await mcp.callTool('aufgabe_erfassen', { titel: 'Etwas', liste: 'Adm' });

    expect(result.isError).toBe(true);
    expect(result.text).toContain(
      'Es gibt schon die Listen „Admin“ und „Admins“. Meinst du eine davon? Noch ist nichts gespeichert. Frag den Nutzer; meint er eine davon, rufe erneut mit ihrem Namen als liste auf, für eine neue Liste „Adm“ erneut mit neueListe: true.',
    );
  });

  it('mit neueListe: true entsteht die Liste trotzdem; danach gilt ihr Name ohne neueListe', async () => {
    const { h, mcp } = await withLists('Admin');

    expect(await capture(mcp, { liste: 'Admins', neueListe: true })).toBe('Admins (neue Liste)');
    expect(await capture(mcp, { liste: 'admins' })).toBe('Admins');
    expect(await capture(mcp, { liste: 'Admin', neueListe: true })).toBe('Admin');

    expect(h.storedTasks().lists.map((l) => l.name)).toEqual(['Admin', 'Admins']);
  });

  it('gilt gleich für aufgabe_aendern mit liste: abgelehnt, die Aufgabe bleibt; mit neueListe verschoben', async () => {
    const { h, mcp } = await withLists('Admin');

    const rejected = await mcp.callTool('aufgabe_aendern', { id: 't1', titel: 'Neuer Titel', liste: 'Admn' });

    expect(rejected.isError).toBe(true);
    expect(rejected.text).toContain('Es gibt schon die Liste „Admin“. Meinst du diese?');
    expect(h.storedTasks().tasks[0]).toMatchObject({ title: 'Etwas', listId: 'l1' });
    expect(h.storedTasks().lists).toHaveLength(1);

    const moved = ok(await mcp.callTool('aufgabe_aendern', { id: 't1', liste: 'Admn', neueListe: true }));
    expect(moved).toContain('Liste: Admn (neue Liste)');
    expect(h.storedTasks().tasks[0].listId).toBe('l2');
  });

  it('neueListe muss true oder false sein', async () => {
    const { mcp } = await withLists('Admin');

    const result = await mcp.callTool('aufgabe_erfassen', { titel: 'Etwas', liste: 'Admins', neueListe: 'ja' });

    expect(result).toEqual({ isError: true, text: lines(JETZT, 'neueListe muss true (neue Liste) oder false sein.') });
  });

  it('Projekt-Listen werden nicht abgelehnt, auch wenn ihr Name einer bestehenden Liste ähnelt', async () => {
    const h = await setup({ directories: [WEB, repo(WEB)] });
    await capture(h.mcp(h.activeTab()!.id), { liste: 'Webs' });

    expect(await capture(tabIn(h, WEB))).toBe('web (neue Liste)');
  });
});

describe('Auflisten im Projekt-Tab (Ticket 43)', () => {
  /** Aufgaben in „web“ (Projekt), „Post“ und „Allgemein“; dazu ein Projekt „api“ ohne Liste. */
  async function withProjects() {
    const h = await setup({ directories: [WEB, repo(WEB), API, repo(API)] });
    const home = h.mcp(h.activeTab()!.id);
    const web = tabIn(h, WEB);
    const api = tabIn(h, API);
    await capture(web, { titel: 'Installer testen', termine: ['2026-12-02'] });
    await capture(home, { titel: 'Formular ausfüllen', liste: 'Post', frist: '2026-12-04' });
    await capture(home, { titel: 'Velo pumpen' });
    return { h, home, web, api };
  }

  const ALL = [
    'Morgen',
    '- t1 · Installer testen · Liste web · Termin Mi 02.12.2026',
    '',
    'Diese Woche',
    '- t2 · Formular ausfüllen · Liste Post · Frist Fr 04.12.2026',
    '',
    'Ohne Termin',
    '- t3 · Velo pumpen · Liste Allgemein',
  ];

  it('im Projekt-Tab nur die Liste des Projekts, mit dem Hinweis auf alle', async () => {
    const { web } = await withProjects();

    expect(ok(await web.callTool('aufgaben_auflisten'))).toBe(
      lines(
        JETZT,
        'Offene Aufgaben in der Liste web (Projekt dieses Tabs):',
        '',
        'Morgen',
        '- t1 · Installer testen · Liste web · Termin Mi 02.12.2026',
        '',
        'Die Aufgaben aller Listen zeigt aufgaben_auflisten mit alle: true.',
      ),
    );
  });

  it('im Projekt-Tab mit alle: true alle Listen', async () => {
    const { web } = await withProjects();

    expect(ok(await web.callTool('aufgaben_auflisten', { alle: true }))).toBe(
      lines(JETZT, 'Offene Aufgaben in allen Listen:', '', ...ALL),
    );
  });

  it('im Projekt-Tab mit liste: diese Liste', async () => {
    const { web } = await withProjects();

    expect(ok(await web.callTool('aufgaben_auflisten', { liste: 'post' }))).toBe(
      lines(JETZT, 'Offene Aufgaben in der Liste Post:', '', 'Diese Woche', '- t2 · Formular ausfüllen · Liste Post · Frist Fr 04.12.2026'),
    );
  });

  it('im Projekt ohne Liste alle, mit einem Satz dazu', async () => {
    const { api } = await withProjects();

    expect(ok(await api.callTool('aufgaben_auflisten'))).toBe(
      lines(
        JETZT,
        `Das Projekt dieses Tabs (${API}) hat noch keine Liste; deshalb folgen die Aufgaben aller Listen.`,
        'Offene Aufgaben in allen Listen:',
        '',
        ...ALL,
      ),
    );
  });

  it('ausserhalb eines Projekts wie bisher alle', async () => {
    const { home } = await withProjects();

    expect(ok(await home.callTool('aufgaben_auflisten'))).toBe(lines(JETZT, 'Offene Aufgaben in allen Listen:', '', ...ALL));
  });

  it('im Projekt-Tab ohne offene Aufgaben in der Projekt-Liste: „keine“ und der Hinweis auf alle', async () => {
    const { web } = await withProjects();
    ok(await web.callTool('aufgabe_erledigen', { id: 't1' }));

    expect(ok(await web.callTool('aufgaben_auflisten'))).toBe(
      lines(
        JETZT,
        'Offene Aufgaben in der Liste web (Projekt dieses Tabs): keine.',
        'Die Aufgaben aller Listen zeigt aufgaben_auflisten mit alle: true.',
      ),
    );
    expect(ok(await web.callTool('aufgaben_auflisten', { stand: 'erledigt' }))).toContain(
      'Erledigte Aufgaben in der Liste web (Projekt dieses Tabs):\n\nErledigt\n- t1 · Installer testen',
    );
  });

  it('alle muss true oder false sein', async () => {
    const { web } = await withProjects();

    const result = await web.callTool('aufgaben_auflisten', { alle: 'ja' });

    expect(result).toEqual({ isError: true, text: lines(JETZT, 'alle muss true (alle Listen) oder false sein.') });
  });
});

describe('Anleitung und Werkzeuge für Claude (Ticket 43)', () => {
  it('die Anleitung erklärt Projekt-Liste, Rückfrage bei ähnlichen Namen mit neueListe und alle: true', async () => {
    const h = await setup();

    const { instructions } = (await h.mcp().request('initialize', { protocolVersion: '2025-11-25' })).body.result;

    expect(instructions).toContain('in die Liste des Projekts, in dem dieser Tab arbeitet');
    expect(instructions).toContain('Frag den Nutzer, ob er die bestehende Liste meint.');
    expect(instructions).toContain('rufe erneut mit neueListe: true auf. Setze neueListe nie von dir aus.');
    expect(instructions).toContain('rufe es mit alle: true auf');
    expect(instructions.length).toBeLessThan(4096);
  });

  it('tools/list: neueListe bei aufgabe_erfassen und aufgabe_aendern, alle bei aufgaben_auflisten', async () => {
    const h = await setup();

    const { body } = await h.mcp().request('tools/list');
    const tools = body.result.tools as { name: string; inputSchema: { properties: Record<string, { type: unknown }> } }[];
    const properties = (name: string) => tools.find((t) => t.name === name)!.inputSchema.properties;

    expect(properties('aufgabe_erfassen').neueListe.type).toBe('boolean');
    expect(properties('aufgabe_aendern').neueListe.type).toBe('boolean');
    expect(properties('aufgaben_auflisten').alle.type).toBe('boolean');
  });
});
