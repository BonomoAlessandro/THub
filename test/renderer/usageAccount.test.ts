import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STANDARD_ACCOUNT_ID, type ClaudeAccountSettings } from '../../src/shared/accounts';
import type {
  AccountLimits,
  AccountLogin,
  Settings,
  TabSnapshot,
  THubApi,
  UsageSnapshot,
  WorkspaceCommand,
} from '../../src/shared/types';
import { fakeComputer } from '../support/fakeComputer';

// Konto zum Verbrauch (Ticket 54), als Markup ohne Fenster: der Verbrauchsbalken der Tab-Leiste und der Fuss der
// Seitenleiste (Ticket 77) mit einem Konto (ohne Kontoname) und mit zwei Konten (Kontoname mit Pfeil, „· nicht
// angemeldet“), dazu im Balken das Effort-Level (Ticket 57), der Tooltip des Kontonamens,
// der Tooltip zum Verbrauch mit den Ständen der anderen Konten, das Menü der Auswahl, die Rückfrage mit und ohne Warnung,
// die Einstellungen ohne Schalter „Verbrauchsbalken“ und wann der Fuss überhaupt steht. Menüs und Dialoge hängen sich
// sonst an `document.body`; hier zeichnen sie an Ort und Stelle.

vi.mock('react-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-dom')>();
  return { ...actual, createPortal: (node: ReactNode) => node };
});

const sent: WorkspaceCommand[] = [];
vi.stubGlobal('document', { body: {} });
vi.stubGlobal('window', {
  thub: {
    send: (command) => void sent.push(command),
    loadAppInfo: () => new Promise(() => {}),
    pickDirectory: () => Promise.resolve(null),
  } satisfies Partial<THubApi>,
});

/** Der Rechner des Claude-Tabs (Ticket 60). */
const computer = fakeComputer('own', { onSend: (command) => void sent.push(command) });

// Erst jetzt laden: Die Einstellungen lesen `window.thub` beim Laden.
const { AccountSwitcher } = await import('../../src/renderer/usage/AccountSwitcher');
const { UsageBar } = await import('../../src/renderer/usage/UsageBar');
const { UsageTooltipContent } = await import('../../src/renderer/usage/UsageTooltipContent');
const { AccountSwitchDialog } = await import('../../src/renderer/usage/AccountSwitchDialog');
const { SideFooter } = await import('../../src/renderer/tabs/sidebar/SideFooter');
const {
  accountLabel,
  accountMenuItems,
  accountTooltip,
  otherAccountRows,
  shownAccount,
  switchQuestion,
  usageTab,
  MANAGE_ACCOUNTS_LABEL,
} = await import('../../src/renderer/usage/usageAccount');
const { usageTooltip } = await import('../../src/renderer/usage/usageItems');
const { accountNoticeText, accountUsers } = await import('../../src/renderer/settings/accountsText');
const { Menu } = await import('../../src/renderer/popup/Menu');
const { SettingsDialog } = await import('../../src/renderer/settings/SettingsDialog');
const { normalizeSettings } = await import('../../src/main/workspace/schema');

/** Der sichtbare Text eines Markups, mit Leerzeichen zwischen den Elementen. */
function text(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Das geschützte Leerzeichen zwischen Zahl und Prozent, wie der Fuss es schreibt. */
const NB = String.fromCharCode(0xa0);

/** Mittwoch, 2. Dezember 2026, 10:00 Ortszeit. */
const NOW = new Date(2026, 11, 2, 10, 0).getTime();
const HOUR = 3_600_000;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  sent.length = 0;
});
afterEach(() => vi.useRealTimers());

const ONE: ClaudeAccountSettings = { standardName: 'Standard', extra: [], defaultId: STANDARD_ACCOUNT_ID, rules: [], lastNumber: 0 };
const TWO: ClaudeAccountSettings = {
  standardName: 'Firma',
  extra: [{ id: 'k1', name: 'Privat', createdAt: 1 }],
  defaultId: STANDARD_ACCOUNT_ID,
  rules: [],
  lastNumber: 1,
};
const THREE: ClaudeAccountSettings = { ...TWO, extra: [...TWO.extra, { id: 'k2', name: 'Kunde', createdAt: 2 }], lastNumber: 2 };

const LOGINS: Record<string, AccountLogin> = {
  standard: { state: 'loggedIn', email: 'firma@example.com', orgName: 'Beispiel AG', checking: false },
  k1: { state: 'loggedIn', email: 'privat@example.com', checking: false },
  k2: { state: 'loggedOut', checking: false },
};

function tab(id: string, change: Partial<TabSnapshot> = {}): TabSnapshot {
  return {
    id,
    name: id,
    shellId: 'cmd',
    shellName: 'cmd',
    cwd: 'C:\\proj',
    process: 'running',
    kind: 'claude',
    status: 'idle',
    paused: false,
    accountId: STANDARD_ACCOUNT_ID,
    ...change,
  };
}

function limits(session: number, week: number, change: Partial<AccountLimits> = {}): AccountLimits {
  return {
    session: { usedPercent: session, resetsAt: NOW + 2 * HOUR },
    week: { usedPercent: week, resetsAt: NOW + 50 * HOUR },
    extra: [],
    reportedAt: NOW - 15 * 60_000,
    tabId: 'a',
    tabName: 'a',
    ...change,
  };
}

const USAGE: UsageSnapshot = {
  tabs: { a: { modelId: 'claude-opus-5-5', modelName: 'Opus 5.5', costUsd: 4.12 } },
  limits: { standard: limits(38, 21), k1: limits(40, 12, { tabId: 'b', tabName: 'privat', reportedAt: NOW - 75 * 60_000 }) },
};

/** Der Fuss der Seitenleiste mit dem angezeigten Claude-Tab `shown`. */
function footer(accounts: ClaudeAccountSettings, shown: TabSnapshot, usage = USAGE, logins = LOGINS): string {
  return renderToStaticMarkup(
    createElement(SideFooter, {
      computer,
      onManageAccounts: vi.fn(),
      viewOnly: false,
      collapsed: false,
      now: NOW,
      usage,
      tabs: [shown],
      activeTabId: shown.id,
      accounts,
      logins,
    }),
  );
}

/** Session, Woche und Kosten im Fuss als Text. */
function usageText(html: string): string {
  const start = html.indexOf('<div class="foot-usage');
  if (start < 0) throw new Error('Kein Verbrauch im Fuss');
  return text(html.slice(start));
}

/** Der Verbrauchsbalken der Tab-Leiste mit dem angezeigten Claude-Tab `shown`. */
function bar(accounts: ClaudeAccountSettings, shown: TabSnapshot, usage = USAGE, logins = LOGINS): string {
  return renderToStaticMarkup(
    createElement(UsageBar, { computer, usage, tab: shown, tabs: [shown], accounts, logins, onManageAccounts: vi.fn() }),
  );
}

/** Die sichtbare Zeile des Balkens als Text. */
function rowText(html: string): string {
  return text(/<div class="usage-row">.*?<\/div>/.exec(html)![0]);
}

describe('Verbrauchsbalken mit Effort-Level (Ticket 57)', () => {
  const model = (html: string) => /<span class="usage-item usage-model">.*?<\/svg><\/span>(.*?)<\/span>(?=<span class="usage-sep">)/.exec(html)![1];

  it('das Level steht gedämpft im Eintrag des Modells', () => {
    const usage = { ...USAGE, tabs: { a: { ...USAGE.tabs.a, effort: 'high' } } };
    expect(model(bar(ONE, tab('a'), usage))).toBe(
      '<span class="usage-value">Opus 5.5</span><span class="usage-effort">· high</span>',
    );
  });

  it('ohne Level nur das Modell, ohne „·“', () => {
    expect(model(bar(ONE, tab('a')))).toBe('<span class="usage-value">Opus 5.5</span>');
  });
});

describe('Verbrauchsbalken mit Konto (Ticket 54)', () => {
  it('mit einem Konto wie bisher: kein Kontoname, die Limits des heutigen Kontos', () => {
    const html = bar(ONE, tab('a'));
    expect(html).not.toContain('usage-account');
    expect(rowText(html)).toBe('Opus 5.5 Session 38 % Reset 12:00 API $4.12 Woche 21 % Reset Fr 12:00');
  });

  it('mit zwei Konten links der Name des Kontos des Tabs als Knopf mit Pfeil, dann die Limits genau dieses Kontos', () => {
    const html = bar(TWO, tab('b', { accountId: 'k1' }));
    expect(html).toMatch(
      /^<footer class="usage-bar" data-level="0"><button type="button" class="usage-account" aria-haspopup="menu" aria-expanded="false" aria-label="Claude-Konto: Privat"><span class="usage-account-name">Privat<\/span><svg class="i"/,
    );
    expect(html).toContain('<path d="m6 9 6 6 6-6"></path></svg></button><span class="usage-sep"></span>');
    expect(rowText(html)).toBe('Session 40 % Reset 12:00 Woche 12 % Reset Fr 12:00');
  });

  it('ein nicht angemeldetes Konto: „<Name> · nicht angemeldet“; ein Konto ohne Meldung: „Noch keine Angaben von Claude“', () => {
    const html = bar(THREE, tab('c', { accountId: 'k2' }));
    expect(html).toContain('<button type="button" class="usage-account" data-logged-out="true"');
    expect(html).toContain('<span class="usage-account-name">Kunde · nicht angemeldet</span>');
    expect(rowText(html)).toBe('Noch keine Angaben von Claude');
  });

  it('während eines Wechsels nennt der Balken schon das neue Konto, und der Knopf ruht', () => {
    const switching = tab('a', { kind: 'terminal', accountId: undefined, switchingTo: 'k1' });
    // Modell und Kosten sind mit der Claude-Zuordnung weggefallen.
    const html = bar(TWO, switching, { ...USAGE, tabs: {} });
    expect(html).toContain('aria-label="Claude-Konto: Privat" disabled=""');
    expect(rowText(html)).toBe('Session 40 % Reset 12:00 Woche 12 % Reset Fr 12:00');
  });

  it('Beschriftung des Kontonamens: erst ab zwei Konten, nicht angemeldet mit Zusatz', () => {
    expect(accountLabel(ONE, STANDARD_ACCOUNT_ID, LOGINS.standard)).toBeNull();
    expect(accountLabel(TWO, 'k1', LOGINS.k1)).toEqual({ text: 'Privat', loggedOut: false });
    expect(accountLabel(THREE, 'k2', LOGINS.k2)).toEqual({ text: 'Kunde · nicht angemeldet', loggedOut: true });
    expect(accountLabel(TWO, 'k1', undefined)).toEqual({ text: 'Privat', loggedOut: false });
  });
});

describe('Fuss mit Konto (Ticket 54)', () => {
  it('mit einem Konto wie bisher: kein Kontoname, die Limits des heutigen Kontos', () => {
    const html = footer(ONE, tab('a'));
    expect(html).not.toContain('usage-account');
    expect(usageText(html)).toBe('Session 38 % 12:00 Woche 21 % Fr 12:00 API $4.12');
  });

  it('mit zwei Konten der Name des Kontos des Tabs als Knopf mit Pfeil, dann die Limits genau dieses Kontos', () => {
    const html = footer(TWO, tab('b', { accountId: 'k1' }));
    expect(html).toContain(
      '<button type="button" class="usage-account" aria-haspopup="menu" aria-expanded="false" aria-label="Claude-Konto: Privat"><span class="usage-account-name">Privat</span><svg class="i"',
    );
    expect(html).toContain('<path d="m6 9 6 6 6-6"></path></svg></button>');
    expect(html).not.toContain('usage-sep');
    expect(usageText(html)).toBe('Session 40 % 12:00 Woche 12 % Fr 12:00');
  });

  it('ein nicht angemeldetes Konto: „<Name> · nicht angemeldet“; ein Konto ohne Meldung: „Noch keine Angaben von Claude“', () => {
    const html = footer(THREE, tab('c', { accountId: 'k2' }));
    expect(html).toContain('<button type="button" class="usage-account" data-logged-out="true"');
    expect(html).toContain('<span class="usage-account-name">Kunde · nicht angemeldet</span>');
    expect(usageText(html)).toBe('Noch keine Angaben von Claude');
  });

  it('während eines Wechsels nennt der Fuss schon das neue Konto, und der Knopf ruht', () => {
    const switching = tab('a', { kind: 'terminal', accountId: undefined, switchingTo: 'k1' });
    expect(shownAccount(switching)).toBe('k1');
    // Modell und Kosten sind mit der Claude-Zuordnung weggefallen.
    const html = footer(TWO, switching, { ...USAGE, tabs: {} });
    expect(html).toContain('aria-label="Claude-Konto: Privat" disabled=""');
    expect(usageText(html)).toBe('Session 40 % 12:00 Woche 12 % Fr 12:00');
  });

  it('Tooltip des Kontonamens: E-Mail-Adresse und Organisation, sonst der Anmeldestand', () => {
    expect(accountTooltip(LOGINS.standard)).toBe('firma@example.com · Beispiel AG');
    expect(accountTooltip(LOGINS.k1)).toBe('privat@example.com');
    expect(accountTooltip(LOGINS.k2)).toBe('nicht angemeldet');
    expect(accountTooltip({ state: 'loggedIn', checking: false })).toBe('angemeldet');
    expect(accountTooltip(undefined)).toBe('Stand unbekannt');
  });

  it('der Tooltip zum Verbrauch nennt darunter die anderen Konten mit Stand und Zeit, oder „noch keine Angaben“', () => {
    const others = otherAccountRows(THREE, STANDARD_ACCOUNT_ID, USAGE.limits, NOW);
    expect(others).toEqual([
      { label: 'Privat', value: `Session 40${NB}%, Woche 12${NB}% · Stand 08:45` },
      { label: 'Kunde', value: 'noch keine Angaben' },
    ]);
    expect(otherAccountRows(ONE, STANDARD_ACCOUNT_ID, USAGE.limits, NOW)).toEqual([]);

    const html = renderToStaticMarkup(
      createElement(UsageTooltipContent, {
        title: 'Firma · Opus 5.5',
        tooltip: usageTooltip(USAGE.tabs.a, USAGE.limits.standard, NOW, 'a'),
        others,
      }),
    );
    expect(text(html)).toBe(
      'Firma · Opus 5.5 Modell claude-opus-5-5 API $4.12 für diese Session Session 38 % · Reset 12:00, noch 2 h ' +
        'Woche 21 % · Reset Fr 12:00, noch 2 Tage 2 h Stand 09:45 aus Tab „a“ Andere Konten ' +
        'Privat Session 40 %, Woche 12 % · Stand 08:45 Kunde noch keine Angaben ' +
        'Die Limits stammen aus der letzten Antwort an Claude. Verbrauch an einem anderen Ort zeigt der Balken erst nach der nächsten Antwort.',
    );
  });

  it('ein abgelaufenes Limit eines anderen Kontos zählt mit 0 % wie im Fuss', () => {
    const expired = { k1: limits(80, 30, { session: { usedPercent: 80, resetsAt: NOW - HOUR } }) };
    expect(otherAccountRows(TWO, STANDARD_ACCOUNT_ID, expired, NOW)).toEqual([
      { label: 'Privat', value: `Session 0${NB}%, Woche 30${NB}% · Stand 09:45` },
    ]);
  });
});

describe('Auswahl des Kontos (Ticket 54)', () => {
  it('alle Konten mit dem aktuellen angehakt, darunter der Anmeldestand, ein Trenner und „Konten verwalten …“', () => {
    expect(accountMenuItems(THREE, 'k1', LOGINS)).toEqual([
      { kind: 'account', accountId: STANDARD_ACCOUNT_ID, label: 'Firma', sub: 'firma@example.com · Beispiel AG', checked: false },
      { kind: 'account', accountId: 'k1', label: 'Privat', sub: 'privat@example.com', checked: true },
      { kind: 'account', accountId: 'k2', label: 'Kunde', sub: 'nicht angemeldet', checked: false },
      { kind: 'separator' },
      { kind: 'manage', label: MANAGE_ACCOUNTS_LABEL },
    ]);
    expect(accountMenuItems(TWO, STANDARD_ACCOUNT_ID, {})[0]).toEqual({
      kind: 'account',
      accountId: STANDARD_ACCOUNT_ID,
      label: 'Firma',
      checked: true,
    });
  });

  it('als Menü wie die übrigen Menüs von THub: Haken beim aktuellen Konto, Trenner, „Konten verwalten …“', () => {
    const entries = accountMenuItems(TWO, 'k1', LOGINS).map((item) =>
      item.kind === 'separator'
        ? item
        : item.kind === 'manage'
          ? { kind: 'item' as const, label: item.label, run: vi.fn() }
          : { kind: 'item' as const, label: item.label, sub: item.sub, checked: item.checked, run: vi.fn() },
    );
    const html = renderToStaticMarkup(createElement(Menu, { label: 'Claude-Konto', entries, anchor: { x: 0, y: 0 }, onClose: vi.fn() }));
    expect(html).toContain('<div class="menu" role="menu" aria-label="Claude-Konto" tabindex="-1">');
    const items = [...html.matchAll(/<button [^>]*role="menuitem(?:radio)?"[^>]*>.*?<\/button>/g)].map((m) => m[0]);
    expect(items.map(text)).toEqual(['Firma firma@example.com · Beispiel AG', 'Privat privat@example.com', 'Konten verwalten …']);
    expect(items[0]).toContain('role="menuitemradio" aria-checked="false"');
    expect(items[1]).toContain('role="menuitemradio" aria-checked="true"');
    expect(items[1]).toContain('<span class="mi-check"><svg class="i"');
    expect(items[0]).toContain('<span class="mi-check"></span>');
    expect(items[2]).toContain('role="menuitem"');
    expect(html).toContain('<div class="menu-sep" role="separator"></div><button');
  });

  it('das Konto im Fuss ist zu Beginn zu (die Auswahl öffnet ein Klick)', () => {
    const html = renderToStaticMarkup(
      createElement(AccountSwitcher, {
        computer,
        tab: tab('a'),
        label: { text: 'Firma', loggedOut: false },
        accountId: STANDARD_ACCOUNT_ID,
        accounts: TWO,
        logins: LOGINS,
        onManageAccounts: vi.fn(),
      }),
    );
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('role="menu"');
  });
});

describe('Rückfrage beim Wechsel (Ticket 54)', () => {
  function dialog(status: TabSnapshot['status']): string {
    return renderToStaticMarkup(
      createElement(AccountSwitchDialog, { question: switchQuestion(TWO, STANDARD_ACCOUNT_ID, 'k1', status), onAnswer: vi.fn() }),
    );
  }

  it('ohne Warnung, wenn Claude ruht', () => {
    const html = dialog('idle');
    expect(text(html)).toBe(
      'Zum Konto „Privat“ wechseln? Claude in diesem Tab mit dem Konto „Privat“ neu starten? Das Gespräch beginnt neu. ' +
        'Das bisherige Gespräch bleibt im Konto „Firma“; THub setzt es nicht mehr fort. Abbrechen Neu starten',
    );
    expect(html).not.toContain('switch-warning');
    expect(html).toContain('<button type="button" class="btn" data-autofocus="true">Abbrechen</button>');
    expect(html).toContain('<button type="button" class="btn primary">Neu starten</button>');
  });

  it('mit Warnung, wenn Claude arbeitet (oder auf eine Antwort wartet)', () => {
    const html = dialog('working');
    expect(html).toContain('<p class="switch-warning" role="alert"><svg class="i"');
    expect(text(html)).toContain('Das Gespräch beginnt neu. Claude arbeitet gerade. Die laufende Antwort wird abgebrochen. Das bisherige');
    expect(switchQuestion(TWO, STANDARD_ACCOUNT_ID, 'k1', 'waiting').warning).toBe(
      'Claude wartet auf deine Antwort. Die laufende Antwort wird abgebrochen.',
    );
    expect(switchQuestion(TWO, STANDARD_ACCOUNT_ID, 'k1', 'finished')).not.toHaveProperty('warning');
  });

  it('mit Warnung, wenn ein Programm läuft, das Claude gestartet hat (der Wechsel beendet es)', () => {
    const html = dialog('processes');
    expect(html).toContain('<p class="switch-warning" role="alert"><svg class="i"');
    expect(text(html)).toBe(
      'Zum Konto „Privat“ wechseln? Claude in diesem Tab mit dem Konto „Privat“ neu starten? Das Gespräch beginnt neu. ' +
        'Es läuft noch ein Programm, das Claude gestartet hat. Es wird beim Wechsel beendet. ' +
        'Das bisherige Gespräch bleibt im Konto „Firma“; THub setzt es nicht mehr fort. Abbrechen Neu starten',
    );
    expect(switchQuestion(TWO, STANDARD_ACCOUNT_ID, 'k1', 'idle')).not.toHaveProperty('warning');
  });
});

describe('Hinweis und Entfernen (Ticket 54)', () => {
  it('Claude endet beim Wechsel nicht: Fehler-Hinweis, das Konto bleibt', () => {
    expect(accountNoticeText({ kind: 'switchFailed', account: 'Privat', current: 'Firma', tab: 'api' })).toEqual({
      title: 'Nicht zum Konto „Privat“ gewechselt',
      message: 'Claude im Tab „api“ hat sich nicht beendet. Der Tab bleibt beim Konto „Firma“.',
      error: true,
    });
  });

  it('ein Konto nutzt auch ein Tab, der es von Hand gewählt hat oder gerade darauf wechselt', () => {
    const tabs = [
      tab('a', { accountId: 'k1' }),
      tab('b', { kind: 'terminal', accountId: undefined, chosenAccountId: 'k1' }),
      tab('c', { accountId: STANDARD_ACCOUNT_ID, switchingTo: 'k1' }),
      tab('d', { accountId: STANDARD_ACCOUNT_ID, chosenAccountId: STANDARD_ACCOUNT_ID }),
    ];
    expect(accountUsers(tabs, 'k1').map((t) => t.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('Wann Balken bzw. Fuss stehen (Ticket 54)', () => {
  const claudeTab = tab('a');
  const terminalTab = tab('t', { kind: 'terminal', accountId: undefined });
  const tasksTab = tab('x', { special: 'tasks' });
  const pausedTab = tab('p', { paused: true, status: 'paused', process: 'pending' });

  it('in jedem Claude-Tab, auch dem Aufgaben-Tab und einem pausierten, nie in einem normalen Terminal-Tab', () => {
    const tabs = [claudeTab, terminalTab, tasksTab, pausedTab];
    expect(usageTab(tabs, 'a')).toBe(claudeTab);
    expect(usageTab(tabs, 'x')).toBe(tasksTab);
    expect(usageTab(tabs, 'p')).toBe(pausedTab);
    expect(usageTab(tabs, 't')).toBeUndefined();
    expect(usageTab(tabs, null)).toBeUndefined();
  });

  it('auch mit gespeichertem usageBar: false: Die Einstellung gibt es nicht mehr', () => {
    const settings = normalizeSettings({ usageBar: false, theme: 'dark' });
    expect(settings).not.toHaveProperty('usageBar');
    expect(usageTab([claudeTab], 'a')).toBe(claudeTab);
  });

  it('während eines Wechsels bleibt er stehen, auch wenn Claude gerade nicht läuft', () => {
    const switching = tab('s', { kind: 'terminal', accountId: undefined, switchingTo: 'k1' });
    expect(usageTab([switching], 's')).toBe(switching);
  });
});

describe('Einstellungen ohne Schalter „Verbrauchsbalken“ (Ticket 54)', () => {
  it('der Abschnitt „Darstellung“ hat keinen Schalter für den Balken, nur Design, Tabs (Ticket 80) und Schriftgrösse', () => {
    const settings: Settings = normalizeSettings({ claudeAccounts: TWO });
    const html = renderToStaticMarkup(
      createElement(SettingsDialog, {
        settings,
        homeDir: 'C:\\Users\\tester',
        shells: [{ id: 'cmd', name: 'cmd' }],
        defaultShellId: 'cmd',
        accountLogins: LOGINS,
        tabs: [],
        toasts: [],
        onClose: vi.fn(),
      }),
    );
    expect(html).not.toContain('Verbrauchsbalken');
    expect(html).not.toContain('Statuszeile');
    const display = /<h4 class="set-page-title">Darstellung<\/h4>(.*?)<\/section>/.exec(html)?.[1] ?? '';
    expect([...display.matchAll(/<div class="set-label">([^<]+)<\/div>/g)].map((m) => m[1])).toEqual([
      'Design',
      'Tabs',
      'Schriftgrösse im Terminal',
    ]);
    expect(html).toContain('<h4 class="set-page-title">Claude-Konten</h4><p class="set-desc acct-intro">');
  });
});
