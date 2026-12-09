import { describe, expect, it } from 'vitest';
import { ClaudeTab } from '../support/claudeTab';
import { startWorkspace, startWorkspaceWithApi, type TestWorkspace } from '../support/harness';
import { readPersistedState as readStateLikeThub031 } from './fixtures/schema-0.3.1';

// Seiten und Steuerung im Workspace-Kern (Ticket 61): der gemeinsame aktive Tab neben dem Aufgaben-Tab, der nur dem
// eigenen Rechner gehört, und was davon gespeichert wird.

const HOME = 'C:\\Users\\anna';
const WEB = 'C:\\kunde\\web';
const API = 'C:\\kunde\\api';

/** THub mit drei Terminals A, B und C; die Ansichten sind bereit, das Fenster ist im Vordergrund, A ist aktiv. */
function setup(): { h: TestWorkspace; a: string; b: string; c: string } {
  const h = startWorkspace({ homeDir: HOME, directories: [WEB, API] });
  const a = h.activeTab()!.id;
  const b = h.workspace.createTab({ cwd: WEB });
  const c = h.workspace.createTab({ cwd: API });
  h.workspace.activateTab(a);
  h.showAllViews();
  h.workspace.windowForeground(true);
  return { h, a, b, c };
}

/** „Aufgaben öffnen“, und der Renderer meldet die Ansicht des Tabs wie beim Anzeigen. */
function openTasks(h: TestWorkspace): string {
  const id = h.workspace.openTasks();
  h.workspace.viewReady(id, 80, 30);
  return id;
}

/**
 * Was der eigene Rechner zeigt und welcher Tab der gemeinsame ist, im Schnappschuss; gab es seit dem Start ein Ereignis
 * `tabs`, sagt das letzte dasselbe.
 */
function shown(h: TestWorkspace): { local: string | null; shared: string | null } {
  const { activeTabId, sharedActiveTabId } = h.snapshot();
  const event = h.eventsOfType('tabs').at(-1);
  const result = { local: activeTabId, shared: sharedActiveTabId };
  if (event) expect({ local: event.activeTabId, shared: event.sharedActiveTabId }).toEqual(result);
  return result;
}

describe('Gemeinsamer aktiver Tab und Aufgaben-Tab (Ticket 61)', () => {
  it('ohne Aufgaben-Tab ist der gemeinsame Tab der aktive', () => {
    const { h, b } = setup();

    h.workspace.activateTab(b);

    expect(shown(h)).toEqual({ local: b, shared: b });
  });

  it('der Aufgaben-Tab wird nie der gemeinsame; der bleibt im Hintergrund, bis ein anderer Tab angezeigt wird', () => {
    const { h, a, c } = setup();

    const tasks = openTasks(h);
    expect(shown(h)).toEqual({ local: tasks, shared: a });

    h.workspace.activateTab(c);
    expect(shown(h)).toEqual({ local: c, shared: c });

    h.workspace.activateTab(tasks);
    h.workspace.activateTabAt(0);
    expect(shown(h)).toEqual({ local: a, shared: a });
  });

  it('schliesst der angezeigte Tab neben dem Aufgaben-Tab, zeigt der eigene Rechner ihn; gemeinsam wird der andere Nachbar', () => {
    const { h, a, b } = setup();
    const tasks = openTasks(h);
    h.workspace.moveTab(tasks, 1);
    h.workspace.activateTab(a);

    h.workspace.closeTab(a);
    expect(shown(h)).toEqual({ local: tasks, shared: b });

    h.workspace.closeTab(tasks);
    expect(shown(h)).toEqual({ local: b, shared: b });
  });

  it('schliesst der gemeinsame Tab, während der Aufgaben-Tab angezeigt wird, rückt der gemeinsame auf seinen Nachbarn', () => {
    const { h, a, b } = setup();
    const tasks = openTasks(h);

    h.workspace.closeTab(a);

    expect(shown(h)).toEqual({ local: tasks, shared: b });
  });

  it('nur noch der Aufgaben-Tab: kein gemeinsamer Tab; ein neuer Tab wird es', () => {
    const { h, a, b, c } = setup();
    const tasks = openTasks(h);

    h.workspace.closeTabs([a, b, c]);
    expect(shown(h)).toEqual({ local: tasks, shared: null });

    const d = h.workspace.createTab();
    expect(shown(h)).toEqual({ local: d, shared: d });
  });

  describe('Neustart', () => {
    it('mit angezeigtem Aufgaben-Tab: Er ist wieder angezeigt, und der gemeinsame Tab ist der von vorher', async () => {
      const { h, b } = setup();
      h.workspace.activateTab(b);
      const tasks = openTasks(h);

      expect(h.storedState()).toMatchObject({ activeTabId: tasks, sharedActiveTabId: b });
      await h.restart();

      expect(shown(h)).toEqual({ local: tasks, shared: b });
      h.workspace.activateTab(b);
      expect(shown(h)).toEqual({ local: b, shared: b });
    });

    it('ohne angezeigten Aufgaben-Tab steht der gemeinsame Tab nicht eigens im gespeicherten Zustand', () => {
      const { h, c } = setup();
      const tasks = openTasks(h);
      h.workspace.activateTab(c);

      expect(h.storedState().activeTabId).toBe(c);
      expect(h.storedState()).not.toHaveProperty('sharedActiveTabId');
      expect(h.tabs().map((t) => t.id)).toContain(tasks);
    });

    it.each([
      ['fehlt', undefined],
      ['unbekannt', 'gibt-es-nicht'],
      ['der Aufgaben-Tab selbst', 't'],
      ['keine Zeichenkette', 42],
    ])('wird tolerant gelesen: Ist der gespeicherte gemeinsame Tab %s, gilt der erste andere Tab', (_label, shared) => {
      const h = startWorkspace({
        homeDir: HOME,
        state: {
          version: 2,
          tabs: [
            { id: 'x', name: 'x', shellId: 'cmd', startCwd: HOME },
            { id: 't', name: 'Aufgaben', shellId: 'cmd', startCwd: HOME, special: 'tasks' },
            { id: 'y', name: 'y', shellId: 'cmd', startCwd: HOME },
          ],
          activeTabId: 't',
          sharedActiveTabId: shared,
        },
      });

      expect(shown(h)).toEqual({ local: 't', shared: 'x' });
    });

    it('übergeht den gespeicherten gemeinsamen Tab, wenn nicht der Aufgaben-Tab angezeigt war', () => {
      const h = startWorkspace({
        homeDir: HOME,
        state: {
          version: 2,
          tabs: [
            { id: 'x', name: 'x', shellId: 'cmd', startCwd: HOME },
            { id: 'y', name: 'y', shellId: 'cmd', startCwd: HOME },
          ],
          activeTabId: 'y',
          sharedActiveTabId: 'x',
        },
      });

      expect(shown(h)).toEqual({ local: 'y', shared: 'y' });
    });

    it('ohne einen anderen Tab als den Aufgaben-Tab gibt es keinen gemeinsamen', () => {
      const h = startWorkspace({
        homeDir: HOME,
        state: {
          version: 2,
          tabs: [{ id: 't', name: 'Aufgaben', shellId: 'cmd', startCwd: HOME, special: 'tasks' }],
          activeTabId: 't',
        },
      });

      expect(shown(h)).toEqual({ local: 't', shared: null });
    });

    it('eine ältere THub (0.3.1) liest den Zustand weiter und zeigt den Aufgaben-Tab', () => {
      const { h, b } = setup();
      h.workspace.activateTab(b);
      const tasks = openTasks(h);

      // Der Leser von THub 0.3.1, unverändert: Das unbekannte Feld übergeht er.
      const old = readStateLikeThub031(JSON.parse(JSON.stringify(h.storedState())), { homeDir: HOME, defaultShellId: 'pwsh' });

      expect(old.migrated).toBe(false);
      expect(old.state.activeTabId).toBe(tasks);
      expect(old.state).not.toHaveProperty('sharedActiveTabId');
    });
  });

  describe('angeschaut, ohne Gast', () => {
    it('Aufgaben-Tab offen: Claude im gemeinsamen Tab wird fertig, der Hinweis kommt; zurück im Tab ist er angeschaut', async () => {
      const h = await startWorkspaceWithApi({ homeDir: HOME });
      const first = h.activeTab()!.id;
      h.showAllViews();
      h.workspace.windowForeground(true);
      h.workspace.windowVisible(true);
      const claude = await ClaudeTab.launch(h, first);
      const tasks = openTasks(h);
      expect(shown(h)).toEqual({ local: tasks, shared: first });

      await claude.answer();

      expect(claude.toast()).toMatchObject({ kind: 'finished' });
      expect(claude.status()).toBe('finished');

      h.workspace.activateTab(first);
      expect(claude.toast()).toBeUndefined();
      expect(claude.status()).toBe('idle');
    });
  });
});
