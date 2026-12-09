import { describe, expect, it } from 'vitest';
import { CLOSE_CODES, ROOM_LIFETIME_MS, ROOM_MAX_MESSAGE_BYTES, ROOM_MAX_WRONG } from '../../src/relay/protocol';
import { RoomRules, type JoinerInfo, type Room, type RoomHost } from '../../src/relay/rooms';
import { RelayRules } from '../../src/relay/rules';
import { FakeRelayHost, FakeSocket } from './relaySupport';

// Räume zum Koppeln als reine Regeln (Ticket 64): öffnen, beitreten, falsche Codes, Ablauf, ein Teilnehmer, ein Raum, und
// was ein Beitretender erreicht. Dasselbe gegen das gebündelte Programm in `miniflare` steht in test/relay/relay.test.ts.

const NOW = Date.UTC(2026, 11, 9, 10, 0, 0);
const OWNER = 'a'.repeat(64);
const OTHER = 'b'.repeat(64);
const HASH = '1'.repeat(64);
const WRONG = '2'.repeat(64);

class JoinerSocket extends FakeSocket {
  joiner: JoinerInfo | null = null;
}

function setup() {
  const machines = new FakeRelayHost();
  const rules = new RelayRules(machines);
  const joiners: JoinerSocket[] = [];
  let room: Room | null = null;
  const saves: (Room | null)[] = [];
  const host: RoomHost<FakeSocket> = {
    joiners: () => joiners,
    joinerInfo: (s) => ((s as JoinerSocket).joiner ? { ...(s as JoinerSocket).joiner! } : null),
    setJoinerInfo: (s, info) => {
      (s as JoinerSocket).joiner = { ...info };
    },
    owners: (id) => rules.liveSockets(id),
    // Wie im Durable Object: An eine geschlossene Verbindung geht nichts mehr.
    send: (s, data) => (s.closed ? false : machines.send(s, data)),
    close: (s, code, reason) => machines.close(s, code, reason),
  };
  const rooms = new RoomRules(host, {
    load: () => (room ? { ...room } : null),
    save: (r) => {
      saves.push(r);
      room = r ? { ...r } : null;
    },
  });
  const owner = machines.add(OWNER);
  rules.accept(owner, OWNER, NOW);
  owner.sent.length = 0;
  const join = (hash: string, now = NOW) => {
    const socket = new JoinerSocket(['join']);
    joiners.push(socket);
    rooms.join(socket, hash, now);
    return socket;
  };
  const open = (id = OWNER, now = NOW) => rooms.ownerMessage(id, JSON.stringify({ type: 'room', op: 'open', codeHash: HASH }), now);
  return { machines, rules, rooms, owner, join, open, saves, room: () => room };
}

const texts = (s: FakeSocket) => s.sent.filter((d): d is string => typeof d === 'string').map((d) => JSON.parse(d));

describe('Räume', () => {
  it('öffnen: der Raum steht im Speicher, gilt zehn Minuten, und der Alarm soll an seinem Ende laufen', () => {
    const t = setup();
    expect(t.open()).toBe(true);
    expect(t.room()).toEqual({ owner: OWNER, codeHash: HASH, expiresAt: NOW + ROOM_LIFETIME_MS, wrong: 0, used: false });
    expect(texts(t.owner)).toEqual([{ type: 'room', event: 'opened', expiresAt: NOW + ROOM_LIFETIME_MS }]);
    expect(t.rooms.nextAlarm()).toBe(NOW + ROOM_LIFETIME_MS);
  });

  it('beitreten mit dem richtigen Code: beide Seiten erfahren es, Nachrichten gehen hin und her, ohne Speichern', () => {
    const t = setup();
    t.open();
    const joiner = t.join(HASH);
    expect(texts(joiner)).toEqual([{ type: 'join', ok: true, expiresAt: NOW + ROOM_LIFETIME_MS }]);
    expect(texts(t.owner).at(-1)).toEqual({ type: 'room', event: 'joined' });
    const saves = t.saves.length;
    t.rooms.joinerMessage(joiner, '{"t":"keys"}', NOW);
    expect(texts(t.owner).at(-1)).toEqual({ type: 'room', event: 'data', data: '{"t":"keys"}' });
    t.rooms.ownerMessage(OWNER, JSON.stringify({ type: 'room', op: 'send', data: '{"t":"reveal"}' }), NOW);
    expect(joiner.sent.at(-1)).toBe('{"t":"reveal"}');
    expect(t.saves.length).toBe(saves);
  });

  it('ein falscher Code zählt gegen den Raum; nach zwanzig ist er zu, auch für den richtigen', () => {
    const t = setup();
    t.open();
    for (let i = 1; i <= ROOM_MAX_WRONG; i++) {
      const joiner = t.join(WRONG);
      expect(texts(joiner)).toEqual([{ type: 'join', ok: false, reason: 'wrongCode' }]);
      expect(joiner.closed).toEqual({ code: CLOSE_CODES.roomEnded, reason: 'abgelehnt' });
      if (i < ROOM_MAX_WRONG) expect(t.room()?.wrong).toBe(i);
    }
    expect(t.room()).toBeNull();
    expect(texts(t.owner).at(-1)).toEqual({ type: 'room', event: 'closed', reason: 'wrongCodes' });
    expect(texts(t.join(HASH))).toEqual([{ type: 'join', ok: false, reason: 'noRoom' }]);
  });

  it('abgelaufen: der Alarm schliesst den Raum und den Beigetretenen; danach gilt der Code nicht mehr', () => {
    const t = setup();
    t.open();
    const joiner = t.join(HASH);
    t.rooms.alarm(NOW + ROOM_LIFETIME_MS);
    expect(t.room()).toBeNull();
    expect(joiner.closed).toEqual({ code: CLOSE_CODES.roomEnded, reason: 'abgelaufen' });
    expect(texts(t.owner).at(-1)).toEqual({ type: 'room', event: 'closed', reason: 'expired' });
    expect(t.rooms.nextAlarm()).toBeNull();
    // Auch ohne Alarm: Jeder Zugriff prüft den Ablauf.
    const u = setup();
    u.open();
    expect(texts(u.join(HASH, NOW + ROOM_LIFETIME_MS))).toEqual([{ type: 'join', ok: false, reason: 'noRoom' }]);
  });

  it('ein Teilnehmer, der Code gilt einmal: ein zweiter und ein späterer Versuch werden abgelehnt', () => {
    const t = setup();
    t.open();
    const first = t.join(HASH);
    expect(texts(t.join(HASH))).toEqual([{ type: 'join', ok: false, reason: 'used' }]);
    t.rooms.joinerGone(first, NOW);
    expect(texts(t.owner).at(-1)).toEqual({ type: 'room', event: 'left' });
    expect(texts(t.join(HASH))).toEqual([{ type: 'join', ok: false, reason: 'used' }]);
  });

  it('ein neuer Raum ersetzt den alten; der Rechner des alten erfährt es, sein Beigetretener endet', () => {
    const t = setup();
    const other = t.machines.add(OTHER);
    t.rules.accept(other, OTHER, NOW);
    t.open();
    const joiner = t.join(HASH);
    t.open(OTHER);
    expect(t.room()?.owner).toBe(OTHER);
    expect(texts(t.owner).at(-1)).toEqual({ type: 'room', event: 'closed', reason: 'replaced' });
    expect(joiner.closed?.code).toBe(CLOSE_CODES.roomEnded);
  });

  it('wer beitritt, erreicht nur den Raum: Binäres und zu Grosses beenden die Verbindung', () => {
    const t = setup();
    const other = t.machines.add(OTHER);
    t.rules.accept(other, OTHER, NOW);
    other.sent.length = 0;
    t.open();
    const joiner = t.join(HASH);
    const packet = new Uint8Array(40);
    packet.set(Buffer.from(OTHER, 'hex'));
    t.rooms.joinerMessage(joiner, packet, NOW);
    expect(joiner.closed).toEqual({ code: CLOSE_CODES.roomTooLarge, reason: 'zu gross' });
    expect(other.sent).toEqual([]);
    expect(texts(t.owner).at(-1)).toEqual({ type: 'room', event: 'left' });
    const u = setup();
    u.open();
    const big = u.join(HASH);
    u.rooms.joinerMessage(big, 'x'.repeat(ROOM_MAX_MESSAGE_BYTES + 1), NOW);
    expect(big.closed?.code).toBe(CLOSE_CODES.roomTooLarge);
    // Eine Verbindung zum Raum sieht keine Anwesenheit und gilt für die Regeln der Rechner nicht.
    expect(t.rules.liveCount()).toBe(2);
  });

  it('ein Beitritt zu einem abgelaufenen oder verwaisten Raum bekommt „kein Raum“, bevor die Verbindung endet', () => {
    const t = setup();
    t.open();
    const late = t.join(HASH, NOW + ROOM_LIFETIME_MS);
    expect(texts(late)).toEqual([{ type: 'join', ok: false, reason: 'noRoom' }]);
    expect(late.closed?.code).toBe(CLOSE_CODES.roomEnded);
    expect(texts(t.owner).at(-1)).toEqual({ type: 'room', event: 'closed', reason: 'expired' });
    // Verwaist: Der Rechner des Raums ist weg, ohne dass die Räume es erfuhren.
    const u = setup();
    u.open();
    u.rules.disconnected(u.owner, NOW);
    const orphan = u.join(HASH);
    expect(texts(orphan)).toEqual([{ type: 'join', ok: false, reason: 'noRoom' }]);
    expect(u.room()).toBeNull();
  });

  it('verbindet sich der Rechner des Raums neu, endet sein Raum samt Beigetretenem; der Raum eines anderen bleibt', () => {
    const t = setup();
    t.open();
    const joiner = t.join(HASH);
    t.rooms.ownerConnected(OTHER, NOW);
    expect(t.room()).not.toBeNull();
    t.rooms.ownerConnected(OWNER, NOW);
    expect(t.room()).toBeNull();
    expect(joiner.closed?.code).toBe(CLOSE_CODES.roomEnded);
    expect(texts(t.owner).filter((m) => m.event === 'closed')).toEqual([]);
  });

  it('geht der Rechner des Raums, endet der Raum ohne Meldung; ein Fremder kann ihn weder schliessen noch beschicken', () => {
    const t = setup();
    t.open();
    const joiner = t.join(HASH);
    t.rooms.ownerMessage(OTHER, JSON.stringify({ type: 'room', op: 'close' }), NOW);
    t.rooms.ownerMessage(OTHER, JSON.stringify({ type: 'room', op: 'send', data: 'fremd' }), NOW);
    expect(t.room()).not.toBeNull();
    expect(joiner.sent).not.toContain('fremd');
    t.rules.disconnected(t.owner, NOW);
    t.rooms.ownerGone(OWNER, NOW);
    expect(t.room()).toBeNull();
    expect(joiner.closed?.code).toBe(CLOSE_CODES.roomEnded);
  });
});
