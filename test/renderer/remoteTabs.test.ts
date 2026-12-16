import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { defaultAccountSettings } from '../../src/shared/accounts';
import type { RemoteComputerEntry, RemoteComputersView } from '../../src/shared/remoteComputers';
import type { HostState } from '../../src/shared/remoteMachines';
import type { GroupSnapshot, TabSnapshot, THubApi, WorkspaceCommand } from '../../src/shared/types';
import type { KeyInput } from '../../src/renderer/shortcuts';
import { fakeComputer } from '../support/fakeComputer';

// Umschalter und Tabs eines entfernten Rechners (Ticket 65) ohne Fenster: reine Funktionen und Markup. Der Umschalter in
// jedem Zustand und mit Zählung, kein Umschalter ohne steuerbaren Rechner, `Ctrl+Shift+R` auf der Schweizer Tastatur,
// die Palette, das Rechtsklick-Menü nur mit „Pfad kopieren“, Kürzel, die beim nur Ansehen nichts tun, und die Fläche bei
// Unterbruch und entzogener Freigabe. Menüs hängen sich sonst an `document.body`; hier zeichnen sie an Ort und Stelle.

vi.mock('react-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-dom')>();
  return { ...actual, createPortal: (node: ReactNode) => node };
});

/** Was an den eigenen Rechner ging (über `window.thub`, nachgemacht). */
const own: WorkspaceCommand[] = [];
const clipboard: string[] = [];
vi.stubGlobal('document', { body: {}, activeElement: null });
vi.stubGlobal('window', {
  thub: {
    send: (command) => void own.push(command),
    writeClipboard: (text) => {
      clipboard.push(text);
      return Promise.resolve();
    },
  } satisfies Partial<THubApi>,
});

const { switcherEntries, switcherDot, switchKeyAction, switchKeyEnabled, switchTargets, remoteShown, showsSwitcher, showsOwnTab, ownEntry, countsText, INTERRUPTED_TEXT, BACK_LABEL } =
  await import('../../src/renderer/remote/switcher');
const { ComputerSwitcher, switcherMenuEntries } = await import('../../src/renderer/remote/ComputerSwitcher');
const { RemoteArea } = await import('../../src/renderer/remote/RemoteArea');
const { Sidebar } = await import('../../src/renderer/tabs/sidebar/Sidebar');
const { SideTitleBar } = await import('../../src/renderer/tabs/sidebar/SideTitleBar');
const { SideFooter } = await import('../../src/renderer/tabs/sidebar/SideFooter');
const { TabBar } = await import('../../src/renderer/tabs/TabBar');
const { UsageBar } = await import('../../src/renderer/usage/UsageBar');
const { tabMenuEntries } = await import('../../src/renderer/tabs/tabMenu');
const { rootGroups } = await import('../../src/renderer/palette/paletteEntries');
const { runShortcut, worksViewOnly } = await import('../../src/renderer/commands');
const { resolveShortcut, shortcutOverview, comboText, REMOTE_SHORTCUTS } = await import('../../src/renderer/shortcuts');
const { ShortcutList } = await import('../../src/renderer/settings/ShortcutList');

const OWN = 'own';
const HOME = 'a'.repeat(64);
const OFFICE = 'b'.repeat(64);

function computerEntry(id: string, name: string, state: HostState, counts = { finished: 0, waiting: 0 }): RemoteComputerEntry {
  return { id, name, state, live: state.kind === 'reachable', counts };
}

function view(...computers: RemoteComputerEntry[]): RemoteComputersView {
  return { computers };
}

const REACHABLE: HostState = { kind: 'reachable' };
const UNREACHABLE: HostState = { kind: 'unreachable' };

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

/** Der sichtbare Text eines Markups. */
function text(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** `Ctrl+Shift+<Buchstabe>` auf der Schweizer Tastatur (QWERTZ): Position und erzeugtes Zeichen. */
function swissCtrlShift(letter: string): KeyInput {
  const swap: Record<string, string> = { Y: 'KeyZ', Z: 'KeyY' };
  return { code: swap[letter] ?? `Key${letter}`, key: letter, ctrlKey: true, shiftKey: true, altKey: false, metaKey: false };
}

describe('Umschalter', () => {
  const ownCounts = ownEntry(OWN, 'Dieser Rechner', { finished: 1, waiting: 0 });

  it('kein Umschalter ohne steuerbaren Rechner; ohne Fernsteuerung auch nicht', () => {
    expect(showsSwitcher(null)).toBe(false);
    expect(showsSwitcher(view())).toBe(false);
    expect(showsSwitcher(view(computerEntry(HOME, 'Zuhause', UNREACHABLE)))).toBe(true);
  });

  it('Menü: der eigene Rechner, dann die anderen nach Name, mit Zustand und Zählung; wählbar nur erreichbare', () => {
    const computers = view(
      computerEntry(OFFICE, 'Büro', UNREACHABLE),
      computerEntry(HOME, 'Zuhause', REACHABLE, { finished: 0, waiting: 1 }),
      computerEntry('c'.repeat(64), 'Atelier', { kind: 'notShared' }),
      computerEntry('d'.repeat(64), 'Dachboden', { kind: 'updateRequired', who: 'peer', peerVersion: '0.9.0' }),
      computerEntry('e'.repeat(64), 'Estrich', { kind: 'updateRequired', who: 'self', peerVersion: '1.2.0' }),
      computerEntry('f'.repeat(64), 'Fabrik', { kind: 'notPaired' }),
      computerEntry('g'.repeat(64), 'Garage', REACHABLE, { finished: 2, waiting: 0 }),
      computerEntry('h'.repeat(64), 'Halle', REACHABLE),
    );
    const entries = switcherEntries(ownCounts, computers, HOME);
    expect(entries.map((e) => [e.name, e.detail, e.selectable, e.current])).toEqual([
      ['Dieser Rechner', '1 fertig', true, false],
      ['Atelier', 'nicht freigegeben', false, false],
      ['Büro', 'nicht erreichbar', false, false],
      ['Dachboden', 'Update nötig auf Dachboden', false, false],
      ['Estrich', 'Update nötig auf diesem Rechner', false, false],
      ['Fabrik', 'nicht mehr gekoppelt', false, false],
      ['Garage', '2 fertig', true, false],
      ['Halle', 'erreichbar', true, false],
      ['Zuhause', '1 wartet', true, true],
    ]);
    expect(countsText({ finished: 2, waiting: 1 })).toBe('1 wartet · 2 fertig');
    expect(countsText({ finished: 0, waiting: 0 })).toBeNull();

    // Als Menü: gedämpft mit Grund, wählbar mit Häkchen beim angezeigten; Wählen meldet den Rechner.
    const chosen: string[] = [];
    const menu = switcherMenuEntries(entries, (id) => chosen.push(id));
    expect(menu.map((e) => (e.kind === 'item' ? `${e.label}${e.checked ? ' ✓' : ''}` : e.kind === 'muted' ? `(${e.label})` : e.kind))).toEqual([
      'Dieser Rechner · 1 fertig',
      '(Atelier · nicht freigegeben)',
      '(Büro · nicht erreichbar)',
      '(Dachboden · Update nötig auf Dachboden)',
      '(Estrich · Update nötig auf diesem Rechner)',
      '(Fabrik · nicht mehr gekoppelt)',
      'Garage · 2 fertig',
      'Halle · erreichbar',
      'Zuhause · 1 wartet ✓',
    ]);
    for (const e of menu) if (e.kind === 'item') e.run();
    expect(chosen).toEqual([OWN, 'g'.repeat(64), 'h'.repeat(64), HOME]);
  });

  it('Punkt am Knopf: wenn ein anderer als der angezeigte Rechner etwas Fertiges oder Wartendes hat', () => {
    const quietOwn = ownEntry(OWN, 'Dieser Rechner', null);
    const computers = view(computerEntry(HOME, 'Zuhause', REACHABLE, { finished: 0, waiting: 1 }));
    expect(switcherDot(quietOwn, computers, OWN)).toBe('waiting');
    expect(switcherDot(quietOwn, computers, HOME)).toBeNull();
    expect(switcherDot(ownCounts, computers, HOME)).toBe('finished');
    expect(switcherDot(quietOwn, view(computerEntry(HOME, 'Zuhause', REACHABLE)), OWN)).toBeNull();
  });

  it('Markup: ganz links in der Titelleiste, Name des angezeigten Rechners, Punkt, offenes Menü', () => {
    const props = {
      shownName: 'Zuhause',
      entries: switcherEntries(ownCounts, view(computerEntry(HOME, 'Zuhause', REACHABLE), computerEntry(OFFICE, 'Büro', UNREACHABLE)), HOME),
      dot: 'finished' as const,
      menu: null,
      onToggleMenu: vi.fn(),
      onCloseMenu: vi.fn(),
      onChoose: vi.fn(),
    };
    const closed = renderToStaticMarkup(createElement(ComputerSwitcher, { ...props, onHover: vi.fn() }));
    expect(closed).toContain('class="switcher" aria-label="Rechner wählen, angezeigt: Zuhause" aria-haspopup="menu" aria-expanded="false" data-dot="finished"');
    expect(closed).toContain('<span class="switcher-name">Zuhause</span>');
    expect(closed).toContain('class="switcher-dot"');

    const bar = titleBar({ switcher: props, computer: fakeComputer(HOME, { remote: true }) });
    expect(bar.indexOf('class="switcher"')).toBeGreaterThan(bar.indexOf('side-toggle'));
    expect(bar.indexOf('class="switcher"')).toBeLessThan(bar.indexOf('titlebar-space'));
    expect(bar).toContain('<header class="titlebar with-sidebar remote">');
    expect(titleBar({})).not.toContain('switcher');
    expect(titleBar({})).toContain('<header class="titlebar with-sidebar">');

    // In der Tab-Leiste (Ticket 80 wieder wählbar) ganz links vor den Tabs.
    const strip = tabBar({ switcher: props, computer: fakeComputer(HOME, { remote: true }), viewOnly: true });
    expect(strip.indexOf('class="switcher"')).toBeLessThan(strip.indexOf('role="tablist"'));
    expect(strip).toContain('<header class="titlebar remote">');
    expect(tabBar({})).not.toContain('switcher');
    expect(tabBar({})).toContain('<header class="titlebar">');
  });
});

/** Die Titelleiste mit der Tab-Leiste: zwei Tabs und eine Gruppe. */
function tabBar(overrides: Record<string, unknown>): string {
  return renderToStaticMarkup(
    createElement(TabBar, {
      computer: fakeComputer(OWN),
      tabs: TABS,
      groups: [GROUP],
      activeTabId: 'web',
      shells: [{ id: 'cmd', name: 'cmd' }],
      defaultShellId: 'cmd',
      renaming: null,
      onStartRename: vi.fn(),
      onFinishRename: vi.fn(),
      onOpenSettings: vi.fn(),
      keepAwake: false,
      keepAwakeMode: 'system',
      tasksActive: false,
      tasksDue: { overdue: 0, today: 0 },
      onOpenTasks: vi.fn(),
      accounts: defaultAccountSettings(),
      ...overrides,
    }),
  );
}

/** Die Titelleiste über der Seitenleiste (Ticket 77). */
function titleBar(overrides: Record<string, unknown>): string {
  return renderToStaticMarkup(
    createElement(SideTitleBar, {
      computer: fakeComputer(OWN),
      activeTabId: 'web',
      collapsed: false,
      onToggleSidebar: vi.fn(),
      onOpenSettings: vi.fn(),
      keepAwake: false,
      keepAwakeMode: 'system',
      tasksActive: false,
      tasksDue: { overdue: 0, today: 0 },
      onOpenTasks: vi.fn(),
      ...overrides,
    }),
  );
}

/** Die Seitenleiste mit zwei Tabs und einer Gruppe. */
function sidebar(overrides: Record<string, unknown>): string {
  return renderToStaticMarkup(
    createElement(Sidebar, {
      computer: fakeComputer(OWN),
      tabs: TABS,
      groups: [GROUP],
      activeTabId: 'web',
      shells: [{ id: 'cmd', name: 'cmd' }],
      defaultShellId: 'cmd',
      renaming: null,
      onStartRename: vi.fn(),
      onFinishRename: vi.fn(),
      accounts: defaultAccountSettings(),
      width: 240,
      collapsed: false,
      onResize: vi.fn(),
      closedGroups: new Set<string>(),
      onToggleGroup: vi.fn(),
      ...overrides,
    }),
  );
}

const TABS = [tab('web', 'web'), tab('api', 'api', { groupId: 'g' }), tab('db', 'db', { groupId: 'g' })];
const GROUP: GroupSnapshot = { id: 'g', name: 'Kunde', tabIds: ['api', 'db'], selectedTabId: 'api', status: 'idle', dot: 'none' };

describe('Ctrl+Shift+R auf der Schweizer Tastatur', () => {
  const key = swissCtrlShift('R');
  const resolve = (computers: RemoteComputersView | null) =>
    resolveShortcut(key, () => true, { remote: switchKeyEnabled(computers) });

  it('ohne Freischaltung kein Kürzel: Die Taste geht ans Terminal', () => {
    expect(resolveShortcut(key)).toBeNull();
    expect(resolve(null)).toBeNull();
  });

  it('ohne steuerbaren Rechner geht die Taste ans Terminal', () => {
    expect(resolve(view())).toBeNull();
    expect(switchKeyAction(OWN, view(), OWN)).toBeNull();
  });

  it('ein erreichbarer Rechner: hin und her', () => {
    const one = view(computerEntry(HOME, 'Zuhause', REACHABLE));
    expect(resolve(one)).toEqual({ type: 'switchComputer' });
    expect(switchKeyAction(OWN, one, OWN)).toEqual({ kind: 'switch', to: HOME });
    expect(switchKeyAction(OWN, one, HOME)).toEqual({ kind: 'switch', to: OWN });
  });

  it('ein nicht erreichbarer Rechner: das Menü', () => {
    const one = view(computerEntry(HOME, 'Zuhause', UNREACHABLE));
    expect(resolve(one)).toEqual({ type: 'switchComputer' });
    expect(switchKeyAction(OWN, one, OWN)).toEqual({ kind: 'menu' });
  });

  it('zwei Rechner: das Menü, auch wenn nur einer erreichbar ist, dann hin und her', () => {
    const both = view(computerEntry(HOME, 'Zuhause', REACHABLE), computerEntry(OFFICE, 'Büro', REACHABLE));
    expect(resolve(both)).toEqual({ type: 'switchComputer' });
    expect(switchKeyAction(OWN, both, OWN)).toEqual({ kind: 'menu' });
    expect(switchKeyAction(OWN, both, HOME)).toEqual({ kind: 'menu' });
    const oneReachable = view(computerEntry(HOME, 'Zuhause', REACHABLE), computerEntry(OFFICE, 'Büro', UNREACHABLE));
    expect(switchKeyAction(OWN, oneReachable, OWN)).toEqual({ kind: 'switch', to: HOME });
  });

  it('nach dem erzeugten Buchstaben: im Dvorak-Layout an der Stelle von O, im russischen an der von R; Ctrl+Shift+Z bleibt', () => {
    const options = { remote: true };
    expect(resolveShortcut({ ...key, key: 'К' }, () => true, options)).toEqual({ type: 'switchComputer' });
    expect(resolveShortcut({ ...key, code: 'KeyO', key: 'R' }, () => true, options)).toEqual({ type: 'switchComputer' });
    expect(resolveShortcut(swissCtrlShift('Z'), () => true, options)).toEqual({ type: 'reopenTab' });
    expect(resolveShortcut({ ...key, shiftKey: false, key: 'r' }, () => true, options)).toBeNull();
  });

  it('in der Übersicht unter „Fenster“, nur mit Freischaltung', () => {
    const fenster = (remote: boolean) =>
      shortcutOverview({ remote })
        .find((s) => s.group === 'Fenster')!
        .shortcuts.map(({ shortcut, combos }) => `${shortcut.label}: ${combos.map(comboText).join(', ')}`);
    expect(fenster(true)).toEqual(['Befehlspalette: Ctrl+Shift+P', 'Aufgaben öffnen: Ctrl+Shift+A', 'Rechner wechseln: Ctrl+Shift+R']);
    expect(fenster(false)).toEqual(['Befehlspalette: Ctrl+Shift+P', 'Aufgaben öffnen: Ctrl+Shift+A']);
    expect(REMOTE_SHORTCUTS.map((s) => s.id)).toEqual(['switchComputer']);
    expect(renderToStaticMarkup(createElement(ShortcutList, { remote: true }))).toContain('Rechner wechseln');
    expect(renderToStaticMarkup(createElement(ShortcutList))).not.toContain('Rechner wechseln');
  });
});

describe('Palette', () => {
  function palette(viewOnly: boolean, computers: RemoteComputersView | null, shownId: string) {
    const switchTo = vi.fn();
    const showOwn = vi.fn();
    const computer = fakeComputer(shownId, { remote: shownId !== OWN });
    const groups = rootGroups({
      computer,
      tabs: TABS,
      groups: [GROUP],
      activeTabId: 'web',
      startRename: vi.fn(),
      startRenameGroup: vi.fn(),
      openSettings: vi.fn(),
      openShortcuts: vi.fn(),
      keepAwake: { on: false, mode: 'system' },
      tabLayout: 'tabbar',
      viewOnly,
      showOwn,
      switchTargets: switchTargets(OWN, computers, shownId),
      switchTo,
    });
    return { groups, computer, switchTo, showOwn };
  }

  it('„Zu Zuhause wechseln“ für jeden erreichbaren Rechner, beim entfernten zurück zu diesem Rechner', () => {
    const computers = view(
      computerEntry(OFFICE, 'Büro', UNREACHABLE),
      computerEntry(HOME, 'Zuhause', REACHABLE),
      computerEntry('c'.repeat(64), 'Atelier', REACHABLE),
    );
    const atOwn = palette(false, computers, OWN);
    const labels = (groups: typeof atOwn.groups) => groups.flatMap((g) => g.items.map((i) => i.label));
    expect(labels(atOwn.groups).filter((l) => l.endsWith('wechseln'))).toEqual(['Zu Atelier wechseln', 'Zu Zuhause wechseln']);
    atOwn.groups.flatMap((g) => g.items).find((i) => i.label === 'Zu Zuhause wechseln')!.run!();
    expect(atOwn.switchTo).toHaveBeenCalledWith(HOME);

    const atHome = palette(true, computers, HOME);
    expect(labels(atHome.groups).filter((l) => l.endsWith('wechseln'))).toEqual(['Zu diesem Rechner wechseln', 'Zu Atelier wechseln']);
    expect(labels(palette(false, null, OWN).groups).some((l) => l.endsWith('wechseln'))).toBe(false);
    expect(labels(palette(false, view(), OWN).groups).some((l) => l.endsWith('wechseln'))).toBe(false);
  });

  it('nur ansehen: keine Tabs, nichts, was Tabs ändert; was den eigenen Rechner betrifft, bleibt', () => {
    const { groups, computer, showOwn } = palette(true, view(computerEntry(HOME, 'Zuhause', REACHABLE)), HOME);
    expect(groups.find((g) => g.title === 'Tabs')?.items).toEqual([]);
    const commands = groups.find((g) => g.title === 'Befehle')!.items;
    expect(commands.map((i) => i.id)).toEqual([
      'openTasks',
      `switch:${OWN}`,
      'settings',
      'defaultFolder',
      'shortcuts',
      'copyVersion',
      'keepAwake',
      'keepAwakeDisplay',
      // Die Darstellung der Tabs gehört dem eigenen Rechner (Ticket 80).
      'tabLayout',
    ]);
    own.length = 0;
    commands.find((i) => i.id === 'openTasks')!.run!();
    expect(showOwn).toHaveBeenCalledOnce();
    expect(own).toEqual([{ type: 'openTasks' }]);
    commands.find((i) => i.id === 'keepAwake')!.run!();
    expect(computer.sent).toEqual([]);
  });
});

describe('Rechtsklick-Menü eines entfernten Tabs', () => {
  it('nur „Pfad kopieren“, in die eigene Zwischenablage', () => {
    const computer = fakeComputer(HOME, { remote: true });
    const entries = tabMenuEntries(computer, TABS[1], [GROUP], vi.fn(), { viewOnly: true });
    expect(entries.map((e) => (e.kind === 'item' ? e.label : e.kind))).toEqual(['Pfad kopieren']);
    clipboard.length = 0;
    for (const e of entries) if (e.kind === 'item') e.run();
    expect(clipboard).toEqual(['C:\\kunde\\api']);
    expect(computer.sent).toEqual([]);
    // Beim eigenen Rechner wie bisher.
    expect(tabMenuEntries(fakeComputer(OWN), TABS[1], [GROUP], vi.fn()).filter((e) => e.kind === 'item').length).toBeGreaterThan(3);
  });
});

describe('Nur ansehen in der Seitenleiste und ihrem Fuss', () => {
  it('kein Schliessen-Knopf, kein neuer Tab; blass, solange der Stand nicht aktuell ist', () => {
    const remote = fakeComputer(HOME, { remote: true });
    const html = sidebar({ computer: remote, viewOnly: true });
    expect(html).not.toContain('side-close');
    expect(html).toMatch(/aria-label="Neues Terminal" disabled=""/);
    expect(html).toMatch(/aria-label="Shell oder Ordner wählen" aria-haspopup="menu" aria-expanded="false" disabled=""/);
    expect(sidebar({ computer: remote, viewOnly: true, faded: true })).toContain('class="side-list faded"');
    // Der eigene Rechner wie bisher.
    expect(sidebar({})).toContain('side-close');
    expect(sidebar({})).not.toContain('disabled');
    expect(sidebar({})).toContain('class="side-list"');
  });

  it('der Kontoname ohne Auswahl', () => {
    const accounts = { ...defaultAccountSettings(), extra: [{ id: 'k1', name: 'Arbeit', createdAt: 0 }] };
    const claude = tab('web', 'web', { kind: 'claude', accountId: 'k1' });
    const render = (viewOnly: boolean) =>
      renderToStaticMarkup(
        createElement(SideFooter, {
          computer: fakeComputer(HOME, { remote: viewOnly }),
          onManageAccounts: vi.fn(),
          viewOnly,
          collapsed: false,
          now: 0,
          usage: { tabs: {}, limits: {} },
          tabs: [claude],
          activeTabId: claude.id,
          accounts,
          logins: {},
        }),
      );
    const remote = render(true);
    expect(remote).toContain('aria-label="Claude-Konto: Arbeit"');
    expect(remote).toContain('data-view-only="true"');
    expect(remote).not.toContain('aria-haspopup');
    expect(render(false)).toContain('aria-haspopup="menu"');
  });
});

describe('Nur ansehen in der Tab-Leiste und im Verbrauchsbalken', () => {
  it('kein Schliessen-Knopf, kein neuer Tab; blass, solange der Stand nicht aktuell ist', () => {
    const remote = fakeComputer(HOME, { remote: true });
    const html = tabBar({ computer: remote, viewOnly: true });
    expect(html).not.toContain('tab-close');
    expect(html).toMatch(/aria-label="Neues Terminal" disabled=""/);
    expect(html).toMatch(/aria-label="Shell oder Ordner wählen" aria-haspopup="menu" aria-expanded="false" disabled=""/);
    expect(tabBar({ computer: remote, viewOnly: true, faded: true })).toContain('class="tabstrip faded"');
    // Der eigene Rechner wie bisher.
    expect(tabBar({})).toContain('tab-close');
    expect(tabBar({})).not.toContain('disabled');
  });

  it('der Kontoname ohne Auswahl', () => {
    const accounts = { ...defaultAccountSettings(), extra: [{ id: 'k1', name: 'Arbeit', createdAt: 0 }] };
    const claude = tab('web', 'web', { kind: 'claude', accountId: 'k1' });
    const render = (viewOnly: boolean) =>
      renderToStaticMarkup(
        createElement(UsageBar, {
          computer: fakeComputer(HOME, { remote: viewOnly }),
          usage: { tabs: {}, limits: {} },
          tab: claude,
          tabs: [claude],
          accounts,
          logins: {},
          onManageAccounts: vi.fn(),
          viewOnly,
        }),
      );
    const remote = render(true);
    expect(remote).toContain('aria-label="Claude-Konto: Arbeit"');
    expect(remote).toContain('data-view-only="true"');
    expect(remote).not.toContain('aria-haspopup');
    expect(render(false)).toContain('aria-haspopup="menu"');
  });
});

describe('Kürzel beim nur Ansehen', () => {
  it('was Tabs ändert, tut nichts; Schriftgrösse, Palette und Aufgaben gehen, Aufgaben schalten zurück', () => {
    const remote = fakeComputer(HOME, { remote: true });
    const showOwn = vi.fn();
    const openPalette = vi.fn();
    const startRename = vi.fn();
    const ui = { computer: remote, activeTabId: 'web', startRename, openPalette, viewOnly: true, showOwn };
    own.length = 0;
    for (const action of [
      { type: 'newTab' },
      { type: 'closeTab' },
      { type: 'reopenTab' },
      { type: 'nextTab' },
      { type: 'previousTab' },
      { type: 'tabAt', index: 1 },
      { type: 'renameTab' },
      { type: 'paste' },
    ] as const) {
      expect(worksViewOnly(action), action.type).toBe(false);
      runShortcut(action, ui);
    }
    expect(remote.sent).toEqual([]);
    expect(startRename).not.toHaveBeenCalled();
    expect(own).toEqual([]);

    runShortcut({ type: 'fontSize', step: 1 }, ui);
    runShortcut({ type: 'palette' }, ui);
    runShortcut({ type: 'openTasks' }, ui);
    expect(own).toEqual([{ type: 'stepFontSize', step: 1 }, { type: 'openTasks' }]);
    expect(openPalette).toHaveBeenCalledOnce();
    expect(showOwn).toHaveBeenCalledOnce();

    const switchComputer = vi.fn();
    runShortcut({ type: 'switchComputer' }, { ...ui, switchComputer });
    expect(switchComputer).toHaveBeenCalledOnce();
  });

  it('Befehle, die einen eigenen Tab zeigen, schalten zurück', () => {
    expect(showsOwnTab({ type: 'openToast', toastId: 'x' })).toBe(true);
    expect(showsOwnTab({ type: 'reminderAction', toastId: 'x', action: 'open' })).toBe(true);
    expect(showsOwnTab({ type: 'showTask', taskId: 't1' })).toBe(true);
    expect(showsOwnTab({ type: 'openTasks' })).toBe(true);
    expect(showsOwnTab({ type: 'reminderAction', toastId: 'x', action: 'done' })).toBe(false);
    expect(showsOwnTab({ type: 'dismissToast', toastId: 'x' })).toBe(false);
    expect(showsOwnTab({ type: 'holdToast', toastId: 'x', hold: true })).toBe(false);
  });
});

describe('Unterbrochen und beendet', () => {
  const snapshot = {
    tabs: TABS,
    groups: [GROUP],
    activeTabId: 'web',
    sharedActiveTabId: 'web',
    controller: { side: 'local' as const },
    settings: { claudeAccounts: defaultAccountSettings() },
    shells: [],
    defaultShellId: 'cmd',
    usage: { tabs: {}, limits: {} },
    accountLogins: {},
  };

  function area(entry: RemoteComputerEntry | undefined) {
    const onBack = vi.fn();
    const html = renderToStaticMarkup(
      createElement(RemoteArea, { name: 'Zuhause', view: snapshot, shown: remoteShown(entry, 'Zuhause'), onBack }),
    );
    return { html, onBack };
  }

  it('aktuell: Platzhalter mit dem angezeigten Tab, ohne Meldung', () => {
    const { html } = area(computerEntry(HOME, 'Zuhause', REACHABLE));
    expect(html).toContain('class="terminal-area remote-area" data-state="live"');
    expect(text(html)).toContain('web');
    expect(html).not.toContain('remote-notice');
  });

  it('unterbrochen: der letzte Stand blass, „Verbindung unterbrochen, wird neu aufgebaut“, ohne Knopf', () => {
    for (const entry of [
      computerEntry(HOME, 'Zuhause', UNREACHABLE),
      // Wieder erreichbar, der neue Stand ist noch nicht da.
      { ...computerEntry(HOME, 'Zuhause', REACHABLE), live: false },
    ]) {
      const { html } = area(entry);
      expect(html).toContain('class="terminal-area remote-area stale" data-state="interrupted"');
      expect(text(html)).toContain(INTERRUPTED_TEXT);
      expect(html).not.toContain(BACK_LABEL);
    }
  });

  it('nicht mehr freigegeben oder gekoppelt: das steht da, mit „Zu diesem Rechner zurück“', () => {
    const cases: [RemoteComputerEntry | undefined, string][] = [
      [computerEntry(HOME, 'Zuhause', { kind: 'notShared' }), 'Zuhause ist nicht mehr freigegeben.'],
      [computerEntry(HOME, 'Zuhause', { kind: 'notPaired' }), 'Zuhause ist nicht mehr gekoppelt.'],
      [undefined, 'Zuhause ist nicht mehr gekoppelt.'],
      [computerEntry(HOME, 'Zuhause', { kind: 'updateRequired', who: 'peer', peerVersion: null }), 'Zuhause braucht ein Update.'],
    ];
    for (const [entry, message] of cases) {
      const { html } = area(entry);
      expect(html).toContain('data-state="ended"');
      expect(text(html)).toContain(message);
      expect(html).toContain(`<button type="button" class="btn primary">${BACK_LABEL}</button>`);
    }
  });

  it('ohne Tabs: kein Terminal offen', () => {
    const html = renderToStaticMarkup(
      createElement(RemoteArea, {
        name: 'Zuhause',
        view: { ...snapshot, tabs: [], groups: [], activeTabId: null },
        shown: { kind: 'live' },
        onBack: vi.fn(),
      }),
    );
    expect(text(html)).toContain('Auf Zuhause ist kein Terminal offen.');
  });
});
