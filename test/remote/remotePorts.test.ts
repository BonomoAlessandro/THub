import { describe, expect, it, vi } from 'vitest';
import { createEnergy, type PowerMonitorApi } from '../../src/main/energy';
import { localRelayAllowed, remoteEnabled, remoteStartup, testRelayFromEnv } from '../../src/main/remote/enabled';
import { parseRelayAddress } from '../../src/main/remote/relayAddress';
import { createSecrets, type SafeStorageApi } from '../../src/main/secrets';

// Die eine Stelle, die über die Fernsteuerung entscheidet (seit Ticket 72 freigeschaltet), die Adresse des Vermittlers
// und die Ports Geheimnisse und Energie mit nachgemachtem Electron (Ticket 62).

describe('Fernsteuerung freigeschaltet (Ticket 72)', () => {
  const ENV_RELAY = { THUB_TEST_RELAY: 'http://127.0.0.1:1', THUB_TEST_RELAY_KEY: 'k' };

  it('gibt es überall, auch in der installierten THub (gepackt, ohne Testmodus)', () => {
    for (const testMode of [false, true]) {
      for (const packaged of [false, true]) {
        expect(remoteStartup({ testMode, packaged, env: {} }).enabled, `testMode ${testMode}, packaged ${packaged}`).toBe(true);
      }
    }
  });

  it('THUB_TEST_REMOTE=0 schaltet sie im Testmodus und im Entwicklungsstart für Prüfungen aus', () => {
    for (const sw of [
      { testMode: true, packaged: true },
      { testMode: false, packaged: false },
      { testMode: true, packaged: false },
    ]) {
      expect(remoteEnabled({ ...sw, env: { THUB_TEST_REMOTE: '0' } }), JSON.stringify(sw)).toBe(false);
      expect(remoteStartup({ ...sw, env: { THUB_TEST_REMOTE: '0' } }).enabled, JSON.stringify(sw)).toBe(false);
      // Andere Werte schalten sie nicht aus.
      expect(remoteEnabled({ ...sw, env: { THUB_TEST_REMOTE: '1' } })).toBe(true);
      expect(remoteEnabled({ ...sw, env: { THUB_TEST_REMOTE: '' } })).toBe(true);
    }
  });

  it('die installierte THub beachtet THUB_TEST_REMOTE nicht, wie alle Testvariablen (Nacharbeit nach dem Review)', () => {
    const installed = { testMode: false, packaged: true };
    expect(remoteEnabled({ ...installed, env: { THUB_TEST_REMOTE: '0' } })).toBe(true);
    expect(remoteStartup({ ...installed, env: { THUB_TEST_REMOTE: '0', ...ENV_RELAY } })).toEqual({
      enabled: true,
      allowLocalRelay: false,
      testRelay: null,
    });
  });

  it('die installierte THub nimmt weder einen Vermittler ohne TLS noch einen aus der Umgebung', () => {
    expect(localRelayAllowed({ testMode: false, packaged: true })).toBe(false);
    expect(remoteStartup({ testMode: false, packaged: true, env: ENV_RELAY })).toEqual({
      enabled: true,
      allowLocalRelay: false,
      testRelay: null,
    });
  });

  it('Testmodus und Entwicklungsstart nehmen beide', () => {
    for (const sw of [
      { testMode: true, packaged: true },
      { testMode: false, packaged: false },
      { testMode: true, packaged: false },
    ]) {
      expect(remoteStartup({ ...sw, env: ENV_RELAY }), JSON.stringify(sw)).toEqual({
        enabled: true,
        allowLocalRelay: true,
        testRelay: { address: 'http://127.0.0.1:1', accessKey: 'k' },
      });
      expect(remoteStartup({ ...sw, env: {} }).testRelay).toBeNull();
    }
  });

  it('liest den Vermittler aus der Umgebung nur, wenn Adresse und Schlüssel gesetzt sind', () => {
    expect(localRelayAllowed({ testMode: true, packaged: true })).toBe(true);
    expect(localRelayAllowed({ testMode: false, packaged: false })).toBe(true);
    expect(testRelayFromEnv({ THUB_TEST_RELAY: 'http://127.0.0.1:1', THUB_TEST_RELAY_KEY: 'k' })).toEqual({
      address: 'http://127.0.0.1:1',
      accessKey: 'k',
    });
    expect(testRelayFromEnv({ THUB_TEST_RELAY: 'http://127.0.0.1:1' })).toBeNull();
    expect(testRelayFromEnv({ THUB_TEST_RELAY_KEY: 'k' })).toBeNull();
  });
});

describe('Adresse des Vermittlers', () => {
  it('nimmt https, wss und den blossen Host; verbunden wird über wss auf /connect', () => {
    for (const input of [
      'https://thub-abc123.beispiel.workers.dev',
      'https://thub-abc123.beispiel.workers.dev/',
      'wss://thub-abc123.beispiel.workers.dev/connect',
      ' thub-abc123.beispiel.workers.dev ',
    ]) {
      expect(parseRelayAddress(input, false), input).toEqual({
        address: 'https://thub-abc123.beispiel.workers.dev',
        wsUrl: 'wss://thub-abc123.beispiel.workers.dev/connect',
        httpUrl: 'https://thub-abc123.beispiel.workers.dev/connect',
      });
    }
  });

  it('nimmt ohne TLS nur 127.0.0.1 und nur, wenn es erlaubt ist', () => {
    expect(parseRelayAddress('http://127.0.0.1:53124', true)).toEqual({
      address: 'http://127.0.0.1:53124',
      wsUrl: 'ws://127.0.0.1:53124/connect',
      httpUrl: 'http://127.0.0.1:53124/connect',
    });
    expect(parseRelayAddress('ws://127.0.0.1:53124/connect', true)?.address).toBe('http://127.0.0.1:53124');
    expect(parseRelayAddress('http://127.0.0.1:53124', false)).toBeNull();
    expect(parseRelayAddress('http://localhost:53124', true)).toBeNull();
    expect(parseRelayAddress('http://thub-abc123.beispiel.workers.dev', true)).toBeNull();
  });

  it('lehnt Pfade, Abfragen, Anmeldedaten und fremde Schemata ab', () => {
    for (const input of [
      '',
      'https://a.example/andere',
      'https://a.example/?key=geheim',
      'https://a.example/#x',
      'https://user:pass@a.example',
      'ftp://a.example',
      'https://',
    ]) {
      expect(parseRelayAddress(input, true), input).toBeNull();
    }
  });
});

describe('Port Geheimnisse', () => {
  function fakeSafeStorage(available = true): SafeStorageApi {
    return {
      isAsyncEncryptionAvailable: vi.fn(async () => available),
      encryptStringAsync: vi.fn(async (text: string) => Buffer.from(`enc:${text}`).reverse()),
      decryptStringAsync: vi.fn(async (data: Buffer) => {
        const text = Buffer.from(data).reverse().toString();
        if (!text.startsWith('enc:')) throw new Error('Error while decrypting the ciphertext provided to safeStorage.decryptString.');
        return { result: text.slice(4), shouldReEncrypt: false };
      }),
    };
  }

  it('verschlüsselt über safeStorage und liefert Text für die Datei', async () => {
    const safeStorage = fakeSafeStorage();
    const secrets = createSecrets(safeStorage);
    const sealed = await secrets.seal('geheimer-schluessel');
    expect(sealed).toMatch(/^[A-Za-z0-9+/]+=*$/);
    expect(sealed).not.toContain('geheimer-schluessel');
    expect(await secrets.open(sealed)).toBe('geheimer-schluessel');
  });

  it('scheitert ohne verfügbare Verschlüsselung, statt im Klartext zu speichern', async () => {
    const safeStorage = fakeSafeStorage(false);
    await expect(createSecrets(safeStorage).seal('x')).rejects.toThrow('nicht verfügbar');
    expect(safeStorage.encryptStringAsync).not.toHaveBeenCalled();
  });

  it('scheitert an einem unlesbaren Geheimnis', async () => {
    const secrets = createSecrets(fakeSafeStorage());
    await expect(secrets.open(Buffer.from('fremd').toString('base64'))).rejects.toThrow();
    await expect(secrets.open('kein base64!')).rejects.toThrow('Kein verschlüsseltes Geheimnis');
  });
});

describe('Port Energie', () => {
  it('meldet Einschlafen und Aufwachen von powerMonitor und meldet sich wieder ab', () => {
    const handlers = new Map<string, () => void>();
    const powerMonitor: PowerMonitorApi = {
      on: (event, listener) => handlers.set(event, listener),
      off: (event, listener) => {
        if (handlers.get(event) === listener) handlers.delete(event);
      },
    };
    const calls: string[] = [];
    const stop = createEnergy(powerMonitor).subscribe({ suspend: () => calls.push('suspend'), resume: () => calls.push('resume') });
    handlers.get('suspend')?.();
    handlers.get('resume')?.();
    expect(calls).toEqual(['suspend', 'resume']);
    stop();
    expect(handlers.size).toBe(0);
  });
});
