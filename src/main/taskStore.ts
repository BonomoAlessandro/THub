// Port Aufgaben-Speicher im Betrieb (Ticket 42): `aufgaben.json` im Datenordner, getrennt von state.json, entprellt und
// atomar geschrieben wie diese. Was darin steht, entscheidet der Aufgaben-Kern; dieser Speicher kennt nur die Datei.

import * as fs from 'node:fs';
import * as path from 'node:path';
import type { TaskFileLoad, TaskStorage } from './workspace/ports';
import type { TaskFile } from './workspace/taskSchema';

const SAVE_DEBOUNCE_MS = 200;

/** Name der Aufgaben-Datei im Datenordner. */
export const TASKS_FILE_NAME = 'aufgaben.json';
/** Name des Aufgaben-Ordners im Datenordner: Ordner der Liste „Allgemein“ und später des Claude im Aufgaben-Tab. */
export const TASKS_FOLDER_NAME = 'aufgaben';

export class TaskFileStore implements TaskStorage {
  private pending: TaskFile | null = null;
  private saveTimer: NodeJS.Timeout | null = null;
  /** Geschlossen (Ticket 82): Nichts wird mehr geschrieben. */
  private closed = false;

  constructor(private readonly file: string) {}

  load(): TaskFileLoad {
    let raw: string;
    try {
      raw = fs.readFileSync(this.file, 'utf8');
    } catch {
      return { kind: 'missing' };
    }
    try {
      // Ein BOM (z.B. nach Bearbeiten im Editor) ist kein Grund, die Datei zu verwerfen.
      const parsed: unknown = JSON.parse(raw.replace(/^﻿/, ''));
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error('Kein JSON-Objekt');
      return { kind: 'loaded', content: parsed };
    } catch (err) {
      // Nicht stillschweigend überschreiben: beiseitelegen, damit sich die Aufgaben notfalls retten lassen.
      const backup = `${this.file}.corrupt-${Date.now()}`;
      try {
        fs.renameSync(this.file, backup);
      } catch {
        fs.copyFileSync(this.file, backup);
      }
      console.error(`${TASKS_FILE_NAME} konnte nicht gelesen werden, beiseitegelegt als ${backup}:`, err);
      return { kind: 'corrupt', backup };
    }
  }

  save(file: TaskFile): void {
    if (this.closed) return;
    this.pending = file;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      try {
        this.writePending();
      } catch (err) {
        console.error(`${TASKS_FILE_NAME} konnte nicht gespeichert werden:`, err);
      }
    }, SAVE_DEBOUNCE_MS);
  }

  flush(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    this.writePending();
  }

  /**
   * Schreibt ab jetzt nichts mehr, auch nichts Vorgemerktes (Ticket 82): nach dem Ende des Kerns, bevor ein Import
   * `aufgaben.json` ersetzt.
   */
  close(): void {
    this.closed = true;
    this.pending = null;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
  }

  /** Schreibt über eine Temp-Datei: Ein Absturz hinterlässt nie eine halbe Datei. */
  private writePending(): void {
    if (!this.pending) return;
    const file = this.pending;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(file, null, 2)}\n`, 'utf8');
    fs.renameSync(tmp, this.file);
    this.pending = null;
  }
}
