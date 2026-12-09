import { describe, expect, it } from 'vitest';
import { identityId } from '../../src/main/remote/identity';
import { generateX25519, HandshakeKK, type X25519KeyPair } from '../../src/main/remote/noise';
import {
  checkNumber,
  commitment,
  newPairingNonce,
  pairingPrologue,
  transcript,
  type PairingKeys,
} from '../../src/main/remote/pairingCrypto';
import { ROOM_LIFETIME_MS, ROOM_MAX_WRONG } from '../../src/relay/protocol';
import { TestNetwork, type TestMachine } from '../support/remoteNetwork';
import * as crypto from 'node:crypto';

// Koppeln mit zwei (und drei) Rechnern (Ticket 64): Workspace-Kerne mit der echten Fernsteuerung und den echten Regeln
// des Vermittlers im Arbeitsspeicher (test/support/remoteNetwork.ts). Geprüft wird, was die Rechner zeigen und speichern;
// dazu ein Vermittler, der sich einmischt.

async function setup() {
  const net = new TestNetwork();
  const home = await net.machine('Zuhause', { relay: true });
  const notebook = await net.machine('Notebook');
  home.command({ type: 'setSharing', on: true });
  await net.settle();
  return { net, home, notebook };
}

/** Öffnet am Gastgeber einen Raum und liefert den Code. */
async function openRoom(net: TestNetwork, host: TestMachine): Promise<string> {
  host.command({ type: 'startPairing' });
  await net.settle();
  const pairing = host.pairing;
  if (pairing?.stage !== 'code') throw new Error(`Kein Code: ${JSON.stringify(pairing)}`);
  return pairing.code;
}

async function join(net: TestNetwork, guest: TestMachine, code: string) {
  guest.command({ type: 'joinPairing', address: net.address, code });
  await net.settle();
  return guest.pairing;
}

describe('Koppeln: der gewöhnliche Weg', () => {
  it('Code XXXX-XXXX, dieselbe Prüfzahl auf beiden Seiten, „Erlauben“: beide speichern, verbunden', async () => {
    const { net, home, notebook } = await setup();
    const code = await openRoom(net, home);
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    expect(home.pairing).toMatchObject({ role: 'host', stage: 'code', address: net.address });
    const expiresAt = home.pairing?.stage === 'code' ? home.pairing.expiresAt : 0;
    expect(expiresAt - net.clock.now()).toBe(ROOM_LIFETIME_MS);
    // Kleinschreibung, Leerzeichen und Bindestrich zählen nicht.
    await join(net, notebook, ` ${code.toLowerCase().replace('-', ' ')} `);
    const atHost = home.pairing;
    const atGuest = notebook.pairing;
    expect(atHost).toMatchObject({ role: 'host', stage: 'confirm', guestName: 'Notebook' });
    expect(atGuest).toMatchObject({ role: 'guest', stage: 'compare' });
    expect(atHost?.stage === 'confirm' && atHost.number).toMatch(/^\d{6}$/);
    expect(atHost?.stage === 'confirm' && atGuest?.stage === 'compare' && atHost.number === atGuest.number).toBe(true);

    home.command({ type: 'answerPairing', allow: true });
    await net.settle();
    expect(home.pairing).toEqual({ role: 'host', stage: 'done', guestName: 'Notebook' });
    expect(notebook.pairing).toEqual({ role: 'guest', stage: 'done', hostName: 'Zuhause' });
    expect(home.guest(notebook)).toMatchObject({ name: 'Notebook', connected: true });
    expect(notebook.host(home)).toMatchObject({ name: 'Zuhause', state: { kind: 'reachable' } });
    // Der zweite Rechner ist damit auch mit dem Vermittler eingerichtet.
    expect(notebook.view()).toMatchObject({ address: net.address, status: { kind: 'connected' } });
    expect(notebook.storage.file?.relay?.address).toBe(net.address);
    expect(JSON.stringify(notebook.storage.file)).not.toContain(net.accessKey);
    // Der Raum ist zu.
    expect(net.relay.room).toBeNull();
    home.command({ type: 'cancelPairing' });
    notebook.command({ type: 'cancelPairing' });
    await net.settle();
    expect([home.pairing, notebook.pairing]).toEqual([null, null]);
  });

  it('„Ablehnen“: nichts gekoppelt, nichts gespeichert, der Gast erfährt es', async () => {
    const { net, home, notebook } = await setup();
    await join(net, notebook, await openRoom(net, home));
    const homeSaves = home.storage.saves;
    home.command({ type: 'answerPairing', allow: false });
    await net.settle();
    expect(home.pairing).toBeNull();
    expect(notebook.pairing).toEqual({ role: 'guest', stage: 'failed', reason: 'rejected' });
    expect(home.machines.guests).toEqual([]);
    expect(notebook.machines.hosts).toEqual([]);
    expect(home.storage.saves).toBe(homeSaves);
    expect(notebook.storage.file?.relay).toBeUndefined();
    expect(net.relay.room).toBeNull();
  });

  it('„Abbrechen“ am Gastgeber, beim Code und bei der Prüfzahl: der Gast erfährt es, nichts gespeichert', async () => {
    const { net, home, notebook } = await setup();
    await openRoom(net, home);
    home.command({ type: 'cancelPairing' });
    await net.settle();
    expect(home.pairing).toBeNull();
    expect(net.relay.room).toBeNull();

    await join(net, notebook, await openRoom(net, home));
    home.command({ type: 'cancelPairing' });
    await net.settle();
    expect(notebook.pairing).toEqual({ role: 'guest', stage: 'failed', reason: 'cancelled' });
    expect(home.machines.guests).toEqual([]);
    expect(notebook.machines.hosts).toEqual([]);
  });

  it('„Abbrechen“ am Gast: der Gastgeber erfährt es, nichts gespeichert', async () => {
    const { net, home, notebook } = await setup();
    await join(net, notebook, await openRoom(net, home));
    notebook.command({ type: 'cancelPairing' });
    await net.settle();
    expect(notebook.pairing).toBeNull();
    expect(home.pairing).toEqual({ role: 'host', stage: 'failed', reason: 'cancelled' });
    expect(home.machines.guests).toEqual([]);
    expect(notebook.machines.hosts).toEqual([]);
    expect(net.relay.room).toBeNull();
  });

  it('„Rechner koppeln“ geht nur mit eingeschalteter Freigabe', async () => {
    const net = new TestNetwork();
    const home = await net.machine('Zuhause', { relay: true });
    home.command({ type: 'startPairing' });
    await net.settle();
    expect(home.pairing).toEqual({ role: 'host', stage: 'failed', reason: 'notShared' });
    expect(net.relay.room).toBeNull();
  });
});

describe('Koppeln: Code und Raum', () => {
  it('ein falscher Code: abgelehnt, der Raum bleibt offen; danach geht der richtige', async () => {
    const { net, home, notebook } = await setup();
    const code = await openRoom(net, home);
    const wrong = code.startsWith('A') ? 'BBBB-BBBB' : 'AAAA-AAAA';
    expect(await join(net, notebook, wrong)).toEqual({ role: 'guest', stage: 'failed', reason: 'wrongCode' });
    expect(home.pairing?.stage).toBe('code');
    notebook.command({ type: 'cancelPairing' });
    expect((await join(net, notebook, code))?.stage).toBe('compare');
  });

  it('ein Code mit falschen Zeichen oder eine unbrauchbare Adresse erreicht den Vermittler gar nicht', async () => {
    const { net, notebook } = await setup();
    expect(await join(net, notebook, 'K7PM-4XW0')).toEqual({ role: 'guest', stage: 'failed', reason: 'invalidCode' });
    notebook.command({ type: 'cancelPairing' });
    notebook.command({ type: 'joinPairing', address: 'ftp://irgendwo', code: 'K7PM-4XWD' });
    await net.settle();
    expect(notebook.pairing).toEqual({ role: 'guest', stage: 'failed', reason: 'invalidAddress' });
    expect(notebook.strand.attempts).toBe(0);
  });

  it(`nach ${ROOM_MAX_WRONG} falschen Codes ist der Raum zu, auch für den richtigen`, async () => {
    const { net, home, notebook } = await setup();
    const code = await openRoom(net, home);
    const wrong = code.startsWith('A') ? 'BBBB-BBBB' : 'AAAA-AAAA';
    for (let i = 0; i < ROOM_MAX_WRONG; i++) {
      notebook.command({ type: 'cancelPairing' });
      expect(await join(net, notebook, wrong)).toEqual({ role: 'guest', stage: 'failed', reason: 'wrongCode' });
      if (i < ROOM_MAX_WRONG - 1) expect(home.pairing?.stage).toBe('code');
    }
    expect(home.pairing).toEqual({ role: 'host', stage: 'failed', reason: 'wrongCodes' });
    notebook.command({ type: 'cancelPairing' });
    expect(await join(net, notebook, code)).toEqual({ role: 'guest', stage: 'failed', reason: 'noRoom' });
  });

  it('abgelaufen: nach zehn Minuten ist der Raum zu, für den Gastgeber und für den Code', async () => {
    const { net, home, notebook } = await setup();
    const code = await openRoom(net, home);
    await net.advance(ROOM_LIFETIME_MS - 1000);
    expect(home.pairing?.stage).toBe('code');
    await net.advance(1000);
    expect(home.pairing).toEqual({ role: 'host', stage: 'failed', reason: 'expired' });
    expect(await join(net, notebook, code)).toEqual({ role: 'guest', stage: 'failed', reason: 'noRoom' });
  });

  it('ein Beigetretener erlebt den Ablauf als „abgelaufen“', async () => {
    const { net, home, notebook } = await setup();
    await join(net, notebook, await openRoom(net, home));
    await net.advance(ROOM_LIFETIME_MS);
    expect(notebook.pairing).toEqual({ role: 'guest', stage: 'failed', reason: 'expired' });
    expect(home.pairing).toEqual({ role: 'host', stage: 'failed', reason: 'expired' });
  });

  it('ein zweiter Teilnehmer und ein zweites Mal derselbe Code: abgelehnt', async () => {
    const { net, home, notebook } = await setup();
    const office = await net.machine('Büro');
    const code = await openRoom(net, home);
    await join(net, notebook, code);
    expect(await join(net, office, code)).toEqual({ role: 'guest', stage: 'failed', reason: 'used' });
    // Der erste merkt davon nichts.
    expect(home.pairing?.stage).toBe('confirm');
    expect(notebook.pairing?.stage).toBe('compare');
    // Bricht der erste ab, gilt der Code trotzdem nicht noch einmal.
    notebook.command({ type: 'cancelPairing' });
    await net.settle();
    office.command({ type: 'cancelPairing' });
    expect((await join(net, office, code))?.stage).toBe('failed');
    expect(office.machines.hosts).toEqual([]);
  });

  it('ein neuer Raum ersetzt den alten', async () => {
    const { net, home, notebook } = await setup();
    const office = await net.machine('Büro', { relay: true });
    office.command({ type: 'setSharing', on: true });
    await net.settle();
    const oldCode = await openRoom(net, home);
    const newCode = await openRoom(net, office);
    expect(home.pairing).toEqual({ role: 'host', stage: 'failed', reason: 'replaced' });
    expect((await join(net, notebook, oldCode))?.stage).toBe('failed');
    notebook.command({ type: 'cancelPairing' });
    expect((await join(net, notebook, newCode))?.stage).toBe('compare');
    expect(office.pairing).toMatchObject({ stage: 'confirm', guestName: 'Notebook' });
  });
});

describe('Koppeln: Schutz gegen den Vermittler', () => {
  it('dieselben Rechner ergeben bei jedem Versuch eine andere Prüfzahl; derselbe Rechner ersetzt seinen Eintrag', async () => {
    const { net, home, notebook } = await setup();
    const numbers = new Set<string>();
    for (let i = 0; i < 4; i++) {
      const { host, guest } = await net.pair(home, notebook);
      expect(host).toBe(guest);
      numbers.add(host);
    }
    expect(numbers.size).toBe(4);
    expect(home.machines.guests).toHaveLength(1);
    expect(notebook.machines.hosts).toHaveLength(1);
    expect(notebook.host(home)?.state.kind).toBe('reachable');
  });

  it('vor „Erlauben“ verlässt weder Name noch Zugangsschlüssel den Gastgeber, und nichts ist gespeichert', async () => {
    const { net, home, notebook } = await setup();
    home.command({ type: 'setMachineName', name: 'Geheimer Zuhause-Name' });
    await net.settle();
    const homeSaves = home.storage.saves;
    const notebookSaves = notebook.storage.saves;
    const hostFile = JSON.stringify(home.storage.file);
    await join(net, notebook, await openRoom(net, home));
    expect(home.pairing?.stage).toBe('confirm');
    const sent = net.relay.roomTexts.map((t) => t.text).join('\n');
    for (const secret of ['Geheimer Zuhause-Name', net.accessKey]) {
      for (const form of [secret, Buffer.from(secret).toString('base64'), Buffer.from(secret).toString('hex')]) {
        expect(sent).not.toContain(form);
      }
    }
    expect(JSON.stringify(notebook.pairing)).not.toContain('Geheimer');
    // Gespeichert ist nichts von der Kopplung; beide haben beim ersten Gebrauch höchstens ihre Schlüssel angelegt.
    const { sessionKey: _hostKey, ...hostNow } = home.storage.file!;
    const { sessionKey: _before, ...hostBefore } = JSON.parse(hostFile) as typeof hostNow & { sessionKey?: unknown };
    expect(hostNow).toEqual(hostBefore);
    expect(home.storage.saves - homeSaves).toBeLessThanOrEqual(1);
    expect(notebook.storage.file?.hosts).toBeUndefined();
    expect(notebook.storage.file?.relay).toBeUndefined();
    expect(notebook.storage.saves - notebookSaves).toBeLessThanOrEqual(2);
    // Auch nach „Erlauben“ steht keines von beiden im Klartext auf dem Weg.
    home.command({ type: 'answerPairing', allow: true });
    await net.settle();
    expect(net.relay.roomTexts.map((t) => t.text).join('\n')).not.toContain(net.accessKey);
    expect(notebook.host(home)?.name).toBe('Geheimer Zuhause-Name');
  });

  it('eine Aufdeckung, die nicht zur Festlegung passt, bricht ab', async () => {
    const { net, home, notebook } = await setup();
    net.relay.tamperRoom = (from, text) => {
      const request = JSON.parse(text) as { op?: string; data?: string };
      if (from !== 'owner' || request.op !== 'send' || !request.data) return text;
      const message = JSON.parse(request.data) as { t: string; n?: string };
      if (message.t !== 'reveal') return text;
      message.n = Buffer.from(newPairingNonce()).toString('base64');
      return JSON.stringify({ ...request, data: JSON.stringify(message) });
    };
    await join(net, notebook, await openRoom(net, home));
    expect(notebook.pairing).toEqual({ role: 'guest', stage: 'failed', reason: 'mismatch' });
    expect(home.pairing).toEqual({ role: 'host', stage: 'failed', reason: 'cancelled' });
    expect(home.machines.guests).toEqual([]);
    expect(notebook.machines.hosts).toEqual([]);
  });

  it('ein Vermittler, der beiden Seiten eigene Schlüssel unterschiebt, ergibt verschiedene Prüfzahlen', async () => {
    const { net, home, notebook } = await setup();
    const mitm = new ManInTheMiddle();
    net.relay.tamperRoom = (from, text) => mitm.tamper(from, text);
    await join(net, notebook, await openRoom(net, home));
    // Beide Seiten zeigen eine Zahl, ohne etwas zu bemerken: Nur der Vergleich deckt es auf.
    const atHost = home.pairing;
    const atGuest = notebook.pairing;
    expect(atHost?.stage).toBe('confirm');
    expect(atGuest?.stage).toBe('compare');
    expect(mitm.completed).toBe(true);
    expect(atHost?.stage === 'confirm' && atGuest?.stage === 'compare' && atHost.number !== atGuest.number).toBe(true);
    // Der Nutzer lehnt ab: nichts gekoppelt.
    home.command({ type: 'answerPairing', allow: false });
    await net.settle();
    expect(home.machines.guests).toEqual([]);
    expect(notebook.machines.hosts).toEqual([]);
  });
});

describe('Koppeln: Richtungen, Adresse und Neustart', () => {
  it('nur die bestätigte Richtung gilt; die Gegenrichtung nach eigenem Koppeln', async () => {
    const { net, home, notebook } = await setup();
    await net.pair(home, notebook);
    expect(home.machines.hosts).toEqual([]);
    expect(notebook.machines.guests).toEqual([]);
    // Zuhause kann das Notebook nicht steuern: Das Notebook kennt es nicht als Gast.
    expect(home.host(notebook)).toBeUndefined();

    notebook.command({ type: 'setSharing', on: true });
    await net.settle();
    await net.pair(notebook, home);
    expect(home.host(notebook)?.state.kind).toBe('reachable');
    expect(notebook.guest(home)?.connected).toBe(true);
    expect(notebook.host(home)?.state.kind).toBe('reachable');
    expect(home.guest(notebook)?.connected).toBe(true);
  });

  it('eine andere Adresse als die eingerichtete braucht die Bestätigung; der Wechsel trennt alle bisherigen Kopplungen', async () => {
    const { net, home, notebook } = await setup();
    const office = await net.machine('Büro', { relay: true });
    office.command({ type: 'setSharing', on: true });
    await net.settle();
    await net.pair(office, notebook);
    expect(notebook.host(office)?.state.kind).toBe('reachable');
    // Ein zweiter Vermittler unter einer anderen Adresse (hier nur der Name; im Arbeitsspeicher gibt es einen).
    const otherAddress = 'http://127.0.0.1:9999';
    notebook.command({ type: 'joinPairing', address: otherAddress, code: 'K7PM-4XWD' });
    await net.settle();
    expect(notebook.pairing).toEqual({ role: 'guest', stage: 'failed', reason: 'needsSwitch' });
    expect(notebook.host(office)?.state.kind).toBe('reachable');
    // Dieselbe Adresse braucht keine Bestätigung.
    notebook.command({ type: 'cancelPairing' });
    expect((await join(net, notebook, await openRoom(net, home)))?.stage).toBe('compare');
    home.command({ type: 'answerPairing', allow: true });
    await net.settle();
    expect(notebook.machines.hosts.map((h) => h.name).sort()).toEqual(['Büro', 'Zuhause']);
  });

  it('Neustart beider Seiten: danach von selbst wieder verbunden', async () => {
    const { net, home, notebook } = await setup();
    await net.pair(home, notebook);
    await home.restart();
    await notebook.restart();
    await net.settle();
    expect(home.view().status.kind).toBe('connected');
    expect(notebook.view().status.kind).toBe('connected');
    expect(notebook.host(home)?.state.kind).toBe('reachable');
    expect(home.guest(notebook)?.connected).toBe(true);
    expect(home.machines.sharing).toBe(true);
  });

  it('drei Rechner: einer steuerbar von zweien', async () => {
    const { net, home, notebook } = await setup();
    const office = await net.machine('Büro');
    await net.pair(home, notebook);
    await net.pair(home, office);
    expect(home.machines.guests.map((g) => [g.name, g.connected])).toEqual([
      ['Notebook', true],
      ['Büro', true],
    ]);
    expect(notebook.host(home)?.state.kind).toBe('reachable');
    expect(office.host(home)?.state.kind).toBe('reachable');
  });
});

/**
 * Ein Vermittler, der sich beim Koppeln dazwischensetzt: Gegenüber dem Gastgeber spielt er einen Gast, gegenüber dem
 * Gast einen Gastgeber, jeweils mit eigenen Schlüsseln, eigener Festlegung und eigenem Handshake. Er hält sich an alle
 * Regeln; nur kann er seine Schlüssel nicht so wählen, dass beide Prüfzahlen gleich werden.
 */
class ManInTheMiddle {
  private readonly fakeHost = { ed: crypto.randomBytes(32), x: generateX25519(), nonce: newPairingNonce() };
  private readonly fakeGuest = { ed: crypto.randomBytes(32), x: generateX25519(), nonce: newPairingNonce() };
  private room = '';
  private hostCommit: Buffer | null = null;
  private guestKeys: { keys: PairingKeys; nonce: Uint8Array } | null = null;
  private towardsGuest: HandshakeKK | null = null;
  private towardsHost: HandshakeKK | null = null;
  completed = false;

  tamper(from: 'owner' | 'joiner', text: string): string | null {
    if (from === 'owner') {
      const request = JSON.parse(text) as { op: string; codeHash?: string; data?: string };
      if (request.op === 'open') this.room = request.codeHash ?? '';
      if (request.op !== 'send' || !request.data) return text;
      const out = this.fromHost(JSON.parse(request.data) as Record<string, string>);
      return out === null ? null : JSON.stringify({ ...request, data: JSON.stringify(out) });
    }
    const out = this.fromGuest(JSON.parse(text) as Record<string, string>);
    return out === null ? null : JSON.stringify(out);
  }

  private keysOf(side: { ed: Buffer; x: X25519KeyPair }): PairingKeys {
    return { ed: side.ed, x: side.x.publicKey };
  }

  /** Was der Gastgeber schickt; geht verändert an den Gast. */
  private fromHost(message: Record<string, string>): Record<string, string> | null {
    switch (message.t) {
      case 'commit':
        this.hostCommit = Buffer.from(message.c, 'base64');
        return { t: 'commit', c: commitment(this.room, this.keysOf(this.fakeHost), this.fakeHost.nonce).toString('base64') };
      case 'reveal': {
        const hostKeys = { ed: Buffer.from(message.ed, 'base64'), x: Buffer.from(message.x, 'base64') };
        const toHost = transcript(
          this.room,
          this.hostCommit!,
          { keys: hostKeys, nonce: Buffer.from(message.n, 'base64') },
          { keys: this.keysOf(this.fakeGuest), nonce: this.fakeGuest.nonce },
        );
        const toGuest = transcript(
          this.room,
          commitment(this.room, this.keysOf(this.fakeHost), this.fakeHost.nonce),
          { keys: this.keysOf(this.fakeHost), nonce: this.fakeHost.nonce },
          this.guestKeys!,
        );
        this.towardsHost = new HandshakeKK({ initiator: true, prologue: pairingPrologue(toHost), s: this.fakeGuest.x, rs: hostKeys.x });
        this.towardsGuest = new HandshakeKK({
          initiator: false,
          prologue: pairingPrologue(toGuest),
          s: this.fakeHost.x,
          rs: this.guestKeys!.keys.x,
        });
        // Beide Zahlen kennt er; gleich machen kann er sie nicht mehr.
        expect(checkNumber(toHost)).not.toBe(checkNumber(toGuest));
        return {
          t: 'reveal',
          ed: this.fakeHost.ed.toString('base64'),
          x: Buffer.from(this.fakeHost.x.publicKey).toString('base64'),
          n: Buffer.from(this.fakeHost.nonce).toString('base64'),
        };
      }
      case 'noise': {
        // Danach (etwa „Ablehnen“) verwirft er alles.
        if (this.completed) return null;
        // Antwort des Gastgebers auf den Handshake: lesen, dem Gast stattdessen die eigene schicken.
        this.towardsHost!.readMessage(Buffer.from(message.m, 'base64'));
        this.completed = true;
        return { t: 'noise', m: this.pendingReply!.toString('base64') };
      }
      default:
        return message;
    }
  }

  /** Was der Gast schickt; geht verändert an den Gastgeber. */
  private fromGuest(message: Record<string, string>): Record<string, string> | null {
    switch (message.t) {
      case 'keys':
        this.guestKeys = {
          keys: { ed: Buffer.from(message.ed, 'base64'), x: Buffer.from(message.x, 'base64') },
          nonce: Buffer.from(message.n, 'base64'),
        };
        expect(identityId(this.guestKeys.keys.ed)).toMatch(/^[0-9a-f]{64}$/);
        return {
          t: 'keys',
          ed: this.fakeGuest.ed.toString('base64'),
          x: Buffer.from(this.fakeGuest.x.publicKey).toString('base64'),
          n: Buffer.from(this.fakeGuest.nonce).toString('base64'),
        };
      case 'noise': {
        // Handshake des Gasts: als falscher Gastgeber beantworten und als falscher Gast beim Gastgeber beginnen.
        const hello = this.towardsGuest!.readMessage(Buffer.from(message.m, 'base64'));
        this.pendingReply = this.towardsGuest!.writeMessage(Buffer.from('{}'));
        return { t: 'noise', m: this.towardsHost!.writeMessage(hello).toString('base64') };
      }
      default:
        return message;
    }
  }

  /** Die eigene Antwort an den Gast; sie geht an Stelle der Antwort des Gastgebers. */
  private pendingReply: Buffer | null = null;
}
