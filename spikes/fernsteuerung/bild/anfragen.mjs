// Anfragen an das Terminal (Ticket 59, Fragen „Anfragen an das Terminal“ und „Anfragen unterdrücken“).
//
// Aufruf: node anfragen.mjs [aufnahmen|antworten|unterdruecken|alle]
//   aufnahmen      In jeder Aufnahme (aufnahme.mjs) die Anfragen in der rohen Ausgabe erkennen, mit Zeit, wer sie stellt
//                  (Start der ConPTY, Shell, Claude) und welche Antwort der Spiegel gab; dazu Einstellungen (Modi,
//                  Cursor, Links …) und was ohne Antworten passiert (Wartezeiten).
//   antworten      Jede bekannte Anfrage an @xterm/headless und an das Browser-Paket @xterm/xterm (ohne open()):
//                  Was kommt über onData/onBinary zurück? Dazu der Spiegel mit eigenen Farbantworten.
//   unterdruecken  Ein xterm.js mit suppressAnswers(): Kommt auf die Anfragen noch etwas heraus, und gehen Tastatur
//                  (input), Einfügen (paste), Mausmeldungen und Fokusmeldungen weiter?
// Ergebnisse: SPIKE_DIR\auswertung\anfragen-*.json und eine Zusammenfassung auf stdout.

import fs from 'node:fs';
import path from 'node:path';
import {
  RAW, makeTerm, writeAsync, readEvents, scan, queryName, settingNames, suppressAnswers, answerColors, THEMES, versions,
} from './lib.mjs';

const OUT = path.join(RAW, 'auswertung');
fs.mkdirSync(OUT, { recursive: true });
const mode = process.argv[2] || 'alle';
const show = (s) => JSON.stringify(s).slice(1, -1);

// ---------------------------------------------------------------------------------------------------------------
// Aufnahmen

function analyse(name) {
  const ev = readEvents(name);
  const start = ev.find((e) => e.k === 'start');
  const outs = ev.filter((e) => e.k === 'o');
  const text = outs.map((e) => e.d).join('');
  const offsets = [];
  let off = 0;
  for (const e of outs) {
    offsets.push({ off, t: e.t });
    off += e.d.length;
  }
  const timeAt = (pos) => {
    let lo = 0;
    let hi = offsets.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (offsets[mid].off <= pos) lo = mid;
      else hi = mid - 1;
    }
    return offsets[lo]?.t ?? 0;
  };
  // Wer spricht? Vor der ersten Ausgabe des Programms (Text) gilt die Ausgabe als Start der ConPTY.
  const firstInput = ev.find((e) => e.k === 'i')?.t ?? Infinity;
  const queries = [];
  const settings = {};
  scan(text, (s) => {
    const q = queryName(s);
    const t = timeAt(s.start);
    if (q) queries.push({ t, name: q, raw: show(text.slice(s.start, s.end)), phase: t < firstInput ? 'Start' : 'Betrieb' });
    const st = settingNames(s);
    if (st) for (const n of st) settings[n] = (settings[n] || 0) + 1;
  });
  const answers = ev.filter((e) => e.k === 'a' || e.k === 'unbeantwortet').map((e) => ({ t: e.t, k: e.k, who: e.who, d: show(e.d) }));
  const steps = ev.filter((e) => e.k === 'step').map((e) => ({ t: e.t, msg: e.msg }));
  // Lücken in der Ausgabe nach einer Anfrage (Warten auf eine Antwort)
  const gaps = queries.map((q) => {
    const next = outs.find((e) => e.t > q.t + 1);
    return { ...q, naechsteAusgabeNachMs: next ? next.t - q.t : null };
  });
  return { name, answerMode: start?.answer, useConptyDll: start?.useConptyDll, bytes: text.length, chunks: outs.length, queries: gaps, answers, settings, steps };
}

function aufnahmen() {
  const dir = path.join(RAW, 'aufnahmen');
  const all = [];
  for (const name of fs.readdirSync(dir).filter((n) => !n.startsWith('startzeit-')).sort()) {
    const r = analyse(name);
    all.push(r);
    console.log(`\n### ${name} (Antworten: ${r.answerMode}, ${r.bytes} Zeichen, ${r.chunks} Stücke)`);
    for (const st of r.steps) if (/Prompt|bereit|offen/.test(st.msg)) console.log(`  ${st.msg}`);
    const byName = {};
    for (const q of r.queries) {
      const k = `${q.phase}: ${q.name}`;
      byName[k] ??= { n: 0, first: q.t, raw: q.raw, gaps: [] };
      byName[k].n++;
      if (q.naechsteAusgabeNachMs !== null) byName[k].gaps.push(q.naechsteAusgabeNachMs);
    }
    for (const [k, v] of Object.entries(byName)) console.log(`  ${k} ×${v.n} (zuerst bei ${v.first} ms: ${v.raw}; nächste Ausgabe danach: ${v.gaps.slice(0, 4).join(', ')} ms)`);
    const ans = {};
    for (const a of r.answers) {
      const k = `${a.k === 'a' ? 'Antwort' : 'unbeantwortet'} (${a.who}): ${a.d.replace(/\d+;\d+R$/, 'Z;SR')}`;
      ans[k] = (ans[k] || 0) + 1;
    }
    for (const [k, v] of Object.entries(ans)) console.log(`  ${k} ×${v}`);
    const top = Object.entries(r.settings).sort((a, b) => b[1] - a[1]);
    console.log(`  Einstellungen: ${top.map(([k, v]) => `${k}×${v}`).join(', ')}`);
  }
  fs.writeFileSync(path.join(OUT, 'anfragen-aufnahmen.json'), JSON.stringify(all, null, 2));
}

// ---------------------------------------------------------------------------------------------------------------
// Antworten von headless und Browser-Paket

const ESC = '\x1b';
const ST = '\x1b\\';
export const QUERIES = [
  ['DA1', `${ESC}[c`],
  ['DA2', `${ESC}[>c`],
  ['DA3', `${ESC}[=c`],
  ['DSR 5 (Status)', `${ESC}[5n`],
  ['DSR 6 (CPR, Cursor)', `${ESC}[6n`],
  ['DECXCPR', `${ESC}[?6n`],
  ['DECRQM 4 (IRM)', `${ESC}[4$p`],
  ['DECRQM ?1', `${ESC}[?1$p`],
  ['DECRQM ?25', `${ESC}[?25$p`],
  ['DECRQM ?1004', `${ESC}[?1004$p`],
  ['DECRQM ?1006', `${ESC}[?1006$p`],
  ['DECRQM ?1049', `${ESC}[?1049$p`],
  ['DECRQM ?2004', `${ESC}[?2004$p`],
  ['DECRQM ?2026', `${ESC}[?2026$p`],
  ['DECRQM ?2027', `${ESC}[?2027$p`],
  ['DECRQM ?2031', `${ESC}[?2031$p`],
  ['DECRQM ?9001', `${ESC}[?9001$p`],
  ['XTVERSION', `${ESC}[>0q`],
  ['Kitty-Tastatur ?u', `${ESC}[?u`],
  ['XTWINOPS 11 (Zustand)', `${ESC}[11t`],
  ['XTWINOPS 13 (Lage)', `${ESC}[13t`],
  ['XTWINOPS 14 (Pixel Fenster)', `${ESC}[14t`],
  ['XTWINOPS 16 (Pixel Zelle)', `${ESC}[16t`],
  ['XTWINOPS 18 (Zeichen)', `${ESC}[18t`],
  ['XTWINOPS 19 (Bildschirm)', `${ESC}[19t`],
  ['XTWINOPS 21 (Titel)', `${ESC}[21t`],
  ['DECRQSS m (SGR)', `${ESC}P$qm${ST}`],
  ['DECRQSS r (DECSTBM)', `${ESC}P$qr${ST}`],
  ['DECRQSS " q (DECSCUSR)', `${ESC}P$q q${ST}`],
  ['DECRQSS "p (DECSCL)', `${ESC}P$q"p${ST}`],
  ['XTGETTCAP TN', `${ESC}P+q544e${ST}`],
  ['OSC 4;1 (Palette)', `${ESC}]4;1;?\x07`],
  ['OSC 4;196 (Palette)', `${ESC}]4;196;?${ST}`],
  ['OSC 10 (Vordergrund)', `${ESC}]10;?${ST}`],
  ['OSC 11 (Hintergrund)', `${ESC}]11;?${ST}`],
  ['OSC 12 (Cursor)', `${ESC}]12;?\x07`],
  ['OSC 52 (Zwischenablage)', `${ESC}]52;c;?\x07`],
  ['OSC 7501', `${ESC}]7501;?\x07`],
  ['DECID (ESC Z)', `${ESC}Z`],
  ['ENQ', '\x05'],
  ['DSR ?996 (Farbschema)', `${ESC}[?996n`],
  ['XTQMODKEYS', `${ESC}[?4m`],
];

async function answersOf(kind, query, { suppress = false, colors = false } = {}) {
  const { term } = makeTerm(kind, { cols: 80, rows: 24 });
  const got = [];
  if (suppress) suppressAnswers(term);
  if (colors) answerColors(term, THEMES.dark, (d) => got.push(d));
  term.onData((d) => got.push(d));
  term.onBinary((d) => got.push(`[binär]${d}`));
  // Etwas Inhalt, damit der Cursor nicht oben links steht (CPR) und Modi gesetzt sind (DECRQM).
  await writeAsync(term, `abc\r\n12345${ESC}[?2004h${ESC}[?1004h`);
  // Das Browser-Paket meldet beim Einschalten von ?1004 sofort den Fokus (ohne open(): ESC[O); das ist keine Antwort.
  got.length = 0;
  await writeAsync(term, query);
  term.dispose();
  return got.join('');
}

async function antworten() {
  const rows = [];
  for (const [name, q] of QUERIES) {
    const headless = await answersOf('headless', q);
    const browser = await answersOf('browser', q);
    const mirror = await answersOf('headless', q, { colors: true });
    rows.push({ name, query: show(q), headless: show(headless) || '–', browser: show(browser) || '–', spiegelMitFarben: show(mirror) || '–' });
  }
  console.log('\nAnfrage | @xterm/headless | @xterm/xterm ohne open() | Spiegel (headless + Farben)');
  for (const r of rows) console.log(`${r.name} | ${r.headless} | ${r.browser} | ${r.spiegelMitFarben}`);
  fs.writeFileSync(path.join(OUT, 'anfragen-antworten.json'), JSON.stringify(rows, null, 2));
}

// ---------------------------------------------------------------------------------------------------------------
// Unterdrücken

async function unterdruecken() {
  const result = {};
  for (const kind of ['browser', 'headless']) {
    const leaks = [];
    for (const [name, q] of QUERIES) {
      const got = await answersOf(kind, q, { suppress: true });
      if (got) leaks.push(`${name}: ${show(got)}`);
    }
    // Echte Eingaben mit unterdrückten Antworten, nachdem das Programm die Modi wie Claude gesetzt hat.
    const { term } = makeTerm(kind, { cols: 80, rows: 24 });
    suppressAnswers(term);
    const out = [];
    term.onData((d) => out.push(['data', d]));
    term.onBinary((d) => out.push(['binary', d]));
    await writeAsync(term, `${ESC}[?1h${ESC}[?2004h${ESC}[?1004h${ESC}[?1000h${ESC}[?1002h${ESC}[?1003h${ESC}[?1006h`);
    const take = () => out.splice(0).map(([k, d]) => `${k === 'binary' ? '[binär]' : ''}${show(d)}`).join(' ');
    const checks = {};
    checks['beim Einschalten der Modi (?1004h meldet den Fokus)'] = take() || '(nichts)';
    const core = term._core;
    // Ohne open() fehlt das Textfeld, das paste() leert; ein Ersatz genügt.
    if (kind === 'browser') core.textarea = { value: '' };
    const attempt = (label, fn) => {
      try {
        fn();
        checks[label] = take() || '(nichts)';
      } catch (err) {
        checks[label] = `Fehler: ${err.message}`;
      }
    };
    attempt('Tastatur (input "a")', () => term.input('a'));
    attempt('Einfügen (paste)', () => term.paste('zwei\nZeilen'));
    core.coreMouseService.triggerMouseEvent({ col: 4, row: 2, button: 0, action: 1, ctrl: false, alt: false, shift: false });
    core.coreMouseService.triggerMouseEvent({ col: 4, row: 2, button: 0, action: 0, ctrl: false, alt: false, shift: false });
    checks['Maus (Linksklick, SGR ?1006)'] = take();
    core.coreMouseService.triggerMouseEvent({ col: 10, row: 5, button: 3, action: 32, ctrl: false, alt: false, shift: false });
    checks['Maus (Bewegung ohne Taste, ?1003)'] = take();
    // Fokus: der Weg der Oberfläche (CoreBrowserTerminal._handleTextAreaFocus/Blur) ohne DOM nachgestellt.
    if (kind === 'browser') {
      core.element = { classList: { add() {}, remove() {} } };
      core.textarea = { value: '' };
      core._showCursor = () => {};
      core.refresh = () => {};
      try {
        core._handleTextAreaFocus({});
        core._handleTextAreaBlur();
        checks['Fokus (rein, raus)'] = take();
      } catch (err) {
        checks['Fokus (rein, raus)'] = `Fehler: ${err.message}`;
      }
    } else {
      checks['Fokus (rein, raus)'] = `kein DOM; Modus sendFocusMode=${term.modes.sendFocusMode}`;
    }
    checks['Modi nach den Einstellungen'] = JSON.stringify({ applicationCursorKeysMode: term.modes.applicationCursorKeysMode, bracketedPasteMode: term.modes.bracketedPasteMode, sendFocusMode: term.modes.sendFocusMode, mouseTrackingMode: term.modes.mouseTrackingMode, mouseEncoding: core.coreMouseService.activeEncoding });
    // Farben setzen geht weiter (OSC 4 ohne ?) und eine Anfrage ohne Antwort
    await writeAsync(term, `${ESC}]4;1;#123456${ST}${ESC}]11;?${ST}${ESC}[c${ESC}[6n`);
    checks['nach Farbe setzen und Anfragen'] = take() || '(nichts)';
    term.dispose();
    result[kind] = { leaks, checks };
    console.log(`\n### ${kind}: ${leaks.length ? `noch beantwortet: ${leaks.join('; ')}` : `keine der ${QUERIES.length} Anfragen beantwortet`}`);
    for (const [k, v] of Object.entries(checks)) console.log(`  ${k}: ${v}`);
  }
  fs.writeFileSync(path.join(OUT, 'anfragen-unterdruecken.json'), JSON.stringify(result, null, 2));
}

console.log(JSON.stringify(versions()));
if (mode === 'aufnahmen' || mode === 'alle') aufnahmen();
if (mode === 'antworten' || mode === 'alle') await antworten();
if (mode === 'unterdruecken' || mode === 'alle') await unterdruecken();
