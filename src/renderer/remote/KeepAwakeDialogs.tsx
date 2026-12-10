// Die beiden Rückfragen aus Ticket 70: vor dem Aussetzen des Wachhaltens eines entfernten Rechners („Zuhause einschlafen
// lassen?“) und beim Schliessen eines freigegebenen Rechners. Wortlaut in keepAwakeText.ts.

import { useEffect, useState } from 'react';
import type { QuitQuestion } from '../../shared/types';
import { ownApi } from '../ownComputer';
import { Dialog } from '../popup/Dialog';
import { quitQuestionText, sleepQuestion } from './keepAwakeText';

/**
 * „Zuhause einschlafen lassen?“ mit „Abbrechen“ (hat den Fokus) und „Einschlafen lassen“. Escape und ein Klick daneben
 * brechen ab.
 */
export function SleepDialog({ name, onAnswer }: { name: string; onAnswer(sleep: boolean): void }) {
  const text = sleepQuestion(name);
  return (
    <Dialog
      title={text.title}
      actions={
        <>
          <button type="button" className="btn" data-autofocus onClick={() => onAnswer(false)}>
            Abbrechen
          </button>
          <button type="button" className="btn primary" onClick={() => onAnswer(true)}>
            {text.confirm}
          </button>
        </>
      }
      onClose={() => onAnswer(false)}
    >
      <p>{text.text}</p>
    </Dialog>
  );
}

/** Die Rückfrage beim Schliessen: „THub schliessen“ ist der Gefahr-Knopf, „Abbrechen“ hat den Fokus. */
export function QuitDialog({ question, onAnswer }: { question: QuitQuestion; onAnswer(quit: boolean): void }) {
  const text = quitQuestionText(question);
  return (
    <Dialog
      title={text.title}
      actions={
        <>
          <button type="button" className="btn" data-autofocus onClick={() => onAnswer(false)}>
            Abbrechen
          </button>
          <button type="button" className="btn danger" onClick={() => onAnswer(true)}>
            {text.confirm}
          </button>
        </>
      }
      onClose={() => onAnswer(false)}
    >
      {text.lines.map((line, i) => (
        <p key={i}>{line}</p>
      ))}
    </Dialog>
  );
}

/**
 * Wartet auf die Rückfrage des Hauptprozesses beim Schliessen und zeigt sie; die Antwort geht zurück. Antwortet die
 * Oberfläche nicht, schliesst ein zweiter Versuch ohne Rückfrage.
 */
export function QuitQuestionHost() {
  const [question, setQuestion] = useState<QuitQuestion | null>(null);
  useEffect(() => ownApi.onAskQuit(setQuestion), []);
  if (!question) return null;
  return (
    <QuitDialog
      question={question}
      onAnswer={(quit) => {
        setQuestion(null);
        ownApi.answerQuit(quit);
      }}
    />
  );
}
