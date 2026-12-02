// „Mit Windows starten“ im Workspace-Kern (Ticket 48): Die Einstellung `openAtLogin` in state.json gilt. Beim Start liest
// der Kern den Eintrag über den Port Autostart und schreibt nur, wenn er abweicht; jede Änderung in THub schreibt ihn.
// Einen Eintrag, den der Nutzer im Task-Manager deaktiviert hat, schaltet THub nie von sich aus wieder ein.
//
// Lädt nie Electron.

import type { Autostart, LoginItem, LoginItemOrder } from './ports';

/**
 * Was beim Start an den Eintrag geht, damit er der Einstellung folgt; `null`, wenn er schon stimmt:
 * - eingeschaltet und kein Eintrag: setzen, aktiviert;
 * - eingeschaltet und ein Eintrag mit anderem Pfad (Neuinstallation an einem anderen Ort): neu setzen, aktiviert oder
 *   deaktiviert wie bisher;
 * - eingeschaltet und ein Eintrag auf diese THub, auch ein im Task-Manager deaktivierter: nichts;
 * - ausgeschaltet und ein Eintrag: entfernen.
 */
export function loginItemAtStart(openAtLogin: boolean, entry: LoginItem | null): LoginItemOrder | null {
  if (!openAtLogin) return entry ? { openAtLogin: false } : null;
  if (!entry) return { openAtLogin: true, enabled: true };
  return entry.current ? null : { openAtLogin: true, enabled: entry.enabled };
}

/** Hält den Eintrag „Mit Windows starten“ bei der Einstellung. Fehler des Ports stehen nur in der Ausgabe. */
export class AutostartSync {
  constructor(
    private readonly port: Autostart,
    private readonly logError: (message: string, err: unknown) => void = console.error,
  ) {}

  /** Abgleich beim Start. Lässt sich der Eintrag nicht lesen, schreibt der Kern nichts, statt blind zu überschreiben. */
  start(openAtLogin: boolean): void {
    let entry: LoginItem | null;
    try {
      entry = this.port.read();
    } catch (err) {
      this.logError('Mit Windows starten: Der Eintrag liess sich nicht lesen.', err);
      return;
    }
    const order = loginItemAtStart(openAtLogin, entry);
    if (order) this.write(order);
  }

  /**
   * Die Einstellung wurde in THub geändert: Einschalten setzt den Eintrag aktiviert, auch einen im Task-Manager
   * deaktivierten; Ausschalten entfernt ihn.
   */
  changed(openAtLogin: boolean): void {
    this.write(openAtLogin ? { openAtLogin: true, enabled: true } : { openAtLogin: false });
  }

  private write(order: LoginItemOrder): void {
    try {
      this.port.write(order);
    } catch (err) {
      this.logError('Mit Windows starten: Der Eintrag liess sich nicht schreiben.', err);
    }
  }
}
