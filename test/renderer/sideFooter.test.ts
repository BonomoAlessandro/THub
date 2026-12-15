import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { defaultAccountSettings, type ClaudeAccountSettings } from '../../src/shared/accounts';
import type { Task } from '../../src/shared/tasks';
import { timeline } from '../../src/shared/timeline';
import type { AccountLimits, TabSnapshot, THubApi, UsageSnapshot } from '../../src/shared/types';
import {
  footUsage,
  footUsageTitle,
  nextTask,
  NOTHING_DUE_TEXT,
  tasksLine,
  tasksLineText,
} from '../../src/renderer/tabs/sidebar/sideFooterView';
import { tasksDue } from '../../src/renderer/tasks/tasksOverview';
import { formatPercent } from '../../src/renderer/usage/usageItems';

// Der Fuss der Seitenleiste (Ticket 77, Ergänzung nach dem ersten Ausprobieren) ohne Fenster: der Text der Zeile der
// Aufgaben, die nächste anstehende Aufgabe, welche Werte des Verbrauchs er zeigt, dazu das Markup aufgeklappt und auf
// Symbolbreite. Die Zeiten stehen in der Zeit des Rechners, auf dem die Tests laufen.

vi.stubGlobal('document', { body: {}, activeElement: null });
vi.stubGlobal('window', { thub: {} satisfies Partial<THubApi> });

const { SideFooter } = await import('../../src/renderer/tabs/sidebar/SideFooter');

/** Lokaler Zeitpunkt im Dezember 2026. */
const at = (day: number, hours = 0, minutes = 0) => new Date(2026, 11, day, hours, minutes).getTime();

/** Dienstag, 15. Dezember 2026, 10:15 Uhr. */
const NOW = at(15, 10, 15);
const REMINDER = '09:00';

let created = 0;

function task(id: string, title: string, values: { termine?: string[]; frist?: string; doneAt?: number } = {}): Task {
  return {
    id,
    listId: 'l1',
    title,
    note: '',
    termine: values.termine ?? [],
    frist: values.frist ?? null,
    createdAt: ++created,
    doneAt: values.doneAt ?? null,
    acknowledged: { termine: [], frist: null },
  };
}

/** „38 %“ mit dem geschützten Leerzeichen, wie Balken und Fuss es schreiben. */
const pct = formatPercent;

const next = (tasks: Task[]) => nextTask(timeline(tasks, REMINDER, NOW), REMINDER, NOW);

describe('Fuss: Zeile der Aufgaben', () => {
  it('dieselbe Zahl wie am Knopf „Aufgaben“, mit dem, was sie zählt', () => {
    expect(tasksLineText(tasksLine({ overdue: 0, today: 3 }))).toBe('3 heute fällig');
    expect(tasksLineText(tasksLine({ overdue: 2, today: 0 }))).toBe('2 überfällig');
    expect(tasksLineText(tasksLine({ overdue: 1, today: 2 }))).toBe('3 fällig, davon 1 überfällig');
    expect(tasksLine({ overdue: 1, today: 2 })).toEqual({ count: 3, label: 'fällig, davon 1 überfällig', overdue: true });
    expect(tasksLine({ overdue: 0, today: 1 }).overdue).toBe(false);
  });

  it('nichts fällig: eine ruhige Zeile ohne Zahl', () => {
    expect(tasksLine({ overdue: 0, today: 0 })).toEqual({ count: 0, label: NOTHING_DUE_TEXT, overdue: false });
    expect(tasksLineText(tasksLine({ overdue: 0, today: 0 }))).toBe('Nichts fällig');
  });

  it('zählt aus der Zeitleiste genau Überfällig und Heute, wie der Knopf; Erledigtes und Späteres nie', () => {
    const tl = timeline(
      [
        task('a', 'Zertifikat erneuern', { frist: '2026-12-14' }),
        task('b', 'Rechnung prüfen', { termine: ['2026-12-15T14:00'] }),
        task('c', 'Installer testen', { termine: ['2026-12-16'] }),
        task('d', 'Doku aufräumen'),
        task('e', 'Erledigt', { termine: ['2026-12-15'], doneAt: NOW }),
      ],
      REMINDER,
      NOW,
    );
    const line = tasksLine(tasksDue(tl));
    expect(line.count).toBe(tl.count);
    expect(tasksLineText(line)).toBe('2 fällig, davon 1 überfällig');
  });
});

describe('Fuss: nächste anstehende Aufgabe', () => {
  it('die oberste Zeile der Übersicht: in „Heute“ zuerst, was früher ansteht, mit Uhrzeit', () => {
    const tasks = [
      task('b', 'Review lesen', { termine: ['2026-12-15T16:00'] }),
      task('a', 'Rechnung prüfen', { termine: ['2026-12-15T14:00'] }),
    ];
    expect(next(tasks)).toEqual({ taskId: 'a', title: 'Rechnung prüfen', time: '14:00', overdue: false });
    expect(next(tasks)?.taskId).toBe(timeline(tasks, REMINDER, NOW).groups[0].entries[0].task.id);
  });

  it('ein vorbeigegangener Termin von heute bleibt oben, wie in der Übersicht', () => {
    const tasks = [
      task('später', 'Rechnung prüfen', { termine: ['2026-12-15T14:00'] }),
      task('früh', 'Anrufen', { termine: ['2026-12-15T08:00'] }),
    ];
    expect(next(tasks)).toMatchObject({ taskId: 'früh', time: '08:00' });
  });

  it('ohne Uhrzeit heute nur der Titel; ein liegengebliebener Termin von gestern ebenso', () => {
    expect(next([task('a', 'Post holen', { termine: ['2026-12-15'] })])).toMatchObject({ title: 'Post holen', time: null });
    expect(next([task('a', 'Altlast', { termine: ['2026-12-14T08:00'] })])).toMatchObject({ title: 'Altlast', time: null });
  });

  it('Überfälliges kommt vor Heute; die Uhrzeit ist die der Frist, falls heute', () => {
    const tasks = [
      task('heute', 'Rechnung prüfen', { termine: ['2026-12-15T08:00'] }),
      task('über', 'Zertifikat erneuern', { frist: '2026-12-14' }),
    ];
    expect(next(tasks)).toEqual({ taskId: 'über', title: 'Zertifikat erneuern', time: null, overdue: true });
    expect(next([task('über', 'Formular', { frist: '2026-12-15T09:00', termine: ['2026-12-14T08:00'] })])).toEqual({
      taskId: 'über',
      title: 'Formular',
      time: 'bis 09:00',
      overdue: true,
    });
  });

  it('die Uhrzeit des Werts, der einordnet: der frühere von Termin und Frist, bei Gleichstand die Frist', () => {
    expect(next([task('a', 'A', { termine: ['2026-12-15T14:00'], frist: '2026-12-15T16:00' })])?.time).toBe('14:00');
    expect(next([task('a', 'A', { termine: ['2026-12-16T08:00'], frist: '2026-12-15T12:00' })])?.time).toBe('bis 12:00');
    expect(next([task('a', 'A', { termine: ['2026-12-15T14:00'], frist: '2026-12-15T14:00' })])?.time).toBe('bis 14:00');
    // Termin heute ohne Uhrzeit (09:00 nach `reminderTime`) vor der Frist um 16:00: ohne Uhrzeit, nur der Titel.
    expect(next([task('a', 'A', { termine: ['2026-12-15'], frist: '2026-12-15T16:00' })])?.time).toBeNull();
  });

  it('nichts fällig: keine nächste Aufgabe, auch wenn morgen etwas ansteht', () => {
    expect(next([])).toBeNull();
    expect(next([task('a', 'Installer testen', { termine: ['2026-12-16T09:00'] }), task('b', 'Ohne Termin')])).toBeNull();
  });
});

/** Ein Stand der Limits, gemeldet aus Tab `tabId`. */
function limits(session: number | null, week: number | null, extra: Partial<AccountLimits> = {}): AccountLimits {
  const result: AccountLimits = { extra: [], reportedAt: NOW - 60_000, tabId: 'c1', tabName: 'api', ...extra };
  if (session !== null) result.session = { usedPercent: session, resetsAt: at(15, 14, 40) };
  if (week !== null) result.week = { usedPercent: week, resetsAt: at(21, 9) };
  return result;
}

function tab(id: string, overrides: Partial<TabSnapshot> = {}): TabSnapshot {
  return {
    id,
    name: id,
    shellId: 'cmd',
    shellName: 'cmd',
    cwd: 'C:\\kunde',
    process: 'running',
    kind: 'terminal',
    status: 'idle',
    paused: false,
    ...overrides,
  };
}

const TWO_ACCOUNTS: ClaudeAccountSettings = {
  ...defaultAccountSettings(),
  extra: [{ id: 'k1', name: 'Privat', createdAt: 1 }],
  defaultId: 'k1',
  lastNumber: 1,
};
const USAGE: UsageSnapshot = { tabs: {}, limits: { standard: limits(38, 21), k1: limits(70, null) } };
const TABS = [
  tab('t1'),
  tab('c1', { kind: 'claude', accountId: 'standard' }),
  tab('c2', { kind: 'claude', accountId: 'standard', switchingTo: 'k1' }),
];

describe('Fuss: welche Werte des Verbrauchs', () => {
  it('in einem Claude-Tab die seines Kontos, wie der Verbrauchsbalken', () => {
    const view = footUsage(USAGE, TABS, 'c1', TWO_ACCOUNTS, NOW);
    expect(view.accountId).toBe('standard');
    expect(view.tab?.id).toBe('c1');
    expect(view.items.map((i) => `${i.label} ${i.percent}`)).toEqual([`Session ${pct(38)}`, `Woche ${pct(21)}`]);
    expect(view.items[0]).toMatchObject({ segments: 5, reset: 'Reset 14:40', warn: false, expired: false });
  });

  it('während eines Wechsels die des neuen Kontos', () => {
    expect(footUsage(USAGE, TABS, 'c2', TWO_ACCOUNTS, NOW).accountId).toBe('k1');
  });

  it('sonst, auch ohne angezeigten Tab, die zuletzt bekannten des Standard-Kontos', () => {
    const view = footUsage(USAGE, TABS, 't1', TWO_ACCOUNTS, NOW);
    expect(view.accountId).toBe('k1');
    expect(view.tab).toBeUndefined();
    expect(view.items.map((i) => `${i.label} ${i.percent}`)).toEqual([`Session ${pct(70)}`]);
    expect(footUsage(USAGE, TABS, null, TWO_ACCOUNTS, NOW).accountId).toBe('k1');
    expect(footUsage(USAGE, TABS, 't1', defaultAccountSettings(), NOW).accountId).toBe('standard');
  });

  it('ohne Angaben keine Limits (dann „Noch keine Angaben von Claude“)', () => {
    expect(footUsage({ tabs: {}, limits: {} }, TABS, 't1', defaultAccountSettings(), NOW).items).toEqual([]);
    // Ein Konto mit Stand, aber ohne Session und Woche (etwa nur ein Ausgabenlimit) zeigt ebenfalls nichts.
    const onlyExtra: UsageSnapshot = { tabs: {}, limits: { standard: limits(null, null) } };
    expect(footUsage(onlyExtra, TABS, 't1', defaultAccountSettings(), NOW).items).toEqual([]);
  });

  it('ab 90 % hervorgehoben, nach dem Reset 0 % und gedämpft, wie im Balken', () => {
    const usage: UsageSnapshot = {
      tabs: {},
      limits: { standard: { ...limits(93, 21), week: { usedPercent: 40, resetsAt: NOW - 1 } } },
    };
    const [session, week] = footUsage(usage, TABS, 't1', defaultAccountSettings(), NOW).items;
    expect(session).toMatchObject({ percent: pct(93), warn: true, expired: false });
    expect(week).toMatchObject({ percent: pct(0), warn: false, expired: true, segments: 0 });
  });

  it('Titel des Tooltips: mit einem Konto „Verbrauch“, sonst mit Konto, ohne Claude-Tab als Standard-Konto', () => {
    expect(footUsageTitle(defaultAccountSettings(), { accountId: 'standard' })).toBe('Verbrauch');
    expect(footUsageTitle(TWO_ACCOUNTS, footUsage(USAGE, TABS, 'c1', TWO_ACCOUNTS, NOW))).toBe('Verbrauch · Standard');
    expect(footUsageTitle(TWO_ACCOUNTS, footUsage(USAGE, TABS, 't1', TWO_ACCOUNTS, NOW))).toBe(
      'Verbrauch · Privat (Standard-Konto)',
    );
  });
});

describe('Fuss: Markup', () => {
  const DUE_TASKS = [
    task('a', 'Rechnung prüfen', { termine: ['2026-12-15T14:00'] }),
    task('b', 'Review lesen', { termine: ['2026-12-15T16:00'] }),
    task('c', 'Zertifikat erneuern', { frist: '2026-12-14' }),
  ];

  function footer(overrides: Record<string, unknown> = {}): string {
    return renderToStaticMarkup(
      createElement(SideFooter, {
        collapsed: false,
        timeline: timeline(DUE_TASKS, REMINDER, NOW),
        reminderTime: REMINDER,
        now: NOW,
        tasksActive: false,
        onOpenTasks: vi.fn(),
        usage: USAGE,
        tabs: TABS,
        activeTabId: 'c1',
        accounts: defaultAccountSettings(),
        keepAwake: false,
        keepAwakeMode: 'system',
        onOpenSettings: vi.fn(),
        onMenuClosed: vi.fn(),
        ...overrides,
      }),
    );
  }
  const text = (html: string) => html.replace(/<[^>]+>/g, '');

  it('aufgeklappt: Aufgaben, Verbrauch, dann Wachhalten mit Pfeil und Zahnrad in einer Zeile', () => {
    const html = footer();
    expect(html).toMatch(/^<div class="side-foot">/);
    expect(html).toContain('<span class="foot-count" data-overdue="true">3</span>');
    expect(text(html)).toContain('3 fällig, davon 1 überfällig');
    // Die nächste: die überfällige zuerst, ohne Uhrzeit (Frist gestern).
    expect(html).toMatch(/class="foot-next" data-task-id="c" data-overdue="true"><span class="foot-title">Zertifikat erneuern/);
    expect(html).toContain('aria-label="Claude-Verbrauch"');
    expect(text(html)).toContain(`Session${pct(38)}`);
    expect(text(html)).toContain(`Woche${pct(21)}`);
    expect(html.match(/class="foot-mini"/g)).toHaveLength(2);
    const order = ['class="foot-tasks"', 'class="foot-usage"', 'class="foot-buttons"', 'class="keepawake"', 'aria-label="Stufe wählen"', 'aria-label="Einstellungen"'];
    const positions = order.map((part) => html.indexOf(part));
    expect(positions.every((i) => i >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    expect(html).not.toContain('foot-vbars');
  });

  it('die nächste Aufgabe mit Uhrzeit; nichts fällig ruhig ohne Zahl und ohne zweite Zeile', () => {
    const today = footer({ timeline: timeline(DUE_TASKS.slice(0, 2), REMINDER, NOW) });
    expect(text(today)).toContain('2 heute fällig');
    expect(today).toContain('<span class="foot-time">14:00</span><span class="foot-title">Rechnung prüfen</span>');
    const none = footer({ timeline: timeline([], REMINDER, NOW) });
    expect(none).toContain('<span class="foot-line" data-none="true">Nichts fällig</span>');
    expect(none).not.toContain('foot-count');
    expect(none).not.toContain('foot-next');
  });

  it('ohne Angaben gedämpft „Noch keine Angaben von Claude“, auch in einem normalen Terminal', () => {
    const html = footer({ usage: { tabs: {}, limits: {} }, activeTabId: 't1' });
    expect(html).toContain('class="foot-usage empty"');
    expect(html).toContain('<span class="foot-note">Noch keine Angaben von Claude</span>');
  });

  it('Aufgaben-Tab angezeigt: hervorgehoben; Wachhalten an: der Schalter steht auf an', () => {
    const html = footer({ tasksActive: true, keepAwake: true });
    expect(html).toContain('class="foot-tasks on"');
    expect(html).toContain('aria-current="page"');
    expect(html).toMatch(/class="icon-btn ka-switch on" role="switch" aria-checked="true"/);
  });

  it('auf Symbolbreite: Aufgaben-Symbol mit Abzeichen, zwei senkrechte Balken, Wachhalten ohne Pfeil, Zahnrad', () => {
    const html = footer({ collapsed: true });
    expect(html).toMatch(/^<div class="side-foot collapsed">/);
    expect(html).toContain('aria-label="Aufgaben" aria-description="3 fällig, davon 1 überfällig"');
    expect(html).toContain('<span class="foot-badge" data-overdue="true">3</span>');
    expect(html).toContain(`aria-label="Claude-Verbrauch: Session ${pct(38)}, Woche ${pct(21)}"`);
    expect(html.match(/class="foot-vbar"/g)).toHaveLength(2);
    expect(html).toContain('class="keepawake compact"');
    expect(html).not.toContain('aria-label="Stufe wählen"');
    expect(html).toContain('aria-label="Einstellungen"');
    expect(html).not.toContain('foot-text');
    expect(html).not.toContain('foot-mini');
  });

  it('auf Symbolbreite ohne Fälliges kein Abzeichen, ohne Angaben leere, gedämpfte Balken', () => {
    const html = footer({ collapsed: true, timeline: timeline([], REMINDER, NOW), usage: { tabs: {}, limits: {} } });
    expect(html).not.toContain('foot-badge');
    expect(html).toContain('class="foot-vbars empty"');
    expect(html.match(/class="foot-vbar" data-none="true"/g)).toHaveLength(2);
    expect(html).toContain('aria-label="Claude-Verbrauch: Noch keine Angaben von Claude"');
  });
});
