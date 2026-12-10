// Rückfrage beim Schliessen eines freigegebenen Rechners (Ticket 70, Spezifikation „Fernsteuerung“ → „Schliessen“), ohne
// Electron: Ist die Freigabe an, fragt THub beim Schliessen des Fensters nach (auch über die Taskleiste), weil der Rechner
// danach nicht mehr erreichbar ist. main.ts verdrahtet Fenster, Oberfläche und Kern.
//
// - Ohne Freigabe schliesst THub sofort, wie bisher.
// - Mit Freigabe kommt das Fenster zuerst nach vorne (ein minimiertes wiederhergestellt; im Testmodus nur eine Zeile),
//   dann sichert der Kern Zustand und Verlauf, ohne etwas einzufrieren, und erst dann fragt die Oberfläche. Der Installer
//   lässt sich nicht erkennen: Er beendet THub hart oder wie ein Klick auf `×` und wartet nicht auf eine Antwort.
// - Ein zweiter Versuch, während die Frage steht, schliesst ohne Rückfrage: Antwortet die Oberfläche nicht, bleibt THub
//   so nie offen.
// - Bei Abmeldung, Neustart und Herunterfahren von Windows fragt THub nie.

import type { QuitQuestion } from '../shared/types';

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
}

export class QuitGuard {
  /** Die Rückfrage steht und ist noch nicht beantwortet. */
  private asking = false;
  /** Windows meldet sich ab, startet neu oder fährt herunter. */
  private sessionEnding = false;

  constructor(private readonly deps: QuitQuestionDeps) {}

  /** Das Fenster soll schliessen (`×`, Alt+F4, Taskleiste, eine Nachricht `WM_CLOSE`). */
  close(): void {
    if (this.asking || this.sessionEnding || !this.deps.sharing()) {
      this.asking = false;
      this.deps.quit();
      return;
    }
    this.asking = true;
    this.deps.front();
    this.deps.save();
    this.deps.ask({ controller: this.deps.controller() });
  }

  /** Antwort der Oberfläche: `true` schliesst, alles andere lässt THub weiterlaufen. Ohne offene Frage ohne Wirkung. */
  answer(quit: unknown): void {
    if (!this.asking) return;
    this.asking = false;
    if (quit === true) this.deps.quit();
  }

  /** Windows beendet die Sitzung: Von jetzt an schliesst THub ohne Rückfrage. */
  sessionEnd(): void {
    this.sessionEnding = true;
  }

  /** Ob die Rückfrage gerade steht (für Prüfungen). */
  get open(): boolean {
    return this.asking;
  }
}
