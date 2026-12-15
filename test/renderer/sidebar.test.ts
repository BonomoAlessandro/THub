import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { defaultAccountSettings } from '../../src/shared/accounts';
import { barEntries } from '../../src/shared/barEntries';
import type { GroupSnapshot, TabSnapshot, THubApi } from '../../src/shared/types';
import {
  clampWidth,
  closedGroupsOf,
  DEFAULT_SIDEBAR_PREFS,
  readSidebarPrefs,
  SIDEBAR_WIDTH,
  toggleGroup,
} from '../../src/renderer/tabs/sidebar/sidebarPrefs';
import { folderParts, shownRow, sideItems, statusLine } from '../../src/renderer/tabs/sidebar/sidebarRows';
import { fakeComputer } from '../support/fakeComputer';

// Die Seitenleiste (Ticket 77, Versuch) ohne Fenster: Einträge in der Reihenfolge der Tab-Leiste, die zweite Zeile mit
// Status oder Ordner, der angezeigte Tab, Breite und zugeklappte Gruppen als Zustand der Oberfläche, dazu das Markup der
// Zeilen und Kopfzeilen.

vi.stubGlobal('document', { body: {}, activeElement: null });
vi.stubGlobal('window', { thub: {} satisfies Partial<THubApi> });

const { Sidebar } = await import('../../src/renderer/tabs/sidebar/Sidebar');
const { SideTitleBar } = await import('../../src/renderer/tabs/sidebar/SideTitleBar');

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

const TABS: TabSnapshot[] = [
  tab('web', 'web', { project: { folder: 'C:\\kunde\\web', name: 'web', color: 2, manual: false } }),
  tab('api', 'api', { groupId: 'g', kind: 'claude', status: 'waiting' }),
  tab('db', 'db', { groupId: 'g', status: 'finished' }),
  tab('notes', 'notes', { kind: 'claude', status: 'working' }),
  tab('tasks', 'Aufgaben', { special: 'tasks', kind: 'claude' }),
];
const GROUP: GroupSnapshot = {
  id: 'g',
  name: 'Kunde',
  tabIds: ['api', 'db'],
  selectedTabId: 'api',
  status: 'waiting',
  dot: 'finished',
};

function sidebar(overrides: Record<string, unknown> = {}): string {
  return renderToStaticMarkup(
    createElement(Sidebar, {
      computer: fakeComputer('eigener'),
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

/** Die Zeilen im Markup in ihrer Reihenfolge: Art und Kennung. */
function rows(html: string): string[] {
  return [...html.matchAll(/data-row="(\w+)"(?: data-tab-id="([^"]+)")?(?: data-group-id="([^"]+)")?/g)].map(
    (m) => `${m[1]}:${m[2] ?? m[3]}`,
  );
}

describe('Seitenleiste: Einträge', () => {
  it('stehen in der Reihenfolge der Tab-Leiste; `entry` zählt wie Ctrl+1 … Ctrl+9 und Ctrl+Tab', () => {
    const items = sideItems(TABS, [GROUP], new Set());
    expect(items.map((i) => (i.kind === 'tab' ? i.tab.id : i.group.id))).toEqual(
      barEntries(TABS).map((e) => (e.kind === 'tab' ? e.tab.id : e.groupId)),
    );
    expect(items.map((i) => i.entry)).toEqual([0, 1, 2, 3]);
    const html = sidebar();
    expect(rows(html)).toEqual(['tab:web', 'head:g', 'member:api', 'member:db', 'tab:notes', 'tab:tasks']);
    expect([...html.matchAll(/data-entry="(\d+)"/g)].map((m) => Number(m[1]))).toEqual([0, 1, 1, 1, 2, 3]);
  });

  it('eine zugeklappte Gruppe zeigt nur ihre Kopfzeile; die Zählung bleibt', () => {
    const items = sideItems(TABS, [GROUP], new Set(['g']));
    expect(items[1]).toMatchObject({ kind: 'group', open: false, entry: 1 });
    expect(rows(sidebar({ closedGroups: new Set(['g']) }))).toEqual(['tab:web', 'head:g', 'tab:notes', 'tab:tasks']);
  });

  it('kommt eine Gruppe nicht mit, stehen ihre Tabs einzeln da, wie in der Leiste', () => {
    const items = sideItems(TABS, [], new Set());
    expect(items.map((i) => i.kind)).toEqual(['tab', 'tab', 'tab', 'tab', 'tab']);
    expect(items.map((i) => i.entry)).toEqual([0, 1, 1, 2, 3]);
  });
});

describe('Seitenleiste: zweite Zeile', () => {
  it('der Status als Text, wenn etwas los ist', () => {
    expect(statusLine('waiting')).toBe('wartet auf dich');
    expect(statusLine('working')).toBe('arbeitet');
    expect(statusLine('finished')).toBe('fertig');
    expect(statusLine('error')).toBe('API-Fehler');
    expect(statusLine('processes')).toBe('Prozesse laufen');
    expect(statusLine('paused')).toBe('pausiert');
    expect(statusLine('idle')).toBeNull();
  });

  it('sonst der Ordner, in der Mitte gekürzt: vorne der Weg, hinten der letzte Ordner', () => {
    expect(folderParts('C:\\workspace\\custom\\termhub')).toEqual({ head: 'C:\\workspace\\custom', tail: '\\termhub' });
    expect(folderParts('C:\\workspace\\termhub\\')).toEqual({ head: 'C:\\workspace', tail: '\\termhub' });
    expect(folderParts('C:\\termhub')).toEqual({ head: 'C:', tail: '\\termhub' });
    expect(folderParts('C:\\')).toEqual({ head: '', tail: 'C:\\' });
    expect(folderParts('D:')).toEqual({ head: '', tail: 'D:' });
    expect(folderParts('/home/kunde/web')).toEqual({ head: '/home/kunde', tail: '/web' });
    expect(folderParts('/web')).toEqual({ head: '', tail: '/web' });
    expect(folderParts('termhub')).toEqual({ head: '', tail: 'termhub' });
  });

  it('im Markup: Status bei Claude-Tabs, Ordner bei ruhenden Tabs', () => {
    const html = sidebar();
    expect(html).toContain('<span class="side-status">wartet auf dich</span>');
    expect(html).toContain('<span class="side-status">arbeitet</span>');
    expect(html).toContain(
      '<span class="side-folder-head">C:\\kunde</span><span class="side-folder-tail">\\web</span>',
    );
  });
});

describe('Seitenleiste: Zeilen und Kopfzeilen', () => {
  it('Streifen in der Farbe des Projekts, angezeigter Tab hervorgehoben, × nur zum Schliessen', () => {
    const html = sidebar();
    expect(html).toMatch(/class="side-row side-tab active has-project"[^>]*data-tab-id="web"/);
    expect(html).toContain('class="side-stripe" data-color="2"');
    expect(html).toContain('aria-label="Tab schliessen"');
    // Der Aufgaben-Tab trägt seine Kennung fürs Ziehen; er kommt in keine Gruppe.
    expect(html).toMatch(/data-tab-id="tasks"[^>]*data-special="tasks"/);
  });

  it('aufgeklappte Gruppe: Kopfzeile mit Name und Zahl, ihre Tabs eingerückt darunter', () => {
    const html = sidebar();
    expect(html).toMatch(/class="side-row side-head open"[^>]*aria-expanded="true"[^>]*data-row="head"/);
    expect(html).toContain('aria-label="Gruppe zuklappen"');
    expect(html).toMatch(/class="side-row side-tab member"[^>]*data-row="member" data-tab-id="api" data-group-id="g"/);
    expect(html).toMatch(/data-tab-id="db" data-group-id="g" data-entry="1" data-index="1" data-last="true"/);
    // Aufgeklappt zeigt jeder Tab seinen Status selbst: kein Punkt an der Kopfzeile.
    expect(html).not.toContain('side-dot');
  });

  it('zugeklappte Gruppe: Status des gewählten Tabs, sein Name, der Punkt und sein Streifen; aktiv, wenn er es ist', () => {
    const closed = new Set(['g']);
    const api = TABS[1];
    const tabs = TABS.map((t) =>
      t.id === 'api' ? { ...api, project: { folder: 'C:\\kunde', name: 'kunde', color: 5, manual: false } } : t,
    );
    const html = sidebar({ tabs, closedGroups: closed, activeTabId: 'api' });
    expect(html).toMatch(/class="side-row side-head closed active"/);
    expect(html).toContain('aria-label="Gruppe aufklappen"');
    expect(html).toContain('<span class="st" data-s="waiting" aria-hidden="true">');
    expect(html).toContain('Kunde<span class="grp-sep"> · </span>api');
    expect(html).toContain('<span class="side-dot" data-s="finished" aria-hidden="true"></span>');
    expect(html).toContain('class="side-stripe" data-color="5"');
  });

  it('auf Symbolbreite zugeklappt: schmal, ohne Rand zum Ziehen; die Namen bleiben fürs Lesen im Markup', () => {
    const html = sidebar({ collapsed: true });
    expect(html).toContain('class="sidebar collapsed"');
    expect(html).toContain('--side-w:56px');
    expect(html).not.toContain('side-resize');
    expect(html).toContain('aria-label="web"');
    const wide = sidebar({ width: 320 });
    expect(wide).toContain('--side-w:320px');
    expect(wide).toMatch(/class="side-resize"[^>]*aria-valuemin="160" aria-valuemax="400" aria-valuenow="320"/);
  });

  it('nur ansehen: kein neuer Tab, kein ×; ein entfernter Rechner trägt seine Farbe', () => {
    const html = sidebar({ viewOnly: true, computer: fakeComputer('zuhause', { remote: true }) });
    expect(html).toContain('class="sidebar remote"');
    expect(html).not.toContain('aria-label="Tab schliessen"');
    expect(html).toMatch(/aria-label="Neues Terminal" disabled=""/);
  });
});

describe('Titelleiste neben der Seitenleiste', () => {
  function titleBar(overrides: Record<string, unknown> = {}): string {
    return renderToStaticMarkup(
      createElement(SideTitleBar, {
        computer: fakeComputer('eigener'),
        activeTabId: null,
        collapsed: false,
        onToggleSidebar: vi.fn(),
        ...overrides,
      }),
    );
  }

  it('links der Knopf für die Seitenleiste, dann freie Fläche; Wachhalten, Aufgaben und Zahnrad stehen im Fuss', () => {
    const html = titleBar();
    expect(html).toContain('<header class="titlebar with-sidebar">');
    expect(html.indexOf('aria-label="Seitenleiste zuklappen"')).toBeLessThan(html.indexOf('titlebar-space'));
    // Seit der Ergänzung nach dem ersten Ausprobieren nicht mehr in der Titelleiste.
    expect(html).not.toContain('class="keepawake"');
    expect(html).not.toContain('aria-label="Aufgaben"');
    expect(html).not.toContain('aria-label="Einstellungen"');
    // Keine Tabs in der Titelleiste.
    expect(html).not.toContain('tabstrip');
    expect(html).not.toContain('role="tab"');
    expect(titleBar({ collapsed: true })).toContain('aria-label="Seitenleiste aufklappen"');
    expect(titleBar({ computer: fakeComputer('zuhause', { remote: true }) })).toContain(
      '<header class="titlebar with-sidebar remote">',
    );
  });

  it('die Freigabe bleibt rechts in der Titelleiste, nach der freien Fläche', () => {
    expect(titleBar()).not.toContain('share-btn');
    const html = titleBar({ sharing: { connected: ['Notebook'] } });
    expect(html).toContain('aria-label="Freigabe"');
    expect(html.indexOf('titlebar-space')).toBeLessThan(html.indexOf('share-btn'));
  });
});

describe('Seitenleiste: der angezeigte Tab bleibt sichtbar', () => {
  it('seine Zeile, in einer zugeklappten Gruppe ihre Kopfzeile', () => {
    expect(shownRow(sideItems(TABS, [GROUP], new Set()), 'db')).toEqual({ kind: 'tab', tabId: 'db' });
    expect(shownRow(sideItems(TABS, [GROUP], new Set(['g'])), 'db')).toEqual({ kind: 'head', groupId: 'g' });
    expect(shownRow(sideItems(TABS, [GROUP], new Set()), 'notes')).toEqual({ kind: 'tab', tabId: 'notes' });
    expect(shownRow(sideItems(TABS, [GROUP], new Set()), null)).toBeNull();
    expect(shownRow(sideItems(TABS, [GROUP], new Set()), 'weg')).toBeNull();
  });
});

describe('Seitenleiste: Breite und Zustand (Oberfläche, nicht Kern)', () => {
  it('Breite zwischen 160 und 400 px, Vorgabe 240 px', () => {
    expect(SIDEBAR_WIDTH).toEqual({ min: 160, max: 400, default: 240 });
    expect(clampWidth(100)).toBe(160);
    expect(clampWidth(500)).toBe(400);
    expect(clampWidth(250.6)).toBe(251);
    expect(clampWidth(Number.NaN)).toBe(240);
    expect(clampWidth('300')).toBe(240);
  });

  it('liest tolerant: fehlt etwas oder ist es unbrauchbar, gilt die Vorgabe', () => {
    expect(readSidebarPrefs(null)).toEqual(DEFAULT_SIDEBAR_PREFS);
    expect(readSidebarPrefs('kein JSON')).toEqual(DEFAULT_SIDEBAR_PREFS);
    expect(readSidebarPrefs('[]')).toEqual({ ...DEFAULT_SIDEBAR_PREFS, closedGroups: {} });
    expect(readSidebarPrefs(JSON.stringify({ width: 320, collapsed: true }))).toEqual({
      width: 320,
      collapsed: true,
      closedGroups: {},
    });
    expect(
      readSidebarPrefs(JSON.stringify({ width: 9999, collapsed: 'ja', closedGroups: { own: ['g', 3], x: 'g', y: [] } })),
    ).toEqual({ width: 400, collapsed: false, closedGroups: { own: ['g'] } });
  });

  it('zugeklappte Gruppen pro Rechner; was es nicht mehr gibt, fällt beim nächsten Klappen heraus', () => {
    let prefs = toggleGroup(DEFAULT_SIDEBAR_PREFS, 'own', 'g1', ['g1', 'g2']);
    prefs = toggleGroup(prefs, 'own', 'g2', ['g1', 'g2']);
    prefs = toggleGroup(prefs, 'zuhause', 'g1', ['g1']);
    expect(prefs.closedGroups).toEqual({ own: ['g1', 'g2'], zuhause: ['g1'] });
    expect(closedGroupsOf(prefs, 'own')).toEqual(new Set(['g1', 'g2']));
    // g2 gibt es nicht mehr; g1 wird wieder aufgeklappt.
    prefs = toggleGroup(prefs, 'own', 'g1', ['g1']);
    expect(prefs.closedGroups).toEqual({ zuhause: ['g1'] });
    expect(closedGroupsOf(prefs, 'own').size).toBe(0);
    // Übersteht das Speichern und Lesen.
    expect(readSidebarPrefs(JSON.stringify(prefs))).toEqual(prefs);
  });
});
