// Gekoppelte Rechner, wie die Oberfläche sie sieht (Ticket 64, Spezifikation „Koppeln“, „Freigabe“, „Oberfläche“ →
// Bereich „Fernsteuerung“ und Symbol der Freigabe): Name dieses Rechners, Freigabe, die beiden Listen und das laufende
// Koppeln, dazu die Befehle daraus. Teil der Ansicht der Fernsteuerung (`RemoteView.machines` in remote.ts).

/** Zustand eines Rechners, den dieser steuern kann. */
export type HostState =
  | { kind: 'reachable' }
  | { kind: 'unreachable' }
  /** Er antwortet, aber seine Freigabe ist aus. */
  | { kind: 'notShared' }
  /**
   * Die Protokolle passen nicht zusammen: `self`, wenn dieser Rechner ein Update braucht, `peer`, wenn der andere es
   * braucht; dazu die THub-Version des anderen, soweit bekannt.
   */
  | { kind: 'updateRequired'; who: 'self' | 'peer'; peerVersion: string | null }
  /** Er kennt diesen Rechner nicht mehr. Nur Anzeige: Der Gast kann die Meldung nicht prüfen und löscht nichts. */
  | { kind: 'notPaired' };

/** Ein Rechner aus „Dürfen diesen Rechner steuern“. */
export interface GuestEntryView {
  id: string;
  name: string;
  pairedAt: number;
  /** Zuletzt verbunden (ms seit 1970); `null`, solange er nie verbunden war. */
  lastConnectedAt: number | null;
  /** Gerade verbunden. */
  connected: boolean;
}

/** Ein Rechner aus „Diese Rechner kann ich steuern“. */
export interface HostEntryView {
  id: string;
  name: string;
  pairedAt: number;
  lastConnectedAt: number | null;
  state: HostState;
}

/** Warum ein Koppeln scheiterte. */
export type PairingFailure =
  /** Gastgeber: keine Verbindung zum Vermittler. */
  | 'notConnected'
  /** Gastgeber: Die Freigabe ist aus. */
  | 'notShared'
  /** Der Code ist abgelaufen. */
  | 'expired'
  /** Ein anderer Rechner hat einen neuen Raum geöffnet. */
  | 'replaced'
  /** Nach zwanzig falschen Codes geschlossen. */
  | 'wrongCodes'
  /** Die andere Seite hat abgebrochen oder ist verschwunden. */
  | 'cancelled'
  /** Gast: Der andere Rechner hat abgelehnt. */
  | 'rejected'
  /** Gast: Kein Rechner wartet gerade auf eine Kopplung (oder der Code ist abgelaufen). */
  | 'noRoom'
  | 'wrongCode'
  /** Gast: Der Code wurde schon benutzt. */
  | 'used'
  /** Gast: Der Vermittler unter dieser Adresse ist nicht erreichbar. */
  | 'unreachable'
  /** Gast: Die Aufdeckung passt nicht zur Festlegung; jemand hat sich eingemischt. */
  | 'mismatch'
  | 'invalidCode'
  | 'invalidAddress'
  /** Gast: Eine andere Adresse als die eingerichtete braucht die Bestätigung, dass alle Kopplungen enden. */
  | 'needsSwitch'
  /** Etwas Unerwartetes im Austausch. */
  | 'protocol'
  /** Speichern scheiterte. */
  | 'storage';

/** Das laufende Koppeln, aus Sicht des Rechners, der gesteuert werden soll (`host`), bzw. des anderen (`guest`). */
export type PairingView =
  | { role: 'host'; stage: 'opening' }
  | { role: 'host'; stage: 'code'; code: string; address: string; expiresAt: number }
  | { role: 'host'; stage: 'exchanging' }
  | { role: 'host'; stage: 'confirm'; guestName: string; number: string }
  /** Erlaubt; wartet, bis der Gast die Zahl ebenfalls bestätigt und gespeichert hat. */
  | { role: 'host'; stage: 'waiting'; guestName: string }
  | { role: 'host'; stage: 'done'; guestName: string }
  | { role: 'guest'; stage: 'joining' }
  | { role: 'guest'; stage: 'exchanging' }
  /** Dieselbe Zahl wie am Gastgeber; `confirmed`, sobald der eigene Nutzer „Zahl stimmt überein“ gewählt hat. */
  | { role: 'guest'; stage: 'compare'; number: string; confirmed: boolean }
  | { role: 'guest'; stage: 'done'; hostName: string }
  | { role: 'host' | 'guest'; stage: 'failed'; reason: PairingFailure };

/** Was der Bereich „Fernsteuerung“ und das Symbol der Freigabe zu den Rechnern zeigen. */
export interface MachinesView {
  /** Name dieses Rechners; Vorgabe ist der Windows-Name. */
  name: string;
  /** „Dieser Rechner darf gesteuert werden“. */
  sharing: boolean;
  /**
   * Ticket 70: „Rechner wach halten, solange die Freigabe an ist“ (Notebooks nur am Netzteil); ohne Angabe an, wie die
   * Vorgabe.
   */
  keepAwake?: boolean;
  /** Die Schlüssel liessen sich nicht lesen; die Kopplungen gelten als verloren. */
  lost: boolean;
  /** „Dürfen diesen Rechner steuern“. */
  guests: GuestEntryView[];
  /** „Diese Rechner kann ich steuern“. */
  hosts: HostEntryView[];
  pairing: PairingView | null;
}

/** Befehle zu Name, Freigabe, Koppeln und den Listen. */
export type MachinesCommand =
  | { type: 'setMachineName'; name: string }
  | { type: 'setSharing'; on: boolean }
  /** Ticket 70: „Rechner wach halten, solange die Freigabe an ist“. */
  | { type: 'setSharingKeepAwake'; on: boolean }
  /** „Rechner koppeln“: öffnet einen Raum und zeigt den Code. */
  | { type: 'startPairing' }
  /** „Mit Code koppeln“; `switchRelay` bestätigt den Wechsel auf eine andere Adresse. */
  | { type: 'joinPairing'; address: string; code: string; switchRelay?: boolean }
  /** „Erlauben“ bzw. „Ablehnen“ am zu steuernden Rechner, „Zahl stimmt überein“ bzw. „Abbrechen“ am anderen. */
  | { type: 'answerPairing'; allow: boolean }
  /** Abbrechen oder den Dialog schliessen. */
  | { type: 'cancelPairing' }
  | { type: 'removeMachine'; list: 'guests' | 'hosts'; id: string };

/** Längster Name eines Rechners, in Zeichen. */
export const MACHINE_NAME_MAX = 40;

/**
 * Ein Name für einen Rechner: Steuerzeichen fallen weg, Leerraum am Rand auch; `null`, wenn danach nichts bleibt oder
 * er länger als {@link MACHINE_NAME_MAX} Zeichen ist. Gilt für den eigenen und für gemeldete Namen.
 */
export function cleanMachineName(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const name = input.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '').trim();
  if (name === '' || [...name].length > MACHINE_NAME_MAX) return null;
  return name;
}
