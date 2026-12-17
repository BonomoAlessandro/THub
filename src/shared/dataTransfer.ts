// Export und Import (Ticket 82): was Oberfläche und Hauptprozess dazu austauschen. Die Datei selbst, ihre Prüfung und das
// Ersetzen stehen im Hauptprozess (`src/main/transfer/`); die Oberfläche bekommt nur Ergebnisse und eine Vorschau.

import type { SidebarTransfer } from './sidebar';

/** Die Bereiche eines Exports: Einstellungen, Tabs und Gruppen, Aufgaben. */
export type TransferArea = 'settings' | 'tabs' | 'tasks';

/** Die Bereiche in der Reihenfolge der Rückfrage. */
export const TRANSFER_AREAS: readonly TransferArea[] = ['settings', 'tabs', 'tasks'];

/** Ergebnis von „Exportieren …“. */
export type ExportResult =
  | { kind: 'saved'; path: string }
  /** Im Speichern-Dialog abgebrochen: nichts geschrieben. */
  | { kind: 'canceled' }
  | { kind: 'failed'; message: string };

/** Was die Rückfrage beim Import über die gewählte Datei zeigt. */
export interface ImportPreview {
  /** Die gewählte Datei. */
  path: string;
  /** Wann exportiert wurde, als Zeitpunkt in Millisekunden; `null`, wenn die Datei keinen brauchbaren nennt. */
  exportedAt: number | null;
  /** Aus welcher Version von THub; leer, wenn die Datei keine nennt. */
  appVersion: string;
  /** Die Bereiche, die die Datei enthält, mit dem, was darin ist; ein fehlender Bereich fehlt auch hier. */
  areas: {
    settings?: { recentDirs: number };
    tabs?: { tabs: number; groups: number };
    tasks?: { lists: number; open: number; done: number };
  };
}

/** Ergebnis von „Importieren …“ bis zur Rückfrage. */
export type ImportPick =
  /** Im Öffnen-Dialog abgebrochen: nichts geändert. */
  | { kind: 'canceled' }
  /** Die Datei ist kaputt, fremd, neuer oder leer; nichts geändert. */
  | { kind: 'invalid'; path: string; message: string }
  /** Geprüft; `token` nennt sie beim Bestätigen der Rückfrage. */
  | { kind: 'ready'; token: string; preview: ImportPreview };

/** Ergebnis der bestätigten Rückfrage. */
export type ImportApply =
  /** Sicherung geschrieben, Ersetzen vorbereitet: THub beendet sich und startet neu. */
  | { kind: 'restarting'; backup: string }
  /** Nichts geändert. */
  | { kind: 'failed'; message: string };

/**
 * Wie der letzte Import ausging, gemeldet beim nächsten Start (einmal): Die Oberfläche zeigt die Kurzmeldung mit dem Pfad
 * der Sicherung und setzt vorher den Zustand der Seitenleiste.
 */
export type ImportOutcome =
  | {
      kind: 'done';
      backup: string;
      areas: TransferArea[];
      /** Was von der Seitenleiste zu setzen ist: Breite und Symbolbreite mit den Einstellungen, Gruppen mit den Tabs. */
      sidebar: Partial<SidebarTransfer>;
    }
  | { kind: 'failed'; backup: string; message: string };
