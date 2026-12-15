// Hilfe zu Ticket 59: Bildschirm einer Aufnahme zu bestimmten Zeiten (ms seit Beginn der Aufnahme) zeigen.
// Aufruf: node zeige.mjs <aufnahme> [ms ...], etwa node zeige.mjs claude-normal 10500 14500
import { readEvents, makeTerm, writeAsync } from './lib.mjs';
const [name, ...times] = process.argv.slice(2);
const ev = readEvents(name);
const start = ev.find((e) => e.k === 'start');
const { term } = makeTerm('headless', { cols: start.cols, rows: start.rows });
const screen = () => { const b = term.buffer.active; const l = []; for (let i = b.viewportY; i < b.viewportY + term.rows; i++) l.push(b.getLine(i)?.translateToString(true) ?? ''); return l.join('\n').replace(/\n+$/,''); };
let ti = 0;
const ts = times.map(Number);
for (const e of ev) {
  if (e.k === "step") continue;
  while (ti < ts.length && e.t > ts[ti]) { await writeAsync(term, ''); console.log(`===== t=${ts[ti]} ${term.buffer.active.type} ${term.cols}x${term.rows}\n${screen()}`); ti++; }
  if (e.k === 'o') term.write(e.d);
  if (e.k === 'r') term.write('', () => term.resize(e.cols, e.rows));
}
await writeAsync(term, '');
console.log(`===== Ende ${term.buffer.active.type}\n${screen()}`);
