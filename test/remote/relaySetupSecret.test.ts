import * as fs from 'node:fs';
import * as path from 'node:path';
import { inspect } from 'node:util';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ScenarioFailure, ScenarioStep } from '../../src/main/cloudflareTestMode';
import { CLOUDFLARE_API } from '../../src/main/cloudflare';
import type { Secrets } from '../../src/main/remote/ports';
import { WAIT_TIMING } from '../../src/main/remote/relayWait';
import { REMOTE_FILE_NAME, RemoteFileStore } from '../../src/main/remoteStore';
import { makeTempDir } from '../support/tempDir';
import { harness, KEY } from './relaySetupHarness';

// Der Cloudflare-Schlüssel (Ticket 63) lebt nur im Hauptprozess und nur während des Einrichtens: Jeder Aufruf scheitert
// einmal mit jedem Grund, dazu das Warten auf den Vermittler, ein Abbruch und ein Erfolg. Danach steht der Schlüssel in
// keiner Ausgabe (eigene Zeilen und die Konsole), keinem Fehler, keinem Ereignis an die Oberfläche (Einrichten und
// Fernsteuerung) und keiner Datei im Datenordner, auch nicht in der Datei der Fernsteuerung mit unverschlüsselten
// Geheimnissen. Meldungen von Cloudflare, die ihn wiederholen, kommen ohne ihn an. Seit Ticket 72 auch beim Warten ohne
// Schlüssel: gespeichert als „wartet“, abgebrochen, „Weiter warten“, neu gestartet und vergessen; dazu gehen weder die
// Fragen an DNS über HTTPS noch die an den Vermittler mit ihm hinaus.

/** Geheimnisse ohne Verschlüsselung: Gelangte der Schlüssel je dorthin, stünde er im Klartext in der Datei. */
class PlainSecrets implements Secrets {
  async seal(text: string): Promise<string> {
    return `klar:${text}`;
  }
  async open(sealed: string): Promise<string> {
    return sealed.slice('klar:'.length);
  }
}

const STEPS: ScenarioStep[] = ['accounts', 'verify', 'subdomain', 'createSubdomain', 'scripts', 'upload', 'enable'];
const KINDS: ScenarioFailure[] = ['invalidKey', 'permission', 'unreachable', 'unexpected'];

/** Alles, was nach aussen ging. */
interface Seen {
  texts: string[];
  dir: string;
}

afterEach(() => {
  vi.restoreAllMocks();
});

/** Fängt die Konsole ab, damit auch Zeilen ausserhalb der eigenen Ausgabe geprüft werden. */
function captureConsole(texts: string[]): void {
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      texts.push(args.map((a) => (typeof a === 'string' ? a : inspect(a, { depth: 6 }))).join(' '));
    });
  }
}

/** Ein Versuch mit dem Ablauf, bis er fertig, gescheitert oder abgebrochen ist; jede Wahl wird beantwortet. */
async function run(scenario: Record<string, unknown>, options: { relayAnswers?: boolean; cancelAt?: string } = {}): Promise<Seen> {
  const texts: string[] = [];
  captureConsole(texts);
  const dir = makeTempDir();
  const storage = new RemoteFileStore(path.join(dir, REMOTE_FILE_NAME), (message, err) => texts.push(`${message} ${inspect(err)}`));
  const t = await harness({ scenario, storage, secrets: new PlainSecrets(), log: (line) => texts.push(line) });
  const waitUntilOver = async () => {
    for (let left = WAIT_TIMING.limitMs + 5000; left > 0 && t.phase().kind === 'running'; left -= 10 * 1000) await t.advance(10 * 1000);
  };
  t.relay.answers = options.relayAnswers ?? true;
  const errors: unknown[] = [];
  const onRejection = (err: unknown) => errors.push(err);
  process.on('unhandledRejection', onRejection);
  try {
    await t.start();
    for (let round = 0; round < 10; round++) {
      const phase = t.phase();
      if (phase.kind === options.cancelAt) {
        await t.send({ type: 'cancel' });
        break;
      }
      if (phase.kind === 'chooseAccount') await t.send({ type: 'chooseAccount', accountId: phase.accounts[0].id });
      else if (phase.kind === 'enterAccountId') await t.send({ type: 'enterAccountId', accountId: '0123456789abcdef0123456789abcdef' });
      else if (phase.kind === 'nameSubdomain') await t.send({ type: 'createSubdomain', name: 'neues-konto' });
      else if (phase.kind === 'subdomainByHand') {
        if (phase.stillMissing) await t.send({ type: 'cancel' });
        else await t.send({ type: 'continue' });
      } else if (phase.kind === 'foreignRelay') await t.send({ type: 'replaceRelay' });
      else if (phase.kind === 'running' && phase.step === 'wait') await waitUntilOver();
      else break;
    }
    await t.send({ type: 'openTokenList' });
    t.storage.flush();
    t.remote.shutdown();
  } finally {
    process.off('unhandledRejection', onRejection);
  }
  texts.push(...requestTexts(t.recorder.requests));
  texts.push(
    ...t.logs,
    ...t.views.map((v) => JSON.stringify(v)),
    ...t.remoteViews.map((v) => JSON.stringify(v)),
    JSON.stringify(t.setup.view()),
    ...t.opened,
    ...errors.map((e) => inspect(e)),
    // Was das Einrichten danach noch hält: Die Sitzung mit dem Schlüssel ist weg.
    inspect(t.setup, { depth: 10, showHidden: true }),
  );
  return { texts, dir };
}

/** Ticket 72: Adresse und Kopfzeilen der Anfragen an DNS über HTTPS und an den Vermittler (nicht an die API). */
function requestTexts(requests: { url: string; headers: Record<string, string> }[]): string[] {
  return requests.filter((r) => !r.url.startsWith(CLOUDFLARE_API)).map((r) => `${r.url} ${JSON.stringify(r.headers)}`);
}

/** Alle Dateien im Datenordner, auch in Unterordnern, als Text. */
function filesIn(dir: string): string[] {
  return fs.readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => fs.readFileSync(path.join(entry.parentPath, entry.name)).toString('latin1'));
}

function expectNoKey(seen: Seen, label: string): void {
  const leaks = seen.texts.filter((text) => text.includes(KEY));
  expect(leaks, label).toEqual([]);
  for (const content of filesIn(seen.dir)) {
    expect(content.includes(KEY), label).toBe(false);
    expect(content.includes(Buffer.from(KEY).toString('base64')), label).toBe(false);
  }
}

describe('Der Cloudflare-Schlüssel kommt nirgends vor', () => {
  it.each(STEPS.flatMap((step) => KINDS.map((kind) => [step, kind] as const)))(
    'Aufruf %s scheitert mit %s',
    async (step, kind) => {
      // Ohne workers.dev-Adresse, damit auch das Anlegen an die Reihe kommt; eine Meldung von Cloudflare wiederholt den
      // Schlüssel.
      const seen = await run({ subdomain: null, fail: { step, kind, message: `Token ${KEY} abgelehnt` } });
      expectNoKey(seen, `${step}/${kind}`);
      // Wo die Meldung von Cloudflare ankommt, kommt sie ohne den Schlüssel an. Beim Prüfen gilt „Berechtigung fehlt“
      // als ungültiger Schlüssel, beim Auflisten führt sie zur Eingabe der Kontokennung, beide ohne Meldung.
      if (kind === 'unexpected' || (kind === 'permission' && step !== 'verify' && step !== 'accounts')) {
        expect(seen.texts.join('\n')).toContain('Token … abgelehnt');
      }
    },
  );

  it('der Vermittler antwortet nicht', async () => {
    const seen = await run({}, { relayAnswers: false });
    expectNoKey(seen, 'wait');
    expect(seen.texts.join('\n')).toContain('Vermittler antwortet nicht');
  });

  it('fremder Vermittler, ersetzt', async () => {
    expectNoKey(await run({ relays: [{ name: 'thub-zzz999', migrationTag: 'v1' }] }), 'foreign');
  });

  it('abgebrochen beim Warten auf den Vermittler', async () => {
    expectNoKey(await run({}, { relayAnswers: false, cancelAt: 'running' }), 'cancel');
  });

  it('Ticket 72: wartend gespeichert, abgebrochen, „Weiter warten“, neu gestartet, eingerichtet und vergessen', async () => {
    const texts: string[] = [];
    captureConsole(texts);
    const dir = makeTempDir();
    const file = path.join(dir, REMOTE_FILE_NAME);
    const store = () => new RemoteFileStore(file, (message, err) => texts.push(`${message} ${inspect(err)}`));
    const log = (line: string) => texts.push(line);
    const storage = store();
    const t = await harness({ storage, secrets: new PlainSecrets(), log });
    t.dns.reply = () => 'nxdomain';
    await t.start();
    await t.advance(60 * 1000);
    await t.send({ type: 'cancel' });
    await t.send({ type: 'keepWaiting' });
    await t.advance(60 * 1000);
    storage.flush();
    // Gespeichert als „wartet“: Adresse und Zugangsschlüssel (hier im Klartext der Geheimnisse), nie der Schlüssel.
    const waiting = JSON.parse(fs.readFileSync(file, 'utf8'));
    expect(waiting.pendingRelay).toMatchObject({ address: 'https://thub-abc123.testkonto.workers.dev', name: 'thub-abc123' });
    expectNoKey({ texts: [JSON.stringify(waiting)], dir }, 'gespeichert');
    t.setup.shutdown();
    t.remote.shutdown();
    texts.push(...requestTexts(t.recorder.requests), ...t.views.map((v) => JSON.stringify(v)), inspect(t.setup, { depth: 10, showHidden: true }));

    t.dns.reply = () => 'found';
    const restarted = store();
    const u = await harness({ storage: restarted, world: t.world, secrets: new PlainSecrets(), log });
    await u.settleDns();
    expect(u.phase().kind).toBe('done');
    u.remote.forget();
    restarted.flush();
    u.setup.shutdown();
    u.remote.shutdown();
    texts.push(...requestTexts(u.recorder.requests), ...u.views.map((v) => JSON.stringify(v)), ...u.remoteViews.map((v) => JSON.stringify(v)));
    expectNoKey({ texts, dir }, 'warten');
    expect(texts.join('\n')).toContain('Weiter warten');
  });

  it('eingerichtet: Die Datei hält Adresse, Name und Zugangsschlüssel, nie den Cloudflare-Schlüssel', async () => {
    const seen = await run({});
    expectNoKey(seen, 'done');
    const file = JSON.parse(fs.readFileSync(path.join(seen.dir, REMOTE_FILE_NAME), 'utf8'));
    expect(file.relay).toMatchObject({ address: 'https://thub-abc123.testkonto.workers.dev', name: 'thub-abc123' });
    expect(seen.texts.join('\n')).toContain('eingerichtet');
  });
});
