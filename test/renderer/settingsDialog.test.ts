import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { Settings, THubApi, WorkspaceCommand } from '../../src/shared/types';

// Einstellungen nach Bereichen (Ticket 56), als Markup ohne Fenster: die Seitenleiste mit sechs Bereichen in fester
// Reihenfolge, der Bereich beim Öffnen, je Bereich genau seine Einstellungen, „Mit Windows starten“ unter „Allgemein“,
// die Tastenkürzel als Bereich statt eigener Dialog. Dazu die reine Regel für die Tasten in der Seitenleiste. Dass der
// Dialog beim Wechsel die Grösse behält, nur rechts scrollt und die Version unten in der Seitenleiste steht, prüft die
// Test-App (Hinweise aus der Umsetzung im Ticket). Dialoge hängen sich sonst an `document.body`; hier zeichnen sie an Ort
// und Stelle.

vi.mock('react-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-dom')>();
  return { ...actual, createPortal: (node: ReactNode) => node };
});

const sent: WorkspaceCommand[] = [];
vi.stubGlobal('document', { body: {} });
vi.stubGlobal('window', {
  thub: {
    send: (command) => void sent.push(command),
    loadAppInfo: () => new Promise(() => {}),
    pickDirectory: () => Promise.resolve(null),
    voiceKeyStatus: () => Promise.resolve('none'),
  } satisfies Partial<THubApi>,
});

// Erst jetzt laden: Die Einstellungen lesen `window.thub` beim Laden.
const { SettingsDialog } = await import('../../src/renderer/settings/SettingsDialog');
const { FIRST_SETTINGS_SECTION, SETTINGS_SECTIONS, sectionAfterKey } = await import(
  '../../src/renderer/settings/settingsSections'
);
const { normalizeSettings } = await import('../../src/main/workspace/schema');
type SectionId = (typeof SETTINGS_SECTIONS)[number]['id'];

function dialog(initialSection?: SectionId, patch: Partial<Settings> = {}): string {
  return renderToStaticMarkup(
    createElement(SettingsDialog, {
      settings: { ...normalizeSettings({}), ...patch },
      homeDir: 'C:\\Users\\tester',
      shells: [{ id: 'cmd', name: 'cmd' }],
      defaultShellId: 'cmd',
      accountLogins: {},
      tabs: [],
      toasts: [],
      initialSection,
      onClose: vi.fn(),
    }),
  );
}

/** Die Einträge der Seitenleiste in ihrer Reihenfolge, mit allen Merkmalen des Knopfs. */
function tabs(html: string): { name: string; attrs: string }[] {
  return [...html.matchAll(/<button type="button" role="tab"([^>]*)>([^<]+)<\/button>/g)].map((m) => ({
    name: m[2],
    attrs: m[1],
  }));
}

/** Die Bereiche rechts in ihrer Reihenfolge: Merkmale und Inhalt bis zum nächsten Bereich. */
function panels(html: string): { attrs: string; body: string }[] {
  const pages = html.slice(html.indexOf('<div class="set-pages">'));
  return pages
    .split(/(?=<section [^>]*role="tabpanel")/)
    .slice(1)
    .map((chunk) => {
      const open = /^<section([^>]*)>/.exec(chunk)!;
      return { attrs: open[1], body: chunk.slice(open[0].length) };
    });
}

/** Die Namen der Einstellungen (`set-label`) in einem Stück Markup. */
function labels(html: string): string[] {
  return [...html.matchAll(/<div class="set-label">([^<]+)<\/div>/g)].map((m) => m[1]);
}

describe('Bereiche der Einstellungen (Ticket 56)', () => {
  it('sechs Bereiche in fester Reihenfolge; ohne Angabe öffnet der Dialog beim ersten', () => {
    expect(SETTINGS_SECTIONS.map((s) => [s.id, s.name])).toEqual([
      ['general', 'Allgemein'],
      ['appearance', 'Darstellung'],
      ['notices', 'Hinweise'],
      ['tasks', 'Aufgaben'],
      ['accounts', 'Claude-Konten'],
      ['shortcuts', 'Tastenkürzel'],
    ]);
    expect(FIRST_SETTINGS_SECTION).toBe('general');
  });

  it('Pfeil runter und hoch gehen zum nächsten bzw. vorigen, ohne Umlauf an den Enden', () => {
    expect(sectionAfterKey('general', { key: 'ArrowDown' })).toBe('appearance');
    expect(sectionAfterKey('tasks', { key: 'ArrowDown' })).toBe('accounts');
    expect(sectionAfterKey('shortcuts', { key: 'ArrowDown' })).toBe('shortcuts');
    expect(sectionAfterKey('accounts', { key: 'ArrowUp' })).toBe('tasks');
    expect(sectionAfterKey('general', { key: 'ArrowUp' })).toBe('general');
  });

  it('Pos1 und Ende gehen zum ersten bzw. letzten; andere Tasten gehören nicht der Seitenleiste', () => {
    expect(sectionAfterKey('notices', { key: 'Home' })).toBe('general');
    expect(sectionAfterKey('notices', { key: 'End' })).toBe('shortcuts');
    for (const key of ['ArrowLeft', 'ArrowRight', 'Enter', ' ', 'Tab', 'a', 'PageDown']) {
      expect(sectionAfterKey('notices', { key }), key).toBeNull();
    }
  });

  it('mit Ctrl, Shift, Alt oder Win wechselt keine Taste den Bereich', () => {
    for (const key of ['ArrowDown', 'ArrowUp', 'Home', 'End']) {
      for (const modifier of ['ctrlKey', 'shiftKey', 'altKey', 'metaKey'] as const) {
        expect(sectionAfterKey('notices', { key, [modifier]: true }), `${modifier} ${key}`).toBeNull();
      }
      expect(sectionAfterKey('notices', { key, ctrlKey: false, shiftKey: false })).not.toBeNull();
    }
  });
});

describe('Einstellungsdialog mit Seitenleiste (Ticket 56)', () => {
  it('ist ein eigener Dialog mit Seitenleiste als senkrechte Liste von Reitern', () => {
    const html = dialog();
    expect(html).toContain('class="dialog settings" role="dialog"');
    expect(html).toContain(
      '<div class="set-tabs" role="tablist" aria-orientation="vertical" aria-label="Bereiche der Einstellungen">',
    );
    expect(tabs(html).map((t) => t.name)).toEqual(SETTINGS_SECTIONS.map((s) => s.name));
  });

  it.each([
    [undefined, 'Allgemein'],
    ['general', 'Allgemein'],
    ['accounts', 'Claude-Konten'],
    ['shortcuts', 'Tastenkürzel'],
  ] as const)('mit Angabe %s ist „%s“ gewählt, sichtbar und bekommt beim Öffnen den Fokus', (initial, name) => {
    const html = dialog(initial);
    const all = tabs(html);
    const selected = all.filter((t) => t.attrs.includes('aria-selected="true"'));
    expect(selected.map((t) => t.name)).toEqual([name]);
    // Nur der gewählte ist mit Tab erreichbar und trägt die Markierung für den ersten Fokus.
    expect(all.filter((t) => t.attrs.includes('tabindex="0"')).map((t) => t.name)).toEqual([name]);
    expect(all.filter((t) => t.attrs.includes('data-autofocus')).map((t) => t.name)).toEqual([name]);
    expect(all.filter((t) => t.attrs.includes('aria-selected="false"'))).toHaveLength(5);

    const shown = panels(html).filter((p) => !p.attrs.includes('hidden'));
    expect(shown).toHaveLength(1);
    expect(shown[0].body).toMatch(new RegExp(`^<h4 class="set-page-title">${name}</h4>`));
  });

  it('jeder Bereich gehört zu seinem Reiter; alle bleiben eingehängt, die nicht gewählten verborgen', () => {
    const html = dialog();
    const all = tabs(html);
    const pages = panels(html);
    expect(pages).toHaveLength(6);
    pages.forEach((page, i) => {
      const panelId = /\bid="([^"]+)"/.exec(page.attrs)![1];
      const tabId = /\bid="([^"]+)"/.exec(all[i].attrs)![1];
      expect(all[i].attrs).toContain(`aria-controls="${panelId}"`);
      expect(page.attrs).toContain(`aria-labelledby="${tabId}"`);
      expect(page.attrs.includes('hidden=""')).toBe(i !== 0);
    });
  });

  it('je Bereich genau seine Einstellungen; „Mit Windows starten“ und seit Ticket 82 „Export und Import“ unter „Allgemein“', () => {
    const [general, appearance, notices, tasks, accounts, shortcuts] = panels(dialog()).map((p) => p.body);
    expect(labels(general)).toEqual([
      'Standardordner',
      'Standard-Shell',
      'Mit Windows starten',
      'Sprach-Knopf in Claude-Tabs', 'Taste für die Aufnahme', 'Auch in anderen Programmen',
      'Export und Import',
    ]);
    expect(labels(appearance)).toEqual(['Design', 'Tabs', 'Schriftgrösse im Terminal']);
    expect(labels(notices)).toEqual(['Hinweise im Fenster', 'Offene Punkte aus Claudes Antworten anzeigen']);
    expect(labels(tasks)).toEqual(['Erinnern ohne Uhrzeit um']);
    expect(labels(accounts)).toEqual([]);
    expect(accounts).toContain('<p class="set-desc acct-intro">');
    expect(accounts).toContain('+ Konto hinzufügen');
    expect(accounts).toContain('Regeln (Ordner → Konto)');
    expect(shortcuts).toContain('<div class="keys-list">');
    expect(shortcuts).toContain('Alle anderen Tasten gehen ans Terminal');
  });

  it('„Sprach-Knopf in Claude-Tabs“ (Ticket 81) ist ein Schalter, standardmässig an', () => {
    const html = (on?: boolean) => dialog('general', on === undefined ? {} : { voiceButton: on });
    const control = (cls: string, on: boolean) =>
      `<button type="button" role="switch" class="${cls}" aria-checked="${on}" aria-label="Sprach-Knopf in Claude-Tabs"></button>`;
    expect(html()).toContain(control('switch on', true));
    expect(html(false)).toContain(control('switch', false));
  });

  it('„Taste für die Aufnahme“ (Ticket 83): standardmässig keine, sonst mit `×` zum Entfernen; ohne Sprach-Knopf blass', () => {
    const general = (patch: Partial<Settings>) => panels(dialog('general', patch)).at(0)!.body;
    const none = general({});
    expect(none).toContain('aria-label="Taste für die Aufnahme wählen">Keine</button>');
    expect(none).not.toContain('Taste entfernen');
    expect(none).toMatch(/class="switch on" aria-checked="true" aria-label="Auch in anderen Programmen"/);
    const chosen = general({ voiceKey: 'Ctrl+Alt+M', voiceKeyGlobal: false });
    expect(chosen).toContain('<kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>M</kbd>');
    expect(chosen).toContain('aria-label="Taste entfernen"');
    expect(chosen).toMatch(/class="switch" aria-checked="false" aria-label="Auch in anderen Programmen"/);
    const off = general({ voiceKey: 'F9', voiceButton: false });
    expect(off.match(/set-row voice-key off/g)).toHaveLength(2);
    expect(off.match(/disabled=""/g)).toHaveLength(3);
    expect(panels(dialog('shortcuts', { voiceKey: 'F9' })).at(-1)!.body).toContain('Sprachaufnahme starten und beenden');
  });

  it('„Mit Windows starten“ ist ein Schalter, standardmässig aus', () => {
    const off = panels(dialog()).at(0)!.body;
    expect(off).toContain(
      '<button type="button" role="switch" class="switch" aria-checked="false" aria-label="Mit Windows starten"></button>',
    );
    const on = panels(dialog(undefined, { openAtLogin: true })).at(0)!.body;
    expect(on).toContain(
      '<button type="button" role="switch" class="switch on" aria-checked="true" aria-label="Mit Windows starten"></button>',
    );
  });

  it('„Tabs“ unter „Darstellung“: „Tab-Leiste oben“ (Standard) oder „Seitenleiste links“, mit dem Satz zum Balken (Ticket 80)', () => {
    /** Die Knöpfe der Zeile „Tabs“: Beschriftung und ob gedrückt. */
    const choice = (patch: Partial<Settings>) => {
      const appearance = panels(dialog('appearance', patch)).at(1)!.body;
      const row = /<div class="set-label">Tabs<\/div>(.*?)<div class="set-row">/.exec(appearance)?.[1] ?? '';
      expect(row).toContain('<div class="set-desc">Mit der Tab-Leiste stehen die Angaben zu Claude unten im Balken.</div>');
      expect(row).toContain('<div class="seg" role="group" aria-label="Tabs">');
      return [...row.matchAll(/<button type="button"(?: class="on")? aria-pressed="(true|false)">([^<]+)<\/button>/g)].map(
        (m) => [m[2], m[1] === 'true'],
      );
    };
    expect(choice({})).toEqual([
      ['Tab-Leiste oben', true],
      ['Seitenleiste links', false],
    ]);
    expect(choice({ tabLayout: 'sidebar' })).toEqual([
      ['Tab-Leiste oben', false],
      ['Seitenleiste links', true],
    ]);
  });

  it('nur der Bereich „Tastenkürzel“ ist selbst mit Tab erreichbar, damit sich die lange Übersicht ohne Maus scrollen lässt', () => {
    const pages = panels(dialog());
    expect(pages.map((p) => p.attrs.includes('tabindex="0"'))).toEqual([false, false, false, false, false, true]);
  });

  it('die Fusszeile hat nur „Fertig“; den Link „Alle Tastenkürzel …“ gibt es nicht mehr', () => {
    const html = dialog();
    expect(html).not.toContain('Alle Tastenkürzel');
    expect(/<div class="dlg-actions">(.*?)<\/div>/.exec(html)?.[1]).toBe(
      '<button type="button" class="btn primary">Fertig</button>',
    );
  });
});
