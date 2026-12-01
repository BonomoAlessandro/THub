// Aufgaben-Kern (Ticket 42, Spezifikation „Aufgaben“): Listen und einmalige Aufgaben. Ein eigenes Modul neben dem
// Workspace-Kern, ohne Electron; der Workspace-Kern besitzt es und reicht Aufrufe der Claude-Werkzeuge weiter
// (`taskTools.ts`). Er lädt und speichert über den Port Aufgaben-Speicher. In welche Liste eine Aufgabe kommt, sagen die
// Regeln in `taskLists.ts`. Werte prüft der Aufrufer; ungültige Werte sind ein Programmfehler und werfen.

import { isTaskDate } from '../../shared/taskDates';
import type { Task, TaskList } from '../../shared/tasks';
import type { Clock, TaskStorage } from './ports';
import { resolveList, type ListTarget } from './taskLists';
import { readTaskFile, type TaskFile } from './taskSchema';

/** Eine neue Aufgabe. */
export interface NewTask {
  title: string;
  note: string;
  termin: string | null;
  frist: string | null;
  list: ListTarget;
}

/** Was sich an einer Aufgabe ändern soll; fehlende Felder bleiben. `null` bei Termin oder Frist entfernt den Wert. */
export interface TaskChange {
  title?: string;
  note?: string;
  termin?: string | null;
  frist?: string | null;
  list?: ListTarget;
}

/** Eine Aufgabe mit ihrer Liste, nach dem Erfassen oder Ändern. */
export interface PlacedTask {
  task: Task;
  list: TaskList;
  /** Die Liste ist dabei entstanden. */
  listCreated: boolean;
}

export class TaskCore {
  private file: TaskFile;
  /**
   * Die beim Laden beiseitegelegte, unlesbare Aufgaben-Datei (`aufgaben.json.corrupt-<Zeit>`); `null`, wenn es keine
   * gab. Der Kern startet dann mit leeren Aufgaben.
   */
  readonly loadError: string | null;
  /** Meldet jede Änderung nach dem Laden (Ticket 44); den Stand beim Laden holt der Workspace-Kern selbst. */
  private changed: () => void = () => {};

  /** @param changed wird nach jeder Änderung aufgerufen, auch durch Claude; nicht beim Laden */
  constructor(
    private readonly storage: TaskStorage,
    private readonly clock: Clock,
    /** Der Aufgaben-Ordner, Ordner der Liste „Allgemein“; legt der Hauptprozess beim Start an. */
    private readonly tasksFolder: string,
    changed?: () => void,
  ) {
    const loaded = storage.load();
    this.loadError = loaded.kind === 'corrupt' ? loaded.backup : null;
    this.file = readTaskFile(loaded.kind === 'loaded' ? loaded.content : null);
    if (this.adoptOrphans()) this.save();
    if (changed) this.changed = changed;
  }

  /** Alle Listen, in der Reihenfolge ihres Entstehens. */
  lists(): TaskList[] {
    return structuredClone(this.file.lists);
  }

  /** Alle Aufgaben, offene und erledigte, in der Reihenfolge ihrer Erfassung. */
  tasks(): Task[] {
    return structuredClone(this.file.tasks);
  }

  task(id: string): Task | undefined {
    const task = this.file.tasks.find((t) => t.id === id);
    return task && structuredClone(task);
  }

  list(id: string): TaskList | undefined {
    const list = this.file.lists.find((l) => l.id === id);
    return list && structuredClone(list);
  }

  /** Legt eine offene Aufgabe an, in der Liste nach `input.list`; die Liste entsteht bei Bedarf. */
  add(input: NewTask): PlacedTask {
    assertValues(input);
    const placed = this.place(input.list);
    const task: Task = {
      id: nextId('t', this.file.tasks),
      listId: placed.list.id,
      title: input.title.trim(),
      note: input.note,
      termin: input.termin,
      frist: input.frist,
      createdAt: this.clock.now(),
      doneAt: null,
      acknowledged: { termin: null, frist: null },
    };
    this.file.tasks.push(task);
    this.save();
    return { task: structuredClone(task), list: structuredClone(placed.list), listCreated: placed.created };
  }

  /** Ändert die genannten Felder; `undefined` für eine unbekannte Kennung. */
  update(id: string, change: TaskChange): PlacedTask | undefined {
    const task = this.file.tasks.find((t) => t.id === id);
    if (!task) return undefined;
    assertValues(change);
    const placed = change.list ? this.place(change.list) : undefined;
    if (placed) task.listId = placed.list.id;
    if (change.title !== undefined) task.title = change.title.trim();
    if (change.note !== undefined) task.note = change.note;
    if (change.termin !== undefined) task.termin = change.termin;
    if (change.frist !== undefined) task.frist = change.frist;
    this.save();
    return {
      task: structuredClone(task),
      list: structuredClone(placed?.list ?? this.listOf(task)),
      listCreated: placed?.created ?? false,
    };
  }

  /**
   * Hakt eine Aufgabe ab (`done`) oder öffnet sie wieder. Eine schon erledigte behält ihren Zeitpunkt der Erledigung.
   * `undefined` für eine unbekannte Kennung.
   */
  setDone(id: string, done: boolean): Task | undefined {
    const task = this.file.tasks.find((t) => t.id === id);
    if (!task) return undefined;
    const doneAt = done ? (task.doneAt ?? this.clock.now()) : null;
    if (doneAt !== task.doneAt) {
      task.doneAt = doneAt;
      this.save();
    }
    return structuredClone(task);
  }

  /** Schreibt vorgemerkte Änderungen sofort, etwa bevor die Antwort an Claude geht und beim Beenden. */
  flush(): void {
    this.storage.flush();
  }

  /** Die Liste einer Aufgabe; nach `adoptOrphans` gibt es sie immer. */
  private listOf(task: Task): TaskList {
    const list = this.file.lists.find((l) => l.id === task.listId);
    if (!list) throw new Error(`Aufgabe ${task.id} ohne Liste`);
    return list;
  }

  /** Bestimmt die Liste nach den Regeln der Listen-Zuordnung und übernimmt eine neue oder geänderte Liste. */
  private place(target: ListTarget): { list: TaskList; created: boolean } {
    const resolved = resolveList(this.file.lists, target, {
      tasksFolder: this.tasksFolder,
      now: this.clock.now(),
      newId: () => nextId('l', this.file.lists),
    });
    this.file.lists = resolved.lists;
    return { list: resolved.list, created: resolved.created };
  }

  /**
   * Aufgaben, deren Liste in der Datei fehlt (etwa von Hand gelöscht), kommen nach „Allgemein“, statt verloren zu gehen.
   * Liefert, ob sich dabei etwas geändert hat.
   */
  private adoptOrphans(): boolean {
    const listIds = new Set(this.file.lists.map((l) => l.id));
    const orphans = this.file.tasks.filter((t) => !listIds.has(t.listId));
    if (orphans.length === 0) return false;
    const { list } = this.place({ kind: 'general' });
    for (const task of orphans) task.listId = list.id;
    return true;
  }

  private save(): void {
    this.storage.save(structuredClone(this.file));
    this.changed();
  }
}

/** Die nächste freie Kennung mit diesem Buchstaben: eins mehr als die höchste Nummer („t1“, „t2“ …). */
function nextId(prefix: string, items: readonly { id: string }[]): string {
  let max = 0;
  for (const { id } of items) {
    const m = new RegExp(`^${prefix}(\\d+)$`).exec(id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `${prefix}${max + 1}`;
}

function assertValues(values: { title?: string; termin?: string | null; frist?: string | null }): void {
  if (values.title !== undefined && values.title.trim() === '') throw new Error('Aufgabe ohne Titel');
  for (const value of [values.termin, values.frist]) {
    if (value !== undefined && value !== null && !isTaskDate(value)) throw new Error(`Ungültiges Datum: ${value}`);
  }
}
