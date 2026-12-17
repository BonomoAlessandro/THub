// Kurzmeldung „Aufgabe erfasst“ oben rechts im Fenster (Ticket 50): Wortlaut, Stapel und Countdown als reine Funktionen
// ohne DOM, damit sie sich prüfen lassen. Der Kern meldet jede Aufgabe, die Claude neu erfasst, mit dem Ereignis
// `taskCaptured`; welche Kurzmeldungen stehen und wie lange, führt die Oberfläche selbst (`TaskCapturedNotes.tsx`).
// Die Zeiten des Countdowns kommen von aussen, in ms einer stetigen Uhr (`performance.now()`). Dazu das Halten unter
// der Maus (`CaptureHold`, seit Ticket 73), mit der Lage der Karten von aussen. Seit Ticket 82 stehen dort auch
// Kurzmeldungen ohne Aufgabe (`addNoticeCaptured`), etwa nach einem Export.

import { DEFAULT_REMINDER_TIME } from '../../shared/taskDates';
import type { Task, TaskList } from '../../shared/tasks';
import { taskDateTexts } from '../../shared/timeline';
import type { TaskCapture } from '../../shared/types';

/** So lange steht eine Kurzmeldung, gezählt nur, solange THub sichtbar ist und die Maus auf keiner Kurzmeldung steht. */
export const TASK_CAPTURED_MS = 5000;

/** So viele Kurzmeldungen stehen höchstens untereinander; die übrigen fasst „+2 weitere Aufgaben erfasst“ zusammen. */
export const TASK_CAPTURED_SHOWN = 3;

/** Was eine Kurzmeldung zeigt. */
export interface TaskCapturedText {
  /** „Aufgabe erfasst“. */
  heading: string;
  /** Die Liste, eine eben entstandene als „neue Liste Post“. */
  list: string;
  title: string;
  /**
   * Termin und Frist mit den Texten der Zeitleiste (Termin „Do 03.12. 09:00“, Frist „bis Fr 04.12.“), mit mehreren
   * Terminen der massgebliche und „+N“ für die übrigen wie in der Übersicht („Mo 07.12. +1“, Ticket 51). Die Kurzmeldung
   * setzt die Glocke vor den Termin und das Fähnchen vor die Frist. `null` ohne Termin und Frist.
   */
  dates: { termin: string | null; frist: string | null } | null;
  /** Der Knopf, der die Aufgabe wieder löscht. */
  undo: string;
}

export function taskCapturedText(
  capture: TaskCapture,
  now: number,
  reminderTime: string = DEFAULT_REMINDER_TIME,
): TaskCapturedText {
  const { terminText, moreTermine, fristText } = taskDateTexts(capture, reminderTime, now);
  const termin = terminText !== null && moreTermine > 0 ? `${terminText} +${moreTermine}` : terminText;
  return {
    heading: 'Aufgabe erfasst',
    list: capture.listCreated ? `neue Liste ${capture.list.name}` : capture.list.name,
    title: capture.title,
    dates: termin === null && fristText === null ? null : { termin, frist: fristText },
    undo: 'Rückgängig',
  };
}

/** Die unterste Zeile eines vollen Stapels: „+1 weitere Aufgabe erfasst“, „+2 weitere Aufgaben erfasst“. */
export function moreCapturedText(count: number): string {
  return count === 1 ? '+1 weitere Aufgabe erfasst' : `+${count} weitere Aufgaben erfasst`;
}

/**
 * Die Kurzmeldung mit dem heutigen Stand ihrer Aufgabe: Titel, Liste, Termin und Frist folgen Änderungen, etwa wenn
 * Claude gleich danach das Datum korrigiert; ob die Liste beim Erfassen neu war, bleibt. `null`, wenn es die Aufgabe nicht
 * mehr gibt.
 */
export function currentCapture(capture: TaskCapture, tasks: readonly Task[], lists: readonly TaskList[]): TaskCapture | null {
  const task = tasks.find((t) => t.id === capture.taskId);
  if (!task) return null;
  const list = lists.find((l) => l.id === task.listId);
  return {
    ...capture,
    title: task.title,
    list: list ? { name: list.name, color: list.color } : capture.list,
    termine: [...task.termine],
    frist: task.frist,
  };
}

/** So lange steht eine Kurzmeldung ohne Aufgabe (Ticket 82): Sie nennt einen Pfad, den man lesen können soll. */
export const NOTICE_MS = 8000;

/**
 * Ticket 82: eine Kurzmeldung ohne Aufgabe, etwa „Exportiert“ mit dem Pfad der Datei oder „Import abgeschlossen“ mit dem
 * Pfad der Sicherung. Kein Klick, nur ×.
 */
export interface CapturedNotice {
  heading: string;
  text: string;
  /** Etwas ist schiefgegangen: Das Zeichen ist rot. */
  error?: boolean;
}

/** Eine stehende Kurzmeldung. */
export interface CapturedNote {
  capture: TaskCapture;
  /**
   * Ticket 69: der Name eines entfernten Rechners, den dieser steuert und auf dem Claude die Aufgabe erfasst hat. Dann
   * kennt die Kurzmeldung nur den Titel (`remoteCapture`), hat keinen Klick und keine Knöpfe.
   */
  from?: string;
  /** Ticket 82: eine Kurzmeldung ohne Aufgabe; `capture` trägt dann nur ihren Schlüssel. */
  notice?: CapturedNotice;
  /** Wie lange sie insgesamt steht, in ms; ohne Angabe `TASK_CAPTURED_MS`. */
  totalMs?: number;
  /** Übrig beim Erscheinen bzw. beim letzten Anhalten, in ms. */
  remainingMs: number;
  /** Seit wann ihr Countdown läuft; `null`, solange er anhält. */
  since: number | null;
  /** Sie gleitet gerade hinaus. */
  leaving: boolean;
}

/** Die stehenden Kurzmeldungen, die neueste zuerst. */
export type CapturedNotes = readonly CapturedNote[];

/**
 * Eine neue Kurzmeldung kommt oben dazu. Läuft der Countdown gerade nicht (Maus auf einer Kurzmeldung, THub nicht
 * sichtbar), beginnt ihrer erst danach. Eine Aufgabe hat höchstens eine; ihre Kennung kommt nie wieder.
 */
export function addCaptured(notes: CapturedNotes, capture: TaskCapture, now: number, running: boolean): CapturedNotes {
  if (notes.some((n) => n.capture.taskId === capture.taskId)) return notes;
  return [{ capture, remainingMs: TASK_CAPTURED_MS, since: running ? now : null, leaving: false }, ...notes];
}

/**
 * Ticket 69: Claude hat auf einem entfernten Rechner, den dieser steuert, eine Aufgabe erfasst. Die Kurzmeldung kommt
 * oben dazu wie eine eigene, kennt aber nur den Titel; `key` ist über alle Kurzmeldungen eindeutig und keine Kennung einer
 * Aufgabe.
 */
export function addRemoteCaptured(
  notes: CapturedNotes,
  key: string,
  from: string,
  title: string,
  now: number,
  running: boolean,
): CapturedNotes {
  const added = addCaptured(notes, remoteCapture(key, title), now, running);
  return added === notes ? notes : [{ ...added[0], from }, ...added.slice(1)];
}

/** Was eine entfernte Kurzmeldung von ihrer Aufgabe kennt: nur den Titel; Liste, Termine und Frist bleiben leer. */
function remoteCapture(key: string, title: string): TaskCapture {
  return { taskId: key, title, list: { name: '', color: 'slate' }, listCreated: false, termine: [], frist: null };
}

/**
 * Ticket 82: eine Kurzmeldung ohne Aufgabe kommt oben dazu, etwa nach einem Export. Sie steht `NOTICE_MS` lang; `key` ist
 * über alle Kurzmeldungen eindeutig und keine Kennung einer Aufgabe.
 */
export function addNoticeCaptured(
  notes: CapturedNotes,
  key: string,
  notice: CapturedNotice,
  now: number,
  running: boolean,
): CapturedNotes {
  if (notes.some((n) => n.capture.taskId === key)) return notes;
  return [
    { capture: remoteCapture(key, notice.heading), notice, remainingMs: NOTICE_MS, totalMs: NOTICE_MS, since: running ? now : null, leaving: false },
    ...notes,
  ];
}

/** Ob eine Kurzmeldung zu einer eigenen Aufgabe gehört (nicht zu einem entfernten Rechner, keine ohne Aufgabe). */
export function ownTaskNote(note: CapturedNote): boolean {
  return note.from === undefined && note.notice === undefined;
}

/** Wie die Kurzmeldung eines entfernten Rechners heisst: „Aufgabe erfasst auf Zuhause“. */
export function remoteCapturedHeading(from: string): string {
  return `Aufgabe erfasst auf ${from}`;
}

/** Was vom Countdown einer Kurzmeldung übrig ist. */
export function remainingAt(note: CapturedNote, now: number): number {
  return note.since === null ? note.remainingMs : Math.max(0, note.remainingMs - (now - note.since));
}

/** Hält alle Countdowns an (`running` falsch) oder lässt sie mit ihrem Rest weiterlaufen. */
export function runCaptured(notes: CapturedNotes, running: boolean, now: number): CapturedNotes {
  if (notes.every((n) => n.leaving || (n.since !== null) === running)) return notes;
  return notes.map((n) => {
    if (n.leaving || (n.since !== null) === running) return n;
    return running ? { ...n, since: now } : { ...n, remainingMs: remainingAt(n, now), since: null };
  });
}

/**
 * Was zu sehen ist: oben die neuesten drei als Karten, an ihrem Platz auch die, die gerade hinausgleiten; `more` zählt
 * die übrigen für „+2 weitere Aufgaben erfasst“.
 */
export function capturedStack(notes: CapturedNotes): { cards: CapturedNote[]; more: number } {
  const active = notes.filter((n) => !n.leaving);
  const shown = new Set(active.slice(0, TASK_CAPTURED_SHOWN));
  return {
    cards: notes.filter((n) => n.leaving || shown.has(n)),
    // Kurzmeldungen eines entfernten Rechners (Ticket 69) zählen nicht mit: Ihre Aufgaben stehen nicht in der eigenen
    // Übersicht, die ein Klick auf die Zeile öffnet. Ebenso die ohne Aufgabe (Ticket 82).
    more: active.filter((n) => !shown.has(n) && ownTaskNote(n)).length,
  };
}

/**
 * Nimmt die Kurzmeldungen weg, für die `pick` zutrifft: Eine gezeigte gleitet hinaus (`forgetCaptured` nach der
 * Animation), eine, die nur in „+2 weitere“ zählt, fällt sofort weg.
 */
export function removeCaptured(notes: CapturedNotes, pick: (note: CapturedNote) => boolean): CapturedNotes {
  const { cards } = capturedStack(notes);
  const next: CapturedNote[] = [];
  let changed = false;
  for (const note of notes) {
    if (note.leaving || !pick(note)) next.push(note);
    else {
      changed = true;
      if (cards.includes(note)) next.push({ ...note, leaving: true });
    }
  }
  return changed ? next : notes;
}

/** Abgelaufene Kurzmeldungen gleiten hinaus bzw. fallen weg. */
export function expireCaptured(notes: CapturedNotes, now: number): CapturedNotes {
  return removeCaptured(notes, (n) => remainingAt(n, now) <= 0);
}

/** Eine Kurzmeldung ist ganz hinausgeglitten. */
export function forgetCaptured(notes: CapturedNotes, taskId: string): CapturedNotes {
  return notes.filter((n) => !(n.leaving && n.capture.taskId === taskId));
}

/** „+2 weitere Aufgaben erfasst“ angeklickt: Was darin zählt, fällt weg; die Karten bleiben. */
export function dropHidden(notes: CapturedNotes): CapturedNotes {
  const { cards } = capturedStack(notes);
  return notes.filter((n) => cards.includes(n));
}

/** In wie vielen ms die nächste Kurzmeldung abläuft; `null`, solange keiner ihrer Countdowns läuft. */
export function nextExpiry(notes: CapturedNotes, now: number): number | null {
  const running = notes.filter((n) => !n.leaving && n.since !== null).map((n) => remainingAt(n, now));
  return running.length > 0 ? Math.min(...running) : null;
}

/** Eine Stelle im Fenster, in CSS-Pixeln wie `clientX` und `clientY`. */
export interface Point {
  x: number;
  y: number;
}

/**
 * Ob die Maus die Kurzmeldungen hält (Ticket 50): ab dem Betreten der Kurzmeldungen, bis sie sie verlässt. Verschiebt
 * sich etwas unter der stehenden Maus, meldet Chromium nicht immer ein Verlassen, und `:hover` bleibt stehen, bis sich
 * die Maus bewegt; etwa wenn darüber eine Erinnerung geht und die Kurzmeldung unter der Maus wegrückt (Ticket 73). Dann
 * entscheidet `recheck`, ob an der zuletzt bekannten Stelle der Maus noch eine Kurzmeldung liegt (`hits`, gemessen von
 * aussen). Ohne DOM, damit es sich prüfen lässt.
 */
export class CaptureHold {
  private held = false;
  /** Wo die Maus zuletzt über den Kurzmeldungen stand; `null` ausserhalb. */
  private point: Point | null = null;

  constructor(
    /** Liegt an dieser Stelle jetzt eine Kurzmeldung (auch eine, die gerade hinausgleitet)? */
    private readonly hits: (point: Point) => boolean,
    /** Das Halten beginnt oder endet. */
    private readonly changed: (held: boolean) => void,
  ) {}

  /** Die Maus betritt die Kurzmeldungen. */
  enter(point: Point | null): void {
    this.point = point;
    this.set(true);
  }

  /** Die Maus bewegt sich über den Kurzmeldungen. */
  move(point: Point): void {
    this.point = point;
  }

  /** Die Maus verlässt die Kurzmeldungen. */
  leave(): void {
    this.point = null;
    this.set(false);
  }

  /**
   * Nach einer Änderung unter der stehenden Maus (Kurzmeldungen oder Erinnerungen darüber kamen oder gingen): Liegt an
   * ihrer Stelle keine Kurzmeldung mehr, hält nichts mehr. Ohne bekannte Stelle bleibt es, wie es ist.
   */
  recheck(): void {
    if (this.held && this.point && !this.hits(this.point)) this.set(false);
  }

  private set(on: boolean): void {
    if (on === this.held) return;
    this.held = on;
    this.changed(on);
  }
}
