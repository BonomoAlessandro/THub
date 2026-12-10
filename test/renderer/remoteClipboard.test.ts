import { Terminal } from '@xterm/xterm';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { isLocalAddress } from '../../src/shared/links';
import type { FolderSuggestions } from '../../src/shared/folderInput';
import type { Computer } from '../../src/shared/types';
import { fakeComputer } from '../support/fakeComputer';

// Zwischenablage, Links und Ordner bei einem entfernten Tab (Ticket 68), ohne Fenster: Adressen auf den Rechner selbst,
// was Klicks, `Ctrl` + Klick und `Ctrl+V` bei eingeschalteter Maus tun (mit einem echten xterm.js, dessen Modi dieselben
// Bytes einschalten wie Claude), das Feld „Ordner auf Zuhause“ mit Tasten und Vorschlägen als Markup und wann es
// „Ordner wählen …“ gibt. Dialoge hängen sich sonst an `document.body`; hier zeichnen sie an Ort und Stelle.

vi.mock('react-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-dom')>();
  return { ...actual, createPortal: (node: ReactNode) => node };
});
vi.stubGlobal('document', { body: {}, activeElement: null });
vi.stubGlobal('window', { thub: {} });

const { remoteClick, remoteLink, pasteRoute, onHostLinkText, COPY_ADDRESS_LABEL } = await import(
  '../../src/renderer/remote/remoteMouse'
);
const { answered, fieldKey, fieldMessage, FolderOpening, openField, typed, onFolderFieldRequest } = await import(
  '../../src/renderer/remote/remoteFolder'
);
const { FolderFieldView } = await import('../../src/renderer/remote/FolderField');
const { HostLinkNotice } = await import('../../src/renderer/remote/RemoteArea');
const { newTabMenuEntries } = await import('../../src/renderer/tabs/newTabMenu');
const { folderGroups } = await import('../../src/renderer/palette/paletteEntries');

/** Claude Code im Vollbild, Mausmodus „full“: Klicks, Ziehen und Bewegung, Meldung im SGR-Format. */
const CLAUDE_MOUSE = '\x1b[?1000h\x1b[?1002h\x1b[?1003h\x1b[?1006h';
const BRACKETED = '\x1b[?2004h';

async function terminal(output = ''): Promise<Terminal> {
  const term = new Terminal({ cols: 80, rows: 10, allowProposedApi: true });
  await new Promise<void>((resolve) => term.write(output, resolve));
  return term;
}

const click = (button: number, keys: { ctrlKey?: boolean; shiftKey?: boolean } = {}) => ({
  button,
  ctrlKey: keys.ctrlKey ?? false,
  shiftKey: keys.shiftKey ?? false,
});

describe('Adressen auf den Rechner selbst', () => {
  it('erkennt localhost und Namen darunter, 127.0.0.0/8, 0.0.0.0 und [::1], auch anders geschrieben', () => {
    for (const url of [
      'http://localhost:3000/',
      'http://LOCALHOST:3000/app',
      'https://app.localhost/',
      'http://localhost./',
      'http://127.0.0.1:5173/',
      'http://127.1.2.3/',
      'http://127.1/',
      'http://2130706433/',
      'http://0.0.0.0:8080/',
      'http://[::1]:3000/',
      'http://[0:0:0:0:0:0:0:1]/',
      'http://[::ffff:127.0.0.1]/',
    ]) {
      expect(isLocalAddress(url), url).toBe(true);
    }
  });

  it('nicht: Namen, die nur so anfangen, andere Adressen, andere Protokolle, Unfug', () => {
    for (const url of [
      'http://localhost.example.com/',
      'http://mylocalhost/',
      'http://128.0.0.1/',
      'http://10.0.0.1/',
      'https://example.com/localhost',
      'http://[::2]/',
      'file:///C:/x',
      'localhost:3000',
      '',
      42,
    ]) {
      expect(isLocalAddress(url), String(url)).toBe(false);
    }
  });
});

describe('Klicks in die Ansicht eines entfernten Tabs', () => {
  it('ohne Mausmeldung gehört jeder Klick der Ansicht selbst (Markieren, Links, Rechtsklick)', async () => {
    const term = await terminal();
    for (const event of [click(0), click(0, { ctrlKey: true }), click(2), click(1)]) {
      expect(remoteClick(term, event, true)).toBe('own');
      expect(remoteClick(term, event, false)).toBe('own');
    }
  });

  it('bei eingeschalteter Maus: Rechtsklick und Ctrl + Linksklick nimmt THub, nie das Programm; andere Klicks erreichen es', async () => {
    const term = await terminal(CLAUDE_MOUSE);
    expect(remoteClick(term, click(2), true)).toBe('menu');
    expect(remoteClick(term, click(0, { ctrlKey: true }), true)).toBe('link');
    expect(remoteClick(term, click(0), true)).toBe('program');
    expect(remoteClick(term, click(1), true)).toBe('program');
    // Mit Shift markiert THub, wie lokal.
    expect(remoteClick(term, click(2, { shiftKey: true }), true)).toBe('own');
    // Beim Zuschauen bekommt das Programm keinen Klick; Rechtsklick und Ctrl + Klick nimmt THub trotzdem.
    expect(remoteClick(term, click(0), false)).toBe('denied');
    expect(remoteClick(term, click(2), false)).toBe('menu');
    expect(remoteClick(term, click(0, { ctrlKey: true }), false)).toBe('link');
  });

  it('Ctrl + Linksklick auf einen Link öffnet beim Gast, auf den Gastgeber selbst kommt der Hinweis, sonst nichts', () => {
    const ctrl = click(0, { ctrlKey: true });
    expect(remoteLink(ctrl, 'https://example.com/a')).toEqual({ kind: 'open', url: 'https://example.com/a' });
    expect(remoteLink(ctrl, 'http://localhost:3000')).toEqual({ kind: 'onHost', url: 'http://localhost:3000/' });
    expect(remoteLink(ctrl, 'file:///C:/Windows/win.ini')).toBeNull();
    expect(remoteLink(click(0), 'https://example.com/')).toBeNull();
    expect(remoteLink(click(2, { ctrlKey: true }), 'https://example.com/')).toBeNull();
    expect(onHostLinkText('Zuhause')).toBe('Diese Seite läuft auf Zuhause und ist von hier aus nicht erreichbar.');
  });

  it('Ctrl+V: in PowerShell ohne Bracketed Paste über die Zwischenablage des Gastgebers, sonst als Eingabe', async () => {
    const plain = await terminal();
    const claude = await terminal(BRACKETED);
    expect(pasteRoute(plain, 'pwsh')).toBe('hostClipboard');
    expect(pasteRoute(plain, 'powershell')).toBe('hostClipboard');
    expect(pasteRoute(claude, 'pwsh')).toBe('input');
    expect(pasteRoute(plain, 'cmd')).toBe('input');
    expect(pasteRoute(claude, 'gitbash')).toBe('input');
  });

  it('Hinweis zu einer Adresse auf den Gastgeber als Markup', () => {
    const html = renderToStaticMarkup(
      createElement(HostLinkNotice, { hostName: 'Zuhause', url: 'http://localhost:3000/', onCopy: vi.fn(), onClose: vi.fn() }),
    );
    expect(html).toContain('Diese Seite läuft auf Zuhause und ist von hier aus nicht erreichbar.');
    expect(html).toContain('http://localhost:3000/');
    expect(html).toContain(`>${COPY_ADDRESS_LABEL}</button>`);
  });
});

describe('Feld „Ordner auf Zuhause“', () => {
  const answer = (folders: string[], exists: boolean | null) => ({ folders, exists });

  it('vorbelegt mit dem Ordner des aktiven Tabs; eine überholte Antwort zählt nicht', () => {
    let field = openField('C:\\Users\\anna');
    expect(field.value).toBe('C:\\Users\\anna\\');
    field = typed(field, 'C:\\Users\\anna\\pro');
    expect(answered(field, 'C:\\Users\\anna\\', answer(['alt'], true))).toBe(field);
    field = answered(field, 'C:\\Users\\anna\\pro', answer(['projekte', 'Programme'], false));
    expect(field).toMatchObject({ suggestions: ['projekte', 'Programme'], dir: 'C:\\Users\\anna\\', exists: false });
    // Mit Vorschlägen kein Hinweis, auch wenn es „pro“ selbst nicht gibt.
    expect(fieldMessage(field, 'Zuhause')).toBeNull();
    // Weiter getippt: Bis die neue Antwort kommt, bleiben die passenden; in einem anderen Ordner keine.
    expect(typed(field, 'C:\\Users\\anna\\proj').suggestions).toEqual(['projekte']);
    expect(typed(field, 'C:\\Users\\').suggestions).toEqual([]);
  });

  it('Pfeiltasten wählen im Kreis, Tab übernimmt, Enter öffnet, Escape bricht ab', () => {
    let field = answered(typed(openField(''), 'C:\\'), 'C:\\', answer(['Program Files', 'Users', 'Windows'], true));
    let result = fieldKey(field, 'ArrowDown');
    expect(result.field.selected).toBe(0);
    result = fieldKey(result.field, 'ArrowUp');
    expect(result.field.selected).toBe(2);
    result = fieldKey(result.field, 'ArrowDown');
    expect(result.field.selected).toBe(0);
    result = fieldKey(fieldKey(result.field, 'ArrowDown').field, 'Tab');
    expect(result).toMatchObject({ handled: true, field: { value: 'C:\\Users\\', suggestions: [], selected: -1 } });

    // Enter auf einem gewählten Vorschlag öffnet ihn; es gibt ihn sicher.
    field = fieldKey(answered(typed(field, 'C:\\'), 'C:\\', answer(['Users'], true)), 'ArrowDown').field;
    expect(fieldKey(field, 'Enter').open).toEqual({ folder: 'C:\\Users', known: true });
    // Ohne Wahl das Feld selbst; ob es ihn gibt, sagt die letzte Antwort.
    field = answered(typed(field, 'C:\\Users\\'), 'C:\\Users\\', answer(['anna'], true));
    expect(fieldKey(field, 'Enter').open).toEqual({ folder: 'C:\\Users', known: true });
    expect(fieldKey(typed(field, 'C:\\Users\\x\\'), 'Enter').open).toEqual({ folder: 'C:\\Users\\x', known: false });
    expect(fieldKey(field, 'Escape').cancel).toBe(true);
    // Ohne Vorschläge geht Tab wie üblich weiter, ebenso Shift+Tab.
    expect(fieldKey(typed(field, 'C:\\x'), 'Tab').handled).toBe(false);
    expect(fieldKey(field, 'Tab', true).handled).toBe(false);
    expect(fieldKey(field, 'a').handled).toBe(false);
  });

  it('gibt es den Ordner nicht, steht es unter dem Feld; ein relativer Pfad ebenso', () => {
    const field = answered(typed(openField(''), 'C:\\gibtsnicht'), 'C:\\gibtsnicht', answer([], false));
    expect(fieldMessage(field, 'Zuhause')).toBe('Diesen Ordner gibt es auf Zuhause nicht.');
    const result = fieldKey(field, 'Enter');
    expect(result.open).toBeUndefined();
    expect(result.field.missing).toBe(true);
    expect(fieldMessage(typed(field, '~\\projekte'), 'Zuhause')).toContain('nur ein ganzer Pfad');
    expect(fieldKey(typed(field, '%TEMP%'), 'Enter').field.missing).toBe(true);
  });

  it('öffnet genau einen Tab, auch bei zweimal Enter während der Frage, und nach Escape keinen (Nacharbeit nach dem Review)', async () => {
    const flush = () => new Promise((resolve) => setImmediate(resolve));
    let answer: (result: { folders: string[]; exists: boolean | null }) => void = () => undefined;
    const check = vi.fn(
      () => new Promise<{ folders: string[]; exists: boolean | null }>((resolve) => (answer = resolve)),
    );
    const create = vi.fn();
    const missing = vi.fn();

    let opening = new FolderOpening(create, check, missing);
    opening.open('C:\\x', false);
    opening.open('C:\\x', false);
    answer({ folders: [], exists: true });
    await flush();
    opening.open('C:\\x', false);
    opening.open('C:\\y', true);
    expect(check).toHaveBeenCalledTimes(1);
    expect(create.mock.calls).toEqual([['C:\\x']]);

    // Escape während der Frage: kein Tab, keine Meldung.
    create.mockClear();
    opening = new FolderOpening(create, check, missing);
    opening.open('C:\\z', false);
    opening.close();
    answer({ folders: [], exists: true });
    await flush();
    opening.open('C:\\z', true);
    expect(create).not.toHaveBeenCalled();

    // Gibt es ihn nicht, steht es da, und ein neuer Versuch fragt wieder.
    opening = new FolderOpening(create, check, missing);
    opening.open('C:\\fehlt', false);
    answer({ folders: [], exists: false });
    await flush();
    expect(missing.mock.calls).toEqual([['C:\\fehlt']]);
    opening.open('C:\\fehlt', false);
    expect(check).toHaveBeenCalledTimes(4);
    expect(create).not.toHaveBeenCalled();
  });

  it('als Markup: Titel, Feld, Vorschläge mit dem gewählten, Meldung', () => {
    const field = {
      ...answered(typed(openField(''), 'C:\\Users\\a'), 'C:\\Users\\a', answer(['admin', 'anna'], false)),
      selected: 1,
    };
    const props = { onChange: vi.fn(), onKeyDown: vi.fn(), onPick: vi.fn(), onOpen: vi.fn(), onCancel: vi.fn() };
    const html = renderToStaticMarkup(createElement(FolderFieldView, { hostName: 'Zuhause', field, ...props }));
    expect(html).toContain('Ordner auf Zuhause');
    expect(html).toContain('value="C:\\Users\\a"');
    expect(html).toMatch(/<li role="option" aria-selected="false">admin<\/li><li role="option" aria-selected="true">anna<\/li>/);
    expect(html).not.toContain('folder-field-message');
    const missing = { ...answered(typed(field, 'C:\\x'), 'C:\\x', answer([], false)) };
    const html2 = renderToStaticMarkup(createElement(FolderFieldView, { hostName: 'Zuhause', field: missing, ...props }));
    expect(html2).not.toContain('role="listbox"');
    expect(html2).toContain('Diesen Ordner gibt es auf Zuhause nicht.');
  });
});

describe('„Ordner wählen …“ beim entfernten Rechner', () => {
  const dirs = [{ path: 'C:\\kunde\\web', name: 'web' }];
  const shells = [{ id: 'cmd', name: 'cmd' }];
  const labels = (entries: ReturnType<typeof newTabMenuEntries>) =>
    entries.flatMap((e) => (e.kind === 'item' ? [e.label] : []));

  it('gibt es, wenn er Ordner vorschlagen kann, und öffnet dann das Feld statt des Ordner-Dialogs', async () => {
    const remote: Computer = {
      ...fakeComputer('zuhause', { remote: true }),
      suggestFolders: () => Promise.resolve<FolderSuggestions>({ folders: [], exists: null }),
    };
    const entries = newTabMenuEntries(remote, shells, 'cmd', dirs);
    expect(labels(entries)).toEqual(['cmd', 'web', 'Ordner wählen …']);
    expect(folderGroups(remote, dirs)[0].items.map((i) => i.label)).toEqual(['web', 'Ordner wählen …']);
    const requested: string[] = [];
    const stop = onFolderFieldRequest((computer) => requested.push(computer.id));
    const pick = entries.find((e) => e.kind === 'item' && e.label === 'Ordner wählen …');
    if (pick?.kind === 'item') pick.run();
    folderGroups(remote, dirs)[0].items.at(-1)?.run?.();
    await Promise.resolve();
    stop();
    expect(requested).toEqual(['zuhause', 'zuhause']);
    // Ohne Vorschläge kein Eintrag (wie bis Ticket 67).
    expect(labels(newTabMenuEntries(fakeComputer('x', { remote: true }), shells, 'cmd', dirs))).toEqual(['cmd', 'web']);
  });
});
