// Dateien von Export und Import (Ticket 82) im Datenordner: Sicherung vor dem Import, das vorbereitete Ersetzen und das
// Ergebnis für den nächsten Start. Ohne Electron, damit Tests es in Temp-Ordnern echt betreiben.
//
// Ablauf eines Imports:
// 1. `writeBackup`: der bisherige Stand aller drei Bereiche als Export nach `sicherungen\vor-import-<Zeit>.json`.
// 2. `stageImport`: der neue Zustand und die neuen Aufgaben als `state.json.import` und `aufgaben.json.import`. Bis hier
//    ist nichts ersetzt; scheitert ein Schritt, bleibt alles, wie es war.
// 3. THub beendet sich geordnet; der Kern schreibt dabei noch den alten Stand.
// 4. `commitImport`: Erst danach ersetzen die vorbereiteten Dateien `state.json` und `aufgaben.json`, jede atomar per
//    Umbenennen. Scheitert das zweite, kommt das erste zurück; nichts bleibt halb ersetzt.
// 5. `writeImportOutcome`: wie es ausging, für die Meldung nach dem Neustart (`takeImportOutcome`, einmal).

import * as fs from 'node:fs';
import * as path from 'node:path';
import { TRANSFER_AREAS, type ImportOutcome, type TransferArea } from '../../shared/dataTransfer';
import { readSidebarTransfer } from '../../shared/sidebar';
import { HISTORY_DIR_NAME, STATE_FILE_NAME } from '../store';
import { TASKS_FILE_NAME } from '../taskStore';

/** Unterordner des Datenordners mit den Sicherungen vor einem Import. */
export const BACKUP_DIR_NAME = 'sicherungen';
/** Wie der letzte Import ausging; liegt nur zwischen Import und nächstem Start im Datenordner. */
export const OUTCOME_FILE_NAME = 'import-ergebnis.json';
/** Endung der vorbereiteten Dateien neben `state.json` und `aufgaben.json`. */
export const STAGED_SUFFIX = '.import';

/** Name einer Sicherung: `vor-import-<JJJJ-MM-TT_HH-MM-SS>.json` mit der Zeit dieses Rechners. */
export function backupFileName(now: number): string {
  const d = new Date(now);
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const time = `${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
  return `vor-import-${date}_${time}.json`;
}

/** Schreibt über eine Temp-Datei daneben: Ein Absturz hinterlässt nie eine halbe Datei. */
export function writeFileAtomically(file: string, data: string | Buffer): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  try {
    fs.writeFileSync(tmp, data);
    fs.renameSync(tmp, file);
  } catch (err) {
    fs.rmSync(tmp, { force: true });
    throw err;
  }
}

/**
 * Schreibt die Sicherung vor einem Import nach `<Datenordner>\sicherungen` und liefert ihren Pfad. Eine Sicherung mit
 * demselben Namen (zwei Importe in derselben Sekunde) bleibt; die neue bekommt „-2“, „-3“ usw.
 */
export function writeBackup(dataDir: string, content: string, now: number): string {
  const dir = path.join(dataDir, BACKUP_DIR_NAME);
  fs.mkdirSync(dir, { recursive: true });
  const base = backupFileName(now).replace(/\.json$/, '');
  let file = path.join(dir, `${base}.json`);
  for (let n = 2; fs.existsSync(file); n++) file = path.join(dir, `${base}-${n}.json`);
  writeFileAtomically(file, content);
  return file;
}

function stagedFiles(dataDir: string): { state: string; tasks: string } {
  return {
    state: path.join(dataDir, `${STATE_FILE_NAME}${STAGED_SUFFIX}`),
    tasks: path.join(dataDir, `${TASKS_FILE_NAME}${STAGED_SUFFIX}`),
  };
}

/**
 * Legt den neuen Zustand und, wenn die Aufgaben ersetzt werden, die neuen Aufgaben neben die bisherigen Dateien. Ersetzt
 * wird nichts; vorbereitete Dateien eines früheren, abgebrochenen Imports fallen weg.
 */
export function stageImport(dataDir: string, files: { state: string; tasks: string | null }): void {
  discardStagedImport(dataDir);
  const staged = stagedFiles(dataDir);
  writeFileAtomically(staged.state, files.state);
  if (files.tasks !== null) writeFileAtomically(staged.tasks, files.tasks);
}

/** Löscht vorbereitete Dateien, etwa nach einem Absturz zwischen Vorbereiten und Ersetzen. */
export function discardStagedImport(dataDir: string): void {
  const staged = stagedFiles(dataDir);
  fs.rmSync(staged.state, { force: true });
  fs.rmSync(staged.tasks, { force: true });
}

/** Was beim Ersetzen geschieht: die Aufgaben auch, und der Verlauf der bisherigen Tabs fällt weg. */
export interface CommitPlan {
  tasks: boolean;
  clearHistory: boolean;
}

/**
 * Das Ersetzen ist gescheitert. `partial` heisst: Der neue Zustand steht schon, die Aufgaben nicht, und auch der alte
 * Zustand liess sich nicht zurückschreiben; dann hilft nur die Sicherung.
 */
export class ImportCommitError extends Error {
  constructor(
    message: string,
    readonly partial: boolean,
  ) {
    super(message);
  }
}

/**
 * Ersetzt `state.json` und gegebenenfalls `aufgaben.json` durch die vorbereiteten Dateien, jede atomar. Scheitert das
 * Ersetzen der Aufgaben, kommt der bisherige Zustand zurück, und der Fehler geht weiter: Es bleibt der alte Stand. Der
 * Verlauf der bisherigen Tabs fällt erst danach weg; schlägt das fehl, bleibt er liegen und schadet nicht.
 * @param log meldet, was nur in die Ausgabe gehört
 * @throws ImportCommitError
 */
export function commitImport(dataDir: string, plan: CommitPlan, log: (line: string) => void = console.error): void {
  const staged = stagedFiles(dataDir);
  const stateFile = path.join(dataDir, STATE_FILE_NAME);
  const tasksFile = path.join(dataDir, TASKS_FILE_NAME);
  if (!fs.existsSync(staged.state) || (plan.tasks && !fs.existsSync(staged.tasks))) {
    throw new ImportCommitError('Die vorbereiteten Dateien fehlen.', false);
  }
  const previousState = readIfExists(stateFile);
  try {
    fs.renameSync(staged.state, stateFile);
  } catch (err) {
    throw new ImportCommitError(errorText(err), false);
  }
  if (plan.tasks) {
    try {
      fs.renameSync(staged.tasks, tasksFile);
    } catch (err) {
      try {
        if (previousState) writeFileAtomically(stateFile, previousState);
        else fs.rmSync(stateFile, { force: true });
      } catch {
        throw new ImportCommitError(errorText(err), true);
      }
      throw new ImportCommitError(errorText(err), false);
    }
  }
  if (plan.clearHistory) {
    try {
      fs.rmSync(path.join(dataDir, HISTORY_DIR_NAME), { recursive: true, force: true });
    } catch (err) {
      log(`Der Verlauf der bisherigen Tabs konnte nach dem Import nicht gelöscht werden: ${String(err)}`);
    }
  }
}

/** Merkt sich, wie der Import ausging, für die Meldung nach dem Neustart. */
export function writeImportOutcome(dataDir: string, outcome: ImportOutcome): void {
  writeFileAtomically(path.join(dataDir, OUTCOME_FILE_NAME), `${JSON.stringify(outcome, null, 2)}\n`);
}

/**
 * Beim Start: wie der letzte Import ausging, und die Datei ist danach weg, damit die Meldung nur einmal kommt. Ohne
 * Datei oder mit einer unlesbaren `null`.
 */
export function takeImportOutcome(dataDir: string): ImportOutcome | null {
  const file = path.join(dataDir, OUTCOME_FILE_NAME);
  const raw = readIfExists(file);
  if (raw === null) return null;
  fs.rmSync(file, { force: true });
  try {
    return readOutcome(JSON.parse(raw.toString('utf8')));
  } catch {
    return null;
  }
}

function readOutcome(raw: unknown): ImportOutcome | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const value = raw as Record<string, unknown>;
  if (typeof value.backup !== 'string') return null;
  if (value.kind === 'failed') {
    return { kind: 'failed', backup: value.backup, message: typeof value.message === 'string' ? value.message : '' };
  }
  if (value.kind !== 'done') return null;
  const areas = Array.isArray(value.areas)
    ? TRANSFER_AREAS.filter((area: TransferArea) => (value.areas as unknown[]).includes(area))
    : [];
  const sidebarRaw = typeof value.sidebar === 'object' && value.sidebar !== null ? (value.sidebar as Record<string, unknown>) : {};
  const read = readSidebarTransfer(sidebarRaw);
  const sidebar: Extract<ImportOutcome, { kind: 'done' }>['sidebar'] = {};
  if (read && 'width' in sidebarRaw) sidebar.width = read.width;
  if (read && 'collapsed' in sidebarRaw) sidebar.collapsed = read.collapsed;
  if (read && 'closedGroups' in sidebarRaw) sidebar.closedGroups = read.closedGroups;
  return { kind: 'done', backup: value.backup, areas, sidebar };
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function readIfExists(file: string): Buffer | null {
  try {
    return fs.readFileSync(file);
  } catch {
    return null;
  }
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}
