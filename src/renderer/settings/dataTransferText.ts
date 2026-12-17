// Wortlaut von Export und Import (Ticket 82): Rückfrage, Meldungen und Kurzmeldungen, als reine Funktionen ohne DOM,
// damit sie sich prüfen lassen.

import type { ImportOutcome, ImportPreview, TransferArea } from '../../shared/dataTransfer';
import type { CapturedNotice } from '../toasts/taskCaptured';

/** Die Namen der Bereiche, wie Rückfrage und Handbuch sie nennen. */
export const AREA_NAMES: Record<TransferArea, string> = {
  settings: 'Einstellungen',
  tabs: 'Tabs und Gruppen',
  tasks: 'Aufgaben',
};

/** Der Hinweis in der Rückfrage: was ersetzt wird, die Sicherung und der Neustart. */
export const IMPORT_WARNING =
  'Die gewählten Bereiche ersetzen den bisherigen Stand; vorher legt THub eine Sicherung an. Danach startet THub neu: ' +
  'Laufende Terminals enden, Claude-Sessions werden wie nach jedem Neustart fortgesetzt.';

/** Der Knopf, der den Import bestätigt. */
export const IMPORT_CONFIRM = 'Importieren und neu starten';

/** Solange THub nach dem Bestätigen neu startet. */
export const IMPORT_RESTARTING = 'THub startet neu …';

/** Ein Zeitpunkt wie „17.12.2026, 14:05“ in der Zeit dieses Rechners. */
export function exportTimeText(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Woher der Export stammt: „Export vom 17.12.2026, 14:05 aus THub 0.12.0“; was die Datei nicht nennt, fehlt. */
export function importSourceText(preview: Pick<ImportPreview, 'exportedAt' | 'appVersion'>): string {
  const when = preview.exportedAt === null ? 'Export ohne Zeitpunkt' : `Export vom ${exportTimeText(preview.exportedAt)}`;
  return preview.appVersion ? `${when} aus THub ${preview.appVersion}` : `${when}, Version unbekannt`;
}

/** Der Dateiname eines Pfads, für die Zeile unter der Herkunft. */
export function fileNameOf(file: string): string {
  return file.split(/[\\/]/).pop() || file;
}

/** Was ein Bereich in der Rückfrage zeigt; `null`, wenn die Datei ihn nicht enthält. */
export function areaDetail(area: TransferArea, preview: ImportPreview): string | null {
  const { settings, tabs, tasks } = preview.areas;
  switch (area) {
    case 'settings':
      if (!settings) return null;
      return `Alles ausser den Claude-Konten, mit der Seitenleiste und ${count(settings.recentDirs, 'zuletzt benutztem Ordner', 'zuletzt benutzten Ordnern')}`;
    case 'tabs':
      if (!tabs) return null;
      return `${count(tabs.tabs, 'Tab', 'Tabs')}, ${tabs.groups === 0 ? 'ohne Gruppen' : count(tabs.groups, 'Gruppe', 'Gruppen')}, mit Farben und Claude-Sessions`;
    case 'tasks':
      if (!tasks) return null;
      return `${count(tasks.lists, 'Liste', 'Listen')}, ${count(tasks.open, 'Aufgabe offen', 'Aufgaben offen')}, ${tasks.done} erledigt`;
  }
}

/** Kurzmeldung nach einem Export: „Exportiert“ und der Pfad. */
export function exportedNotice(path: string): CapturedNotice {
  return { heading: 'Exportiert', text: path };
}

/** Kurzmeldung nach dem Neustart eines Imports, mit dem Pfad der Sicherung. */
export function importOutcomeNotice(outcome: ImportOutcome): CapturedNotice {
  if (outcome.kind === 'done') {
    return { heading: 'Import abgeschlossen', text: `Sicherung des bisherigen Stands: ${outcome.backup}` };
  }
  return { heading: 'Import fehlgeschlagen', text: `${outcome.message} Sicherung: ${outcome.backup}`, error: true };
}

/** „1 Tab“, „3 Tabs“, „0 Tabs“. */
function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}
