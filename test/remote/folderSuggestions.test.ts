import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  FOLDER_TIMEOUT_MS,
  FolderSuggester,
  nodeFolderFs,
  type FolderEntry,
  type FolderFs,
} from '../../src/main/remote/folderSuggestions';
import { folderOfInput, folderQuery, MAX_FOLDER_SUGGESTIONS, withFolder } from '../../src/shared/folderInput';
import { FakeClock } from '../support/fakes';

// Vorschläge für Ordner beim Gastgeber (Ticket 68): reine Regeln für den angefangenen Pfad, die Suche mit nachgemachtem
// Dateisystem (Laufwerk, Freigabe, Zeitgrenze) und einmal mit dem echten in einem Temp-Ordner. Dass ohne Steuerung keine
// Vorschläge kommen, prüft `guestCommands.test.ts` an der Gastgeber-Seite.

const flush = () => new Promise((resolve) => setImmediate(resolve));

/** Ein Dateisystem im Speicher: Ordner mit ihren Einträgen; ein Ordner ohne Antwort hängt wie ein Netzlaufwerk. */
class FakeFolders implements FolderFs {
  readonly listed: string[] = [];
  readonly checked: string[] = [];
  readonly hanging = new Set<string>();
  /** Gibt die hängenden Ordner frei: Sie scheitern endlich (wie ein Netzlaufwerk nach dem Abbruch von SMB). */
  readonly stuck: (() => void)[] = [];
  /** Verknüpfungen und wohin sie zeigen. */
  readonly links = new Map<string, 'dir' | 'file'>();

  constructor(private readonly tree: Record<string, FolderEntry[]>) {}

  list(dir: string): Promise<FolderEntry[]> {
    this.listed.push(dir);
    if (this.hanging.has(dir)) return new Promise((_resolve, reject) => this.stuck.push(() => reject(new Error('ETIMEDOUT'))));
    const entries = this.tree[dir.toLowerCase()];
    return entries ? Promise.resolve(entries) : Promise.reject(new Error('ENOENT'));
  }

  isDirectory(dir: string): Promise<boolean> {
    this.checked.push(dir);
    const key = dir.toLowerCase();
    if (this.links.has(key)) return Promise.resolve(this.links.get(key) === 'dir');
    return Promise.resolve(key in this.tree || `${key}\\` in this.tree);
  }
}

const dir = (name: string): FolderEntry => ({ name, directory: true, link: false });
const file = (name: string): FolderEntry => ({ name, directory: false, link: false });
const link = (name: string): FolderEntry => ({ name, directory: false, link: true });

describe('angefangener Pfad', () => {
  it('teilt in Ordner und Anfang des Namens: Laufwerk, Freigabe, auch mit /', () => {
    expect(folderQuery('C:\\Users\\an')).toEqual({ dir: 'C:\\Users\\', prefix: 'an' });
    expect(folderQuery('C:\\Users\\')).toEqual({ dir: 'C:\\Users\\', prefix: '' });
    expect(folderQuery('d:')).toEqual({ dir: 'd:\\', prefix: '' });
    expect(folderQuery('D:\\pro')).toEqual({ dir: 'D:\\', prefix: 'pro' });
    expect(folderQuery('C:/Users/an')).toEqual({ dir: 'C:\\Users\\', prefix: 'an' });
    expect(folderQuery('\\\\nas\\daten\\pro')).toEqual({ dir: '\\\\nas\\daten\\', prefix: 'pro' });
    expect(folderQuery('\\\\nas\\daten\\')).toEqual({ dir: '\\\\nas\\daten\\', prefix: '' });
    // Die Wurzel einer Freigabe auch ohne `\` am Ende (Nacharbeit nach dem Review).
    expect(folderQuery('\\\\nas\\daten')).toEqual({ dir: '\\\\nas\\daten\\', prefix: '' });
  });

  it('kein Ergebnis für relative Pfade, `~`, `%VARIABLE%`, Geräte, unvollständige Freigaben und ungültige Zeichen', () => {
    for (const input of [
      '',
      'Users',
      '.\\x',
      '~\\projekte',
      '%USERPROFILE%\\x',
      'C:Users',
      '\\\\?\\C:\\x',
      '\\\\.\\pipe\\x',
      '\\\\nas',
      '\\x',
      'C:\\a*b',
      'C:\\a?',
      'C:\\a|b',
      'C:\\a\u0007',
      'C:\\datei.txt:strom',
      'C:\\'.padEnd(5000, 'x'),
    ]) {
      expect(folderQuery(input), input).toBeNull();
    }
  });

  it('übernommener Vorschlag und Ordner für den neuen Tab', () => {
    expect(withFolder('C:\\Users\\', 'anna')).toBe('C:\\Users\\anna\\');
    expect(folderOfInput('C:')).toBe('C:\\');
    expect(folderOfInput('C:\\')).toBe('C:\\');
    expect(folderOfInput('C:\\Users\\anna\\')).toBe('C:\\Users\\anna');
    expect(folderOfInput(' C:\\Users\\anna ')).toBe('C:\\Users\\anna');
    expect(folderOfInput('\\\\nas\\daten\\')).toBe('\\\\nas\\daten\\');
    expect(folderOfInput('\\\\nas\\daten')).toBe('\\\\nas\\daten\\');
    expect(folderOfInput('\\\\nas\\daten\\pro\\')).toBe('\\\\nas\\daten\\pro');
    expect(folderOfInput('~\\x')).toBeNull();
  });
});

describe('Vorschläge mit nachgemachtem Dateisystem', () => {
  function setup(tree: Record<string, FolderEntry[]>) {
    const clock = new FakeClock();
    const folders = new FakeFolders(tree);
    return { clock, folders, suggester: new FolderSuggester(folders, clock) };
  }

  it('Unterordner ohne Unterschied von Gross- und Kleinschreibung, nach Namen geordnet, nur Ordner', async () => {
    const { suggester } = setup({
      'c:\\users\\': [dir('anna'), file('Anleitung.txt'), dir('Andi'), dir('Public'), dir('admin')],
    });
    expect(await suggester.suggest('C:\\Users\\an')).toEqual({ folders: ['Andi', 'anna'], exists: false });
    expect(await suggester.suggest('C:\\Users\\AN')).toEqual({ folders: ['Andi', 'anna'], exists: false });
    expect(await suggester.suggest('C:\\Users\\')).toEqual({
      folders: ['admin', 'Andi', 'anna', 'Public'],
      exists: true,
    });
  });

  it('Laufwerk und Freigabe', async () => {
    const { suggester, folders } = setup({
      'd:\\': [dir('projekte'), dir('Programme')],
      '\\\\nas\\daten\\': [dir('fotos'), dir('Filme')],
    });
    expect(await suggester.suggest('D:')).toEqual({ folders: ['Programme', 'projekte'], exists: true });
    expect(await suggester.suggest('d:\\pro')).toEqual({ folders: ['Programme', 'projekte'], exists: false });
    expect(await suggester.suggest('\\\\nas\\daten\\f')).toEqual({ folders: ['Filme', 'fotos'], exists: false });
    expect(folders.listed).toEqual(['D:\\', 'd:\\', '\\\\nas\\daten\\']);
  });

  it('ohne Treffer, ein Ordner, den es nicht gibt, und ein ungültiger Pfad (ohne das Dateisystem zu fragen)', async () => {
    const { suggester, folders } = setup({ 'c:\\': [dir('Windows')] });
    expect(await suggester.suggest('C:\\x')).toEqual({ folders: [], exists: false });
    expect(await suggester.suggest('C:\\gibtsnicht\\')).toEqual({ folders: [], exists: false });
    const before = [...folders.listed];
    expect(await suggester.suggest('~\\projekte')).toEqual({ folders: [], exists: false });
    expect(await suggester.suggest('%TEMP%')).toEqual({ folders: [], exists: false });
    expect(folders.listed).toEqual(before);
  });

  it('mehr als 50: die ersten 50 nach Namen', async () => {
    const names = Array.from({ length: 80 }, (_, i) => `ordner${String(i).padStart(2, '0')}`);
    const { suggester } = setup({ 'c:\\viele\\': [...names].reverse().map(dir) });
    const result = await suggester.suggest('C:\\viele\\');
    expect(result.folders).toHaveLength(MAX_FOLDER_SUGGESTIONS);
    expect(result.folders).toEqual(names.slice(0, MAX_FOLDER_SUGGESTIONS));
  });

  it('Verknüpfungen nur, wenn sie auf einen Ordner zeigen', async () => {
    const { suggester, folders } = setup({ 'c:\\x\\': [link('zuOrdner'), link('zuDatei'), dir('echt')] });
    folders.links.set('c:\\x\\zuordner', 'dir');
    folders.links.set('c:\\x\\zudatei', 'file');
    expect((await suggester.suggest('C:\\x\\')).folders).toEqual(['echt', 'zuOrdner']);
  });

  it('Zeitgrenze von 2 Sekunden: ein hängendes Netzlaufwerk blockiert nichts; je Laufwerk eine Suche nach der anderen', async () => {
    const { suggester, folders, clock } = setup({ 'c:\\': [dir('Windows')], '\\\\langsam\\daten\\': [dir('a')] });
    folders.hanging.add('\\\\langsam\\daten\\');
    let first: unknown = 'offen';
    void suggester.suggest('\\\\langsam\\daten\\').then((r) => (first = r));
    // Derselbe Server wartet auf die laufende Suche, ein anderes Laufwerk nicht (Nacharbeit nach dem Review).
    let same: unknown = 'offen';
    void suggester.suggest('\\\\LANGSAM\\daten\\x').then((r) => (same = r));
    expect(await suggester.suggest('C:\\W')).toEqual({ folders: ['Windows'], exists: false });
    await flush();
    expect(first).toBe('offen');
    clock.advance(FOLDER_TIMEOUT_MS - 1);
    await flush();
    expect(first).toBe('offen');
    clock.advance(1);
    await flush();
    // Ohne Vorschläge, und ob es den Ordner gibt, bleibt offen; die zweite Suche dort hat das Dateisystem nie gefragt.
    expect(first).toEqual({ folders: [], exists: null });
    expect(same).toEqual({ folders: [], exists: null });
    // Solange der Server hängt, kommt jede weitere Frage dorthin sofort ohne Vorschläge zurück.
    expect(await suggester.suggest('\\\\langsam\\daten\\y')).toEqual({ folders: [], exists: null });
    expect(await suggester.suggest('C:\\')).toEqual({ folders: ['Windows'], exists: true });
    expect(folders.listed).toEqual(['\\\\langsam\\daten\\', 'C:\\', 'C:\\']);
    // Gibt das Netzlaufwerk endlich auf, wird wieder gefragt.
    folders.hanging.clear();
    folders.stuck.shift()?.();
    await flush();
    await flush();
    expect(await suggester.suggest('\\\\langsam\\daten\\')).toEqual({ folders: ['a'], exists: true });
  });
});

describe('Vorschläge mit dem echten Dateisystem in einem Temp-Ordner', () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
  });

  it('nur Ordner, nie Dateien; mehr als 50 ergibt 50', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'thub-ordner-'));
    dirs.push(root);
    for (let i = 0; i < 60; i++) fs.mkdirSync(path.join(root, `projekt${String(i).padStart(2, '0')}`));
    fs.writeFileSync(path.join(root, 'projekt-notizen.txt'), 'x');
    fs.mkdirSync(path.join(root, 'Archiv'));
    const suggester = new FolderSuggester(nodeFolderFs, new FakeClock());
    const result = await suggester.suggest(`${root}\\PROJEKT`);
    expect(result.folders).toHaveLength(MAX_FOLDER_SUGGESTIONS);
    expect(result.folders[0]).toBe('projekt00');
    expect(result.folders).not.toContain('projekt-notizen.txt');
    expect(await suggester.suggest(`${root}\\a`)).toEqual({ folders: ['Archiv'], exists: false });
    expect((await suggester.suggest(`${root}\\Archiv`)).exists).toBe(true);
    expect((await suggester.suggest(`${root}\\projekt-notizen.txt`)).exists).toBe(false);
  });
});
