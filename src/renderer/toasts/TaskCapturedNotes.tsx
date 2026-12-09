import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Task, TaskList } from '../../shared/tasks';
import type { TaskCapture, ToastCountdown } from '../../shared/types';
import { openTasks } from '../commands';
import { BellIcon, CloseIcon, FlagIcon, TasksIcon } from '../icons';
import { listColorVar } from '../tasks/tasksOverview';
import {
  TASK_CAPTURED_MS,
  addCaptured,
  capturedStack,
  currentCapture,
  dropHidden,
  expireCaptured,
  forgetCaptured,
  moreCapturedText,
  nextExpiry,
  removeCaptured,
  runCaptured,
  taskCapturedText,
  type CapturedNote,
  type CapturedNotes,
} from './taskCaptured';
import { CountdownLine } from './Toasts';

const api = window.thub;

/** Die Kurzmeldungen und wie die Oberfläche sie ändert; App.tsx hält sie, damit das Ereignis `taskCaptured` sie erreicht. */
export interface TaskCapturedState {
  /** Die stehenden Kurzmeldungen, die neueste zuerst. */
  notes: CapturedNotes;
  /** Ereignis `taskCaptured`: oben kommt eine dazu. */
  add(capture: TaskCapture): void;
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
    onMouseEnter(): void;
    onMouseLeave(): void;
  };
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
  useLayoutEffect(() => {
    if (held && !element.current?.matches(':hover')) setHeld(false);
  }, [held, notes]);

  const add = useCallback(
    (capture: TaskCapture) => setNotes((n) => addCaptured(n, capture, performance.now(), runningRef.current)),
    [],
  );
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
      onMouseEnter: () => setHeld(true),
      onMouseLeave: () => setHeld(false),
    }),
    [],
  );
  return useMemo(
    () => ({ notes, add, remove, removeWhere, removeHidden, forget, stack }),
    [notes, add, remove, removeWhere, removeHidden, forget, stack],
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
    return (note: CapturedNote) => !ids.has(note.capture.taskId);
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
      onMouseLeave={captured.stack.onMouseLeave}
    >
      {cards.map((note) => {
        const { taskId } = note.capture;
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
