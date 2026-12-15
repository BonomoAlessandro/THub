// Einrichten bei Cloudflare im Hauptprozess (Ticket 63): verdrahtet das Einrichten (remote/relaySetup.ts) mit dem echten
// Port Cloudflare über `fetch` der Standard-Session, dem gebündelten Programm des Vermittlers und dem Browser. Im
// Testmodus antwortet ein nachgemachtes Cloudflare nach `THUB_TEST_CLOUDFLARE` (cloudflareTestMode.ts), und der Browser
// öffnet nicht; ohne die Variable ist Cloudflare dort nicht erreichbar, ebenso DNS über HTTPS (Ticket 72). Lädt Electron
// nicht selbst; main.ts reicht `fetch` der Session, die Uhr und das Öffnen im Browser herein.

import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import type { RelaySetupView } from '../shared/relaySetup';
import { createCloudflarePort, type FetchLike } from './cloudflare';
import { createScenarioFetch, scenarioFromFile } from './cloudflareTestMode';
import { createRelaySetup, type RelaySetupController } from './remote/relaySetup';
import type { RemoteControl } from './remote/remoteControl';
import type { Clock } from './workspace/ports';

export interface RelaySetupMainOptions {
  remote: RemoteControl;
  /** `fetch` der Standard-Session, dieselbe wie für die Verbindung zum Vermittler (Proxy und Zertifikate von Windows). */
  sessionFetch: FetchLike;
  /** `app.getAppPath()`: darunter liegt `dist/relay/worker.js`, auch im Paket (app.asar). */
  appPath: string;
  /** Die Uhr des Betriebs (`systemClock`). */
  clock: Clock;
  testMode: boolean;
  env: Readonly<Record<string, string | undefined>>;
  /** `shell.openExternal`; im Testmodus nie aufgerufen. */
  openExternal(url: string): Promise<void>;
  /** Meldet jede Änderung an die Oberfläche. */
  send(view: RelaySetupView): void;
}

/** Das Programm des Vermittlers, wie THub es mitliefert (build.mjs bündelt es dorthin). */
export function relayWorkerFile(appPath: string): string {
  return path.join(appPath, 'dist', 'relay', 'worker.js');
}

export function startRelaySetup(options: RelaySetupMainOptions): RelaySetupController {
  const log = (line: string) => console.log(line);
  const scenarioFile = options.testMode ? options.env.THUB_TEST_CLOUDFLARE?.trim() || null : null;
  const scenario = () => (scenarioFile ? scenarioFromFile(scenarioFile, log) : null);
  const fetch = options.testMode
    ? createScenarioFetch({ scenario, relayFetch: options.sessionFetch, log })
    : options.sessionFetch;
  const setup = createRelaySetup({
    cloudflare: createCloudflarePort({ fetch }),
    remote: options.remote,
    workerSource: () => fs.readFile(relayWorkerFile(options.appPath), 'utf8'),
    clock: options.clock,
    openBrowser: (url) => {
      if (options.testMode) {
        console.log(`Testmodus: Der Browser würde ${url} öffnen.`);
        return;
      }
      options.openExternal(url).catch((err: unknown) => console.error(`${url} liess sich nicht im Browser öffnen:`, err));
    },
    log,
    ...(options.testMode
      ? {
          testRelay: () => scenario()?.relay ?? null,
          // Ohne `waitSeconds` die Frist des Betriebs (45 Minuten).
          waitTiming: () => {
            const seconds = scenario()?.waitSeconds;
            return seconds ? { limitMs: seconds * 1000 } : {};
          },
        }
      : {}),
  });
  setup.subscribe(options.send);
  // Ticket 72: Wartet ein gespeicherter Vermittler noch auf seine erste Antwort, wartet THub nach dem Start weiter.
  setup.resume().catch((err: unknown) => console.error('Warten auf den Vermittler liess sich nicht fortsetzen:', err));
  return setup;
}
