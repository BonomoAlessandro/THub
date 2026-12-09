// Adresse des Vermittlers (Ticket 62): aus einer Eingabe die Adresse zum Speichern und Anzeigen sowie die Ziele für die
// Verbindung (`wss://…/connect`) und die Frage nach dem Grund (`https://…/connect`). Die installierte THub nimmt nur
// `https`; Testmodus und Entwicklungsstart nehmen auch einen Vermittler auf `127.0.0.1` ohne TLS (`relay:dev`).

import { CONNECT_PATH } from '../../relay/protocol';

/** Eine geprüfte Adresse. */
export interface RelayAddress {
  /** Zum Speichern und Anzeigen: `https://host[:port]` bzw. `http://127.0.0.1:port`. */
  address: string;
  wsUrl: string;
  httpUrl: string;
}

/**
 * Prüft eine Adresse: `https://host`, `wss://host` oder nur der Host; ohne TLS (`http://`, `ws://`) nur auf `127.0.0.1`
 * und nur mit `allowLocal`. Pfad (ausser `/` und dem Pfad zum Verbinden), Abfrage, Anker und Anmeldedaten in der Adresse
 * gehen nicht. `null`, wenn sie nicht taugt.
 */
export function parseRelayAddress(input: string, allowLocal: boolean): RelayAddress | null {
  const text = input.trim();
  if (text === '') return null;
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  const secure = url.protocol === 'https:' || url.protocol === 'wss:';
  const plain = url.protocol === 'http:' || url.protocol === 'ws:';
  if (!secure && !plain) return null;
  if (plain && !(allowLocal && url.hostname === '127.0.0.1')) return null;
  if (url.username || url.password || url.search || url.hash) return null;
  if (url.pathname !== '/' && url.pathname !== CONNECT_PATH) return null;
  if (!url.host) return null;
  return {
    address: `${secure ? 'https' : 'http'}://${url.host}`,
    wsUrl: `${secure ? 'wss' : 'ws'}://${url.host}${CONNECT_PATH}`,
    httpUrl: `${secure ? 'https' : 'http'}://${url.host}${CONNECT_PATH}`,
  };
}
