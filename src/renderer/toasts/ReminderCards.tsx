import { useRef, useState } from 'react';
import type { LaterChoice } from '../../shared/reminders';
import type { Computer, ReminderAction, ToastSnapshot } from '../../shared/types';
import { BellIcon, ChevronIcon, CloseIcon } from '../icons';
import { Menu, type MenuEntry } from '../popup/Menu';
import { listColorVar } from '../tasks/tasksOverview';
import { laterMenuItems, REMINDER_BATCH_OPEN, REMINDER_BUTTONS, reminderBatchText, reminderText } from './reminderText';

type ReminderToast = Extract<ToastSnapshot, { kind: 'reminder' }>;
type ReminderBatchToast = Extract<ToastSnapshot, { kind: 'reminderBatch' }>;

interface CardProps<T> {
  /** Der Rechner, von dem die Erinnerung stammt (Ticket 60); Erinnerungen kommen nur vom eigenen. */
  computer: Computer;
  toast: T;
  leaving: boolean;
  onLeft(toastId: string): void;
}

function send(computer: Computer, toastId: string, action: ReminderAction, later?: LaterChoice): void {
  computer.send({ type: 'reminderAction', toastId, action, ...(later ? { later } : {}) });
}

/**
 * Erinnerung an eine Aufgabe (Ticket 47): „Aufgabe fällig“ bzw., orange, „Frist erreicht“ mit der Liste, darunter der
 * Titel und die Knöpfe „Erledigt“, „Später ▾“ und „Öffnen“; das × schliesst. Jede Reaktion quittiert die Erinnerung. Die
 * Karte selbst ist nicht anklickbar, damit nichts aus Versehen quittiert wird. Sie hat keinen Countdown und nimmt dem
 * Terminal den Fokus nicht; das Menü „Später“ gibt ihn nach dem Schliessen dorthin zurück, wo er war.
 */
export function ReminderToastCard({
  computer,
  toast,
  leaving,
  onLeft,
  reminderTime,
}: CardProps<ReminderToast> & { reminderTime: string }) {
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  /** Wo der Fokus vor dem Menü war; dorthin kehrt er zurück. */
  const focusBefore = useRef<HTMLElement | null>(null);
  const text = reminderText(toast);
  return (
    <div
      className={`toast reminder ${toast.reminder}${leaving ? ' out' : ''}`}
      role="status"
      data-toast-kind="reminder"
      data-reminder={toast.reminder}
      // Nie den Fokus nehmen, wie bei den übrigen Hinweisen.
      onMouseDown={(e) => e.preventDefault()}
      onAnimationEnd={(e) => {
        if (leaving && e.target === e.currentTarget) onLeft(toast.id);
      }}
    >
      <span className="t-ic" aria-hidden="true">
        <BellIcon />
      </span>
      <div className="t-body">
        <div className="t-kind">
          <span className="t-kind-label">{text.heading}</span>
          {text.listName && (
            <>
              <span aria-hidden="true">·</span>
              <span className="task-dot" style={{ background: listColorVar(toast.list.color) }} />
              <span className="t-list">{text.listName}</span>
            </>
          )}
        </div>
        <div className="t-title" title={text.title}>
          {text.title}
        </div>
        <div className="t-actions">
          <button type="button" className="t-action" tabIndex={-1} onClick={() => send(computer, toast.id, 'done')}>
            {REMINDER_BUTTONS.done}
          </button>
          <button
            type="button"
            className="t-action t-later"
            tabIndex={-1}
            aria-haspopup="menu"
            aria-expanded={menuAnchor !== null}
            onClick={(e) => {
              if (menuAnchor) {
                setMenuAnchor(null);
                return;
              }
              focusBefore.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
              setMenuAnchor(e.currentTarget);
            }}
          >
            {REMINDER_BUTTONS.later}
            <ChevronIcon />
          </button>
          <button type="button" className="t-action" tabIndex={-1} onClick={() => send(computer, toast.id, 'open')}>
            {REMINDER_BUTTONS.open}
          </button>
        </div>
      </div>
      <button
        type="button"
        className="t-close"
        aria-label="Erinnerung schliessen"
        tabIndex={-1}
        onClick={() => send(computer, toast.id, 'dismiss')}
      >
        <CloseIcon />
      </button>
      {menuAnchor && (
        <Menu
          label="Später erinnern"
          anchor={menuAnchor}
          entries={laterMenuEntries(Date.now(), reminderTime, (later) => send(computer, toast.id, 'later', later))}
          onClose={() => {
            setMenuAnchor(null);
            focusBefore.current?.focus({ preventScroll: true });
          }}
        />
      )}
    </div>
  );
}

/** Die Einträge des Menüs „Später ▾“: die vier Zeiten, rechts je der neue Termin. */
export function laterMenuEntries(now: number, reminderTime: string, choose: (later: LaterChoice) => void): MenuEntry[] {
  return laterMenuItems(now, reminderTime).map(
    ({ choice, label, hint }): MenuEntry => ({ kind: 'item', label, kbd: hint, run: () => choose(choice) }),
  );
}

/**
 * Sammelhinweis (Ticket 47): „5 Aufgaben fällig“ bzw. „3 verpasste Erinnerungen“, die ersten Titel und „Übersicht
 * öffnen“; das × schliesst. Beides quittiert alle Erinnerungen darin.
 */
export function ReminderBatchToastCard({ computer, toast, leaving, onLeft }: CardProps<ReminderBatchToast>) {
  const text = reminderBatchText(toast);
  return (
    <div
      className={`toast reminder batch${leaving ? ' out' : ''}`}
      role="status"
      data-toast-kind="reminderBatch"
      data-missed={toast.missed ? 'true' : undefined}
      onMouseDown={(e) => e.preventDefault()}
      onAnimationEnd={(e) => {
        if (leaving && e.target === e.currentTarget) onLeft(toast.id);
      }}
    >
      <span className="t-ic" aria-hidden="true">
        <BellIcon />
      </span>
      <div className="t-body">
        <div className="t-title">{text.title}</div>
        <ul className="t-points">
          {text.titles.map((title, k) => (
            <li key={k} title={title}>
              <span>{title}</span>
            </li>
          ))}
        </ul>
        {text.more && <div className="t-more">{text.more}</div>}
        <div className="t-actions">
          <button type="button" className="t-action" tabIndex={-1} onClick={() => send(computer, toast.id, 'open')}>
            {REMINDER_BATCH_OPEN}
          </button>
        </div>
      </div>
      <button
        type="button"
        className="t-close"
        aria-label="Erinnerungen schliessen"
        tabIndex={-1}
        onClick={() => send(computer, toast.id, 'dismiss')}
      >
        <CloseIcon />
      </button>
    </div>
  );
}
