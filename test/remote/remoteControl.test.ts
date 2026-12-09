import { describe, expect, it } from 'vitest';
import { createRemoteControl, HEARTBEAT_INTERVAL_MS, RETRY_DELAYS_MS } from '../../src/main/remote/remoteControl';
import type { RemoteView } from '../../src/shared/remote';
import { FakeClock } from '../support/fakes';
import { checkHeaders } from './relaySupport';
import { FakeConnector, FakeEnergy, FakeSecrets, MemoryRemoteStorage, sharedStorage, type FakeLink } from './remoteFakes';

// Die Fernsteuerung (Ticket 62) mit nachgemachter Verbindung und steuerbarer Uhr: Aufbau mit gültiger Anmeldung,
// Abstände beim Wiederholen, ausbleibendes Lebenszeichen, Einschlafen und Aufwachen, wiederkehrendes Netz, abgelehnter
// Zugang ohne Dauerversuch, eine um zwei Stunden verstellte Uhr, die sich später richtigstellt, Vermittler zu alt,
// „ersetzt“ und „Vermittler vergessen“. Der echte Port steht in relayConnection.test.ts, der Speicher in
// remoteStore.test.ts. Seit Ticket 64 verbindet sie sich nur mit einem Grund (Freigabe, Kopplung, Koppeln); die Tests
// beginnen deshalb mit eingeschalteter Freigabe (`sharedStorage`), ausser wo es um den leeren Speicher geht.

const NOW = Date.UTC(2026, 11, 9, 10, 0, 0);
const HOUR = 60 * 60 * 1000;
const RELAY = { address: 'http://127.0.0.1:5555', accessKey: 'zugang-0123456789abcdef' };

function setup(options: { clockStart?: number; storage?: MemoryRemoteStorage; secrets?: FakeSecrets; allowLocal?: boolean } = {}) {
  const clock = new FakeClock(options.clockStart ?? NOW);
  const connector = new FakeConnector();
  const storage = options.storage ?? sharedStorage();
  const secrets = options.secrets ?? new FakeSecrets();
  const energy = new FakeEnergy();
  const logs: string[] = [];
  const control = createRemoteControl({
    connector,
    clock,
    storage,
    secrets,
    energy,
    allowLocalRelay: options.allowLocal ?? true,
    log: (line) => logs.push(line),
  });
  const views: RemoteView[] = [];
  control.subscribe((view) => views.push(view));
  return { clock, connector, storage, secrets, energy, control, logs, views };
}

/** Startet mit dem Vermittler aus dem Testmodus und lässt die erste Verbindung zu. */
async function connected(options?: Parameters<typeof setup>[0]) {
  const t = setup(options);
  await t.control.start(RELAY);
  t.connector.last.accept(t.clock.now());
  expect(t.control.view().status).toEqual({ kind: 'connected' });
  return t;
}

function retryDelay(t: ReturnType<typeof setup>): number {
  const status = t.control.view().status;
  if (status.kind !== 'interrupted' || status.retryAt === null) throw new Error(`kein Versuch geplant: ${JSON.stringify(status)}`);
  return status.retryAt - t.clock.now();
}

describe('Fernsteuerung: Aufbau', () => {
  it('ohne eingerichteten Vermittler: keine Verbindung, keine Datei', async () => {
    const t = setup({ storage: new MemoryRemoteStorage() });
    await t.control.start();
    expect(t.control.view()).toEqual({ address: null, status: { kind: 'notConfigured', unreadable: false } });
    expect(t.connector.links).toEqual([]);
    expect(t.storage.file).toBeNull();
    expect(t.storage.saves).toBe(0);
    t.clock.advance(10 * 60 * 1000);
    expect(t.connector.links).toEqual([]);
    expect(t.connector.onlineCalls).toBe(0);
  });

  it('verbindet sich mit dem Vermittler aus dem Testmodus, mit gültiger Anmeldung in den Kopfzeilen', async () => {
    const t = setup();
    await t.control.start(RELAY);
    const link = t.connector.last;
    expect(link.target.wsUrl).toBe('ws://127.0.0.1:5555/connect');
    expect(link.target.httpUrl).toBe('http://127.0.0.1:5555/connect');
    expect(link.target.wsUrl).not.toContain(RELAY.accessKey);
    expect(await checkHeaders(link.target.headers, RELAY.accessKey, link.target.wsUrl, NOW)).toEqual({
      ok: true,
      id: t.control.identityId(),
    });
    expect(t.control.view()).toEqual({ address: 'http://127.0.0.1:5555', status: { kind: 'connecting' } });
    link.accept(NOW);
    expect(t.views.map((v) => v.status.kind)).toEqual(['connecting', 'connected']);
  });

  it('nimmt eine Adresse ohne TLS nur, wenn sie erlaubt ist (Testmodus und Entwicklungsstart)', async () => {
    const t = setup({ allowLocal: false });
    await t.control.start(RELAY);
    expect(t.connector.links).toEqual([]);
    expect(t.control.view().status).toEqual({ kind: 'notConfigured', unreadable: false });
    expect(t.storage.saves).toBe(0);
    expect(t.logs.join('\n')).toContain('THUB_TEST_RELAY');
  });

  it('fällt bei einem unbrauchbaren Vermittler aus dem Testmodus auf den gespeicherten zurück', async () => {
    const storage = sharedStorage();
    const secrets = new FakeSecrets();
    const stored = { address: 'https://thub-abc123.beispiel.workers.dev', accessKey: 'gespeicherter-zugang-0123456789' };
    const first = setup({ storage, secrets, allowLocal: false });
    await first.control.start(stored);
    first.control.shutdown();
    // Ohne TLS gilt die Adresse aus der Umgebung hier nicht: Es gilt, was gespeichert ist.
    const t = setup({ storage, secrets, allowLocal: false });
    await t.control.start(RELAY);
    expect(t.connector.links).toHaveLength(1);
    expect(t.connector.last.target.wsUrl).toBe('wss://thub-abc123.beispiel.workers.dev/connect');
    expect(t.control.view()).toEqual({ address: stored.address, status: { kind: 'connecting' } });
    expect(t.logs.join('\n')).toContain('es gilt, was gespeichert ist');
  });

  it('steht bei einem unbrauchbaren Vermittler aus dem Testmodus ohne gespeicherten nicht auf „wird verbunden“', async () => {
    const t = setup();
    await t.control.start({ address: 'ftp://127.0.0.1:1', accessKey: 'x' });
    expect(t.control.view()).toEqual({ address: null, status: { kind: 'notConfigured', unreadable: false } });
    expect(t.connector.links).toEqual([]);
    // Ebenso, wenn das Verschlüsseln scheitert.
    const s = new FakeSecrets();
    s.sealFails = true;
    const u = setup({ secrets: s });
    await u.control.start(RELAY);
    expect(u.control.view().status).toEqual({ kind: 'notConfigured', unreadable: false });
    expect(u.connector.links).toEqual([]);
  });

  it('ein „Vergessen“ während des Starts bleibt; der gelesene Vermittler kommt nicht zurück', async () => {
    const storage = sharedStorage();
    const secrets = new FakeSecrets();
    const first = await connected({ storage, secrets });
    const id = first.control.identityId();
    first.control.shutdown();
    const release = secrets.hold();
    const t = setup({ storage, secrets });
    const starting = t.control.start();
    expect(t.control.view()).toEqual({ address: RELAY.address, status: { kind: 'connecting' } });
    t.control.forget();
    expect(t.control.view()).toEqual({ address: null, status: { kind: 'notConfigured', unreadable: false } });
    release();
    await starting;
    expect(t.control.view()).toEqual({ address: null, status: { kind: 'notConfigured', unreadable: false } });
    expect(t.connector.links).toEqual([]);
    expect(storage.file?.relay).toBeUndefined();
    // Das Schlüsselpaar bleibt dasselbe.
    expect(t.control.identityId()).toBe(id);
  });

  it('ein Einrichten während des Starts wartet auf die Geheimnisse und legt kein zweites Schlüsselpaar an', async () => {
    const storage = sharedStorage();
    const secrets = new FakeSecrets();
    const first = await connected({ storage, secrets });
    const id = first.control.identityId();
    first.control.shutdown();
    const release = secrets.hold();
    const t = setup({ storage, secrets });
    const starting = t.control.start();
    const configuring = t.control.configure({ ...RELAY, accessKey: 'neuer-zugang-0123456789' });
    release();
    await starting;
    expect(await configuring).toBe(true);
    expect(t.control.identityId()).toBe(id);
    expect(t.connector.last.header('x-thub-id')).toBe(id);
    expect(t.connector.last.header('authorization')).toBe('Bearer neuer-zugang-0123456789');
  });

  it('nennt den Zugangsschlüssel nie in der Ausgabe', async () => {
    const t = await connected();
    t.connector.last.fail({ kind: 'offline', detail: 'net::ERR_CONNECTION_REFUSED' });
    t.clock.advance(1000);
    t.connector.last.fail({ kind: 'clock', relayTime: NOW - HOUR });
    t.connector.last.fail({ kind: 'access' });
    t.control.forget();
    expect(t.logs.length).toBeGreaterThan(3);
    expect(t.logs.join('\n')).not.toContain(RELAY.accessKey);
  });
});

describe('Fernsteuerung: neu verbinden', () => {
  it('wiederholt nach 1 Sekunde, dann wachsend bis 30 Sekunden', async () => {
    const t = setup();
    await t.control.start(RELAY);
    const delays: number[] = [];
    for (let i = 0; i < 8; i++) {
      t.connector.last.fail({ kind: 'offline', detail: 'net::ERR_CONNECTION_REFUSED' });
      expect(t.control.view().status).toMatchObject({ kind: 'interrupted', reason: 'offline' });
      const delay = retryDelay(t);
      delays.push(delay);
      const count = t.connector.links.length;
      t.clock.advance(delay - 1);
      expect(t.connector.links).toHaveLength(count);
      t.clock.advance(1);
      expect(t.connector.links).toHaveLength(count + 1);
      expect(t.control.view().status).toEqual({ kind: 'connecting' });
    }
    expect(delays).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000]);
    expect(RETRY_DELAYS_MS.at(-1)).toBe(30000);
  });

  it('beginnt nach einer guten Verbindung wieder bei 1 Sekunde', async () => {
    const t = setup();
    await t.control.start(RELAY);
    for (let i = 0; i < 4; i++) {
      t.connector.last.fail({ kind: 'timeout' });
      t.clock.advance(retryDelay(t));
    }
    t.connector.last.accept(t.clock.now());
    t.connector.last.drop(1006);
    expect(t.control.view().status).toMatchObject({ kind: 'interrupted', reason: 'closed' });
    expect(retryDelay(t)).toBe(1000);
  });

  it('nennt jeden Grund eines Fehlversuchs und versucht es weiter', async () => {
    const t = setup();
    await t.control.start(RELAY);
    const cases = [
      [{ kind: 'offline', detail: 'net::ERR_NAME_NOT_RESOLVED' }, 'offline'],
      [{ kind: 'proxy', detail: 'net::ERR_TUNNEL_CONNECTION_FAILED' }, 'proxy'],
      [{ kind: 'timeout' }, 'timeout'],
      [{ kind: 'error', detail: 'HTTP 502' }, 'error'],
      [{ kind: 'dailyLimit' }, 'dailyLimit'],
    ] as const;
    for (const [failure, reason] of cases) {
      t.connector.last.fail(failure);
      expect(t.control.view().status).toMatchObject({ kind: 'interrupted', reason });
      t.clock.advance(retryDelay(t));
      expect(t.control.view().status).toEqual({ kind: 'connecting' });
    }
  });

  it('übergeht Ereignisse einer aufgegebenen Verbindung und wartet nie auf ihr Ende', async () => {
    const t = await connected();
    const old = t.connector.last;
    t.energy.resume();
    expect(old.closedBy).toEqual({ code: 1000, reason: 'neu verbinden' });
    const fresh = t.connector.last;
    expect(fresh).not.toBe(old);
    // Das späte Ende der alten ändert nichts.
    old.drop(1006);
    old.events.message(JSON.stringify({ type: 'hello', version: 1, time: NOW, present: [] }));
    expect(t.control.view().status).toEqual({ kind: 'connecting' });
    fresh.accept(t.clock.now());
    old.fail({ kind: 'access' });
    expect(t.control.view().status).toEqual({ kind: 'connected' });
  });
});

describe('Fernsteuerung: Lebenszeichen', () => {
  it('schickt alle 60 Sekunden ein Lebenszeichen und hält die Verbindung, solange Antworten kommen', async () => {
    const t = await connected();
    const link = t.connector.last;
    for (let i = 1; i <= 5; i++) {
      t.clock.advance(HEARTBEAT_INTERVAL_MS);
      expect(link.pings()).toBe(i);
      link.pong();
    }
    expect(t.control.view().status).toEqual({ kind: 'connected' });
    expect(link.closedBy).toBeNull();
  });

  it('gilt nach zwei fehlenden Antworten als unterbrochen und verbindet neu', async () => {
    const t = await connected();
    const link = t.connector.last;
    t.clock.advance(HEARTBEAT_INTERVAL_MS);
    link.pong();
    // Ab jetzt keine Antwort mehr: zweites Lebenszeichen (t = 120 s), drittes (fehlt eins, t = 180 s).
    t.clock.advance(2 * HEARTBEAT_INTERVAL_MS);
    expect(link.pings()).toBe(3);
    t.clock.advance(HEARTBEAT_INTERVAL_MS - 1);
    expect(t.control.view().status).toEqual({ kind: 'connected' });
    t.clock.advance(1);
    expect(t.control.view().status).toMatchObject({ kind: 'interrupted', reason: 'heartbeat' });
    expect(link.closedBy).toEqual({ code: 1000, reason: 'Lebenszeichen fehlt' });
    expect(link.pings()).toBe(3);
    t.clock.advance(retryDelay(t));
    expect(t.connector.links).toHaveLength(2);
  });

  it('fragt nur während eines Unterbruchs, ob es ein Netz gibt', async () => {
    const t = await connected();
    for (let i = 0; i < 10; i++) {
      t.clock.advance(HEARTBEAT_INTERVAL_MS);
      t.connector.last.pong();
    }
    expect(t.control.view().status).toEqual({ kind: 'connected' });
    expect(t.connector.onlineCalls).toBe(0);
    t.connector.last.drop(1006);
    t.clock.advance(5000);
    expect(t.connector.onlineCalls).toBeGreaterThan(0);
  });
});

describe('Fernsteuerung: Netz, Schlaf und Aufwachen', () => {
  it('verbindet sich sofort, wenn das Netz wiederkommt, statt den Abstand abzuwarten', async () => {
    const t = setup();
    await t.control.start(RELAY);
    for (let i = 0; i < 6; i++) {
      t.connector.last.fail({ kind: 'offline', detail: 'net::ERR_INTERNET_DISCONNECTED' });
      if (i < 5) t.clock.advance(retryDelay(t));
    }
    expect(retryDelay(t)).toBe(30000);
    // Das Netz ist weg; nach 5 Sekunden noch immer.
    t.connector.onlineNow = false;
    const count = t.connector.links.length;
    t.clock.advance(5000);
    expect(t.connector.links).toHaveLength(count);
    t.connector.onlineNow = true;
    t.clock.advance(5000);
    expect(t.connector.links).toHaveLength(count + 1);
    expect(t.control.view().status).toEqual({ kind: 'connecting' });
    // Nach dem Netz zählen die Abstände wieder von vorn.
    t.connector.last.fail({ kind: 'offline', detail: 'net::ERR_CONNECTION_REFUSED' });
    expect(retryDelay(t)).toBe(1000);
  });

  it('trennt sich vor dem Einschlafen und verbindet sich nach dem Aufwachen sofort', async () => {
    const t = await connected();
    const link = t.connector.last;
    t.energy.suspend();
    expect(link.closedBy).toEqual({ code: 1000, reason: 'Einschlafen' });
    expect(t.control.view().status).toEqual({ kind: 'interrupted', reason: 'sleep', retryAt: null });
    t.clock.advance(60 * 60 * 1000);
    expect(t.connector.links).toHaveLength(1);
    expect(t.connector.onlineCalls).toBe(0);
    t.energy.resume();
    expect(t.connector.links).toHaveLength(2);
    expect(t.control.view().status).toEqual({ kind: 'connecting' });
    t.connector.last.accept(t.clock.now());
    expect(t.control.view().status).toEqual({ kind: 'connected' });
  });

  it('verbindet nach dem Aufwachen neu, auch ohne gemeldetes Einschlafen und mitten im Warten', async () => {
    const t = await connected();
    t.energy.resume();
    expect(t.connector.links).toHaveLength(2);
    t.connector.last.fail({ kind: 'offline', detail: 'net::ERR_NETWORK_CHANGED' });
    for (let i = 0; i < 4; i++) {
      t.clock.advance(retryDelay(t));
      t.connector.last.fail({ kind: 'offline', detail: 'net::ERR_NETWORK_CHANGED' });
    }
    expect(retryDelay(t)).toBe(16000);
    t.energy.resume();
    expect(t.connector.links).toHaveLength(7);
    t.connector.last.fail({ kind: 'offline', detail: 'net::ERR_NETWORK_CHANGED' });
    expect(retryDelay(t)).toBe(1000);
  });
});

describe('Fernsteuerung: kein Dauerversuch', () => {
  it('bleibt bei „Zugang abgelehnt“, bis sich die Einrichtung ändert', async () => {
    const t = setup();
    await t.control.start(RELAY);
    t.connector.last.fail({ kind: 'access' });
    expect(t.control.view()).toEqual({ address: RELAY.address, status: { kind: 'accessDenied' } });
    t.clock.advance(60 * 60 * 1000);
    t.energy.suspend();
    t.energy.resume();
    expect(t.connector.links).toHaveLength(1);
    expect(t.connector.onlineCalls).toBe(0);
    expect(await t.control.configure({ ...RELAY, accessKey: 'neuer-zugang-0123456789' })).toBe(true);
    expect(t.connector.links).toHaveLength(2);
    expect(t.connector.last.header('authorization')).toBe('Bearer neuer-zugang-0123456789');
  });

  it('steht bei einem zu alten Vermittler auf „zu alt“, trennt sich und merkt sich seine Version', async () => {
    const t = setup();
    await t.control.start(RELAY);
    const link = t.connector.last;
    link.accept(NOW, 0);
    expect(t.control.view().status).toEqual({ kind: 'relayTooOld', version: 0, required: 1 });
    expect(link.closedBy).toEqual({ code: 1000, reason: 'Vermittler zu alt' });
    expect(t.storage.file?.relay?.version).toBe(0);
    t.clock.advance(60 * 60 * 1000);
    t.energy.resume();
    expect(t.connector.links).toHaveLength(1);
  });

  it('versucht es nach „ersetzt“ erst nach dem Aufwachen wieder', async () => {
    const t = await connected();
    t.connector.last.drop(4001, 'ersetzt');
    expect(t.control.view().status).toEqual({ kind: 'interrupted', reason: 'replaced', retryAt: null });
    t.clock.advance(60 * 60 * 1000);
    expect(t.connector.links).toHaveLength(1);
    t.energy.resume();
    expect(t.connector.links).toHaveLength(2);
  });
});

describe('Fernsteuerung: verstellte Uhr', () => {
  /** Antwortet wie der Vermittler mit seiner richtigen Uhr: prüft die Anmeldung und nimmt an oder nennt „Uhr“. */
  async function answer(link: FakeLink, relayNow: number): Promise<void> {
    const login = await checkHeaders(link.target.headers, RELAY.accessKey, link.target.wsUrl, relayNow);
    if (login.ok) link.accept(relayNow);
    else if (login.reason === 'clock') link.fail({ kind: 'clock', relayTime: login.time });
    else link.fail({ kind: 'access' });
  }

  it('rechnet zwei Stunden Abweichung ein, versucht es einmal sofort und stellt sich nach dem Richtigstellen neu ein', async () => {
    // Die Uhr dieses Rechners geht zwei Stunden vor.
    const t = setup({ clockStart: NOW + 2 * HOUR });
    const relayNow = (): number => t.clock.now() - 2 * HOUR;
    await t.control.start(RELAY);
    await answer(t.connector.links[0], relayNow());
    // Sofort ein zweiter Versuch mit der eingerechneten Abweichung, ohne dass Zeit vergeht.
    expect(t.connector.links).toHaveLength(2);
    expect(Number(t.connector.links[1].header('x-thub-time'))).toBeCloseTo(relayNow(), -2);
    await answer(t.connector.links[1], relayNow());
    expect(t.control.view().status).toEqual({ kind: 'connected' });

    // Später stellt sich die Uhr richtig; die Verbindung bricht ab.
    t.clock.jump(-2 * HOUR);
    const rightNow = (): number => t.clock.now();
    t.connector.last.drop(1006);
    t.clock.advance(retryDelay(t));
    expect(t.connector.links).toHaveLength(3);
    await answer(t.connector.links[2], rightNow());
    expect(t.connector.links).toHaveLength(4);
    await answer(t.connector.links[3], rightNow());
    expect(t.control.view().status).toEqual({ kind: 'connected' });
    expect(Number(t.connector.last.header('x-thub-time'))).toBeCloseTo(rightNow(), -2);
  });

  it('wiederholt nach einem zweiten „Uhr“ hintereinander mit den üblichen Abständen', async () => {
    const t = setup();
    await t.control.start(RELAY);
    t.connector.last.fail({ kind: 'clock', relayTime: NOW + 3 * HOUR });
    expect(t.connector.links).toHaveLength(2);
    t.connector.last.fail({ kind: 'clock', relayTime: NOW - 3 * HOUR });
    expect(t.connector.links).toHaveLength(2);
    expect(t.control.view().status).toMatchObject({ kind: 'interrupted', reason: 'clock' });
    expect(retryDelay(t)).toBe(1000);
  });
});

describe('Fernsteuerung: vergessen, Neustart und Ende', () => {
  it('„Vermittler vergessen“ beendet die Verbindung und löscht Adresse, Name und Zugangsschlüssel', async () => {
    const t = await connected();
    const link = t.connector.last;
    const id = t.control.identityId();
    t.control.command({ type: 'forgetRelay' });
    expect(link.closedBy).toEqual({ code: 1000, reason: 'Vermittler vergessen' });
    expect(t.control.view()).toEqual({ address: null, status: { kind: 'notConfigured', unreadable: false } });
    expect(t.storage.file?.relay).toBeUndefined();
    // Das Schlüsselpaar des Rechners bleibt.
    expect(t.storage.file?.identity).toBeDefined();
    link.drop(1006);
    t.clock.advance(60 * 60 * 1000);
    t.energy.resume();
    expect(t.connector.links).toHaveLength(1);
    expect(t.control.view().status.kind).toBe('notConfigured');
    expect(t.control.identityId()).toBe(id);
  });

  it('verbindet sich nach einem Neustart mit derselben Kennung', async () => {
    const storage = sharedStorage();
    const secrets = new FakeSecrets();
    const first = await connected({ storage, secrets });
    const id = first.control.identityId();
    first.control.shutdown();
    const second = setup({ storage, secrets });
    await second.control.start();
    expect(second.control.identityId()).toBe(id);
    expect(second.connector.last.header('x-thub-id')).toBe(id);
    expect(second.control.view().address).toBe(RELAY.address);
  });

  it('gilt mit unlesbaren Geheimnissen als nicht eingerichtet und lässt die Datei, wie sie ist', async () => {
    const storage = sharedStorage();
    const secrets = new FakeSecrets();
    (await connected({ storage, secrets })).control.shutdown();
    const saved = structuredClone(storage.file);
    const saves = storage.saves;
    secrets.broken = true;
    const t = setup({ storage, secrets });
    await t.control.start();
    expect(t.control.view()).toEqual({ address: null, status: { kind: 'notConfigured', unreadable: true } });
    expect(t.connector.links).toEqual([]);
    expect(storage.saves).toBe(saves);
    expect(storage.file).toEqual(saved);
  });

  it('beginnt nach einer beschädigten Datei ohne Vermittler', async () => {
    const storage = new MemoryRemoteStorage();
    storage.corrupt = true;
    const t = setup({ storage });
    await t.control.start();
    expect(t.control.view().status).toEqual({ kind: 'notConfigured', unreadable: false });
    expect(t.logs.join('\n')).toContain('fernsteuerung.json.corrupt-1');
  });

  it('beim Beenden: Verbindung aufgeben, nichts mehr planen, Datei schreiben', async () => {
    const t = await connected();
    const link = t.connector.last;
    t.control.shutdown();
    expect(link.closedBy).toEqual({ code: 1000, reason: 'THub endet' });
    expect(t.storage.flushes).toBe(1);
    expect(t.energy.subscribed).toBe(false);
    t.clock.advance(60 * 60 * 1000);
    expect(t.connector.links).toHaveLength(1);
    expect(t.clock.pendingTimers()).toBe(0);
  });

  it('speichert die Geheimnisse nur verschlüsselt', async () => {
    const t = await connected();
    const text = JSON.stringify(t.storage.file);
    expect(text).not.toContain(RELAY.accessKey);
    expect(t.storage.file?.relay).toMatchObject({ address: RELAY.address, name: null, version: 1 });
    expect(t.storage.file?.identity?.publicKey).toMatch(/^[A-Za-z0-9_-]{43}$/);
    // Der private Schlüssel steht nicht als PKCS #8 (beginnt in base64 mit „MC4CAQAwBQYDK2Vw“) in der Datei.
    expect(text).not.toContain('MC4CAQAwBQYDK2Vw');
  });
});
