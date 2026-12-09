// Spike zu Ticket 59: relay-worker.mjs in miniflare starten, nur auf 127.0.0.1 mit zufälligem Port und zufälligem
// Zugangsschlüssel. Dazu Helfer zum Beobachten (Zustand, Ruhen auslösen) und Verbinden. Wegwerf-Code.

import crypto from 'node:crypto';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Miniflare } from 'miniflare';
import { RelayClient, isType, loginHeaders } from './relay-client.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));

export async function startRelay(bindings = {}, rawDir = null) {
  const ZUGANG = crypto.randomBytes(32).toString('base64url');
  const mf = new Miniflare({
    name: 'vermittler',
    host: '127.0.0.1',
    port: 0,
    modules: true,
    scriptPath: path.join(HERE, 'relay-worker.mjs'),
    compatibilityDate: '2026-07-01',
    // Ohne dies holt miniflare beim Start die Angaben zu request.cf (Standort, Anbieter) bei Cloudflare und legt sie
    // unter .wrangler/ ab. Der Spike soll Cloudflare nie erreichen.
    cf: false,
    durableObjects: { RELAY: { className: 'Relay', useSQLite: true } },
    bindings: { ZUGANG, ALARM_MS: '120000', STILL_MS: '150000', AUTO_ALARM: '0', ALARM_WIEDERHOLEN: '0', ...bindings },
  });
  const base = (await mf.ready).href.replace(/\/$/, '');
  const relay = {
    mf,
    ZUGANG,
    http: base,
    ws: `${base.replace(/^http/, 'ws')}/verbinden`,
    port: Number(new URL(base).port),
    async state(tag) {
      const s = await (await fetch(`${base}/test/zustand`)).json();
      if (tag && rawDir) writeFileSync(path.join(rawDir, `zustand-${tag}.json`), JSON.stringify(s, null, 2));
      return s;
    },
    /** Ruhen auslösen: miniflare entfernt das Durable Object aus dem Speicher, die WebSockets bleiben offen. */
    evict(webSockets = 'hibernate') {
      return mf.unsafeEvictDurableObject('vermittler', 'Relay', { name: 'vermittler', webSockets });
    },
    connect(ident, name, url = relay.ws, opts) {
      return new RelayClient(url, loginHeaders(url, ZUGANG, ident, opts), name);
    },
    async connected(ident, name, url) {
      const c = relay.connect(ident, name, url);
      await c.opened;
      c.hello = (await c.next(isType('hallo'))).json;
      return c;
    },
  };
  return relay;
}
