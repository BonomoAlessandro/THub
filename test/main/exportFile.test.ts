import { describe, expect, it } from 'vitest';
import {
  buildExport,
  composeImport,
  EXPORT_FORMAT,
  EXPORT_FORMAT_VERSION,
  readExport,
  serializeExport,
  type ExportInput,
  type ImportData,
} from '../../src/main/transfer/exportFile';
import { readPersistedState, type PersistedState } from '../../src/main/workspace/schema';
import { readTaskFile, type TaskFile } from '../../src/main/workspace/taskSchema';

// Die Exportdatei (Ticket 82) als reine Funktionen: was hineinkommt und was nie, wie eine Datei geprüft wird (kaputt,
// fremd, neuer, ohne Bereich, tolerant wie beim Laden) und wie die gewählten Bereiche den bisherigen Stand ersetzen.

const CTX = { homeDir: 'C:\\Users\\alt', defaultShellId: 'pwsh' };
const OLD_TASKS = 'C:\\Users\\alt\\AppData\\Roaming\\THub\\aufgaben';
const NEW_TASKS = 'C:\\Users\\neu\\AppData\\Roaming\\THub\\aufgaben';
const NOW = Date.UTC(2026, 11, 17, 13, 5, 0);

/** Ein Stand mit allem, was ein Zustand haben kann, auch dem, was nie in einen Export gehört. */
function fullState(): PersistedState {
  return readPersistedState(
    {
      version: 2,
      settings: {
        defaultCwd: 'D:\\projekte',
        defaultShellId: 'cmd',
        theme: 'dark',
        tabLayout: 'sidebar',
        fontSize: 16,
        notifications: false,
        openPoints: false,
        keepAwake: true,
        keepAwakeMode: 'display',
        reminderTime: '08:30',
        openAtLogin: true,
        voiceButton: false,
        voiceKey: 'Ctrl+Alt+M',
        voiceKeyGlobal: false,
        claudeAccounts: {
          standardName: 'Firma Geheim',
          extra: [{ id: 'k1', name: 'Privat Geheim', createdAt: 5 }],
          defaultId: 'k1',
          rules: [{ folder: 'D:\\kunde-geheim', accountId: 'k1' }],
          lastNumber: 1,
        },
      },
      tabs: [
        {
          id: 'tab-a',
          name: 'web',
          nameIsManual: true,
          shellId: 'pwsh',
          startCwd: 'D:\\projekte\\web',
          lastCwd: 'D:\\projekte\\web\\src',
          claude: { sessionId: 'sess-1', cwd: 'D:\\projekte\\web', confirmed: true, hadPrompt: true, accountId: 'k1' },
          openPoints: ['Geheimer offener Punkt aus Claudes Antwort'],
          groupId: 'g1',
          chosenAccountId: 'k1',
        },
        { id: 'tab-b', name: 'api', nameIsManual: false, shellId: 'cmd', startCwd: 'D:\\projekte\\api', groupId: 'g1' },
        { id: 'tab-c', name: 'Aufgaben', special: 'tasks', shellId: 'pwsh', startCwd: OLD_TASKS },
      ],
      groups: [{ id: 'g1', name: 'Kunde', selectedTabId: 'tab-b' }],
      activeTabId: 'tab-b',
      recentDirs: ['D:\\projekte\\web', 'D:\\projekte\\api'],
      closedTabs: [{ tab: { id: 'tab-x', name: 'alt', shellId: 'pwsh', startCwd: 'C:\\alt' }, index: 1, closedAt: 3 }],
      window: { bounds: { x: 10, y: 20, width: 900, height: 700 }, maximized: true },
      usageLimits: { session: { usedPercent: 12 }, reportedAt: 1, tabId: 'tab-a', tabName: 'Limits-Geheim' },
      tasksView: { groupBy: 'list', filter: 'l1', showDone: true, claudeWidth: 0.3, claudeCollapsed: true, claude: { sessionId: 'tasks-sess', hadPrompt: true, confirmed: true } },
      projectColors: [{ folder: 'D:\\projekte\\web', color: 5, manual: true, seenAt: 7 }],
    },
    CTX,
  ).state;
}

function fullTasks(): TaskFile {
  return readTaskFile({
    version: 2,
    lastIds: { task: 4, list: 2 },
    lists: [
      { id: 'l1', name: 'Allgemein', folder: OLD_TASKS, color: 'slate', createdAt: 1 },
      { id: 'l2', name: 'Post', color: 'amber', createdAt: 2 },
    ],
    tasks: [
      { id: 't1', listId: 'l1', title: 'Installer testen', note: 'n', termine: ['2026-12-18T09:00'], frist: '2026-12-20', createdAt: 3, doneAt: null, acknowledged: { termine: [], frist: null } },
      { id: 't4', listId: 'l2', title: 'Brief', note: '', termine: [], frist: null, createdAt: 4, doneAt: 5, acknowledged: { termine: [], frist: null } },
    ],
  });
}

function input(overrides: Partial<ExportInput> = {}): ExportInput {
  return {
    state: fullState(),
    tasks: fullTasks(),
    tasksFolder: OLD_TASKS,
    sidebar: { width: 300, collapsed: true, closedGroups: ['g1', 'weg'] },
    appVersion: '0.12.0',
    now: NOW,
    ...overrides,
  };
}

/** Alle Schlüssel eines JSON-Werts, auch verschachtelt. */
function allKeys(value: unknown, keys = new Set<string>()): Set<string> {
  if (Array.isArray(value)) for (const item of value) allKeys(item, keys);
  else if (typeof value === 'object' && value !== null) {
    for (const [key, inner] of Object.entries(value)) {
      keys.add(key);
      allKeys(inner, keys);
    }
  }
  return keys;
}

function read(text: string): Extract<ReturnType<typeof readExport>, { ok: true }> {
  const result = readExport(text, CTX);
  if (!result.ok) throw new Error(result.message);
  return result;
}

describe('Export erzeugen', () => {
  it('Kennung, Formatversion, Version von THub, Zeitpunkt und die drei Bereiche', () => {
    const file = buildExport(input());

    expect(file).toMatchObject({
      format: EXPORT_FORMAT,
      formatVersion: EXPORT_FORMAT_VERSION,
      appVersion: '0.12.0',
      exportedAt: '2026-12-17T13:05:00.000Z',
    });
    expect(Object.keys(file)).toEqual(['format', 'formatVersion', 'appVersion', 'exportedAt', 'settings', 'tabs', 'tasks']);
  });

  it('Einstellungen: alle ausser den Claude-Konten, dazu zuletzt benutzte Ordner und die Seitenleiste', () => {
    const { settings } = buildExport(input());

    expect(settings).toEqual({
      settings: {
        defaultCwd: 'D:\\projekte',
        defaultShellId: 'cmd',
        theme: 'dark',
        tabLayout: 'sidebar',
        fontSize: 16,
        notifications: false,
        openPoints: false,
        keepAwake: true,
        keepAwakeMode: 'display',
        reminderTime: '08:30',
        openAtLogin: true,
        voiceButton: false,
        voiceKey: 'Ctrl+Alt+M',
        voiceKeyGlobal: false,
      },
      recentDirs: ['D:\\projekte\\web', 'D:\\projekte\\api'],
      sidebar: { width: 300, collapsed: true },
    });
  });

  it('Tabs und Gruppen: Tabs mit Claude-Zuordnung ohne offene Punkte, Gruppen, angezeigter Tab, Farben, Aufgaben-Tab, zugeklappte Gruppen', () => {
    const { tabs } = buildExport(input());

    expect(tabs.tabs.map((t) => t.id)).toEqual(['tab-a', 'tab-b', 'tab-c']);
    expect(tabs.tabs[0]).toEqual({
      id: 'tab-a',
      name: 'web',
      nameIsManual: true,
      shellId: 'pwsh',
      startCwd: 'D:\\projekte\\web',
      lastCwd: 'D:\\projekte\\web\\src',
      claude: { sessionId: 'sess-1', cwd: 'D:\\projekte\\web', confirmed: true, hadPrompt: true, accountId: 'k1' },
      groupId: 'g1',
      chosenAccountId: 'k1',
    });
    expect(tabs.groups).toEqual([{ id: 'g1', name: 'Kunde', selectedTabId: 'tab-b' }]);
    expect(tabs.activeTabId).toBe('tab-b');
    expect(tabs.projectColors).toEqual([{ folder: 'D:\\projekte\\web', color: 5, manual: true, seenAt: 7 }]);
    expect(tabs.tasksView).toMatchObject({ groupBy: 'list', filter: 'l1', claude: { sessionId: 'tasks-sess' } });
    // Eine zugeklappte Gruppe, die es nicht mehr gibt, fällt weg.
    expect(tabs.closedGroups).toEqual(['g1']);
  });

  it('Aufgaben: der Inhalt von aufgaben.json und welche Liste „Allgemein“ ist', () => {
    const { tasks } = buildExport(input());

    expect(tasks).toEqual({ ...fullTasks(), generalListId: 'l1' });
    expect(buildExport(input({ tasksFolder: 'C:\\anderswo' })).tasks.generalListId).toBeNull();
  });

  it('keine Geheimnisse und nichts aus Konten, Fernsteuerung, Verlauf oder Gesprächen', () => {
    const text = serializeExport(buildExport(input()));

    expect(fullState().usageLimits?.tabName).toBe('Limits-Geheim');
    for (const secret of ['Firma Geheim', 'Privat Geheim', 'kunde-geheim', 'Geheimer offener Punkt', 'Limits-Geheim']) {
      expect(text).not.toContain(secret);
    }
    // `settings.openPoints` und `openAtLogin` sind Schalter der Einstellungen; offene Punkte selbst stehen an keinem Tab.
    const forbidden = /claudeAccounts|standardName|rules|extra|usageLimits|window|bounds|closedTabs|history|token|secret|password|relay|pairing|credential|^login|auth/i;
    const file = JSON.parse(text);
    expect([...allKeys(file)].filter((key) => forbidden.test(key))).toEqual([]);
    expect(file.tabs.tabs.filter((tab: object) => 'openPoints' in tab)).toEqual([]);
    expect(typeof file.settings.settings.openPoints).toBe('boolean');
  });

  it('ohne Seitenleiste aus der Oberfläche gilt deren Vorgabe; lesbar eingerückt mit Zeilenende', () => {
    const file = buildExport(input({ sidebar: null }));

    expect(file.settings.sidebar).toEqual({ width: 240, collapsed: false });
    expect(file.tabs.closedGroups).toEqual([]);
    expect(serializeExport(file)).toMatch(/^\{\n {2}"format": "thub-export",[\s\S]*\}\n$/);
  });
});

describe('Datei prüfen', () => {
  const valid = () => buildExport(input()) as unknown as Record<string, unknown>;

  it('eine kaputte Datei: unlesbar', () => {
    expect(readExport('{"format": "thub-export", ', CTX)).toMatchObject({ ok: false, problem: 'unreadable' });
    expect(readExport('', CTX)).toMatchObject({ ok: false, problem: 'unreadable' });
  });

  it('eine fremde Datei: kein JSON-Objekt, andere Kennung oder ungültige Formatversion', () => {
    const foreign = { ok: false, problem: 'foreign' };
    expect(readExport('[1, 2]', CTX)).toMatchObject(foreign);
    expect(readExport('"thub-export"', CTX)).toMatchObject(foreign);
    expect(readExport(JSON.stringify({ ...valid(), format: 'andere-app' }), CTX)).toMatchObject(foreign);
    expect(readExport(JSON.stringify({ version: 2, tabs: [] }), CTX)).toMatchObject(foreign);
    for (const formatVersion of [undefined, 0, -1, 1.5, '1']) {
      expect(readExport(JSON.stringify({ ...valid(), formatVersion }), CTX)).toMatchObject(foreign);
    }
    expect(readExport('{}', CTX)).toMatchObject({ message: 'Die Datei ist kein Export von THub.' });
  });

  it('eine neuere Formatversion: klare Meldung mit beiden Versionen, statt halb zu importieren', () => {
    const result = readExport(JSON.stringify({ ...valid(), formatVersion: 2, appVersion: '0.20.0' }), CTX);

    expect(result).toMatchObject({ ok: false, problem: 'newer' });
    expect(!result.ok && result.message).toBe(
      'Die Datei stammt aus einer neueren THub (THub 0.20.0) und hat Formatversion 2; diese THub liest höchstens Version 1. ' +
        'Aktualisiere THub und importiere dann.',
    );
  });

  it('ohne jeden Bereich: abgelehnt', () => {
    const { format, formatVersion, appVersion, exportedAt } = buildExport(input());
    const result = readExport(JSON.stringify({ format, formatVersion, appVersion, exportedAt, settings: 'kaputt' }), CTX);

    expect(result).toMatchObject({ ok: false, problem: 'empty' });
  });

  it('hin und zurück: dieselben Bereiche; die Vorschau nennt Zeitpunkt, Version und was darin ist', () => {
    const { data, preview } = read(serializeExport(buildExport(input())));

    expect(preview).toEqual({
      exportedAt: NOW,
      appVersion: '0.12.0',
      areas: { settings: { recentDirs: 2 }, tabs: { tabs: 2, groups: 1 }, tasks: { lists: 2, open: 1, done: 1 } },
    });
    const file = buildExport(input());
    expect(data.settings).toEqual(file.settings);
    expect(data.tabs).toEqual({ ...file.tabs });
    expect(data.tasks).toEqual({ file: fullTasks(), generalListId: 'l1' });
  });

  it('fehlende Bereiche: nur die enthaltenen gelten', () => {
    const { tabs: _tabs, settings: _settings, ...onlyTasks } = buildExport(input());

    const { data, preview } = read(JSON.stringify(onlyTasks));

    expect(Object.keys(preview.areas)).toEqual(['tasks']);
    expect(data.settings).toBeUndefined();
    expect(data.tabs).toBeUndefined();
    expect(data.tasks?.file.tasks).toHaveLength(2);
  });

  it('eine ältere Datei ohne den Sprach-Knopf (Ticket 81) lässt sich lesen; er ist dann an', () => {
    const file = JSON.parse(serializeExport(buildExport(input())));
    delete file.settings.settings.voiceButton;

    const read = readExport(JSON.stringify(file), CTX);

    expect(read).toMatchObject({ ok: true, data: { settings: { settings: { voiceButton: true, tabLayout: 'sidebar' } } } });
  });

  it('eine ältere Datei ohne die Taste für die Aufnahme (Ticket 83) ebenso; es ist dann keine gewählt, auch keine unerlaubte', () => {
    const file = JSON.parse(serializeExport(buildExport(input())));
    const settings = () => {
      const read = readExport(JSON.stringify(file), CTX);
      return read.ok ? read.data.settings?.settings : undefined;
    };
    expect(settings()).toMatchObject({ voiceKey: 'Ctrl+Alt+M', voiceKeyGlobal: false });
    file.settings.settings.voiceKey = 'Enter';
    expect(settings()).toMatchObject({ voiceKey: '' });
    delete file.settings.settings.voiceKey;
    delete file.settings.settings.voiceKeyGlobal;
    expect(settings()).toMatchObject({ voiceKey: '', voiceKeyGlobal: true });
  });

  it('tolerant wie beim Laden: Unbrauchbares fällt auf Standardwerte, unbrauchbare Einträge fallen weg', () => {
    const file = valid() as Record<string, any>;
    file.settings.settings.theme = 'lila';
    file.settings.settings.fontSize = 400;
    file.settings.settings.claudeAccounts = { standardName: 'Eingeschmuggelt' };
    file.settings.sidebar = { width: 9999, collapsed: 'ja' };
    file.tabs.tabs.push({ name: 'ohne Kennung' }, { id: 'tab-a', name: 'doppelt' });
    file.tabs.tabs[0].openPoints = ['Von Hand ergänzt'];
    file.tabs.closedGroups = ['g1', 7, 'unbekannt'];
    file.tasks.tasks.push({ id: 't9', title: '' });
    file.exportedAt = 'gestern';

    const { data, preview } = read(`\uFEFF${JSON.stringify(file)}`);

    expect(data.settings?.settings).toMatchObject({ theme: 'system', fontSize: 32 });
    expect(data.settings?.settings).not.toHaveProperty('claudeAccounts');
    expect(data.settings?.sidebar).toEqual({ width: 400, collapsed: false });
    expect(data.tabs?.tabs.map((t) => t.id)).toEqual(['tab-a', 'tab-b', 'tab-c']);
    expect(data.tabs?.tabs[0]).not.toHaveProperty('openPoints');
    expect(data.tabs?.closedGroups).toEqual(['g1']);
    expect(data.tasks?.file.tasks.map((t) => t.id)).toEqual(['t1', 't4']);
    expect(preview.exportedAt).toBeNull();
  });
});

describe('Bereiche ersetzen', () => {
  /** Der Stand des neuen Rechners: eigene Konten, eigenes Fenster, eigene Tabs und Aufgaben. */
  function otherMachine(): { state: PersistedState; tasks: TaskFile } {
    const state = readPersistedState(
      {
        version: 2,
        settings: {
          theme: 'light',
          claudeAccounts: { standardName: 'Neu', extra: [{ id: 'k3', name: 'Neu-Privat' }], lastNumber: 3 },
        },
        tabs: [{ id: 'neu-1', name: 'neu', shellId: 'pwsh', startCwd: 'C:\\neu' }],
        activeTabId: 'neu-1',
        recentDirs: ['C:\\neu'],
        closedTabs: [{ tab: { id: 'neu-x', name: 'zu', shellId: 'pwsh', startCwd: 'C:\\zu' }, index: 0, closedAt: 1 }],
        window: { bounds: { x: 1, y: 2, width: 800, height: 600 }, maximized: false },
        transferDir: 'C:\\alt-ordner',
      },
      { homeDir: 'C:\\Users\\neu', defaultShellId: 'pwsh' },
    ).state;
    const tasks = readTaskFile({ version: 2, lists: [{ id: 'l1', name: 'Allgemein', folder: NEW_TASKS }], tasks: [] });
    return { state, tasks };
  }
  const compose = (data: ImportData, areas: ('settings' | 'tabs' | 'tasks')[]) =>
    composeImport(otherMachine(), data, areas, {
      homeDir: 'C:\\Users\\neu',
      defaultShellId: 'pwsh',
      tasksFolder: NEW_TASKS,
      transferDir: 'E:\\stick',
    });
  const data = () => read(serializeExport(buildExport(input()))).data;

  it('alle Bereiche: wie im Export; Konten und Fenster des Rechners bleiben', () => {
    const result = compose(data(), ['settings', 'tabs', 'tasks']);
    const source = fullState();

    expect({ ...result.state.settings, claudeAccounts: undefined }).toEqual({ ...source.settings, claudeAccounts: undefined });
    expect(result.state.settings.claudeAccounts.standardName).toBe('Neu');
    expect(result.state.settings.claudeAccounts.extra.map((a) => a.name)).toEqual(['Neu-Privat']);
    expect(result.state.recentDirs).toEqual(source.recentDirs);
    expect(result.state.tabs.map((t) => [t.id, t.name, t.groupId])).toEqual([
      ['tab-a', 'web', 'g1'],
      ['tab-b', 'api', 'g1'],
      ['tab-c', 'Aufgaben', undefined],
    ]);
    expect(result.state.tabs[0].claude).toEqual(source.tabs[0].claude);
    expect(result.state.tabs[0]).not.toHaveProperty('openPoints');
    expect(result.state.groups).toEqual(source.groups);
    expect(result.state.activeTabId).toBe('tab-b');
    expect(result.state.projectColors).toEqual(source.projectColors);
    expect(result.state.tasksView).toEqual(source.tasksView);
    expect(result.state.window).toEqual({ bounds: { x: 1, y: 2, width: 800, height: 600 }, maximized: false });
    expect(result.state.closedTabs).toEqual([]);
    expect(result.state.transferDir).toBe('E:\\stick');
    expect(result.replacesTabs).toBe(true);
    expect(result.sidebar).toEqual({ width: 300, collapsed: true, closedGroups: ['g1'] });
  });

  it('der Aufgaben-Tab und „Allgemein“ bekommen den Aufgaben-Ordner dieses Rechners', () => {
    const result = compose(data(), ['tabs', 'tasks']);

    expect(result.state.tabs.find((t) => t.special === 'tasks')?.startCwd).toBe(NEW_TASKS);
    expect(result.tasks?.lists.find((l) => l.id === 'l1')?.folder).toBe(NEW_TASKS);
    expect(result.tasks?.lists.find((l) => l.id === 'l2')).not.toHaveProperty('folder');
    expect(result.tasks?.tasks).toEqual(fullTasks().tasks);
    expect(result.tasks?.lastIds).toEqual({ task: 4, list: 2 });
  });

  it('nur die Einstellungen: Tabs, Aufgaben und geschlossene Tabs bleiben', () => {
    const result = compose(data(), ['settings']);

    expect(result.state.settings.theme).toBe('dark');
    expect(result.state.tabs.map((t) => t.id)).toEqual(['neu-1']);
    expect(result.state.closedTabs.map((c) => c.tab.id)).toEqual(['neu-x']);
    expect(result.tasks).toBeNull();
    expect(result.replacesTabs).toBe(false);
    expect(result.sidebar).toEqual({ width: 300, collapsed: true });
  });

  it('nur die Tabs: Einstellungen und Aufgaben bleiben; die Seitenleiste bekommt nur die zugeklappten Gruppen', () => {
    const result = compose(data(), ['tabs']);

    expect(result.state.settings.theme).toBe('light');
    expect(result.state.recentDirs).toEqual(['C:\\neu']);
    expect(result.state.tabs).toHaveLength(3);
    expect(result.tasks).toBeNull();
    expect(result.sidebar).toEqual({ closedGroups: ['g1'] });
  });

  it('nur die Aufgaben', () => {
    const result = compose(data(), ['tasks']);

    expect(result.state.tabs.map((t) => t.id)).toEqual(['neu-1']);
    expect(result.tasks?.tasks.map((t) => t.id)).toEqual(['t1', 't4']);
    expect(result.sidebar).toEqual({});
  });

  it('ein Bereich, den die Datei nicht enthält, ersetzt nichts', () => {
    const only = data();
    delete only.tabs;

    const result = compose(only, ['tabs']);

    expect(result.state.tabs.map((t) => t.id)).toEqual(['neu-1']);
    expect(result.replacesTabs).toBe(false);
  });
});
