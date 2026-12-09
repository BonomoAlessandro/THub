// `npm run relay:dev` (Ticket 62): startet den Vermittler zum Ausprobieren lokal in `miniflare`, auf 127.0.0.1 mit
// zufälligem Port und Zugangsschlüssel, und nennt beides samt den Variablen für eine Test-App. Kein Cloudflare.
//
//   npm run relay:dev                              zufälliger Port und Schlüssel
//   npm run relay:dev -- --port=53124 --key=…      derselbe Vermittler noch einmal (etwa nach dem Beenden)
//
// Läuft, bis es mit Ctrl+C beendet wird. Der Speicher des Vermittlers lebt nur im Arbeitsspeicher.

import { startRelay } from './relayRuntime.mjs';

function option(name) {
  const prefix = `--${name}=`;
  const arg = process.argv.slice(2).find((a) => a.startsWith(prefix));
  return arg ? arg.slice(prefix.length) : undefined;
}

const portText = option('port');
const port = portText === undefined ? 0 : Number(portText);
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  console.error(`Ungültiger Port: ${portText}`);
  process.exit(2);
}

const relay = await startRelay({ port, accessKey: option('key') });
console.log(
  [
    'Vermittler läuft lokal in miniflare (ohne Cloudflare):',
    `  Adresse:           ${relay.address}`,
    `  Zugangsschlüssel:  ${relay.accessKey}`,
    '',
    'Für eine Test-App (THUB_TEST_HIDDEN=1, eigenes THUB_TEST_DATA_DIR):',
    `  THUB_TEST_RELAY=${relay.address}`,
    `  THUB_TEST_RELAY_KEY=${relay.accessKey}`,
    '',
    `Noch einmal genauso starten: npm run relay:dev -- --port=${relay.port} --key=${relay.accessKey}`,
    'Beenden mit Ctrl+C.',
  ].join('\n'),
);

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  await relay.dispose().catch(() => {});
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
process.on('SIGBREAK', stop);
