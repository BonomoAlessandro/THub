// Spike zu Ticket 59: Rahmen der Pakete zwischen Gast und Gastgeber (nach den 32 Bytes Kennung für den Vermittler):
// 8 Bytes Sitzungskennung, 1 Byte Richtung, 1 Byte Typ, dann eine Noise-Nachricht. Sitzungskennung und Richtung gehen
// über den Prologue in die Schlüssel ein (Spezifikation „Verschlüsselte Sitzung“).

export const PROLOGUE_PREFIX = Buffer.from('THub-Fernsteuerung-Spike/1\n');
export const TYP = { handshake1: 1, handshake2: 2, transport: 3 };
export const RICHTUNG_GAST_IST_INITIATOR = 1;

/**
 * Künstliche Verzögerung vor dem Senden, in Reihenfolge und auf ±1 ms genau: setTimeout allein feuert unter Windows
 * im Raster der Systemuhr (gemessen 58 bis 62 ms statt 50). Darum Timer bis kurz vorher, dann setImmediate.
 * `fn(tatsächlicheVerzögerung)`.
 */
export class DelayQueue {
  #q = [];
  #running = false;
  constructor(delay) {
    this.delay = delay;
  }
  push(fn) {
    const t = performance.now();
    if (!this.delay) return fn(0);
    this.#q.push({ due: t + this.delay, t, fn });
    if (!this.#running) this.#pump();
  }
  #pump() {
    this.#running = true;
    const head = this.#q[0];
    if (!head) {
      this.#running = false;
      return;
    }
    const wait = head.due - performance.now();
    if (wait > 20) setTimeout(() => this.#pump(), wait - 18);
    else if (wait > 0) setImmediate(() => this.#pump());
    else {
      this.#q.shift();
      head.fn(performance.now() - head.t);
      this.#pump();
    }
  }
}
