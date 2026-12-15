import { describe, expect, it } from 'vitest';
import { computerSnapshot, emptyComputerSnapshot, guestState, readGuestState } from '../../src/main/remote/guestState';
import type { TabSnapshot, WorkspaceSnapshot } from '../../src/shared/types';
import { startWorkspace } from '../support/harness';

// Der Stand für einen Gast (Ticket 65) als reine Funktionen: Die Gastgeber-Seite übernimmt Feld für Feld nur, was
// aufgezählt ist; die Gast-Seite liest, was ankommt, wie Daten von aussen.

function tab(id: string, overrides: Partial<TabSnapshot> = {}): TabSnapshot {
  return {
    id,
    name: `Tab ${id}`,
    shellId: 'cmd',
    shellName: 'cmd',
    cwd: `C:\\dev\\${id}`,
    process: 'running',
    kind: 'terminal',
    status: 'idle',
    paused: false,
    ...overrides,
  };
}

/** Ein Schnappschuss des Kerns mit einem Aufgaben-Tab, einer Gruppe und Verbrauch. */
function snapshot(): WorkspaceSnapshot {
  const h = startWorkspace();
  const base = h.snapshot();
  return {
    ...base,
    tabs: [
      tab('a', { kind: 'claude', status: 'finished', accountId: 'k1' }),
      tab('b', { groupId: 'g', status: 'waiting' }),
      tab('c', { groupId: 'g', error: { kind: 'overloaded', message: 'Überlastet' } }),
      tab('t', { special: 'tasks', kind: 'claude', name: 'Aufgaben' }),
    ],
    groups: [{ id: 'g', name: 'Gruppe', tabIds: ['b', 'c'], selectedTabId: 'b', status: 'waiting', dot: 'error' }],
    activeTabId: 't',
    sharedActiveTabId: 'a',
    usage: {
      tabs: { a: { modelName: 'Opus 5.5', costUsd: 1.5 }, t: { modelName: 'Haiku 5.5' } },
      limits: {
        standard: { session: { usedPercent: 40, resetsAt: 5 }, extra: [], reportedAt: 1, tabId: 't', tabName: 'Aufgaben' },
        k1: { week: { usedPercent: 12 }, extra: [{ key: 'spend', usedPercent: 3, usedUsd: 1 }], reportedAt: 2, tabId: 'a', tabName: 'Tab a' },
      },
    },
    settings: {
      ...base.settings,
      claudeAccounts: {
        standardName: 'Privat',
        extra: [{ id: 'k1', name: 'Arbeit', createdAt: 7 }],
        defaultId: 'k1',
        rules: [{ folder: 'C:\\geheim', accountId: 'k1' }],
        lastNumber: 1,
      },
    },
    accountLogins: { standard: { state: 'loggedIn', email: 'p@example.com', checking: false } },
  };
}

describe('Stand für einen Gast', () => {
  it('nimmt nur, was aufgezählt ist: ohne Aufgaben-Tab, mit dem gemeinsamen aktiven Tab, Konten nur mit Namen', () => {
    const state = guestState(snapshot());
    expect(state.tabs.map((t) => t.id)).toEqual(['a', 'b', 'c']);
    expect(state.activeTabId).toBe('a');
    expect(state.groups).toEqual([{ id: 'g', name: 'Gruppe', tabIds: ['b', 'c'], selectedTabId: 'b', status: 'waiting', dot: 'error' }]);
    expect(state.usage.tabs).toEqual({ a: { modelName: 'Opus 5.5', costUsd: 1.5 } });
    expect(state.usage.limits.standard).toMatchObject({ tabId: '', tabName: '' });
    expect(state.usage.limits.k1).toMatchObject({ tabId: 'a', tabName: 'Tab a' });
    expect(state.accounts).toEqual([
      { id: 'standard', name: 'Privat' },
      { id: 'k1', name: 'Arbeit' },
    ]);
    expect(Object.keys(state).sort()).toEqual(
      // Seit Ticket 70 dazu, ob und warum der Rechner wach gehalten wird (`awake`).
      ['accountLogins', 'accounts', 'activeTabId', 'awake', 'controller', 'defaultShellId', 'groups', 'shells', 'tabs', 'usage'].sort(),
    );
    expect(JSON.stringify(state)).not.toContain('geheim');
  });

  it('ein Feld, das der Kern neu dazu nennt, kommt nicht mit', () => {
    const base = snapshot();
    const withExtra = {
      ...base,
      geheim: 'neu',
      tabs: base.tabs.map((t) => ({ ...t, geheimesFeld: 'neu' })),
      groups: base.groups.map((g) => ({ ...g, geheimesFeld: 'neu' })),
      usage: { ...base.usage, geheim: 'neu' },
    } as WorkspaceSnapshot;
    expect(JSON.stringify(guestState(withExtra))).not.toContain('neu');
  });

  it('eine Gruppe, deren Tabs alle fehlen, fehlt auch; zeigt der eigene Rechner den Aufgaben-Tab, ohne gemeinsamen, ist keiner aktiv', () => {
    const base = snapshot();
    const odd: WorkspaceSnapshot = {
      ...base,
      groups: [...base.groups, { id: 'x', name: 'Nur Aufgaben', tabIds: ['t'], selectedTabId: 't', status: 'idle', dot: 'none' }],
      sharedActiveTabId: 't',
    };
    const state = guestState(odd);
    expect(state.groups.map((g) => g.id)).toEqual(['g']);
    expect(state.activeTabId).toBeNull();
  });
});

describe('Stand lesen beim Gast', () => {
  it('ein Stand übersteht den Weg unverändert', () => {
    const state = guestState(snapshot());
    expect(readGuestState(JSON.parse(JSON.stringify(state)))).toEqual(state);
  });

  it('ohne Tabs, Shells, Verbrauch, Konten oder Steuerung taugt er nicht', () => {
    const state = JSON.parse(JSON.stringify(guestState(snapshot()))) as Record<string, unknown>;
    for (const key of ['tabs', 'shells', 'usage', 'accounts', 'controller', 'defaultShellId']) {
      expect(readGuestState({ ...state, [key]: undefined }), key).toBeNull();
    }
    for (const raw of [null, 'Stand', 42, [], { tabs: 'viele' }]) expect(readGuestState(raw)).toBeNull();
    expect(readGuestState({ ...state, tabs: Array.from({ length: 1001 }, (_, i) => tab(`x${i}`)) })).toBeNull();
  });

  it('Unbrauchbares fällt weg: Tabs ohne Kennung oder mit fremdem Status, doppelte, Gruppen mit fremden Tabs', () => {
    const state = JSON.parse(JSON.stringify(guestState(snapshot()))) as Record<string, unknown>;
    const read = readGuestState({
      ...state,
      tabs: [
        tab('a'),
        tab('a', { name: 'doppelt' }),
        { ...tab('b'), status: 'explodiert' },
        { ...tab('c'), id: 7 },
        tab('d', { groupId: 'fehlt' }),
        tab('e', { groupId: 'g2' }),
        { ...tab('f'), cwd: 'x'.repeat(10_000) },
      ],
      groups: [
        { id: 'g2', name: 'G', tabIds: ['e', 'unbekannt'], selectedTabId: 'unbekannt', status: 'idle', dot: 'none' },
        { id: 'g3', name: 'leer', tabIds: ['unbekannt'], selectedTabId: 'unbekannt', status: 'idle', dot: 'none' },
      ],
      activeTabId: 'b',
    });
    expect(read?.tabs.map((t) => [t.id, t.name, t.groupId])).toEqual([
      ['a', 'Tab a', undefined],
      ['d', 'Tab d', undefined],
      ['e', 'Tab e', 'g2'],
    ]);
    expect(read?.groups).toEqual([{ id: 'g2', name: 'G', tabIds: ['e'], selectedTabId: 'e', status: 'idle', dot: 'none' }]);
    expect(read?.activeTabId).toBeNull();
  });

  it('eine Gruppe nur einmal; ein Tab nur in der Gruppe, die er nennt, und dort nur einmal', () => {
    const state = JSON.parse(JSON.stringify(guestState(snapshot()))) as Record<string, unknown>;
    const group = (id: string, tabIds: string[], name = id) => ({ id, name, tabIds, selectedTabId: tabIds[0], status: 'idle', dot: 'none' });
    const read = readGuestState({
      ...state,
      tabs: [tab('a', { groupId: 'g1' }), tab('b', { groupId: 'g1' }), tab('c', { groupId: 'g2' }), tab('d', { groupId: 'g3' }), tab('e')],
      groups: [
        // `b` doppelt, `c` gehört zu g2, `e` zu keiner Gruppe.
        group('g1', ['a', 'b', 'b', 'c', 'e']),
        // Dieselbe Kennung noch einmal: fällt weg, auch mit anderen Tabs.
        group('g1', ['c'], 'doppelt'),
        group('g2', ['a', 'c']),
        // Nennt `d` nicht: `d` steht danach einzeln.
        group('g3', ['a']),
      ],
    });
    expect(read?.groups.map((g) => [g.id, g.name, g.tabIds])).toEqual([
      ['g1', 'g1', ['a', 'b']],
      ['g2', 'g2', ['c']],
    ]);
    expect(read?.tabs.map((t) => [t.id, t.groupId])).toEqual([
      ['a', 'g1'],
      ['b', 'g1'],
      ['c', 'g2'],
      ['d', undefined],
      ['e', undefined],
    ]);
  });

  it('`__proto__` als Kennung in Anmeldestand und Verbrauch setzt keinen Prototyp', () => {
    const state = JSON.parse(JSON.stringify(guestState(snapshot()))) as Record<string, unknown>;
    const evil = '{"__proto__": {"gefaehrlich": true}}';
    const login = { state: 'loggedIn', checking: false };
    const limit = { extra: [], reportedAt: 1, tabId: '', tabName: '' };
    const read = readGuestState({
      ...state,
      accountLogins: { ...JSON.parse(evil.replace('{"gefaehrlich": true}', JSON.stringify(login))), standard: login },
      usage: {
        tabs: { ...JSON.parse(evil.replace('{"gefaehrlich": true}', '{"modelName":"x"}')), a: { modelName: 'Opus' } },
        limits: { ...JSON.parse(evil.replace('{"gefaehrlich": true}', JSON.stringify(limit))), standard: limit },
      },
    });
    for (const map of [read?.accountLogins, read?.usage.tabs, read?.usage.limits]) {
      expect(map).toBeDefined();
      expect(Object.getPrototypeOf(map)).toBe(Object.prototype);
      expect(Object.keys(map!)).not.toContain('__proto__');
    }
    expect(Object.keys(read!.accountLogins)).toEqual(['standard']);
    expect(Object.keys(read!.usage.tabs)).toEqual(['a']);
    expect(Object.keys(read!.usage.limits)).toEqual(['standard']);
    // Auch nicht mit dem Schlüssel direkt aus `JSON.parse`, ohne Kopie.
    const direct = readGuestState({ ...state, accountLogins: JSON.parse(evil) });
    expect(Object.getPrototypeOf(direct?.accountLogins)).toBe(Object.prototype);
    expect((direct?.accountLogins as Record<string, unknown>).gefaehrlich).toBeUndefined();
  });

  it('für die Oberfläche: Konten ohne Regeln, der gemeinsame Tab ist der aktive; ohne Stand keine Tabs', () => {
    const ui = computerSnapshot(guestState(snapshot()));
    expect(ui.settings.claudeAccounts).toEqual({
      standardName: 'Privat',
      extra: [{ id: 'k1', name: 'Arbeit', createdAt: 0 }],
      defaultId: 'standard',
      rules: [],
      lastNumber: 0,
    });
    expect(ui.activeTabId).toBe('a');
    expect(ui.sharedActiveTabId).toBe('a');
    expect(emptyComputerSnapshot()).toMatchObject({ tabs: [], groups: [], activeTabId: null });
  });
});

describe('Projekt und Farbe der Tabs (Ticket 75)', () => {
  /** Der Schnappschuss mit Projekten an a und b; der Kern bestimmt sie, der Gast zeigt sie. */
  function withProjects(): WorkspaceSnapshot {
    const base = snapshot();
    return {
      ...base,
      tabs: base.tabs.map((t) =>
        t.id === 'a' || t.id === 'b'
          ? { ...t, project: { folder: `C:\\dev\\${t.id}`, name: t.id, color: t.id === 'a' ? 3 : 0, manual: t.id === 'a' } }
          : t,
      ),
    };
  }

  it('der Gastgeber gibt Projekt und Farbe jedes Tabs mit, nur die aufgezählten Felder', () => {
    const base = withProjects();
    const state = guestState({
      ...base,
      tabs: base.tabs.map((t) => (t.project ? { ...t, project: { ...t.project, geheimesFeld: 'neu' } } : t)),
    } as WorkspaceSnapshot);
    expect(state.tabs.map((t) => [t.id, t.project])).toEqual([
      ['a', { folder: 'C:\\dev\\a', name: 'a', color: 3, manual: true }],
      ['b', { folder: 'C:\\dev\\b', name: 'b', color: 0, manual: false }],
      ['c', undefined],
    ]);
    expect(JSON.stringify(state)).not.toContain('neu');
    expect(readGuestState(JSON.parse(JSON.stringify(state)))).toEqual(state);
  });

  it('beim Gast fällt ein unbrauchbares Projekt weg, der Tab bleibt', () => {
    const state = JSON.parse(JSON.stringify(guestState(withProjects()))) as Record<string, unknown>;
    const project = { folder: 'C:\\dev\\x', name: 'x', color: 2, manual: false };
    const bad = [
      { ...project, color: 8 },
      { ...project, color: -1 },
      { ...project, color: 1.5 },
      { ...project, color: '2' },
      { ...project, manual: 'ja' },
      { ...project, folder: '' },
      { ...project, folder: 'x'.repeat(10_000) },
      { ...project, name: 5 },
      'web',
      null,
    ];
    const read = readGuestState({
      ...state,
      tabs: [tab('ok', { project }), ...bad.map((p, i) => ({ ...tab(`t${i}`), project: p }))],
      groups: [],
    });
    expect(read?.tabs).toHaveLength(bad.length + 1);
    expect(read?.tabs[0].project).toEqual(project);
    expect(read?.tabs.slice(1).every((t) => t.project === undefined)).toBe(true);
  });
});
