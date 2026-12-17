// Aufgaben-Kern (Ticket 42, Spezifikation „Aufgaben“): Listen und einmalige Aufgaben. Ein eigenes Modul neben dem
// Workspace-Kern, ohne Electron; der Workspace-Kern besitzt es und reicht Aufrufe der Claude-Werkzeuge weiter
// (`taskTools.ts`) und die Befehle der Übersicht (Tickets 45 und 46). Er lädt und speichert über den Port
// Aufgaben-Speicher. In welche Liste eine Aufgabe kommt, sagen die Regeln in `taskLists.ts`. Werte prüft der Aufrufer
// (auch die Grenze von `MAX_TERMINE`, die für „Später“ nicht gilt); ungültige Werte sind ein Programmfehler und werfen.

import { postponed, type ReminderValues } from '../../shared/reminders';
import { isTaskDate } from '../../shared/taskDates';
import {
  LIST_COLORS,
  listRenameProblem,
  normalizeTermine,
  type ListColor,
  type ListRenameProblem,
  type Task,
  type TaskList,
} from '../../shared/tasks';
import type { Clock, TaskStorage } from './ports';
import { findListByFolder, resolveList, type ListTarget } from './taskLists';
import { idNumber, readTaskFile, type TaskFile } from './taskSchema';

/** Eine neue Aufgabe. */
export interface NewTask {
  title: string;
  note: string;
  /** Beliebig viele, auch Doppelte und in jeder Reihenfolge; gespeichert werden sie ohne Doppelte und sortiert. */
  termine: readonly string[];
  frist: string | null;
  list: ListTarget;
}

/**
 * Was sich an einer Aufgabe ändern soll; fehlende Felder bleiben. `termine` ist die vollständige neue Liste (Ticket 51),
 * `[]` entfernt alle; `null` bei der Frist entfernt sie. Die Liste nach den Regeln der Listen-Zuordnung (`list`, Claude)
 * oder eine bestehende nach ihrer Kennung (`listId`, von Hand in der Übersicht, Ticket 46).
 */
export interface TaskChange {
  title?: string;
  note?: string;
  termine?: readonly string[];
  frist?: string | null;
  list?: ListTarget;
  listId?: string;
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

  /** Der ganze Inhalt von `aufgaben.json`, wie er jetzt gespeichert würde (Ticket 82, Export); eine Kopie. */
  fileSnapshot(): TaskFile {
    return structuredClone(this.file);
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

  /** Die Liste „Allgemein“: die mit dem Aufgaben-Ordner als Ordner, auch wenn sie umbenannt ist (Ticket 46). */
  generalListId(): string | null {
    return findListByFolder(this.file.lists, this.tasksFolder)?.id ?? null;
  }

  /** Legt eine offene Aufgabe an, in der Liste nach `input.list`; die Liste entsteht bei Bedarf. */
  add(input: NewTask): PlacedTask {
    assertValues(input);
    const placed = this.place(input.list);
    const task: Task = {
      id: this.newId('task'),
      listId: placed.list.id,
      title: input.title.trim(),
      note: input.note,
      termine: normalizeTermine(input.termine),
      frist: input.frist,
      createdAt: this.clock.now(),
      doneAt: null,
      acknowledged: { termine: [], frist: null },
    };
    this.file.tasks.push(task);
    this.save();
    return { task: structuredClone(task), list: structuredClone(placed.list), listCreated: placed.created };
  }

  /**
   * Ändert die genannten Felder; `undefined` für eine unbekannte Kennung. Gespeichert und gemeldet wird nur, was sich
   * ändert. Quittierte Termine, die wegfallen, fallen auch aus `acknowledged` (Ticket 51); ein neuer Termin oder eine
   * neue Frist ist damit wieder scharf.
   */
  update(id: string, change: TaskChange): PlacedTask | undefined {
    const task = this.file.tasks.find((t) => t.id === id);
    if (!task) return undefined;
    assertValues(change);
    if (change.listId !== undefined && !this.file.lists.some((l) => l.id === change.listId)) {
      throw new Error(`Unbekannte Liste: ${change.listId}`);
    }
    const before = JSON.stringify(task);
    const placed = change.list ? this.place(change.list) : undefined;
    if (placed) task.listId = placed.list.id;
    if (change.listId !== undefined) task.listId = change.listId;
    if (change.title !== undefined) task.title = change.title.trim();
    if (change.note !== undefined) task.note = change.note;
    if (change.termine !== undefined) {
      const termine = normalizeTermine(change.termine);
      task.termine = termine;
      task.acknowledged.termine = task.acknowledged.termine.filter((v) => termine.includes(v));
    }
    if (change.frist !== undefined) task.frist = change.frist;
    if (placed?.created || JSON.stringify(task) !== before) this.save();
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

  /**
   * Quittiert eine Erinnerung (Ticket 47) mit den Werten, zu denen sie gehörte. Die Frist hält danach diesen Wert, auch
   * wenn die Aufgabe inzwischen eine andere hat; die neue ist damit wieder scharf. Die Termine kommen zu den quittierten,
   * soweit die Aufgabe sie noch hat (Ticket 51); ein weggefallener Termin bleibt weg. Gespeichert und gemeldet wird nur,
   * was sich ändert; eine unbekannte Kennung ändert nichts.
   */
  acknowledge(id: string, values: ReminderValues): void {
    const task = this.file.tasks.find((t) => t.id === id);
    if (!task) return;
    let changed = false;
    const added = (values.termine ?? []).filter((v) => task.termine.includes(v) && !task.acknowledged.termine.includes(v));
    if (added.length > 0) {
      task.acknowledged.termine = normalizeTermine([...task.acknowledged.termine, ...added]);
      changed = true;
    }
    if (values.frist !== undefined && task.acknowledged.frist !== values.frist) {
      task.acknowledged.frist = values.frist;
      changed = true;
    }
    if (changed) this.save();
  }

  /**
   * „Später“ an einer Erinnerung (Tickets 47 und 51), nachdem sie quittiert ist: Der neue Termin ersetzt die Termine, zu
   * denen sie gehörte (`values.termine`), sonst kommt er dazu, und ist scharf (`postponed`). Die Frist bleibt.
   */
  postpone(id: string, values: ReminderValues, termin: string): void {
    const task = this.file.tasks.find((t) => t.id === id);
    if (!task) return;
    assertValues({ termine: [termin] });
    const before = JSON.stringify(task);
    Object.assign(task, postponed(task, values, termin));
    if (JSON.stringify(task) !== before) this.save();
  }

  /**
   * Löscht eine Aufgabe (Ticket 46) und liefert ihren ganzen Stand, mit dem `restore` sie zurückholt; `undefined` für
   * eine unbekannte Kennung. Ihre Kennung kommt nie wieder.
   */
  delete(id: string): Task | undefined {
    const task = this.file.tasks.find((t) => t.id === id);
    if (!task) return undefined;
    this.file.tasks = this.file.tasks.filter((t) => t !== task);
    this.save();
    return structuredClone(task);
  }

  /**
   * Holt eine gelöschte Aufgabe mit ihrer Kennung und ihrem ganzen Stand zurück („Rückgängig“, Ticket 46), auch mit
   * `acknowledged`. Sie steht danach wieder an ihrem Platz in der Reihenfolge der Erfassung. Ist ihre Liste inzwischen
   * gelöscht, kommt sie nach „Allgemein“. `undefined`, wenn es die Kennung schon gibt.
   */
  restore(deleted: Task): Task | undefined {
    if (this.file.tasks.some((t) => t.id === deleted.id)) return undefined;
    assertValues(deleted);
    const task = structuredClone(deleted);
    if (!this.file.lists.some((l) => l.id === task.listId)) task.listId = this.place({ kind: 'general' }).list.id;
    const number = idNumber('t', task.id);
    const at = this.file.tasks.findIndex(
      (t) => t.createdAt > task.createdAt || (t.createdAt === task.createdAt && idNumber('t', t.id) > number),
    );
    this.file.tasks.splice(at === -1 ? this.file.tasks.length : at, 0, task);
    this.file.lastIds.task = Math.max(this.file.lastIds.task, number);
    this.save();
    return structuredClone(task);
  }

  /**
   * Gibt einer Liste von Hand einen neuen Namen (Ticket 46): ohne Leerzeichen am Rand, nicht leer und nicht der Name
   * einer anderen Liste (ohne Gross/Klein); ähnliche Namen sind erlaubt. Der Ordner bleibt. Liefert, warum es nicht geht,
   * sonst `null` (auch für eine unbekannte Liste oder denselben Namen, die nichts ändern).
   */
  renameList(id: string, name: string): ListRenameProblem | null {
    const problem = listRenameProblem(this.file.lists, id, name);
    if (problem) return problem;
    const list = this.file.lists.find((l) => l.id === id);
    const trimmed = name.trim();
    if (list && list.name !== trimmed) {
      list.name = trimmed;
      this.save();
    }
    return null;
  }

  /** Gibt einer Liste eine der acht Listenfarben (Ticket 46); eine unbekannte Liste oder Farbe ändert nichts. */
  recolorList(id: string, color: ListColor): void {
    if (!LIST_COLORS.includes(color)) throw new Error(`Unbekannte Farbe: ${String(color)}`);
    const list = this.file.lists.find((l) => l.id === id);
    if (!list || list.color === color) return;
    list.color = color;
    this.save();
  }

  /**
   * Löscht eine Liste samt allen ihren Aufgaben, offenen und erledigten (Ticket 46). Eine Projekt-Liste oder „Allgemein“
   * entsteht beim nächsten Erfassen dort neu, mit neuer Kennung. Liefert, ob es die Liste gab.
   */
  deleteList(id: string): boolean {
    if (!this.file.lists.some((l) => l.id === id)) return false;
    this.file.lists = this.file.lists.filter((l) => l.id !== id);
    this.file.tasks = this.file.tasks.filter((t) => t.listId !== id);
    this.save();
    return true;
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
      newId: () => this.newId('list'),
    });
    this.file.lists = resolved.lists;
    return { list: resolved.list, created: resolved.created };
  }

  /**
   * Eine neue Kennung: eins mehr als die höchste je vergebene Nummer („t1“, „t2“ …; „l1“ …). Der Zähler steht in der
   * Datei, damit die Kennung einer gelöschten Aufgabe oder Liste nie wiederkommt, auch nicht nach einem Neustart.
   */
  private newId(kind: keyof TaskFile['lastIds']): string {
    this.file.lastIds[kind] += 1;
    return `${kind === 'task' ? 't' : 'l'}${this.file.lastIds[kind]}`;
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

function assertValues(values: { title?: string; termine?: readonly string[]; frist?: string | null }): void {
  if (values.title !== undefined && values.title.trim() === '') throw new Error('Aufgabe ohne Titel');
  for (const value of [...(values.termine ?? []), values.frist]) {
    if (value !== undefined && value !== null && !isTaskDate(value)) throw new Error(`Ungültiges Datum: ${value}`);
  }
}
