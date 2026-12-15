import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { defaultAccountSettings, type ClaudeAccountSettings } from '../../src/shared/accounts';
import type { AccountLimits, TabSnapshot, THubApi, UsageSnapshot } from '../../src/shared/types';
import { footUsage, footUsageTitle } from '../../src/renderer/tabs/sidebar/sideFooterView';
import { formatPercent } from '../../src/renderer/usage/usageItems';

// Der Fuss der Seitenleiste (Ticket 77, Ergänzung nach dem ersten Ausprobieren) ohne Fenster: welche Werte des
// Verbrauchs er zeigt, dazu das Markup aufgeklappt und auf Symbolbreite. Aufgaben, Wachhalten und Zahnrad stehen nach
// dem zweiten Ausprobieren wieder in der Titelleiste. Die Zeiten stehen in der Zeit des Rechners, auf dem die Tests laufen.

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
  function footer(overrides: Record<string, unknown> = {}): string {
    return renderToStaticMarkup(
      createElement(SideFooter, {
        collapsed: false,
        now: NOW,
        usage: USAGE,
        tabs: TABS,
        activeTabId: 'c1',
        accounts: defaultAccountSettings(),
        ...overrides,
      }),
    );
  }
  const text = (html: string) => html.replace(/<[^>]+>/g, '');

  it('aufgeklappt: nur der Verbrauch, Session und Woche mit Mini-Balken; keine Aufgaben, kein Wachhalten, kein Zahnrad', () => {
    const html = footer();
    expect(html).toMatch(/^<div class="side-foot">/);
    expect(html).toContain('aria-label="Claude-Verbrauch"');
    expect(text(html)).toContain(`Session${pct(38)}`);
    expect(text(html)).toContain(`Woche${pct(21)}`);
    expect(html.match(/class="foot-mini"/g)).toHaveLength(2);
    expect(html).not.toContain('foot-vbars');
    expect(html).not.toContain('foot-tasks');
    expect(html).not.toContain('keepawake');
    expect(html).not.toContain('aria-label="Einstellungen"');
  });

  it('ohne Angaben gedämpft „Noch keine Angaben von Claude“, auch in einem normalen Terminal', () => {
    const html = footer({ usage: { tabs: {}, limits: {} }, activeTabId: 't1' });
    expect(html).toContain('class="foot-usage empty"');
    expect(html).toContain('<span class="foot-note">Noch keine Angaben von Claude</span>');
  });

  it('auf Symbolbreite: zwei senkrechte Balken, sonst nichts', () => {
    const html = footer({ collapsed: true });
    expect(html).toMatch(/^<div class="side-foot collapsed">/);
    expect(html).toContain(`aria-label="Claude-Verbrauch: Session ${pct(38)}, Woche ${pct(21)}"`);
    expect(html.match(/class="foot-vbar"/g)).toHaveLength(2);
    expect(html).not.toContain('foot-mini');
    expect(html).not.toContain('foot-badge');
    expect(html).not.toContain('keepawake');
  });

  it('auf Symbolbreite ohne Angaben leere, gedämpfte Balken', () => {
    const html = footer({ collapsed: true, usage: { tabs: {}, limits: {} } });
    expect(html).toContain('class="foot-vbars empty"');
    expect(html.match(/class="foot-vbar" data-none="true"/g)).toHaveLength(2);
    expect(html).toContain('aria-label="Claude-Verbrauch: Noch keine Angaben von Claude"');
  });
});
