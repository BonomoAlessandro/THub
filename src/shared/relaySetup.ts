// Einrichten des Vermittlers bei Cloudflare, wie die Oberfläche es sieht (Ticket 63, Spezifikation „Einrichten bei
// Cloudflare“): welcher Schritt läuft, was der Nutzer wählen oder bestätigen muss, und die Befehle dazu. Eigene Kanäle
// neben denen der Fernsteuerung (siehe `IPC.relaySetup*` in types.ts); ohne Fernsteuerung liefert der Hauptprozess
// `null`. Der Cloudflare-Schlüssel steht nie in einer Ansicht, nur einmal im Befehl `start`. Seit dem Probelauf mit
// echtem Cloudflare (Ticket 72) dazu das Warten auf die erste Antwort, das ohne den Schlüssel auskommt.

/** Ein Schritt, der ohne Zutun des Nutzers läuft, in der Reihenfolge des Ablaufs. */
export type RelaySetupStep =
  /** Schlüssel prüfen und die erreichbaren Konten lesen. */
  | 'verify'
  /** Die `workers.dev`-Adresse des Kontos lesen. */
  | 'subdomain'
  /** Die `workers.dev`-Adresse des Kontos anlegen. */
  | 'createSubdomain'
  /** Einen vorhandenen Vermittler von THub im Konto suchen. */
  | 'inspect'
  /** Programm, Bindungen, Migration und Zugangsschlüssel hochladen. */
  | 'upload'
  /** Auf `workers.dev` freischalten. */
  | 'enable'
  /** Auf die erste Antwort des Vermittlers warten (Ticket 72: bis zu 45 Minuten, ohne den Cloudflare-Schlüssel). */
  | 'wait'
  /** Adresse und Zugangsschlüssel speichern und verbinden. */
  | 'save';

/** Warum das Einrichten scheiterte; jeder Grund hat einen eigenen Text. */
export type RelaySetupFailure =
  | { kind: 'invalidKey' }
  /** Dem Schlüssel fehlt eine Berechtigung; `message` ist die Meldung von Cloudflare. */
  | { kind: 'permission'; message: string | null }
  | { kind: 'unreachable' }
  /** Cloudflare kennt kein Konto mit dieser Kennung, auf das der Schlüssel Zugriff hat; mit der Meldung von Cloudflare. */
  | { kind: 'unknownAccount'; message: string | null }
  /** Hochgeladen, aber nach 45 Minuten noch keine Antwort der neuen Version; `reason`: warum zuletzt nicht (Ticket 72). */
  | { kind: 'relayNotResponding'; reason: RelayWaitReason | null }
  /** Der hochgeladene Vermittler lehnt den Zugangsschlüssel auch nach einer Minute noch ab. */
  | { kind: 'relayAccessDenied' }
  /** Der hochgeladene Vermittler meldet das Tageslimit von Cloudflare. */
  | { kind: 'dailyLimit' }
  /** Eine unerwartete Antwort, mit der Meldung von Cloudflare. */
  | { kind: 'unexpected'; message: string };

/**
 * Warum der hochgeladene Vermittler noch nicht antwortet (Ticket 72), wie THub es zuletzt festgestellt hat. Die
 * Einzelheiten (Fehler des Netzes, Status von DNS) stehen nur in der Ausgabe.
 */
export type RelayWaitReason =
  /** DNS über HTTPS bei Cloudflare kennt die Adresse noch nicht. */
  | { kind: 'dnsUnknown' }
  /** DNS über HTTPS kennt sie, aber noch nicht mehrmals hintereinander. */
  | { kind: 'dnsSettling' }
  /** DNS über HTTPS ist nicht erreichbar; THub fragt den Vermittler in grossen Abständen direkt. */
  | { kind: 'dnsUnchecked' }
  /** Der DNS dieses Netzes kennt die Adresse noch nicht. */
  | { kind: 'localDns' }
  /** Keine Verbindung zum Vermittler (kein Netz, abgewiesen, Proxy, Zeitgrenze). */
  | { kind: 'connection' }
  /** Die sichere Verbindung (TLS) scheitert, etwa weil das Zertifikat noch fehlt. */
  | { kind: 'tls' }
  /** Eine Antwort ohne Kennzeichnung des Vermittlers, etwa eine Seite von Cloudflare, mit ihrem Status. */
  | { kind: 'http'; status: number }
  /** Es antwortet ein Vermittler einer anderen Version, etwa noch der bisherige. */
  | { kind: 'otherVersion'; version: number }
  /** Der Vermittler lehnt den Zugang ab (womöglich noch der bisherige mit seinem Zugangsschlüssel). */
  | { kind: 'access' }
  /** Die Uhr dieses Rechners weicht ab; THub rechnet sie ein. */
  | { kind: 'clock' }
  /** Der Vermittler meldet einen Fehler. */
  | { kind: 'relayError' };

/**
 * Ein hochgeladener und freigeschalteter Vermittler, der noch nie geantwortet hat (Ticket 72). Auf ihn wartet THub ohne
 * den Cloudflare-Schlüssel: auch nach „Abbrechen“ mit „Weiter warten“ und, wenn `stored`, nach einem Neustart.
 */
export interface RelayWaitView {
  address: string;
  /** THub fragt gerade; sonst bietet der Bereich „Weiter warten“ an. */
  active: boolean;
  /** Zuletzt festgestellt, warum er noch nicht antwortet; `null`, solange THub noch nichts weiss. */
  reason: RelayWaitReason | null;
  /** Adresse und Zugangsschlüssel sind gespeichert (verschlüsselt): Das Warten übersteht einen Neustart von THub. */
  stored: boolean;
}

/** Ein Cloudflare-Konto zur Wahl. */
export interface CloudflareAccountChoice {
  id: string;
  name: string;
}

/** Wo das Einrichten steht. */
export type RelaySetupPhase =
  /** Nichts läuft; der Bereich zeigt das Formular bzw. „Erneut hochladen“. */
  | { kind: 'idle' }
  | { kind: 'running'; step: RelaySetupStep }
  /** Mehrere Konten: Der Nutzer wählt eines. */
  | { kind: 'chooseAccount'; accounts: CloudflareAccountChoice[] }
  /**
   * Cloudflare lehnt das Auflisten ab (`refused`) oder nennt kein Konto (`none`): Der Nutzer gibt die Kontokennung ein.
   * `invalid`, wenn die letzte Eingabe keine Kennung war.
   */
  | { kind: 'enterAccountId'; reason: 'refused' | 'none'; invalid: boolean }
  /** Das Konto hat keine `workers.dev`-Adresse: THub schlägt einen Namen vor. `invalid`: Die Eingabe taugt nicht. */
  | { kind: 'nameSubdomain'; proposal: string; invalid: boolean }
  /**
   * Cloudflare lehnt das Anlegen der `workers.dev`-Adresse ab: Der Nutzer legt sie bei Cloudflare an und macht mit
   * „Weiter“ weiter. `message` ist die Meldung von Cloudflare; `stillMissing` nach einem „Weiter“ ohne Adresse.
   */
  | { kind: 'subdomainByHand'; message: string | null; stillMissing: boolean }
  /** Im Konto ist schon ein Vermittler von THub, dessen Zugangsschlüssel dieser Rechner nicht kennt. */
  | { kind: 'foreignRelay'; name: string }
  /**
   * Im Konto steht der Vermittler dieses Rechners (gleicher Name wie gespeichert), aber sein Zugangsschlüssel lässt sich
   * hier nicht lesen: Aktualisieren geht nicht, nur neu einrichten mit neuem Zugangsschlüssel.
   */
  | { kind: 'ownUnreadable'; name: string }
  | { kind: 'failed'; step: RelaySetupStep; failure: RelaySetupFailure }
  | { kind: 'done'; address: string };

/** Was der Bereich „Fernsteuerung“ zum Einrichten zeigt. */
export interface RelaySetupView {
  /** `update`: derselbe Name und derselbe Zugangsschlüssel wie bisher; alle Kopplungen bleiben gültig. */
  mode: 'setup' | 'update';
  phase: RelaySetupPhase;
  /** Die Schritte dieses Versuchs, die schon gelungen sind, in ihrer Reihenfolge. */
  done: RelaySetupStep[];
  /** Ticket 72: Ein hochgeladener Vermittler wartet auf seine erste Antwort; fehlt ohne. */
  waiting?: RelayWaitView;
}

/** Befehle aus dem Bereich „Fernsteuerung“ an das Einrichten. */
export type RelaySetupCommand =
  /** Öffnet im Browser das Formular für einen Schlüssel, mit Name und Berechtigungen ausgefüllt. */
  | { type: 'openTokenPage' }
  /** Beginnt mit dem eingefügten Schlüssel; läuft schon ein Versuch, wird der Befehl übergangen. */
  | { type: 'start'; key: string }
  | { type: 'chooseAccount'; accountId: string }
  | { type: 'enterAccountId'; accountId: string }
  | { type: 'createSubdomain'; name: string }
  /** Öffnet die Seite von Cloudflare, auf der man die `workers.dev`-Adresse anlegt. */
  | { type: 'openSubdomainPage' }
  /** Nach dem Anlegen der `workers.dev`-Adresse von Hand. */
  | { type: 'continue' }
  /**
   * Den Vermittler im Konto mit einem neuen Zugangsschlüssel hochladen: einen fremden oder den eigenen mit unlesbarem
   * Zugangsschlüssel. Die Oberfläche hat vorher nachgefragt.
   */
  | { type: 'replaceRelay' }
  | { type: 'cancel' }
  /**
   * Ticket 72: Auf den hochgeladenen Vermittler weiter warten, ohne Cloudflare-Schlüssel (nach „Abbrechen“, einem
   * gescheiterten Warten oder einem Neustart).
   */
  | { type: 'keepWaiting' }
  /** Öffnet nach dem Einrichten die Liste der Schlüssel bei Cloudflare, um den benutzten zu löschen. */
  | { type: 'openTokenList' }
  /** Schliesst „eingerichtet“ bzw. den Fehler. */
  | { type: 'dismiss' };

export const RELAY_SETUP_IDLE: RelaySetupView = { mode: 'setup', phase: { kind: 'idle' }, done: [] };
