import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Task, TaskList } from '../../shared/tasks';
import type { TaskCapture, ToastCountdown } from '../../shared/types';
import { openTasks } from '../commands';
import { AlertIcon, BellIcon, CheckIcon, CloseIcon, FlagIcon, TasksIcon } from '../icons';
import { listColorVar } from '../tasks/tasksOverview';
import {
  CaptureHold,
  TASK_CAPTURED_MS,
  addCaptured,
  addNoticeCaptured,
  addRemoteCaptured,
  capturedStack,
  currentCapture,
  dropHidden,
  expireCaptured,
  forgetCaptured,
  moreCapturedText,
  nextExpiry,
  ownTaskNote,
  remoteCapturedHeading,
  removeCaptured,
  runCaptured,
  taskCapturedText,
  type CapturedNote,
  type CapturedNotes,
  type CapturedNotice,
} from './taskCaptured';
import { CountdownLine } from './Toasts';

const api = window.thub;

/** Die Kurzmeldungen und wie die Oberfläche sie ändert; App.tsx hält sie, damit das Ereignis `taskCaptured` sie erreicht. */
export interface TaskCapturedState {
  /** Die stehenden Kurzmeldungen, die neueste zuerst. */
  notes: CapturedNotes;
  /** Ereignis `taskCaptured`: oben kommt eine dazu. */
  add(capture: TaskCapture): void;
  /** Ticket 69: Auf einem entfernten Rechner, den dieser steuert, hat Claude eine Aufgabe mit diesem Titel erfasst. */
  addRemote?(from: string, title: string): void;
  /** Ticket 82: eine Kurzmeldung ohne Aufgabe, etwa „Exportiert“ mit dem Pfad. */
  addNotice?(notice: CapturedNotice): void;
  /** Nimmt die Kurzmeldung dieser Aufgabe weg (Klick, „Rückgängig“, ×). */
  remove(taskId: string): void;
  /** Nimmt alle weg, für die `pick` zutrifft. */
  removeWhere(pick: (note: CapturedNote) => boolean): void;
  /** „+2 weitere Aufgaben erfasst“ angeklickt: Was darin zählt, fällt weg. */
  removeHidden(): void;
  /** Eine Kurzmeldung ist ganz hinausgeglitten. */
  forget(taskId: string): void;
  /** Für `.captures`: die Ref und das Halten unter der Maus. */
  stack: {
    ref(element: HTMLDivElement | null): void;
    onMouseEnter(event?: MousePoint): void;
    /** Merkt sich, wo die Maus steht (Ticket 73, für `recheck`). */
    onMouseMove?(event: MousePoint): void;
    onMouseLeave(): void;
    /**
     * Ticket 73: Über den Kurzmeldungen kam oder ging etwas (eine Erinnerung), und sie sind unter der stehenden Maus
     * verrückt. Liegt dort keine mehr, hält nichts mehr; Chromium meldet das Verlassen dann nicht immer.
     */
    recheck?(): void;
  };
}

/** Die Stelle der Maus aus einem Mausereignis. */
interface MousePoint {
  clientX: number;
  clientY: number;
}

/**
 * Führt die Kurzmeldungen „Aufgabe erfasst“ (Ticket 50) samt Countdown: etwa 5 Sekunden, gezählt nur, solange THub
 * sichtbar ist (`document.visibilityState`, wie „fertig“ seit Ticket 33) und die Maus auf keiner Kurzmeldung steht. So
 * rückt unter der Maus nichts nach. Ein einziger Zeitgeber wartet auf die nächste, die abläuft.
 */
export function useTaskCaptured(): TaskCapturedState {
  const [notes, setNotes] = useState<CapturedNotes>([]);
  const [visible, setVisible] = useState(() => document.visibilityState === 'visible');
  const [held, setHeld] = useState(false);
  const element = useRef<HTMLDivElement | null>(null);
  const running = visible && !held;
  const runningRef = useRef(running);
  runningRef.current = running;

  useEffect(() => {
    const report = () => setVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', report);
    return () => document.removeEventListener('visibilitychange', report);
  }, []);

  useEffect(() => {
    setNotes((n) => runCaptured(n, running, performance.now()));
  }, [running]);

  // Die nächste, die abläuft. Ein neuer Stand (auch einer ohne Änderung, `[...]`) plant den Zeitgeber neu, damit einer, der
  // eine Spur zu früh kam, nicht verloren geht.
  useEffect(() => {
    const wait = nextExpiry(notes, performance.now());
    if (wait === null) return;
    const timer = setTimeout(() => setNotes((n) => [...expireCaptured(n, performance.now())]), wait + 1);
    return () => clearTimeout(timer);
  }, [notes]);

  // Verschwindet die Kurzmeldung unter der Maus, kommt kein `mouseleave`; ohne Kurzmeldung unter der Maus hält nichts.
  // Gemessen wird an der zuletzt bekannten Stelle der Maus, nicht an `:hover`: Das bleibt stehen, bis sie sich bewegt.
  const [hold] = useState(
    () =>
      new CaptureHold(
        (point) =>
          [...(element.current?.children ?? [])].some((card) => {
            const r = card.getBoundingClientRect();
            return point.x >= r.left && point.x <= r.right && point.y >= r.top && point.y <= r.bottom;
          }),
        setHeld,
      ),
  );
  useLayoutEffect(() => hold.recheck(), [hold, held, notes]);

  const add = useCallback(
    (capture: TaskCapture) => setNotes((n) => addCaptured(n, capture, performance.now(), runningRef.current)),
    [],
  );
  // Entfernte Kurzmeldungen (Ticket 69) zählen ihren eigenen Schlüssel hoch; eine Aufgabe kennen sie nicht.
  const remoteCount = useRef(0);
  const addRemote = useCallback((from: string, title: string) => {
    const key = `remote-${++remoteCount.current}`;
    setNotes((n) => addRemoteCaptured(n, key, from, title, performance.now(), runningRef.current));
  }, []);
  // Kurzmeldungen ohne Aufgabe (Ticket 82) ebenso.
  const noticeCount = useRef(0);
  const addNotice = useCallback((notice: CapturedNotice) => {
    const key = `notice-${++noticeCount.current}`;
    setNotes((n) => addNoticeCaptured(n, key, notice, performance.now(), runningRef.current));
  }, []);
  const removeWhere = useCallback(
    (pick: (note: CapturedNote) => boolean) => setNotes((n) => removeCaptured(n, pick)),
    [],
  );
  const remove = useCallback((taskId: string) => removeWhere((n) => n.capture.taskId === taskId), [removeWhere]);
  const removeHidden = useCallback(() => setNotes((n) => dropHidden(n)), []);
  const forget = useCallback((taskId: string) => setNotes((n) => forgetCaptured(n, taskId)), []);
  const stack = useMemo(
    () => ({
      ref: (el: HTMLDivElement | null) => {
        element.current = el;
      },
      onMouseEnter: (event?: MousePoint) => hold.enter(event ? { x: event.clientX, y: event.clientY } : null),
      onMouseMove: (event: MousePoint) => hold.move({ x: event.clientX, y: event.clientY }),
      onMouseLeave: () => hold.leave(),
      recheck: () => hold.recheck(),
    }),
    [hold],
  );
  return useMemo(
    () => ({ notes, add, addRemote, addNotice, remove, removeWhere, removeHidden, forget, stack }),
    [notes, add, addRemote, addNotice, remove, removeWhere, removeHidden, forget, stack],
  );
}

interface TaskCapturedNotesProps {
  captured: TaskCapturedState;
  /** Alle Aufgaben und Listen: Die Kurzmeldung zeigt den heutigen Stand ihrer Aufgabe. */
  tasks: Task[];
  lists: TaskList[];
  /** Zeit für die Texte von Termin und Frist. */
  now: number;
  /** Uhrzeit für Termine ohne Uhrzeit: Sie bestimmt mit, welcher Termin massgeblich ist (Ticket 51). */
  reminderTime?: string;
  /** Vor „Aufgabe zeigen“: Zeigt das Fenster einen anderen Rechner, schaltet es zum eigenen zurück (Ticket 65). */
  onShowOwn?(): void;
}

/**
 * Die Kurzmeldungen „Aufgabe erfasst“ oben rechts unter der Titelleiste (Ticket 50): die neueste oben, höchstens drei,
 * darunter „+2 weitere Aufgaben erfasst“. Sie nehmen dem Terminal nie den Fokus, auch nicht mit ihren Knöpfen. Eine
 * Aufgabe, die es nicht mehr gibt (gelöscht, mit ihrer Liste weg), nimmt ihre Kurzmeldung mit.
 */
export function TaskCapturedNotes({ captured, tasks, lists, now, reminderTime, onShowOwn }: TaskCapturedNotesProps) {
  const { removeWhere } = captured;
  const gone = useMemo(() => {
    const ids = new Set(tasks.map((t) => t.id));
    // Eine Kurzmeldung eines entfernten Rechners (Ticket 69) oder ohne Aufgabe (Ticket 82) gehört zu keiner eigenen.
    return (note: CapturedNote) => ownTaskNote(note) && !ids.has(note.capture.taskId);
  }, [tasks]);
  useEffect(() => removeWhere(gone), [gone, removeWhere]);

  // Schon beim Zeichnen so, wie es das Wegnehmen gleich festhält: Eine gezeigte gleitet sofort hinaus, statt einen
  // Augenblick mit altem Stand zu stehen.
  const { cards, more } = capturedStack(removeCaptured(captured.notes, gone));
  return (
    <div
      className="captures"
      aria-live="polite"
      ref={captured.stack.ref}
      onMouseEnter={captured.stack.onMouseEnter}
      onMouseMove={captured.stack.onMouseMove}
      onMouseLeave={captured.stack.onMouseLeave}
    >
      {cards.map((note) => {
        const { taskId } = note.capture;
        if (note.notice !== undefined) {
          return (
            <NoticeCard
              key={taskId}
              notice={note.notice}
              countdown={{
                totalMs: note.totalMs ?? TASK_CAPTURED_MS,
                remainingMs: note.remainingMs,
                running: note.since !== null,
              }}
              leaving={note.leaving}
              onDismiss={() => captured.removeWhere((n) => n.capture.taskId === taskId)}
              onLeft={() => captured.forget(taskId)}
            />
          );
        }
        if (note.from !== undefined) {
          return (
            <RemoteCapturedCard
              key={taskId}
              from={note.from}
              title={note.capture.title}
              countdown={{ totalMs: TASK_CAPTURED_MS, remainingMs: note.remainingMs, running: note.since !== null }}
              leaving={note.leaving}
              onLeft={() => captured.forget(taskId)}
            />
          );
        }
        return (
          <TaskCapturedCard
            key={taskId}
            capture={currentCapture(note.capture, tasks, lists) ?? note.capture}
            countdown={{ totalMs: TASK_CAPTURED_MS, remainingMs: note.remainingMs, running: note.since !== null }}
            leaving={note.leaving}
            now={now}
            reminderTime={reminderTime}
            onShow={() => {
              onShowOwn?.();
              api.send({ type: 'showTask', taskId });
              captured.remove(taskId);
            }}
            onUndo={() => {
              api.send({ type: 'taskDelete', taskId });
              captured.remove(taskId);
            }}
            onDismiss={() => captured.remove(taskId)}
            onLeft={() => captured.forget(taskId)}
          />
        );
      })}
      {more > 0 && (
        <div
          className="captures-more"
          role="button"
          title="Übersicht öffnen"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            openTasks();
            captured.removeHidden();
          }}
        >
          {moreCapturedText(more)}
        </div>
      )}
    </div>
  );
}

interface TaskCapturedCardProps {
  capture: TaskCapture;
  countdown: ToastCountdown;
  leaving: boolean;
  now: number;
  /** Uhrzeit für Termine ohne Uhrzeit; ohne Angabe 09:00. */
  reminderTime?: string;
  /** Klick auf die Karte: die Aufgabe in der Übersicht zeigen. */
  onShow(): void;
  /** „Rückgängig“: die Aufgabe löschen. */
  onUndo(): void;
  /** ×: nur die Kurzmeldung wegnehmen. */
  onDismiss(): void;
  /** Sie ist ganz hinausgeglitten. */
  onLeft(): void;
}

/**
 * Eine Kurzmeldung: Haken im Kreis, „Aufgabe erfasst · <Liste>“ mit dem Punkt der Liste, der Titel einzeilig, Termin
 * und Frist wie in der Zeitleiste, „Rückgängig“ und × (beim Überfahren), unten die Linie des Countdowns wie bei
 * „fertig“. Ein Klick auf die Karte zeigt die Aufgabe in der Übersicht.
 */
export function TaskCapturedCard({
  capture,
  countdown,
  leaving,
  now,
  reminderTime,
  onShow,
  onUndo,
  onDismiss,
  onLeft,
}: TaskCapturedCardProps) {
  const text = taskCapturedText(capture, now, reminderTime);
  return (
    <div
      className={leaving ? 'capture out' : 'capture'}
      role="button"
      title="Aufgabe in der Übersicht zeigen"
      data-task-id={capture.taskId}
      // Nie den Fokus nehmen: Ohne den Standard von mousedown bleibt er im Terminal, auch bei den Knöpfen.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onShow}
      onAnimationEnd={(e) => {
        if (leaving && e.target === e.currentTarget) onLeft();
      }}
    >
      <span className="t-ic" aria-hidden="true">
        <TasksIcon />
      </span>
      <div className="t-body">
        <div className="t-kind">
          <span className="t-kind-label">{text.heading}</span>
          <span aria-hidden="true">·</span>
          <span className="task-dot" style={{ background: listColorVar(capture.list.color) }} />
          <span className="t-list">{text.list}</span>
        </div>
        <div className="t-title" title={text.title}>
          {text.title}
        </div>
        {text.dates && (
          <div className="t-dates">
            {text.dates.termin !== null && (
              <span className="t-date">
                <BellIcon />
                <span className="t-date-text">{text.dates.termin}</span>
              </span>
            )}
            {text.dates.frist !== null && (
              <span className="t-date">
                <FlagIcon />
                <span className="t-date-text">{text.dates.frist}</span>
              </span>
            )}
          </div>
        )}
        <button
          type="button"
          className="t-action"
          tabIndex={-1}
          onClick={(e) => {
            e.stopPropagation();
            onUndo();
          }}
        >
          {text.undo}
        </button>
      </div>
      <button
        type="button"
        className="t-close"
        aria-label="Kurzmeldung schliessen"
        tabIndex={-1}
        onClick={(e) => {
          e.stopPropagation();
          onDismiss();
        }}
      >
        <CloseIcon />
      </button>
      <CountdownLine key={`${countdown.remainingMs}:${countdown.running}`} countdown={countdown} />
    </div>
  );
}

/**
 * Ticket 69: die Kurzmeldung eines entfernten Rechners, den dieser steuert: „Aufgabe erfasst auf Zuhause“ und der Titel,
 * ohne Liste, Termin, Klick und Knöpfe; die Aufgabe gehört dem anderen Rechner. Sie verschwindet mit dem Countdown wie
 * eine eigene.
 */
export function RemoteCapturedCard({
  from,
  title,
  countdown,
  leaving,
  onLeft,
}: {
  from: string;
  title: string;
  countdown: ToastCountdown;
  leaving: boolean;
  onLeft(): void;
}) {
  return (
    <div
      className={leaving ? 'capture remote out' : 'capture remote'}
      role="status"
      // Nie den Fokus nehmen, wie die übrigen Kurzmeldungen.
      onMouseDown={(e) => e.preventDefault()}
      onAnimationEnd={(e) => {
        if (leaving && e.target === e.currentTarget) onLeft();
      }}
    >
      <span className="t-ic" aria-hidden="true">
        <TasksIcon />
      </span>
      <div className="t-body">
        <div className="t-kind">
          <span className="t-kind-label">{remoteCapturedHeading(from)}</span>
        </div>
        <div className="t-title" title={title}>
          {title}
        </div>
      </div>
      <CountdownLine key={`${countdown.remainingMs}:${countdown.running}`} countdown={countdown} />
    </div>
  );
}

/**
 * Ticket 82: eine Kurzmeldung ohne Aufgabe, etwa „Exportiert“ mit dem Pfad der Datei oder „Import abgeschlossen“ mit dem
 * Pfad der Sicherung. Ein Haken bzw. bei einem Fehler ein rotes Zeichen, die Überschrift und der Text, der umbrechen darf;
 * kein Klick, nur ×. Sie verschwindet mit dem Countdown wie die übrigen.
 */
export function NoticeCard({
  notice,
  countdown,
  leaving,
  onDismiss,
  onLeft,
}: {
  notice: CapturedNotice;
  countdown: ToastCountdown;
  leaving: boolean;
  onDismiss(): void;
  onLeft(): void;
}) {
  const classes = ['capture', 'notice', notice.error ? 'error' : '', leaving ? 'out' : ''].filter(Boolean).join(' ');
  return (
    <div
      className={classes}
      role="status"
      // Nie den Fokus nehmen, wie die übrigen Kurzmeldungen.
      onMouseDown={(e) => e.preventDefault()}
      onAnimationEnd={(e) => {
        if (leaving && e.target === e.currentTarget) onLeft();
      }}
    >
      <span className="t-ic" aria-hidden="true">
        {notice.error ? <AlertIcon /> : <CheckIcon />}
      </span>
      <div className="t-body">
        <div className="t-kind">
          <span className="t-kind-label">{notice.heading}</span>
        </div>
        <div className="t-text">{notice.text}</div>
      </div>
      <button
        type="button"
        className="t-close"
        aria-label="Kurzmeldung schliessen"
        tabIndex={-1}
        onClick={(e) => {
          e.stopPropagation();
          onDismiss();
        }}
      >
        <CloseIcon />
      </button>
      <CountdownLine key={`${countdown.remainingMs}:${countdown.running}`} countdown={countdown} />
    </div>
  );
}
