// Wegwerf-Spike zu Ticket 59: fasst ergebnis.json von oberflaeche.mjs zusammen.
// Aufruf: node spikes/fernsteuerung/kosten/auswertung.mjs <Pfad zu ergebnis.json>

import fs from 'node:fs';

const r = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const s = (ms) => (ms == null ? '–' : ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);
const clock = (t) => new Date(t).toISOString().slice(11, 19);

console.log('Versionen', JSON.stringify(r.versions), 'bereit', JSON.stringify(r.bereitMs));
for (const key of ['minimizeV', 'restoreV', 'minimizeS', 'restoreS']) if (r[key]) console.log(key, JSON.stringify(r[key]));

for (const name of ['V', 'H', 'S']) {
  const a = r[name];
  if (!a) continue;
  console.log(`\n== ${name}`);
  console.log('Sichtbarkeit', a.sichtbarkeit.map(([t, v]) => `${clock(t)} ${v}`).join(', '));
  for (const p of a.phasen) {
    const f = (b) =>
      b
        ? `${s(b.latencyMs)}${b.answered ? '' : ` (offen nach ${s(b.capMs)})`}${b.outBytes ? `, ${b.outBytes} B in ${s(b.arrivalMs)}, ${b.outChunks} Stücke` : ''}, Seite ${b.seitenCpuMs} ms`
        : '';
    if (p.anfrage) {
      console.log(`${p.label} ${clock(p.before.t)} vis=${p.before.vis} min=${p.before.minimized}: ${f(p.anfrage)}`);
    } else {
      console.log(`${p.label} ${clock(p.before.t)} vis=${p.before.vis} min=${p.before.minimized}: leer ${f(p.leer)} | klein ${f(p.klein)} | gross ${f(p.gross)}`);
    }
  }
  console.log('Antworten (Quelle, Anforderung, Wartezeit, Länge):');
  console.log(a.antworten.map((x) => `${x.id}:${x.src}@${clock(x.t)}→${s(x.latency)}`).join('  '));
  console.log('Offen am Ende:', a.offen.map((x) => `${x.id}:${x.src}@${clock(x.t)}`).join('  ') || 'keine');
  if (a.verlauf) {
    console.log('Verlauf S (Zeit, sichtbar, Seite ms, Ausgabe B):');
    let prev = null;
    for (const v of a.verlauf) {
      const rate = prev ? ((v.taskMs - prev.taskMs) / (v.t - prev.t)) * 100 : null;
      const out = prev ? ((v.outBytes - prev.outBytes) / (v.t - prev.t)) * 1000 : null;
      console.log(`  ${clock(v.t)} ${v.label} ${v.vis} Seite ${v.taskMs} ms${rate == null ? '' : ` (${rate.toFixed(2)} % CPU)`} Ausgabe ${v.outBytes}${out == null ? '' : ` (${(out / 1024).toFixed(1)} KB/s)`}`);
      prev = v;
    }
  }
}
for (const n of r.notes ?? []) if (n.fehler) console.log('Fehler', n.fehler, n.text.slice(0, 300));
