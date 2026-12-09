// Bild aus dem Spiegel (Ticket 59, Frage „Bild“).
//
// Aufruf: node bild.mjs [aufnahmen|eigenschaften|rest|alle]
//   aufnahmen      Für jede Aufnahme (aufnahme.mjs, Antworten durch den Spiegel) an vielen Stellen mitten in der Ausgabe
//                  ein Bild machen, ein zweites Terminal daraus aufbauen, den Rest nachschieben und am Ende mit dem
//                  Spiegel vergleichen, der alles bekommen hat (Zellen samt Farben und Attributen, Cursor, Modi, Puffer,
//                  Scrollback). Drei Stufen: nur Serialisierer, plus öffentliche Verfolgung, plus interne Felder.
//   eigenschaften  Je Eigenschaft (versteckter Cursor, Cursorform, Scrollbereich …) ein kleiner Fall: Zustand setzen, Bild,
//                  Rest, der den Zustand sichtbar macht; Vergleich wie oben. Ergibt die Tabelle „Eigenschaft | im
//                  Serialisierer | wie ergänzt“.
//   rest           Prüft incompleteTail/incompleteUtf8: feste Fälle und zufällige Schnitte in den Aufnahmen gegen den
//                  internen Zustand des Parsers von xterm.js; zählt Stücke von node-pty, die mitten in einer Sequenz enden.
// Ergebnisse: SPIKE_DIR\auswertung\bild-*.json und eine Zusammenfassung auf stdout.

import fs from 'node:fs';
import path from 'node:path';
import {
  RAW, makeTerm, writeAsync, readEvents, termState, diffStates, summarizeDiff, trackExtras, makeImage,
  incompleteTail, incompleteUtf8, PARSER_STATES, versions,
} from './lib.mjs';

const OUT = path.join(RAW, 'auswertung');
fs.mkdirSync(OUT, { recursive: true });
const mode = process.argv[2] || 'alle';
const LEVELS = ['serializer', 'oeffentlich', 'intern'];

// ---------------------------------------------------------------------------------------------------------------
// Aufnahmen

/** Ausgabe und Grössen einer Aufnahme mit Positionen im Gesamttext. */
function stream(name) {
  const ev = readEvents(name);
  const start = ev.find((e) => e.k === 'start');
  const items = [];
  let off = 0;
  for (const e of ev) {
    if (e.k === 'o') {
      items.push({ type: 'o', d: e.d, off, t: e.t });
      off += e.d.length;
    } else if (e.k === 'r') items.push({ type: 'r', cols: e.cols, rows: e.rows, off, t: e.t });
  }
  return { start, items, total: off, text: items.filter((i) => i.type === 'o').map((i) => i.d).join('') };
}

/** Schreibt die Ausgabe von `from` bis `to` (Positionen im Gesamttext) samt Grössen an ihrer Stelle. */
function feed(term, s, from, to) {
  // Eine Grösse genau an einer Schnittstelle gehört zum Rest (das Bild entsteht vorher).
  for (const it of s.items) {
    if (it.type === 'r') {
      if (it.off >= from && (it.off < to || to === s.total)) term.write('', () => term.resize(it.cols, it.rows));
      continue;
    }
    const a = Math.max(from, it.off);
    const b = Math.min(to, it.off + it.d.length);
    if (b > a) term.write(it.d.slice(a - it.off, b - it.off));
  }
  return writeAsync(term, '');
}

function cutPoints(s, n = 24) {
  const pts = new Set();
  // gleichmässig verteilt, auf Grenzen der Stücke
  const outs = s.items.filter((i) => i.type === 'o');
  for (let k = 1; k <= n / 2; k++) {
    const it = outs[Math.floor((k / (n / 2 + 1)) * outs.length)];
    if (it) pts.add(it.off);
  }
  // zufällig mitten in den Text (fester Startwert, damit Läufe gleich bleiben)
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let k = 0; k < n / 2; k++) pts.add(1 + Math.floor(rnd() * (s.total - 2)));
  // gezielt mitten in Sequenzen: CSI, OSC, DCS, und direkt nach einem hohen Surrogat
  const tx = s.text;
  const target = (re, label) => {
    const m = [...tx.matchAll(re)];
    if (m.length) {
      const pick = m[Math.floor(m.length / 2)];
      pts.add(pick.index + Math.max(1, Math.floor(pick[0].length / 2)));
      return label;
    }
    return null;
  };
  const targets = [
    target(/\x1b\[[0-9;?]{3,}[A-Za-z]/g, 'CSI'),
    target(/\x1b\][^\x07\x1b]{4,}(\x07|\x1b\\)/g, 'OSC'),
    target(/\x1bP[^\x1b]{2,}\x1b\\/g, 'DCS'),
  ].filter(Boolean);
  const sur = tx.search(/[\ud800-\udbff][\udc00-\udfff]/);
  if (sur >= 0) {
    pts.add(sur + 1);
    targets.push('Surrogat');
  }
  return { points: [...pts].filter((p) => p > 0 && p < s.total).sort((a, b) => a - b), targets };
}

async function guestFrom(image, size, s, cut, kind) {
  const { term } = makeTerm(kind, size);
  term.write(image);
  await feed(term, s, cut, s.total);
  return term;
}

async function checkRecording(name) {
  const s = stream(name);
  const size = { cols: s.start.cols, rows: s.start.rows };
  const ref = makeTerm('headless', size);
  await feed(ref.term, s, 0, s.total);
  const refState = termState(ref.term);
  const { points, targets } = cutPoints(s);
  const mirror = makeTerm('headless', size);
  const extras = trackExtras(mirror.term);
  const results = [];
  let done = 0;
  for (const cut of points) {
    // Spiegel bis zur Stelle (Grössen genau an der Stelle gehören zum Rest)
    await feed(mirror.term, s, done, cut);
    done = cut;
    const { tail, state } = incompleteTail(s.text.slice(0, cut));
    const mirrorState = termState(mirror.term);
    const row = { cut, at: `${((cut / s.total) * 100).toFixed(1)} %`, parser: mirrorState.intern.parserState, tailState: state, tail: JSON.stringify(tail).slice(0, 40), buffer: mirrorState.activeBuffer, levels: {} };
    const t0 = performance.now();
    const images = Object.fromEntries(LEVELS.map((l) => [l, makeImage(mirror.term, mirror.ser, { level: l, extras, tail })]));
    row.imageMs = +(performance.now() - t0).toFixed(1);
    row.imageBytes = Buffer.byteLength(images.intern);
    const curSize = { cols: mirror.term.cols, rows: mirror.term.rows };
    for (const level of LEVELS) {
      const g = await guestFrom(images[level], curSize, s, cut, 'headless');
      row.levels[level] = summarizeDiff(diffStates(refState, termState(g)));
      g.dispose();
    }
    // Bild allein (ohne Rest) gegen den Spiegel an der Stelle: zeigt, was im Moment des Bilds fehlt, auch wenn der Rest
    // es später überschreibt (etwa die Mauskodierung, die Claude erst beim Beenden ausschaltet).
    for (const level of ['serializer', 'intern']) {
      const { term: g0 } = makeTerm('headless', curSize);
      await writeAsync(g0, images[level]);
      row.levels[`Bild allein: ${level}`] = summarizeDiff(diffStates(mirrorState, termState(g0)));
      g0.dispose();
    }
    // Mit Rest im Browser-Paket wie beim Gast
    const g2 = await guestFrom(images.intern, curSize, s, cut, 'browser');
    row.levels['intern, Browser-Paket'] = summarizeDiff(diffStates(refState, termState(g2)));
    g2.dispose();
    // Ohne den angefangenen Rest
    const noTail = makeImage(mirror.term, mirror.ser, { level: 'intern', extras, tail: '' });
    if (tail) {
      const g3 = await guestFrom(noTail, curSize, s, cut, 'headless');
      row.levels['intern ohne Rest'] = summarizeDiff(diffStates(refState, termState(g3)));
      g3.dispose();
    }
    results.push(row);
  }
  mirror.term.dispose();
  ref.term.dispose();
  return { name, total: s.total, chunks: s.items.filter((i) => i.type === 'o').length, resizes: s.items.filter((i) => i.type === 'r').length, targets, results };
}

async function aufnahmen() {
  const dir = path.join(RAW, 'aufnahmen');
  const names = fs.readdirSync(dir).filter((n) => !/-keine|-farben|-inbox|^startzeit-/.test(n));
  const all = [];
  for (const name of names) {
    const r = await checkRecording(name);
    all.push(r);
    const count = (level) => r.results.filter((x) => x.levels[level] && x.levels[level].length === 0).length;
    console.log(`\n### ${name}: ${r.total} Zeichen in ${r.chunks} Stücken, ${r.resizes} Grössenwechsel, ${r.results.length} Schnitte (gezielt: ${r.targets.join(', ') || '–'})`);
    for (const level of ['Bild allein: serializer', 'Bild allein: intern', ...LEVELS, 'intern, Browser-Paket', 'intern ohne Rest']) {
      const rows = r.results.filter((x) => x.levels[level]);
      if (!rows.length) continue;
      const agg = {};
      for (const x of rows) for (const d of x.levels[level]) {
        const k = d.split(':')[0];
        agg[k] = (agg[k] || 0) + 1;
      }
      console.log(`  ${level}: ${count(level)}/${rows.length} gleich${Object.keys(agg).length ? `; Abweichungen (Schnitte): ${Object.entries(agg).map(([k, v]) => `${k} ${v}`).join(', ')}` : ''}`);
    }
    const sizes = r.results.map((x) => x.imageBytes);
    const ms = r.results.map((x) => x.imageMs);
    console.log(`  Bild: ${Math.min(...sizes)} bis ${Math.max(...sizes)} Bytes, ${Math.min(...ms)} bis ${Math.max(...ms)} ms`);
  }
  fs.writeFileSync(path.join(OUT, 'bild-aufnahmen.json'), JSON.stringify(all, null, 2));
}

// ---------------------------------------------------------------------------------------------------------------
// Eigenschaften einzeln

const ESC = '\x1b';
const ST = '\x1b\\';
const COLS = 40;
const ROWS = 12;

/** [Name, Ausgabe bis zum Bild, Rest, der den Zustand zeigt] */
const PROPS = [
  ['Zellen, Farben, Attribute', `${ESC}[1;31mrot fett${ESC}[0m ${ESC}[3;4;38;5;208mkursiv${ESC}[0m ${ESC}[48;2;10;20;30;7mRGB invers${ESC}[0m`, ' weiter'],
  ['aktuelle Farbe (SGR offen)', `${ESC}[32mgrün`, ' noch grün'],
  ['Scrollback', Array.from({ length: 40 }, (_, i) => `Zeile ${i}`).join('\r\n'), '\r\nneu'],
  ['umbrochene Zeile', 'x'.repeat(COLS + 10), ' weiter'],
  ['Vollbild-Puffer aktiv', `normal\r\n${ESC}[?1049h${ESC}[HVollbild${ESC}[5;5Hmitte`, 'X'],
  ['Rückkehr aus Vollbild (Cursor von ?1049)', `a\r\nbc${ESC}[?1049h${ESC}[HVollbild`, `${ESC}[?1049lX`],
  ['Rückkehr aus Vollbild, Farbe im Vollbild offen', `a\r\n${ESC}[?1049h${ESC}[H${ESC}[35mVoll`, `${ESC}[?1049lnach`],
  ['Vollbild-Puffer, Grundfarbe vor offener Farbe', `a\r\n${ESC}[?1049h${ESC}[Hplain${ESC}[35m`, 'x'],
  ['versteckter Cursor ?25l', `${ESC}[?25ltext`, 'mehr'],
  ['Cursorform DECSCUSR', `${ESC}[5 qtext`, 'mehr'],
  ['Cursor blinkt ?12l', `${ESC}[?12ltext`, 'mehr'],
  ['Scrollbereich DECSTBM', `${Array.from({ length: ROWS }, (_, i) => `L${i}`).join('\r\n')}${ESC}[3;8r${ESC}[8;1H`, '\n\n\nX'],
  ['gespeicherter Cursor ESC 7', `${ESC}[3;7H${ESC}[33m${ESC}7${ESC}[0m${ESC}[1;1Htext`, `${ESC}8gelb?`],
  ['gespeicherter Cursor CSI s', `${ESC}[4;9H${ESC}[s${ESC}[1;1Htext`, `${ESC}[uX`],
  ['offener OSC-8-Link', `vor ${ESC}]8;;https://example.com/a${ST}Link`, `text${ESC}]8;;${ST} nach`],
  ['OSC-8-Links in Zellen', `vor ${ESC}]8;;https://example.com/b${ST}Link${ESC}]8;;${ST} nach`, ' weiter'],
  ['Unterstreichung Art und Farbe', `${ESC}[4:3m${ESC}[58:2::255:0:0mgewellt${ESC}[0m`, ' weiter'],
  ['Mausprotokoll ?1003', `${ESC}[?1003h`, 'x'],
  ['Mauskodierung ?1006', `${ESC}[?1000h${ESC}[?1006h`, 'x'],
  ['Mauskodierung ?1016', `${ESC}[?1000h${ESC}[?1016h`, 'x'],
  ['Bracketed Paste ?2004', `${ESC}[?2004h`, 'x'],
  ['Fokusmeldungen ?1004', `${ESC}[?1004h`, 'x'],
  ['synchronisierte Ausgabe ?2026', `${ESC}[?2026hteil`, 'x'],
  ['Anwendungs-Cursortasten ?1', `${ESC}[?1h`, 'x'],
  ['Anwendungs-Ziffernblock ESC =', `${ESC}=`, 'x'],
  ['Einfügemodus IRM 4h', `abc${ESC}[1G${ESC}[4h`, 'X'],
  ['Zeilenumbruch aus ?7l', `${ESC}[?7l`, 'y'.repeat(COLS + 5)],
  ['Origin-Modus ?6h', `${ESC}[3;8r${ESC}[?6h${ESC}[2;2H`, 'X'],
  ['Zeichensatz G0 ESC ( 0', `${ESC}(0lqk`, 'lqk'],
  ['Zeichensatz G1 mit SO', `${ESC})0\x0elqk`, 'lqk'],
  ['Tabstopps HTS/TBC', `${ESC}[3g${ESC}[1;6H${ESC}H${ESC}[1;1H`, '\tX'],
  ['Fenstertitel OSC 2', `${ESC}]2;Titel${ST}text`, 'x'],
  ['angefangener Umbruch (letzte Spalte)', 'z'.repeat(COLS), 'Y'],
  ['angefangener Umbruch, Inhalt darunter', `oben\r\nmitte\r\nunten${ESC}[2;1H${'z'.repeat(COLS)}`, 'Y'],
  ['Tastatur kitty CSI >1u', `${ESC}[>1u`, 'x'],
  ['win32-input-mode ?9001h', `${ESC}[?9001h`, 'x'],
  ['Kombinationszeichen geteilt', 'e', '́x'],
  ['Bild mitten in CSI', `abc${ESC}[3`, '1mrot'],
  ['Bild mitten in CSI mit C0 darin', `a${ESC}[1\n`, '2mX'],
  ['Bild mitten in OSC 8', `${ESC}]8;;https://exa`, `mple.com${ST}Link${ESC}]8;;${ST}`],
  ['Bild mitten in OSC (ESC des ST)', `${ESC}]2;Titel${ESC}`, '\\x'],
  ['Bild mitten in DCS (DECRQSS)', `x${ESC}P$q`, `m${ST}y`],
  ['Bild mitten in ESC ( 0', `${ESC}(`, '0lqk'],
  ['Bild mitten in UTF-16 (Surrogat)', 'a\ud83c', '\udf89b'],
];

async function propCase([name, before, after], kind = 'headless') {
  const size = { cols: COLS, rows: ROWS };
  // Wie THub: cursorBlink an (TerminalView); ?12l schaltet es aus.
  size.options = { cursorBlink: true };
  const ref = makeTerm(kind, size);
  let titleRef = '';
  ref.term.onTitleChange((t) => (titleRef = t));
  await writeAsync(ref.term, before + after);
  const refState = termState(ref.term, { title: titleRef });
  const m = makeTerm(kind, size);
  const extras = trackExtras(m.term);
  await writeAsync(m.term, before);
  const { tail } = incompleteTail(before);
  const out = { name };
  for (const level of [...LEVELS, 'intern ohne Rest']) {
    const image = makeImage(m.term, m.ser, { level: level === 'intern ohne Rest' ? 'intern' : level, extras, tail: level === 'intern ohne Rest' ? '' : tail });
    const g = makeTerm(kind, size);
    let titleG = '';
    g.term.onTitleChange((t) => (titleG = t));
    await writeAsync(g.term, image);
    await writeAsync(g.term, after);
    const d = summarizeDiff(diffStates(refState, termState(g.term, { title: titleG })));
    out[level] = d.length ? d.join('; ') : 'gleich';
    g.term.dispose();
  }
  out.tail = JSON.stringify(tail);
  return out;
}

async function utf8Case() {
  // Der Spiegel bekäme Bytes statt Text: Bild mitten in einem UTF-8-Zeichen aus mehreren Bytes.
  const size = { cols: COLS, rows: ROWS };
  const bytes = Buffer.from('Grüsse 🎉 日本', 'utf8');
  const res = [];
  for (let cut = 1; cut < bytes.length; cut++) {
    const ref = makeTerm('headless', size);
    await writeAsync(ref.term, new Uint8Array(bytes));
    const m = makeTerm('headless', size);
    await writeAsync(m.term, new Uint8Array(bytes.subarray(0, cut)));
    const pending = incompleteUtf8(bytes.subarray(0, cut));
    const image = makeImage(m.term, m.ser, { level: 'intern', extras: {} });
    const withTail = makeTerm('headless', size);
    await writeAsync(withTail.term, image);
    await writeAsync(withTail.term, new Uint8Array(bytes.subarray(cut - pending)));
    const without = makeTerm('headless', size);
    await writeAsync(without.term, image);
    await writeAsync(without.term, new Uint8Array(bytes.subarray(cut)));
    const rs = termState(ref.term);
    res.push({ cut, pending, mitRest: diffStates(rs, termState(withTail.term)), ohneRest: diffStates(rs, termState(without.term)) });
  }
  const mid = res.filter((r) => r.pending > 0);
  return {
    schnitte: res.length,
    mittenImZeichen: mid.length,
    gleichMitRest: res.filter((r) => Object.keys(r.mitRest).length === 0).length,
    gleichOhneRestMitten: mid.filter((r) => Object.keys(r.ohneRest).length === 0).length,
  };
}

async function eigenschaften() {
  const rows = [];
  for (const p of PROPS) rows.push(await propCase(p));
  const browser = [];
  for (const p of PROPS) browser.push(await propCase(p, 'browser'));
  console.log('\nEigenschaft | nur Serialisierer | + öffentlich verfolgt | + interne Felder | intern ohne Rest | Rest');
  for (const r of rows) console.log(`${r.name} | ${r.serializer} | ${r.oeffentlich} | ${r.intern} | ${r['intern ohne Rest']} | ${r.tail}`);
  const differ = browser.filter((b, i) => b.intern !== rows[i].intern);
  console.log(`\nBrowser-Paket statt headless: ${differ.length ? differ.map((b) => `${b.name}: ${b.intern}`).join('; ') : 'gleiche Ergebnisse'}`);
  const utf8 = await utf8Case();
  console.log(`\nUTF-8 als Bytes: ${JSON.stringify(utf8)}`);
  fs.writeFileSync(path.join(OUT, 'bild-eigenschaften.json'), JSON.stringify({ headless: rows, browser, utf8 }, null, 2));
}

// ---------------------------------------------------------------------------------------------------------------
// Angefangener Rest

const TAIL_CASES = [
  ['abc', ''],
  ['abc\x1b', '\x1b'],
  ['abc\x1b[', '\x1b['],
  ['abc\x1b[12;3', '\x1b[12;3'],
  ['abc\x1b[?25', '\x1b[?25'],
  ['abc\x1b[1 ', '\x1b[1 '],
  ['abc\x1b[1\n2', '\x1b[12'],
  ['abc\x1b[31mX', ''],
  ['x\x1b]0;Titel', '\x1b]0;Titel'],
  ['x\x1b]0;Titel\x1b', '\x1b'],
  ['x\x1b]0;Titel\x07', ''],
  ['x\x1b]8;;https://a.b/c', '\x1b]8;;https://a.b/c'],
  ['x\x1bP$q', '\x1bP$q'],
  ['x\x1bP$qm', '\x1bP$qm'],
  ['x\x1bP$qm\x1b\\', ''],
  ['x\x1b(', '\x1b('],
  ['x\x1b(0', ''],
  ['x\x1b_apc daten', '\x1b_apc daten'],
  ['x\x9b31', '\x9b31'],
  ['x\x1b[31\x18', ''],
  ['a\ud83c', '\ud83c'],
  ['a🎉', ''],
  ['a\x1b[3\ud83c', '\x1b[3\ud83c'],
  ['ä日本', ''],
];

async function rest() {
  let ok = 0;
  const fails = [];
  for (const [input, want] of TAIL_CASES) {
    const got = incompleteTail(input).tail;
    if (got === want) ok++;
    else fails.push({ input: JSON.stringify(input), want: JSON.stringify(want), got: JSON.stringify(got) });
  }
  console.log(`Feste Fälle: ${ok}/${TAIL_CASES.length} richtig${fails.length ? ` – falsch: ${JSON.stringify(fails)}` : ''}`);
  // UTF-8
  const u8 = Buffer.from('aä日🎉', 'utf8'); // 1 + 2 + 3 + 4 Bytes
  const want8 = [0, 0, 1, 0, 1, 2, 0, 1, 2, 3, 0];
  const got8 = Array.from({ length: u8.length + 1 }, (_, i) => incompleteUtf8(u8.subarray(0, i)));
  console.log(`UTF-8: ${JSON.stringify(got8) === JSON.stringify(want8) ? 'richtig' : `falsch ${JSON.stringify(got8)}`} (${JSON.stringify(got8)})`);

  // Gegen den Parser von xterm.js: zufällige Schnitte in allen Aufnahmen
  const dir = path.join(RAW, 'aufnahmen');
  const summary = [];
  for (const name of fs.readdirSync(dir).filter((n) => !n.startsWith('startzeit-'))) {
    const s = stream(name);
    let seed = 777;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    const cuts = [...new Set(Array.from({ length: 400 }, () => 1 + Math.floor(rnd() * (s.total - 1))))].sort((a, b) => a - b);
    // Grenzen der Stücke von node-pty
    const bounds = s.items.filter((i) => i.type === 'o').map((i) => i.off + i.d.length);
    const t = makeTerm('headless', { cols: s.start.cols, rows: s.start.rows });
    const ih = t.term._core._inputHandler;
    let pos = 0;
    let agree = 0;
    let incomplete = 0;
    const disagree = [];
    for (const cut of cuts) {
      t.term.write(s.text.slice(pos, cut));
      pos = cut;
      await writeAsync(t.term, '');
      const xtermIncomplete = ih._parser.currentState !== 0 || ih._stringDecoder._interim !== 0;
      const r = incompleteTail(s.text.slice(0, cut));
      const mine = r.tail !== '';
      if (xtermIncomplete) incomplete++;
      if (mine === xtermIncomplete) agree++;
      else if (disagree.length < 3) disagree.push({ cut, xterm: PARSER_STATES[ih._parser.currentState], mine: r.state, near: JSON.stringify(s.text.slice(cut - 20, cut)) });
    }
    t.term.dispose();
    let midChunk = 0;
    for (const b of bounds.slice(0, -1)) if (incompleteTail(s.text.slice(0, b)).tail) midChunk++;
    summary.push({ name, zeichen: s.total, schnitte: cuts.length, mittenInSequenz: incomplete, uebereinstimmung: agree, abweichungen: disagree, stueckgrenzen: bounds.length - 1, stueckgrenzenMitten: midChunk });
    console.log(`${name}: ${agree}/${cuts.length} Schnitte wie xterm.js (davon ${incomplete} mitten in einer Sequenz); Stücke von node-pty, die mitten in einer Sequenz enden: ${midChunk}/${bounds.length - 1}${disagree.length ? ` – ${JSON.stringify(disagree)}` : ''}`);
  }
  fs.writeFileSync(path.join(OUT, 'bild-rest.json'), JSON.stringify({ faelle: { ok, total: TAIL_CASES.length, fails }, utf8: got8, aufnahmen: summary }, null, 2));
}

console.log(JSON.stringify(versions()));
if (mode === 'rest' || mode === 'alle') await rest();
if (mode === 'eigenschaften' || mode === 'alle') await eigenschaften();
if (mode === 'aufnahmen' || mode === 'alle') await aufnahmen();
