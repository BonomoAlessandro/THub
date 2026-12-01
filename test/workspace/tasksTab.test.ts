import { describe, expect, it } from 'vitest';
import { hookEvent, hookPayload, type HookSample } from '../support/apiClient';
import { expectHookReply } from '../support/claudeTab';
import {
  settle,
  startWorkspace,
  startWorkspaceWithApi,
  type TestWorkspace,
  type TestWorkspaceOptions,
} from '../support/harness';
import { readPersistedState as readStateLikeThub031 } from './fixtures/schema-0.3.1';

// Der Aufgaben-Tab mit Claude (Ticket 44): höchstens einer, Claude im Aufgaben-Ordner über den Starter, die gemerkte
// Session in `tasksView.claude` über Schliessen, Ende von Claude und Neustart, Schliessen ohne Rückfrage, keine Gruppen,
// kein Umbenennen, kein Duplizieren, die Aufgaben im Schnappschuss und im Ereignis `tasks`, die Ansicht `tasksView` und
// der Leser einer älteren THub. Starter, Hooks und MCP-Aufrufe gehen wie im Betrieb über die echte lokale Schnittstelle.

const HOME = 'D:\\home\\anna';
const DEFAULT = 'D:\\standard';
const WEB = 'C:\\dev\\web';
const PS = '"$env:SystemRoot\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -NoProfile -NoLogo -ExecutionPolicy Bypass';
const CMD_PS = '"%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -NoProfile -NoLogo -ExecutionPolicy Bypass';

/** Startbefehl „Starter ohne Argumente“ in PowerShell; ohne THUB_STARTER `claude` direkt. */
const psNew = `if ($env:THUB_STARTER) { & ${PS} -File $env:THUB_STARTER } else { claude }`;
/** Startbefehl „Starter mit --resume <Kennung>“ in PowerShell. */
const psResume = (id: string): string =>
  `if ($env:THUB_STARTER) { & ${PS} -File $env:THUB_STARTER --resume ${id} } else { claude --resume ${id} }`;

/** THub läuft mit lokaler Schnittstelle; ein normales Terminal ist offen, das Fenster hat den Fokus. */
async function setup(options: TestWorkspaceOptions = {}): Promise<TestWorkspace> {
  const h = await startWorkspaceWithApi({ homeDir: HOME, directories: [DEFAULT, WEB], ...options });
  h.showAllViews();
  h.workspace.windowForeground(true);
  return h;
}

/** „Aufgaben öffnen“, und der Renderer meldet die Ansicht des Tabs wie beim Anzeigen. */
function openTasks(h: TestWorkspace): string {
  const id = h.workspace.openTasks();
  h.workspace.viewReady(id, 80, 30);
  return id;
}

function tasksTabs(h: TestWorkspace) {
  return h.tabs().filter((t) => t.special === 'tasks');
}

/** Die Startbefehle des Tabs, in der Reihenfolge der Starts. */
function startCommands(h: TestWorkspace, tabId: string): (string | undefined)[] {
  return h.terminal.startsFor(tabId).map((s) => s.order.startCommand);
}

async function hook(h: TestWorkspace, tabId: string, sample: HookSample, overrides: Record<string, unknown>): Promise<void> {
  const event = hookEvent(sample);
  expectHookReply(await h.api.hook(tabId, event, hookPayload(sample, overrides)), event);
}

/** Der Starter des Startbefehls „neu“ meldet sich, Claude Code schickt SessionStart; liefert die neue Kennung. */
async function claudeStarts(h: TestWorkspace, tabId: string): Promise<string> {
  const res = await h.api.launch({ tabId, case: 'new', cwd: h.tasksFolder });
  expect(res.status).toBe(200);
  const id = JSON.parse(res.body).sessionId as string;
  await hook(h, tabId, 'SessionStart-startup', { session_id: id, cwd: h.tasksFolder });
  return id;
}

/** Wie `claudeStarts`, dazu ein Prompt: Die Session lässt sich fortsetzen. */
async function claudeWithPrompt(h: TestWorkspace, tabId: string): Promise<string> {
  const id = await claudeStarts(h, tabId);
  await hook(h, tabId, 'UserPromptSubmit', { session_id: id, cwd: h.tasksFolder });
  return id;
}

describe('Aufgaben-Tab', () => {
  describe('öffnen', () => {
    it('„Aufgaben öffnen“ zweimal ergibt einen Tab; das zweite Mal springt zu ihm', async () => {
      const h = await setup();
      const first = h.activeTab()!.id;

      const id = openTasks(h);
      expect(tasksTabs(h)).toHaveLength(1);
      expect(h.activeTab()).toMatchObject({ id, name: 'Aufgaben', special: 'tasks', cwd: h.tasksFolder });
      // Beim ersten Öffnen ans Ende der Leiste.
      expect(h.tabs().map((t) => t.id)).toEqual([first, id]);

      h.workspace.activateTab(first);
      h.workspace.createTab();
      expect(h.workspace.openTasks()).toBe(id);
      expect(tasksTabs(h)).toHaveLength(1);
      expect(h.activeTab()?.id).toBe(id);
      expect(h.tabs().at(1)?.id).toBe(id);
      // Ein Start, nicht zwei.
      expect(h.terminal.startsFor(id)).toHaveLength(1);
    });

    it('startet mit der Standard-Shell im Aufgaben-Ordner, nie im Standardordner, mit dem Starter ohne Argumente', async () => {
      const h = await setup();
      h.workspace.updateSettings({ defaultCwd: DEFAULT });

      const id = openTasks(h);

      expect(h.terminal.startsFor(id)).toHaveLength(1);
      expect(h.terminal.startsFor(id)[0].order).toMatchObject({
        file: 'pwsh.exe',
        cwd: h.tasksFolder,
        startCommand: psNew,
        integration: 'powershell',
        env: { THUB_TAB_ID: id },
      });
    });

    it('in cmd als Standard-Shell der Startbefehl in der Sprache von cmd', async () => {
      const h = await setup();
      h.workspace.updateSettings({ defaultShellId: 'cmd' });

      const id = openTasks(h);

      expect(h.terminal.startsFor(id)[0].order).toMatchObject({
        file: 'cmd.exe',
        cwd: h.tasksFolder,
        startCommand: `if defined THUB_STARTER (${CMD_PS} -File "%THUB_STARTER%") else claude`,
      });
    });

    it('ist ein Claude-Tab, sobald Claude läuft, und zeigt dessen Status', async () => {
      const h = await setup();
      const id = openTasks(h);
      expect(h.activeTab()).toMatchObject({ kind: 'terminal', special: 'tasks' });

      const session = await claudeStarts(h, id);
      expect(h.activeTab()).toMatchObject({ kind: 'claude', status: 'idle' });
      await hook(h, id, 'UserPromptSubmit', { session_id: session, cwd: h.tasksFolder });
      expect(h.activeTab()).toMatchObject({ kind: 'claude', status: 'working' });
    });

    it('lässt sich wie jeder Tab verschieben', async () => {
      const h = await setup();
      const first = h.activeTab()!.id;
      const id = openTasks(h);

      h.workspace.moveTab(id, 0);

      expect(h.tabs().map((t) => t.id)).toEqual([id, first]);
    });
  });

  describe('Claude-Session merken und fortsetzen', () => {
    it('nach Schliessen und Wiederöffnen: derselbe Startbefehl zum Fortsetzen, im Aufgaben-Ordner', async () => {
      const h = await setup();
      h.workspace.updateSettings({ defaultCwd: DEFAULT });
      const id = openTasks(h);
      const session = await claudeWithPrompt(h, id);

      h.workspace.requestClose([id]);
      expect(tasksTabs(h)).toEqual([]);

      const again = openTasks(h);
      expect(startCommands(h, again)).toEqual([psResume(session)]);
      expect(h.terminal.startsFor(again)[0].order.cwd).toBe(h.tasksFolder);
      // Bis Claude sich meldet, ist der Tab schon ein Claude-Tab wie jeder fortgesetzte.
      expect(h.activeTab()).toMatchObject({ id: again, kind: 'claude', special: 'tasks' });
    });

    it('nach einem Neustart als angezeigter Tab: sofort fortgesetzt', async () => {
      const h = await setup();
      const id = openTasks(h);
      const session = await claudeWithPrompt(h, id);

      await h.restart();
      expect(h.activeTab()).toMatchObject({ id, name: 'Aufgaben', special: 'tasks', paused: false });
      h.showAllViews();

      expect(startCommands(h, id)).toEqual([psResume(session)]);
      expect(h.terminal.startsFor(id)[0].order.cwd).toBe(h.tasksFolder);
    });

    it('nach einem Neustart im Hintergrund: pausiert, startet beim Anzeigen', async () => {
      const h = await setup();
      const first = h.activeTab()!.id;
      const id = openTasks(h);
      const session = await claudeWithPrompt(h, id);
      h.workspace.activateTab(first);

      await h.restart();
      h.showAllViews();
      expect(h.tabs().find((t) => t.id === id)).toMatchObject({ paused: true, special: 'tasks' });
      expect(h.terminal.startsFor(id)).toEqual([]);

      h.workspace.activateTab(id);
      expect(startCommands(h, id)).toEqual([psResume(session)]);
    });

    it('Session ohne Prompt, dann Neustart: eine neue Session statt eines gewöhnlichen Terminals', async () => {
      const h = await setup();
      const id = openTasks(h);
      await claudeStarts(h, id);

      await h.restart();
      h.showAllViews();

      expect(startCommands(h, id)).toEqual([psNew]);
      expect(h.terminal.startsFor(id)[0].order.cwd).toBe(h.tasksFolder);
      // Bis der Starter meldet, ist es ein Terminal; dann Claude mit einer neuen Kennung.
      expect(h.activeTab()).toMatchObject({ kind: 'terminal', special: 'tasks' });
      await claudeStarts(h, id);
      expect(h.activeTab()).toMatchObject({ kind: 'claude' });
    });

    it('Claude beendet, dann Tab geschlossen und wieder geöffnet: die gemerkte Session wird fortgesetzt', async () => {
      const h = await setup();
      const id = openTasks(h);
      const session = await claudeWithPrompt(h, id);

      expect((await h.api.exit(id, session, 0)).status).toBe(200);
      expect(h.activeTab()).toMatchObject({ kind: 'terminal' });
      h.workspace.requestClose([id]);

      const again = openTasks(h);
      expect(startCommands(h, again)).toEqual([psResume(session)]);
    });

    it('Claude beendet, dann Neustart: die gemerkte Session wird fortgesetzt', async () => {
      const h = await setup();
      const id = openTasks(h);
      const session = await claudeWithPrompt(h, id);
      await h.api.exit(id, session, 0);

      await h.restart();
      h.showAllViews();

      expect(startCommands(h, id)).toEqual([psResume(session)]);
    });

    it('eine neue Session mit `claude` im Tab wird gemerkt', async () => {
      const h = await setup();
      const id = openTasks(h);
      const old = await claudeWithPrompt(h, id);
      await h.api.exit(id, old, 0);

      // Der Nutzer tippt `claude`: Der Ersatz ruft den Starter, der den Fall „neu“ meldet.
      const fresh = await claudeWithPrompt(h, id);
      expect(fresh).not.toBe(old);
      h.workspace.requestClose([id]);

      const again = openTasks(h);
      expect(startCommands(h, again)).toEqual([psResume(fresh)]);
    });

    it('lässt sich die gemerkte Session nicht fortsetzen, beginnt das nächste Öffnen eine neue', async () => {
      const h = await setup();
      const id = openTasks(h);
      const session = await claudeWithPrompt(h, id);
      h.workspace.requestClose([id]);

      // Claude kennt die Session nicht mehr (etwa nach Claudes Aufräumen alter Sessions): Das Fortsetzen endet mit
      // einem Fehler, ohne dass Claude sich meldet.
      const again = openTasks(h);
      await h.api.launch({ tabId: again, case: 'withId', sessionId: session, cwd: h.tasksFolder });
      await h.api.exit(again, session, 1);
      expect(h.eventsOfType('notice').filter((n) => n.tabId === again).map((n) => n.text)).toEqual([
        'Claude-Session konnte nicht fortgesetzt werden',
      ]);
      h.workspace.requestClose([again]);

      const third = openTasks(h);
      expect(startCommands(h, third)).toEqual([psNew]);
    });
  });

  describe('schliessen', () => {
    it('ohne Rückfrage, auch wenn Claude arbeitet und Prozesse laufen; nicht in „Zuletzt geschlossen“', async () => {
      const h = await setup();
      const first = h.activeTab()!.id;
      const id = openTasks(h);
      const session = await claudeWithPrompt(h, id);
      expect(h.activeTab()?.status).toBe('working');
      await hook(h, id, 'PreToolUse-Bash', { session_id: session, cwd: h.tasksFolder });

      h.workspace.requestClose([id]);

      expect(h.eventsOfType('askClose')).toEqual([]);
      expect(h.tabs().map((t) => t.id)).toEqual([first]);
      await settle();
      expect(h.terminal.isRunning(id)).toBe(false);
      expect(h.workspace.closedTabs()).toEqual([]);
      expect(h.storedState().closedTabs).toEqual([]);
      expect(h.workspace.reopenClosedTab()).toBe('');
    });

    it('fragt bei „Andere Tabs schliessen“ nur für die anderen Tabs nach', async () => {
      const h = await setup();
      const first = h.activeTab()!.id;
      const id = openTasks(h);
      await claudeWithPrompt(h, id);
      h.workspace.activateTab(first);

      h.workspace.closeOtherTabs(first);

      expect(h.eventsOfType('askClose')).toEqual([]);
      expect(h.tabs().map((t) => t.id)).toEqual([first]);
      expect(h.workspace.closedTabs()).toEqual([]);
    });
  });

  describe('fester Tab', () => {
    it('Umbenennen, Gruppieren, Verschieben in eine Gruppe und Duplizieren werden abgelehnt', async () => {
      const h = await setup();
      const first = h.activeTab()!.id;
      const id = openTasks(h);
      const group = h.workspace.createGroup(first);
      const before = h.tabs();
      const saved = h.storedState();

      h.workspace.renameTab(id, 'Meine Aufgaben');
      expect(h.workspace.createGroup(id)).toBe('');
      h.workspace.moveTabToGroup(id, group);
      expect(h.workspace.duplicateTab(id)).toBe('');

      expect(h.tabs()).toEqual(before);
      expect(h.snapshot().groups.map((g) => g.tabIds)).toEqual([[first]]);
      expect(h.storedState().tabs).toEqual(saved.tabs);
      expect(h.tabs().find((t) => t.id === id)).toMatchObject({ name: 'Aufgaben' });
      expect(h.tabs().find((t) => t.id === id)).not.toHaveProperty('groupId');
    });

    it('ein gespeicherter Stand mit zwei Aufgaben-Tabs oder einem Aufgaben-Tab in einer Gruppe wird tolerant gelesen', () => {
      const tab = (id: string, extra: Record<string, unknown> = {}) => ({
        id,
        name: id,
        nameIsManual: true,
        shellId: 'pwsh',
        startCwd: HOME,
        ...extra,
      });
      const h = startWorkspace({
        homeDir: HOME,
        state: {
          version: 2,
          tabs: [tab('a', { groupId: 'g' }), tab('t1', { special: 'tasks', groupId: 'g' }), tab('t2', { special: 'tasks' })],
          groups: [{ id: 'g', name: 'G', selectedTabId: 'a' }],
          activeTabId: 'a',
        },
      });

      expect(h.tabs().map((t) => ({ id: t.id, name: t.name, special: t.special, groupId: t.groupId }))).toEqual([
        { id: 'a', name: 'a', special: undefined, groupId: 'g' },
        { id: 't1', name: 'Aufgaben', special: 'tasks', groupId: undefined },
        { id: 't2', name: 't2', special: undefined, groupId: undefined },
      ]);
    });
  });

  describe('Aufgaben aus dem Claude des Aufgaben-Tabs', () => {
    it('ein MCP-Aufruf mit der Kennung des Aufgaben-Tabs kommt nach „Allgemein“, auch wenn Claude in einem Repository läuft', async () => {
      const h = await setup({ directories: [DEFAULT, WEB, `${WEB}\\.git`], files: [`${WEB}\\.git`] });
      const id = openTasks(h);
      // Claude läuft im Aufgaben-Tab in einem Repository (etwa nach `cd` und `claude`).
      const res = await h.api.launch({ tabId: id, case: 'new', cwd: WEB });
      const session = JSON.parse(res.body).sessionId as string;
      await hook(h, id, 'SessionStart-startup', { session_id: session, cwd: WEB });

      const result = await h.mcp(id).callTool('aufgabe_erfassen', { titel: 'Installer testen' });

      expect(result).toMatchObject({ isError: false });
      expect(result.text).toContain('Liste: Allgemein');
      expect(h.storedTasks().lists.map((l) => l.name)).toEqual(['Allgemein']);
    });

    it('ein MCP-Aufruf ergibt ein Ereignis `tasks` mit dem ganzen neuen Stand', async () => {
      const h = await setup();
      const id = openTasks(h);
      await h.mcp(id).callTool('aufgabe_erfassen', { titel: 'Installer testen', frist: '2026-12-04' });

      const events = h.eventsOfType('tasks');
      expect(events.length).toBeGreaterThan(0);
      const last = events.at(-1)!.tasks;
      expect(last.tasks).toMatchObject([{ id: 't1', title: 'Installer testen', frist: '2026-12-04' }]);
      expect(last.lists).toMatchObject([{ id: 'l1', name: 'Allgemein', folder: h.tasksFolder }]);
      expect(last).toEqual(h.snapshot().tasks);

      // Ein Werkzeug, das nur liest, meldet nichts.
      const count = events.length;
      await h.mcp(id).callTool('aufgaben_auflisten');
      expect(h.eventsOfType('tasks')).toHaveLength(count);
    });

    it('der Schnappschuss enthält Listen, Aufgaben, die Uhrzeit für Termine ohne Uhrzeit und die Ansicht', async () => {
      const h = await setup();
      await h.mcp().callTool('aufgabe_erfassen', { titel: 'Formular ausfüllen', liste: 'Post' });

      expect(h.snapshot().tasks).toEqual({
        lists: [expect.objectContaining({ name: 'Post' })],
        tasks: [expect.objectContaining({ title: 'Formular ausfüllen' })],
        // „Allgemein“ gibt es noch nicht (Ticket 46).
        generalListId: null,
        reminderTime: '09:00',
        view: { groupBy: 'time', filter: null, showDone: false, claudeWidth: 0.4, claudeCollapsed: false },
      });
    });
  });

  describe('Ansicht `tasksView`', () => {
    it('Breite und Einklappen ändern sich mit `tasksViewChange`, melden `tasks` und überstehen einen Neustart', async () => {
      const h = await setup();
      openTasks(h);

      h.workspace.tasksViewChange({ claudeWidth: 0.55 });
      h.workspace.tasksViewChange({ claudeCollapsed: true });

      const view = { groupBy: 'time', filter: null, showDone: false, claudeWidth: 0.55, claudeCollapsed: true };
      expect(h.snapshot().tasks.view).toEqual(view);
      expect(h.eventsOfType('tasks').at(-1)?.tasks.view).toEqual(view);

      await h.restart();
      expect(h.snapshot().tasks.view).toEqual(view);
    });

    it('Unbrauchbares ändert nichts; die Breite bleibt zwischen 0,15 und 0,85', async () => {
      const h = await setup();
      const count = () => h.eventsOfType('tasks').length;

      h.workspace.tasksViewChange({ claudeWidth: 'breit' as never, claudeCollapsed: 'ja' as never });
      expect(count()).toBe(0);
      expect(h.snapshot().tasks.view.claudeWidth).toBe(0.4);

      h.workspace.tasksViewChange({ claudeWidth: 2 });
      expect(h.snapshot().tasks.view.claudeWidth).toBe(0.85);
      h.workspace.tasksViewChange({ claudeWidth: 0 });
      expect(h.snapshot().tasks.view.claudeWidth).toBe(0.15);
    });

    it('wird tolerant gelesen', () => {
      const h = startWorkspace({
        state: { version: 2, tabs: [], tasksView: { groupBy: 'liste', claudeWidth: 0.7, claudeCollapsed: 'x', filter: 3 } },
      });

      expect(h.snapshot().tasks.view).toEqual({
        groupBy: 'time',
        filter: null,
        showDone: false,
        claudeWidth: 0.7,
        claudeCollapsed: false,
      });
    });

    it('eine geänderte Uhrzeit für Termine ohne Uhrzeit meldet ebenfalls `tasks`', async () => {
      const h = await setup();

      h.workspace.updateSettings({ reminderTime: '07:30' });

      expect(h.eventsOfType('tasks').at(-1)?.tasks.reminderTime).toBe('07:30');
    });
  });

  it('eine ältere THub (0.3.1) liest den Zustand weiter: ein gewöhnlicher Claude-Tab im Aufgaben-Ordner', async () => {
    const h = await setup();
    const first = h.activeTab()!.id;
    const id = openTasks(h);
    const session = await claudeWithPrompt(h, id);
    h.workspace.tasksViewChange({ claudeWidth: 0.5 });
    const stored = h.storedState();

    // Der Leser von THub 0.3.1, unverändert: Unbekannte Felder (`special`, `tasksView`) übergeht er.
    const old = readStateLikeThub031(JSON.parse(JSON.stringify(stored)), { homeDir: HOME, defaultShellId: 'pwsh' });

    expect(old.migrated).toBe(false);
    expect(old.state.tabs.map((t) => t.id)).toEqual([first, id]);
    const tab = old.state.tabs[1];
    expect(tab).toMatchObject({ name: 'Aufgaben', startCwd: h.tasksFolder, claude: { sessionId: session, hadPrompt: true } });
    expect(tab).not.toHaveProperty('special');
    expect(old.state).not.toHaveProperty('tasksView');
    expect(old.state.activeTabId).toBe(id);
  });
});
