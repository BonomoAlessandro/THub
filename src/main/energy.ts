// Port Energie im Betrieb (Ticket 62): Einschlafen und Aufwachen über `powerMonitor` von Electron. Vor dem Einschlafen
// trennt sich die Fernsteuerung, nach dem Aufwachen verbindet sie sich. Netzteil oder Akku und Eingaben am Rechner nach
// dem Aufwachen kommen mit Ticket 70. Echten Schlaf gibt es in Prüfungen nie; die Tests machen den Port nach.
//
// Lädt Electron nicht selbst; main.ts reicht `powerMonitor` herein.

import type { Energy } from './remote/ports';

/** Der Teil von Electrons `powerMonitor`, den der Port braucht. */
export interface PowerMonitorApi {
  on(event: 'suspend' | 'resume', listener: () => void): unknown;
  off(event: 'suspend' | 'resume', listener: () => void): unknown;
}

export function createEnergy(powerMonitor: PowerMonitorApi): Energy {
  return {
    subscribe(listener) {
      const suspend = (): void => listener.suspend();
      const resume = (): void => listener.resume();
      powerMonitor.on('suspend', suspend);
      powerMonitor.on('resume', resume);
      return () => {
        powerMonitor.off('suspend', suspend);
        powerMonitor.off('resume', resume);
      };
    },
  };
}
