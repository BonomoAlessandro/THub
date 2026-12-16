import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { ClaudeError, GroupSnapshot, TabSnapshot, TabStatus, THubApi, ToastSnapshot, WorkspaceCommand } from '../../src/shared/types';
import { fakeComputer } from '../support/fakeComputer';

// API-Fehler von Claude in der Oberfläche (Ticket 49), als Markup ohne Fenster: der Fehler-Hinweis für jede Art, der
// rote Punkt am Tab mit Tooltip, der Gruppen-Tab der Tab-Leiste und die Kopfzeile einer zugeklappten Gruppe in der
// Seitenleiste (Ticket 77, seit Ticket 80 beide wählbar) mit dem Fehler am gewählten Tab und als Punkt für die anderen.
// `window.thub` ist nachgemacht und zeichnet die Befehle an den Kern auf.

const sent: WorkspaceCommand[] = [];
vi.stubGlobal('window', { thub: { send: (command) => void sent.push(command) } satisfies Partial<THubApi> });
/** Der Rechner des Tabs (Ticket 60). */
const computer = fakeComputer('own', { onSend: (command) => void sent.push(command) });

// Erst jetzt laden; `window.thub` ist ab hier nachgemacht.
const { ClaudeErrorToastCard } = await import('../../src/renderer/toasts/Toasts');
const { claudeErrorText, claudeErrorTooltip } = await import('../../src/renderer/toasts/claudeErrorText');
const { TabIcon, tabStatusText } = await import('../../src/renderer/tabs/TabIcon');
const { GroupTab } = await import('../../src/renderer/tabs/GroupTab');
const { SideGroupHead } = await import('../../src/renderer/tabs/sidebar/SideRows');
const { groupListLabel, groupTipRows } = await import('../../src/renderer/tabs/groupLabels');

/** Claudes Texte aus der Messung mit Claude Code 2.1.335. */
const CONNECTION_LOST = 'API Error: Connection lost mid-response. The response above may be incomplete.';
const CONNECTION_DROPPED = 'API Error: Connection dropped (ECONNRESET). Check the gateway set in ANTHROPIC_BASE_URL, then try again.';
const OVERLOADED = 'API Error: 529 Overloaded. This is a server-side issue, usually temporary — try again in a moment.';
const RATE_LIMIT = 'API Error: Request rejected (429) · This request would exceed the rate limit for your organization of 50 requests per minute.';
const AUTH = 'Invalid API key · Fix external API key';
const SERVER = 'API Error: 500 Internal server error. This is a server-side issue, usually temporary — try again in a moment.';

/** Der sichtbare Text eines Markups, mit Leerzeichen zwischen den Elementen. */
function text(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function toast(error: ClaudeError): Extract<ToastSnapshot, { kind: 'claudeError' }> {
  return { id: 'toast-7', tabId: 'a', kind: 'claudeError', error };
}

function cardHtml(error: ClaudeError, tabName = 'api'): string {
  return renderToStaticMarkup(
    createElement(ClaudeErrorToastCard, {
      computer,
      toast: toast(error),
      tabName,
      active: false,
      leaving: false,
      onLeft: vi.fn(),
    }),
  );
}

function tab(id: string, name: string, overrides: Partial<TabSnapshot> = {}): TabSnapshot {
  return {
    id,
    name,
    shellId: 'pwsh',
    shellName: 'PowerShell 7',
    cwd: `C:\\dev\\${name}`,
    process: 'running',
    kind: 'claude',
    status: 'idle',
    paused: false,
    ...overrides,
  };
}

describe('Wortlaut je Art', () => {
  it.each<[string, ClaudeError, string, string | undefined]>([
    [
      'Verbindungsabbruch mitten in der Antwort',
      { kind: 'connection', message: CONNECTION_LOST },
      'Verbindung während der Antwort verloren.',
      'Die Antwort ist eventuell unvollständig.',
    ],
    [
      'Verbindungsabbruch, bevor eine Antwort kam',
      { kind: 'connection', message: CONNECTION_DROPPED },
      'Verbindung zur API verloren, bevor eine Antwort kam.',
      'Die Nachricht nochmals senden.',
    ],
    ['Überlastung', { kind: 'overloaded', message: OVERLOADED }, 'Die API ist überlastet.', 'Die Nachricht später nochmals senden.'],
    [
      'Limit',
      { kind: 'rateLimit', message: RATE_LIMIT },
      'Ein Limit ist erreicht.',
      'Die Nachricht nochmals senden, sobald es zurückgesetzt ist.',
    ],
    [
      'Anmeldung, mit API-Schlüssel',
      { kind: 'auth', message: AUTH },
      'Die Anmeldung ist abgelaufen oder der API-Schlüssel ungültig.',
      'Mit /login neu anmelden oder den API-Schlüssel prüfen.',
    ],
    // Derselbe Text passt mit Abo.
    [
      'Anmeldung, mit Abo',
      { kind: 'auth', message: 'API Error: 401 · OAuth token has expired. Please run /login' },
      'Die Anmeldung ist abgelaufen oder der API-Schlüssel ungültig.',
      'Mit /login neu anmelden oder den API-Schlüssel prüfen.',
    ],
  ])('%s', (_label, error, reason, consequence) => {
    expect(claudeErrorText(error)).toEqual({ reason, consequence });
  });

  it('unbekannte Art: Claudes Text ohne „API Error:“, ohne Folge', () => {
    expect(claudeErrorText({ kind: 'other', message: SERVER })).toEqual({
      reason: '500 Internal server error. This is a server-side issue, usually temporary — try again in a moment.',
    });
    expect(claudeErrorText({ kind: 'other', message: '' })).toEqual({ reason: 'Claude hat die Antwort mit einem Fehler beendet.' });
  });

  it('Tooltip: „API-Fehler: …“ mit dem Grund, ein langer Text von Claude gekürzt', () => {
    expect(claudeErrorTooltip({ kind: 'connection', message: CONNECTION_LOST })).toBe(
      'API-Fehler: Verbindung während der Antwort verloren',
    );
    expect(claudeErrorTooltip({ kind: 'rateLimit', message: RATE_LIMIT })).toBe('API-Fehler: Ein Limit ist erreicht');
    const long = claudeErrorTooltip({ kind: 'other', message: `API Error: ${'x'.repeat(300)}` });
    expect(long.length).toBeLessThanOrEqual('API-Fehler: '.length + 120);
    expect(long.endsWith('…')).toBe(true);
  });
});

describe('Fehler-Hinweis', () => {
  it('Verbindungsabbruch: rot markiert, „API-Fehler · api“, darunter die beiden Zeilen aus dem Ticket', () => {
    const html = cardHtml({ kind: 'connection', message: CONNECTION_LOST });

    expect(html).toMatch(/^<div class="toast error" role="alert" title="„api“ öffnen" data-toast-kind="claudeError" data-error-kind="connection">/);
    expect(html).toContain('<span class="t-err" aria-hidden="true">');
    expect(text(html)).toBe(
      'API-Fehler · api Verbindung während der Antwort verloren. Die Antwort ist eventuell unvollständig. Zum Tab wechseln',
    );
    // Ohne Countdown und mit × zum Schliessen.
    expect(html).not.toContain('t-progress');
    expect(html).toContain('aria-label="Hinweis schliessen"');
  });

  it.each<[ClaudeError, string]>([
    [{ kind: 'overloaded', message: OVERLOADED }, 'Die API ist überlastet. Die Nachricht später nochmals senden.'],
    [{ kind: 'rateLimit', message: RATE_LIMIT }, 'Ein Limit ist erreicht. Die Nachricht nochmals senden, sobald es zurückgesetzt ist.'],
    [
      { kind: 'auth', message: AUTH },
      'Die Anmeldung ist abgelaufen oder der API-Schlüssel ungültig. Mit /login neu anmelden oder den API-Schlüssel prüfen.',
    ],
    [
      { kind: 'other', message: SERVER },
      '500 Internal server error. This is a server-side issue, usually temporary — try again in a moment.',
    ],
  ])('Art %o', (error, body) => {
    const html = cardHtml(error, 'Kunde X › web');
    expect(html).toContain(`data-error-kind="${error.kind}"`);
    expect(text(html)).toBe(`API-Fehler · Kunde X › web ${body} Zum Tab wechseln`);
  });
});

describe('roter Punkt am Tab', () => {
  it('Symbol: der Punkt wie bei „fertig“, mit data-s="error" (Farbe im CSS)', () => {
    const html = renderToStaticMarkup(createElement(TabIcon, { kind: 'claude', status: 'error' }));
    expect(html).toBe('<span class="st" data-s="error" aria-hidden="true"><span class="st-dot"></span></span>');
  });

  it('Tooltip: „API-Fehler: …“ mit der Art; ohne Angaben nur „API-Fehler“', () => {
    expect(tabStatusText(tab('a', 'api', { status: 'error', error: { kind: 'connection', message: CONNECTION_LOST } }))).toBe(
      'API-Fehler: Verbindung während der Antwort verloren',
    );
    expect(tabStatusText(tab('a', 'api', { status: 'error' }))).toBe('API-Fehler');
    expect(tabStatusText(tab('a', 'api', { status: 'finished' }))).toBe('Claude ist fertig (noch nicht angeschaut)');
  });

  it('die Farbe ist die Fehlerfarbe, für Tab, Punkt am Pfeil und Punkt einer zugeklappten Gruppe, hell und dunkel', async () => {
    const fs = await import('node:fs');
    const css = fs.readFileSync(new URL('../../src/renderer/styles/app.css', import.meta.url), 'utf8');
    const sidebarCss = fs.readFileSync(new URL('../../src/renderer/styles/sidebar.css', import.meta.url), 'utf8');
    const tokens = fs.readFileSync(new URL('../../src/renderer/styles/tokens.css', import.meta.url), 'utf8');
    expect(css).toMatch(/\.st\[data-s='error'\] \{\s*color: var\(--st-error\);/);
    expect(css).toMatch(/\.grp-dot\[data-s='error'\] \{\s*background: var\(--st-error\);/);
    expect(sidebarCss).toMatch(/\.side-dot\[data-s='error'\] \{\s*background: var\(--st-error\);/);
    expect(tokens.match(/--st-error: var\(--danger\);/g)).toHaveLength(2);
  });
});

describe('Kopfzeile einer zugeklappten Gruppe (Ticket 40, seit Ticket 77 in der Seitenleiste)', () => {
  const lost: ClaudeError = { kind: 'connection', message: CONNECTION_LOST };

  /** Die Gruppe „Kunde X“ mit api (gewählt), web und db. */
  function kunde(status: Record<'a' | 'w' | 'd', TabStatus>, shown: Pick<GroupSnapshot, 'status' | 'dot'>) {
    const withError = (s: TabStatus) => (s === 'error' ? { error: lost } : {});
    const tabs = [
      tab('a', 'api', { groupId: 'g', status: status.a, ...withError(status.a) }),
      tab('w', 'web', { groupId: 'g', status: status.w, ...withError(status.w) }),
      tab('d', 'db', { groupId: 'g', status: status.d, ...withError(status.d) }),
    ];
    const group: GroupSnapshot = { id: 'g', name: 'Kunde X', tabIds: ['a', 'w', 'd'], selectedTabId: 'a', ...shown };
    return { group, tabs };
  }

  function headHtml(group: GroupSnapshot, tabs: TabSnapshot[]): string {
    return renderToStaticMarkup(
      createElement(SideGroupHead, {
        group,
        selected: tabs.find((t) => t.id === group.selectedTabId)!,
        entry: 0,
        open: false,
        active: false,
        renaming: null,
        dropTarget: false,
        onClick: () => 'show' as const,
        onToggle: vi.fn(),
        onStartRename: vi.fn(),
        onFinishRename: vi.fn(),
        onHover: vi.fn(),
        onPointerDown: vi.fn(),
        onContextMenu: vi.fn(),
      }),
    );
  }

  it('Fehler am gewählten Tab: das rote Symbol an der Kopfzeile, im Tooltip mit der Art; kein Punkt', () => {
    const { group, tabs } = kunde({ a: 'error', w: 'idle', d: 'working' }, { status: 'error', dot: 'none' });

    const html = headHtml(group, tabs);
    expect(html).toMatch(/<\/button><span class="st" data-s="error" aria-hidden="true"><span class="st-dot"><\/span><\/span>/);
    expect(html).not.toContain('side-dot');
    expect(groupTipRows(group, tabs[0], tabs).at(-1)).toEqual({
      label: 'Status',
      value: 'API-Fehler: Verbindung während der Antwort verloren',
    });
  });

  it('Fehler an einem anderen Tab: roter Punkt an der Kopfzeile, der Tooltip nennt ihn; vor fertig, nach wartet', () => {
    const { group, tabs } = kunde({ a: 'idle', w: 'finished', d: 'error' }, { status: 'idle', dot: 'error' });

    const html = headHtml(group, tabs);
    expect(html).toContain('<span class="side-dot" data-s="error" aria-hidden="true"></span>');
    expect(groupTipRows(group, tabs[0], tabs).slice(-3)).toEqual([
      { label: 'Status', value: 'Ruht' },
      { label: 'Andere', value: 'db hat einen API-Fehler' },
      { label: '', value: 'web ist fertig' },
    ]);

    const waiting = kunde({ a: 'idle', w: 'error', d: 'waiting' }, { status: 'idle', dot: 'waiting' });
    expect(groupTipRows(waiting.group, waiting.tabs[0], waiting.tabs).slice(-2)).toEqual([
      { label: 'Andere', value: 'db wartet auf dich' },
      { label: '', value: 'web hat einen API-Fehler' },
    ]);
  });
});

describe('Gruppen-Tab der Tab-Leiste (Ticket 40)', () => {
  const lost: ClaudeError = { kind: 'connection', message: CONNECTION_LOST };

  /** Die Gruppe „Kunde X“ mit api (gewählt), web und db. */
  function kunde(status: Record<'a' | 'w' | 'd', TabStatus>, shown: Pick<GroupSnapshot, 'status' | 'dot'>) {
    const withError = (s: TabStatus) => (s === 'error' ? { error: lost } : {});
    const tabs = [
      tab('a', 'api', { groupId: 'g', status: status.a, ...withError(status.a) }),
      tab('w', 'web', { groupId: 'g', status: status.w, ...withError(status.w) }),
      tab('d', 'db', { groupId: 'g', status: status.d, ...withError(status.d) }),
    ];
    const group: GroupSnapshot = { id: 'g', name: 'Kunde X', tabIds: ['a', 'w', 'd'], selectedTabId: 'a', ...shown };
    return { group, tabs };
  }

  function groupTabHtml(group: GroupSnapshot, tabs: TabSnapshot[]): string {
    return renderToStaticMarkup(
      createElement(GroupTab, {
        group,
        selected: tabs.find((t) => t.id === group.selectedTabId)!,
        members: tabs,
        active: false,
        renaming: null,
        dragging: false,
        dropTarget: false,
        listOpen: false,
        onClick: vi.fn(),
        onToggleList: vi.fn(),
        onStartRename: vi.fn(),
        onFinishRename: vi.fn(),
        onHover: vi.fn(),
        onPointerDown: vi.fn(),
        onContextMenu: vi.fn(),
      }),
    );
  }

  it('Fehler am gewählten Tab: das rote Symbol am Gruppen-Tab; kein Punkt', () => {
    const { group, tabs } = kunde({ a: 'error', w: 'idle', d: 'working' }, { status: 'error', dot: 'none' });

    const html = groupTabHtml(group, tabs);
    expect(html).toMatch(/^<div class="tab group"[^>]*><span class="st" data-s="error" aria-hidden="true"><span class="st-dot"><\/span><\/span>/);
    expect(html).not.toContain('grp-dot');
  });

  it('Fehler an einem anderen Tab: roter Punkt am Pfeil, der Pfeil nennt ihn', () => {
    const { group, tabs } = kunde({ a: 'idle', w: 'finished', d: 'error' }, { status: 'idle', dot: 'error' });

    const html = groupTabHtml(group, tabs);
    expect(html).toContain('<span class="grp-dot" data-s="error" aria-hidden="true"></span>');
    expect(html).toContain('aria-label="Tabs der Gruppe, ein anderer Tab hat einen API-Fehler"');
    expect(groupListLabel(group, tabs)).toBe('Tabs der Gruppe, ein anderer Tab hat einen API-Fehler');

    const two = kunde({ a: 'idle', w: 'error', d: 'error' }, { status: 'idle', dot: 'error' });
    expect(groupListLabel(two.group, two.tabs)).toBe('Tabs der Gruppe, 2 andere Tabs haben einen API-Fehler');
  });
});
