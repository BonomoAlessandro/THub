// Der Wortlaut der Hinweise zu Erinnerungen (Ticket 47) und die Einträge des Menüs „Später“, ohne DOM, damit sie sich
// prüfen lassen. Die Titel teilen sich Hinweis und Windows-Benachrichtigung (`src/shared/reminders.ts`).

import {
  BATCH_SHOWN_TITLES,
  LATER_CHOICES,
  laterTermin,
  reminderBatchTitle,
  reminderTitle,
  type LaterChoice,
} from '../../shared/reminders';
import { formatTaskDateShort, formatTime, parseTaskDate, startOfDay } from '../../shared/taskDates';
import type { ToastSnapshot } from '../../shared/types';

type ReminderToast = Extract<ToastSnapshot, { kind: 'reminder' }>;
type ReminderBatchToast = Extract<ToastSnapshot, { kind: 'reminderBatch' }>;

/** Die Knöpfe einer Erinnerung. */
export const REMINDER_BUTTONS = { done: 'Erledigt', later: 'Später', open: 'Öffnen' } as const;

/** Der Knopf eines Sammelhinweises. */
export const REMINDER_BATCH_OPEN = 'Übersicht öffnen';

/** Was eine Erinnerung zeigt: „Aufgabe fällig“ bzw. „Frist erreicht“, die Liste und den Titel der Aufgabe. */
export function reminderText(toast: ReminderToast): { heading: string; listName: string; title: string } {
  return { heading: reminderTitle(toast.reminder), listName: toast.list.name, title: toast.title };
}

/** Was ein Sammelhinweis zeigt: „5 Aufgaben fällig“, die ersten drei Titel und „+ 2 weitere“. */
export function reminderBatchText(toast: ReminderBatchToast): { title: string; titles: string[]; more: string | null } {
  const more = toast.titles.length - BATCH_SHOWN_TITLES;
  return {
    title: reminderBatchTitle(toast.count, toast.missed),
    titles: toast.titles.slice(0, BATCH_SHOWN_TITLES),
    more: more > 0 ? `+ ${more} weitere` : null,
  };
}

/**
 * Die Zeiten im Menü „Später ▾“, je mit dem neuen Termin rechts: heute nur die Uhrzeit („11:15“), sonst Wochentag und
 * Datum („Mi 02.12. 09:00“). Gerechnet wird wie im Kern; den Termin setzt der Kern beim Wählen mit seiner Uhr.
 */
export function laterMenuItems(now: number, reminderTime: string): { choice: LaterChoice; label: string; hint: string }[] {
  return LATER_CHOICES.map(({ choice, label }) => ({ choice, label, hint: laterHint(laterTermin(choice, now, reminderTime), now) }));
}

function laterHint(termin: string, now: number): string {
  const parts = parseTaskDate(termin);
  if (!parts?.time) return termin;
  const sameDay = new Date(parts.year, parts.month - 1, parts.day).getTime() === startOfDay(now);
  return sameDay ? formatTime(parts.time) : formatTaskDateShort(parts, new Date(now).getFullYear());
}
