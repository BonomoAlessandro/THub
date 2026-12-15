import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { Task, TaskList } from '../../src/shared/tasks';
import type { TaskCapture, THubApi, WorkspaceCommand } from '../../src/shared/types';

// Kurzmeldung „Aufgabe erfasst“ oben rechts (Ticket 50), ohne Fenster: Wortlaut mit und ohne Termin und Frist, mit
// neuer Liste und langem Titel, der Stapel mit höchstens drei Meldungen und „+1 weitere Aufgabe erfasst“, der Countdown
// als reine Rechnung (läuft nur, solange THub sichtbar ist und die Maus nicht auf einer Meldung steht) und die Lage oben
// rechts unter der Titelleiste im CSS. `window.thub` ist nachgemacht.

const sent: WorkspaceCommand[] = [];
vi.stubGlobal('window', { thub: { send: (command) => void sent.push(command) } satisfies Partial<THubApi> });

// Erst jetzt laden: Die Kurzmeldungen lesen `window.thub` beim Laden.
const {
  CaptureHold,
  TASK_CAPTURED_MS,
  addCaptured,
  capturedStack,
  currentCapture,
  dropHidden,
  expireCaptured,
  forgetCaptured,
  moreCapturedText,
  nextExpiry,
  remainingAt,
  removeCaptured,
  runCaptured,
  taskCapturedText,
} = await import('../../src/renderer/toasts/taskCaptured');
const { TaskCapturedCard, TaskCapturedNotes } = await import('../../src/renderer/toasts/TaskCapturedNotes');

/** Lokaler Zeitpunkt im Dezember 2026; der 1. ist ein Dienstag. */
const at = (day: number, hours = 0, minutes = 0, month = 12, year = 2026) =>
  new Date(year, month - 1, day, hours, minutes).getTime();
/** Dienstag, 1. Dezember 2026, 10:15. */
const NOW = at(1, 10, 15);

/** Der sichtbare Text eines Markups, mit Leerzeichen zwischen den Elementen. */
function text(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function capture(overrides: Partial<TaskCapture> = {}): TaskCapture {
  return {
    taskId: 't1',
    title: 'Installer testen',
    list: { name: 'THub', color: 'blue' },
    listCreated: false,
    termine: ['2026-12-03T09:00'],
    frist: '2026-12-04',
    ...overrides,
  };
}

function task(c: TaskCapture, overrides: Partial<Task> = {}): Task {
  return {
    id: c.taskId,
    listId: 'l1',
    title: c.title,
    note: '',
    termine: c.termine,
    frist: c.frist,
    createdAt: NOW,
    doneAt: null,
    acknowledged: { termine: [], frist: null },
    ...overrides,
  };
}

const THUB: TaskList = { id: 'l1', name: 'THub', color: 'blue', createdAt: NOW };

describe('Wortlaut', () => {
  it('mit Termin und Frist: „Aufgabe erfasst · THub“, der Titel und die Texte der Zeitleiste', () => {
    expect(taskCapturedText(capture(), NOW)).toEqual({
      heading: 'Aufgabe erfasst',
      list: 'THub',
      title: 'Installer testen',
      dates: { termin: 'Do 03.12. 09:00', frist: 'bis Fr 04.12.' },
      undo: 'Rückgängig',
    });
  });

  it('ohne Termin und Frist: keine Zeile mit Daten', () => {
    expect(taskCapturedText(capture({ termine: [], frist: null }), NOW).dates).toBeNull();
  });

  it('nur Termin oder nur Frist', () => {
    expect(taskCapturedText(capture({ frist: null }), NOW).dates).toEqual({ termin: 'Do 03.12. 09:00', frist: null });
    expect(taskCapturedText(capture({ termine: [] }), NOW).dates).toEqual({ termin: null, frist: 'bis Fr 04.12.' });
  });

  it('heute: nur die Uhrzeit, ein Termin ohne Uhrzeit „heute“, eine Frist ohne Uhrzeit „bis heute“', () => {
    expect(taskCapturedText(capture({ termine: ['2026-12-01T14:00'], frist: '2026-12-01T17:00' }), NOW).dates).toEqual({
      termin: '14:00',
      frist: 'bis 17:00',
    });
    expect(taskCapturedText(capture({ termine: ['2026-12-01'], frist: null }), NOW).dates).toEqual({
      termin: 'heute',
      frist: null,
    });
    expect(taskCapturedText(capture({ termine: [], frist: '2026-12-01' }), NOW).dates).toEqual({
      termin: null,
      frist: 'bis heute',
    });
  });

  it('in einem anderen Jahr mit Jahr', () => {
    expect(taskCapturedText(capture({ termine: ['2027-01-05'], frist: null }), NOW).dates).toEqual({
      termin: 'Di 05.01.2027',
      frist: null,
    });
  });

  it('mit neuer Liste: „neue Liste Post“', () => {
    expect(taskCapturedText(capture({ list: { name: 'Post', color: 'green' }, listCreated: true }), NOW).list).toBe(
      'neue Liste Post',
    );
  });

  it('„+1 weitere Aufgabe erfasst“, „+2 weitere Aufgaben erfasst“', () => {
    expect(moreCapturedText(1)).toBe('+1 weitere Aufgabe erfasst');
    expect(moreCapturedText(2)).toBe('+2 weitere Aufgaben erfasst');
  });

  it('mehrere Termine (Ticket 51): der massgebliche mit „+N“ wie in der Übersicht', () => {
    const termine = ['2026-12-09T09:00', '2026-12-07'];

    expect(taskCapturedText(capture({ termine, frist: '2026-12-11' }), NOW).dates).toEqual({
      termin: 'Mo 07.12. +1',
      frist: 'bis Fr 11.12.',
    });
    expect(taskCapturedText(capture({ termine: [...termine, '2026-12-10'], frist: null }), NOW).dates).toEqual({
      termin: 'Mo 07.12. +2',
      frist: null,
    });
    expect(taskCapturedText(capture({ termine: ['2026-12-01', '2026-12-03'], frist: null }), NOW).dates).toEqual({
      termin: 'heute +1',
      frist: null,
    });
    // Früh nach dem Zeitpunkt: Ohne Uhrzeit zählt `reminderTime`.
    expect(taskCapturedText(capture({ termine: ['2026-12-07', '2026-12-07T08:00'], frist: null }), NOW, '09:00').dates).toEqual({
      termin: 'Mo 07.12. 08:00 +1',
      frist: null,
    });
  });
});

describe('Stand der Aufgabe', () => {
  it('Titel, Liste, Termin und Frist folgen Änderungen; die neue Liste bleibt beim Erfassen', () => {
    const c = capture({ listCreated: true });
    const post: TaskList = { id: 'l2', name: 'Post', color: 'pink', createdAt: NOW };

    expect(
      currentCapture(c, [task(c, { title: 'Installer prüfen', listId: 'l2', termine: [], frist: '2026-12-07' })], [THUB, post]),
    ).toEqual({ ...c, title: 'Installer prüfen', list: { name: 'Post', color: 'pink' }, termine: [], frist: '2026-12-07' });
  });

  it('eine gelöschte Aufgabe hat keine Kurzmeldung mehr', () => {
    expect(currentCapture(capture(), [], [THUB])).toBeNull();
  });
});

/** Kurzmeldungen zu den Titeln, die erste zuerst erfasst; jede eine Sekunde nach der vorigen. */
function notesFor(titles: string[], running = true) {
  let notes = addCaptured([], capture({ taskId: 't1', title: titles[0] }), NOW, running);
  titles.slice(1).forEach((title, k) => {
    notes = addCaptured(notes, capture({ taskId: `t${k + 2}`, title }), NOW + (k + 1) * 1000, running);
  });
  return notes;
}

describe('Stapel', () => {
  it('die neueste oben', () => {
    expect(capturedStack(notesFor(['A', 'B'])).cards.map((n) => n.capture.title)).toEqual(['B', 'A']);
  });

  it('vier Meldungen ergeben drei und „+1 weitere Aufgabe erfasst“', () => {
    const stack = capturedStack(notesFor(['A', 'B', 'C', 'D']));

    expect(stack.cards.map((n) => n.capture.title)).toEqual(['D', 'C', 'B']);
    expect(stack.more).toBe(1);
  });

  it('dieselbe Aufgabe kommt nur einmal', () => {
    const notes = notesFor(['A']);
    expect(addCaptured(notes, capture({ taskId: 't1' }), NOW + 10, true)).toBe(notes);
  });

  it('wegnehmen: eine gezeigte gleitet hinaus und rückt nach dem Ende ihrer Animation weg, eine verborgene sofort', () => {
    const notes = notesFor(['A', 'B', 'C', 'D', 'E']);

    const shownGone = removeCaptured(notes, (n) => n.capture.title === 'D');
    expect(shownGone.map((n) => [n.capture.title, n.leaving])).toEqual([
      ['E', false],
      ['D', true],
      ['C', false],
      ['B', false],
      ['A', false],
    ]);
    // Während sie hinausgleitet, steht sie noch an ihrem Platz; nachgerückt ist die nächste.
    expect(capturedStack(shownGone).cards.map((n) => n.capture.title)).toEqual(['E', 'D', 'C', 'B']);
    expect(capturedStack(shownGone).more).toBe(1);
    expect(forgetCaptured(shownGone, 't4').map((n) => n.capture.title)).toEqual(['E', 'C', 'B', 'A']);

    const hiddenGone = removeCaptured(notes, (n) => n.capture.title === 'A');
    expect(hiddenGone.map((n) => n.capture.title)).toEqual(['E', 'D', 'C', 'B']);
  });

  it('„+1 weitere“ angeklickt: die verborgenen fallen weg, die gezeigten bleiben', () => {
    const notes = dropHidden(notesFor(['A', 'B', 'C', 'D', 'E']));

    expect(notes.map((n) => n.capture.title)).toEqual(['E', 'D', 'C']);
    expect(capturedStack(notes).more).toBe(0);
  });
});

describe('Countdown', () => {
  it('nach rund 5 Sekunden ist eine Meldung abgelaufen und gleitet hinaus', () => {
    const notes = notesFor(['A']);

    expect(TASK_CAPTURED_MS).toBe(5000);
    expect(nextExpiry(notes, NOW)).toBe(5000);
    expect(expireCaptured(notes, NOW + 4999)[0].leaving).toBe(false);
    expect(expireCaptured(notes, NOW + 5000)[0].leaving).toBe(true);
  });

  it('angehalten (Maus darauf oder THub nicht sichtbar) läuft er nicht, danach mit dem Rest weiter', () => {
    let notes = notesFor(['A']);
    notes = runCaptured(notes, false, NOW + 2000);

    expect(remainingAt(notes[0], NOW + 60_000)).toBe(3000);
    expect(nextExpiry(notes, NOW + 60_000)).toBeNull();
    expect(expireCaptured(notes, NOW + 60_000)[0].leaving).toBe(false);

    notes = runCaptured(notes, true, NOW + 60_000);
    expect(nextExpiry(notes, NOW + 60_000)).toBe(3000);
    expect(expireCaptured(notes, NOW + 62_999)[0].leaving).toBe(false);
    expect(expireCaptured(notes, NOW + 63_000)[0].leaving).toBe(true);
  });

  it('eine neue Meldung, während angehalten ist, beginnt erst danach zu laufen', () => {
    const notes = addCaptured(notesFor(['A'], false), capture({ taskId: 't2' }), NOW + 1000, false);

    expect(notes.map((n) => remainingAt(n, NOW + 30_000))).toEqual([5000, 5000]);
  });

  it('die älteren laufen zuerst ab; „+1 weitere“ verschwindet vor den gezeigten', () => {
    const notes = notesFor(['A', 'B', 'C', 'D']);

    const later = expireCaptured(notes, NOW + 5000);
    expect(later.map((n) => n.capture.title)).toEqual(['D', 'C', 'B']);
    expect(capturedStack(later).more).toBe(0);
    expect(nextExpiry(later, NOW + 5000)).toBe(1000);
  });
});

describe('Halten unter der Maus (Ticket 73, Nacharbeit nach dem Review)', () => {
  /** Ein Halten mit nachgemachter Lage: `under` sagt, ob an der Stelle der Maus eine Kurzmeldung liegt. */
  function hold() {
    const state = { under: true, changes: [] as boolean[] };
    const h = new CaptureHold(
      () => state.under,
      (held) => state.changes.push(held),
    );
    return { h, state };
  }

  it('die Maus betritt die Kurzmeldungen: sie halten an; verlässt sie sie, laufen sie weiter', () => {
    const { h, state } = hold();

    h.enter({ x: 1000, y: 250 });
    h.leave();

    expect(state.changes).toEqual([true, false]);
  });

  it('darüber geht eine Erinnerung, die Kurzmeldung rückt unter der stehenden Maus weg: Sie läuft weiter, ohne Mausbewegung', () => {
    const { h, state } = hold();
    h.enter({ x: 1000, y: 250 });

    state.under = false;
    h.recheck();

    expect(state.changes).toEqual([true, false]);
  });

  it('rückt eine andere Kurzmeldung unter die Maus, bleibt es beim Halten', () => {
    const { h, state } = hold();
    h.enter({ x: 1000, y: 250 });

    h.recheck();

    expect(state.changes).toEqual([true]);
  });

  it('es zählt die letzte Stelle der Maus', () => {
    const points: { x: number; y: number }[] = [];
    const h = new CaptureHold(
      (point) => {
        points.push(point);
        return false;
      },
      () => undefined,
    );
    h.enter({ x: 1000, y: 250 });
    h.move({ x: 1010, y: 240 });

    h.recheck();

    expect(points).toEqual([{ x: 1010, y: 240 }]);
  });

  it('ohne Halten prüft es nichts', () => {
    const { h, state } = hold();
    state.under = false;

    h.recheck();

    expect(state.changes).toEqual([]);
  });
});

describe('Markup', () => {
  function cardHtml(c = capture(), leaving = false): string {
    return renderToStaticMarkup(
      createElement(TaskCapturedCard, {
        capture: c,
        countdown: { totalMs: 5000, remainingMs: 5000, running: true },
        leaving,
        now: NOW,
        onShow: vi.fn(),
        onUndo: vi.fn(),
        onDismiss: vi.fn(),
        onLeft: vi.fn(),
      }),
    );
  }

  it('eine Meldung: Symbol, „Aufgabe erfasst · THub“ mit Punkt, Titel, Daten, „Rückgängig“, × und Countdown', () => {
    const html = cardHtml();

    expect(html).toMatch(/^<div class="capture" role="button" title="Aufgabe in der Übersicht zeigen" data-task-id="t1"/);
    expect(text(html)).toBe('Aufgabe erfasst · THub Installer testen Do 03.12. 09:00 bis Fr 04.12. Rückgängig');
    expect(html).toContain('<span class="task-dot" style="background:var(--list-blue)"></span>');
    // Glocke vor dem Termin, Fähnchen vor der Frist.
    expect(html).toMatch(
      /<div class="t-dates"><span class="t-date"><svg[^>]*>.*?<\/svg><span class="t-date-text">Do 03\.12\. 09:00<\/span><\/span>/,
    );
    expect(html).toMatch(/<span class="t-date"><svg[^>]*>.*?<\/svg><span class="t-date-text">bis Fr 04\.12\.<\/span><\/span><\/div>/);
    expect(html).toMatch(/<button type="button" class="t-action" tabindex="-1">Rückgängig<\/button>/);
    expect(html).toMatch(/<button type="button" class="t-close" aria-label="Kurzmeldung schliessen" tabindex="-1">/);
    expect(html).toContain('class="t-progress"');
    expect(html).toContain('--d:5000ms');
  });

  it('mehrere Termine (Ticket 51): „Mo 07.12. +1“ und „bis Fr 11.12.“', () => {
    const html = cardHtml(capture({ termine: ['2026-12-07', '2026-12-09T09:00'], frist: '2026-12-11' }));

    expect(text(html)).toContain('Mo 07.12. +1 bis Fr 11.12.');
  });

  it('ohne Termin und Frist entfällt die Zeile', () => {
    const html = cardHtml(capture({ termine: [], frist: null }));

    expect(html).not.toContain('t-dates');
    expect(text(html)).toBe('Aufgabe erfasst · THub Installer testen Rückgängig');
  });

  it('mit neuer Liste: „Aufgabe erfasst · neue Liste Post“ mit der Farbe der Liste', () => {
    const html = cardHtml(capture({ list: { name: 'Post', color: 'green' }, listCreated: true, termine: [], frist: null }));

    expect(text(html)).toBe('Aufgabe erfasst · neue Liste Post Installer testen Rückgängig');
    expect(html).toContain('background:var(--list-green)');
  });

  it('ein langer Titel bleibt einzeilig und steht ganz im Tooltip', () => {
    const title = 'Den Installer auf einem frischen Rechner ohne Administratorrechte testen und das Ergebnis notieren';
    const html = cardHtml(capture({ title }));

    expect(html).toContain(`<div class="t-title" title="${title}">${title}</div>`);
    const css = readFileSync(new URL('../../src/renderer/styles/app.css', import.meta.url), 'utf8');
    const rule = css.match(/\n\.capture \.t-title\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(rule).toMatch(/white-space:\s*nowrap/);
    expect(rule).toMatch(/text-overflow:\s*ellipsis/);
  });

  it('Termin und Frist mit Jahr und Uhrzeit: Die Frist rückt in eine zweite Zeile, nichts wird hart abgeschnitten (CSS)', () => {
    const html = cardHtml(capture({ termine: ['2027-01-05T09:00', '2027-01-06T10:00'], frist: '2027-01-08T17:00' }));

    expect(text(html)).toContain('Di 05.01.2027 09:00 +1 bis Fr 08.01.2027 17:00');
    const css = readFileSync(new URL('../../src/renderer/styles/app.css', import.meta.url), 'utf8');
    const rule = (selector: string) => css.match(new RegExp(`\\n${selector.replace(/\./g, '\\.')}\\s*\\{([^}]*)\\}`))?.[1] ?? '';
    expect(rule('.t-dates')).toMatch(/flex-wrap:\s*wrap/);
    expect(rule('.t-dates')).not.toMatch(/overflow:\s*hidden/);
    expect(rule('.t-date')).toMatch(/min-width:\s*0/);
    expect(rule('.t-date-text')).toMatch(/text-overflow:\s*ellipsis/);
  });

  it('beim Hinausgleiten mit `out`', () => {
    expect(cardHtml(capture(), true)).toMatch(/^<div class="capture out"/);
  });

  it('Stapel mit vier Meldungen: drei Karten und „+1 weitere Aufgabe erfasst“', () => {
    const notes = notesFor(['A', 'B', 'C', 'D']);
    const tasks = notes.map((n) => task(n.capture));
    const html = renderToStaticMarkup(
      createElement(TaskCapturedNotes, {
        captured: {
          notes,
          add: vi.fn(),
          remove: vi.fn(),
          removeWhere: vi.fn(),
          removeHidden: vi.fn(),
          forget: vi.fn(),
          stack: { ref: vi.fn(), onMouseEnter: vi.fn(), onMouseLeave: vi.fn() },
        },
        tasks,
        lists: [THUB],
        now: NOW,
      }),
    );

    expect(html).toMatch(/^<div class="captures" aria-live="polite">/);
    expect(html.match(/class="capture"/g)).toHaveLength(3);
    expect(text(html)).toMatch(/^Aufgabe erfasst · THub D .* Aufgabe erfasst · THub C .* Aufgabe erfasst · THub B .* \+1 weitere Aufgabe erfasst$/);
    expect(html).toContain('<div class="captures-more" role="button" title="Übersicht öffnen">+1 weitere Aufgabe erfasst</div>');
  });

  it('eine Meldung zu einer gelöschten Aufgabe gleitet hinaus; mit dem Stand beim Erfassen', () => {
    const notes = notesFor(['A', 'B']);
    const html = renderToStaticMarkup(
      createElement(TaskCapturedNotes, {
        captured: {
          notes,
          add: vi.fn(),
          remove: vi.fn(),
          removeWhere: vi.fn(),
          removeHidden: vi.fn(),
          forget: vi.fn(),
          stack: { ref: vi.fn(), onMouseEnter: vi.fn(), onMouseLeave: vi.fn() },
        },
        tasks: [task(notes[1].capture, { title: 'A geändert' })],
        lists: [THUB],
        now: NOW,
      }),
    );

    expect(html).toMatch(/<div class="capture out" role="button" title="[^"]*" data-task-id="t2">/);
    expect(html).toMatch(/<div class="capture" role="button" title="[^"]*" data-task-id="t1">/);
    expect(text(html)).toMatch(/^Aufgabe erfasst · THub B .* Aufgabe erfasst · THub A geändert /);
  });

  it('eine verborgene Meldung zu einer gelöschten Aufgabe fällt aus „+1 weitere“', () => {
    const notes = notesFor(['A', 'B', 'C', 'D']);
    const html = renderToStaticMarkup(
      createElement(TaskCapturedNotes, {
        captured: {
          notes,
          add: vi.fn(),
          remove: vi.fn(),
          removeWhere: vi.fn(),
          removeHidden: vi.fn(),
          forget: vi.fn(),
          stack: { ref: vi.fn(), onMouseEnter: vi.fn(), onMouseLeave: vi.fn() },
        },
        tasks: notes.slice(0, 3).map((n) => task(n.capture)),
        lists: [THUB],
        now: NOW,
      }),
    );

    expect(html.match(/class="capture"/g)).toHaveLength(3);
    expect(html).not.toContain('captures-more');
  });
});

describe('Lage oben rechts unter der Titelleiste', () => {
  const css = readFileSync(new URL('../../src/renderer/styles/app.css', import.meta.url), 'utf8');
  /** Der Inhalt der Regel für genau diesen Selektor. */
  const rule = (selector: string) =>
    css.match(new RegExp(`\\n${selector.replace(/[.[\]]/g, '\\$&')}\\s*\\{([^}]*)\\}`))?.[1] ?? '';
  const zIndex = (selector: string) => Number(/z-index:\s*(\d+)/.exec(rule(selector))?.[1]);

  // Seit Ticket 73 steht die Kurzmeldung in der Spalte oben rechts (`.top-column`) unter den Erinnerungen; ihre Karten
  // stehen wie bisher mit dem Abstand der Hinweise zum Rand unter der Titelleiste und am rechten Fensterrand.
  it('unter der Titelleiste und rechts mit dem Abstand der Hinweise zum Rand', () => {
    const column = rule('.top-column');

    expect(column).toMatch(/position:\s*fixed/);
    expect(column).toMatch(/top:\s*var\(--titlebar-h\)/);
    expect(column).toMatch(/right:\s*0/);
    expect(column).toMatch(/padding:\s*var\(--toast-edge\) var\(--toast-edge\) 0 32px/);
    expect(column).toMatch(/align-items:\s*flex-end/);
    expect(column).toMatch(/pointer-events:\s*none/);
    expect(rule('.captures')).not.toMatch(/position:/);
  });

  it('über den Hinweisen unten rechts, unter Menüs, Dialogen und dem Tooltip', () => {
    const z = zIndex('.top-column');

    expect(z).toBeGreaterThan(zIndex('.toasts'));
    expect(z).toBeLessThan(zIndex('.menu'));
    expect(z).toBeLessThan(zIndex('.overlay'));
    expect(z).toBeLessThan(zIndex('.tip'));
  });

  it('kleiner als die Hinweise unten rechts', () => {
    const width = Number(/width:\s*(\d+)px/.exec(rule('.captures'))?.[1]);
    expect(width).toBeGreaterThan(0);
    expect(width).toBeLessThan(320);
  });
});
