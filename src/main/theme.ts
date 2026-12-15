// Design hell/dunkel im Hauptprozess (Ticket 04): Er bestimmt, welches Design gilt, und zieht bei
// jedem Wechsel Fensterfarbe, native Fensterknöpfe und Oberfläche nach. Die Wahl System, Hell oder
// Dunkel kommt aus den Einstellungen (Ticket 18).
// Lädt Electron nicht selbst; main.ts reicht nativeTheme, das Fenster und den Workspace-Kern herein.

import { IPC, type ResolvedTheme, type Theme, type Unsubscribe, type WorkspaceEvent } from '../shared/types';

/** Höhe der Titelleiste in px (--titlebar-h); die nativen Fensterknöpfe sind genau so hoch. */
export const TITLEBAR_HEIGHT = 44;

/**
 * Farben, die das Fenster selbst zeichnet, ohne CSS: Hintergrund (wie --win-solid) und die Symbole
 * der Fensterknöpfe (wie --text). Deckend, ohne Mica und ohne Transparenz.
 */
const WINDOW_COLORS: Record<ResolvedTheme, { background: string; symbol: string }> = {
  dark: { background: '#1d1d22', symbol: '#ececf1' },
  light: { background: '#f3f3f6', symbol: '#1b1b1f' },
};

/**
 * Hinter den Fensterknöpfen, solange das Fenster einen entfernten Rechner zeigt (Ticket 65): die Farbe der Titelleiste
 * eines entfernten Rechners (wie --titlebar-remote), die Symbole wie --text.
 */
const REMOTE_TITLEBAR_COLORS: Record<ResolvedTheme, string> = {
  dark: '#0d3436',
  light: '#cfeee9',
};

/** Welches Design gilt: eine feste Wahl („Hell“, „Dunkel“), sonst das von Windows. */
export function resolveTheme(choice: Theme, systemDark: boolean): ResolvedTheme {
  if (choice !== 'system') return choice;
  return systemDark ? 'dark' : 'light';
}

/**
 * Fensterfarbe und Fensterknöpfe eines Designs, so wie BrowserWindow sie erwartet. Zeigt das Fenster einen entfernten
 * Rechner (`remote`, Ticket 65), stehen die Fensterknöpfe auf der Farbe seiner Titelleiste.
 */
export function windowChrome(theme: ResolvedTheme, remote = false) {
  const colors = WINDOW_COLORS[theme];
  return {
    backgroundColor: colors.background,
    titleBarOverlay: {
      color: remote ? REMOTE_TITLEBAR_COLORS[theme] : colors.background,
      symbolColor: colors.symbol,
      height: TITLEBAR_HEIGHT,
    },
  };
}

/** Der Teil von Electrons `nativeTheme`, den die Design-Quelle braucht. */
export interface SystemTheme {
  /** Ob dunkel gilt: das Design von Windows, ausser `themeSource` legt es fest. */
  readonly shouldUseDarkColors: boolean;
  themeSource: Theme;
  on(event: 'updated', listener: () => void): unknown;
}

/** Das geltende Design. Folgt Windows, bis eine feste Wahl es übersteuert. */
export interface ThemeSource {
  current(): ResolvedTheme;
  /**
   * Wahl aus den Einstellungen (Ticket 18): „system“ folgt Windows, „light“ und „dark“ legen fest.
   * Sie geht auch an Electron, damit native Dialoge und Menüs dasselbe Design zeigen. Die gleiche
   * Wahl noch einmal ändert nichts.
   */
  setChoice(choice: Theme): void;
  /** Meldet jeden Wechsel des geltenden Designs, nicht aber unveränderte Meldungen von Windows. */
  subscribe(listener: (theme: ResolvedTheme) => void): Unsubscribe;
}

export function createThemeSource(system: SystemTheme): ThemeSource {
  let choice: Theme = 'system';
  const resolve = (): ResolvedTheme => resolveTheme(choice, system.shouldUseDarkColors);
  let current = resolve();
  const listeners = new Set<(theme: ResolvedTheme) => void>();

  // Electron meldet „updated“ bei jedem Wechsel des Designs in Windows (auch bei anderen
  // Änderungen, etwa am Kontrast); weitergegeben wird nur ein echter Wechsel.
  const update = (): void => {
    const next = resolve();
    if (next === current) return;
    current = next;
    for (const listener of listeners) listener(next);
  };
  system.on('updated', update);

  return {
    current: () => current,
    setChoice(next) {
      if (next === choice) return;
      choice = next;
      system.themeSource = next;
      update();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** Der Teil eines BrowserWindow, den das Design nachzieht. */
export interface ThemedWindow {
  isDestroyed(): boolean;
  setBackgroundColor(color: string): void;
  setTitleBarOverlay(options: { color?: string; symbolColor?: string; height?: number }): void;
  webContents: { send(channel: string, ...args: unknown[]): void };
}

/**
 * Zieht bei jedem Wechsel des Designs das Fenster nach: Hintergrund, Farben der nativen Fensterknöpfe
 * und die Oberfläche (Design-Variablen und Terminal-Farbschema). Liefert die Abmeldung.
 * @param showsRemote ob das Fenster gerade einen entfernten Rechner zeigt (Ticket 65); ohne Angabe nie
 */
export function followTheme(win: ThemedWindow, source: ThemeSource, showsRemote: () => boolean = () => false): Unsubscribe {
  return source.subscribe((theme) => {
    if (win.isDestroyed()) return;
    const chrome = windowChrome(theme, showsRemote());
    win.setBackgroundColor(chrome.backgroundColor);
    win.setTitleBarOverlay(chrome.titleBarOverlay);
    win.webContents.send(IPC.themeChanged, theme);
  });
}

/**
 * Das Fenster zeigt einen entfernten Rechner bzw. wieder den eigenen (Ticket 65): Die Fensterknöpfe bekommen die Farbe
 * seiner Titelleiste bzw. wieder die des Fensters.
 */
export function showRemoteChrome(win: ThemedWindow, theme: ResolvedTheme, remote: boolean): void {
  if (win.isDestroyed()) return;
  win.setTitleBarOverlay(windowChrome(theme, remote).titleBarOverlay);
}

/** Woher die Design-Wahl kommt: die Einstellungen des Workspace-Kerns. */
export interface ThemeSettings {
  snapshot(): { settings: { theme: Theme } };
  subscribe(listener: (event: WorkspaceEvent) => void): Unsubscribe;
}

/**
 * Übernimmt die Design-Wahl aus den Einstellungen: sofort die gespeicherte, danach jede Änderung.
 * Vor dem Öffnen des Fensters aufrufen, damit es gleich in den richtigen Farben erscheint.
 */
export function followThemeSetting(source: ThemeSource, settings: ThemeSettings): Unsubscribe {
  source.setChoice(settings.snapshot().settings.theme);
  return settings.subscribe((event) => {
    if (event.type === 'settings') source.setChoice(event.settings.theme);
  });
}
