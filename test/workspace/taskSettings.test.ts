import { describe, expect, it } from 'vitest';
import type { LoginItem } from '../../src/main/workspace/ports';
import type { Settings, ToastSnapshot } from '../../src/shared/types';
import { startWorkspace, type TestWorkspace, type TestWorkspaceOptions } from '../support/harness';
import { readPersistedState as readStateLikeThub031 } from './fixtures/schema-0.3.1';

// Einstellungen für Aufgaben (Ticket 48) im Workspace-Kern: „Erinnern ohne Uhrzeit um“ (`reminderTime`) verschiebt die
// Erinnerungen sofort, „Mit Windows starten“ (`openAtLogin`) geht an den aufzeichnenden Port Autostart. Der nachgemachte
// Eintrag überdauert Neustarts wie die Registry; beim Start gleicht der Kern ihn mit der Einstellung ab.

/** Lokaler Zeitpunkt im Dezember 2026. */
const at = (day: number, hours = 0, minutes = 0) => new Date(2026, 11, day, hours, minutes).getTime();

/** Mittwoch, 2. Dezember 2026, 08:00 Uhr (lokale Zeit). */
const NOW = at(2, 8, 0);

/** `aufgaben.json` mit einer offenen Aufgabe, Termin heute ohne Uhrzeit. */
const TASKS_TODAY = {
  version: 2,
  lists: [{ id: 'l1', name: 'Post', color: 'green', createdAt: 1 }],
  tasks: [
    {
      id: 't1',
      listId: 'l1',
      title: 'Formular ausfüllen',
      note: '',
      termine: ['2026-12-02'],
      frist: null,
      createdAt: 2,
      doneAt: null,
      acknowledged: { termine: [], frist: null },
    },
  ],
};

type ReminderToast = Extract<ToastSnapshot, { kind: 'reminder' }>;

function reminders(h: TestWorkspace): string[] {
  return h
    .snapshot()
    .toasts.filter((t): t is ReminderToast => t.kind === 'reminder')
    .map((t) => t.title);
}

/** Lässt die Uhr bis zu diesem Zeitpunkt laufen; alle Zeitgeber dazwischen laufen ab. */
function advanceTo(h: TestWorkspace, time: number): void {
  h.clock.advance(time - h.clock.now());
}

/** Ein gespeicherter Zustand der Version 2 mit diesen Einstellungen. */
function stateWith(settings: Partial<Record<keyof Settings, unknown>>) {
  return {
    version: 2,
    settings: { defaultCwd: '', ...settings },
    tabs: [{ id: 'a', name: 'A', nameIsManual: true, shellId: 'cmd', startCwd: 'C:\\Users\\tester' }],
    activeTabId: 'a',
  };
}

describe('Erinnern ohne Uhrzeit um (Ticket 48)', () => {
  function start(options: TestWorkspaceOptions = {}): TestWorkspace {
    return startWorkspace({ now: NOW, tasks: TASKS_TODAY, ...options });
  }

  it('ist ohne Einstellung 09:00; eine neue Zeit wird gespeichert, gemeldet und geht mit dem Stand der Aufgaben mit', () => {
    const h = start();
    expect(h.snapshot().settings.reminderTime).toBe('09:00');

    h.workspace.updateSettings({ reminderTime: '07:30' });

    expect(h.snapshot().settings.reminderTime).toBe('07:30');
    expect(h.storedState().settings.reminderTime).toBe('07:30');
    expect(h.eventsOfType('settings').at(-1)?.settings.reminderTime).toBe('07:30');
    expect(h.eventsOfType('tasks').at(-1)?.tasks.reminderTime).toBe('07:30');
  });

  it('verschiebt eine Erinnerung ohne Uhrzeit: Sie kommt zur neuen Zeit, nicht mehr um 09:00', () => {
    const h = start();

    h.workspace.updateSettings({ reminderTime: '10:30' });

    advanceTo(h, at(2, 9, 0));
    expect(reminders(h)).toEqual([]);
    advanceTo(h, at(2, 10, 29));
    expect(reminders(h)).toEqual([]);
    advanceTo(h, at(2, 10, 30));
    expect(reminders(h)).toEqual(['Formular ausfüllen']);
    expect(h.notifications.open().map((n) => n.title)).toEqual(['Aufgabe fällig']);
  });

  it('ist eine Erinnerung durch die neue Zeit schon fällig, kommt sie sofort', () => {
    const h = start();
    expect(reminders(h)).toEqual([]);

    h.workspace.updateSettings({ reminderTime: '07:45' });

    expect(reminders(h)).toEqual(['Formular ausfüllen']);
    expect(h.notifications.open().map((n) => n.body)).toEqual(['Formular ausfüllen · Post']);
  });

  it.each([
    ['eine Stunde über 23', '25:00'],
    ['ohne führende Null', '7:30'],
    ['mit Sekunden', '07:30:00'],
    ['leer', ''],
    ['eine Zahl', 730],
    ['null', null],
  ])('lehnt einen ungültigen Wert ab (%s): Die bisherige Zeit bleibt, ohne Ereignis', (_label, value) => {
    const h = start();
    h.workspace.updateSettings({ reminderTime: '07:30' });
    const events = h.events.length;

    h.workspace.updateSettings({ reminderTime: value as string });

    expect(h.snapshot().settings.reminderTime).toBe('07:30');
    expect(h.storedState().settings.reminderTime).toBe('07:30');
    expect(h.events.length).toBe(events);
  });

  it('ein ungültiger Wert neben einer gültigen Änderung: Nur die gültige gilt', () => {
    const h = start();
    h.workspace.updateSettings({ reminderTime: '07:30' });

    h.workspace.updateSettings({ reminderTime: 'morgens', theme: 'dark' });

    expect(h.snapshot().settings).toMatchObject({ reminderTime: '07:30', theme: 'dark' });
  });
});

describe('Mit Windows starten (Ticket 48)', () => {
  /** Ein Eintrag, der auf diese THub zeigt; im Task-Manager aktiviert. */
  const CURRENT: LoginItem = { current: true, enabled: true };

  it('ist ohne Einstellung aus; ohne Eintrag schreibt der Start nichts', () => {
    const h = startWorkspace();

    expect(h.snapshot().settings.openAtLogin).toBe(false);
    expect(h.autostart.writes).toEqual([]);
  });

  it('Einschalten setzt den Eintrag aktiviert, Ausschalten entfernt ihn; gespeichert und gemeldet', () => {
    const h = startWorkspace();

    h.workspace.updateSettings({ openAtLogin: true });

    expect(h.autostart.writes).toEqual([{ openAtLogin: true, enabled: true }]);
    expect(h.snapshot().settings.openAtLogin).toBe(true);
    expect(h.storedState().settings.openAtLogin).toBe(true);
    expect(h.eventsOfType('settings').at(-1)?.settings.openAtLogin).toBe(true);

    h.workspace.updateSettings({ openAtLogin: false });

    expect(h.autostart.writes).toEqual([{ openAtLogin: true, enabled: true }, { openAtLogin: false }]);
    expect(h.autostart.entry).toBeNull();
    expect(h.storedState().settings.openAtLogin).toBe(false);
  });

  it('nur eine Änderung geht an den Port: dieselbe Einstellung noch einmal und andere Einstellungen schreiben nichts', () => {
    const h = startWorkspace();
    h.workspace.updateSettings({ openAtLogin: true });

    h.workspace.updateSettings({ openAtLogin: true });
    h.workspace.updateSettings({ theme: 'dark', reminderTime: '08:15' });

    expect(h.autostart.writes).toHaveLength(1);
  });

  it.each([
    ['Text', 'ja'],
    ['Zahl', 1],
    ['null', null],
  ])('ein unbrauchbarer Wert (%s) ändert nichts', (_label, value) => {
    const h = startWorkspace();
    h.workspace.updateSettings({ openAtLogin: true });

    h.workspace.updateSettings({ openAtLogin: value as unknown as boolean });

    expect(h.snapshot().settings.openAtLogin).toBe(true);
    expect(h.autostart.writes).toHaveLength(1);
  });

  it('Aus- und wieder Einschalten in THub aktiviert auch einen Eintrag, den der Nutzer im Task-Manager deaktiviert hatte', () => {
    const h = startWorkspace({ state: stateWith({ openAtLogin: true }), autostart: { current: true, enabled: false } });

    h.workspace.updateSettings({ openAtLogin: false });
    h.workspace.updateSettings({ openAtLogin: true });

    expect(h.autostart.writes).toEqual([{ openAtLogin: false }, { openAtLogin: true, enabled: true }]);
    expect(h.autostart.entry).toEqual(CURRENT);
  });

  describe('Abgleich beim Start: Die Einstellung gilt, geschrieben wird nur, wenn der Eintrag abweicht', () => {
    it('eingeschaltet, der Eintrag fehlt: setzt ihn aktiviert', () => {
      const h = startWorkspace({ state: stateWith({ openAtLogin: true }), autostart: null });

      expect(h.autostart.writes).toEqual([{ openAtLogin: true, enabled: true }]);
    });

    it('eingeschaltet, der Eintrag stimmt: schreibt nichts', () => {
      const h = startWorkspace({ state: stateWith({ openAtLogin: true }), autostart: CURRENT });

      expect(h.autostart.writes).toEqual([]);
    });

    it('eingeschaltet, im Task-Manager deaktiviert: schreibt nichts, der Eintrag bleibt deaktiviert', () => {
      const h = startWorkspace({ state: stateWith({ openAtLogin: true }), autostart: { current: true, enabled: false } });

      expect(h.autostart.writes).toEqual([]);
      expect(h.autostart.entry).toEqual({ current: true, enabled: false });
      expect(h.snapshot().settings.openAtLogin).toBe(true);
    });

    it.each([
      ['aktiviert', true],
      ['im Task-Manager deaktiviert', false],
    ])('eingeschaltet, anderer Pfad nach einer Neuinstallation (%s): schreibt ihn neu und lässt ihn, wie er war', (_l, enabled) => {
      const h = startWorkspace({ state: stateWith({ openAtLogin: true }), autostart: { current: false, enabled } });

      expect(h.autostart.writes).toEqual([{ openAtLogin: true, enabled }]);
    });

    it.each([
      ['aktiviert', CURRENT],
      ['im Task-Manager deaktiviert', { current: true, enabled: false }],
      ['mit anderem Pfad', { current: false, enabled: true }],
    ])('ausgeschaltet, der Eintrag ist da (%s): entfernt ihn', (_label, entry) => {
      const h = startWorkspace({ state: stateWith({ openAtLogin: false }), autostart: entry });

      expect(h.autostart.writes).toEqual([{ openAtLogin: false }]);
      expect(h.autostart.entry).toBeNull();
    });

    it('ausgeschaltet, kein Eintrag: schreibt nichts', () => {
      const h = startWorkspace({ state: stateWith({ openAtLogin: false }) });

      expect(h.autostart.writes).toEqual([]);
    });

    it('nach einem Neustart stimmt der Eintrag aus dem letzten Lauf: kein weiteres Schreiben', async () => {
      const h = startWorkspace();
      h.workspace.updateSettings({ openAtLogin: true });

      await h.restart();

      expect(h.snapshot().settings.openAtLogin).toBe(true);
      expect(h.autostart.writes).toEqual([{ openAtLogin: true, enabled: true }]);
    });

    it('ein im Task-Manager deaktivierter Eintrag bleibt über Neustarts deaktiviert; erst ein neues Einschalten in THub aktiviert ihn', async () => {
      const h = startWorkspace();
      h.workspace.updateSettings({ openAtLogin: true });
      // Der Nutzer deaktiviert THub im Task-Manager unter „Autostart“.
      h.autostart.entry = { current: true, enabled: false };

      await h.restart();
      await h.restart();

      expect(h.autostart.writes).toHaveLength(1);
      expect(h.autostart.entry).toEqual({ current: true, enabled: false });

      h.workspace.updateSettings({ openAtLogin: false });
      h.workspace.updateSettings({ openAtLogin: true });

      expect(h.autostart.entry).toEqual(CURRENT);
    });

    it('lässt sich der Eintrag beim Start nicht lesen, schreibt der Kern nicht blind, und THub startet wie sonst', async () => {
      const h = startWorkspace();
      h.workspace.updateSettings({ openAtLogin: true });
      h.autostart.entry = { current: true, enabled: false };
      h.autostart.readError = new Error('Registry nicht lesbar');

      await h.restart();

      expect(h.autostart.writes).toHaveLength(1);
      expect(h.autostart.entry).toEqual({ current: true, enabled: false });
      expect(h.tabs()).toHaveLength(1);
    });

    it('scheitert das Schreiben, bleibt die Einstellung gespeichert und THub läuft weiter', () => {
      const h = startWorkspace();
      h.autostart.writeError = new Error('Zugriff verweigert');

      h.workspace.updateSettings({ openAtLogin: true });

      expect(h.storedState().settings.openAtLogin).toBe(true);
      h.workspace.updateSettings({ theme: 'dark' });
      expect(h.snapshot().settings.theme).toBe('dark');
    });
  });
});

describe('Speichern der beiden Einstellungen (Ticket 48)', () => {
  it('beide überstehen einen Neustart', async () => {
    const h = startWorkspace();
    h.workspace.updateSettings({ reminderTime: '07:30', openAtLogin: true });

    await h.restart();

    expect(h.snapshot().settings).toMatchObject({ reminderTime: '07:30', openAtLogin: true });
  });

  it('werden tolerant gelesen: fehlt „Mit Windows starten“ oder ist es unbrauchbar, ist es aus', () => {
    expect(startWorkspace({ state: stateWith({}) }).snapshot().settings.openAtLogin).toBe(false);
    expect(startWorkspace({ state: stateWith({ openAtLogin: 'ja' }) }).snapshot().settings.openAtLogin).toBe(false);
    expect(startWorkspace({ state: stateWith({ openAtLogin: true }) }).snapshot().settings.openAtLogin).toBe(true);
  });

  it('eine ältere THub (0.3.1) liest den Zustand weiter und übergeht die neuen Felder', () => {
    const h = startWorkspace();
    const tab = h.activeTab()!.id;
    h.workspace.updateSettings({ reminderTime: '07:30', openAtLogin: true, theme: 'dark' });
    const stored = h.storedState();
    expect(stored.settings).toMatchObject({ reminderTime: '07:30', openAtLogin: true });

    // Der Leser von THub 0.3.1, unverändert: Unbekannte Felder übergeht er.
    const old = readStateLikeThub031(JSON.parse(JSON.stringify(stored)), { homeDir: 'C:\\Users\\tester', defaultShellId: 'pwsh' });

    expect(old.migrated).toBe(false);
    expect(old.state.tabs.map((t) => t.id)).toEqual([tab]);
    expect(old.state.settings.theme).toBe('dark');
    expect(old.state.settings).not.toHaveProperty('openAtLogin');
    expect(old.state.settings).not.toHaveProperty('reminderTime');
  });
});
