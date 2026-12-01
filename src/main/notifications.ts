// Port Benachrichtigungen (Ticket 47): Windows-Benachrichtigungen der Erinnerungen über `Notification` von Electron,
// ohne Knöpfe. Ein Klick meldet sich beim Aufgaben-Kern, der Kern schliesst die Benachrichtigung beim Quittieren. Im
// Testmodus zeigt der Port nichts und schreibt nur eine Zeile in die Ausgabe: Agenten erzeugen nie echte
// Benachrichtigungen. Dazu die App-Kennung, unter der Windows die Benachrichtigungen THub zuordnet.
//
// Lädt Electron nicht selbst; main.ts reicht `Notification` und `app` herein, wie `nativeTheme` an theme.ts.

import type { CloseNotification, NotificationContent, Notifications } from './workspace/ports';

/** App-Kennung der installierten THub: die `appId` des Installers (package.json, `build.appId`). */
export const PACKAGED_APP_ID = 'ch.custom.thub';
/**
 * App-Kennung im Entwicklungsstart (`npm start`): eine eigene, sonst ordnete Windows die Entwicklungs-THub in Taskleiste
 * und Infocenter der installierten zu.
 */
export const DEV_APP_ID = 'ch.custom.thub.dev';

/** Der Teil von Electrons `app`, den die App-Kennung braucht. */
export interface AppIdentity {
  readonly isPackaged: boolean;
  setAppUserModelId(id: string): void;
}

/**
 * Setzt die App-Kennung (AppUserModelID), unter der Windows Benachrichtigungen und Fenster THub zuordnet: in der
 * installierten THub die des Installers, damit sie zur Verknüpfung im Startmenü passt, im Entwicklungsstart eine eigene.
 * Liefert die gesetzte Kennung.
 */
export function setAppId(app: AppIdentity): string {
  const id = app.isPackaged ? PACKAGED_APP_ID : DEV_APP_ID;
  app.setAppUserModelId(id);
  return id;
}

/** Eine Benachrichtigung von Electron, soweit der Port sie braucht. */
export interface NativeNotification {
  on(event: 'click', listener: () => void): unknown;
  on(event: 'failed', listener: (event: unknown, error: string) => void): unknown;
  show(): void;
  close(): void;
}

/** Der Teil von Electrons `Notification`, den der Port braucht: Erzeugen und die Frage, ob Windows sie kann. */
export interface NotificationApi {
  new (options: { title: string; body: string }): NativeNotification;
  isSupported(): boolean;
}

/** Die Zeile in der Ausgabe, die im Testmodus statt einer Benachrichtigung erscheint. */
export function testModeLine(content: NotificationContent): string {
  return `Testmodus: Windows-Benachrichtigung „${content.title}“ – ${content.body}`;
}

/** Die Zeile in der Ausgabe, wenn der Kern im Testmodus eine Benachrichtigung schliesst. */
export function testModeCloseLine(content: NotificationContent): string {
  return `Testmodus: Windows-Benachrichtigung „${content.title}“ geschlossen`;
}

/**
 * Der Port für THub: im Testmodus (`THUB_TEST_HIDDEN=1`) nur eine Zeile in der Ausgabe, ohne je `Notification` zu
 * erzeugen; sonst echte Windows-Benachrichtigungen.
 */
export function createNotifications(options: {
  testMode: boolean;
  Notification: NotificationApi;
  log?: (line: string) => void;
  logError?: (message: string, err: unknown) => void;
}): Notifications {
  const log = options.log ?? console.log;
  if (options.testMode) return new TestModeNotifications(log);
  return new ElectronNotifications(options.Notification, options.logError ?? console.error);
}

/** Testmodus: schreibt Zeigen und Schliessen in die Ausgabe; ein Klick kommt nie. */
export class TestModeNotifications implements Notifications {
  constructor(private readonly log: (line: string) => void = console.log) {}

  show(content: NotificationContent): CloseNotification {
    this.log(testModeLine(content));
    let closed = false;
    return () => {
      if (closed) return;
      closed = true;
      this.log(testModeCloseLine(content));
    };
  }
}

/**
 * Echte Windows-Benachrichtigungen. Electron schliesst nur, was der laufende Prozess erzeugt hat; Benachrichtigungen aus
 * einem früheren Lauf bleiben im Infocenter. Unterdrückt Windows eine (etwa „Nicht stören“) oder scheitert sie, steht
 * das nur in der Ausgabe; der Hinweis in THub bleibt.
 */
export class ElectronNotifications implements Notifications {
  /** Gezeigte Benachrichtigungen, bis sie geschlossen sind: Ohne Verweis räumte sie die Speicherbereinigung samt Klick weg. */
  private readonly live = new Set<NativeNotification>();

  constructor(
    private readonly api: NotificationApi,
    private readonly logError: (message: string, err: unknown) => void = console.error,
  ) {}

  show(content: NotificationContent, clicked: () => void): CloseNotification {
    let notification: NativeNotification;
    try {
      if (!this.api.isSupported()) return () => {};
      notification = new this.api({ title: content.title, body: content.body });
      notification.on('click', () => {
        if (this.live.has(notification)) clicked();
      });
      notification.on('failed', (_event, error) => this.logError('Windows-Benachrichtigung gescheitert:', error));
      notification.show();
    } catch (err) {
      this.logError('Windows-Benachrichtigung konnte nicht gezeigt werden:', err);
      return () => {};
    }
    this.live.add(notification);
    return () => {
      if (!this.live.delete(notification)) return;
      try {
        notification.close();
      } catch (err) {
        this.logError('Windows-Benachrichtigung konnte nicht geschlossen werden:', err);
      }
    };
  }
}
