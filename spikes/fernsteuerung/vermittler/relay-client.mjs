// Spike zu Ticket 59: Gegenstück zu relay-worker.mjs in Node. Identität (Ed25519), Kopfzeilen der Anmeldung,
// Verbindung über das eingebaute WebSocket von Node 24 (undici) mit eigenen Kopfzeilen, und ein kleiner
// Nachrichtenpuffer zum Warten auf bestimmte Nachrichten. Wegwerf-Code.

import crypto from 'node:crypto';

const b64url = (buf) => Buffer.from(buf).toString('base64url');

export function newIdentity() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
  return identityFrom(privateKey, publicKey);
}

function identityFrom(privateKey, publicKey) {
  const pubRaw = Buffer.from(publicKey.export({ format: 'jwk' }).x, 'base64url');
  const id = crypto.createHash('sha256').update(pubRaw).digest('hex');
  return { privateKey, pubRaw, id };
}

/** Für Kindprozesse: als Text weitergeben (nur Wegwerf-Schlüssel des Spikes). */
export const exportIdentity = (ident) => ident.privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
export function importIdentity(text) {
  const privateKey = crypto.createPrivateKey({ key: Buffer.from(text, 'base64'), format: 'der', type: 'pkcs8' });
  return identityFrom(privateKey, crypto.createPublicKey(privateKey));
}

/** Kopfzeilen der Anmeldung. Unterschrieben wird "<host><pfad>\n<kennung>\n<zeit>". */
export function loginHeaders(url, accessKey, ident, { now = Date.now(), signWith = ident.privateKey, id = ident.id } = {}) {
  const u = new URL(url);
  const signed = Buffer.from(`${u.host}${u.pathname}\n${id}\n${now}`);
  return {
    authorization: `Bearer ${accessKey}`,
    'x-thub-schluessel': b64url(ident.pubRaw),
    'x-thub-kennung': id,
    'x-thub-zeit': String(now),
    'x-thub-unterschrift': b64url(crypto.sign(null, signed, signWith)),
  };
}

/** WebSocket mit Puffer. `next(pred)` wartet auf die nächste passende Nachricht und nimmt sie aus dem Puffer. */
export class RelayClient {
  constructor(wsUrl, headers, name = '') {
    this.name = name;
    this.msgs = [];
    this.waiters = new Set();
    this.closed = null;
    this.errored = null;
    this.ws = new WebSocket(wsUrl, { headers });
    this.ws.binaryType = 'arraybuffer';
    this.opened = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', () => resolve(this));
      this.ws.addEventListener('error', (ev) => {
        this.errored = { at: Date.now(), message: ev?.message ?? '', error: String(ev?.error?.message ?? ev?.error ?? '') };
        reject(new Error(`WebSocket-Fehler ${name}: ${this.errored.message || this.errored.error}`));
      });
    });
    this.opened.catch(() => {});
    this.ws.addEventListener('message', (ev) => {
      const m = { at: performance.now(), wall: Date.now() };
      if (typeof ev.data === 'string') {
        m.text = ev.data;
        try {
          m.json = JSON.parse(ev.data);
        } catch {}
      } else {
        m.bin = Buffer.from(ev.data);
      }
      this.onMessage?.(m);
      this.msgs.push(m);
      this.#flush();
    });
    this.ws.addEventListener('close', (ev) => {
      this.closed = { code: ev.code, reason: ev.reason, wasClean: ev.wasClean, at: Date.now() };
      this.#flush();
    });
  }

  #flush() {
    for (const w of [...this.waiters]) {
      const i = this.msgs.findIndex(w.pred);
      if (i >= 0) {
        const [m] = this.msgs.splice(i, 1);
        this.waiters.delete(w);
        clearTimeout(w.timer);
        w.resolve(m);
      } else if (this.closed && w.untilClose) {
        this.waiters.delete(w);
        clearTimeout(w.timer);
        w.resolve(null);
      }
    }
  }

  next(pred, timeoutMs = 5000) {
    return new Promise((resolve, reject) => {
      const w = { pred, resolve, untilClose: true };
      w.timer = setTimeout(() => {
        this.waiters.delete(w);
        reject(new Error(`Zeitüberschreitung beim Warten (${this.name})`));
      }, timeoutMs);
      this.waiters.add(w);
      this.#flush();
    });
  }

  /** Wie next, aber liefert null statt eines Fehlers. */
  maybe(pred, timeoutMs) {
    return this.next(pred, timeoutMs).catch(() => null);
  }

  waitClose(timeoutMs = 5000) {
    if (this.closed) return Promise.resolve(this.closed);
    return new Promise((resolve) => {
      const t = setTimeout(() => resolve(null), timeoutMs);
      this.ws.addEventListener('close', () => {
        clearTimeout(t);
        resolve(this.closed);
      });
    });
  }

  /** Binäres Paket an eine Kennung (hex). */
  sendTo(id, payload) {
    this.ws.send(Buffer.concat([Buffer.from(id, 'hex'), Buffer.from(payload)]));
  }
}

export const isType = (typ) => (m) => m.json?.typ === typ;
export const isText = (t) => (m) => m.text === t;
export const isBin = (m) => m.bin !== undefined;
