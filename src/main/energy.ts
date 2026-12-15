// Port Energie im Betrieb (Ticket 62, erweitert in Ticket 70): Einschlafen und Aufwachen über `powerMonitor` von Electron.
// Vor dem Einschlafen trennt sich die Fernsteuerung, nach dem Aufwachen verbindet sie sich. Seit Ticket 70 dazu Netzteil
// oder Akku mit Meldung bei jedem Wechsel und ob nach dem Aufwachen jemand den Rechner benutzt hat, für das Wachhalten
// durch die Freigabe. THub liest nur: Es lässt nie einen Rechner einschlafen, weckt nie einen und ändert keine
// Energieeinstellungen. Echten Schlaf gibt es in Prüfungen nie; die Tests machen den Port nach.
//
// Testmodus: Netzteil oder Akku kommen aus `THUB_TEST_POWER` (`ac`, `battery` oder `none`), nie von Windows, und eine
// Eingabe nach dem Aufwachen gibt es nicht. Einschlafen und Aufwachen meldet `powerMonitor` wie im Betrieb.
//
// Lädt Electron nicht selbst; main.ts reicht `powerMonitor` herein.

import type { Energy, EnergyListener, PowerSource } from './workspace/ports';

/** Die Ereignisse von Electrons `powerMonitor`, die der Port braucht. */
export interface PowerMonitorApi {
  on(event: 'suspend' | 'resume' | 'on-ac' | 'on-battery', listener: () => void): unknown;
  off(event: 'suspend' | 'resume' | 'on-ac' | 'on-battery', listener: () => void): unknown;
}

/** Was der Port im Betrieb von `powerMonitor` liest (Ticket 70). */
export interface PowerReadings {
  /** Ob der Rechner auf Akku läuft; ein Rechner ohne Akku läuft nie darauf. */
  isOnBatteryPower(): boolean;
  /** Sekunden seit der letzten Eingabe am Rechner (Maus, Tastatur), ganzzahlig, wie Windows sie zählt. */
  getSystemIdleTime(): number;
}

export interface EnergyOptions {
  /** Im Betrieb `powerMonitor`; ohne gilt der Rechner als am Netzteil, und eine Eingabe nach dem Aufwachen gibt es nicht. */
  readings?: PowerReadings;
  /** Testmodus: Netzteil oder Akku stehen fest (`THUB_TEST_POWER`); `readings` und Wechsel gelten dann nicht. */
  testPower?: PowerSource;
  /** Millisekunden einer monotonen Uhr für die Zeit seit dem Aufwachen; im Betrieb `performance.now()`. */
  now?(): number;
}

/** Netzteil oder Akku im Testmodus aus `THUB_TEST_POWER`; ohne brauchbaren Wert am Netzteil. */
export function testPowerFromEnv(env: Record<string, string | undefined>): PowerSource {
  const value = env.THUB_TEST_POWER;
  return value === 'battery' || value === 'none' ? value : 'ac';
}

export function createEnergy(powerMonitor: PowerMonitorApi, options: EnergyOptions = {}): Energy {
  const now = options.now ?? (() => Date.now());
  /** Wann der Rechner zuletzt aufwachte; `null`, solange er es seit dem Start nicht tat. */
  let resumedAt: number | null = null;
  const onResume = (): void => {
    resumedAt = now();
  };
  // Die Zeit des Aufwachens merkt sich der Port selbst, auch ohne Empfänger.
  powerMonitor.on('resume', onResume);

  const power = (): PowerSource => {
    if (options.testPower) return options.testPower;
    // `powerMonitor` unterscheidet „ohne Akku“ nicht von „am Netzteil“; für das Wachhalten gilt beides gleich.
    return options.readings?.isOnBatteryPower() ? 'battery' : 'ac';
  };

  return {
    subscribe(listener: EnergyListener) {
      const suspend = (): void => listener.suspend?.();
      const resume = (): void => listener.resume?.();
      const changed = (): void => listener.power?.(power());
      powerMonitor.on('suspend', suspend);
      powerMonitor.on('resume', resume);
      // Wechsel des Netzteils nur im Betrieb; im Testmodus steht es fest.
      const watchesPower = listener.power !== undefined && options.testPower === undefined && options.readings !== undefined;
      if (watchesPower) {
        powerMonitor.on('on-ac', changed);
        powerMonitor.on('on-battery', changed);
      }
      return () => {
        powerMonitor.off('suspend', suspend);
        powerMonitor.off('resume', resume);
        if (watchesPower) {
          powerMonitor.off('on-ac', changed);
          powerMonitor.off('on-battery', changed);
        }
      };
    },
    power,
    usedSinceResume() {
      // Im Testmodus nie: keine echten Werte, und Eingaben am Rechner gibt es dort nicht.
      if (options.testPower !== undefined || !options.readings || resumedAt === null) return false;
      const sinceResume = now() - resumedAt;
      // Die Leerlaufzeit kommt in ganzen Sekunden (abgerundet): Eine Eingabe gilt erst, wenn sie sicher nach dem Aufwachen lag.
      const idleMs = options.readings.getSystemIdleTime() * 1000;
      return Number.isFinite(idleMs) && idleMs + 1000 <= sinceResume;
    },
  };
}
