import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { newIdentity, type Identity } from '../../src/main/remote/identity';
import { CLOSE_CODES, MAX_PAYLOAD_BYTES, RELAY_VERSION, ROOM_MAX_WRONG, type RelayReply } from '../../src/relay/protocol';
import {
  isPacket,
  isText,
  isType,
  rawUpgrade,
  sleep,
  startLocalRelay,
  type LocalRelay,
  type Received,
  type RelayClient,
} from './relayHarness';

// Teststelle 3 (Ticket 62): das gebündelte Programm des Vermittlers (dist/relay/worker.js) in `miniflare` mit echten
// WebSocket-Verbindungen. Dasselbe wie die reinen Tests der Regeln (test/remote/relayRules.test.ts), dazu das
// Lebenszeichen, die Antwort auf die gewöhnliche Anfrage je Grund samt Kennzeichnung, ein Rechner als eigener Prozess,
// hart beendet, und alles noch einmal nach dem Ruhen: ausgelöst mit `unsafeEvictDurableObject`, beobachtet über den
// Zähler der Konstruktor-Aufrufe. Seit Ticket 64 auch die Räume zum Koppeln (test/remote/relayRooms.test.ts): öffnen,
// beitreten, falsche Codes, Ablauf über den Alarm, und was eine Verbindung ohne Zugangsschlüssel erreicht. Nur
// 127.0.0.1, immer `cf: false`, kein Cloudflare.

const HERE = import.meta.dirname;

/** Liest eine Antwort des Workers; die Kennzeichnung muss stimmen. */
function relayReply(text: string): RelayReply {
  const reply = JSON.parse(text) as RelayReply;
  expect(reply.thubRelay).toBe(1);
  expect(reply.version).toBe(RELAY_VERSION);
  return reply;
}

async function plain(relay: LocalRelay, headers: Record<string, string>): Promise<{ status: number; reply: RelayReply }> {
  const response = await fetch(relay.httpUrl, { headers });
  return { status: response.status, reply: relayReply(await response.text()) };
}

describe('Antwort auf die gewöhnliche Anfrage und Ablehnung beim Aufbau', () => {
  let relay: LocalRelay;
  const a = newIdentity();
  const x = newIdentity();
  beforeAll(async () => {
    relay = await startLocalRelay();
  });
  afterAll(() => relay?.dispose());

  it('nennt „bereit“ mit Kennzeichnung, Version und seiner Zeit', async () => {
    const before = Date.now();
    const { status, reply } = await plain(relay, relay.headers(a));
    expect(status).toBe(200);
    expect(reply.reason).toBe('ready');
    expect(reply.time).toBeGreaterThanOrEqual(before - 1000);
  });

  it('lehnt falschen und fehlenden Schlüssel, fremde Unterschrift, Kennung und Adresse ab, als Antwort wie beim Aufbau', async () => {
    const own = relay.headers(a);
    const cases: Record<string, Record<string, string>> = {
      ohneKopfzeilen: {},
      ohneSchluessel: { ...own, authorization: '' },
      falscherSchluessel: { ...own, authorization: 'Bearer falsch' },
      fremdeUnterschrift: { ...own, 'x-thub-signature': relay.headers(x)['x-thub-signature'] },
      fremdeKennung: { ...own, 'x-thub-id': x.id },
      andereAdresse: relay.headers(a, Date.now(), 'ws://127.0.0.1:1/connect'),
    };
    for (const [name, headers] of Object.entries(cases)) {
      const answer = await plain(relay, headers);
      expect([name, answer.status, answer.reply.reason]).toEqual([name, 401, 'access']);
      const upgrade = await rawUpgrade(relay.wsUrl, headers);
      expect([name, upgrade.status, relayReply(upgrade.body).reason]).toEqual([name, 401, 'access']);
    }
  });

  it('nennt bei einer zu alten Unterschrift „Uhr“ mit seiner Zeit, als Antwort wie beim Aufbau', async () => {
    const headers = relay.headers(a, Date.now() - 2 * 60 * 60 * 1000);
    const before = Date.now();
    const answer = await plain(relay, headers);
    expect(answer.status).toBe(401);
    expect(answer.reply.reason).toBe('clock');
    expect(Math.abs((answer.reply.time ?? 0) - before)).toBeLessThan(5000);
    const upgrade = await rawUpgrade(relay.wsUrl, headers);
    expect([upgrade.status, relayReply(upgrade.body).reason]).toEqual([401, 'clock']);
  });

  it('übersetzt Tageslimit und Fehler des Durable Object und eigene Fehler in Antworten mit Kennzeichnung', async () => {
    const cases = [
      ['limit', 429, 'dailyLimit'],
      ['object', 500, 'error'],
      ['worker', 500, 'error'],
    ] as const;
    for (const [fail, status, reason] of cases) {
      const headers = { ...relay.headers(a), 'x-thub-test-fail': fail };
      const answer = await plain(relay, headers);
      expect([fail, answer.status, answer.reply.reason]).toEqual([fail, status, reason]);
      const upgrade = await rawUpgrade(relay.wsUrl, headers);
      expect([fail, upgrade.status, relayReply(upgrade.body).reason]).toEqual([fail, status, reason]);
    }
    const unknown = await fetch(`${relay.address}/irgendwo`);
    expect([unknown.status, relayReply(await unknown.text()).reason]).toEqual([404, 'error']);
  });

  it('der WebSocket selbst erfährt den Grund nie; dafür gibt es die gewöhnliche Anfrage', async () => {
    const client = await relay.connect(a, { ...relay.headers(a), authorization: 'Bearer falsch' }).catch((err: Error) => err);
    expect(client).toBeInstanceOf(Error);
  });

  it('handelt permessage-deflate nicht aus, auch wenn der Client es anbietet', async () => {
    const upgrade = await rawUpgrade(relay.wsUrl, {
      ...relay.headers(newIdentity()),
      'Sec-WebSocket-Extensions': 'permessage-deflate; client_max_window_bits',
    });
    expect(upgrade.status).toBe(101);
    expect(upgrade.headers['sec-websocket-extensions']).toBeUndefined();
    const client = await relay.connect();
    expect(client.ws.extensions).toBe('');
    client.close();
  });
});

describe('ohne die Bindungen für Prüfungen', () => {
  let relay: LocalRelay;
  beforeAll(async () => {
    relay = await startLocalRelay({});
  });
  afterAll(() => relay?.dispose());

  it('gibt es weder den Prüfpfad noch nachgestellte Fehler', async () => {
    const state = await fetch(`${relay.address}/test/state`);
    expect([state.status, relayReply(await state.text()).reason]).toEqual([404, 'error']);
    const answer = await plain(relay, { ...relay.headers(newIdentity()), 'x-thub-test-fail': 'object' });
    expect([answer.status, answer.reply.reason]).toEqual([200, 'ready']);
  });
});

/** Ruhen auslösen und danach prüfen, dass der Konstruktor genau einmal neu lief. */
interface Rest {
  /** Vor dem Schritt: lässt das Durable Object ruhen (nur im Durchgang „nach dem Ruhen“). */
  before(): Promise<void>;
  /** Nach dem Schritt: Das Durable Object wurde neu gebaut, genau einmal. */
  after(): Promise<void>;
}

function rest(relay: () => LocalRelay, hibernate: boolean): Rest {
  let constructions = 0;
  return {
    async before() {
      if (!hibernate) return;
      constructions = (await relay().state()).constructions;
      await relay().hibernate();
    },
    async after() {
      if (!hibernate) return;
      expect((await relay().state()).constructions).toBe(constructions + 1);
    },
  };
}

describe.each([
  ['frisch', false],
  ['nach dem Ruhen', true],
])('Regeln im gebündelten Programm, %s', (_name, hibernate) => {
  let relay: LocalRelay;
  const clients: RelayClient[] = [];
  const connect = async (identity?: Identity) => {
    const client = await relay.connect(identity);
    clients.push(client);
    return client;
  };
  const resting = rest(() => relay, hibernate);
  beforeAll(async () => {
    relay = await startLocalRelay();
  });
  afterAll(async () => {
    for (const c of clients) c.close();
    await relay?.dispose();
  });

  it('Anwesenheit: Version und Anwesende beim Verbinden, danach jede Änderung', async () => {
    const a = await connect();
    expect(a.hello).toMatchObject({ type: 'hello', version: RELAY_VERSION, present: [] });
    const b = await connect();
    expect(b.hello?.present).toEqual([a.id]);
    await a.next(isType('joined', b.id));
    await resting.before();
    const c = await connect();
    expect([...(c.hello?.present ?? [])].sort()).toEqual([a.id, b.id].sort());
    await a.next(isType('joined', c.id));
    await b.next(isType('joined', c.id));
    b.close();
    expect((await a.next(isType('left', b.id))).json).toEqual({ type: 'left', id: b.id, reason: 'closed' });
    await c.next(isType('left', b.id));
    await resting.after();
    a.close();
    c.close();
  });

  it('Weiterleiten mit eingesetztem Absender; Empfänger nicht da; zu grosses Paket', async () => {
    const a = await connect();
    const b = await connect();
    const absent = newIdentity();
    await resting.before();
    // Ein Paket, dessen Inhalt mit einer fremden Kennung beginnt: B sieht trotzdem a als Absender.
    const forged = Buffer.concat([Buffer.from(absent.id, 'hex'), Buffer.from('gefälscht')]);
    a.sendTo(b.id, forged);
    const got = await b.next(isPacket);
    expect(got.bin!.subarray(0, 32).toString('hex')).toBe(a.id);
    expect(got.bin!.subarray(32).equals(forged)).toBe(true);
    await resting.after();

    a.sendTo(absent.id, 'an niemanden');
    expect((await a.next(isType('absent', absent.id))).json).toEqual({ type: 'absent', to: absent.id });

    a.sendTo(b.id, new Uint8Array(MAX_PAYLOAD_BYTES + 1));
    expect((await a.next(isType('tooLarge', b.id), 15000)).json).toEqual({
      type: 'tooLarge',
      to: b.id,
      size: MAX_PAYLOAD_BYTES + 1,
    });
    a.sendTo(b.id, new Uint8Array(MAX_PAYLOAD_BYTES));
    expect((await b.next(isPacket, 15000)).bin!.length).toBe(32 + MAX_PAYLOAD_BYTES);
    expect(b.received.filter((m) => m.bin)).toEqual([]);
    a.close();
    b.close();
  });

  it('Ersetzen nur mit dem richtigen Schlüsselpaar; die anderen sehen keinen Abgang', async () => {
    // Ein eigener Vermittler: Code und Grund des Schliessens meldet Node erst an seinem Ende (siehe `closing`).
    const own = await startLocalRelay();
    const ownResting = rest(() => own, hibernate);
    const aIdentity = newIdentity();
    const a1 = await own.connect(aIdentity);
    const b = await own.connect();
    await a1.next(isType('joined', b.id));
    await ownResting.before();
    // Kennung und Schlüssel von a, unterschrieben mit einem fremden Paar: abgelehnt, a1 bleibt.
    const x = newIdentity();
    const posing = own.headers({ ...x, id: aIdentity.id, publicKey: aIdentity.publicKey } as Identity);
    expect((await rawUpgrade(own.wsUrl, posing)).status).toBe(401);
    await sleep(200);
    expect(a1.closing()).toBe(false);

    const a2 = await own.connect(aIdentity);
    await vi.waitFor(() => expect(a1.closing()).toBe(true));
    await b.next(isType('joined', aIdentity.id));
    b.sendTo(aIdentity.id, 'an a');
    expect((await a2.next(isPacket)).bin!.subarray(32).toString()).toBe('an a');
    a1.ws.readyState === WebSocket.OPEN && a1.sendTo(b.id, 'von der alten');
    expect(await b.maybe(isType('left'), 500)).toBeNull();
    expect(await b.maybe(isPacket, 300)).toBeNull();
    await ownResting.after();
    const state = await own.state();
    expect(state.sockets.filter((s) => s.info?.id === aIdentity.id && s.info.replacedAt === undefined)).toHaveLength(1);
    await own.dispose();
    expect(await a1.waitClose()).toEqual({ code: CLOSE_CODES.replaced, reason: 'ersetzt', wasClean: true });
  });

  it('Lebenszeichen: Die Laufzeit antwortet, ohne das Durable Object zu erreichen, und merkt sich die Zeit', async () => {
    const a = await connect();
    const before = await relay.state();
    expect(before.sockets.find((s) => s.info?.id === a.id)?.lastHeartbeat).toBeNull();
    await resting.before();
    const sentAt = Date.now();
    a.ws.send('ping');
    await a.next(isText('pong'));
    // Die Abfrage des Zustands weckt es (genau ein Konstruktor nach dem Ruhen); das Lebenszeichen kam nie an.
    await resting.after();
    const after = await relay.state();
    expect(after.messages).toBe(before.messages);
    const heartbeat = after.sockets.find((s) => s.info?.id === a.id)?.lastHeartbeat ?? 0;
    expect(Math.abs(heartbeat - sentAt)).toBeLessThan(2000);
    // Ein anderer Text ist kein Lebenszeichen: Er bleibt ohne Antwort und erreicht das Durable Object.
    a.ws.send('Ping');
    expect(await a.maybe(isText('pong'), 300)).toBeNull();
    expect((await relay.state()).messages).toBe(before.messages + 1);
    a.close();
  });

  it('scheitert der Alarm beim Verbinden, bleibt keine angenommene Verbindung zurück', async () => {
    const a = await connect();
    await resting.before();
    const b = newIdentity();
    const rejected = await rawUpgrade(relay.wsUrl, { ...relay.headers(b), 'x-thub-test-fail': 'alarm' });
    expect([rejected.status, relayReply(rejected.body).reason]).toEqual([429, 'dailyLimit']);
    expect(await a.maybe(isType('joined', b.id), 500)).toBeNull();
    const c = await connect();
    expect(c.hello?.present).toEqual([a.id]);
    await a.next(isType('joined', c.id));
    expect((await relay.state()).sockets.some((s) => s.info?.id === b.id)).toBe(false);
    await resting.after();
    a.close();
    c.close();
  });

  it('ein hart beendeter Rechner in einem eigenen Prozess erscheint bei den anderen als getrennt', async () => {
    const a = await connect();
    const child = newIdentity();
    const proc = spawn(process.execPath, [path.join(HERE, 'childClient.mjs'), relay.wsUrl], {
      env: { ...process.env, RELAY_HEADERS: JSON.stringify(relay.headers(child)) },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    await new Promise<void>((resolve, reject) => {
      proc.stdout.on('data', (d) => String(d).includes('verbunden') && resolve());
      proc.on('exit', (code) => reject(new Error(`Kindprozess endete mit ${code}`)));
    });
    await a.next(isType('joined', child.id));
    await resting.before();
    proc.kill();
    const left = await a.next(isType('left', child.id), 15000);
    expect(left.json).toEqual({ type: 'left', id: child.id, reason: 'closed' });
    a.sendTo(child.id, 'an den Beendeten');
    await a.next(isType('absent', child.id));
    await resting.after();
    a.close();
  });
});

describe.each([
  ['frisch', false],
  ['nach dem Ruhen', true],
])('Verschwundene Rechner im gebündelten Programm, %s', (_name, hibernate) => {
  const SILENT_MS = 1500;

  /** Startet einen Vermittler mit kurzen Fristen; ohne Alarm-Abstand bleibt nur die Prüfung beim Weiterleiten. */
  async function relayWith(checkMs: number): Promise<LocalRelay> {
    return startLocalRelay({ TEST_HOOKS: '1', TEST_SILENT_MS: String(SILENT_MS), TEST_CHECK_MS: String(checkMs) });
  }

  /** Lässt einen Rechner regelmässig Lebenszeichen schicken. */
  function keepAlive(client: RelayClient): () => void {
    client.ws.send('ping');
    const timer = setInterval(() => client.ws.readyState === 1 && client.ws.send('ping'), 300);
    return () => clearInterval(timer);
  }

  it('trennt beim Weiterleiten einen Rechner, der nie ein Lebenszeichen schickte; ein frisch verbundener bleibt', async () => {
    const relay = await relayWith(10 * 60 * 1000);
    const resting = rest(() => relay, hibernate);
    let b: RelayClient | null = null;
    try {
      const a = await relay.connect();
      const stop = keepAlive(a);
      b = await relay.connect();
      const silent = b;
      await resting.before();
      await sleep(SILENT_MS + 300);
      const c = await relay.connect();
      a.sendTo(silent.id, 'zu spät');
      expect((await a.next(isType('left', silent.id))).json).toEqual({ type: 'left', id: silent.id, reason: 'silent' });
      await a.next(isType('absent', silent.id));
      await vi.waitFor(() => expect(silent.closing()).toBe(true));
      // c verband sich eben erst: Es gilt nicht als verschwunden und bekommt sein Paket.
      a.sendTo(c.id, 'frisch');
      expect((await c.next(isPacket)).bin!.subarray(32).toString()).toBe('frisch');
      expect(c.closing()).toBe(false);
      await resting.after();
      stop();
      a.close();
      c.close();
    } finally {
      await relay.dispose();
    }
    expect(await b?.waitClose()).toEqual({ code: CLOSE_CODES.silent, reason: 'verstummt', wasClean: true });
  });

  it('nennt beim Verbinden keinen längst verstummten Rechner als anwesend, auch ohne laufenden Alarm', async () => {
    const relay = await relayWith(10 * 60 * 1000);
    const resting = rest(() => relay, hibernate);
    let a: RelayClient | null = null;
    try {
      // a ist allein (kein Alarm) und schickt nie ein Lebenszeichen.
      a = await relay.connect();
      const silent = a;
      await resting.before();
      await sleep(SILENT_MS + 300);
      const b = await relay.connect();
      expect(b.hello?.present).toEqual([]);
      await vi.waitFor(() => expect(silent.closing()).toBe(true));
      await resting.after();
      b.close();
    } finally {
      await relay.dispose();
    }
    expect(await a?.waitClose()).toEqual({ code: CLOSE_CODES.silent, reason: 'verstummt', wasClean: true });
  });

  it('findet einen verstummten Rechner auch über den Alarm, der nur bei mindestens zwei Verbundenen läuft', async () => {
    const relay = await relayWith(500);
    try {
      const a = await relay.connect();
      const stopA = keepAlive(a);
      expect((await relay.state()).alarm).toBeNull();
      const b = await relay.connect();
      const stopB = keepAlive(b);
      expect((await relay.state()).alarm).not.toBeNull();
      const constructions = (await relay.state()).constructions;
      if (hibernate) await relay.hibernate();
      // b verstummt; a schickt weiter Lebenszeichen und sonst nichts.
      stopB();
      const left = await a.next(isType('left', b.id), 10000);
      expect(left.json).toEqual({ type: 'left', id: b.id, reason: 'silent' });
      // Nur noch a ist da: Der Alarm hört auf.
      await sleep(1200);
      const state = await relay.state();
      expect(state.alarm).toBeNull();
      if (hibernate) expect(state.constructions).toBeGreaterThan(constructions);
      stopA();
      a.close();
    } finally {
      await relay.dispose();
    }
  });
});

// ---------- Räume zum Koppeln (Ticket 64) ----------

const CODE_HASH = createHash('sha256').update('THub Koppeln Code 1\nK7PM4XWD').digest('hex');
const WRONG_HASH = createHash('sha256').update('THub Koppeln Code 1\nAAAAAAAA').digest('hex');

const isRoom = (event: string) => (m: Received) => (m.json as { event?: string } | undefined)?.event === event;
const isJoin = (m: Received) => (m.json as { type?: string } | undefined)?.type === 'join';
const roomText = (request: object) => JSON.stringify({ type: 'room', ...request });

describe.each([
  ['frisch', false],
  ['nach dem Ruhen', true],
])('Räume im gebündelten Programm, %s', (_name, hibernate) => {
  let relay: LocalRelay;
  const clients: RelayClient[] = [];
  const connect = async () => {
    const client = await relay.connect();
    clients.push(client);
    return client;
  };
  const resting = rest(() => relay, hibernate);
  beforeAll(async () => {
    relay = await startLocalRelay();
  });
  afterAll(async () => {
    for (const c of clients) c.close();
    await relay?.dispose();
  });

  it('öffnen, beitreten, Nachrichten hin und her; der Raum steht im Speicher', async () => {
    const a = await connect();
    const b = await connect();
    await a.next(isType('joined', b.id));
    a.ws.send(roomText({ op: 'open', codeHash: CODE_HASH }));
    const opened = await a.next(isRoom('opened'));
    expect((opened.json as unknown as { expiresAt: number }).expiresAt - Date.now()).toBeGreaterThan(9 * 60 * 1000);
    await resting.before();
    const j = await relay.join(CODE_HASH);
    clients.push(j);
    expect((await j.next(isJoin)).json).toMatchObject({ type: 'join', ok: true });
    await a.next(isRoom('joined'), 15000);
    await resting.after();
    expect((await relay.state()).room).toMatchObject({ owner: a.id, codeHash: CODE_HASH, used: true, wrong: 0 });
    j.ws.send('{"t":"keys"}');
    expect((await a.next(isRoom('data'))).json).toEqual({ type: 'room', event: 'data', data: '{"t":"keys"}' });
    a.ws.send(roomText({ op: 'send', data: '{"t":"reveal"}' }));
    await j.next(isText('{"t":"reveal"}'));
    // Ein zweiter Teilnehmer mit demselben Code: abgelehnt.
    const second = await relay.join(CODE_HASH);
    expect((await second.next(isJoin)).json).toEqual({ type: 'join', ok: false, reason: 'used' });
    await vi.waitFor(() => expect(second.closing()).toBe(true));
    // Schliessen: Der Beigetretene endet mit dem Raum.
    a.ws.send(roomText({ op: 'close' }));
    await vi.waitFor(() => expect(j.closing()).toBe(true));
    expect((await relay.state()).room).toBeNull();
    a.close();
    b.close();
  });

  it('ohne Zugangsschlüssel ist nur das Beitreten möglich; eine solche Verbindung erreicht keinen Rechner ausserhalb des Raums', async () => {
    const a = await connect();
    const b = await connect();
    await a.next(isType('joined', b.id));
    a.ws.send(roomText({ op: 'open', codeHash: CODE_HASH }));
    await a.next(isRoom('opened'));
    // Ohne Hash kein Beitritt; die gewöhnliche Anfrage zählt nie als Versuch.
    const noHash = await rawUpgrade(relay.joinUrl, {});
    expect([noHash.status, relayReply(noHash.body).reason]).toEqual([401, 'access']);
    const plainJoin = await fetch(relay.joinUrl.replace(/^ws/, 'http'), { headers: { 'x-thub-room': WRONG_HASH } });
    expect(relayReply(await plainJoin.text()).reason).toBe('ready');
    expect((await relay.state()).room?.wrong).toBe(0);
    await resting.before();
    const j = await relay.join(CODE_HASH);
    clients.push(j);
    await j.next(isJoin);
    // Für die anderen gibt es ihn nicht.
    expect(await b.maybe(isType('joined'), 300)).toBeNull();
    // Er sieht keine Anwesenheit, auch nicht, wenn jemand kommt oder geht.
    const c = await connect();
    c.close();
    await b.next(isType('left', c.id));
    expect(await j.maybe((m) => ['hello', 'joined', 'left'].includes(String(m.json?.type)), 300)).toBeNull();
    // Einen Raum öffnen kann er nicht: Das geht als Nachricht an den Rechner des Raums.
    j.ws.send(roomText({ op: 'open', codeHash: WRONG_HASH }));
    await a.next(isRoom('data'));
    expect((await relay.state()).room?.owner).toBe(a.id);
    // Ein Paket an einen Rechner beendet seine Verbindung; nichts kommt an.
    j.ws.send(Buffer.concat([Buffer.from(b.id, 'hex'), Buffer.from('an b')]));
    await vi.waitFor(() => expect(j.closing()).toBe(true));
    await a.next(isRoom('left'));
    expect(await b.maybe(isPacket, 300)).toBeNull();
    await resting.after();
    a.close();
    b.close();
  });

  it('gewöhnliche Anfragen an /join beantwortet der Worker selbst, ohne das Durable Object zu wecken', async () => {
    const before = await relay.state();
    await relay.hibernate();
    for (let i = 0; i < 3; i++) {
      const answer = await fetch(relay.joinUrl.replace(/^ws/, 'http'), { headers: { 'x-thub-room': WRONG_HASH } });
      expect([answer.status, relayReply(await answer.text()).reason]).toEqual([200, 'ready']);
    }
    // Nur die Abfrage des Zustands weckte es.
    expect((await relay.state()).constructions).toBe(before.constructions + 1);
  });

  it('verbindet sich der Rechner des Raums neu, endet sein Raum samt Beigetretenem', async () => {
    const owner = newIdentity();
    const a = await relay.connect(owner);
    clients.push(a);
    a.ws.send(roomText({ op: 'open', codeHash: CODE_HASH }));
    await a.next(isRoom('opened'));
    const j = await relay.join(CODE_HASH);
    clients.push(j);
    await a.next(isRoom('joined'), 15000);
    await resting.before();
    const a2 = await relay.connect(owner);
    clients.push(a2);
    await vi.waitFor(() => expect(j.closing()).toBe(true));
    expect((await relay.state()).room).toBeNull();
    await resting.after();
    a2.close();
  });

  it('falsche Codes zählen gegen den Raum; nach zwanzig ist er zu, auch für den richtigen', async () => {
    const a = await connect();
    a.ws.send(roomText({ op: 'open', codeHash: CODE_HASH }));
    await a.next(isRoom('opened'));
    for (let i = 1; i <= ROOM_MAX_WRONG; i++) {
      if (i === 10) await resting.before();
      const j = await relay.join(WRONG_HASH);
      expect((await j.next(isJoin)).json).toEqual({ type: 'join', ok: false, reason: 'wrongCode' });
      j.close();
      if (i === 10) await resting.after();
    }
    expect((await a.next(isRoom('closed'))).json).toEqual({ type: 'room', event: 'closed', reason: 'wrongCodes' });
    const late = await relay.join(CODE_HASH);
    expect((await late.next(isJoin)).json).toEqual({ type: 'join', ok: false, reason: 'noRoom' });
    a.close();
  });

  it('läuft über den Alarm ab, ohne das Ruhen zu verhindern; danach gilt der Code nicht mehr', async () => {
    const own = await startLocalRelay({ TEST_HOOKS: '1', TEST_ROOM_MS: '1500' });
    try {
      const a = await own.connect();
      a.ws.send(roomText({ op: 'open', codeHash: CODE_HASH }));
      await a.next(isRoom('opened'));
      const j = await own.join(CODE_HASH);
      await j.next(isJoin);
      await a.next(isRoom('joined'));
      const state = await own.state();
      expect(state.alarm).toBe(state.room?.expiresAt);
      const constructions = state.constructions;
      if (hibernate) await own.hibernate();
      expect((await a.next(isRoom('closed'), 10000)).json).toEqual({ type: 'room', event: 'closed', reason: 'expired' });
      await vi.waitFor(() => expect(j.closing()).toBe(true));
      const after = await own.state();
      expect(after.room).toBeNull();
      expect(after.alarm).toBeNull();
      if (hibernate) expect(after.constructions).toBeGreaterThan(constructions);
      const late = await own.join(CODE_HASH);
      expect((await late.next(isJoin)).json).toEqual({ type: 'join', ok: false, reason: 'noRoom' });
      a.close();
    } finally {
      await own.dispose();
    }
  });
});
