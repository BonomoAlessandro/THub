import { useEffect, useRef, useState } from 'react';
import type { Settings, VoiceKeyStatus } from '../../shared/types';
import { voiceKeyLabels } from '../../shared/voiceKey';
import { CloseIcon } from '../icons';
import { chooseVoiceKey } from '../voiceKeyChoice';
import { Combo } from './ShortcutList';

interface VoiceKeySettingsProps {
  settings: Pick<Settings, 'voiceButton' | 'voiceKey' | 'voiceKeyGlobal'>;
  update(patch: Partial<Settings>): void;
  /** Ob die gewählte Taste in anderen Programmen geht; fragt den Hauptprozess. */
  loadStatus(): Promise<VoiceKeyStatus>;
}

/** Was in anderen Programmen nicht geht; in THub selbst wirkt die Taste immer. */
const STATUS: Partial<Record<VoiceKeyStatus, string>> = {
  taken: 'Diese Taste belegt schon ein anderes Programm. In THub wirkt sie trotzdem.',
  windowOnly: 'Diese Taste lässt sich nur im Fenster von THub benutzen.',
};

/**
 * Die Zeilen unter „Sprach-Knopf in Claude-Tabs“ (Ticket 83): „Taste für die Aufnahme“ wählen und entfernen, und „Auch in
 * anderen Programmen“. Ohne Sprach-Knopf sind beide blass.
 */
export function VoiceKeySettings({ settings, update, loadStatus }: VoiceKeySettingsProps) {
  const { voiceButton, voiceKey, voiceKeyGlobal } = settings;
  const [choosing, setChoosing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [status, setStatus] = useState<VoiceKeyStatus>('none');
  const buttonRef = useRef<HTMLButtonElement>(null);

  // Der Zuhörer steht immer, damit er vor dem des Dialogs an die Reihe kommt: React führt die Effekte des Inhalts zuerst
  // aus. Beim Wählen löst so keine Taste etwas anderes aus, auch nicht Escape.
  const onKey = useRef<((e: KeyboardEvent) => void) | null>(null);
  onKey.current = choosing
    ? (e) => {
        e.preventDefault();
        e.stopImmediatePropagation();
        const { code, key, ctrlKey, altKey, shiftKey, metaKey } = e;
        const altGraph = e.getModifierState('AltGraph');
        const choice = chooseVoiceKey({ code, key, ctrlKey, altKey, shiftKey, metaKey, altGraph });
        if (!choice) return;
        if ('problem' in choice) {
          setProblem(choice.problem);
          return;
        }
        stop();
        if ('key' in choice) update({ voiceKey: choice.key });
      }
    : null;
  useEffect(() => {
    const listener = (e: KeyboardEvent): void => onKey.current?.(e);
    window.addEventListener('keydown', listener, true);
    return () => window.removeEventListener('keydown', listener, true);
  }, []);

  useEffect(() => {
    let current = true;
    void loadStatus().then((next) => current && setStatus(next));
    return () => {
      current = false;
    };
  }, [loadStatus, voiceKey, voiceKeyGlobal, voiceButton]);

  const stop = (): void => {
    setChoosing(false);
    setProblem(null);
  };
  const remove = (): void => {
    update({ voiceKey: '' });
    // Das `×` verschwindet gleich; der Fokus bleibt im Dialog.
    buttonRef.current?.focus();
  };
  const limit = voiceKeyGlobal ? STATUS[status] : undefined;

  return (
    <>
      <div className={voiceButton ? 'set-row voice-key' : 'set-row voice-key off'}>
        <div>
          <div className="set-label">Taste für die Aufnahme</div>
          <div className="set-desc">
            Startet und beendet sie wie ein Klick auf das Mikrofon. <kbd>Enter</kbd> beendet sie und schickt den Text ab.
          </div>
          {problem && (
            <div className="set-problem" role="alert">
              {problem}
            </div>
          )}
        </div>
        <div className="set-ctl">
          <button
            type="button"
            ref={buttonRef}
            className={choosing ? 'btn sm key-choice choosing' : 'btn sm key-choice'}
            aria-label="Taste für die Aufnahme wählen"
            disabled={!voiceButton}
            onClick={() => (choosing ? stop() : setChoosing(true))}
            onBlur={stop}
          >
            {choosing ? 'Taste drücken …' : voiceKey ? <Combo combo={{ keys: voiceKeyLabels(voiceKey) }} /> : 'Keine'}
          </button>
          {voiceKey && !choosing && (
            <button
              type="button"
              className="btn sm key-remove"
              aria-label="Taste entfernen"
              title="Taste entfernen"
              disabled={!voiceButton}
              onClick={remove}
            >
              <CloseIcon />
            </button>
          )}
        </div>
      </div>
      <div className={voiceButton ? 'set-row voice-key' : 'set-row voice-key off'}>
        <div>
          <div className="set-label">Auch in anderen Programmen</div>
          <div className="set-desc">
            Solange THub läuft, bekommt dann kein anderes Programm diese Taste, und während einer Aufnahme auch{' '}
            <kbd>Enter</kbd> nicht.
          </div>
          {limit && <div className="set-problem">{limit}</div>}
        </div>
        <div className="set-ctl">
          <button
            type="button"
            role="switch"
            className={voiceKeyGlobal ? 'switch on' : 'switch'}
            aria-checked={voiceKeyGlobal}
            aria-label="Auch in anderen Programmen"
            disabled={!voiceButton}
            onClick={() => update({ voiceKeyGlobal: !voiceKeyGlobal })}
          />
        </div>
      </div>
    </>
  );
}
