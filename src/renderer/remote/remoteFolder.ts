// Das Feld „Ordner auf Zuhause“ (Ticket 68, Spezifikation „Oberfläche“ → Neuer Tab in einem Ordner), als reine Regeln:
// Beim entfernten Rechner öffnet „Ordner wählen …“ statt des Ordner-Dialogs von Windows (der die eigenen Ordner zeigte)
// dieses Feld, vorbelegt mit dem Ordner des aktiven Tabs. Beim Tippen fragt es, entprellt, den Gastgeber nach passenden
// Unterordnern. Pfeiltasten wählen einen Vorschlag, `Tab` übernimmt ihn, Enter öffnet den Tab, Escape bricht ab. Gibt es
// den Ordner nicht, steht es unter dem Feld.

import { folderOfInput, folderQuery, withFolder, type FolderSuggestions } from '../../shared/folderInput';
import type { Computer } from '../../shared/types';

/** So lange nach der letzten Taste fragt das Feld nach Vorschlägen. */
export const FOLDER_FIELD_DEBOUNCE_MS = 150;

/** Der Stand des Felds. */
export interface FolderField {
  /** Was im Feld steht. */
  value: string;
  /** Vorschläge zum Feld: Namen der Unterordner von `dir`. */
  suggestions: string[];
  dir: string | null;
  /** Der gewählte Vorschlag; -1 keiner. */
  selected: number;
  /** Ob es den Ordner im Feld gibt, nach der Antwort des Gastgebers; `null`, solange sie fehlt oder unklar ist. */
  exists: boolean | null;
  /** Enter fand den Ordner nicht. */
  missing: boolean;
}

/** Das Feld beim Öffnen, mit dem Ordner des aktiven Tabs und `\`, damit gleich seine Unterordner kommen. */
export function openField(cwd: string): FolderField {
  const value = cwd === '' || cwd.endsWith('\\') ? cwd : `${cwd}\\`;
  return { value, suggestions: [], dir: null, selected: -1, exists: null, missing: false };
}

/**
 * Getippt: Bis die neuen Vorschläge kommen, bleiben die bisherigen, die noch passen (im selben Ordner, mit dem neuen
 * Anfang); keiner gilt mehr als gewählt.
 */
export function typed(field: FolderField, value: string): FolderField {
  const query = folderQuery(value);
  const same = query !== null && field.dir !== null && query.dir.toLowerCase() === field.dir.toLowerCase();
  const start = query?.prefix.toLocaleLowerCase() ?? '';
  const suggestions = same ? field.suggestions.filter((name) => name.toLocaleLowerCase().startsWith(start)) : [];
  return { ...field, value, suggestions, dir: same ? field.dir : null, selected: -1, exists: null, missing: false };
}

/** Die Antwort des Gastgebers zu `forValue`; eine überholte zählt nicht. */
export function answered(field: FolderField, forValue: string, result: FolderSuggestions | null): FolderField {
  if (field.value !== forValue) return field;
  const query = folderQuery(forValue);
  return {
    ...field,
    suggestions: result && query ? result.folders : [],
    dir: query?.dir ?? null,
    selected: -1,
    exists: result?.exists ?? null,
  };
}

/**
 * Was eine Taste im Feld tut. `handled`: Die Taste gehört dem Feld (sonst geht `Tab` wie üblich weiter). `open`: der
 * Ordner für den neuen Tab, mit `known`, wenn feststeht, dass es ihn gibt (ein Vorschlag oder die letzte Antwort); sonst
 * fragt das Feld vorher noch einmal. `cancel`: abbrechen.
 */
export interface FieldKeyResult {
  field: FolderField;
  handled: boolean;
  open?: { folder: string; known: boolean };
  cancel?: true;
}

export function fieldKey(field: FolderField, key: string, shift = false): FieldKeyResult {
  const count = field.suggestions.length;
  switch (key) {
    case 'ArrowDown':
    case 'ArrowUp': {
      if (count === 0) return { field, handled: true };
      const step = key === 'ArrowDown' ? 1 : -1;
      const from = field.selected < 0 ? (step > 0 ? -1 : 0) : field.selected;
      return { field: { ...field, selected: (from + step + count) % count }, handled: true };
    }
    case 'Tab': {
      if (shift || count === 0 || field.dir === null) return { field, handled: false };
      const name = field.suggestions[Math.max(0, field.selected)];
      return { field: typed({ ...field, suggestions: [] }, withFolder(field.dir, name)), handled: true };
    }
    case 'Enter': {
      if (field.selected >= 0 && field.dir !== null) {
        const folder = folderOfInput(withFolder(field.dir, field.suggestions[field.selected]));
        if (folder) return { field, handled: true, open: { folder, known: true } };
      }
      const folder = folderOfInput(field.value);
      if (!folder || field.exists === false) return { field: { ...field, missing: true }, handled: true };
      return { field, handled: true, open: { folder, known: field.exists === true } };
    }
    case 'Escape':
      return { field, handled: true, cancel: true };
    default:
      return { field, handled: false };
  }
}

/** Der Titel des Felds. */
export function folderFieldTitle(hostName: string): string {
  return `Ordner auf ${hostName}`;
}

/**
 * Was unter dem Feld steht: dass es den Ordner nicht gibt (nach Enter, oder wenn nichts mehr passt), oder dass nur ein
 * ganzer Pfad gilt; sonst nichts.
 */
export function fieldMessage(field: FolderField, hostName: string): string | null {
  const value = field.value.trim();
  if (value !== '' && !folderQuery(value)) {
    return `Auf ${hostName} gilt nur ein ganzer Pfad wie C:\\Projekte oder \\\\Server\\Freigabe; %VARIABLE% und ~ nicht.`;
  }
  if (field.missing || (field.exists === false && field.suggestions.length === 0 && value !== '')) {
    return `Diesen Ordner gibt es auf ${hostName} nicht.`;
  }
  return null;
}

/**
 * Das Öffnen des Tabs aus dem Feld (Nacharbeit nach dem Review): genau ein Tab, auch bei zweimal Enter oder „Öffnen“,
 * während noch gefragt wird, ob es den Ordner gibt; nach dem Schliessen des Felds (Escape, Abbrechen) keiner mehr.
 */
export class FolderOpening {
  private checking = false;
  private done = false;

  constructor(
    /** Öffnet den Tab und schliesst das Feld. */
    private readonly create: (folder: string) => void,
    /** Fragt den Gastgeber, ob es den Ordner gibt. */
    private readonly check: (folder: string) => Promise<FolderSuggestions | null>,
    /** Es gibt ihn nicht: Das steht unter dem Feld. */
    private readonly missing: (folder: string) => void,
  ) {}

  /** Öffnet den Ordner; steht nicht fest, dass es ihn gibt (`known`), fragt es vorher. Läuft schon eine Frage: nichts. */
  open(folder: string, known: boolean): void {
    if (this.done || this.checking) return;
    if (known) {
      this.finish(folder);
      return;
    }
    this.checking = true;
    void this.check(folder).then((result) => {
      this.checking = false;
      if (this.done) return;
      if (result?.exists === false) this.missing(folder);
      else this.finish(folder);
    });
  }

  /** Das Feld ist zu: Eine Antwort, die noch kommt, öffnet nichts mehr. */
  close(): void {
    this.done = true;
  }

  private finish(folder: string): void {
    this.done = true;
    this.create(folder);
  }
}

// ---------- Öffnen aus Menü und Palette ----------

type FieldListener = (computer: Computer) => void;
const listeners = new Set<FieldListener>();

/** „Ordner wählen …“ beim entfernten Rechner: Das Fenster zeigt das Feld (App.tsx hört darauf). */
export function requestFolderField(computer: Computer): void {
  for (const listener of listeners) listener(computer);
}

/** Hört auf „Ordner wählen …“ eines entfernten Rechners; liefert, wie man wieder aufhört. */
export function onFolderFieldRequest(listener: FieldListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
