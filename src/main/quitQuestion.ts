// Rückfrage beim Schliessen eines freigegebenen Rechners (Ticket 70, Spezifikation „Fernsteuerung“ → „Schliessen“), ohne
// Electron: Ist die Freigabe an, fragt THub beim Schliessen des Fensters nach (auch über die Taskleiste), weil der Rechner
// danach nicht mehr erreichbar ist. main.ts verdrahtet Fenster, Oberfläche und Kern.
//
// - Ohne Freigabe schliesst THub sofort, wie bisher.
// - Mit Freigabe kommt das Fenster zuerst nach vorne (ein minimiertes wiederhergestellt; im Testmodus nur eine Zeile),
//   dann sichert der Kern Zustand und Verlauf, ohne etwas einzufrieren, und erst dann fragt die Oberfläche. Der Installer
//   lässt sich nicht erkennen: Er beendet THub hart oder wie ein Klick auf `×` und wartet nicht auf eine Antwort. Scheitert
//   das Nach-vorne-Holen oder das Sichern, kommt die Frage trotzdem (Nacharbeit nach dem Review).
// - Ein zweiter Versuch, während die Frage steht, schliesst ohne Rückfrage: Antwortet die Oberfläche nicht, bleibt THub
//   so nie offen.
// - Bei Abmeldung, Neustart und Herunterfahren von Windows fragt THub nie. Fragt Windows nur an (`query-session-end`)
//   und endet die Sitzung danach nicht innert `SESSION_END_GRACE_MS`, gilt sie als abgebrochen, und THub fragt wieder.

import type { QuitQuestion } from '../shared/types';

/**
 * So lange nach der Anfrage von Windows, ob die Sitzung enden darf, schliesst THub ohne Rückfrage. Endet sie nicht
 * (jemand hat das Herunterfahren abgebrochen), fragt THub danach wieder. Endet sie, beendet Windows THub ohnehin.
 */
export const SESSION_END_GRACE_MS = 30_000;

export interface QuitQuestionDeps {
  /** Ob die Freigabe an ist. */
  sharing(): boolean;
  /** Der Name des Rechners, der gerade steuert; `null`, wenn dieser Rechner selbst steuert. */
  controller(): string | null;
  /** Fenster wiederherstellen und nach vorne holen; im Testmodus nur eine Zeile in der Ausgabe. */
  front(): void;
  /** Zustand und Verlauf sofort sichern, ohne einzufrieren. */
  save(): void;
  /** Die Oberfläche fragen. */
  ask(question: QuitQuestion): void;
  /** THub wirklich beenden, wie bisher beim Schliessen des Fensters. */
  quit(): void;
  /** Ein Zeitgeber; liefert die Abmeldung. */
  schedule(ms: number, callback: () => void): () => void;
  /** Für Fehler beim Nach-vorne-Holen und Sichern. */
  logError?(message: string, err: unknown): void;
}

export class QuitGuard {
  /** Die Rückfrage steht und ist noch nicht beantwortet. */
  private asking = false;
  /** Windows meldet sich ab, startet neu oder fährt herunter. */
  private sessionEnding = false;
  /** Windows hat nur angefragt: Nach der Frist gilt das als abgebrochen. */
  private cancelQuery: (() => void) | null = null;

  constructor(private readonly deps: QuitQuestionDeps) {}

  /** Das Fenster soll schliessen (`×`, Alt+F4, Taskleiste, eine Nachricht `WM_CLOSE`). */
  close(): void {
    if (this.asking || this.sessionEnding || !this.deps.sharing()) {
      this.asking = false;
      this.deps.quit();
      return;
    }
    this.asking = true;
    this.attempt('Das Fenster liess sich vor der Rückfrage nicht nach vorne holen', () => this.deps.front());
    this.attempt('Zustand und Verlauf liessen sich vor der Rückfrage nicht sichern', () => this.deps.save());
    this.deps.ask({ controller: this.deps.controller() });
  }

  /** Antwort der Oberfläche: `true` schliesst, alles andere lässt THub weiterlaufen. Ohne offene Frage ohne Wirkung. */
  answer(quit: unknown): void {
    if (!this.asking) return;
    this.asking = false;
    if (quit === true) this.deps.quit();
  }

  /**
   * Windows fragt, ob die Sitzung enden darf (`query-session-end`): Bis sie endet, schliesst THub ohne Rückfrage, aber
   * höchstens `SESSION_END_GRACE_MS` lang; danach war das Herunterfahren abgebrochen.
   */
  sessionQuery(): void {
    if (this.sessionEnding && !this.cancelQuery) return;
    this.cancelQuery?.();
    this.sessionEnding = true;
    this.cancelQuery = this.deps.schedule(SESSION_END_GRACE_MS, () => {
      this.cancelQuery = null;
      this.sessionEnding = false;
    });
  }

  /** Windows beendet die Sitzung (`session-end`): Von jetzt an schliesst THub ohne Rückfrage. */
  sessionEnd(): void {
    this.cancelQuery?.();
    this.cancelQuery = null;
    this.sessionEnding = true;
  }

  /** Ob die Rückfrage gerade steht (für Prüfungen). */
  get open(): boolean {
    return this.asking;
  }

  private attempt(failure: string, action: () => void): void {
    try {
      action();
    } catch (err) {
      (this.deps.logError ?? console.error)(`${failure}:`, err);
    }
  }
}
