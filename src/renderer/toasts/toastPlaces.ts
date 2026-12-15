// Welche Hinweise wo stehen (Ticket 73), ohne DOM, damit es sich prüfen lässt: Die Erinnerungen an Aufgaben stehen oben
// rechts in der Spalte mit den Kurzmeldungen „Aufgabe erfasst“, alle übrigen Hinweise unten rechts im Stapel.

import type { ToastSnapshot } from '../../shared/types';

/** Eine Erinnerung an eine Aufgabe (Ticket 47): die Einzelkarte und der Sammelhinweis samt „verpasst“. */
export type ReminderToast = Extract<ToastSnapshot, { kind: 'reminder' | 'reminderBatch' }>;

export function isReminderToast(toast: ToastSnapshot): toast is ReminderToast {
  return toast.kind === 'reminder' || toast.kind === 'reminderBatch';
}

/**
 * Teilt die Hinweise des eigenen Rechners auf die beiden Orte auf, je in der Reihenfolge ihres Erscheinens (ältester
 * zuerst, wie der Kern sie meldet): oben die Erinnerungen, unten die Hinweise von Claude, die Fehler und „gelöscht“.
 * Hinweise entfernter Rechner sind nie Erinnerungen; sie stehen alle unten.
 */
export function placeToasts(toasts: readonly ToastSnapshot[]): { top: ReminderToast[]; bottom: ToastSnapshot[] } {
  const top: ReminderToast[] = [];
  const bottom: ToastSnapshot[] = [];
  for (const toast of toasts) {
    if (isReminderToast(toast)) top.push(toast);
    else bottom.push(toast);
  }
  return { top, bottom };
}
