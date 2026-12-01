import type { TaskList } from '../../shared/tasks';
import type { Timeline } from '../../shared/timeline';
import { PanelCloseIcon, PanelOpenIcon } from '../icons';
import { TasksTimeline } from './TasksTimeline';

interface TasksPanelProps {
  /** Die Zeitleiste nach der Uhr der Oberfläche (Ticket 45). */
  timeline: Timeline;
  /** Alle Listen, für Name und Farbe in den Zeilen. */
  lists: TaskList[];
  /** Hakt eine Aufgabe ab (`done`) oder öffnet sie wieder. */
  onSetDone(taskId: string, done: boolean): void;
  /** Das Claude-Fenster rechts ist eingeklappt. */
  claudeCollapsed: boolean;
  /** Klappt das Claude-Fenster ein bzw. auf. */
  onToggleClaude(): void;
}

/**
 * Die linke Seite des Aufgaben-Tabs: die Übersicht. Oben die Kopfzeile „Aufgaben“ mit dem Knopf, der das Claude-Fenster
 * rechts ein- und aufklappt (Ticket 44); Filter, Ansicht und „Erledigte“ (Ticket 46) kommen links neben diesen Knopf.
 * Darunter die Zeitleiste (Ticket 45), die allein scrollt.
 */
export function TasksPanel({ timeline, lists, onSetDone, claudeCollapsed, onToggleClaude }: TasksPanelProps) {
  const label = claudeCollapsed ? 'Claude aufklappen' : 'Claude einklappen';
  return (
    <section className="tasks-panel" aria-label="Aufgaben">
      <header className="tasks-head">
        <h2>Aufgaben</h2>
        <button
          className="icon-btn"
          aria-label={label}
          aria-expanded={!claudeCollapsed}
          title={label}
          onClick={onToggleClaude}
        >
          {claudeCollapsed ? <PanelOpenIcon /> : <PanelCloseIcon />}
        </button>
      </header>
      <div className="tasks-body">
        <TasksTimeline timeline={timeline} lists={lists} onSetDone={onSetDone} />
      </div>
    </section>
  );
}
