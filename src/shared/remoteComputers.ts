// Die Rechner, die dieser steuern kann, wie der Umschalter sie zeigt (Ticket 65, Spezifikation „Oberfläche“ →
// Umschalter): Name, Zustand aus „Diese Rechner kann ich steuern“, ob ihr Stand aktuell ist, und wie viele ihrer Tabs
// fertig sind oder warten. Eigene Kanäle neben dem Workspace-Kern (`IPC.computers*` in types.ts); ohne Fernsteuerung
// liefert der Hauptprozess `null`.

import type { HostState } from './remoteMachines';
import type { TabSnapshot, ToastSnapshot } from './types';

/** Wie viele Tabs eines Rechners fertig sind bzw. auf eine Antwort warten (aus ihrem Status). */
export interface TabCounts {
  finished: number;
  waiting: number;
}

/**
 * Das Wachhalten eines Gastgebers, wie ein Gast es sieht (Ticket 70), für den Eintrag „Wach halten“ im Umschalter:
 * - `awake`: Er wird wach gehalten, von Hand oder durch die Freigabe; Ausschalten setzt es aus.
 * - `paused`: Ein Gast hat es ausgesetzt; Einschalten setzt es fort.
 * - `idle`: Auch ohne Aussetzen hielte ihn nichts wach: auf Akku (`battery`), dort ausgeschaltet (`off`) oder nach einem
 *   Fehler beim Wachhalten (`failed`). Einschalten geht dann nicht.
 */
export type HostKeepAwake = { kind: 'awake' } | { kind: 'paused' } | { kind: 'idle'; why: 'battery' | 'off' | 'failed' };

/** Ein Rechner aus „Diese Rechner kann ich steuern“. */
export interface RemoteComputerEntry {
  /** Kennung des Rechners beim Vermittler. */
  id: string;
  name: string;
  /** Zustand wie im Bereich „Fernsteuerung“: erreichbar, nicht erreichbar, nicht freigegeben, Update nötig … */
  state: HostState;
  /** Die Sitzung steht, und sein Stand ist da und aktuell. Sonst ist der letzte Stand (falls einer da ist) veraltet. */
  live: boolean;
  /** Aus seinem aktuellen Stand; ohne aktuellen Stand null. */
  counts: TabCounts;
  /** Dieser Rechner steuert ihn laut seinem letzten Stand (Ticket 67); ohne Angabe nicht. */
  controlling?: boolean;
  /** Sein Wachhalten (Ticket 70), nur aus einem aktuellen Stand; ohne Angabe gibt es keinen Eintrag „Wach halten“. */
  awake?: HostKeepAwake;
  /**
   * Ticket 69: Seine Hinweise, die dieser Rechner bekommt, in der Reihenfolge ihres Erscheinens; nur, solange sein Stand
   * aktuell ist. Ohne Angabe keine.
   */
  toasts?: RemoteToast[];
}

/**
 * Ein Hinweis eines entfernten Rechners (Ticket 69), wie der Stapel ihn zeigt: der Hinweis, wie der Gastgeber ihn schickt,
 * und Name und Gruppe seines Tabs aus dem Stand des Rechners. Ohne Tab der Fehler beim Wachhalten und der gescheiterte
 * Wechsel eines Kontos.
 */
export interface RemoteToast {
  toast: ToastSnapshot;
  tab?: { name: string; group?: string };
}

/** Die Liste für den Umschalter, in der Reihenfolge der Liste „Diese Rechner kann ich steuern“. */
export interface RemoteComputersView {
  computers: RemoteComputerEntry[];
  /**
   * Ticket 71: Das Tageslimit bei Cloudflare ist erreicht; `resumeAt` ist 00:00 UTC (ms seit 1970), ab dann versucht THub
   * es wieder. Ohne Angabe gilt kein Limit.
   */
  limit?: { resumeAt: number };
}

/** Zählt die fertigen und die wartenden Tabs, auch die in Gruppen. */
export function tabCounts(tabs: readonly Pick<TabSnapshot, 'status'>[]): TabCounts {
  let finished = 0;
  let waiting = 0;
  for (const tab of tabs) {
    if (tab.status === 'finished') finished++;
    else if (tab.status === 'waiting') waiting++;
  }
  return { finished, waiting };
}

/** Keine fertigen und keine wartenden Tabs. */
export const NO_COUNTS: TabCounts = { finished: 0, waiting: 0 };
