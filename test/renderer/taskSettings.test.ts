import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { acceptedReminderTime, TaskSettings } from '../../src/renderer/settings/TaskSettings';

// Bereich „Aufgaben“ im Einstellungsdialog (Ticket 48) als Markup, ohne Fenster: „Erinnern ohne Uhrzeit um“ als Feld
// für die Uhrzeit. Dazu die Regel, wann eine eingegebene Uhrzeit gilt. „Mit Windows starten“ steht seit Ticket 56 unter
// „Allgemein“ (test/renderer/settingsDialog.test.ts).

/** Der sichtbare Text eines Markups, mit Leerzeichen zwischen den Elementen. */
function text(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function html(reminderTime = '09:00'): string {
  return renderToStaticMarkup(createElement(TaskSettings, { reminderTime, onChange: vi.fn() }));
}

describe('Bereich „Aufgaben“ in den Einstellungen', () => {
  it('nennt die Uhrzeit mit ihrer Beschreibung, als Zeile ohne eigene Überschrift', () => {
    expect(html()).toMatch(/^<div class="set-row">/);
    expect(text(html())).toBe('Erinnern ohne Uhrzeit um Für Termine und Fristen ohne Uhrzeit und für „Morgen früh“.');
  });

  it('die Uhrzeit ist ein Feld für Stunden und Minuten mit dem eingestellten Wert', () => {
    expect(html('07:30')).toContain(
      '<input type="time" class="set-time" aria-label="Erinnern ohne Uhrzeit um" value="07:30"/>',
    );
  });

});

describe('Eingegebene Uhrzeit', () => {
  it('gilt, wenn sie gültig ist und sich ändert', () => {
    expect(acceptedReminderTime('07:30', '09:00')).toBe('07:30');
    expect(acceptedReminderTime('00:00', '09:00')).toBe('00:00');
    expect(acceptedReminderTime('23:59', '09:00')).toBe('23:59');
  });

  it.each([
    ['unverändert', '09:00'],
    ['leer (unvollständig eingegeben)', ''],
    ['ungültig', '24:00'],
    ['ohne führende Null', '7:30'],
    ['mit Sekunden', '07:30:15'],
  ])('gilt nicht: %s', (_label, draft) => {
    expect(acceptedReminderTime(draft, '09:00')).toBeNull();
  });
});
