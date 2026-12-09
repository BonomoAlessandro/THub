// Spike zu Ticket 59: Gastgeber für die Echo-Messung als eigener Prozess. Verbindet sich mit dem Vermittler, nimmt
// eine Noise-KK-Sitzung an (Responder), gibt entschlüsselte Eingaben an die Shell und schickt jede Ausgabe sofort
// (bzw. nach der künstlichen Verzögerung) verschlüsselt zurück.
// Aufruf nur durch echo.mjs: node gastgeber.mjs <ws-adresse> <cmd|pwsh|echo> <verzögerung-ms>; Schlüssel als JSON auf stdin.
// Modus echo: ohne Shell, die Eingabe geht direkt zurück (misst nur Vermittler, WebSocket und Verschlüsselung).

import { HandshakeKK, MAX_PLAINTEXT, decrypt, encrypt, keyPairFromPrivate } from './noise.mjs';
import { RelayClient, importIdentity, isType, loginHeaders } from './relay-client.mjs';
import { startShell } from './pty-shell.mjs';
import { DelayQueue, PROLOGUE_PREFIX, TYP } from './echo-protokoll.mjs';

const [url, kind, delayArg] = process.argv.slice(2);
const delay = Number(delayArg);
const outQueue = new DelayQueue(delay);
const input = JSON.parse(await new Promise((resolve) => {
  let s = '';
  process.stdin.on('data', (d) => {
    s += d;
    if (s.includes('\n')) resolve(s);
  });
}));
const ident = importIdentity(input.ident);
const staticKey = keyPairFromPrivate(Buffer.from(input.noisePriv, 'hex'));
const guestStatic = Buffer.from(input.guestNoisePub, 'hex');

let session = null; // { id, richtung, send, receive, guest }
let pendingInputAt = null;

function header(typ) {
  return Buffer.concat([session.id, Buffer.from([session.richtung, typ])]);
}

function sendOutput(text) {
  // Zeit seit der letzten Eingabe, für jedes Stück (der Gast nimmt die des Stücks mit dem Zeichen)
  const hostMs = pendingInputAt == null ? undefined : performance.now() - pendingInputAt;
  if (!session?.send) return;
  outQueue.push((waited) => {
    const payload = Buffer.from(JSON.stringify({ o: text, h: hostMs, v: waited }));
    if (payload.length > MAX_PLAINTEXT) throw new Error('Ausgabe zu gross für eine Nachricht (Spike)');
    client.sendTo(session.guest, Buffer.concat([header(TYP.transport), encrypt(session.send, payload)]));
  });
}

const shell = kind === 'echo' ? null : startShell(kind, sendOutput);
const client = new RelayClient(url, loginHeaders(url, input.zugang, ident), 'gastgeber');
await client.opened;
await client.next(isType('hallo'));
if (shell) await shell.ready;

client.onMessage = (m) => {
  if (!m.bin) return;
  const from = m.bin.subarray(0, 32).toString('hex');
  const body = m.bin.subarray(32);
  const sid = body.subarray(0, 8);
  const richtung = body[8];
  const typ = body[9];
  const noise = body.subarray(10);
  try {
    if (typ === TYP.handshake1) {
      const prologue = Buffer.concat([PROLOGUE_PREFIX, sid, Buffer.from([richtung])]);
      const hs = new HandshakeKK({ initiator: false, prologue, s: staticKey, rs: guestStatic });
      hs.readMessage(noise);
      session = { id: Buffer.from(sid), richtung, guest: from };
      const msg2 = hs.writeMessage(Buffer.from(JSON.stringify({ protokoll: 1 })));
      client.sendTo(from, Buffer.concat([header(TYP.handshake2), msg2]));
      session.send = hs.send;
      session.receive = hs.receive;
      return;
    }
    if (typ === TYP.transport && session && sid.equals(session.id)) {
      pendingInputAt = m.at;
      const data = decrypt(session.receive, noise).toString('utf8');
      if (shell) shell.write(data);
      else sendOutput(data);
    }
  } catch (e) {
    process.stderr.write(`Gastgeber: ${e.message}\n`);
    session = null;
  }
};
// Gepufferte Nachrichten nicht doppelt halten
client.msgs.length = 0;
process.stdout.write('bereit\n');
process.stdin.on('end', () => {
  shell?.kill();
  process.exit(0);
});
process.on('SIGTERM', () => {
  shell?.kill();
  process.exit(0);
});
