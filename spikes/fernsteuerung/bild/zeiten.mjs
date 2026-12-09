// Hilfe zu Ticket 59: Zeiten jeder Aufnahme ab dem Start des Programms (Prompt, Anfragen, Antworten).
// Aufruf: node zeiten.mjs
import { readEvents, scan, queryName } from './lib.mjs';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const dir = path.join(os.tmpdir(), 'thub-spike-fernsteuerung-bild', 'aufnahmen');
for (const name of fs.readdirSync(dir).filter((n) => !n.startsWith('startzeit-')).sort()) {
  const ev = readEvents(name);
  const st = ev.find((e) => e.k === 'start').t;
  const outs = ev.filter((e) => e.k === 'o');
  const q = [];
  let off = 0;
  for (const e of outs) {
    scan(e.d, (s) => { const n = queryName(s); if (n) q.push({ t: e.t - st, n }); });
  }
  const ready = ev.find((e) => e.k === 'step' && /Prompt nach|bereit nach/.test(e.msg));
  const readyT = ready ? +(ready.msg.match(/(\d+) ms/)?.[1]) - st : null;
  const firstText = outs.find((e) => /[A-Za-z]{3}/.test(e.d.replace(/\x1b\[[0-9;?]*[A-Za-z]|\x1b\][^\x07\x1b]*(\x07|\x1b\\)/g, '')));
  const ans = ev.filter((e) => e.k === 'a' || e.k === 'unbeantwortet').map((e) => `${e.t - st}:${e.k === 'a' ? 'beantwortet' : 'offen'}`);
  // Ausgabe nach Claudes eigenen Anfragen
  const cq = q.find((x) => x.n === 'XTVERSION');
  let after = '';
  if (cq) {
    const nexts = outs.filter((e) => e.t - st > cq.t + 1).slice(0, 1);
    after = nexts.map((e) => `${e.t - st - cq.t} ms: ${JSON.stringify(e.d.slice(0, 60))}`).join(' ');
  }
  console.log(`${name}: Prompt/Eingabe ${readyT} ms nach Start; erster Text ${firstText ? firstText.t - st : '-'} ms; Anfragen ${q.map((x) => `${x.n}@${x.t}`).join(', ')}; Antworten ${ans.join(', ')}${after ? `; nach Claudes Anfragen: ${after}` : ''}`);
}
