// Hilfen für die Tests des Einrichtens bei Cloudflare (Ticket 63): ein `fetch`, das jede Anfrage aufzeichnet und nach
// einer Vorgabe antwortet, und ein Leser für `multipart/form-data`, um zu sehen, was hochgeladen wird.

import type { FetchInit, FetchLike } from '../../src/main/cloudflare';

/** Eine aufgezeichnete Anfrage. */
export interface RecordedRequest {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string | Uint8Array | undefined;
  /** Pfad ohne die Wurzel der API, etwa `/accounts?page=1&per_page=50`. */
  path: string;
}

export type Responder = (request: RecordedRequest, init: FetchInit) => Response | Promise<Response>;

/** Zeichnet jede Anfrage auf und beantwortet sie mit `responder`. */
export class RecordingFetch {
  readonly requests: RecordedRequest[] = [];

  constructor(private responder: Responder) {}

  readonly fetch: FetchLike = async (url, init) => {
    const request: RecordedRequest = {
      url,
      method: init.method,
      headers: { ...init.headers },
      body: init.body,
      path: url.replace('https://api.cloudflare.com/client/v4', ''),
    };
    this.requests.push(request);
    return this.responder(request, init);
  };

  respond(responder: Responder): void {
    this.responder = responder;
  }

  /** „Methode Pfad“ jeder Anfrage, ohne Abfrage. */
  routes(): string[] {
    return this.requests.map((r) => `${r.method} ${r.path.split('?')[0]}`);
  }
}

/** Eine Antwort wie von Cloudflare. */
export function cfOk(result: unknown, extra: Record<string, unknown> = {}): Response {
  return json(200, { success: true, errors: [], messages: [], result, ...extra });
}

export function cfError(status: number, errors: { code: number; message: string }[]): Response {
  return json(status, { success: false, errors, messages: [], result: null });
}

export function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

/** Ein Teil von `multipart/form-data`. */
export interface Part {
  name: string;
  filename: string | null;
  contentType: string | null;
  content: string;
}

/** Liest `multipart/form-data` nach RFC 7578: Grenze aus `Content-Type`, Teile mit Kopfzeilen, CRLF überall. */
export function parseMultipart(body: string | Uint8Array | undefined, contentType: string | undefined): Part[] {
  const boundary = /boundary=(.+)$/.exec(contentType ?? '')?.[1];
  if (!boundary || body === undefined) throw new Error('kein multipart');
  const text = typeof body === 'string' ? body : new TextDecoder().decode(body);
  const delimiter = `--${boundary}`;
  if (!text.startsWith(`${delimiter}\r\n`) || !text.endsWith(`${delimiter}--\r\n`)) throw new Error('Grenzen falsch');
  // Ohne die erste Grenze und ohne den Zeilenumbruch vor der letzten.
  const inner = text.slice(delimiter.length + 2, text.length - delimiter.length - 6);
  return inner.split(`\r\n${delimiter}\r\n`).map((chunk) => {
    const end = chunk.indexOf('\r\n\r\n');
    const head = chunk.slice(0, end).split('\r\n');
    const content = chunk.slice(end + 4);
    const disposition = head.find((h) => h.toLowerCase().startsWith('content-disposition:')) ?? '';
    const type = head.find((h) => h.toLowerCase().startsWith('content-type:'));
    return {
      name: /\bname="([^"]*)"/.exec(disposition)?.[1] ?? '',
      filename: /\bfilename="([^"]*)"/.exec(disposition)?.[1] ?? null,
      contentType: type ? type.slice(type.indexOf(':') + 1).trim() : null,
      content,
    };
  });
}

/** Wartet, bis alle anstehenden Promises gelaufen sind (Antworten des nachgemachten `fetch`). */
export async function settle(rounds = 20): Promise<void> {
  for (let i = 0; i < rounds; i++) await new Promise((resolve) => setImmediate(resolve));
}
