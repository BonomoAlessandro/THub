import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { acceptedReminderTime, TaskSettings } from '../../src/renderer/settings/TaskSettings';

// Abschnitt „Aufgaben“ im Einstellungsdialog (Ticket 48) als Markup, ohne Fenster: „Erinnern ohne Uhrzeit um“ als Feld
// für die Uhrzeit und der Schalter „Mit Windows starten“. Dazu die Regel, wann eine eingegebene Uhrzeit gilt.

/** Der sichtbare Text eines Markups, mit Leerzeichen zwischen den Elementen. */
function text(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function html(reminderTime = '09:00', openAtLogin = false): string {
  return renderToStaticMarkup(createElement(TaskSettings, { reminderTime, openAtLogin, onChange: vi.fn() }));
}

describe('Abschnitt „Aufgaben“ in den Einstellungen', () => {
  it('nennt beide Einstellungen mit ihrer Beschreibung', () => {
    expect(html()).toMatch(/^<section class="set-section"><h4>Aufgaben<\/h4>/);
    expect(text(html())).toBe(
      'Aufgaben ' +
        'Erinnern ohne Uhrzeit um Für Termine und Fristen ohne Uhrzeit und für „Morgen früh“. ' +
        'Mit Windows starten THub startet nach der Anmeldung, damit Erinnerungen auch nach einem Neustart des Rechners ' +
        'kommen. Erinnert wird nur, solange THub läuft.',
    );
  });

  it('die Uhrzeit ist ein Feld für Stunden und Minuten mit dem eingestellten Wert', () => {
    expect(html('07:30')).toContain(
      '<input type="time" class="set-time" aria-label="Erinnern ohne Uhrzeit um" value="07:30"/>',
    );
  });

  it('„Mit Windows starten“ ist ein Schalter, standardmässig aus', () => {
    expect(html()).toContain(
      '<button type="button" role="switch" class="switch" aria-checked="false" aria-label="Mit Windows starten"></button>',
    );
    expect(html('09:00', true)).toContain(
      '<button type="button" role="switch" class="switch on" aria-checked="true" aria-label="Mit Windows starten"></button>',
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
