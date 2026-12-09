// Port Fernsteuerungs-Speicher im Betrieb (Ticket 62): `fernsteuerung.json` im Datenordner, getrennt von state.json,
// entprellt und atomar geschrieben, eine unlesbare Datei beiseitegelegt wie `aufgaben.json`. Was darin steht, entscheidet
// die Fernsteuerung (remoteSchema.ts); dieser Speicher kennt nur die Datei. Die Datei entsteht erst, wenn es etwas zu
// speichern gibt, also nie ohne eingerichteten Vermittler.

import * as fs from 'node:fs';
import * as path from 'node:path';
import type { RemoteFileLoad, RemoteStorage } from './remote/ports';
import type { RemoteFile } from './remote/remoteSchema';

const SAVE_DEBOUNCE_MS = 200;

/** Name der Datei im Datenordner. */
export const REMOTE_FILE_NAME = 'fernsteuerung.json';

/** Wie eine beschädigte Datei beiseitegelegt wird; in den Tests nachgemacht, um ein Scheitern zu prüfen. */
export interface SetAsideOps {
  renameSync(from: string, to: string): void;
  copyFileSync(from: string, to: string): void;
}

export class RemoteFileStore implements RemoteStorage {
  private pending: RemoteFile | null = null;
  private saveTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly file: string,
    private readonly logError: (message: string, err: unknown) => void = console.error,
    private readonly setAside: SetAsideOps = fs,
  ) {}

  load(): RemoteFileLoad {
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
      // Nicht stillschweigend überschreiben: beiseitelegen. Scheitert auch das, startet die Fernsteuerung trotzdem, ohne
      // Vermittler; die Datei wird dann beim nächsten Speichern ersetzt.
      const backup = `${this.file}.corrupt-${Date.now()}`;
      try {
        try {
          this.setAside.renameSync(this.file, backup);
        } catch {
          this.setAside.copyFileSync(this.file, backup);
        }
      } catch (setAsideErr) {
        this.logError(`${REMOTE_FILE_NAME} konnte nicht gelesen und auch nicht beiseitegelegt werden:`, setAsideErr);
        return { kind: 'corrupt', backup: null };
      }
      this.logError(`${REMOTE_FILE_NAME} konnte nicht gelesen werden, beiseitegelegt als ${backup}:`, err);
      return { kind: 'corrupt', backup };
    }
  }

  save(file: RemoteFile): void {
    // Eine Kopie: Die Fernsteuerung ändert ihr Objekt weiter, geschrieben wird der Stand von jetzt.
    this.pending = structuredClone(file);
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      try {
        this.writePending();
      } catch (err) {
        this.logError(`${REMOTE_FILE_NAME} konnte nicht gespeichert werden:`, err);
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
