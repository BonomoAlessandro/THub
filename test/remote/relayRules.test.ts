import { describe, expect, it } from 'vitest';
import { newIdentity, type Identity } from '../../src/main/remote/identity';
import { CLOSE_CODES, MAX_CLOCK_SKEW_MS, MAX_PAYLOAD_BYTES, RELAY_VERSION, SILENT_AFTER_MS } from '../../src/relay/protocol';
import { RelayRules } from '../../src/relay/rules';
import { checkHeaders, FakeRelayHost, loginHeaders, packet, unpack, type FakeSocket } from './relaySupport';

// Regeln des Vermittlers (Ticket 62), rein und ohne Cloudflare: Anmeldung mit echten Ed25519-Schlüsseln (geprüft mit Web
// Crypto von Node wie im Worker mit dem von Cloudflare), Ersetzen, Weiterleiten mit eingesetztem Absender, Anwesenheit,
// verschwundene Rechner und zu grosse Pakete. Dasselbe gegen das gebündelte Programm in `miniflare` prüft
// `npm run test:relay` (test/relay/).

const ACCESS_KEY = 'zugangsschluessel-fuer-den-test-0123456789';
const WS_URL = 'wss://thub-abc123.beispiel.workers.dev/connect';
const NOW = Date.UTC(2026, 11, 9, 10, 0, 0);

describe('Anmeldung beim Vermittler', () => {
  const a = newIdentity();
  const x = newIdentity();

  it('nimmt Zugangsschlüssel, Kennung und eine frische Unterschrift über Adresse, Kennung und Zeit an', async () => {
    expect(await checkHeaders(loginHeaders(a, ACCESS_KEY, WS_URL, NOW), ACCESS_KEY, WS_URL, NOW)).toEqual({ ok: true, id: a.id });
    // Die Kennung ist der Hash des öffentlichen Schlüssels.
    expect(a.id).toMatch(/^[0-9a-f]{64}$/);
  });

  it('lehnt einen fehlenden, falschen oder anders langen Zugangsschlüssel ab', async () => {
    const headers = loginHeaders(a, ACCESS_KEY, WS_URL, NOW);
    const without = { ...headers };
    delete without.authorization;
    const sameLength = `Bearer ${'x'.repeat(ACCESS_KEY.length)}`;
    for (const h of [without, { ...headers, authorization: 'Bearer falsch' }, { ...headers, authorization: sameLength }]) {
      expect(await checkHeaders(h, ACCESS_KEY, WS_URL, NOW)).toEqual({ ok: false, reason: 'access' });
    }
    // Ohne „Bearer “ zählt der Schlüssel nicht.
    expect(await checkHeaders({ ...headers, authorization: ACCESS_KEY }, ACCESS_KEY, WS_URL, NOW)).toEqual({
      ok: false,
      reason: 'access',
    });
  });

  it('lässt ohne eingerichteten Zugangsschlüssel niemanden ein, auch nicht mit leerem', async () => {
    const headers = { ...loginHeaders(a, '', WS_URL, NOW) };
    expect(await checkHeaders(headers, '', WS_URL, NOW)).toEqual({ ok: false, reason: 'access' });
  });

  it('lehnt fehlende Kopfzeilen der Unterschrift ab', async () => {
    const headers = loginHeaders(a, ACCESS_KEY, WS_URL, NOW);
    for (const name of ['x-thub-key', 'x-thub-id', 'x-thub-time', 'x-thub-signature']) {
      const h = { ...headers };
      delete h[name];
      expect(await checkHeaders(h, ACCESS_KEY, WS_URL, NOW), name).toEqual({ ok: false, reason: 'access' });
    }
  });

  it('lehnt eine falsche Unterschrift ab: mit einem fremden Schlüssel geleistet oder nachträglich geändert', async () => {
    const headers = loginHeaders(a, ACCESS_KEY, WS_URL, NOW);
    const foreign = loginHeaders(x, ACCESS_KEY, WS_URL, NOW);
    expect(await checkHeaders({ ...headers, 'x-thub-signature': foreign['x-thub-signature'] }, ACCESS_KEY, WS_URL, NOW)).toEqual(
      { ok: false, reason: 'access' },
    );
    // Eine andere Zeit als die unterschriebene.
    expect(await checkHeaders({ ...headers, 'x-thub-time': String(NOW + 1) }, ACCESS_KEY, WS_URL, NOW)).toEqual({
      ok: false,
      reason: 'access',
    });
    expect(await checkHeaders({ ...headers, 'x-thub-signature': 'AAAA' }, ACCESS_KEY, WS_URL, NOW)).toEqual({
      ok: false,
      reason: 'access',
    });
  });

  it('lehnt eine für eine andere Kennung geleistete Unterschrift ab, auch wenn der Schlüssel dazu passt', async () => {
    // Fremde Kennung mit eigenem Schlüssel: Die Kennung ist nicht der Hash des Schlüssels.
    const ownKey = loginHeaders(a, ACCESS_KEY, WS_URL, NOW);
    expect(await checkHeaders({ ...ownKey, 'x-thub-id': x.id }, ACCESS_KEY, WS_URL, NOW)).toEqual({ ok: false, reason: 'access' });
    // Kennung und Schlüssel von x, aber mit dem Schlüsselpaar von a unterschrieben: niemand verdrängt x ohne dessen Paar.
    const posing = loginHeaders({ ...a, id: x.id, publicKey: x.publicKey } as Identity, ACCESS_KEY, WS_URL, NOW);
    expect(await checkHeaders(posing, ACCESS_KEY, WS_URL, NOW)).toEqual({ ok: false, reason: 'access' });
  });

  it('lehnt eine für eine andere Adresse geleistete Unterschrift ab; das Schema zählt nicht', async () => {
    const other = loginHeaders(a, ACCESS_KEY, 'wss://thub-fremd.beispiel.workers.dev/connect', NOW);
    expect(await checkHeaders(other, ACCESS_KEY, WS_URL, NOW)).toEqual({ ok: false, reason: 'access' });
    const otherPath = loginHeaders(a, ACCESS_KEY, 'wss://thub-abc123.beispiel.workers.dev/join', NOW);
    expect(await checkHeaders(otherPath, ACCESS_KEY, WS_URL, NOW)).toEqual({ ok: false, reason: 'access' });
    const otherPort = loginHeaders(a, ACCESS_KEY, 'ws://127.0.0.1:5001/connect', NOW);
    expect(await checkHeaders(otherPort, ACCESS_KEY, 'ws://127.0.0.1:5002/connect', NOW)).toEqual({ ok: false, reason: 'access' });
    // Der Worker sieht `https`, wo THub `wss` öffnet: unterschrieben sind nur Host und Pfad.
    expect(await checkHeaders(loginHeaders(a, ACCESS_KEY, WS_URL, NOW), ACCESS_KEY, WS_URL.replace('wss', 'https'), NOW)).toEqual({
      ok: true,
      id: a.id,
    });
  });

  it('nennt bei einer zu alten oder zu neuen Unterschrift den eigenen Grund „Uhr“ samt seiner Zeit', async () => {
    for (const skew of [-MAX_CLOCK_SKEW_MS - 1, MAX_CLOCK_SKEW_MS + 1, -2 * 60 * 60 * 1000]) {
      const result = await checkHeaders(loginHeaders(a, ACCESS_KEY, WS_URL, NOW + skew), ACCESS_KEY, WS_URL, NOW);
      expect(result, String(skew)).toEqual({ ok: false, reason: 'clock', time: NOW });
    }
    for (const skew of [-MAX_CLOCK_SKEW_MS, MAX_CLOCK_SKEW_MS, -4 * 60 * 1000]) {
      expect(await checkHeaders(loginHeaders(a, ACCESS_KEY, WS_URL, NOW + skew), ACCESS_KEY, WS_URL, NOW)).toEqual({
        ok: true,
        id: a.id,
      });
    }
  });

  it('nennt „Uhr“ nur, wer Zugangsschlüssel und Schlüsselpaar hat', async () => {
    const old = loginHeaders(a, ACCESS_KEY, WS_URL, NOW - 60 * 60 * 1000);
    expect(await checkHeaders({ ...old, authorization: 'Bearer falsch' }, ACCESS_KEY, WS_URL, NOW)).toEqual({
      ok: false,
      reason: 'access',
    });
    expect(await checkHeaders({ ...old, 'x-thub-time': String(NOW - 60 * 60 * 1000 + 1) }, ACCESS_KEY, WS_URL, NOW)).toEqual({
      ok: false,
      reason: 'access',
    });
  });
});

/** Ein Vermittler im Arbeitsspeicher: Anmeldung wie im Worker, danach die Regeln. */
class MemoryRelay {
  readonly host = new FakeRelayHost();
  readonly rules = new RelayRules(this.host);
  now = NOW;

  /** Verbindet einen Rechner; `null`, wenn die Anmeldung scheitert. */
  async connect(identity: Identity, headers = loginHeaders(identity, ACCESS_KEY, WS_URL, this.now)): Promise<FakeSocket | null> {
    const login = await checkHeaders(headers, ACCESS_KEY, WS_URL, this.now);
    if (!login.ok) return null;
    // Wie im Durable Object: erst fragen, ob der Alarm laufen soll, dann annehmen.
    this.lastAlarmWish = this.rules.alarmWantedFor(login.id, this.now);
    const socket = this.host.add(login.id);
    this.rules.accept(socket, login.id, this.now);
    return socket;
  }

  lastAlarmWish = false;

  send(from: FakeSocket, to: string, payload: Uint8Array | string): void {
    this.rules.message(from, packet(to, payload), this.now);
  }
}

describe('Regeln des Vermittlers', () => {
  it('meldet beim Verbinden Version, Zeit und die Anwesenden, den anderen „joined“', async () => {
    const relay = new MemoryRelay();
    const a = newIdentity();
    const b = newIdentity();
    const sa = (await relay.connect(a))!;
    expect(sa.messages()).toEqual([{ type: 'hello', version: RELAY_VERSION, time: NOW, present: [] }]);
    expect(relay.lastAlarmWish).toBe(false);
    relay.now += 1000;
    const sb = (await relay.connect(b))!;
    expect(sb.messages()).toEqual([{ type: 'hello', version: RELAY_VERSION, time: NOW + 1000, present: [a.id] }]);
    expect(sa.messages().at(-1)).toEqual({ type: 'joined', id: b.id });
    // Ab zwei Verbundenen soll der Alarm laufen.
    expect(relay.lastAlarmWish).toBe(true);
  });

  it('leitet ein Paket mit eingesetztem Absender weiter; was im Paket steht, kann ihn nicht fälschen', async () => {
    const relay = new MemoryRelay();
    const [a, b, c] = [newIdentity(), newIdentity(), newIdentity()];
    const sa = (await relay.connect(a))!;
    const sb = (await relay.connect(b))!;
    const sc = (await relay.connect(c))!;
    relay.send(sa, b.id, 'hallo B');
    const [got] = sb.packets();
    expect(unpack(got).from).toBe(a.id);
    expect(new TextDecoder().decode(unpack(got).payload)).toBe('hallo B');
    // a gibt sich im Inhalt als c aus: B sieht trotzdem a als Absender, und c bekommt nichts.
    const forged = new Uint8Array([...Buffer.from(c.id, 'hex'), 1, 2, 3]);
    relay.send(sa, b.id, forged);
    const second = unpack(sb.packets()[1]);
    expect(second.from).toBe(a.id);
    expect([...second.payload]).toEqual([...forged]);
    expect(sc.packets()).toEqual([]);
    expect(sa.packets()).toEqual([]);
  });

  it('meldet dem Absender, wenn der Empfänger nicht da ist, und speichert nichts', async () => {
    const relay = new MemoryRelay();
    const [a, b] = [newIdentity(), newIdentity()];
    const sa = (await relay.connect(a))!;
    relay.send(sa, b.id, 'an niemanden');
    expect(sa.messages().at(-1)).toEqual({ type: 'absent', to: b.id });
    // Kommt b später, bekommt es das Paket nicht nachgeliefert.
    const sb = (await relay.connect(b))!;
    expect(sb.packets()).toEqual([]);
  });

  it('meldet „absent“, wenn das Senden an den Empfänger scheitert', async () => {
    const relay = new MemoryRelay();
    const [a, b] = [newIdentity(), newIdentity()];
    const sa = (await relay.connect(a))!;
    const sb = (await relay.connect(b))!;
    sb.sendFails = true;
    relay.send(sa, b.id, 'x');
    expect(sa.messages().at(-1)).toEqual({ type: 'absent', to: b.id });
  });

  it('lehnt ein Paket über 4 MiB ab und leitet eines mit genau 4 MiB weiter', async () => {
    const relay = new MemoryRelay();
    const [a, b] = [newIdentity(), newIdentity()];
    const sa = (await relay.connect(a))!;
    const sb = (await relay.connect(b))!;
    relay.send(sa, b.id, new Uint8Array(MAX_PAYLOAD_BYTES + 1));
    expect(sa.messages().at(-1)).toEqual({ type: 'tooLarge', to: b.id, size: MAX_PAYLOAD_BYTES + 1 });
    expect(sb.packets()).toEqual([]);
    relay.send(sa, b.id, new Uint8Array(MAX_PAYLOAD_BYTES));
    expect(sb.packets()).toHaveLength(1);
    expect(sb.packets()[0].length).toBe(32 + MAX_PAYLOAD_BYTES);
  });

  it('übergeht Text ausser dem Lebenszeichen und zu kurze Pakete', async () => {
    const relay = new MemoryRelay();
    const [a, b] = [newIdentity(), newIdentity()];
    const sa = (await relay.connect(a))!;
    const sb = (await relay.connect(b))!;
    const before = [sa.sent.length, sb.sent.length];
    relay.rules.message(sa, JSON.stringify({ type: 'joined', id: b.id }), relay.now);
    relay.rules.message(sa, new Uint8Array(31), relay.now);
    expect([sa.sent.length, sb.sent.length]).toEqual(before);
  });

  it('meldet einen getrennten Rechner allen anderen genau einmal, auch wenn die Verbindung mit einem Fehler endet', async () => {
    const relay = new MemoryRelay();
    const [a, b, c] = [newIdentity(), newIdentity(), newIdentity()];
    const sa = (await relay.connect(a))!;
    const sb = (await relay.connect(b))!;
    const sc = (await relay.connect(c))!;
    // webSocketError und danach webSocketClose für dieselbe Verbindung.
    relay.rules.disconnected(sc, relay.now);
    relay.rules.disconnected(sc, relay.now);
    relay.host.drop(sc);
    for (const s of [sa, sb]) expect(s.messages().filter((m) => m.type === 'left')).toEqual([{ type: 'left', id: c.id, reason: 'closed' }]);
    relay.send(sa, c.id, 'x');
    expect(sa.messages().at(-1)).toEqual({ type: 'absent', to: c.id });
    expect(relay.rules.liveCount()).toBe(2);
  });

  it('ersetzt eine Verbindung mit derselben Kennung; nur mit dem richtigen Schlüsselpaar', async () => {
    const relay = new MemoryRelay();
    const [a, b, x] = [newIdentity(), newIdentity(), newIdentity()];
    const old = (await relay.connect(a))!;
    const sb = (await relay.connect(b))!;
    // Mit Kennung und Schlüssel von a, aber dem Paar von x unterschrieben: abgelehnt, die alte bleibt.
    const posing = loginHeaders({ ...x, id: a.id, publicKey: a.publicKey } as Identity, ACCESS_KEY, WS_URL, relay.now);
    expect(await relay.connect(a, posing)).toBeNull();
    expect(old.closed).toBeNull();

    relay.now += 5000;
    const fresh = (await relay.connect(a))!;
    expect(old.closed).toEqual({ code: CLOSE_CODES.replaced, reason: 'ersetzt' });
    expect(old.info?.replacedAt).toBe(relay.now);
    // Die anderen sehen keinen Abgang, nur die neue Verbindung.
    expect(sb.messages().filter((m) => m.type === 'left')).toEqual([]);
    expect(sb.messages().at(-1)).toEqual({ type: 'joined', id: a.id });
    expect(fresh.messages()[0]).toMatchObject({ type: 'hello', present: [b.id] });
    // Pakete gehen nur an die neue; die alte sendet nichts mehr weiter.
    relay.send(sb, a.id, 'an a');
    expect(fresh.packets()).toHaveLength(1);
    expect(old.packets()).toHaveLength(0);
    relay.send(old, b.id, 'von der alten');
    expect(sb.packets()).toHaveLength(0);
    // Endet die alte später, ist a trotzdem noch da.
    relay.rules.disconnected(old, relay.now);
    expect(sb.messages().filter((m) => m.type === 'left')).toEqual([]);
    expect(relay.rules.liveCount()).toBe(2);
  });

  it('trennt einen verstummten Rechner nach 150 Sekunden ohne Lebenszeichen, beim Weiterleiten', async () => {
    const relay = new MemoryRelay();
    const [a, b] = [newIdentity(), newIdentity()];
    const sa = (await relay.connect(a))!;
    const sb = (await relay.connect(b))!;
    sa.heartbeat = NOW + 10_000;
    sb.heartbeat = NOW + 10_000;
    relay.now = NOW + 10_000 + SILENT_AFTER_MS;
    relay.send(sa, b.id, 'noch da');
    expect(sb.closed).toBeNull();
    expect(sb.packets()).toHaveLength(1);
    // a schickt weiter Lebenszeichen, b nicht mehr.
    sa.heartbeat = NOW + 100_000;
    relay.now = NOW + 10_000 + SILENT_AFTER_MS + 1;
    relay.send(sa, b.id, 'zu spät');
    expect(sb.closed).toEqual({ code: CLOSE_CODES.silent, reason: 'verstummt' });
    expect(sb.packets()).toHaveLength(1);
    expect(sa.messages().slice(-2)).toEqual([
      { type: 'left', id: b.id, reason: 'silent' },
      { type: 'absent', to: b.id },
    ]);
    // Die verstummte Verbindung bleibt bis zum Abbruch von TCP; sie zählt nirgends mehr und wird nicht erneut gemeldet.
    expect(relay.host.sockets(b.id)).toEqual([sb]);
    relay.rules.checkSilent(relay.now + 60_000);
    relay.rules.disconnected(sb, relay.now);
    expect(sa.messages().filter((m) => m.type === 'left')).toHaveLength(1);
    expect(relay.rules.liveCount()).toBe(1);
    const c = (await relay.connect(newIdentity()))!;
    expect(c.messages()[0]).toMatchObject({ type: 'hello', present: [a.id] });
  });

  it('rechnet ohne je ein Lebenszeichen ab dem Verbinden; ein frisch verbundener gilt nicht als verschwunden', async () => {
    const relay = new MemoryRelay();
    const [a, b, c] = [newIdentity(), newIdentity(), newIdentity()];
    const sa = (await relay.connect(a))!;
    const sb = (await relay.connect(b))!;
    sb.heartbeat = NOW + SILENT_AFTER_MS;
    relay.now = NOW + SILENT_AFTER_MS + 1;
    // b schickt jetzt ein Paket: a hat nie ein Lebenszeichen geschickt und ist verschwunden, b nicht.
    relay.send(sb, a.id, 'x');
    expect(sa.closed).toEqual({ code: CLOSE_CODES.silent, reason: 'verstummt' });
    expect(sb.closed).toBeNull();
    expect(sb.messages().slice(-2)).toEqual([
      { type: 'left', id: a.id, reason: 'silent' },
      { type: 'absent', to: a.id },
    ]);
    // c verbindet sich eben erst und schickt sofort: Es gilt nicht als verschwunden.
    const sc = (await relay.connect(c))!;
    relay.send(sc, b.id, 'frisch');
    expect(sc.closed).toBeNull();
    expect(sb.packets()).toHaveLength(1);
  });

  it('nennt beim Verbinden keinen längst verstummten Rechner als anwesend, auch ohne laufenden Alarm', async () => {
    const relay = new MemoryRelay();
    const [a, b] = [newIdentity(), newIdentity()];
    const sa = (await relay.connect(a))!;
    // Allein verbunden läuft kein Alarm; a verstummt.
    expect(relay.lastAlarmWish).toBe(false);
    relay.now = NOW + SILENT_AFTER_MS + 1;
    const sb = (await relay.connect(b))!;
    expect(sb.messages()).toEqual([{ type: 'hello', version: RELAY_VERSION, time: relay.now, present: [] }]);
    expect(sa.closed).toEqual({ code: CLOSE_CODES.silent, reason: 'verstummt' });
    expect(sa.messages().filter((m) => m.type === 'joined')).toEqual([]);
    // Mit nur b verbunden soll der Alarm nicht laufen.
    expect(relay.lastAlarmWish).toBe(false);
    expect(relay.rules.liveCount()).toBe(1);
  });

  it('will den Alarm erst bei einem zweiten Rechner; eine Verbindung mit derselben Kennung zählt nicht', async () => {
    const relay = new MemoryRelay();
    const [a, b] = [newIdentity(), newIdentity()];
    await relay.connect(a);
    expect(relay.lastAlarmWish).toBe(false);
    // a verbindet sich neu und ersetzt sich selbst: weiterhin nur einer.
    await relay.connect(a);
    expect(relay.lastAlarmWish).toBe(false);
    await relay.connect(b);
    expect(relay.lastAlarmWish).toBe(true);
  });

  it('sucht im Alarm verschwundene Rechner und will weiterlaufen, solange mindestens zwei verbunden sind', async () => {
    const relay = new MemoryRelay();
    const [a, b, c] = [newIdentity(), newIdentity(), newIdentity()];
    const sa = (await relay.connect(a))!;
    const sb = (await relay.connect(b))!;
    const sc = (await relay.connect(c))!;
    expect(relay.rules.alarm(NOW + 1000)).toEqual({ again: true });
    sa.heartbeat = NOW + SILENT_AFTER_MS;
    sb.heartbeat = NOW + SILENT_AFTER_MS;
    expect(relay.rules.alarm(NOW + SILENT_AFTER_MS + 1)).toEqual({ again: true });
    expect(sc.closed?.code).toBe(CLOSE_CODES.silent);
    expect(sa.messages().at(-1)).toEqual({ type: 'left', id: c.id, reason: 'silent' });
    // Nur noch a: Der Alarm hört auf.
    relay.rules.disconnected(sb, NOW + SILENT_AFTER_MS + 2);
    expect(relay.rules.alarm(NOW + SILENT_AFTER_MS + 3)).toEqual({ again: false });
  });
});
