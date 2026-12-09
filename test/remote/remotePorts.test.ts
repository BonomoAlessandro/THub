import { describe, expect, it, vi } from 'vitest';
import { createEnergy, type PowerMonitorApi } from '../../src/main/energy';
import { localRelayAllowed, remoteEnabled, testRelayFromEnv } from '../../src/main/remote/enabled';
import { parseRelayAddress } from '../../src/main/remote/relayAddress';
import { createSecrets, type SafeStorageApi } from '../../src/main/secrets';

// Die eine Stelle, die über die Fernsteuerung entscheidet, die Adresse des Vermittlers und die Ports Geheimnisse und
// Energie mit nachgemachtem Electron (Ticket 62).

describe('Fernsteuerung versteckt bis Ticket 72', () => {
  it('gibt es nur im Testmodus und im Entwicklungsstart, nie in der installierten THub', () => {
    expect(remoteEnabled({ testMode: false, packaged: true, env: {} })).toBe(false);
    expect(remoteEnabled({ testMode: true, packaged: true, env: {} })).toBe(true);
    expect(remoteEnabled({ testMode: false, packaged: false, env: {} })).toBe(true);
    expect(remoteEnabled({ testMode: true, packaged: false, env: {} })).toBe(true);
  });

  it('THUB_TEST_REMOTE=0 schaltet sie für Prüfungen aus, auch im Testmodus', () => {
    expect(remoteEnabled({ testMode: true, packaged: false, env: { THUB_TEST_REMOTE: '0' } })).toBe(false);
    expect(remoteEnabled({ testMode: false, packaged: false, env: { THUB_TEST_REMOTE: '0' } })).toBe(false);
    // Andere Werte schalten nichts ein, was sonst aus ist.
    expect(remoteEnabled({ testMode: false, packaged: true, env: { THUB_TEST_REMOTE: '1' } })).toBe(false);
  });

  it('nimmt einen Vermittler aus der Umgebung und ohne TLS nur im Testmodus und im Entwicklungsstart', () => {
    expect(localRelayAllowed({ testMode: false, packaged: true })).toBe(false);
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
