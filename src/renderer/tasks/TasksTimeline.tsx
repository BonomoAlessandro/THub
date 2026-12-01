import type { TaskList } from '../../shared/tasks';
import type { Timeline, TimelineEntry } from '../../shared/timeline';
import { TasksIcon } from '../icons';
import { listColorVar, TASKS_ALL_DONE, TASKS_EMPTY } from './tasksOverview';

interface TasksTimelineProps {
  /** Die Zeitleiste nach der Uhr der Oberfläche (gemeinsame Funktion aus Ticket 42). */
  timeline: Timeline;
  /** Alle Listen, für Name und Farbe in den Zeilen. */
  lists: TaskList[];
  /** Hakt eine Aufgabe ab (`done`) oder öffnet sie wieder; der Kern meldet den neuen Stand mit `tasks`. */
  onSetDone(taskId: string, done: boolean): void;
}

/**
 * Die Zeitleiste der Übersicht (Ticket 45): die Gruppen, wie sie die gemeinsame Funktion liefert, ohne leere Gruppen;
 * „Überfällig“ steht zuoberst. Alle Zeilen teilen sich die Spalten (Titel, Liste, Termin, Frist), damit Listen und Daten
 * untereinander stehen. Ohne offene Aufgaben steht ein Hinweis da, wie man sie erfasst.
 */
export function TasksTimeline({ timeline, lists, onSetDone }: TasksTimelineProps) {
  if (timeline.groups.length === 0) {
    const empty = timeline.done.length > 0 ? TASKS_ALL_DONE : TASKS_EMPTY;
    return (
      <div className="tasks-empty">
        <TasksIcon />
        <p className="tasks-empty-title">{empty.title}</p>
        <p>{empty.hint}</p>
      </div>
    );
  }
  return (
    <div className="task-timeline">
      {timeline.groups.map((group) => (
        <section key={group.id} className="task-group" data-group={group.id} aria-labelledby={`task-group-${group.id}`}>
          <h3 id={`task-group-${group.id}`} className="task-group-title">
            {group.title}
          </h3>
          <ul className="task-rows">
            {group.entries.map((entry) => (
              <TaskRow
                key={entry.task.id}
                entry={entry}
                list={lists.find((l) => l.id === entry.task.listId)}
                onSetDone={onSetDone}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

interface TaskRowProps {
  entry: TimelineEntry;
  /** Die Liste der Aufgabe; fehlt sie, bleibt das Feld leer. */
  list: TaskList | undefined;
  onSetDone(taskId: string, done: boolean): void;
}

/**
 * Eine Zeile der Zeitleiste: Kreis zum Abhaken, Titel, Liste als farbiger Punkt mit Name, Termin und Frist. Die Frist ist
 * rot, wenn sie vorbei ist, und orange, wenn sie heute endet. Leere Felder bleiben stehen, damit die Spalten passen.
 */
export function TaskRow({ entry, list, onSetDone }: TaskRowProps) {
  const { task } = entry;
  const due = entry.overdue ? 'overdue' : entry.dueToday ? 'today' : undefined;
  return (
    <li className="task-row" data-task-id={task.id}>
      <button
        type="button"
        className="task-check"
        role="checkbox"
        aria-checked="false"
        aria-label={`Abhaken: ${task.title}`}
        // Ein Klick mit der Maus lässt den Fokus, wo er ist (meist bei Claude rechts); mit der Tastatur bleibt der Kreis
        // erreichbar.
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onSetDone(task.id, true)}
      >
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="10" cy="10" r="7.25" />
          <path d="m6.9 10.3 2.2 2.2 4-4.6" />
        </svg>
      </button>
      <span className="task-title">{task.title}</span>
      <span className="task-meta">
        <span className="task-list">
          {list && (
            <>
              <span className="task-dot" style={{ background: listColorVar(list.color) }} />
              <span className="task-list-name">{list.name}</span>
            </>
          )}
        </span>
        <span className="task-termin">{entry.terminText}</span>
        <span className="task-frist" data-due={due}>
          {entry.fristText}
        </span>
      </span>
    </li>
  );
}
