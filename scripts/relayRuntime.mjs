// Startet das gebündelte Programm des Vermittlers (dist/relay/worker.js, Ticket 62) in `miniflare`, der Laufzeit von
// Cloudflare auf diesem Rechner, ohne Konto: nur auf 127.0.0.1, immer mit `cf: false` (sonst holt `miniflare` beim
// Start Angaben zum Standort bei Cloudflare und legt sie unter .wrangler/ ab). Speicher nur im Arbeitsspeicher.
// Gemeinsam für Teststelle 3 (test/relay/) und `npm run relay:dev` (scripts/relay-dev.mjs). `miniflare` ist nur ein
// Entwicklungspaket; THub selbst lädt es nie.

import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Miniflare } from 'miniflare';
// Node lädt die TypeScript-Datei direkt (nur Konstanten und Typen); so gelten dieselben Werte wie beim Hochladen.
import {
  RELAY_BINDING,
  RELAY_CLASS_NAME,
  RELAY_COMPATIBILITY_DATE,
  RELAY_OBJECT_NAME,
} from '../src/relay/protocol.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Das gebündelte Programm, wie THub es mitliefert. */
export const RELAY_SCRIPT = path.join(ROOT, 'dist', 'relay', 'worker.js');

/** Name des Workers in `miniflare`. */
const WORKER_NAME = 'thub-relay';

/** Ein zufälliger Zugangsschlüssel (256 Bit, base64url), wie ihn THub beim Einrichten erzeugt. */
export function newAccessKey() {
  return randomBytes(32).toString('base64url');
}

/**
 * Startet den Vermittler.
 * @param {{ port?: number, accessKey?: string, bindings?: Record<string, string> }} [options] Port 0 heisst zufällig;
 *   `bindings` nur für Teststelle 3 (`TEST_HOOKS` und kürzere Fristen).
 * @returns {Promise<{ mf: Miniflare, address: string, port: number, accessKey: string, hibernate(): Promise<void>,
 *   dispose(): Promise<void> }>}
 */
export async function startRelay(options = {}) {
  if (!existsSync(RELAY_SCRIPT)) throw new Error(`${RELAY_SCRIPT} fehlt: zuerst \`node build.mjs --relay\`.`);
  const accessKey = options.accessKey ?? newAccessKey();
  const mf = new Miniflare({
    name: WORKER_NAME,
    host: '127.0.0.1',
    port: options.port ?? 0,
    modules: true,
    scriptPath: RELAY_SCRIPT,
    compatibilityDate: RELAY_COMPATIBILITY_DATE,
    cf: false,
    durableObjects: { [RELAY_BINDING]: { className: RELAY_CLASS_NAME, useSQLite: true } },
    bindings: { ACCESS_KEY: accessKey, ...options.bindings },
  });
  const url = await mf.ready;
  return {
    mf,
    address: url.origin,
    port: Number(url.port),
    accessKey,
    /** Lässt das Durable Object ruhen (nur Teststelle 3): Es verschwindet aus dem Speicher, die Verbindungen bleiben. */
    hibernate: () =>
      mf.unsafeEvictDurableObject(WORKER_NAME, RELAY_CLASS_NAME, { name: RELAY_OBJECT_NAME, webSockets: 'hibernate' }),
    dispose: () => mf.dispose(),
  };
}
