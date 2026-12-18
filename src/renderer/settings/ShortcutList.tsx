import { Fragment } from 'react';
import { shortcutOverview, type KeyCombo } from '../shortcuts';

/**
 * Bereich „Tastenkürzel“ in den Einstellungen (Ticket 56, vorher ein eigener Dialog): die Übersicht, gruppiert nach Tabs,
 * Bearbeiten, Darstellung und Fenster, darunter der Satz zu den übrigen Tasten. Erzeugt aus derselben Tabelle, nach der
 * die Tasten verarbeitet werden (`shortcuts.ts`), damit sie nie veraltet.
 */
export function ShortcutsSection({ remote = false, voiceKey }: { remote?: boolean; voiceKey?: string }) {
  return (
    <>
      <ShortcutList remote={remote} voiceKey={voiceKey} />
      <p className="hint keys-hint">
        Alle anderen Tasten gehen ans Terminal, auch <kbd>Ctrl</kbd>+<kbd>K</kbd> und <kbd>Ctrl</kbd>+<kbd>C</kbd> ohne
        Markierung.
      </p>
    </>
  );
}

/**
 * Die Abschnitte der Übersicht mit ihren Kürzeln, je eine Zeile wie in den übrigen Bereichen der Einstellungen. Mit
 * `remote` (Fernsteuerung freigeschaltet, Ticket 65) auch „Rechner wechseln“ unter „Fenster“, mit `voiceKey` die gewählte
 * Taste für die Sprachaufnahme (Ticket 83).
 */
export function ShortcutList({ remote = false, voiceKey }: { remote?: boolean; voiceKey?: string }) {
  return (
    <div className="keys-list">
      {shortcutOverview({ remote, voiceKey }).map(({ group, shortcuts }) => (
        <section key={group} className="set-section">
          <h4>{group}</h4>
          {shortcuts.map(({ shortcut, combos }) => (
            <div key={shortcut.id} className="set-row">
              <div className="set-label">{shortcut.label}</div>
              <div className="set-ctl">
                {combos.length === 0 && <span className="keys-or">nicht gewählt</span>}
                {combos.map((combo, i) => (
                  <Fragment key={i}>
                    {i > 0 && <span className="keys-or">oder</span>}
                    <Combo combo={combo} />
                  </Fragment>
                ))}
              </div>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

/**
 * Eine Tastenkombination: Tasten mit „+“ dazwischen, z.B. Ctrl+Shift+T, Ctrl+1 … 9, Ctrl + Mausrad oder
 * Ctrl+C (nur mit Markierung).
 */
export function Combo({ combo }: { combo: KeyCombo }) {
  return (
    <span className="combo">
      {combo.keys.map((key, i) => (
        <Fragment key={i}>
          {i > 0 && '+'}
          <kbd>{key}</kbd>
        </Fragment>
      ))}
      {combo.through && (
        <>
          {' … '}
          <kbd>{combo.through}</kbd>
        </>
      )}
      {combo.gesture && ` + ${combo.gesture}`}
      {combo.note && ` (${combo.note})`}
    </span>
  );
}
