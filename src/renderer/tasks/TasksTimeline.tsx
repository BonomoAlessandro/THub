import type { MouseEvent, ReactNode } from 'react';
import type { Task, TaskList } from '../../shared/tasks';
import type { Timeline, TimelineEntry } from '../../shared/timeline';
import { BellIcon, FlagIcon, TasksIcon } from '../icons';
import { timeView } from './overviewGroups';
import { TaskDetails, type TaskEditing } from './TaskDetails';
import {
  doneDayText,
  filterEmptyText,
  listColorVar,
  TASKS_ALL_DONE,
  TASKS_EMPTY,
  fristTooltip,
  terminTooltip,
  type EmptyOverviewText,
} from './tasksOverview';

/** Was alle Zeilen zum Aufklappen und Bearbeiten brauchen (Ticket 46); ohne bleiben sie zu wie in Ticket 45. */
export interface RowOptions {
  /** Die aufgeklappte Aufgabe; höchstens eine. */
  expandedTaskId?: string | null;
  /** Klick auf die Zeile: klappt sie auf, ein zweiter Klick wieder zu. */
  onToggle?(taskId: string): void;
  edit?: TaskEditing;
}

interface TasksTimelineProps extends RowOptions {
  /** Die Zeitleiste nach der Uhr der Oberfläche (gemeinsame Funktion aus Ticket 42). */
  timeline: Timeline;
  /** Alle Listen, für Name und Farbe in den Zeilen. */
  lists: TaskList[];
  /** Hakt eine Aufgabe ab (`done`) oder öffnet sie wieder; der Kern meldet den neuen Stand mit `tasks`. */
  onSetDone(taskId: string, done: boolean): void;
  /** Nur die Aufgaben dieser Liste (Ticket 46); `null` oder ohne Angabe alle. */
  filter?: string | null;
  /** Erledigte als Gruppe „Erledigt“ am Ende einblenden (Ticket 46). */
  showDone?: boolean;
  /** Die Zeit, zu der die Zeitleiste gerechnet ist, für den Tag der Erledigung. */
  now?: number;
}

/**
 * Die Zeitleiste der Übersicht (Ticket 45): die Gruppen, wie sie die gemeinsame Funktion liefert, ohne leere Gruppen;
 * „Überfällig“ steht zuoberst. Alle Zeilen teilen sich die Spalten (Titel, Liste, Termin, Frist), damit Listen und Daten
 * untereinander stehen. Mit Filter nur eine Liste, mit „Erledigte“ am Ende die Gruppe „Erledigt“ (Ticket 46). Ohne
 * offene Aufgaben steht ein Hinweis da, wie man sie erfasst.
 */
export function TasksTimeline({
  timeline,
  lists,
  onSetDone,
  filter = null,
  showDone = false,
  now = Date.now(),
  ...rows
}: TasksTimelineProps) {
  const view = timeView(timeline, filter, showDone);
  const listOf = (task: Task) => lists.find((l) => l.id === task.listId);
  if (view.groups.length === 0 && view.done.length === 0) {
    const filtered = lists.find((l) => l.id === filter);
    return <EmptyOverview text={emptyText(timeline, filtered)} />;
  }
  return (
    <div className="task-timeline">
      {view.groups.map((group) => (
        <RowGroup key={group.id} id={group.id} title={group.title}>
          {group.entries.map((entry) => (
            <TaskRow
              key={entry.task.id}
              entry={entry}
              list={listOf(entry.task)}
              now={now}
              onSetDone={onSetDone}
              {...rowState(entry.task, rows)}
            />
          ))}
        </RowGroup>
      ))}
      {view.done.length > 0 && (
        <RowGroup id="done" title="Erledigt">
          {view.done.map((task) => (
            <DoneTaskRow
              key={task.id}
              task={task}
              list={listOf(task)}
              now={now}
              onSetDone={onSetDone}
              {...rowState(task, rows)}
            />
          ))}
        </RowGroup>
      )}
    </div>
  );
}

/** Der leere Hinweis: noch keine Aufgaben, alle erledigt, oder keine offenen in der gefilterten Liste. */
function emptyText(timeline: Timeline, filtered: TaskList | undefined): EmptyOverviewText {
  if (filtered) return filterEmptyText(filtered.name);
  return timeline.done.length > 0 ? TASKS_ALL_DONE : TASKS_EMPTY;
}

export function EmptyOverview({ text }: { text: EmptyOverviewText }) {
  return (
    <div className="tasks-empty">
      <TasksIcon />
      <p className="tasks-empty-title">{text.title}</p>
      <p>{text.hint}</p>
    </div>
  );
}

function RowGroup({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className="task-group" data-group={id} aria-labelledby={`task-group-${id}`}>
      <h3 id={`task-group-${id}`} className="task-group-title">
        {title}
      </h3>
      <ul className="task-rows">{children}</ul>
    </section>
  );
}

/** Aufgeklappt und Bearbeiten für eine Zeile, aus den Angaben für alle Zeilen. */
export function rowState(task: Task, rows: RowOptions): Pick<TaskRowProps, 'expanded' | 'onToggle' | 'edit'> {
  return { expanded: rows.expandedTaskId === task.id, onToggle: rows.onToggle, edit: rows.edit };
}

interface TaskRowProps {
  entry: TimelineEntry;
  /** Die Liste der Aufgabe; fehlt sie, bleibt das Feld leer. */
  list: TaskList | undefined;
  /** Jetzt, für die Tooltips von Termin und Frist („heute um 08:00“). */
  now: number;
  onSetDone(taskId: string, done: boolean): void;
  /** Aufgeklappt mit allen Angaben (Ticket 46). */
  expanded?: boolean;
  /** Ohne Angabe lässt sich die Zeile nicht aufklappen. */
  onToggle?(taskId: string): void;
  edit?: TaskEditing;
}

/**
 * Eine Zeile der Zeitleiste: Kreis zum Abhaken, Titel, Liste als farbiger Punkt mit Name, Termin und Frist. Die Frist ist
 * rot, wenn sie vorbei ist, und orange, wenn sie heute endet. Leere Felder bleiben stehen, damit die Spalten passen.
 * Ein Klick auf die Zeile klappt sie auf (Ticket 46). Mit mehreren Terminen (Ticket 51) steht der massgebliche da,
 * dahinter gedämpft „+N“ für die übrigen offenen. Vor dem Termin steht eine Glocke, vor der Frist ein Fähnchen; die
 * Tooltips sagen in Worten, was beide bedeuten, und nennen alle Termine.
 */
export function TaskRow({ entry, list, now, onSetDone, expanded = false, onToggle, edit }: TaskRowProps) {
  const { task } = entry;
  const due = entry.overdue ? 'overdue' : entry.dueToday ? 'today' : undefined;
  // Neben der Glocke braucht auch ein Termin heute ohne Uhrzeit einen Text; die Gruppe „Heute“ allein erklärt ihn nicht.
  const terminText = entry.terminText ?? (entry.termineTexts.length > 0 ? 'heute' : null);
  return (
    <RowFrame task={task} done={false} expanded={expanded} onToggle={onToggle} edit={edit} onSetDone={onSetDone}>
      <ListCell list={list} />
      <span className="task-termin" title={terminTooltip(task.termine, now)}>
        {terminText !== null && (
          <>
            <BellIcon />
            <span>
              {terminText}
              {entry.moreTermine > 0 && <span className="task-more"> +{entry.moreTermine}</span>}
            </span>
          </>
        )}
      </span>
      <span className="task-frist" data-due={due} title={fristTooltip(task.frist, entry.overdue, now)}>
        {entry.fristText !== null && (
          <>
            <FlagIcon />
            <span>{entry.fristText}</span>
          </>
        )}
      </span>
    </RowFrame>
  );
}

interface DoneTaskRowProps extends Omit<TaskRowProps, 'entry'> {
  task: Task;
  /** Jetzt, für „erledigt heute“. */
  now: number;
}

/**
 * Eine erledigte Zeile (Ticket 46): Kreis mit Haken, durchgestrichener Titel, Liste und der Tag der Erledigung. Der
 * Kreis öffnet sie wieder.
 */
export function DoneTaskRow({ task, list, now, onSetDone, expanded = false, onToggle, edit }: DoneTaskRowProps) {
  return (
    <RowFrame task={task} done expanded={expanded} onToggle={onToggle} edit={edit} onSetDone={onSetDone}>
      <ListCell list={list} />
      <span className="task-done-day">{doneDayText(task.doneAt ?? now, now)}</span>
      <span className="task-frist" />
    </RowFrame>
  );
}

interface RowFrameProps {
  task: Task;
  done: boolean;
  expanded: boolean;
  onToggle?(taskId: string): void;
  edit?: TaskEditing;
  onSetDone(taskId: string, done: boolean): void;
  /** Liste, Termin und Frist bzw. Tag der Erledigung. */
  children: ReactNode;
}

/**
 * Was offene und erledigte Zeilen teilen: der Kreis, der Titel und, aufgeklappt, die Angaben darunter. Ein Klick auf
 * die Zeile klappt auf und zu, ausser auf den Kreis und in die aufgeklappten Angaben; der Titel ist dafür ein Knopf,
 * damit es auch mit der Tastatur geht. Ein Klick mit der Maus lässt den Fokus, wo er ist (meist bei Claude rechts).
 */
function RowFrame({ task, done, expanded, onToggle, edit, onSetDone, children }: RowFrameProps) {
  const detailsId = `task-details-${task.id}`;
  const className = ['task-row', done && 'done', expanded && 'expanded'].filter(Boolean).join(' ');
  const outsideDetails = (e: MouseEvent) => !(e.target as Element).closest?.('.task-details, .task-check');
  return (
    <li
      className={className}
      data-task-id={task.id}
      onMouseDown={(e) => {
        if (onToggle && outsideDetails(e)) e.preventDefault();
      }}
      onClick={(e) => {
        if (onToggle && outsideDetails(e)) onToggle(task.id);
      }}
    >
      <button
        type="button"
        className="task-check"
        role="checkbox"
        aria-checked={done ? 'true' : 'false'}
        aria-label={`${done ? 'Wieder öffnen' : 'Abhaken'}: ${task.title}`}
        // Ein Klick mit der Maus lässt den Fokus, wo er ist (meist bei Claude rechts); mit der Tastatur bleibt der Kreis
        // erreichbar.
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onSetDone(task.id, !done)}
      >
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="10" cy="10" r="7.25" />
          <path d="m6.9 10.3 2.2 2.2 4-4.6" />
        </svg>
      </button>
      {onToggle ? (
        <button type="button" className="task-title" aria-expanded={expanded} aria-controls={detailsId}>
          {task.title}
        </button>
      ) : (
        <span className="task-title">{task.title}</span>
      )}
      <span className="task-meta">{children}</span>
      {expanded && edit && <TaskDetails task={task} id={detailsId} {...edit} />}
    </li>
  );
}

function ListCell({ list }: { list: TaskList | undefined }) {
  return (
    <span className="task-list">
      {list && (
        <>
          <span className="task-dot" style={{ background: listColorVar(list.color) }} />
          <span className="task-list-name">{list.name}</span>
        </>
      )}
    </span>
  );
}
