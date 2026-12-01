// Ansicht der Übersicht im Aufgaben-Tab (Ticket 46): nach Zeit oder nach Liste, gefiltert auf eine Liste und mit oder
// ohne Erledigte, als reine Funktionen ohne DOM. Gruppen, Reihenfolge und Texte liefert die gemeinsame Zeitleiste
// (`src/shared/timeline.ts`); hier wird nur ausgewählt und umgruppiert. Die Zahl am Knopf rechnet App.tsx aus der
// ungefilterten Zeitleiste.

import type { Task, TaskList } from '../../shared/tasks';
import type { Timeline, TimelineEntry, TimelineGroup } from '../../shared/timeline';

/** Der Filter, der gilt: die Liste, wenn es sie gibt; sonst `null`, alle Listen. */
export function activeFilter(filter: string | null, lists: readonly TaskList[]): string | null {
  return filter !== null && lists.some((l) => l.id === filter) ? filter : null;
}

/**
 * Die Listen in der Reihenfolge der Übersicht: „Allgemein“ (die Liste mit dem Aufgaben-Ordner, auch umbenannt) zuerst,
 * dann alphabetisch ohne Gross und Klein. So stehen sie auch im Filter und in der Auswahl der aufgeklappten Aufgabe.
 */
export function sortedLists(lists: readonly TaskList[], generalListId: string | null): TaskList[] {
  return [...lists].sort(
    (a, b) =>
      Number(b.id === generalListId) - Number(a.id === generalListId) ||
      a.name.localeCompare(b.name, 'de', { sensitivity: 'base' }) ||
      a.createdAt - b.createdAt,
  );
}

/** Nach Zeit: die Gruppen der Zeitleiste und, eingeblendet, die Erledigten. */
export interface TimeView {
  /** Die Gruppen in der Reihenfolge der Zeitleiste, ohne leere. */
  groups: TimelineGroup[];
  /** Die Erledigten, die neuesten zuerst; leer, wenn sie nicht eingeblendet sind. */
  done: Task[];
}

/** Nach Zeit, gefiltert auf die Liste `filter` (`activeFilter`; `null`: alle). */
export function timeView(timeline: Timeline, filter: string | null, showDone: boolean): TimeView {
  const inList = (task: Task) => filter === null || task.listId === filter;
  const groups =
    filter === null
      ? timeline.groups
      : timeline.groups
          .map((g) => ({ ...g, entries: g.entries.filter((e) => inList(e.task)) }))
          .filter((g) => g.entries.length > 0);
  return { groups, done: showDone ? timeline.done.filter(inList) : [] };
}

/** Eine Liste in der Ansicht nach Liste. */
export interface ListGroup {
  list: TaskList;
  /** Die offenen Aufgaben der Liste in der Reihenfolge der Zeitleiste; auch leer. */
  entries: TimelineEntry[];
  /** Die Erledigten der Liste, die neuesten zuerst; leer, wenn sie nicht eingeblendet sind. */
  done: Task[];
}

/**
 * Nach Liste: jede Liste eine Gruppe (`sortedLists`), auch ohne offene Aufgaben, damit man sie verwalten kann; mit
 * Filter nur diese.
 */
export function listView(
  timeline: Timeline,
  lists: readonly TaskList[],
  generalListId: string | null,
  filter: string | null,
  showDone: boolean,
): ListGroup[] {
  const entries = timeline.groups.flatMap((g) => g.entries);
  return sortedLists(lists, generalListId)
    .filter((list) => filter === null || list.id === filter)
    .map((list) => ({
      list,
      entries: entries.filter((e) => e.task.listId === list.id),
      done: showDone ? timeline.done.filter((t) => t.listId === list.id) : [],
    }));
}
