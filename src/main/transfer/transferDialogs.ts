// Die Datei-Dialoge von Export und Import (Ticket 82): Speichern- und Öffnen-Dialog von Windows mit Vorschlag, Filter und
// dem Ordner des letzten Exports bzw. Imports. Hier nur die Angaben als reine Funktionen, ohne Electron; `main.ts` gibt
// sie an `dialog.showSaveDialog` bzw. `dialog.showOpenDialog` am Fenster weiter. Im Testmodus geht nie ein Dialog auf:
// Die Wahl kommt aus `THUB_TEST_PICK_FILE`, ohne die Variable gilt sie als abgebrochen.

import * as path from 'node:path';

/** Ein Filter des Dialogs, wie Electron ihn nimmt. */
export interface FileFilter {
  name: string;
  extensions: string[];
}

/** Angaben für den Speichern-Dialog (`dialog.showSaveDialog`). */
export interface SaveFileDialog {
  title: string;
  /** Ordner und vorgeschlagener Dateiname. */
  defaultPath: string;
  buttonLabel: string;
  filters: FileFilter[];
}

/** Angaben für den Öffnen-Dialog (`dialog.showOpenDialog`): eine Datei. */
export interface OpenFileDialog {
  title: string;
  /** Der Ordner, in dem er öffnet. */
  defaultPath: string;
  buttonLabel: string;
  filters: FileFilter[];
  properties: ['openFile'];
}

/** Der Filter beider Dialoge; im Speichern-Dialog bekommt ein Name ohne Endung damit `.json`. */
export const EXPORT_FILTER: FileFilter = { name: 'THub-Export', extensions: ['json'] };
/** Im Öffnen-Dialog lässt sich darauf umschalten. */
export const ALL_FILES_FILTER: FileFilter = { name: 'Alle Dateien', extensions: ['*'] };

/** Der vorgeschlagene Name eines Exports: `THub-Export-<JJJJ-MM-TT>.json` mit dem Datum dieses Rechners. */
export function exportFileName(now: number): string {
  const d = new Date(now);
  return `THub-Export-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`;
}

/** Speichern-Dialog für „Exportieren …“: der vorgeschlagene Name im Ordner `dir`. */
export function saveDialogOptions(dir: string, now: number): SaveFileDialog {
  return {
    title: 'THub exportieren',
    defaultPath: path.win32.join(dir, exportFileName(now)),
    buttonLabel: 'Exportieren',
    filters: [EXPORT_FILTER],
  };
}

/** Öffnen-Dialog für „Importieren …“ im Ordner `dir`: eine Datei, zuerst nur `*.json`, umschaltbar auf alle Dateien. */
export function openDialogOptions(dir: string): OpenFileDialog {
  return {
    title: 'THub-Export importieren',
    defaultPath: dir,
    buttonLabel: 'Importieren',
    filters: [EXPORT_FILTER, ALL_FILES_FILTER],
    properties: ['openFile'],
  };
}

/**
 * Wo die Dialoge öffnen: im Ordner des letzten Exports bzw. Imports, solange es ihn gibt, sonst in „Dokumente“.
 * @param last der gemerkte Ordner; fehlt, solange es keinen Export und Import gab
 */
export function dialogDir(last: string | undefined, documents: string, exists: (dir: string) => boolean): string {
  return last && exists(last) ? last : documents;
}

/**
 * Ein gewählter Name ohne Endung bekommt `.json`. Der Dialog von Windows hängt sie über den Filter schon selbst an; das
 * hier gilt für den Fall, dass er es nicht tut, und für die Wahl im Testmodus.
 */
export function withJsonExtension(file: string): string {
  return path.win32.extname(file) === '' ? `${file}.json` : file;
}

/** Die Wahl im Testmodus: `THUB_TEST_PICK_FILE`, ohne die Variable (oder leer) ein Abbruch. */
export function testPick(env: Record<string, string | undefined>): string | null {
  const value = env.THUB_TEST_PICK_FILE?.trim();
  return value ? value : null;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}
