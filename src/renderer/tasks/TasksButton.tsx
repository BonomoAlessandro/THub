import { TasksIcon } from '../icons';

interface TasksButtonProps {
  /** Der Aufgaben-Tab wird gerade angezeigt; der Knopf ist dann hervorgehoben. */
  active: boolean;
  /** Öffnet den Aufgaben-Tab oder springt zu ihm. */
  onClick(): void;
  /** Maus über dem Knopf (Element) bzw. nicht mehr (`null`), für den Tooltip. */
  onHover(el: HTMLElement | null): void;
}

/**
 * Knopf „Aufgaben“ in der Titelleiste links neben dem Zahnrad (Ticket 44): Haken im Kreis. Die Zahl der überfälligen und
 * heute fälligen Aufgaben kommt mit Ticket 45.
 */
export function TasksButton({ active, onClick, onHover }: TasksButtonProps) {
  return (
    <button
      className={active ? 'icon-btn tasks-btn on' : 'icon-btn tasks-btn'}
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
    </button>
  );
}
