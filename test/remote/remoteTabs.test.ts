import { describe, expect, it } from 'vitest';
import { STATE_INTERVAL_MS } from '../../src/main/remote/hostSide';
import type { RemoteComputerEntry } from '../../src/shared/remoteComputers';
import type { ComputerEvent, ComputerSnapshot, TabSnapshot } from '../../src/shared/types';
import { ClaudeTab } from '../support/claudeTab';
import { TestNetwork, type TestMachine } from '../support/remoteNetwork';

// Tabs eines entfernten Rechners (Ticket 65) mit zwei Rechnern: Workspace-Kerne mit der echten Fernsteuerung, Gastgeber-
// und Gast-Seite, die echten Regeln des Vermittlers im Arbeitsspeicher. Geprüft wird, was beim Gast ankommt: der
// Schnappschuss und die Liste für den Umschalter, wie die Oberfläche sie bekommt, und, für das, was nie ankommen darf,
// alles, was über die Sitzung geht. Die einzelnen Nachrichten nur dort und beim Zählen.

const MINUTE = 60_000;
const WEB = 'C:\\kunde\\web';
const API = 'C:\\kunde\\api';
const DB = 'C:\\kunde\\db';

/** Was über die Sitzungen eines Rechners als Gast ankam, als Text, und was seine Gast-Seite der Oberfläche meldete. */
interface Recording {
  /** Jede Nachricht eines Gastgebers, ausser denen, die die Sitzung selbst behandelt (`welcome`, `name`, `bye`). */
  messages: string[];
  /** Ereignisse der Gast-Seite an die Oberfläche. */
  events: { computerId: string; event: ComputerEvent }[];
  /** Jede neue Liste für den Umschalter. */
  lists: RemoteComputerEntry[][];
}

function record(machine: TestMachine): Recording {
  const recording: Recording = { messages: [], events: [], lists: [] };
  machine.control.machines().subscribeSessions({
    message: (_peer, role, message) => {
      if (role === 'guest') recording.messages.push(new TextDecoder().decode(message));
    },
  });
  machine.sides.guest.subscribe({
    event: (computerId, event) => recording.events.push({ computerId, event }),
    computers: (view) => recording.lists.push(view.computers),
  });
  return recording;
}

/** Zuhause (freigegeben, mit lokaler Schnittstelle) und Notebook, gekoppelt; das Notebook zeichnet auf. */
async function paired() {
  const net = new TestNetwork();
  const home = await net.machine('Zuhause', { relay: true, api: true });
  const notebook = await net.machine('Notebook');
  const received = record(notebook);
  for (const dir of [WEB, API, DB]) home.workspace.system.addDirectory(dir);
  home.command({ type: 'setSharing', on: true });
  await net.settle();
  await net.pair(home, notebook);
  await net.settle();
  expect(notebook.stateOf(home)).toBe('reachable');
  return { net, home, notebook, received };
}

/** Was die Oberfläche des Gasts von `host` zeigt. */
function shown(guest: TestMachine, host: TestMachine): ComputerSnapshot {
  return guest.sides.guest.snapshot(host.id);
}

/** Der Eintrag von `host` in der Liste für den Umschalter des Gasts. */
function entry(guest: TestMachine, host: TestMachine): RemoteComputerEntry | undefined {
  return guest.sides.guest.computers().computers.find((c) => c.id === host.id);
}

/** Die Tabs, die ein Gast vom Gastgeber sehen soll: alle ausser dem Aufgaben-Tab. */
function hostTabs(host: TestMachine): TabSnapshot[] {
  return host.workspace.tabs().filter((t) => t.special === undefined);
}

/** Bis die gebündelte Änderung beim Gast ist. */
async function delivered(net: TestNetwork): Promise<void> {
  await net.advance(STATE_INTERVAL_MS);
}

/** Wie viele Stände beim Gast ankamen. */
function states(recording: Recording): Record<string, unknown>[] {
  return recording.messages
    .map((m) => JSON.parse(m) as Record<string, unknown>)
    .filter((m) => m.type === 'state')
    .map((m) => m.state as Record<string, unknown>);
}

/** Der Gast zeigt genau, was der Gastgeber zeigen soll. */
function expectInSync(guest: TestMachine, host: TestMachine): void {
  const view = shown(guest, host);
  const snapshot = host.workspace.snapshot();
  const tasksId = snapshot.tabs.find((t) => t.special)?.id;
  expect(view.tabs).toEqual(hostTabs(host));
  expect(view.groups).toEqual(snapshot.groups);
  expect(view.activeTabId).toBe(snapshot.sharedActiveTabId);
  expect(view.shells).toEqual(snapshot.shells);
  expect(view.defaultShellId).toBe(snapshot.defaultShellId);
  const usageTabs = Object.fromEntries(Object.entries(snapshot.usage.tabs).filter(([id]) => id !== tasksId));
  expect(view.usage.tabs).toEqual(usageTabs);
  expect(view.accountLogins).toEqual(snapshot.accountLogins);
}

/** Lokale Zeit `ms` als Termin „JJJJ-MM-TTTHH:MM“, wie Claude ihn an `aufgabe_erfassen` schickt. */
function localTermin(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Alle Schlüssel eines JSON-Werts, auch verschachtelt. */
function keysOf(value: unknown, into = new Set<string>()): Set<string> {
  if (Array.isArray(value)) for (const v of value) keysOf(v, into);
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      into.add(k);
      keysOf(v, into);
    }
  }
  return into;
}

describe('Was der Gast vom Gastgeber sieht', () => {
  it('Tabs, Gruppen, Namen, Status, aktiver Tab und Verbrauch, und jede Änderung daran', async () => {
    const { net, home, notebook } = await paired();
    const ws = home.workspace.workspace;
    expectInSync(notebook, home);
    expect(entry(notebook, home)).toMatchObject({ name: 'Zuhause', state: { kind: 'reachable' }, live: true });

    const web = ws.createTab({ cwd: WEB });
    const api = ws.createTab({ cwd: API });
    const db = ws.createTab({ cwd: DB });
    await delivered(net);
    expectInSync(notebook, home);
    expect(shown(notebook, home).tabs.map((t) => t.name)).toEqual([...hostTabs(home).map((t) => t.name)]);
    expect(shown(notebook, home).activeTabId).toBe(db);

    ws.renameTab(web, 'Webserver');
    const group = ws.createGroup(api);
    ws.renameGroup(group, 'Kunde');
    ws.moveTabToGroup(db, group);
    ws.activateTab(web);
    await delivered(net);
    expectInSync(notebook, home);
    expect(shown(notebook, home).tabs.find((t) => t.id === web)?.name).toBe('Webserver');
    expect(shown(notebook, home).groups).toEqual([expect.objectContaining({ id: group, name: 'Kunde', tabIds: [api, db] })]);
    expect(shown(notebook, home).activeTabId).toBe(web);

    // Claude im Hintergrund: fertig in der einen Gruppe, wartet in der anderen; Verbrauch aus der Statuszeile.
    for (const id of [api, db]) ws.viewReady(id, 120, 30);
    const claudeApi = await ClaudeTab.launch(home.workspace, api);
    const claudeDb = await ClaudeTab.launch(home.workspace, db);
    await claudeApi.statusLine();
    await claudeApi.answer();
    await claudeDb.askPermission();
    await delivered(net);
    expectInSync(notebook, home);
    const view = shown(notebook, home);
    expect(view.tabs.find((t) => t.id === api)).toMatchObject({ kind: 'claude', status: 'finished' });
    expect(view.tabs.find((t) => t.id === db)).toMatchObject({ kind: 'claude', status: 'waiting' });
    expect(view.usage.tabs[api]).toMatchObject({ modelName: 'Haiku 5.5' });
    expect(view.usage.limits.standard).toMatchObject({ tabId: api });
    expect(entry(notebook, home)?.counts).toEqual({ finished: 1, waiting: 1 });

    // Schliessen ist auch eine Änderung.
    ws.closeTabs([web]);
    await delivered(net);
    expectInSync(notebook, home);
    expect(shown(notebook, home).tabs.map((t) => t.id)).not.toContain(web);
  });

  it('bei angezeigtem Aufgaben-Tab behält der Gast den vorigen Tab; der Aufgaben-Tab und sein Verbrauch fehlen', async () => {
    const { net, home, notebook } = await paired();
    const ws = home.workspace.workspace;
    const web = ws.createTab({ cwd: WEB });
    const tasks = ws.openTasks();
    ws.viewReady(tasks, 80, 30);
    const claude = await ClaudeTab.launch(home.workspace, tasks);
    await claude.statusLine();
    await delivered(net);

    expect(home.workspace.snapshot()).toMatchObject({ activeTabId: tasks, sharedActiveTabId: web });
    const view = shown(notebook, home);
    expect(view.activeTabId).toBe(web);
    expect(view.tabs.map((t) => t.id)).not.toContain(tasks);
    expect(view.usage.tabs).not.toHaveProperty(tasks);
    // Den Stand der Limits meldete Claude im Aufgaben-Tab; beim Gast steht er ohne diesen Tab.
    expect(view.usage.limits.standard).toMatchObject({ tabId: '', tabName: '' });
    expectInSync(notebook, home);
  });

  it('der Gast hält den Stand im Hintergrund: Er braucht dafür nichts zu zeigen', async () => {
    const { net, home, notebook, received } = await paired();
    home.workspace.workspace.createTab({ cwd: WEB });
    await delivered(net);
    // Die Gast-Seite meldet der Oberfläche jeden neuen Stand, auch ohne dass jemand ihn abfragt.
    const last = received.events.filter((e) => e.computerId === home.id).at(-1)?.event;
    expect(last?.type).toBe('snapshot');
    expect(last?.type === 'snapshot' && last.snapshot.tabs).toEqual(hostTabs(home));
  });
});

describe('Was nie beim Gast ankommt', () => {
  it('Aufgaben, Listen, Erinnerungen, Einstellungen, Regeln der Konten, Aufgaben-Tab, Token: an allem, was über die Sitzung geht', async () => {
    const { net, home, notebook, received } = await paired();
    const h = home.workspace;
    const ws = h.workspace;
    const SECRET_DIR = 'C:\\EINSTELLUNG-STANDARDORDNER-geheim';
    const RULE_DIR = 'C:\\REGEL-ORDNER-geheim';
    h.system.addDirectory(SECRET_DIR);

    // Einstellungen mit auffälligen Werten; der Standardordner bleibt ungenutzt, weil jeder Tab einen eigenen hat.
    ws.updateSettings({
      defaultCwd: SECRET_DIR,
      reminderTime: '06:47',
      fontSize: 27,
      theme: 'dark',
      notifications: true,
      openPoints: false,
      keepAwake: true,
      keepAwakeMode: 'display',
    });
    // Konten: Name erlaubt, Regel nie.
    const account = ws.accountCreate('Konto-Sichtbar', false);
    ws.accountRuleAdd(RULE_DIR, account);
    // Ein normaler Tab, sichtbar und aktiv.
    const web = ws.createTab({ cwd: WEB });
    // Der Aufgaben-Tab mit Claude, Statuszeile und Ausgabe.
    const tasks = ws.openTasks();
    ws.viewReady(tasks, 80, 30);
    const claude = await ClaudeTab.launch(h, tasks);
    await claude.statusLine({ model: { id: 'claude-geheim-im-aufgaben-tab', display_name: 'Modell-im-Aufgaben-Tab' } });
    h.terminal.output(tasks, 'AUSGABE-IM-AUFGABEN-TAB');
    // Aufgaben und Listen über Claude, mit einem Termin gleich, der eine Erinnerung ergibt.
    const termin = localTermin(net.clock.now() + 2 * MINUTE);
    const created = await h.mcp(tasks).callTool('aufgabe_erfassen', {
      titel: 'AUFGABE-TITEL-geheim',
      notiz: 'AUFGABE-NOTIZ-geheim',
      liste: 'LISTE-NAME-geheim',
      neueListe: true,
      termine: [termin],
    });
    expect(created.isError, created.text).toBe(false);
    ws.activateTab(web);
    await net.advance(3 * MINUTE);
    // Die Erinnerung steht beim Gastgeber; die Aufgabe, die Liste und die Regel auch.
    const snapshot = h.snapshot();
    expect(snapshot.toasts.some((t) => t.kind === 'reminder')).toBe(true);
    expect(snapshot.tasks.tasks.map((t) => t.title)).toEqual(['AUFGABE-TITEL-geheim']);
    expect(snapshot.tasks.lists.map((l) => l.name)).toContain('LISTE-NAME-geheim');
    expect(snapshot.settings.claudeAccounts.rules).toEqual([{ folder: RULE_DIR, accountId: account }]);
    // Nach allem kam noch ein Stand: Erlaubtes ist da.
    ws.renameTab(web, 'Letzter Stand');
    await delivered(net);
    expect(shown(notebook, home).tabs.map((t) => t.name)).toContain('Letzter Stand');
    expect(shown(notebook, home).settings.claudeAccounts.extra.map((a) => a.name)).toEqual(['Konto-Sichtbar']);

    const all = received.messages.join('\n');
    expect(states(received).length).toBeGreaterThan(1);
    for (const secret of [
      'AUFGABE-TITEL-geheim',
      'AUFGABE-NOTIZ-geheim',
      'LISTE-NAME-geheim',
      'EINSTELLUNG-STANDARDORDNER-geheim',
      'REGEL-ORDNER-geheim',
      'Modell-im-Aufgaben-Tab',
      'claude-geheim-im-aufgaben-tab',
      'AUSGABE-IM-AUFGABEN-TAB',
      'Aufgaben',
      tasks,
      h.localApi.token,
      h.localApi.url,
      h.tasksFolder,
      termin,
    ]) {
      expect(all, secret).not.toContain(secret);
    }
    // Auch kein Feld, das es nur bei Aufgaben, Hinweisen, Einstellungen und Regeln gibt.
    const keys = keysOf(received.messages.map((m) => JSON.parse(m)));
    for (const key of [
      'settings',
      'tasks',
      'lists',
      'toasts',
      'rules',
      'claudeAccounts',
      'defaultCwd',
      'reminderTime',
      'fontSize',
      'theme',
      'keepAwake',
      'homeDir',
      'special',
      'token',
    ]) {
      expect(keys, key).not.toContain(key);
    }
    // Was die Gast-Seite der Oberfläche gibt, ebenso; nach aussen ging nichts davon im Klartext.
    const forUi = JSON.stringify(received.events);
    for (const secret of ['AUFGABE-TITEL-geheim', 'LISTE-NAME-geheim', 'REGEL-ORDNER-geheim', SECRET_DIR, tasks]) {
      expect(forUi).not.toContain(secret);
    }
    const packets = Buffer.concat(net.relay.packets.map((p) => Buffer.from(p.payload))).toString('latin1');
    expect(packets).not.toContain('Letzter Stand');
  });
});

describe('Gebündelt', () => {
  it('viele Änderungen kurz nacheinander ergeben wenige Nachrichten; der letzte Stand stimmt', async () => {
    const { net, home, notebook, received } = await paired();
    const ws = home.workspace.workspace;
    const web = ws.createTab({ cwd: WEB });
    await delivered(net);
    const before = states(received).length;

    // Eine Sekunde lang alle 10 ms ein neuer Name.
    for (let i = 1; i <= 100; i++) {
      ws.renameTab(web, `Name ${i}`);
      await net.advance(10);
    }
    await delivered(net);

    const during = states(received).length - before;
    expect(during).toBeGreaterThanOrEqual(2);
    expect(during).toBeLessThanOrEqual(1000 / STATE_INTERVAL_MS + 2);
    expect(shown(notebook, home).tabs.find((t) => t.id === web)?.name).toBe('Name 100');
    expectInSync(notebook, home);
  });

  it('höchstens alle 250 ms; ohne Änderung für den Gast keine Nachricht', async () => {
    const { net, home, received } = await paired();
    const ws = home.workspace.workspace;
    const web = ws.createTab({ cwd: WEB });
    await delivered(net);
    const sent: number[] = [];
    const before = states(received).length;

    ws.renameTab(web, 'eins');
    await net.settle();
    sent.push(states(received).length - before);
    ws.renameTab(web, 'zwei');
    await net.advance(STATE_INTERVAL_MS - 1);
    sent.push(states(received).length - before);
    await net.advance(1);
    sent.push(states(received).length - before);
    // Die erste Änderung geht gleich, die zweite erst 250 ms nach ihr.
    expect(sent).toEqual([1, 1, 2]);

    // Was der Gast nicht bekommt, löst nichts aus: Schriftgrösse, Aufgaben-Ansicht, Hinweise.
    const quiet = states(received).length;
    ws.updateSettings({ fontSize: 19 });
    ws.tasksViewChange({ claudeWidth: 0.3 });
    ws.windowVisible(true);
    await net.advance(5 * STATE_INTERVAL_MS);
    expect(states(received).length).toBe(quiet);
  });
});

describe('Abbruch, Aufwachen, Neustart', () => {
  it('Abbruch: Der letzte Stand bleibt, als nicht aktuell; nach dem Verbinden der des Gastgebers, auch wenn inzwischen Tabs zu sind', async () => {
    const { net, home, notebook } = await paired();
    const ws = home.workspace.workspace;
    const web = ws.createTab({ cwd: WEB });
    const api = ws.createTab({ cwd: API });
    await delivered(net);
    const before = shown(notebook, home);

    notebook.strand.cut();
    await net.settle();
    expect(entry(notebook, home)).toMatchObject({ live: false, state: { kind: 'unreachable' }, counts: { finished: 0, waiting: 0 } });
    expect(shown(notebook, home)).toEqual(before);

    ws.closeTabs([web, api]);
    ws.createTab({ cwd: DB });
    await net.settle();
    expect(shown(notebook, home)).toEqual(before);

    await net.advance(5 * 1000);
    expect(entry(notebook, home)).toMatchObject({ live: true, state: { kind: 'reachable' } });
    expectInSync(notebook, home);
    expect(shown(notebook, home).tabs.map((t) => t.id)).not.toContain(web);
  });

  it('auch wenn der Gastgeber die Verbindung verliert', async () => {
    const { net, home, notebook } = await paired();
    const ws = home.workspace.workspace;
    home.strand.cut();
    await net.settle();
    expect(entry(notebook, home)?.live).toBe(false);
    ws.createTab({ cwd: WEB });
    await net.advance(5 * 1000);
    expect(entry(notebook, home)?.live).toBe(true);
    expectInSync(notebook, home);
  });

  for (const [name, who, lane] of [
    ['des Gastgebers', 'home', 'up'],
    ['des Gasts', 'notebook', 'down'],
  ] as const) {
    it(`gestaute Strecke ${name}: Der Stand kommt, sobald sie wieder geht, ohne weitere Änderung beim Gastgeber`, async () => {
      const machines = await paired();
      const { net, home, notebook } = machines;
      const strand = machines[who].strand;
      strand.jam(lane);
      home.workspace.workspace.createTab({ cwd: WEB });
      await net.advance(2 * STATE_INTERVAL_MS);
      expect(shown(notebook, home).tabs.length).toBeLessThan(hostTabs(home).length);
      strand.release(lane);
      await net.settle();
      expectInSync(notebook, home);
    });
  }

  it('nach dem Aufwachen ist der Stand wieder aktuell', async () => {
    const { net, home, notebook } = await paired();
    const ws = home.workspace.workspace;
    notebook.energy.suspend();
    await net.settle();
    expect(entry(notebook, home)?.live).toBe(false);
    // Während das Notebook schläft, ändert sich Zuhause.
    const web = ws.createTab({ cwd: WEB });
    ws.renameTab(web, 'im Schlaf');
    await net.advance(MINUTE);
    expect(shown(notebook, home).tabs.map((t) => t.name)).not.toContain('im Schlaf');

    notebook.energy.resume();
    await net.advance(2 * 1000);
    expect(entry(notebook, home)?.live).toBe(true);
    expectInSync(notebook, home);
  });

  it('nach einem Neustart des Gasts kommt der Stand mit der neuen Sitzung', async () => {
    const { net, home, notebook } = await paired();
    home.workspace.workspace.createTab({ cwd: WEB });
    await notebook.restart();
    await net.advance(2 * 1000);
    expect(entry(notebook, home)?.live).toBe(true);
    expectInSync(notebook, home);
  });

  it('Freigabe aus: Der letzte Stand bleibt, der Grund steht in der Liste; wieder an: wieder aktuell', async () => {
    const { net, home, notebook } = await paired();
    const ws = home.workspace.workspace;
    ws.createTab({ cwd: WEB });
    await delivered(net);
    const before = shown(notebook, home);
    home.command({ type: 'setSharing', on: false });
    await net.settle();
    expect(entry(notebook, home)).toMatchObject({ live: false, state: { kind: 'notShared' } });
    expect(shown(notebook, home)).toEqual(before);
    ws.createTab({ cwd: API });
    home.command({ type: 'setSharing', on: true });
    await net.advance(2 * 1000);
    expect(entry(notebook, home)?.live).toBe(true);
    expectInSync(notebook, home);
  });

  it('eine entfernte Kopplung nimmt den Rechner samt Stand aus der Liste', async () => {
    const { net, home, notebook } = await paired();
    notebook.command({ type: 'removeMachine', list: 'hosts', id: home.id });
    await net.settle();
    expect(entry(notebook, home)).toBeUndefined();
    expect(shown(notebook, home).tabs).toEqual([]);
  });
});

describe('Nur ansehen', () => {
  it('ein Befehl des Gasts zu einem Tab ändert beim Gastgeber nichts', async () => {
    const { net, home, notebook } = await paired();
    const h = home.workspace;
    const ws = h.workspace;
    const web = ws.createTab({ cwd: WEB });
    const api = ws.createTab({ cwd: API });
    ws.viewReady(web, 120, 30);
    ws.viewReady(api, 120, 30);
    await delivered(net);
    const snapshot = h.snapshot();
    const stored = h.storedState();
    const writes = h.terminal.writes.length;
    const resizes = h.terminal.resizes.length;
    const events = h.events.length;

    const commands: Record<string, unknown>[] = [
      { type: 'createTab', cwd: DB },
      { type: 'closeTabs', tabIds: [web, api] },
      { type: 'requestClose', tabIds: [web] },
      { type: 'renameTab', tabId: web, name: 'vom Gast' },
      { type: 'activateTab', tabId: web },
      { type: 'moveTab', tabId: api, index: 0 },
      { type: 'writeToTab', tabId: web, data: 'del x\r' },
      { type: 'resizeTab', tabId: web, cols: 40, rows: 10 },
      { type: 'viewReady', tabId: web, cols: 40, rows: 10 },
      { type: 'restartTab', tabId: web },
      { type: 'createGroup', tabId: web },
      { type: 'reopenClosedTab' },
      { type: 'updateSettings', patch: { defaultCwd: DB } },
      { type: 'openTasks' },
      { type: 'takeControl' },
    ];
    for (const command of commands) {
      notebook.control.machines().sendSession(home.id, 'guest', command);
      notebook.control.machines().sendSession(home.id, 'guest', { type: 'command', command });
    }
    await net.advance(MINUTE);

    expect(h.snapshot()).toEqual(snapshot);
    expect(h.storedState()).toEqual(stored);
    expect(h.terminal.writes.length).toBe(writes);
    expect(h.terminal.resizes.length).toBe(resizes);
    expect(h.events.slice(events).map((e) => e.type)).not.toContain('tabs');
    expect(ws.controller()).toEqual({ side: 'local' });
    // Die Sitzung bleibt; der Gast zeigt weiter den Stand des Gastgebers.
    expect(entry(notebook, home)?.live).toBe(true);
    expectInSync(notebook, home);
  });

  it('die Gast-Seite schickt dem Gastgeber nichts', async () => {
    const { net, home, notebook } = await paired();
    const since = net.relay.packets.length;
    home.workspace.workspace.createTab({ cwd: WEB });
    await net.advance(MINUTE);
    const fromGuest = net.relay.packets.slice(since).filter((p) => p.from === notebook.id && p.to === home.id);
    expect(fromGuest).toEqual([]);
  });
});

describe('Drei Rechner', () => {
  it('zwei Gastgeber: Die Liste nennt beide mit ihrer Zählung, jeder Stand gehört zu seinem Rechner', async () => {
    const { net, home, notebook } = await paired();
    const office = await net.machine('Büro', { relay: true, api: true });
    office.workspace.system.addDirectory(DB);
    office.command({ type: 'setSharing', on: true });
    await net.settle();
    await net.pair(office, notebook);
    await net.settle();
    const officeTab = office.workspace.workspace.createTab({ cwd: DB });
    office.workspace.workspace.viewReady(officeTab, 120, 30);
    const claude = await ClaudeTab.launch(office.workspace, officeTab);
    await claude.askPermission();
    await delivered(net);

    expect(notebook.sides.guest.computers().computers.map((c) => [c.name, c.live, c.counts])).toEqual([
      ['Zuhause', true, { finished: 0, waiting: 0 }],
      ['Büro', true, { finished: 0, waiting: 1 }],
    ]);
    expectInSync(notebook, home);
    expectInSync(notebook, office);
    expect(shown(notebook, home).tabs.map((t) => t.id)).not.toContain(officeTab);
  });
});
