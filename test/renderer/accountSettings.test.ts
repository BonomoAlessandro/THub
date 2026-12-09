import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { STANDARD_ACCOUNT_ID, type ClaudeAccountSettings } from '../../src/shared/accounts';
import type { AccountLogin, TabSnapshot, THubApi, ToastSnapshot, WorkspaceCommand } from '../../src/shared/types';
import { fakeComputer } from '../support/fakeComputer';

// Claude-Konten in der Oberfläche (Ticket 53), als Markup ohne Fenster: der Abschnitt „Claude-Konten“ in den Einstellungen
// mit einem und mit drei Konten, angemeldet und nicht, das Formular zum Anlegen mit dem Häkchen (aus), die Regeln, kein
// „Entfernen“ beim heutigen Konto, die Meldung bei einem ungültigen Namen; der Tooltip eines Claude-Tabs mit seinem Konto;
// die Texte der Hinweise und Rückfragen. `window.thub` ist nachgemacht und zeichnet die Befehle auf.

const sent: WorkspaceCommand[] = [];
vi.stubGlobal('window', { thub: { send: (command) => void sent.push(command) } satisfies Partial<THubApi> });
/** Der Rechner, von dem die Hinweise stammen (Ticket 60). */
const computer = fakeComputer('own', { onSend: (command) => void sent.push(command) });

// Erst jetzt laden; `window.thub` ist ab hier nachgemacht.
const { AccountAddForm, AccountSettings } = await import('../../src/renderer/settings/AccountSettings');
const { accountNameMessage, accountNoticeText, accountUsers, inUseText, loginText, logoutQuestion, removeQuestion } =
  await import('../../src/renderer/settings/accountsText');
const { TabTipContent, tabTipRows } = await import('../../src/renderer/tabs/TabTip');
const { groupTipRows } = await import('../../src/renderer/tabs/groupLabels');
const { ErrorToastCard } = await import('../../src/renderer/toasts/Toasts');

/** Der sichtbare Text eines Markups, mit Leerzeichen zwischen den Elementen. */
function text(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const ONE: ClaudeAccountSettings = { standardName: 'Standard', extra: [], defaultId: STANDARD_ACCOUNT_ID, rules: [], lastNumber: 0 };

const THREE: ClaudeAccountSettings = {
  standardName: 'Firma',
  extra: [
    { id: 'k1', name: 'Privat', createdAt: 1 },
    { id: 'k3', name: 'Kunde', createdAt: 3 },
  ],
  defaultId: 'k1',
  rules: [
    { folder: 'C:\\workspace\\custom', accountId: 'k1' },
    { folder: 'C:\\workspace\\custom\\kunde', accountId: 'k3' },
  ],
  lastNumber: 3,
};

const LOGINS: Record<string, AccountLogin> = {
  standard: { state: 'loggedIn', email: 'firma@example.com', orgName: 'Beispiel AG', checking: false },
  k1: { state: 'loggedIn', email: 'privat@example.com', checking: false },
  k3: { state: 'loggedOut', checking: false },
};

function tab(id: string, name: string, change: Partial<TabSnapshot> = {}): TabSnapshot {
  return {
    id,
    name,
    shellId: 'pwsh',
    shellName: 'PowerShell 7',
    cwd: 'C:\\workspace\\custom\\thub',
    process: 'running',
    kind: 'claude',
    status: 'idle',
    paused: false,
    ...change,
  };
}

function section(
  accounts: ClaudeAccountSettings,
  logins: Record<string, AccountLogin> = {},
  options: { initialAdding?: boolean; notice?: Extract<ToastSnapshot, { kind: 'accountNotice' }> | null } = {},
): string {
  return renderToStaticMarkup(
    createElement(AccountSettings, {
      accounts,
      logins,
      tabs: [],
      notice: options.notice ?? null,
      send: vi.fn(),
      pickFolder: () => Promise.resolve(null),
      onLoginOpened: vi.fn(),
      initialAdding: options.initialAdding,
    }),
  );
}

/** Das Markup einer Zeile der Konten-Liste. */
function row(html: string, accountId: string): string {
  const match = new RegExp(`<div class="acct-row[^"]*" data-account-id="${accountId}">(.*?)</div></div>(?=<div class="acct-row|</div>)`).exec(html);
  if (!match) throw new Error(`Keine Zeile ${accountId} in ${html}`);
  return match[0];
}

describe('Abschnitt „Claude-Konten“', () => {
  it('mit einem Konto: das heutige „Standard“ als Standard-Konto, ohne „Entfernen“, dazu Anlegen und Regeln', () => {
    const html = section(ONE, { standard: { state: 'loggedOut', checking: false } });
    // Überschrift und Hülle stellt seit Ticket 56 der Bereich „Claude-Konten“ der Einstellungen.
    expect(html).toMatch(/^<p class="set-desc acct-intro">/);
    expect(text(html)).toBe(
      'Jedes weitere Konto hat einen eigenen Ordner mit Anmeldung, Einstellungen und Verlauf. Neue ' +
        'Claude-Sessions starten mit dem Konto der passenden Regel, sonst mit dem Standard-Konto (◉). Anmelden nicht angemeldet ' +
        '+ Konto hinzufügen Regeln (Ordner → Konto) Gilt für neue Sessions in diesem Ordner und darunter; die genaueste ' +
        'Regel gewinnt. + Regel hinzufügen',
    );
    const standard = row(html, STANDARD_ACCOUNT_ID);
    expect(standard).toContain('name="claude-default-account" checked=""');
    expect(standard).toContain('value="Standard"');
    expect(standard).not.toContain('Entfernen');
  });

  it('mit drei Konten: heutiges zuerst, Anmeldestand mit E-Mail-Adresse bzw. Organisation, Standard gewählt', () => {
    const html = section(THREE, LOGINS);
    const ids = [...html.matchAll(/data-account-id="([^"]+)"/g)].map((m) => m[1]);
    expect(ids).toEqual([STANDARD_ACCOUNT_ID, 'k1', 'k3']);

    const firma = row(html, STANDARD_ACCOUNT_ID);
    expect(text(firma)).toBe('Abmelden firma@example.com · Beispiel AG angemeldet');
    expect(firma).toContain('value="Firma"');
    expect(firma).not.toContain('checked');
    expect(firma).toContain('data-login="loggedIn"');

    const privat = row(html, 'k1');
    expect(text(privat)).toBe('Abmelden Entfernen privat@example.com angemeldet');
    expect(privat).toContain('checked=""');
    expect(privat).toContain('aria-label="Privat als Standard-Konto"');

    const kunde = row(html, 'k3');
    expect(text(kunde)).toBe('Anmelden Entfernen nicht angemeldet');
    expect(kunde).toContain('data-login="loggedOut"');
  });

  it('ohne Meldung des Kerns „Stand unbekannt“, während des ersten Holens „wird geprüft …“', () => {
    expect(text(row(section(ONE), STANDARD_ACCOUNT_ID))).toBe('Anmelden Stand unbekannt');
    expect(text(row(section(ONE, { standard: { state: 'unknown', checking: true } }), STANDARD_ACCOUNT_ID))).toBe(
      'Anmelden wird geprüft …',
    );
  });

  it('die Regeln: Ordner, Pfeil, Auswahl des Kontos mit dem gewählten und „Entfernen“', () => {
    const html = section(THREE, LOGINS);
    const rules = /<div class="acct-rules">(.*?)<\/div><button/.exec(html)?.[1] ?? '';
    expect(text(rules)).toBe(
      'C:\\workspace\\custom → Firma Privat Kunde Entfernen C:\\workspace\\custom\\kunde → Firma Privat Kunde Entfernen',
    );
    expect(rules).toContain('<select class="select" aria-label="Konto für C:\\workspace\\custom">');
    expect(rules).toContain('<option value="k1" selected="">Privat</option>');
    expect(rules).toContain('<option value="k3" selected="">Kunde</option>');
  });

  it('das Formular zum Anlegen: Name und das Häkchen „Einstellungen … übernehmen“, anfangs aus', () => {
    const html = section(ONE, {}, { initialAdding: true });
    const form = /<div class="acct-add-form">.*?<\/div><\/div>(?=<div class="acct-sub">)/.exec(html)?.[0] ?? '';
    expect(text(form)).toBe('Einstellungen und persönliche CLAUDE.md vom Standard-Konto übernehmen Abbrechen Konto anlegen');
    expect(form).toContain('<input type="checkbox"/>');
    expect(form).toContain('aria-label="Name des neuen Kontos"');
    expect(form).toContain('<button type="button" class="btn sm primary" disabled="">Konto anlegen</button>');
    expect(html).not.toContain('+ Konto hinzufügen');
  });

  it('ein vergebener Name zeigt die Meldung unter dem Feld, „Konto anlegen“ geht dann nicht', () => {
    const html = renderToStaticMarkup(
      createElement(AccountAddForm, { accounts: THREE, send: vi.fn(), onDone: vi.fn(), initialName: ' privat' }),
    );
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('<div class="acct-name-error" id="acct-name-error-new">Ein Konto „Privat“ gibt es schon.</div>');
    expect(html).toContain('disabled=""');
    const ok = renderToStaticMarkup(
      createElement(AccountAddForm, { accounts: THREE, send: vi.fn(), onDone: vi.fn(), initialName: 'Hobby' }),
    );
    expect(ok).not.toContain('acct-name-error');
    expect(ok).toContain('<button type="button" class="btn sm primary">Konto anlegen</button>');
  });

  it('ein Hinweis des Kerns zu den Konten steht auch im Abschnitt, mit ×', () => {
    const html = section(THREE, LOGINS, {
      notice: { id: 'toast-3', kind: 'accountNotice', notice: { kind: 'inUse', account: 'Privat', tabs: ['api'] } },
    });
    expect(html).toContain('<div class="acct-notice error" role="alert">');
    expect(text(/<div class="acct-notice.*$/.exec(html)![0])).toBe(
      'Konto „Privat“ nicht entfernt Der Tab „api“ nutzt das Konto „Privat“. Schliesse ihn, oder starte darin Claude und ' +
        'wechsle über den Kontonamen unten links auf ein anderes Konto; dann lässt es sich entfernen.',
    );
  });
});

describe('Texte zu den Konten', () => {
  it('Meldung beim Umbenennen wie bei einer Liste', () => {
    expect(accountNameMessage(THREE, 'k1', '')).toBe('Der Name darf nicht leer sein.');
    expect(accountNameMessage(THREE, 'k1', 'FIRMA')).toBe('Ein Konto „Firma“ gibt es schon.');
    expect(accountNameMessage(THREE, 'k1', 'PRIVAT')).toBeNull();
    expect(accountNameMessage(THREE, STANDARD_ACCOUNT_ID, 'Kunde')).toBe('Ein Konto „Kunde“ gibt es schon.');
  });

  it('Anmeldestand in Worten', () => {
    expect(loginText(LOGINS.standard)).toEqual({ identity: 'firma@example.com · Beispiel AG', state: 'angemeldet' });
    expect(loginText({ state: 'loggedIn', orgName: 'Beispiel AG', checking: true })).toEqual({
      identity: 'Beispiel AG',
      state: 'angemeldet',
    });
    expect(loginText({ state: 'loggedIn', checking: false })).toEqual({ identity: '', state: 'angemeldet' });
    expect(loginText(undefined)).toEqual({ identity: '', state: 'Stand unbekannt' });
  });

  it('wer ein Konto nutzt, und die Rückfragen', () => {
    const tabs = [tab('a', 'api', { accountId: 'k1' }), tab('b', 'web', { accountId: 'k1' }), tab('c', 'x', { kind: 'terminal' })];
    expect(accountUsers(tabs, 'k1').map((t) => t.name)).toEqual(['api', 'web']);
    expect(inUseText('Privat', ['api', 'web', 'docs'])).toBe(
      'Die Tabs „api“, „web“ und „docs“ nutzen das Konto „Privat“. Schliesse sie, oder starte darin Claude und wechsle über ' +
        'den Kontonamen unten links auf ein anderes Konto; dann lässt es sich entfernen.',
    );
    expect(removeQuestion('Privat', THREE.rules.slice(0, 1))).toEqual({
      title: 'Konto „Privat“ entfernen?',
      text: [
        'Mit dem Konto verschwindet die Regel für „C:\\workspace\\custom“.',
        'Sein Ordner mit Anmeldung, Einstellungen und Verlauf bleibt im Datenordner von THub liegen.',
      ],
    });
    expect(removeQuestion('Kunde', []).text[0]).toBe('Es gibt keine Regeln für dieses Konto.');
    expect(removeQuestion('X', THREE.rules).text[0]).toBe(
      'Mit dem Konto verschwinden die Regeln für „C:\\workspace\\custom“ und „C:\\workspace\\custom\\kunde“.',
    );
    expect(logoutQuestion('Privat', false)).toEqual({
      title: 'Konto „Privat“ abmelden?',
      text: [
        'Claude meldet das Konto auf diesem Rechner ab. Laufende Sessions mit diesem Konto merken es erst bei der nächsten Anfrage.',
      ],
    });
    // Das heutige Konto: Claude ist danach auch ausserhalb von THub abgemeldet.
    expect(logoutQuestion('Firma', true).text[1]).toBe(
      'Es ist dein heutiges Konto, das Claude auch ausserhalb von THub benutzt: Danach ist Claude auch dort abgemeldet, bis du dich wieder anmeldest.',
    );
  });

  it('Hinweise: abgelehnte Befehle als Fehler, die Warnung beim Abmelden ohne', () => {
    expect(accountNoticeText({ kind: 'nameEmpty', action: 'create' })).toEqual({
      title: 'Konto nicht angelegt',
      message: 'Der Name darf nicht leer sein.',
      error: true,
    });
    expect(accountNoticeText({ kind: 'nameTaken', action: 'rename', name: 'Privat' })).toEqual({
      title: 'Konto nicht umbenannt',
      message: 'Ein Konto „Privat“ gibt es schon.',
      error: true,
    });
    expect(accountNoticeText({ kind: 'ruleExists', folder: 'C:\\proj' }).message).toBe(
      'Für C:\\proj gibt es schon eine Regel. Ändere dort das Konto.',
    );
    expect(accountNoticeText({ kind: 'logoutFailed', account: 'Privat', message: 'x' })).toMatchObject({ error: true });
    expect(accountNoticeText({ kind: 'logoutUnconfirmed', account: 'Privat', message: 'y' })).toEqual({
      title: 'Konto „Privat“ abgemeldet',
      message: 'y',
      error: false,
    });
  });

  it('als Hinweis unten rechts: Fehler mit Fehlermarkierung, die Warnung ohne', () => {
    const error = renderToStaticMarkup(
      createElement(ErrorToastCard, {
        computer,
        toast: { id: 't1', kind: 'accountNotice', notice: { kind: 'folderFailed', account: 'Privat', message: 'EPERM' } },
        leaving: false,
        onLeft: vi.fn(),
      }),
    );
    expect(error).toContain('class="toast error" role="alert"');
    expect(text(error)).toBe('Konto „Privat“ nicht angelegt EPERM');
    const warning = renderToStaticMarkup(
      createElement(ErrorToastCard, {
        computer,
        toast: { id: 't2', kind: 'accountNotice', notice: { kind: 'logoutUnconfirmed', account: 'Privat', message: 'Logged out …' } },
        leaving: false,
        onLeft: vi.fn(),
      }),
    );
    expect(warning).toContain('class="toast" role="status"');
    expect(warning).toContain('<span class="t-info"');
  });
});

describe('Tooltip eines Claude-Tabs', () => {
  it('nennt sein Konto, sobald es mehr als ein Konto gibt', () => {
    const html = renderToStaticMarkup(createElement(TabTipContent, { tab: tab('a', 'api', { accountId: 'k1' }), accounts: THREE }));
    expect(text(html)).toBe('api Ordner C:\\workspace\\custom\\thub Shell PowerShell 7 Konto Privat Status Ruht');
    expect(html).toContain('<dt>Konto</dt><dd>Privat</dd>');
  });

  it('mit nur einem Konto und bei normalen Terminals ohne Konto, wie bisher', () => {
    expect(tabTipRows(tab('a', 'api', { accountId: STANDARD_ACCOUNT_ID }), ONE).map((r) => r.label)).toEqual([
      'Ordner',
      'Shell',
      'Status',
    ]);
    expect(tabTipRows(tab('b', 'b', { kind: 'terminal' }), THREE).map((r) => r.label)).toEqual(['Ordner', 'Shell', 'Status']);
    expect(tabTipRows(tab('c', 'c', { accountId: STANDARD_ACCOUNT_ID }), THREE)[2]).toEqual({ label: 'Konto', value: 'Firma' });
  });

  it('am Gruppen-Tab für den gewählten Claude-Tab ebenso', () => {
    const tabs = [tab('a', 'api', { accountId: 'k3' })];
    const group = { id: 'g', name: 'Kunde', tabIds: ['a'], selectedTabId: 'a', status: 'idle' as const, dot: 'none' as const };
    expect(groupTipRows(group, tabs[0], tabs, THREE).map((r) => `${r.label}=${r.value}`)).toEqual([
      'Tabs=1',
      'Gewählt=api',
      'Ordner=C:\\workspace\\custom\\thub',
      'Shell=PowerShell 7',
      'Konto=Kunde',
      'Status=Ruht',
    ]);
  });
});
