// Die Taste für die Sprachaufnahme (Ticket 83), ohne DOM und ohne Electron: wie sie gespeichert ist, welche erlaubt sind
// und warum nicht, wie sie heisst und wie Windows sie kennt. Der Kern prüft damit, was er lädt, die Oberfläche, was der
// Nutzer drückt; was nur sie wissen kann (belegte Kürzel von THub, AltGr), steht in src/renderer/voiceKeyChoice.ts.

/** Eine Taste mit ihren Zusatztasten. */
export interface VoiceKey {
  /**
   * Ein Buchstabe, wie ihn die Taste schreibt (`M`), eine Ziffer der Zahlenreihe (`7`) oder sonst die Tastenposition
   * (`KeyboardEvent.code`, etwa `F9`, `ScrollLock`). Buchstaben zählen nicht nach der Position: Auf der Schweizer Tastatur
   * sind Z und Y vertauscht, und Windows meldet Tasten nach dem Buchstaben an.
   */
  key: string;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
}

/** Was davon in einem Tastendruck steckt (Teil von `KeyboardEvent`). */
export interface KeyPress {
  code: string;
  key: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

export function voiceKeyOf(e: KeyPress): VoiceKey {
  const digit = /^Digit(\d)$/.exec(e.code)?.[1];
  const letter = /^[a-z]$/i.test(e.key) ? e.key.toUpperCase() : /^Key([A-Z])$/.exec(e.code)?.[1];
  return { key: digit ?? letter ?? e.code, ctrl: e.ctrlKey, alt: e.altKey, shift: e.shiftKey };
}

const FUNCTION_KEY = /^F([1-9]|1\d|2[0-4])$/;
const WRITES = /^([A-Z]|\d|Space)$/;
/** Einzelne Tasten, mit denen man nichts schreibt und die im Terminal entbehrlich sind. */
const SPECIAL = /^(Pause|Insert|ScrollLock|(Media|Audio|Launch|Browser)\w+)$/;
const EDITS = /^(Enter|NumpadEnter|Escape|Tab|Backspace|Delete|Home|End|Page(Up|Down)|Arrow\w+)$/;
const SWITCHES = /^(CapsLock|NumLock)$/;

/** Warum eine Taste nicht geht, als Satz für die Einstellungen; `null`, wenn sie erlaubt ist. */
export function voiceKeyProblem({ key, ctrl, alt, shift }: VoiceKey): string | null {
  // Dazu schickt Windows einen Rechtsklick, und der fügt im Terminal die Zwischenablage ein.
  if (key === 'ContextMenu' || (key === 'F10' && shift && !ctrl && !alt)) return 'Diese Taste öffnet ein Menü.';
  if (FUNCTION_KEY.test(key)) return alt && key === 'F4' ? 'Diese Kombination gehört Windows.' : null;
  if (SPECIAL.test(key)) return ctrl || alt || shift ? 'Diese Taste geht nur ohne Ctrl, Alt und Shift.' : null;
  if (EDITS.test(key)) return 'Diese Taste brauchst du beim Tippen.';
  if (SWITCHES.test(key)) return 'Diese Taste schaltet etwas um.';
  if (!ctrl && !alt) return 'Damit schreibst du Text. Nimm eine Funktionstaste oder Ctrl bzw. Alt dazu.';
  if (!WRITES.test(key)) return 'Diese Taste liegt je nach Tastatur woanders. Nimm einen Buchstaben oder eine Ziffer.';
  if (key === 'Space' && alt && !ctrl) return 'Diese Kombination gehört Windows.';
  if (ctrl && !alt && !shift) return 'Diese Kombination braucht das Terminal. Nimm Alt oder Shift dazu.';
  return null;
}

/** Wie die Taste gespeichert ist, etwa `F9` oder `Ctrl+Alt+M`. */
export function formatVoiceKey({ key, ctrl, alt, shift }: VoiceKey): string {
  return [ctrl && 'Ctrl', alt && 'Alt', shift && 'Shift', key].filter(Boolean).join('+');
}

/** Liest eine gespeicherte Taste; `null`, wenn es keine ist oder keine erlaubte. */
export function parseVoiceKey(text: unknown): VoiceKey | null {
  if (typeof text !== 'string') return null;
  const parts = text.split('+');
  const key = parts.pop() ?? '';
  const voiceKey = { key, ctrl: parts.includes('Ctrl'), alt: parts.includes('Alt'), shift: parts.includes('Shift') };
  return key !== '' && formatVoiceKey(voiceKey) === text && voiceKeyProblem(voiceKey) === null ? voiceKey : null;
}

/** Ob dieser Tastendruck die gespeicherte Taste ist. */
export function isVoiceKey(text: string, e: KeyPress): boolean {
  return text !== '' && formatVoiceKey(voiceKeyOf(e)) === text;
}

const LABELS: Record<string, string> = {
  Insert: 'Einfügen',
  ScrollLock: 'Rollen',
  Space: 'Leertaste',
  MediaPlayPause: 'Wiedergabe',
};

/** Die Beschriftungen der Tasten, zur Anzeige mit „+“ dazwischen. */
export function voiceKeyLabels(text: string): string[] {
  return text === '' ? [] : text.split('+').map((part) => LABELS[part] ?? part);
}

/** Sondertasten, die Electron unter eigenem Namen bei Windows anmelden kann. */
const ACCELERATORS: Record<string, string> = {
  Insert: 'Insert',
  ScrollLock: 'Scrolllock',
  Space: 'Space',
  MediaPlayPause: 'MediaPlayPause',
  MediaStop: 'MediaStop',
  MediaTrackNext: 'MediaNextTrack',
  MediaTrackPrevious: 'MediaPreviousTrack',
  AudioVolumeMute: 'VolumeMute',
  AudioVolumeUp: 'VolumeUp',
  AudioVolumeDown: 'VolumeDown',
};

/**
 * Die Taste für `globalShortcut` von Electron; `null`, wenn es sie nicht kennt (etwa `Pause`): Dann wirkt sie nur im
 * Fenster von THub.
 */
export function voiceKeyAccelerator(text: string): string | null {
  const voiceKey = parseVoiceKey(text);
  if (!voiceKey) return null;
  const { key } = voiceKey;
  const name = FUNCTION_KEY.test(key) || /^[A-Z0-9]$/.test(key) ? key : ACCELERATORS[key];
  return name ? formatVoiceKey({ ...voiceKey, key: name }) : null;
}
