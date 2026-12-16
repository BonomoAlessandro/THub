import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MenuEntry } from '../../src/renderer/popup/Menu';
import type { PaletteContext, PaletteGroup } from '../../src/renderer/palette/paletteEntries';
import type { KeyInput } from '../../src/renderer/shortcuts';
import type { GroupSnapshot, TabSnapshot, THubApi, WorkspaceCommand } from '../../src/shared/types';
import { fakeComputer } from '../support/fakeComputer';

// Der Aufgaben-Tab in der Oberfläche (Ticket 44): „Aufgaben öffnen“ in der Befehlspalette und als Tastenkürzel, die
// Befehle, die beim Aufgaben-Tab fehlen (Umbenennen, Gruppen, Duplizieren), der Knopf in der Titelleiste und das Symbol
// des Tabs als Markup, dazu die Rechnung der Trennlinie. Ohne Fenster: Der Rechner, dessen Tabs die Oberfläche zeigt, und
// `window.thub` sind nachgemacht und zeichnen die Befehle an den Kern auf.

const sent: WorkspaceCommand[] = [];
const fakeApi: Partial<THubApi> = {
  send: (command) => void sent.push(command),
  loadRecentDirs: async () => [],
  loadClosedTabs: async () => [],
};
vi.stubGlobal('window', { thub: fakeApi });
/** Der Rechner, dessen Tabs die Oberfläche zeigt (Ticket 60); seine Befehle stehen mit denen von `window.thub` in `sent`. */
const computer = fakeComputer('own', { onSend: (command) => void sent.push(command) });

// Erst jetzt laden; `window.thub` ist ab hier nachgemacht.
const { rootGroups } = await import('../../src/renderer/palette/paletteEntries');
const { runShortcut } = await import('../../src/renderer/commands');
const { resolveShortcut, shortcutOverview, comboText } = await import('../../src/renderer/shortcuts');
const { tabMenuEntries } = await import('../../src/renderer/tabs/tabMenu');
const { TabIcon } = await import('../../src/renderer/tabs/TabIcon');
const { TasksButton } = await import('../../src/renderer/tasks/TasksButton');
const { claudeWidthAt, MIN_CLAUDE_PX, MIN_OVERVIEW_PX } = await import('../../src/renderer/tasks/tasksLayout');

function tab(id: string, name: string, overrides: Partial<TabSnapshot> = {}): TabSnapshot {
  return {
    id,
    name,
    shellId: 'pwsh',
    shellName: 'PowerShell 7',
    cwd: `C:\\dev\\${name}`,
    process: 'running',
    kind: 'terminal',
    status: 'idle',
    paused: false,
    ...overrides,
  };
}

const TASKS = tab('t', 'Aufgaben', { special: 'tasks', kind: 'claude', cwd: 'D:\\THub\\aufgaben' });
const TABS = [tab('a', 'api', { groupId: 'g' }), tab('w', 'web'), TASKS];
const GROUP: GroupSnapshot = { id: 'g', name: 'Kunde X', tabIds: ['a'], selectedTabId: 'a', status: 'idle', dot: 'none' };

function palette(activeTabId: string | null): PaletteGroup[] {
  const ctx: PaletteContext = {
    computer,
    tabs: TABS,
    groups: [GROUP],
    activeTabId,
    startRename: vi.fn(),
    startRenameGroup: vi.fn(),
    openSettings: vi.fn(),
    openShortcuts: vi.fn(),
    keepAwake: { on: false, mode: 'system' },
    tabLayout: 'tabbar',
  };
  return rootGroups(ctx);
}

function commandLabels(groups: PaletteGroup[]): string[] {
  return groups.find((g) => g.title === 'Befehle')!.items.map((i) => i.label);
}

function menuLabels(entries: MenuEntry[]): string[] {
  return entries.map((e) => (e.kind === 'item' ? e.label : e.kind === 'separator' ? '—' : e.label));
}

/** Ein Tastendruck wie im Browser: Tastenposition, erzeugtes Zeichen und Zusatztasten. */
function key(code: string, produced: string, mods: Partial<KeyInput> = {}): KeyInput {
  return { code, key: produced, ctrlKey: true, shiftKey: true, altKey: false, metaKey: false, ...mods };
}

beforeEach(() => {
  sent.length = 0;
});

describe('Aufgaben öffnen', () => {
  it('steht in der Befehlspalette mit dem Kürzel und öffnet den Aufgaben-Tab', () => {
    for (const active of ['w', 't', null]) {
      const item = palette(active)
        .flatMap((g) => g.items)
        .find((i) => i.label === 'Aufgaben öffnen');
      expect(item).toMatchObject({ icon: 'tasks', hint: 'Ctrl+Shift+A' });
      sent.length = 0;
      item!.run!();
      expect(sent).toEqual([{ type: 'openTasks' }]);
    }
  });

  it.each([
    ['US- und Schweizer Tastatur', key('KeyA', 'A')],
    ['ohne Grossbuchstaben (Feststelltaste)', key('KeyA', 'a')],
    ['französische Tastatur: A liegt auf Q', key('KeyQ', 'A')],
    ['russische Tastatur: Position wie auf der US-Tastatur', key('KeyA', 'Ф')],
  ])('Ctrl+Shift+A: %s', (_name, input) => {
    expect(resolveShortcut(input)).toEqual({ type: 'openTasks' });
  });

  it('Ctrl+A ohne Shift und Ctrl+Shift+Q auf der US-Tastatur bleiben beim Terminal', () => {
    expect(resolveShortcut(key('KeyA', 'a', { shiftKey: false }))).toBeNull();
    expect(resolveShortcut(key('KeyQ', 'Q'))).toBeNull();
  });

  it('das Kürzel schickt „Aufgaben öffnen“ an den Kern', () => {
    runShortcut({ type: 'openTasks' }, { computer, activeTabId: 'w', startRename: vi.fn(), openPalette: vi.fn() });
    expect(sent).toEqual([{ type: 'openTasks' }]);
  });

  it('steht in der Übersicht der Tastenkürzel', () => {
    const rows = shortcutOverview().flatMap((s) => s.shortcuts);
    const row = rows.find((r) => r.shortcut.label === 'Aufgaben öffnen');
    expect(row?.combos.map(comboText)).toEqual(['Ctrl+Shift+A']);
  });
});

describe('fester Aufgaben-Tab', () => {
  it('in der Palette fehlen bei aktivem Aufgaben-Tab „Tab umbenennen“ und „Neue Gruppe“', () => {
    expect(commandLabels(palette('w'))).toEqual(expect.arrayContaining(['Tab umbenennen', 'Neue Gruppe']));

    const labels = commandLabels(palette('t'));
    expect(labels).not.toContain('Tab umbenennen');
    expect(labels).not.toContain('Neue Gruppe');
    expect(labels).toEqual(expect.arrayContaining(['Tab schliessen', 'Andere Tabs schliessen', 'Aufgaben öffnen']));
  });

  it('das Rechtsklick-Menü hat kein Umbenennen, keine Gruppen-Einträge und kein Duplizieren', () => {
    const rename = vi.fn();
    const entries = tabMenuEntries(computer, TASKS, [GROUP], rename);

    expect(menuLabels(entries)).toEqual([
      'Ordner im Explorer öffnen',
      'Pfad kopieren',
      '—',
      'Schliessen',
      'Andere Tabs schliessen',
    ]);
    // Ein gewöhnlicher Tab hat sie weiter.
    expect(menuLabels(tabMenuEntries(computer, TABS[1], [GROUP], rename))).toEqual(
      expect.arrayContaining(['Umbenennen', 'Duplizieren', 'Neue Gruppe', 'In Gruppe „Kunde X“']),
    );
  });

  it('der Aufgaben-Tab trägt ruhend das Symbol des Knopfs, sonst den Status wie ein Claude-Tab', () => {
    const idle = renderToStaticMarkup(createElement(TabIcon, { kind: 'claude', status: 'idle', special: 'tasks' }));
    const claudeIdle = renderToStaticMarkup(createElement(TabIcon, { kind: 'claude', status: 'idle' }));
    expect(idle).toContain('<circle');
    expect(idle).not.toBe(claudeIdle);

    const working = renderToStaticMarkup(createElement(TabIcon, { kind: 'claude', status: 'working', special: 'tasks' }));
    expect(working).toBe(renderToStaticMarkup(createElement(TabIcon, { kind: 'claude', status: 'working' })));
  });
});

describe('Knopf „Aufgaben“', () => {
  // Die Zahl prüft `tasksOverview.test.ts` (Ticket 45).
  const NOTHING_DUE = { overdue: 0, today: 0 };

  it('ein Knopf mit dem Haken im Kreis, ohne Zahl, solange nichts ansteht', () => {
    const html = renderToStaticMarkup(
      createElement(TasksButton, { active: false, due: NOTHING_DUE, onClick: vi.fn(), onHover: vi.fn() }),
    );

    expect(html).toMatch(/^<button[^>]* aria-label="Aufgaben"/);
    expect(html).toContain('<circle');
    expect(html).not.toMatch(/>\d+</);
    expect(html).not.toContain(' on"');
  });

  it('hervorgehoben, solange der Aufgaben-Tab angezeigt wird', () => {
    const html = renderToStaticMarkup(
      createElement(TasksButton, { active: true, due: NOTHING_DUE, onClick: vi.fn(), onHover: vi.fn() }),
    );

    expect(html).toContain('class="icon-btn tasks-btn on"');
    expect(html).toContain('aria-current="page"');
  });
});

describe('Trennlinie', () => {
  const area = { left: 100, right: 1100 };

  it('der Anteil von Claude ist der Abstand der Linie vom rechten Rand', () => {
    expect(claudeWidthAt(600, area)).toBe(0.5);
    expect(claudeWidthAt(700, area)).toBe(0.4);
  });

  it('beide Seiten bleiben so breit wie nötig', () => {
    expect(claudeWidthAt(1090, area)).toBe(MIN_CLAUDE_PX / 1000);
    expect(claudeWidthAt(120, area)).toBe(1 - MIN_OVERVIEW_PX / 1000);
  });

  it('in einem sehr breiten Fenster gelten die Grenzen von 0,15 und 0,85', () => {
    const wide = { left: 0, right: 4000 };
    expect(claudeWidthAt(3990, wide)).toBe(0.15);
    expect(claudeWidthAt(10, wide)).toBe(0.85);
  });

  it('reicht die Fläche nicht für beide Seiten, teilt sie sich hälftig', () => {
    expect(claudeWidthAt(100, { left: 0, right: 400 })).toBe(0.5);
  });
});
