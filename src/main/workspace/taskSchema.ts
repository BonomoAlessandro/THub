// Die Aufgaben-Datei `aufgaben.json` (Ticket 42, Spezifikation „Aufgaben“, „Datenmodell und Aufgaben-Datei“), getrennt
// von state.json, mit eigener Schema-Version ab 1. Gelesen wird tolerant: Unbrauchbare Felder fallen auf Standardwerte
// zurück, unbrauchbare Einträge fallen weg, unbekannte Felder werden übergangen. Lädt nie Electron.

import { isTaskDate } from '../../shared/taskDates';
import { LIST_COLORS, type ListColor, type Task, type TaskAcknowledged, type TaskList } from '../../shared/tasks';

/** Inhalt von `aufgaben.json`. */
export interface TaskFile {
  version: 1;
  lists: TaskList[];
  tasks: Task[];
}

export function emptyTaskFile(): TaskFile {
  return { version: 1, lists: [], tasks: [] };
}

/**
 * Macht aus dem rohen Inhalt der Aufgaben-Datei einen gültigen Stand. Eine Aufgabe, deren Liste fehlt, bleibt mit ihrer
 * Listen-Kennung erhalten; der Aufgaben-Kern ordnet sie „Allgemein“ zu.
 */
export function readTaskFile(raw: unknown): TaskFile {
  if (!isRecord(raw)) return emptyTaskFile();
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
  return { version: 1, lists, tasks };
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
  return {
    id: raw.id,
    listId: typeof raw.listId === 'string' ? raw.listId : '',
    title: raw.title.trim(),
    note: typeof raw.note === 'string' ? raw.note : '',
    termin: isTaskDate(raw.termin) ? raw.termin : null,
    frist: isTaskDate(raw.frist) ? raw.frist : null,
    createdAt: finiteOr(raw.createdAt, 0),
    doneAt: typeof raw.doneAt === 'number' && Number.isFinite(raw.doneAt) ? raw.doneAt : null,
    acknowledged: readAcknowledged(raw.acknowledged),
  };
}

function readAcknowledged(raw: unknown): TaskAcknowledged {
  const a = isRecord(raw) ? raw : {};
  return {
    termin: isTaskDate(a.termin) ? a.termin : null,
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
