// Farbe pro Projekt (Ticket 75, Spezifikation „Oberfläche (Renderer)“, Präzisierungen aus der Umsetzung (Ticket 75)):
// welches Projekt ein Tab hat und welche Farbe es trägt. Das Projekt bestimmt dieselbe Regel wie bei den Aufgaben-Listen
// (`projectFolder`); ob in einem Ordner `.git` liegt, fragt sie beim System-Port nach. Rein bis auf diesen Port und die
// Uhr: Die Zuordnung Projekt → Farbe liegt im gespeicherten Zustand, und der Kern reicht sie hinein.
//
// - **Vergabe:** Ein Projekt bekommt beim ersten Erscheinen die erste Farbe der Palette, die kein Projekt eines offenen
//   Tabs trägt; sind alle vergeben, die, die die wenigsten offenen Tabs tragen. Danach behält es sie, auch nach einem
//   Neustart und wenn es eine Weile keinen Tab hatte.
// - **Von Hand:** Eine gewählte Farbe gilt für alle Tabs des Projekts; „Automatisch“ vergibt neu nach der Regel oben.
// - **Höchstens 64 Projekte:** Wer am längsten nicht mehr gesehen wurde, fällt zuerst heraus; Projekte offener Tabs nie.
//   Gesehen ist ein Projekt, wenn ein Tab damit erscheint (auch beim Start), ein Tab es verlässt oder damit schliesst.
// - **Neu gerechnet** wird das Projekt eines Tabs nur, wenn sich sein Ordner, der Ordner seiner Claude-Session oder die
//   Session selbst geändert hat, nicht bei jeder Ausgabe und nicht bei jedem Schnappschuss.

import * as path from 'node:path';
import { isProjectColor, PROJECT_COLOR_COUNT } from '../../shared/projectColors';
import type { TabProject } from '../../shared/types';
import { isDriveRoot, projectFolder, type ProjectContext, type ProjectTab } from './projectFolder';

/** Höchstens so viele Projekte merkt sich THub mit ihrer Farbe. */
export const MAX_PROJECT_COLORS = 64;

/** Die Farbe eines Projekts, wie sie im Zustand steht (`PersistedState.projectColors`). */
export interface PersistedProjectColor {
  /** Der Projektordner in Windows-Schreibweise ohne abschliessenden Trenner, wie `projectFolder` ihn liefert. */
  folder: string;
  /** Nummer der Farbe in der Palette, ab 0. */
  color: number;
  /** Von Hand gewählt; fehlt bei einer Farbe, die THub vergeben hat. */
  manual?: true;
  /** Wann ein Tab dieses Projekt zuletzt zeigte (Uhr des Kerns, Millisekunden): erschienen, verlassen, geschlossen. */
  seenAt: number;
}

/** Ein offener Tab, soweit die Farben ihn brauchen: seine Kennung und was `projectFolder` liest. */
export interface ProjectColorTab extends ProjectTab {
  id: string;
  claude?: { cwd: string; sessionId?: string };
}

/**
 * Liest die gespeicherte Zuordnung tolerant: Ein Eintrag braucht einen Ordner und eine Farbe der Palette; Doppelte (Ordner
 * ohne Gross/Klein) fallen weg, ebenso alles über 64, zuerst die am längsten nicht gesehenen. Fehlt das Feld (Zustand von
 * vor Ticket 75), beginnt die Zuordnung leer.
 */
export function normalizeProjectColors(raw: unknown): PersistedProjectColor[] {
  const entries: PersistedProjectColor[] = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) continue;
    const { folder, color, manual, seenAt } = item as Record<string, unknown>;
    if (typeof folder !== 'string' || !isProjectColor(color)) continue;
    const clean = cleanFolder(folder);
    if (!clean || entries.some((e) => sameProject(e.folder, clean))) continue;
    const entry: PersistedProjectColor = {
      folder: clean,
      color,
      seenAt: typeof seenAt === 'number' && Number.isFinite(seenAt) ? seenAt : 0,
    };
    if (manual === true) entry.manual = true;
    entries.push(entry);
  }
  trimProjectColors(entries, () => false);
  return entries;
}

/**
 * Die Farbe für ein Projekt, das neu erscheint oder „Automatisch“ bekommt: die erste Farbe der Palette, die kein Projekt
 * eines offenen Tabs trägt; sind alle vergeben, die, die die wenigsten offenen Tabs tragen, bei Gleichstand die erste.
 * @param openColors die Farbe jedes offenen Tabs mit Projekt, ohne die Tabs des Projekts selbst
 */
export function freeProjectColor(openColors: readonly number[]): number {
  const counts = new Array<number>(PROJECT_COLOR_COUNT).fill(0);
  for (const color of openColors) if (isProjectColor(color)) counts[color]++;
  let best = 0;
  for (let color = 1; color < PROJECT_COLOR_COUNT; color++) if (counts[color] < counts[best]) best = color;
  return best;
}

/**
 * Hält höchstens 64 Einträge: Von den Projekten ohne offenen Tab fallen die am längsten nicht gesehenen heraus. Die
 * Projekte offener Tabs (`open`) bleiben immer, damit kein sichtbarer Tab seine Farbe verliert; sind mehr als 64 offen,
 * stehen bis zum Schliessen entsprechend mehr da. Ändert die Liste an Ort und Stelle; die Reihenfolge der übrigen bleibt.
 */
export function trimProjectColors(entries: PersistedProjectColor[], open: (folder: string) => boolean): boolean {
  if (entries.length <= MAX_PROJECT_COLORS) return false;
  const closed = entries.filter((e) => !open(e.folder)).sort((a, b) => b.seenAt - a.seenAt);
  const room = Math.max(0, MAX_PROJECT_COLORS - (entries.length - closed.length));
  const dropped = new Set(closed.slice(room));
  if (dropped.size === 0) return false;
  const kept = entries.filter((e) => !dropped.has(e));
  entries.splice(0, entries.length, ...kept);
  return true;
}

/** Ob zwei Projektordner dasselbe Projekt sind; beide in der Schreibweise von `projectFolder`, Gross/Klein zählt nicht. */
export function sameProject(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

/** Woraus das Projekt eines Tabs gerechnet ist: der Aufgaben-Tab, die Claude-Session samt Ordner, der Ordner des Tabs. */
function projectKey(tab: ProjectColorTab): string {
  return JSON.stringify([tab.special ?? '', tab.claude?.sessionId ?? '', tab.claude?.cwd ?? '', tab.lastCwd ?? tab.startCwd]);
}

/** Windows-Schreibweise ohne abschliessenden Trenner (ausser bei einer Wurzel), wie `projectFolder`. */
function cleanFolder(dir: string): string {
  const trimmed = dir.trim();
  if (!trimmed) return '';
  const normalized = path.win32.normalize(trimmed);
  return isDriveRoot(normalized) ? normalized : normalized.replace(/[\\/]+$/, '');
}

/**
 * Projekte und Farben der offenen Tabs für den Kern. Er reicht bei jedem Aufruf die offenen Tabs und die gespeicherte
 * Zuordnung hinein (`PersistedState.projectColors`, an Ort und Stelle geändert); das Buch merkt sich nur, woraus es das
 * Projekt jedes Tabs gerechnet hat.
 */
export class ProjectColors {
  /** Je Tab: woraus sein Projekt gerechnet ist (`projectKey`) und das Ergebnis. */
  private readonly computed = new Map<string, { key: string; folder: string | null }>();
  /** Je offenem Tab das Projekt, mit dem er zuletzt abgeglichen wurde (`sync`); fehlt bei einem neuen Tab. */
  private readonly synced = new Map<string, string | null>();

  constructor(
    private readonly ctx: ProjectContext,
    private readonly now: () => number,
  ) {}

  /** Der Projektordner des Tabs, `null` ohne Projekt; neu gerechnet nur, wenn sich `projectKey` geändert hat. */
  folderOf(tab: ProjectColorTab): string | null {
    const key = projectKey(tab);
    const known = this.computed.get(tab.id);
    if (known?.key === key) return known.folder;
    const folder = projectFolder(tab, this.ctx);
    this.computed.set(tab.id, { key, folder });
    return folder;
  }

  /**
   * Gleicht die offenen Tabs ab: Ein neues Projekt bekommt seine Farbe, ein Projekt, das ein Tab bekommt, verlässt oder
   * mit ihm schliesst, gilt als gesehen, und über 64 fallen die ältesten heraus. Liefert, ob sich die Zuordnung geändert
   * hat (dann speichert der Kern).
   */
  sync(tabs: readonly ProjectColorTab[], entries: PersistedProjectColor[]): boolean {
    const now = this.now();
    let changed = false;
    const open = new Set<string>();
    for (const tab of tabs) {
      open.add(tab.id);
      const folder = this.folderOf(tab);
      const before = this.synced.get(tab.id);
      if (before !== undefined && sameFolder(before, folder)) continue;
      this.synced.set(tab.id, folder);
      if (before) changed = this.see(entries, before, now) || changed;
      if (folder) changed = this.place(tabs, entries, folder, now) || changed;
    }
    for (const [tabId, folder] of this.synced) {
      if (open.has(tabId)) continue;
      this.synced.delete(tabId);
      if (folder) changed = this.see(entries, folder, now) || changed;
    }
    for (const tabId of this.computed.keys()) if (!open.has(tabId)) this.computed.delete(tabId);
    const openFolders = [...this.synced.values()].filter((f): f is string => f !== null);
    return trimProjectColors(entries, (f) => openFolders.some((o) => sameProject(o, f))) || changed;
  }

  /** Projekt und Farbe des Tabs für den Schnappschuss, wie beim letzten Abgleich; ohne Projekt nichts. */
  project(tab: ProjectColorTab, entries: readonly PersistedProjectColor[]): TabProject | undefined {
    const folder = this.synced.get(tab.id);
    const entry = folder ? findProject(entries, folder) : undefined;
    if (!folder || !entry) return undefined;
    return { folder, name: path.win32.basename(folder), color: entry.color, manual: entry.manual === true };
  }

  /**
   * „Farbe des Projekts“ für das Projekt dieses Tabs: eine Farbe der Palette von Hand, `null` für „Automatisch“, das die
   * Farbe nach der Regel für neue Projekte neu vergibt. Liefert, ob sich etwas geändert hat; ohne Projekt nie.
   */
  choose(
    tab: ProjectColorTab,
    color: number | null,
    tabs: readonly ProjectColorTab[],
    entries: PersistedProjectColor[],
  ): boolean {
    const folder = this.folderOf(tab);
    if (!folder || (color !== null && !isProjectColor(color))) return false;
    const now = this.now();
    this.place(tabs, entries, folder, now);
    const entry = findProject(entries, folder);
    if (!entry) return false;
    const next = color ?? freeProjectColor(this.openColors(tabs, entries, folder));
    const manual = color !== null;
    if (entry.color === next && (entry.manual === true) === manual) return false;
    entry.color = next;
    if (manual) entry.manual = true;
    else delete entry.manual;
    entry.seenAt = now;
    return true;
  }

  /** Das Projekt erscheint bei einem Tab: Ein bekanntes gilt als gesehen, ein neues bekommt eine Farbe. */
  private place(
    tabs: readonly ProjectColorTab[],
    entries: PersistedProjectColor[],
    folder: string,
    now: number,
  ): boolean {
    if (this.see(entries, folder, now)) return true;
    entries.push({ folder, color: freeProjectColor(this.openColors(tabs, entries, folder)), seenAt: now });
    return true;
  }

  /** Ein bekanntes Projekt gilt jetzt als gesehen; liefert, ob es bekannt ist. */
  private see(entries: PersistedProjectColor[], folder: string, now: number): boolean {
    const entry = findProject(entries, folder);
    if (!entry) return false;
    entry.seenAt = now;
    return true;
  }

  /** Die Farbe jedes offenen Tabs mit Projekt, ohne die Tabs des Projekts `except`. */
  private openColors(tabs: readonly ProjectColorTab[], entries: readonly PersistedProjectColor[], except: string): number[] {
    const colors: number[] = [];
    for (const tab of tabs) {
      const folder = this.folderOf(tab);
      if (!folder || sameProject(folder, except)) continue;
      const entry = findProject(entries, folder);
      if (entry) colors.push(entry.color);
    }
    return colors;
  }
}

function findProject(
  entries: readonly PersistedProjectColor[],
  folder: string,
): PersistedProjectColor | undefined {
  return entries.find((e) => sameProject(e.folder, folder));
}

function sameFolder(a: string | null, b: string | null): boolean {
  return a === null || b === null ? a === b : sameProject(a, b);
}
