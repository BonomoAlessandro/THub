import { TasksIcon } from '../icons';
import type { TasksDue } from './tasksOverview';

interface TasksButtonProps {
  /** Der Aufgaben-Tab wird gerade angezeigt; der Knopf ist dann hervorgehoben. */
  active: boolean;
  /** Überfällige und heute fällige Aufgaben (Ticket 45), nach der Uhr der Oberfläche. */
  due: TasksDue;
  /** Öffnet den Aufgaben-Tab oder springt zu ihm. */
  onClick(): void;
  /** Maus über dem Knopf (Element) bzw. nicht mehr (`null`), für den Tooltip. */
  onHover(el: HTMLElement | null): void;
}

/**
 * Knopf „Aufgaben“ in der Titelleiste links neben dem Zahnrad (Ticket 44): Haken im Kreis. Daneben steht die Zahl der
 * überfälligen und heute fälligen Aufgaben (Ticket 45), rot bei mindestens einer überfälligen; bei 0 fehlt sie.
 */
export function TasksButton({ active, due, onClick, onHover }: TasksButtonProps) {
  const count = due.overdue + due.today;
  const className = ['icon-btn', 'tasks-btn', active && 'on', count > 0 && 'counted'].filter(Boolean).join(' ');
  return (
    <button
      className={className}
      aria-label="Aufgaben"
      aria-current={active ? 'page' : undefined}
      onClick={() => {
        onHover(null);
        onClick();
      }}
      onMouseEnter={(e) => onHover(e.currentTarget)}
      onMouseLeave={() => onHover(null)}
      onMouseDown={() => onHover(null)}
    >
      <TasksIcon />
      {count > 0 && (
        <span className="tasks-count" data-overdue={due.overdue > 0 || undefined}>
          {count}
        </span>
      )}
    </button>
  );
}
