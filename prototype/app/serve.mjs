// Liefert den Prototyp im eigenen Netz aus, damit er sich auf dem Handy öffnen lässt.
//
//   node prototype/app/serve.mjs            Port 8094, erreichbar im eigenen Netz
//   node prototype/app/serve.mjs 9000       anderer Port
//   node prototype/app/serve.mjs 8094 127.0.0.1   nur auf diesem Rechner
//
// Handy und Rechner müssen im selben Netz sein. Die Adresse, die das Skript ausgibt, im Browser des Handys öffnen.
// Ausgeliefert werden nur die Dateien dieses Ordners, nur lesend. Beenden mit Ctrl+C.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { dirname, join, normalize, sep, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.argv[2]) || 8094;
const HOST = process.argv[3] || '0.0.0.0';
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };

const server = createServer(async (req, res) => {
  const send = (code, type, body) => {
    res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(body);
  };
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, 'text/plain; charset=utf-8', 'Nur GET');
  let path;
  try {
    path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  } catch {
    return send(400, 'text/plain; charset=utf-8', 'Ungültige Adresse');
  }
  if (path === '/') path = '/index.html';
  const file = normalize(join(ROOT, path));
  const type = TYPES[extname(file)];
  // Nichts ausserhalb dieses Ordners, nichts ausser den Dateien des Prototyps (auch nicht dieses Skript).
  if (!file.startsWith(ROOT + sep) || !type) return send(404, 'text/plain; charset=utf-8', 'Nicht gefunden');
  try {
    send(200, type, req.method === 'HEAD' ? undefined : await readFile(file));
  } catch {
    send(404, 'text/plain; charset=utf-8', 'Nicht gefunden');
  }
});

server.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} ist belegt. Wähle einen anderen: node prototype/app/serve.mjs 9000` : e.message);
  process.exit(1);
});
server.listen(PORT, HOST, () => {
  console.log('Prototyp der Android-App');
  if (HOST === '0.0.0.0') {
    const own = Object.values(networkInterfaces())
      .flat()
      .filter((n) => n && n.family === 'IPv4' && !n.internal)
      .map((n) => n.address);
    for (const a of own) console.log(`  Auf dem Handy öffnen:  http://${a}:${PORT}/`);
    if (!own.length) console.log('  Kein Netz gefunden. Ist der Rechner im WLAN?');
  }
  console.log(`  Auf diesem Rechner:    http://localhost:${PORT}/`);
  console.log('Beenden mit Ctrl+C.');
});
