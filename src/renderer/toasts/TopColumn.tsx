import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Task, TaskList } from '../../shared/tasks';
import type { Computer, ToastSnapshot } from '../../shared/types';
import { ChevronIcon } from '../icons';
import { ReminderBatchToastCard, ReminderToastCard } from './ReminderCards';
import { stackToasts } from './remoteToasts';
import { TaskCapturedNotes, type TaskCapturedState } from './TaskCapturedNotes';
import { useShownToasts } from './Toasts';
import { cardsBelow, MORE_BELOW_TITLE, moreBelowText, placeToasts } from './toastPlaces';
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
 * und ebenso eine unter der Maus, wenn eine neue Erinnerung kommt. Kommt oder geht eine Erinnerung, rücken dagegen die
 * Kurzmeldungen; steht die Maus danach auf keiner mehr, laufen sie weiter (`recheck`), auch ohne dass Chromium ein
 * Verlassen meldet. Nichts darin nimmt dem Terminal den Fokus.
 *
 * Die Spalte weicht nichts aus; mit dem Stapel unten teilt sie sich die Höhe und scrollt in sich, wenn sie nicht ganz
 * Platz hat (`useStackPlacement`). Was dann unten verborgen ist, auch eine neue Erinnerung oder Kurzmeldung, nennt ein
 * Zeichen am unteren Rand („2 weitere unten“); ein Klick darauf scrollt hin. Von selbst scrollt die Spalte nicht: Sonst
 * rückten die Erinnerungen weg, auch eine unter der Maus, und die erste stünde nicht mehr unter der Titelleiste. Eine
 * Erinnerung gleitet von oben herein wie die Kurzmeldung und nach rechts hinaus.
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
  const element = useRef<HTMLDivElement | null>(null);
  const ref = useCallback(
    (el: HTMLDivElement | null) => {
      element.current = el;
      column.ref(el);
    },
    [column],
  );
  // Wie viele Karten unten verborgen sind, solange die Spalte begrenzt ist; neu nach jedem Zeichnen, beim Scrollen und
  // wenn `useStackPlacement` ihre Höhe ändert (Grössenbeobachter).
  const [below, setBelow] = useState(0);
  const measure = useCallback(() => setBelow(element.current ? hiddenCards(element.current) : 0), []);
  // Nach jedem Zeichnen: Eine Erinnerung oder Kurzmeldung kam dazu oder ging; der Stapel unten muss es wissen.
  useLayoutEffect(() => {
    column.drawn();
    measure();
  });
  // Kam oder ging eine Erinnerung, sind die Kurzmeldungen darunter gerückt: Hält die Maus noch eine?
  const { recheck } = captured.stack;
  useLayoutEffect(() => recheck?.(), [shown, recheck]);
  useEffect(() => {
    const el = element.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [measure]);

  return (
    <div
      className="top-column"
      ref={ref}
      onScroll={() => {
        measure();
        recheck?.();
      }}
    >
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
      {below > 0 && (
        <div
          className="top-more"
          role="button"
          title={MORE_BELOW_TITLE}
          // Nie den Fokus nehmen, wie die Karten.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            const el = element.current;
            if (el) el.scrollTop = el.scrollHeight;
          }}
        >
          {moreBelowText(below)}
          <ChevronIcon />
        </div>
      )}
    </div>
  );
}

/**
 * Wie viele Karten unten in der begrenzten Spalte nicht ganz zu sehen sind (Ticket 73); ohne Grenze keine. Gemessen in
 * Layout-Werten, damit das Hereingleiten nicht mitzählt; Karten, die hinausgleiten, zählen nicht.
 */
function hiddenCards(column: HTMLElement): number {
  if (!('scroll' in column.dataset)) return 0;
  const cards = column.querySelectorAll<HTMLElement>(
    '.reminders > .toast:not(.out), .captures > .capture:not(.out), .captures > .captures-more',
  );
  return cardsBelow(
    column.scrollTop + column.clientHeight,
    [...cards].map((card) => card.offsetTop + card.offsetHeight),
  );
}
