// Der Wortlaut des Hinweises zu einer gelöschten Aufgabe (Ticket 46), ohne DOM, damit er sich prüfen lässt.

/** Was der Hinweis zeigt: „‚Installer testen‘ gelöscht“ und den Knopf „Rückgängig“. */
export interface TaskDeletedText {
  title: string;
  action: string;
}

export function taskDeletedText(title: string): TaskDeletedText {
  return { title: `‚${title}‘ gelöscht`, action: 'Rückgängig' };
}
