// Ticket 59, Teil „Nachrichten“: legt die Aufnahmen redigiert unter spikes/fernsteuerung/samples/ ab.
//
// Aufruf (aus spikes/fernsteuerung/nachrichten/): node ablegen.mjs [--lesen]
// Liest %TEMP%\thub-spike-fs-nachrichten\<lauf>\aufnahme.jsonl (oder SPIKE_DIR) und schreibt
//   samples/claude-zeichnet-vollbild.jsonl.gz, samples/claude-zeichnet-normal.jsonl.gz,
//   samples/claude-bedienen-vollbild.jsonl.gz, samples/claude-bedienen-normal.jsonl.gz
// Redigiert: Benutzername (lang und als 8.3-Kurzname), Rechnername, Pfade unter C:\Users\…, E-Mail-Adressen, UUIDs
// (Kennungen von Sessions), Schlüssel (sk-ant-…), die Prozess-ID. Danach prüft es, dass nichts davon übrig ist.
// --lesen schreibt zusätzlich den sichtbaren Text jeder Aufnahme (ohne Escape-Sequenzen, jede Zeile einmal) nach
// %TEMP%\thub-spike-fs-nachrichten\<lauf>\lesen.txt, zum Durchlesen vor dem Einchecken.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SAMPLES = path.join(HERE, '..', 'samples');
const BASE_DIR = process.env.SPIKE_DIR || path.join(os.tmpdir(), 'thub-spike-fs-nachrichten');
const RUNS = { 'zeichnen-vollbild': 'claude-zeichnet-vollbild', 'zeichnen-normal': 'claude-zeichnet-normal', 'bedienen-vollbild': 'claude-bedienen-vollbild', 'bedienen-normal': 'claude-bedienen-normal' };

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const user = os.userInfo().username;
const shortUser = /\\Users\\([^\\]+)\\/i.exec(os.tmpdir())?.[1];
const host = os.hostname();
// Nicht nach „[“, Ziffer oder „;“: sonst träfe es CSI-Sequenzen wie ESC[1@ (Zeichen einfügen) vor Text.
const EMAIL = /(?<![\[\d;])\b[A-Za-z][A-Za-z0-9._%+-]*@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const RULES = [
  [/[A-Za-z]:[\\/]+Users[\\/]+[^\\/\s"'\x07\x1b]+/gi, 'C:\\Users\\<Benutzer>'],
  ...[user, shortUser, process.env.USERNAME, host]
    .filter((x) => x && x.length >= 3)
    .map((x) => [new RegExp(esc(x), 'gi'), x === host ? '<Rechner>' : '<Benutzer>']),
  [EMAIL, '<E-Mail>'],
  [/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<Kennung>'],
  [/sk-ant-[A-Za-z0-9_-]+/g, '<Schlüssel>'],
];
const FORBIDDEN = [user, shortUser, process.env.USERNAME, host].filter((x) => x && x.length >= 3).map((x) => new RegExp(esc(x), 'i'));
FORBIDDEN.push(/Users[\\/]+(?!<Benutzer>)/i, /sk-ant-/, /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i, new RegExp(EMAIL.source));

function redact(s, counts) {
  let out = s;
  for (const [re, rep] of RULES) {
    out = out.replace(re, () => {
      counts[rep] = (counts[rep] || 0) + 1;
      return rep;
    });
  }
  return out;
}

/** Sichtbarer Text ohne Escape-Sequenzen, jede Zeile nur einmal: zum Durchlesen. */
function readable(chunks) {
  const text = chunks
    .join('')
    .replace(/\x1b\][^\x07\x1b]*(\x07|\x1b\\)/g, (m) => `\n[OSC ${m.replace(/[\x07\x1b\\]/g, '').slice(1)}]\n`)
    .replace(/\x1b\[[0-9;?<>=]*[ -/]*[@-~]/g, '\n')
    .replace(/\x1b[()][0-9A-Za-z]/g, '')
    .replace(/\x1b./g, '\n')
    .replace(/\r/g, '\n');
  const seen = new Set();
  const out = [];
  for (const l of text.split('\n')) {
    const t = l.trim();
    if (t.length < 3 || seen.has(t)) continue;
    seen.add(t);
    out.push(t);
  }
  return out.join('\n');
}

fs.mkdirSync(SAMPLES, { recursive: true });
for (const [run, name] of Object.entries(RUNS)) {
  const file = path.join(BASE_DIR, run, 'aufnahme.jsonl');
  if (!fs.existsSync(file)) {
    console.log(`${run}: keine Aufnahme`);
    continue;
  }
  const counts = {};
  const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const out = [];
  const visible = [];
  for (const l of lines) {
    if (l.kopf) {
      out.push({ kopf: true, lauf: l.lauf, version: l.version, cols: l.cols, rows: l.rows, vollbild: l.vollbild, datum: l.start.slice(0, 10), plattform: l.plattform, node: l.node, nodePty: l.nodePty, xtermHeadless: l.xtermHeadless, format: 'je Zeile {t: ms seit Start, n: Bytes (UTF-8), d: Ausgabe} oder {t, e: Ereignis, d?: gesendete Daten, name?: Marke}' });
      continue;
    }
    if (l.e === 'start') {
      out.push({ t: l.t, e: 'start' });
      continue;
    }
    if (typeof l.d === 'string') {
      const d = redact(l.d, counts);
      if (typeof l.n === 'number') {
        out.push({ t: l.t, n: Buffer.byteLength(d), d });
        visible.push(d);
      } else out.push({ ...l, d });
    } else out.push(l);
  }
  const body = out.map((l) => JSON.stringify(l)).join('\n') + '\n';
  for (const re of FORBIDDEN) if (re.test(body)) throw new Error(`${run}: nach dem Redigieren noch vorhanden: ${re}`);
  const gz = zlib.gzipSync(body, { level: 9 });
  fs.writeFileSync(path.join(SAMPLES, `${name}.jsonl.gz`), gz);
  console.log(`${name}.jsonl.gz: ${out.length} Zeilen, ${(body.length / 1024).toFixed(0)} KB roh, ${(gz.length / 1024).toFixed(0)} KB gepackt; ersetzt: ${JSON.stringify(counts)}`);
  if (process.argv.includes('--lesen')) fs.writeFileSync(path.join(BASE_DIR, run, 'lesen.txt'), readable(visible));
}
