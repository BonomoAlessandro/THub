import { describe, expect, it } from 'vitest';
import { SHORTCUTS, REMOTE_SHORTCUTS } from '../../src/renderer/shortcuts';
import { chooseVoiceKey, type ChosenKey } from '../../src/renderer/voiceKeyChoice';
import {
  isVoiceKey,
  parseVoiceKey,
  voiceKeyAccelerator,
  voiceKeyLabels,
  type KeyPress,
} from '../../src/shared/voiceKey';

// Die Taste für die Sprachaufnahme (Ticket 83): welche erlaubt sind, warum nicht, und wie sie gespeichert wird.

/** Ein Tastendruck, etwa `Ctrl+Alt+KeyM`; das Zeichen nach der Schweizer Tastatur, soweit es zählt. */
function press(combo: string, key?: string): ChosenKey {
  const parts = combo.split('+');
  const code = parts.pop()!;
  const shiftKey = parts.includes('Shift');
  const letter = /^Key([A-Z])$/.exec(code)?.[1].toLowerCase();
  const made = key ?? (letter ? (shiftKey ? letter.toUpperCase() : letter) : (/^Digit(\d)$/.exec(code)?.[1] ?? code));
  return {
    code,
    key: made,
    ctrlKey: parts.includes('Ctrl'),
    altKey: parts.includes('Alt'),
    metaKey: parts.includes('Meta'),
    shiftKey,
    altGraph: parts.includes('AltGr'),
  };
}

const chosen = (combo: string, key?: string): string | undefined => {
  const choice = chooseVoiceKey(press(combo, key));
  return choice && 'key' in choice ? choice.key : undefined;
};
const problem = (combo: string, key?: string): string | undefined => {
  const choice = chooseVoiceKey(press(combo, key));
  return choice && 'problem' in choice ? choice.problem : undefined;
};

describe('Taste für die Aufnahme wählen', () => {
  it('erlaubt einzelne Tasten, die keinen Text schreiben', () => {
    for (const code of ['F1', 'F9', 'F12', 'F13', 'F24', 'Pause', 'Insert', 'ScrollLock', 'MediaPlayPause', 'LaunchApp2']) {
      expect(chosen(code), code).toBe(code);
    }
    expect(chosen('Shift+F9')).toBe('Shift+F9');
  });

  it('und Kombinationen mit Ctrl oder Alt, die das Terminal nicht braucht', () => {
    expect(chosen('Alt+KeyM')).toBe('Alt+M');
    expect(chosen('Ctrl+Alt+KeyM')).toBe('Ctrl+Alt+M');
    expect(chosen('Ctrl+Shift+KeyM')).toBe('Ctrl+Shift+M');
    expect(chosen('Ctrl+Alt+Digit7')).toBe('Ctrl+Alt+7');
    expect(chosen('Ctrl+F9')).toBe('Ctrl+F9');
    expect(chosen('Ctrl+Alt+Space', ' ')).toBe('Ctrl+Alt+Space');
  });

  it('Buchstaben zählen nach dem, was die Taste schreibt: Auf der Schweizer Tastatur liegt Z auf der Position von Y', () => {
    expect(chosen('Ctrl+Alt+KeyY', 'z')).toBe('Ctrl+Alt+Z');
    expect(isVoiceKey('Ctrl+Alt+Z', press('Ctrl+Alt+KeyY', 'z'))).toBe(true);
    expect(isVoiceKey('Ctrl+Alt+Z', press('Ctrl+Alt+KeyZ', 'y'))).toBe(false);
  });

  it('lehnt jede andere mit einem Grund ab', () => {
    const text = /schreibst du Text/;
    for (const code of ['KeyA', 'Shift+KeyA', 'Digit5', 'Numpad5', 'Comma', 'IntlBackslash']) expect(problem(code), code).toMatch(text);
    expect(problem('Space', ' ')).toMatch(text);
    for (const code of ['Enter', 'NumpadEnter', 'Tab', 'ArrowUp', 'Backspace', 'Delete', 'Home', 'PageDown']) {
      expect(problem(code), code).toMatch(/beim Tippen/);
    }
    expect(problem('Shift+Enter')).toMatch(/beim Tippen/);
    expect(problem('Ctrl+Alt+Enter')).toMatch(/beim Tippen/);
    for (const code of ['Ctrl+KeyC', 'Ctrl+KeyD', 'Ctrl+KeyZ', 'Ctrl+KeyR', 'Ctrl+KeyK']) {
      expect(problem(code), code).toMatch(/braucht das Terminal/);
    }
    expect(problem('CapsLock')).toMatch(/schaltet etwas um/);
    for (const code of ['ContextMenu', 'Shift+F10']) expect(problem(code), code).toMatch(/öffnet ein Menü/);
    for (const code of ['Ctrl+Pause', 'Shift+Insert', 'Ctrl+Insert']) expect(problem(code), code).toMatch(/nur ohne Ctrl/);
    for (const code of ['Alt+F4', 'Meta+KeyM', 'Alt+Space']) expect(problem(code), code).toMatch(/Windows/);
    expect(problem('Ctrl+Alt+Comma', ',')).toBeDefined();
    expect(problem('', 'Unidentified')).toMatch(/erkennt diese Taste nicht/);
  });

  it('was auf der Tastatur ein Zeichen schreibt, geht nicht: AltGr und Ctrl+Alt an seiner Stelle', () => {
    expect(problem('AltGr+Digit2', '@')).toMatch(/ein Zeichen/);
    expect(problem('Ctrl+Alt+KeyE', '€')).toMatch(/ein Zeichen/);
    expect(problem('Ctrl+Alt+AltGr+KeyM', 'm')).toMatch(/ein Zeichen/);
  });

  it('was THub schon belegt, nennt sein Kürzel', () => {
    expect(problem('F2')).toBe('Belegt THub schon: „Tab umbenennen“.');
    expect(problem('Ctrl+Shift+KeyT')).toBe('Belegt THub schon: „Neues Terminal“.');
    expect(problem('Ctrl+Shift+KeyR')).toBe('Belegt THub schon: „Rechner wechseln“.');
    // Jedes Kürzel der Tabelle nach der Tastenposition.
    for (const { triggers, label } of [...SHORTCUTS, ...REMOTE_SHORTCUTS]) {
      for (const t of triggers) {
        if (t.by !== 'code') continue;
        const combo = [t.ctrl && 'Ctrl', t.shift && 'Shift', t.code].filter(Boolean).join('+');
        expect(chosen(combo), `${label}: ${combo}`).toBeUndefined();
      }
    }
  });

  it('Escape bricht ab, eine Zusatztaste allein wartet auf die nächste', () => {
    expect(chooseVoiceKey(press('Escape'))).toEqual({ cancel: true });
    for (const [code, key] of [['Ctrl+ControlLeft', 'Control'], ['Alt+AltLeft', 'Alt'], ['Shift+ShiftLeft', 'Shift'], ['AltGr+AltRight', 'AltGraph']]) {
      expect(chooseVoiceKey(press(code, key)), code).toBeNull();
    }
  });
});

describe('Gespeicherte Taste', () => {
  it('liest nur, was erlaubt ist und so geschrieben wird', () => {
    for (const text of ['F9', 'Pause', 'Ctrl+Alt+M', 'Shift+F5', 'Ctrl+Shift+Space']) expect(parseVoiceKey(text), text).not.toBeNull();
    for (const text of ['', 'M', 'Enter', 'Ctrl+C', 'Alt+Ctrl+M', 'ctrl+alt+m', 'F25', 'F9+', 'Alt+F4', 5, null, undefined, {}]) {
      expect(parseVoiceKey(text), String(text)).toBeNull();
    }
  });

  it('passt nur auf genau diese Taste; ohne gewählte passt keine', () => {
    const is = (text: string, combo: string) => isVoiceKey(text, press(combo) as KeyPress);
    expect(is('F9', 'F9')).toBe(true);
    expect(is('F9', 'Shift+F9')).toBe(false);
    expect(is('Ctrl+Alt+M', 'Ctrl+Alt+KeyM')).toBe(true);
    expect(is('Ctrl+Alt+M', 'Alt+KeyM')).toBe(false);
    expect(is('', 'F9')).toBe(false);
  });

  it('hat eine Beschriftung und einen Namen für Windows, wenn Electron die Taste kennt', () => {
    expect(voiceKeyLabels('Ctrl+Alt+M')).toEqual(['Ctrl', 'Alt', 'M']);
    expect(voiceKeyLabels('ScrollLock')).toEqual(['Rollen']);
    expect(voiceKeyLabels('')).toEqual([]);
    expect(voiceKeyAccelerator('F9')).toBe('F9');
    expect(voiceKeyAccelerator('Ctrl+Alt+M')).toBe('Ctrl+Alt+M');
    expect(voiceKeyAccelerator('ScrollLock')).toBe('Scrolllock');
    expect(voiceKeyAccelerator('MediaTrackNext')).toBe('MediaNextTrack');
    expect(voiceKeyAccelerator('Pause')).toBeNull();
    expect(voiceKeyAccelerator('')).toBeNull();
    expect(voiceKeyAccelerator('Enter')).toBeNull();
  });
});
