// Runner für den Spike „WebSocket aus net“ (Ticket 59).
// Aufruf aus dem Wurzelordner von THub:
//   node spikes/fernsteuerung/websocket/run.mjs <teil> [--still=300] [--aufbau=300]
// Teile: ablehnung, kopfzeilen, rueckstau, getrennt, proxy, vorready, ende, still, aufbau,
// diagnose, proxywahl, alle („alle“ = alle ausser still, aufbau, diagnose und proxywahl).
//
// Der Runner startet die Server (server.mjs) unter Node auf 127.0.0.1 mit zufälligen
// Ports, entfernt geerbte THUB_*, TERMHUB_* und ELECTRON_RUN_AS_NODE, startet
// node_modules/electron/dist/electron.exe mit client.mjs (ohne Fenster, eigener
// App-Name, eigener Datenordner im Temp), setzt eine harte Zeitgrenze und beendet am
// Ende nur den eigenen Prozessbaum. Ergebnisse: ergebnisse/<teil>.json.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { erzeugeServer } from './server.mjs';

const hier = path.dirname(fileURLToPath(import.meta.url));
const wurzel = path.resolve(hier, '..', '..', '..');
const electron = path.join(wurzel, 'node_modules', 'electron', 'dist', 'electron.exe');
const ergebnisOrdner = path.join(hier, 'ergebnisse');

const args = process.argv.slice(2);
const optionen = {};
for (const a of args.filter((x) => x.startsWith('--'))) {
  const [k, v] = a.slice(2).split('=');
  optionen[k] = v === undefined ? true : Number.isNaN(Number(v)) ? v : Number(v);
}
let teile = args.filter((x) => !x.startsWith('--'));
if (teile.length === 0 || teile.includes('alle')) teile = ['ablehnung', 'kopfzeilen', 'rueckstau', 'getrennt', 'proxy', 'vorready', 'ende'];

const zeitgrenzen = { ablehnung: 120, kopfzeilen: 120, rueckstau: 300, getrennt: 300, proxy: 180, vorready: 60, ende: 60, still: 60, aufbau: 60, diagnose: 90, proxywahl: 90 };

function saubereUmgebung() {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (/^(THUB_|TERMHUB_)/i.test(k)) continue;
    if (/^ELECTRON_RUN_AS_NODE$/i.test(k)) continue;
    env[k] = v;
  }
  env.ELECTRON_ENABLE_LOGGING = '1'; // Meldungen von Chromium auf stderr
  return env;
}

function beendeBaum(kind) {
  // Nur solange der eigene Prozess noch läuft; danach könnte die PID fremd sein.
  if (kind.exitCode !== null || kind.signalCode !== null) return;
  const pid = kind.pid;
  try { execFileSync('taskkill', ['/T', '/F', '/PID', String(pid)], { stdio: 'ignore' }); } catch { /* schon weg */ }
}

async function starteElectron({ teil, ports, ereignisse, stderr, zusatz = {}, zeitgrenzeS, beiZeile }) {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'thub-spike-ws-'));
  const cfg = { teil, ports, userData, zeitgrenzeMs: zeitgrenzeS * 1000, optionen: { ...optionen, ...zusatz }, selbstBeenden: teil === 'ende' };
  const env = saubereUmgebung();
  env.SPIKE_WS = JSON.stringify(cfg);
  const t0 = Date.now();
  const kind = spawn(electron, [path.join(hier, 'client.mjs')], { cwd: wurzel, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  ereignisse.push({ q: 'runner', t: t0, art: 'electron-gestartet', pid: kind.pid, teil, zusatz });
  // Harte Zeitgrenze von aussen (zusätzlich zur Zeitgrenze im Client)
  const hart = setTimeout(() => {
    ereignisse.push({ q: 'runner', t: Date.now(), art: 'harte-zeitgrenze' });
    beendeBaum(kind);
  }, (zeitgrenzeS + 15) * 1000);
  let rest = '';
  kind.stdout.on('data', (d) => {
    rest += d.toString();
    let i;
    while ((i = rest.indexOf('\n')) >= 0) {
      const zeile = rest.slice(0, i).trim();
      rest = rest.slice(i + 1);
      if (!zeile.startsWith('@@')) { if (zeile) stderr.push(`[stdout] ${zeile}`); continue; }
      try {
        const e = JSON.parse(zeile.slice(2));
        ereignisse.push(e);
        if (e.art !== 'ws-message') console.log(`   ${((Date.now() - t0) / 1000).toFixed(1).padStart(6)} s  ${e.fall || ''} ${e.art}`);
        beiZeile?.(e, kind);
      } catch { stderr.push(`[kaputt] ${zeile}`); }
    }
  });
  kind.stderr.on('data', (d) => {
    for (const z of d.toString().split(/\r?\n/)) if (z.trim()) stderr.push(z.replace(/[A-Z]:\\Users\\[^\\]+/gi, '<HOME>'));
  });
  // Auf das Ende warten; hängt der Prozess nach der harten Zeitgrenze im Beenden fest,
  // nach weiteren 20 s trotzdem weiter (Ergebnisse sollen nicht verloren gehen).
  const code = await new Promise((r) => {
    kind.on('exit', (c, s) => r({ c, s }));
    setTimeout(() => r({ c: null, s: 'haengt-beim-beenden' }), (zeitgrenzeS + 35) * 1000).unref();
  });
  clearTimeout(hart);
  ereignisse.push({ q: 'runner', t: Date.now(), art: 'electron-beendet', code: code.c, signal: code.s, laufzeitMs: Date.now() - t0 });
  // Nach dem Ende nie mehr per PID beenden: Die Nummer könnte schon einem fremden
  // Prozess gehören. Die Kindprozesse von Chromium enden mit dem Hauptprozess.
  await new Promise((r) => setTimeout(r, 500));
  fs.rmSync(userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  return code;
}

async function main() {
  fs.mkdirSync(ergebnisOrdner, { recursive: true });
  for (const teil of teile) {
    const ereignisse = [];
    const stderr = [];
    const melde = (e) => ereignisse.push({ t: Date.now(), ...e });
    const server = erzeugeServer(melde);
    const ports = await server.starte();
    const versionen = { nodeServer: process.versions.node, ws: JSON.parse(fs.readFileSync(path.join(hier, '..', 'node_modules', 'ws', 'package.json'), 'utf8')).version, electronPaket: JSON.parse(fs.readFileSync(path.join(wurzel, 'node_modules', 'electron', 'package.json'), 'utf8')).version };
    console.log(`== ${teil} (Server ${ports.srv}, Proxy ${ports.proxy})`);
    const t0 = Date.now();
    if (teil === 'ende') {
      for (const fall of ['quit', 'exit', 'process-exit', 'close-dann-quit', 'quit-mit-rueckstau', 'hart']) {
        await starteElectron({
          teil, ports, ereignisse, stderr, zusatz: { fall }, zeitgrenzeS: zeitgrenzen.ende,
          beiZeile: (e, kind) => { if (e.art === 'bitte-hart-beenden') { ereignisse.push({ q: 'runner', t: Date.now(), art: 'taskkill' }); beendeBaum(kind); } },
        });
        await new Promise((r) => setTimeout(r, 1500));
      }
    } else {
      const zg = teil === 'still' ? (optionen.still || 300) + 60 : teil === 'aufbau' ? (optionen.aufbau || 300) + 60 : zeitgrenzen[teil];
      await starteElectron({ teil, ports, ereignisse, stderr, zusatz: { stillSek: optionen.still, aufbauSek: optionen.aufbau }, zeitgrenzeS: zg });
    }
    await new Promise((r) => setTimeout(r, 500));
    ereignisse.sort((a, b) => a.t - b.t);
    for (const e of ereignisse) e.rel = e.t - t0;
    const datei = path.join(ergebnisOrdner, `${teil}.json`);
    fs.writeFileSync(datei, JSON.stringify({ teil, datum: new Date().toISOString(), versionen, optionen, ereignisse, stderr }, null, 1));
    const kurz = ereignisse.filter((e) => e.q !== 'server' || !/nachricht|http-anfrage/.test(e.art)).length;
    await server.stoppe();
    console.log(`   ${ereignisse.length} Ereignisse (${kurz} ohne Echo), ${stderr.length} stderr-Zeilen -> ${path.relative(wurzel, datei)}`);
  }
}

main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
