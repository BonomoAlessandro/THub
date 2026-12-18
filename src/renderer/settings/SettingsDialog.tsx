import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import {
  FONT_SIZE,
  type AccountLogin,
  type Settings,
  type ShellOption,
  type TabLayout,
  type TabSnapshot,
  type Theme,
  type ToastSnapshot,
} from '../../shared/types';
import type { RemoteView } from '../../shared/remote';
import { copyVersion, pickDefaultFolder } from '../commands';
import { Dialog } from '../popup/Dialog';
import { versionLabel } from '../version';
import { AccountSettings } from './AccountSettings';
import { RemoteSettings } from './RemoteSettings';
import { FIRST_SETTINGS_SECTION, sectionAfterKey, settingsSections, type SettingsSectionId } from './settingsSections';
import { ShortcutsSection } from './ShortcutList';
import { VoiceKeySettings } from './VoiceKeySettings';
import { TaskSettings } from './TaskSettings';

const api = window.thub;

/** Die Wahl des Designs, in der Reihenfolge des Prototyps. */
const THEMES: { value: Theme; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Hell' },
  { value: 'dark', label: 'Dunkel' },
];

/** Wie das Fenster die Tabs zeigt (Ticket 80); Standard und zuerst die Tab-Leiste. */
const TAB_LAYOUTS: { value: TabLayout; label: string }[] = [
  { value: 'tabbar', label: 'Tab-Leiste oben' },
  { value: 'sidebar', label: 'Seitenleiste links' },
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
  /** Die Hinweise des Kerns; einer zu den Konten steht zusätzlich im Bereich „Claude-Konten“. */
  toasts: ToastSnapshot[];
  /**
   * Der Bereich beim Öffnen (Ticket 56): „Claude-Konten“ für „Konten verwalten …“ im Fuss der Seitenleiste, „Tastenkürzel“ für den
   * Befehl „Tastenkürzel anzeigen“; ohne Angabe „Allgemein“. Gilt nur beim Öffnen.
   */
  initialSection?: SettingsSectionId;
  /**
   * Adresse und Zustand der Fernsteuerung (Ticket 62); ohne Angabe oder `null` gibt es sie nicht, und der Bereich
   * „Fernsteuerung“ fehlt in der Seitenleiste.
   */
  remote?: RemoteView | null;
  /** „Exportieren …“ unter „Daten“ (Ticket 82). */
  onExport?(): void;
  /** „Importieren …“ unter „Daten“ (Ticket 82). */
  onImport?(): void;
  onClose(): void;
}

/**
 * Einstellungen, geöffnet über das Zahnrad (Ticket 56): links die Bereiche, rechts die Einstellungen des gewählten.
 * Alle Bereiche bleiben eingehängt und nur der gewählte ist sichtbar, damit beim Wechsel nichts verloren geht, etwa eine
 * halb eingegebene Uhrzeit, die erst beim Verlassen des Felds gilt. Den Anmeldestand der Claude-Konten holt der Kern beim
 * Öffnen neu (Ticket 53). Jede Änderung geht sofort an den Kern und wirkt ohne „Fertig“; der Dialog zeigt, was der Kern
 * meldet.
 */
export function SettingsDialog({
  settings,
  homeDir,
  shells,
  defaultShellId,
  accountLogins,
  tabs,
  toasts,
  initialSection = FIRST_SETTINGS_SECTION,
  remote = null,
  onExport,
  onImport,
  onClose,
}: SettingsDialogProps) {
  const sections = settingsSections(remote !== null);
  const [chosen, setSection] = useState<SettingsSectionId>(initialSection);
  // Ohne Fernsteuerung gibt es ihren Bereich nicht; dann gilt der erste.
  const section = sections.some((s) => s.id === chosen) ? chosen : FIRST_SETTINGS_SECTION;
  const ids = useId();
  const tabId = (id: SettingsSectionId) => `${ids}-tab-${id}`;
  const panelId = (id: SettingsSectionId) => `${ids}-panel-${id}`;

  const update = (patch: Partial<Settings>) => api.send({ type: 'updateSettings', patch });

  // Beim Öffnen den Anmeldestand der Claude-Konten neu holen (Ticket 53).
  useEffect(() => api.send({ type: 'accountsRefresh' }), []);
  const accountNotice = toasts.findLast((t) => t.kind === 'accountNotice') ?? null;

  // Pfeiltasten, Pos1 und Ende wechseln den Bereich sofort; der Fokus geht mit. Mit Ctrl, Shift, Alt oder Win nicht.
  const onTabKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const next = sectionAfterKey(section, e, sections);
    if (next === null) return;
    e.preventDefault();
    setSection(next);
    document.getElementById(tabId(next))?.focus();
  };

  const content: Partial<Record<SettingsSectionId, ReactNode>> = {
    general: (
      <GeneralSection
        settings={settings}
        homeDir={homeDir}
        shells={shells}
        defaultShellId={defaultShellId}
        update={update}
        onExport={onExport}
        onImport={onImport}
      />
    ),
    appearance: <AppearanceSection settings={settings} update={update} />,
    notices: <NoticesSection settings={settings} update={update} />,
    tasks: <TaskSettings reminderTime={settings.reminderTime} onChange={update} />,
    accounts: (
      <AccountSettings
        accounts={settings.claudeAccounts}
        logins={accountLogins}
        tabs={tabs}
        notice={accountNotice?.kind === 'accountNotice' ? accountNotice : null}
        send={(command) => api.send(command)}
        pickFolder={() => api.pickDirectory('accountRule')}
        onLoginOpened={onClose}
      />
    ),
    remote: remote && (
      <RemoteSettings
        view={remote}
        send={(command) => api.sendRemote(command)}
        copy={(text) => api.writeClipboard(text)}
        onForgotten={() => document.getElementById(tabId('remote'))?.focus()}
        openAtLogin={settings.openAtLogin}
        setOpenAtLogin={(on) => update({ openAtLogin: on })}
      />
    ),
    // Mit Fernsteuerung auch ihre Kürzel (Ticket 65).
    shortcuts: <ShortcutsSection remote={remote !== null} voiceKey={settings.voiceKey} />,
  };

  return (
    <Dialog
      title="Einstellungen"
      className="settings"
      onClose={onClose}
      actions={
        <button type="button" className="btn primary" onClick={onClose}>
          Fertig
        </button>
      }
    >
      {/* Der Fokus beim Öffnen liegt auf dem gezeigten Bereich, damit die Pfeiltasten sofort wirken. */}
      <div
        className="set-tabs"
        role="tablist"
        aria-orientation="vertical"
        aria-label="Bereiche der Einstellungen"
        onKeyDown={onTabKeyDown}
      >
        {sections.map(({ id, name }) => {
          const selected = id === section;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              id={tabId(id)}
              className="set-tab"
              aria-selected={selected}
              aria-controls={panelId(id)}
              tabIndex={selected ? 0 : -1}
              data-autofocus={selected ? '' : undefined}
              onClick={() => setSection(id)}
            >
              {name}
            </button>
          );
        })}
      </div>
      <div className="set-pages">
        {sections.map(({ id, name }) => (
          <section
            key={id}
            id={panelId(id)}
            className={`set-section set-page set-page-${id}`}
            role="tabpanel"
            aria-labelledby={tabId(id)}
            hidden={id !== section}
            // Ohne Bedienelemente erreicht sonst nur die Maus das Scrollen einer langen Übersicht.
            tabIndex={id === 'shortcuts' ? 0 : undefined}
          >
            <h4 className="set-page-title">{name}</h4>
            {content[id]}
          </section>
        ))}
      </div>
      {/* Steht unten in der Seitenleiste, kommt im Markup aber nach den Bereichen: Tab vom gewählten Reiter geht so in
          die Einstellungen, nicht zuerst auf die Version. */}
      <VersionLine />
    </Dialog>
  );
}

interface SectionProps {
  settings: Settings;
  update(patch: Partial<Settings>): void;
}

/**
 * Bereich „Allgemein“: Standardordner, Standard-Shell, „Mit Windows starten“ (bis Ticket 56 unter „Aufgaben“) und der
 * Sprach-Knopf (Ticket 81) mit seiner Taste (Ticket 83), darunter „Daten“ mit Export und Import (Ticket 82).
 */
function GeneralSection({
  settings,
  homeDir,
  shells,
  defaultShellId,
  update,
  onExport,
  onImport,
}: SectionProps & {
  homeDir: string;
  shells: ShellOption[];
  defaultShellId: string;
  onExport?(): void;
  onImport?(): void;
}) {
  const changeRef = useRef<HTMLButtonElement>(null);
  const folder = settings.defaultCwd;
  const { openAtLogin, voiceButton } = settings;

  const resetFolder = () => {
    update({ defaultCwd: '' });
    // „Zurücksetzen“ verschwindet gleich; der Fokus bleibt im Dialog.
    changeRef.current?.focus();
  };

  return (
    <>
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
            onClick={() => update({ openAtLogin: !openAtLogin })}
          />
        </div>
      </div>
      <div className="set-row">
        <div>
          <div className="set-label">Sprach-Knopf in Claude-Tabs</div>
          <div className="set-desc">
            Ein Mikrofon neben Claudes Eingabe startet sein Diktat. Dafür muss es in Claude mit <kbd>/voice hold</kbd>{' '}
            eingeschaltet sein.
          </div>
        </div>
        <div className="set-ctl">
          <button
            type="button"
            role="switch"
            className={voiceButton ? 'switch on' : 'switch'}
            aria-checked={voiceButton}
            aria-label="Sprach-Knopf in Claude-Tabs"
            onClick={() => update({ voiceButton: !voiceButton })}
          />
        </div>
      </div>
      <VoiceKeySettings settings={settings} update={update} loadStatus={api.voiceKeyStatus} />
      <h4>Daten</h4>
      <div className="set-row data-transfer">
        <div>
          <div className="set-label">Export und Import</div>
          <div className="set-desc">Einstellungen, Tabs mit Gruppen und Aufgaben in einer Datei, etwa für einen neuen Rechner.</div>
        </div>
        <div className="set-ctl">
          <button type="button" className="btn sm" onClick={() => onExport?.()}>
            Exportieren …
          </button>
          <button type="button" className="btn sm" onClick={() => onImport?.()}>
            Importieren …
          </button>
        </div>
      </div>
    </>
  );
}

/** Bereich „Darstellung“: Design, Tabs oben oder links (Ticket 80) und Schriftgrösse im Terminal. */
function AppearanceSection({ settings, update }: SectionProps) {
  const { theme, tabLayout, fontSize } = settings;
  return (
    <>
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
      {/* Ticket 80: Der Wechsel wirkt sofort; Terminals, Tabs und Gruppen bleiben, wie sie sind. */}
      <div className="set-row tab-layout">
        <div>
          <div className="set-label">Tabs</div>
          <div className="set-desc">Mit der Tab-Leiste stehen die Angaben zu Claude unten im Balken.</div>
        </div>
        <div className="set-ctl">
          <div className="seg" role="group" aria-label="Tabs">
            {TAB_LAYOUTS.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                className={tabLayout === value ? 'on' : undefined}
                aria-pressed={tabLayout === value}
                onClick={() => update({ tabLayout: value })}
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
    </>
  );
}

/** Bereich „Hinweise“: Hinweise im Fenster und offene Punkte aus Claudes Antworten. */
function NoticesSection({ settings, update }: SectionProps) {
  const { notifications, openPoints } = settings;
  return (
    <>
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
    </>
  );
}

/** Die Version unten in der Seitenleiste (Ticket 30): beim Öffnen abgefragt; ein Klick kopiert sie und meldet das kurz. */
function VersionLine() {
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

  if (!version) return null;
  return (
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
  );
}
