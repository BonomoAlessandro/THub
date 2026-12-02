// Port Autostart (Ticket 48): „Mit Windows starten“ über die Anmelde-Einstellungen von Electron. Electron schreibt den Wert
// „THub“ unter HKCU\Software\Microsoft\Windows\CurrentVersion\Run mit dem Pfad dieser THub ohne Argumente; THub startet
// nach der Anmeldung also wie von Hand, mit sichtbarem Fenster. Mit `enabled: true` löscht Electron den Wert gleichen
// Namens unter …\Explorer\StartupApproved\Run (aktiviert im Task-Manager), mit `enabled: false` setzt es ihn auf
// „deaktiviert“; Ausschalten löscht beide (Electron 45, shell/browser/browser_win.cc). Den Namen gibt THub immer mit: Ohne
// hiesse der Wert wie die App-Kennung, und der Deinstaller müsste sie kennen (resources/installer/installer.nsh).
//
// Im Testmodus und im Entwicklungsstart tut der Port nichts am System und schreibt nur eine Zeile in die Ausgabe: Agenten
// erzeugen nie einen echten Eintrag, und unpaketiert zeigte er auf electron.exe ohne die App.
//
// Lädt Electron nicht selbst; main.ts reicht `app` herein, wie `nativeTheme` an theme.ts.

import type { Autostart, LoginItem, LoginItemOrder } from './workspace/ports';

/** Name des Werts unter `Run` und `StartupApproved\Run`; der Deinstaller entfernt denselben. */
export const LOGIN_ITEM_NAME = 'THub';

/**
 * Ein Eintrag unter `Run`, wie ihn `getLoginItemSettings` von Electron in `launchItems` meldet. Electron meldet nur
 * Einträge, deren Programm diese THub ist (`process.execPath`); einen Eintrag „THub“ mit dem Pfad einer früheren
 * Installation an einem anderen Ort sieht der Port deshalb nicht.
 */
export interface LaunchItem {
  name: string;
  path: string;
  args: string[];
  /** `user` (HKCU) oder `machine` (HKLM). */
  scope: string;
  /** Ob der Eintrag im Task-Manager unter „Autostart“ aktiviert ist. */
  enabled: boolean;
}

/** Was der Port an `setLoginItemSettings` gibt; Pfad und Argumente bleiben beim Standard (diese THub, keine). */
export interface LoginItemSettings {
  openAtLogin: boolean;
  enabled?: boolean;
  name: string;
}

/** Der Teil von Electrons `app`, den der Port braucht. */
export interface LoginItemApp {
  readonly isPackaged: boolean;
  getLoginItemSettings(): { launchItems?: LaunchItem[] };
  setLoginItemSettings(settings: LoginItemSettings): void;
}

/** Warum der Port nichts am System tut. */
export type OutputOnlyReason = 'Testmodus' | 'Entwicklungsstart';

/** Die Zeile in der Ausgabe statt eines Eintrags, etwa „Testmodus: Mit Windows starten → an“. */
export function outputLine(reason: OutputOnlyReason, order: LoginItemOrder): string {
  const state = !order.openAtLogin ? 'aus' : order.enabled ? 'an' : 'an, im Task-Manager deaktiviert';
  const note = reason === 'Entwicklungsstart' ? ' (wirkt nur in der installierten THub)' : '';
  return `${reason}: Mit Windows starten → ${state}${note}`;
}

/**
 * Der Port für THub: im Testmodus (`THUB_TEST_HIDDEN=1`) und im Entwicklungsstart (`app.isPackaged` falsch) nur eine
 * Zeile in der Ausgabe, ohne je die Anmelde-Einstellungen von Electron zu lesen oder zu schreiben; sonst der echte
 * Eintrag. Der Testmodus geht vor.
 */
export function createAutostart(options: {
  testMode: boolean;
  app: LoginItemApp;
  log?: (line: string) => void;
}): Autostart {
  const log = options.log ?? console.log;
  if (options.testMode) return new OutputOnlyAutostart('Testmodus', log);
  if (!options.app.isPackaged) return new OutputOnlyAutostart('Entwicklungsstart', log);
  return new ElectronAutostart(options.app);
}

/** Testmodus und Entwicklungsstart: Es gibt nie einen Eintrag, und jedes Schreiben steht nur in der Ausgabe. */
export class OutputOnlyAutostart implements Autostart {
  constructor(
    private readonly reason: OutputOnlyReason,
    private readonly log: (line: string) => void = console.log,
  ) {}

  read(): LoginItem | null {
    return null;
  }

  write(order: LoginItemOrder): void {
    this.log(outputLine(this.reason, order));
  }
}

/** Der echte Eintrag „THub“ unter `Run` des Benutzers. */
export class ElectronAutostart implements Autostart {
  constructor(private readonly app: LoginItemApp) {}

  read(): LoginItem | null {
    const items = this.app.getLoginItemSettings().launchItems ?? [];
    const entry = items.find((i) => i.scope === 'user' && i.name.toLowerCase() === LOGIN_ITEM_NAME.toLowerCase());
    if (!entry) return null;
    // Electron meldet nur Einträge mit dem Pfad dieser THub; mit Argumenten startete sie nicht wie von Hand.
    return { current: entry.args.length === 0, enabled: entry.enabled };
  }

  write(order: LoginItemOrder): void {
    this.app.setLoginItemSettings(
      order.openAtLogin
        ? { openAtLogin: true, enabled: order.enabled, name: LOGIN_ITEM_NAME }
        : { openAtLogin: false, name: LOGIN_ITEM_NAME },
    );
  }
}
