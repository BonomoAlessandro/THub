import { describe, expect, it } from 'vitest';
import { placeEntry } from '../../src/main/workspace/groups';
import { barEntries, type BarEntry } from '../../src/shared/barEntries';
import type { GroupSnapshot } from '../../src/shared/types';
import { MemoryStorage } from '../support/fakes';
import { startWorkspace, type TestWorkspace } from '../support/harness';

// Gruppen per Ziehen bilden, ordnen und auflösen (Ticket 76): die Befehle des Kerns hinter den Gesten. Jede Geste ist ein
// einziger Befehl; gespeichert und gemeldet wird nur ihr Ergebnis. Stellen sind Positionen in der Gruppe bzw. in der
// Leiste, keine Pixel.

const HOME = 'C:\\Users\\anna';
const API = 'C:\\kunde\\api';
const WEB = 'C:\\kunde\\web';
const DB = 'C:\\kunde\\db';
const NOTES = 'C:\\notes';
const ESC = '\x1b';

/** Ordner-Meldung der Shell-Integration (OSC 9;9), wie sie bei jedem Prompt kommt. */
const cwdReport = (dir: string): string => `${ESC}]9;9;${dir}\x07`;

/** Die Leiste, wie der Nutzer sie sieht: einzelne Tabs mit Namen, eine Gruppe als [Name der Gruppe, ihre Tabs …]. */
function bar(h: TestWorkspace): (string | string[])[] {
  return barEntries(h.snapshot().tabs).map((entry) =>
    entry.kind === 'tab' ? entry.tab.name : [group(h, entry.groupId).name, ...entry.tabs.map((t) => t.name)],
  );
}

function group(h: TestWorkspace, groupId: string): GroupSnapshot {
  const found = h.snapshot().groups.find((g) => g.id === groupId);
  if (!found) throw new Error(`Keine Gruppe ${groupId}`);
  return found;
}

function active(h: TestWorkspace): string | null {
  return h.snapshot().activeTabId;
}

/** Zählt, was eine Geste an Speichern und Ereignissen `tabs` auslöst. */
function counts(h: TestWorkspace): () => { saves: number; tabsEvents: number } {
  const storage = h.storage as MemoryStorage;
  const saves = storage.saves;
  const events = h.eventsOfType('tabs').length;
  return () => ({ saves: storage.saves - saves, tabsEvents: h.eventsOfType('tabs').length - events });
}

/** Fünf einzelne Tabs: anna (Benutzerordner), api, web, db, notes; angezeigt ist notes, wie nach dem Anlegen. */
function singles(): { h: TestWorkspace; anna: string; api: string; web: string; db: string; notes: string } {
  const h = startWorkspace({ homeDir: HOME, directories: [API, WEB, DB, NOTES] });
  const anna = h.activeTab()!.id;
  const api = h.workspace.createTab({ cwd: API });
  const web = h.workspace.createTab({ cwd: WEB });
  const db = h.workspace.createTab({ cwd: DB });
  const notes = h.workspace.createTab({ cwd: NOTES });
  return { h, anna, api, web, db, notes };
}

/** Die Leiste anna, [kunde: api, web, db], notes; gewählt ist api, angezeigt notes. */
function withGroup(): ReturnType<typeof singles> & { g: string } {
  const s = singles();
  const g = s.h.workspace.createGroup(s.api);
  s.h.workspace.renameGroup(g, 'kunde');
  s.h.workspace.moveTabToGroup(s.web, g);
  s.h.workspace.moveTabToGroup(s.db, g);
  return { ...s, g };
}

describe('Gruppen per Ziehen (Ticket 76)', () => {
  describe('Gruppe aus zwei Tabs', () => {
    it('entsteht an der Stelle des Ziel-Tabs, er zuerst, der gezogene dahinter; Name nach dem Ziel, dann Umbenennen', () => {
      const { h, anna, api, db } = singles();
      const count = counts(h);

      const g = h.workspace.groupTabs(api, db);

      expect(g).not.toBe('');
      expect(bar(h)).toEqual(['anna', ['api', 'api', 'db'], 'web', 'notes']);
      expect(group(h, g)).toMatchObject({ tabIds: [api, db], selectedTabId: api });
      expect(h.tabs().map((t) => t.id).slice(0, 3)).toEqual([anna, api, db]);
      // Eine Geste: einmal gespeichert, einmal gemeldet, dann die Meldung für das Umbenennen.
      expect(count()).toEqual({ saves: 1, tabsEvents: 1 });
      expect(h.events.slice(-2)).toMatchObject([{ type: 'tabs', groups: [{ id: g }] }, { type: 'groupCreated', groupId: g }]);
      expect(h.storedState().groups).toEqual([{ id: g, name: 'api', selectedTabId: api }]);
    });

    it('auch von rechts nach links gezogen steht die Gruppe an der Stelle des Ziels', () => {
      const { h, notes, web } = singles();

      const g = h.workspace.groupTabs(web, notes);

      expect(bar(h)).toEqual(['anna', 'api', ['web', 'web', 'notes'], 'db']);
      expect(group(h, g).tabIds).toEqual([web, notes]);
    });

    it('heisst nach dem aktuellen Ordner des Ziel-Tabs, bei Gleichstand mit einer anderen Gruppe mit „ 2“', () => {
      const { h, anna, api, web, db, notes } = singles();
      const other = h.workspace.createGroup(anna);
      h.workspace.renameGroup(other, 'notes');
      h.showAllViews();
      h.terminal.output(web, `C:\\kunde\\web> cd ..\\..\\notes\r\n${cwdReport(NOTES)}`);

      expect(group(h, h.workspace.groupTabs(web, api)).name).toBe('notes 2');
      expect(group(h, h.workspace.groupTabs(db, notes)).name).toBe('db');
    });

    it('war der gezogene Tab angezeigt, bleibt er angezeigt und ist der gewählte Tab', () => {
      const { h, api, notes } = singles();

      const g = h.workspace.groupTabs(api, notes);

      expect(active(h)).toBe(notes);
      expect(group(h, g).selectedTabId).toBe(notes);
      expect(h.storedState().groups[0].selectedTabId).toBe(notes);
    });

    it('war der Ziel-Tab angezeigt, bleibt er angezeigt und gewählt; sonst ist der Ziel-Tab gewählt', () => {
      const { h, api, web, db, notes } = singles();
      h.workspace.activateTab(api);

      const g = h.workspace.groupTabs(api, web);
      expect(active(h)).toBe(api);
      expect(group(h, g).selectedTabId).toBe(api);

      const other = h.workspace.groupTabs(db, notes);
      expect(active(h)).toBe(api);
      expect(group(h, other).selectedTabId).toBe(db);
    });

    it('der gezogene Tab aus einer anderen Gruppe: Sie wählt den nächsten Tab und verschwindet mit ihrem letzten', () => {
      const { h, anna, api, web, db, notes, g } = withGroup();

      const first = h.workspace.groupTabs(notes, api);
      expect(bar(h)).toEqual(['anna', ['kunde', 'web', 'db'], ['notes', 'notes', 'api']]);
      expect(group(h, g).selectedTabId).toBe(web);

      h.workspace.removeTabFromGroup(web);
      const second = h.workspace.groupTabs(anna, db);
      expect(bar(h)).toEqual([['anna', 'anna', 'db'], 'web', ['notes', 'notes', 'api']]);
      expect(h.snapshot().groups.map((x) => x.id).sort()).toEqual([first, second].sort());
    });

    it('verschwindet die alte Gruppe, ist ihr Name für die neue wieder frei', () => {
      const { h, api, web } = singles();
      const old = h.workspace.createGroup(web);
      h.workspace.renameGroup(old, 'api');

      const g = h.workspace.groupTabs(api, web);

      expect(h.snapshot().groups.map((x) => [x.id, x.name])).toEqual([[g, 'api']]);
    });

    it('nicht mit einem Ziel in einer Gruppe, nicht mit sich selbst, nicht mit dem Aufgaben-Tab, nicht für Unbekannte', () => {
      const { h, anna, web, db, notes } = withGroup();
      const tasks = h.workspace.openTasks();
      h.workspace.activateTab(notes);
      const before = h.snapshot();
      const events = h.events.length;
      const saves = (h.storage as MemoryStorage).saves;

      for (const [target, tab] of [
        [web, notes],
        [db, web],
        [notes, notes],
        [tasks, notes],
        [notes, tasks],
        ['gibt-es-nicht', notes],
        [anna, 'gibt-es-nicht'],
      ]) {
        expect(h.workspace.groupTabs(target, tab), `${target} ← ${tab}`).toBe('');
      }

      expect(h.snapshot()).toEqual(before);
      expect(h.events).toHaveLength(events);
      expect((h.storage as MemoryStorage).saves).toBe(saves);
    });

    it('übersteht einen Neustart', async () => {
      const { h, api, db } = singles();
      const g = h.workspace.groupTabs(db, api);

      await h.restart();

      expect(bar(h)).toEqual(['anna', 'web', ['db', 'db', 'api'], 'notes']);
      expect(group(h, g)).toMatchObject({ tabIds: [db, api], selectedTabId: db });
    });
  });

  describe('Umsortieren in der Gruppe', () => {
    it('nach vorne, in die Mitte und nach hinten; der gewählte Tab bleibt der gewählte', () => {
      const { h, api, web, db, g } = withGroup();
      h.workspace.activateTab(web);

      h.workspace.moveTabToGroup(db, g, 0);
      expect(group(h, g)).toMatchObject({ tabIds: [db, api, web], selectedTabId: web });

      h.workspace.moveTabToGroup(web, g, 1);
      expect(group(h, g)).toMatchObject({ tabIds: [db, web, api], selectedTabId: web });

      h.workspace.moveTabToGroup(db, g, 2);
      expect(group(h, g)).toMatchObject({ tabIds: [web, api, db], selectedTabId: web });
      expect(bar(h)).toEqual(['anna', ['kunde', 'web', 'api', 'db'], 'notes']);
      expect(active(h)).toBe(web);
    });

    it('eine Geste speichert und meldet einmal', () => {
      const { h, db, g } = withGroup();
      const count = counts(h);

      h.workspace.moveTabToGroup(db, g, 0);

      expect(count()).toEqual({ saves: 1, tabsEvents: 1 });
      expect(h.storedState().tabs.map((t) => t.name)).toEqual(['anna', 'db', 'api', 'web', 'notes']);
    });

    it('an seinen eigenen Platz ändert nichts, ohne Speichern und ohne Ereignis', () => {
      const { h, web, g } = withGroup();
      const before = h.snapshot();
      const count = counts(h);

      h.workspace.moveTabToGroup(web, g, 1);

      expect(h.snapshot()).toEqual(before);
      expect(count()).toEqual({ saves: 0, tabsEvents: 0 });
    });

    it('ausserhalb gilt das nächste Ende; eine Stelle, die keine ganze Zahl ist, ändert nichts', () => {
      const { h, api, web, db, g } = withGroup();

      h.workspace.moveTabToGroup(api, g, 99);
      expect(group(h, g).tabIds).toEqual([web, db, api]);
      h.workspace.moveTabToGroup(api, g, -5);
      expect(group(h, g).tabIds).toEqual([api, web, db]);

      const before = h.snapshot();
      h.workspace.moveTabToGroup(db, g, 0.5);
      h.workspace.moveTabToGroup(db, g, Number.NaN);
      expect(h.snapshot()).toEqual(before);
    });

    it('ohne Stelle in die eigene Gruppe ändert weiterhin nichts', () => {
      const { h, api, g } = withGroup();
      const before = h.snapshot();

      h.workspace.moveTabToGroup(api, g);

      expect(h.snapshot()).toEqual(before);
    });

    it('die Reihenfolge übersteht einen Neustart', async () => {
      const { h, api, web, db, g } = withGroup();
      h.workspace.moveTabToGroup(db, g, 0);
      h.workspace.moveTabToGroup(api, g, 2);

      await h.restart();

      expect(group(h, g).tabIds).toEqual([db, web, api]);
      expect(bar(h)).toEqual(['anna', ['kunde', 'db', 'web', 'api'], 'notes']);
    });

    it('ein geschlossener Tab kehrt beim Wiederöffnen an seine Stelle nach dem Umsortieren zurück', () => {
      const { h, api, web, db, g } = withGroup();
      h.workspace.moveTabToGroup(api, g, 2);
      expect(group(h, g).tabIds).toEqual([web, db, api]);

      h.workspace.closeTab(db);
      expect(group(h, g).tabIds).toEqual([web, api]);
      h.workspace.reopenClosedTab();

      expect(group(h, g).tabIds).toEqual([web, db, api]);
    });
  });

  describe('in eine andere Gruppe an eine Stelle', () => {
    it('der Tab steht an dieser Stelle; die alte Gruppe wählt den nächsten', () => {
      const { h, anna, api, web, db, notes, g } = withGroup();
      const other = h.workspace.groupTabs(notes, anna);
      h.workspace.activateTab(api);
      const count = counts(h);

      h.workspace.moveTabToGroup(api, other, 1);

      expect(bar(h)).toEqual([['kunde', 'web', 'db'], ['notes', 'notes', 'api', 'anna']]);
      expect(group(h, g).selectedTabId).toBe(web);
      // Angezeigt war api: Er bleibt angezeigt und ist in der neuen Gruppe der gewählte.
      expect(group(h, other)).toMatchObject({ tabIds: [notes, api, anna], selectedTabId: api });
      expect(active(h)).toBe(api);
      expect(count()).toEqual({ saves: 1, tabsEvents: 1 });
      expect(group(h, g).tabIds).toEqual([web, db]);
    });

    it('ein einzelner Tab an den Anfang einer Gruppe; der letzte Tab einer Gruppe nimmt sie mit', () => {
      const { h, anna, notes, g } = withGroup();
      const solo = h.workspace.createGroup(notes);

      h.workspace.moveTabToGroup(anna, g, 0);
      h.workspace.moveTabToGroup(notes, g, 1);

      expect(bar(h)).toEqual([['kunde', 'anna', 'notes', 'api', 'web', 'db']]);
      expect(h.snapshot().groups.map((x) => x.id)).toEqual([g]);
      expect(h.snapshot().groups.find((x) => x.id === solo)).toBeUndefined();
      // Angezeigt ist notes: In der neuen Gruppe ist er der gewählte Tab.
      expect(group(h, g).selectedTabId).toBe(notes);
      expect(active(h)).toBe(notes);
    });
  });

  describe('Herausziehen an eine Stelle der Leiste', () => {
    it('der Tab steht einzeln an dieser Stelle, gezählt wie beim Umsortieren der Leiste', () => {
      const { h, web, g } = withGroup();
      const count = counts(h);

      h.workspace.removeTabFromGroup(web, 0);
      expect(bar(h)).toEqual(['web', 'anna', ['kunde', 'api', 'db'], 'notes']);
      expect(count()).toEqual({ saves: 1, tabsEvents: 1 });

      h.workspace.removeTabFromGroup(group(h, g).tabIds[1], 4);
      expect(bar(h)).toEqual(['web', 'anna', ['kunde', 'api'], 'notes', 'db']);
    });

    it('direkt vor oder hinter die eigene Gruppe, und ausserhalb an das nächste Ende', () => {
      const { h, api, db, notes, g } = withGroup();

      h.workspace.removeTabFromGroup(db, 1);
      expect(bar(h)).toEqual(['anna', 'db', ['kunde', 'api', 'web'], 'notes']);
      h.workspace.removeTabFromGroup(api, 3);
      expect(bar(h)).toEqual(['anna', 'db', ['kunde', 'web'], 'api', 'notes']);
      h.workspace.moveTab(notes, 0);
      h.workspace.moveTabToGroup(api, g);
      h.workspace.removeTabFromGroup(api, 99);
      expect(bar(h)).toEqual(['notes', 'anna', 'db', ['kunde', 'web'], 'api']);
      h.workspace.removeTabFromGroup(group(h, g).tabIds[0], -3);
      expect(bar(h)).toEqual(['web', 'notes', 'anna', 'db', 'api']);
    });

    it('war er der gewählte Tab, wählt die Gruppe den nächsten, sonst den vorherigen', () => {
      const { h, api, web, db, g } = withGroup();
      h.workspace.activateTab(web);
      h.workspace.activateTab(api);
      expect(group(h, g).selectedTabId).toBe(api);
      // Angezeigt ist jetzt ein Tab ausserhalb der Gruppe; die Wahl bleibt.
      h.workspace.activateTab(h.tabNamed('notes').id);

      h.workspace.removeTabFromGroup(api, 0);
      expect(group(h, g).selectedTabId).toBe(web);

      h.workspace.moveTabToGroup(db, g, 0);
      h.workspace.activateTab(web);
      h.workspace.activateTab(h.tabNamed('notes').id);
      h.workspace.removeTabFromGroup(web, 0);
      expect(group(h, g)).toMatchObject({ tabIds: [db], selectedTabId: db });
    });

    it('war er angezeigt, bleibt er angezeigt, jetzt als einzelner Tab', () => {
      const { h, web, g } = withGroup();
      h.workspace.activateTab(web);

      h.workspace.removeTabFromGroup(web, 4);

      expect(active(h)).toBe(web);
      expect(h.tabs().find((t) => t.id === web)?.groupId).toBeUndefined();
      expect(group(h, g).selectedTabId).not.toBe(web);
      expect(bar(h).at(-1)).toBe('web');
    });

    it('der letzte Tab einer Gruppe: Die Gruppe verschwindet, gespeichert ohne sie', () => {
      const { h, api, web, db, g } = withGroup();
      h.workspace.removeTabFromGroup(api, 0);
      h.workspace.removeTabFromGroup(web, 0);
      const count = counts(h);

      h.workspace.removeTabFromGroup(db, 0);

      expect(bar(h)).toEqual(['db', 'web', 'api', 'anna', 'notes']);
      expect(h.snapshot().groups).toEqual([]);
      expect(h.storedState().groups).toEqual([]);
      expect(h.storedState().tabs.every((t) => t.groupId === undefined)).toBe(true);
      expect(count()).toEqual({ saves: 1, tabsEvents: 1 });
      h.workspace.renameGroup(g, 'weg');
      expect(h.snapshot().groups).toEqual([]);
    });

    it('eine Stelle, die keine ganze Zahl ist, und ein einzelner Tab ändern nichts', () => {
      const { h, web, notes } = withGroup();
      const before = h.snapshot();

      h.workspace.removeTabFromGroup(web, 1.5);
      h.workspace.removeTabFromGroup(web, Number.POSITIVE_INFINITY);
      h.workspace.removeTabFromGroup(notes, 0);

      expect(h.snapshot()).toEqual(before);
    });

    it('übersteht einen Neustart', async () => {
      const { h, web } = withGroup();
      h.workspace.removeTabFromGroup(web, 0);

      await h.restart();

      expect(bar(h)).toEqual(['web', 'anna', ['kunde', 'api', 'db'], 'notes']);
    });
  });

  describe('Einfügen eines Eintrags an eine Stelle (reine Regel)', () => {
    const tab = (id: string, special?: boolean): BarEntry<{ id: string; special?: boolean }> => ({
      kind: 'tab',
      tab: { id, special },
    });
    const names = (entries: BarEntry<{ id: string }>[]) =>
      entries.map((e) => (e.kind === 'tab' ? e.tab.id : e.groupId));
    const isTasks = (entry: BarEntry<{ id: string; special?: boolean }>) =>
      entry.kind === 'tab' && entry.tab.special === true;

    it('an die Stelle, ausserhalb an das nächste Ende', () => {
      const entries = [tab('a'), tab('b'), tab('c')];
      expect(names(placeEntry(entries, tab('x'), 0))).toEqual(['x', 'a', 'b', 'c']);
      expect(names(placeEntry(entries, tab('x'), 2))).toEqual(['a', 'b', 'x', 'c']);
      expect(names(placeEntry(entries, tab('x'), 3))).toEqual(['a', 'b', 'c', 'x']);
      expect(names(placeEntry(entries, tab('x'), 9))).toEqual(['a', 'b', 'c', 'x']);
      expect(names(placeEntry(entries, tab('x'), -1))).toEqual(['x', 'a', 'b', 'c']);
      expect(names(entries)).toEqual(['a', 'b', 'c']);
    });

    it('ein Eintrag, den die Seite nicht sieht, zählt nicht mit und bleibt an seiner Stelle', () => {
      const entries = [tab('a'), tab('t', true), tab('b')];
      expect(names(placeEntry(entries, tab('x'), 1, isTasks))).toEqual(['a', 't', 'x', 'b']);
      expect(names(placeEntry(entries, tab('x'), 2, isTasks))).toEqual(['a', 't', 'b', 'x']);
      // Er behält seine Position in der ganzen Leiste, wie beim Umsortieren eines Gasts (`moveTab`, Ticket 61).
      expect(names(placeEntry(entries, tab('x'), 0, isTasks))).toEqual(['x', 't', 'a', 'b']);
    });
  });
});
