import { describe, expect, it } from 'vitest';
import { QuitGuard, SESSION_END_GRACE_MS } from '../../src/main/quitQuestion';
import { FakeClock } from '../support/fakes';
import type { QuitQuestion } from '../../src/shared/types';

// Rückfrage beim Schliessen eines freigegebenen Rechners (Ticket 70) ohne Electron: Fenster, Oberfläche und Kern sind
// nachgemacht und zeichnen in einer Liste auf, was in welcher Reihenfolge geschieht. Die echte App prüft die
// Test-App über CDP (siehe Ticket).

function setup(options: { sharing?: boolean; controller?: string | null; failFront?: boolean; failSave?: boolean } = {}) {
  const calls: string[] = [];
  const questions: QuitQuestion[] = [];
  const errors: string[] = [];
  const clock = new FakeClock();
  const state = { sharing: options.sharing ?? true, controller: options.controller ?? null };
  const guard = new QuitGuard({
    sharing: () => state.sharing,
    controller: () => state.controller,
    front: () => {
      calls.push('front');
      if (options.failFront) throw new Error('Fenster weg');
    },
    save: () => {
      calls.push('save');
      if (options.failSave) throw new Error('aufgaben.json gesperrt');
    },
    ask: (question) => {
      calls.push('ask');
      questions.push(question);
    },
    quit: () => calls.push('quit'),
    schedule: (ms, callback) => clock.schedule(ms, callback),
    logError: (message) => errors.push(message),
  });
  return { guard, calls, questions, state, errors, clock };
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

  // Nacharbeit nach dem Review: Fragt Windows nur an und endet die Sitzung nicht, war das Herunterfahren abgebrochen.
  it('nach der Anfrage von Windows ohne Rückfrage, bis die Frist um ist; danach fragt THub wieder', () => {
    const { guard, calls, clock } = setup();
    guard.sessionQuery();
    clock.advance(SESSION_END_GRACE_MS - 1);
    guard.close();
    expect(calls).toEqual(['quit']);
    clock.advance(1);
    guard.close();
    expect(calls).toEqual(['quit', 'front', 'save', 'ask']);
  });

  it('eine weitere Anfrage beginnt die Frist neu; endet die Sitzung, bleibt es ohne Rückfrage', () => {
    const { guard, calls, clock } = setup();
    guard.sessionQuery();
    clock.advance(SESSION_END_GRACE_MS / 2);
    guard.sessionQuery();
    clock.advance(SESSION_END_GRACE_MS / 2 + 1);
    guard.close();
    expect(calls).toEqual(['quit']);
    guard.sessionEnd();
    clock.advance(10 * SESSION_END_GRACE_MS);
    guard.close();
    expect(calls).toEqual(['quit', 'quit']);
  });

  // Nacharbeit nach dem Review: Scheitert das Sichern (etwa aufgaben.json gesperrt), kommt die Frage trotzdem.
  it('scheitert das Sichern oder das Nach-vorne-Holen, kommt die Rückfrage trotzdem, und der Fehler steht in der Ausgabe', () => {
    const failing = setup({ failSave: true, failFront: true });
    expect(() => failing.guard.close()).not.toThrow();
    expect(failing.calls).toEqual(['front', 'save', 'ask']);
    expect(failing.guard.open).toBe(true);
    expect(failing.errors).toHaveLength(2);
    // „Abbrechen“ lässt alles laufen, das nächste Schliessen fragt wieder.
    failing.guard.answer(false);
    failing.guard.close();
    expect(failing.calls).toEqual(['front', 'save', 'ask', 'front', 'save', 'ask']);
  });

  it('Freigabe erst nach dem Start eingeschaltet: Ob gefragt wird, entscheidet der Moment des Schliessens', () => {
    const { guard, calls, state } = setup({ sharing: false });
    state.sharing = true;
    guard.close();
    expect(calls).toEqual(['front', 'save', 'ask']);
  });
});
