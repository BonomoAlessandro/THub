import fs from 'node:fs';
import path from 'node:path';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { closedGroups, folderGroups, rootGroups, type PaletteGroup } from '../../src/renderer/palette/paletteEntries';
import { runShortcut, takesSharedKey } from '../../src/renderer/commands';
import type { MenuEntry } from '../../src/renderer/popup/Menu';
import { resolveShortcut } from '../../src/renderer/shortcuts';
import { groupListEntries, groupMenuEntries } from '../../src/renderer/tabs/groupMenu';
import { newTabMenuEntries } from '../../src/renderer/tabs/newTabMenu';
import { tabMenuEntries } from '../../src/renderer/tabs/tabMenu';
import { ReminderBatchToastCard } from '../../src/renderer/toasts/ReminderCards';
import { ClaudeErrorToastCard, ErrorToastCard, TaskDeletedToastCard } from '../../src/renderer/toasts/Toasts';
import type { TerminalView } from '../../src/renderer/terminal/TerminalView';
import {
  addTerminalView,
  computersWithViews,
  deliverToTerminals,
  focusTerminal,
  removeTerminalView,
  terminalViews,
} from '../../src/renderer/terminal/terminalViews';
import type { GroupSnapshot, TabSnapshot, THubApi, WorkspaceCommand } from '../../src/shared/types';
import { clearTerminalViews, fakeComputer, type FakeComputer } from '../support/fakeComputer';

// Die Oberfläche bekommt ihren Rechner hineingereicht (Ticket 60): Was Tabs zeigt oder bedient, benutzt nicht mehr die
// eine globale Schnittstelle `window.thub`. Geprüft an den Quelldateien und mit zwei nachgemachten Rechnern
// nebeneinander, deren Tabs dieselben Kennungen haben: Befehle aus Menüs, Palette und Tastenkürzeln gehen an den
// Rechner, dessen Tabs gezeigt werden, Ausgabe nur an die Ansichten ihres Rechners, und jeder Hinweis schickt seine
// Befehle an den Rechner, von dem er stammt. Ein entfernter Rechner hat weder „Ordner im Explorer öffnen“ noch „Ordner
// wählen …“; das Verzeichnis der Ansichten legt beim Lesen nichts an. Was immer zum eigenen Rechner gehört
// (Schriftgrösse, Aufgaben), geht weiter über `window.thub`; es ist hier nachgemacht und zeichnet auf.

const viaWindow: WorkspaceCommand[] = [];
vi.stubGlobal('window', { thub: { send: (command) => void viaWindow.push(command) } satisfies Partial<THubApi> });

const RENDERER = path.resolve(__dirname, '..', '..', 'src', 'renderer');

/**
 * Was Tabs zeigt oder bedient (Ticket 60, „Was gebaut wird“, Punkt 3), dazu der Hook mit dem Zustand pro Rechner: Ordner
 * ganz, Dateien einzeln.
 */
const TAB_MODULES = [
  // Tab-Leiste und Seitenleiste (Ticket 77; seit Ticket 80 wählbar) samt Menüs für Tab, Gruppe und neuen Tab, Rückfrage vor dem Schliessen
  'tabs',
  // Befehle und Tastenkürzel zu Tabs
  'commands.ts',
  'shortcuts.ts',
  // Befehlspalette
  'palette',
  // Terminal-Fläche und Terminal-Ansicht
  'terminal',
  // Verbrauchsbalken und das Konto darin, auch im Fuss der Seitenleiste
  'usage',
  // Hinweise zu Tabs und die übrigen Karten im selben Stapel; die Erinnerungen oben rechts (Ticket 73)
  'toasts/Toasts.tsx',
  'toasts/ReminderCards.tsx',
  'toasts/TopColumn.tsx',
  'toasts/useStackPlacement.ts',
  // Gleichstand mit dem Kern eines Rechners
  'useWorkspace.ts',
];

/** Die Quelldateien eines Ordners (samt Unterordnern) oder die Datei selbst. */
function sources(entry: string): string[] {
  const full = path.join(RENDERER, entry);
  if (!fs.statSync(full).isDirectory()) return [full];
  return fs
    .readdirSync(full, { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.tsx?$/.test(name))
    .map((name) => path.join(full, name));
}

function tab(id: string, name: string, overrides: Partial<TabSnapshot> = {}): TabSnapshot {
  return {
    id,
    name,
    shellId: 'cmd',
    shellName: 'Eingabeaufforderung',
    cwd: `C:\\dev\\${name}`,
    process: 'running',
    kind: 'terminal',
    status: 'idle',
    paused: false,
    ...overrides,
  };
}

/** Zwei Rechner mit denselben Kennungen für Tabs und Gruppe, aber anderen Namen. */
const HOME = fakeComputer('zuhause');
const NOTEBOOK = fakeComputer('notebook');
const TABS: Record<string, TabSnapshot[]> = {
  zuhause: [tab('t1', 'api'), tab('t2', 'web', { groupId: 'g1' }), tab('t3', 'db', { groupId: 'g1' })],
  notebook: [tab('t1', 'build'), tab('t2', 'docs', { groupId: 'g1' }), tab('t3', 'notes', { groupId: 'g1' })],
};
const GROUP: GroupSnapshot = { id: 'g1', name: 'Gruppe', tabIds: ['t2', 't3'], selectedTabId: 't2', status: 'idle', dot: 'none' };

function item(entries: MenuEntry[], label: string): Extract<MenuEntry, { kind: 'item' }> {
  const found = entries.find((e) => e.kind === 'item' && e.label === label);
  if (!found || found.kind !== 'item') throw new Error(`Kein Eintrag „${label}“`);
  return found;
}

function paletteItem(groups: PaletteGroup[], label: string) {
  const found = groups.flatMap((g) => g.items).find((i) => i.label === label);
  if (!found?.run) throw new Error(`Kein Befehl „${label}“`);
  return found;
}

/** Die Palette über den Tabs dieses Rechners, mit `t1` aktiv. */
function palette(computer: FakeComputer): PaletteGroup[] {
  return rootGroups({
    computer,
    tabs: TABS[computer.id],
    groups: [GROUP],
    activeTabId: 't1',
    startRename: vi.fn(),
    startRenameGroup: vi.fn(),
    openSettings: vi.fn(),
    openShortcuts: vi.fn(),
    keepAwake: { on: false, mode: 'system' },
    tabLayout: 'tabbar',
  });
}

/** Ein Tastenkürzel, während die Oberfläche die Tabs dieses Rechners zeigt und `t1` aktiv ist. */
function shortcut(computer: FakeComputer, code: string, keyText = 'x', shiftKey = true): void {
  const action = resolveShortcut({ code, key: keyText, ctrlKey: true, shiftKey, altKey: false, metaKey: false });
  if (!action) throw new Error(`${code} ist kein Kürzel`);
  runShortcut(action, { computer, activeTabId: 't1', startRename: vi.fn(), openPalette: vi.fn() });
}

/** Eine Ansicht ohne Fenster, die aufzeichnet, was sie bekommt. */
function fakeView(content: string) {
  const got: string[] = [];
  const view = {
    got,
    write: (data: string) => void got.push(`write ${data}`),
    markExited: (code: number) => void got.push(`exit ${code}`),
    notice: (level: string, text: string) => void got.push(`notice ${level} ${text}`),
    restoreHistory: (saved: string) => void got.push(`restore ${saved}`),
    serializeHistory: async () => content,
    focus: () => void got.push('focus'),
    copySelection: async () => void got.push('copy'),
    paste: async () => void got.push('paste'),
  };
  return view;
}

beforeEach(() => {
  for (const computer of [HOME, NOTEBOOK]) {
    computer.sent.length = 0;
    clearTerminalViews(computer);
  }
  viaWindow.length = 0;
});

describe('kein window.thub, wo Tabs gezeigt oder bedient werden', () => {
  it('die Quelldateien nennen window.thub nicht', () => {
    const files = TAB_MODULES.flatMap(sources);
    const names = files.map((f) => path.basename(f));
    // Die Liste greift: Die wichtigsten Module sind darin.
    for (const name of ['TabBar.tsx', 'Sidebar.tsx', 'SideFooter.tsx', 'tabMenu.tsx', 'groupMenu.tsx', 'newTabMenu.tsx', 'CloseDialog.tsx']) {
      expect(names).toContain(name);
    }
    for (const name of ['Palette.tsx', 'paletteEntries.ts', 'TerminalArea.tsx', 'TerminalView.ts', 'UsageBar.tsx', 'AccountSwitcher.tsx']) {
      expect(names).toContain(name);
    }
    const withGlobal = files.filter((f) => /window\s*(\.|\[\s*['"`])\s*thub\b/.test(fs.readFileSync(f, 'utf8')));
    expect(withGlobal.map((f) => path.relative(RENDERER, f))).toEqual([]);
  });
});

describe('zwei Rechner nebeneinander: Befehle gehen an den, dessen Tabs gezeigt werden', () => {
  for (const [shown, other] of [
    [HOME, NOTEBOOK],
    [NOTEBOOK, HOME],
  ] as const) {
    describe(`gezeigt: ${shown.id}`, () => {
      /** Führt aus und liefert, was beim gezeigten Rechner ankam; beim anderen und über `window.thub` kommt nichts an. */
      async function sentBy(run: () => unknown): Promise<WorkspaceCommand[]> {
        await run();
        await Promise.resolve();
        expect(other.sent).toEqual([]);
        expect(viaWindow).toEqual([]);
        return [...shown.sent];
      }

      it('Tab-Menü: Duplizieren, In Gruppe, Schliessen, Andere Tabs schliessen', async () => {
        const entries = tabMenuEntries(shown, TABS[shown.id][0], [GROUP], vi.fn());
        expect(
          await sentBy(() => {
            item(entries, 'Duplizieren').run();
            item(entries, 'In Gruppe „Gruppe“').run();
            item(entries, 'Schliessen').run();
            item(entries, 'Andere Tabs schliessen').run();
          }),
        ).toEqual([
          { type: 'duplicateTab', tabId: 't1' },
          { type: 'moveTabToGroup', tabId: 't1', groupId: 'g1' },
          { type: 'requestClose', tabIds: ['t1'] },
          { type: 'closeOtherTabs', tabId: 't1' },
        ]);
      });

      it('Menü und Liste der Gruppe, Pfeil-Menü für einen neuen Tab', async () => {
        const groupMenu = groupMenuEntries(shown, GROUP, vi.fn());
        const groupList = groupListEntries(shown, GROUP, TABS[shown.id], 't1', vi.fn());
        const newTab = newTabMenuEntries(shown, [{ id: 'cmd', name: 'Eingabeaufforderung' }], 'cmd', [
          { path: 'C:\\dev', name: 'dev' },
        ]);
        expect(
          await sentBy(() => {
            item(groupMenu, 'Gruppe schliessen').run();
            item(groupList, TABS[shown.id][2].name).run();
            item(newTab, 'Eingabeaufforderung').run();
            item(newTab, 'dev').run();
          }),
        ).toEqual([
          { type: 'closeGroup', groupId: 'g1' },
          { type: 'activateTab', tabId: 't3' },
          { type: 'createTab', shellId: 'cmd' },
          { type: 'createTab', cwd: 'C:\\dev' },
        ]);
      });

      it('Palette: ein Tab, Neues Terminal, Tab schliessen, ein Ordner, ein geschlossener Tab', async () => {
        const groups = palette(shown);
        const tabEntry = groups[0].items.find((i) => i.id === 'tab:t3')!;
        const folder = folderGroups(shown, [{ path: 'C:\\dev', name: 'dev' }])[0].items[0];
        const closed = closedGroups(shown, [
          { id: 'x', name: 'alt', kind: 'terminal', shellName: 'cmd', cwd: 'C:\\alt', closedAt: 1 },
        ])[0].items[0];
        expect(tabEntry.label).toBe(`Gruppe › ${TABS[shown.id][2].name}`);
        expect(
          await sentBy(() => {
            tabEntry.run!();
            paletteItem(groups, 'Neues Terminal').run!();
            paletteItem(groups, 'Tab schliessen').run!();
            folder.run!();
            closed.run!();
          }),
        ).toEqual([
          { type: 'activateTab', tabId: 't3' },
          { type: 'createTab' },
          { type: 'requestClose', tabIds: ['t1'] },
          { type: 'createTab', cwd: 'C:\\dev' },
          { type: 'reopenClosedTab', tabId: 'x' },
        ]);
      });

      it('Tastenkürzel: Ctrl+Shift+T, Ctrl+Shift+W, Ctrl+Shift+Z, Ctrl+Tab, Ctrl+2', async () => {
        expect(
          await sentBy(() => {
            shortcut(shown, 'KeyT');
            shortcut(shown, 'KeyW');
            shortcut(shown, 'KeyZ', 'Z');
            shortcut(shown, 'Tab', 'Tab', false);
            shortcut(shown, 'Digit2', '2', false);
          }),
        ).toEqual([
          { type: 'createTab' },
          { type: 'requestClose', tabIds: ['t1'] },
          { type: 'reopenClosedTab' },
          { type: 'activateRelativeTab', offset: 1 },
          { type: 'activateTabAt', index: 1 },
        ]);
      });

      it('Schriftgrösse und Aufgaben bleiben beim eigenen Rechner, auch über Kürzel und Palette', async () => {
        shortcut(shown, 'NumpadAdd', '+', false);
        paletteItem(palette(shown), 'Aufgaben öffnen').run!();
        await Promise.resolve();
        expect(shown.sent).toEqual([]);
        expect(other.sent).toEqual([]);
        expect(viaWindow).toEqual([{ type: 'stepFontSize', step: 1 }, { type: 'openTasks' }]);
      });

      it('Kopieren und Einfügen über Kürzel gehen an die Ansicht des gezeigten Rechners', () => {
        const mine = fakeView('');
        const theirs = fakeView('');
        addTerminalView(shown, 't1', mine as unknown as TerminalView);
        addTerminalView(other, 't1', theirs as unknown as TerminalView);
        shortcut(shown, 'KeyC');
        shortcut(shown, 'KeyV');
        expect(mine.got).toEqual(['copy', 'paste']);
        expect(theirs.got).toEqual([]);
      });
    });
  }
});

describe('zwei Ansichten mit derselben Tab-Kennung auf verschiedenen Rechnern', () => {
  function views() {
    const home = fakeView('Inhalt zuhause');
    const notebook = fakeView('Inhalt notebook');
    addTerminalView(HOME, 't1', home as unknown as TerminalView);
    addTerminalView(NOTEBOOK, 't1', notebook as unknown as TerminalView);
    return { home, notebook };
  }

  it('jede bekommt nur Ausgabe, Ende, Hinweise und Verlauf ihres Rechners', () => {
    const { home, notebook } = views();
    deliverToTerminals(HOME, { type: 'restoreHistory', tabId: 't1', content: 'alt zuhause', savedAt: 1 });
    deliverToTerminals(NOTEBOOK, { type: 'output', tabId: 't1', data: 'vom notebook' });
    deliverToTerminals(HOME, { type: 'output', tabId: 't1', data: 'von zuhause' });
    deliverToTerminals(NOTEBOOK, { type: 'notice', tabId: 't1', level: 'error', text: 'Fehler notebook' });
    deliverToTerminals(HOME, { type: 'exit', tabId: 't1', exitCode: 3 });

    expect(home.got).toEqual(['restore alt zuhause', 'write von zuhause', 'exit 3']);
    expect(notebook.got).toEqual(['write vom notebook', 'notice error Fehler notebook']);
  });

  it('den angeforderten Verlauf bekommt der Rechner, der ihn angefordert hat, mit dem Inhalt seiner Ansicht', async () => {
    views();
    expect(deliverToTerminals(NOTEBOOK, { type: 'requestHistory', tabIds: ['t1'] })).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(NOTEBOOK.sent).toEqual([{ type: 'saveHistory', tabId: 't1', content: 'Inhalt notebook' }]);
    expect(HOME.sent).toEqual([]);
  });

  it('der Fokus geht an die Ansicht des genannten Rechners', () => {
    const { home, notebook } = views();
    focusTerminal(NOTEBOOK, 't1');
    expect(notebook.got).toEqual(['focus']);
    expect(home.got).toEqual([]);
  });

  it('andere Ereignisse gehören nicht den Terminals', () => {
    views();
    expect(deliverToTerminals(HOME, { type: 'groupCreated', groupId: 'g1' })).toBe(false);
  });
});

describe('ein entfernter Rechner', () => {
  const REMOTE = fakeComputer('zuhause', { remote: true });
  const labels = (entries: MenuEntry[]) => entries.flatMap((e) => (e.kind === 'item' ? [e.label] : []));

  it('das Tab-Menü hat kein „Ordner im Explorer öffnen“, „Pfad kopieren“ bleibt', () => {
    const remote = labels(tabMenuEntries(REMOTE, tab('t1', 'api'), [], vi.fn()));
    const own = labels(tabMenuEntries(HOME, tab('t1', 'api'), [], vi.fn()));
    expect(remote).not.toContain('Ordner im Explorer öffnen');
    expect(remote).toContain('Pfad kopieren');
    expect(own).toEqual(expect.arrayContaining(['Ordner im Explorer öffnen', 'Pfad kopieren']));
  });

  it('kein „Ordner wählen …“ im Pfeil-Menü und in der Palette, die zuletzt benutzten Ordner bleiben', () => {
    const dirs = [{ path: 'C:\\dev', name: 'dev' }];
    const shells = [{ id: 'cmd', name: 'Eingabeaufforderung' }];
    expect(labels(newTabMenuEntries(REMOTE, shells, 'cmd', dirs))).toEqual(['Eingabeaufforderung', 'dev']);
    expect(folderGroups(REMOTE, dirs)[0].items.map((i) => i.label)).toEqual(['dev']);
    expect(labels(newTabMenuEntries(HOME, shells, 'cmd', dirs))).toEqual(['Eingabeaufforderung', 'dev', 'Ordner wählen …']);
    expect(folderGroups(HOME, dirs)[0].items.map((i) => i.label)).toEqual(['dev', 'Ordner wählen …']);
  });
});

describe('jeder Hinweis schickt seine Befehle an den Rechner, von dem er stammt', () => {
  /** Die Elemente eines Markups (ohne zu zeichnen), deren Klasse `className` enthält. */
  function withClass(node: ReactNode, className: string): ReactElement<Record<string, (...args: unknown[]) => void>>[] {
    if (Array.isArray(node)) return node.flatMap((child) => withClass(child, className));
    if (!isValidElement<{ className?: string; children?: ReactNode }>(node)) return [];
    const own = node.props.className?.split(' ').includes(className) ? [node as ReactElement<never>] : [];
    return [...own, ...withClass(node.props.children, className)];
  }

  /** Die Karte als Element, ohne zu zeichnen; die Karten haben keine Hooks. */
  function card<P>(component: (props: P) => ReactNode, props: P) {
    return component(props);
  }

  const click = { stopPropagation: () => undefined };

  it('Fehler beim Wachhalten, „gelöscht“, Sammelhinweis und API-Fehler', () => {
    const error = card(ErrorToastCard, {
      computer: NOTEBOOK,
      toast: { id: 'e1', kind: 'keepAwakeError', failure: { action: 'on', reason: 'other' } },
      leaving: false,
      onLeft: vi.fn(),
    });
    withClass(error, 'toast')[0].props.onClick();

    const deleted = card(TaskDeletedToastCard, {
      computer: NOTEBOOK,
      toast: { id: 'd1', kind: 'taskDeleted', taskId: 'a1', title: 'x', countdown: { totalMs: 8000, remainingMs: 8000, running: true } },
      leaving: false,
      onLeft: vi.fn(),
    });
    withClass(deleted, 'toast')[0].props.onMouseEnter();
    withClass(deleted, 't-action')[0].props.onClick();
    withClass(deleted, 't-close')[0].props.onClick();

    const batch = card(ReminderBatchToastCard, {
      computer: NOTEBOOK,
      toast: { id: 'r1', kind: 'reminderBatch', count: 2, titles: ['a', 'b'], missed: false },
      leaving: false,
      onLeft: vi.fn(),
    });
    withClass(batch, 't-action')[0].props.onClick();

    const claudeError = card(ClaudeErrorToastCard, {
      computer: NOTEBOOK,
      toast: { id: 'c1', tabId: 't1', kind: 'claudeError', error: { kind: 'overloaded', message: 'x' } },
      tabName: 'api',
      active: false,
      leaving: false,
      onLeft: vi.fn(),
    });
    withClass(claudeError, 'toast')[0].props.onClick();
    withClass(claudeError, 't-close')[0].props.onClick(click);

    expect(NOTEBOOK.sent).toEqual([
      { type: 'dismissToast', toastId: 'e1' },
      { type: 'holdToast', toastId: 'd1', hold: true },
      { type: 'taskRestore', taskId: 'a1' },
      { type: 'dismissToast', toastId: 'd1' },
      { type: 'reminderAction', toastId: 'r1', action: 'open' },
      { type: 'openToast', toastId: 'c1' },
      { type: 'dismissToast', toastId: 'c1' },
    ]);
    expect(HOME.sent).toEqual([]);
    expect(viaWindow).toEqual([]);
  });
});

describe('Verzeichnis der Ansichten', () => {
  const FREMD = fakeComputer('fremd');

  it('Lesen legt für einen Rechner ohne Ansichten nichts an', async () => {
    expect(computersWithViews()).toEqual([]);
    expect(terminalViews(FREMD).size).toBe(0);
    focusTerminal(FREMD, 't1');
    const workspace = { tabs: [tab('t1', 'api')], activeTabId: 't1', shells: [], defaultShellId: 'cmd' };
    expect(takesSharedKey(FREMD, { type: 'copy' }, workspace)).toBe(false);
    deliverToTerminals(FREMD, { type: 'output', tabId: 't1', data: 'x' });
    deliverToTerminals(FREMD, { type: 'requestHistory', tabIds: ['t1'] });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(FREMD.sent).toEqual([]);
    expect(computersWithViews()).toEqual([]);
  });

  it('mit der letzten Ansicht verschwindet das Verzeichnis des Rechners', () => {
    addTerminalView(FREMD, 't1', fakeView('') as unknown as TerminalView);
    addTerminalView(FREMD, 't2', fakeView('') as unknown as TerminalView);
    expect(computersWithViews()).toEqual(['fremd']);
    removeTerminalView(FREMD, 't1');
    expect(computersWithViews()).toEqual(['fremd']);
    removeTerminalView(FREMD, 't2');
    expect(computersWithViews()).toEqual([]);
    expect(terminalViews(FREMD).size).toBe(0);
  });
});
