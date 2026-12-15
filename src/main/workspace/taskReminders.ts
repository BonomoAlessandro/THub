// Erinnerungen des Aufgaben-Kerns (Ticket 47, Spezifikation „Aufgaben“, Abschnitt „Erinnerungen“): wann eine Erinnerung
// fällig wird, welche gerade stehen, ihre Hinweise (die Oberfläche zeigt sie seit Ticket 73 oben rechts) und ihre
// Windows-Benachrichtigungen, und was eine Reaktion darauf tut. Ein eigenes Modul neben `tasks.ts`, ohne Electron; der
// Workspace-Kern besitzt es wie den Aufgaben-Kern und meldet ihm jede Änderung der Aufgaben. Die Regeln selbst stehen
// rein in `src/shared/reminders.ts`.
//
// Die Uhr: Geplant wird über den Port Uhr der nächste Zeitpunkt, höchstens bis zur nächsten Minutenprüfung. Ein
// Zeitgeber von Node über rund 24,8 Tage liefe sofort ab, und neues Planen ergäbe eine Schleife im Hauptprozess. Bei
// jedem Auslösen wird mit der Zeit von jetzt neu bewertet; nach einem Ruhezustand oder einer Zeitumstellung holt der
// Kern so spätestens nach einer Minute nach.
//
// Mehrere Termine (Ticket 51): Jeder Termin erinnert für sich. Wird ein weiterer Termin einer Aufgabe fällig, während
// ihre Erinnerung zu einem früheren noch steht, gehört die stehende auch zu ihm: keine zweite Karte, aber eine neue
// Windows-Benachrichtigung. Steht nur eine Erinnerung zur Frist, ohne Termine, erinnert der Termin mit eigener Karte.

import {
  dueReminders,
  isLaterChoice,
  laterTermin,
  mergeReminderValues,
  nextReminderAt,
  reminderBatchBody,
  reminderBatchTitle,
  reminderBody,
  reminderKindOf,
  reminderOutdated,
  remindersBundled,
  reminderTitle,
  type LaterChoice,
  type ReminderKind,
  type ReminderValues,
} from '../../shared/reminders';
import type { ListColor, Task } from '../../shared/tasks';
import type { ReminderAction } from '../../shared/types';
import type { AppWindow, CancelTimer, Clock, CloseNotification, NotificationContent, Notifications } from './ports';
import type { TaskCore } from './tasks';
import type { ReminderToastContent, ToastBoard } from './toasts';

/** Spätestens nach so langer Zeit prüft der Kern wieder, auch ohne nahen Zeitpunkt (Minutenprüfung). */
export const REMINDER_CHECK_MS = 60_000;

/** Eine stehende Erinnerung an eine Aufgabe. */
interface Entry {
  taskId: string;
  /** `frist`, sobald sie zur Frist gehört. */
  kind: ReminderKind;
  /** Die Werte, zu denen sie gehört; Quittieren speichert genau diese. */
  values: ReminderValues;
  /** Was der Hinweis zeigt: Titel und Liste der Aufgabe, mit jeder Änderung nachgeführt. */
  title: string;
  list: { name: string; color: ListColor };
}

/** Ein Hinweis im Stapel samt Windows-Benachrichtigung: eine einzelne Erinnerung oder ein Sammelhinweis. */
interface Card {
  toastId: string;
  batch: boolean;
  /** Nur Sammelhinweis: alle darin waren beim Start schon fällig („3 verpasste Erinnerungen“). */
  missed: boolean;
  /** Eine bei einer einzelnen Erinnerung, beim Sammelhinweis eine pro Aufgabe. */
  entries: Entry[];
  closeNotification: CloseNotification;
}

/** Was die Erinnerungen vom Workspace-Kern brauchen. */
export interface ReminderHost {
  /** Uhrzeit für Termine und Fristen ohne Uhrzeit (`Settings.reminderTime`). */
  reminderTime(): string;
  /**
   * „Öffnen“ oder Klick auf eine Windows-Benachrichtigung: den Aufgaben-Tab zeigen und darin die Aufgabe („Aufgabe
   * zeigen“); `null` beim Sammelhinweis, dann nur die Übersicht.
   */
  reveal(taskId: string | null): void;
}

export class TaskReminders {
  /** Die stehenden Hinweise, ältester zuerst; höchstens ein Sammelhinweis. */
  private cards: Card[] = [];
  private cancelTimer: CancelTimer | null = null;
  /** Eine Prüfung oder Reaktion läuft; Meldungen des Aufgaben-Kerns dabei (vom eigenen Quittieren) übergeht sie. */
  private busy = false;
  private stopped = false;

  constructor(
    private readonly tasks: TaskCore,
    private readonly toasts: ToastBoard,
    private readonly ports: { clock: Clock; notifications: Notifications; window: AppWindow },
    private readonly host: ReminderHost,
  ) {}

  /**
   * Beim Laden: Was schon fällig ist, gilt als verpasst, auch was vor einem Neustart nicht quittiert war. Eine einzelne
   * verpasste Erinnerung erscheint einzeln, mehrere als Sammelhinweis. Danach läuft die Uhr.
   */
  start(): void {
    this.run(() => this.review(true));
  }

  /**
   * Die Aufgaben haben sich geändert, auch durch Claude: Eine Erinnerung zu einer erledigten, gelöschten oder in ihrem
   * Wert geänderten Aufgabe gilt als quittiert; neue oder geänderte Werte können fällig sein.
   */
  tasksChanged(): void {
    this.run(() => this.review(false));
  }

  /** `reminderTime` hat sich geändert: Werte ohne Uhrzeit haben einen neuen Zeitpunkt. */
  reminderTimeChanged(): void {
    this.run(() => this.review(false));
  }

  /** Ob dieser Hinweis eine Erinnerung oder ein Sammelhinweis ist, der noch steht. */
  owns(toastId: string): boolean {
    return this.cards.some((c) => c.toastId === toastId);
  }

  /**
   * Reaktion auf einen Hinweis (`reminderAction`, auch Klick und `×`): Jede quittiert die Erinnerung, speichert sofort
   * und schliesst Hinweis und Windows-Benachrichtigung. „Erledigt“ hakt die Aufgabe ab, „Später“ setzt einen Termin mit
   * Uhrzeit an die Stelle der Termine, zu denen die Erinnerung gehört, sonst kommt er dazu (Ticket 51; die Frist bleibt,
   * auch bei einer Frist-Erinnerung), „Öffnen“ zeigt sie. Ein Sammelhinweis kennt nur „Übersicht öffnen“ (`open`) und
   * Schliessen.
   */
  act(toastId: string, action: ReminderAction, later?: LaterChoice): void {
    const card = this.cards.find((c) => c.toastId === toastId);
    if (!card) return;
    if (card.batch && action !== 'open' && action !== 'dismiss') return;
    if (action === 'later' && !isLaterChoice(later)) return;
    if (action !== 'done' && action !== 'later' && action !== 'open' && action !== 'dismiss') return;
    this.run(() => {
      const [entry] = card.entries;
      const taskId = entry?.taskId ?? '';
      this.acknowledge(card);
      if (action === 'done') this.tasks.setDone(taskId, true);
      if (action === 'later' && later && entry) {
        this.tasks.postpone(taskId, entry.values, laterTermin(later, this.ports.clock.now(), this.host.reminderTime()));
      }
      if (action === 'open') this.host.reveal(card.batch ? null : taskId);
      this.flush();
      this.review(false);
    });
  }

  /**
   * Vor dem Löschen einer Aufgabe (Ticket 46): Ihre Erinnerungen gelten als quittiert. `acknowledged` steht damit im
   * gelöschten Stand, und „Rückgängig“ löst sie nicht noch einmal aus.
   */
  taskDeleting(taskId: string): void {
    this.run(() => {
      for (const card of [...this.cards]) {
        const gone = card.entries.filter((e) => e.taskId === taskId);
        if (gone.length === 0) continue;
        for (const entry of gone) this.tasks.acknowledge(entry.taskId, entry.values);
        this.keep(card, card.entries.filter((e) => e.taskId !== taskId));
      }
      this.flush();
    });
  }

  /**
   * Beim Beenden: keine Prüfungen mehr, und die Windows-Benachrichtigungen schliessen. Was nicht quittiert ist, kommt beim
   * nächsten Start als verpasst wieder. Die Hinweise nimmt der Workspace-Kern mit allen anderen weg.
   */
  stop(): void {
    this.stopped = true;
    this.cancelTimer?.();
    this.cancelTimer = null;
    for (const card of this.cards) card.closeNotification();
    this.cards = [];
  }

  // ---------- Intern ----------

  /** Führt eine Prüfung oder Reaktion aus; Meldungen des Aufgaben-Kerns währenddessen gehen in ihr auf. */
  private run(op: () => void): void {
    if (this.busy || this.stopped) return;
    this.busy = true;
    try {
      op();
    } finally {
      this.busy = false;
    }
  }

  /**
   * Bewertet mit der Zeit von jetzt neu: überholte Erinnerungen quittieren, neu fällige zeigen und den nächsten Zeitpunkt
   * planen.
   * @param missed beim Laden: Was jetzt fällig ist, war schon fällig, als THub geschlossen war
   */
  private review(missed: boolean): void {
    if (this.dropOutdated()) this.flush();
    this.present(missed);
    this.schedule();
  }

  /**
   * Erinnerungen zu erledigten, gelöschten oder in ihrem Wert geänderten Aufgaben gelten als quittiert, mit dem Wert, zu
   * dem sie gehörten. Die übrigen zeigen Titel und Liste ihrer Aufgabe, wie sie jetzt sind. Liefert, ob quittiert wurde.
   */
  private dropOutdated(): boolean {
    let acknowledged = false;
    for (const card of [...this.cards]) {
      const kept: Entry[] = [];
      for (const entry of card.entries) {
        const task = this.tasks.task(entry.taskId);
        if (!reminderOutdated(entry.values, task)) {
          kept.push({ ...entry, ...this.shown(task as Task) });
          continue;
        }
        // Gelöscht ist sie schon quittiert (`taskDeleting`) oder samt ihrer Liste endgültig weg.
        if (task) {
          this.tasks.acknowledge(entry.taskId, entry.values);
          acknowledged = true;
        }
      }
      this.keep(card, kept);
    }
    return acknowledged;
  }

  /**
   * Zeigt, was neu fällig ist: bis zu drei Erinnerungen einzeln, ab vier ein Sammelhinweis, beim Laden ab zwei. Steht
   * schon ein Sammelhinweis, kommen sie dazu, und eine neue Sammel-Benachrichtigung ersetzt die alte. Weitere Termine
   * einer Aufgabe gehören zu ihrer stehenden einzelnen Erinnerung, wenn diese schon zu Terminen gehört (Ticket 51); zu
   * einer reinen Frist-Erinnerung kommen sie als eigene Erinnerung, und eine Frist kommt wie bisher als eigene dazu.
   */
  private present(missed: boolean): void {
    const tasks = this.tasks.tasks();
    const due = dueReminders(tasks, this.host.reminderTime(), this.ports.clock.now(), (taskId, kind, value) =>
      this.cards.some((c) => c.entries.some((e) => e.taskId === taskId && holds(e.values, kind, value))),
    );
    if (due.length === 0) return;
    const entries: Entry[] = [];
    for (const reminder of due) {
      const task = tasks.find((t) => t.id === reminder.taskId) as Task;
      const entry: Entry = { taskId: reminder.taskId, kind: reminder.kind, values: reminder.values, ...this.shown(task) };
      const standing = entry.kind === 'termin' ? this.cards.find((c) => remindsOfTermine(c, entry.taskId)) : undefined;
      if (standing) this.extend(standing, entry);
      else entries.push(entry);
    }
    if (entries.length === 0) return;
    const batch = this.cards.find((c) => c.batch);
    if (batch) {
      this.addToBatch(batch, entries, missed);
      return;
    }
    if (remindersBundled(entries.length, missed)) {
      this.cards.push(this.newCard(true, missed, entries));
      return;
    }
    for (const entry of entries) this.cards.push(this.newCard(false, false, [entry]));
  }

  /** Neue Erinnerungen im stehenden Sammelhinweis: pro Aufgabe eine, mit der neuen zusammen. */
  private addToBatch(card: Card, added: Entry[], missed: boolean): void {
    const entries = [...card.entries];
    for (const entry of added) {
      const index = entries.findIndex((e) => e.taskId === entry.taskId);
      if (index === -1) {
        entries.push(entry);
        continue;
      }
      const values = mergeReminderValues(entries[index].values, entry.values);
      entries[index] = { ...entry, values, kind: reminderKindOf(values) };
    }
    card.entries = entries;
    card.missed = card.missed && missed;
    this.toasts.updateReminder(card.toastId, this.content(card));
    card.closeNotification();
    card.closeNotification = this.notify(card);
  }

  /**
   * Ein weiterer Termin einer Aufgabe wird fällig, während ihre einzelne Erinnerung zu einem früheren Termin steht
   * (Ticket 51): Die stehende gehört nun auch zu ihm, Quittieren quittiert beide. Keine zweite Karte; die
   * Windows-Benachrichtigung kommt neu (die alte schliesst), damit der Nutzer zum neuen Zeitpunkt etwas merkt.
   */
  private extend(card: Card, added: Entry): void {
    const [entry] = card.entries;
    const values = mergeReminderValues(entry.values, added.values);
    card.entries = [{ ...entry, title: added.title, list: added.list, values, kind: reminderKindOf(values) }];
    this.toasts.updateReminder(card.toastId, this.content(card));
    card.closeNotification();
    card.closeNotification = this.notify(card);
  }

  private newCard(batch: boolean, missed: boolean, entries: Entry[]): Card {
    const card: Card = { toastId: '', batch, missed, entries, closeNotification: () => {} };
    card.toastId = this.toasts.showReminder(this.content(card));
    card.closeNotification = this.notify(card);
    return card;
  }

  /** Was der Hinweis zeigt. */
  private content(card: Card): ReminderToastContent {
    if (card.batch) {
      return { kind: 'reminderBatch', count: card.entries.length, titles: card.entries.map((e) => e.title), missed: card.missed };
    }
    const [entry] = card.entries;
    return { kind: 'reminder', taskId: entry.taskId, title: entry.title, list: { ...entry.list }, reminder: entry.kind };
  }

  /** Zeigt die Windows-Benachrichtigung zum Hinweis; ein Klick darauf kommt zu `clicked`. */
  private notify(card: Card): CloseNotification {
    const [entry] = card.entries;
    const content: NotificationContent = card.batch
      ? { title: reminderBatchTitle(card.entries.length, card.missed), body: reminderBatchBody(card.entries.map((e) => e.title)) }
      : { title: reminderTitle(entry.kind), body: reminderBody(entry.title, entry.list.name) };
    try {
      return this.ports.notifications.show(content, () => this.clicked(card));
    } catch (err) {
      // Ohne Windows-Benachrichtigung bleibt der Hinweis in THub.
      console.error('Windows-Benachrichtigung konnte nicht gezeigt werden:', err);
      return () => {};
    }
  }

  /**
   * Klick auf eine Windows-Benachrichtigung: quittiert die Erinnerung, holt das Fenster nach vorne, auch aus dem
   * minimierten Zustand, und zeigt die Aufgabe im Aufgaben-Tab (beim Sammelhinweis nur die Übersicht).
   */
  private clicked(card: Card): void {
    if (!this.cards.includes(card)) return;
    this.run(() => {
      this.acknowledge(card);
      this.ports.window.bringToFront();
      this.host.reveal(card.batch ? null : (card.entries[0]?.taskId ?? null));
      this.flush();
      this.review(false);
    });
  }

  /** Quittiert alle Erinnerungen des Hinweises und nimmt ihn samt Windows-Benachrichtigung weg. */
  private acknowledge(card: Card): void {
    for (const entry of card.entries) this.tasks.acknowledge(entry.taskId, entry.values);
    this.keep(card, []);
  }

  /** Lässt im Hinweis nur noch diese Erinnerungen; ohne eine verschwindet er samt Windows-Benachrichtigung. */
  private keep(card: Card, entries: Entry[]): void {
    if (entries.length === 0) {
      this.cards = this.cards.filter((c) => c !== card);
      card.closeNotification();
      this.toasts.dismiss(card.toastId);
      return;
    }
    card.entries = entries;
    this.toasts.updateReminder(card.toastId, this.content(card));
  }

  /** Titel und Liste einer Aufgabe, wie sie ein Hinweis zeigt. */
  private shown(task: Task): Pick<Entry, 'title' | 'list'> {
    const list = this.tasks.list(task.listId);
    return { title: task.title, list: { name: list?.name ?? '', color: list?.color ?? 'slate' } };
  }

  /** Plant die nächste Prüfung: zum nächsten Zeitpunkt, höchstens bis zur nächsten Minutenprüfung. */
  private schedule(): void {
    this.cancelTimer?.();
    const now = this.ports.clock.now();
    const next = nextReminderAt(this.tasks.tasks(), this.host.reminderTime(), now);
    const delay = next === null ? REMINDER_CHECK_MS : Math.min(next - now, REMINDER_CHECK_MS);
    this.cancelTimer = this.ports.clock.schedule(delay, () => {
      this.cancelTimer = null;
      this.run(() => this.review(false));
    });
  }

  /** Quittiertes steht sofort auf der Platte. */
  private flush(): void {
    try {
      this.tasks.flush();
    } catch (err) {
      console.error('Aufgaben konnten nicht gespeichert werden:', err);
    }
  }
}

/**
 * Ob dieser Hinweis eine einzelne Erinnerung an die Aufgabe ist, die schon zu Terminen gehört (Ticket 51). Nur zu ihr
 * kommt ein weiterer fälliger Termin; eine reine Frist-Erinnerung bleibt, was sie ist, und der Termin erinnert mit
 * eigener Karte „Aufgabe fällig“.
 */
function remindsOfTermine(card: Card, taskId: string): boolean {
  const [entry] = card.entries;
  return !card.batch && entry?.taskId === taskId && (entry.values.termine?.length ?? 0) > 0;
}

/** Ob eine Erinnerung mit diesen Werten zu diesem Termin bzw. dieser Frist gehört. */
function holds(values: ReminderValues, kind: ReminderKind, value: string): boolean {
  return kind === 'frist' ? values.frist === value : (values.termine ?? []).includes(value);
}
