// Nachgemachtes Cloudflare für den Testmodus (Ticket 63, Spezifikation „Entwicklung und Testmodus“ → „Nie echt im
// Testmodus“): ein `fetch`, das die API von Cloudflare nach der Doku beantwortet, ohne je dorthin zu gehen. Der echte
// Port (cloudflare.ts) läuft darüber unverändert. Was es antwortet, gibt eine Datei vor (`THUB_TEST_CLOUDFLARE`), die bei
// jedem Aufruf neu gelesen wird; so lässt sich zwischen zwei Versuchen umstellen. Ohne Datei ist Cloudflare nicht
// erreichbar. Die Tests benutzen es mit einem Ablauf im Arbeitsspeicher.
//
// Der hochgeladene Vermittler ist im Testmodus `relay:dev`: Die Datei nennt dessen Adresse und Zugangsschlüssel. Nur
// an diese Adresse (und nur auf 127.0.0.1) geht eine Anfrage wirklich hinaus, alle anderen scheitern, auch DNS über
// HTTPS (Ticket 72). Eine Adresse auf 127.0.0.1 fragt das Warten ohnehin nicht über DNS.
//
// Aufbau der Datei (alle Felder dürfen fehlen):
//   {
//     "accounts": [{ "id": "<32 Zeichen hex>", "name": "Konto" }],   oder "refused": Auflisten abgelehnt
//     "subdomain": "beispiel",                                        oder null: Das Konto hat keine
//     "createSubdomain": "ok",                                        oder "refused"
//     "relays": [{ "name": "thub-abc123", "migrationTag": "v1" }],    Vermittler, die es im Konto schon gibt
//     "fail": { "step": "upload", "kind": "permission", "message": "…" },
//     "relay": { "address": "http://127.0.0.1:<Port>", "accessKey": "<Schlüssel von relay:dev>" },
//     "waitSeconds": 5                                                Frist für die erste Antwort (sonst 45 Minuten)
//   }
// `fail.step` ist einer von `accounts`, `verify`, `subdomain`, `createSubdomain`, `scripts`, `upload`, `enable`;
// `fail.kind` einer von `invalidKey`, `permission`, `unreachable`, `unexpected`.

import * as fs from 'node:fs';
import { CLOUDFLARE_API, type FetchInit, type FetchLike } from './cloudflare';

/** Ein Aufruf, der scheitern kann. */
export type ScenarioStep = 'accounts' | 'verify' | 'subdomain' | 'createSubdomain' | 'scripts' | 'upload' | 'enable';
export type ScenarioFailure = 'invalidKey' | 'permission' | 'unreachable' | 'unexpected';

/** Was das nachgemachte Cloudflare antwortet. */
export interface CloudflareScenario {
  accounts: { id: string; name: string }[] | 'refused';
  subdomain: string | null;
  createSubdomain: 'ok' | 'refused';
  relays: { name: string; migrationTag: string | null; modifiedOn: string | null }[];
  fail: { step: ScenarioStep; kind: ScenarioFailure; message: string | null } | null;
  relay: { address: string; accessKey: string } | null;
  waitSeconds: number | null;
}

const STEPS: readonly ScenarioStep[] = ['accounts', 'verify', 'subdomain', 'createSubdomain', 'scripts', 'upload', 'enable'];
const FAILURES: readonly ScenarioFailure[] = ['invalidKey', 'permission', 'unreachable', 'unexpected'];

/** Liest einen Ablauf tolerant; was fehlt oder nicht taugt, gilt wie in einem frischen Konto mit einer Adresse. */
export function readScenario(raw: unknown): CloudflareScenario {
  const r = isRecord(raw) ? raw : {};
  const accounts =
    r.accounts === 'refused'
      ? 'refused'
      : Array.isArray(r.accounts)
        ? r.accounts.flatMap((a) =>
            isRecord(a) && typeof a.id === 'string' ? [{ id: a.id, name: typeof a.name === 'string' ? a.name : a.id }] : [],
          )
        : [{ id: '0123456789abcdef0123456789abcdef', name: 'Testkonto' }];
  const fail = isRecord(r.fail) && STEPS.includes(r.fail.step as ScenarioStep) && FAILURES.includes(r.fail.kind as ScenarioFailure)
    ? {
        step: r.fail.step as ScenarioStep,
        kind: r.fail.kind as ScenarioFailure,
        message: typeof r.fail.message === 'string' ? r.fail.message : null,
      }
    : null;
  const relay =
    isRecord(r.relay) && typeof r.relay.address === 'string' && typeof r.relay.accessKey === 'string'
      ? { address: r.relay.address, accessKey: r.relay.accessKey }
      : null;
  return {
    accounts,
    subdomain: r.subdomain === null ? null : typeof r.subdomain === 'string' ? r.subdomain : 'testkonto',
    createSubdomain: r.createSubdomain === 'refused' ? 'refused' : 'ok',
    relays: Array.isArray(r.relays)
      ? r.relays.flatMap((s) =>
          isRecord(s) && typeof s.name === 'string'
            ? [
                {
                  name: s.name,
                  migrationTag: typeof s.migrationTag === 'string' ? s.migrationTag : null,
                  modifiedOn: typeof s.modifiedOn === 'string' ? s.modifiedOn : null,
                },
              ]
            : [],
        )
      : [],
    fail,
    relay,
    waitSeconds: typeof r.waitSeconds === 'number' && r.waitSeconds > 0 ? r.waitSeconds : null,
  };
}

/** Liest den Ablauf aus der Datei; `null`, wenn es sie nicht gibt oder sie sich nicht lesen lässt. */
export function scenarioFromFile(file: string, log: (line: string) => void): CloudflareScenario | null {
  try {
    return readScenario(JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')));
  } catch (err) {
    log(`Testmodus: THUB_TEST_CLOUDFLARE (${file}) lässt sich nicht lesen: ${err instanceof Error ? err.message : String(err)}`);
    return null;
  }
}

export interface ScenarioFetchOptions {
  /** Der geltende Ablauf, bei jedem Aufruf neu; `null`: Cloudflare ist nicht erreichbar. */
  scenario(): CloudflareScenario | null;
  /** Für Anfragen an `relay:dev`: das echte `fetch` der Session. */
  relayFetch: FetchLike;
  log(line: string): void;
}

/** Ein `fetch`, das Cloudflare nachmacht und nur `relay:dev` wirklich erreicht. */
export function createScenarioFetch(options: ScenarioFetchOptions): FetchLike {
  return async (url, init) => {
    const scenario = options.scenario();
    if (url.startsWith(`${CLOUDFLARE_API}/`)) {
      const apiPath = url.slice(CLOUDFLARE_API.length);
      options.log(`Testmodus: Cloudflare ${init.method} ${apiPath.split('?')[0]} (nachgemacht)${uploadSummary(init)}.`);
      if (!scenario) throw new TypeError('Testmodus: Ohne THUB_TEST_CLOUDFLARE ist Cloudflare nicht erreichbar.');
      return answer(scenario, init.method, apiPath, init.body);
    }
    if (scenario?.relay && isLocalRelay(url, scenario.relay.address)) return options.relayFetch(url, init);
    throw new TypeError(`Testmodus: keine Anfrage nach aussen (${new URL(url).host}).`);
  };
}

/** Beantwortet einen Aufruf der API wie Cloudflare nach der Doku. */
function answer(scenario: CloudflareScenario, method: string, apiPath: string, body: FetchInit['body']): Response {
  const [pathname, query = ''] = apiPath.split('?');
  const parts = pathname.split('/').filter(Boolean);
  const route = `${method} /${parts.map((p, i) => (i === 1 && parts[0] === 'accounts' ? ':konto' : i === 4 && parts[2] === 'workers' && parts[3] === 'scripts' ? ':name' : p)).join('/')}`;
  const step = STEP_OF[route];
  if (!step) return reply(404, { success: false, errors: [{ code: 7003, message: 'No route for the URI' }], messages: [], result: null });
  const fail = scenario.fail?.step === step ? scenario.fail : null;
  if (fail) return failure(fail.kind, fail.message);

  switch (step) {
    case 'accounts': {
      if (scenario.accounts === 'refused') return failure('permission', 'Unauthorized to access requested resource');
      const params = new URLSearchParams(query);
      const page = Math.max(1, Number(params.get('page')) || 1);
      const perPage = Math.max(1, Number(params.get('per_page')) || 20);
      const result = scenario.accounts.slice((page - 1) * perPage, page * perPage).map((a) => ({ id: a.id, name: a.name, type: 'standard' }));
      return ok(result, { page, per_page: perPage, count: result.length, total_count: scenario.accounts.length });
    }
    case 'verify':
      // Das Konto zu einem Benutzerschlüssel; sonst die Prüfung des Schlüssels.
      if (route === 'GET /accounts/:konto') return ok({ id: parts[1], name: accountName(scenario, parts[1]), type: 'standard' });
      return ok({ id: 'testmodus', status: 'active' });
    case 'subdomain':
      return scenario.subdomain
        ? ok({ subdomain: scenario.subdomain })
        : reply(404, { success: false, errors: [{ code: 10007, message: 'This subdomain does not exist.' }], messages: [], result: null });
    case 'createSubdomain': {
      if (scenario.createSubdomain === 'refused') return failure('unexpected', 'Testmodus: Cloudflare lehnt diese workers.dev-Adresse ab.');
      const requested = typeof body === 'string' ? (JSON.parse(body) as { subdomain?: unknown }).subdomain : null;
      return ok({ subdomain: typeof requested === 'string' ? requested : null });
    }
    case 'scripts':
      return ok(
        scenario.relays.map((s) => ({
          id: s.name,
          migration_tag: s.migrationTag ?? undefined,
          modified_on: s.modifiedOn ?? '2026-12-01T00:00:00Z',
          has_modules: true,
        })),
      );
    case 'upload':
      return ok({ id: parts[4], has_modules: true });
    case 'enable':
      return ok({ enabled: true, previews_enabled: false });
  }
}

/** Welche Aufrufe es gibt und zu welchem Schritt sie gehören. */
const STEP_OF: Record<string, ScenarioStep> = {
  'GET /accounts': 'accounts',
  'GET /accounts/:konto/tokens/verify': 'verify',
  'GET /user/tokens/verify': 'verify',
  'GET /accounts/:konto': 'verify',
  'GET /accounts/:konto/workers/subdomain': 'subdomain',
  'PUT /accounts/:konto/workers/subdomain': 'createSubdomain',
  'GET /accounts/:konto/workers/scripts': 'scripts',
  'PUT /accounts/:konto/workers/scripts/:name': 'upload',
  'POST /accounts/:konto/workers/scripts/:name/subdomain': 'enable',
};

/** Name eines Kontos aus dem Ablauf; eines, das das Auflisten nicht nennt, heisst wie seine Kennung. */
function accountName(scenario: CloudflareScenario, id: string): string {
  return (scenario.accounts !== 'refused' && scenario.accounts.find((a) => a.id === id)?.name) || id;
}

/** Die Antwort auf einen nachgestellten Fehler, wie Cloudflare sie geben könnte. */
function failure(kind: ScenarioFailure, message: string | null): Response {
  switch (kind) {
    case 'invalidKey':
      return reply(401, { success: false, errors: [{ code: 1000, message: 'Invalid API Token' }], messages: [], result: null });
    case 'permission':
      return reply(403, { success: false, errors: [{ code: 10000, message: message ?? 'Authentication error' }], messages: [], result: null });
    case 'unreachable':
      throw new TypeError('fetch failed (Testmodus: Cloudflare nicht erreichbar)');
    case 'unexpected':
      return reply(500, {
        success: false,
        errors: [{ code: 10013, message: message ?? 'Testmodus: nachgestellter Fehler bei Cloudflare' }],
        messages: [],
        result: null,
      });
  }
}

function ok(result: unknown, resultInfo?: Record<string, number>): Response {
  return reply(200, { success: true, errors: [], messages: [], result, ...(resultInfo ? { result_info: resultInfo } : {}) });
}

function reply(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

/** Für die Ausgabe beim Hochladen: Namen der Bindungen und Stand der Migration, nie ihre Werte. */
function uploadSummary(init: FetchInit): string {
  if (init.method !== 'PUT' || !(init.body instanceof Uint8Array)) return '';
  const text = new TextDecoder().decode(init.body);
  const match = /name="metadata"\r\nContent-Type: application\/json\r\n\r\n(.*?)\r\n--/s.exec(text);
  if (!match) return '';
  try {
    const metadata = JSON.parse(match[1]) as { bindings?: { name?: string; type?: string }[]; migrations?: { new_tag?: string; old_tag?: string } };
    const bindings = (metadata.bindings ?? []).map((b) => `${b.name} (${b.type})`).join(', ');
    const migration = metadata.migrations
      ? `${metadata.migrations.old_tag ? `${metadata.migrations.old_tag} → ` : ''}${metadata.migrations.new_tag}`
      : 'keine';
    return `: Bindungen ${bindings}; Migration ${migration}`;
  } catch {
    return '';
  }
}

/** Ob eine Anfrage an den Vermittler aus dem Ablauf geht, und nur auf 127.0.0.1. */
function isLocalRelay(url: string, address: string): boolean {
  try {
    const target = new URL(url);
    const relay = new URL(address);
    return target.host === relay.host && target.hostname === '127.0.0.1' && target.protocol === relay.protocol;
  } catch {
    return false;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
