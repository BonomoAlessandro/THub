// Die Aufgaben-Datei `aufgaben.json` (Ticket 42, Spezifikation „Aufgaben“, „Datenmodell und Aufgaben-Datei“), getrennt
// von state.json, mit eigener Schema-Version ab 1. Gelesen wird tolerant: Unbrauchbare Felder fallen auf Standardwerte
// zurück, unbrauchbare Einträge fallen weg, unbekannte Felder werden übergangen. Lädt nie Electron.
//
// Version 2 (Ticket 51): Eine Aufgabe hat beliebig viele Termine (`termine`) statt höchstens eines (`termin`), und
// `acknowledged.termine` nennt die Termine, deren Erinnerung quittiert ist. Eine Datei der Version 1 wird beim Lesen
// übernommen; geschrieben wird immer Version 2.

import { isTaskDate } from '../../shared/taskDates';
import {
  LIST_COLORS,
  normalizeTermine,
  type ListColor,
  type Task,
  type TaskAcknowledged,
  type TaskList,
} from '../../shared/tasks';

/** Die Schema-Version, die THub schreibt. */
export const TASK_FILE_VERSION = 2;

/**
 * Die höchste je vergebene Nummer der Kennungen von Aufgaben („t5“ → 5) und Listen (Ticket 46). Kennungen gelöschter
 * Aufgaben und Listen kommen so nie wieder; sonst bekäme eine neue Aufgabe die Kennung der eben gelöschten, und
 * „Rückgängig“ stiesse mit ihr zusammen.
 */
export interface TaskFileIds {
  task: number;
  list: number;
}

/** Inhalt von `aufgaben.json`. */
export interface TaskFile {
  version: typeof TASK_FILE_VERSION;
  /**
   * Seit Ticket 46, ohne neue Schema-Version: Fehlt der Zähler (Datei einer älteren THub) oder ist er kleiner als der
   * Bestand, ergibt er sich aus den höchsten Nummern im Bestand.
   */
  lastIds: TaskFileIds;
  lists: TaskList[];
  tasks: Task[];
}

export function emptyTaskFile(): TaskFile {
  return { version: TASK_FILE_VERSION, lastIds: { task: 0, list: 0 }, lists: [], tasks: [] };
}

/**
 * Macht aus dem rohen Inhalt der Aufgaben-Datei einen gültigen Stand der Version 2, auch aus einer Datei der Version 1.
 * Eine Aufgabe, deren Liste fehlt, bleibt mit ihrer Listen-Kennung erhalten; der Aufgaben-Kern ordnet sie „Allgemein“
 * zu.
 */
export function readTaskFile(raw: unknown): TaskFile {
  if (!isRecord(raw)) return emptyTaskFile();
  const { lists, tasks } = readEntries(raw);
  const stored = isRecord(raw.lastIds) ? raw.lastIds : {};
  return {
    version: TASK_FILE_VERSION,
    lastIds: {
      task: Math.max(storedNumber(stored.task), highestIdNumber('t', tasks)),
      list: Math.max(storedNumber(stored.list), highestIdNumber('l', lists)),
    },
    lists,
    tasks,
  };
}

/** Die Nummer einer Kennung mit diesem Buchstaben („t12“ → 12); 0 für jede andere Kennung. */
export function idNumber(prefix: string, id: string): number {
  const m = new RegExp(`^${prefix}(\\d+)$`).exec(id);
  return m ? Number(m[1]) : 0;
}

/** Die höchste Nummer unter den Kennungen mit diesem Buchstaben („t1“, „t2“ …); 0 ohne solche Kennungen. */
function highestIdNumber(prefix: string, items: readonly { id: string }[]): number {
  return items.reduce((max, { id }) => Math.max(max, idNumber(prefix, id)), 0);
}

/** Ein gespeicherter Zähler: eine ganze Zahl ab 0, sonst 0. */
function storedNumber(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : 0;
}

function readEntries(raw: Record<string, unknown>): Pick<TaskFile, 'lists' | 'tasks'> {
  const lists: TaskList[] = [];
  const listIds = new Set<string>();
  for (const item of Array.isArray(raw.lists) ? raw.lists : []) {
    const list = readList(item);
    if (!list || listIds.has(list.id)) continue;
    listIds.add(list.id);
    lists.push(list);
  }
  const tasks: Task[] = [];
  const taskIds = new Set<string>();
  for (const item of Array.isArray(raw.tasks) ? raw.tasks : []) {
    const task = readTask(item);
    if (!task || taskIds.has(task.id)) continue;
    taskIds.add(task.id);
    tasks.push(task);
  }
  return { lists, tasks };
}

function readList(raw: unknown): TaskList | null {
  if (!isRecord(raw) || !isNonEmptyString(raw.id) || !isNonEmptyString(raw.name)) return null;
  const list: TaskList = {
    id: raw.id,
    name: raw.name.trim(),
    // Eine unbekannte Farbe (etwa von Hand eingetragen) wird zur letzten, der neutralen.
    color: LIST_COLORS.includes(raw.color as ListColor) ? (raw.color as ListColor) : 'slate',
    createdAt: finiteOr(raw.createdAt, 0),
  };
  if (isNonEmptyString(raw.folder)) list.folder = raw.folder.trim();
  return list;
}

function readTask(raw: unknown): Task | null {
  if (!isRecord(raw) || !isNonEmptyString(raw.id) || !isNonEmptyString(raw.title)) return null;
  const termine = readTermine(raw.termine, raw.termin);
  return {
    id: raw.id,
    listId: typeof raw.listId === 'string' ? raw.listId : '',
    title: raw.title.trim(),
    note: typeof raw.note === 'string' ? raw.note : '',
    termine,
    frist: isTaskDate(raw.frist) ? raw.frist : null,
    createdAt: finiteOr(raw.createdAt, 0),
    doneAt: typeof raw.doneAt === 'number' && Number.isFinite(raw.doneAt) ? raw.doneAt : null,
    acknowledged: readAcknowledged(raw.acknowledged, termine),
  };
}

/**
 * Die Termine einer Aufgabe: aus `termine` (Version 2), ungültige Einträge fallen weg, Doppelte werden zusammengefasst
 * und die Reihenfolge sortiert. Fehlt die Liste, kommt der eine Termin einer Datei der Version 1 (`termin`) hinein.
 */
function readTermine(list: unknown, single: unknown): string[] {
  if (Array.isArray(list)) return normalizeTermine(list.filter(isTaskDate));
  return isTaskDate(single) ? [single] : [];
}

/**
 * Was quittiert ist. Bei den Terminen nur Werte, die die Aufgabe hat; aus Version 1 der quittierte Termin
 * (`acknowledged.termin`), wenn er noch der Termin ist.
 */
function readAcknowledged(raw: unknown, termine: readonly string[]): TaskAcknowledged {
  const a = isRecord(raw) ? raw : {};
  const acked = readTermine(a.termine, a.termin);
  return {
    termine: acked.filter((value) => termine.includes(value)),
    frist: isTaskDate(a.frist) ? a.frist : null,
  };
}

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
