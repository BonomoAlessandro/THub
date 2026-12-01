// Listen-Zuordnung der Aufgaben (Spezifikation „Aufgaben“, „Listen-Zuordnung“): In welche Liste eine Aufgabe kommt,
// welche Farbe eine neue Liste bekommt und welche Listennamen einander ähneln. Reine Regeln ohne Zugriff auf das
// Dateisystem. Ticket 42 brachte genannte Listen und „Allgemein“ (Regeln 1 und 3), Ticket 43 die Projekt-Listen
// (Regel 2) und die ähnlichen Namen; den Projektordner eines Tabs bestimmt `projectFolder.ts`.

import * as path from 'node:path';
import { GENERAL_LIST_NAME, LIST_COLORS, type ListColor, type TaskList } from '../../shared/tasks';
import { samePath, uniqueName } from './folders';

/**
 * Wohin eine Aufgabe soll:
 * - `named`: Der Nutzer hat eine Liste genannt („Für die Post: …“ → `Post`).
 * - `project`: keine Liste genannt, der Tab arbeitet in diesem Projektordner (`projectFolder`).
 * - `general`: keine Liste genannt, ausserhalb eines Projekts: „Allgemein“.
 */
export type ListTarget = { kind: 'named'; name: string } | { kind: 'project'; folder: string } | { kind: 'general' };

/** Was die Zuordnung von der Umgebung braucht. */
export interface ListContext {
  /** Der Aufgaben-Ordner (`<Datenordner>\aufgaben`), Ordner der Liste „Allgemein“. */
  tasksFolder: string;
  /** Jetzt, als Zeitpunkt der Erfassung einer neuen Liste. */
  now: number;
  /** Eine neue, freie Listen-Kennung. */
  newId: () => string;
}

export interface ResolvedList {
  /** Alle Listen danach, mit einer neuen oder geänderten Liste; dieselben wie vorher, wenn sich nichts ändert. */
  lists: TaskList[];
  /** Die Liste für die Aufgabe. */
  list: TaskList;
  /** Die Liste ist eben erst entstanden. */
  created: boolean;
}

/**
 * Die Liste für eine Aufgabe:
 * 1. **Genannt:** Ein gleicher Name (`sameListName`) ist diese Liste, sonst entsteht eine freie Liste ohne Ordner mit
 *    dem Namen, wie der Nutzer ihn geschrieben hat (ohne Leerzeichen am Rand). Ähnliche Namen lehnt schon das Werkzeug
 *    ab (`similarLists`).
 * 2. **Projekt:** die Liste mit dem Projektordner als Ordner (`folderList`), benannt nach dem Ordner.
 * 3. **„Allgemein“:** die Liste mit dem Aufgaben-Ordner als Ordner, nach derselben Regel wie ein Projekt.
 */
export function resolveList(lists: readonly TaskList[], target: ListTarget, ctx: ListContext): ResolvedList {
  switch (target.kind) {
    case 'named': {
      const name = target.name.trim();
      const existing = findListByName(lists, name);
      if (existing) return { lists: [...lists], list: existing, created: false };
      return addList(lists, { name }, ctx);
    }
    case 'project':
      return folderList(lists, target.folder, folderLabel(target.folder), ctx);
    case 'general':
      return folderList(lists, ctx.tasksFolder, GENERAL_LIST_NAME, ctx);
  }
}

/** Die Liste mit diesem Namen (`sameListName`), falls es eine gibt. */
export function findListByName(lists: readonly TaskList[], name: string): TaskList | undefined {
  return lists.find((l) => sameListName(l.name, name));
}

/** Die Liste mit diesem Ordner (Pfade wie bei Windows verglichen), falls es eine gibt. */
export function findListByFolder(lists: readonly TaskList[], folder: string): TaskList | undefined {
  return lists.find((l) => l.folder !== undefined && samePath(l.folder, folder));
}

/** Gleiche Listennamen: ohne Gross- und Kleinschreibung, ohne Leerzeichen am Rand. */
export function sameListName(a: string, b: string): boolean {
  return listKey(a) === listKey(b);
}

/**
 * Ähnliche Listennamen, die vermutlich dieselbe Liste meinen (ein Tippfehler, „Admins“ statt „Admin“). Nach
 * Kleinschreibung (`sameListName`) gilt:
 * - Der Bearbeitungsabstand (`listNameDistance`) ist höchstens 1, wenn der kürzere Name bis 5 Zeichen hat, sonst
 *   höchstens 2;
 * - oder der eine Name ist der Anfang des anderen, ab 3 Zeichen.
 *
 * Gleiche Namen sind nicht ähnlich, sondern dieselbe Liste.
 */
export function similarListName(a: string, b: string): boolean {
  const x = [...listKey(a)];
  const y = [...listKey(b)];
  if (x.join('') === y.join('')) return false;
  const [shorter, longer] = x.length <= y.length ? [x, y] : [y, x];
  if (shorter.length >= 3 && shorter.every((char, i) => longer[i] === char)) return true;
  return damerauLevenshtein(x, y) <= (shorter.length <= 5 ? 1 : 2);
}

/** Die Listen, deren Name `name` ähnelt (`similarListName`), in ihrer Reihenfolge. */
export function similarLists(lists: readonly TaskList[], name: string): TaskList[] {
  return lists.filter((l) => similarListName(l.name, name));
}

/**
 * Bearbeitungsabstand zweier Listennamen nach Kleinschreibung (`sameListName`): Damerau-Levenshtein, also die kleinste
 * Zahl von Einfügungen, Löschungen, Ersetzungen und Vertauschungen benachbarter Zeichen.
 */
export function listNameDistance(a: string, b: string): number {
  return damerauLevenshtein([...listKey(a)], [...listKey(b)]);
}

/** Die Farbe für eine neue Liste: die am wenigsten benutzte, bei Gleichstand die erste in `LIST_COLORS`. */
export function nextListColor(lists: readonly TaskList[]): ListColor {
  const uses = new Map<ListColor, number>(LIST_COLORS.map((c) => [c, 0]));
  for (const list of lists) uses.set(list.color, (uses.get(list.color) ?? 0) + 1);
  let best: ListColor = LIST_COLORS[0];
  for (const color of LIST_COLORS) if (uses.get(color)! < uses.get(best)!) best = color;
  return best;
}

/**
 * Die Liste eines Ordners (Projekt oder Aufgaben-Ordner):
 * - Eine Liste mit diesem Ordner ist es.
 * - Sonst bekommt eine freie Liste mit dem Namen `name` den Ordner. So gibt es nie zwei Listen „web“ oder „Allgemein“.
 * - Sonst entsteht eine neue Liste mit dem Namen und dem Ordner. Trägt eine Liste mit anderem Ordner den Namen schon,
 *   heisst die neue „<Name> (<Name des übergeordneten Ordners>)“.
 */
function folderList(lists: readonly TaskList[], folder: string, name: string, ctx: ListContext): ResolvedList {
  const own = findListByFolder(lists, folder);
  if (own) return { lists: [...lists], list: own, created: false };
  const free = lists.find((l) => l.folder === undefined && sameListName(l.name, name));
  if (free) {
    const list: TaskList = { ...free, folder };
    return { lists: lists.map((l) => (l === free ? list : l)), list, created: false };
  }
  if (!findListByName(lists, name)) return addList(lists, { name, folder }, ctx);
  const distinct = uniqueName(`${name} (${folderLabel(path.win32.dirname(folder))})`, lists.map((l) => l.name.trim()));
  return addList(lists, { name: distinct, folder }, ctx);
}

function addList(lists: readonly TaskList[], { name, folder }: { name: string; folder?: string }, ctx: ListContext): ResolvedList {
  const list: TaskList = { id: ctx.newId(), name, color: nextListColor(lists), createdAt: ctx.now };
  if (folder !== undefined) list.folder = folder;
  return { lists: [...lists, list], list, created: true };
}

/** Name eines Ordners als Listenname: der letzte Teil des Pfads, bei einer Laufwerkswurzel das Laufwerk (`D:`). */
function folderLabel(dir: string): string {
  return path.win32.basename(dir) || dir.replace(/[\\/]+$/, '');
}

/** Ein Listenname zum Vergleichen: ohne Leerzeichen am Rand, klein geschrieben. */
function listKey(name: string): string {
  return name.trim().normalize('NFC').toLocaleLowerCase('de');
}

/**
 * Damerau-Levenshtein-Abstand (ohne Einschränkung, nach Lowrance und Wagner) zweier Zeichenfolgen. `d[i + 1][j + 1]` ist
 * der Abstand der ersten `i` Zeichen von `a` zu den ersten `j` Zeichen von `b`; Zeile und Spalte 0 sind Randwerte.
 */
function damerauLevenshtein(a: readonly string[], b: readonly string[]): number {
  const max = a.length + b.length;
  const d = Array.from({ length: a.length + 2 }, () => new Array<number>(b.length + 2).fill(0));
  d[0][0] = max;
  for (let i = 0; i <= a.length; i++) {
    d[i + 1][0] = max;
    d[i + 1][1] = i;
  }
  for (let j = 0; j <= b.length; j++) {
    d[0][j + 1] = max;
    d[1][j + 1] = j;
  }
  /** Für jedes Zeichen die letzte Zeile von `a`, in der es vorkam. */
  const lastRow = new Map<string, number>();
  for (let i = 1; i <= a.length; i++) {
    /** Die letzte Spalte von `b` in dieser Zeile, deren Zeichen gleich war. */
    let lastMatch = 0;
    for (let j = 1; j <= b.length; j++) {
      const k = lastRow.get(b[j - 1]) ?? 0;
      const l = lastMatch;
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      if (cost === 0) lastMatch = j;
      d[i + 1][j + 1] = Math.min(
        d[i][j] + cost, // ersetzen
        d[i + 1][j] + 1, // einfügen
        d[i][j + 1] + 1, // löschen
        d[k][l] + (i - k - 1) + 1 + (j - l - 1), // vertauschen
      );
    }
    lastRow.set(a[i - 1], i);
  }
  return d[a.length + 1][b.length + 1];
}
