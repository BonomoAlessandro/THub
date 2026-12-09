import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { MenuEntry } from '../../src/renderer/popup/Menu';
import type { THubApi, ToastSnapshot, WorkspaceCommand } from '../../src/shared/types';
import { fakeComputer } from '../support/fakeComputer';

// Hinweise zu Erinnerungen (Ticket 47) als Markup, ohne Fenster: die Erinnerung zum Termin und, orange, zur Frist, der
// Sammelhinweis normal und verpasst und das Menü „Später“. `window.thub` ist nachgemacht und zeichnet die Befehle auf.

const sent: WorkspaceCommand[] = [];
vi.stubGlobal('window', { thub: { send: (command) => void sent.push(command) } satisfies Partial<THubApi> });
/** Der Rechner, von dem die Erinnerungen stammen (Ticket 60). */
const computer = fakeComputer('own', { onSend: (command) => void sent.push(command) });

// Erst jetzt laden; `window.thub` ist ab hier nachgemacht.
const { laterMenuEntries, ReminderBatchToastCard, ReminderToastCard } = await import('../../src/renderer/toasts/ReminderCards');
const { reminderBatchText, reminderText } = await import('../../src/renderer/toasts/reminderText');

/** Lokaler Zeitpunkt im Dezember 2026. */
const at = (day: number, hours = 0, minutes = 0, month = 12, year = 2026) =>
  new Date(year, month - 1, day, hours, minutes).getTime();

/** Der sichtbare Text eines Markups, mit Leerzeichen zwischen den Elementen. */
function text(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const reminder: Extract<ToastSnapshot, { kind: 'reminder' }> = {
  id: 'toast-4',
  kind: 'reminder',
  taskId: 't3',
  title: 'Installer testen',
  list: { name: 'THub', color: 'blue' },
  reminder: 'termin',
};

function reminderHtml(toast = reminder): string {
  return renderToStaticMarkup(
    createElement(ReminderToastCard, { computer, toast, leaving: false, onLeft: vi.fn(), reminderTime: '09:00' }),
  );
}

describe('Erinnerung', () => {
  it('zum Termin: „Aufgabe fällig“ mit der Liste, der Titel und die Knöpfe „Erledigt“, „Später ▾“, „Öffnen“ und ×', () => {
    const html = reminderHtml();

    expect(html).toMatch(/^<div class="toast reminder termin" role="status" data-toast-kind="reminder" data-reminder="termin"/);
    expect(text(html)).toBe('Aufgabe fällig · THub Installer testen Erledigt Später Öffnen');
    expect(html).toContain('<span class="task-dot" style="background:var(--list-blue)"></span>');
    expect(html).toMatch(/<button type="button" class="t-action t-later"[^>]*aria-haspopup="menu" aria-expanded="false"/);
    expect(html).toContain('aria-label="Erinnerung schliessen"');
    // Kein Countdown.
    expect(html).not.toContain('t-progress');
  });

  it('zur Frist: orange markiert als „Frist erreicht“', () => {
    const html = reminderHtml({ ...reminder, reminder: 'frist' });

    expect(html).toMatch(/^<div class="toast reminder frist" role="status" data-toast-kind="reminder" data-reminder="frist"/);
    expect(text(html)).toBe('Frist erreicht · THub Installer testen Erledigt Später Öffnen');
  });

  it('Text', () => {
    expect(reminderText(reminder)).toEqual({ heading: 'Aufgabe fällig', listName: 'THub', title: 'Installer testen' });
  });

  it('beim Verschwinden gleitet sie hinaus', () => {
    const html = renderToStaticMarkup(
      createElement(ReminderToastCard, { computer, toast: reminder, leaving: true, onLeft: vi.fn(), reminderTime: '09:00' }),
    );

    expect(html).toMatch(/^<div class="toast reminder termin out"/);
  });
});

describe('Sammelhinweis', () => {
  const batch: Extract<ToastSnapshot, { kind: 'reminderBatch' }> = {
    id: 'toast-7',
    kind: 'reminderBatch',
    count: 5,
    titles: ['Installer testen', 'Formular ausfüllen', 'Zertifikat erneuern', 'Doku lesen', 'Steuern'],
    missed: false,
  };

  it('„5 Aufgaben fällig“ mit den ersten drei Titeln, „+ 2 weitere“ und „Übersicht öffnen“', () => {
    const html = renderToStaticMarkup(
      createElement(ReminderBatchToastCard, { computer, toast: batch, leaving: false, onLeft: vi.fn() }),
    );

    expect(html).toMatch(/^<div class="toast reminder batch" role="status" data-toast-kind="reminderBatch">/);
    expect(text(html)).toBe(
      '5 Aufgaben fällig Installer testen Formular ausfüllen Zertifikat erneuern + 2 weitere Übersicht öffnen',
    );
    expect(html).toContain('aria-label="Erinnerungen schliessen"');
  });

  it('verpasst: „3 verpasste Erinnerungen“', () => {
    const missed = { ...batch, count: 3, titles: batch.titles.slice(0, 3), missed: true };
    const html = renderToStaticMarkup(
      createElement(ReminderBatchToastCard, { computer, toast: missed, leaving: false, onLeft: vi.fn() }),
    );

    expect(html).toMatch(/data-toast-kind="reminderBatch" data-missed="true"/);
    expect(text(html)).toBe('3 verpasste Erinnerungen Installer testen Formular ausfüllen Zertifikat erneuern Übersicht öffnen');
    expect(reminderBatchText(missed).more).toBeNull();
  });
});

describe('Menü „Später“', () => {
  function entries(now: number, reminderTime = '09:00') {
    sent.length = 0;
    return laterMenuEntries(now, reminderTime, (later) =>
      window.thub.send({ type: 'reminderAction', toastId: 'toast-4', action: 'later', later }),
    ) as Extract<MenuEntry, { kind: 'item' }>[];
  }

  it('die vier Zeiten, rechts der neue Termin: heute nur die Uhrzeit, sonst mit Wochentag und Datum', () => {
    // Dienstag, 1. Dezember 2026, 10:15.
    expect(entries(at(1, 10, 15)).map((e) => [e.label, e.kbd])).toEqual([
      ['In 1 Stunde', '11:15'],
      ['In 3 Stunden', '13:15'],
      ['Morgen früh', 'Mi 02.12. 09:00'],
      ['Nächsten Montag früh', 'Mo 07.12. 09:00'],
    ]);
  });

  it('am späten Abend und an einem Montag, mit einer eigenen `reminderTime`', () => {
    // Montag, 30. November 2026, 22:30.
    expect(entries(at(30, 22, 30, 11), '07:30').map((e) => e.kbd)).toEqual([
      '23:30',
      'Di 01.12. 01:30',
      'Di 01.12. 07:30',
      'Mo 07.12. 07:30',
    ]);
  });

  it('eine Wahl schickt `reminderAction` mit `later`', () => {
    const items = entries(at(1, 10, 15));

    items[2].run();

    expect(sent).toEqual([{ type: 'reminderAction', toastId: 'toast-4', action: 'later', later: 'tomorrow' }]);
  });
});
