// Electron-Hauptprozess ohne Fenster für den Spike „WebSocket aus net“ (Ticket 59).
// Start nur über run.mjs (setzt SPIKE_WS, Zeitgrenze, eigene Daten). Diese Datei ist
// absichtlich klein und synchron: Sie richtet Fehlerfänger, App-Namen und Datenordner
// vor `ready` ein und lädt dann teile.mjs. Ein Fehler darin wird so zu einer Zeile in
// der Ausgabe statt zu einem Fehlerdialog von Electron.
import { app, net, session } from 'electron';

const cfg = JSON.parse(process.env.SPIKE_WS || '{}');
const aus = (o) => process.stdout.write('@@' + JSON.stringify({ q: 'client', t: Date.now(), ...o }) + '\n');

process.on('uncaughtException', (e) => aus({ art: 'uncaught', fehler: String(e && e.stack || e) }));
process.on('unhandledRejection', (e) => aus({ art: 'unhandled', fehler: String(e && e.stack || e) }));

app.setName('THub-Spike-WebSocket');
app.setPath('userData', cfg.userData);
app.disableHardwareAcceleration();
app.on('window-all-closed', () => {});

const zeitgrenze = setTimeout(() => { aus({ art: 'zeitgrenze' }); app.exit(9); }, cfg.zeitgrenzeMs || 60000);

// Teil „vorready“: alles hier muss synchron vor `ready` laufen.
const vorReady = { istReady: app.isReady() };
if (cfg.teil === 'vorready') {
  const url = `ws://127.0.0.1:${cfg.ports.srv}/echo`;
  try {
    vorReady.ws = new net.WebSocket(url, { headers: { 'X-Vor-Ready': 'ja' } });
    vorReady.wsErgebnis = { erzeugt: true, readyState: vorReady.ws.readyState };
  } catch (e) {
    vorReady.wsErgebnis = { erzeugt: false, fehler: `${e.name}: ${e.message}` };
  }
  try {
    vorReady.fetch = net.fetch(`http://127.0.0.1:${cfg.ports.srv}/vorready`);
    vorReady.fetchErgebnis = { aufgerufen: true };
  } catch (e) {
    vorReady.fetchErgebnis = { aufgerufen: false, fehler: `${e.name}: ${e.message}` };
  }
  try {
    session.fromPartition('spike-vorready');
    vorReady.sessionErgebnis = { ok: true };
  } catch (e) {
    vorReady.sessionErgebnis = { ok: false, fehler: `${e.name}: ${e.message}` };
  }
  try {
    vorReady.onlineVorReady = net.online;
  } catch (e) {
    vorReady.onlineVorReady = `${e.name}: ${e.message}`;
  }
}

import('./teile.mjs')
  .then((m) => m.lauf(cfg, aus, vorReady))
  .then(() => {
    clearTimeout(zeitgrenze);
    if (!cfg.selbstBeenden) {
      aus({ art: 'fertig' });
      app.exit(0);
    }
  })
  .catch((e) => {
    aus({ art: 'fehler', fehler: String(e && e.stack || e) });
    app.exit(8);
  });
