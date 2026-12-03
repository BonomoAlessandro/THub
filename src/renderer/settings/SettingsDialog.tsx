import { useEffect, useRef, useState } from 'react';
import {
  FONT_SIZE,
  type AccountLogin,
  type Settings,
  type ShellOption,
  type TabSnapshot,
  type Theme,
  type ToastSnapshot,
} from '../../shared/types';
import { copyVersion, pickDefaultFolder } from '../commands';
import { Dialog } from '../popup/Dialog';
import { versionLabel } from '../version';
import { AccountSettings } from './AccountSettings';
import { TaskSettings } from './TaskSettings';

const api = window.thub;

/** Die Wahl des Designs, in der Reihenfolge des Prototyps. */
const THEMES: { value: Theme; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Hell' },
  { value: 'dark', label: 'Dunkel' },
];

interface SettingsDialogProps {
  settings: Settings;
  /** Benutzerordner; gilt, solange kein Standardordner eingestellt ist. */
  homeDir: string;
  /** Die erkannten Shells zur Wahl der Standard-Shell. */
  shells: ShellOption[];
  /** Die Standard-Shell, wie sie der Kern aus der Einstellung ableitet. */
  defaultShellId: string;
  /** Der Anmeldestand der Claude-Konten (Ticket 53). */
  accountLogins: Record<string, AccountLogin>;
  /** Die offenen Tabs: Welche nutzen ein Konto, das entfernt werden soll? */
  tabs: TabSnapshot[];
  /** Die Hinweise des Kerns; einer zu den Konten steht zusätzlich im Abschnitt „Claude-Konten“. */
  toasts: ToastSnapshot[];
  onClose(): void;
  /** „Alle Tastenkürzel …“ öffnet die Übersicht der Tastenkürzel. */
  onShowShortcuts(): void;
}

/**
 * Einstellungen, geöffnet über das Zahnrad: Standardordner, Standard-Shell, Design, Schriftgrösse, Verbrauchsbalken
 * (Ticket 38), Hinweise im Fenster, offene Punkte aus Claudes Antworten, der Abschnitt „Aufgaben“ (Ticket 48) und der
 * Abschnitt „Claude-Konten“ (Ticket 53), dessen Anmeldestand der Kern beim Öffnen neu holt; weitere Felder kommen mit
 * späteren Tickets dazu, je als eigene Zeile in ihrem Abschnitt.
 * Jede Änderung geht sofort an den Kern und wirkt ohne „Fertig“; der Dialog zeigt, was der Kern meldet.
 */
export function SettingsDialog({
  settings,
  homeDir,
  shells,
  defaultShellId,
  accountLogins,
  tabs,
  toasts,
  onClose,
  onShowShortcuts,
}: SettingsDialogProps) {
  const changeRef = useRef<HTMLButtonElement>(null);
  const folder = settings.defaultCwd;
  const { theme, fontSize, notifications, openPoints, usageBar } = settings;

  const update = (patch: Partial<Settings>) => api.send({ type: 'updateSettings', patch });

  // Beim Öffnen den Anmeldestand der Claude-Konten neu holen (Ticket 53).
  useEffect(() => api.send({ type: 'accountsRefresh' }), []);
  const accountNotice = toasts.findLast((t) => t.kind === 'accountNotice') ?? null;

  // Versionszeile (Ticket 30): beim Öffnen abgefragt; ein Klick kopiert sie und meldet das kurz.
  const [version, setVersion] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    let live = true;
    void api.loadAppInfo().then((info) => live && setVersion(versionLabel(info)));
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1500);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const resetFolder = () => {
    update({ defaultCwd: '' });
    // „Zurücksetzen“ verschwindet gleich; der Fokus bleibt im Dialog.
    changeRef.current?.focus();
  };

  return (
    <Dialog
      title="Einstellungen"
      wide
      onClose={onClose}
      actions={
        <>
          <button type="button" className="link-btn" onClick={onShowShortcuts}>
            Alle Tastenkürzel …
          </button>
          <button type="button" className="btn primary" data-autofocus onClick={onClose}>
            Fertig
          </button>
        </>
      }
    >
      <section className="set-section">
        <h4>Allgemein</h4>
        <div className="set-row">
          <div>
            <div className="set-label">Standardordner</div>
            <div className="set-desc">Hier starten neue Terminals.</div>
          </div>
          <div className="set-ctl">
            <span className={folder ? 'path-box' : 'path-box placeholder'} title={folder || homeDir}>
              {folder || 'Benutzerordner'}
            </span>
            <button type="button" ref={changeRef} className="btn sm" onClick={() => void pickDefaultFolder()}>
              Ändern …
            </button>
            {folder && (
              <button type="button" className="btn sm" onClick={resetFolder}>
                Zurücksetzen
              </button>
            )}
          </div>
        </div>
        <div className="set-row">
          <div>
            <div className="set-label">Standard-Shell</div>
            <div className="set-desc">
              Für <kbd>+</kbd> und <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>T</kbd>.
            </div>
          </div>
          <div className="set-ctl">
            <select
              className="select"
              aria-label="Standard-Shell"
              value={defaultShellId}
              onChange={(e) => update({ defaultShellId: e.target.value })}
            >
              {shells.map((shell) => (
                <option key={shell.id} value={shell.id}>
                  {shell.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      <section className="set-section">
        <h4>Darstellung</h4>
        <div className="set-row">
          <div>
            <div className="set-label">Design</div>
            <div className="set-desc">„System“ folgt der Einstellung von Windows.</div>
          </div>
          <div className="set-ctl">
            <div className="seg" role="group" aria-label="Design">
              {THEMES.map(({ value, label }) => (
                <button
                  key={value}
                  type="button"
                  className={theme === value ? 'on' : undefined}
                  aria-pressed={theme === value}
                  onClick={() => update({ theme: value })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="set-row">
          <div>
            <div className="set-label">Schriftgrösse im Terminal</div>
            <div className="set-desc">
              Auch mit <kbd>Ctrl</kbd> + Mausrad.
            </div>
          </div>
          <div className="set-ctl">
            <div className="stepper" role="group" aria-label="Schriftgrösse im Terminal">
              <button
                type="button"
                aria-label="Kleiner"
                disabled={fontSize <= FONT_SIZE.min}
                onClick={() => api.send({ type: 'stepFontSize', step: -1 })}
              >
                −
              </button>
              <span aria-live="polite">{fontSize}</span>
              <button
                type="button"
                aria-label="Grösser"
                disabled={fontSize >= FONT_SIZE.max}
                onClick={() => api.send({ type: 'stepFontSize', step: 1 })}
              >
                +
              </button>
            </div>
          </div>
        </div>
        <div className="set-row">
          <div>
            <div className="set-label">Verbrauchsbalken anzeigen</div>
            <div className="set-desc">
              Zeigt in Claude-Tabs unten Modell, Verbrauch und Limits. Claudes eigene Statuszeile entfällt dafür; das gilt
              ab dem nächsten Start von Claude.
            </div>
          </div>
          <div className="set-ctl">
            <button
              type="button"
              role="switch"
              className={usageBar ? 'switch on' : 'switch'}
              aria-checked={usageBar}
              aria-label="Verbrauchsbalken anzeigen"
              onClick={() => update({ usageBar: !usageBar })}
            />
          </div>
        </div>
      </section>

      <section className="set-section">
        <h4>Hinweise</h4>
        <div className="set-row">
          <div>
            <div className="set-label">Hinweise im Fenster</div>
            <div className="set-desc">Meldet, wenn Claude in einem anderen Tab wartet oder fertig ist.</div>
          </div>
          <div className="set-ctl">
            <button
              type="button"
              role="switch"
              className={notifications ? 'switch on' : 'switch'}
              aria-checked={notifications}
              aria-label="Hinweise im Fenster"
              onClick={() => update({ notifications: !notifications })}
            />
          </div>
        </div>
        <div className="set-row">
          <div>
            <div className="set-label">Offene Punkte aus Claudes Antworten anzeigen</div>
            <div className="set-desc">
              Fragen und offene Punkte am Ende einer Antwort bleiben stehen, bis du sie schliesst.
            </div>
          </div>
          <div className="set-ctl">
            <button
              type="button"
              role="switch"
              className={openPoints ? 'switch on' : 'switch'}
              aria-checked={openPoints}
              aria-label="Offene Punkte aus Claudes Antworten anzeigen"
              onClick={() => update({ openPoints: !openPoints })}
            />
          </div>
        </div>
      </section>

      <TaskSettings reminderTime={settings.reminderTime} openAtLogin={settings.openAtLogin} onChange={update} />
      <AccountSettings
        accounts={settings.claudeAccounts}
        logins={accountLogins}
        tabs={tabs}
        notice={accountNotice?.kind === 'accountNotice' ? accountNotice : null}
        send={(command) => api.send(command)}
        pickFolder={() => api.pickDirectory('accountRule')}
        onLoginOpened={onClose}
      />
      {version && (
        <div className="set-version">
          <button
            type="button"
            title="Version kopieren"
            aria-label={`Version kopieren: ${version}`}
            onClick={() => void copyVersion().then(() => setCopied(true))}
          >
            {copied ? 'In die Zwischenablage kopiert' : version}
          </button>
        </div>
      )}
    </Dialog>
  );
}
