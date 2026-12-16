import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { defaultAccountSettings, type ClaudeAccountSettings } from '../../src/shared/accounts';
import type { AccountLimits, TabSnapshot, THubApi, UsageSnapshot } from '../../src/shared/types';
import {
  footAccountText,
  footClaude,
  footClaudeText,
  footForm,
  footTipShown,
  footUsage,
} from '../../src/renderer/tabs/sidebar/sideFooterView';
import { formatPercent, formatTime } from '../../src/renderer/usage/usageItems';
import { fakeComputer } from '../support/fakeComputer';

// Der Fuss der Seitenleiste (Ticket 77) ohne Fenster: welche Werte des Verbrauchs er zeigt, Konto und Modell darüber,
// dazu das Markup aufgeklappt und auf Symbolbreite. Die Zeiten stehen in der Zeit des Rechners, auf dem die Tests laufen.

vi.stubGlobal('document', { body: {}, activeElement: null });
vi.stubGlobal('window', { thub: {} satisfies Partial<THubApi> });

const { SideFooter } = await import('../../src/renderer/tabs/sidebar/SideFooter');

/** Lokaler Zeitpunkt im Dezember 2026. */
const at = (day: number, hours = 0, minutes = 0) => new Date(2026, 11, day, hours, minutes).getTime();

/** Dienstag, 15. Dezember 2026, 10:15 Uhr. */
const NOW = at(15, 10, 15);

/** „38 %“ mit dem geschützten Leerzeichen, wie Balken und Fuss es schreiben. */
const pct = formatPercent;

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
    expect(view.items[0]).toMatchObject({ segments: 5, resetTime: '14:40', warn: false, expired: false });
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

  it('ein Claude-Tab ohne eigene Meldung (frisch gestartet, pausiert): die Limits, aber weder Modell noch Kosten', () => {
    const view = footUsage(USAGE, TABS, 'c1', TWO_ACCOUNTS, NOW);
    expect(view.items).toHaveLength(2);
    expect(view.tabUsage).toBeUndefined();
    expect(view.cost).toBeUndefined();
  });

  it('ohne Abo (keine Limits): nur die Kosten', () => {
    const usage: UsageSnapshot = { tabs: { c1: { modelName: 'Opus 5.5', costUsd: 4.1234 } }, limits: {} };
    const view = footUsage(usage, TABS, 'c1', defaultAccountSettings(), NOW);
    expect(view.items).toEqual([]);
    expect(view.cost).toBe('$4.12');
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
    // Nach dem Reset kein Zeitpunkt mehr, wie im Balken.
    expect(session.resetTime).toBe('14:40');
    expect(week.resetTime).toBeUndefined();
  });

});

describe('Fuss: Konto und Modell', () => {
  const MODEL_USAGE: UsageSnapshot = { ...USAGE, tabs: { c1: { modelName: 'Opus 5.5', effort: 'high' }, c2: { modelName: 'Haiku 5.5' } } };
  const claude = (activeTabId: string | null, accounts = TWO_ACCOUNTS, logins = {}) =>
    footClaude(footUsage(MODEL_USAGE, TABS, activeTabId, accounts, NOW), MODEL_USAGE, accounts, logins);

  it('ab zwei Konten das Konto des Claude-Tabs mit Modell und Effort-Level, wie der Verbrauchsbalken', () => {
    expect(claude('c1')).toEqual({ account: 'Standard', loggedOut: false, model: 'Opus 5.5 · high' });
    expect(footClaudeText(claude('c1'))).toBe('Standard · Opus 5.5 · high');
    // Während eines Wechsels das neue Konto; ein Modell ohne Effort-Level nur mit Namen.
    expect(footClaudeText(claude('c2'))).toBe('Privat · Haiku 5.5');
  });

  it('mit nur einem Konto kein Kontoname, nur das Modell', () => {
    expect(claude('c1', defaultAccountSettings())).toEqual({ loggedOut: false, model: 'Opus 5.5 · high' });
    expect(footAccountText(claude('c1', defaultAccountSettings()))).toBeUndefined();
    expect(footClaudeText(claude('c1', defaultAccountSettings()))).toBe('Opus 5.5 · high');
  });

  it('bevor Claude etwas meldet, ohne Modell; ohne beides „Claude“', () => {
    const fresh = footClaude(footUsage(USAGE, TABS, 'c1', TWO_ACCOUNTS, NOW), USAGE, TWO_ACCOUNTS, {});
    expect(footClaudeText(fresh)).toBe('Standard');
    const nothing = footClaude(footUsage(USAGE, TABS, 'c1', defaultAccountSettings(), NOW), USAGE, defaultAccountSettings(), {});
    expect(footClaudeText(nothing)).toBe('Claude');
  });

  it('das Effort-Level nie ohne Modell; allein zählt es nicht als Angabe (Ticket 57)', () => {
    const usage: UsageSnapshot = { tabs: { c1: { effort: 'high' } }, limits: {} };
    const view = footUsage(usage, TABS, 'c1', defaultAccountSettings(), NOW);
    expect(footClaude(view, usage, defaultAccountSettings(), {})).toEqual({ loggedOut: false });
    expect(view.items).toEqual([]);
    expect(view.cost).toBeUndefined();
  });

  it('ein nicht angemeldetes Konto heisst so', () => {
    const loggedOut = claude('c2', TWO_ACCOUNTS, { k1: { state: 'loggedOut' } });
    expect(loggedOut.loggedOut).toBe(true);
    expect(footAccountText(loggedOut)).toBe('Privat · nicht angemeldet');
    expect(footClaudeText(loggedOut)).toBe('Privat · nicht angemeldet · Haiku 5.5');
  });
});

describe('Fuss: Markup', () => {
  function footer(overrides: Record<string, unknown> = {}): string {
    return renderToStaticMarkup(
      createElement(SideFooter, {
        computer: fakeComputer('eigener'),
        onManageAccounts: vi.fn(),
        viewOnly: false,
        collapsed: false,
        now: NOW,
        usage: USAGE,
        tabs: TABS,
        activeTabId: 'c1',
        accounts: defaultAccountSettings(),
        logins: {},
        ...overrides,
      }),
    );
  }
  const text = (html: string) => html.replace(/<[^>]+>/g, '');

  it('aufgeklappt: ab zwei Konten das Konto als Knopf, Modell, darunter Session, Woche und Kosten', () => {
    const html = footer({
      accounts: TWO_ACCOUNTS,
      usage: { ...USAGE, tabs: { c1: { modelName: 'Opus 5.5', effort: 'high', costUsd: 4.123 } } },
    });
    expect(html).toMatch(/^<div class="side-foot">/);
    // Das Konto ist ein Knopf mit Auswahl, wie im Verbrauchsbalken.
    expect(html).toMatch(/<button type="button" class="usage-account" aria-haspopup="menu" aria-expanded="false" aria-label="Claude-Konto: Standard">/);
    expect(html).toContain('<span class="foot-model">Opus 5.5 · high</span>');
    expect(html.indexOf('foot-claude')).toBeLessThan(html.indexOf('foot-limit'));
    expect(html).toMatch(/class="foot-limit foot-cost"><span class="foot-ic"><\/span><span class="foot-label">API<\/span><span><\/span><span class="foot-pct">\$4\.12<\/span>/);
    expect(html.indexOf('Woche')).toBeLessThan(html.indexOf('foot-cost'));
    // Hinter den Prozenten der Zeitpunkt des Resets, ohne „Reset“ davor; der Titel nennt ihn ganz.
    const session = formatTime(at(15, 14, 40), NOW);
    const week = formatTime(at(21, 9), NOW);
    expect(html).toContain(`<span class="foot-reset" title="Reset ${session}">${session}</span>`);
    expect(html).toContain(`<span class="foot-reset" title="Reset ${week}">${week}</span>`);
    expect([session, week]).toEqual(['14:40', 'Mo 09:00']);
    expect(html).toContain('aria-label="Claude-Verbrauch"');
    expect(text(html)).toContain(`Session${pct(38)}`);
    expect(text(html)).toContain(`Woche${pct(21)}`);
    expect(html.match(/class="foot-mini"/g)).toHaveLength(2);
    expect(html).not.toContain('foot-vbars');
    expect(html).not.toContain('foot-tasks');
    expect(html).not.toContain('keepawake');
    expect(html).not.toContain('aria-label="Einstellungen"');
  });

  it('mit nur einem Konto ohne Kontoname: das Modell vorne', () => {
    const html = footer({ usage: { ...USAGE, tabs: { c1: { modelName: 'Opus 5.5', effort: 'high' } } } });
    expect(html).not.toContain('usage-account');
    expect(html).toContain('<div class="foot-claude"><span class="foot-ic"><svg');
    expect(html).toContain('<span class="foot-model">Opus 5.5 · high</span>');
  });

  it('in einem normalen Terminal und ohne angezeigten Tab gibt es keinen Fuss', () => {
    expect(footer({ activeTabId: 't1' })).toBe('');
    expect(footer({ activeTabId: null })).toBe('');
    expect(footer({ activeTabId: 't1', collapsed: true })).toBe('');
  });

  it('ohne Angaben gedämpft „Noch keine Angaben von Claude“; ohne Kopfzeile steht der Stern davor', () => {
    const html = footer({ usage: { tabs: {}, limits: {} } });
    expect(html).not.toContain('foot-claude');
    expect(html).toContain('class="foot-usage empty"');
    expect(html).toMatch(/<span class="foot-ic"><svg class="spark"[^]*<\/svg><\/span><span class="foot-note">Noch keine Angaben von Claude<\/span>/);
  });

  it('beim Zuschauen steht das Konto ohne Auswahl da', () => {
    const html = footer({ viewOnly: true, accounts: TWO_ACCOUNTS });
    expect(html).toContain('data-view-only="true"');
    expect(html).not.toContain('aria-haspopup="menu"');
  });

  it('auf Symbolbreite: zwei senkrechte Balken, sonst nichts', () => {
    const html = footer({ collapsed: true });
    expect(html).toMatch(/^<div class="side-foot collapsed">/);
    expect(html).toContain(`aria-label="Claude – Claude-Verbrauch: Session ${pct(38)}, Woche ${pct(21)}"`);
    expect(html).not.toContain('foot-claude');
    expect(html.match(/class="foot-vbar"/g)).toHaveLength(2);
    expect(html).not.toContain('foot-mini');
    expect(html).not.toContain('foot-badge');
    expect(html).not.toContain('keepawake');
  });

  it('auf Symbolbreite ohne Angaben leere, gedämpfte Balken', () => {
    const html = footer({ collapsed: true, usage: { tabs: {}, limits: {} } });
    expect(html).toContain('class="foot-vbars empty"');
    expect(html.match(/class="foot-vbar" data-none="true"/g)).toHaveLength(2);
    expect(html).toContain('aria-label="Claude – Claude-Verbrauch: Noch keine Angaben von Claude"');
  });
});

describe('Fuss: Tooltip (Nacharbeit nach dem Review)', () => {
  const connected = { isConnected: true };
  const removed = { isConnected: false };

  it('Form des Fusses: Zeilen, Balken auf Symbolbreite, ohne Claude-Tab keine', () => {
    expect(footForm({ tab: tab('c1') }, false)).toBe('rows');
    expect(footForm({ tab: tab('c1') }, true)).toBe('bars');
    expect(footForm({}, false)).toBeNull();
    expect(footForm({}, true)).toBeNull();
  });

  it('steht nur in derselben Form, über einem Element, das noch da ist', () => {
    expect(footTipShown({ form: 'rows', el: connected }, 'rows')).toBe(true);
    expect(footTipShown({ form: 'bars', el: connected }, 'bars')).toBe(true);
    expect(footTipShown(null, 'rows')).toBe(false);
  });

  it('zu- oder aufgeklappt: Der Tooltip der anderen Form steht nicht mehr', () => {
    expect(footTipShown({ form: 'rows', el: connected }, 'bars')).toBe(false);
    expect(footTipShown({ form: 'bars', el: connected }, 'rows')).toBe(false);
  });

  it('ohne Fuss und zurück im Claude-Tab: Der Tooltip kommt nicht ungefragt an der alten Stelle wieder', () => {
    // Ohne Claude-Tab gibt es keinen Fuss; das überfahrene Element ist ohne mouseleave weg.
    expect(footTipShown({ form: 'rows', el: removed }, null)).toBe(false);
    // Zurück im Claude-Tab steht ein neuer Fuss; das alte Element kommt nicht wieder.
    expect(footTipShown({ form: 'rows', el: removed }, 'rows')).toBe(false);
  });
});
