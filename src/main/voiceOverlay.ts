// Das kleine Anzeigefenster der Sprachaufnahme (Ticket 83): Läuft sie, während ein anderes Programm vorne ist, steht unten
// in der Mitte des Bildschirms mit der Maus, dass Claude zuhört. Es nimmt nie den Fokus, steht nicht in der Taskleiste und
// nicht in Alt+Tab und lässt Klicks durch. Im Testmodus entsteht es nie; was es zeigte, steht in der Ausgabe.
//
// Seine Seite (src/renderer/voice/) ist noch enger abgeschottet als das Hauptfenster: Sie hat gar keine Brücke zum
// Hauptprozess. Was sie zeigt, steht im Anker ihrer Adresse, und sie liest es nur als Text.

import type { BrowserWindow, BrowserWindowConstructorOptions, Screen } from 'electron';
import type { OverlayContent, VoiceOverlay } from './voiceKeys';

/** Grösse des Fensters, samt durchsichtigem Rand für den Schatten. */
export const OVERLAY_SIZE = { width: 520, height: 96 };
/** Abstand zum unteren Rand der Arbeitsfläche, also über der Taskleiste. */
const OVERLAY_BOTTOM = 24;

export function overlayWindowOptions(): BrowserWindowConstructorOptions {
  return {
    ...OVERLAY_SIZE,
    show: false,
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    // Nie den Fokus, nie in der Taskleiste; als Werkzeugfenster auch nicht in Alt+Tab.
    focusable: false,
    skipTaskbar: true,
    type: 'toolbar',
    alwaysOnTop: true,
    title: 'THub Sprachaufnahme',
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  };
}

/** Unten in der Mitte einer Arbeitsfläche. */
export function overlayPosition(area: { x: number; y: number; width: number; height: number }): { x: number; y: number } {
  return {
    x: Math.round(area.x + (area.width - OVERLAY_SIZE.width) / 2),
    y: Math.round(area.y + area.height - OVERLAY_SIZE.height - OVERLAY_BOTTOM),
  };
}

export function createVoiceOverlay(options: {
  testMode: boolean;
  /** Erzeugt das Fenster; im Testmodus nie aufgerufen. */
  createWindow: (options: BrowserWindowConstructorOptions) => BrowserWindow;
  screen: () => Pick<Screen, 'getCursorScreenPoint' | 'getDisplayNearestPoint'>;
  /** Pfad der Seite. */
  page: string;
  theme: () => string;
  log?: (line: string) => void;
  logError?: (message: string, err: unknown) => void;
}): VoiceOverlay {
  if (options.testMode) {
    const log = options.log ?? console.log;
    return { show: (content) => log(overlayTestLine(content)) };
  }
  const logError = options.logError ?? console.error;
  let win: BrowserWindow | null = null;
  return {
    show(content) {
      // Scheitert das Fenster, läuft die Aufnahme trotzdem.
      try {
        if (!content) {
          if (win && !win.isDestroyed()) win.hide();
          return;
        }
        if (!win || win.isDestroyed()) win = open(options.createWindow);
        void win.loadFile(options.page, { hash: overlayHash(content, options.theme()) }).catch(() => undefined);
        if (win.isVisible()) return;
        const screen = options.screen();
        const { x, y } = overlayPosition(screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea);
        win.setBounds({ x, y, ...OVERLAY_SIZE });
        win.showInactive();
      } catch (err) {
        logError('Das Anzeigefenster der Sprachaufnahme geht nicht auf:', err);
      }
    },
  };
}

export function overlayTestLine(content: OverlayContent | null): string {
  if (!content) return 'Testmodus: Anzeigefenster weg.';
  return `Testmodus: Anzeigefenster (${content.kind}) „${content.text}“${content.tab ? ` · ${content.tab}` : ''}`;
}

/** Was die Seite zeigt, im Anker ihrer Adresse; so braucht sie keine Schnittstelle. */
export function overlayHash(content: OverlayContent, theme: string): string {
  return encodeURIComponent(JSON.stringify({ ...content, theme }));
}

function open(createWindow: (options: BrowserWindowConstructorOptions) => BrowserWindow): BrowserWindow {
  const win = createWindow(overlayWindowOptions());
  win.setIgnoreMouseEvents(true);
  // Über Vollbild-Programmen und der Taskleiste.
  win.setAlwaysOnTop(true, 'screen-saver');
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  win.webContents.on('will-redirect', (event) => event.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  return win;
}
