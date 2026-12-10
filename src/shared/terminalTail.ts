// Der angefangene Rest am Ende einer Ausgabe (Ticket 66, Vorlage `incompleteTail()` in spikes/fernsteuerung/bild/lib.mjs):
// Endet die Ausgabe mitten in einer Escape-Sequenz oder zwischen den zwei UTF-16-Teilen eines Zeichens, kennt kein
// Serialisierer diesen Zustand. Ein Bild hängt den Rest deshalb roh an; die nächste Ausgabe setzt ihn fort.
//
// Die Zustände und Übergänge sind die VT500-Tabelle aus `EscapeSequenceParser.ts` von xterm.js 6.0.0, auf Codepunkten.
// Feinheiten, die xterm.js vorgibt:
// - Steuerzeichen (C0) mitten in ESC oder CSI führt xterm.js sofort aus. Ihre Wirkung steckt schon im Bild; im Rest
//   dürfen sie nicht noch einmal stehen (`a ESC[1 LF` → Rest `ESC[1`).
// - Ein ESC mitten in OSC oder DCS beendet die Sequenz; der Rest ist dann nur dieses ESC. CAN und SUB brechen ab.
// - Ein einzelnes hohes Surrogat am Ende hält xterm.js zurück, bis das zweite kommt; es gehört zum Rest.

const S = {
  GROUND: 0,
  ESCAPE: 1,
  ESCAPE_INTERMEDIATE: 2,
  CSI_ENTRY: 3,
  CSI_PARAM: 4,
  CSI_INTERMEDIATE: 5,
  CSI_IGNORE: 6,
  SOS_PM_APC_STRING: 7,
  OSC_STRING: 8,
  DCS_ENTRY: 9,
  DCS_PARAM: 10,
  DCS_IGNORE: 11,
  DCS_INTERMEDIATE: 12,
  DCS_PASSTHROUGH: 13,
} as const;

const A = {
  IGNORE: 0,
  ERROR: 1,
  PRINT: 2,
  EXECUTE: 3,
  OSC_START: 4,
  OSC_PUT: 5,
  OSC_END: 6,
  CSI_DISPATCH: 7,
  PARAM: 8,
  COLLECT: 9,
  ESC_DISPATCH: 10,
  CLEAR: 11,
  DCS_HOOK: 12,
  DCS_PUT: 13,
  DCS_UNHOOK: 14,
} as const;

/** Alle Codepunkte ab 0xa0 gelten wie dieser eine (wie in xterm.js). */
const NON_ASCII = 0xa0;

/** (Zustand << 8 | Zeichen) → Aktion << 4 | nächster Zustand, wie die Tabelle von xterm.js. */
const TABLE = buildTable();

function buildTable(): Uint8Array {
  const t = new Uint8Array(4096);
  t.fill((A.ERROR << 4) | S.GROUND);
  const add = (code: number, state: number, action: number, next: number): void => {
    t[(state << 8) | code] = (action << 4) | next;
  };
  const addMany = (codes: number[], state: number, action: number, next: number): void => {
    for (const code of codes) add(code, state, action, next);
  };
  const range = (a: number, b: number): number[] => Array.from({ length: b - a }, (_, i) => a + i);
  const PRINTABLES = range(0x20, 0x7f);
  const EXECUTABLES = [...range(0x00, 0x18), 0x19, ...range(0x1c, 0x20)];
  addMany(PRINTABLES, S.GROUND, A.PRINT, S.GROUND);
  for (let state: number = S.GROUND; state <= S.DCS_PASSTHROUGH; state++) {
    addMany([0x18, 0x1a, 0x99, 0x9a], state, A.EXECUTE, S.GROUND);
    addMany(range(0x80, 0x90), state, A.EXECUTE, S.GROUND);
    addMany(range(0x90, 0x98), state, A.EXECUTE, S.GROUND);
    add(0x9c, state, A.IGNORE, S.GROUND);
    add(0x1b, state, A.CLEAR, S.ESCAPE);
    add(0x9d, state, A.OSC_START, S.OSC_STRING);
    addMany([0x98, 0x9e, 0x9f], state, A.IGNORE, S.SOS_PM_APC_STRING);
    add(0x9b, state, A.CLEAR, S.CSI_ENTRY);
    add(0x90, state, A.CLEAR, S.DCS_ENTRY);
  }
  addMany(EXECUTABLES, S.GROUND, A.EXECUTE, S.GROUND);
  addMany(EXECUTABLES, S.ESCAPE, A.EXECUTE, S.ESCAPE);
  add(0x7f, S.ESCAPE, A.IGNORE, S.ESCAPE);
  addMany(EXECUTABLES, S.OSC_STRING, A.IGNORE, S.OSC_STRING);
  addMany(EXECUTABLES, S.CSI_ENTRY, A.EXECUTE, S.CSI_ENTRY);
  add(0x7f, S.CSI_ENTRY, A.IGNORE, S.CSI_ENTRY);
  addMany(EXECUTABLES, S.CSI_PARAM, A.EXECUTE, S.CSI_PARAM);
  add(0x7f, S.CSI_PARAM, A.IGNORE, S.CSI_PARAM);
  addMany(EXECUTABLES, S.CSI_IGNORE, A.EXECUTE, S.CSI_IGNORE);
  addMany(EXECUTABLES, S.CSI_INTERMEDIATE, A.EXECUTE, S.CSI_INTERMEDIATE);
  add(0x7f, S.CSI_INTERMEDIATE, A.IGNORE, S.CSI_INTERMEDIATE);
  addMany(EXECUTABLES, S.ESCAPE_INTERMEDIATE, A.EXECUTE, S.ESCAPE_INTERMEDIATE);
  add(0x7f, S.ESCAPE_INTERMEDIATE, A.IGNORE, S.ESCAPE_INTERMEDIATE);
  add(0x5d, S.ESCAPE, A.OSC_START, S.OSC_STRING);
  addMany(PRINTABLES, S.OSC_STRING, A.OSC_PUT, S.OSC_STRING);
  add(0x7f, S.OSC_STRING, A.OSC_PUT, S.OSC_STRING);
  addMany([0x9c, 0x1b, 0x18, 0x1a, 0x07], S.OSC_STRING, A.OSC_END, S.GROUND);
  addMany(range(0x1c, 0x20), S.OSC_STRING, A.IGNORE, S.OSC_STRING);
  addMany([0x58, 0x5e, 0x5f], S.ESCAPE, A.IGNORE, S.SOS_PM_APC_STRING);
  addMany(PRINTABLES, S.SOS_PM_APC_STRING, A.IGNORE, S.SOS_PM_APC_STRING);
  addMany(EXECUTABLES, S.SOS_PM_APC_STRING, A.IGNORE, S.SOS_PM_APC_STRING);
  add(0x9c, S.SOS_PM_APC_STRING, A.IGNORE, S.GROUND);
  add(0x7f, S.SOS_PM_APC_STRING, A.IGNORE, S.SOS_PM_APC_STRING);
  add(0x5b, S.ESCAPE, A.CLEAR, S.CSI_ENTRY);
  addMany(range(0x40, 0x7f), S.CSI_ENTRY, A.CSI_DISPATCH, S.GROUND);
  addMany(range(0x30, 0x3c), S.CSI_ENTRY, A.PARAM, S.CSI_PARAM);
  addMany([0x3c, 0x3d, 0x3e, 0x3f], S.CSI_ENTRY, A.COLLECT, S.CSI_PARAM);
  addMany(range(0x30, 0x3c), S.CSI_PARAM, A.PARAM, S.CSI_PARAM);
  addMany(range(0x40, 0x7f), S.CSI_PARAM, A.CSI_DISPATCH, S.GROUND);
  addMany([0x3c, 0x3d, 0x3e, 0x3f], S.CSI_PARAM, A.IGNORE, S.CSI_IGNORE);
  addMany(range(0x20, 0x40), S.CSI_IGNORE, A.IGNORE, S.CSI_IGNORE);
  add(0x7f, S.CSI_IGNORE, A.IGNORE, S.CSI_IGNORE);
  addMany(range(0x40, 0x7f), S.CSI_IGNORE, A.IGNORE, S.GROUND);
  addMany(range(0x20, 0x30), S.CSI_ENTRY, A.COLLECT, S.CSI_INTERMEDIATE);
  addMany(range(0x20, 0x30), S.CSI_INTERMEDIATE, A.COLLECT, S.CSI_INTERMEDIATE);
  addMany(range(0x30, 0x40), S.CSI_INTERMEDIATE, A.IGNORE, S.CSI_IGNORE);
  addMany(range(0x40, 0x7f), S.CSI_INTERMEDIATE, A.CSI_DISPATCH, S.GROUND);
  addMany(range(0x20, 0x30), S.CSI_PARAM, A.COLLECT, S.CSI_INTERMEDIATE);
  addMany(range(0x20, 0x30), S.ESCAPE, A.COLLECT, S.ESCAPE_INTERMEDIATE);
  addMany(range(0x20, 0x30), S.ESCAPE_INTERMEDIATE, A.COLLECT, S.ESCAPE_INTERMEDIATE);
  addMany(range(0x30, 0x7f), S.ESCAPE_INTERMEDIATE, A.ESC_DISPATCH, S.GROUND);
  addMany(range(0x30, 0x50), S.ESCAPE, A.ESC_DISPATCH, S.GROUND);
  addMany(range(0x51, 0x58), S.ESCAPE, A.ESC_DISPATCH, S.GROUND);
  addMany([0x59, 0x5a, 0x5c], S.ESCAPE, A.ESC_DISPATCH, S.GROUND);
  addMany(range(0x60, 0x7f), S.ESCAPE, A.ESC_DISPATCH, S.GROUND);
  add(0x50, S.ESCAPE, A.CLEAR, S.DCS_ENTRY);
  addMany(EXECUTABLES, S.DCS_ENTRY, A.IGNORE, S.DCS_ENTRY);
  add(0x7f, S.DCS_ENTRY, A.IGNORE, S.DCS_ENTRY);
  addMany(range(0x1c, 0x20), S.DCS_ENTRY, A.IGNORE, S.DCS_ENTRY);
  addMany(range(0x20, 0x30), S.DCS_ENTRY, A.COLLECT, S.DCS_INTERMEDIATE);
  addMany(range(0x30, 0x3c), S.DCS_ENTRY, A.PARAM, S.DCS_PARAM);
  addMany([0x3c, 0x3d, 0x3e, 0x3f], S.DCS_ENTRY, A.COLLECT, S.DCS_PARAM);
  addMany(EXECUTABLES, S.DCS_IGNORE, A.IGNORE, S.DCS_IGNORE);
  addMany(range(0x20, 0x80), S.DCS_IGNORE, A.IGNORE, S.DCS_IGNORE);
  addMany(range(0x1c, 0x20), S.DCS_IGNORE, A.IGNORE, S.DCS_IGNORE);
  addMany(EXECUTABLES, S.DCS_PARAM, A.IGNORE, S.DCS_PARAM);
  add(0x7f, S.DCS_PARAM, A.IGNORE, S.DCS_PARAM);
  addMany(range(0x1c, 0x20), S.DCS_PARAM, A.IGNORE, S.DCS_PARAM);
  addMany(range(0x30, 0x3c), S.DCS_PARAM, A.PARAM, S.DCS_PARAM);
  addMany([0x3c, 0x3d, 0x3e, 0x3f], S.DCS_PARAM, A.IGNORE, S.DCS_IGNORE);
  addMany(range(0x20, 0x30), S.DCS_PARAM, A.COLLECT, S.DCS_INTERMEDIATE);
  addMany(EXECUTABLES, S.DCS_INTERMEDIATE, A.IGNORE, S.DCS_INTERMEDIATE);
  add(0x7f, S.DCS_INTERMEDIATE, A.IGNORE, S.DCS_INTERMEDIATE);
  addMany(range(0x1c, 0x20), S.DCS_INTERMEDIATE, A.IGNORE, S.DCS_INTERMEDIATE);
  addMany(range(0x20, 0x30), S.DCS_INTERMEDIATE, A.COLLECT, S.DCS_INTERMEDIATE);
  addMany(range(0x30, 0x40), S.DCS_INTERMEDIATE, A.IGNORE, S.DCS_IGNORE);
  addMany(range(0x40, 0x7f), S.DCS_INTERMEDIATE, A.DCS_HOOK, S.DCS_PASSTHROUGH);
  addMany(range(0x40, 0x7f), S.DCS_PARAM, A.DCS_HOOK, S.DCS_PASSTHROUGH);
  addMany(range(0x40, 0x7f), S.DCS_ENTRY, A.DCS_HOOK, S.DCS_PASSTHROUGH);
  addMany(EXECUTABLES, S.DCS_PASSTHROUGH, A.DCS_PUT, S.DCS_PASSTHROUGH);
  addMany(PRINTABLES, S.DCS_PASSTHROUGH, A.DCS_PUT, S.DCS_PASSTHROUGH);
  add(0x7f, S.DCS_PASSTHROUGH, A.IGNORE, S.DCS_PASSTHROUGH);
  addMany([0x1b, 0x9c, 0x18, 0x1a], S.DCS_PASSTHROUGH, A.DCS_UNHOOK, S.GROUND);
  add(NON_ASCII, S.GROUND, A.PRINT, S.GROUND);
  add(NON_ASCII, S.OSC_STRING, A.OSC_PUT, S.OSC_STRING);
  add(NON_ASCII, S.CSI_IGNORE, A.IGNORE, S.CSI_IGNORE);
  add(NON_ASCII, S.DCS_IGNORE, A.IGNORE, S.DCS_IGNORE);
  add(NON_ASCII, S.DCS_PASSTHROUGH, A.DCS_PUT, S.DCS_PASSTHROUGH);
  return t;
}

/** Zustände, in denen xterm.js Steuerzeichen (C0) mitten in der Sequenz sofort ausführt. */
const EXECUTING_STATES: ReadonlySet<number> = new Set([
  S.ESCAPE,
  S.ESCAPE_INTERMEDIATE,
  S.CSI_ENTRY,
  S.CSI_PARAM,
  S.CSI_INTERMEDIATE,
  S.CSI_IGNORE,
]);

/** Zeichen, die eine Sequenz anfangen (ESC und die C1-Einleiter); `[`, `]`, `P` nach ESC setzen sie nur fort. */
function startsSequence(code: number): boolean {
  return code === 0x1b || code === 0x9b || code === 0x9d || code === 0x90 || code === 0x98 || code === 0x9e || code === 0x9f;
}

/** Ein hohes UTF-16-Surrogat (erster Teil eines Zeichens aus zwei Teilen). */
function isHighSurrogate(code: number): boolean {
  return code >= 0xd800 && code <= 0xdbff;
}

/**
 * Verfolgt fortlaufend, ob die bisherige Ausgabe mitten in einer Sequenz oder einem Zeichen endet. Gefüttert mit allem,
 * was ein Terminal in dieser Reihenfolge bekommt, nennt `tail()` jederzeit den Rest, den ein Bild in diesem Moment roh
 * anhängen muss. Den Rest hält er selbst bereit, Steuerzeichen, die xterm.js schon ausgeführt hat, ohne.
 */
export class TailTracker {
  private state: number = S.GROUND;
  /** Die angefangene Sequenz ab ihrem Anfang, ohne die schon ausgeführten Steuerzeichen; leer im Grundzustand. */
  private sequence = '';
  /** Ein hohes Surrogat vom Ende des letzten Stücks, das auf seinen zweiten Teil wartet. */
  private carry = '';

  /** Ein weiteres Stück Ausgabe, in der Reihenfolge, in der das Terminal es bekommt. */
  feed(chunk: string): void {
    if (chunk.length === 0) return;
    let data = this.carry + chunk;
    this.carry = '';
    if (isHighSurrogate(data.charCodeAt(data.length - 1))) {
      this.carry = data[data.length - 1];
      data = data.slice(0, -1);
    }
    let i = 0;
    while (i < data.length) {
      // Im Grundzustand bis zum nächsten Anfang einer Sequenz springen: Text ändert den Zustand nicht.
      if (this.state === S.GROUND) {
        const next = nextControl(data, i);
        if (next < 0) return;
        i = next;
      }
      const code = data.codePointAt(i) ?? 0;
      const length = code > 0xffff ? 2 : 1;
      this.step(code, data.slice(i, i + length));
      i += length;
    }
  }

  /** Der angefangene Rest am Ende der bisherigen Ausgabe; leer, wenn sie vollständig ist. */
  tail(): string {
    return this.sequence + this.carry;
  }

  private step(code: number, char: string): void {
    const entry = TABLE[(this.state << 8) | (code < NON_ASCII ? code : NON_ASCII)];
    const action = entry >> 4;
    let next = entry & 15;
    // ESC beendet OSC und DCS und beginnt dabei schon die nächste Sequenz.
    if ((action === A.OSC_END || action === A.DCS_UNHOOK) && code === 0x1b) next = S.ESCAPE;
    if (next === S.GROUND) {
      this.sequence = '';
    } else if (startsSequence(code)) {
      this.sequence = char;
    } else if (!(action === A.EXECUTE && EXECUTING_STATES.has(this.state))) {
      // Steuerzeichen, die xterm.js mitten in ESC oder CSI ausführt, gehören nicht in den Rest.
      this.sequence += char;
    }
    this.state = next;
  }
}

/** Die Stelle des nächsten Zeichens ab `from`, das den Grundzustand verlassen kann (ESC, CAN, SUB, C1), sonst -1. */
function nextControl(data: string, from: number): number {
  for (let i = from; i < data.length; i++) {
    const code = data.charCodeAt(i);
    if (code === 0x1b || (code >= 0x80 && code <= 0x9f)) return i;
  }
  return -1;
}

/** Der angefangene Rest am Ende von `data` (Ausgabe ab dem Grundzustand), wie `TailTracker` ihn nennt. */
export function incompleteTail(data: string): string {
  const tracker = new TailTracker();
  tracker.feed(data);
  return tracker.tail();
}
