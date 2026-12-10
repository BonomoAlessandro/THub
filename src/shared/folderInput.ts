// Ordner auf einem entfernten Rechner eingeben (Ticket 68, Spezifikation „Oberfläche“ → Neuer Tab in einem Ordner),
// gemeinsam für das Feld beim Gast und die Vorschläge beim Gastgeber: Der Ordner-Dialog von Windows zeigte die eigenen
// Ordner, deshalb tippt man beim entfernten Rechner einen Pfad und bekommt passende Unterordner vorgeschlagen.

/** Höchstens so viele Namen liefert der Gastgeber zu einem angefangenen Pfad. */
export const MAX_FOLDER_SUGGESTIONS = 50;
/** Höchstens so lang ist ein Pfad, zu dem der Gastgeber Vorschläge sucht (wie ein Ordner in einem Befehl eines Gasts). */
export const MAX_FOLDER_INPUT = 4096;

/** Was der Gastgeber zu einem angefangenen Pfad liefert. */
export interface FolderSuggestions {
  /** Passende Unterordner, nur ihre Namen, höchstens 50, nach Namen geordnet. */
  folders: string[];
  /** Ob es den Pfad selbst als Ordner gibt; `null`, wenn sich das nicht klären liess (Zeitgrenze, keine Steuerung). */
  exists: boolean | null;
}

/** Zeichen, die in keinem Pfad unter Windows vorkommen (ausser `:` nach dem Laufwerk). */
const INVALID = /[\u0000-\u001f<>"|?*]/;

/**
 * Teilt einen angefangenen Pfad in den Ordner, in dem gesucht wird, und den Anfang des gesuchten Namens: aus
 * `C:\Users\an` wird `C:\Users\` und `an`. Nur absolute Pfade unter Windows, mit `\` oder `/`: ein Laufwerk (`C:\…`, `C:`
 * allein gilt als `C:\`) oder eine Freigabe (`\\Server\Freigabe\…`, die Wurzel auch ohne `\` am Ende). `%VARIABLE%`, `~`
 * und relative Pfade löst THub nicht auf, ebenso wenig Geräte (`\\?\`, `\\.\`): kein Ergebnis.
 * @returns `null` für alles, was kein solcher Pfad ist
 */
export function folderQuery(input: string): { dir: string; prefix: string } | null {
  if (typeof input !== 'string' || input.length > MAX_FOLDER_INPUT || INVALID.test(input)) return null;
  const path = input.replaceAll('/', '\\');
  if (/^[a-zA-Z]:$/.test(path)) return { dir: `${path}\\`, prefix: '' };
  // Die Wurzel einer Freigabe auch ohne `\` am Ende (Freigaben selbst lassen sich nicht auflisten).
  if (/^\\\\[^\\.?][^\\]*\\[^\\]+$/.test(path)) return { dir: `${path}\\`, prefix: '' };
  const drive = /^[a-zA-Z]:\\/.test(path);
  const share = /^\\\\[^\\.?][^\\]*\\[^\\]+\\/.test(path);
  if (!drive && !share) return null;
  // Ein Doppelpunkt nur nach dem Laufwerk; sonst wäre es ein Datenstrom einer Datei.
  if (path.indexOf(':', 2) !== -1) return null;
  const cut = path.lastIndexOf('\\');
  return { dir: path.slice(0, cut + 1), prefix: path.slice(cut + 1) };
}

/** Ein übernommener Vorschlag: der Ordner, in dem gesucht wurde, mit dem Namen und `\`, damit es darin weitergeht. */
export function withFolder(dir: string, name: string): string {
  return `${dir}${name}\\`;
}

/**
 * Der Ordner für den neuen Tab aus dem Feld: `C:` wird `C:\`, ein `\` am Ende fällt weg (ausser an der Wurzel eines
 * Laufwerks oder einer Freigabe); `null`, wenn es kein absoluter Pfad ist (`folderQuery`).
 */
export function folderOfInput(input: string): string | null {
  const query = folderQuery(input.trim());
  if (!query) return null;
  const path = `${query.dir}${query.prefix}`;
  if (query.prefix !== '' || /^[a-zA-Z]:\\$/.test(path) || /^\\\\[^\\]+\\[^\\]+\\$/.test(path)) return path;
  return path.slice(0, -1);
}
