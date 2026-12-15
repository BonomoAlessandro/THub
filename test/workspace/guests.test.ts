import { describe, expect, it, vi } from 'vitest';
import { LOCAL_SIDE, type SideId } from '../../src/main/workspace/workspace';
import { barEntries } from '../../src/shared/barEntries';
import type { TabSnapshot, ToastSnapshot, WorkspaceEvent } from '../../src/shared/types';
import { ClaudeTab } from '../support/claudeTab';
import { settle, startWorkspace, startWorkspaceWithApi, TEST_SHELLS, type TestWorkspace } from '../support/harness';

// Gäste als Seiten am Workspace-Kern (Ticket 61), direkt angemeldet, ohne Netz: Befehle zählen nur von der steuernden
// Seite; Übernehmen, Zurückholen und Entziehen; Grössen je Seite; was der Kern für den eigenen Rechner zurückhält; der
// Aufgaben-Tab, der nur dem eigenen Rechner gehört; „angeschaut“; Verlauf; Handlungen, die die Steuerung zurückholen.

const HOME = 'C:\\Users\\anna';
const WEB = 'C:\\kunde\\web';
const API = 'C:\\kunde\\api';
const DB = 'C:\\kunde\\db';
const LOCAL = { cols: 120, rows: 30 };
const GUEST = { cols: 100, rows: 40 };
const HISTORY_SAVE_INTERVAL_MS = 30_000;

/** Ein Gast, direkt am Kern angemeldet: Er zeichnet auf, was er bekommt, und schickt Befehle mit seiner Kennung. */
class Guest {
  readonly events: WorkspaceEvent[] = [];

  constructor(
    private readonly h: TestWorkspace,
    readonly id: string,
    readonly name: string,
  ) {}

  connect(): this {
    this.h.workspace.connectGuest({ id: this.id, name: this.name }, (event) => this.events.push(event));
    return this;
  }

  disconnect(): void {
    this.h.workspace.disconnectGuest(this.id);
  }

  window(foreground: boolean, showsHost: boolean): void {
    this.h.workspace.guestWindow(this.id, { foreground, showsHost });
  }

  take(): void {
    this.h.workspace.takeControl(this.id);
  }

  /** Wie die Oberfläche des Gasts: Jede Ansicht ausser der des Aufgaben-Tabs meldet „bereit“ mit seiner Grösse. */
  showAllViews(): void {
    for (const tab of this.h.tabs()) {
      if (!tab.special && !tab.paused) this.h.workspace.viewReady(tab.id, GUEST.cols, GUEST.rows, this.id);
    }
  }

  eventsOfType<T extends WorkspaceEvent['type']>(type: T): Extract<WorkspaceEvent, { type: T }>[] {
    return this.events.filter((e): e is Extract<WorkspaceEvent, { type: T }> => e.type === type);
  }
}

/** Die Leiste: A, B und die Gruppe G mit C und D; der eigene Rechner zeigt A, ein Gast ist angemeldet und zeigt ihn. */
interface Scene {
  h: TestWorkspace;
  guest: Guest;
  a: string;
  b: string;
  c: string;
  d: string;
  group: string;
}

function scene(h: TestWorkspace = startWorkspace({ homeDir: HOME, directories: [WEB, API, DB] })): Scene {
  const a = h.activeTab()!.id;
  const b = h.workspace.createTab({ cwd: WEB });
  const c = h.workspace.createTab({ cwd: API });
  const d = h.workspace.createTab({ cwd: DB });
  const group = h.workspace.createGroup(c);
  h.workspace.moveTabToGroup(d, group);
  h.workspace.activateTab(a);
  localViews(h);
  h.workspace.windowForeground(true);
  const guest = new Guest(h, 'notebook', 'Notebook').connect();
  guest.window(true, true);
  guest.showAllViews();
  return { h, guest, a, b, c, d, group };
}

/** Wie die Oberfläche des eigenen Rechners: Jede Ansicht ausser denen pausierter Tabs meldet „bereit“. */
function localViews(h: TestWorkspace): void {
  for (const tab of h.tabs()) if (!tab.paused) h.workspace.viewReady(tab.id, LOCAL.cols, LOCAL.rows);
}

function ids(h: TestWorkspace): string[] {
  return h.tabs().map((t) => t.id);
}

function tabOf(h: TestWorkspace, tabId: string): TabSnapshot {
  const tab = h.tabs().find((t) => t.id === tabId);
  if (!tab) throw new Error(`Kein Tab ${tabId}`);
  return tab;
}

function shared(h: TestWorkspace): string | null {
  return h.snapshot().sharedActiveTabId;
}

/** Alles, was ein Befehl ändern könnte: Zustand, Gespeichertes, Terminal-Backend und die Ereignisse an beide Seiten. */
function fingerprint(h: TestWorkspace, guest: Guest): string {
  return JSON.stringify({
    snapshot: h.snapshot(),
    stored: h.storedState(),
    closed: h.workspace.closedTabs(),
    histories: h.tabs().map((t) => h.storedHistory(t.id)),
    starts: h.terminal.starts,
    writes: h.terminal.writes,
    resizes: h.terminal.resizes,
    kills: h.terminal.kills,
    localEvents: h.events.length,
    guestEvents: guest.events.length,
  });
}

/** Ein Befehl zu Tabs oder Gruppen, mit der Wirkung, die er von der steuernden Seite hat. */
interface CommandCase {
  name: string;
  /** Vorbereitung am eigenen Rechner, solange er noch steuert. */
  prepare?: (s: Scene) => void;
  run: (s: Scene, side: SideId) => unknown;
  effect: (s: Scene, result: unknown) => void;
}

const TAB_AND_GROUP_COMMANDS: CommandCase[] = [
  {
    name: 'createTab',
    run: (s, side) => s.h.workspace.createTab({ cwd: WEB }, side),
    effect: (s, id) => {
      expect(ids(s.h).at(-1)).toBe(id);
      expect(shared(s.h)).toBe(id);
    },
  },
  {
    name: 'duplicateTab',
    run: (s, side) => s.h.workspace.duplicateTab(s.b, side),
    effect: (s, id) => expect(ids(s.h)).toEqual([s.a, s.b, id, s.c, s.d]),
  },
  {
    name: 'renameTab',
    run: (s, side) => s.h.workspace.renameTab(s.b, 'Build', side),
    effect: (s) => expect(tabOf(s.h, s.b).name).toBe('Build'),
  },
  {
    name: 'moveTab',
    run: (s, side) => s.h.workspace.moveTab(s.b, 0, side),
    effect: (s) => expect(ids(s.h)).toEqual([s.b, s.a, s.c, s.d]),
  },
  {
    name: 'activateTab',
    run: (s, side) => s.h.workspace.activateTab(s.b, side),
    effect: (s) => expect(shared(s.h)).toBe(s.b),
  },
  {
    name: 'activateRelativeTab',
    run: (s, side) => s.h.workspace.activateRelativeTab(1, side),
    effect: (s) => expect(shared(s.h)).toBe(s.b),
  },
  {
    name: 'activateTabAt',
    run: (s, side) => s.h.workspace.activateTabAt(2, side),
    effect: (s) => expect(shared(s.h)).toBe(s.h.snapshot().groups[0].selectedTabId),
  },
  {
    name: 'requestClose',
    run: (s, side) => s.h.workspace.requestClose([s.b], side),
    effect: (s) => expect(ids(s.h)).toEqual([s.a, s.c, s.d]),
  },
  {
    name: 'closeOtherTabs',
    run: (s, side) => s.h.workspace.closeOtherTabs(s.a, side),
    effect: (s) => expect(ids(s.h)).toEqual([s.a]),
  },
  {
    name: 'closeTabs',
    run: (s, side) => s.h.workspace.closeTabs([s.b, s.c], side),
    effect: (s) => expect(ids(s.h)).toEqual([s.a, s.d]),
  },
  {
    name: 'closeTab',
    run: (s, side) => s.h.workspace.closeTab(s.b, side),
    effect: (s) => expect(ids(s.h)).toEqual([s.a, s.c, s.d]),
  },
  {
    name: 'reopenClosedTab',
    prepare: (s) => s.h.workspace.closeTab(s.b),
    run: (s, side) => s.h.workspace.reopenClosedTab(undefined, side),
    effect: (s, id) => {
      expect(id).toBe(s.b);
      expect(ids(s.h)).toEqual([s.a, s.b, s.c, s.d]);
      expect(shared(s.h)).toBe(s.b);
    },
  },
  {
    name: 'createGroup',
    run: (s, side) => s.h.workspace.createGroup(s.b, side),
    effect: (s, group) => {
      expect(tabOf(s.h, s.b).groupId).toBe(group);
      // Ins Umbenennen geht nur die Seite, die die Gruppe angelegt hat.
      expect(s.guest.eventsOfType('groupCreated')).toEqual([{ type: 'groupCreated', groupId: group }]);
      expect(s.h.eventsOfType('groupCreated').map((e) => e.groupId)).not.toContain(group);
    },
  },
  {
    name: 'moveTabToGroup',
    run: (s, side) => s.h.workspace.moveTabToGroup(s.b, s.group, undefined, side),
    effect: (s) => expect(tabOf(s.h, s.b).groupId).toBe(s.group),
  },
  {
    // Ticket 76: in der Liste der Gruppe umsortieren.
    name: 'moveTabToGroup mit Stelle',
    run: (s, side) => s.h.workspace.moveTabToGroup(s.d, s.group, 0, side),
    effect: (s) => expect(ids(s.h)).toEqual([s.a, s.b, s.d, s.c]),
  },
  {
    name: 'removeTabFromGroup',
    run: (s, side) => s.h.workspace.removeTabFromGroup(s.d, undefined, side),
    effect: (s) => expect(tabOf(s.h, s.d)).not.toHaveProperty('groupId'),
  },
  {
    // Ticket 76: aus der Liste an eine Stelle der Leiste.
    name: 'removeTabFromGroup mit Stelle',
    run: (s, side) => s.h.workspace.removeTabFromGroup(s.d, 0, side),
    effect: (s) => {
      expect(ids(s.h)).toEqual([s.d, s.a, s.b, s.c]);
      expect(tabOf(s.h, s.d)).not.toHaveProperty('groupId');
    },
  },
  {
    // Ticket 76: Gruppe aus zwei Tabs; ins Umbenennen geht nur die Seite, die sie gebildet hat.
    name: 'groupTabs',
    run: (s, side) => s.h.workspace.groupTabs(s.a, s.b, side),
    effect: (s, group) => {
      expect(tabOf(s.h, s.a).groupId).toBe(group);
      expect(tabOf(s.h, s.b).groupId).toBe(group);
      expect(s.guest.eventsOfType('groupCreated')).toEqual([{ type: 'groupCreated', groupId: group }]);
      expect(s.h.eventsOfType('groupCreated').map((e) => e.groupId)).not.toContain(group);
    },
  },
  {
    name: 'renameGroup',
    run: (s, side) => s.h.workspace.renameGroup(s.group, 'Kunde', side),
    effect: (s) => expect(s.h.snapshot().groups[0].name).toBe('Kunde'),
  },
  {
    name: 'moveGroup',
    run: (s, side) => s.h.workspace.moveGroup(s.group, 0, side),
    effect: (s) => expect(ids(s.h)).toEqual([s.c, s.d, s.a, s.b]),
  },
  {
    name: 'dissolveGroup',
    run: (s, side) => s.h.workspace.dissolveGroup(s.group, side),
    effect: (s) => expect(s.h.snapshot().groups).toEqual([]),
  },
  {
    name: 'closeGroup',
    run: (s, side) => s.h.workspace.closeGroup(s.group, side),
    effect: (s) => expect(ids(s.h)).toEqual([s.a, s.b]),
  },
  {
    name: 'newTabInGroup',
    run: (s, side) => s.h.workspace.newTabInGroup(s.group, side),
    effect: (s, id) => {
      expect(ids(s.h)).toEqual([s.a, s.b, s.c, s.d, id]);
      expect(tabOf(s.h, id as string).groupId).toBe(s.group);
    },
  },
];

describe('Gäste als Seiten (Ticket 61)', () => {
  describe.each(TAB_AND_GROUP_COMMANDS)('$name', ({ prepare, run, effect }) => {
    it('vom steuernden Gast: wirkt', () => {
      const s = scene();
      prepare?.(s);
      s.guest.take();

      effect(s, run(s, s.guest.id));
    });

    it('vom zuschauenden Gast: ohne Wirkung', () => {
      const s = scene();
      prepare?.(s);
      const before = fingerprint(s.h, s.guest);

      const result = run(s, s.guest.id);

      expect(fingerprint(s.h, s.guest)).toBe(before);
      expect([undefined, '']).toContain(result);
    });

    it('vom zuschauenden eigenen Rechner: ohne Wirkung', () => {
      const s = scene();
      prepare?.(s);
      s.guest.take();
      const before = fingerprint(s.h, s.guest);

      const result = run(s, LOCAL_SIDE);

      expect(fingerprint(s.h, s.guest)).toBe(before);
      expect([undefined, '']).toContain(result);
    });
  });

  describe('Terminals', () => {
    it('ein neuer Tab startet mit „bereit“ der steuernden Seite, in ihrer Grösse; der Zuschauer startet nichts', () => {
      const s = scene();
      s.guest.take();
      const tab = s.h.workspace.createTab({}, s.guest.id);

      s.h.workspace.viewReady(tab, LOCAL.cols, LOCAL.rows);
      expect(s.h.terminal.startsFor(tab)).toEqual([]);

      s.h.workspace.viewReady(tab, GUEST.cols, GUEST.rows, s.guest.id);
      expect(s.h.terminal.startsFor(tab).map((x) => [x.order.cols, x.order.rows])).toEqual([[GUEST.cols, GUEST.rows]]);
    });

    it('„bereit“ des zuschauenden Gasts startet nichts; die Shell startet mit dem eigenen Rechner', () => {
      const s = scene();
      const tab = s.h.workspace.createTab();

      s.h.workspace.viewReady(tab, GUEST.cols, GUEST.rows, s.guest.id);
      expect(s.h.terminal.startsFor(tab)).toEqual([]);

      s.h.workspace.viewReady(tab, LOCAL.cols, LOCAL.rows);
      expect(s.h.terminal.startsFor(tab).map((x) => [x.order.cols, x.order.rows])).toEqual([[LOCAL.cols, LOCAL.rows]]);
    });

    it('Grösse, Eingabe und Neustart zählen nur von der steuernden Seite', () => {
      const s = scene();
      const { h, a, guest } = s;
      guest.take();
      h.terminal.resizes.length = 0;

      h.workspace.resizeTab(a, 130, 35);
      h.workspace.writeToTab(a, 'lokal');
      expect(h.terminal.resizes).toEqual([]);
      expect(h.terminal.writes).toEqual([]);

      h.workspace.resizeTab(a, 90, 20, guest.id);
      h.workspace.writeToTab(a, 'gast', guest.id);
      expect(h.terminal.resizes).toEqual([{ tabId: a, cols: 90, rows: 20 }]);
      expect(h.terminal.writes).toEqual([{ tabId: a, data: 'gast' }]);

      h.terminal.exit(a, 0);
      h.workspace.restartTab(a);
      expect(h.terminal.startsFor(a)).toHaveLength(1);
      h.workspace.restartTab(a, guest.id);
      expect(h.terminal.startsFor(a).map((x) => [x.order.cols, x.order.rows])).toEqual([
        [LOCAL.cols, LOCAL.rows],
        [90, 20],
      ]);
    });

    it('vom zuschauenden Gast: Grösse, Eingabe und Neustart ohne Wirkung', () => {
      const s = scene();
      const { h, a, guest } = s;
      h.terminal.exit(a, 0);
      const before = fingerprint(h, guest);

      h.workspace.resizeTab(a, 90, 20, guest.id);
      h.workspace.writeToTab(a, 'gast', guest.id);
      h.workspace.restartTab(a, guest.id);

      expect(h.terminal.startsFor(a)).toHaveLength(1);
      expect(fingerprint(h, guest)).toBe(before);
    });

    describe('Konto eines Tabs wechseln', () => {
      /** Ein pausierter Claude-Tab nach einem Neustart und ein weiteres Claude-Konto „Privat“ (`k1`). */
      function pausedClaude(): Scene & { paused: string } {
        const h = startWorkspace({
          homeDir: HOME,
          directories: [WEB, API, DB],
          state: {
            version: 2,
            settings: {
              claudeAccounts: { extra: [{ id: 'k1', name: 'Privat', createdAt: 0 }], lastNumber: 1 },
            },
            tabs: [
              {
                id: 'p',
                name: 'proj',
                shellId: 'pwsh',
                startCwd: WEB,
                claude: { sessionId: 's1', cwd: WEB, confirmed: true, hadPrompt: true },
              },
              { id: 'x', name: 'x', shellId: 'pwsh', startCwd: HOME },
            ],
            activeTabId: 'x',
          },
        });
        return { ...scene(h), paused: 'p' };
      }

      it('vom steuernden Gast: gilt', () => {
        const s = pausedClaude();
        s.guest.take();

        s.h.workspace.accountSwitch(s.paused, 'k1', s.guest.id);

        expect(tabOf(s.h, s.paused)).toMatchObject({ chosenAccountId: 'k1', kind: 'terminal' });
      });

      it.each([
        ['vom zuschauenden Gast', false],
        ['vom zuschauenden eigenen Rechner', true],
      ])('%s: ohne Wirkung', (_label, guestControls) => {
        const s = pausedClaude();
        if (guestControls) s.guest.take();
        const before = fingerprint(s.h, s.guest);

        s.h.workspace.accountSwitch(s.paused, 'k1', guestControls ? LOCAL_SIDE : s.guest.id);

        expect(fingerprint(s.h, s.guest)).toBe(before);
      });
    });
  });

  describe('Steuerung', () => {
    it('anfangs und nach einem Neustart steuert der eigene Rechner; Anmelden übernimmt nicht', async () => {
      const s = scene();
      expect(s.h.workspace.controller()).toEqual({ side: 'local' });
      expect(s.h.snapshot().controller).toEqual({ side: 'local' });

      s.guest.take();
      await s.h.restart();

      expect(s.h.snapshot().controller).toEqual({ side: 'local' });
      new Guest(s.h, 'notebook', 'Notebook').connect();
      expect(s.h.workspace.controller()).toEqual({ side: 'local' });
    });

    it('Übernehmen, Zurückholen und Entziehen melden den Wechsel allen Seiten', () => {
      const s = scene();
      const { h, guest } = s;
      const notebook = { side: 'guest', guestId: guest.id, name: 'Notebook' };

      guest.take();
      expect(h.workspace.controller()).toEqual(notebook);
      expect(h.eventsOfType('control').map((e) => e.controller)).toEqual([notebook]);
      expect(guest.eventsOfType('control').map((e) => e.controller)).toEqual([notebook]);

      h.workspace.reclaimControl();
      expect(h.workspace.controller()).toEqual({ side: 'local' });

      guest.take();
      h.workspace.revokeControl('anderer');
      expect(h.workspace.controller()).toEqual(notebook);
      h.workspace.revokeControl(guest.id);
      expect(h.workspace.controller()).toEqual({ side: 'local' });

      expect(guest.eventsOfType('control').map((e) => e.controller)).toEqual([
        notebook,
        { side: 'local' },
        notebook,
        { side: 'local' },
      ]);
      expect(h.eventsOfType('control')).toHaveLength(4);
    });

    it('ohne Wechsel kein Ereignis; ein unbekannter oder abgemeldeter Gast übernimmt nicht', () => {
      const s = scene();
      const { h, guest } = s;

      h.workspace.reclaimControl();
      h.workspace.takeControl('unbekannt');
      h.workspace.takeControl(LOCAL_SIDE);
      guest.disconnect();
      guest.take();

      expect(h.workspace.controller()).toEqual({ side: 'local' });
      expect(h.eventsOfType('control')).toEqual([]);
    });

    it('zwei Gäste: Der zweite übernimmt, der erste schaut zu', () => {
      const s = scene();
      const { h, guest, b, c } = s;
      const office = new Guest(h, 'buero', 'Büro').connect();
      office.window(true, true);
      office.showAllViews();

      guest.take();
      office.take();
      h.workspace.activateTab(b, guest.id);
      expect(shared(h)).toBe(s.a);
      h.workspace.activateTab(c, office.id);

      expect(shared(h)).toBe(c);
      expect(h.workspace.controller()).toEqual({ side: 'guest', guestId: 'buero', name: 'Büro' });
      expect(guest.eventsOfType('control').at(-1)?.controller).toEqual(h.workspace.controller());
      // Die Gäste bekommen dieselben Tabs.
      expect(guest.eventsOfType('tabs').at(-1)).toEqual(office.eventsOfType('tabs').at(-1));
    });

    it('meldet sich der steuernde Gast ab, bleibt die Steuerung bei ihm; wieder angemeldet, steuert er weiter', () => {
      const s = scene();
      const { h, guest, b } = s;
      guest.take();

      guest.disconnect();
      expect(h.workspace.controller()).toEqual({ side: 'guest', guestId: guest.id, name: 'Notebook' });
      h.workspace.activateTab(b);
      expect(shared(h)).toBe(s.a);

      const events = guest.events.length;
      h.workspace.createTab();
      expect(guest.events).toHaveLength(events);

      new Guest(h, guest.id, 'Notebook (neu)').connect();
      expect(h.workspace.controller()).toEqual({ side: 'guest', guestId: guest.id, name: 'Notebook (neu)' });
      h.workspace.activateTab(b, guest.id);
      expect(shared(h)).toBe(b);
    });

    it('die Kennung des eigenen Rechners und leere Kennungen lassen sich nicht anmelden', () => {
      const h = startWorkspace({ homeDir: HOME });
      const seen: WorkspaceEvent[] = [];
      h.workspace.connectGuest({ id: LOCAL_SIDE, name: 'Ich' }, (e) => seen.push(e));
      h.workspace.connectGuest({ id: ' ', name: 'Leer' }, (e) => seen.push(e));

      h.workspace.takeControl(LOCAL_SIDE);
      h.workspace.takeControl(' ');
      h.workspace.createTab();

      expect(seen).toEqual([]);
      expect(h.workspace.controller()).toEqual({ side: 'local' });
    });
  });

  describe('Grössen je Seite', () => {
    it('beim Wechsel gilt sofort die gemerkte Grösse der neuen Seite; ein Tab ohne ihre Ansicht behält seine', () => {
      const h = startWorkspace({ homeDir: HOME, directories: [WEB] });
      const a = h.activeTab()!.id;
      const b = h.workspace.createTab({ cwd: WEB });
      localViews(h);
      const guest = new Guest(h, 'notebook', 'Notebook').connect();
      h.workspace.viewReady(a, GUEST.cols, GUEST.rows, guest.id);
      h.terminal.resizes.length = 0;

      guest.take();
      expect(h.terminal.resizes).toEqual([{ tabId: a, ...GUEST }]);

      h.workspace.reclaimControl();
      expect(h.terminal.resizes).toEqual([
        { tabId: a, ...GUEST },
        { tabId: a, ...LOCAL },
      ]);
      expect(h.terminal.resizes.map((r) => r.tabId)).not.toContain(b);
    });

    it('Grössen des Zuschauers gelten, sobald er übernimmt; Zurückholen stellt die eigenen wieder her', () => {
      const s = scene();
      const { h, a, b, guest } = s;
      h.workspace.resizeTab(a, 90, 20, guest.id);
      expect(h.terminal.resizes.filter((r) => r.cols === 90)).toEqual([]);

      guest.take();
      h.workspace.resizeTab(b, 110, 33);
      h.terminal.resizes.length = 0;
      h.workspace.reclaimControl();

      expect(h.terminal.resizes).toEqual(
        expect.arrayContaining([
          { tabId: a, ...LOCAL },
          { tabId: b, cols: 110, rows: 33 },
        ]),
      );
    });

    it('ein Tab, den der Gast öffnet, ohne dass er ihn je meldet, startet, wenn der eigene Rechner zurückholt', () => {
      const s = scene();
      const { h, guest } = s;
      guest.take();
      const tab = h.workspace.createTab({}, guest.id);
      // Die Oberfläche des eigenen Rechners meldet die Ansicht des neuen Tabs; der Gast verschwindet vorher.
      h.workspace.viewReady(tab, LOCAL.cols, LOCAL.rows);
      guest.disconnect();
      expect(h.terminal.startsFor(tab)).toEqual([]);

      h.workspace.reclaimControl();

      expect(h.terminal.startsFor(tab).map((x) => [x.order.cols, x.order.rows])).toEqual([[LOCAL.cols, LOCAL.rows]]);
    });
  });

  describe('Zurückgehalten für den eigenen Rechner', () => {
    it('Shell vom Gast gestartet: Verlauf, Hinweis, Ausgabe und Ende kommen mit „bereit“, der Reihe nach', async () => {
      const h = startWorkspace({ homeDir: HOME, directories: [WEB] });
      const tab = h.workspace.createTab({ cwd: WEB, shellId: 'cmd' });
      localViews(h);
      h.terminal.output(tab, 'früher\r\n');
      h.workspace.closeTab(tab);
      // Ohne cmd: Der wieder geöffnete Tab startet mit dem Hinweis auf die fehlende Shell.
      await h.restart({ shells: TEST_SHELLS.filter((shell) => shell.id !== 'cmd') });
      localViews(h);
      const guest = new Guest(h, 'notebook', 'Notebook').connect();
      guest.take();

      expect(h.workspace.reopenClosedTab(undefined, guest.id)).toBe(tab);
      h.workspace.viewReady(tab, GUEST.cols, GUEST.rows, guest.id);
      h.terminal.output(tab, 'eins');
      h.terminal.output(tab, 'zwei');
      h.terminal.exit(tab, 3);
      const forTab = (events: WorkspaceEvent[]) =>
        events.filter((e) => 'tabId' in e && e.tabId === tab).map((e) => e.type);
      expect(forTab(h.events)).toEqual([]);
      // Der Gast bekommt alles sofort, nur den gespeicherten Verlauf nie.
      expect(forTab(guest.events)).toEqual(['notice', 'output', 'output', 'exit']);

      h.workspace.viewReady(tab, LOCAL.cols, LOCAL.rows);

      expect(forTab(h.events)).toEqual(['restoreHistory', 'notice', 'output', 'output', 'exit']);
      expect(h.renderer.screen(tab)).toBe('früher\r\neinszwei');
      expect(h.eventsOfType('exit').at(-1)).toEqual({ type: 'exit', tabId: tab, exitCode: 3 });
      // Danach geht alles sofort.
      h.workspace.restartTab(tab, guest.id);
      h.terminal.output(tab, 'drei');
      expect(h.renderer.screen(tab)).toBe('früher\r\neinszweidrei');
    });

    it('über 2 MB fallen die ältesten Ausgaben ganz weg; an ihrer Stelle ein leerer Bereich und ein Hinweis', () => {
      const s = scene();
      const { h, guest } = s;
      guest.take();
      const tab = h.workspace.createTab({}, guest.id);
      h.workspace.viewReady(tab, GUEST.cols, GUEST.rows, guest.id);
      const MB = 1024 * 1024;
      const chunks = ['a'.repeat(MB), 'b'.repeat(MB), 'c'.repeat(MB / 2)];

      for (const chunk of chunks) h.terminal.output(tab, chunk);
      h.terminal.exit(tab, 0);
      h.workspace.viewReady(tab, LOCAL.cols, LOCAL.rows);

      const local = h.events.filter((e) => 'tabId' in e && e.tabId === tab);
      const clearedArea = `${'\r\n'.repeat(LOCAL.rows)}\x1b[H`;
      const gap = expect.stringContaining('fehlt ältere Ausgabe');
      expect(local).toEqual([
        { type: 'output', tabId: tab, data: clearedArea },
        { type: 'notice', tabId: tab, level: 'info', text: gap, beforeStart: true },
        { type: 'output', tabId: tab, data: chunks[1] },
        { type: 'output', tabId: tab, data: chunks[2] },
        { type: 'exit', tabId: tab, exitCode: 0 },
      ]);
    });

    it('den zurückgehaltenen Verlauf verwirft der Kern nie, auch über 2 MB', async () => {
      const h = startWorkspace({ homeDir: HOME, directories: [WEB] });
      const tab = h.workspace.createTab({ cwd: WEB });
      localViews(h);
      h.terminal.output(tab, 'früher');
      h.workspace.closeTab(tab);
      const history = `${'h'.repeat(3 * 1024 * 1024)}Ende`;
      h.storage.saveHistory(tab, { content: history, savedAt: h.clock.now() });
      const guest = new Guest(h, 'notebook', 'Notebook').connect();
      guest.take();

      h.workspace.reopenClosedTab(undefined, guest.id);
      h.workspace.viewReady(tab, GUEST.cols, GUEST.rows, guest.id);
      h.terminal.output(tab, 'eins');
      h.workspace.viewReady(tab, LOCAL.cols, LOCAL.rows);

      expect(h.eventsOfType('restoreHistory')).toEqual([
        { type: 'restoreHistory', tabId: tab, content: history, savedAt: expect.any(Number) },
      ]);
      expect(h.eventsOfType('notice').map((e) => e.text)).toEqual([expect.stringContaining('fehlt ältere Ausgabe')]);
      // Die nächste Sicherung schreibt den ganzen Verlauf zurück, nicht einen gekürzten.
      h.clock.advance(HISTORY_SAVE_INTERVAL_MS);
      expect(h.storedHistory(tab)?.content.startsWith(history)).toBe(true);
      await settle();
    });

    it('ohne Ansicht am eigenen Rechner fragt der Kern nicht nach dem Verlauf, und das Beenden wartet nicht', async () => {
      const s = scene();
      const { h, guest } = s;
      guest.take();
      const tab = h.workspace.createTab({}, guest.id);
      h.workspace.viewReady(tab, GUEST.cols, GUEST.rows, guest.id);
      h.terminal.output(tab, 'Ausgabe');
      h.renderer.answersHistory = false;

      h.clock.advance(HISTORY_SAVE_INTERVAL_MS);
      expect(h.eventsOfType('requestHistory')).toEqual([]);
      let done = false;
      void h.workspace.shutdown().then(() => {
        done = true;
      });
      await settle();

      expect(done).toBe(true);
    });

    it('schliesst der Gast den Tab vorher, wartet das Beenden nicht auf seinen Verlauf', async () => {
      const s = scene();
      const { h, guest } = s;
      guest.take();
      const tab = h.workspace.createTab({}, guest.id);
      h.workspace.viewReady(tab, GUEST.cols, GUEST.rows, guest.id);
      h.terminal.output(tab, 'Ausgabe');
      h.workspace.closeTab(tab, guest.id);
      h.renderer.answersHistory = false;

      let done = false;
      void h.workspace.shutdown().then(() => {
        done = true;
      });
      await settle();

      expect(done).toBe(true);
      expect(h.eventsOfType('requestHistory')).toEqual([]);
    });
  });

  describe('Verlauf, während ein Gast steuert', () => {
    it('regelmässig, beim Schliessen und beim Beenden liefert ihn der eigene Rechner', async () => {
      const s = scene();
      const { h, a, b, guest } = s;
      guest.take();
      h.terminal.output(a, 'A-Ausgabe');
      h.terminal.output(b, 'B-Ausgabe');

      h.clock.advance(HISTORY_SAVE_INTERVAL_MS);
      expect(h.storedHistory(a)?.content).toBe('A-Ausgabe');
      expect(guest.eventsOfType('requestHistory')).toEqual([]);

      h.terminal.output(b, ' mehr');
      h.workspace.closeTab(b, guest.id);
      expect(h.storedHistory(b)?.content).toBe('B-Ausgabe mehr');

      h.terminal.output(a, ' Ende');
      await h.workspace.shutdown();
      expect(h.storedHistory(a)?.content).toBe('A-Ausgabe Ende');
    });

    it('`saveHistory` von einem Gast hat keine Wirkung, auch wenn er steuert', () => {
      const s = scene();
      const { h, a, guest } = s;
      guest.take();
      h.terminal.output(a, 'echt');

      h.workspace.saveHistory(a, 'gefälscht', guest.id);
      expect(h.storedHistory(a)).toBeNull();

      h.clock.advance(HISTORY_SAVE_INTERVAL_MS);
      expect(h.storedHistory(a)?.content).toBe('echt');
    });
  });

  describe('Aufgaben-Tab in der Mitte der Leiste', () => {
    /** Die Leiste A, Aufgaben, B, Gruppe G (C, D); der Gast steuert, der eigene Rechner zeigt A. */
    function withTasks(): Scene & { tasks: string } {
      const s = scene();
      const tasks = s.h.workspace.openTasks();
      s.h.workspace.viewReady(tasks, 80, 30);
      s.h.workspace.moveTab(tasks, 1);
      s.h.workspace.activateTab(s.a);
      s.guest.take();
      return { ...s, tasks };
    }

    /** Die Leiste, wie der Gast sie sieht: ohne den Aufgaben-Tab, eine Gruppe als ihre Kennung. */
    function guestBar(s: Scene): string[] {
      const tabs = s.h.tabs().filter((t) => !t.special);
      return barEntries(tabs).map((entry) => (entry.kind === 'tab' ? entry.tab.id : entry.groupId));
    }

    it('Positionen zählen für den Gast ohne den Aufgaben-Tab; der bleibt an seiner Stelle', () => {
      const s = withTasks();
      const { h, a, b, guest, tasks, group } = s;

      h.workspace.activateTabAt(1, guest.id);
      expect(shared(h)).toBe(b);
      h.workspace.activateRelativeTab(-1, guest.id);
      expect(shared(h)).toBe(a);
      h.workspace.activateRelativeTab(1, guest.id);
      expect(shared(h)).toBe(b);

      h.workspace.moveTab(b, 0, guest.id);
      expect(guestBar(s)).toEqual([b, a, group]);
      expect(ids(h)[1]).toBe(tasks);

      h.workspace.moveGroup(group, 0, guest.id);
      expect(guestBar(s)).toEqual([group, b, a]);
      expect(ids(h)[2]).toBe(tasks);
    });

    it('aus der Gruppe an eine Stelle der Leiste zählt für den Gast ohne den Aufgaben-Tab (Ticket 76)', () => {
      const s = withTasks();
      const { h, a, b, c, d, guest, tasks, group } = s;

      h.workspace.removeTabFromGroup(d, 2, guest.id);

      expect(guestBar(s)).toEqual([a, b, d, group]);
      expect(ids(h)).toEqual([a, tasks, b, d, c]);
    });

    it('„Andere Tabs schliessen“ des Gasts lässt den Aufgaben-Tab offen', () => {
      const { h, a, guest, tasks } = withTasks();

      h.workspace.closeOtherTabs(a, guest.id);

      expect(ids(h)).toEqual([a, tasks]);
    });

    it('schliesst der Gast den aktiven Tab, wird nie der Aufgaben-Tab der gemeinsame', () => {
      const { h, a, b, guest } = withTasks();

      h.workspace.closeTab(a, guest.id);

      expect(shared(h)).toBe(b);
      expect(h.snapshot().activeTabId).toBe(b);
    });

    it('jeder Befehl mit der Kennung des Aufgaben-Tabs ist von einem Gast ohne Wirkung', () => {
      const s = withTasks();
      const { h, guest, tasks, group } = s;
      const before = fingerprint(h, guest);
      const g = guest.id;

      h.workspace.renameTab(tasks, 'Meine', g);
      h.workspace.moveTab(tasks, 0, g);
      h.workspace.activateTab(tasks, g);
      h.workspace.requestClose([tasks], g);
      h.workspace.closeTabs([tasks], g);
      h.workspace.closeTab(tasks, g);
      h.workspace.closeOtherTabs(tasks, g);
      expect(h.workspace.duplicateTab(tasks, g)).toBe('');
      expect(h.workspace.createGroup(tasks, g)).toBe('');
      h.workspace.moveTabToGroup(tasks, group, undefined, g);
      h.workspace.moveTabToGroup(tasks, group, 0, g);
      h.workspace.removeTabFromGroup(tasks, undefined, g);
      h.workspace.removeTabFromGroup(tasks, 0, g);
      // Ticket 76: auch nicht als Ziel oder als gezogener Tab einer neuen Gruppe aus zwei Tabs.
      expect(h.workspace.groupTabs(tasks, s.b, g)).toBe('');
      expect(h.workspace.groupTabs(s.b, tasks, g)).toBe('');
      h.workspace.viewReady(tasks, 50, 10, g);
      h.workspace.resizeTab(tasks, 50, 10, g);
      h.workspace.writeToTab(tasks, 'gast', g);
      h.workspace.restartTab(tasks, g);
      h.workspace.saveHistory(tasks, 'gast', g);
      h.workspace.accountSwitch(tasks, 'standard', g);

      expect(fingerprint(h, guest)).toBe(before);
    });
  });

  describe('Aufgaben-Tab am gesteuerten Rechner', () => {
    it('öffnen, bedienen, verlassen: Gemeinsamer Tab und Steuerung bleiben, auch über einen Neustart', async () => {
      const s = scene();
      const { h, a, b, c, guest } = s;
      guest.take();
      h.workspace.activateTab(b, guest.id);

      const tasks = h.workspace.openTasks();
      h.workspace.viewReady(tasks, 80, 30);
      expect(h.snapshot()).toMatchObject({ activeTabId: tasks, sharedActiveTabId: b });
      expect(guest.eventsOfType('tabs').at(-1)?.sharedActiveTabId).toBe(b);
      expect(h.terminal.startsFor(tasks).map((x) => [x.order.cols, x.order.rows])).toEqual([[80, 30]]);

      // Eingabe und Grösse gelten vom eigenen Rechner, ohne zu steuern; vom Gast nie.
      h.workspace.writeToTab(tasks, 'x');
      h.workspace.writeToTab(tasks, 'y', guest.id);
      h.workspace.resizeTab(tasks, 90, 31);
      expect(h.terminal.writes).toEqual([{ tabId: tasks, data: 'x' }]);
      expect(h.terminal.resizes.at(-1)).toEqual({ tabId: tasks, cols: 90, rows: 31 });

      // Der Gast arbeitet weiter; der eigene Rechner zeigt weiter den Aufgaben-Tab.
      h.workspace.activateTab(c, guest.id);
      expect(h.snapshot()).toMatchObject({ activeTabId: tasks, sharedActiveTabId: c });

      // Ein Klick auf einen anderen Tab verlässt ihn und zeigt wieder den gemeinsamen, ohne die Steuerung zu ändern.
      h.workspace.activateTab(a);
      expect(h.snapshot()).toMatchObject({ activeTabId: c, sharedActiveTabId: c });
      expect(h.workspace.controller()).toMatchObject({ side: 'guest' });

      h.workspace.activateTab(tasks);
      await h.restart();
      expect(h.snapshot()).toMatchObject({ activeTabId: tasks, sharedActiveTabId: c, controller: { side: 'local' } });
    });

    it('schliesst der eigene Rechner ihn, ohne zu steuern, zeigt er wieder den gemeinsamen Tab', () => {
      const s = scene();
      const { h, b, guest } = s;
      guest.take();
      h.workspace.activateTab(b, guest.id);
      const tasks = h.workspace.openTasks();

      h.workspace.requestClose([tasks]);

      expect(ids(h)).not.toContain(tasks);
      expect(h.snapshot()).toMatchObject({ activeTabId: b, sharedActiveTabId: b });
    });
  });

  describe('Übernehmen zeigt an', () => {
    /**
     * Ein Claude-Tab mit Prompt ist der gemeinsame, während der eigene Rechner den Aufgaben-Tab zeigt; nach einem
     * Neustart ist er pausiert. Ein Gast ist angemeldet.
     */
    async function pausedShared(): Promise<{ h: TestWorkspace; claude: string; session: string; guest: Guest }> {
      const h = await startWorkspaceWithApi({ homeDir: HOME });
      const claude = h.activeTab()!.id;
      localViews(h);
      const tab = await ClaudeTab.launch(h, claude);
      await tab.send('UserPromptSubmit');
      const tasks = h.workspace.openTasks();
      h.workspace.viewReady(tasks, 80, 30);
      await h.restart();
      localViews(h);
      expect(h.snapshot()).toMatchObject({ activeTabId: tasks, sharedActiveTabId: claude });
      expect(tabOf(h, claude).paused).toBe(true);
      return { h, claude, session: tab.sessionId, guest: new Guest(h, 'notebook', 'Notebook').connect() };
    }

    it('übernimmt ein Gast, der diesen Rechner zeigt, setzt der pausierte gemeinsame Tab fort', async () => {
      const { h, claude, session, guest } = await pausedShared();
      guest.window(true, true);

      guest.take();
      expect(tabOf(h, claude).paused).toBe(false);
      h.workspace.viewReady(claude, GUEST.cols, GUEST.rows, guest.id);

      expect(h.terminal.startsFor(claude).map((x) => x.order.startCommand)).toEqual([expect.stringContaining(session)]);
      expect(h.terminal.startsFor(claude)[0].order).toMatchObject(GUEST);
    });

    it('zeigt der Gast diesen Rechner noch nicht, erst, wenn er ihn zeigt', async () => {
      const { h, claude, guest } = await pausedShared();
      guest.window(true, false);

      guest.take();
      expect(tabOf(h, claude).paused).toBe(true);

      guest.window(true, true);
      expect(tabOf(h, claude).paused).toBe(false);
      expect(h.eventsOfType('tabs').at(-1)?.tabs.find((t) => t.id === claude)?.paused).toBe(false);
    });

    it('fällt die Steuerung zurück, während der eigene Rechner den Aufgaben-Tab zeigt, setzt nichts fort', async () => {
      const { h, claude, guest } = await pausedShared();
      guest.take();

      h.workspace.reclaimControl();
      expect(tabOf(h, claude).paused).toBe(true);
      guest.take();
      h.workspace.revokeControl(guest.id);
      expect(tabOf(h, claude).paused).toBe(true);

      h.workspace.activateTab(claude);
      expect(tabOf(h, claude).paused).toBe(false);
    });
  });

  describe('angeschaut', () => {
    /** Ein Claude-Tab als gemeinsamer Tab und Claude im Aufgaben-Tab; ein Gast ist angemeldet. */
    async function twoClaudes(): Promise<{ h: TestWorkspace; shared: ClaudeTab; tasks: ClaudeTab; guest: Guest }> {
      const h = await startWorkspaceWithApi({ homeDir: HOME });
      const sharedId = h.activeTab()!.id;
      localViews(h);
      h.workspace.windowVisible(true);
      const tasksId = h.workspace.openTasks();
      h.workspace.viewReady(tasksId, 80, 30);
      const sharedTab = await ClaudeTab.launch(h, sharedId);
      const tasksTab = await ClaudeTab.launch(h, tasksId);
      const guest = new Guest(h, 'notebook', 'Notebook').connect();
      return { h, shared: sharedTab, tasks: tasksTab, guest };
    }

    const combinations: [string, boolean, boolean, boolean, boolean, boolean][] = [];
    for (const guestControls of [false, true]) {
      for (const localTasks of [false, true]) {
        for (const localForeground of [false, true]) {
          for (const guestForeground of [false, true]) {
            for (const showsHost of [false, true]) {
              const label =
                `${guestControls ? 'Gast steuert' : 'eigener Rechner steuert'}, ` +
                `${localTasks ? 'Aufgaben-Tab' : 'gemeinsamer Tab'} am eigenen Rechner, ` +
                `eigenes Fenster ${localForeground ? 'vorne' : 'hinten'}, ` +
                `Gast ${guestForeground ? 'vorne' : 'hinten'}${showsHost ? ' und zeigt diesen Rechner' : ''}`;
              combinations.push([label, guestControls, localTasks, localForeground, guestForeground, showsHost]);
            }
          }
        }
      }
    }

    it.each(combinations)('%s', async (_label, guestControls, localTasks, localForeground, guestFront, showsHost) => {
      const { h, shared: sharedTab, tasks, guest } = await twoClaudes();
      h.workspace.activateTab(localTasks ? tasks.id : sharedTab.id);
      h.workspace.windowForeground(localForeground);
      guest.window(guestFront, showsHost);
      if (guestControls) guest.take();

      await sharedTab.answer();
      await tasks.answer();

      const sharedSeen = guestControls ? guestFront && showsHost : localForeground && !localTasks;
      const tasksSeen = localForeground && localTasks;
      expect(kindOf(sharedTab.toast())).toBe(sharedSeen ? undefined : 'finished');
      expect(sharedTab.status()).toBe(sharedSeen ? 'idle' : 'finished');
      expect(kindOf(tasks.toast())).toBe(tasksSeen ? undefined : 'finished');
    });

    it('ist der steuernde Gast nicht verbunden, gilt nichts als angeschaut', async () => {
      const { h, shared: sharedTab, guest } = await twoClaudes();
      h.workspace.activateTab(sharedTab.id);
      h.workspace.windowForeground(true);
      guest.window(true, true);
      guest.take();
      guest.disconnect();

      await sharedTab.answer();

      expect(kindOf(sharedTab.toast())).toBe('finished');
    });

    it('übernimmt ein Gast, der den gemeinsamen Tab vorne zeigt, ist „fertig“ angeschaut', async () => {
      const { h, shared: sharedTab, guest } = await twoClaudes();
      h.workspace.activateTab(sharedTab.id);
      await sharedTab.answer();
      expect(sharedTab.status()).toBe('finished');
      guest.window(true, true);

      guest.take();

      expect(sharedTab.status()).toBe('idle');
      expect(sharedTab.toast()).toBeUndefined();
      expect(h.eventsOfType('tabs').at(-1)?.tabs.find((t) => t.id === sharedTab.id)?.status).toBe('idle');
    });

    it('kommt das Fenster des steuernden Gasts nach vorne, ist „fertig“ angeschaut', async () => {
      const { h, shared: sharedTab, guest } = await twoClaudes();
      h.workspace.activateTab(sharedTab.id);
      guest.window(false, true);
      guest.take();
      await sharedTab.answer();
      expect(sharedTab.status()).toBe('finished');

      guest.window(true, true);

      expect(sharedTab.status()).toBe('idle');
      expect(h.eventsOfType('tabs').at(-1)?.tabs.find((t) => t.id === sharedTab.id)?.status).toBe('idle');
    });
  });

  describe('Handlungen am zuschauenden eigenen Rechner', () => {
    it('ein Klick auf einen Hinweis zu einem Tab holt die Steuerung zurück und zeigt ihn', async () => {
      const h = await startWorkspaceWithApi({ homeDir: HOME });
      const first = h.activeTab()!.id;
      const other = h.workspace.createTab();
      localViews(h);
      h.workspace.windowForeground(true);
      const claude = await ClaudeTab.launch(h, other);
      const guest = new Guest(h, 'notebook', 'Notebook').connect();
      guest.window(true, true);
      guest.take();
      h.workspace.activateTab(first, guest.id);
      await claude.answer();
      const toast = claude.toast()!;

      h.workspace.openToast(toast.id);

      expect(h.workspace.controller()).toEqual({ side: 'local' });
      expect(h.snapshot()).toMatchObject({ activeTabId: other, sharedActiveTabId: other });
      expect(guest.eventsOfType('control').at(-1)?.controller).toEqual({ side: 'local' });
    });

    it('ein Hinweis des Aufgaben-Tabs zeigt ihn, ohne die Steuerung zurückzuholen', async () => {
      const h = await startWorkspaceWithApi({ homeDir: HOME });
      const first = h.activeTab()!.id;
      localViews(h);
      const tasks = h.workspace.openTasks();
      h.workspace.viewReady(tasks, 80, 30);
      const claude = await ClaudeTab.launch(h, tasks);
      h.workspace.activateTab(first);
      const guest = new Guest(h, 'notebook', 'Notebook').connect();
      guest.take();
      await claude.answer();

      h.workspace.openToast(claude.toast()!.id);

      expect(h.workspace.controller()).toMatchObject({ side: 'guest' });
      expect(h.snapshot()).toMatchObject({ activeTabId: tasks, sharedActiveTabId: first });
    });

    it('„Anmelden“ bei einem Claude-Konto holt die Steuerung zurück und zeigt den Anmelde-Tab', () => {
      const s = scene();
      const { h, guest } = s;
      guest.take();

      const tab = h.workspace.accountLogin('standard');

      expect(tab).not.toBe('');
      expect(h.workspace.controller()).toEqual({ side: 'local' });
      expect(h.snapshot()).toMatchObject({ activeTabId: tab, sharedActiveTabId: tab });
    });
  });

  describe('was ein Gast bekommt', () => {
    it('nie ein Ereignis zum Aufgaben-Tab oder zu Aufgaben, auch keinen Hinweis des Aufgaben-Tabs', async () => {
      const h = await startWorkspaceWithApi({ homeDir: HOME });
      localViews(h);
      h.workspace.windowVisible(true);
      const guest = new Guest(h, 'notebook', 'Notebook').connect();
      guest.window(true, true);
      const tasks = h.workspace.openTasks();
      h.workspace.viewReady(tasks, 80, 30);
      const claude = await ClaudeTab.launch(h, tasks);
      await claude.statusLine();
      h.terminal.output(tasks, 'Aufgaben-Ausgabe');
      await h.mcp(tasks).callTool('aufgabe_erfassen', { titel: 'Etwas' });
      const task = h.snapshot().tasks.tasks[0].id;
      h.workspace.showTask(task);
      h.workspace.tasksViewChange({ claudeWidth: 0.5 });
      h.workspace.windowForeground(false);
      await claude.answer();
      h.terminal.exit(tasks, 1);

      // Der eigene Rechner bekam das alles.
      const localTypes = new Set(h.events.map((e) => e.type));
      for (const type of ['tasks', 'showTask', 'taskCaptured', 'toasts', 'output', 'exit', 'usage'] as const) {
        expect(localTypes).toContain(type);
      }
      expect(h.eventsOfType('usage').some((e) => tasks in e.usage.tabs)).toBe(true);
      // Der Gast nichts davon.
      const types = guest.events.map((e) => e.type);
      for (const type of ['tasks', 'showTask', 'taskCaptured', 'toasts']) expect(types).not.toContain(type);
      expect(guest.events.filter((e) => 'tabId' in e && e.tabId === tasks)).toEqual([]);
      for (const event of guest.eventsOfType('tabs')) {
        expect(event.tabs.map((t) => t.id)).not.toContain(tasks);
        expect(event.activeTabId).toBe(event.sharedActiveTabId);
      }
      for (const event of guest.eventsOfType('usage')) expect(event.usage.tabs).not.toHaveProperty(tasks);
      expect(JSON.stringify(guest.events)).not.toContain(tasks);
      // Den Stand der Limits meldete Claude im Aufgaben-Tab; beim Gast steht er ohne diesen Tab.
      expect(guest.eventsOfType('usage').at(-1)?.usage.limits.standard).toMatchObject({ tabId: '', tabName: '' });
      const local = h.eventsOfType('usage').at(-1)?.usage.limits.standard;
      expect(local).toMatchObject({ tabId: tasks, tabName: 'Aufgaben' });
    });

    it('wirft sein Empfänger, läuft der Kern weiter; der Gast ist abgemeldet, andere bekommen ihre Ereignisse', () => {
      const s = scene();
      const { h } = s;
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      let calls = 0;
      h.workspace.connectGuest({ id: 'kaputt', name: 'Kaputt' }, () => {
        calls++;
        throw new Error('Leitung weg');
      });
      const office = new Guest(h, 'buero', 'Büro').connect();

      const tab = h.workspace.createTab();

      expect(ids(h)).toContain(tab);
      expect(h.eventsOfType('tabs').at(-1)?.tabs.map((t) => t.id)).toContain(tab);
      expect(office.eventsOfType('tabs').at(-1)?.tabs.map((t) => t.id)).toContain(tab);
      expect(calls).toBe(1);
      expect(error).toHaveBeenCalledWith(expect.stringContaining('Gast kaputt'), expect.any(Error));
      h.workspace.renameTab(tab, 'Neu');
      h.workspace.takeControl('kaputt');
      expect(calls).toBe(1);
      expect(h.workspace.controller()).toEqual({ side: 'local' });
      error.mockRestore();
    });
  });

  it('Aufgaben, Einstellungen, Konten und Wachhalten gelten vom eigenen Rechner, auch wenn ein Gast steuert', () => {
    const s = scene();
    const { h, guest } = s;
    guest.take();

    h.workspace.updateSettings({ fontSize: 17, keepAwake: true });
    h.workspace.tasksViewChange({ claudeWidth: 0.5 });
    const account = h.workspace.accountCreate('Privat', false);
    const tasks = h.workspace.openTasks();

    expect(h.snapshot().settings).toMatchObject({ fontSize: 17, keepAwake: true });
    expect(h.keepAwake.levels.at(-1)).toBe('system');
    expect(h.snapshot().tasks.view.claudeWidth).toBe(0.5);
    expect(h.snapshot().settings.claudeAccounts.extra.map((a) => a.id)).toEqual([account]);
    expect(h.snapshot().activeTabId).toBe(tasks);
    expect(h.workspace.controller()).toMatchObject({ side: 'guest' });
  });
});

function kindOf(toast: ToastSnapshot | undefined): string | undefined {
  return toast?.kind;
}
