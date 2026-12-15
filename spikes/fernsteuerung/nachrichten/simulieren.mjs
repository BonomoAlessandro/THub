// Ticket 59, Teil „Nachrichten“: simuliert auf den Aufnahmen das geplante Bündeln und zählt Nachrichten und Bytes.
//
// Aufruf (aus spikes/fernsteuerung/nachrichten/): node simulieren.mjs [--json]
// Liest die redigierten Aufnahmen aus spikes/fernsteuerung/samples/ (claude-zeichnet-*.jsonl.gz,
// claude-bedienen-*.jsonl.gz) und schreibt die Tabellen nach stdout, mit --json zusätzlich ergebnis.json daneben.
//
// Regeln (Spezifikation „Übertragung und Limit“, Ticket 71):
// - Ausgabe, entschieden nach dieser Messung („Entscheidung“): nur die erste Ausgabe nach einer Eingabe sofort (Echo),
//   sonst höchstens alle 250 ms, auch nach einer Pause (Sparstufe 1000 ms). In bundle() heisst das leading: false und
//   fast gleich base.
// - Zum Vergleich der frühere Plan („früherer Plan“): nach einer Pause sofort (Abstand zur letzten Nachricht ≥
//   Intervall) und die erste nach einer Eingabe sofort; bis 500 ms nach einer Eingabe höchstens alle 100 ms, sonst
//   höchstens alle 250 ms. Das sind die Vorgaben von bundle().
// - Eingaben: sofort, was innerhalb von 15 ms dazukommt, geht zusammen.
// - Mausbewegungen ohne Taste: nur die letzte, höchstens alle 250 ms; zählen nicht als Eingabe, ohne Quittung.
// - Quittungen des Gastgebers: mit der nächsten Ausgabe, ohne Ausgabe gesammelt nach höchstens 1 s.
// - Bestätigungen des Gasts: spätestens alle 128 KB oder 5 s, wenn möglich mit einer Eingabe.
// - Lebenszeichen: 60 pro Stunde und Seite.
// - Komprimieren: jede Nachricht einzeln mit zlib.deflateRawSync, ab 512 Bytes und nur, wenn kleiner.
// Gezählt wird jede Nachricht an den Vermittler (beide Seiten), wie Cloudflare es für das Gratis-Limit tut.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SAMPLES = path.join(HERE, '..', 'samples');
const HOUR = 3_600_000;
const HEARTBEATS_PER_HOUR = 120;

// ---------- Aufnahmen ----------

/** Lädt eine Aufnahme (.jsonl oder .jsonl.gz): Kopf, Stücke {t, b (Buffer)}, Ereignisse, Marken. */
export function load(file) {
  let text = fs.readFileSync(file);
  if (file.endsWith('.gz')) text = zlib.gunzipSync(text);
  const lines = text.toString('utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const head = lines.find((l) => l.kopf);
  const chunks = [];
  const events = [];
  const marks = {};
  for (const l of lines) {
    if (l.kopf) continue;
    if (typeof l.n === 'number') chunks.push({ t: l.t, b: Buffer.from(l.d, 'utf8') });
    else if (l.e) {
      events.push(l);
      if (l.e === 'marke') marks[l.name] = l.t;
    }
  }
  return { head, chunks, events, marks };
}

const within = (list, from, to) => list.filter((x) => x.t >= from && x.t < to);
const shift = (list, dt) => list.map((x) => ({ ...x, t: x.t + dt }));
const sum = (list, f) => list.reduce((a, x) => a + f(x), 0);
const quantile = (sorted, q) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] : 0);

// ---------- Bündeln der Ausgabe (Gastgeber) ----------

/**
 * chunks: [{t, b}] sortiert; inputs: Zeiten echter Eingaben (Tasten; keine Mausbewegungen).
 * opt: base (ms), fast (ms) und fastWindow (ms) nach einer Eingabe, leading (sofort nach Ruhe), echo (erste nach
 * einer Eingabe sofort). Ergebnis: Nachrichten {t, b, n (Stücke)} und die Verzögerung jedes Stücks.
 */
export function bundle(chunks, inputs, opt) {
  const { base, fast = 100, fastWindow = 500, leading = true, echo = true } = opt;
  const msgs = [];
  const delays = [];
  let buf = [];
  let lastSend = -Infinity;
  let lastInput = -Infinity;
  let echoArmed = false;
  let due = null;
  const interval = (t) => (t < lastInput + fastWindow ? fast : base);
  const send = (t) => {
    for (const c of buf) delays.push(t - c.t);
    msgs.push({ t, b: Buffer.concat(buf.map((c) => c.b)), n: buf.length });
    buf = [];
    lastSend = t;
    due = null;
  };
  let i = 0;
  let j = 0;
  while (i < chunks.length || j < inputs.length) {
    const tc = i < chunks.length ? chunks[i].t : Infinity;
    const ti = j < inputs.length ? inputs[j] : Infinity;
    const t = Math.min(tc, ti);
    if (due !== null && due <= t) {
      send(due);
      continue;
    }
    if (ti <= tc) {
      lastInput = ti;
      if (echo) echoArmed = true;
      j++;
      continue;
    }
    const c = chunks[i++];
    const wasEmpty = buf.length === 0;
    buf.push(c);
    if (echoArmed) {
      echoArmed = false;
      send(c.t);
      continue;
    }
    if (wasEmpty) {
      const iv = interval(c.t);
      if (leading && c.t - lastSend >= iv) send(c.t);
      else due = leading ? lastSend + iv : Math.max(c.t + iv, lastSend + iv);
    }
  }
  if (buf.length) send(due ?? buf[buf.length - 1].t);
  return { msgs, delays };
}

/** Bytes: roh, nach Plan komprimiert (jede Nachricht einzeln, ab 512 B, nur wenn kleiner), fortlaufend (Wörterbuch). */
export function bytes(msgs) {
  let raw = 0;
  let plan = 0;
  let stream = 0;
  let history = Buffer.alloc(0);
  for (const m of msgs) {
    raw += m.b.length;
    const z = zlib.deflateRawSync(m.b).length;
    plan += m.b.length >= 512 && z < m.b.length ? z : m.b.length;
    // Zum Vergleich: ein durchgehender Kompressor über alle Nachrichten (angenähert mit den letzten 32 KB als Wörterbuch).
    const zs = history.length ? zlib.deflateRawSync(m.b, { dictionary: history }).length : z;
    stream += Math.min(zs, m.b.length);
    history = Buffer.concat([history, m.b]).subarray(-32768);
  }
  return { raw, plan, stream };
}

// ---------- Nachrichten des Gasts ----------

/** Tasten: sofort, was innerhalb von 15 ms dazukommt, geht zusammen. Ergebnis: Zeiten der Nachrichten. */
export function inputMessages(times, windowMs = 15) {
  const out = [];
  let lastSend = -Infinity;
  let due = null;
  for (const t of times) {
    if (due !== null && due <= t) {
      out.push(due);
      lastSend = due;
      due = null;
    }
    if (due !== null) continue;
    if (t - lastSend >= windowMs) {
      out.push(t);
      lastSend = t;
    } else due = lastSend + windowMs;
  }
  if (due !== null) out.push(due);
  return out;
}

/** Mausbewegungen ohne Taste: nur die letzte, höchstens alle `everyMs`. Ergebnis: Zeiten der Nachrichten. */
export function mouseMessages(times, everyMs = 250) {
  return inputMessages(times, everyMs);
}

/** Bestätigungen des Gasts: spätestens alle 128 KB oder 5 s; eine Eingabe des Gasts nimmt sie mit. */
export function guestAcks(msgs, guestSends, { maxBytes = 128 * 1024, maxMs = 5000 } = {}) {
  const evs = [...msgs.map((m) => ({ t: m.t, size: m.b.length })), ...guestSends.map((t) => ({ t, guest: true }))].sort((a, b) => a.t - b.t || (a.guest ? 1 : -1));
  const acks = [];
  let unacked = 0;
  let deadline = null;
  for (const e of evs) {
    if (deadline !== null && deadline <= e.t) {
      acks.push(deadline);
      unacked = 0;
      deadline = null;
    }
    if (e.guest) {
      unacked = 0;
      deadline = null;
      continue;
    }
    unacked += e.size;
    if (deadline === null) deadline = e.t + maxMs;
    if (unacked >= maxBytes) {
      acks.push(e.t);
      unacked = 0;
      deadline = null;
    }
  }
  if (deadline !== null) acks.push(deadline);
  return acks;
}

/** Quittungen des Gastgebers für Eingaben: mit der nächsten Ausgabe, sonst gesammelt nach höchstens 1 s. */
export function hostAcks(msgs, inputSends, maxMs = 1000) {
  const evs = [...msgs.map((m) => ({ t: m.t, out: true })), ...inputSends.map((t) => ({ t, out: false }))].sort((a, b) => a.t - b.t || (a.out ? 1 : -1));
  const acks = [];
  let since = null;
  for (const e of evs) {
    if (since !== null && since + maxMs <= e.t) {
      acks.push(since + maxMs);
      since = null;
    }
    if (e.out) since = null;
    else if (since === null) since = e.t;
  }
  if (since !== null) acks.push(since + maxMs);
  return acks;
}

/**
 * Alle Nachrichten eines Abschnitts: Ausgabe (Gastgeber), Eingaben, Mausbewegungen und Bestätigungen (Gast),
 * Quittungen (Gastgeber). Lebenszeichen rechnet der Aufrufer dazu.
 */
export function traffic({ chunks, keys = [], mouse = [] }, opt) {
  const keySends = inputMessages(keys);
  const mouseSends = opt.mouseEveryMs ? mouseMessages(mouse, opt.mouseEveryMs) : [];
  const { msgs, delays } = bundle(chunks, keys, opt);
  const guestSends = [...keySends, ...mouseSends].sort((a, b) => a - b);
  const gAcks = guestAcks(msgs, guestSends);
  const hAcks = hostAcks(msgs, keySends);
  return { msgs, delays, keySends, mouseSends, gAcks, hAcks };
}

// ---------- Auswertung ----------

const fmt = (n) => (Math.round(n) === n ? n : Math.round(n)).toLocaleString('de-CH').replace(/’/g, "'");
const kb = (n) => `${(n / 1024).toFixed(0)} KB`;

const VARIANTS = [
  { name: 'jedes Stück einzeln', base: 0, fast: 0, leading: true },
  { name: 'früherer Plan: sofort nach Ruhe, dann 250 ms', base: 250 },
  { name: 'Entscheidung: nur Echo sofort, sonst 250 ms', base: 250, fast: 250, leading: false },
  { name: '500 ms (sofort nach Ruhe)', base: 500 },
  { name: 'Sparstufe: 1 s (sofort nach Ruhe)', base: 1000 },
  { name: 'Entscheidung in der Sparstufe: nur Echo sofort, sonst 1 s', base: 1000, fast: 1000, leading: false },
];

function chunkStats(chunks, ms) {
  const gaps = chunks
    .slice(1)
    .map((c, i) => c.t - chunks[i].t)
    .sort((a, b) => a - b);
  return {
    stuecke: chunks.length,
    bytes: sum(chunks, (c) => c.b.length),
    stueckeProS: +(chunks.length / (ms / 1000)).toFixed(2),
    bytesProS: Math.round(sum(chunks, (c) => c.b.length) / (ms / 1000)),
    abstandMedian: quantile(gaps, 0.5),
    abstandP10: quantile(gaps, 0.1),
    abstandP90: quantile(gaps, 0.9),
    groessteStuecke: quantile(chunks.map((c) => c.b.length).sort((a, b) => a - b), 0.99),
  };
}

/** Frage 2: Prüfstück im Fenster „zeichnen“, je Variante. */
function drawing(rec) {
  const from = rec.marks['zeichnen-start'];
  const to = rec.marks['zeichnen-ende'];
  const chunks = within(rec.chunks, from, to);
  const span = to - from;
  const factor = HOUR / span;
  const rows = [];
  for (const v of VARIANTS) {
    const tr = traffic({ chunks }, { ...v });
    const b = bytes(tr.msgs);
    const d = tr.delays.slice().sort((a, b) => a - b);
    const out = tr.msgs.length * factor;
    const acks = tr.gAcks.length * factor;
    rows.push({
      variante: v.name,
      nachrichten: tr.msgs.length,
      proStunde: Math.round(out),
      bestaetigungenProStunde: Math.round(acks),
      totalProStunde: Math.round(out + acks + HEARTBEATS_PER_HOUR),
      bytesRoh: b.raw,
      bytesKomprimiert: b.plan,
      bytesFortlaufend: b.stream,
      kbProStundeRoh: Math.round((b.raw * factor) / 1024),
      kbProStundeKomprimiert: Math.round((b.plan * factor) / 1024),
      verzoegerungMittel: Math.round(sum(d, (x) => x) / Math.max(1, d.length)),
      verzoegerungP95: quantile(d, 0.95),
      verzoegerungMax: d[d.length - 1] ?? 0,
      ab512: tr.msgs.filter((m) => m.b.length >= 512).length,
    });
  }
  return { fensterMs: span, stuecke: chunkStats(chunks, span), varianten: rows };
}

/** Frage 3: Wie viele Stücke und Bytes erzeugt eine Taste? Je Taste die Stücke bis zur nächsten Taste (max. 1 s). */
function keystrokes(rec) {
  const keys = rec.events.filter((e) => e.e === 'taste' && e.t >= rec.marks['tippen-start'] && e.t < rec.marks['loeschen-ende']);
  const per = [];
  for (let k = 0; k < keys.length; k++) {
    const t = keys[k].t;
    const next = k + 1 < keys.length ? keys[k + 1].t : t + 1000;
    const end = Math.min(next, t + 1000);
    const cs = within(rec.chunks, t, end);
    per.push({
      t,
      d: keys[k].d,
      art: keys[k].d === '\x7f' ? 'loeschen' : keys[k].d === ' ' ? 'leerschlag' : 'zeichen',
      luecke: next - t,
      stuecke: cs.length,
      bytes: sum(cs, (c) => c.b.length),
      erstes: cs.length ? cs[0].t - t : null,
      profil: cs.map((c) => ({ dt: c.t - t, b: c.b })),
    });
  }
  const summary = (list) => {
    const st = list.map((p) => p.stuecke).sort((a, b) => a - b);
    const by = list.map((p) => p.bytes).sort((a, b) => a - b);
    const first = list.map((p) => p.erstes).filter((x) => x !== null).sort((a, b) => a - b);
    return {
      tasten: list.length,
      ohneAusgabe: list.filter((p) => p.stuecke === 0).length,
      stueckeMittel: +(sum(list, (p) => p.stuecke) / Math.max(1, list.length)).toFixed(2),
      stueckeMedian: quantile(st, 0.5),
      stueckeMax: st[st.length - 1] ?? 0,
      bytesMittel: Math.round(sum(list, (p) => p.bytes) / Math.max(1, list.length)),
      bytesMedian: quantile(by, 0.5),
      bytesMax: by[by.length - 1] ?? 0,
      erstesMedian: quantile(first, 0.5),
      erstesP95: quantile(first, 0.95),
    };
  };
  // Das echte Tippen samt Löschen durch das geplante Bündeln geschickt.
  const from = rec.marks['tippen-start'];
  const to = rec.marks['loeschen-ende'] + 1000;
  const tr = traffic({ chunks: within(rec.chunks, from, to), keys: keys.map((k) => k.t) }, { base: 250 });
  return {
    alle: summary(per),
    zeichen: summary(per.filter((p) => p.art === 'zeichen')),
    leerschlag: summary(per.filter((p) => p.art === 'leerschlag')),
    loeschen: summary(per.filter((p) => p.art === 'loeschen')),
    gebuendelt: {
      tasten: keys.length,
      eingabeNachrichten: tr.keySends.length,
      ausgabeNachrichten: tr.msgs.length,
      quittungenOhneAusgabe: tr.hAcks.length,
      bestaetigungenGast: tr.gAcks.length,
      proTaste: +((tr.keySends.length + tr.msgs.length + tr.hAcks.length + tr.gAcks.length) / keys.length).toFixed(2),
      ausgabeProTaste: +(tr.msgs.length / keys.length).toFixed(2),
      bytesRoh: bytes(tr.msgs).raw,
    },
    profile: per,
  };
}

/** Ruhe nach der Antwort: Was gibt Claude aus, wenn niemand etwas tut? */
function idle(rec) {
  const from = rec.marks['ruhe-start'];
  const to = rec.marks['ruhe-ende'];
  const chunks = within(rec.chunks, from, to);
  const tr = traffic({ chunks }, { base: 250 });
  return { fensterMs: to - from, stuecke: chunks.length, bytes: sum(chunks, (c) => c.b.length), nachrichten: tr.msgs.length, chunks, from, to };
}

/** Frage 4: Maus mit 60 Hz und gedrosselt (alle 250 ms) über Claude im Vollbild. */
function mouse(rec) {
  const res = {};
  for (const label of ['maus60', 'maus4']) {
    const from = rec.marks[`${label}-start`];
    const to = rec.marks[`${label}-ende`];
    if (from === undefined) continue;
    // Ausgabe bis 1 s nach der letzten Bewegung zählt mit.
    const chunks = within(rec.chunks, from, to + 1000);
    const moves = rec.events.filter((e) => e.e === 'maus' && e.t >= from && e.t < to).map((e) => e.t);
    const out = {};
    for (const [name, base] of [
      ['plan', 250],
      ['spar', 1000],
    ]) {
      const tr = traffic({ chunks, mouse: moves }, { base, mouseEveryMs: 250 });
      out[name] = { ausgabeNachrichten: tr.msgs.length, mausNachrichten: tr.mouseSends.length, bestaetigungenGast: tr.gAcks.length, bytesRoh: bytes(tr.msgs).raw, bytesKomprimiert: bytes(tr.msgs).plan };
    }
    const stillChunks = within(rec.chunks, from - 5000, from);
    res[label] = {
      fensterMs: to - from,
      bewegungen: moves.length,
      stuecke: chunks.length,
      bytes: sum(chunks, (c) => c.b.length),
      stueckeProBewegung: +(chunks.length / Math.max(1, moves.length)).toFixed(3),
      bytesProBewegung: Math.round(sum(chunks, (c) => c.b.length) / Math.max(1, moves.length)),
      stueckeVorher5s: stillChunks.length,
      ...out,
      chunks,
      moves,
      from,
      to,
    };
  }
  return res;
}

// ---------- Gemischter Tag (Ticket 71) ----------

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 10'000 Tasten über 2 Stunden: Prompts von 40–300 Zeichen, getippt wie in der Messung (90–220 ms je Zeichen, nach
 * einem Wort 100–400 ms mehr, nach 4–7 Wörtern 1,5–3 s Pause), dazwischen gleich lange Pausen, bis 2 h voll sind.
 * Jede Taste bekommt die gemessene Reaktion einer zufälligen Taste derselben Art (Zeichen bzw. Leerschlag).
 */
function synthTyping(profiles, idleChunks, idleSpan, totalKeys = 10_000, spanMs = 2 * HOUR, seed = 10_000) {
  const r = rng(seed);
  const between = (lo, hi) => lo + r() * (hi - lo);
  const prompts = [];
  let left = totalKeys;
  while (left > 0) {
    const len = Math.min(left, Math.round(between(40, 300)));
    prompts.push(len);
    left -= len;
  }
  // Tippzeit je Prompt
  const typed = prompts.map((len) => {
    const offs = [];
    let t = 0;
    let words = 0;
    let group = 4 + Math.floor(r() * 4);
    for (let i = 0; i < len; i++) {
      const space = i % 7 === 6;
      offs.push({ t, art: space ? 'leerschlag' : 'zeichen' });
      let w = between(90, 220);
      if (space) {
        words++;
        w += between(100, 400);
        if (words >= group) {
          words = 0;
          group = 4 + Math.floor(r() * 4);
          w += between(1500, 3000);
        }
      }
      t += w;
    }
    return { offs, dauer: t };
  });
  const typingMs = sum(typed, (p) => p.dauer);
  const pause = Math.max(0, (spanMs - typingMs) / prompts.length);
  const byKind = { zeichen: profiles.filter((p) => p.art === 'zeichen'), leerschlag: profiles.filter((p) => p.art === 'leerschlag') };
  const keys = [];
  const chunks = [];
  let t = 0;
  for (const p of typed) {
    for (const o of p.offs) {
      const kt = t + o.t;
      keys.push(kt);
      const pool = byKind[o.art].length ? byKind[o.art] : profiles;
      const prof = pool[Math.floor(r() * pool.length)];
      for (const c of prof.profil) chunks.push({ t: kt + c.dt, b: c.b });
    }
    // Pause nach dem Prompt: Claude ruht (gemessene Ausgabe in Ruhe, falls es welche gibt).
    const pStart = t + p.dauer;
    for (let s = pStart; s < pStart + pause; s += idleSpan) for (const c of idleChunks) if (s + c.t < pStart + pause) chunks.push({ t: s + c.t, b: c.b });
    t = pStart + pause;
  }
  chunks.sort((a, b) => a.t - b.t);
  return { keys, chunks, spanMs: t, typingMs, prompts: prompts.length };
}

/** Repliziert ein Stück Aufnahme (relativ zu `from`, Länge `span`) `times` Mal hintereinander. */
function repeat(list, from, span, times) {
  const out = [];
  for (let k = 0; k < times; k++) for (const x of list) out.push({ ...x, t: x.t - from + k * span });
  return out;
}
const repeatTimes = (times, from, span, n) => {
  const out = [];
  for (let k = 0; k < n; k++) for (const t of times) out.push(t - from + k * span);
  return out;
};

/** Zeiten aller gezählten Nachrichten eines Abschnitts (beide Seiten), samt Lebenszeichen. */
function phaseTimes(input, opt, spanMs) {
  const tr = traffic(input, opt);
  const times = [...tr.msgs.map((m) => m.t), ...tr.keySends, ...tr.mouseSends, ...tr.gAcks, ...tr.hAcks];
  for (let t = 0; t < spanMs; t += HOUR / HEARTBEATS_PER_HOUR) times.push(t);
  times.sort((a, b) => a - b);
  return {
    times: times.filter((t) => t < spanMs + 2000),
    teile: { ausgabe: tr.msgs.length, eingaben: tr.keySends.length, maus: tr.mouseSends.length, bestaetigungenGast: tr.gAcks.length, quittungenGastgeber: tr.hAcks.length, lebenszeichen: Math.round((spanMs / HOUR) * HEARTBEATS_PER_HOUR) },
  };
}

/**
 * Geht die Abschnitte des Tages durch; ab 70'000 gezählten Nachrichten gilt die Sparstufe (Intervall `spar`).
 * phases: [{ name, spanMs, input, extraOpt }]
 */
function day(phases, { base = 250, spar = 1000, threshold = 70_000, sparMouseMs = 250, leading = true, echoOnly = false } = {}) {
  let total = 0;
  let clock = 0;
  let switchedAt = null;
  const rows = [];
  for (const ph of phases) {
    // echoOnly: Nach einer Eingabe geht nur das Echo sofort, danach gilt der normale Abstand (kein 100-ms-Fenster).
    const normal = phaseTimes(ph.input, { base, mouseEveryMs: 250, leading, ...(echoOnly ? { fast: base } : {}) }, ph.spanMs);
    const sparsam = phaseTimes(ph.input, { base: spar, mouseEveryMs: sparMouseMs, leading, ...(echoOnly ? { fast: spar } : {}) }, ph.spanMs);
    let count;
    let note = '';
    if (switchedAt !== null) {
      count = sparsam.times.length;
      note = 'Sparstufe';
    } else if (total + normal.times.length < threshold) {
      count = normal.times.length;
    } else {
      const idx = threshold - total;
      const ts = normal.times[idx];
      count = idx + sparsam.times.filter((t) => t > ts).length;
      switchedAt = clock + ts;
      note = `Sparstufe ab ${(ts / 60000).toFixed(0)} min`;
    }
    total += count;
    rows.push({ abschnitt: ph.name, stunden: +(ph.spanMs / HOUR).toFixed(2), ohneSparstufe: normal.times.length, mitSparstufe: sparsam.times.length, gezaehlt: count, summe: total, hinweis: note, teile: normal.teile, teileSpar: sparsam.teile });
    clock += ph.spanMs;
  }
  return { rows, total, switchedAt };
}

// ---------- Hauptprogramm ----------

function sampleFile(name) {
  for (const f of [`${name}.jsonl.gz`, `${name}.jsonl`]) if (fs.existsSync(path.join(SAMPLES, f))) return path.join(SAMPLES, f);
  return null;
}

function table(head, rows) {
  const out = [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`];
  for (const r of rows) out.push(`| ${r.join(' | ')} |`);
  return out.join('\n');
}

function main() {
  const result = {};
  const recs = {};
  for (const name of ['claude-zeichnet-vollbild', 'claude-zeichnet-normal', 'claude-bedienen-vollbild', 'claude-bedienen-normal']) {
    const f = sampleFile(name);
    if (f) recs[name] = load(f);
    else console.log(`(fehlt: ${name})`);
  }

  // Frage 2
  for (const name of ['claude-zeichnet-vollbild', 'claude-zeichnet-normal']) {
    if (!recs[name] || recs[name].marks['zeichnen-ende'] === undefined) continue;
    const res = drawing(recs[name]);
    result[name] = res;
    const s = res.stuecke;
    console.log(`\n## ${name}: ${(res.fensterMs / 1000).toFixed(0)} s, ${fmt(s.stuecke)} Stücke (${s.stueckeProS}/s), ${kb(s.bytes)} (${fmt(s.bytesProS)} B/s), Abstand Median ${s.abstandMedian} ms (10 % ${s.abstandP10}, 90 % ${s.abstandP90}), 99 % der Stücke ≤ ${s.groessteStuecke} B\n`);
    console.log(
      table(
        ['Variante', 'Nachr. 10 min', 'Nachr./h', 'Bestät./h', 'total/h', 'roh/h', 'komprimiert/h', 'fortlaufend/10 min', 'Verzög. Ø/95 %/max ms', '≥ 512 B'],
        res.varianten.map((v) => [v.variante, fmt(v.nachrichten), fmt(v.proStunde), fmt(v.bestaetigungenProStunde), fmt(v.totalProStunde), `${fmt(v.kbProStundeRoh)} KB`, `${fmt(v.kbProStundeKomprimiert)} KB`, kb(v.bytesFortlaufend), `${v.verzoegerungMittel}/${v.verzoegerungP95}/${v.verzoegerungMax}`, fmt(v.ab512)]),
      ),
    );
  }

  // Frage 3 und 4
  const keyRes = {};
  for (const name of ['claude-bedienen-vollbild', 'claude-bedienen-normal']) {
    const rec = recs[name];
    if (!rec || rec.marks['loeschen-ende'] === undefined) continue;
    const id = idle(rec);
    const ks = keystrokes(rec);
    keyRes[name] = { idle: id, keys: ks };
    console.log(`\n## ${name}\nRuhe ${(id.fensterMs / 1000).toFixed(0)} s: ${id.stuecke} Stücke, ${id.bytes} B, ${id.nachrichten} Nachrichten`);
    console.log(
      table(
        ['Tasten', 'Anzahl', 'ohne Ausgabe', 'Stücke Ø/Median/max', 'Bytes Ø/Median/max', 'erstes Stück nach ms (Median/95 %)'],
        ['alle', 'zeichen', 'leerschlag', 'loeschen'].map((k) => {
          const s = ks[k];
          return [k, s.tasten, s.ohneAusgabe, `${s.stueckeMittel}/${s.stueckeMedian}/${s.stueckeMax}`, `${s.bytesMittel}/${s.bytesMedian}/${s.bytesMax}`, `${s.erstesMedian}/${s.erstesP95}`];
        }),
      ),
    );
    const g = ks.gebuendelt;
    console.log(`Gebündelt (Plan): ${g.tasten} Tasten → ${g.eingabeNachrichten} Eingabe-Nachrichten, ${g.ausgabeNachrichten} Ausgabe-Nachrichten (${g.ausgabeProTaste} je Taste), ${g.quittungenOhneAusgabe} Quittungen ohne Ausgabe, ${g.bestaetigungenGast} Bestätigungen des Gasts; zusammen ${g.proTaste} Nachrichten je Taste, ${kb(g.bytesRoh)} Ausgabe`);
    result[name] = {
      ruhe: { fensterMs: id.fensterMs, stuecke: id.stuecke, bytes: id.bytes, nachrichten: id.nachrichten },
      tasten: { alle: ks.alle, zeichen: ks.zeichen, leerschlag: ks.leerschlag, loeschen: ks.loeschen, gebuendelt: ks.gebuendelt },
    };
    if (name.endsWith('vollbild')) {
      const m = mouse(rec);
      keyRes[name].mouse = m;
      result[name].maus = {};
      for (const [label, v] of Object.entries(m)) {
        const { chunks, moves, from, to, ...rest } = v;
        result[name].maus[label] = rest;
        console.log(
          `Maus ${label}: ${v.bewegungen} Bewegungen in ${(v.fensterMs / 1000).toFixed(0)} s → ${v.stuecke} Stücke (${v.stueckeProBewegung} je Bewegung), ${kb(v.bytes)} (${v.bytesProBewegung} B je Bewegung); vorher 5 s Ruhe: ${v.stueckeVorher5s} Stücke. ` +
            `Plan: ${v.plan.mausNachrichten} Maus-Nachrichten, ${v.plan.ausgabeNachrichten} Ausgabe-Nachrichten, ${v.plan.bestaetigungenGast} Bestätigungen, ${kb(v.plan.bytesRoh)} roh / ${kb(v.plan.bytesKomprimiert)} komprimiert; Sparstufe: ${v.spar.ausgabeNachrichten} Ausgabe-Nachrichten`,
        );
      }
    }
  }

  // Tippen, während Claude zeichnet: 10 Minuten Prüfstück, darüber ununterbrochen getippt (Rhythmus wie gemessen).
  const busy = {};
  for (const typingName of ['claude-bedienen-vollbild', 'claude-bedienen-normal']) {
    const drawRecName = typingName.replace('bedienen', 'zeichnet');
    const kr = keyRes[typingName];
    const draw = recs[drawRecName];
    if (!kr || !draw || draw.marks['zeichnen-ende'] === undefined || !kr.keys.profile.length) continue;
    const dFrom = draw.marks['zeichnen-start'];
    const dSpan = draw.marks['zeichnen-ende'] - dFrom;
    const typing = synthTyping(kr.keys.profile, [], 1, 2600, dSpan, 4711);
    const keys = typing.keys.filter((t) => t < dSpan);
    const chunks = [...shift(within(draw.chunks, dFrom, dFrom + dSpan), -dFrom), ...typing.chunks.filter((c) => c.t < dSpan)].sort((a, b) => a.t - b.t);
    const factor = HOUR / dSpan;
    const rows = [];
    for (const [label, opt] of [
      ['früherer Plan (100 ms bis 0,5 s nach Eingabe, sonst 250 ms)', { base: 250 }],
      ['nach Eingabe nur das Echo sofort, sonst 250 ms', { base: 250, fast: 250 }],
      ['Sparstufe (100 ms bis 0,5 s nach Eingabe, sonst 1 s)', { base: 1000 }],
      ['Sparstufe, nach Eingabe nur das Echo sofort, sonst 1 s', { base: 1000, fast: 1000 }],
      ['Entscheidung: nur Echo sofort, sonst 250 ms ohne „sofort nach Ruhe“', { base: 250, fast: 250, leading: false }],
      ['Entscheidung in der Sparstufe: nur Echo sofort, sonst 1 s', { base: 1000, fast: 1000, leading: false }],
    ]) {
      const tr = traffic({ chunks, keys }, opt);
      const total = tr.msgs.length + tr.keySends.length + tr.gAcks.length + tr.hAcks.length;
      rows.push({ variante: label, tasten: keys.length, ausgabe: Math.round(tr.msgs.length * factor), eingaben: Math.round(tr.keySends.length * factor), bestaetigungen: Math.round((tr.gAcks.length + tr.hAcks.length) * factor), totalProStunde: Math.round(total * factor + HEARTBEATS_PER_HOUR) });
    }
    busy[typingName] = rows;
    console.log(`\n## Tippen, während Claude zeichnet (${drawRecName}, ${keys.length} Tasten in ${(dSpan / 60000).toFixed(0)} min), pro Stunde`);
    console.log(table(['Variante', 'Ausgabe/h', 'Eingaben/h', 'Bestätigungen/h', 'total/h mit Lebenszeichen'], rows.map((r) => [r.variante, fmt(r.ausgabe), fmt(r.eingaben), fmt(r.bestaetigungen), fmt(r.totalProStunde)])));
  }
  result.tippenWaehrendZeichnen = busy;

  // Gemischter Tag
  const drawName = recs['claude-zeichnet-vollbild'] ? 'claude-zeichnet-vollbild' : 'claude-zeichnet-normal';
  const days = {};
  for (const typingName of ['claude-bedienen-vollbild', 'claude-bedienen-normal']) {
    const kr = keyRes[typingName];
    const draw = recs[drawName];
    const mouseRec = keyRes['claude-bedienen-vollbild']?.mouse?.maus4;
    if (!kr || !draw || draw.marks['zeichnen-ende'] === undefined || !mouseRec || !kr.keys.profile.length) continue;
    const dFrom = draw.marks['zeichnen-start'];
    const dSpan = draw.marks['zeichnen-ende'] - dFrom;
    const drawChunks = within(draw.chunks, dFrom, dFrom + dSpan);
    const reps4h = Math.round((4 * HOUR) / dSpan);
    const mSpan = mouseRec.to - mouseRec.from;
    const reps30 = Math.round((0.5 * HOUR) / mSpan);
    const idleChunks = shift(kr.idle.chunks, -kr.idle.from);
    const idleSpan = kr.idle.fensterMs;
    const typing = synthTyping(kr.keys.profile, idleChunks, idleSpan);
    const restMs = 24 * HOUR - 4 * HOUR - 0.5 * HOUR - typing.spanMs;
    const restReps = Math.ceil(restMs / idleSpan);
    const phases = [
      { name: `Prüfstück (${drawName.replace('claude-zeichnet-', '')}), 4 h`, spanMs: reps4h * dSpan, input: { chunks: repeat(drawChunks, dFrom, dSpan, reps4h) } },
      {
        name: 'Mausbewegung, 30 min',
        spanMs: reps30 * mSpan,
        input: { chunks: repeat(within(mouseRec.chunks, mouseRec.from, mouseRec.to), mouseRec.from, mSpan, reps30), mouse: repeatTimes(mouseRec.moves, mouseRec.from, mSpan, reps30) },
      },
      { name: `10'000 Tasten (${typingName.replace('claude-bedienen-', '')}), ${typing.prompts} Prompts`, spanMs: typing.spanMs, input: { chunks: typing.chunks, keys: typing.keys } },
      { name: 'Ruhe, Rest des Tages', spanMs: restMs, input: { chunks: repeat(idleChunks, 0, idleSpan, restReps).filter((c) => c.t < restMs) } },
    ];
    for (const [label, opts] of [
      ['Entscheidung (nur Echo sofort, sonst 250 ms, Sparstufe 1 s, Maus in der Sparstufe 1 s)', { leading: false, echoOnly: true, sparMouseMs: 1000 }],
      ['Entscheidung ohne Sparstufe', { leading: false, echoOnly: true, threshold: Infinity }],
      ['früherer Plan (Sparstufe 1 s)', {}],
      ['früherer Plan ohne Sparstufe', { threshold: Infinity }],
      ['früherer Plan, Sparstufe 2 s', { spar: 2000 }],
      ['früherer Plan ohne „sofort nach Ruhe“ (100-ms-Fenster bleibt)', { leading: false }],
    ]) {
      const d = day(phases, opts);
      const key = `${typingName}: ${label}`;
      days[key] = d;
      console.log(`\n## Gemischter Tag, Tasten aus ${typingName}, ${label}: ${fmt(d.total)} Nachrichten${d.switchedAt !== null ? `, Sparstufe ab ${(d.switchedAt / HOUR).toFixed(2)} h` : ''}`);
      console.log(
        table(
          ['Abschnitt', 'Stunden', 'ohne Sparstufe', 'mit Sparstufe', 'gezählt', 'Summe', 'Hinweis', 'Teile (ohne Sparstufe)'],
          d.rows.map((r) => [r.abschnitt, r.stunden, fmt(r.ohneSparstufe), fmt(r.mitSparstufe), fmt(r.gezaehlt), fmt(r.summe), r.hinweis, Object.entries(r.teile).map(([k, v]) => `${k} ${fmt(v)}`).join(', ')]),
        ),
      );
    }
  }
  result.tag = days;
  if (process.argv.includes('--json')) {
    fs.writeFileSync(path.join(HERE, 'ergebnis.json'), JSON.stringify(result, (k, v) => (k === 'profile' || k === 'chunks' ? undefined : v), 2) + '\n');
    console.log('\nergebnis.json geschrieben');
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
