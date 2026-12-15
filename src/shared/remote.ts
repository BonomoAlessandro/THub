// Fernsteuerung, wie die Oberfläche sie sieht (Ticket 62): Adresse des Vermittlers und Zustand der Verbindung für den
// Bereich „Fernsteuerung“ der Einstellungen, dazu die Befehle daraus. Eigene Kanäle neben dem Workspace-Kern (siehe
// `IPC.remote*` in types.ts); ist die Fernsteuerung aus, liefert der Hauptprozess `null`, und es gibt keinen Bereich.

import type { MachinesCommand, MachinesView } from './remoteMachines';
import type { UsageView } from './remoteUsage';

/** Warum die Verbindung gerade unterbrochen ist. */
export type RemoteInterruption =
  /** Ohne Antwort: kein Netz, Name nicht auflösbar, Verbindung abgewiesen. */
  | 'offline'
  /** Ein Proxy lässt die Verbindung nicht zu. */
  | 'proxy'
  /** Der Aufbau blieb 20 Sekunden ohne Antwort. */
  | 'timeout'
  /** Der Vermittler oder etwas dazwischen meldet einen Fehler. */
  | 'error'
  /**
   * Das Tageslimit bei Cloudflare ist erreicht (Ticket 71): Der nächste Versuch (`retryAt`) ist um 00:00 UTC, vorher nur
   * auf „Erneut versuchen“.
   */
  | 'dailyLimit'
  /** Die Uhr dieses Rechners weicht zu weit ab, auch nach dem Einrechnen. */
  | 'clock'
  /** Zwei Lebenszeichen blieben ohne Antwort. */
  | 'heartbeat'
  /** Die Verbindung ging zu. */
  | 'closed'
  /** Eine andere THub mit derselben Kennung hat sich verbunden; THub versucht es erst nach dem Aufwachen wieder. */
  | 'replaced'
  /** Der Rechner schläft; nach dem Aufwachen verbindet sich THub sofort. */
  | 'sleep';

/** Zustand der Verbindung zum Vermittler. */
export type RemoteStatus =
  /** Kein Vermittler eingerichtet; `unreadable`: Seine gespeicherten Schlüssel liessen sich nicht lesen. */
  | { kind: 'notConfigured'; unreadable: boolean }
  /**
   * Ticket 64: eingerichtet, aber ohne Grund für eine Verbindung (Freigabe aus, keine Kopplung, kein Koppeln): „bereit,
   * noch kein Rechner gekoppelt“.
   */
  | { kind: 'idle' }
  | { kind: 'connecting' }
  | { kind: 'connected' }
  /** Unterbrochen; `retryAt` ist der nächste Versuch (ms seit 1970), `null` ohne geplanten. */
  | { kind: 'interrupted'; reason: RemoteInterruption; retryAt: number | null }
  /** Der Vermittler lehnt den Zugang ab; kein weiterer Versuch, bis sich die Einrichtung ändert. */
  | { kind: 'accessDenied' }
  /** Der Vermittler ist älter, als diese THub braucht. */
  | { kind: 'relayTooOld'; version: number; required: number };

/** Was der Bereich „Fernsteuerung“ zeigt. */
export interface RemoteView {
  /** Adresse des Vermittlers, `null` ohne eingerichteten. */
  address: string | null;
  status: RemoteStatus;
  /**
   * Ticket 72: Adresse eines hochgeladenen Vermittlers, der noch auf seine erste Antwort wartet und gespeichert ist;
   * fehlt ohne. „Vermittler vergessen …“ entfernt auch ihn.
   */
  waiting?: string;
  /** Ticket 64: Name, Freigabe, gekoppelte Rechner und das laufende Koppeln. */
  machines?: MachinesView;
  /** Ticket 71: die Nachrichten des Tages, wie dieser Rechner sie kennt (gerundet), und ob THub sparsamer überträgt. */
  usage?: UsageView;
}

/** Befehle aus dem Bereich „Fernsteuerung“. */
export type RemoteCommand =
  /**
   * „Vermittler vergessen“: Adresse, Name und Zugangsschlüssel verschwinden, die Verbindung endet; seit Ticket 64 auch
   * alle Sitzungen und Kopplungen, und die Freigabe geht aus; seit Ticket 72 auch ein Vermittler, der noch wartet.
   */
  | { type: 'forgetRelay' }
  /** Ticket 71: „Erneut versuchen“ nach dem Tageslimit: ein Versuch jetzt statt erst um 00:00 UTC. */
  | { type: 'retryRelay' }
  | MachinesCommand;
