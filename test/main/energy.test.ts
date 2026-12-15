import { describe, expect, it } from 'vitest';
import { createEnergy, testPowerFromEnv, type PowerMonitorApi, type PowerReadings } from '../../src/main/energy';

// Port Energie mit nachgemachtem Electron (Ticket 70): Netzteil oder Akku samt Wechsel und ob nach dem Aufwachen jemand
// den Rechner benutzt hat; dazu der Testmodus, der nie echte Werte liest. Einschlafen und Aufwachen prüft schon
// test/remote/remotePorts.test.ts (Ticket 62).

/** Ein nachgemachtes `powerMonitor`: mehrere Empfänger je Ereignis, Akku und Leerlaufzeit einstellbar. */
class FakePowerMonitor implements PowerMonitorApi, PowerReadings {
  readonly handlers = new Map<string, Set<() => void>>();
  onBattery = false;
  /** Sekunden seit der letzten Eingabe, wie Windows sie meldet. */
  idleSeconds = 0;
  idleReads = 0;
  batteryReads = 0;

  on(event: string, listener: () => void): void {
    if (!this.handlers.has(event)) this.handlers.set(event, new Set());
    this.handlers.get(event)!.add(listener);
  }

  off(event: string, listener: () => void): void {
    this.handlers.get(event)?.delete(listener);
  }

  emit(event: 'suspend' | 'resume' | 'on-ac' | 'on-battery'): void {
    for (const listener of [...(this.handlers.get(event) ?? [])]) listener();
  }

  isOnBatteryPower(): boolean {
    this.batteryReads++;
    return this.onBattery;
  }

  getSystemIdleTime(): number {
    this.idleReads++;
    return this.idleSeconds;
  }

  count(event: string): number {
    return this.handlers.get(event)?.size ?? 0;
  }
}

describe('Port Energie: Netzteil oder Akku', () => {
  it('liest es von powerMonitor und meldet jeden Wechsel; abgemeldet nichts mehr', () => {
    const monitor = new FakePowerMonitor();
    const energy = createEnergy(monitor, { readings: monitor });
    expect(energy.power()).toBe('ac');
    monitor.onBattery = true;
    expect(energy.power()).toBe('battery');

    const seen: string[] = [];
    const stop = energy.subscribe({ power: (source) => seen.push(source) });
    monitor.emit('on-ac');
    monitor.onBattery = false;
    monitor.emit('on-ac');
    monitor.onBattery = true;
    monitor.emit('on-battery');
    expect(seen).toEqual(['battery', 'ac', 'battery']);

    stop();
    expect(monitor.count('on-ac') + monitor.count('on-battery')).toBe(0);
    monitor.emit('on-ac');
    expect(seen).toHaveLength(3);
  });

  it('ein Empfänger ohne Netzteil meldet sich dafür gar nicht erst an', () => {
    const monitor = new FakePowerMonitor();
    createEnergy(monitor, { readings: monitor }).subscribe({ suspend: () => undefined });
    expect(monitor.count('on-ac') + monitor.count('on-battery')).toBe(0);
  });
});

describe('Port Energie: Eingaben nach dem Aufwachen', () => {
  function setup() {
    const monitor = new FakePowerMonitor();
    let now = 1_000_000;
    const energy = createEnergy(monitor, { readings: monitor, now: () => now });
    return { monitor, energy, advance: (ms: number) => (now += ms) };
  }

  it('ohne Aufwachen seit dem Start nie, und dann wird nichts gelesen', () => {
    const { monitor, energy } = setup();
    expect(energy.usedSinceResume()).toBe(false);
    expect(monitor.idleReads).toBe(0);
  });

  it('Leerlauf kürzer als die Zeit seit dem Aufwachen: benutzt; länger (ein Aufwachen ohne Eingabe): nicht', () => {
    const { monitor, energy, advance } = setup();
    monitor.emit('resume');
    advance(10_000);
    // Seit dem Einschlafen keine Eingabe: Windows zählt den Leerlauf über den Schlaf hinweg.
    monitor.idleSeconds = 3600;
    expect(energy.usedSinceResume()).toBe(false);
    // Die Leerlaufzeit kommt abgerundet in Sekunden: 10 heisst 10 bis 11 Sekunden, also vielleicht vor dem Aufwachen.
    monitor.idleSeconds = 10;
    expect(energy.usedSinceResume()).toBe(false);
    // 9 heisst höchstens 10 Sekunden: sicher nach dem Aufwachen.
    monitor.idleSeconds = 9;
    expect(energy.usedSinceResume()).toBe(true);
  });

  it('jedes Aufwachen beginnt neu: Eine Eingabe vor dem letzten Aufwachen zählt nicht', () => {
    const { monitor, energy, advance } = setup();
    monitor.emit('resume');
    advance(60_000);
    monitor.idleSeconds = 5;
    expect(energy.usedSinceResume()).toBe(true);
    monitor.emit('suspend');
    monitor.emit('resume');
    advance(20_000);
    monitor.idleSeconds = 4 * 3600;
    expect(energy.usedSinceResume()).toBe(false);
  });

  it('merkt sich das Aufwachen auch ohne Empfänger', () => {
    const { monitor, energy, advance } = setup();
    monitor.emit('resume');
    advance(10_000);
    monitor.idleSeconds = 2;
    expect(energy.usedSinceResume()).toBe(true);
  });
});

describe('Port Energie im Testmodus', () => {
  it('THUB_TEST_POWER bestimmt Netzteil oder Akku; ohne brauchbaren Wert am Netzteil', () => {
    expect(testPowerFromEnv({ THUB_TEST_POWER: 'battery' })).toBe('battery');
    expect(testPowerFromEnv({ THUB_TEST_POWER: 'none' })).toBe('none');
    expect(testPowerFromEnv({ THUB_TEST_POWER: 'ac' })).toBe('ac');
    expect(testPowerFromEnv({ THUB_TEST_POWER: 'Akku' })).toBe('ac');
    expect(testPowerFromEnv({})).toBe('ac');
  });

  it('liest nie echte Werte, meldet keinen Wechsel des Netzteils und keine Eingabe; Einschlafen und Aufwachen wie im Betrieb', () => {
    const monitor = new FakePowerMonitor();
    monitor.onBattery = true;
    monitor.idleSeconds = 0;
    const energy = createEnergy(monitor, { testPower: 'battery', readings: monitor });
    const seen: string[] = [];
    energy.subscribe({
      power: (source) => seen.push(`power ${source}`),
      suspend: () => seen.push('suspend'),
      resume: () => seen.push('resume'),
    });
    monitor.emit('on-ac');
    monitor.emit('suspend');
    monitor.emit('resume');

    expect(energy.power()).toBe('battery');
    expect(energy.usedSinceResume()).toBe(false);
    expect(seen).toEqual(['suspend', 'resume']);
    expect(monitor.batteryReads + monitor.idleReads).toBe(0);
  });
});
