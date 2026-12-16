import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { defaultAccountSettings } from '../../src/shared/accounts';
import { timeline } from '../../src/shared/timeline';
import type { GroupSnapshot, TabSnapshot, THubApi, WorkspaceCommand } from '../../src/shared/types';
import { fakeComputer } from '../support/fakeComputer';

// Steuern und Zuschauen in der Oberfläche (Ticket 67), ohne Fenster: der Balken in beiden Richtungen, der Aufgaben-Tab
// ohne Balken, die Menüs, die Palette und der Verbrauchsbalken eines entfernten Rechners ohne die Einträge, die dort
// fehlen, und die Kürzel beim Zuschauen. Menüs hängen sich sonst an `document.body`; hier zeichnen sie an Ort und Stelle.

vi.mock('react-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-dom')>();
  return { ...actual, createPortal: (node: ReactNode) => node };
});

const own: WorkspaceCommand[] = [];
vi.stubGlobal('document', { body: {}, activeElement: null });
vi.stubGlobal('window', {
  thub: { send: (command) => void own.push(command) } satisfies Partial<THubApi>,
});

const { ownControlBar, remoteControlBar, onDenied, RECLAIM_LABEL, TAKE_LABEL } = await import(
  '../../src/renderer/remote/controlText'
);
const { RemoteArea } = await import('../../src/renderer/remote/RemoteArea');
const { TerminalArea } = await import('../../src/renderer/terminal/TerminalArea');
const { tabMenuEntries } = await import('../../src/renderer/tabs/tabMenu');
const { newTabMenuEntries } = await import('../../src/renderer/tabs/newTabMenu');
const { rootGroups } = await import('../../src/renderer/palette/paletteEntries');
const { accountMenuItems, MANAGE_ACCOUNTS_LABEL } = await import('../../src/renderer/usage/usageAccount');
const { runShortcut } = await import('../../src/renderer/commands');

const HOME = 'a'.repeat(64);
const NOTEBOOK = { side: 'guest', guestId: 'b'.repeat(64), name: 'Notebook' } as const;
const OFFICE = { side: 'guest', guestId: 'c'.repeat(64), name: 'Büro' } as const;

function tab(id: string, name: string, overrides: Partial<TabSnapshot> = {}): TabSnapshot {
  return {
    id,
    name,
    shellId: 'cmd',
    shellName: 'cmd',
    cwd: `C:\\kunde\\${name}`,
    process: 'running',
    kind: 'terminal',
    status: 'idle',
    paused: false,
    ...overrides,
  };
}

const TABS = [tab('web', 'web'), tab('api', 'api', { groupId: 'g1' })];
const GROUP: GroupSnapshot = {
  id: 'g1',
  name: 'Kunde',
  tabIds: ['api'],
  selectedTabId: 'api',
  status: 'idle',
  dot: 'none',
};

/** Der sichtbare Text eines Markups. */
function text(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function labels(entries: { kind: string; label?: string }[]): string[] {
  return entries.flatMap((e) => (e.kind === 'item' && e.label ? [e.label] : []));
}

describe('Balken beim Zuschauen', () => {
  it('Wortlaut in beiden Richtungen; wer steuert, hat keinen', () => {
    expect(ownControlBar({ side: 'local' })).toBeNull();
    expect(ownControlBar(NOTEBOOK)).toEqual({ text: 'Wird von Notebook gesteuert', button: RECLAIM_LABEL });
    expect(remoteControlBar({ side: 'local' }, 'Zuhause', false)).toEqual({ text: 'Zuhause steuert', button: TAKE_LABEL });
    expect(remoteControlBar(OFFICE, 'Zuhause', false)).toEqual({ text: 'Büro steuert', button: TAKE_LABEL });
    expect(remoteControlBar(NOTEBOOK, 'Zuhause', true)).toBeNull();
    expect(RECLAIM_LABEL).toBe('Steuerung zurückholen');
    expect(TAKE_LABEL).toBe('Steuerung übernehmen');
  });

  it('am eigenen Rechner über dem Terminal, mit „Steuerung zurückholen“; der Aufgaben-Tab hat keinen', () => {
    const reclaim = vi.fn();
    const watched = { bar: ownControlBar(NOTEBOOK)!, onReclaim: reclaim };
    const render = (withTasks: boolean) =>
      renderToStaticMarkup(
        createElement(TerminalArea, {
          computer: fakeComputer('own'),
          tabs: withTasks ? [...TABS, tab('tasks', 'Aufgaben', { special: 'tasks', kind: 'claude' })] : TABS,
          activeTabId: withTasks ? 'tasks' : 'web',
          fontSize: 14,
          watched,
          tasks: withTasks
            ? {
                view: { groupBy: 'time', filter: null, showDone: false, claudeWidth: 0.4, claudeCollapsed: false },
                onChange: vi.fn(),
                timeline: timeline([], '09:00', Date.UTC(2026, 11, 10)),
                now: Date.UTC(2026, 11, 10),
                reminderTime: '09:00',
                lists: [],
                tasks: [],
                generalListId: null,
                actions: {
                  setDone: vi.fn(),
                  update: vi.fn(),
                  delete: vi.fn(),
                  renameList: vi.fn(),
                  recolorList: vi.fn(),
                  deleteList: vi.fn(),
                },
                overview: {
                  expandedTaskId: null,
                  toggle: vi.fn(),
                  show: vi.fn(),
                  collapse: vi.fn(),
                  reveal: null,
                  revealed: vi.fn(),
                  scrollTop: { current: 0 },
                },
              }
            : null,
        }),
      );
    const html = render(false);
    expect(html).toContain('class="terminal-card watched"');
    expect(html).toContain('class="control-bar"');
    expect(text(html)).toContain('Wird von Notebook gesteuert Steuerung zurückholen');
    const tasks = render(true);
    expect(tasks).not.toContain('control-bar');
    expect(tasks).not.toContain('Wird von Notebook gesteuert');
    // Ohne Gast kein Balken.
    const plain = renderToStaticMarkup(
      createElement(TerminalArea, { computer: fakeComputer('own'), tabs: TABS, activeTabId: 'web', fontSize: 14, tasks: null }),
    );
    expect(plain).not.toContain('control-bar');
  });

  it('beim entfernten Rechner „Zuhause steuert“ mit „Steuerung übernehmen“; nicht, wenn dieser steuert oder unterbrochen', () => {
    const view = {
      tabs: TABS,
      groups: [GROUP],
      activeTabId: 'web',
      sharedActiveTabId: 'web',
      controller: { side: 'local' } as const,
      settings: { claudeAccounts: defaultAccountSettings() },
      shells: [{ id: 'cmd', name: 'cmd' }],
      defaultShellId: 'cmd',
      usage: { tabs: {}, limits: {} },
      accountLogins: {},
    };
    const render = (bar: ReturnType<typeof remoteControlBar>, live = true) =>
      renderToStaticMarkup(
        createElement(RemoteArea, {
          name: 'Zuhause',
          view,
          shown: live ? { kind: 'live' } : { kind: 'interrupted', text: 'Verbindung unterbrochen, wird neu aufgebaut' },
          onBack: vi.fn(),
          bar,
          onTake: vi.fn(),
        }),
      );
    const watching = render(remoteControlBar({ side: 'local' }, 'Zuhause', false));
    expect(watching).toContain('remote-area watching');
    expect(text(watching)).toContain('Zuhause steuert Steuerung übernehmen');
    expect(text(render(remoteControlBar(OFFICE, 'Zuhause', false)))).toContain('Büro steuert');
    expect(render(remoteControlBar(NOTEBOOK, 'Zuhause', true))).not.toContain('control-bar');
    expect(render(remoteControlBar({ side: 'local' }, 'Zuhause', false), false)).not.toContain('control-bar');
  });
});

describe('Menüs, Palette und Verbrauchsbalken eines entfernten Rechners, den dieser steuert', () => {
  it('Rechtsklick-Menü wie lokal, ohne „Ordner im Explorer öffnen“', () => {
    const remote = fakeComputer(HOME, { remote: true });
    const remoteLabels = labels(tabMenuEntries(remote, TABS[0], [GROUP], vi.fn()));
    const ownLabels = labels(tabMenuEntries(fakeComputer('own'), TABS[0], [GROUP], vi.fn()));
    expect(ownLabels).toContain('Ordner im Explorer öffnen');
    expect(remoteLabels).toEqual(ownLabels.filter((l) => l !== 'Ordner im Explorer öffnen'));
    expect(remoteLabels).toEqual(expect.arrayContaining(['Umbenennen', 'Duplizieren', 'Pfad kopieren', 'Schliessen']));
  });

  it('Pfeil-Menü ohne „Ordner wählen …“; die zuletzt benutzten Ordner sind da', () => {
    const dirs = [{ path: 'C:\\kunde\\web', name: 'web' }];
    const shells = [{ id: 'cmd', name: 'cmd' }];
    const remote = labels(newTabMenuEntries(fakeComputer(HOME, { remote: true }), shells, 'cmd', dirs));
    const local = labels(newTabMenuEntries(fakeComputer('own'), shells, 'cmd', dirs));
    expect(local).toContain('Ordner wählen …');
    expect(remote).not.toContain('Ordner wählen …');
    expect(remote.join(' ')).toContain('web');
  });

  it('Palette mit den Tabs und ihren Befehlen, ohne „Ordner wählen …“ und „Ordner im Explorer öffnen“', () => {
    const groups = rootGroups({
      computer: fakeComputer(HOME, { remote: true }),
      tabs: TABS,
      groups: [GROUP],
      activeTabId: 'web',
      startRename: vi.fn(),
      startRenameGroup: vi.fn(),
      openSettings: vi.fn(),
      openShortcuts: vi.fn(),
      keepAwake: { on: false, mode: 'system' },
      tabLayout: 'tabbar',
      viewOnly: false,
      showOwn: vi.fn(),
      switchTargets: [],
      switchTo: vi.fn(),
    });
    const all = groups.flatMap((g) => g.items.map((i) => i.label));
    expect(groups.find((g) => g.title === 'Tabs')?.items.length).toBe(TABS.length);
    expect(all).toEqual(expect.arrayContaining(['Neues Terminal', 'Tab schliessen']));
    expect(all.some((l) => l.includes('Ordner wählen'))).toBe(false);
    expect(all.some((l) => l.includes('Explorer'))).toBe(false);
  });

  it('die Auswahl des Kontos ohne „Konten verwalten …“', () => {
    const accounts = { ...defaultAccountSettings(), extra: [{ id: 'k1', name: 'Arbeit', createdAt: 0 }] };
    const local = accountMenuItems(accounts, 'k1', {});
    const remote = accountMenuItems(accounts, 'k1', {}, { manage: false });
    expect(local.map((i) => i.kind)).toContain('manage');
    expect(remote.map((i) => i.kind)).toEqual(['account', 'account']);
    expect(JSON.stringify(remote)).not.toContain(MANAGE_ACCOUNTS_LABEL);
  });
});

describe('Kürzel beim Zuschauen', () => {
  it('was Tabs ändert, lässt den Balken aufleuchten; am eigenen Rechner gehen die Wechsel des Tabs an den Kern', () => {
    let flashes = 0;
    const stop = onDenied(() => flashes++);
    const ownComputer = fakeComputer('own');
    const ui = { computer: ownComputer, activeTabId: 'web', startRename: vi.fn(), openPalette: vi.fn(), viewOnly: true };
    runShortcut({ type: 'newTab' }, ui);
    runShortcut({ type: 'paste' }, ui);
    expect(flashes).toBe(2);
    expect(ownComputer.sent).toEqual([]);
    // Zuschauend erreicht und verlässt der eigene Rechner den Aufgaben-Tab auch mit den Kürzeln (Ticket 61).
    runShortcut({ type: 'nextTab' }, { ...ui, navigates: true });
    runShortcut({ type: 'tabAt', index: 2 }, { ...ui, navigates: true });
    expect(ownComputer.sent).toEqual([
      { type: 'activateRelativeTab', offset: 1 },
      { type: 'activateTabAt', index: 2 },
    ]);
    expect(flashes).toBe(2);
    // Beim entfernten Rechner, den dieser nicht steuert, nicht.
    const remote = fakeComputer(HOME, { remote: true });
    runShortcut({ type: 'nextTab' }, { ...ui, computer: remote });
    expect(remote.sent).toEqual([]);
    expect(flashes).toBe(3);
    // Steuert dieser Rechner, wie lokal.
    runShortcut({ type: 'newTab' }, { ...ui, computer: remote, viewOnly: false });
    expect(remote.sent).toEqual([{ type: 'createTab' }]);
    stop();
  });
});
