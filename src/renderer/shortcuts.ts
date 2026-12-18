// Tastenkürzel der App: eine einzige Tabelle, nach der die Tasten verarbeitet werden und aus der die Übersicht
// „Tastenkürzel“ entsteht, damit beide nie auseinanderlaufen. Reine Zuordnung von Taste zu Aktion, ohne DOM, damit sie
// sich prüfen lässt. Alles, was hier nicht steht, geht ans Terminal, insbesondere Ctrl+K. Ctrl+C und Ctrl+V stehen darin,
// gehören aber weiter dem Programm, wenn THub nichts zu kopieren bzw. einzufügen hat (`shared`, Ticket 34): ohne
// Markierung von THub geht Ctrl+C ans Programm (Abbrechen), in PowerShell ohne Bracketed Paste Ctrl+V an PSReadLine.
// Kürzel der Fernsteuerung (Ticket 65) stehen in einer eigenen Tabelle; es gibt sie nur mit Freischaltung (`remote`).
// Die eine Taste, die der Nutzer selbst wählt (Sprachaufnahme, Ticket 83), steht in den Einstellungen; hier kommt sie nur
// in die Übersicht. Ihre Regeln stehen in voiceKeyChoice.ts, verarbeitet wird sie am Sprach-Knopf.

import { voiceKeyLabels } from '../shared/voiceKey';

export type ShortcutAction =
  | { type: 'newTab' }
  | { type: 'closeTab' }
  /** Den zuletzt geschlossenen Tab wieder öffnen. */
  | { type: 'reopenTab' }
  | { type: 'copy' }
  | { type: 'paste' }
  | { type: 'nextTab' }
  | { type: 'previousTab' }
  /** Zum Tab an Position `index` (ab 0). */
  | { type: 'tabAt'; index: number }
  | { type: 'renameTab' }
  /** Schriftgrösse aller Terminals einen Schritt grösser (1) oder kleiner (-1). */
  | { type: 'fontSize'; step: 1 | -1 }
  /** Schriftgrösse aller Terminals zurück auf den Standard. */
  | { type: 'resetFontSize' }
  /** Die Befehlspalette öffnen. */
  | { type: 'palette' }
  /** Zum Aufgaben-Tab, oder er entsteht (Ticket 44). */
  | { type: 'openTasks' }
  /** Rechner wechseln (Ticket 65): hin und her oder das Menü des Umschalters. */
  | { type: 'switchComputer' };

/** Die Angaben eines Tastendrucks, die für die Kürzel zählen (Teil von `KeyboardEvent`). */
export interface KeyInput {
  /** Tastenposition, unabhängig vom Layout (z.B. "Digit1"). */
  code: string;
  /** Erzeugtes Zeichen im eingestellten Layout, mit Shift, ohne Ctrl (z.B. "+" für Shift+1 auf der Schweizer Tastatur). */
  key: string;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
}

/** Die Angaben einer Bewegung des Mausrads, die für die Kürzel zählen (Teil von `WheelEvent`). */
export interface WheelInput {
  ctrlKey: boolean;
}

/** Die Abschnitte der Übersicht, in dieser Reihenfolge. */
export const SHORTCUT_GROUPS = ['Tabs', 'Bearbeiten', 'Darstellung', 'Fenster'] as const;
export type ShortcutGroup = (typeof SHORTCUT_GROUPS)[number];

/** Wie ein Kürzel erkannt wird. */
export type Trigger =
  /**
   * Nach der Tastenposition (`KeyboardEvent.code`), mit genau diesen Zusatztasten, z.B. Ctrl+Shift+T.
   * Mit `shared` gehört die Taste sonst dem Programm im Terminal (Ctrl+C, Ctrl+V): THub nimmt sie nur, wenn es beim
   * Tastendruck tatsächlich kopiert bzw. einfügt (`resolveShortcut`); sonst geht sie unverändert durch. `note` steht in
   * der Übersicht hinter der Taste, z.B. „nur mit Markierung“.
   */
  | { by: 'code'; code: string; ctrl?: true; shift?: true; shared?: true; note?: string }
  /** Ctrl mit einer Ziffer 1 bis 9 der Zahlenreihe, nach der Tastenposition; die Ziffer zählt als Wert. */
  | { by: 'digit' }
  /**
   * Ctrl+Shift mit dem erzeugten Buchstaben: Auf der Schweizer und der deutschen Tastatur sind Z und Y gegenüber der
   * US-Tastatur vertauscht. Erzeugt die Taste keinen lateinischen Buchstaben (etwa im russischen Layout), zählt die
   * Tastenposition wie auf der US-Tastatur.
   */
  | { by: 'letter'; letter: string }
  /**
   * Ctrl mit dem erzeugten Zeichen, für Tasten, die je nach Layout woanders liegen: `+` auf der Schweizer Tastatur auf
   * Shift+1, auf der US-Tastatur auf Shift+=; dazu der Ziffernblock. Mit `anyShift` darf Shift gedrückt sein, weil
   * manches Layout es für das Zeichen braucht. `aliases` zählen gleich, erscheinen aber nicht in der Übersicht.
   */
  | { by: 'char'; char: string; aliases?: string[]; anyShift?: true }
  /** Ctrl + Mausrad; die Richtung (1 nach oben, -1 nach unten) zählt als Wert. */
  | { by: 'wheel' };

/** Ein Tastenkürzel der App: wo es in der Übersicht steht, wie es erkannt wird und was es tut. */
export interface Shortcut {
  /** Kennung, z.B. für den Hinweis auf das Kürzel neben einem Befehl der Palette. */
  id: string;
  group: ShortcutGroup;
  /** Was es tut, so wie die Übersicht es nennt. */
  label: string;
  /** Gleichwertige Tasten, z.B. Ctrl+Tab und Ctrl+PageDown. */
  triggers: Trigger[];
  /** Die Aktion; `value` ist die Ziffer bei Ctrl+1 … 9 bzw. die Richtung beim Mausrad, sonst 0. */
  action(value: number): ShortcutAction;
}

/** Alle Tastenkürzel von THub, in der Reihenfolge der Übersicht. */
export const SHORTCUTS: readonly Shortcut[] = [
  {
    id: 'newTab',
    group: 'Tabs',
    label: 'Neues Terminal',
    triggers: [{ by: 'code', code: 'KeyT', ctrl: true, shift: true }],
    action: () => ({ type: 'newTab' }),
  },
  {
    id: 'closeTab',
    group: 'Tabs',
    label: 'Tab schliessen',
    triggers: [{ by: 'code', code: 'KeyW', ctrl: true, shift: true }],
    action: () => ({ type: 'closeTab' }),
  },
  {
    id: 'reopenTab',
    group: 'Tabs',
    label: 'Zuletzt geschlossenen Tab wieder öffnen',
    triggers: [{ by: 'letter', letter: 'z' }],
    action: () => ({ type: 'reopenTab' }),
  },
  {
    id: 'nextTab',
    group: 'Tabs',
    label: 'Nächster Tab',
    triggers: [
      { by: 'code', code: 'Tab', ctrl: true },
      { by: 'code', code: 'PageDown', ctrl: true },
    ],
    action: () => ({ type: 'nextTab' }),
  },
  {
    id: 'previousTab',
    group: 'Tabs',
    label: 'Vorheriger Tab',
    triggers: [
      { by: 'code', code: 'Tab', ctrl: true, shift: true },
      { by: 'code', code: 'PageUp', ctrl: true },
    ],
    action: () => ({ type: 'previousTab' }),
  },
  {
    id: 'tabAt',
    group: 'Tabs',
    label: 'Zum ersten bis neunten Tab',
    triggers: [{ by: 'digit' }],
    action: (digit) => ({ type: 'tabAt', index: digit - 1 }),
  },
  {
    id: 'renameTab',
    group: 'Tabs',
    label: 'Tab umbenennen',
    triggers: [{ by: 'code', code: 'F2' }],
    action: () => ({ type: 'renameTab' }),
  },
  {
    id: 'copy',
    group: 'Bearbeiten',
    label: 'Kopieren',
    // Ctrl+C wie im Windows Terminal: kopiert nur, wenn THub etwas markiert hat; sonst bricht es im Programm ab.
    triggers: [
      { by: 'code', code: 'KeyC', ctrl: true, shift: true },
      { by: 'code', code: 'KeyC', ctrl: true, shared: true, note: 'nur mit Markierung' },
    ],
    action: () => ({ type: 'copy' }),
  },
  {
    id: 'paste',
    group: 'Bearbeiten',
    label: 'Einfügen',
    // Ctrl+V fügt überall ein; in PowerShell ohne Bracketed Paste fügt PSReadLine selbst ein.
    triggers: [
      { by: 'code', code: 'KeyV', ctrl: true, shift: true },
      { by: 'code', code: 'KeyV', ctrl: true, shared: true },
    ],
    action: () => ({ type: 'paste' }),
  },
  {
    id: 'fontBigger',
    group: 'Darstellung',
    label: 'Schrift grösser',
    // `=` zählt wie `+` (US-Tastatur ohne Shift, wie in Browsern).
    triggers: [{ by: 'char', char: '+', aliases: ['='], anyShift: true }],
    action: () => ({ type: 'fontSize', step: 1 }),
  },
  {
    id: 'fontSmaller',
    group: 'Darstellung',
    label: 'Schrift kleiner',
    triggers: [{ by: 'char', char: '-', anyShift: true }],
    action: () => ({ type: 'fontSize', step: -1 }),
  },
  {
    id: 'fontReset',
    group: 'Darstellung',
    label: 'Schriftgrösse zurücksetzen',
    // In der Zahlenreihe oder auf dem Ziffernblock; ohne Shift, sonst wäre es auf der Schweizer Tastatur `=`.
    triggers: [{ by: 'char', char: '0' }],
    action: () => ({ type: 'resetFontSize' }),
  },
  {
    id: 'fontWheel',
    group: 'Darstellung',
    label: 'Schriftgrösse ändern',
    triggers: [{ by: 'wheel' }],
    action: (direction) => ({ type: 'fontSize', step: direction < 0 ? -1 : 1 }),
  },
  {
    id: 'palette',
    group: 'Fenster',
    label: 'Befehlspalette',
    triggers: [{ by: 'code', code: 'KeyP', ctrl: true, shift: true }],
    action: () => ({ type: 'palette' }),
  },
  {
    id: 'openTasks',
    group: 'Fenster',
    label: 'Aufgaben öffnen',
    // Nach dem erzeugten Buchstaben wie Ctrl+Shift+Z: auf der französischen Tastatur liegt A woanders (Ticket 44).
    triggers: [{ by: 'letter', letter: 'a' }],
    action: () => ({ type: 'openTasks' }),
  },
];

/**
 * Kürzel der Fernsteuerung (Ticket 65), nur mit Freischaltung: ohne sie weder Kürzel noch Eintrag in der Übersicht.
 * `Ctrl+Shift+R` zählt nach dem erzeugten Buchstaben wie `Ctrl+Shift+A`.
 */
export const REMOTE_SHORTCUTS: readonly Shortcut[] = [
  {
    id: 'switchComputer',
    group: 'Fenster',
    label: 'Rechner wechseln',
    triggers: [{ by: 'letter', letter: 'r' }],
    action: () => ({ type: 'switchComputer' }),
  },
];

/** Welche Kürzel gelten. */
export interface ShortcutOptions {
  /**
   * Die Fernsteuerung ist freigeschaltet (Ticket 65); dann gelten auch ihre Kürzel. Für die Tasten nur, solange es einen
   * Rechner gibt, den dieser steuern kann; sonst geht `Ctrl+Shift+R` ans Terminal.
   */
  remote?: boolean;
  /** Die gewählte Taste für die Sprachaufnahme, nur für die Übersicht; leer heisst nicht gewählt (Ticket 83). */
  voiceKey?: string;
}

/** Die Tabelle, die gilt. */
function table(options: ShortcutOptions = {}): readonly Shortcut[] {
  return options.remote ? [...SHORTCUTS, ...REMOTE_SHORTCUTS] : SHORTCUTS;
}

/** Ein erkanntes Kürzel: der Eintrag der Tabelle, der passende Auslöser und die Aktion, die er für diese Taste liefert. */
export interface ShortcutMatch {
  shortcut: Shortcut;
  trigger: Trigger;
  action: ShortcutAction;
}

/**
 * Sucht das Kürzel zu einem Tastendruck in der Tabelle; `null`, wenn die Taste ans Terminal gehört.
 * Mit Alt (auch AltGr, das Windows als Ctrl+Alt meldet) ist nie ein Kürzel gemeint. Zuerst zählt die Tastenposition,
 * dann das erzeugte Zeichen: So bleibt Ctrl+1 auch dort der Sprung zum ersten Tab, wo die Taste ein Zeichen wie `-`
 * erzeugt.
 */
export function matchShortcut(e: KeyInput, options: ShortcutOptions = {}): ShortcutMatch | null {
  if (e.altKey || e.metaKey) return null;
  const shortcuts = table(options);
  return findMatch(e, BY_POSITION, shortcuts) ?? findMatch(e, BY_CHARACTER, shortcuts);
}

/**
 * Liefert die Aktion zu einem Tastendruck oder `null`, wenn die Taste ans Terminal gehört.
 * Eine Taste, die sonst dem Programm gehört (`shared`: Ctrl+C, Ctrl+V), nimmt THub nur, wenn `takesShared` es für die
 * Aktion beim Tastendruck bejaht (`takesSharedKey` in `commands.ts`); ohne die Angabe gilt die Tabelle allein.
 */
export function resolveShortcut(
  e: KeyInput,
  takesShared: (action: ShortcutAction) => boolean = () => true,
  options: ShortcutOptions = {},
): ShortcutAction | null {
  const match = matchShortcut(e, options);
  if (!match) return null;
  if (isShared(match.trigger) && !takesShared(match.action)) return null;
  return match.action;
}

/** Ob die Taste sonst dem Programm im Terminal gehört (siehe `Trigger`). */
function isShared(t: Trigger): boolean {
  return t.by === 'code' && t.shared === true;
}

/**
 * Liefert die Aktion zu einem Schritt des Mausrads (`direction`: 1 nach oben, -1 nach unten) oder `null`, wenn das
 * Mausrad normal scrollen soll.
 */
export function resolveWheel(e: WheelInput, direction: 1 | -1): ShortcutAction | null {
  if (!e.ctrlKey) return null;
  const shortcut = SHORTCUTS.find((s) => s.triggers.some((t) => t.by === 'wheel'));
  return shortcut ? shortcut.action(direction) : null;
}

const BY_POSITION = new Set<Trigger['by']>(['code', 'digit']);
const BY_CHARACTER = new Set<Trigger['by']>(['letter', 'char']);

function findMatch(e: KeyInput, kinds: Set<Trigger['by']>, shortcuts: readonly Shortcut[]): ShortcutMatch | null {
  for (const shortcut of shortcuts) {
    for (const trigger of shortcut.triggers) {
      if (!kinds.has(trigger.by)) continue;
      const value = triggerValue(trigger, e);
      if (value !== null) return { shortcut, trigger, action: shortcut.action(value) };
    }
  }
  return null;
}

/** Ob die Taste zum Auslöser passt; dann sein Wert (die Ziffer bei Ctrl+1 … 9, sonst 0), sonst `null`. */
function triggerValue(t: Trigger, e: KeyInput): number | null {
  switch (t.by) {
    case 'code':
      return e.code === t.code && e.ctrlKey === (t.ctrl === true) && e.shiftKey === (t.shift === true) ? 0 : null;
    case 'digit': {
      const digit = /^Digit([1-9])$/.exec(e.code);
      return digit && e.ctrlKey && !e.shiftKey ? Number(digit[1]) : null;
    }
    case 'letter':
      return e.ctrlKey && e.shiftKey && isLetter(e, t.letter) ? 0 : null;
    case 'char':
      if (!e.ctrlKey || (e.shiftKey && !t.anyShift)) return null;
      return e.key === t.char || (t.aliases ?? []).includes(e.key) ? 0 : null;
    case 'wheel':
      return null;
  }
}

/** Ob die Taste diesen Buchstaben erzeugt; ohne lateinischen Buchstaben zählt die Tastenposition (siehe `Trigger`). */
function isLetter(e: KeyInput, letter: string): boolean {
  if (/^[a-z]$/i.test(e.key)) return e.key.toLowerCase() === letter;
  return e.code === `Key${letter.toUpperCase()}`;
}

// ---------- Anzeige ----------

/**
 * Eine Tastenkombination zur Anzeige: Tasten mit „+“ dazwischen; `through` setzt eine Reihe fort (Ctrl+1 … 9),
 * `gesture` ist eine Bewegung statt einer Taste (Ctrl + Mausrad), `note` ein Zusatz dahinter („nur mit Markierung“).
 */
export interface KeyCombo {
  keys: string[];
  through?: string;
  gesture?: string;
  note?: string;
}

/** Ein Abschnitt der Übersicht mit seinen Kürzeln, in der Reihenfolge der Tabelle. */
export interface ShortcutSection {
  group: ShortcutGroup;
  shortcuts: { shortcut: Pick<Shortcut, 'id' | 'label'>; combos: KeyCombo[] }[];
}

/** Die Übersicht der Tastenkürzel, erzeugt aus der Tabelle: jedes Kürzel einmal, nach Abschnitten. */
export function shortcutOverview(options: ShortcutOptions = {}): ShortcutSection[] {
  const shortcuts = table(options);
  const { voiceKey } = options;
  const keys = voiceKeyLabels(voiceKey ?? '');
  const voice = {
    shortcut: { id: 'voiceKey', label: 'Sprachaufnahme starten und beenden' },
    combos: keys.length > 0 ? [{ keys }] : [],
  };
  return SHORTCUT_GROUPS.map((group) => ({
    group,
    shortcuts: [
      ...shortcuts
        .filter((s) => s.group === group)
        .map((shortcut) => ({ shortcut, combos: shortcut.triggers.map(triggerCombo) })),
      ...(group === 'Fenster' && voiceKey !== undefined ? [voice] : []),
    ],
  })).filter((section) => section.shortcuts.length > 0);
}

/** Die erste Tastenkombination eines Kürzels als Text, z.B. „Ctrl+Shift+T“, als Hinweis neben einem Befehl. */
export function shortcutHint(id: string): string | undefined {
  const trigger = [...SHORTCUTS, ...REMOTE_SHORTCUTS].find((s) => s.id === id)?.triggers[0];
  return trigger ? comboText(triggerCombo(trigger)) : undefined;
}

/**
 * Eine Tastenkombination als Text, z.B. „Ctrl+Shift+T“, „Ctrl+1 … 9“, „Ctrl + Mausrad“ oder
 * „Ctrl+C (nur mit Markierung)“.
 */
export function comboText(combo: KeyCombo): string {
  const keys = combo.keys.join('+');
  if (combo.through) return `${keys} … ${combo.through}`;
  if (combo.gesture) return `${keys} + ${combo.gesture}`;
  if (combo.note) return `${keys} (${combo.note})`;
  return keys;
}

/** Wie der Auslöser in der Übersicht erscheint. */
function triggerCombo(t: Trigger): KeyCombo {
  switch (t.by) {
    case 'code': {
      const keys = [...(t.ctrl ? ['Ctrl'] : []), ...(t.shift ? ['Shift'] : []), keyName(t.code)];
      return t.note ? { keys, note: t.note } : { keys };
    }
    case 'digit':
      return { keys: ['Ctrl', '1'], through: '9' };
    case 'letter':
      return { keys: ['Ctrl', 'Shift', t.letter.toUpperCase()] };
    case 'char':
      return { keys: ['Ctrl', t.char] };
    case 'wheel':
      return { keys: ['Ctrl'], gesture: 'Mausrad' };
  }
}

/** Beschriftung einer Taste nach ihrer Position: „KeyT“ → „T“, „Digit1“ → „1“, sonst der Name („Tab“, „F2“). */
function keyName(code: string): string {
  return /^(?:Key|Digit)(.)$/.exec(code)?.[1] ?? code;
}
