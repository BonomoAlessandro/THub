// Export und Import im Hauptprozess (Ticket 82): was „Exportieren …“ und „Importieren …“ in den Einstellungen und der
// Befehlspalette auslösen. Ohne Electron: Datei-Dialoge, Kern und Neustart kommen als Ports herein (in `main.ts` echt, in
// Tests nachgemacht), die Dateien liegen echt im Datenordner.
//
// - **Export:** Speichern-Dialog, dann die Datei mit allen drei Bereichen; ihr Ordner gilt beim nächsten Mal.
// - **Import bis zur Rückfrage:** Öffnen-Dialog, die Datei ganz prüfen (`readExport`) und die Vorschau liefern. Die geprüfte
//   Datei bleibt hier, die Oberfläche bekommt nur eine Kennung dafür; was sie bestätigt, ist genau das Geprüfte.
// - **Bestätigt:** Sicherung des bisherigen Stands, neuen Stand vorbereiten, Neustart. Ersetzt wird erst nach dem Ende des
//   Kerns (`commit`), sonst schriebe er beim Beenden den alten Stand darüber.

import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import {
  TRANSFER_AREAS,
  type ExportResult,
  type ImportApply,
  type ImportOutcome,
  type ImportPick,
  type TransferArea,
} from '../../shared/dataTransfer';
import type { SidebarTransfer } from '../../shared/sidebar';
import { readSidebarTransfer } from '../../shared/sidebar';
import type { PersistedState, SchemaContext } from '../workspace/schema';
import type { TaskFile } from '../workspace/taskSchema';
import { buildExport, composeImport, folderOf, readExport, serializeExport, type ImportData } from './exportFile';
import {
  dialogDir,
  openDialogOptions,
  saveDialogOptions,
  withJsonExtension,
  type OpenFileDialog,
  type SaveFileDialog,
} from './transferDialogs';
import {
  commitImport,
  discardStagedImport,
  ImportCommitError,
  stageImport,
  takeImportOutcome,
  writeBackup,
  writeFileAtomically,
  writeImportOutcome,
  type CommitPlan,
} from './transferFiles';

/** Grösser liest THub eine gewählte Datei nicht: Ein Export hat selten mehr als einige hundert Kilobyte. */
export const MAX_IMPORT_BYTES = 64 * 1024 * 1024;

/** Was Export und Import vom Hauptprozess brauchen. */
export interface DataTransferPorts {
  /** Der Datenordner (`userData`): dort die Sicherungen und die vorbereiteten Dateien. */
  dataDir: string;
  /** Der Aufgaben-Ordner dieses Rechners. */
  tasksFolder: string;
  appVersion: string;
  /** „Dokumente“: Dort öffnen die Dialoge ohne gemerkten Ordner. */
  documentsDir: string;
  now(): number;
  directoryExists(dir: string): boolean;
  /** Speichern-Dialog; der gewählte Pfad oder `null` nach „Abbrechen“. */
  pickSaveFile(options: SaveFileDialog): Promise<string | null>;
  /** Öffnen-Dialog; die gewählte Datei oder `null` nach „Abbrechen“. */
  pickOpenFile(options: OpenFileDialog): Promise<string | null>;
  /** Der Kern: Stand für Export und Sicherung, gemerkter Ordner. */
  workspace: {
    exportData(): { state: PersistedState; tasks: TaskFile };
    transferDir(): string | undefined;
    setTransferDir(dir: string): void;
  };
  /** Wie der Zustand gelesen wird (Benutzerordner, Standard-Shell), für die Prüfung der Datei. */
  schema(): SchemaContext;
  /**
   * THub beendet sich geordnet und startet neu. Nach dem Ende des Kerns ruft der Hauptprozess `commit`, erst dann wird
   * ersetzt.
   */
  restart(): void;
  /** Meldet, was nur in die Ausgabe gehört. */
  log?(line: string): void;
}

/** Ein bestätigter Import, bereit zum Ersetzen nach dem Ende des Kerns. */
interface StagedImport {
  backup: string;
  areas: TransferArea[];
  sidebar: Partial<SidebarTransfer>;
  plan: CommitPlan;
}

export class DataTransfer {
  /** Die zuletzt gewählte und geprüfte Datei; eine neue Wahl ersetzt sie. */
  private picked: { token: string; path: string; data: ImportData } | null = null;
  private staged: StagedImport | null = null;

  constructor(private readonly ports: DataTransferPorts) {}

  /**
   * Beim Start, bevor der Kern lädt: Vorbereitete Dateien eines Imports, der nicht bis zum Ersetzen kam (Absturz), fallen
   * weg; dazu wie der letzte Import ausging (einmal, die Datei ist danach weg).
   */
  static atStart(dataDir: string, log: (line: string) => void = console.error): ImportOutcome | null {
    try {
      discardStagedImport(dataDir);
    } catch (err) {
      log(`Vorbereitete Dateien eines Imports konnten nicht gelöscht werden: ${String(err)}`);
    }
    try {
      return takeImportOutcome(dataDir);
    } catch (err) {
      log(`Das Ergebnis des letzten Imports liess sich nicht lesen: ${String(err)}`);
      return null;
    }
  }

  /** „Exportieren …“: Speichern-Dialog, dann die Datei mit allen drei Bereichen und der Seitenleiste aus der Oberfläche. */
  async exportData(sidebar: unknown): Promise<ExportResult> {
    const now = this.ports.now();
    let chosen: string | null;
    try {
      chosen = await this.ports.pickSaveFile(saveDialogOptions(this.dialogDir(), now));
    } catch (err) {
      return { kind: 'failed', message: `Der Speichern-Dialog liess sich nicht öffnen: ${errorText(err)}` };
    }
    if (!chosen) return { kind: 'canceled' };
    const file = withJsonExtension(chosen);
    try {
      writeFileAtomically(file, this.exportText(readSidebarTransfer(sidebar), now));
    } catch (err) {
      return { kind: 'failed', message: `Die Datei konnte nicht geschrieben werden: ${errorText(err)}` };
    }
    this.ports.workspace.setTransferDir(folderOf(file));
    return { kind: 'saved', path: file };
  }

  /** „Importieren …“: Öffnen-Dialog und die Datei ganz prüfen; geändert wird hier nichts. */
  async pickImport(): Promise<ImportPick> {
    this.picked = null;
    let file: string | null;
    try {
      file = await this.ports.pickOpenFile(openDialogOptions(this.dialogDir()));
    } catch (err) {
      return { kind: 'invalid', path: '', message: `Der Öffnen-Dialog liess sich nicht öffnen: ${errorText(err)}` };
    }
    if (!file) return { kind: 'canceled' };
    let text: string;
    try {
      if (fs.statSync(file).size > MAX_IMPORT_BYTES) {
        return { kind: 'invalid', path: file, message: 'Die Datei ist zu gross für einen Export von THub.' };
      }
      text = fs.readFileSync(file, 'utf8');
    } catch (err) {
      return { kind: 'invalid', path: file, message: `Die Datei lässt sich nicht lesen: ${errorText(err)}` };
    }
    const read = readExport(text, this.ports.schema());
    if (!read.ok) return { kind: 'invalid', path: file, message: read.message };
    const token = randomUUID();
    this.picked = { token, path: file, data: read.data };
    return { kind: 'ready', token, preview: { ...read.preview, path: file } };
  }

  /**
   * Die Rückfrage ist bestätigt: Sicherung des bisherigen Stands aller drei Bereiche, neuen Stand vorbereiten, Neustart.
   * Scheitert die Sicherung oder das Vorbereiten, ist nichts geändert.
   * @param token die Kennung aus `pickImport`
   * @param areas die gewählten Bereiche; nur solche, die die Datei enthält, zählen
   * @param sidebar die Seitenleiste der Oberfläche, für die Sicherung
   */
  applyImport(token: unknown, areas: unknown, sidebar: unknown): ImportApply {
    if (this.staged) return { kind: 'failed', message: 'Ein Import ist schon unterwegs; THub startet gleich neu.' };
    const picked = this.picked;
    if (!picked || typeof token !== 'string' || token !== picked.token) {
      return { kind: 'failed', message: 'Die gewählte Datei ist nicht mehr bereit. Wähle sie noch einmal.' };
    }
    const chosen = TRANSFER_AREAS.filter((area) => Array.isArray(areas) && areas.includes(area) && picked.data[area]);
    if (chosen.length === 0) return { kind: 'failed', message: 'Wähle mindestens einen Bereich.' };

    const now = this.ports.now();
    const current = this.ports.workspace.exportData();
    let backup: string;
    try {
      backup = writeBackup(this.ports.dataDir, this.exportText(readSidebarTransfer(sidebar), now, current), now);
    } catch (err) {
      return {
        kind: 'failed',
        message: `Die Sicherung des bisherigen Stands konnte nicht geschrieben werden (${errorText(err)}). Nichts wurde geändert.`,
      };
    }
    try {
      const composed = composeImport(current, picked.data, chosen, {
        ...this.ports.schema(),
        tasksFolder: this.ports.tasksFolder,
        transferDir: folderOf(picked.path),
      });
      stageImport(this.ports.dataDir, {
        state: JSON.stringify(composed.state, null, 2),
        tasks: composed.tasks ? `${JSON.stringify(composed.tasks, null, 2)}\n` : null,
      });
      this.staged = {
        backup,
        areas: chosen,
        sidebar: composed.sidebar,
        plan: { tasks: composed.tasks !== null, clearHistory: composed.replacesTabs },
      };
    } catch (err) {
      try {
        discardStagedImport(this.ports.dataDir);
      } catch {
        // Bleiben sie liegen, löscht sie der nächste Start.
      }
      return {
        kind: 'failed',
        message: `Der Import liess sich nicht vorbereiten (${errorText(err)}). Nichts wurde geändert; die Sicherung liegt unter ${backup}.`,
      };
    }
    this.picked = null;
    this.ports.restart();
    return { kind: 'restarting', backup };
  }

  /** Ob ein bestätigter Import auf das Ende des Kerns wartet. */
  hasStaged(): boolean {
    return this.staged !== null;
  }

  /**
   * Nach dem Ende des Kerns: ersetzt die vorbereiteten Dateien und merkt sich das Ergebnis für die Meldung nach dem
   * Neustart. Scheitert das Ersetzen, bleibt der bisherige Stand, und die Meldung sagt das. Ohne bestätigten Import ohne
   * Wirkung.
   */
  commit(): void {
    const staged = this.staged;
    if (!staged) return;
    this.staged = null;
    const log = this.ports.log ?? console.log;
    let outcome: ImportOutcome;
    try {
      commitImport(this.ports.dataDir, staged.plan, log);
      outcome = { kind: 'done', backup: staged.backup, areas: staged.areas, sidebar: staged.sidebar };
    } catch (err) {
      try {
        discardStagedImport(this.ports.dataDir);
      } catch {
        // Der nächste Start löscht sie.
      }
      const partial = err instanceof ImportCommitError && err.partial;
      outcome = {
        kind: 'failed',
        backup: staged.backup,
        message: partial
          ? `Die Aufgaben liessen sich nicht ersetzen (${errorText(err)}), der übrige Stand schon. Importiere die Sicherung, um den bisherigen Stand zurückzuholen.`
          : `Die Dateien liessen sich nicht ersetzen (${errorText(err)}). Der bisherige Stand ist geblieben.`,
      };
    }
    try {
      writeImportOutcome(this.ports.dataDir, outcome);
    } catch (err) {
      log(`Das Ergebnis des Imports konnte nicht gespeichert werden: ${String(err)}`);
    }
    log(
      outcome.kind === 'done'
        ? `Import abgeschlossen (${outcome.areas.join(', ')}); Sicherung unter ${outcome.backup}.`
        : `Import fehlgeschlagen: ${outcome.message} Sicherung unter ${outcome.backup}.`,
    );
  }

  /** Der Ordner der Dialoge: der des letzten Exports bzw. Imports, sonst „Dokumente“. */
  private dialogDir(): string {
    return dialogDir(this.ports.workspace.transferDir(), this.ports.documentsDir, (dir) => this.ports.directoryExists(dir));
  }

  private exportText(
    sidebar: SidebarTransfer | null,
    now: number,
    current: { state: PersistedState; tasks: TaskFile } = this.ports.workspace.exportData(),
  ): string {
    return serializeExport(
      buildExport({ ...current, tasksFolder: this.ports.tasksFolder, sidebar, appVersion: this.ports.appVersion, now }),
    );
  }
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
