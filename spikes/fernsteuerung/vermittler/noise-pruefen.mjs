// Spike zu Ticket 59: prüft noise.mjs gegen die veröffentlichten Testvektoren (vektoren-kk.json) und misst den
// Aufwand pro Paket. Läuft unter Node und unter Electron als Node:
//   node noise-pruefen.mjs
//   ELECTRON_RUN_AS_NODE=1 <wurzel>/node_modules/electron/dist/electron.exe noise-pruefen.mjs
// Ausgabe: Zusammenfassung als JSON auf stdout.

import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { HandshakeKK, MAX_PLAINTEXT, decrypt, encrypt, generateKeyPair, hkdf, keyPairFromPrivate } from './noise.mjs';

const hex = (s) => Buffer.from(s, 'hex');
const vectors = JSON.parse(readFileSync(new URL('./vektoren-kk.json', import.meta.url), 'utf8'));
const result = {
  laufzeit: {
    node: process.versions.node,
    electron: process.versions.electron ?? null,
    crypto: process.versions.openssl === '0.0.0' || process.versions.electron ? 'BoringSSL' : `OpenSSL ${process.versions.openssl}`,
  },
  vektoren: [],
  manipulation: {},
  hkdfGleichRfc5869: null,
  zeiten: {},
};

// --- Testvektoren -----------------------------------------------------------------------------------------------

function runVector(v) {
  const iS = keyPairFromPrivate(hex(v.init_static));
  const rS = keyPairFromPrivate(hex(v.resp_static));
  const checks = [];
  checks.push(['init_remote_static passt zu resp_static', rS.publicKey.equals(hex(v.init_remote_static))]);
  checks.push(['resp_remote_static passt zu init_static', iS.publicKey.equals(hex(v.resp_remote_static))]);
  const init = new HandshakeKK({
    initiator: true,
    prologue: hex(v.init_prologue),
    s: iS,
    rs: hex(v.init_remote_static),
    e: keyPairFromPrivate(hex(v.init_ephemeral)),
  });
  const resp = new HandshakeKK({
    initiator: false,
    prologue: hex(v.resp_prologue),
    s: rS,
    rs: hex(v.resp_remote_static),
    e: keyPairFromPrivate(hex(v.resp_ephemeral)),
  });
  v.messages.forEach((m, i) => {
    const fromInit = i % 2 === 0;
    const [sender, receiver] = fromInit ? [init, resp] : [resp, init];
    let ct;
    let pt;
    if (!sender.finished) {
      ct = sender.writeMessage(hex(m.payload));
      pt = receiver.readMessage(ct);
    } else {
      ct = encrypt(sender.send, hex(m.payload));
      pt = decrypt(receiver.receive, ct);
    }
    checks.push([`Nachricht ${i} Chiffrat`, ct.equals(hex(m.ciphertext))]);
    checks.push([`Nachricht ${i} Klartext zurück`, pt.equals(hex(m.payload))]);
  });
  if (v.handshake_hash) {
    checks.push(['handshake_hash Initiator', init.handshakeHash.equals(hex(v.handshake_hash))]);
    checks.push(['handshake_hash Responder', resp.handshakeHash.equals(hex(v.handshake_hash))]);
  }
  return checks;
}

for (const q of vectors.quellen) {
  for (const v of q.vektoren) {
    const checks = runVector(v);
    result.vektoren.push({
      quelle: q.name,
      nachrichten: v.messages.length,
      geprueft: checks.length,
      fehler: checks.filter(([, ok]) => !ok).map(([n]) => n),
    });
  }
}

// --- Manipulation, Wiederholung, Vertauschung, falscher Schlüssel, Prologue ----------------------------------------

function pair({ prologueI = Buffer.from('p'), prologueR = Buffer.from('p'), wrongKey = false } = {}) {
  const iS = generateKeyPair();
  const rS = generateKeyPair();
  const other = generateKeyPair();
  const init = new HandshakeKK({ initiator: true, prologue: prologueI, s: iS, rs: rS.publicKey });
  const resp = new HandshakeKK({ initiator: false, prologue: prologueR, s: rS, rs: (wrongKey ? other : iS).publicKey });
  return { init, resp };
}

function throws(fn) {
  try {
    fn();
    return false;
  } catch {
    return true;
  }
}

{
  const m = result.manipulation;
  // falscher statischer Schlüssel beim Responder: Nachricht 1 lässt sich nicht lesen
  {
    const { init, resp } = pair({ wrongKey: true });
    const msg1 = init.writeMessage(Buffer.from('hallo'));
    m.falscherSchluesselAbgelehnt = throws(() => resp.readMessage(msg1));
  }
  // anderer Prologue (z.B. andere Sitzungskennung oder Richtung): abgelehnt
  {
    const { init, resp } = pair({ prologueI: Buffer.from('sitzung-1|gast=A'), prologueR: Buffer.from('sitzung-1|gast=B') });
    const msg1 = init.writeMessage(Buffer.from('hallo'));
    m.andererPrologueAbgelehnt = throws(() => resp.readMessage(msg1));
  }
  // Transport: verändert, wiederholt, vertauscht, ausgelassen
  {
    const { init, resp } = pair();
    resp.readMessage(init.writeMessage(Buffer.from('1')));
    init.readMessage(resp.writeMessage(Buffer.from('2')));
    const a = encrypt(init.send, Buffer.from('a'));
    const b = encrypt(init.send, Buffer.from('b'));
    const c = encrypt(init.send, Buffer.from('c'));
    const changed = Buffer.from(a);
    changed[0] ^= 1;
    m.veraendertAbgelehnt = throws(() => decrypt(resp.receive, changed));
    m.vertauschtAbgelehnt = throws(() => decrypt(resp.receive, b)); // b vor a
    decrypt(resp.receive, a);
    m.wiederholtAbgelehnt = throws(() => decrypt(resp.receive, a));
    m.ausgelassenAbgelehnt = throws(() => decrypt(resp.receive, c)); // b fehlt
    m.richtigeFolgeNachFehlernLesbar = decrypt(resp.receive, b).toString() === 'b' && decrypt(resp.receive, c).toString() === 'c';
  }
  // Wiederholte erste Nachricht: Ein zweiter Responder nimmt sie an (KK hat keinen Schutz dagegen, Spez. 7.7)
  {
    const iS = generateKeyPair();
    const rS = generateKeyPair();
    const init = new HandshakeKK({ initiator: true, s: iS, rs: rS.publicKey });
    const msg1 = init.writeMessage(Buffer.from('erste'));
    const r1 = new HandshakeKK({ initiator: false, s: rS, rs: iS.publicKey });
    const r2 = new HandshakeKK({ initiator: false, s: rS, rs: iS.publicKey });
    r1.readMessage(msg1);
    m.ersteNachrichtWiederholbar = !throws(() => r2.readMessage(msg1));
    // aber: die Antwort von r2 kann ein Angreifer ohne den statischen Schlüssel des Initiators nicht weiterführen;
    // der echte Initiator nimmt nur eine Antwort an, und die zweite gültige Nachricht kommt nur vom echten.
  }
}

// HKDF nach Abschnitt 4.3 gleich HKDF nach RFC 5869 mit Salz ck, leerer info?
{
  const ck = crypto.randomBytes(32);
  const ikm = crypto.randomBytes(32);
  const [a, b] = hkdf(ck, ikm, 2);
  const rfc = Buffer.from(crypto.hkdfSync('sha256', ikm, ck, Buffer.alloc(0), 64));
  const [c, d] = hkdf(ck, Buffer.alloc(0), 2);
  const rfcEmpty = Buffer.from(crypto.hkdfSync('sha256', Buffer.alloc(0), ck, Buffer.alloc(0), 64));
  result.hkdfGleichRfc5869 = rfc.equals(Buffer.concat([a, b])) && rfcEmpty.equals(Buffer.concat([c, d]));
}

// --- Zeiten -----------------------------------------------------------------------------------------------------

function measure(label, n, fn) {
  for (let i = 0; i < Math.min(50, n); i++) fn(); // aufwärmen
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < n; i++) fn();
  const us = Number(process.hrtime.bigint() - t0) / 1e3 / n;
  result.zeiten[label] = Math.round(us * 10) / 10;
  return us;
}

{
  const { init, resp } = pair();
  resp.readMessage(init.writeMessage(Buffer.alloc(0)));
  init.readMessage(resp.writeMessage(Buffer.alloc(0)));
  const big = crypto.randomBytes(MAX_PLAINTEXT); // 65'519 Bytes Klartext = 65'535 Bytes Noise-Nachricht
  const N = 2000;
  const enc = [];
  const usEnc = measure('verschluesseln_64KB_us', N, () => enc.push(encrypt(init.send, big)));
  let i = 0;
  const usDec = measure('entschluesseln_64KB_us', N, () => decrypt(resp.receive, enc[i++]));
  result.zeiten.durchsatz_MBs = Math.round((MAX_PLAINTEXT / 1e6 / ((usEnc + usDec) / 2 / 1e6)) * 10) / 10;
  const small = Buffer.from('a');
  const encSmall = [];
  measure('verschluesseln_1B_us', 20000, () => encSmall.push(encrypt(init.send, small)));
  let j = 0;
  measure('entschluesseln_1B_us', 20000, () => decrypt(resp.receive, encSmall[j++]));
  // 4 MiB Paket: 65 Noise-Nachrichten hintereinander
  const fourMiB = crypto.randomBytes(4 * 1024 * 1024);
  measure('verschluesseln_4MiB_us', 20, () => {
    for (let off = 0; off < fourMiB.length; off += MAX_PLAINTEXT) encrypt(init.send, fourMiB.subarray(off, off + MAX_PLAINTEXT));
  });
}
{
  const iS = generateKeyPair();
  const rS = generateKeyPair();
  measure('handshake_beide_seiten_us', 500, () => {
    const init = new HandshakeKK({ initiator: true, s: iS, rs: rS.publicKey });
    const resp = new HandshakeKK({ initiator: false, s: rS, rs: iS.publicKey });
    resp.readMessage(init.writeMessage(Buffer.alloc(0)));
    init.readMessage(resp.writeMessage(Buffer.alloc(0)));
  });
}
{
  const { privateKey } = crypto.generateKeyPairSync('ed25519');
  const data = Buffer.from('https://thub-abc123.beispiel.workers.dev/verbinden\n' + 'a'.repeat(64) + '\n1765270000000');
  measure('ed25519_unterschreiben_us', 2000, () => crypto.sign(null, data, privateKey));
}

const ok = result.vektoren.every((v) => v.fehler.length === 0) && Object.values(result.manipulation).every(Boolean) && result.hkdfGleichRfc5869;
result.alleGruen = ok;
console.log(JSON.stringify(result, null, 2));
process.exitCode = ok ? 0 : 1;
