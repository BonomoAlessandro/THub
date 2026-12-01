// Listen-Zuordnung der Aufgaben (Ticket 42, Spezifikation „Aufgaben“, „Listen-Zuordnung“, Regeln 1 und 3 ohne ähnliche
// Namen): In welche Liste eine Aufgabe kommt und welche Farbe eine neue Liste bekommt. Reine Regeln ohne Zugriff auf das
// Dateisystem. Ticket 43 ergänzt hier die Projekt-Listen (Regel 2) und die Ablehnung ähnlicher Namen.

import { GENERAL_LIST_NAME, LIST_COLORS, type ListColor, type TaskList } from '../../shared/tasks';
import { samePath } from './folders';

/**
 * Wohin eine Aufgabe soll:
 * - `named`: Der Nutzer hat eine Liste genannt („Für die Post: …“ → `Post`).
 * - `general`: keine Liste genannt; in diesem Ticket immer „Allgemein“.
 */
export type ListTarget = { kind: 'named'; name: string } | { kind: 'general' };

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
 *    dem Namen, wie der Nutzer ihn geschrieben hat (ohne Leerzeichen am Rand).
 * 3. **„Allgemein“:** die Liste mit dem Aufgaben-Ordner als Ordner. Sie entsteht beim ersten Bedarf; gibt es dann schon
 *    eine freie Liste „Allgemein“, bekommt diese den Ordner. So gibt es nie zwei Listen „Allgemein“.
 */
export function resolveList(lists: readonly TaskList[], target: ListTarget, ctx: ListContext): ResolvedList {
  if (target.kind === 'named') {
    const name = target.name.trim();
    const existing = findListByName(lists, name);
    if (existing) return { lists: [...lists], list: existing, created: false };
    return addList(lists, { name }, ctx);
  }

  const general = lists.find((l) => l.folder !== undefined && samePath(l.folder, ctx.tasksFolder));
  if (general) return { lists: [...lists], list: general, created: false };
  const free = lists.find((l) => l.folder === undefined && sameListName(l.name, GENERAL_LIST_NAME));
  if (free) {
    const list: TaskList = { ...free, folder: ctx.tasksFolder };
    return { lists: lists.map((l) => (l === free ? list : l)), list, created: false };
  }
  return addList(lists, { name: GENERAL_LIST_NAME, folder: ctx.tasksFolder }, ctx);
}

/** Die Liste mit diesem Namen (`sameListName`), falls es eine gibt. */
export function findListByName(lists: readonly TaskList[], name: string): TaskList | undefined {
  return lists.find((l) => sameListName(l.name, name));
}

/** Gleiche Listennamen: ohne Gross- und Kleinschreibung, ohne Leerzeichen am Rand. */
export function sameListName(a: string, b: string): boolean {
  return a.trim().toLocaleLowerCase('de') === b.trim().toLocaleLowerCase('de');
}

/** Die Farbe für eine neue Liste: die am wenigsten benutzte, bei Gleichstand die erste in `LIST_COLORS`. */
export function nextListColor(lists: readonly TaskList[]): ListColor {
  const uses = new Map<ListColor, number>(LIST_COLORS.map((c) => [c, 0]));
  for (const list of lists) uses.set(list.color, (uses.get(list.color) ?? 0) + 1);
  let best: ListColor = LIST_COLORS[0];
  for (const color of LIST_COLORS) if (uses.get(color)! < uses.get(best)!) best = color;
  return best;
}

function addList(lists: readonly TaskList[], { name, folder }: { name: string; folder?: string }, ctx: ListContext): ResolvedList {
  const list: TaskList = { id: ctx.newId(), name, color: nextListColor(lists), createdAt: ctx.now };
  if (folder !== undefined) list.folder = folder;
  return { lists: [...lists, list], list, created: true };
}
