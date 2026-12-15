// Grösse an der richtigen Stelle der Ausgabe (Ticket 59, Frage „Grösse“).
//
// Aufruf: node groesse.mjs [reihenfolge|windowspty|aufnahmen|alle]
//   reihenfolge  xterm.js 6 zieht resize() wartender Ausgabe vor; write('', () => resize()) als Weg.
//   windowspty   Was `windowsPty: { backend: 'conpty' }` beim Vergrössern und Verkleinern ändert.
//   aufnahmen    Die Aufnahmen mit Grössenwechsel bei laufender Ausgabe (pwsh, claude-vollbild, claude-normal,
//                gitbash-less): Spiegel, Browser-Paket, ohne windowsPty und „zu früh“ gewechselt im Vergleich; was
//                ConPTY nach dem Wechsel schickt; doppelte oder fehlende Zeilen.
// Ergebnisse: SPIKE_DIR\auswertung\groesse-*.json und eine Zusammenfassung auf stdout.

import fs from 'node:fs';
import path from 'node:path';
import { RAW, makeTerm, writeAsync, readEvents, termState, diffStates, summarizeDiff, versions } from './lib.mjs';

const OUT = path.join(RAW, 'auswertung');
fs.mkdirSync(OUT, { recursive: true });
const mode = process.argv[2] || 'alle';
const show = (s) => JSON.stringify(s).slice(1, -1);

function logicalLines(term, buffer = term.buffer.active) {
  const out = [];
  for (let y = 0; y < buffer.length; y++) {
    const line = buffer.getLine(y);
    const text = line.translateToString(true);
    if (line.isWrapped && out.length) out[out.length - 1] += text;
    else out.push(text);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------

async function reihenfolge() {
  // Wie ein Vollbildprogramm bzw. ConPTY: Text plus absolute Positionen (Spalte 90, Zeile 9). Umbrüche allein heilt der
  // Reflow; absolute Positionen nicht.
  const A = Array.from({ length: 30 }, (_, i) => `${String(i).padStart(2, '0')} ${'a'.repeat(85)}`).join('\r\n') + '\r\n' +
    '\x1b[2;90HX\x1b[9;1H\x1b[KStatuszeile\x1b[9;80H[rechts]';
  const B = 'Ende';
  const res = {};
  for (const kind of ['headless', 'browser']) {
    const variants = {};
    // Bezug: A ganz verarbeitet, dann die Grösse, dann B
    const ref = makeTerm(kind, { cols: 100, rows: 10 });
    await writeAsync(ref.term, A);
    ref.term.resize(60, 10);
    await writeAsync(ref.term, B);
    const refState = termState(ref.term);
    // 1. wie die Oberfläche heute (fit -> resize sofort)
    const direct = makeTerm(kind, { cols: 100, rows: 10 });
    direct.term.write(A);
    direct.term.resize(60, 10);
    await writeAsync(direct.term, B);
    variants['write(A); resize(); write(B)'] = summarizeDiff(diffStates(refState, termState(direct.term)));
    // 2. an der Stelle der Ausgabe
    const ordered = makeTerm(kind, { cols: 100, rows: 10 });
    ordered.term.write(A);
    ordered.term.write('', () => ordered.term.resize(60, 10));
    await writeAsync(ordered.term, B);
    variants["write(A); write('', () => resize()); write(B)"] = summarizeDiff(diffStates(refState, termState(ordered.term)));
    // 3. Callback von write(A)
    const cb = makeTerm(kind, { cols: 100, rows: 10 });
    cb.term.write(A, () => cb.term.resize(60, 10));
    await writeAsync(cb.term, B);
    variants['write(A, () => resize()); write(B)'] = summarizeDiff(diffStates(refState, termState(cb.term)));
    res[kind] = Object.fromEntries(Object.entries(variants).map(([k, v]) => [k, v.length ? v.slice(0, 4) : 'gleich wie Bezug']));
    console.log(`\n### ${kind}`);
    for (const [k, v] of Object.entries(res[kind])) console.log(`  ${k}: ${Array.isArray(v) ? v.join(' | ').slice(0, 400) : v}`);
  }
  fs.writeFileSync(path.join(OUT, 'groesse-reihenfolge.json'), JSON.stringify(res, null, 2));
}

// ---------------------------------------------------------------------------------------------------------------

async function windowspty() {
  const variants = {
    'windowsPty conpty (THub)': { windowsPty: true },
    'ohne windowsPty': { windowsPty: false },
    'conpty, buildNumber 19041': { windowsPty: false, options: { windowsPty: { backend: 'conpty', buildNumber: 19041 } } },
  };
  const lines = Array.from({ length: 50 }, (_, i) => `Zeile ${String(i).padStart(2, '0')} ${i % 5 === 0 ? 'w'.repeat(70) : ''}`).join('\r\n');
  const steps = [
    ['Start 80x20', null],
    ['Zeilen 20 -> 10', [80, 10]],
    ['Zeilen 10 -> 20', [80, 20]],
    ['Spalten 80 -> 40', [40, 20]],
    ['Spalten 40 -> 80', [80, 20]],
  ];
  const res = {};
  for (const [name, v] of Object.entries(variants)) {
    const { term } = makeTerm('headless', { cols: 80, rows: 20, windowsPty: v.windowsPty, options: v.options });
    await writeAsync(term, lines);
    res[name] = [];
    for (const [label, size] of steps) {
      if (size) term.resize(...size);
      const b = term.buffer.active;
      res[name].push({
        label,
        laenge: b.length,
        baseY: b.baseY,
        cursorY: b.cursorY,
        obersteSichtbare: b.getLine(b.viewportY)?.translateToString(true).slice(0, 12),
        umbrocheneZeilen: Array.from({ length: b.length }, (_, y) => b.getLine(y).isWrapped).filter(Boolean).length,
      });
    }
    term.dispose();
  }
  console.log('\nSchritt | ' + Object.keys(variants).join(' | '));
  for (let i = 0; i < steps.length; i++) {
    console.log(`${steps[i][0]} | ${Object.values(res).map((r) => `Länge ${r[i].laenge}, baseY ${r[i].baseY}, Cursorzeile ${r[i].cursorY}, oben „${r[i].obersteSichtbare}“, umbrochen ${r[i].umbrocheneZeilen}`).join(' | ')}`);
  }
  fs.writeFileSync(path.join(OUT, 'groesse-windowspty.json'), JSON.stringify(res, null, 2));
}

// ---------------------------------------------------------------------------------------------------------------

function stream(name) {
  const ev = readEvents(name);
  const start = ev.find((e) => e.k === 'start');
  return { start, ev, items: ev.filter((e) => e.k === 'o' || e.k === 'r') };
}

/** Spielt eine Aufnahme ab; Grössen an ihrer Stelle oder `early` Stücke zu früh (wie eine Oberfläche, die nachhinkt). */
async function replay(s, kind, { windowsPty = true, early = 0, until = Infinity } = {}) {
  const { term } = makeTerm(kind, { cols: s.start.cols, rows: s.start.rows, windowsPty });
  const items = s.items.filter((e) => e.t <= until);
  // Grössen um `early` Ausgabe-Stücke nach vorne schieben
  const seq = [];
  for (const it of items) {
    if (it.k === 'r' && early > 0) {
      let pos = seq.length;
      let moved = 0;
      while (pos > 0 && moved < early) {
        pos--;
        if (seq[pos].k === 'o') moved++;
      }
      seq.splice(pos, 0, it);
    } else seq.push(it);
  }
  for (const it of seq) {
    if (it.k === 'o') term.write(it.d);
    else term.write('', () => term.resize(it.cols, it.rows));
  }
  await writeAsync(term, '');
  return term;
}

async function aufnahmen() {
  const out = {};
  for (const name of ['pwsh', 'claude-vollbild', 'claude-normal', 'gitbash-less']) {
    const s = stream(name);
    const resizes = s.ev.filter((e) => e.k === 'r');
    const r = { resizes: resizes.map((e) => `${e.cols}x${e.rows} bei ${e.t} ms`) };
    // Was ConPTY nach dem Wechsel schickt
    r.nachWechsel = resizes.map((rz) => {
      const after = s.ev.filter((e) => e.k === 'o' && e.t >= rz.t && e.t < rz.t + 1000);
      const before = s.ev.filter((e) => e.k === 'o' && e.t >= rz.t - 1000 && e.t < rz.t);
      const first = after[0];
      return {
        groesse: `${rz.cols}x${rz.rows}`,
        bytesSekundeVorher: before.reduce((a, e) => a + e.d.length, 0),
        bytesSekundeNachher: after.reduce((a, e) => a + e.d.length, 0),
        ersteAusgabeNachMs: first ? first.t - rz.t : null,
        anfang: first ? show(after.map((e) => e.d).join('').slice(0, 160)) : '',
      };
    });
    // Spiegel (headless) als Bezug
    const mirror = await replay(s, 'headless');
    const ms = termState(mirror);
    const cmp = {};
    const browser = await replay(s, 'browser');
    cmp['Browser-Paket, gleiche Stelle'] = summarizeDiff(diffStates(ms, termState(browser)));
    const noWin = await replay(s, 'headless', { windowsPty: false });
    cmp['ohne windowsPty'] = summarizeDiff(diffStates(ms, termState(noWin)));
    for (const early of [1, 5, 20]) {
      const t = await replay(s, 'headless', { early });
      cmp[`Grösse ${early} Stücke zu früh`] = summarizeDiff(diffStates(ms, termState(t)));
      t.dispose();
    }
    // Zustand kurz vor dem Ende (vor /exit bzw. exit), damit Vollbild noch sichtbar ist
    const lastInput = [...s.ev].reverse().find((e) => e.k === 'i')?.t ?? Infinity;
    const beforeExitM = await replay(s, 'headless', { until: lastInput - 2000 });
    const beforeExitW = await replay(s, 'headless', { windowsPty: false, until: lastInput - 2000 });
    const beforeExitE = await replay(s, 'headless', { early: 5, until: lastInput - 2000 });
    // 1 s nach dem ersten Wechsel: Übergang, bevor das Programm neu zeichnet
    const t1 = resizes[0].t + 1000;
    const soonM = await replay(s, 'headless', { until: t1 });
    for (const early of [1, 5]) {
      const t = await replay(s, 'headless', { early, until: t1 });
      cmp[`1 s nach dem Wechsel: ${early} Stücke zu früh`] = summarizeDiff(diffStates(termState(soonM), termState(t)));
      t.dispose();
    }
    const soonW = await replay(s, 'headless', { windowsPty: false, until: t1 });
    cmp['1 s nach dem Wechsel: ohne windowsPty'] = summarizeDiff(diffStates(termState(soonM), termState(soonW)));
    soonM.dispose();
    soonW.dispose();
    cmp['vor dem Ende: ohne windowsPty'] = summarizeDiff(diffStates(termState(beforeExitM), termState(beforeExitW)));
    cmp['vor dem Ende: 5 Stücke zu früh'] = summarizeDiff(diffStates(termState(beforeExitM), termState(beforeExitE)));
    r.vergleich = Object.fromEntries(Object.entries(cmp).map(([k, v]) => [k, v.length ? v : 'gleich']));
    // Doppelte und fehlende Zeilen
    if (name === 'pwsh') {
      for (const [label, term] of [['Spiegel', mirror], ['ohne windowsPty', noWin]]) {
        const counts = new Map();
        for (const l of logicalLines(term, term.buffer.normal)) {
          const m = l.match(/^(\d{3}) (x*)\s*$/);
          if (m) counts.set(+m[1], (counts.get(+m[1]) || 0) + 1);
        }
        const missing = [];
        const dup = [];
        for (let i = 1; i <= 260; i++) {
          const c = counts.get(i) || 0;
          if (c === 0) missing.push(i);
          if (c > 1) dup.push(`${i}×${c}`);
        }
        r[`Zeilen 001-260 (${label})`] = { fehlen: missing.length, fehlendeBeispiele: missing.slice(0, 10), doppelt: dup.length, doppeltBeispiele: dup.slice(0, 10) };
      }
    }
    if (name.startsWith('claude')) {
      for (const [label, term] of [['Spiegel am Ende', mirror], ['Spiegel vor dem Ende', beforeExitM]]) {
        const text = logicalLines(term, term.buffer.normal).join('\n') + '\n' + (term.buffer.active.type === 'alternate' ? logicalLines(term, term.buffer.alternate).join('\n') : '');
        const count = (re) => (text.match(re) || []).length;
        r[`Vorkommen (${label}, ${term.buffer.active.type})`] = {
          'Überschrift der Antwort': count(/Überschrift der Antwort/g),
          'Punkt Nummer 7 ': count(/Punkt Nummer 7 /g),
          'Absatz 3:': count(/Absatz 3:/g),
          'ENDE-DER-ANTWORT': count(/ENDE-DER-ANTWORT/g),
          'MARKER-MAIN': count(/MARKER-MAIN Bitte/g),
          'auto mode on': count(/auto mode on/g),
          Trennlinien: count(/^─{20,}/gm),
        };
      }
    }
    for (const t of [mirror, browser, noWin, beforeExitM, beforeExitW, beforeExitE]) t.dispose();
    out[name] = r;
    console.log(`\n### ${name}: ${r.resizes.join(', ')}`);
    for (const n of r.nachWechsel) console.log(`  nach ${n.groesse}: erste Ausgabe nach ${n.ersteAusgabeNachMs} ms, Bytes 1 s vorher/nachher ${n.bytesSekundeVorher}/${n.bytesSekundeNachher}, Anfang „${n.anfang}“`);
    for (const [k, v] of Object.entries(r.vergleich)) console.log(`  ${k}: ${Array.isArray(v) ? v.join(' | ').slice(0, 500) : v}`);
    for (const [k, v] of Object.entries(r)) if (k.startsWith('Zeilen') || k.startsWith('Vorkommen')) console.log(`  ${k}: ${JSON.stringify(v)}`);
  }
  fs.writeFileSync(path.join(OUT, 'groesse-aufnahmen.json'), JSON.stringify(out, null, 2));
}

console.log(JSON.stringify(versions()));
if (mode === 'reihenfolge' || mode === 'alle') await reihenfolge();
if (mode === 'windowspty' || mode === 'alle') await windowspty();
if (mode === 'aufnahmen' || mode === 'alle') await aufnahmen();
