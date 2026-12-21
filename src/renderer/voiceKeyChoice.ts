// Welche Taste der Nutzer für die Sprachaufnahme wählen darf (Ticket 83), beim Drücken in den Einstellungen: die Regeln
// aus src/shared/voiceKey.ts und dazu, was nur die Oberfläche weiss: die Kürzel von THub und ob die Taste gerade ein
// Zeichen schreibt (AltGr). Ohne DOM wie shortcuts.ts.

import { formatVoiceKey, voiceKeyOf, voiceKeyProblem } from '../shared/voiceKey';
import { matchShortcut, type KeyInput } from './shortcuts';

export interface ChosenKey extends KeyInput {
  /** AltGr ist gedrückt, oder Ctrl+Alt steht auf dieser Tastatur dafür (`getModifierState('AltGraph')`). */
  altGraph: boolean;
}

/**
 * Was ein Tastendruck beim Wählen bedeutet: `cancel` (Escape), die Taste, wie sie gespeichert wird, oder warum sie nicht
 * geht. `null`, solange erst eine Zusatztaste gedrückt ist.
 */
export type VoiceKeyChoice = { cancel: true } | { key: string } | { problem: string } | null;

const MODIFIER = /^(Control|Alt|Shift|Meta|AltGraph)/;

export function chooseVoiceKey(e: ChosenKey): VoiceKeyChoice {
  if (MODIFIER.test(e.key) || MODIFIER.test(e.code)) return null;
  const voiceKey = voiceKeyOf(e);
  const plain = !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey;
  if (voiceKey.key === 'Escape' && plain) return { cancel: true };
  if (e.metaKey) return { problem: 'Kombinationen mit der Windows-Taste gehören Windows.' };
  // Mit AltGr sieht Chromium je nach Zeichen Ctrl+Alt oder gar keine Zusatztaste.
  if (e.altGraph || (e.ctrlKey && e.altKey && e.key.length === 1 && !/^[a-z0-9 ]$/i.test(e.key))) {
    return { problem: 'Das schreibt auf deiner Tastatur ein Zeichen.' };
  }
  if (e.code === '' || e.code === 'Unidentified') return { problem: 'THub erkennt diese Taste nicht.' };
  const own = matchShortcut(e, { remote: true });
  // Ctrl+C und Ctrl+V lässt THub meist dem Terminal; dafür hat die Regel ihren eigenen Satz.
  if (own && !(own.trigger.by === 'code' && own.trigger.shared)) {
    return { problem: `Belegt THub schon: „${own.shortcut.label}“.` };
  }
  const problem = voiceKeyProblem(voiceKey);
  return problem ? { problem } : { key: formatVoiceKey(voiceKey) };
}
