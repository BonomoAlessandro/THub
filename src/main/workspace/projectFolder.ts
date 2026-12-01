// Projektordner eines Tabs (Ticket 43, Spezifikation „Aufgaben“, „Listen-Zuordnung“, Regel 2): In welchem Projekt ein
// Aufruf der Aufgaben-Werkzeuge ohne genannte Liste entsteht. Das Projekt ist das Git-Repository des Tabs, sonst sein
// Ordner; „Allgemein“ gilt dort, wo eine Liste nach dem Ordner keinen Sinn ergibt. Reine Regel: Ob in einem Ordner
// `.git` liegt, fragt der Aufrufer beim System-Port nach.

import * as path from 'node:path';
import { samePath } from './folders';

/** Was die Regel von der Umgebung braucht. */
export interface ProjectContext {
  homeDir: string;
  /** Der Aufgaben-Ordner (`<Datenordner>\aufgaben`), Ordner der Liste „Allgemein“. */
  tasksFolder: string;
  /** Ob in diesem Ordner `.git` liegt, als Ordner oder (bei Worktrees) als Datei; System-Port. */
  hasDotGit: (dir: string) => boolean;
}

/** Der Tab, aus dem ein Aufruf kommt, soweit die Regel ihn braucht; ein gespeicherter Tab passt. */
export interface ProjectTab {
  startCwd: string;
  lastCwd?: string;
  /** Die Claude-Session des Tabs mit ihrem Ordner. */
  claude?: { cwd: string };
  /** `tasks` beim Aufgaben-Tab (Ticket 44). */
  special?: 'tasks';
}

/**
 * Der Projektordner für einen Aufruf aus diesem Tab; `null` heisst „Allgemein“.
 * - **Ausgangspunkt** ist der Ordner der Claude-Session, sonst der letzte Ordner des Tabs.
 * - **„Allgemein“** gilt bei einem unbekannten Tab und wenn der Ausgangspunkt oder der gefundene Projektordner der
 *   Benutzerordner, eine Laufwerkswurzel oder der Aufgaben-Ordner ist. So entsteht nie eine Liste mit dem Benutzernamen.
 *   Ebenso beim Aufgaben-Tab (Ticket 44), auch wenn Claude darin in einem anderen Ordner läuft.
 * - **Projektordner** ist das nächste Git-Repository vom Ausgangspunkt nach oben, sonst der Ausgangspunkt selbst. Die
 *   Suche endet am Benutzerordner.
 */
export function projectFolder(tab: ProjectTab | undefined, ctx: ProjectContext): string | null {
  if (!tab) return null;
  if (tab.special === 'tasks') return null;
  const start = cleanPath(tab.claude?.cwd || (tab.lastCwd ?? tab.startCwd));
  if (!start || isGeneralFolder(start, ctx)) return null;
  const project = gitRoot(start, ctx) ?? start;
  return isGeneralFolder(project, ctx) ? null : project;
}

/** Ob der Ordner die Wurzel eines Laufwerks oder einer Freigabe ist (`D:\`, `\\server\freigabe`). */
export function isDriveRoot(dir: string): boolean {
  const normalized = path.win32.normalize(dir.trim());
  const { root } = path.win32.parse(normalized);
  return root !== '' && samePath(root, normalized);
}

/** Ordner, in denen eine Aufgabe ohne genannte Liste nach „Allgemein“ kommt. */
function isGeneralFolder(dir: string, ctx: ProjectContext): boolean {
  return isDriveRoot(dir) || samePath(dir, ctx.homeDir) || samePath(dir, ctx.tasksFolder);
}

/** Der nächste Ordner mit `.git` von `dir` nach oben, höchstens bis zum Benutzerordner bzw. zur Laufwerkswurzel. */
function gitRoot(dir: string, ctx: ProjectContext): string | undefined {
  for (let current = dir; ; ) {
    if (ctx.hasDotGit(current)) return current;
    const parent = path.win32.dirname(current);
    if (samePath(current, ctx.homeDir) || samePath(parent, current)) return undefined;
    current = parent;
  }
}

/** Windows-Schreibweise ohne abschliessenden Trenner (ausser bei einer Wurzel); leer bleibt leer. */
function cleanPath(dir: string): string {
  const trimmed = dir.trim();
  if (!trimmed) return '';
  const normalized = path.win32.normalize(trimmed);
  return isDriveRoot(normalized) ? normalized : normalized.replace(/[\\/]+$/, '');
}
