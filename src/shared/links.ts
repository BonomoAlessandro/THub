// Links aus dem Terminal, die THub im Standardbrowser öffnet (Ctrl+Klick). Renderer und Hauptprozess prüfen mit
// derselben Regel: Der Renderer schickt nur, was sie erfüllt, und der Hauptprozess prüft selbst noch einmal.

/** Längste Adresse, die THub öffnet; längere sind kein Link aus einer Ausgabe, sondern Unfug. */
export const MAX_LINK_LENGTH = 8192;

/**
 * Die Adresse, die THub für einen Link öffnet: nur `http:` und `https:`, nie `file:`, `javascript:` oder Ähnliches.
 * Geprüft wird mit dem URL-Parser; geöffnet wird die von ihm normalisierte Form.
 * @returns die normalisierte Adresse, `null`, wenn sich der Wert nicht öffnen lässt
 */
export function webLink(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > MAX_LINK_LENGTH) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
}

/**
 * Ob eine Adresse auf den Rechner selbst zeigt (Ticket 68): `localhost` und Namen darunter (`app.localhost`),
 * `127.0.0.0/8`, `0.0.0.0`, `[::1]`, `[::]` und `127.0.0.0/8` in IPv6 (`[::ffff:127.0.0.1]`). Bei einem entfernten Tab
 * liefe eine solche Seite auf dem anderen Rechner; im eigenen Browser fände sich dort nichts. Gross- und Kleinschreibung
 * zählen nicht; der URL-Parser schreibt Kurzformen wie `127.1` oder `2130706433` aus. Keine http- oder https-Adresse:
 * nein.
 */
export function isLocalAddress(value: unknown): boolean {
  const url = webLink(value);
  if (!url) return false;
  let host = new URL(url).hostname.toLowerCase();
  if (host.endsWith('.')) host = host.slice(0, -1);
  if (host === 'localhost' || host.endsWith('.localhost')) return true;
  if (host === '0.0.0.0' || /^127\.\d+\.\d+\.\d+$/.test(host)) return true;
  if (host === '[::1]' || host === '[::]') return true;
  // IPv4 in IPv6: [::ffff:7f00:1] ist 127.0.0.1.
  return /^\[::ffff:7f[0-9a-f]{2}:[0-9a-f]{1,4}\]$/.test(host);
}
