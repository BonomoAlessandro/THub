// Wegwerf-Spike zu Ticket 59 (Kosten, gebremste Oberfläche): farbiger Text, reproduzierbar aus einem Startwert.
// Jede Zeile hat rund `cols - 12` sichtbare Zeichen. Zwei Arten:
// - „dicht“: Die Farbe wechselt bei jedem Wort, gemischt aus den 16 Grundfarben, 256 Farben, Truecolor, fett und
//   gelegentlich Hintergrund; rund 70 % der Bytes sind Escape-Sequenzen. Dichter als jede echte Ausgabe, also ein
//   schlechter Fall für Grösse und Tempo.
// - „typisch“: ein bis drei farbige Stellen pro Zeile (wie Syntaxfarben, Diff, Log-Stufen), der Rest ohne Farbe;
//   rund 10 % Escape-Sequenzen.

const WORDS = (
  'der die das und ist nicht ein eine mit von auf für sich dem den des als auch es an werden aus er hat dass sie nach ' +
  'wird bei einer um am sind noch wie einem über einen so zum war haben nur oder aber vor zur bis mehr durch man ' +
  'function const return import export await async class interface type string number boolean undefined null ' +
  'src/main/workspace.ts test/renderer/terminal.test.ts npm run build ERROR WARN INFO 200 404 1.234 ms 42 % ok'
).split(' ');

/** Kleiner, schneller Zufallsgenerator (mulberry32), damit jeder Lauf denselben Text bekommt. */
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sgr(next) {
  const k = next();
  if (k < 0.35) return `\x1b[${30 + ((next() * 8) | 0)}m`;
  if (k < 0.65) return `\x1b[38;5;${(next() * 256) | 0}m`;
  if (k < 0.8) return `\x1b[38;2;${(next() * 256) | 0};${(next() * 256) | 0};${(next() * 256) | 0}m`;
  if (k < 0.92) return `\x1b[1;${90 + ((next() * 8) | 0)}m`;
  return `\x1b[${30 + ((next() * 8) | 0)};${40 + ((next() * 8) | 0)}m`;
}

/** Eine farbige Zeile ohne Zeilenende. */
export function coloredLine(next, cols = 200, style = 'dicht') {
  let s = '';
  let w = 0;
  if (style === 'dicht') {
    while (w < cols - 12) {
      const word = WORDS[(next() * WORDS.length) | 0];
      s += `${sgr(next)}${word}\x1b[0m `;
      w += word.length + 1;
    }
    return s;
  }
  // typisch: wenige farbige Wörter
  const colored = new Set([0, ...Array.from({ length: (next() * 3) | 0 }, () => (next() * 25) | 0)]);
  let i = 0;
  while (w < cols - 12) {
    const word = WORDS[(next() * WORDS.length) | 0];
    s += colored.has(i) ? `${sgr(next)}${word}\x1b[0m ` : `${word} `;
    w += word.length + 1;
    i++;
  }
  return s;
}

/** `count` farbige Zeilen mit `\r\n`, als ein String. */
export function coloredLines(count, cols = 200, seed = 1, style = 'dicht') {
  const next = rng(seed);
  const parts = new Array(count);
  for (let i = 0; i < count; i++) parts[i] = `${coloredLine(next, cols, style)}\r\n`;
  return parts.join('');
}

/** Farbiger Text von ungefähr `bytes` Zeichen (ASCII, also gleich viele Bytes). */
export function coloredText(bytes, cols = 200, seed = 1, style = 'dicht') {
  const next = rng(seed);
  const parts = [];
  let n = 0;
  while (n < bytes) {
    const line = `${coloredLine(next, cols, style)}\r\n`;
    parts.push(line);
    n += line.length;
  }
  return parts.join('');
}
