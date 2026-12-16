import { AlertIcon } from '../icons';
import { Dialog } from '../popup/Dialog';
import type { SwitchQuestion } from './usageAccount';

interface AccountSwitchDialogProps {
  question: SwitchQuestion;
  /** `true`: neu starten; `false`: abbrechen (Knopf, Escape oder Klick daneben), dann ändert sich nichts. */
  onAnswer(confirmed: boolean): void;
}

/**
 * Rückfrage vor dem Wechsel des Kontos (Ticket 54, seit Ticket 77 im Fuss der Seitenleiste): Claude im Tab mit dem anderen Konto neu starten, das
 * Gespräch beginnt neu. Arbeitet Claude gerade, steht eine Warnung dabei. Den Fokus hat „Abbrechen“ wie bei der
 * Rückfrage vor dem Schliessen.
 */
export function AccountSwitchDialog({ question, onAnswer }: AccountSwitchDialogProps) {
  return (
    <Dialog
      title={question.title}
      onClose={() => onAnswer(false)}
      actions={
        <>
          <button type="button" className="btn" data-autofocus onClick={() => onAnswer(false)}>
            Abbrechen
          </button>
          <button type="button" className="btn primary" onClick={() => onAnswer(true)}>
            Neu starten
          </button>
        </>
      }
    >
      <p>{question.question}</p>
      {question.warning && (
        <p className="switch-warning" role="alert">
          <AlertIcon />
          <span>{question.warning}</span>
        </p>
      )}
      <p className="hint">{question.hint}</p>
    </Dialog>
  );
}
