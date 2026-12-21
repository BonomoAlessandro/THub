// Port für die Tasten in ganz Windows (Ticket 83): `globalShortcut` von Electron. Im Testmodus meldet er nie eine echte
// Taste an, sie fehlte sonst dem Nutzer, der am selben Rechner arbeitet: Er schreibt nur eine Zeile in die Ausgabe, und
// gedrückt wird über eine Datei (`THUB_TEST_KEYS`). Lädt Electron nicht selbst; main.ts reicht `globalShortcut` herein.

import fs from 'node:fs';
import type { GlobalKeys } from './voiceKeys';

/** Der Teil von Electrons `globalShortcut`, den der Port braucht. */
export interface ShortcutApi {
  register(accelerator: string, callback: () => void): boolean;
  unregister(accelerator: string): void;
}

export function createGlobalKeys(options: {
  testMode: boolean;
  globalShortcut: ShortcutApi;
  log?: (line: string) => void;
  logError?: (message: string, err: unknown) => void;
}): GlobalKeys {
  const log = options.log ?? console.log;
  if (options.testMode) return new TestModeKeys(log);
  const logError = options.logError ?? console.error;
  return {
    register(accelerator, pressed) {
      try {
        return options.globalShortcut.register(accelerator, pressed);
      } catch (err) {
        logError(`Die Taste ${accelerator} liess sich nicht anmelden:`, err);
        return false;
      }
    },
    unregister(accelerator) {
      try {
        options.globalShortcut.unregister(accelerator);
      } catch (err) {
        logError(`Die Taste ${accelerator} liess sich nicht freigeben:`, err);
      }
    },
  };
}

/** Testmodus: merkt sich die Tasten, statt sie anzumelden. Auch die Tests der Logik benutzen diese Klasse. */
export class TestModeKeys implements GlobalKeys {
  readonly registered = new Map<string, () => void>();
  /** Tasten, die „einem anderen Programm gehören“. */
  readonly taken = new Set<string>();

  constructor(private readonly log: (line: string) => void = console.log) {}

  register(accelerator: string, pressed: () => void): boolean {
    if (this.taken.has(accelerator) || this.registered.has(accelerator)) {
      this.log(`Testmodus: Taste ${accelerator} wäre belegt.`);
      return false;
    }
    this.registered.set(accelerator, pressed);
    this.log(`Testmodus: Taste ${accelerator} wäre jetzt angemeldet.`);
    return true;
  }

  unregister(accelerator: string): void {
    if (this.registered.delete(accelerator)) this.log(`Testmodus: Taste ${accelerator} wäre jetzt frei.`);
  }

  /** Drückt eine Taste in einem anderen Programm. @returns ob sie bei THub ankam */
  press(accelerator: string): boolean {
    const pressed = this.registered.get(accelerator);
    const owner = pressed ? 'THub' : 'dem anderen Programm';
    this.log(`Testmodus: Taste ${accelerator} gedrückt, sie gehört ${owner}.`);
    pressed?.();
    return pressed !== undefined;
  }
}

/** Wie oft der Testmodus in der Datei nachsieht. */
const TEST_FILE_MS = 50;

/**
 * Testmodus: Die Datei bekommt Zeile für Zeile, was „in Windows“ geschieht: eine Taste (`F9`, `Enter`), `vorne` und
 * `hinten` für den Vordergrund, den ein verstecktes Fenster nie hat, und `belegt F9`.
 */
export function followTestFile(file: string, keys: TestModeKeys, foreground: (front: boolean) => void): () => void {
  let done = 0;
  const timer = setInterval(() => {
    let lines: string[];
    try {
      lines = fs.readFileSync(file, 'utf8').split('\n').slice(0, -1);
    } catch {
      return;
    }
    for (const line of lines.slice(done)) {
      const text = line.trim();
      if (text === 'vorne' || text === 'hinten') foreground(text === 'vorne');
      else if (text.startsWith('belegt ')) keys.taken.add(text.slice(7));
      else if (text !== '') keys.press(text);
    }
    done = Math.max(done, lines.length);
  }, TEST_FILE_MS);
  timer.unref();
  return () => clearInterval(timer);
}
