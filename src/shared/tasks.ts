// Aufgaben (Spezifikation „Aufgaben“, Ticket 42): Listen und Aufgaben, wie sie Kern und Oberfläche gemeinsam kennen.
// So stehen sie auch in `aufgaben.json` (Version 1). Termin und Frist sind lokale Angaben in der Zeit dieses Rechners,
// mit oder ohne Uhrzeit (`taskDates.ts`); Zeiten der Erfassung und Erledigung in Millisekunden seit 1970.

/**
 * Die acht festen Listenfarben, in der Reihenfolge, in der neue Listen sie bekommen (`nextListColor`). Die
 * Design-Variablen dazu (`--list-<Farbe>`, hell und dunkel) stehen in `src/renderer/styles/tokens.css` (Ticket 45).
 */
export const LIST_COLORS = ['blue', 'green', 'amber', 'red', 'violet', 'teal', 'pink', 'slate'] as const;

export type ListColor = (typeof LIST_COLORS)[number];

/** Name der Liste, in die Aufgaben ohne Liste kommen; ihr Ordner ist der Aufgaben-Ordner. */
export const GENERAL_LIST_NAME = 'Allgemein';

/** Eine Liste. Eine Projekt-Liste und „Allgemein“ haben einen Ordner, eine freie Liste („Post“) keinen. */
export interface TaskList {
  /** Kurz und stabil, z.B. "l1". */
  id: string;
  name: string;
  /** Ordner der Liste; fehlt bei freien Listen. */
  folder?: string;
  color: ListColor;
  createdAt: number;
}

/**
 * Für welchen Wert von Termin bzw. Frist die Erinnerung quittiert ist (erst Ticket 47 benutzt das). Ändert sich der
 * Wert, ist die Erinnerung wieder scharf, ohne dass jemand zurücksetzen muss.
 */
export interface TaskAcknowledged {
  termin: string | null;
  frist: string | null;
}

/** Eine einmalige Aufgabe. */
export interface Task {
  /** Kurz und stabil, z.B. "t1"; so nennt Claude sie in den Werkzeugen. */
  id: string;
  listId: string;
  title: string;
  /** Reiner Text, leer ohne Notiz. */
  note: string;
  /** Wann der Nutzer an die Aufgabe denken will: `JJJJ-MM-TT` oder `JJJJ-MM-TTTHH:MM`, lokale Zeit. */
  termin: string | null;
  /** Bis wann sie erledigt sein muss, in derselben Form. */
  frist: string | null;
  createdAt: number;
  /** Wann sie erledigt wurde; `null`, solange sie offen ist. */
  doneAt: number | null;
  acknowledged: TaskAcknowledged;
}

/** Ob die Aufgabe offen ist. */
export function isOpen(task: Task): boolean {
  return task.doneAt === null;
}

/** Gleiche Listennamen: ohne Gross- und Kleinschreibung, ohne Leerzeichen am Rand. */
export function sameListName(a: string, b: string): boolean {
  return listNameKey(a) === listNameKey(b);
}

/** Ein Listenname zum Vergleichen: ohne Leerzeichen am Rand, klein geschrieben. */
export function listNameKey(name: string): string {
  return name.trim().normalize('NFC').toLocaleLowerCase('de');
}

/** Warum ein neuer Listenname nicht geht (Ticket 46): leer, oder eine andere Liste trägt ihn schon. */
export type ListRenameProblem = 'empty' | 'taken';

/**
 * Ob eine Liste von Hand so heissen darf (Spezifikation „Listen-Zuordnung“, Regel 4): nicht leer und kein Name, den eine
 * andere Liste schon trägt (`sameListName`). Dieselbe Liste darf ihre Schreibweise ändern; ähnliche Namen sind von Hand
 * erlaubt. Kern und Oberfläche prüfen mit derselben Regel; `null` heisst, der Name geht.
 */
export function listRenameProblem(lists: readonly TaskList[], id: string, name: string): ListRenameProblem | null {
  if (name.trim() === '') return 'empty';
  return lists.some((l) => l.id !== id && sameListName(l.name, name)) ? 'taken' : null;
}
