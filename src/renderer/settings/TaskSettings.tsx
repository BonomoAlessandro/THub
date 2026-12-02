import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { isTimeOfDay } from '../../shared/taskDates';
import type { Settings } from '../../shared/types';

/** Die eingegebene Uhrzeit, wenn sie gilt: gültig (`HH:MM`) und anders als die eingestellte; sonst `null`. */
export function acceptedReminderTime(draft: string, current: string): string | null {
  return isTimeOfDay(draft) && draft !== current ? draft : null;
}

interface TaskSettingsProps {
  /** „Erinnern ohne Uhrzeit um“, `HH:MM`. */
  reminderTime: string;
  /** „Mit Windows starten“. */
  openAtLogin: boolean;
  /** Schickt eine Änderung an den Kern; der Abschnitt zeigt, was der Kern meldet. */
  onChange(patch: Partial<Settings>): void;
}

/**
 * Abschnitt „Aufgaben“ im Einstellungsdialog (Ticket 48): die Uhrzeit für Termine und Fristen ohne Uhrzeit und der
 * Schalter „Mit Windows starten“. Die Uhrzeit gilt beim Verlassen des Felds oder mit Enter, nicht schon beim Tippen, damit
 * eine halb eingegebene Zeit („07:00“ auf dem Weg zu „07:30“) keine Erinnerung auslöst; eine ungültige gilt nie.
 */
export function TaskSettings({ reminderTime, openAtLogin, onChange }: TaskSettingsProps) {
  return (
    <section className="set-section">
      <h4>Aufgaben</h4>
      <div className="set-row">
        <div>
          <div className="set-label">Erinnern ohne Uhrzeit um</div>
          <div className="set-desc">Für Termine und Fristen ohne Uhrzeit und für „Morgen früh“.</div>
        </div>
        <div className="set-ctl">
          <ReminderTimeField value={reminderTime} onCommit={(time) => onChange({ reminderTime: time })} />
        </div>
      </div>
      <div className="set-row">
        <div>
          <div className="set-label">Mit Windows starten</div>
          <div className="set-desc">
            THub startet nach der Anmeldung, damit Erinnerungen auch nach einem Neustart des Rechners kommen. Erinnert wird
            nur, solange THub läuft.
          </div>
        </div>
        <div className="set-ctl">
          <button
            type="button"
            role="switch"
            className={openAtLogin ? 'switch on' : 'switch'}
            aria-checked={openAtLogin}
            aria-label="Mit Windows starten"
            onClick={() => onChange({ openAtLogin: !openAtLogin })}
          />
        </div>
      </div>
    </section>
  );
}

interface ReminderTimeFieldProps {
  value: string;
  /** Die neue Uhrzeit; kommt nur, wenn sie gültig ist und sich ändert. */
  onCommit(value: string): void;
}

/**
 * Feld für Stunden und Minuten mit eigenem Entwurf: Was der Kern meldet, erscheint, solange man nicht darin tippt. „Fertig“
 * und ein Klick neben den Dialog übernehmen die Eingabe, Escape nimmt sie zurück.
 */
function ReminderTimeField({ value, onCommit }: ReminderTimeFieldProps) {
  const [draft, setDraft] = useState(value);
  const ref = useRef<HTMLInputElement>(null);
  /** Escape im Feld: Der Dialog schliesst, und das Feld verliert dabei den Fokus, ohne dass die Eingabe gilt. */
  const discard = useRef(false);
  useEffect(() => {
    if (document.activeElement !== ref.current) setDraft(value);
  }, [value]);
  // Escape schliesst den Dialog, bevor das Feld die Taste sieht (der Dialog hört in der Capture-Phase am Fenster), und
  // beim Schliessen verliert das Feld den Fokus. Dieser Zuhörer kommt vor dem des Dialogs, weil React die Effekte des
  // Inhalts vor denen des Dialogs ausführt.
  useEffect(() => {
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape' && document.activeElement === ref.current) discard.current = true;
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  const commit = () => {
    const next = discard.current ? null : acceptedReminderTime(draft, value);
    discard.current = false;
    if (next !== null) onCommit(next);
    else setDraft(value);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    commit();
  };

  return (
    <input
      ref={ref}
      type="time"
      className="set-time"
      aria-label="Erinnern ohne Uhrzeit um"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={onKeyDown}
    />
  );
}
