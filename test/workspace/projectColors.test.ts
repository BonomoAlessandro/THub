import { describe, expect, it, vi } from 'vitest';
import type { LocalApiServer } from '../../src/main/localApi';
import { MAX_PROJECT_COLORS } from '../../src/main/workspace/projectColors';
import type { TabProject } from '../../src/shared/types';
import { hookEvent, hookPayload } from '../support/apiClient';
import { startWorkspace, TestWorkspace, type RunningApi, type TestWorkspaceOptions } from '../support/harness';
import { readPersistedState as readStateLikeThub031 } from './fixtures/schema-0.3.1';

// Farbe pro Projekt (Ticket 75) im Kern: Das Projekt eines Tabs folgt der Regel der Aufgaben-Listen (`projectFolder`,
// Ticket 43), seine Farbe vergibt der Kern und merkt sie sich im gespeicherten Zustand. Ob ein Ordner ein
// Git-Repository ist, sagt das nachgemachte System: `.git` als Ordner (`directories`) oder bei Worktrees als Datei
// (`files`).

const HOME = 'C:\\Users\\anna';
const WEB = 'C:\\code\\web';
const WEB_SRC = 'C:\\code\\web\\src';
const API = 'C:\\code\\api';
const NOTES = 'C:\\notes';
/** Ein Worktree von WEB: `.git` ist dort eine Datei. */
const WEB_FIX = 'C:\\code\\web-fix';

/** `.git` in diesem Ordner. */
const git = (dir: string) => `${dir}\\.git`;
/** Ordner-Meldung der Shell-Integration (OSC 9;9), wie sie bei jedem Prompt kommt. */
const cwdReport = (dir: string) => `\x1b]9;9;${dir}\x07`;

const DIRS = [WEB, WEB_SRC, API, NOTES, WEB_FIX, git(WEB), git(API)];

/** Eine lokale Schnittstelle, die es nur für den Kern gibt: Starter und Hooks gehen direkt an ihn. */
const FAKE_API: RunningApi = {
  server: { connect: () => undefined } as unknown as LocalApiServer,
  info: { url: 'http://127.0.0.1:9', token: 'token', hookFile: 'C:\\thub\\hooks.json', mcpConfig: 'C:\\thub\\mcp.json' },
};

function setup(options: TestWorkspaceOptions = {}): TestWorkspace {
  return startWorkspace({ homeDir: HOME, directories: DIRS, files: [git(WEB_FIX)], ...options });
}

/** Projekt und Farbe des Tabs, wie die Oberfläche sie im Schnappschuss bekommt. */
function project(h: TestWorkspace, tabId: string): TabProject | undefined {
  return h.tabs().find((t) => t.id === tabId)?.project;
}

function color(h: TestWorkspace, tabId: string): number | undefined {
  return project(h, tabId)?.color;
}

/** Projekt und Farbe des Tabs, wie sie die Oberfläche zuletzt mit dem Ereignis `tabs` bekommen hat. */
function shownColor(h: TestWorkspace, tabId: string): number | undefined {
  return h.eventsOfType('tabs').at(-1)?.tabs.find((t) => t.id === tabId)?.project?.color;
}

/** Die gespeicherte Zuordnung als Ordner → Farbe (mit `*` für von Hand gewählt). */
function stored(h: TestWorkspace): Record<string, string> {
  return Object.fromEntries(h.storedState().projectColors.map((e) => [e.folder, `${e.color}${e.manual ? '*' : ''}`]));
}

describe('Farbe pro Projekt (Ticket 75)', () => {
  describe('Projekt eines Tabs', () => {
    it('Tabs im selben Repository tragen dieselbe Farbe, ein anderes Projekt eine andere, der Benutzerordner keine', () => {
      const h = setup();
      const home = h.activeTab()!.id;
      const web = h.workspace.createTab({ cwd: WEB });
      const src = h.workspace.createTab({ cwd: WEB_SRC });
      const api = h.workspace.createTab({ cwd: API });
      // Ohne Repository ist der Ordner selbst das Projekt.
      const notes = h.workspace.createTab({ cwd: NOTES });

      expect(project(h, home)).toBeUndefined();
      expect(project(h, web)).toEqual({ folder: WEB, name: 'web', color: 0, manual: false });
      expect(project(h, src)).toEqual({ folder: WEB, name: 'web', color: 0, manual: false });
      expect(project(h, api)).toEqual({ folder: API, name: 'api', color: 1, manual: false });
      expect(project(h, notes)).toEqual({ folder: NOTES, name: 'notes', color: 2, manual: false });
      expect(shownColor(h, src)).toBe(0);
      expect(stored(h)).toEqual({ [WEB]: '0', [API]: '1', [NOTES]: '2' });
    });

    it('ein Worktree ist ein eigenes Projekt mit eigener Farbe', () => {
      const h = setup();
      const web = h.workspace.createTab({ cwd: WEB });
      const fix = h.workspace.createTab({ cwd: WEB_FIX });
      expect(project(h, fix)).toEqual({ folder: WEB_FIX, name: 'web-fix', color: 1, manual: false });
      expect(color(h, web)).toBe(0);
    });

    it('der Aufgaben-Tab hat kein Projekt, und seine Farbe lässt sich nicht wählen', () => {
      const h = setup();
      const tasks = h.workspace.openTasks();
      expect(project(h, tasks)).toBeUndefined();
      const events = h.events.length;
      h.workspace.setProjectColor(tasks, 3);
      expect(project(h, tasks)).toBeUndefined();
      expect(h.events.length).toBe(events);
      expect(h.storedState().projectColors).toEqual([]);
    });

    it('die Farbe folgt dem Ordner: cd in ein anderes Repository wechselt sie, der Name bleibt', () => {
      const h = setup();
      const api = h.workspace.createTab({ cwd: API });
      const web = h.workspace.createTab({ cwd: WEB });
      h.showAllViews();
      expect([color(h, api), color(h, web)]).toEqual([0, 1]);

      h.terminal.output(web, `C:\\code\\web> cd ..\\api\r\n${cwdReport(API)}C:\\code\\api> `);

      expect(project(h, web)).toEqual({ folder: API, name: 'api', color: 0, manual: false });
      expect(shownColor(h, web)).toBe(0);
      expect(h.tabs().find((t) => t.id === web)?.name).toBe('web');
      // In den Benutzerordner: kein Projekt mehr.
      h.terminal.output(web, `${cwdReport(HOME)}C:\\Users\\anna> `);
      expect(project(h, web)).toBeUndefined();
      expect(shownColor(h, web)).toBeUndefined();
    });

    it('mit Claude zählt der Ordner der Session, nach ihrem Ende wieder der des Tabs', () => {
      const h = new TestWorkspace({ homeDir: HOME, directories: DIRS }, FAKE_API);
      const web = h.workspace.createTab({ cwd: WEB });
      const api = h.workspace.createTab({ cwd: API });
      h.showAllViews();
      expect([color(h, web), color(h, api)]).toEqual([0, 1]);

      // Claude startet im Tab „web“, aber im Ordner von „api“ (etwa `claude --resume` aus einem anderen Ordner).
      const sessionId = h.workspace.claudeLaunch({ tabId: web, case: 'new', cwd: API })?.sessionId;
      h.workspace.claudeHook(web, hookEvent('SessionStart-startup'), hookPayload('SessionStart-startup', { session_id: sessionId, cwd: API }));
      expect(project(h, web)).toMatchObject({ folder: API, color: 1 });
      expect(shownColor(h, web)).toBe(1);

      h.workspace.claudeExit(web, sessionId, 0);
      expect(project(h, web)).toMatchObject({ folder: WEB, color: 0 });
      expect(shownColor(h, web)).toBe(0);
    });

    it('neu gerechnet wird nur, wenn sich Ordner oder Claude-Session ändern, nicht bei Ausgabe oder Schnappschuss', () => {
      const h = setup();
      const web = h.workspace.createTab({ cwd: WEB });
      h.workspace.createTab({ cwd: API });
      h.showAllViews();
      const hasDotGit = vi.spyOn(h.system, 'hasDotGit');

      for (let i = 0; i < 20; i++) {
        h.terminal.output(web, `Zeile ${i}\r\n`);
        // Bei jedem Prompt meldet die Shell denselben Ordner wieder.
        h.terminal.output(web, `${cwdReport(WEB)}C:\\code\\web> `);
        h.snapshot();
      }
      h.workspace.activateTab(web);
      h.workspace.renameTab(web, 'Web');
      expect(hasDotGit).not.toHaveBeenCalled();

      h.terminal.output(web, `${cwdReport(WEB_SRC)}C:\\code\\web\\src> `);
      expect(hasDotGit).toHaveBeenCalledWith(WEB_SRC);
      const calls = hasDotGit.mock.calls.length;
      h.terminal.output(web, 'noch mehr Ausgabe\r\n');
      h.snapshot();
      expect(hasDotGit.mock.calls.length).toBe(calls);
      expect(color(h, web)).toBe(0);
    });
  });

  describe('Vergabe', () => {
    it('ein Projekt ohne offenen Tab gibt seine Farbe für neue frei, behält sie aber', () => {
      const h = setup();
      const web = h.workspace.createTab({ cwd: WEB });
      expect(color(h, web)).toBe(0);
      h.workspace.closeTab(web);

      // „web“ hat keinen offenen Tab mehr: Die erste Farbe trägt kein Projekt eines offenen Tabs.
      const api = h.workspace.createTab({ cwd: API });
      expect(color(h, api)).toBe(0);
      // „web“ kommt zurück und behält seine Farbe, auch wenn „api“ sie jetzt auch trägt.
      const again = h.workspace.createTab({ cwd: WEB_SRC });
      expect(color(h, again)).toBe(0);
      expect(stored(h)).toEqual({ [WEB]: '0', [API]: '0' });
    });

    it('sind alle acht Farben vergeben, bekommt ein neues Projekt die, die die wenigsten offenen Tabs tragen', () => {
      const dirs = Array.from({ length: 10 }, (_, i) => `C:\\p\\p${i}`);
      const h = setup({ directories: [...DIRS, ...dirs] });
      const tabs = dirs.slice(0, 8).map((dir) => h.workspace.createTab({ cwd: dir }));
      expect(tabs.map((t) => color(h, t))).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
      // Zweite Tabs für p0, p1, p2 und p4: Die Farben 3, 5, 6 und 7 tragen je nur einen Tab.
      for (const i of [0, 1, 2, 4]) h.workspace.createTab({ cwd: dirs[i] });

      const p8 = h.workspace.createTab({ cwd: dirs[8] });
      expect(color(h, p8)).toBe(3);
      // Jetzt tragen 3 zwei Tabs; die erste mit einem ist 5.
      const p9 = h.workspace.createTab({ cwd: dirs[9] });
      expect(color(h, p9)).toBe(5);
    });

    it('nach einem Neustart sind dieselben Farben da, auch für ein Projekt ohne offenen Tab', async () => {
      const h = setup();
      const web = h.workspace.createTab({ cwd: WEB });
      const notes = h.workspace.createTab({ cwd: NOTES });
      const api = h.workspace.createTab({ cwd: API });
      h.workspace.closeTab(notes);
      expect([color(h, web), color(h, api)]).toEqual([0, 2]);

      await h.restart();

      expect([color(h, web), color(h, api)]).toEqual([0, 2]);
      // „notes“ hat seine Farbe nicht verloren, obwohl 1 nach dem Neustart frei wäre … und ein neues Projekt bekommt 1.
      expect(color(h, h.workspace.createTab({ cwd: NOTES }))).toBe(1);
      expect(color(h, h.workspace.createTab({ cwd: WEB_FIX }))).toBe(3);
    });

    it('höchstens 64 Projekte: die am längsten nicht gesehenen fallen zuerst heraus, die offener Tabs nie', () => {
      const dirs = Array.from({ length: MAX_PROJECT_COLORS + 2 }, (_, i) => `C:\\p\\p${i}`);
      const h = setup({ directories: dirs });
      // p0 bleibt offen, und zwar von Anfang an: Es ist am längsten nicht neu gesehen worden.
      const p0 = h.workspace.createTab({ cwd: dirs[0] });
      for (const dir of dirs.slice(1)) {
        h.clock.advance(1000);
        const tab = h.workspace.createTab({ cwd: dir });
        h.clock.advance(1000);
        h.workspace.closeTab(tab);
      }

      const folders = h.storedState().projectColors.map((e) => e.folder);
      expect(folders).toHaveLength(MAX_PROJECT_COLORS);
      expect(folders).toContain(dirs[0]);
      expect(folders).not.toContain(dirs[1]);
      expect(folders).not.toContain(dirs[2]);
      expect(folders).toContain(dirs[3]);
      expect(folders).toContain(dirs.at(-1));
      expect(color(h, p0)).toBe(0);
    });

    it('sind mehr als 64 Projekte zugleich offen, verliert keines seine Farbe', () => {
      const dirs = Array.from({ length: MAX_PROJECT_COLORS + 3 }, (_, i) => `C:\\p\\p${i}`);
      const h = setup({ directories: dirs });
      const tabs = dirs.map((dir) => {
        h.clock.advance(1000);
        return h.workspace.createTab({ cwd: dir });
      });
      expect(tabs.every((t) => color(h, t) !== undefined)).toBe(true);
      expect(h.storedState().projectColors).toHaveLength(MAX_PROJECT_COLORS + 3);

      // Schliessen sich Tabs, fallen ihre Projekte zuerst heraus, die am längsten nicht gesehenen zuerst, bis es wieder
      // 64 sind.
      for (const tab of tabs.slice(0, 5)) {
        h.clock.advance(1000);
        h.workspace.closeTab(tab);
      }
      const folders = h.storedState().projectColors.map((e) => e.folder);
      expect(folders).toHaveLength(MAX_PROJECT_COLORS);
      expect(folders).not.toContain(dirs[0]);
      expect(folders).not.toContain(dirs[2]);
      expect(folders).toContain(dirs[3]);
      expect(tabs.slice(5).every((t) => color(h, t) !== undefined)).toBe(true);
    });
  });

  describe('Wahl von Hand', () => {
    it('gilt für alle Tabs des Projekts, bleibt gespeichert und übersteht einen Neustart', async () => {
      const h = setup();
      const web = h.workspace.createTab({ cwd: WEB });
      const src = h.workspace.createTab({ cwd: WEB_SRC });
      const api = h.workspace.createTab({ cwd: API });

      h.workspace.setProjectColor(src, 5);

      expect(project(h, web)).toEqual({ folder: WEB, name: 'web', color: 5, manual: true });
      expect(project(h, src)).toMatchObject({ color: 5, manual: true });
      expect([shownColor(h, web), shownColor(h, src)]).toEqual([5, 5]);
      expect(color(h, api)).toBe(1);
      expect(stored(h)).toEqual({ [WEB]: '5*', [API]: '1' });

      await h.restart();
      expect(project(h, web)).toMatchObject({ color: 5, manual: true });
      // Eine von Hand gewählte Farbe gilt auch für die Vergabe: Ein neues Projekt bekommt die erste freie.
      expect(color(h, h.workspace.createTab({ cwd: NOTES }))).toBe(0);
    });

    it('„Automatisch“ vergibt die Farbe neu nach der Regel für neue Projekte', () => {
      const h = setup();
      const web = h.workspace.createTab({ cwd: WEB });
      const api = h.workspace.createTab({ cwd: API });
      h.workspace.setProjectColor(web, 1);
      expect([color(h, web), color(h, api)]).toEqual([1, 1]);

      h.workspace.setProjectColor(web, null);
      // Die erste Farbe, die kein anderes Projekt eines offenen Tabs trägt.
      expect(project(h, web)).toMatchObject({ color: 0, manual: false });
      expect(stored(h)).toEqual({ [WEB]: '0', [API]: '1' });

      // Auch bei einer automatischen Farbe, die ein anderes Projekt mitträgt.
      h.workspace.setProjectColor(api, 0);
      h.workspace.setProjectColor(api, null);
      expect(project(h, api)).toMatchObject({ color: 1, manual: false });
    });

    it('ohne Projekt, mit einer Nummer ausserhalb der Palette oder ohne Steuerung ändert sich nichts', () => {
      const h = setup();
      const home = h.activeTab()!.id;
      const web = h.workspace.createTab({ cwd: WEB });
      const before = JSON.stringify(h.storedState());
      const events = h.events.length;

      h.workspace.setProjectColor(home, 2);
      for (const bad of [8, -1, 1.5, Number.NaN, '3' as unknown as number, undefined as unknown as number]) {
        h.workspace.setProjectColor(web, bad);
      }
      h.workspace.setProjectColor('kein-tab', 2);
      // Ein Gast, der nicht steuert (Ticket 61): Der Kern übergeht den Befehl.
      h.workspace.connectGuest({ id: 'gast', name: 'Notebook' }, () => undefined);
      h.workspace.setProjectColor(web, 2, 'gast');

      expect(JSON.stringify(h.storedState())).toBe(before);
      expect(h.events.slice(events).filter((e) => e.type === 'tabs')).toEqual([]);
      expect(project(h, web)).toMatchObject({ color: 0, manual: false });

      // Übernimmt er die Steuerung, zählt seine Wahl.
      h.workspace.takeControl('gast');
      h.workspace.setProjectColor(web, 2, 'gast');
      expect(project(h, web)).toMatchObject({ color: 2, manual: true });
    });
  });

  describe('Gespeicherter Zustand', () => {
    it('ohne das Feld (Zustand von vor Ticket 75) beginnt die Zuordnung leer', () => {
      const h = setup({
        state: {
          version: 2,
          settings: {},
          tabs: [
            { id: 'a', name: 'api', nameIsManual: false, shellId: 'pwsh', startCwd: API },
            { id: 'w', name: 'web', nameIsManual: false, shellId: 'pwsh', startCwd: WEB_SRC },
          ],
          activeTabId: 'w',
        },
      });
      expect([color(h, 'a'), color(h, 'w')]).toEqual([0, 1]);
      expect(stored(h)).toEqual({ [API]: '0', [WEB]: '1' });
    });

    it('mit dem Feld: gespeicherte Farben gelten; Unbrauchbares fällt weg, Doppelte zählen einmal', () => {
      const h = setup({
        state: {
          version: 2,
          settings: {},
          tabs: [
            { id: 'a', name: 'api', nameIsManual: false, shellId: 'pwsh', startCwd: API },
            { id: 'w', name: 'web', nameIsManual: false, shellId: 'pwsh', startCwd: WEB },
            { id: 'n', name: 'notes', nameIsManual: false, shellId: 'pwsh', startCwd: NOTES },
          ],
          activeTabId: 'w',
          projectColors: [
            { folder: `${WEB}\\`, color: 6, seenAt: 10 },
            { folder: 'c:\\CODE\\api', color: 3, manual: true, seenAt: 20 },
            { folder: API, color: 4, seenAt: 30 },
            { folder: NOTES, color: 8, seenAt: 30 },
            { folder: '', color: 1, seenAt: 30 },
            { color: 2 },
            'kaputt',
            null,
          ],
        },
      });
      expect(project(h, 'w')).toEqual({ folder: WEB, name: 'web', color: 6, manual: false });
      expect(project(h, 'a')).toMatchObject({ folder: API, color: 3, manual: true });
      // Die Farbe 8 gibt es nicht: „notes“ ist neu und bekommt die erste freie.
      expect(color(h, 'n')).toBe(0);
      expect(stored(h)).toEqual({ [WEB]: '6', 'c:\\CODE\\api': '3*', [NOTES]: '0' });
    });

    it('eine ältere THub (0.3.1) liest den Zustand weiter; was sie zurückschreibt, bekommt neue Farben', () => {
      const h = setup();
      const web = h.workspace.createTab({ cwd: WEB });
      const api = h.workspace.createTab({ cwd: API });
      h.workspace.setProjectColor(api, 6);
      const saved = h.storedState();
      expect(saved.projectColors).toHaveLength(2);

      // Der Leser von THub 0.3.1, unverändert: Das unbekannte Feld `projectColors` übergeht er.
      const old = readStateLikeThub031(JSON.parse(JSON.stringify(saved)), { homeDir: HOME, defaultShellId: 'pwsh' });
      expect(old.migrated).toBe(false);
      expect(old.state.tabs.map((t) => t.id)).toEqual(saved.tabs.map((t) => t.id));
      expect(old.state.activeTabId).toBe(api);
      expect(old.state).not.toHaveProperty('projectColors');

      // Was die ältere THub zurückschreibt, liest die neue wieder: Die Zuordnung beginnt leer.
      const back = setup({ state: old.state });
      expect([color(back, web), color(back, api)]).toEqual([0, 1]);
      expect(project(back, api)?.manual).toBe(false);
    });
  });
});
