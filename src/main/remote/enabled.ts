// Die eine Stelle, die entscheidet, ob es die Fernsteuerung gibt (Ticket 62, Spezifikation „Entwicklung und Testmodus“
// → „Bis zur Freischaltung versteckt“). Bis Ticket 72 die Bedingung wegnimmt, gibt es sie nur im Testmodus und im
// Entwicklungsstart, nie in der installierten THub. Ist sie aus, entsteht keine Verbindung, keine Datei, kein Bereich in
// den Einstellungen und später auch kein Tastenkürzel und kein Eintrag der Palette. Lädt nie Electron.

/** Woraus die Entscheidung fällt. */
export interface RemoteSwitch {
  /** Testmodus (`THUB_TEST_HIDDEN=1`). */
  testMode: boolean;
  /** Installierte bzw. gepackte THub (`app.isPackaged`). */
  packaged: boolean;
  /** Die Umgebung: `THUB_TEST_REMOTE=0` schaltet sie für Prüfungen auch im Testmodus aus. */
  env: Readonly<Record<string, string | undefined>>;
}

/** Ob es die Fernsteuerung gibt. */
export function remoteEnabled({ testMode, packaged, env }: RemoteSwitch): boolean {
  if (env.THUB_TEST_REMOTE === '0') return false;
  return testMode || !packaged;
}

/**
 * Ob ein Vermittler auf `127.0.0.1` ohne TLS gilt und `THUB_TEST_RELAY` bzw. `THUB_TEST_RELAY_KEY` als eingerichteter
 * Vermittler zählen: nur im Testmodus und im Entwicklungsstart.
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
