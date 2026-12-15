import { useLayoutEffect, useMemo } from 'react';
import type { Task, TaskList } from '../../shared/tasks';
import type { Computer, ToastSnapshot } from '../../shared/types';
import { ReminderBatchToastCard, ReminderToastCard } from './ReminderCards';
import { stackToasts } from './remoteToasts';
import { TaskCapturedNotes, type TaskCapturedState } from './TaskCapturedNotes';
import { useShownToasts } from './Toasts';
import { placeToasts } from './toastPlaces';
import type { ColumnProps } from './useStackPlacement';

interface TopColumnProps {
  /**
   * Der eigene Rechner (Ticket 60): Erinnerungen gehören nur zu ihm und schicken ihre Befehle an ihn, auch wenn das
   * Fenster gerade einen anderen zeigt.
   */
  computer: Computer;
  /** Die Hinweise des eigenen Rechners, wie der Kern sie meldet; die Spalte zeigt daraus die Erinnerungen. */
  toasts: ToastSnapshot[];
  /** Uhrzeit für Termine ohne Uhrzeit, für die Zeiten im Menü „Später“ einer Erinnerung (Ticket 47). */
  reminderTime: string;
  /** Die Kurzmeldungen „Aufgabe erfasst“ (Ticket 50). */
  captured: TaskCapturedState;
  /** Alle Aufgaben und Listen: Die Kurzmeldung zeigt den heutigen Stand ihrer Aufgabe. */
  tasks: Task[];
  lists: TaskList[];
  /** Zeit für die Texte von Termin und Frist der Kurzmeldungen. */
  now: number;
  /** Vor „Aufgabe zeigen“ aus einer Kurzmeldung: Zeigt das Fenster einen anderen Rechner, zum eigenen zurück (Ticket 65). */
  onShowOwn?(): void;
  /** Höhe der Spalte, geteilt mit dem Stapel unten (`useStackPlacement`, in App.tsx gehalten). */
  column: ColumnProps;
}

/**
 * Die Spalte oben rechts unter der Titelleiste (Ticket 73): oben die Erinnerungen an Aufgaben in der Reihenfolge ihres
 * Erscheinens, eine neue unter den bisherigen; darunter die Kurzmeldungen „Aufgabe erfasst“ nach ihren eigenen Regeln
 * (die neueste oben, höchstens drei). So bleibt eine Erinnerung an ihrem Platz, wenn Kurzmeldungen kommen und gehen,
 * und ebenso eine unter der Maus, wenn eine neue Erinnerung kommt. Nichts darin nimmt dem Terminal den Fokus.
 *
 * Die Spalte weicht nichts aus; mit dem Stapel unten teilt sie sich die Höhe und scrollt in sich, wenn sie nicht ganz
 * Platz hat (`useStackPlacement`). Eine Erinnerung gleitet von oben herein wie die Kurzmeldung und nach rechts hinaus.
 */
export function TopColumn({
  computer,
  toasts,
  reminderTime,
  captured,
  tasks,
  lists,
  now,
  onShowOwn,
  column,
}: TopColumnProps) {
  const items = useMemo(() => stackToasts(computer.id, placeToasts(toasts).top, []), [computer.id, toasts]);
  const [shown, forget] = useShownToasts(items);
  // Nach jedem Zeichnen: Eine Erinnerung oder Kurzmeldung kam dazu oder ging; der Stapel unten muss es wissen.
  useLayoutEffect(() => column.drawn());

  return (
    <div className="top-column" ref={column.ref}>
      <div className="reminders" aria-live="polite">
        {shown.map(({ item, leaving }) => {
          const { toast } = item;
          const left = () => forget(item.key);
          if (toast.kind === 'reminder') {
            return (
              <ReminderToastCard
                key={item.key}
                computer={computer}
                toast={toast}
                leaving={leaving}
                onLeft={left}
                reminderTime={reminderTime}
              />
            );
          }
          if (toast.kind === 'reminderBatch') {
            return (
              <ReminderBatchToastCard key={item.key} computer={computer} toast={toast} leaving={leaving} onLeft={left} />
            );
          }
          return null;
        })}
      </div>
      <TaskCapturedNotes
        captured={captured}
        tasks={tasks}
        lists={lists}
        now={now}
        reminderTime={reminderTime}
        onShowOwn={onShowOwn}
      />
    </div>
  );
}
