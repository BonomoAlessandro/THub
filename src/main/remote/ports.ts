// Ports der Fernsteuerung (Ticket 62, Spezifikation „Überblick“ → „Neue Ports“): Vermittler-Verbindung, Geheimnisse,
// Energie und Fernsteuerungs-Speicher. Die Fernsteuerung (remoteControl.ts) hängt nur an diesen schmalen Schnittstellen;
// im Betrieb sind sie echt (relayConnection.ts, secrets.ts, energy.ts, remoteStore.ts mit hineingereichtem Electron),
// in den Tests nachgemacht.

import type { RemoteFile } from './remoteSchema';

// ---------- Vermittler-Verbindung ----------

/** Warum der Aufbau einer Verbindung scheiterte. */
export type RelayFailure =
  /** Der Vermittler lehnt Zugangsschlüssel oder Unterschrift ab. */
  | { kind: 'access' }
  /** Die Unterschrift ist zu alt oder zu neu; der Vermittler nennt seine Zeit. */
  | { kind: 'clock'; relayTime: number }
  | { kind: 'dailyLimit' }
  /** Eine Antwort kam, aber nicht „bereit“, oder eine ohne Kennzeichnung des Vermittlers. */
  | { kind: 'error'; detail: string }
  /** Keine Antwort: kein Netz, Name nicht auflösbar, Verbindung abgewiesen. */
  | { kind: 'offline'; detail: string }
  /** Ein Proxy lässt die Verbindung nicht zu. */
  | { kind: 'proxy'; detail: string }
  /** Der Aufbau blieb bis zur Zeitgrenze ohne Antwort. */
  | { kind: 'timeout' };

/** Wohin und mit welcher Anmeldung eine Verbindung aufgebaut wird. */
export interface RelayTarget {
  /** `wss://…/connect` bzw. `ws://127.0.0.1:…/connect`. */
  wsUrl: string;
  /** Dieselbe Adresse mit `https` bzw. `http`, für die Frage nach dem Grund. */
  httpUrl: string;
  /** Kopfzeilen der Anmeldung, nie in der Adresse. */
  headers: Record<string, string>;
}

/** Das Ende einer Verbindung, höchstens einmal gemeldet. */
export interface RelayEnd {
  code: number;
  reason: string;
  /** Nur wenn der Aufbau scheiterte (nie offen war): der ermittelte Grund. */
  failure?: RelayFailure;
  /** Ticket 71: Der Port hat den Vermittler nach dem Grund gefragt; die Frage zählt wie eine Nachricht. */
  asked?: boolean;
}

/** Was eine Verbindung meldet. Nach `closed` oder nach `close()` des Besitzers kommt nichts mehr. */
export interface RelayLinkEvents {
  open(): void;
  message(data: string | Uint8Array): void;
  closed(end: RelayEnd): void;
}

/** Eine Verbindung zum Vermittler. */
export interface RelayLink {
  /** Sendet; vor dem Öffnen und nach dem Ende verworfen. */
  send(data: string | Uint8Array): void;
  /** Was Electron noch nicht ans Netz gegeben hat (`bufferedAmount`); ein Ereignis dafür gibt es nicht. */
  bufferedAmount(): number;
  /**
   * Gibt die Verbindung auf: Sie gilt sofort als beendet, ihre späteren Ereignisse kommen nicht mehr an. Auf das `close`
   * wartet niemand; gegen eine stumme Gegenseite kommt es erst nach einer Minute oder nie (Ticket 59).
   */
  close(code: number, reason: string): void;
}

/** Port Vermittler-Verbindung. */
export interface RelayConnector {
  open(target: RelayTarget, events: RelayLinkEvents): RelayLink;
  /** Ob es ein Netz gibt; die Fernsteuerung fragt nur während eines Unterbruchs. */
  online(): boolean;
}

// ---------- Geheimnisse ----------

/** Port Geheimnisse: Text mit der Windows-Anmeldung verschlüsseln und lesen. */
export interface Secrets {
  /** Verschlüsselt; das Ergebnis ist Text (base64) für die Datei. */
  seal(text: string): Promise<string>;
  /** Liest ein verschlüsseltes Geheimnis; scheitert, wenn es sich nicht lesen lässt (etwa ein anderes Windows-Konto). */
  open(sealed: string): Promise<string>;
}

// ---------- Energie ----------

// Port Energie: Einschlafen und Aufwachen für die Verbindung; seit Ticket 70 steht er bei den Ports des Kerns, der damit
// auch Netzteil und Eingaben nach dem Aufwachen liest (Wachhalten durch die Freigabe).
export type { Energy, EnergyListener, PowerSource } from '../workspace/ports';

// ---------- Fernsteuerungs-Speicher ----------

/** Ergebnis beim Laden von `fernsteuerung.json`. */
export type RemoteFileLoad =
  | { kind: 'missing' }
  | { kind: 'loaded'; content: unknown }
  /** Unlesbar; beiseitegelegt unter `backup`, oder `null`, wenn auch das scheiterte. */
  | { kind: 'corrupt'; backup: string | null };

/** Port Fernsteuerungs-Speicher: `fernsteuerung.json` im Datenordner, entprellt und atomar. */
export interface RemoteStorage {
  load(): RemoteFileLoad;
  save(file: RemoteFile): void;
  /** Schreibt sofort, was noch wartet; beim Beenden. */
  flush(): void;
}
