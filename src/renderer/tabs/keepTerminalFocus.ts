import type { MouseEvent } from 'react';

/**
 * Klicks in Titelleiste, Tab-Leiste und Seitenleiste lassen den Fokus im Terminal. Nur ein offenes Umbenennen verliert
 * ihn und übernimmt damit den Namen.
 */
export function keepTerminalFocus(e: MouseEvent): void {
  if (!(document.activeElement instanceof HTMLInputElement)) e.preventDefault();
}
