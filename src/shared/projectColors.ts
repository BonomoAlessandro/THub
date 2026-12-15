// Farbe pro Projekt (Ticket 75): die Palette, gemeinsam für Kern und Oberfläche. Der Kern und der Snapshot der Tabs nennen
// nur die Nummer einer Farbe (ab 0); ihre Werte für hell und dunkel stehen als Design-Variablen `--project-1` …
// `--project-8` in tokens.css. Die Projekt-Farben sind ein Kennzeichen am Tab, keine Akzentfarbe der Oberfläche, und
// keine davon gleicht einer Statusfarbe (test/renderer/projectColors.test.ts prüft die Werte).

/**
 * Die Namen der acht Farben in der Reihenfolge der Palette, für das Menü und die Befehlspalette. Ein neues Projekt
 * bekommt die erste Farbe, die kein Projekt eines offenen Tabs trägt; die ersten liegen deshalb weit auseinander.
 */
export const PROJECT_COLOR_NAMES = ['Türkis', 'Gelb', 'Magenta', 'Limette', 'Rosa', 'Cyan', 'Braun', 'Oliv'] as const;

/** Wie viele Farben die Palette hat. */
export const PROJECT_COLOR_COUNT = PROJECT_COLOR_NAMES.length;

/** Ob ein Wert die Nummer einer Farbe der Palette ist (ganze Zahl von 0 bis 7). */
export function isProjectColor(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < PROJECT_COLOR_COUNT;
}

/** Die Design-Variable einer Farbe, etwa `var(--project-1)` für die erste. */
export function projectColorVar(color: number): string {
  return `var(--project-${color + 1})`;
}
