import { describe, expect, it, vi } from 'vitest';
import { STATE_INTERVAL_MS } from '../../src/main/remote/hostSide';
import type { ProcessInfo } from '../../src/main/workspace/ports';
import type { RemoteToast } from '../../src/shared/remoteComputers';
import type { ComputerEvent, ToastSnapshot, WorkspaceEvent } from '../../src/shared/types';
import { ClaudeTab } from '../support/claudeTab';
import { settle } from '../support/harness';
import { TestNetwork, type TestMachine, type TestMachineOptions } from '../support/remoteNetwork';

// Hinweise von allen Rechnern (Ticket 69) mit zwei und drei Rechnern: Workspace-Kerne mit der echten Fernsteuerung,
// Gastgeber- und Gast-Seite, die echten Regeln des Vermittlers im Arbeitsspeicher, eine Uhr für alle. Claude läuft beim
// Gastgeber über die echte lokale Schnittstelle. Was die Oberfläche des Gasts zeigt, ist die Liste für den Umschalter
// (`toasts` je Rechner); was er tut, schickt er wie `App.tsx` über seine Gast-Seite. Für das, was nie ankommen darf,
// zählt alles, was über die Sitzung geht.

vi.setConfig({ testTimeout: 60_000 });

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const WEB = 'C:\\kunde\\web';
/** Prozess-ID, die der Starter in diesen Tests für Claude meldet. */
const CLAUDE_PID = 7000;

/** Was über die Sitzungen eines Rechners als Gast ankam, als Text. */
function recordMessages(machine: TestMachine): string[] {
  const messages: string[] = [];
  machine.control.machines().subscribeSessions({
    message: (_peer, role, message) => {
      if (role === 'guest') messages.push(new TextDecoder().decode(message));
    },
  });
  return messages;
}

/** Das Fenster eines Gasts, wie `App.tsx` es der Gast-Seite meldet, und was seine Oberfläche bekommt. */
class GuestWindow {
  readonly events: ComputerEvent[] = [];
  readonly messages: string[];

  constructor(
    readonly me: TestMachine,
    readonly host: TestMachine,
  ) {
    me.sides.guest.subscribe({
      event: (computerId, event) => {
        if (computerId === host.id) this.events.push(event);
      },
    });
    this.messages = recordMessages(me);
  }

  /** Das Fenster zeigt den eigenen Rechner; sichtbar und im Vordergrund oder (falsch) minimiert. */
  own(visible = true): void {
    this.me.sides.guest.setShown(null, visible, visible);
  }

  /** Das Fenster zeigt den Gastgeber, sichtbar und (ohne Angabe) im Vordergrund. */
  show(foreground = true): void {
    this.me.sides.guest.setShown(this.host.id, true, foreground);
  }

  send(command: Parameters<TestMachine['sides']['guest']['command']>[1]): void {
    this.me.sides.guest.command(this.host.id, command);
  }

  /** „Hinweise im Fenster“ bei diesem Rechner. */
  notifications(on: boolean): void {
    this.me.workspace.workspace.updateSettings({ notifications: on });
  }

  /** Was der Stapel dieses Rechners vom Gastgeber zeigt. */
  remote(): RemoteToast[] {
    return this.me.sides.guest.computers().computers.find((c) => c.id === this.host.id)?.toasts ?? [];
  }

  toasts(): ToastSnapshot[] {
    return this.remote().map((r) => r.toast);
  }

  kinds(): string[] {
    return this.toasts()
      .map((t) => t.kind)
      .sort();
  }

  live(): boolean {
    return this.me.sides.guest.computers().computers.find((c) => c.id === this.host.id)?.live === true;
  }

  /** Klick auf einen Hinweis zu einem Tab, wie `App.tsx`: umschalten, übernehmen, öffnen. */
  open(toastId: string): void {
    this.show();
    this.send({ type: 'takeControl' });
    this.send({ type: 'openToast', toastId });
  }
}

interface Scene {
  net: TestNetwork;
  home: TestMachine;
  notebook: GuestWindow;
  office: GuestWindow | null;
  /** Die Tabs von Zuhause: A (aktiv, normales Terminal) und B mit Claude. */
  a: string;
  b: string;
  claudeB: ClaudeTab;
}

/**
 * Zuhause (freigegeben, mit lokaler Schnittstelle) mit A und B, B mit Claude; Notebook und, mit `office`, Büro sind
 * gekoppelt und zeigen sichtbar ihren eigenen Rechner. Zuhause ist im Vordergrund und sichtbar.
 */
async function scene(options: { office?: boolean; notebook?: TestMachineOptions } = {}): Promise<Scene> {
  const net = new TestNetwork();
  const home = await net.machine('Zuhause', { relay: true, api: true });
  const notebookMachine = await net.machine('Notebook', options.notebook);
  home.workspace.system.addDirectory(WEB);
  home.command({ type: 'setSharing', on: true });
  await net.settle();
  await net.pair(home, notebookMachine);
  let office: GuestWindow | null = null;
  if (options.office) {
    const officeMachine = await net.machine('Büro');
    await net.pair(home, officeMachine);
    office = new GuestWindow(officeMachine, home);
    office.own();
  }
  const ws = home.workspace.workspace;
  const a = home.workspace.activeTab()!.id;
  const b = ws.createTab({ cwd: WEB });
  ws.activateTab(a);
  home.workspace.showAllViews();
  ws.windowForeground(true);
  ws.windowVisible(true);
  const notebook = new GuestWindow(notebookMachine, home);
  notebook.own();
  await net.settle();
  const claudeB = await ClaudeTab.launch(home.workspace, b);
  await net.settle();
  return { net, home, notebook, office, a, b, claudeB };
}

function hostToasts(s: Scene): ToastSnapshot[] {
  return s.home.workspace.snapshot().toasts;
}

function hostToast(s: Scene, kind: ToastSnapshot['kind'], tabId?: string): ToastSnapshot {
  const toast = hostToasts(s).find((t) => t.kind === kind && (tabId === undefined || t.tabId === tabId));
  if (!toast) throw new Error(`Kein Hinweis ${kind} beim Gastgeber: ${JSON.stringify(hostToasts(s))}`);
  return toast;
}

/** Claude in B wird fertig, während Zuhause A zeigt: der Hinweis „fertig“. */
async function finishedB(s: Scene): Promise<ToastSnapshot> {
  await s.claudeB.answer('Fertig.');
  await s.net.settle();
  return hostToast(s, 'finished', s.b);
}

/** Lokale Zeit `ms` als Termin „JJJJ-MM-TTTHH:MM“, wie Claude ihn an `aufgabe_erfassen` schickt. */
function localTermin(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Hinweise, die ein Gast nie bekommt: eine Erinnerung, ein Sammelhinweis, eine gelöschte Aufgabe, ein Hinweis zu den
 * Konten und „fertig“ im Aufgaben-Tab. Die Aufgaben tragen auffällige Texte. Liefert die Kennungen und den Termin.
 */
async function foreignToasts(s: Scene): Promise<{ ids: string[]; termin: string; tasks: string }> {
  const h = s.home.workspace;
  const ws = h.workspace;
  const termin = localTermin(s.net.clock.now() + 2 * MINUTE);
  const batch = localTermin(s.net.clock.now() + 5 * MINUTE);
  await h.mcp(s.b).callTool('aufgabe_erfassen', {
    titel: 'AUFGABE-TITEL-geheim',
    notiz: 'AUFGABE-NOTIZ-geheim',
    liste: 'LISTE-NAME-geheim',
    neueListe: true,
    termine: [termin],
  });
  for (let i = 1; i <= 4; i++) {
    await h.mcp().callTool('aufgabe_erfassen', { titel: `SAMMEL-${i}-geheim`, termine: [batch] });
  }
  await h.mcp().callTool('aufgabe_erfassen', { titel: 'GELOESCHT-geheim' });
  await s.net.advance(3 * MINUTE);
  await s.net.advance(3 * MINUTE);
  ws.taskDelete(h.snapshot().tasks.tasks.find((t) => t.title === 'GELOESCHT-geheim')!.id);
  ws.accountCreate('', false);
  // „Fertig“ im Aufgaben-Tab, während Zuhause A zeigt.
  const tasks = ws.openTasks();
  ws.viewReady(tasks, 80, 30);
  const claude = await ClaudeTab.launch(h, tasks);
  ws.activateTab(s.a);
  await claude.answer('Fertig.');
  await s.net.settle();
  const kinds = ['reminder', 'reminderBatch', 'taskDeleted', 'accountNotice', 'finished'] as const;
  const ids = kinds.map((kind) => hostToast(s, kind, kind === 'finished' ? tasks : undefined).id);
  return { ids, termin, tasks };
}

/** Claude im Tab, über den Starter, mit gemeldeter Prozess-ID; die Sonde sieht Shell, Starter und Claude. */
async function claudeWithProcess(h: TestMachine['workspace'], tabId: string): Promise<ClaudeTab> {
  const claude = await ClaudeTab.launch(h, tabId);
  await h.api.started(tabId, CLAUDE_PID);
  const shell = h.terminal.startsFor(tabId).at(-1)!.pid;
  const t = h.clock.now();
  const processes: ProcessInfo[] = [
    { pid: 4, ppid: 0, name: 'System', startTime: t - HOUR },
    { pid: shell, ppid: 4, name: 'pwsh.exe', startTime: t },
    { pid: CLAUDE_PID - 1, ppid: shell, name: 'powershell.exe', startTime: t + 1 },
    { pid: CLAUDE_PID, ppid: CLAUDE_PID - 1, name: 'claude.exe', startTime: t + 2 },
  ];
  h.processes.set(processes);
  return claude;
}

describe('Welche Hinweise ein Gast bekommt', () => {
  it('jede erlaubte Art kommt an, keine andere; nichts davon enthält Text einer Aufgabe', async () => {
    const s = await scene();
    const h = s.home.workspace;
    const ws = h.workspace;
    // Was ein Gast nie bekommt; die Aufgaben mit auffälligen Texten.
    const foreign = await foreignToasts(s);
    expect(s.notebook.toasts()).toEqual([]);

    // Was er bekommt: wartet, fertig, API-Fehler, offene Punkte, Fehler beim Wachhalten.
    const c = ws.createTab({ cwd: WEB });
    const d = ws.createTab({ cwd: WEB });
    const e = ws.createTab({ cwd: WEB });
    ws.activateTab(s.a);
    h.showAllViews();
    const claudeC = await ClaudeTab.launch(h, c);
    const claudeD = await ClaudeTab.launch(h, d);
    const claudeE = await ClaudeTab.launch(h, e);
    await claudeC.askPermission();
    await finishedB(s);
    await claudeD.send('UserPromptSubmit');
    await claudeD.send('StopFailure-500');
    await claudeE.answer('Fertig.\n\n## Offene Punkte\n- PUNKT-SICHTBAR');
    h.keepAwakeFail = () => new Error('kaputt');
    // Seit Ticket 70 hält die Freigabe Zuhause schon auf „Rechner“ wach; erst „Rechner und Bildschirm“ ruft den Port.
    ws.updateSettings({ keepAwake: true, keepAwakeMode: 'display' });
    await settle();
    await s.net.settle();

    expect(s.notebook.kinds()).toEqual(['claudeError', 'finished', 'keepAwakeError', 'openPoints', 'waiting']);
    const byTab = Object.fromEntries(s.notebook.remote().map((r) => [r.toast.tabId ?? r.toast.kind, r]));
    expect(byTab[c].toast.kind).toBe('waiting');
    expect(byTab[s.b].toast.kind).toBe('finished');
    expect(byTab[d].toast.kind).toBe('claudeError');
    expect(byTab[e].toast).toMatchObject({ kind: 'openPoints', points: ['PUNKT-SICHTBAR'] });
    expect(byTab[e].tab?.name).toBe(h.tabs().find((t) => t.id === e)!.name);
    // Was der Gast bekommt, hat dieselben Kennungen und Inhalte wie beim Gastgeber.
    for (const toast of s.notebook.toasts()) expect(hostToasts(s).find((t) => t.id === toast.id)).toMatchObject(toast);
    // Die übrigen bleiben beim Gastgeber.
    for (const id of foreign.ids) expect(hostToasts(s).map((t) => t.id)).toContain(id);

    // Nichts über die Sitzung nennt eine Aufgabe, eine Liste, einen Termin, den Aufgaben-Tab oder eine fremde Art.
    const all = s.notebook.messages.join('\n');
    for (const secret of [
      'AUFGABE-TITEL-geheim',
      'AUFGABE-NOTIZ-geheim',
      'LISTE-NAME-geheim',
      'SAMMEL-1-geheim',
      'GELOESCHT-geheim',
      foreign.termin,
      foreign.tasks,
      ...foreign.ids.map((id) => `"${id}"`),
    ]) {
      expect(all, secret).not.toContain(secret);
    }
    for (const kind of ['reminder', 'reminderBatch', 'taskDeleted', 'tasksLoadError', 'nameEmpty']) {
      expect(all, kind).not.toContain(`"${kind}"`);
    }
  });

  it('der gescheiterte Wechsel des Kontos eines Tabs, den der Gast sieht, kommt an; ohne Tab, und ein Klick schliesst ihn', async () => {
    const s = await scene();
    const h = s.home.workspace;
    const ws = h.workspace;
    const privat = ws.accountCreate('Privat', false);
    const c = ws.createTab({ cwd: WEB });
    ws.renameTab(c, 'api');
    ws.activateTab(s.a);
    h.showAllViews();
    await claudeWithProcess(h, c);
    ws.accountSwitch(c, privat);
    await settle();
    await s.net.advance(5 * SECOND);

    expect(s.notebook.toasts()).toEqual([
      {
        id: expect.any(String),
        kind: 'accountNotice',
        notice: { kind: 'switchFailed', account: 'Privat', current: 'Standard', tab: 'api' },
      },
    ]);
    expect(s.notebook.remote()[0].tab).toBeUndefined();
    // Ein Klick schliesst ihn nur (wie die Oberfläche: `dismissToast`), überall.
    s.notebook.send({ type: 'dismissToast', toastId: s.notebook.toasts()[0].id });
    await s.net.settle();
    expect(hostToasts(s).filter((t) => t.kind === 'accountNotice')).toEqual([]);
    expect(s.notebook.toasts()).toEqual([]);
  });

  it('ein Gast im Hintergrund bekommt Hinweise, aber keine Ausgabe', async () => {
    const s = await scene({ office: true });
    s.home.workspace.terminal.output(s.b, 'AUSGABE-IM-HINTERGRUND');
    await finishedB(s);
    expect(s.notebook.kinds()).toEqual(['finished']);
    expect(s.office?.kinds()).toEqual(['finished']);
    for (const guest of [s.notebook, s.office!]) {
      expect(guest.events.filter((e) => e.type === 'image' || e.type === 'stream')).toEqual([]);
      expect(guest.messages.join('\n')).not.toContain('AUSGABE-IM-HINTERGRUND');
    }
  });

  it('Name und Gruppe des Tabs kommen mit, für „Zuhause · Kunde › web“', async () => {
    const s = await scene();
    const ws = s.home.workspace.workspace;
    const group = ws.createGroup(s.b);
    ws.renameGroup(group, 'Kunde');
    ws.renameTab(s.b, 'web');
    ws.activateTab(s.a);
    await s.net.advance(SECOND);
    await finishedB(s);
    expect(s.notebook.remote()).toEqual([
      { toast: expect.objectContaining({ kind: 'finished' }), tab: { name: 'web', group: 'Kunde' } },
    ]);
  });
});

describe('Gemeinsam geführt', () => {
  it('Wegklicken auf jeder Seite, mit drei Rechnern', async () => {
    for (const side of ['Zuhause', 'Notebook', 'Büro'] as const) {
      const s = await scene({ office: true });
      const toast = await finishedB(s);
      expect(s.notebook.toasts().map((t) => t.id)).toEqual([toast.id]);
      expect(s.office!.toasts().map((t) => t.id)).toEqual([toast.id]);
      if (side === 'Zuhause') s.home.workspace.workspace.dismissToast(toast.id);
      else (side === 'Notebook' ? s.notebook : s.office!).send({ type: 'dismissToast', toastId: toast.id });
      await s.net.settle();
      expect(hostToasts(s), side).toEqual([]);
      expect(s.notebook.toasts(), side).toEqual([]);
      expect(s.office!.toasts(), side).toEqual([]);
    }
  });

  it('offene Punkte wegklicken am Gast: auch aus dem gespeicherten Zustand', async () => {
    const s = await scene();
    await s.claudeB.answer('Fertig.\n\n## Offene Punkte\n- Soll ich deployen?');
    await s.net.settle();
    const toast = hostToast(s, 'openPoints', s.b);
    expect(s.home.workspace.storedTab(s.b)?.openPoints).toEqual(['Soll ich deployen?']);
    s.notebook.send({ type: 'dismissToast', toastId: toast.id });
    await s.net.settle();
    expect(hostToasts(s)).toEqual([]);
    expect(s.home.workspace.storedTab(s.b)?.openPoints).toBeUndefined();
  });

  it('Öffnen am Gastgeber: zeigt den Tab, der Hinweis ist überall weg', async () => {
    const s = await scene();
    const toast = await finishedB(s);
    s.home.workspace.workspace.openToast(toast.id);
    await s.net.settle();
    expect(s.home.workspace.snapshot().sharedActiveTabId).toBe(s.b);
    expect(hostToasts(s)).toEqual([]);
    expect(s.notebook.toasts()).toEqual([]);
  });

  it('Öffnen am Gast: schaltet um, übernimmt, zeigt den Tab; der Hinweis ist überall weg, auch beim dritten Rechner', async () => {
    const s = await scene({ office: true });
    const toast = await finishedB(s);
    s.notebook.open(toast.id);
    await s.net.settle();
    expect(s.home.workspace.workspace.controller()).toMatchObject({ side: 'guest', name: 'Notebook' });
    expect(s.home.workspace.snapshot().sharedActiveTabId).toBe(s.b);
    expect(hostToasts(s)).toEqual([]);
    expect(s.notebook.toasts()).toEqual([]);
    expect(s.office!.toasts()).toEqual([]);
  });

  it('Öffnen am Gast ohne Steuerung bewirkt nichts; Öffnen offener Punkte nimmt sie weg', async () => {
    const s = await scene();
    const toast = await finishedB(s);
    s.notebook.send({ type: 'openToast', toastId: toast.id });
    await s.net.settle();
    expect(s.home.workspace.snapshot().sharedActiveTabId).toBe(s.a);
    expect(hostToasts(s).map((t) => t.id)).toEqual([toast.id]);

    await s.claudeB.answer('Fertig.\n\n## Offene Punkte\n- Weiter?');
    await s.net.settle();
    const points = hostToast(s, 'openPoints', s.b);
    // Das Fenster des Notebooks zeigt Zuhause nicht im Vordergrund: Offene Punkte sind mit dem Klick angeschaut.
    s.notebook.send({ type: 'takeControl' });
    s.notebook.send({ type: 'openToast', toastId: points.id });
    await s.net.settle();
    expect(s.home.workspace.snapshot().sharedActiveTabId).toBe(s.b);
    expect(hostToasts(s).filter((t) => t.kind === 'openPoints')).toEqual([]);
  });

  it('Ablaufen: „fertig“ verschwindet nach 6 Sekunden auf allen Seiten', async () => {
    const s = await scene({ office: true });
    await finishedB(s);
    expect(s.notebook.toasts()[0]).toMatchObject({ countdown: { totalMs: 6000, running: true } });
    await s.net.advance(5 * SECOND);
    expect(s.notebook.kinds()).toEqual(['finished']);
    await s.net.advance(SECOND);
    expect(hostToasts(s)).toEqual([]);
    expect(s.notebook.toasts()).toEqual([]);
    expect(s.office!.toasts()).toEqual([]);
  });

  it('angeschaut durch die steuernde Seite entfernt den Hinweis überall, durch eine zuschauende nicht', async () => {
    const s = await scene();
    const ws = s.home.workspace.workspace;
    // Zuhause steuert, ist im Hintergrund und zeigt B: nicht angeschaut.
    ws.windowForeground(false);
    ws.activateTab(s.b);
    await s.net.settle();
    const toast = await finishedB(s);
    // Das Notebook schaut zu und zeigt Zuhause im Vordergrund: nicht angeschaut.
    s.notebook.show();
    await s.net.advance(SECOND);
    expect(hostToasts(s).map((t) => t.id)).toEqual([toast.id]);
    expect(s.notebook.toasts().map((t) => t.id)).toEqual([toast.id]);
    // Es übernimmt: Jetzt schaut die steuernde Seite B an.
    s.notebook.send({ type: 'takeControl' });
    await s.net.settle();
    expect(hostToasts(s)).toEqual([]);
    expect(s.notebook.toasts()).toEqual([]);

    // Umgekehrt: Das Notebook steuert, Zuhause zeigt B im Vordergrund und schaut nur zu.
    s.notebook.own();
    ws.windowForeground(true);
    await s.net.settle();
    await s.claudeB.answer('Noch einmal.');
    await s.net.settle();
    expect(hostToast(s, 'finished', s.b)).toBeDefined();
    expect(s.notebook.kinds()).toEqual(['finished']);
  });
});

describe('Einstellung je Seite', () => {
  for (const [host, guest] of [
    [true, true],
    [true, false],
    [false, true],
    [false, false],
  ] as const) {
    it(`Zuhause ${host ? 'an' : 'aus'}, Notebook ${guest ? 'an' : 'aus'}`, async () => {
      const s = await scene();
      s.home.workspace.workspace.updateSettings({ notifications: host });
      s.notebook.notifications(guest);
      await s.net.settle();
      await s.claudeB.answer('Fertig.');
      await s.net.settle();
      // Der Kern erzeugt ihn, sobald eine Seite ihn will; jede zeigt ihn nach ihrer Einstellung.
      expect(hostToasts(s).map((t) => t.kind)).toEqual(host ? ['finished'] : []);
      expect(s.notebook.kinds()).toEqual(guest ? ['finished'] : []);
      expect(s.home.workspace.workspace.snapshot().toasts.length).toBe(host ? 1 : 0);
      // Der Fehler beim Wachhalten kommt unabhängig davon, und offene Punkte richten sich nach Zuhause.
      s.home.workspace.keepAwakeFail = () => new Error('kaputt');
      // Seit Ticket 70 hält die Freigabe Zuhause schon auf „Rechner“ wach; erst „Rechner und Bildschirm“ ruft den Port.
      s.home.workspace.workspace.updateSettings({ keepAwake: true, keepAwakeMode: 'display' });
      await settle();
      await s.claudeB.answer('Fertig.\n\n## Offene Punkte\n- Weiter?');
      await s.net.settle();
      expect(s.notebook.kinds()).toEqual(['keepAwakeError', 'openPoints']);
    });
  }

  it('während ein Hinweis steht: Zuhause aus, er bleibt für das Notebook; Notebook aus, er verschwindet', async () => {
    const s = await scene();
    const ws = s.home.workspace.workspace;
    const toast = await finishedB(s);
    const local = () => s.home.workspace.eventsOfType('toasts').at(-1)?.toasts.map((t) => t.id);
    ws.updateSettings({ notifications: false });
    await s.net.settle();
    expect(local()).toEqual([]);
    expect(s.notebook.toasts().map((t) => t.id)).toEqual([toast.id]);
    // Wieder an: Zuhause zeigt ihn wieder.
    ws.updateSettings({ notifications: true });
    await s.net.settle();
    expect(local()).toEqual([toast.id]);
    ws.updateSettings({ notifications: false });
    s.notebook.notifications(false);
    await s.net.settle();
    expect(s.notebook.toasts()).toEqual([]);
    expect(s.home.workspace.workspace.snapshot().toasts).toEqual([]);
    // Notebook wieder an: Er ist weg, ein neuer kommt.
    s.notebook.notifications(true);
    await s.net.settle();
    expect(s.notebook.toasts()).toEqual([]);
    await s.claudeB.answer('Fertig.');
    await s.net.settle();
    expect(s.notebook.kinds()).toEqual(['finished']);
  });
});

describe('Countdown von „fertig“', () => {
  it('Zuhause gesperrt, das Notebook sichtbar: Er läuft', async () => {
    const s = await scene();
    s.home.workspace.workspace.windowVisible(false);
    await finishedB(s);
    expect(s.notebook.toasts()[0]).toMatchObject({ countdown: { running: true } });
    await s.net.advance(6 * SECOND);
    expect(hostToasts(s)).toEqual([]);
  });

  it('beide unsichtbar: Er steht; wird eine Seite sichtbar, läuft er weiter', async () => {
    const s = await scene();
    s.home.workspace.workspace.windowVisible(false);
    s.notebook.own(false);
    const toast = await finishedB(s);
    expect(toast).toMatchObject({ countdown: { running: false, remainingMs: 6000 } });
    await s.net.advance(30 * SECOND);
    expect(hostToasts(s).map((t) => t.id)).toEqual([toast.id]);
    expect(s.notebook.toasts()[0]).toMatchObject({ countdown: { running: false, remainingMs: 6000 } });
    s.notebook.own(true);
    await s.net.settle();
    expect(s.notebook.toasts()[0]).toMatchObject({ countdown: { running: true } });
    await s.net.advance(6 * SECOND);
    expect(hostToasts(s)).toEqual([]);
  });

  it('die Maus auf dem Hinweis hält ihn auf jeder Seite an', async () => {
    for (const side of ['Zuhause', 'Notebook'] as const) {
      const s = await scene();
      const toast = await finishedB(s);
      const hold = (on: boolean) =>
        side === 'Zuhause'
          ? s.home.workspace.workspace.holdToast(toast.id, on)
          : s.notebook.send({ type: 'holdToast', toastId: toast.id, hold: on });
      await s.net.advance(2 * SECOND);
      hold(true);
      await s.net.settle();
      expect(hostToast(s, 'finished')).toMatchObject({ countdown: { running: false } });
      expect(s.notebook.toasts()[0], side).toMatchObject({ countdown: { running: false } });
      await s.net.advance(20 * SECOND);
      expect(hostToasts(s).map((t) => t.id), side).toEqual([toast.id]);
      hold(false);
      await s.net.settle();
      expect(s.notebook.toasts()[0], side).toMatchObject({ countdown: { running: true } });
      await s.net.advance(4 * SECOND + 100);
      expect(hostToasts(s), side).toEqual([]);
    }
  });

  it('Abbruch mit der Maus auf dem Hinweis: Ihre Maus zählt nicht mehr', async () => {
    const s = await scene();
    const toast = await finishedB(s);
    s.notebook.send({ type: 'holdToast', toastId: toast.id, hold: true });
    await s.net.settle();
    expect(hostToast(s, 'finished')).toMatchObject({ countdown: { running: false } });
    s.notebook.me.strand.mute();
    s.notebook.me.strand.cut();
    await s.net.settle();
    expect(hostToast(s, 'finished')).toMatchObject({ countdown: { running: true } });
    await s.net.advance(6 * SECOND);
    expect(hostToasts(s)).toEqual([]);
  });

  it('zeigt eine Seite den Hinweis nicht mehr, hält ihre Maus ihn nicht mehr an (Nacharbeit nach dem Review)', async () => {
    for (const side of ['Zuhause', 'Notebook'] as const) {
      const s = await scene();
      const toast = await finishedB(s);
      if (side === 'Notebook') s.notebook.send({ type: 'holdToast', toastId: toast.id, hold: true });
      else s.home.workspace.workspace.holdToast(toast.id, true);
      await s.net.settle();
      expect(hostToast(s, 'finished'), side).toMatchObject({ countdown: { running: false } });
      // „Hinweise im Fenster“ aus: Die Karte verschwindet ohne `mouseleave`; die andere Seite zeigt ihn weiter.
      if (side === 'Notebook') s.notebook.notifications(false);
      else s.home.workspace.workspace.updateSettings({ notifications: false });
      await s.net.settle();
      // Wie ihn die Seite sieht, die ihn weiter zeigt.
      const still = () => (side === 'Notebook' ? hostToasts(s) : s.notebook.toasts());
      expect(still()[0], side).toMatchObject({ id: toast.id, countdown: { running: true } });
      await s.net.advance(6 * SECOND);
      expect(still(), side).toEqual([]);
    }
  });

  it('dieselbe Restzeit auf beiden Seiten, auch wenn die Uhr des Gasts anders geht', async () => {
    for (const offset of [-HOUR, 2 * HOUR]) {
      const s = await scene({ notebook: { driftPpm: 100 } });
      s.notebook.me.wallOffset = offset;
      const toast = await finishedB(s);
      await s.net.advance(2 * SECOND);
      // Anhalten meldet den Stand neu; beide Seiten haben dieselbe Restzeit.
      s.home.workspace.workspace.holdToast(toast.id, true);
      await s.net.settle();
      const atHost = hostToast(s, 'finished');
      expect(atHost).toMatchObject({ countdown: { running: false, remainingMs: 4000 } });
      expect(s.notebook.toasts()[0]).toEqual(atHost);
      // Laufend: Die Restzeit geht so, wie sie beim Senden war.
      s.home.workspace.workspace.holdToast(toast.id, false);
      await s.net.settle();
      expect(s.notebook.toasts()[0]).toEqual(hostToast(s, 'finished'));
    }
  });
});

describe('Abbruch und Verbinden', () => {
  it('Hinweise eines nicht erreichbaren Rechners verschwinden; nach dem Verbinden kommen die, die noch stehen', async () => {
    const s = await scene();
    const ws = s.home.workspace.workspace;
    const first = await finishedB(s);
    const c = ws.createTab({ cwd: WEB });
    ws.activateTab(s.a);
    s.home.workspace.showAllViews();
    const claudeC = await ClaudeTab.launch(s.home.workspace, c);
    await claudeC.askPermission();
    // Bis der Stand mit C beim Notebook ist; vorher fehlt ein Hinweis zu C im Stapel.
    await s.net.advance(STATE_INTERVAL_MS);
    expect(s.notebook.kinds()).toEqual(['finished', 'waiting']);
    // Unsichtbar steht der Countdown, damit „fertig“ die Unterbrechung übersteht.
    ws.windowVisible(false);
    s.notebook.own(false);
    await s.net.settle();

    s.notebook.me.strand.mute();
    s.notebook.me.strand.cut();
    await s.net.settle();
    expect(s.notebook.live()).toBe(false);
    expect(s.notebook.toasts()).toEqual([]);
    // Inzwischen nimmt Zuhause „fertig“ weg.
    ws.dismissToast(first.id);
    s.notebook.me.strand.unmute();
    await s.net.advance(30 * SECOND);
    expect(s.notebook.live()).toBe(true);
    expect(s.notebook.kinds()).toEqual(['waiting']);
  });
});

describe('Abbruch eines Gasts, der als einziger Hinweise will', () => {
  it('seine „wartet“ und „fertig“ verschwinden, wie beim Ausschalten, und kommen nach dem Verbinden nicht wieder', async () => {
    const s = await scene();
    s.home.workspace.workspace.updateSettings({ notifications: false });
    await s.net.settle();
    await s.claudeB.answer('Fertig.');
    await s.net.settle();
    expect(s.notebook.kinds()).toEqual(['finished']);
    expect(s.home.workspace.workspace.snapshot().toasts).toEqual([]);

    s.notebook.me.strand.mute();
    s.notebook.me.strand.cut();
    await s.net.settle();
    expect(s.notebook.live()).toBe(false);
    // Kein verborgener Hinweis bleibt auf der Tafel: Zuhause wieder an zeigt keinen.
    s.home.workspace.workspace.updateSettings({ notifications: true });
    expect(s.home.workspace.workspace.snapshot().toasts).toEqual([]);
    s.home.workspace.workspace.updateSettings({ notifications: false });
    s.notebook.me.strand.unmute();
    await s.net.advance(30 * SECOND);
    expect(s.notebook.live()).toBe(true);
    expect(s.notebook.toasts()).toEqual([]);
  });
});

describe('Erratene Kennungen', () => {
  it('Wegklicken, Öffnen und Anhalten mit Kennungen aller übrigen Arten, auch einer Erinnerung: keine Wirkung', async () => {
    const s = await scene();
    const foreign = await foreignToasts(s);
    const h = s.home.workspace;
    const ws = h.workspace;
    s.notebook.send({ type: 'takeControl' });
    await s.net.settle();
    // Auch „fertig“ in B, solange das Notebook „Hinweise im Fenster“ aus hat: Es bekommt ihn nicht.
    s.notebook.notifications(false);
    await s.net.settle();
    await finishedB(s);
    const notForGuest = [...foreign.ids, hostToast(s, 'finished', s.b).id, 'toast-999'];
    const fingerprint = () =>
      JSON.stringify({ toasts: hostToasts(s), active: h.snapshot().sharedActiveTabId, stored: h.storedState() });
    const before = fingerprint();
    const notifications = JSON.stringify(h.notifications.shown.map((n) => n.closed));

    for (const toastId of notForGuest) {
      // Über die Sitzung …
      s.notebook.send({ type: 'dismissToast', toastId });
      s.notebook.send({ type: 'holdToast', toastId, hold: true });
      s.notebook.send({ type: 'openToast', toastId });
      await s.net.settle();
      // … und am Kern selbst, an der Gastgeber-Seite vorbei.
      ws.dismissToast(toastId, s.notebook.me.id);
      ws.holdToast(toastId, true, s.notebook.me.id);
      ws.openToast(toastId, s.notebook.me.id);
    }
    await s.net.settle();
    expect(fingerprint()).toBe(before);
    expect(JSON.stringify(h.notifications.shown.map((n) => n.closed))).toBe(notifications);
    expect(h.snapshot().tasks.tasks.map((t) => t.title)).toContain('AUFGABE-TITEL-geheim');
  });
});

describe('Kurzmeldung „Aufgabe erfasst“', () => {
  it('nur beim steuernden Gast, nur mit dem Titel; am Gastgeber wie heute, andere Gäste nichts', async () => {
    const s = await scene({ office: true });
    const h = s.home.workspace;
    // Ohne steuernden Gast: niemand.
    await h.mcp(s.b).callTool('aufgabe_erfassen', { titel: 'Ohne Gast' });
    s.notebook.show();
    s.notebook.send({ type: 'takeControl' });
    await s.net.settle();

    await h.mcp(s.b).callTool('aufgabe_erfassen', {
      titel: 'Installer testen',
      notiz: 'NOTIZ-geheim',
      liste: 'LISTE-geheim',
      neueListe: true,
      termine: [localTermin(s.net.clock.now() + HOUR)],
      frist: '2026-12-31',
    });
    // Aus dem Aufgaben-Tab: Der gehört Zuhause, das Notebook bekommt nichts.
    const tasks = h.workspace.openTasks();
    await h.mcp(tasks).callTool('aufgabe_erfassen', { titel: 'Aus dem Aufgaben-Tab' });
    await s.net.settle();

    const captured = (events: ComputerEvent[]) =>
      events.filter((e): e is Extract<WorkspaceEvent, { type: 'guestTaskCaptured' }> => e.type === 'guestTaskCaptured');
    expect(captured(s.notebook.events)).toEqual([{ type: 'guestTaskCaptured', title: 'Installer testen' }]);
    expect(captured(s.office!.events)).toEqual([]);
    expect(h.eventsOfType('taskCaptured').map((e) => e.capture.title)).toEqual([
      'Ohne Gast',
      'Installer testen',
      'Aus dem Aufgaben-Tab',
    ]);
    const toNotebook = s.notebook.messages.join('\n');
    expect(toNotebook).toContain('Installer testen');
    for (const secret of ['NOTIZ-geheim', 'LISTE-geheim', '2026-12-31', 'Ohne Gast', 'Aus dem Aufgaben-Tab']) {
      expect(toNotebook, secret).not.toContain(secret);
    }
    expect(s.office!.messages.join('\n')).not.toContain('Installer testen');
  });
});
