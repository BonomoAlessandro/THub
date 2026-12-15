import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { Task, TaskList } from '../../src/shared/tasks';
import type { TabSnapshot, TaskCapture, THubApi, ToastSnapshot, WorkspaceCommand } from '../../src/shared/types';
import { fakeComputer } from '../support/fakeComputer';

// Erinnerungen oben rechts (Ticket 73), als Markup ohne Fenster: Die Erinnerungen stehen nur in der Spalte oben, über den
// Kurzmeldungen und in der Reihenfolge ihres Erscheinens; alle übrigen Hinweise nur im Stapel unten. Dazu Lage, Bewegung
// und Scrollen der Spalte im CSS. Wie sich Spalte und Stapel die Höhe teilen, prüft stackPlacement.test.ts.
// `window.thub` ist nachgemacht.

const viaWindow: WorkspaceCommand[] = [];
vi.stubGlobal('window', { thub: { send: (command) => void viaWindow.push(command) } satisfies Partial<THubApi> });

// Erst jetzt laden: Die Kurzmeldungen lesen `window.thub` beim Laden.
const { cardsBelow, moreBelowText, MORE_BELOW_TITLE, placeToasts } = await import('../../src/renderer/toasts/toastPlaces');
const { Toasts } = await import('../../src/renderer/toasts/Toasts');
const { TopColumn } = await import('../../src/renderer/toasts/TopColumn');
const { addCaptured } = await import('../../src/renderer/toasts/taskCaptured');

const OWN = fakeComputer('own');

/** Der sichtbare Text eines Markups, mit Leerzeichen zwischen den Elementen. */
function text(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const reminder = (id: string, title: string, kind: 'termin' | 'frist' = 'termin'): ToastSnapshot => ({
  id,
  kind: 'reminder',
  taskId: `task-${id}`,
  title,
  list: { name: 'THub', color: 'blue' },
  reminder: kind,
});
const batch = (id: string, missed = false): ToastSnapshot => ({
  id,
  kind: 'reminderBatch',
  count: 4,
  titles: ['Doku lesen', 'Steuern', 'Zertifikat erneuern', 'Formular'],
  missed,
});
const finished = (id: string, tabId: string): ToastSnapshot => ({
  id,
  tabId,
  kind: 'finished',
  countdown: { totalMs: 6000, remainingMs: 6000, running: true },
});
const waiting = (id: string, tabId: string): ToastSnapshot => ({ id, tabId, kind: 'waiting' });
const deleted = (id: string): ToastSnapshot => ({
  id,
  kind: 'taskDeleted',
  taskId: 'gone',
  title: 'Alte Aufgabe',
  countdown: { totalMs: 8000, remainingMs: 8000, running: true },
});
const keepAwakeError = (id: string): ToastSnapshot => ({
  id,
  kind: 'keepAwakeError',
  failure: { action: 'on', reason: 'windows', code: 5 },
});

/** Alle Arten, in der Reihenfolge ihres Erscheinens, wie der Kern sie meldet. */
const MIXED: ToastSnapshot[] = [
  reminder('toast-1', 'Installer testen'),
  finished('toast-2', 't1'),
  reminder('toast-3', 'Formular ausfüllen', 'frist'),
  deleted('toast-4'),
  batch('toast-5'),
  waiting('toast-6', 't2'),
  keepAwakeError('toast-7'),
];

function tab(id: string, name: string): TabSnapshot {
  return {
    id,
    name,
    shellId: 'cmd',
    shellName: 'Eingabeaufforderung',
    cwd: 'C:\\dev',
    process: 'running',
    kind: 'claude',
    status: 'finished',
    paused: false,
  };
}

function stackHtml(toasts: ToastSnapshot[]): string {
  return renderToStaticMarkup(
    createElement(Toasts, {
      computer: OWN,
      toasts,
      tabs: [tab('t1', 'notizen'), tab('t2', 'web')],
      groups: [],
      activeTabId: null,
      stack: { ref: vi.fn(), onMouseEnter: vi.fn(), onMouseLeave: vi.fn(), drawn: vi.fn() },
    }),
  );
}

/** Dienstag, 1. Dezember 2026, 10:15. */
const NOW = new Date(2026, 11, 1, 10, 15).getTime();
const THUB: TaskList = { id: 'l1', name: 'THub', color: 'blue', createdAt: NOW };

function capture(taskId: string, title: string): TaskCapture {
  return { taskId, title, list: { name: 'THub', color: 'blue' }, listCreated: false, termine: [], frist: null };
}

function task(c: TaskCapture): Task {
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
  };
}

/** Die Spalte oben mit diesen Hinweisen und Kurzmeldungen zu diesen Titeln (die erste zuerst erfasst). */
function columnHtml(toasts: ToastSnapshot[], captured: string[] = []): string {
  const captures = captured.map((title, k) => capture(`c${k + 1}`, title));
  let notes = addCaptured([], captures[0] ?? capture('c0', ''), NOW, true);
  if (captures.length === 0) notes = [];
  captures.slice(1).forEach((c, k) => {
    notes = addCaptured(notes, c, NOW + (k + 1) * 1000, true);
  });
  return renderToStaticMarkup(
    createElement(TopColumn, {
      computer: OWN,
      toasts,
      reminderTime: '09:00',
      captured: {
        notes,
        add: vi.fn(),
        remove: vi.fn(),
        removeWhere: vi.fn(),
        removeHidden: vi.fn(),
        forget: vi.fn(),
        stack: { ref: vi.fn(), onMouseEnter: vi.fn(), onMouseLeave: vi.fn() },
      },
      tasks: captures.map(task),
      lists: [THUB],
      now: NOW,
      column: { ref: vi.fn(), drawn: vi.fn() },
    }),
  );
}

describe('Aufteilung: Erinnerungen oben, alles andere unten', () => {
  it('die Einzelkarten und der Sammelhinweis gehen nach oben, je in der Reihenfolge ihres Erscheinens', () => {
    const { top, bottom } = placeToasts(MIXED);

    expect(top.map((t) => t.id)).toEqual(['toast-1', 'toast-3', 'toast-5']);
    expect(bottom.map((t) => t.id)).toEqual(['toast-2', 'toast-4', 'toast-6', 'toast-7']);
  });

  it('auch verpasste Erinnerungen stehen oben', () => {
    expect(placeToasts([batch('toast-1', true)]).top.map((t) => t.id)).toEqual(['toast-1']);
  });

  it('der Stapel unten enthält keine Erinnerung mehr, die übrigen Hinweise wie bisher, der neueste oben', () => {
    const html = stackHtml(MIXED);

    expect(html).not.toContain('data-toast-kind="reminder"');
    expect(html).not.toContain('data-toast-kind="reminderBatch"');
    expect(html).not.toContain('Aufgabe fällig');
    expect(html).not.toContain('Frist erreicht');
    expect(html).not.toContain('Aufgaben fällig');
    expect(html).toMatch(/^<div class="toasts" aria-live="polite">/);
    expect(text(html)).toBe(
      'Rechner wach halten ausgeschaltet Windows hat die Anforderung abgelehnt (Fehler 5). ' +
        'Zum erneuten Versuch den Schalter wieder einschalten. ' +
        'web Claude wartet auf deine Bestätigung. Zum Tab wechseln ' +
        '„Alte Aufgabe“ gelöscht Rückgängig ' +
        'notizen Claude ist fertig. Zum Tab wechseln',
    );
  });

  it('nur Erinnerungen: der Stapel unten bleibt leer', () => {
    expect(stackHtml([reminder('toast-1', 'Installer testen'), batch('toast-2')])).toBe(
      '<div class="toasts" aria-live="polite"></div>',
    );
  });
});

describe('Spalte oben rechts', () => {
  it('zuerst die Erinnerungen in der Reihenfolge ihres Erscheinens, eine neue unter den bisherigen', () => {
    const html = columnHtml(MIXED);

    expect(html).toMatch(/^<div class="top-column"><div class="reminders" aria-live="polite">/);
    expect(text(html)).toBe(
      'Aufgabe fällig · THub Installer testen Erledigt Später Öffnen ' +
        'Frist erreicht · THub Formular ausfüllen Erledigt Später Öffnen ' +
        '4 Aufgaben fällig Doku lesen Steuern Zertifikat erneuern + 1 weitere Übersicht öffnen',
    );
    // Hinweise von Claude, Fehler und „gelöscht“ stehen nie oben.
    expect(html).not.toMatch(/data-toast-kind="(finished|waiting|taskDeleted|keepAwakeError)"/);
    expect(text(html)).not.toContain('Claude');
    expect(text(html)).not.toContain('gelöscht');
  });

  it('darunter die Kurzmeldungen nach ihren eigenen Regeln: die neueste oben, höchstens drei und „+1 weitere“', () => {
    const html = columnHtml([reminder('toast-1', 'Installer testen'), reminder('toast-3', 'Doku lesen')], [
      'Erste',
      'Zweite',
      'Dritte',
      'Vierte',
    ]);

    const reminders = html.indexOf('<div class="reminders"');
    const captures = html.indexOf('<div class="captures"');
    expect(reminders).toBeGreaterThanOrEqual(0);
    expect(captures).toBeGreaterThan(reminders);
    // Die Erinnerungen stehen ganz in ihrer Gruppe, vor der ersten Kurzmeldung.
    expect(html.slice(reminders, captures).match(/data-toast-kind="reminder"/g)).toHaveLength(2);
    expect(html.slice(captures)).not.toContain('data-toast-kind');
    expect(text(html)).toBe(
      'Aufgabe fällig · THub Installer testen Erledigt Später Öffnen ' +
        'Aufgabe fällig · THub Doku lesen Erledigt Später Öffnen ' +
        'Aufgabe erfasst · THub Vierte Rückgängig ' +
        'Aufgabe erfasst · THub Dritte Rückgängig ' +
        'Aufgabe erfasst · THub Zweite Rückgängig ' +
        '+1 weitere Aufgabe erfasst',
    );
  });

  it('ohne Erinnerung steht nur die Gruppe da, leer; die Kurzmeldungen stehen wie bisher allein', () => {
    const html = columnHtml([finished('toast-2', 't1')], ['Erste']);

    expect(html).toMatch(/^<div class="top-column"><div class="reminders" aria-live="polite"><\/div><div class="captures"/);
    expect(text(html)).toBe('Aufgabe erfasst · THub Erste Rückgängig');
  });

  it('die Karten der Erinnerungen sind dieselben wie bisher: Knöpfe, ×, kein Countdown, Karte nicht anklickbar', () => {
    const html = columnHtml([reminder('toast-1', 'Installer testen')]);

    expect(html).toContain('<div class="toast reminder termin" role="status" data-toast-kind="reminder" data-reminder="termin">');
    expect(html).toMatch(/<button type="button" class="t-action t-later"[^>]*aria-haspopup="menu" aria-expanded="false"/);
    expect(html).toContain('aria-label="Erinnerung schliessen"');
    expect(html).not.toContain('t-progress');
    expect(html).not.toMatch(/class="toast reminder[^"]*"[^>]*role="button"/);
  });
});

describe('Verborgene Karten unten in der begrenzten Spalte (Nacharbeit nach dem Review)', () => {
  it('zählt Karten, die unten ganz oder teilweise verborgen sind', () => {
    // Sichtbar bis 213 px: Erinnerungen bis 166 und 281, Kurzmeldungen bis 395 und 513.
    expect(cardsBelow(213, [166, 281, 395, 513])).toBe(3);
    expect(cardsBelow(300, [166, 281])).toBe(0);
    // Gerundete Layout-Werte: eine Spur darüber zählt nicht.
    expect(cardsBelow(213, [213.6])).toBe(0);
  });

  it('das Zeichen: „1 weitere unten“, „2 weitere unten“; der Tooltip sagt, was ein Klick tut', () => {
    expect(moreBelowText(1)).toBe('1 weitere unten');
    expect(moreBelowText(2)).toBe('2 weitere unten');
    expect(MORE_BELOW_TITLE).toBe('Weitere Erinnerungen und Kurzmeldungen zeigen');
  });

  it('ohne Grenze an der Spalte steht kein Zeichen da', () => {
    expect(columnHtml([reminder('toast-1', 'Installer testen')], ['Erste'])).not.toContain('top-more');
  });
});

describe('Lage und Bewegung im CSS', () => {
  const css = readFileSync(new URL('../../src/renderer/styles/app.css', import.meta.url), 'utf8');
  /** Der Inhalt der Regel für genau diesen Selektor. */
  const rule = (selector: string) =>
    css.match(new RegExp(`\\n${selector.replace(/[.[\]()+]/g, '\\$&')}\\s*\\{([^}]*)\\}`))?.[1] ?? '';

  it('die Spalte oben: Karten wie die Kurzmeldung unter der Titelleiste, mit Platz für die Schatten', () => {
    const column = rule('.top-column');

    expect(column).toMatch(/top:\s*var\(--titlebar-h\)/);
    expect(column).toMatch(/padding:\s*var\(--toast-edge\) var\(--toast-edge\) 0 32px/);
    // Breit genug für die Erinnerungen wie unten: 320 px Karte, Schatten links, Abstand rechts.
    expect(column).toMatch(/width:\s*calc\(320px \+ 32px \+ var\(--toast-edge\)\)/);
    expect(rule('.reminders')).toMatch(/align-self:\s*stretch/);
  });

  it('scrollt nur mit einer Grenze, ohne Balken', () => {
    expect(rule('.top-column')).not.toMatch(/overflow/);
    expect(rule('.top-column[data-scroll]')).toMatch(/overflow-y:\s*auto/);
    expect(rule('.top-column')).toMatch(/scrollbar-width:\s*none/);
  });

  it('ohne Erinnerung kein Abstand über den Kurzmeldungen', () => {
    expect(rule('.reminders:empty')).toMatch(/display:\s*none/);
    expect(rule('.reminders:not(:empty) + .captures:not(:empty)')).toMatch(/margin-top:\s*10px/);
    expect(rule('.captures')).not.toMatch(/margin-top/);
  });

  it('das Zeichen für verborgene Karten klebt am unteren Rand des sichtbaren Teils und nimmt keinen Platz', () => {
    const more = rule('.top-more');

    expect(more).toMatch(/position:\s*sticky/);
    expect(more).toMatch(/bottom:\s*0/);
    const height = Number(/\n\s*height:\s*(\d+)px/.exec(more)?.[1]);
    expect(height).toBeGreaterThan(0);
    expect(more).toMatch(new RegExp(`margin-top:\\s*-${height}px`));
    expect(more).toMatch(/pointer-events:\s*auto/);
  });

  it('eine Erinnerung gleitet von oben herein wie die Kurzmeldung; mit reduzierter Bewegung ohne Gleiten', () => {
    expect(rule('.reminders > .toast:not(.out)')).toMatch(/animation:\s*capture-in 200ms/);
    expect(rule('.capture')).toMatch(/animation:\s*capture-in 200ms/);
    // Hinaus wie bisher nach rechts.
    expect(rule('.toast.out')).toMatch(/animation:\s*toast-out/);
    const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduced).toMatch(/animation-duration:\s*0\.01ms !important/);
  });
});
