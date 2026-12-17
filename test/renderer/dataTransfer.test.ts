import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { ImportPreview } from '../../src/shared/dataTransfer';
import type { THubApi } from '../../src/shared/types';
import { fakeComputer } from '../support/fakeComputer';

// Export und Import in der Oberfläche (Ticket 82), ohne Fenster: Wortlaut von Rückfrage und Kurzmeldungen, die Rückfrage
// als Markup mit einem Häkchen je Bereich, „Daten“ in den Einstellungen, die Einträge der Befehlspalette, die
// Kurzmeldung ohne Aufgabe und was von der Seitenleiste in einen Export geht und nach einem Import gesetzt wird. Den Ablauf
// mit den Dialogen prüft die Test-App (Hinweise aus der Umsetzung im Ticket).

vi.mock('react-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-dom')>();
  return { ...actual, createPortal: (node: ReactNode) => node };
});
vi.stubGlobal('document', { body: {} });
vi.stubGlobal('window', {
  thub: { send: () => undefined, loadAppInfo: () => new Promise(() => {}) } satisfies Partial<THubApi>,
});

const { ImportDialog, TransferProblemDialog } = await import('../../src/renderer/settings/DataTransfer');
const text = await import('../../src/renderer/settings/dataTransferText');
const { SettingsDialog } = await import('../../src/renderer/settings/SettingsDialog');
const { normalizeSettings } = await import('../../src/main/workspace/schema');
const { rootGroups } = await import('../../src/renderer/palette/paletteEntries');
const captured = await import('../../src/renderer/toasts/taskCaptured');
const sidebar = await import('../../src/renderer/tabs/sidebar/sidebarPrefs');

const PREVIEW: ImportPreview = {
  path: 'E:\\Stick\\THub-Export-2026-12-17.json',
  exportedAt: new Date(2026, 11, 17, 14, 5).getTime(),
  appVersion: '0.12.0',
  areas: {
    settings: { recentDirs: 3 },
    tabs: { tabs: 5, groups: 2 },
    tasks: { lists: 1, open: 7, done: 2 },
  },
};

function importDialog(preview: ImportPreview, chosen: ('settings' | 'tabs' | 'tasks')[], busy = false): string {
  return renderToStaticMarkup(
    createElement(ImportDialog, { preview, chosen, busy, onToggle: vi.fn(), onConfirm: vi.fn(), onCancel: vi.fn() }),
  );
}

/** Die Häkchen der Rückfrage: Bereich, ob angehakt, ob wählbar, Name und Beschreibung. */
function areas(html: string) {
  return [...html.matchAll(/<label class="([^"]+)" data-area="(\w+)"><input type="checkbox"([^>]*)\/><span><span class="import-area-name">([^<]+)<\/span><span class="import-area-detail">([^<]+)<\/span>/g)].map(
    (m) => ({
      area: m[2],
      missing: m[1].includes('missing'),
      checked: m[3].includes('checked'),
      disabled: m[3].includes('disabled'),
      name: m[4],
      detail: m[5],
    }),
  );
}

describe('Rückfrage beim Import', () => {
  it('Herkunft mit Zeitpunkt und Version, die Datei, je Bereich ein Häkchen mit seinem Inhalt, der Hinweis', () => {
    const html = importDialog(PREVIEW, ['settings', 'tabs', 'tasks']);

    expect(html).toContain('<div class="dlg-head"');
    expect(html).toContain('>Importieren</div>');
    expect(html).toContain('<p class="import-source">Export vom 17.12.2026, 14:05 aus THub 0.12.0</p>');
    expect(html).toContain('<p class="import-file" title="E:\\Stick\\THub-Export-2026-12-17.json">THub-Export-2026-12-17.json</p>');
    expect(areas(html)).toEqual([
      {
        area: 'settings',
        missing: false,
        checked: true,
        disabled: false,
        name: 'Einstellungen',
        detail: 'Alles ausser den Claude-Konten, mit der Seitenleiste und 3 zuletzt benutzten Ordnern',
      },
      { area: 'tabs', missing: false, checked: true, disabled: false, name: 'Tabs und Gruppen', detail: '5 Tabs, 2 Gruppen, mit Farben und Claude-Sessions' },
      { area: 'tasks', missing: false, checked: true, disabled: false, name: 'Aufgaben', detail: '1 Liste, 7 Aufgaben offen, 2 erledigt' },
    ]);
    expect(html).toContain(text.IMPORT_WARNING);
    expect(text.IMPORT_WARNING).toContain('vorher legt THub eine Sicherung an');
    expect(text.IMPORT_WARNING).toContain('Laufende Terminals enden, Claude-Sessions werden wie nach jedem Neustart fortgesetzt.');
  });

  it('„Abbrechen“ hat den Fokus; ohne Bereich lässt sich nicht bestätigen; nach dem Bestätigen „THub startet neu …“', () => {
    expect(importDialog(PREVIEW, ['tabs'])).toMatch(
      /<button type="button" class="btn" data-autofocus="">Abbrechen<\/button><button type="button" class="btn primary">Importieren und neu starten<\/button>/,
    );
    expect(importDialog(PREVIEW, [])).toContain('<button type="button" class="btn primary" disabled="">Importieren und neu starten</button>');
    const busy = importDialog(PREVIEW, ['tabs'], true);
    expect(busy).toContain('disabled="">THub startet neu …</button>');
    expect(busy).toContain('<button type="button" class="btn" data-autofocus="" disabled="">Abbrechen</button>');
    expect(areas(busy).every((a) => a.disabled)).toBe(true);
  });

  it('ein Bereich, den die Datei nicht enthält, ist ausgegraut und nicht angehakt; ohne Zeitpunkt und Version steht das so', () => {
    const preview: ImportPreview = { ...PREVIEW, exportedAt: null, appVersion: '', areas: { tasks: { lists: 0, open: 0, done: 0 } } };

    const html = importDialog(preview, ['tasks']);

    expect(areas(html).map(({ area, missing, checked, disabled, detail }) => ({ area, missing, checked, disabled, detail }))).toEqual([
      { area: 'settings', missing: true, checked: false, disabled: true, detail: 'nicht in der Datei' },
      { area: 'tabs', missing: true, checked: false, disabled: true, detail: 'nicht in der Datei' },
      { area: 'tasks', missing: false, checked: true, disabled: false, detail: '0 Listen, 0 Aufgaben offen, 0 erledigt' },
    ]);
    expect(html).toContain('Export ohne Zeitpunkt, Version unbekannt');
  });

  it('Einzahl und Mehrzahl; eine Gruppe, keine Gruppe', () => {
    const detail = (areasOf: ImportPreview['areas']) => ({ ...PREVIEW, areas: areasOf });
    expect(text.areaDetail('tabs', detail({ tabs: { tabs: 1, groups: 0 } }))).toBe('1 Tab, ohne Gruppen, mit Farben und Claude-Sessions');
    expect(text.areaDetail('tabs', detail({ tabs: { tabs: 2, groups: 1 } }))).toBe('2 Tabs, 1 Gruppe, mit Farben und Claude-Sessions');
    expect(text.areaDetail('settings', detail({ settings: { recentDirs: 1 } }))).toBe(
      'Alles ausser den Claude-Konten, mit der Seitenleiste und 1 zuletzt benutztem Ordner',
    );
    expect(text.areaDetail('tasks', detail({ tasks: { lists: 2, open: 1, done: 0 } }))).toBe('2 Listen, 1 Aufgabe offen, 0 erledigt');
  });

  it('die Meldung, wenn eine Datei nicht ging: Titel, Text, Pfad, „OK“', () => {
    const html = renderToStaticMarkup(
      createElement(TransferProblemDialog, {
        title: 'Import nicht möglich',
        message: 'Die Datei ist kein Export von THub.',
        path: 'C:\\x\\package.json',
        onClose: vi.fn(),
      }),
    );

    expect(html).toContain('>Import nicht möglich</div>');
    expect(html).toContain('<p>Die Datei ist kein Export von THub.</p>');
    expect(html).toContain('<p class="import-file" title="C:\\x\\package.json">C:\\x\\package.json</p>');
    expect(html).toContain('<button type="button" class="btn primary">OK</button>');
  });
});

describe('Kurzmeldungen', () => {
  it('nach einem Export der Pfad; nach dem Neustart eines Imports die Sicherung, nach einem Fehler rot', () => {
    expect(text.exportedNotice('C:\\Dokumente\\THub-Export-2026-12-17.json')).toEqual({
      heading: 'Exportiert',
      text: 'C:\\Dokumente\\THub-Export-2026-12-17.json',
    });
    expect(text.importOutcomeNotice({ kind: 'done', backup: 'C:\\D\\sicherungen\\vor-import.json', areas: ['tabs'], sidebar: {} })).toEqual({
      heading: 'Import abgeschlossen',
      text: 'Sicherung des bisherigen Stands: C:\\D\\sicherungen\\vor-import.json',
    });
    expect(
      text.importOutcomeNotice({ kind: 'failed', backup: 'C:\\D\\s.json', message: 'Die Dateien liessen sich nicht ersetzen (x). Der bisherige Stand ist geblieben.' }),
    ).toEqual({
      heading: 'Import fehlgeschlagen',
      text: 'Die Dateien liessen sich nicht ersetzen (x). Der bisherige Stand ist geblieben. Sicherung: C:\\D\\s.json',
      error: true,
    });
  });

  it('eine Kurzmeldung ohne Aufgabe steht 8 Sekunden, oben, und zählt nicht bei „+2 weitere Aufgaben erfasst“', () => {
    const task = (id: string) => ({ taskId: id, title: id, list: { name: 'Post', color: 'amber' as const }, listCreated: false, termine: [], frist: null });
    let notes = captured.addCaptured([], task('t1'), 0, true);
    notes = captured.addCaptured(notes, task('t2'), 0, true);
    notes = captured.addCaptured(notes, task('t3'), 0, true);
    notes = captured.addNoticeCaptured(notes, 'notice-1', { heading: 'Exportiert', text: 'C:\\x.json' }, 0, true);
    notes = captured.addNoticeCaptured(notes, 'notice-1', { heading: 'doppelt', text: '' }, 0, true);

    expect(notes[0]).toMatchObject({ notice: { heading: 'Exportiert', text: 'C:\\x.json' }, remainingMs: 8000, totalMs: 8000 });
    expect(notes).toHaveLength(4);
    expect(captured.ownTaskNote(notes[0])).toBe(false);
    expect(captured.capturedStack(notes)).toMatchObject({ more: 1 });
    expect(captured.nextExpiry(notes, 0)).toBe(5000);
  });
});

describe('Seitenleiste in Export und Import', () => {
  const prefs = { width: 300, collapsed: true, closedGroups: { own: ['g1', 'g2'], 'rechner-zuhause': ['x'] } };

  it('in den Export: Breite, Symbolbreite und die zugeklappten Gruppen des eigenen Rechners, nicht die anderer Rechner', () => {
    expect(sidebar.sidebarTransfer(prefs, 'own')).toEqual({ width: 300, collapsed: true, closedGroups: ['g1', 'g2'] });
    expect(sidebar.sidebarTransfer({ ...prefs, closedGroups: {} }, 'own').closedGroups).toEqual([]);
  });

  it('nach dem Import: nur was übernommen wurde; die Gruppen anderer Rechner bleiben', () => {
    expect(sidebar.withImportedSidebar(prefs, 'own', { width: 999, collapsed: false })).toEqual({
      width: 400,
      collapsed: false,
      closedGroups: prefs.closedGroups,
    });
    expect(sidebar.withImportedSidebar(prefs, 'own', { closedGroups: ['neu'] })).toEqual({
      ...prefs,
      closedGroups: { own: ['neu'], 'rechner-zuhause': ['x'] },
    });
    expect(sidebar.withImportedSidebar(prefs, 'own', { closedGroups: [] }).closedGroups).toEqual({ 'rechner-zuhause': ['x'] });
    expect(sidebar.withImportedSidebar(prefs, 'own', {})).toEqual(prefs);
  });
});

describe('„Daten“ in den Einstellungen und in der Befehlspalette', () => {
  it('unter „Allgemein“ der Abschnitt „Daten“ mit „Exportieren …“ und „Importieren …“', () => {
    const html = renderToStaticMarkup(
      createElement(SettingsDialog, {
        settings: normalizeSettings({}),
        homeDir: 'C:\\Users\\tester',
        shells: [{ id: 'cmd', name: 'cmd' }],
        defaultShellId: 'cmd',
        accountLogins: {},
        tabs: [],
        toasts: [],
        onExport: vi.fn(),
        onImport: vi.fn(),
        onClose: vi.fn(),
      }),
    );
    const general = html.slice(html.indexOf('set-page-general'), html.indexOf('set-page-appearance'));

    expect(general).toMatch(
      /<h4>Daten<\/h4><div class="set-row data-transfer"><div><div class="set-label">Export und Import<\/div><div class="set-desc">Einstellungen, Tabs mit Gruppen und Aufgaben in einer Datei, etwa für einen neuen Rechner\.<\/div><\/div><div class="set-ctl"><button type="button" class="btn sm">Exportieren …<\/button><button type="button" class="btn sm">Importieren …<\/button><\/div><\/div>/,
    );
  });

  it('die Befehlspalette hat „Exportieren …“ und „Importieren …“ mit derselben Wirkung, auch beim Zuschauen', () => {
    const exportData = vi.fn();
    const importData = vi.fn();
    const base = {
      computer: fakeComputer('own'),
      tabs: [],
      groups: [],
      activeTabId: null,
      startRename: vi.fn(),
      startRenameGroup: vi.fn(),
      openSettings: vi.fn(),
      openShortcuts: vi.fn(),
      keepAwake: { on: false, mode: 'system' as const },
      tabLayout: 'tabbar' as const,
    };

    for (const viewOnly of [false, true]) {
      const items = rootGroups({ ...base, exportData, importData, viewOnly }).flatMap((g) => g.items);
      const exp = items.find((i) => i.id === 'exportData')!;
      const imp = items.find((i) => i.id === 'importData')!;
      expect([exp.label, exp.icon, imp.label, imp.icon]).toEqual(['Exportieren …', 'export', 'Importieren …', 'import']);
      exp.run!();
      imp.run!();
    }
    expect(exportData).toHaveBeenCalledTimes(2);
    expect(importData).toHaveBeenCalledTimes(2);
    expect(rootGroups(base).flatMap((g) => g.items).some((i) => i.id === 'exportData')).toBe(false);
  });
});
