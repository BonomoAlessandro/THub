// Teststelle 3 (Ticket 62): ein Rechner als eigener Prozess, damit relay.test.ts ihn hart beenden kann. Nur von dort
// gestartet: node childClient.mjs <ws-Adresse>, die Kopfzeilen der Anmeldung als JSON in RELAY_HEADERS. Meldet
// „verbunden“ auf stdout und schickt danach jede Sekunde das Lebenszeichen.

const url = process.argv[2];
const headers = JSON.parse(process.env.RELAY_HEADERS ?? '{}');
const ws = new WebSocket(url, { headers });
ws.addEventListener('message', (event) => {
  if (typeof event.data === 'string' && event.data.includes('"hello"')) process.stdout.write('verbunden\n');
});
ws.addEventListener('error', () => process.exit(3));
ws.addEventListener('open', () => setInterval(() => ws.send('ping'), 1000));
