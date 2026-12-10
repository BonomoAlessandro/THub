// Vorschläge für Ordner beim Gastgeber (Ticket 68, Spezifikation „Was der Gast bekommt und darf“ → Ordner vorschlagen),
// ohne Electron: Zu einem angefangenen Pfad des steuernden Gasts liefert sie höchstens 50 passende Unterordner, nur Namen,
// ohne Unterschied von Gross- und Kleinschreibung, und ob es den Pfad als Ordner gibt.
//
// - Nur Ordner, nie Dateien; eine Verknüpfung (auch eine Junction) nur, wenn sie auf einen Ordner zeigt.
// - Zeitgrenze von 2 Sekunden: Ein langsames oder hängendes Netzlaufwerk darf nichts blockieren. Danach kommt die Antwort
//   ohne Vorschläge. Was das Dateisystem noch tut, lässt sich nicht abbrechen; es läuft im Hintergrund zu Ende.
// - Höchstens eine Suche zur Zeit: Jede belegt Threads von Node, und ein hängendes Netzlaufwerk hielte sie fest. Was
//   kommt, während eine läuft, wartet auf sie; ist dabei seine eigene Zeitgrenze um, bleibt es ohne Vorschläge, ohne das
//   Dateisystem noch zu fragen.
// - `%VARIABLE%` und `~` löst sie nicht auf (`folderQuery`).

import * as fs from 'node:fs';
import * as path from 'node:path';
import { folderOfInput, folderQuery, MAX_FOLDER_SUGGESTIONS, type FolderSuggestions } from '../../shared/folderInput';
import type { Clock } from '../workspace/ports';

/** So lange darf eine Suche dauern; danach kommt die Antwort ohne Vorschläge. */
export const FOLDER_TIMEOUT_MS = 2000;

/** Ein Eintrag eines Ordners, wie ihn das Dateisystem nennt. */
export interface FolderEntry {
  name: string;
  /** Ein Ordner. */
  directory: boolean;
  /** Eine Verknüpfung oder Junction; ob sie auf einen Ordner zeigt, klärt erst `isDirectory`. */
  link: boolean;
}

/** Was die Vorschläge vom Dateisystem brauchen; in den Tests nachgemacht. */
export interface FolderFs {
  /** Die Einträge eines Ordners; weist zurück, wenn es ihn nicht gibt oder er sich nicht lesen lässt. */
  list(dir: string): Promise<FolderEntry[]>;
  /** Ob es diesen Pfad als Ordner gibt (eine Verknüpfung zählt mit ihrem Ziel). */
  isDirectory(dir: string): Promise<boolean>;
}

/** Das Dateisystem dieses Rechners. */
export const nodeFolderFs: FolderFs = {
  async list(dir) {
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    return entries.map((e) => ({ name: e.name, directory: e.isDirectory(), link: e.isSymbolicLink() }));
  },
  async isDirectory(dir) {
    try {
      return (await fs.promises.stat(dir)).isDirectory();
    } catch {
      return false;
    }
  },
};

const NOTHING: FolderSuggestions = { folders: [], exists: null };

/** Sucht Vorschläge zu angefangenen Pfaden; nie mehr als eine Suche zur Zeit. */
export class FolderSuggester {
  /** Die laufende Suche; die nächste wartet auf sie. */
  private running: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly fs: FolderFs,
    private readonly clock: Clock,
  ) {}

  /** Vorschläge zu einem angefangenen Pfad; weist nie zurück. Kein absoluter Pfad: keine Vorschläge, „gibt es nicht“. */
  suggest(input: string): Promise<FolderSuggestions> {
    if (!folderQuery(input)) return Promise.resolve({ folders: [], exists: false });
    let expired = false;
    return new Promise<FolderSuggestions>((resolve) => {
      const cancel = this.clock.schedule(FOLDER_TIMEOUT_MS, () => {
        expired = true;
        resolve(NOTHING);
      });
      const search = this.running.then(() => (expired ? NOTHING : this.search(input)));
      this.running = search.catch(() => undefined);
      search.then(
        (result) => {
          cancel();
          resolve(result);
        },
        () => {
          cancel();
          resolve(NOTHING);
        },
      );
    });
  }

  private async search(input: string): Promise<FolderSuggestions> {
    const query = folderQuery(input)!;
    const target = folderOfInput(input);
    const [folders, exists] = await Promise.all([
      this.matching(query.dir, query.prefix),
      target ? this.fs.isDirectory(target).catch(() => false) : Promise.resolve(false),
    ]);
    return { folders, exists };
  }

  /** Die Unterordner von `dir`, deren Name mit `prefix` beginnt, ohne Unterschied von Gross- und Kleinschreibung. */
  private async matching(dir: string, prefix: string): Promise<string[]> {
    let entries: FolderEntry[];
    try {
      entries = await this.fs.list(dir);
    } catch {
      return [];
    }
    const start = prefix.toLocaleLowerCase();
    const candidates = entries
      .filter((e) => (e.directory || e.link) && e.name.toLocaleLowerCase().startsWith(start))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    const names: string[] = [];
    for (const entry of candidates) {
      if (names.length >= MAX_FOLDER_SUGGESTIONS) break;
      if (entry.directory) names.push(entry.name);
      // Eine Verknüpfung zählt nur, wenn sie auf einen Ordner zeigt.
      else if (await this.fs.isDirectory(path.win32.join(dir, entry.name)).catch(() => false)) names.push(entry.name);
    }
    return names;
  }
}
