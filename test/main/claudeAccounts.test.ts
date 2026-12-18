import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  COPIED_FILES,
  createClaudeAccounts,
  findClaudeInPath,
  isInside,
  LOGOUT_TIMEOUT_MS,
  readAuthStatus,
  readVoiceMode,
  runProcess,
  STATUS_TIMEOUT_MS,
  type AccountFiles,
  type ProcessResult,
  type RunProcess,
} from '../../src/main/claudeAccounts';
import { makeTempDir } from '../support/tempDir';

// Port „Claude-Konten“ im Hauptprozess (Ticket 53), mit hineingereichtem Dateisystem und Prozessaufruf: Ordner im
// richtigen Unterordner des Datenordners, Übernehmen nur von settings.json und CLAUDE.md, der Anmeldestand aus der
// Ausgabe von `claude auth status --json` wie in der Vorprüfung (Ticket 52, redigierte Ausgaben aus
// spikes/claude-konten/samples), `CLAUDE_CONFIG_DIR` nur für weitere Konten, Abmelden mit und ohne Warnung und mit Fehler,
// nie ein Schreiben ausserhalb des Datenordners. Dazu der echte Prozessaufruf mit einem nachgemachten claude.cmd.

const DATA = 'C:\\Users\\tester\\AppData\\Roaming\\THub';
const STANDARD_DIR = 'C:\\Users\\tester\\.claude';
const CLAUDE = 'C:\\Users\\tester\\.local\\bin\\claude.exe';
const ENV = { Path: 'C:\\Windows\\System32', NO_PROXY: '127.0.0.1,localhost' };

/** Ein Aufruf von `claude` aus einer Messung der Vorprüfung (Ticket 52). */
interface Sample {
  args: string[];
  exitCode: number;
  stdout: string;
  stderr: string;
}

function samples(file: string): { name: string; aufrufe?: Sample[]; logout?: Sample }[] {
  const url = new URL(`../../spikes/claude-konten/samples/${file}.json`, import.meta.url);
  return (JSON.parse(readFileSync(url, 'utf8')) as { varianten: { name: string; aufrufe?: Sample[]; logout?: Sample }[] }).varianten;
}

/** Die Ausgabe von `claude auth status --json` aus der Variante `name` von status-attrappe. */
function statusSample(name: string): Sample {
  const variant = samples('status-attrappe').find((v) => v.name === name);
  const call = variant?.aufrufe?.find((a) => a.args.join(' ') === 'auth status --json');
  if (!call) throw new Error(`Keine Messung ${name}`);
  return call;
}

function logoutSample(name: string): Sample {
  const call = samples('logout').find((v) => v.name === name)?.logout;
  if (!call) throw new Error(`Keine Messung ${name}`);
  return call;
}

/** Ein aufgezeichneter Aufruf von `claude`. */
interface RecordedRun {
  file: string;
  args: string[];
  env: Record<string, string>;
  timeoutMs: number;
}

/**
 * Ein Dateisystem, das Anlegen und Kopieren aufzeichnet; vorhanden sind nur die Dateien in `existing` und die angelegten
 * Ordner.
 */
class RecordingFiles implements AccountFiles {
  readonly mkdirs: string[] = [];
  readonly copies: { from: string; to: string }[] = [];
  constructor(readonly existing = new Set<string>()) {}
  mkdir(dir: string): void {
    this.mkdirs.push(dir);
    this.existing.add(dir);
  }
  exists(file: string): boolean {
    return this.existing.has(file);
  }
  copyFile(from: string, to: string): void {
    this.copies.push({ from, to });
  }
  isFile(file: string): boolean {
    return this.existing.has(file);
  }
  /** Inhalte für `readFile` (Ticket 81) und was gelesen wurde. */
  readonly contents = new Map<string, string>();
  readonly reads: string[] = [];
  readFile(file: string): string {
    this.reads.push(file);
    const content = this.contents.get(file);
    if (content === undefined) throw new Error(`ENOENT: ${file}`);
    return content;
  }
}

function setup(options: { result?: Partial<ProcessResult>; testMode?: boolean; claude?: string | null; existing?: string[] } = {}) {
  const runs: RecordedRun[] = [];
  const log: string[] = [];
  const files = new RecordingFiles(new Set(options.existing ?? []));
  const run: RunProcess = (file, args, { env, timeoutMs }) => {
    runs.push({ file, args, env, timeoutMs });
    return Promise.resolve({ exitCode: 0, stdout: '', stderr: '', timedOut: false, ...options.result });
  };
  const port = createClaudeAccounts({
    dataDir: DATA,
    standardDir: STANDARD_DIR,
    env: () => ({ ...ENV }),
    testMode: options.testMode ?? false,
    run,
    files,
    findClaude: () => (options.claude === undefined ? CLAUDE : options.claude),
    log: (line) => log.push(line),
  });
  return { port, runs, files, log };
}

describe('Port „Claude-Konten“', () => {
  describe('Stand des Diktats (Ticket 81)', () => {
    const on = (mode?: unknown) => JSON.stringify({ theme: 'dark', voice: { enabled: true, ...(mode === undefined ? {} : { mode }) } });

    it.each([
      ['hold', on('hold'), 'hold'],
      ['ohne Modus gilt hold, der Standard von Claude Code', on(), 'hold'],
      ['mit BOM', `\uFEFF${on('hold')}`, 'hold'],
      ['tap', on('tap'), 'tap'],
      ['ein unbekannter Modus', on('drücken'), 'off'],
      ['ausgeschaltet', '{"voice":{"enabled":false,"mode":"hold"}}', 'off'],
      ['enabled ist kein Wahrheitswert', '{"voice":{"enabled":"true","mode":"hold"}}', 'off'],
      ['ohne voice', '{"theme":"dark"}', 'off'],
      ['voice ist kein Objekt', '{"voice":true}', 'off'],
      ['das ältere voiceEnabled allein', '{"voiceEnabled":true}', 'hold'],
      ['voiceEnabled mit Modus', '{"voiceEnabled":true,"voice":{"mode":"tap"}}', 'tap'],
      ['voice.enabled geht vor: aus', '{"voiceEnabled":true,"voice":{"enabled":false}}', 'off'],
      ['voice.enabled geht vor: an', '{"voiceEnabled":false,"voice":{"enabled":true}}', 'hold'],
      ['voiceEnabled aus', '{"voiceEnabled":false}', 'off'],
      ['voiceEnabled ist kein Wahrheitswert', '{"voiceEnabled":"true"}', 'off'],
      ['kein Objekt', '[]', 'off'],
      ['leer', '', 'off'],
      ['kaputt', '{"voice":{"enabled":true', 'off'],
    ])('%s', (_name, text, expected) => {
      expect(readVoiceMode(text)).toBe(expected);
    });

    it('liest die settings.json des Kontos, bei jedem Aufruf neu, und schreibt nie', () => {
      const { port, files } = setup();
      const standard = `${STANDARD_DIR}\\settings.json`;
      const extra = `${DATA}\\claude-konten\\k1\\settings.json`;
      files.contents.set(standard, on('hold'));
      files.contents.set(extra, on('tap'));

      expect([port.voiceMode('standard'), port.voiceMode('k1')]).toEqual(['hold', 'tap']);
      files.contents.set(standard, '{}');
      expect(port.voiceMode('standard')).toBe('off');
      expect(files.reads).toEqual([standard, extra, standard]);
      expect([files.mkdirs, files.copies]).toEqual([[], []]);
    });

    it('ob Claude den Text selbst abschickt, steht daneben; ohne Angabe nicht', () => {
      const { port, files } = setup();
      const standard = `${STANDARD_DIR}\\settings.json`;
      const cases: [string, boolean][] = [
        ['{"voice":{"enabled":true,"autoSubmit":true}}', true],
        ['\uFEFF{"voice":{"autoSubmit":true}}', true],
        ['{"voice":{"enabled":true}}', false],
        ['{"voice":{"autoSubmit":"true"}}', false],
        ['{"autoSubmit":true}', false],
        ['{"voice":true}', false],
        ['kaputt', false],
      ];
      for (const [text, expected] of cases) {
        files.contents.set(standard, text);
        expect(port.voiceAutoSubmit('standard'), text).toBe(expected);
      }
      expect(port.voiceAutoSubmit('k1')).toBe(false);
    });

    it('eine fehlende Datei und eine unbrauchbare Kennung heissen „aus“, ohne zu werfen', () => {
      const { port, files } = setup();
      expect(port.voiceMode('standard')).toBe('off');
      expect(port.voiceMode('..\\..\\.claude')).toBe('off');
      expect(files.reads).toEqual([`${STANDARD_DIR}\\settings.json`]);
    });

    it('im Testmodus nie aus dem echten .claude', () => {
      const { port, files } = setup({ testMode: true });
      port.voiceMode('standard');
      expect(files.reads).toEqual([`${DATA}\\claude-konten\\standard-testmodus\\settings.json`]);
    });
  });

  describe('Ordner', () => {
    it('liegt im Datenordner unter claude-konten, benannt nach der Kennung', () => {
      const { port } = setup();
      expect(port.folder('k1')).toBe(`${DATA}\\claude-konten\\k1`);
      expect(port.folder('k12')).toBe(`${DATA}\\claude-konten\\k12`);
    });

    it.each([['standard'], ['..\\..\\.claude'], ['k1\\..\\..'], ['C:\\Users\\tester\\.claude'], ['k0'], ['']])(
      'nur für Kennungen weiterer Konten: %j wirft',
      (id) => {
        const { port } = setup();
        expect(() => port.folder(id)).toThrow();
      },
    );

    it('einen Ordner, den es schon gibt, übernimmt ein neues Konto nie: Anlegen scheitert, ohne etwas zu kopieren', () => {
      const old = `${DATA}\\claude-konten\\k1`;
      const { port, files } = setup({ existing: [old, `${STANDARD_DIR}\\settings.json`] });
      expect(port.exists('k1')).toBe(true);
      expect(port.exists('k2')).toBe(false);
      expect(() => port.create('k1', 'standard')).toThrow(`Den Ordner ${old} gibt es schon.`);
      expect(files.mkdirs).toEqual([]);
      expect(files.copies).toEqual([]);
    });

    it('Anlegen ohne Übernehmen legt nur den Ordner an', () => {
      const { port, files } = setup({ existing: [`${STANDARD_DIR}\\settings.json`] });
      port.create('k1');
      expect(files.mkdirs).toEqual([`${DATA}\\claude-konten\\k1`]);
      expect(files.copies).toEqual([]);
    });

    it('Übernehmen vom heutigen Konto kopiert nur settings.json und CLAUDE.md, sonst nichts', () => {
      const existing = ['settings.json', 'CLAUDE.md', '.credentials.json', 'settings.local.json', 'history.jsonl'].map(
        (f) => `${STANDARD_DIR}\\${f}`,
      );
      const { port, files } = setup({ existing });
      port.create('k2', 'standard');
      expect(COPIED_FILES).toEqual(['settings.json', 'CLAUDE.md']);
      expect(files.copies).toEqual([
        { from: `${STANDARD_DIR}\\settings.json`, to: `${DATA}\\claude-konten\\k2\\settings.json` },
        { from: `${STANDARD_DIR}\\CLAUDE.md`, to: `${DATA}\\claude-konten\\k2\\CLAUDE.md` },
      ]);
    });

    it('Übernehmen von einem weiteren Standard-Konto nimmt dessen Ordner; fehlt eine Datei, fehlt sie auch im neuen', () => {
      const { port, files } = setup({ existing: [`${DATA}\\claude-konten\\k1\\CLAUDE.md`] });
      port.create('k3', 'k1');
      expect(files.copies).toEqual([{ from: `${DATA}\\claude-konten\\k1\\CLAUDE.md`, to: `${DATA}\\claude-konten\\k3\\CLAUDE.md` }]);
    });

    it('schreibt nie ausserhalb des Datenordners', () => {
      const existing = ['settings.json', 'CLAUDE.md'].map((f) => `${STANDARD_DIR}\\${f}`);
      const { port, files } = setup({ existing });
      port.create('k1', 'standard');
      port.create('k2', 'k1');
      for (const dir of files.mkdirs) expect(isInside(DATA, dir)).toBe(true);
      for (const { to } of files.copies) expect(isInside(DATA, to)).toBe(true);
      expect(isInside(DATA, STANDARD_DIR)).toBe(false);
      expect(isInside(DATA, `${DATA}\\..\\THub-dev`)).toBe(false);
      expect(isInside(DATA, `${DATA.toLowerCase()}\\claude-konten\\k1`)).toBe(true);
    });
  });

  describe('Anmeldestand (claude auth status --json)', () => {
    it('ruft claude mit auth status --json auf; ein weiteres Konto mit CLAUDE_CONFIG_DIR auf seinen Ordner', async () => {
      const { port, runs } = setup({ result: { stdout: statusSample('beide').stdout } });
      await port.status('k1');
      expect(runs).toEqual([
        {
          file: CLAUDE,
          args: ['auth', 'status', '--json'],
          env: { ...ENV, CLAUDE_CONFIG_DIR: `${DATA}\\claude-konten\\k1` },
          timeoutMs: STATUS_TIMEOUT_MS,
        },
      ]);
    });

    it('das heutige Konto mit unveränderter Umgebung, auch mit einem CLAUDE_CONFIG_DIR des Nutzers', async () => {
      const runs: RecordedRun[] = [];
      const port = createClaudeAccounts({
        dataDir: DATA,
        standardDir: 'D:\\eigenes-claude',
        env: () => ({ ...ENV, CLAUDE_CONFIG_DIR: 'D:\\eigenes-claude' }),
        testMode: false,
        run: (file, args, { env, timeoutMs }) => {
          runs.push({ file, args, env, timeoutMs });
          return Promise.resolve({ exitCode: 1, stdout: statusSample('nur-konto').stdout, stderr: '', timedOut: false });
        },
        files: new RecordingFiles(),
        findClaude: () => CLAUDE,
      });
      await port.status('standard');
      expect(runs[0].env).toEqual({ ...ENV, CLAUDE_CONFIG_DIR: 'D:\\eigenes-claude' });
    });

    it('angemeldet mit E-Mail-Adresse und Organisation', async () => {
      const sample = statusSample('beide');
      const { port } = setup({ result: { exitCode: sample.exitCode, stdout: sample.stdout } });
      expect(await port.status('k1')).toEqual({ loggedIn: true, email: 'privat@example.com', orgName: 'Beispiel GmbH' });
    });

    it('angemeldet ohne E-Mail-Adresse (`email: null`, nur die Anmeldung im Ordner)', async () => {
      const sample = statusSample('nur-anmeldung');
      const { port } = setup({ result: { exitCode: sample.exitCode, stdout: sample.stdout } });
      expect(await port.status('k1')).toEqual({ loggedIn: true });
    });

    it('nicht angemeldet: das JSON auch bei Exit-Code 1 lesen', async () => {
      const sample = statusSample('nur-konto');
      expect(sample.exitCode).toBe(1);
      const { port } = setup({ result: { exitCode: 1, stdout: sample.stdout } });
      expect(await port.status('k1')).toEqual({ loggedIn: false });
    });

    it('ein leerer Ordner (Lauf status-leer) ist nicht angemeldet', async () => {
      const call = samples('status-leer')[0].aufrufe!.find((a) => a.args.includes('--json'))!;
      const { port } = setup({ result: { exitCode: call.exitCode, stdout: call.stdout } });
      expect(await port.status('k1')).toEqual({ loggedIn: false });
    });

    it('eine Zeile „Proxy: …“ vor dem JSON schadet nicht', async () => {
      const { port } = setup({ result: { stdout: `Proxy: http://127.0.0.1:8080\n${statusSample('beide').stdout}` } });
      expect(await port.status('k1')).toMatchObject({ loggedIn: true, email: 'privat@example.com' });
    });

    it.each([
      ['Text statt JSON', 'Not logged in. Run claude auth login to authenticate.\n'],
      ['leer', ''],
      ['JSON ohne loggedIn', '{"authMethod":"none"}'],
      ['loggedIn kein Wahrheitswert', '{"loggedIn":"yes"}'],
      ['abgeschnitten', '{"loggedIn": true, "email": "a@'],
    ])('unlesbar (%s): unbekannt', async (_name, stdout) => {
      const { port } = setup({ result: { stdout } });
      expect(await port.status('k1')).toBeNull();
    });

    it('Zeitgrenze abgelaufen: unbekannt', async () => {
      const { port } = setup({ result: { exitCode: null, stdout: '', timedOut: true } });
      expect(await port.status('k1')).toBeNull();
    });

    it('ohne claude: unbekannt, ohne Aufruf', async () => {
      const { port, runs } = setup({ claude: null });
      expect(await port.status('standard')).toBeNull();
      expect(runs).toEqual([]);
    });

    it('readAuthStatus übergeht leere Felder', () => {
      expect(readAuthStatus('{"loggedIn":true,"email":"  ","orgName":null}')).toEqual({ loggedIn: true });
    });
  });

  describe('Abmelden (claude auth logout)', () => {
    it('Exit-Code 0 mit „Successfully logged out …“: abgemeldet, ohne Warnung; mit CLAUDE_CONFIG_DIR des Kontos', async () => {
      const sample = logoutSample('leer');
      const { port, runs } = setup({ result: { exitCode: sample.exitCode, stdout: sample.stdout } });
      expect(await port.logout('k1')).toEqual({ ok: true });
      expect(runs).toEqual([
        {
          file: CLAUDE,
          args: ['auth', 'logout'],
          env: { ...ENV, CLAUDE_CONFIG_DIR: `${DATA}\\claude-konten\\k1` },
          timeoutMs: LOGOUT_TIMEOUT_MS,
        },
      ]);
    });

    it('Exit-Code 0 mit der Warnung, dass Anthropic den Widerruf nicht bestätigt hat: abgemeldet, mit Warnung', async () => {
      const sample = logoutSample('attrappe');
      const { port } = setup({ result: { exitCode: 0, stdout: sample.stdout } });
      expect(await port.logout('k1')).toEqual({
        ok: true,
        warning:
          "Logged out on this computer, but Anthropic didn't confirm the login was revoked. It may still work until you revoke it at https://claude.ai/settings/claude-code",
      });
    });

    it('ein anderer Exit-Code ist ein Fehler mit Claudes Text', async () => {
      const { port } = setup({ result: { exitCode: 1, stdout: '', stderr: "Couldn't log out: EPERM\n" } });
      expect(await port.logout('k1')).toEqual({ ok: false, message: "Couldn't log out: EPERM" });
      const silent = setup({ result: { exitCode: 3 } });
      expect(await silent.port.logout('k1')).toEqual({ ok: false, message: 'Exit-Code 3' });
    });

    it('Zeitgrenze abgelaufen oder kein claude: ein Fehler', async () => {
      expect(await setup({ result: { exitCode: null, timedOut: true } }).port.logout('k1')).toEqual({
        ok: false,
        message: 'Claude hat nicht innert 30 s geantwortet.',
      });
      expect(await setup({ claude: null }).port.logout('k1')).toEqual({ ok: false, message: 'claude wurde nicht gefunden.' });
    });

    it('das heutige Konto im Betrieb mit unveränderter Umgebung', async () => {
      const { port, runs } = setup({ result: { exitCode: 0, stdout: logoutSample('leer').stdout } });
      expect(await port.logout('standard')).toEqual({ ok: true });
      expect(runs[0].env).toEqual(ENV);
    });

  });

  describe('Testmodus: nie der echte Ordner .claude', () => {
    const TEST_STANDARD = `${DATA}\\claude-konten\\standard-testmodus`;

    it('das heutige Konto läuft für Anmeldestand und Abmelden mit einem Ordner unter dem Test-Datenordner', async () => {
      const { port, runs, log } = setup({ testMode: true, result: { exitCode: 1, stdout: statusSample('nur-konto').stdout } });
      expect(port.authDir('standard')).toBe(TEST_STANDARD);

      expect(await port.status('standard')).toEqual({ loggedIn: false });
      await port.logout('standard');

      expect(runs.map((r) => [r.args.join(' '), r.env.CLAUDE_CONFIG_DIR])).toEqual([
        ['auth status --json', TEST_STANDARD],
        ['auth logout', TEST_STANDARD],
      ]);
      expect(log).toEqual([
        'Testmodus: claude auth status --json (standard) → Exit-Code 1.',
        'Testmodus: claude auth logout (standard) → Exit-Code 1.',
      ]);
      for (const r of runs) expect(isInside(DATA, r.env.CLAUDE_CONFIG_DIR)).toBe(true);
    });

    it('auch ein CLAUDE_CONFIG_DIR aus der Umgebung der Test-App wird ersetzt, gleich wie es geschrieben ist', async () => {
      const runs: RecordedRun[] = [];
      const port = createClaudeAccounts({
        dataDir: DATA,
        standardDir: STANDARD_DIR,
        env: () => ({ ...ENV, claude_config_dir: STANDARD_DIR }),
        testMode: true,
        run: (file, args, { env, timeoutMs }) => {
          runs.push({ file, args, env, timeoutMs });
          return Promise.resolve({ exitCode: 0, stdout: statusSample('beide').stdout, stderr: '', timedOut: false });
        },
        files: new RecordingFiles(),
        findClaude: () => CLAUDE,
        log: () => {},
      });
      await port.status('standard');
      expect(runs[0].env).toEqual({ ...ENV, CLAUDE_CONFIG_DIR: TEST_STANDARD });
    });

    it('Übernehmen vom heutigen Konto liest im Testmodus aus diesem Ordner, nicht aus .claude', () => {
      const existing = ['settings.json', 'CLAUDE.md'].flatMap((f) => [`${STANDARD_DIR}\\${f}`, `${TEST_STANDARD}\\${f}`]);
      const { port, files } = setup({ testMode: true, existing });
      port.create('k1', 'standard');
      expect(files.copies.map((c) => c.from)).toEqual([`${TEST_STANDARD}\\settings.json`, `${TEST_STANDARD}\\CLAUDE.md`]);
    });

    it('im Betrieb nennt der Port für das heutige Konto keinen Ordner, für weitere ihren', () => {
      const { port } = setup();
      expect(port.authDir('standard')).toBeUndefined();
      expect(port.authDir('k2')).toBe(`${DATA}\\claude-konten\\k2`);
    });
  });

  describe('claude im PATH', () => {
    it('in jedem Ordner zuerst claude.exe, dann claude.cmd, in der Reihenfolge des PATH; nie claude.ps1', () => {
      const files = new Set(['C:\\npm\\claude.cmd', 'C:\\npm\\claude.ps1', 'C:\\bin\\claude.exe', 'C:\\both\\claude.cmd', 'C:\\both\\claude.exe']);
      const isFile = (f: string) => files.has(f);
      expect(findClaudeInPath('C:\\leer;;"C:\\npm";C:\\bin', isFile)).toBe('C:\\npm\\claude.cmd');
      expect(findClaudeInPath('C:\\both;C:\\npm', isFile)).toBe('C:\\both\\claude.exe');
      expect(findClaudeInPath('C:\\leer', isFile)).toBeNull();
    });

    it('setzt %NAME% im PATH aus der Umgebung ein, wie der Starter (ohne Unterschied von Gross- und Kleinschreibung)', () => {
      const isFile = (f: string) => f === 'C:\\Users\\tester\\.local\\bin\\claude.exe';
      const env = { UserProfile: 'C:\\Users\\tester' };
      expect(findClaudeInPath('%USERPROFILE%\\.local\\bin;C:\\x', isFile, env)).toBe('C:\\Users\\tester\\.local\\bin\\claude.exe');
      expect(findClaudeInPath('%GIBT_ES_NICHT%\\bin', isFile, env)).toBeNull();
    });
  });

  describe('echter Prozessaufruf', () => {
    it('startet eine claude.cmd über cmd.exe mit Argumenten und Umgebung und liest stdout und den Exit-Code', async () => {
      const dir = path.join(makeTempDir(), 'Ordner mit Leerzeichen');
      mkdirSync(dir, { recursive: true });
      const cmd = path.join(dir, 'claude.cmd');
      writeFileSync(cmd, '@echo off\r\necho {"loggedIn":false,"args":"%*","dir":"%CLAUDE_CONFIG_DIR%"}\r\nexit /b 1\r\n');

      const result = await runProcess(cmd, ['auth', 'status', '--json'], {
        env: { ...process.env, CLAUDE_CONFIG_DIR: 'C:\\Konto' } as Record<string, string>,
        timeoutMs: 10_000,
      });

      expect(result).toMatchObject({ exitCode: 1, timedOut: false });
      expect(JSON.parse(result.stdout.trim().replace(/\\/g, '\\\\'))).toEqual({
        loggedIn: false,
        args: 'auth status --json',
        dir: 'C:\\Konto',
      });
    });

    it('beendet den Prozess nach der Zeitgrenze', async () => {
      const started = Date.now();
      const result = await runProcess(process.execPath, ['-e', 'setTimeout(() => {}, 20000)'], {
        env: process.env as Record<string, string>,
        timeoutMs: 300,
      });
      expect(result).toMatchObject({ exitCode: null, timedOut: true });
      expect(Date.now() - started).toBeLessThan(5000);
    });
  });
});
