// Aufbau des Aufgaben-Tabs (Ticket 44): links die Übersicht, rechts das Terminal mit Claude, dazwischen eine ziehbare
// Trennlinie. Reine Rechnungen ohne DOM, damit sie sich prüfen lassen.

import { TASKS_CLAUDE_WIDTH } from '../../shared/types';

/** So schmal wird die Übersicht beim Ziehen höchstens, in px. */
export const MIN_OVERVIEW_PX = 220;
/** So schmal wird das Claude-Fenster beim Ziehen höchstens, in px: genug für Claudes Eingabe. */
export const MIN_CLAUDE_PX = 280;

/** Waagrechte Lage der Fläche, die sich Übersicht und Claude teilen, wie aus `getBoundingClientRect`. */
export interface AreaSpan {
  left: number;
  right: number;
}

/**
 * Der Anteil des Claude-Fensters, wenn die Trennlinie an `x` steht: der Abstand von `x` bis zum rechten Rand, geteilt
 * durch die Breite der Fläche. Beide Seiten bleiben mindestens `MIN_OVERVIEW_PX` bzw. `MIN_CLAUDE_PX` breit; reicht die
 * Fläche dafür nicht, teilen sie sie hälftig. Dazu gelten die Grenzen von `TASKS_CLAUDE_WIDTH`. Gerundet auf drei
 * Stellen, damit der gespeicherte Wert lesbar bleibt.
 */
export function claudeWidthAt(x: number, area: AreaSpan): number {
  const width = area.right - area.left;
  if (width < MIN_OVERVIEW_PX + MIN_CLAUDE_PX) return 0.5;
  const claude = Math.min(width - MIN_OVERVIEW_PX, Math.max(MIN_CLAUDE_PX, area.right - x));
  const share = Math.min(TASKS_CLAUDE_WIDTH.max, Math.max(TASKS_CLAUDE_WIDTH.min, claude / width));
  return Math.round(share * 1000) / 1000;
}
