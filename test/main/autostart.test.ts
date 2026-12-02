import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  createAutostart,
  ElectronAutostart,
  LOGIN_ITEM_NAME,
  OutputOnlyAutostart,
  type LaunchItem,
  type LoginItemApp,
  type LoginItemSettings,
} from '../../src/main/autostart';

// Port Autostart im Hauptprozess (Ticket 48), mit nachgemachtem `app` von Electron: gepackt setzt und entfernt er den
// Eintrag „THub“ über die Anmelde-Einstellungen und liest ihn aus `launchItems`. Testmodus und Entwicklungsstart tun nichts
// am System, schreiben nur eine Zeile in die Ausgabe und rufen Electron nie auf. Dazu der Schritt im Deinstaller.

/** Ein nachgemachtes `app`: zeichnet jedes Schreiben auf und liefert die Einträge, die der Test setzt. */
function fakeApp(launchItems: LaunchItem[] = [], isPackaged = true) {
  const written: LoginItemSettings[] = [];
  const app: LoginItemApp = {
    isPackaged,
    getLoginItemSettings: () => ({ launchItems }),
    setLoginItemSettings: (settings) => void written.push(settings),
  };
  return { app, written };
}

/** Ein `app`, das jeden Zugriff auf die Anmelde-Einstellungen aufzeichnet und laut scheitern lässt. */
function forbiddenApp(isPackaged: boolean) {
  const calls: string[] = [];
  const app: LoginItemApp = {
    isPackaged,
    getLoginItemSettings: () => {
      calls.push('getLoginItemSettings');
      throw new Error('Hier darf THub den Autostart nicht lesen');
    },
    setLoginItemSettings: () => {
      calls.push('setLoginItemSettings');
      throw new Error('Hier darf THub keinen Autostart-Eintrag schreiben');
    },
  };
  return { app, calls };
}

/** Ein Eintrag unter `Run`, wie ihn Electron in `launchItems` meldet (nur solche mit dem Pfad dieser THub). */
function item(overrides: Partial<LaunchItem> = {}): LaunchItem {
  return { name: 'THub', path: 'C:\\Programme\\THub\\THub.exe', args: [], scope: 'user', enabled: true, ...overrides };
}

describe('Port Autostart: installierte THub', () => {
  it('Einschalten setzt den Eintrag „THub“ aktiviert, ohne Pfad und Argumente: THub startet wie von Hand', () => {
    const { app, written } = fakeApp();

    new ElectronAutostart(app).write({ openAtLogin: true, enabled: true });

    expect(written).toEqual([{ openAtLogin: true, enabled: true, name: 'THub' }]);
    expect(LOGIN_ITEM_NAME).toBe('THub');
  });

  it('ein deaktivierter Eintrag wird deaktiviert geschrieben', () => {
    const { app, written } = fakeApp();

    new ElectronAutostart(app).write({ openAtLogin: true, enabled: false });

    expect(written).toEqual([{ openAtLogin: true, enabled: false, name: 'THub' }]);
  });

  it('Ausschalten entfernt den Eintrag „THub“', () => {
    const { app, written } = fakeApp();

    new ElectronAutostart(app).write({ openAtLogin: false });

    expect(written).toEqual([{ openAtLogin: false, name: 'THub' }]);
  });

  it('liest den Eintrag „THub“ des Benutzers: aktiviert oder im Task-Manager deaktiviert', () => {
    expect(new ElectronAutostart(fakeApp([item()]).app).read()).toEqual({ current: true, enabled: true });
    expect(new ElectronAutostart(fakeApp([item({ enabled: false })]).app).read()).toEqual({ current: true, enabled: false });
  });

  it('der Name gilt ohne Gross/Klein wie in der Registry', () => {
    expect(new ElectronAutostart(fakeApp([item({ name: 'thub' })]).app).read()).toEqual({ current: true, enabled: true });
  });

  it('ein Eintrag „THub“ mit Argumenten startet nicht diese THub wie von Hand', () => {
    expect(new ElectronAutostart(fakeApp([item({ args: ['--hidden'] })]).app).read()).toEqual({ current: false, enabled: true });
  });

  it('übergeht Einträge mit anderem Namen und die des Rechners (`machine`)', () => {
    const port = new ElectronAutostart(fakeApp([item({ name: 'ch.custom.thub' }), item({ scope: 'machine' })]).app);

    expect(port.read()).toBeNull();
  });

  it('ohne Eintrag `null`, auch wenn Electron keine `launchItems` meldet', () => {
    expect(new ElectronAutostart(fakeApp([]).app).read()).toBeNull();
    const app: LoginItemApp = { isPackaged: true, getLoginItemSettings: () => ({}), setLoginItemSettings: () => {} };
    expect(new ElectronAutostart(app).read()).toBeNull();
  });
});

describe('Port Autostart: Testmodus und Entwicklungsstart', () => {
  it('Testmodus: nur eine Zeile in der Ausgabe, nie ein Aufruf von Electron, auch in der installierten THub', () => {
    const { app, calls } = forbiddenApp(true);
    const lines: string[] = [];
    const port = createAutostart({ testMode: true, app, log: (line) => lines.push(line) });

    expect(port.read()).toBeNull();
    port.write({ openAtLogin: true, enabled: true });
    port.write({ openAtLogin: false });
    port.write({ openAtLogin: true, enabled: false });

    expect(calls).toEqual([]);
    expect(lines).toEqual([
      'Testmodus: Mit Windows starten → an',
      'Testmodus: Mit Windows starten → aus',
      'Testmodus: Mit Windows starten → an, im Task-Manager deaktiviert',
    ]);
  });

  it('Entwicklungsstart: nur eine Zeile in der Ausgabe, nie ein Aufruf von Electron', () => {
    const { app, calls } = forbiddenApp(false);
    const lines: string[] = [];
    const port = createAutostart({ testMode: false, app, log: (line) => lines.push(line) });

    expect(port.read()).toBeNull();
    port.write({ openAtLogin: true, enabled: true });
    port.write({ openAtLogin: false });

    expect(calls).toEqual([]);
    expect(lines).toEqual([
      'Entwicklungsstart: Mit Windows starten → an (wirkt nur in der installierten THub)',
      'Entwicklungsstart: Mit Windows starten → aus (wirkt nur in der installierten THub)',
    ]);
  });

  it('der Testmodus geht dem Entwicklungsstart vor', () => {
    const { app, calls } = forbiddenApp(false);
    const lines: string[] = [];

    createAutostart({ testMode: true, app, log: (line) => lines.push(line) }).write({ openAtLogin: true, enabled: true });

    expect(calls).toEqual([]);
    expect(lines).toEqual(['Testmodus: Mit Windows starten → an']);
  });

  it('Testmodus und Entwicklungsstart sind eine eigene Klasse ohne Electron', () => {
    const lines: string[] = [];

    new OutputOnlyAutostart('Testmodus', (line) => lines.push(line)).write({ openAtLogin: true, enabled: true });

    expect(lines).toEqual(['Testmodus: Mit Windows starten → an']);
  });

  it('installiert und ohne Testmodus: der echte Port', () => {
    const { app, written } = fakeApp();

    createAutostart({ testMode: false, app }).write({ openAtLogin: true, enabled: true });

    expect(written).toEqual([{ openAtLogin: true, enabled: true, name: 'THub' }]);
  });
});

describe('Deinstaller', () => {
  const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
  const include: string = pkg.build.nsis.include;
  const script = readFileSync(new URL(`../../${include}`, import.meta.url), 'utf8');

  it('package.json bindet das Skript über `nsis.include` ein', () => {
    expect(include).toMatch(/\.nsh$/);
    expect(script).toMatch(/!macro customUnInstall\b/);
  });

  it('entfernt bei einer Deinstallation den Wert „THub“ unter `Run` und `StartupApproved\\Run`, nicht bei einem Update', () => {
    const body = /!macro customUnInstall\b([\s\S]*?)!macroend/.exec(script)?.[1] ?? '';
    const guarded = /\$\{ifNot\} \$\{isUpdated\}([\s\S]*?)\$\{endIf\}/.exec(body)?.[1] ?? '';
    const deletes = [...guarded.matchAll(/DeleteRegValue HKCU "([^"]+)" "([^"]+)"/g)].map((m) => [m[1], m[2]]);

    expect(deletes).toEqual([
      ['Software\\Microsoft\\Windows\\CurrentVersion\\Run', LOGIN_ITEM_NAME],
      ['Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run', LOGIN_ITEM_NAME],
    ]);
    // Ausserhalb der Bedingung entfernt der Schritt nichts.
    expect(body.replace(guarded, '')).not.toContain('DeleteRegValue');
  });
});
