// Vertrag zwischen Renderer und Workspace-Kern (über IPC).
// Der Kern im Hauptprozess ist die einzige Quelle der Wahrheit: Der Renderer bekommt einen
// Schnappschuss und danach Änderungsereignisse und schickt nur Befehle.

import type { ClaudeAccountSettings } from './accounts';
import type { ExportResult, ImportApply, ImportOutcome, ImportPick, TransferArea } from './dataTransfer';
import type { FolderSuggestions } from './folderInput';
import type { LaterChoice, ReminderKind } from './reminders';
import type { RelaySetupCommand, RelaySetupView } from './relaySetup';
import type { RemoteCommand, RemoteView } from './remote';
import type { RemoteComputersView } from './remoteComputers';
import type { SidebarTransfer } from './sidebar';
import type { ListColor, Task, TaskList } from './tasks';
import type { ScreenItem, TerminalImage } from './terminalImage';

export type Theme = 'system' | 'light' | 'dark';

/** Das Design, das gerade gilt: hell oder dunkel; „System“ ist dabei schon aufgelöst. */
export type ResolvedTheme = 'light' | 'dark';

/**
 * Wie das Fenster seine Tabs zeigt (Ticket 80): `tabbar` oben in der Titelleiste mit dem Verbrauchsbalken unten, wie
 * bis Version 0.10.0; `sidebar` links in der Seitenleiste mit ihrem Fuss, wie seit Ticket 77.
 */
export type TabLayout = 'tabbar' | 'sidebar';

/** Terminal-Schriftgrösse in px: kleinste, grösste und Standardgrösse (`Ctrl+0` setzt darauf zurück). */
export const FONT_SIZE = { min: 8, max: 32, default: 14 } as const;

/**
 * Stufe beim Wachhalten (Ticket 28): `system` hält nur den Rechner wach (der Bildschirm schaltet sich aus und sperrt wie
 * gewohnt), `display` zusätzlich den Bildschirm.
 */
export type KeepAwakeMode = 'system' | 'display';

/**
 * Warum das Wachhalten scheiterte (Ticket 31): Windows lehnte die Anforderung ab, die Verbindung zu Windows (koffi)
 * liess sich nicht herstellen, das System wird nicht unterstützt, oder etwas Unerwartetes.
 */
export type KeepAwakeFailureReason = 'windows' | 'load' | 'unsupported' | 'other';

/** Ein gescheitertes Wachhalten, wie es der Fehler-Hinweis zeigt (Ticket 31). */
export interface KeepAwakeFailure {
  /**
   * `on`: Einschalten oder Wechsel der Stufe scheiterte; THub hat das Wachhalten danach ausgeschaltet.
   * `off`: Aufheben scheiterte; Windows hält womöglich weiter wach, bis THub endet.
   */
  action: 'on' | 'off';
  reason: KeepAwakeFailureReason;
  /** Fehlercode von Windows, nur bei `windows`. */
  code?: number;
  /**
   * Ticket 70: Es scheiterte das Wachhalten durch die Freigabe, nicht das von Hand. Freigabe und Einstellungen bleiben,
   * der nächste Versuch folgt beim nächsten Wechsel des Grunds.
   */
  sharing?: true;
}

/**
 * Wachhalten aus zwei Gründen (Ticket 70): von Hand (Schalter in der Titelleiste) und durch die Freigabe der
 * Fernsteuerung. Der Schalter zeigt nur die eigene Wahl; das hier nennt sein Tooltip zusätzlich, und daraus entsteht, was
 * ein Gast davon sieht.
 */
export interface KeepAwakeState {
  /** Die wirksame Stufe: die höhere aus beiden Gründen; `off`, solange ein Gast das Wachhalten ausgesetzt hat. */
  level: 'off' | KeepAwakeMode;
  /**
   * Was die Freigabe beiträgt, ohne Aussetzen: `awake` hält den Rechner wach (Freigabe und ihre Einstellung an, am
   * Netzteil oder ohne Akku); `battery` nicht, weil er auf Akku läuft; `failed` nicht, weil es scheiterte (bis zum nächsten
   * Wechsel des Grunds); `off`: Freigabe oder ihre Einstellung ist aus.
   */
  sharing: 'awake' | 'battery' | 'failed' | 'off';
  /** Ein Gast hat das Wachhalten ausgesetzt: sein Name; sonst `null`. */
  pausedBy: string | null;
}

/**
 * Rückfrage beim Schliessen des Fensters, solange die Freigabe an ist (Ticket 70): mit dem Namen des Rechners, der gerade
 * steuert, sonst `null`.
 */
export interface QuitQuestion {
  controller: string | null;
}

/**
 * Art eines API-Fehlers, mit dem Claude eine Antwort beendet hat (Ticket 49), aus `error` und dem Text von `StopFailure`:
 * - `connection`: Verbindung abgebrochen, mitten in der Antwort („Connection lost mid-response“) oder davor;
 * - `overloaded`: die API ist überlastet (529);
 * - `rateLimit`: ein Limit ist erreicht (429, Limit des Abos);
 * - `auth`: die Anmeldung ist abgelaufen oder der API-Schlüssel ungültig (401);
 * - `other`: alles andere, etwa ein Fehler der API (500); der Hinweis zeigt dann Claudes Text.
 */
export type ClaudeErrorKind = 'connection' | 'overloaded' | 'rateLimit' | 'auth' | 'other';

/** Ein API-Fehler, mit dem Claude eine Antwort beendet hat (Ticket 49). */
export interface ClaudeError {
  kind: ClaudeErrorKind;
  /**
   * Claudes Text, wie er im Terminal steht, etwa „API Error: Connection lost mid-response. The response above may be
   * incomplete.“; leer, wenn Claude keinen mitschickt.
   */
  message: string;
}

export interface Settings {
  /** Standardordner für neue Tabs; leer heisst Benutzerordner. */
  defaultCwd: string;
  /** Kennung der Standard-Shell (z.B. "pwsh"); fehlt sie, wählt der Kern selbst. */
  defaultShellId?: string;
  theme: Theme;
  /**
   * Tab-Leiste oben oder Seitenleiste links (Ticket 80), Standard die Tab-Leiste, auch nach einem Update von 0.11.0, wo
   * noch keine Wahl gespeichert ist. Gilt nur für dieses Fenster; den Tabs, Gruppen und ihrem gespeicherten Zustand ist
   * sie gleich.
   */
  tabLayout: TabLayout;
  /** Terminal-Schriftgrösse, 8 bis 32 (`FONT_SIZE`). */
  fontSize: number;
  /**
   * Hinweise im Fenster an/aus (Ticket 14): „wartet“ und „fertig“. Ausgeschaltet gibt es keine; die Status-Symbole am
   * Tab bleiben.
   */
  notifications: boolean;
  /**
   * Offene Punkte aus Claudes Antworten anzeigen (Ticket 22). Ausgeschaltet gibt THub Claude auch die Anweisung nicht
   * mehr mit, offene Punkte am Ende der Antwort aufzuzählen.
   */
  openPoints: boolean;
  /**
   * Rechner wach halten an/aus (Ticket 28). Bleibt über Beenden, Abmelden und Absturz stehen: Nach einem Neustart hält
   * THub den Rechner von selbst wieder wach.
   */
  keepAwake: boolean;
  /** Die gewählte Stufe; gilt erst, wenn `keepAwake` an ist. */
  keepAwakeMode: KeepAwakeMode;
  // Den Schalter „Verbrauchsbalken anzeigen“ (Ticket 38, `usageBar`) gibt es seit Ticket 54 nicht mehr: Der Balken steht
  // in jedem Claude-Tab, und ein gespeichertes `usageBar` wird übergangen.
  /**
   * Aufgaben (Ticket 42): Termine und Fristen ohne Uhrzeit gelten zu dieser Uhrzeit, `HH:MM`, Standard `09:00`. Bestimmt
   * den Ordnungswert der Zeitleiste und die Erinnerungen; einstellbar seit Ticket 48 („Erinnern ohne Uhrzeit um“).
   */
  reminderTime: string;
  /**
   * „Mit Windows starten“ (Ticket 48), Standard aus: THub startet nach der Anmeldung bei Windows, damit Erinnerungen auch
   * nach einem Neustart des Rechners kommen. Die Einstellung gilt; den Eintrag unter `Run` gleicht THub beim Start ab.
   */
  openAtLogin: boolean;
  /**
   * „Sprach-Knopf in Claude-Tabs“ (Ticket 81), Standard an, auch nach einem Update: das Mikrofon links neben Claudes
   * Eingabe, das sein Diktat startet, als hielte man die Leertaste. Ausschalten beendet eine laufende Aufnahme.
   */
  voiceButton: boolean;
  /**
   * „Taste für die Aufnahme“ (Ticket 83), etwa `F9` oder `Ctrl+Alt+M`; leer heisst keine. Wirkt wie ein Klick auf den
   * Sprach-Knopf (Regeln und Schreibweise in voiceKey.ts).
   */
  voiceKey: string;
  /** „Auch in anderen Programmen“ (Ticket 83), Standard an: Die Taste gehört THub, auch wenn es im Hintergrund ist. */
  voiceKeyGlobal: boolean;
  /**
   * Die Claude-Konten (Ticket 53): die weiteren Konten, der Name des heutigen, das Standard-Konto und die Regeln nach
   * Ordner. Ändern lassen sie sich nur über die Befehle der Konten (`accountCreate` usw.); `updateSettings` übergeht sie.
   */
  claudeAccounts: ClaudeAccountSettings;
}

/**
 * Anmeldestand eines Claude-Kontos (Ticket 53), wie `claude auth status --json` ihn meldet. `loggedIn` heisst nur, dass
 * eine Anmeldung gespeichert ist; ob sie noch gilt, merkt Claude erst bei der Nutzung.
 */
export interface AccountLogin {
  /** `unknown`: noch nicht geholt, die Zeitgrenze ist abgelaufen, oder die Ausgabe war unlesbar. */
  state: 'loggedIn' | 'loggedOut' | 'unknown';
  /** Die E-Mail-Adresse, wie Claude sie meldet; nur angemeldet und nur, wenn Claude sie kennt. */
  email?: string;
  /** Die Organisation, wie Claude sie meldet; ebenso. */
  orgName?: string;
  /** Der Stand wird gerade geholt, oder das Konto wird gerade abgemeldet. */
  checking: boolean;
}

/**
 * Ein Hinweis zu den Claude-Konten (Ticket 53): ein abgelehnter Befehl oder ein gescheiterter Schritt (als Fehler
 * markiert) oder die Warnung beim Abmelden. Den Wortlaut setzt die Oberfläche ein.
 * - `nameEmpty`, `nameTaken`: Anlegen (`create`) oder Umbenennen (`rename`) mit leerem bzw. vergebenem Namen;
 * - `inUse`: Entfernen eines Kontos, das offene Tabs nutzen, mit ihren Namen;
 * - `ruleExists`: eine Regel für diesen Ordner gibt es schon;
 * - `folderFailed`: der Ordner eines neuen Kontos liess sich nicht anlegen;
 * - `logoutFailed`: `claude auth logout` endete mit einem Fehler, mit Claudes Text;
 * - `logoutUnconfirmed`: abgemeldet, aber Anthropic hat den Widerruf nicht bestätigt (kein Fehler), mit Claudes Text;
 * - `switchFailed`: der Wechsel des Kontos in einem Tab ist gescheitert, weil Claude nicht endete (Ticket 54).
 */
export type AccountNotice =
  | { kind: 'nameEmpty'; action: 'create' | 'rename' }
  | { kind: 'nameTaken'; action: 'create' | 'rename'; name: string }
  | { kind: 'inUse'; account: string; tabs: string[] }
  | { kind: 'ruleExists'; folder: string }
  | { kind: 'folderFailed'; account: string; message: string }
  | { kind: 'logoutFailed'; account: string; message: string }
  | { kind: 'logoutUnconfirmed'; account: string; message: string }
  /**
   * Ticket 54: Claude im Tab `tab` hat sich beim Wechsel auf das Konto `account` nicht innert der Frist beendet; der Tab
   * bleibt beim Konto `current`.
   */
  | { kind: 'switchFailed'; account: string; current: string; tab: string };

/**
 * Ein Limit des Claude-Kontos (Ticket 38), wie es Claude Code seiner Statuszeile mitgibt (`rate_limits`): verbrauchter
 * Anteil und wann das Limit zurückgesetzt wird.
 */
export interface UsageLimit {
  /** Verbraucht, in Prozent, 0 bis 100. */
  usedPercent: number;
  /** Wann das Limit zurückgesetzt wird, in Millisekunden seit 1970; fehlt, wenn Claude es nicht meldet. */
  resetsAt?: number;
}

/** Ein weiteres Limit des Kontos, nur für den Tooltip, etwa ein Ausgabenlimit hinter einem Gateway. */
export interface UsageExtraLimit extends UsageLimit {
  /** Schlüssel, unter dem Claude es meldet, z.B. `spend_limit`. */
  key: string;
  /** Bisher ausgegeben bzw. das Limit, in US-Dollar; nur bei einem Ausgabenlimit. */
  usedUsd?: number;
  limitUsd?: number;
}

/**
 * Der letzte Stand der Limits eines Claude-Kontos (Ticket 38, seit Ticket 54 je Konto). Sie gelten für das ganze Konto;
 * Claude kennt sie aus der letzten Antwort der API. Der Stand des heutigen Kontos ist gespeichert, damit der Balken auch
 * nach einem Neustart einen Stand zeigt; den weiterer Konten führt der Kern nur im Arbeitsspeicher.
 */
export interface AccountLimits {
  /** Das Limit der Session (5-Stunden-Fenster, `five_hour`). */
  session?: UsageLimit;
  /** Das Wochenlimit (`seven_day`). */
  week?: UsageLimit;
  /** Weitere Limits aus derselben Meldung, für den Tooltip. */
  extra: UsageExtraLimit[];
  /** Wann der Stand gemeldet wurde, in Millisekunden seit 1970. */
  reportedAt: number;
  /** Aus welchem Tab: Kennung und Name zu diesem Zeitpunkt. */
  tabId: string;
  tabName: string;
}

/** Was ein Claude-Tab zuletzt über sich gemeldet hat (Ticket 38); fällt mit der Claude-Zuordnung weg. */
export interface TabUsage {
  /** Kennung des Modells, z.B. `claude-opus-5-5`. */
  modelId?: string;
  /** Anzeigename des Modells, z.B. `Opus 5.5`. */
  modelName?: string;
  /** Effort-Level, wie Claude es nennt, z.B. `high` (Ticket 57); fehlt bei einem Modell ohne Stufen. */
  effort?: string;
  /** Kosten der Session zum Listenpreis der API, in US-Dollar, wie Claude Code sie berechnet. */
  costUsd?: number;
}

/** Die Angaben für den Verbrauchsbalken (Ticket 38). */
export interface UsageSnapshot {
  /** Modell, Effort-Level und Kosten pro Claude-Tab, nach Tab-Kennung; nur Tabs, die schon etwas gemeldet haben. */
  tabs: Record<string, TabUsage>;
  /**
   * Die Limits je Claude-Konto (Ticket 54), nach Kennung des Kontos, mit Herkunft (Tab, Zeitpunkt). Ein Konto ohne Stand
   * (noch keine Meldung, ohne Abo) fehlt.
   */
  limits: Record<string, AccountLimits>;
}

/**
 * Prozess-Zustand eines Tabs:
 * - `pending`: wartet auf „Ansicht bereit“, es läuft noch keine Shell;
 * - `running`: die Shell läuft;
 * - `exited`: die Shell ist beendet (oder liess sich nicht starten).
 */
export type TabProcessState = 'pending' | 'running' | 'exited';

/** Art des Tabs: normales Terminal oder Claude-Tab (mit Claude-Zuordnung, auch unbestätigt). */
export type TabKind = 'terminal' | 'claude';

/**
 * Ein besonderer Tab (Ticket 44): `tasks` ist der Aufgaben-Tab mit der Übersicht der Aufgaben und einem Claude im
 * Aufgaben-Ordner. Es gibt ihn höchstens einmal; er heisst fest „Aufgaben“, kommt in keine Gruppe, lässt sich weder
 * umbenennen noch duplizieren und schliesst ohne Rückfrage, ohne in „Zuletzt geschlossen“ zu kommen.
 */
export type SpecialTab = 'tasks';

/**
 * Angezeigter Status am Tab, nach Vorrang von oben nach unten (der erste zutreffende gilt):
 * - `paused`: Claude-Session nach einem Neustart noch nicht fortgesetzt (Ticket 12);
 * - `waiting`: Claude wartet auf dich;
 * - `working`: Claude arbeitet;
 * - `error`: Claudes Antwort endete mit einem API-Fehler, der Tab wurde seither nicht angeschaut (Ticket 49; roter
 *   Punkt statt des grünen);
 * - `finished`: Claude ist fertig, der Tab wurde seither nicht angeschaut;
 * - `processes`: im Terminal laufen Prozesse;
 * - `idle`: nichts davon; der Symbol-Platz zeigt dann gedämpft die Art des Tabs.
 */
export type TabStatus = 'paused' | 'waiting' | 'working' | 'error' | 'finished' | 'processes' | 'idle';

/** Ein Tab, wie ihn der Renderer anzeigt. */
export interface TabSnapshot {
  id: string;
  name: string;
  /** Kennung der Shell des Tabs. Fehlt sie auf diesem Rechner, läuft er mit der Standard-Shell (`shellName`). */
  shellId: string;
  /** Anzeigename der Shell, mit der der Tab läuft, z.B. "PowerShell 7". */
  shellName: string;
  /** Ordner zur Anzeige: zuletzt aktiver Ordner, sonst Startordner. */
  cwd: string;
  process: TabProcessState;
  kind: TabKind;
  status: TabStatus;
  /**
   * Pausierter Claude-Tab nach einem Neustart: Seine Session wird erst fortgesetzt, wenn er angezeigt wird. Bis dahin
   * gibt es keinen Prozess, und der Renderer legt noch keine Ansicht an.
   */
  paused: boolean;
  /** Die Gruppe, in der der Tab steht (Ticket 36); fehlt bei einem einzelnen Tab. */
  groupId?: string;
  /** Ein besonderer Tab (Ticket 44); fehlt bei jedem gewöhnlichen Tab. */
  special?: SpecialTab;
  /** Der API-Fehler hinter dem Status `error` (Ticket 49), für den Tooltip; fehlt bei jedem anderen Status. */
  error?: ClaudeError;
  /**
   * Das Konto der Claude-Session (Ticket 53), nur bei Claude-Tabs: das heutige (`standard`) oder ein weiteres. Fehlt
   * bei normalen Terminals.
   */
  accountId?: string;
  /**
   * Das von Hand gewählte Konto des Tabs (Ticket 54, Wechsel in der Leiste), nur ein bekanntes; fehlt ohne Wahl. Neue
   * Sessions im Tab starten damit, bis zum nächsten Wechsel.
   */
  chosenAccountId?: string;
  /**
   * Der Tab wechselt gerade auf dieses Konto (Ticket 54): Claude wird beendet und mit dem Konto neu gestartet. Solange
   * bleibt der Verbrauchsbalken stehen und nennt dieses Konto; fehlt sonst.
   */
  switchingTo?: string;
  /**
   * Das Projekt des Tabs und seine Farbe (Ticket 75). Fehlt bei einem Tab ohne Projekt (Benutzerordner, Laufwerkswurzel,
   * Aufgaben-Ordner) und beim Aufgaben-Tab.
   */
  project?: TabProject;
}

/**
 * Das Projekt eines Tabs (Ticket 75): dieselbe Regel wie bei den Aufgaben-Listen (Spezifikation „Aufgaben“,
 * „Listen-Zuordnung“), also das Git-Repository vom Ordner der Claude-Session bzw. vom letzten Ordner des Tabs aus, sonst
 * dieser Ordner selbst. Alle Tabs eines Projekts tragen seine Farbe.
 */
export interface TabProject {
  /** Der Projektordner in Windows-Schreibweise, ohne abschliessenden Trenner. */
  folder: string;
  /** Anzeigename: der letzte Teil des Projektordners, etwa „termhub“. */
  name: string;
  /** Die Farbe: Nummer in der Palette, ab 0 (`PROJECT_COLOR_NAMES` in src/shared/projectColors.ts). */
  color: number;
  /** Die Farbe ist von Hand gewählt; sonst hat THub sie vergeben. */
  manual: boolean;
}

/**
 * Eine Gruppe (Ticket 36): ein einziger Eintrag in der Tab-Leiste, an der Stelle ihres ersten Tabs. Ihre Tabs stehen in
 * `TabSnapshot` zusammen, in ihrer Reihenfolge.
 */
export interface GroupSnapshot {
  id: string;
  name: string;
  /** Die Tabs der Gruppe in ihrer Reihenfolge; mindestens einer. */
  tabIds: string[];
  /**
   * Der gewählte Tab: der zuletzt angezeigte Tab der Gruppe. Ihn zeigt der Gruppen-Tab, und ihn zeigt ein Klick auf den
   * Gruppen-Tab an. Ist er der aktive Tab, ist die Gruppe aktiv.
   */
  selectedTabId: string;
  /**
   * Der Status des gewählten Tabs (Ticket 40; bis dahin der dringendste aller Tabs der Gruppe). Ruht er (`idle`), zeigt
   * der Gruppen-Tab gedämpft das Ordner-Symbol.
   */
  status: TabStatus;
  /** Der Punkt am Pfeil des Gruppen-Tabs (Ticket 40): ob ein anderer Tab der Gruppe auf dich wartet oder fertig ist. */
  dot: GroupDot;
}

/**
 * Punkt am Pfeil des Gruppen-Tabs (Ticket 40), nur für die anderen Tabs der Gruppe, nie für den gewählten:
 * - `waiting`: mindestens einer wartet auf dich (orange); geht vor allen anderen;
 * - `error`: mindestens einer hat einen API-Fehler und ist noch nicht angeschaut (rot, Ticket 49); geht vor `finished`;
 * - `finished`: mindestens einer ist fertig und noch nicht angeschaut (grün);
 * - `none`: keiner davon; andere Zustände (arbeitet, Prozesse laufen, pausiert) ergeben keinen Punkt.
 */
export type GroupDot = 'waiting' | 'error' | 'finished' | 'none';

/**
 * Warum ein Tab vor dem Schliessen nachfragt, nach den eigentlichen Merkmalen, nicht nach dem angezeigten Symbol:
 * Claude wartet auf dich, Claude arbeitet, oder im Terminal laufen Prozesse (auch neben einem grünen „fertig“).
 */
export type BusyReason = 'waiting' | 'working' | 'processes';

/** Ein Tab, in dem beim Schliessen noch etwas läuft, wie ihn die Rückfrage nennt. */
export interface BusyTab {
  id: string;
  name: string;
  reason: BusyReason;
  /** Claude-Tab, der beim Wiederöffnen seine Session fortsetzt. */
  resumes: boolean;
}

/** Ein zuletzt geschlossener Tab, wie ihn „Zuletzt geschlossen“ in der Befehlspalette anbietet (Ticket 17). */
export interface ClosedTabInfo {
  /** Kennung des Tabs; mit ihr öffnet `reopenClosedTab` genau diesen Tab wieder. */
  id: string;
  name: string;
  kind: TabKind;
  /** Anzeigename der Shell, mit der er wieder startet. */
  shellName: string;
  /** Ordner, in dem er wieder startet: bei einem Claude-Tab der Ordner der Session, sonst der zuletzt aktive. */
  cwd: string;
  /** Wann er geschlossen wurde, in Millisekunden seit 1970. */
  closedAt: number;
  /** Name der Gruppe, in die er beim Wiederöffnen zurückkehrt (Ticket 36); fehlt, wenn er einzeln stand. */
  groupName?: string;
}

/**
 * Art eines Hinweises unten rechts im Fenster:
 * - `waiting`: Claude wartet in einem nicht sichtbaren Tab auf dich; bleibt, bis der Tab angezeigt wird oder wieder
 *   arbeitet (Ticket 14);
 * - `finished`: Claude ist in einem nicht sichtbaren Tab fertig geworden; verschwindet nach etwa 6 Sekunden, in denen
 *   das Fenster sichtbar ist (Ticket 33), oder beim Anzeigen des Tabs (Ticket 14);
 * - `openPoints`: Claudes letzte Antwort endet mit offenen Fragen oder Punkten; erscheint auch für den sichtbaren Tab
 *   und bleibt, bis er mit × geschlossen wird, auch über einen Neustart (Ticket 22).
 * - `claudeError`: Claudes Antwort endete in einem nicht sichtbaren Tab mit einem API-Fehler (Ticket 49); als Fehler
 *   markiert, ohne Countdown, statt „fertig“. Bleibt wie „wartet“, bis der Tab angezeigt wird, Claude dort wieder
 *   arbeitet oder × ihn schliesst.
 *
 * - `keepAwakeError`: Das Wachhalten scheiterte (Ticket 31); gehört zu keinem Tab.
 * - `tasksLoadError`: Die Aufgaben-Datei war unlesbar und liegt beiseite (Ticket 42); gehört zu keinem Tab.
 * - `taskDeleted`: Eine Aufgabe wurde in der Übersicht gelöscht (Ticket 46); mit „Rückgängig“, solange er steht
 *   (8 Sekunden mit sichtbarem Fenster). Gehört zu keinem Tab und kommt unabhängig von „Hinweise im Fenster“.
 * - `reminder`, `reminderBatch`: Erinnerung an eine Aufgabe bzw. Sammelhinweis mehrerer Erinnerungen (Ticket 47). Ohne
 *   Tab, ohne Countdown und unabhängig von „Hinweise im Fenster“; sie stehen, bis der Nutzer reagiert.
 * - `accountNotice`: ein Hinweis zu den Claude-Konten (Ticket 53), etwa ein abgelehnter Befehl; ohne Tab, ohne Countdown,
 *   unabhängig von „Hinweise im Fenster“, bis `×` oder ein Klick ihn schliesst.
 *
 * „Wartet“, „fertig“ und der API-Fehler teilen sich einen Platz pro Tab, offene Punkte haben einen eigenen und ersetzen
 * dazu „fertig“.
 */
export type ToastKind =
  | 'waiting'
  | 'finished'
  | 'claudeError'
  | 'openPoints'
  | 'keepAwakeError'
  | 'tasksLoadError'
  | 'taskDeleted'
  | 'reminder'
  | 'reminderBatch'
  | 'accountNotice';

/**
 * Countdown eines Hinweises, der von selbst verschwindet („fertig“, gelöschte Aufgabe). Er läuft nur, solange das Fenster
 * sichtbar ist, auch ohne Fokus (Ticket 33).
 */
export interface ToastCountdown {
  /** Ganze Dauer in ms. */
  totalMs: number;
  /** Was beim Melden noch übrig war, in ms. */
  remainingMs: number;
  /** Er läuft gerade: Fenster sichtbar, und die Maus steht nicht auf dem Hinweis. */
  running: boolean;
}

interface ToastBase {
  /** Eindeutig; ein neuer Hinweis, der einen alten ersetzt, bekommt eine neue Kennung. */
  id: string;
  /** Der Tab, zu dem der Hinweis gehört; ein Klick auf den Hinweis zeigt ihn an. */
  tabId: string;
}

/**
 * Ein Hinweis im Fenster: unten rechts im Stapel, die Erinnerungen an Aufgaben seit Ticket 73 oben rechts unter der
 * Titelleiste. Den Text und den Namen des Tabs setzt die Oberfläche ein; offene Punkte bringen
 * ihre Punkte mit, alle, in der Reihenfolge der Antwort (die Oberfläche zeigt davon höchstens vier).
 */
export type ToastSnapshot =
  | (ToastBase & { kind: 'waiting' })
  | (ToastBase & { kind: 'finished'; countdown: ToastCountdown })
  /**
   * Claudes Antwort endete mit einem API-Fehler (Ticket 49), als Fehler markiert: „API-Fehler · <Tab>“, darunter der
   * Text zur Art. Ohne Countdown; ein Klick zeigt den Tab an.
   */
  | (ToastBase & { kind: 'claudeError'; error: ClaudeError })
  | (ToastBase & { kind: 'openPoints'; points: string[] })
  /**
   * Fehler beim Wachhalten (Ticket 31), als Fehler markiert. Er gehört zu keinem Tab, steht, bis `×` oder ein Klick ihn
   * schliesst, und höchstens einmal da.
   */
  | { id: string; kind: 'keepAwakeError'; tabId?: undefined; failure: KeepAwakeFailure }
  /**
   * Die Aufgaben-Datei liess sich beim Start nicht lesen (Ticket 42), als Fehler markiert: THub hat sie beiseitegelegt und
   * mit leeren Aufgaben begonnen. Gehört zu keinem Tab und steht, bis `×` oder ein Klick ihn schliesst, wie der Fehler
   * beim Wachhalten.
   */
  | {
      id: string;
      kind: 'tasksLoadError';
      tabId?: undefined;
      /** Wo die unlesbare Datei jetzt liegt: `…\aufgaben.json.corrupt-<Zeit>`. */
      backup: string;
    }
  /**
   * Eine Aufgabe wurde in der Übersicht gelöscht (Ticket 46): „Installer testen“ gelöscht mit „Rückgängig“
   * (`taskRestore`). Gehört zu keinem Tab, kommt unabhängig von „Hinweise im Fenster“ und verschwindet mit dem Countdown;
   * danach ist die Aufgabe endgültig weg.
   */
  | {
      id: string;
      kind: 'taskDeleted';
      tabId?: undefined;
      /** Kennung der gelöschten Aufgabe; mit ihr stellt `taskRestore` sie wieder her. */
      taskId: string;
      /** Ihr Titel, für den Text des Hinweises. */
      title: string;
      countdown: ToastCountdown;
    }
  /**
   * Erinnerung an eine offene Aufgabe (Ticket 47): zum Termin („Aufgabe fällig“) oder, orange, zur Frist („Frist
   * erreicht“), mit „Erledigt“, „Später ▾“, „Öffnen“ und `×` (`reminderAction`). Gehört zu keinem Tab, hat keinen Countdown
   * und kommt unabhängig von „Hinweise im Fenster“; sie steht, bis der Nutzer reagiert.
   */
  | {
      id: string;
      kind: 'reminder';
      tabId?: undefined;
      taskId: string;
      /** Titel der Aufgabe. */
      title: string;
      /** Ihre Liste mit Namen und Farbe. */
      list: { name: string; color: ListColor };
      /** Zum Termin oder zur Frist. */
      reminder: ReminderKind;
    }
  /**
   * Sammelhinweis (Ticket 47): ab vier Erinnerungen aus derselben Prüfung („5 Aufgaben fällig“), beim Start ab zwei
   * verpassten („3 verpasste Erinnerungen“). Mit „Übersicht öffnen“ und `×`; beides quittiert alle darin. Kommen weitere
   * dazu, zählt er hoch.
   */
  | {
      id: string;
      kind: 'reminderBatch';
      tabId?: undefined;
      /** Wie viele Erinnerungen darin stehen; eine pro Aufgabe. */
      count: number;
      /** Die Titel ihrer Aufgaben, in der Reihenfolge der Erinnerungen; die Oberfläche zeigt die ersten. */
      titles: string[];
      /** Alle darin waren beim Start schon fällig, weil THub geschlossen war. */
      missed: boolean;
    }
  /**
   * Ein Hinweis zu den Claude-Konten (Ticket 53): ein abgelehnter Befehl oder ein gescheiterter Schritt, als Fehler
   * markiert, oder die Warnung beim Abmelden. Gehört zu keinem Tab; `×` oder ein Klick schliesst ihn.
   */
  | { id: string; kind: 'accountNotice'; tabId?: undefined; notice: AccountNotice };

/**
 * Reaktion auf eine Erinnerung (Ticket 47): „Erledigt“, „Später“ (mit einer Zeit), „Öffnen“ bzw. „Übersicht öffnen“ und
 * Schliessen (`×`). Jede quittiert die Erinnerung.
 */
export type ReminderAction = 'done' | 'later' | 'open' | 'dismiss';

/** Eine erkannte Shell, wie sie das Pfeil-Menü und die Einstellungen anbieten. */
export interface ShellOption {
  /** Stabile Kennung: "pwsh", "powershell", "cmd", "gitbash" oder "wsl:<Distribution>". */
  id: string;
  /** Anzeigename, z.B. "PowerShell 7" oder "Ubuntu (WSL)". */
  name: string;
}

/**
 * Wie der Aufgaben-Tab aussieht (Ticket 44), gespeichert in `state.json` (`tasksView`) und über einen Neustart
 * erhalten. Ansicht, Filter und „Erledigte“ stellt die Kopfzeile der Übersicht ein (Ticket 46).
 */
export interface TasksView {
  /** Die Übersicht nach Zeit (Zeitleiste) oder nach Liste. */
  groupBy: 'time' | 'list';
  /** Nur die Aufgaben dieser Liste (Kennung); `null`: alle Listen. Eine Liste, die es nicht mehr gibt, gilt als `null`. */
  filter: string | null;
  /** Erledigte Aufgaben einblenden. */
  showDone: boolean;
  /** Anteil des Claude-Fensters rechts an der Breite des Tabs (`TASKS_CLAUDE_WIDTH`). */
  claudeWidth: number;
  /** Das Claude-Fenster ist eingeklappt: Rechts bleibt ein schmaler Streifen zum Aufklappen. */
  claudeCollapsed: boolean;
}

/** Anteil des Claude-Fensters im Aufgaben-Tab (Ticket 44): kleinster, grösster und Standardwert. */
export const TASKS_CLAUDE_WIDTH = { min: 0.15, max: 0.85, default: 0.4 } as const;

/** Die Aufgaben für die Oberfläche (Ticket 44): der ganze Stand, klein genug, um ihn bei jeder Änderung zu schicken. */
export interface TasksSnapshot {
  /** Alle Listen, in der Reihenfolge ihres Entstehens. */
  lists: TaskList[];
  /** Alle Aufgaben, offene und erledigte, in der Reihenfolge ihrer Erfassung. */
  tasks: Task[];
  /**
   * Die Liste „Allgemein“ (Ticket 46): die mit dem Aufgaben-Ordner als Ordner, auch umbenannt. In der Übersicht nach
   * Liste steht sie zuerst. `null`, solange es sie nicht gibt.
   */
  generalListId: string | null;
  /** Uhrzeit für Termine und Fristen ohne Uhrzeit (`Settings.reminderTime`), für die Zeitleiste. */
  reminderTime: string;
  /** Wie der Aufgaben-Tab aussieht. */
  view: TasksView;
}

/**
 * Eine Aufgabe, die Claude eben über `aufgabe_erfassen` neu angelegt hat (Ticket 50), für die Kurzmeldung „Aufgabe
 * erfasst“ oben rechts im Fenster: so, wie sie beim Erfassen war.
 */
export interface TaskCapture {
  taskId: string;
  title: string;
  /** Ihre Liste mit Namen und Farbe. */
  list: { name: string; color: ListColor };
  /** Die Liste ist beim Erfassen entstanden. */
  listCreated: boolean;
  /** Die Termine (Ticket 51), sortiert und ohne Doppelte wie in `Task`. */
  termine: string[];
  frist: string | null;
}

/**
 * Was die Oberfläche an einer Aufgabe von Hand ändert (Ticket 46); fehlende Felder bleiben. Der Titel darf nicht leer
 * sein, Termine und Frist sind `JJJJ-MM-TT` oder `JJJJ-MM-TTTHH:MM`, die Liste ist eine bestehende.
 */
export interface TaskEdit {
  title?: string;
  /** Reiner Text, auch mehrzeilig; leer heisst ohne Notiz. */
  note?: string;
  /**
   * Die vollständige neue Liste der Termine (Ticket 51), `[]` entfernt alle. Höchstens `MAX_TERMINE`, ausser es werden
   * nicht mehr als bisher.
   */
  termine?: string[];
  /** `null` entfernt die Frist. */
  frist?: string | null;
  listId?: string;
}

/** Ein zuletzt benutzter Ordner, wie ihn das Pfeil-Menü unter „Neues Terminal in …“ anbietet. */
export interface RecentDir {
  path: string;
  /** Name, den ein neuer Tab in diesem Ordner bekäme (ohne „ 2“ usw.). */
  name: string;
}

/**
 * Wer die Tabs dieses Rechners steuert (Ticket 61): der eigene Rechner oder ein Gast mit seiner Kennung und dem Namen,
 * unter dem er sich angemeldet hat. Es steuert immer genau eine Seite, auch ein Gast, der gerade nicht verbunden ist.
 */
export type Controller = { side: 'local' } | { side: 'guest'; guestId: string; name: string };

/**
 * Was eine Tab-Oberfläche vom Zustand eines Rechners braucht (Ticket 65): Tabs, Gruppen, aktiver Tab, wer steuert, Shells,
 * Verbrauch und die Konten für Tooltip und Verbrauchsbalken. Ein entfernter Rechner liefert nur diesen Teil, mit den
 * Konten nur nach Namen (ohne Regeln); der eigene dazu alles Übrige (`WorkspaceSnapshot`).
 */
export interface ComputerSnapshot {
  /** Alle Tabs in der Reihenfolge der Leiste; die Tabs einer Gruppe stehen zusammen. */
  tabs: TabSnapshot[];
  /** Die Gruppen (Ticket 36), in der Reihenfolge der Leiste. */
  groups: GroupSnapshot[];
  /** Der Tab, den der eigene Rechner zeigt: der Aufgaben-Tab oder der gemeinsame aktive Tab (Ticket 61). */
  activeTabId: string | null;
  /**
   * Der gemeinsame aktive Tab (Ticket 61): Er gilt für alle Seiten, die die Tabs dieses Rechners zeigen, und ist nie der
   * Aufgaben-Tab. Zeigt der eigene Rechner nicht den Aufgaben-Tab, ist er `activeTabId`.
   */
  sharedActiveTabId: string | null;
  /** Wer steuert (Ticket 61); nach einem Neustart der eigene Rechner. */
  controller: Controller;
  /** Aus den Einstellungen nur die Claude-Konten: Ab zwei Konten nennen Tooltip und Verbrauchsbalken das Konto. */
  settings: Pick<Settings, 'claudeAccounts'>;
  /** Die erkannten Shells, in der Reihenfolge des Pfeil-Menüs. */
  shells: ShellOption[];
  /**
   * Kennung der Standard-Shell, mit der `+` und Ctrl+Shift+T neue Tabs öffnen: die eingestellte, sonst
   * PowerShell 7, sonst Windows PowerShell. Immer eine der erkannten Shells.
   */
  defaultShellId: string;
  /** Modell, Kosten und Limits für den Verbrauchsbalken (Ticket 38). */
  usage: UsageSnapshot;
  /**
   * Der Anmeldestand jedes Claude-Kontos (Ticket 53), nach Kennung. Die Konten selbst stehen in
   * `settings.claudeAccounts`, das Konto eines Claude-Tabs in `TabSnapshot.accountId`.
   */
  accountLogins: Record<string, AccountLogin>;
}

/** Vollständiger Zustand für den Renderer des eigenen Rechners, beim Laden abgeholt. */
export interface WorkspaceSnapshot extends ComputerSnapshot {
  settings: Settings;
  /** Benutzerordner, zur Anzeige eines leeren Standardordners. */
  homeDir: string;
  /** Die Hinweise unten rechts, in der Reihenfolge ihres Erscheinens (ältester zuerst). */
  toasts: ToastSnapshot[];
  /** Listen, Aufgaben und die Ansicht des Aufgaben-Tabs (Ticket 44). */
  tasks: TasksSnapshot;
  /** Wachhalten aus beiden Gründen (Ticket 70): wirksame Stufe, Beitrag der Freigabe, ausgesetzt von wem. */
  keepAwake: KeepAwakeState;
}

/**
 * Was die Oberfläche während einer Aufnahme im Bild sieht (Ticket 81):
 * - `recording`: Claude hört zu („listening…“);
 * - `ended`: das ist wieder verschwunden, Claude hat von sich aus aufgehört;
 * - `typing`: die Leerzeichen sammeln sich als Text, Claude hört nicht zu;
 * - `silent`: Claude hat seit dem Klick sekundenlang nichts ausgegeben, es hängt;
 * - `gone`: Claudes Eingabe ist weg, statt ihr steht etwas anderes da, etwa eine Rückfrage.
 */
export type DictationSign = 'recording' | 'ended' | 'typing' | 'silent' | 'gone';

/**
 * Warum eine Aufnahme über den Sprach-Knopf endete (Ticket 81):
 * - `stopped`: der zweite Klick, oder der Knopf ist verschwunden;
 * - `input`: eine Taste oder Einfügen im Terminal;
 * - `tab`: ein anderer Tab wird angezeigt;
 * - `waiting`: Claude wartet auf eine Antwort (Status, oder seine Eingabe ist nicht mehr im Bild); die Leertaste wählte
 *   dort etwas aus;
 * - `claude`: Claude ist beendet oder wird gerade neu gestartet;
 * - `closed`: der Tab oder seine Shell ist beendet, oder THub endet;
 * - `control`: ein anderer Rechner steuert;
 * - `setting`: der Sprach-Knopf ist ausgeschaltet;
 * - `enter`: Enter während der Aufnahme; THub schickt den Text ab, sobald Claude ihn fertig eingesetzt hat (Ticket 83);
 * - `limit`: 10 Minuten sind um;
 * - `notStarted`: Claude hört nicht zu, die Leerzeichen sammeln sich als Text in der Eingabe;
 * - `lost`: Claude hörte von sich aus auf, oder der Takt war unterbrochen (Ruhezustand);
 * - `reload`: die Oberfläche lädt neu oder antwortet nicht mehr.
 */
export type DictationEnd =
  | 'stopped'
  | 'input'
  | 'tab'
  | 'waiting'
  | 'claude'
  | 'closed'
  | 'control'
  | 'setting'
  | 'enter'
  | 'limit'
  | 'notStarted'
  | 'lost'
  | 'reload';

/** Der Stand einer Aufnahme über den Sprach-Knopf (Ticket 81), wie der Kern ihn meldet. `run` zählt die Aufnahmen. */
export type DictationState =
  /** THub schickt Leerzeichen; `recording`, sobald Claude aufnimmt. */
  | { phase: 'starting' | 'recording'; run: number; tabId: string }
  /** Zu Ende: ob Claude aufgenommen hat und wie viele Leerzeichen THub geschickt hat. */
  | { phase: 'ended'; run: number; tabId: string; reason: DictationEnd; recorded: boolean; sent: number }
  /** Das Enter nach einer Aufnahme, die mit `enter` endete: abgeschickt, oder warum nicht (Ticket 83). */
  | { phase: 'submitted'; run: number; tabId: string; result: SubmitResult }
  /**
   * Zur beendeten Aufnahme `run` entfernt der Kern keine Leerzeichen (mehr): Der Nutzer hat etwas eingegeben, Claude fragt
   * oder ist weg, oder die Zeit ist um. Antwort auf jedes `dictationErase`, das nichts bewirkt.
   */
  | { phase: 'closed'; run: number }
  /**
   * Der Klick hat nichts geschickt: `notReady`, wenn das Diktat im Konto des Tabs nicht auf `hold` eingeschaltet ist,
   * `blocked`, wenn der Tab gerade nicht dafür taugt (etwa weil Claude inzwischen wartet).
   */
  | { phase: 'refused'; tabId: string; reason: 'notReady' | 'blocked' };

/**
 * Was aus dem zurückgehaltenen Enter wurde (Ticket 83):
 * - `sent`: Es ging ab, genau einmal;
 * - `empty`: Es ist kein gesprochener Text dazugekommen;
 * - `taken`: Claude hat ihn mit `autoSubmit` schon selbst abgeschickt;
 * - `notHeard`: Claude hat nicht zugehört;
 * - `late`: Claude wurde nicht rechtzeitig fertig;
 * - `waiting`: Claude wartet auf eine Antwort, dort bestätigte Enter etwas;
 * - `canceled`: Der Nutzer hat es aufgehoben, oder der Tab taugt nicht mehr.
 */
export type SubmitResult = 'sent' | 'empty' | 'taken' | 'notHeard' | 'late' | 'waiting' | 'canceled';

/**
 * Was die Oberfläche nach einer Aufnahme in der Eingabe sieht, bevor das Enter abgeht (Ticket 83). `cleared`: Gesprochener
 * Text stand da, und jetzt ist die Eingabe leer. Claude hat ihn mit `autoSubmit` abgeschickt oder wieder verworfen.
 */
export type DictationText = 'ready' | 'empty' | 'cleared' | 'notHeard' | 'gone';

/** Warum die Taste für die Aufnahme nichts auslöste (Ticket 83): kein Sprach-Knopf da, Rückfrage, Eingabe nicht bereit. */
export type DictationMiss = 'noTab' | 'waiting' | 'notNow';

/**
 * Ob die gewählte Taste in anderen Programmen geht (Ticket 83): keine gewählt, frei, von einem anderen Programm belegt,
 * oder Windows kann sie nicht für THub anmelden (etwa `Pause`).
 */
export type VoiceKeyStatus = 'none' | 'free' | 'taken' | 'windowOnly';

/** Änderungsereignisse vom Kern an den Renderer. */
export type WorkspaceEvent =
  /**
   * Tabs, Reihenfolge, aktiver Tab, Prozess-Zustand, Art oder Status eines Tabs oder die Gruppen haben sich geändert
   * (siehe `WorkspaceSnapshot`).
   */
  | {
      type: 'tabs';
      tabs: TabSnapshot[];
      groups: GroupSnapshot[];
      activeTabId: string | null;
      sharedActiveTabId: string | null;
    }
  /**
   * Über „Neue Gruppe“ ist diese Gruppe entstanden (Ticket 36); kommt nach dem Ereignis `tabs` mit ihr. Der Gruppen-Tab
   * geht sofort ins Umbenennen, nur auf der Seite, die die Gruppe angelegt hat (Ticket 61).
   */
  | { type: 'groupCreated'; groupId: string }
  /** Eine andere Seite steuert jetzt (Ticket 61); an alle Seiten. */
  | { type: 'control'; controller: Controller }
  /** Die Hinweise unten rechts haben sich geändert: alle, die jetzt stehen (siehe `WorkspaceSnapshot`). */
  | { type: 'toasts'; toasts: ToastSnapshot[] }
  /** Modell, Kosten oder Limits für den Verbrauchsbalken haben sich geändert (Ticket 38): der ganze neue Stand. */
  | { type: 'usage'; usage: UsageSnapshot }
  /**
   * Die Aufgaben, die Uhrzeit für Termine ohne Uhrzeit oder die Ansicht des Aufgaben-Tabs haben sich geändert (Ticket 44),
   * auch durch Claude: der ganze neue Stand.
   */
  | { type: 'tasks'; tasks: TasksSnapshot }
  /**
   * „Aufgabe zeigen“ (Ticket 47): Nach „Öffnen“ an einer Erinnerung oder einem Klick auf ihre Windows-Benachrichtigung
   * zeigt der Kern den Aufgaben-Tab; die Übersicht klappt diese Aufgabe auf und bringt sie in den sichtbaren Bereich.
   */
  | { type: 'showTask'; taskId: string }
  /**
   * Claude hat über `aufgabe_erfassen` eine neue Aufgabe angelegt (Ticket 50), aus irgendeinem Tab: Die Oberfläche zeigt
   * oben rechts die Kurzmeldung „Aufgabe erfasst“. Kommt nach dem Ereignis `tasks`, das die Aufgabe schon enthält, und
   * unabhängig von „Hinweise im Fenster“; nicht für Änderungen, Erledigen oder „Rückgängig“.
   */
  | { type: 'taskCaptured'; capture: TaskCapture }
  /**
   * Ticket 69: Claude hat beim Gastgeber in einem Tab, den der Gast sieht, eine Aufgabe erfasst. Nur an den steuernden
   * Gast und nur mit dem Titel, für die Kurzmeldung „Aufgabe erfasst auf Zuhause“ ohne Liste, Termin, Klick und Knöpfe.
   * Der eigene Rechner bekommt stattdessen `taskCaptured`.
   */
  | { type: 'guestTaskCaptured'; title: string }
  /** Die Einstellungen haben sich geändert; dazu die daraus folgende Standard-Shell (siehe `WorkspaceSnapshot`). */
  | { type: 'settings'; settings: Settings; defaultShellId: string }
  /** Der Anmeldestand eines Claude-Kontos hat sich geändert (Ticket 53): der ganze neue Stand aller Konten. */
  | { type: 'accountLogins'; logins: Record<string, AccountLogin> }
  /**
   * Wirksame Stufe, Beitrag der Freigabe oder Aussetzen des Wachhaltens haben sich geändert (Ticket 70): der ganze neue
   * Stand. Nur an den eigenen Rechner; ein Gast bekommt ihn mit dem Stand der Gastgeber-Seite.
   */
  | { type: 'keepAwake'; state: KeepAwakeState }
  /** Eine Aufnahme über den Sprach-Knopf beginnt, läuft oder endet (Ticket 81); nur an den eigenen Rechner. */
  | { type: 'dictation'; state: DictationState }
  /** Die Taste für die Aufnahme, in einem anderen Programm gedrückt (Ticket 83): Die Oberfläche drückt den Sprach-Knopf. */
  | { type: 'voiceKey' }
  /** Das ging nicht; für das Anzeigefenster. */
  | { type: 'dictationMissed'; reason: DictationMiss }
  /**
   * Rohe Ausgabe der Shell eines Tabs. Wie Ende, Hinweis im Terminal und Verlauf zum Wiederherstellen bekommt der
   * eigene Rechner sie erst, wenn seine Ansicht des Tabs bereit ist; bis dahin hält der Kern sie zurück (Ticket 61).
   */
  | { type: 'output'; tabId: string; data: string }
  /** Die Shell eines Tabs hat sich beendet. */
  | { type: 'exit'; tabId: string; exitCode: number }
  /**
   * Hinweis im Terminal eines Tabs (z.B. Shell liess sich nicht starten). Mit `beforeStart` kommt er direkt vor
   * dem ersten Start der Shell, solange die Ansicht noch leer ist (höchstens mit dem wiederhergestellten
   * Verlauf im Scrollback); ConPTY leert beim Start den sichtbaren Bereich.
   */
  | { type: 'notice'; tabId: string; level: 'info' | 'error'; text: string; beforeStart?: boolean }
  /**
   * Gesicherter Verlauf eines Tabs zum Wiederherstellen. Kommt nach „Ansicht bereit“, aber vor dem
   * Startauftrag, und damit vor der ersten Ausgabe der Shell. `savedAt`: Zeitpunkt der Sicherung.
   */
  | { type: 'restoreHistory'; tabId: string; content: string; savedAt: number }
  /**
   * Die beendete Shell eines Tabs startet neu (Ticket 66, vorher schrieb die Oberfläche das selbst): Die Ansicht bereitet
   * den sichtbaren Bereich vor (`startArea`), vor der ersten Ausgabe der neuen Shell.
   */
  | { type: 'restart'; tabId: string }
  /**
   * Ab dieser Stelle der Ausgabe beantwortet der Spiegel die Anfragen von Programmen (`on`), bzw. wieder die Ansicht
   * (Ticket 66). Die Ansicht unterdrückt ihre Antworten ab hier bzw. antwortet wieder; Anfragen davor beantwortet die
   * andere Stelle. Mit `wantState` liefert sie dem Kern genau hier ihren Stand für den Spiegel (`mirrorState`). `seq` ist
   * die Nummer der letzten Ausgabe davor. Nur an den eigenen Rechner.
   */
  | { type: 'mirror'; tabId: string; on: boolean; seq: number; wantState?: boolean }
  /**
   * Die Shell eines Tabs hat jetzt diese Grösse, weil ein Gast steuert (Ticket 67): Er hat sie gemeldet, oder er hat eben
   * übernommen. Nur an den eigenen Rechner und nur an eine Ansicht, die mit `follows` bereit gemeldet hat; sie ändert
   * ihre Grösse genau an dieser Stelle der Ausgabe, nachdem sie alles davor verarbeitet hat. Ändert der steuernde eigene
   * Rechner die Grösse selbst, kommt nichts: Seine Ansicht hat sie schon.
   */
  | { type: 'resize'; tabId: string; cols: number; rows: number }
  /**
   * Der Kern möchte den aktuellen Verlauf dieser Tabs; der Renderer antwortet je Tab mit `saveHistory`. Kommt auch
   * für einen Tab, der gleich geschlossen wird, noch vor dem Ereignis `tabs` ohne ihn. Nur an den eigenen Rechner und
   * nur für Tabs, für die er eine Ansicht hat (Ticket 61).
   */
  | { type: 'requestHistory'; tabIds: string[] }
  /**
   * Rückfrage vor dem Schliessen von `tabIds`: In den Tabs `busy` läuft noch etwas. Bestätigt der Nutzer, schickt der
   * Renderer `closeTabs` mit `tabIds`; bricht er ab, bleiben alle offen. Sie geht nur an die Seite, die schliessen will
   * (Ticket 61).
   */
  | { type: 'askClose'; tabIds: string[]; busy: BusyTab[] };

/**
 * Ein Ereignis eines Rechners an die Oberfläche (Ticket 65): eines des Kerns oder, beim entfernten Rechner, sein ganzer
 * neuer Stand. Der ersetzt den bisherigen vollständig, auch nach einem Abbruch.
 */
export type ComputerEvent =
  | WorkspaceEvent
  | { type: 'snapshot'; snapshot: ComputerSnapshot }
  /**
   * Ein neues Bild des Tabs, den das Fenster beim entfernten Rechner zeigt (Ticket 66); die Ansicht baut sich daraus neu
   * auf. `null`: Der Tab hat kein Bild (pausiert oder seine Shell lief noch nicht).
   */
  | { type: 'image'; tabId: string; image: TerminalImage | null }
  /** Ausgabe und Grössen dieses Tabs nach dem Bild, mit fortlaufender Nummer (Ticket 66). */
  | { type: 'stream'; tabId: string; items: ScreenItem[] };

/** Befehle vom Renderer an den Kern. */
export type WorkspaceCommand =
  /**
   * Neuer Tab im Ordner `cwd` mit der Shell `shellId`; ohne Ordner (oder wenn es ihn nicht gibt) im
   * Standardordner, ohne Shell (oder wenn sie nicht erkannt ist) mit der Standard-Shell.
   */
  | { type: 'createTab'; cwd?: string; shellId?: string }
  /**
   * „Duplizieren“ im Rechtsklick-Menü: neuer Tab rechts neben diesem, im aktuellen Ordner, mit derselben Shell und
   * automatischem Namen; ohne Claude-Session.
   */
  | { type: 'duplicateTab'; tabId: string }
  | { type: 'renameTab'; tabId: string; name: string }
  /**
   * Den einzelnen Tab an Position `index` der Leiste verschieben, ab 0 (Ziehen in der Tab-Leiste). Gezählt werden die
   * Einträge der Leiste: einzelne Tabs und Gruppen (Ticket 36).
   */
  | { type: 'moveTab'; tabId: string; index: number }
  | { type: 'activateTab'; tabId: string }
  /** Zum Eintrag der Leiste `offset` Plätze weiter, im Kreis (Ctrl+Tab: 1, Ctrl+Shift+Tab: -1); eine Gruppe zählt als ihr gewählter Tab. */
  | { type: 'activateRelativeTab'; offset: number }
  /** Zum Eintrag an Position `index` der Leiste, ab 0 (Ctrl+1 … Ctrl+9); eine Gruppe zählt als ihr gewählter Tab. */
  | { type: 'activateTabAt'; index: number }
  /** „Neue Gruppe“ (Ticket 36): eine Gruppe mit diesem einzelnen Tab an seiner Stelle. */
  | { type: 'createGroup'; tabId: string }
  /**
   * Ziehen eines Tabs auf einen einzelnen Tab und verweilen (Ticket 76): beide bilden an der Stelle von `targetTabId`
   * eine neue Gruppe, `targetTabId` zuerst; `tabId` darf aus einer anderen Gruppe kommen.
   */
  | { type: 'groupTabs'; targetTabId: string; tabId: string }
  /**
   * „In Gruppe „…““ oder Ziehen auf den Gruppen-Tab: der Tab kommt ans Ende dieser Gruppe. Mit `index` (Ticket 76,
   * Ziehen in der Liste der Gruppe) an diese Stelle der Gruppe, ab 0, auch in der eigenen Gruppe (umsortieren).
   */
  | { type: 'moveTabToGroup'; tabId: string; groupId: string; index?: number }
  /**
   * „Aus Gruppe nehmen“: der Tab steht danach einzeln rechts neben der Gruppe. Mit `index` (Ticket 76, Ziehen aus der
   * Liste in die Leiste) einzeln an dieser Position der Leiste, ab 0, gezählt wie bei `moveTab`.
   */
  | { type: 'removeTabFromGroup'; tabId: string; index?: number }
  | { type: 'renameGroup'; groupId: string; name: string }
  /** Die Gruppe als Ganzes an Position `index` der Leiste verschieben, ab 0, gezählt wie bei `moveTab`. */
  | { type: 'moveGroup'; groupId: string; index: number }
  /** „Gruppe auflösen“: die Tabs bleiben offen und stehen in ihrer Reihenfolge einzeln an der Stelle der Gruppe. */
  | { type: 'dissolveGroup'; groupId: string }
  /** „Gruppe schliessen“: alle Tabs der Gruppe, mit höchstens einer gemeinsamen Rückfrage wie `requestClose`. */
  | { type: 'closeGroup'; groupId: string }
  /** „Neues Terminal“ in der Gruppe: am Ende der Gruppe, im aktuellen Ordner ihres gewählten Tabs, mit der Standard-Shell. */
  | { type: 'newTabInGroup'; groupId: string }
  /**
   * Der Nutzer will diese Tabs schliessen (×, Ctrl+Shift+W). Ruhen sie, schliesst der Kern sie sofort; läuft in einem
   * etwas, fragt er erst zurück (`askClose`).
   */
  | { type: 'requestClose'; tabIds: string[] }
  /**
   * „Andere Tabs schliessen“, mit höchstens einer gemeinsamen Rückfrage: bei einem einzelnen Tab alle anderen Einträge
   * der Leiste samt Gruppen, bei einem Tab in einer Gruppe die anderen Tabs dieser Gruppe.
   */
  | { type: 'closeOtherTabs'; tabId: string }
  /** Die Rückfrage ist bestätigt: Diese Tabs schliessen ohne weitere Rückfrage. */
  | { type: 'closeTabs'; tabIds: string[] }
  /** Den zuletzt geschlossenen Tab (Ctrl+Shift+Z) oder, mit `tabId`, genau diesen wieder öffnen. */
  | { type: 'reopenClosedTab'; tabId?: string }
  /**
   * Die Ansicht des Tabs ist bereit; erst danach erteilt der Kern den Startauftrag. Mit `follows` (Ticket 67) ändert sie
   * ihre Grösse, solange ein Gast steuert, erst mit dem Ereignis `resize` des Kerns und meldet mit `resizeTab` weiter die
   * Grösse, die in ihre Fläche passt.
   */
  | { type: 'viewReady'; tabId: string; cols: number; rows: number; follows?: boolean }
  | { type: 'resizeTab'; tabId: string; cols: number; rows: number }
  | { type: 'writeToTab'; tabId: string; data: string }
  /**
   * Klick auf den Sprach-Knopf (Ticket 81): Der Kern liest, ob das Diktat im Konto des Tabs bereit ist, und hält dann die
   * Leertaste, bis etwas die Aufnahme beendet. Er antwortet immer mit dem Ereignis `dictation`.
   */
  | { type: 'dictationStart'; tabId: string }
  /** Die laufende Aufnahme beenden: der zweite Klick, oder der Knopf ist verschwunden. */
  | { type: 'dictationStop' }
  /** Was im Bild zur Aufnahme `run` zu sehen ist; nur die Oberfläche hat das Bild des Terminals. */
  | { type: 'dictationSeen'; run: number; sign: DictationSign }
  /**
   * Nach der Aufnahme `run` stehen noch `count` Leerzeichen von THub links vom Cursor: Der Kern entfernt sie, höchstens so
   * viele, wie er geschickt hat, und nur, solange der Nutzer nichts eingegeben hat. Sonst meldet er `closed`.
   */
  | { type: 'dictationErase'; run: number; count: number }
  /** Enter während der Aufnahme (Ticket 83): beenden und den Text abschicken, sobald er fertig dasteht. */
  | { type: 'dictationSubmit' }
  /** Was nach der Aufnahme `run` in Claudes Eingabe steht, für das wartende Enter; der Kern prüft davor selbst nochmals. */
  | { type: 'dictationText'; run: number; text: DictationText }
  /** Die Taste oder der Klick fand keinen Sprach-Knopf oder keine bereite Eingabe. */
  | { type: 'dictationMissed'; reason: DictationMiss }
  /** Beendete Shell neu starten (beliebige Taste im Terminal). */
  | { type: 'restartTab'; tabId: string }
  /** Antwort auf `requestHistory`: der serialisierte Inhalt des Terminals eines Tabs. */
  | { type: 'saveHistory'; tabId: string; content: string }
  /**
   * Antwort auf das Ereignis `mirror` mit `wantState` (Ticket 66): der Stand des Terminals genau an dieser Stelle, als Bild
   * mit der Nummer `seq` des Ereignisses. Daraus beginnt der Spiegel.
   */
  | { type: 'mirrorState'; tabId: string; seq: number; image: TerminalImage }
  /**
   * Das Fenster ist im Vordergrund (hat den Fokus) bzw. nicht mehr. Gemeldet beim Laden und bei jedem
   * Wechsel; der aktive Tab gilt nur im Vordergrund als angeschaut.
   */
  | { type: 'windowForeground'; foreground: boolean }
  /**
   * Das Fenster ist sichtbar (`document.visibilityState`) bzw. nicht mehr: nicht minimiert, versteckt, ganz verdeckt
   * oder hinter dem Sperrbildschirm. Gemeldet beim Laden und bei jedem Wechsel; nur solange laufen die Countdowns der
   * Hinweise (Ticket 33).
   */
  | { type: 'windowVisible'; visible: boolean }
  /**
   * Klick auf einen Hinweis: Der Kern zeigt dessen Tab an; ein Hinweis mit offenen Punkten verschwindet dabei, auch aus
   * dem gespeicherten Zustand.
   */
  | { type: 'openToast'; toastId: string }
  /** Hinweis mit × wegklicken, ohne den Tab anzuzeigen. */
  | { type: 'dismissToast'; toastId: string }
  /** Die Maus steht auf dem Hinweis (`hold`) bzw. nicht mehr; solange hält sein Countdown an. */
  | { type: 'holdToast'; toastId: string; hold: boolean }
  | { type: 'updateSettings'; patch: Partial<Settings> }
  /**
   * „Aufgaben öffnen“ (Knopf, Ctrl+Shift+A, Befehlspalette; Ticket 44): zum Aufgaben-Tab, oder er entsteht am Ende der
   * Leiste.
   */
  | { type: 'openTasks' }
  /**
   * Die Ansicht des Aufgaben-Tabs ändern (Ticket 44): Breite und Einklappen des Claude-Fensters, dazu Ansicht, Filter
   * und „Erledigte“ der Übersicht (Ticket 46).
   */
  | { type: 'tasksViewChange'; patch: Partial<TasksView> }
  /** Abhaken in der Übersicht (Ticket 45): die Aufgabe erledigt (`done`) oder wieder offen. */
  | { type: 'taskSetDone'; taskId: string; done: boolean }
  /** Eine Aufgabe in der Übersicht von Hand ändern (Ticket 46). Ist ein Wert unbrauchbar, ändert sich nichts. */
  | { type: 'taskUpdate'; taskId: string; change: TaskEdit }
  /** Symbol „Löschen“ der aufgeklappten Aufgabe (Ticket 46): löscht ohne Rückfrage, mit dem Hinweis `taskDeleted`. */
  | { type: 'taskDelete'; taskId: string }
  /** „Rückgängig“ am Hinweis `taskDeleted`: die Aufgabe mit derselben Kennung und demselben Stand zurück. */
  | { type: 'taskRestore'; taskId: string }
  /**
   * Klick auf die Kurzmeldung „Aufgabe erfasst“ (Ticket 50): zeigt die Aufgabe wie „Öffnen“ an einer Erinnerung. Der
   * Kern öffnet den Aufgaben-Tab, hebt einen Filter auf, der sie verbirgt, und meldet `showTask`.
   */
  | { type: 'showTask'; taskId: string }
  /** Liste umbenennen (Ticket 46); ein Name, den eine andere Liste trägt (ohne Gross/Klein), ändert nichts. */
  | { type: 'listRename'; listId: string; name: string }
  /** Farbe einer Liste ändern (Ticket 46). */
  | { type: 'listRecolor'; listId: string; color: ListColor }
  /** Liste samt allen Aufgaben löschen (Ticket 46), ohne Rückgängig; die Rückfrage stellt die Oberfläche. */
  | { type: 'listDelete'; listId: string }
  /**
   * Reaktion auf den Hinweis einer Erinnerung (Ticket 47): `done`, `later` mit der Zeit in `later`, `open`, `dismiss`.
   * Ein Sammelhinweis kennt nur `open` („Übersicht öffnen“) und `dismiss`.
   */
  | { type: 'reminderAction'; toastId: string; action: ReminderAction; later?: LaterChoice }
  /**
   * Ein weiteres Claude-Konto anlegen (Ticket 53): Name (getrimmt, nicht leer, eindeutig ohne Gross/Klein) und ob
   * settings.json und die persönliche CLAUDE.md vom Standard-Konto übernommen werden. Ein ungültiger Name ergibt den
   * Hinweis `accountNotice`.
   */
  | { type: 'accountCreate'; name: string; copySettings: boolean }
  /** Ein Konto umbenennen, auch das heutige (`standard`); ein ungültiger Name ergibt den Hinweis `accountNotice`. */
  | { type: 'accountRename'; accountId: string; name: string }
  /** Dieses Konto zum Standard-Konto machen. */
  | { type: 'accountSetDefault'; accountId: string }
  /**
   * Ein weiteres Konto entfernen, samt seinen Regeln; der Ordner bleibt liegen. Die Rückfrage stellt die Oberfläche.
   * Nutzt ein offener Tab das Konto, entfernt der Kern nichts und nennt die Tabs (`accountNotice`).
   */
  | { type: 'accountRemove'; accountId: string }
  /** „Anmelden“: ein neuer Tab „Anmeldung · <Name>“ mit `claude auth login` für dieses Konto. */
  | { type: 'accountLogin'; accountId: string }
  /** „Abmelden“ ohne Tab (`claude auth logout`); die Rückfrage stellt die Oberfläche. */
  | { type: 'accountLogout'; accountId: string }
  /** Den Anmeldestand aller Konten neu holen, etwa beim Öffnen der Einstellungen. */
  | { type: 'accountsRefresh' }
  /** Eine Regel „Ordner → Konto“ anlegen; gibt es den Ordner schon, ändert sich nichts (`accountNotice`). */
  | { type: 'accountRuleAdd'; folder: string; accountId: string }
  /** Das Konto einer bestehenden Regel ändern. */
  | { type: 'accountRuleChange'; folder: string; accountId: string }
  /** Eine Regel entfernen. */
  | { type: 'accountRuleRemove'; folder: string }
  /**
   * Konto eines Claude-Tabs wechseln (Ticket 54, Auswahl in der Leiste); die Rückfrage stellt die Oberfläche. Der Kern
   * merkt sich das Konto als von Hand gewählt, beendet Claude im Tab und startet eine neue Session mit dem Konto. Endet
   * Claude nicht innert der Frist, bleibt alles, wie es war (Hinweis `accountNotice`).
   */
  | { type: 'accountSwitch'; tabId: string; accountId: string }
  /**
   * „Farbe des Projekts“ (Ticket 75, Rechtsklick-Menü am Tab, Befehlspalette): Das Projekt dieses Tabs bekommt die Farbe
   * mit dieser Nummer, von Hand gewählt; `null` heisst „Automatisch“ und vergibt sie neu. Gilt für alle Tabs des Projekts.
   */
  | { type: 'setProjectColor'; tabId: string; color: number | null }
  /**
   * Die Seite, die den Befehl gibt, übernimmt die Steuerung (Ticket 67): am eigenen Rechner „Steuerung zurückholen“, an
   * einem entfernten Rechner „Steuerung übernehmen“ und das Umschalten auf ihn.
   */
  | { type: 'takeControl' }
  /**
   * „Wach halten“ eines entfernten Rechners im Umschalter (Ticket 70): `pause` setzt das Wachhalten aus (beide Gründe,
   * nur im Arbeitsspeicher), sonst geht es weiter. Nur von einem Gast, auch ohne Steuerung; am eigenen Rechner ohne
   * Wirkung (dort gilt der Schalter in der Titelleiste).
   */
  | { type: 'pauseKeepAwake'; pause: boolean }
  /**
   * Schriftgrösse einen Schritt grösser (1) oder kleiner (-1). Der Kern rechnet vom eigenen Stand aus,
   * damit bei schnellen Schritten (Mausrad, gehaltene Taste) keiner verloren geht.
   */
  | { type: 'stepFontSize'; step: number };

export type Unsubscribe = () => void;

/** Wofür der Ordner-Dialog einen Ordner wählt; davon hängen Titel und Startordner des Dialogs ab. */
export type DirectoryPurpose = 'newTab' | 'defaultCwd' | 'accountRule';

/** Version der laufenden App (Ticket 30), für die Versionszeile im Einstellungsdialog. */
export interface AppInfo {
  /** Aus `package.json`, z.B. "0.2.0". */
  version: string;
  /** Installierte App; `false` bei `npm start` und `npm run dev`. */
  packaged: boolean;
}

/**
 * Die Schnittstelle eines Rechners (Ticket 60): was eine Tab-Oberfläche von ihm braucht. Alles, was Tabs zeigt oder
 * bedient (Tab-Leiste und ihre Menüs, Befehle und Tastenkürzel zu Tabs, Palette, Terminal, Verbrauchsbalken, Hinweise zu
 * Tabs, Rückfrage vor dem Schliessen), bekommt seinen Rechner hineingereicht. Für den eigenen Rechner erfüllt sie
 * `window.thub`.
 */
export interface ComputerApi {
  /** Der Zustand für die Tab-Oberfläche; der eigene Rechner liefert dazu alles Übrige (`WorkspaceSnapshot`, Ticket 65). */
  loadSnapshot(): Promise<ComputerSnapshot>;
  onEvent(listener: (event: ComputerEvent) => void): Unsubscribe;
  send(command: WorkspaceCommand): void;
  /** Zuletzt benutzte Ordner, die es noch gibt, neueste zuerst; abgefragt beim Öffnen des Pfeil-Menüs. */
  loadRecentDirs(): Promise<RecentDir[]>;
  /** Die zuletzt geschlossenen Tabs, neueste zuerst, höchstens zehn („Zuletzt geschlossen“, Ticket 17). */
  loadClosedTabs(): Promise<ClosedTabInfo[]>;
  /**
   * Nur ein entfernter Rechner (Ticket 68): Unterordner zu einem angefangenen Pfad, für „Ordner wählen …“; ohne Antwort
   * `null`. Wer es nicht kann, bekommt kein Feld.
   */
  suggestFolders?(path: string): Promise<FolderSuggestions | null>;
  /**
   * Nur ein entfernter Rechner (Ticket 68): Text über seine Zwischenablage einfügen, er schickt danach `^V` in den Tab
   * (PowerShell ohne Bracketed Paste).
   */
  pasteViaClipboard?(tabId: string, text: string): void;
}

/** Ein Rechner, dessen Tabs die Oberfläche zeigt und bedient (Ticket 60): seine Schnittstelle und Angaben über ihn. */
export interface Computer extends ComputerApi {
  /** Kennung des Rechners. Für den eigenen vorerst ein fester Wert der Oberfläche. */
  readonly id: string;
  /** Name des Rechners; der eigene heisst „Dieser Rechner“. */
  readonly name: string;
  /** Ein entfernter Rechner (Fernsteuerung); der eigene ist es nicht. */
  readonly remote: boolean;
}

/**
 * Die Schnittstelle des eigenen Rechners (Ticket 60), getrennt von der eines Rechners: Sie gehört immer zum Rechner, an
 * dem man sitzt, auch wenn die Oberfläche die Tabs eines anderen zeigt.
 */
export interface OwnComputerApi {
  /** Öffnet den Ordner-Dialog von Windows; `null`, wenn er abgebrochen wurde. */
  pickDirectory(purpose: DirectoryPurpose): Promise<string | null>;
  /** „Ordner im Explorer öffnen“: öffnet den aktuellen Ordner des Tabs im Explorer. */
  openTabFolder(tabId: string): Promise<void>;

  readClipboard(): Promise<string>;
  writeClipboard(text: string): Promise<void>;

  /**
   * Ctrl+Klick auf einen Link im Terminal: öffnet die Adresse im Standardbrowser. Nur `http:` und `https:`; der
   * Hauptprozess prüft das selbst noch einmal.
   */
  openLink(url: string): Promise<void>;

  /** Version der laufenden App (Ticket 30). */
  loadAppInfo(): Promise<AppInfo>;

  /** Das geltende Design; es bestimmt der Hauptprozess. */
  loadTheme(): Promise<ResolvedTheme>;
  /** Meldet jeden Wechsel des Designs, zum Beispiel wenn Windows von dunkel auf hell wechselt. */
  onThemeChange(listener: (theme: ResolvedTheme) => void): Unsubscribe;

  /**
   * Fernsteuerung (Ticket 62): Adresse und Zustand der Verbindung zum Vermittler; `null`, wenn es die Fernsteuerung
   * nicht gibt (seit Ticket 72 nur mit `THUB_TEST_REMOTE=0` im Testmodus oder Entwicklungsstart). Eigene Kanäle neben dem
   * Workspace-Kern.
   */
  loadRemote(): Promise<RemoteView | null>;
  /** Meldet jede Änderung von Adresse und Zustand. */
  onRemoteChange(listener: (view: RemoteView) => void): Unsubscribe;
  sendRemote(command: RemoteCommand): void;

  /** Einrichten des Vermittlers bei Cloudflare (Ticket 63); `null`, wenn es die Fernsteuerung nicht gibt. */
  loadRelaySetup(): Promise<RelaySetupView | null>;
  /** Meldet jeden Schritt des Einrichtens. */
  onRelaySetupChange(listener: (view: RelaySetupView) => void): Unsubscribe;
  sendRelaySetup(command: RelaySetupCommand): void;

  /**
   * Die Rechner, die dieser steuern kann, mit Zustand und Zählung für den Umschalter (Ticket 65); `null`, wenn es die
   * Fernsteuerung nicht gibt.
   */
  loadComputers(): Promise<RemoteComputersView | null>;
  /** Meldet jede Änderung der Liste. */
  onComputersChange(listener: (view: RemoteComputersView) => void): Unsubscribe;
  /** Der letzte Stand eines entfernten Rechners; ohne Stand ein leerer (keine Tabs). */
  loadComputerSnapshot(computerId: string): Promise<ComputerSnapshot>;
  /**
   * Ein Befehl an einen entfernten Rechner (Ticket 67): Die Gast-Seite schickt ihn über die Sitzung, Eingaben als Stücke,
   * ohne Sitzung nirgends hin. Was zählt, entscheidet der Gastgeber.
   */
  sendComputer(computerId: string, command: WorkspaceCommand): void;
  /** Die zuletzt benutzten Ordner eines entfernten Rechners (Ticket 67); ohne Antwort keine. */
  loadComputerRecentDirs(computerId: string): Promise<RecentDir[]>;
  /** Die zuletzt geschlossenen Tabs eines entfernten Rechners (Ticket 67); ohne Antwort keine. */
  loadComputerClosedTabs(computerId: string): Promise<ClosedTabInfo[]>;
  /** Text über die Zwischenablage eines entfernten Rechners einfügen, danach `^V` (Ticket 68). */
  pasteToComputer(computerId: string, tabId: string, text: string): void;
  /** Unterordner zu einem angefangenen Pfad auf einem entfernten Rechner (Ticket 68); ohne Antwort `null`. */
  loadComputerFolders(computerId: string, path: string): Promise<FolderSuggestions | null>;
  /** Ereignisse aller entfernten Rechner, mit der Kennung des Rechners. */
  onComputerEvent(listener: (computerId: string, event: ComputerEvent) => void): Unsubscribe;
  /** Das Fenster zeigt einen entfernten Rechner bzw. wieder den eigenen: Farbe der nativen Fensterknöpfe (Ticket 65). */
  showsRemote(remote: boolean): void;
  /**
   * Welchen entfernten Rechner das Fenster zeigt (`null`: den eigenen) und ob es sichtbar ist (Ticket 66). Nur dann bekommt
   * die Ansicht seines angezeigten Tabs Bild und Ausgabe; minimiert, verdeckt oder bei einem anderen Rechner nichts. Seit
   * Ticket 67 dazu, ob das Fenster im Vordergrund ist: Daraus folgt beim Gastgeber „angeschaut“.
   */
  watchRemote(computerId: string | null, visible: boolean, foreground: boolean): void;
  /**
   * Der Hauptprozess hat die Bremse der Oberfläche wieder gesetzt (Ticket 66): Die Oberfläche meldet ihre Sichtbarkeit
   * neu, denn solange sie gelöst war, meldete sie sich immer als sichtbar.
   */
  onReportVisible(listener: () => void): Unsubscribe;
  /** Ob die gewählte Taste für die Sprachaufnahme in anderen Programmen geht (Ticket 83), für die Einstellungen. */
  voiceKeyStatus(): Promise<VoiceKeyStatus>;
  /**
   * Der Hauptprozess holt das Fenster für etwas des eigenen Rechners nach vorne, etwa nach einem Klick auf eine
   * Windows-Benachrichtigung: Die Oberfläche zeigt wieder den eigenen Rechner (Ticket 65).
   */
  onShowOwn(listener: () => void): Unsubscribe;
  /**
   * Rückfrage beim Schliessen (Ticket 70): Ist die Freigabe an, fragt der Hauptprozess, bevor THub endet. Zustand und
   * Verlauf sind dann schon gesichert.
   */
  onAskQuit(listener: (question: QuitQuestion) => void): Unsubscribe;
  /** Antwort darauf: `true` schliesst THub, `false` lässt alles weiterlaufen. */
  answerQuit(quit: boolean): void;

  /**
   * „Exportieren …“ (Ticket 82): Speichern-Dialog von Windows, dann die Datei mit Einstellungen, Tabs und Gruppen und
   * Aufgaben. `sidebar` ist der Zustand der Seitenleiste des eigenen Rechners, den nur die Oberfläche kennt.
   */
  exportData(sidebar: SidebarTransfer): Promise<ExportResult>;
  /** „Importieren …“ (Ticket 82): Öffnen-Dialog von Windows und die Prüfung der Datei, bis zur Rückfrage. */
  pickImport(): Promise<ImportPick>;
  /**
   * Die Rückfrage ist bestätigt (Ticket 82): Sicherung, dann Ersetzen der gewählten Bereiche und Neustart. `sidebar` kommt
   * in die Sicherung.
   */
  applyImport(token: string, areas: TransferArea[], sidebar: SidebarTransfer): Promise<ImportApply>;
  /** Wie der letzte Import ausging (Ticket 82), einmal nach dem Neustart; sonst `null`. */
  loadImportOutcome(): Promise<ImportOutcome | null>;
}

/**
 * Die API, die das Preload-Skript dem Renderer unter `window.thub` bereitstellt: die Schnittstelle eines Rechners, hier
 * des eigenen, und dazu die des eigenen Rechners (Ticket 60). Kennung und Name setzt die Oberfläche (`ownComputer.ts`).
 * Der eigene Rechner liefert den vollständigen Zustand und nur Ereignisse des Kerns.
 */
export interface THubApi extends ComputerApi, OwnComputerApi {
  loadSnapshot(): Promise<WorkspaceSnapshot>;
  onEvent(listener: (event: WorkspaceEvent) => void): Unsubscribe;
}

/** IPC-Kanalnamen an einem Ort, damit Main und Preload nicht auseinanderlaufen. */
export const IPC = {
  workspaceSnapshot: 'workspace:snapshot',
  workspaceCommand: 'workspace:command',
  workspaceEvent: 'workspace:event',
  workspaceRecentDirs: 'workspace:recent-dirs',
  workspaceClosedTabs: 'workspace:closed-tabs',
  dialogPickDirectory: 'dialog:pick-directory',
  tabOpenFolder: 'tab:open-folder',
  clipboardRead: 'clipboard:read',
  clipboardWrite: 'clipboard:write',
  linkOpen: 'link:open',
  appInfo: 'app:info',
  voiceKeyStatus: 'voice-key:status',
  themeCurrent: 'theme:current',
  themeChanged: 'theme:changed',
  remoteView: 'remote:view',
  remoteEvent: 'remote:event',
  remoteCommand: 'remote:command',
  relaySetupView: 'relay-setup:view',
  relaySetupEvent: 'relay-setup:event',
  relaySetupCommand: 'relay-setup:command',
  computersView: 'computers:view',
  computersEvent: 'computers:event',
  computerSnapshot: 'computer:snapshot',
  computerEvent: 'computer:event',
  windowShowsRemote: 'window:shows-remote',
  windowShowOwn: 'window:show-own',
  computersWatch: 'computers:watch',
  computerCommand: 'computer:command',
  computerRecentDirs: 'computer:recent-dirs',
  computerClosedTabs: 'computer:closed-tabs',
  windowReportVisible: 'window:report-visible',
  // Rückfrage beim Schliessen eines freigegebenen Rechners (Ticket 70).
  windowAskQuit: 'window:ask-quit',
  windowAnswerQuit: 'window:answer-quit',
  // Ticket 68
  computerPaste: 'computer:paste',
  computerFolders: 'computer:folders',
  // Export und Import (Ticket 82).
  dataExport: 'data:export',
  dataImportPick: 'data:import-pick',
  dataImportApply: 'data:import-apply',
  dataImportOutcome: 'data:import-outcome',
} as const;
