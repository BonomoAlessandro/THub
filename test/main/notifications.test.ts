import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import {
  createNotifications,
  DEV_APP_ID,
  ElectronNotifications,
  PACKAGED_APP_ID,
  setAppId,
  TestModeNotifications,
  type NativeNotification,
  type NotificationApi,
} from '../../src/main/notifications';

// Port Benachrichtigungen im Hauptprozess (Ticket 47), mit nachgemachtem `Notification` und `app` von Electron: Zeigen,
// Schliessen, Klick-Meldung, die App-Kennung und der Testmodus, der nie eine echte Benachrichtigung erzeugt.

/** Eine nachgemachte Benachrichtigung von Electron: zeichnet Zeigen und Schliessen auf, Klick und Fehler einspeisbar. */
class FakeNative implements NativeNotification {
  shown = false;
  closed = false;
  // Electron ruft die Zuhörer je Ereignis mit eigenen Argumenten.
  private readonly listeners = new Map<string, (...args: any[]) => void>();

  constructor(readonly options: { title: string; body: string }) {}

  on(event: string, listener: (...args: any[]) => void): this {
    this.listeners.set(event, listener);
    return this;
  }

  show(): void {
    this.shown = true;
  }

  close(): void {
    this.closed = true;
  }

  emit(event: 'click' | 'failed', ...args: unknown[]): void {
    this.listeners.get(event)?.(...args);
  }
}

/** Nachgemachtes `Notification`: jede erzeugte Benachrichtigung in `created`. */
function fakeApi(supported = true) {
  const created: FakeNative[] = [];
  const Api = class extends FakeNative {
    constructor(options: { title: string; body: string }) {
      super(options);
      created.push(this);
    }
    static isSupported(): boolean {
      return supported;
    }
  };
  return { Api: Api as unknown as NotificationApi, created };
}

/** Ein `Notification`, das jeder Versuch, es zu benutzen, laut scheitern lässt. */
function forbiddenApi() {
  const calls: string[] = [];
  const Api = class {
    constructor() {
      calls.push('new');
      throw new Error('Im Testmodus darf keine echte Benachrichtigung entstehen');
    }
    static isSupported(): boolean {
      calls.push('isSupported');
      return true;
    }
  };
  return { Api: Api as unknown as NotificationApi, calls };
}

const CONTENT = { title: 'Aufgabe fällig', body: 'Installer testen · THub' };

describe('Port Benachrichtigungen: Windows-Benachrichtigung', () => {
  it('zeigt Titel und Text, ohne Knöpfe', () => {
    const { Api, created } = fakeApi();
    const port = new ElectronNotifications(Api);

    port.show(CONTENT, () => {});

    expect(created).toHaveLength(1);
    expect(created[0].options).toEqual({ title: 'Aufgabe fällig', body: 'Installer testen · THub' });
    expect(created[0].shown).toBe(true);
  });

  it('meldet einen Klick an den Kern', () => {
    const { Api, created } = fakeApi();
    const clicked = vi.fn();
    new ElectronNotifications(Api).show(CONTENT, clicked);

    created[0].emit('click');

    expect(clicked).toHaveBeenCalledTimes(1);
  });

  it('schliesst sie auf Wunsch des Kerns, einmal; danach kommt kein Klick mehr an', () => {
    const { Api, created } = fakeApi();
    const clicked = vi.fn();
    const close = new ElectronNotifications(Api).show(CONTENT, clicked);

    close();
    close();
    created[0].emit('click');

    expect(created[0].closed).toBe(true);
    expect(clicked).not.toHaveBeenCalled();
  });

  it('kann Windows keine Benachrichtigungen, zeigt sie nichts und meldet keinen Fehler', () => {
    const { Api, created } = fakeApi(false);

    const close = new ElectronNotifications(Api).show(CONTENT, () => {});
    close();

    expect(created).toEqual([]);
  });

  it('scheitert sie (etwa „Nicht stören“), steht das nur in der Ausgabe', () => {
    const { Api, created } = fakeApi();
    const errors: unknown[] = [];
    new ElectronNotifications(Api, (_message, err) => errors.push(err)).show(CONTENT, () => {});

    created[0].emit('failed', {}, 'Toast unterdrückt');

    expect(errors).toEqual(['Toast unterdrückt']);
  });

  it('wirft das Erzeugen, meldet der Port keinen Fehler an den Kern', () => {
    const { Api } = forbiddenApi();
    const errors: unknown[] = [];

    const close = new ElectronNotifications(Api, (_message, err) => errors.push(err)).show(CONTENT, () => {});
    close();

    expect(errors).toHaveLength(1);
  });
});

describe('Port Benachrichtigungen: Testmodus', () => {
  it('schreibt nur eine Zeile in die Ausgabe, beim Schliessen eine zweite; nie entsteht eine echte Benachrichtigung', () => {
    const { Api, calls } = forbiddenApi();
    const lines: string[] = [];
    const port = createNotifications({ testMode: true, Notification: Api, log: (line) => lines.push(line) });

    const close = port.show(CONTENT, () => {});
    close();
    close();

    expect(calls).toEqual([]);
    expect(lines).toEqual([
      'Testmodus: Windows-Benachrichtigung „Aufgabe fällig“ – Installer testen · THub',
      'Testmodus: Windows-Benachrichtigung „Aufgabe fällig“ geschlossen',
    ]);
  });

  it('der Testmodus des Ports ist eine eigene Klasse ohne Electron', () => {
    const lines: string[] = [];

    new TestModeNotifications((line) => lines.push(line)).show({ title: '5 Aufgaben fällig', body: 'A, B, C und 2 weitere' });

    expect(lines).toEqual(['Testmodus: Windows-Benachrichtigung „5 Aufgaben fällig“ – A, B, C und 2 weitere']);
  });

  it('ohne Testmodus echte Benachrichtigungen', () => {
    const { Api, created } = fakeApi();

    createNotifications({ testMode: false, Notification: Api }).show(CONTENT, () => {});

    expect(created).toHaveLength(1);
  });
});

describe('App-Kennung', () => {
  it('installiert die Kennung des Installers (`build.appId`)', () => {
    const setAppUserModelId = vi.fn();
    const appId = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).build.appId;

    expect(setAppId({ isPackaged: true, setAppUserModelId })).toBe(PACKAGED_APP_ID);
    expect(setAppUserModelId).toHaveBeenCalledWith(appId);
    expect(PACKAGED_APP_ID).toBe('ch.custom.thub');
  });

  it('im Entwicklungsstart eine eigene, damit Windows sie nicht der installierten THub zuordnet', () => {
    const setAppUserModelId = vi.fn();

    setAppId({ isPackaged: false, setAppUserModelId });

    expect(setAppUserModelId).toHaveBeenCalledWith('ch.custom.thub.dev');
    expect(DEV_APP_ID).toBe('ch.custom.thub.dev');
  });
});
