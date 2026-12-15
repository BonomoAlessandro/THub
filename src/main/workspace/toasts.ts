// Hinweise unten rechts im Fenster (Tickets 14 und 22): welche gerade stehen, höchstens einer je Platz und Tab, und der
// Countdown der Hinweise, die von selbst verschwinden; er läuft, solange das Fenster sichtbar ist (Ticket 33). Der
// API-Fehler von Claude (Ticket 49) gehört zu einem Tab und hat keinen Countdown. Dazu der
// Fehler beim Wachhalten (Ticket 31), die unlesbare Aufgaben-Datei (Ticket 42), die gelöschte Aufgabe mit
// „Rückgängig“ (Ticket 46) und die Erinnerungen (Ticket 47), die zu keinem Tab gehören. Wann ein Hinweis kommt und wann
// er geht, entscheidet der Workspace-Kern, bei den Erinnerungen deren Teil des Aufgaben-Kerns (`taskReminders.ts`).
//
// Seit Ticket 69 zeigen mehrere Seiten dieselben Hinweise (Fernsteuerung): Welche Seite welchen Hinweis zeigt und ob ihr
// Fenster sichtbar ist, weiss der Kern; die Tafel fragt ihn danach (`runs`). Ein Countdown läuft, solange eine Seite, die
// den Hinweis zeigt, sichtbar ist, und hält an, solange auf irgendeiner Seite die Maus auf ihm steht.

import type { Task } from '../../shared/tasks';
import type { AccountNotice, ClaudeError, KeepAwakeFailure, ToastCountdown, ToastKind, ToastSnapshot } from '../../shared/types';
import type { CancelTimer, Clock } from './ports';

/** So lange steht ein „fertig“-Hinweis, gezählt nur, solange das Fenster sichtbar ist. */
export const FINISHED_TOAST_MS = 6000;

/** So lange lässt sich das Löschen einer Aufgabe rückgängig machen (Ticket 46), gezählt wie bei „fertig“. */
export const TASK_DELETED_TOAST_MS = 8000;

/** Wie lange ein Hinweis dieser Art steht, in Zeit mit sichtbarem Fenster; ohne Angabe, bis er weggenommen wird. */
const LIFETIME_MS: Partial<Record<ToastKind, number>> = {
  finished: FINISHED_TOAST_MS,
  taskDeleted: TASK_DELETED_TOAST_MS,
};

/**
 * Die Hinweise zum Claude-Status eines Tabs; sie teilen sich einen Platz pro Tab. Der API-Fehler (Ticket 49) steht am
 * Platz von „fertig“: Er ersetzt den „fertig“-Hinweis dieses Turns.
 */
export const STATUS_TOASTS: readonly ToastKind[] = ['waiting', 'finished', 'claudeError'];

/**
 * Welche Hinweise desselben Tabs ein neuer Hinweis dieser Art ersetzt. „Wartet“, „fertig“ und der API-Fehler teilen
 * sich einen Platz; offene Punkte haben einen eigenen und ersetzen dazu „fertig“, weil sie mehr sagen als „Claude ist
 * fertig“.
 */
const REPLACES: Record<ToastKind, readonly ToastKind[]> = {
  waiting: STATUS_TOASTS,
  finished: STATUS_TOASTS,
  claudeError: STATUS_TOASTS,
  openPoints: ['openPoints', 'finished'],
  keepAwakeError: ['keepAwakeError'],
  tasksLoadError: ['tasksLoadError'],
  // Jede gelöschte Aufgabe hat ihren eigenen Hinweis (`showTaskDeleted`).
  taskDeleted: [],
  // Welche Erinnerungen stehen, führt der Aufgaben-Kern selbst (`showReminder`, `updateReminder`).
  reminder: [],
  reminderBatch: [],
  // Ein Hinweis zu den Konten ersetzt den vorigen (Ticket 53, `showAccountNotice`).
  accountNotice: ['accountNotice'],
};

/** Was ein Hinweis zu Erinnerungen zeigt (Ticket 47): eine einzelne oder ein Sammelhinweis, ohne Kennung. */
export type ReminderToastContent =
  | Omit<Extract<ToastSnapshot, { kind: 'reminder' }>, 'id' | 'tabId'>
  | Omit<Extract<ToastSnapshot, { kind: 'reminderBatch' }>, 'id' | 'tabId'>;

/**
 * Was der Kern an einem Hinweis braucht, um zu entscheiden, welche Seite ihn zeigt (Ticket 69): Art, Tab und bei einem
 * Hinweis zu den Konten, ob er an Gäste darf.
 */
export interface ToastInfo {
  kind: ToastKind;
  tabId?: string;
  /** Nur bei Hinweisen zu den Konten: Er darf an Gäste (der gescheiterte Wechsel des Kontos eines Tabs, den sie sehen). */
  guests?: boolean;
}

/** Die Seite, deren Maus ohne Angabe auf einem Hinweis steht: der eigene Rechner (wie `LOCAL_SIDE` im Kern). */
const OWN_SIDE = 'local';

interface Toast {
  id: string;
  /** Der Tab des Hinweises; fehlt beim Fehler des Wachhaltens. */
  tabId?: string;
  kind: ToastKind;
  /** Nur bei Hinweisen zu den Konten (Ticket 69): Er darf an Gäste. */
  guests?: boolean;
  /** Nur bei offenen Punkten. */
  points?: string[];
  /** Nur beim API-Fehler von Claude (Ticket 49). */
  error?: ClaudeError;
  /** Nur beim Fehler des Wachhaltens. */
  failure?: KeepAwakeFailure;
  /** Nur bei der unlesbaren Aufgaben-Datei: wo sie jetzt liegt. */
  backup?: string;
  /** Nur bei der gelöschten Aufgabe: ihr ganzer Stand, mit dem „Rückgängig“ sie zurückholt, solange der Hinweis steht. */
  task?: Task;
  /** Nur bei Erinnerungen: was der Hinweis zeigt. */
  reminder?: ReminderToastContent;
  /** Nur bei Hinweisen zu den Claude-Konten (Ticket 53). */
  notice?: AccountNotice;
  /** Nur bei Hinweisen, die von selbst verschwinden. */
  countdown?: Countdown;
}

interface Countdown {
  total: number;
  /** Übrig beim letzten Anhalten bzw. beim Start, in ms. */
  remaining: number;
  /** Die Seiten, auf denen die Maus auf dem Hinweis steht (Ticket 69); solange eine da ist, hält er an. */
  held: Set<string>;
  /** Seit wann er läuft (Uhr des Kerns), und der Zeitgeber bis zum Ende; beides fehlt, solange er anhält. */
  running?: { since: number; cancel: CancelTimer };
}

/**
 * Die Hinweise, die gerade stehen, in der Reihenfolge ihres Erscheinens. Jede Änderung meldet `changed`, auch ein
 * Countdown, der anhält oder weiterläuft (die Oberfläche zeichnet daraus den Fortschritt).
 */
export class ToastBoard {
  private toasts: Toast[] = [];
  private nextId = 1;

  /**
   * @param runs ob der Countdown dieses Hinweises laufen darf: Ein Fenster, das ihn zeigt, ist sichtbar (nicht minimiert,
   *   versteckt, ganz verdeckt oder hinter dem Sperrbildschirm); ob es den Fokus hat, zählt nicht (Ticket 33). Seit
   *   Ticket 69 das Fenster irgendeiner Seite, die ihn zeigt. Ändert sich die Antwort, meldet der Kern es mit `refresh`.
   */
  constructor(
    private readonly clock: Clock,
    private readonly changed: () => void,
    private readonly runs: (toast: ToastInfo) => boolean,
  ) {}

  /**
   * Zeigt für den Tab einen Hinweis dieser Art; offene Punkte mit ihren Punkten, den API-Fehler (Ticket 49) mit Art und
   * Claudes Text. Die Hinweise des Tabs, die er ersetzt (`REPLACES`), verschwinden dafür.
   */
  show(tabId: string, kind: 'waiting' | 'finished'): void;
  show(tabId: string, kind: 'openPoints', points: string[]): void;
  show(tabId: string, kind: 'claudeError', error: ClaudeError): void;
  show(tabId: string, kind: ToastKind, detail?: string[] | ClaudeError): void {
    const replaced = REPLACES[kind];
    this.drop((t) => t.tabId === tabId && replaced.includes(t.kind));
    const toast: Toast = { id: `toast-${this.nextId++}`, tabId, kind };
    if (kind === 'openPoints') toast.points = Array.isArray(detail) ? [...detail] : [];
    if (kind === 'claudeError' && detail && !Array.isArray(detail)) toast.error = { ...detail };
    const lifetime = LIFETIME_MS[kind];
    if (lifetime !== undefined) {
      toast.countdown = { total: lifetime, remaining: lifetime, held: new Set() };
      this.resume(toast);
    }
    this.toasts.push(toast);
    this.changed();
  }

  /**
   * Zeigt den Fehler beim Wachhalten (Ticket 31). Er gehört zu keinem Tab, hat keinen Countdown und steht höchstens
   * einmal da: Ein neuer ersetzt den bisherigen, mit dem letzten Grund.
   */
  showKeepAwakeError(failure: KeepAwakeFailure): void {
    this.drop((t) => t.kind === 'keepAwakeError');
    this.toasts.push({ id: `toast-${this.nextId++}`, kind: 'keepAwakeError', failure: { ...failure } });
    this.changed();
  }

  /**
   * Zeigt, dass die Aufgaben-Datei unlesbar war und beiseiteliegt (Ticket 42). Wie der Fehler beim Wachhalten: ohne Tab,
   * ohne Countdown, höchstens einmal.
   */
  showTasksLoadError(backup: string): void {
    this.drop((t) => t.kind === 'tasksLoadError');
    this.toasts.push({ id: `toast-${this.nextId++}`, kind: 'tasksLoadError', backup });
    this.changed();
  }

  /**
   * Zeigt, dass eine Aufgabe gelöscht ist (Ticket 46), mit „Rückgängig“: ohne Tab, mit Countdown. Solange er steht, hält
   * er den ganzen Stand der Aufgabe (`takeDeletedTask`); mit ihm verschwindet die Möglichkeit, das Löschen rückgängig zu
   * machen.
   */
  showTaskDeleted(task: Task): void {
    this.drop((t) => t.kind === 'taskDeleted' && t.task?.id === task.id);
    const toast: Toast = {
      id: `toast-${this.nextId++}`,
      kind: 'taskDeleted',
      task: structuredClone(task),
      countdown: { total: TASK_DELETED_TOAST_MS, remaining: TASK_DELETED_TOAST_MS, held: new Set() },
    };
    this.resume(toast);
    this.toasts.push(toast);
    this.changed();
  }

  /**
   * Zeigt einen Hinweis zu den Claude-Konten (Ticket 53), etwa einen abgelehnten Befehl: ohne Tab, ohne Countdown, bis `×`
   * oder ein Klick ihn schliesst. Er ersetzt den vorigen.
   * @param guests er darf auch an Gäste (Ticket 69): der gescheiterte Wechsel des Kontos eines Tabs, den sie sehen
   */
  showAccountNotice(notice: AccountNotice, guests = false): void {
    this.drop((t) => t.kind === 'accountNotice');
    const toast: Toast = { id: `toast-${this.nextId++}`, kind: 'accountNotice', notice: structuredClone(notice) };
    if (guests) toast.guests = true;
    this.toasts.push(toast);
    this.changed();
  }

  /**
   * Zeigt eine Erinnerung oder einen Sammelhinweis (Ticket 47): ohne Tab, ohne Countdown, bis der Aufgaben-Kern ihn
   * wegnimmt (`dismiss`). Liefert die Kennung des Hinweises.
   */
  showReminder(content: ReminderToastContent): string {
    const id = `toast-${this.nextId++}`;
    this.toasts.push({ id, kind: content.kind, reminder: structuredClone(content) });
    this.changed();
    return id;
  }

  /**
   * Ändert, was ein stehender Hinweis zu Erinnerungen zeigt, an seinem Platz und mit derselben Kennung: Ein Sammelhinweis
   * zählt hoch, ein geänderter Titel erscheint. Meldet nur eine Änderung.
   */
  updateReminder(toastId: string, content: ReminderToastContent): void {
    const toast = this.toasts.find((t) => t.id === toastId && t.kind === content.kind);
    if (!toast || JSON.stringify(toast.reminder) === JSON.stringify(content)) return;
    toast.reminder = structuredClone(content);
    this.changed();
  }

  /**
   * Der Stand der gelöschten Aufgabe mit dieser Kennung, solange ihr Hinweis steht; der Hinweis verschwindet dabei.
   * Nichts, wenn er nicht mehr steht (Countdown abgelaufen, mit × geschlossen).
   */
  takeDeletedTask(taskId: string): Task | undefined {
    const toast = this.toasts.find((t) => t.kind === 'taskDeleted' && t.task?.id === taskId);
    if (!toast?.task) return undefined;
    this.drop((t) => t === toast);
    this.changed();
    return structuredClone(toast.task);
  }

  /** Nimmt die Hinweise des Tabs weg; mit `kinds` nur die dieser Arten. */
  dismissTab(tabId: string, kinds?: readonly ToastKind[]): void {
    if (this.drop((t) => t.tabId === tabId && (kinds === undefined || kinds.includes(t.kind)))) this.changed();
  }

  /**
   * Zu welchem Tab der Hinweis mit dieser Kennung gehört (keiner beim Fehler des Wachhaltens) und welcher Art er ist;
   * nichts, wenn er nicht (mehr) steht.
   */
  find(toastId: string): ToastInfo | undefined {
    const toast = this.toasts.find((t) => t.id === toastId);
    return toast && infoOf(toast);
  }

  /** Nimmt den Hinweis mit dieser Kennung weg (× am Hinweis); liefert, zu welchem Tab er gehörte und welcher Art er war. */
  dismiss(toastId: string): { tabId?: string; kind: ToastKind } | undefined {
    const toast = this.toasts.find((t) => t.id === toastId);
    if (!toast) return undefined;
    this.drop((t) => t === toast);
    this.changed();
    return { tabId: toast.tabId, kind: toast.kind };
  }

  /** Nimmt alle Hinweise weg; mit `kinds` nur die dieser Arten. */
  clear(kinds?: readonly ToastKind[]): void {
    this.clearWhere((t) => kinds === undefined || kinds.includes(t.kind));
  }

  /** Nimmt die Hinweise weg, die `pick` nimmt (Ticket 69: die keine Seite mehr zeigt). */
  clearWhere(pick: (toast: ToastInfo) => boolean): void {
    if (this.drop((t) => pick(infoOf(t)))) this.changed();
  }

  /**
   * Die Maus steht auf dem Hinweis bzw. nicht mehr: Solange hält sein Countdown an. Seit Ticket 69 je Seite: Er hält an,
   * solange sie auf irgendeiner Seite auf ihm steht.
   */
  hold(toastId: string, hold: boolean, side: string = OWN_SIDE): void {
    const toast = this.toasts.find((t) => t.id === toastId);
    const countdown = toast?.countdown;
    if (!toast || !countdown || countdown.held.has(side) === hold) return;
    if (hold) countdown.held.add(side);
    else countdown.held.delete(side);
    this.update(toast);
  }

  /**
   * Eine Seite ist weg (Ticket 69, Abbruch): Ihre Maus hält keinen Countdown mehr an. Mit `pick` nur bei den Hinweisen,
   * die `pick` nimmt, etwa denen, die sie nicht mehr zeigt: Deren Karte verschwand ohne `mouseleave`.
   */
  release(side: string, pick: (toast: ToastInfo) => boolean = () => true): void {
    let changed = false;
    for (const toast of this.toasts) {
      if (!toast.countdown?.held.has(side) || !pick(infoOf(toast))) continue;
      toast.countdown.held.delete(side);
      changed = this.update(toast, false) || changed;
    }
    if (changed) this.changed();
  }

  /**
   * Ein Fenster ist sichtbar geworden oder nicht mehr, oder eine Seite zeigt die Hinweise jetzt bzw. nicht mehr (`runs`):
   * Die Countdowns laufen weiter bzw. halten an.
   */
  refresh(): void {
    let changed = false;
    for (const toast of this.toasts) changed = this.update(toast, false) || changed;
    if (changed) this.changed();
  }

  snapshot(): ToastSnapshot[] {
    return this.snapshotFor(() => true);
  }

  /** Die Hinweise, die `pick` nimmt (Ticket 69: die, die eine Seite zeigt), in der Reihenfolge ihres Erscheinens. */
  snapshotFor(pick: (toast: ToastInfo) => boolean): ToastSnapshot[] {
    const now = this.clock.now();
    return this.toasts.filter((toast) => pick(infoOf(toast))).map(({ id, tabId = '', kind, points, error, failure, backup, task, reminder, notice, countdown }): ToastSnapshot => {
      if (kind === 'reminder' || kind === 'reminderBatch') return { id, ...structuredClone(reminder as ReminderToastContent) };
      if (kind === 'accountNotice') return { id, kind, notice: structuredClone(notice ?? { kind: 'nameEmpty', action: 'rename' }) };
      if (kind === 'keepAwakeError') return { id, kind, failure: { ...(failure ?? { action: 'on', reason: 'other' }) } };
      if (kind === 'tasksLoadError') return { id, kind, backup: backup ?? '' };
      if (kind === 'openPoints') return { id, tabId, kind, points: [...(points ?? [])] };
      if (kind === 'claudeError') return { id, tabId, kind, error: { ...(error ?? { kind: 'other', message: '' }) } };
      if (kind === 'waiting' || !countdown) return { id, tabId, kind: 'waiting' };
      const remaining = countdown.running
        ? Math.max(0, countdown.remaining - (now - countdown.running.since))
        : countdown.remaining;
      const shown: ToastCountdown = {
        totalMs: countdown.total,
        remainingMs: remaining,
        running: countdown.running !== undefined,
      };
      if (kind === 'taskDeleted') return { id, kind, taskId: task?.id ?? '', title: task?.title ?? '', countdown: shown };
      return { id, tabId, kind, countdown: shown };
    });
  }

  /**
   * Lässt den Countdown des Hinweises laufen oder anhalten, je nach Sichtbarkeit des Fensters und Maus.
   * @param notify die Änderung gleich melden
   * @returns ob sich etwas geändert hat
   */
  private update(toast: Toast, notify = true): boolean {
    const countdown = toast.countdown;
    if (!countdown) return false;
    const shouldRun = countdown.held.size === 0 && this.runs(infoOf(toast));
    if (shouldRun === (countdown.running !== undefined)) return false;
    if (shouldRun) this.resume(toast);
    else this.pause(countdown);
    if (notify) this.changed();
    return true;
  }

  /** Startet den Countdown, wenn ein Fenster, das ihn zeigt, sichtbar ist und die Maus nirgends auf dem Hinweis steht. */
  private resume(toast: Toast): void {
    const countdown = toast.countdown;
    if (!countdown || countdown.running || countdown.held.size > 0 || !this.runs(infoOf(toast))) return;
    countdown.running = {
      since: this.clock.now(),
      cancel: this.clock.schedule(countdown.remaining, () => {
        countdown.running = undefined;
        this.dismiss(toast.id);
      }),
    };
  }

  private pause(countdown: Countdown): void {
    const running = countdown.running;
    if (!running) return;
    running.cancel();
    countdown.remaining = Math.max(0, countdown.remaining - (this.clock.now() - running.since));
    countdown.running = undefined;
  }

  /** Entfernt die passenden Hinweise samt ihrem Countdown; liefert, ob es welche gab. */
  private drop(match: (toast: Toast) => boolean): boolean {
    const dropped = this.toasts.filter(match);
    if (dropped.length === 0) return false;
    for (const toast of dropped) toast.countdown?.running?.cancel();
    this.toasts = this.toasts.filter((t) => !match(t));
    return true;
  }
}

/** Was der Kern an einem Hinweis braucht (`ToastInfo`). */
function infoOf(toast: Toast): ToastInfo {
  const info: ToastInfo = { kind: toast.kind };
  if (toast.tabId !== undefined) info.tabId = toast.tabId;
  if (toast.guests) info.guests = true;
  return info;
}
