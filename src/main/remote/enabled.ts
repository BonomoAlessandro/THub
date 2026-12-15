// Die eine Stelle, die entscheidet, ob es die Fernsteuerung gibt und wie sie startet (Ticket 62, Spezifikation
// „Entwicklung und Testmodus“). Seit Ticket 72 gibt es sie überall, auch in der installierten THub; ohne eingerichteten
// Vermittler bleibt sie dort ohne jede Wirkung (keine Datei, keine Verbindung, kein Spiegel). Testvariablen gelten nur im
// Testmodus und im Entwicklungsstart, nie in der installierten THub: `THUB_TEST_REMOTE=0` schaltet sie für Prüfungen aus
// (dann entsteht keine Verbindung, keine Datei, kein Bereich in den Einstellungen, kein Tastenkürzel und kein Eintrag der
// Palette), und ein Vermittler auf 127.0.0.1 ohne TLS sowie einer aus der Umgebung zählen nur dort. Lädt nie Electron.

/** Woraus die Entscheidung fällt. */
export interface RemoteSwitch {
  /** Testmodus (`THUB_TEST_HIDDEN=1`). */
  testMode: boolean;
  /** Installierte bzw. gepackte THub (`app.isPackaged`). */
  packaged: boolean;
  /** Die Umgebung: `THUB_TEST_REMOTE=0` schaltet die Fernsteuerung für Prüfungen aus (nur Testmodus, Entwicklungsstart). */
  env: Readonly<Record<string, string | undefined>>;
}

/**
 * Ob es die Fernsteuerung gibt: immer, ausser `THUB_TEST_REMOTE=0` schaltet sie im Testmodus oder im Entwicklungsstart für
 * eine Prüfung aus. Die installierte THub beachtet die Variable nicht, wie alle Testvariablen.
 */
export function remoteEnabled(switches: RemoteSwitch): boolean {
  return !(switches.env.THUB_TEST_REMOTE === '0' && localRelayAllowed(switches));
}

/**
 * Ob ein Vermittler auf `127.0.0.1` ohne TLS gilt und `THUB_TEST_RELAY` bzw. `THUB_TEST_RELAY_KEY` als eingerichteter
 * Vermittler zählen, und ob `THUB_TEST_REMOTE` gilt: nur im Testmodus und im Entwicklungsstart, nie in der installierten
 * THub.
 */
export function localRelayAllowed({ testMode, packaged }: Pick<RemoteSwitch, 'testMode' | 'packaged'>): boolean {
  return testMode || !packaged;
}

/** Der Vermittler aus `THUB_TEST_RELAY` und `THUB_TEST_RELAY_KEY`, wenn beide gesetzt sind. */
export function testRelayFromEnv(env: RemoteSwitch['env']): { address: string; accessKey: string } | null {
  const address = env.THUB_TEST_RELAY?.trim();
  const accessKey = env.THUB_TEST_RELAY_KEY?.trim();
  return address && accessKey ? { address, accessKey } : null;
}

/** Wie die Fernsteuerung startet (main.ts, im Test-Gerüst ebenso). */
export interface RemoteStartup {
  /** Ob es sie gibt (`remoteEnabled`). */
  enabled: boolean;
  /** Ob ein Vermittler auf `127.0.0.1` ohne TLS gilt (`localRelayAllowed`). */
  allowLocalRelay: boolean;
  /** Der Vermittler aus der Umgebung, der beim Start als eingerichtet gilt; in der installierten THub nie einer. */
  testRelay: { address: string; accessKey: string } | null;
}

/** Alles, was main.ts beim Start über die Fernsteuerung entscheidet, an einer Stelle. */
export function remoteStartup(switches: RemoteSwitch): RemoteStartup {
  const allowLocalRelay = localRelayAllowed(switches);
  return {
    enabled: remoteEnabled(switches),
    allowLocalRelay,
    testRelay: allowLocalRelay ? testRelayFromEnv(switches.env) : null,
  };
}
