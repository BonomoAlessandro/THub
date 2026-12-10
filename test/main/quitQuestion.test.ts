import { describe, expect, it } from 'vitest';
import { QuitGuard } from '../../src/main/quitQuestion';
import type { QuitQuestion } from '../../src/shared/types';

// Rückfrage beim Schliessen eines freigegebenen Rechners (Ticket 70) ohne Electron: Fenster, Oberfläche und Kern sind
// nachgemacht und zeichnen in einer Liste auf, was in welcher Reihenfolge geschieht. Die echte App prüft die
// Test-App über CDP (siehe Ticket).

function setup(options: { sharing?: boolean; controller?: string | null } = {}) {
  const calls: string[] = [];
  const questions: QuitQuestion[] = [];
  const state = { sharing: options.sharing ?? true, controller: options.controller ?? null };
  const guard = new QuitGuard({
    sharing: () => state.sharing,
    controller: () => state.controller,
    front: () => calls.push('front'),
    save: () => calls.push('save'),
    ask: (question) => {
      calls.push('ask');
      questions.push(question);
    },
    quit: () => calls.push('quit'),
  });
  return { guard, calls, questions, state };
}

describe('Rückfrage beim Schliessen', () => {
  it('ohne Freigabe schliesst THub sofort, wie bisher', () => {
    const { guard, calls } = setup({ sharing: false });
    guard.close();
    expect(calls).toEqual(['quit']);
  });

  it('mit Freigabe: Fenster nach vorne, dann Zustand und Verlauf sichern, dann fragen; geschlossen ist noch nichts', () => {
    const { guard, calls, questions } = setup();
    guard.close();
    expect(calls).toEqual(['front', 'save', 'ask']);
    expect(questions).toEqual([{ controller: null }]);
    expect(guard.open).toBe(true);
  });

  it('steuert gerade ein Rechner, nennt die Frage ihn', () => {
    const { guard, questions } = setup({ controller: 'Notebook' });
    guard.close();
    expect(questions).toEqual([{ controller: 'Notebook' }]);
  });

  it('„Abbrechen“ lässt alles laufen; beim nächsten Schliessen fragt THub wieder', () => {
    const { guard, calls } = setup();
    guard.close();
    guard.answer(false);
    expect(calls).toEqual(['front', 'save', 'ask']);
    expect(guard.open).toBe(false);
    guard.close();
    expect(calls).toEqual(['front', 'save', 'ask', 'front', 'save', 'ask']);
  });

  it('„THub schliessen“ beendet THub; eine weitere Antwort ändert nichts', () => {
    const { guard, calls } = setup();
    guard.close();
    guard.answer(true);
    guard.answer(true);
    expect(calls).toEqual(['front', 'save', 'ask', 'quit']);
  });

  it('antwortet die Oberfläche nicht, schliesst ein zweiter Versuch ohne Rückfrage', () => {
    const { guard, calls } = setup();
    guard.close();
    guard.close();
    expect(calls).toEqual(['front', 'save', 'ask', 'quit']);
    // Eine späte Antwort ändert danach nichts mehr.
    guard.answer(false);
    expect(calls).toEqual(['front', 'save', 'ask', 'quit']);
  });

  it('eine Antwort ohne Frage und unbrauchbare Antworten ändern nichts', () => {
    const { guard, calls } = setup();
    guard.answer(true);
    expect(calls).toEqual([]);
    guard.close();
    guard.answer('ja');
    expect(calls).toEqual(['front', 'save', 'ask']);
    expect(guard.open).toBe(false);
  });

  it('bei Abmeldung, Neustart und Herunterfahren von Windows keine Rückfrage', () => {
    const { guard, calls } = setup();
    guard.sessionEnd();
    guard.close();
    expect(calls).toEqual(['quit']);
  });

  it('Freigabe erst nach dem Start eingeschaltet: Ob gefragt wird, entscheidet der Moment des Schliessens', () => {
    const { guard, calls, state } = setup({ sharing: false });
    state.sharing = true;
    guard.close();
    expect(calls).toEqual(['front', 'save', 'ask']);
  });
});
