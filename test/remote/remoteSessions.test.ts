import { describe, expect, it } from 'vitest';
import type { SessionRole } from '../../src/main/remote/session';
import { decodeJson, parsePacket } from '../../src/main/remote/session';
import { SILENT_AFTER_MS, SILENT_CHECK_MS } from '../../src/relay/protocol';
import { TestNetwork, type TestMachine } from '../support/remoteNetwork';

// Freigabe und Sitzungen mit zwei und drei Rechnern (Ticket 64): Workspace-Kerne mit der echten Fernsteuerung und den
// echten Regeln des Vermittlers im Arbeitsspeicher, Strecken, die sich trennen, verzögern, stauen und verstummen lassen.
// Geprüft wird, was die Rechner zeigen; die einzelnen Nachrichten nur, wo es um die Verschlüsselung selbst geht.

/** Alle Felder, die `fernsteuerung.json` haben darf (`RemoteFile`); ein Protokoll der Verbindungen gehört nicht dazu. */
const REMOTE_FILE_KEYS = ['version', 'relay', 'identity', 'name', 'sharing', 'keepAwake', 'sessionKey', 'guests', 'hosts', 'usage'];

/** Zuhause (freigegeben) und Notebook, gekoppelt: Das Notebook kann Zuhause steuern. */
async function paired() {
  const net = new TestNetwork();
  const home = await net.machine('Zuhause', { relay: true });
  const notebook = await net.machine('Notebook');
  home.command({ type: 'setSharing', on: true });
  await net.settle();
  await net.pair(home, notebook);
  expect(notebook.stateOf(home)).toBe('reachable');
  return { net, home, notebook };
}

/** Zeichnet die Ereignisse der Sitzungen eines Rechners auf. */
function record(machine: TestMachine) {
  const events: string[] = [];
  const messages: { peer: string; role: SessionRole; message: Uint8Array }[] = [];
  machine.control.machines().subscribeSessions({
    opened: (peer, role) => events.push(`offen ${role}`),
    closed: (peer, role) => events.push(`zu ${role}`),
    message: (peer, role, message) => messages.push({ peer, role, message }),
  });
  return { events, messages };
}

/** Die Pakete von `from` an `to` seit dem Index `since`, mit ihrer Art. */
function packetsBetween(net: TestNetwork, from: TestMachine, to: TestMachine, since = 0) {
  return net.relay.packets
    .slice(since)
    .filter((p) => p.from === from.id && p.to === to.id)
    .map((p) => ({ ...p, parsed: parsePacket(p.payload) }));
}

describe('Freigabe', () => {
  it('ist anfangs aus; ohne Freigabe, Kopplung und Koppeln keine Verbindung („bereit, noch kein Rechner gekoppelt“)', async () => {
    const net = new TestNetwork();
    const home = await net.machine('Zuhause', { relay: true });
    expect(home.machines.sharing).toBe(false);
    expect(home.view().status).toEqual({ kind: 'idle' });
    expect(home.strand.attempts).toBe(0);
    home.command({ type: 'setSharing', on: true });
    await net.settle();
    expect(home.view().status).toEqual({ kind: 'connected' });
    home.command({ type: 'setSharing', on: false });
    await net.settle();
    expect(home.view().status).toEqual({ kind: 'idle' });
    expect(net.relay.present()).toEqual([]);
  });

  it('weder ein Protokoll der Verbindungen noch Windows-Benachrichtigungen dazu (User Story 29, Ticket 72)', async () => {
    const { net, home, notebook } = await paired();
    // Ein Neustart legt neue Ports an, auch ein neues `FakeNotifications`; was vorher kam, wird deshalb vorher gesammelt.
    const notifications: string[] = [];
    const collect = () => {
      for (const machine of [home, notebook]) {
        notifications.push(...machine.workspace.notifications.shown.map((n) => `${machine.name}: ${n.title}`));
      }
    };
    // Verbinden, Trennen und Wiederverbinden auf jede Art: Freigabe aus und an, Strecke getrennt, beide neu gestartet.
    home.command({ type: 'setSharing', on: false });
    await net.settle();
    home.command({ type: 'setSharing', on: true });
    await net.settle();
    notebook.strand.cut();
    await net.advance(60 * 1000);
    collect();
    await notebook.restart();
    await home.restart();
    await net.advance(60 * 1000);
    expect(notebook.stateOf(home)).toBe('reachable');
    collect();
    expect(notifications).toEqual([]);

    for (const machine of [home, notebook]) {
      // Gemerkt wird je Rechner nur „zuletzt verbunden am …“, keine Liste der Verbindungen.
      const file = machine.storage.file!;
      for (const entry of [...(file.guests ?? []), ...(file.hosts ?? [])]) {
        expect(Object.keys(entry).sort(), machine.name).toEqual(['id', 'lastConnectedAt', 'name', 'pairedAt', 'publicKey']);
        expect(typeof entry.lastConnectedAt === 'number' || entry.lastConnectedAt === null).toBe(true);
      }
      expect(Object.keys(file).every((key) => REMOTE_FILE_KEYS.includes(key)), Object.keys(file).join(', ')).toBe(true);
    }
  });

  it('aus → beim Gast „nicht freigegeben“, auch wenn der Gastgeber selbst niemanden steuern kann', async () => {
    const { net, home, notebook } = await paired();
    expect(home.machines.hosts).toEqual([]);
    home.command({ type: 'setSharing', on: false });
    await net.settle();
    expect(notebook.stateOf(home)).toBe('notShared');
    expect(home.guest(notebook)?.connected).toBe(false);
    // Der Gastgeber bleibt verbunden, weil seine Liste nicht leer ist, und antwortet auch einem neuen Versuch so.
    expect(home.view().status.kind).toBe('connected');
    await notebook.restart();
    expect(notebook.stateOf(home)).toBe('notShared');
    await net.advance(5 * 60 * 1000);
    expect(notebook.stateOf(home)).toBe('notShared');
  });

  it('wieder ein → „erreichbar“, ohne dass sich jemand neu mit dem Vermittler verbindet', async () => {
    const { net, home, notebook } = await paired();
    home.command({ type: 'setSharing', on: false });
    await net.settle();
    const attempts = [home.strand.attempts, notebook.strand.attempts];
    home.command({ type: 'setSharing', on: true });
    await net.settle();
    expect(notebook.stateOf(home)).toBe('reachable');
    expect(home.guest(notebook)?.connected).toBe(true);
    expect([home.strand.attempts, notebook.strand.attempts]).toEqual(attempts);
  });

  it('Freigabe aus trennt alle Gäste sofort, ohne Mitwirkung der anderen Seite', async () => {
    const { net, home, notebook } = await paired();
    const office = await net.machine('Büro');
    await net.pair(home, office);
    // Die Strecken der Gäste stauen: Sie können nicht mitwirken.
    notebook.strand.jam();
    office.strand.jam();
    home.command({ type: 'setSharing', on: false });
    await net.settle();
    expect(home.machines.guests.map((g) => g.connected)).toEqual([false, false]);
    notebook.strand.release();
    office.strand.release();
    await net.settle();
    expect(notebook.stateOf(home)).toBe('notShared');
    expect(office.stateOf(home)).toBe('notShared');
  });
});

describe('Entfernen und „Vermittler vergessen“', () => {
  it('Entfernen am Gastgeber trennt sofort; beim Gast „nicht mehr gekoppelt“, nur Anzeige, nichts gelöscht', async () => {
    const { net, home, notebook } = await paired();
    notebook.strand.jam();
    home.command({ type: 'removeMachine', list: 'guests', id: notebook.id });
    await net.settle();
    expect(home.machines.guests).toEqual([]);
    notebook.strand.release();
    await net.settle();
    expect(notebook.stateOf(home)).toBe('notPaired');
    expect(notebook.machines.hosts).toHaveLength(1);
    // Nach einem Neustart fragt der Gast wieder und bekommt „unbekannt“: weiterhin nur Anzeige.
    await notebook.restart();
    expect(notebook.stateOf(home)).toBe('notPaired');
    expect(notebook.machines.hosts).toHaveLength(1);
  });

  it('Entfernen am Gast: Er versucht es nicht mehr, der Gastgeber zeigt ihn getrennt und behält den Eintrag', async () => {
    const { net, home, notebook } = await paired();
    const since = net.relay.packets.length;
    notebook.command({ type: 'removeMachine', list: 'hosts', id: home.id });
    await net.settle();
    expect(notebook.machines.hosts).toEqual([]);
    expect(home.guest(notebook)).toMatchObject({ connected: false });
    // Ohne Liste und Freigabe trennt sich das Notebook vom Vermittler.
    expect(notebook.view().status.kind).toBe('idle');
    await net.advance(10 * 60 * 1000);
    expect(packetsBetween(net, notebook, home, since + 1)).toEqual([]);
  });

  it('ein unbekannter Schlüssel: abgelehnt mit „unbekannt“; beim Gast „nicht mehr gekoppelt“', async () => {
    const { net, home, notebook } = await paired();
    // Ein fremder Rechner kennt Adresse, Zugangsschlüssel und den öffentlichen Schlüssel von Zuhause, ist aber nicht gekoppelt.
    const stranger = await net.machine('Fremd', { relay: true });
    stranger.command({ type: 'setSharing', on: true });
    stranger.command({ type: 'startPairing' });
    await net.settle();
    stranger.command({ type: 'cancelPairing' });
    await net.settle();
    // Seit Ticket 71 schreibt THub beim Beenden die Zählung in die Datei: geändert wird sie deshalb, während THub nicht läuft.
    stranger.stop();
    stranger.storage.file!.hosts = structuredClone(notebook.storage.file!.hosts);
    await stranger.restart();
    expect(stranger.stateOf(home)).toBe('notPaired');
    expect(home.machines.guests.map((g) => g.name)).toEqual(['Notebook']);
  });

  it('„Vermittler vergessen“ am Gastgeber: trennt alle Sitzungen, löscht beide Listen, Freigabe aus', async () => {
    const { net, home, notebook } = await paired();
    home.command({ type: 'forgetRelay' });
    await net.settle();
    expect(home.machines).toMatchObject({ sharing: false, guests: [], hosts: [] });
    expect(home.storage.file?.guests).toBeUndefined();
    expect(home.storage.file?.sharing).toBe(false);
    expect(notebook.stateOf(home)).toBe('unreachable');
  });

  it('ein anderer Vermittler (beim Koppeln mit Bestätigung) trennt alle bisherigen Kopplungen, die Freigabe geht aus', async () => {
    const { net, home, notebook } = await paired();
    const office = await net.machine('Büro', { relay: true });
    office.command({ type: 'setSharing', on: true });
    notebook.command({ type: 'setSharing', on: true });
    await net.settle();
    await net.pair(notebook, office);
    expect(notebook.machines.guests.map((g) => g.name)).toEqual(['Büro']);
    // Das Büro nennt eine andere Adresse (im Arbeitsspeicher gibt es nur einen Vermittler; er nimmt jede Adresse).
    office.command({ type: 'startPairing' });
    await net.settle();
    const code = office.pairing?.stage === 'code' ? office.pairing.code : '';
    notebook.command({ type: 'joinPairing', address: 'http://127.0.0.1:9999', code, switchRelay: true });
    await net.settle();
    office.command({ type: 'answerPairing', allow: true });
    notebook.command({ type: 'answerPairing', allow: true });
    await net.settle();
    expect(notebook.view().address).toBe('http://127.0.0.1:9999');
    expect(notebook.machines).toMatchObject({ sharing: false, guests: [] });
    expect(notebook.machines.hosts.map((h) => h.name)).toEqual(['Büro']);
    expect(home.guest(notebook)?.connected).toBe(false);
  });

  it('„Vermittler vergessen“ am Gast: löscht seine Listen und trennt sich', async () => {
    const { net, home, notebook } = await paired();
    notebook.command({ type: 'forgetRelay' });
    await net.settle();
    expect(notebook.machines).toMatchObject({ sharing: false, guests: [], hosts: [] });
    expect(notebook.view().status.kind).toBe('notConfigured');
    expect(home.guest(notebook)?.connected).toBe(false);
  });
});

describe('Verbindung', () => {
  it('ein Rechner verstummt, ohne sich zu schliessen: beim anderen nach spätestens fünf Minuten „nicht erreichbar“', async () => {
    const { net, home, notebook } = await paired();
    // Beide schicken Lebenszeichen; dann verstummt die Strecke von Zuhause ganz.
    await net.advance(60 * 1000);
    home.strand.mute();
    let after = 0;
    for (; after < 5 * 60; after += 10) {
      await net.advance(10 * 1000);
      if (notebook.stateOf(home) === 'unreachable') break;
    }
    expect(notebook.stateOf(home)).toBe('unreachable');
    expect(after * 1000).toBeLessThanOrEqual(SILENT_AFTER_MS + SILENT_CHECK_MS);
    // Kommt die Strecke zurück, verbindet sich Zuhause von selbst wieder, und das Notebook baut die Sitzung auf.
    home.strand.unmute();
    await net.advance(2 * 60 * 1000);
    expect(notebook.stateOf(home)).toBe('reachable');
  });

  it('der Gast verstummt: beim Gastgeber getrennt, danach wieder verbunden', async () => {
    const { net, home, notebook } = await paired();
    notebook.strand.mute();
    await net.advance(5 * 60 * 1000);
    expect(home.guest(notebook)?.connected).toBe(false);
    notebook.strand.unmute();
    await net.advance(2 * 60 * 1000);
    expect(home.guest(notebook)?.connected).toBe(true);
    expect(notebook.stateOf(home)).toBe('reachable');
  });

  it('bleibt ein Aufbau ohne Antwort, versucht es der Gast nach 5 Sekunden erneut, dann wachsend bis 60', async () => {
    const { net, home, notebook } = await paired();
    // Pakete von Notebook an Zuhause gehen verloren, die Verbindungen bleiben.
    net.relay.tamperPacket = (p) => (p.from === notebook.id ? [] : undefined);
    const since = net.relay.packets.length;
    await notebook.restart();
    const started = net.clock.now();
    await net.advance(5 * 60 * 1000);
    const inits = packetsBetween(net, notebook, home, since).filter((p) => p.parsed?.kind === 'init');
    expect(inits.map((p) => p.at - started)).toEqual([0, 5000, 15000, 35000, 75000, 135000, 195000, 255000]);
    expect(notebook.stateOf(home)).toBe('unreachable');
    net.relay.tamperPacket = null;
    await net.advance(60 * 1000);
    expect(notebook.stateOf(home)).toBe('reachable');
  });

  it('Strecke getrennt, verzögert und gestaut: danach wieder „erreichbar“', async () => {
    const { net, home, notebook } = await paired();
    notebook.strand.delay(800);
    home.strand.delay(300);
    notebook.strand.cut();
    await net.advance(30 * 1000);
    expect(notebook.stateOf(home)).toBe('reachable');
    home.strand.jam();
    await net.advance(3 * 1000);
    home.strand.release();
    await net.advance(10 * 1000);
    expect(notebook.stateOf(home)).toBe('reachable');
    home.strand.cut();
    // Der Vermittler merkt es sofort, das Notebook nach seinen 800 ms Verzögerung.
    await net.advance(900);
    expect(notebook.stateOf(home)).toBe('unreachable');
    await net.advance(30 * 1000);
    expect(notebook.stateOf(home)).toBe('reachable');
  });

  it('nach dem Aufwachen ist alles wieder verbunden', async () => {
    const { net, home, notebook } = await paired();
    notebook.energy.suspend();
    await net.settle();
    expect(notebook.stateOf(home)).toBe('unreachable');
    await net.advance(60 * 60 * 1000);
    notebook.energy.resume();
    await net.advance(10 * 1000);
    expect(notebook.stateOf(home)).toBe('reachable');
  });
});

describe('Versionen und Fähigkeiten', () => {
  async function pairedWith(homeProtocol: object, notebookProtocol: object) {
    const net = new TestNetwork();
    const home = await net.machine('Zuhause', { relay: true, appVersion: '0.10.0', protocol: homeProtocol });
    const notebook = await net.machine('Notebook', { protocol: notebookProtocol });
    home.command({ type: 'setSharing', on: true });
    await net.settle();
    // Das Koppeln kennt keine Protokollversion; erst die Sitzung danach.
    await net.pair(home, notebook);
    return { net, home, notebook };
  }

  it('eine ältere, noch verträgliche Protokollversion: erreichbar', async () => {
    const { home, notebook } = await pairedWith({ version: 2, minVersion: 1 }, { version: 1, minVersion: 1 });
    expect(notebook.stateOf(home)).toBe('reachable');
    expect(home.control.machines().peerInfo(notebook.id, 'host')).toMatchObject({ version: 1, minVersion: 1, app: '0.9.1' });
  });

  it('unverträglich, der Gastgeber zu alt: „Update nötig“ für ihn, mit seiner Version', async () => {
    const { home, notebook } = await pairedWith({ version: 1, minVersion: 1 }, { version: 3, minVersion: 3 });
    expect(notebook.host(home)?.state).toEqual({ kind: 'updateRequired', who: 'peer', peerVersion: '0.10.0' });
    expect(home.guest(notebook)?.connected).toBe(false);
  });

  it('unverträglich, der Gast zu alt: „Update nötig“ für diesen Rechner', async () => {
    const { home, notebook } = await pairedWith({ version: 3, minVersion: 2 }, { version: 1, minVersion: 1 });
    expect(notebook.host(home)?.state).toEqual({ kind: 'updateRequired', who: 'self', peerVersion: '0.10.0' });
  });

  it('Fähigkeiten: eine erfundene kommt an; unbekannte Nachrichten übergeht jede Seite', async () => {
    const { net, home, notebook } = await pairedWith({ capabilities: ['erfunden'] }, {});
    expect(notebook.control.machines().peerInfo(home.id, 'guest')?.capabilities).toEqual(['erfunden']);
    expect(home.control.machines().peerInfo(notebook.id, 'host')?.capabilities).toEqual([]);
    const homeEvents = record(home);
    expect(notebook.control.machines().sendSession(home.id, 'guest', { type: 'ausDerZukunft', feld: 1 })).toBe(true);
    await net.settle();
    // Die Sitzung bleibt; die Nachricht geht an die Abonnenten (spätere Tickets), dieses Modul übergeht sie.
    expect(homeEvents.events).toEqual([]);
    expect(homeEvents.messages.map((m) => decodeJson(m.message))).toEqual([{ type: 'ausDerZukunft', feld: 1 }]);
    expect(notebook.stateOf(home)).toBe('reachable');
    expect(home.control.machines().sendSession(notebook.id, 'host', { type: 'auchNeu' })).toBe(true);
    await net.settle();
    expect(notebook.stateOf(home)).toBe('reachable');
  });
});

describe('Name dieses Rechners', () => {
  it('ist der Windows-Name, bis man ihn ändert; getrimmt, nicht leer, höchstens 40 Zeichen', async () => {
    const net = new TestNetwork();
    const home = await net.machine('Zuhause', { relay: true, hostName: 'DESKTOP-4711' });
    expect(home.machines.name).toBe('DESKTOP-4711');
    home.command({ type: 'setMachineName', name: '  Zuhause  ' });
    expect(home.machines.name).toBe('Zuhause');
    home.command({ type: 'setMachineName', name: '   ' });
    home.command({ type: 'setMachineName', name: 'x'.repeat(41) });
    expect(home.machines.name).toBe('Zuhause');
    home.command({ type: 'setMachineName', name: 'x'.repeat(40) });
    expect(home.machines.name).toBe('x'.repeat(40));
    await home.restart();
    expect(home.machines.name).toBe('x'.repeat(40));
  });

  it('ein geänderter Name kommt bei verbundenen Rechnern sofort an, bei anderen mit der nächsten Sitzung', async () => {
    const { net, home, notebook } = await paired();
    const office = await net.machine('Büro');
    await net.pair(home, office);
    office.stop();
    await net.settle();
    home.command({ type: 'setMachineName', name: 'Daheim' });
    await net.settle();
    expect(notebook.host(home)?.name).toBe('Daheim');
    expect(office.storage.file?.hosts?.[0].name).toBe('Zuhause');
    await office.restart();
    expect(office.host(home)?.name).toBe('Daheim');
    // Auch in der Gegenrichtung: Der Gast meldet seinen neuen Namen.
    notebook.command({ type: 'setMachineName', name: 'Laptop' });
    await net.settle();
    expect(home.guest(notebook)?.name).toBe('Laptop');
  });

  it('„zuletzt verbunden am …“ wird beim Verbinden und beim Trennen gemerkt', async () => {
    const { net, home, notebook } = await paired();
    const connectedAt = home.guest(notebook)?.lastConnectedAt;
    expect(connectedAt).toBe(net.clock.now());
    await net.advance(60 * 60 * 1000);
    notebook.stop();
    await net.settle();
    expect(home.guest(notebook)?.lastConnectedAt).toBe(net.clock.now());
    expect(home.storage.file?.guests?.[0].lastConnectedAt).toBe(net.clock.now());
  });
});

describe('Speicher', () => {
  it('keine Geheimnisse im Klartext: Zugangsschlüssel und private Schlüssel nur verschlüsselt', async () => {
    const { net, home, notebook } = await paired();
    for (const machine of [home, notebook]) {
      const text = JSON.stringify(machine.storage.file);
      expect(text).not.toContain(net.accessKey);
      // PKCS #8 von X25519 bzw. Ed25519 beginnt in base64 mit „MC4CAQAwBQYDK2V“.
      expect(text).not.toContain('MC4CAQAwBQYDK2V');
      expect(machine.storage.file?.sessionKey?.publicKey).toMatch(/^[A-Za-z0-9_-]{43}$/);
    }
    expect(home.storage.file?.guests?.[0]).toMatchObject({ id: notebook.id, name: 'Notebook', lastConnectedAt: net.clock.now() });
    expect(notebook.storage.file?.hosts?.[0]).toMatchObject({ id: home.id, name: 'Zuhause' });
  });

  it('unlesbare Geheimnisse: Die Kopplungen gelten als verloren, mit Erklärung; die andere Seite sieht ihn nicht mehr', async () => {
    const { net, home, notebook } = await paired();
    const oldId = notebook.id;
    notebook.secrets.broken = true;
    await notebook.restart();
    expect(notebook.machines).toMatchObject({ lost: true, hosts: [], guests: [] });
    expect(notebook.view().status).toEqual({ kind: 'notConfigured', unreadable: true });
    expect(notebook.storage.file?.hosts).toBeUndefined();
    expect(notebook.logs.join('\n')).toContain('Kopplungen gelten als verloren');
    expect(home.machines.guests.find((g) => g.id === oldId)?.connected).toBe(false);
    // Ein neues Koppeln richtet alles neu ein, mit neuen Schlüsseln; die Erklärung verschwindet.
    notebook.secrets.broken = false;
    await net.pair(home, notebook);
    expect(notebook.id).not.toBe(oldId);
    expect(notebook.machines.lost).toBe(false);
    expect(notebook.stateOf(home)).toBe('reachable');
  });
});

describe('Verschlüsselte Sitzung zwischen zwei Rechnern', () => {
  it('ein Inhalt von 1 MB in einem Paket kommt vollständig an', async () => {
    const { net, home, notebook } = await paired();
    const homeEvents = record(home);
    const big = new Uint8Array(1024 * 1024).map((_, i) => (i * 7) & 0xff);
    const since = net.relay.packets.length;
    expect(notebook.control.machines().sendSession(home.id, 'guest', big)).toBe(true);
    await net.settle();
    expect(packetsBetween(net, notebook, home, since)).toHaveLength(1);
    expect(Buffer.from(homeEvents.messages[0].message).equals(Buffer.from(big))).toBe(true);
  });

  for (const [name, tamper] of [
    ['verändert', (payload: Uint8Array) => [Uint8Array.from(payload, (b, i) => (i === payload.length - 1 ? b ^ 1 : b))]],
    ['wiederholt', (payload: Uint8Array) => [payload, payload]],
    ['ausgelassen', () => []],
  ] as const) {
    it(`ein ${name}es Paket der eigenen Sitzung beendet sie; danach baut der Gast neu auf`, async () => {
      const { net, home, notebook } = await paired();
      const homeEvents = record(home);
      let armed = true;
      net.relay.tamperPacket = (p) => {
        if (!armed || p.from !== notebook.id || parsePacket(p.payload)?.kind !== 'data') return undefined;
        armed = false;
        return tamper(p.payload);
      };
      notebook.control.machines().sendSession(home.id, 'guest', { type: 'eins' });
      notebook.control.machines().sendSession(home.id, 'guest', { type: 'zwei' });
      await net.settle();
      expect(homeEvents.events).toContain('zu host');
      expect(homeEvents.messages.map((m) => decodeJson(m.message)?.type)).not.toContain('zwei');
      await net.advance(10 * 1000);
      expect(notebook.stateOf(home)).toBe('reachable');
      expect(home.guest(notebook)?.connected).toBe(true);
    });
  }

  it('ein vertauschtes Paket der eigenen Sitzung beendet sie', async () => {
    const { net, home, notebook } = await paired();
    const homeEvents = record(home);
    let held: { to: string; payload: Uint8Array } | null = null;
    net.relay.tamperPacket = (p) => {
      if (p.from !== notebook.id || parsePacket(p.payload)?.kind !== 'data') return undefined;
      if (!held) {
        held = p;
        return [];
      }
      const first = held.payload;
      net.relay.tamperPacket = null;
      return [p.payload, first];
    };
    notebook.control.machines().sendSession(home.id, 'guest', { type: 'eins' });
    notebook.control.machines().sendSession(home.id, 'guest', { type: 'zwei' });
    await net.settle();
    expect(homeEvents.events).toContain('zu host');
    expect(homeEvents.messages).toEqual([]);
  });

  it('Pakete einer alten Sitzung und die wiederholte erste Nachricht stören die bestehende nicht', async () => {
    const { net, home, notebook } = await paired();
    const old = packetsBetween(net, notebook, home);
    const oldInit = old.find((p) => p.parsed?.kind === 'init')!;
    const oldData = old.filter((p) => p.parsed?.kind === 'data');
    // Eine neue Sitzung: Das Notebook startet neu.
    await notebook.restart();
    expect(notebook.stateOf(home)).toBe('reachable');
    const homeEvents = record(home);
    // Der Vermittler spielt die erste Nachricht und Daten der alten Sitzung noch einmal ein.
    net.relay.inject(notebook.id, home.id, oldInit.payload);
    for (const p of oldData) net.relay.inject(notebook.id, home.id, p.payload);
    await net.settle();
    expect(homeEvents.events).toEqual([]);
    // Auch die erste Nachricht der aktuellen Sitzung, noch einmal eingespielt, ersetzt sie nicht.
    const current = packetsBetween(net, notebook, home).filter((p) => p.parsed?.kind === 'init').at(-1)!;
    net.relay.inject(notebook.id, home.id, current.payload);
    await net.advance(30 * 1000);
    expect(homeEvents.events).toEqual([]);
    notebook.control.machines().sendSession(home.id, 'guest', { type: 'noch da' });
    await net.settle();
    expect(homeEvents.messages.map((m) => decodeJson(m.message))).toEqual([{ type: 'noch da' }]);
  });

  it('eine zweite Sitzung in der Gegenrichtung stört nicht', async () => {
    const { net, home, notebook } = await paired();
    notebook.command({ type: 'setSharing', on: true });
    await net.settle();
    await net.pair(notebook, home);
    const homeEvents = record(home);
    const notebookEvents = record(notebook);
    // Die Sitzung Zuhause → Notebook (Zuhause ist Gast) endet an einem veränderten Paket ...
    net.relay.tamperPacket = (p) => {
      const parsed = parsePacket(p.payload);
      if (p.from !== home.id || parsed?.kind !== 'data' || parsed.sender !== 'guest') return undefined;
      return [Uint8Array.from(p.payload, (b, i) => (i === p.payload.length - 1 ? b ^ 1 : b))];
    };
    home.control.machines().sendSession(notebook.id, 'guest', { type: 'x' });
    await net.settle();
    net.relay.tamperPacket = null;
    expect(notebookEvents.events).toContain('zu host');
    // ... die andere (Notebook → Zuhause) bleibt.
    expect(homeEvents.events).not.toContain('zu host');
    notebook.control.machines().sendSession(home.id, 'guest', { type: 'weiter' });
    await net.settle();
    expect(homeEvents.messages.map((m) => decodeJson(m.message))).toEqual([{ type: 'weiter' }]);
  });

  it('was über die Sitzung geht, ist verschlüsselt: weder Namen noch Zugangsschlüssel im Klartext', async () => {
    const { net, home, notebook } = await paired();
    home.command({ type: 'setMachineName', name: 'Daheim-Klartext' });
    await net.settle();
    const all = Buffer.concat(net.relay.packets.map((p) => Buffer.from(p.payload))).toString('latin1');
    expect(all).not.toContain('Daheim-Klartext');
    expect(all).not.toContain('Notebook');
    expect(all).not.toContain(net.accessKey);
  });
});
