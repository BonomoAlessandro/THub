import { WebLinksAddon } from '@xterm/addon-web-links';
import type { ILink, ILinkProvider } from '@xterm/xterm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CLIPBOARD_POLL_MS } from '../../src/main/clipboard';
import type { FolderEntry } from '../../src/main/remote/folderSuggestions';
import { STATE_INTERVAL_MS } from '../../src/main/remote/hostSide';
import type { ShellInfo } from '../../src/main/workspace/ports';
import { pasteRoute, remoteClick, remoteLink, type RemoteLink } from '../../src/renderer/remote/remoteMouse';
import { runningShellId } from '../../src/renderer/terminal/clipboardKeys';
import type { MouseButtons } from '../../src/renderer/terminal/mouse';
import { MAX_CLIPBOARD_BYTES } from '../../src/shared/remoteInput';
import { TEST_SHELLS } from '../support/harness';
import { GuestView, quiet, XtermRenderer, type QuietParts } from '../support/liveTerminals';
import { TestNetwork, type TestMachine } from '../support/remoteNetwork';

// Zwischenablage, Links und Ordner beim entfernten Rechner (Ticket 68) mit zwei und drei Rechnern: Workspace-Kerne mit
// echten Spiegeln, Gastgeber- und Gast-Seite, die echten Regeln des Vermittlers im Arbeitsspeicher, je Rechner eine
// Zwischenablage im Speicher unter dem echten Port. Beim Gast baut `GuestView` die Ansicht aus jedem Bild neu auf (echtes
// xterm.js mit den Modi des Programms beim Gastgeber); was `RemoteTerminal` mit Tasten, Klicks und Links tut, spielt
// `Notebook` mit denselben Regeln (`remoteMouse.ts`). Die Links findet es wie die Erkennung von xterm.js über dessen
// Anbieter (OSC 8 und Adressen im Klartext).

vi.setConfig({ testTimeout: 60_000 });

const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

const GITBASH: ShellInfo = {
  id: 'gitbash',
  name: 'Git Bash',
  file: 'bash.exe',
  args: [],
  capturesClaude: true,
  integration: 'bash',
};
/** Claude Code im Vollbild, Mausmodus „full“ (`?1003h ?1006h`), mit Bracketed Paste. */
const CLAUDE = '\x1b[?1049h\x1b[?1000h\x1b[?1002h\x1b[?1003h\x1b[?1006h\x1b[?2004h';
const BRACKETED = '\x1b[?2004h';
const ESC = '\x1b';
const ST = `${ESC}\\`;
/** Mehrzeiliger Text, wie ihn das Notebook kopiert hat. */
const TEXT = 'Get-ChildItem\r\nGet-Date\r\n';

/** Das Notebook: zeigt Zuhause, steuert, fügt ein, klickt und öffnet Links wie `RemoteTerminal`. */
class Notebook {
  /** Was ein Klick auf einen Link ergab: im Browser geöffnet oder der Hinweis „läuft auf Zuhause“. */
  readonly links: RemoteLink[] = [];
  /** Die Markierung von THub in der Ansicht (ein xterm.js ohne Bildschirm kann selbst nicht markieren). */
  selection: string | null = null;

  constructor(
    readonly me: TestMachine,
    readonly home: TestMachine,
    readonly view: GuestView,
  ) {}

  get hostId(): string {
    return this.home.id;
  }

  /** Die Ansicht des angezeigten Tabs, mit den Links wie in `RemoteTerminal`. */
  term(): NonNullable<GuestView['term']> {
    const term = this.view.term;
    if (!term) throw new Error('Keine Ansicht beim Notebook');
    if (!term.__thub) {
      // Ohne Bildschirm hat xterm.js kein Eingabefeld; `paste` leert es nach dem Einfügen. Ein Ersatz genügt.
      term._core.textarea = { value: '' };
      const activate = (event: MouseEvent, uri: string) => {
        const link = remoteLink(event, uri);
        if (link) this.links.push(link);
      };
      term.options.linkHandler = { activate };
      term.loadAddon(new WebLinksAddon(activate));
      term.__thub = true;
    }
    return term;
  }

  /** Was die Ansicht als Eingabe weitergibt, geht an Zuhause, wie `RemoteTerminal.input`. */
  forward(): void {
    for (const data of this.view.inputs.splice(0)) {
      this.me.sides.guest.command(this.hostId, { type: 'writeToTab', tabId: this.view.tabId!, data });
    }
  }

  /** Die Shell, mit der der Tab bei Zuhause läuft, wie `RemoteArea` sie bestimmt. */
  shellOf(tabId: string): string {
    const view = this.me.sides.guest.snapshot(this.hostId);
    const tab = view.tabs.find((t) => t.id === tabId)!;
    return runningShellId(tab, view.shells, view.defaultShellId);
  }

  /** `Ctrl+V` mit dem Text der eigenen Zwischenablage, wie `RemoteTerminal.paste`. */
  async ctrlV(): Promise<void> {
    const text = await this.me.clipboard.readText();
    const tabId = this.view.tabId!;
    if (pasteRoute(this.term(), this.shellOf(tabId)) === 'hostClipboard') {
      this.me.sides.guest.pasteViaClipboard(this.hostId, tabId, text);
    } else {
      this.term().paste(text);
      this.forward();
    }
  }

  /**
   * Ein Klick an Spalte und Zeile (ab 0), wie ihn die Ansicht behandelt: ans Programm, Rechtsklick (kopieren oder als
   * Eingabe einfügen), `Ctrl` + Klick nur an die Links. Liefert, was `remoteClick` entschied.
   */
  async click(col: number, row: number, keys: Partial<MouseButtons> & { button?: number } = {}): Promise<string> {
    const event = { button: keys.button ?? 0, ctrlKey: keys.ctrlKey ?? false, shiftKey: keys.shiftKey ?? false };
    const term = this.term();
    const decision = remoteClick(term, event, true);
    if (decision === 'program') {
      const mouse = term._core.coreMouseService;
      const base = { col, row, x: 0, y: 0, button: event.button, ctrl: event.ctrlKey, alt: false, shift: false };
      mouse.triggerMouseEvent({ ...base, action: 1 });
      mouse.triggerMouseEvent({ ...base, action: 0 });
      this.forward();
    } else if (decision === 'menu' || (decision === 'own' && event.button === 2)) {
      if (this.selection !== null) {
        await this.me.clipboard.writeText(this.selection);
        this.selection = null;
      } else {
        term.paste(await this.me.clipboard.readText());
        this.forward();
      }
    } else if (event.button === 0 && event.ctrlKey) {
      const link = await linkAt(term, col, row);
      link?.activate(event as unknown as MouseEvent, link.text);
    }
    return decision;
  }
}

/** Der Link an dieser Stelle, wie ihn die Erkennung von xterm.js fände: die Anbieter der Reihe nach. */
async function linkAt(term: NonNullable<GuestView['term']>, col: number, row: number): Promise<ILink | undefined> {
  const providers: ILinkProvider[] = term._core._linkProviderService.linkProviders;
  const y = term.buffer.active.viewportY + row + 1;
  const x = col + 1;
  for (const provider of providers) {
    const links = await new Promise<ILink[] | undefined>((resolve) => provider.provideLinks(y, resolve));
    const hit = links?.find(({ range: { start, end } }) => {
      const afterStart = y > start.y || (y === start.y && x >= start.x);
      const beforeEnd = y < end.y || (y === end.y && x <= end.x);
      return afterStart && beforeEnd;
    });
    if (hit) return hit;
  }
  return undefined;
}

interface Scene {
  net: TestNetwork;
  home: TestMachine;
  notebook: Notebook;
  office: TestMachine | null;
  ui: XtermRenderer;
  parts: QuietParts;
  tabs: Record<'pwsh' | 'cmd' | 'gitbash' | 'claude', string>;
  /** Was die Shell eines Tabs von Zuhause bekam, als Text. */
  written(tabId: string): string;
  /** Text, den Zuhause dem Notebook über die Zwischenablage schickte. */
  sentBack: string[];
  /** Was in der Zwischenablage von Zuhause lag, als `^V` in die Shell ging. */
  atCtrlV: string[];
}

/**
 * Zuhause (freigegeben, mit Git Bash) mit vier Tabs: PowerShell, cmd, Git Bash (Bracketed Paste) und Claude im
 * Vollbild in PowerShell. Das Notebook zeigt Zuhause im Vordergrund und steuert; mit `office` schaut das Büro zu.
 */
async function scene(options: { office?: boolean } = {}): Promise<Scene> {
  const net = new TestNetwork();
  const home = await net.machine('Zuhause', { relay: true, shells: [...TEST_SHELLS, GITBASH] });
  const notebookMachine = await net.machine('Notebook');
  home.workspace.renderer.answersHistory = false;
  const ui = new XtermRenderer(home.workspace.workspace);
  home.command({ type: 'setSharing', on: true });
  await net.settle();
  await net.pair(home, notebookMachine);
  const office = options.office ? await net.machine('Büro') : null;
  if (office) await net.pair(home, office);
  await net.settle();

  const ws = home.workspace.workspace;
  const pwsh = home.workspace.activeTab()!.id;
  const tabs = {
    pwsh,
    cmd: ws.createTab({ shellId: 'cmd' }),
    gitbash: ws.createTab({ shellId: 'gitbash' }),
    claude: ws.createTab({ shellId: 'pwsh' }),
  };
  for (const id of Object.values(tabs)) ui.show(id, 80, 24, { follows: true });
  home.workspace.terminal.output(tabs.gitbash, `${BRACKETED}$ `);
  home.workspace.terminal.output(
    tabs.claude,
    `${CLAUDE}Server läuft: http://localhost:3000/\r\n` +
      `${ESC}]8;;https://example.com/doku${ST}Doku${ESC}]8;;${ST}\r\n` +
      `${ESC}]8;;file:///C:/Windows/win.ini${ST}Datei${ESC}]8;;${ST}\r\n` +
      'nur Text\r\n',
  );
  ws.activateTab(pwsh);

  const view = new GuestView(notebookMachine.sides.guest, home.id);
  const notebook = new Notebook(notebookMachine, home, view);
  const parts: QuietParts = { net, mirrors: [home.workspace.mirrors], renderers: [ui], guests: [view] };
  cleanups.push(() => {
    view.dispose();
    ui.dispose();
    home.workspace.mirrors.disposeAll();
  });

  const sentBack: string[] = [];
  notebookMachine.control.machines().subscribeSessions({
    message: (_peer, role, bytes) => {
      const msg = JSON.parse(new TextDecoder().decode(bytes)) as { type: string; text?: string };
      if (role === 'guest' && msg.type === 'clipboard') sentBack.push(msg.text ?? '');
    },
  });
  // Wann `^V` in die Shell geht und was dann in der Zwischenablage liegt.
  const atCtrlV: string[] = [];
  const backend = home.workspace.terminal;
  const write = backend.write.bind(backend);
  backend.write = (tabId, data) => {
    if (data === '\x16') void home.clipboardMemory.readText().then((text) => atCtrlV.push(text));
    write(tabId, data);
  };

  // Umschalten: zeigen, Grösse melden, übernehmen.
  notebookMachine.sides.guest.setShown(home.id, true, true);
  await net.advance(STATE_INTERVAL_MS);
  notebookMachine.sides.guest.command(home.id, { type: 'viewReady', tabId: pwsh, cols: 80, rows: 24 });
  notebookMachine.sides.guest.command(home.id, { type: 'takeControl' });
  await quiet(parts);
  expect(ws.controller()).toMatchObject({ side: 'guest', name: 'Notebook' });

  const written = (tabId: string) =>
    home.workspace.terminal.writes
      .filter((w) => w.tabId === tabId)
      .map((w) => w.data)
      .join('');
  return { net, home, notebook, office, ui, parts, tabs, written, sentBack, atCtrlV };
}

/** Das Notebook zeigt diesen Tab (es steuert): Zuhause wechselt, und ein neues Bild kommt. */
async function show(s: Scene, tabId: string): Promise<void> {
  s.notebook.me.sides.guest.command(s.home.id, { type: 'activateTab', tabId });
  await s.net.advance(STATE_INTERVAL_MS);
  s.notebook.me.sides.guest.command(s.home.id, { type: 'viewReady', tabId, cols: 80, rows: 24 });
  await quiet(s.parts);
  expect(s.notebook.view.tabId).toBe(tabId);
}

/** Etwas, das die Shell nicht vom Notebook bekam: Mausmeldungen und die Antworten der Ansicht zählen nicht. */
function mouseReports(text: string): string[] {
  return text.match(/\x1b\[<[\d;]+[Mm]/g) ?? [];
}

describe('Einfügen beim entfernten Rechner', () => {
  it('mit Bracketed Paste (Claude, Git Bash), in cmd als Eingabe, in PowerShell als ein `^V` mit dem Text vorher in der Zwischenablage von Zuhause', async () => {
    const s = await scene();
    await s.notebook.me.clipboard.writeText(TEXT);

    await show(s, s.tabs.claude);
    await s.notebook.ctrlV();
    await quiet(s.parts);
    expect(s.written(s.tabs.claude)).toBe('\x1b[200~Get-ChildItem\rGet-Date\r\x1b[201~');

    await show(s, s.tabs.gitbash);
    await s.notebook.ctrlV();
    await quiet(s.parts);
    expect(s.written(s.tabs.gitbash)).toBe('\x1b[200~Get-ChildItem\rGet-Date\r\x1b[201~');

    await show(s, s.tabs.cmd);
    await s.notebook.ctrlV();
    await quiet(s.parts);
    expect(s.written(s.tabs.cmd)).toBe('Get-ChildItem\rGet-Date\r');

    expect(await s.home.clipboardMemory.readText()).toBe('');
    await show(s, s.tabs.pwsh);
    await s.notebook.ctrlV();
    await quiet(s.parts);
    // Ein einziges `^V`; PSReadLine holt den Text als Ganzes aus der Zwischenablage.
    expect(s.home.workspace.terminal.writes.filter((w) => w.tabId === s.tabs.pwsh).map((w) => w.data)).toEqual(['\x16']);
    expect(s.atCtrlV).toEqual([TEXT]);
    expect(await s.home.clipboardMemory.readText()).toBe(TEXT);
  });

  it('per Tastatur und per Rechtsklick; leerer Inhalt bewirkt nichts, Text über 1 MB geht nicht hinaus', async () => {
    const s = await scene();
    await s.notebook.me.clipboard.writeText(TEXT);
    // Rechtsklick fügt wie lokal als Eingabe ein, auch in PowerShell.
    await show(s, s.tabs.pwsh);
    expect(await s.notebook.click(5, 5, { button: 2 })).toBe('own');
    await quiet(s.parts);
    expect(s.written(s.tabs.pwsh)).toBe('Get-ChildItem\rGet-Date\r');

    // Leer: nichts, auch nicht `^V`.
    await s.notebook.me.clipboard.writeText('');
    await s.notebook.ctrlV();
    // Über 1 MB: Die Gast-Seite schickt nichts (die Oberfläche sagt es vorher).
    s.notebook.me.sides.guest.pasteViaClipboard(s.home.id, s.tabs.pwsh, 'a'.repeat(MAX_CLIPBOARD_BYTES + 1));
    await quiet(s.parts);
    expect(s.written(s.tabs.pwsh)).toBe('Get-ChildItem\rGet-Date\r');
    expect(s.atCtrlV).toEqual([]);

    // Gross, aber unter 1 MB: in Teilen, ein `^V` erst, wenn alles da ist.
    const big = `${'Zeile mit Text\r\n'.repeat(40_000)}`;
    await s.notebook.me.clipboard.writeText(big);
    await s.notebook.ctrlV();
    await quiet(s.parts, 8);
    expect(s.atCtrlV).toEqual([big]);
  });
});

describe('Klicks bei eingeschalteter Maus (Claude im Vollbild)', () => {
  it('Rechtsklick mit und ohne Markierung, Ctrl + Klick auf Links und daneben gehen nie ans Programm; andere Klicks schon', async () => {
    const s = await scene();
    await show(s, s.tabs.claude);
    const term = s.notebook.term();
    expect(term.modes.mouseTrackingMode).toBe('any');
    await s.notebook.me.clipboard.writeText('eingefügt');
    const before = s.written(s.tabs.claude);

    // Rechtsklick ohne Markierung: der Text des Notebooks mit Bracketed Paste, keine Mausmeldung.
    expect(await s.notebook.click(10, 10, { button: 2 })).toBe('menu');
    await quiet(s.parts);
    expect(s.written(s.tabs.claude).slice(before.length)).toBe('\x1b[200~eingefügt\x1b[201~');

    // Rechtsklick mit Markierung von THub (Shift + Ziehen): kopiert ins Notebook, nichts an Zuhause.
    s.notebook.selection = 'Doku';
    const afterPaste = s.written(s.tabs.claude);
    expect(await s.notebook.click(10, 10, { button: 2 })).toBe('menu');
    await quiet(s.parts);
    expect(await s.notebook.me.clipboard.readText()).toBe('Doku');

    // Ctrl + Klick: Adresse im Klartext auf Zuhause selbst, OSC-8-Link, Link mit file:, daneben.
    expect(await s.notebook.click(20, 0, { ctrlKey: true })).toBe('link');
    expect(await s.notebook.click(1, 1, { ctrlKey: true })).toBe('link');
    expect(await s.notebook.click(1, 2, { ctrlKey: true })).toBe('link');
    expect(await s.notebook.click(2, 3, { ctrlKey: true })).toBe('link');
    expect(await s.notebook.click(60, 0, { ctrlKey: true })).toBe('link');
    await quiet(s.parts);
    expect(s.notebook.links).toEqual([
      { kind: 'onHost', url: 'http://localhost:3000/' },
      { kind: 'open', url: 'https://example.com/doku' },
    ]);
    expect(s.written(s.tabs.claude)).toBe(afterPaste);
    expect(mouseReports(s.written(s.tabs.claude))).toEqual([]);

    // Andere Klicks erreichen das Programm als SGR-Mausmeldung.
    expect(await s.notebook.click(4, 6)).toBe('program');
    expect(await s.notebook.click(4, 6, { button: 1 })).toBe('program');
    await quiet(s.parts);
    expect(mouseReports(s.written(s.tabs.claude))).toEqual(['\x1b[<0;5;7M', '\x1b[<0;5;7m', '\x1b[<1;5;7M', '\x1b[<1;5;7m']);
  });

  it('ohne Mausmeldung öffnet Ctrl + Klick Links wie lokal, nur beim Notebook', async () => {
    const s = await scene();
    s.home.workspace.terminal.output(s.tabs.cmd, 'Doku unter https://example.com/a und Dev-Server http://127.0.0.1:5173/\r\n');
    await show(s, s.tabs.cmd);
    expect(await s.notebook.click(20, 0, { ctrlKey: true })).toBe('own');
    expect(await s.notebook.click(55, 0, { ctrlKey: true })).toBe('own');
    // Ohne Ctrl öffnet nichts.
    await s.notebook.click(20, 0);
    expect(s.notebook.links).toEqual([
      { kind: 'open', url: 'https://example.com/a' },
      { kind: 'onHost', url: 'http://127.0.0.1:5173/' },
    ]);
  });
});

describe('Neuer Text beim Gastgeber kommt beim steuernden Gast an', () => {
  const tick = (s: Scene) => s.net.advance(CLIPBOARD_POLL_MS);

  it('im Vordergrund ja; nicht beim zuschauenden, nicht im Hintergrund, nicht nach dem Verlust der Steuerung', async () => {
    const s = await scene({ office: true });
    const office = s.office!;
    office.sides.guest.setShown(s.home.id, true, true);
    await s.net.advance(STATE_INTERVAL_MS);

    s.home.clipboardMemory.put('/copy aus Claude');
    await tick(s);
    expect(await s.notebook.me.clipboard.readText()).toBe('/copy aus Claude');
    expect(await office.clipboard.readText()).toBe('');

    // Im Hintergrund: nichts, und nach dem Zurückkommen auch nicht, was dazwischen kam.
    s.notebook.me.sides.guest.setShown(s.home.id, true, false);
    await s.net.settle();
    s.home.clipboardMemory.put('im Hintergrund');
    await tick(s);
    s.notebook.me.sides.guest.setShown(s.home.id, true, true);
    await tick(s);
    expect(await s.notebook.me.clipboard.readText()).toBe('/copy aus Claude');
    s.home.clipboardMemory.put('wieder vorne');
    await tick(s);
    expect(await s.notebook.me.clipboard.readText()).toBe('wieder vorne');

    // Das Büro übernimmt: Jetzt bekommt es den Text, das Notebook nicht mehr.
    office.sides.guest.command(s.home.id, { type: 'takeControl' });
    await s.net.advance(STATE_INTERVAL_MS);
    s.home.clipboardMemory.put('fürs Büro');
    await tick(s);
    expect(await office.clipboard.readText()).toBe('fürs Büro');
    expect(await s.notebook.me.clipboard.readText()).toBe('wieder vorne');

    // Zuhause holt die Steuerung zurück: niemand mehr.
    s.home.workspace.workspace.reclaimControl();
    await s.net.advance(STATE_INTERVAL_MS);
    s.home.clipboardMemory.put('zurückgeholt');
    await tick(s);
    expect(await office.clipboard.readText()).toBe('fürs Büro');
    expect(s.sentBack).toEqual(['/copy aus Claude', 'wieder vorne']);
  });

  it('Inhalt von vor dem Steuern, eben Eingefügtes, Markiertes und zu Grosses kommen nie zurück', async () => {
    const net0 = await scene();
    // Was vor dem Übernehmen in der Zwischenablage stand, ist nie gekommen.
    expect(net0.sentBack).toEqual([]);
    const s = net0;
    s.home.clipboardMemory.put('vorher');
    s.home.workspace.workspace.reclaimControl();
    await s.net.advance(STATE_INTERVAL_MS);
    s.notebook.me.sides.guest.command(s.home.id, { type: 'takeControl' });
    await s.net.advance(STATE_INTERVAL_MS);
    await tick(s);
    expect(s.sentBack).toEqual([]);

    // Eben eingefügt (über die Zwischenablage von Zuhause): kommt nicht zurück.
    await s.notebook.me.clipboard.writeText(TEXT);
    await show(s, s.tabs.pwsh);
    await s.notebook.ctrlV();
    await quiet(s.parts);
    expect(s.atCtrlV).toEqual([TEXT]);
    await tick(s);

    for (const formats of [
      { ExcludeClipboardContentFromMonitorProcessing: null },
      { 'Clipboard Viewer Ignore': null },
      { CanUploadToCloudClipboard: 0 },
    ] as Record<string, number | null>[]) {
      s.home.clipboardMemory.put('Passwort', formats);
      await tick(s);
    }
    s.home.clipboardMemory.put('x'.repeat(MAX_CLIPBOARD_BYTES + 1));
    await tick(s);
    expect(s.sentBack).toEqual([]);
    expect(await s.notebook.me.clipboard.readText()).toBe(TEXT);
  });

  it('zwei schnelle Änderungen: Der letzte Text gilt', async () => {
    const s = await scene();
    s.home.clipboardMemory.put('eins');
    s.home.clipboardMemory.put('zwei');
    await tick(s);
    expect(s.sentBack).toEqual(['zwei']);
    s.home.clipboardMemory.put('drei');
    await s.net.advance(CLIPBOARD_POLL_MS / 3);
    s.home.clipboardMemory.put('vier');
    await tick(s);
    await tick(s);
    expect(s.sentBack.at(-1)).toBe('vier');
    expect(await s.notebook.me.clipboard.readText()).toBe('vier');
  });
});

describe('Ordner auf dem entfernten Rechner', () => {
  const dir = (name: string): FolderEntry => ({ name, directory: true, link: false });
  const file = (name: string): FolderEntry => ({ name, directory: false, link: false });

  it('der steuernde Gast bekommt Vorschläge und öffnet einen Tab im eingegebenen Ordner; ein zuschauender keine', async () => {
    const s = await scene({ office: true });
    const office = s.office!;
    s.home.folderTree['c:\\kunde\\'] = [dir('web'), dir('API'), file('readme.md')];
    s.home.workspace.system.addDirectory('C:\\kunde\\web');
    const ask = async (machine: TestMachine, path: string) => {
      const answer = machine.sides.guest.folders(s.home.id, path);
      await s.net.settle();
      return answer;
    };
    expect(await ask(s.notebook.me, 'C:\\kunde\\')).toEqual({ folders: ['API', 'web'], exists: true });
    expect(await ask(s.notebook.me, 'c:\\KUNDE\\w')).toEqual({ folders: ['web'], exists: false });
    expect(await ask(office, 'C:\\kunde\\')).toEqual({ folders: [], exists: null });

    s.notebook.me.sides.guest.command(s.home.id, { type: 'createTab', cwd: 'C:\\kunde\\web' });
    await s.net.advance(STATE_INTERVAL_MS);
    const created = s.home.workspace.tabs().at(-1)!;
    expect(created.cwd).toBe('C:\\kunde\\web');
  });
});
