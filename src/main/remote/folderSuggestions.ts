// Vorschläge für Ordner beim Gastgeber (Ticket 68, Spezifikation „Was der Gast bekommt und darf“ → Ordner vorschlagen),
// ohne Electron: Zu einem angefangenen Pfad des steuernden Gasts liefert sie höchstens 50 passende Unterordner, nur Namen,
// ohne Unterschied von Gross- und Kleinschreibung, und ob es den Pfad als Ordner gibt.
//
// - Nur Ordner, nie Dateien; eine Verknüpfung (auch eine Junction) nur, wenn sie auf einen Ordner zeigt.
// - Zeitgrenze von 2 Sekunden: Ein langsames oder hängendes Netzlaufwerk darf nichts blockieren. Danach kommt die Antwort
//   ohne Vorschläge. Was das Dateisystem noch tut, lässt sich nicht abbrechen; es läuft im Hintergrund zu Ende.
// - Je Laufwerk bzw. Server höchstens eine Suche zur Zeit: Jede belegt Threads von Node, und ein hängendes Netzlaufwerk
//   hielte sie fest. Was kommt, während eine läuft, wartet auf sie; ist dabei seine eigene Zeitgrenze um, bleibt es ohne
//   Vorschläge, ohne das Dateisystem noch zu fragen. Hat eine Suche dort ihre Zeitgrenze überschritten und läuft noch, gilt
//   das Laufwerk als hängend: Weitere Fragen dorthin bekommen sofort keine Vorschläge, bis sie endet; andere Laufwerke
//   und Server gehen weiter (Nacharbeit nach dem Review).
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

/** Das Laufwerk (`c:`) bzw. der Server (`\\nas`) eines Ordners, ohne Unterschied von Gross- und Kleinschreibung. */
function rootOf(dir: string): string {
  const share = /^\\\\[^\\]+/.exec(dir);
  return (share ? share[0] : dir.slice(0, 2)).toLowerCase();
}

/** Die jüngste Suche je Laufwerk bzw. Server. */
interface Running {
  /** Erfüllt sich, wenn sie und alles davor fertig ist. */
  done: Promise<unknown>;
  /** Ihre Zeitgrenze ist um, und sie läuft noch: Dieses Laufwerk hängt. */
  stuck: boolean;
}

/** Sucht Vorschläge zu angefangenen Pfaden; je Laufwerk bzw. Server nie mehr als eine Suche zur Zeit. */
export class FolderSuggester {
  /** Die jüngste Suche je Laufwerk bzw. Server; die nächste dort wartet auf sie. */
  private readonly running = new Map<string, Running>();

  constructor(
    private readonly fs: FolderFs,
    private readonly clock: Clock,
  ) {}

  /** Vorschläge zu einem angefangenen Pfad; weist nie zurück. Kein absoluter Pfad: keine Vorschläge, „gibt es nicht“. */
  suggest(input: string): Promise<FolderSuggestions> {
    const query = folderQuery(input);
    if (!query) return Promise.resolve({ folders: [], exists: false });
    const root = rootOf(query.dir);
    const previous = this.running.get(root);
    // Ein hängendes Laufwerk: nicht noch einmal fragen und nicht warten.
    if (previous?.stuck) return Promise.resolve(NOTHING);
    let expired = false;
    return new Promise<FolderSuggestions>((resolve) => {
      const search = (previous?.done ?? Promise.resolve()).then(() => (expired ? NOTHING : this.search(input)));
      const entry: Running = { done: search.catch(() => undefined), stuck: false };
      this.running.set(root, entry);
      void entry.done.then(() => {
        if (this.running.get(root) === entry) this.running.delete(root);
      });
      const cancel = this.clock.schedule(FOLDER_TIMEOUT_MS, () => {
        expired = true;
        entry.stuck = true;
        resolve(NOTHING);
      });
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
