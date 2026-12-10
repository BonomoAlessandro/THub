// Wortlaut zum Wachhalten eines entfernten Rechners und zum Schliessen eines freigegebenen (Ticket 70, Spezifikation
// „Fernsteuerung“ → „Wachhalten“, „Schliessen“), ohne DOM, damit er sich prüfen lässt.

import type { HostKeepAwake } from '../../shared/remoteComputers';
import type { QuitQuestion } from '../../shared/types';

/** Der Eintrag „Wach halten“ unter einem erreichbaren entfernten Rechner im Umschalter. */
export interface KeepAwakeEntryText {
  label: string;
  /** Häkchen nach der wirksamen Stufe: Der Rechner wird gerade wach gehalten. */
  checked: boolean;
  /** Nur wählbar, wenn ausser dem Aussetzen etwas den Rechner wach hält; sonst gedämpft mit dem Grund. */
  enabled: boolean;
}

/** „Wach halten“ mit Häkchen, ohne (ausgesetzt) oder gedämpft mit dem Grund, warum nichts ihn wach hält. */
export function keepAwakeEntryText(awake: HostKeepAwake): KeepAwakeEntryText {
  switch (awake.kind) {
    case 'awake':
      return { label: 'Wach halten', checked: true, enabled: true };
    case 'paused':
      return { label: 'Wach halten', checked: false, enabled: true };
    case 'idle':
      return { label: `Wach halten · ${IDLE_TEXT[awake.why]}`, checked: false, enabled: false };
  }
}

const IDLE_TEXT: Record<'battery' | 'off' | 'failed', string> = {
  battery: 'auf Akku',
  off: 'dort ausgeschaltet',
  failed: 'dort gescheitert',
};

/** Die Rückfrage vor dem Aussetzen: Danach schläft der Rechner nach der dort eingestellten Zeit ein. */
export function sleepQuestion(name: string): { title: string; text: string; confirm: string } {
  return {
    title: `${name} einschlafen lassen?`,
    text: `${name} schläft nach der dort eingestellten Zeit ein, auch wenn Claude noch arbeitet oder du gerade steuerst. Aufwecken geht von hier aus nicht.`,
    confirm: 'Einschlafen lassen',
  };
}

/** Die Rückfrage beim Schliessen eines freigegebenen Rechners; steuert gerade ein Rechner, nennt sie ihn. */
export function quitQuestionText(question: QuitQuestion): { title: string; lines: string[]; confirm: string } {
  const lines = ['Dieser Rechner ist für die Fernsteuerung freigegeben. Nach dem Schliessen ist er nicht mehr erreichbar.'];
  if (question.controller) lines.push(`Gerade steuert ihn ${question.controller}.`);
  return { title: 'THub schliessen?', lines, confirm: 'THub schliessen' };
}
