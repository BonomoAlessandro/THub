// Was beim Einrichten bei Cloudflare hochgeladen wird (Ticket 63, Spezifikation „Einrichten bei Cloudflare“): Name des
// Workers, Zugangsschlüssel, Bindungen und Migration des Durable Object, dazu die Vorlagen-Adresse für den Schlüssel.
// Rein, ohne Electron und ohne Netz.
//
// - Bindungen nur `RELAY` (das Durable Object) und das Geheimnis `ACCESS_KEY`. Die Bindungen nur für Teststelle 3
//   (`TEST_HOOKS`, `TEST_SILENT_MS`, `TEST_CHECK_MS`, Kopf von src/relay/worker.ts) setzt das Einrichten nie.
// - Migrationen über `migrations`, nicht über das neuere `exports`: Beide schliessen sich aus, und von `exports` führt
//   kein Weg zurück. Beim ersten Hochladen alle Schritte, danach nur die ab dem vorhandenen Stand, ohne neuen keine.

import * as crypto from 'node:crypto';
import { RELAY_BINDING, RELAY_CLASS_NAME, RELAY_COMPATIBILITY_DATE } from '../../relay/protocol';
import type { WorkerMetadata, WorkerMigration } from './cloudflarePort';

/** Name des Moduls im Upload; `dist/relay/worker.js` ist ein einziges ES-Modul. */
export const RELAY_MAIN_MODULE = 'worker.js';

/** Name des Geheimnisses mit dem Zugangsschlüssel im Worker (siehe `RelayEnv` in src/relay/worker.ts). */
export const ACCESS_KEY_BINDING = 'ACCESS_KEY';

/** Ein Vermittler von THub heisst `thub-` und sechs zufällige Zeichen. */
export const RELAY_SCRIPT_PATTERN = /^thub-[a-z0-9]{6}$/;

/**
 * Die Migrationen des Durable Object, älteste zuerst. Jeder Stand des Programms, der eine Klasse anlegt, umbenennt oder
 * löscht, bekommt hier einen neuen Eintrag; bestehende bleiben unverändert, weil Cloudflare die Tags der Reihe nach führt.
 */
export const RELAY_MIGRATIONS: readonly { tag: string; newSqliteClasses: string[] }[] = [
  // Ticket 62: das eine Durable Object mit SQLite-Speicher (das Gratis-Angebot erlaubt nur diese Art).
  { tag: 'v1', newSqliteClasses: [RELAY_CLASS_NAME] },
];

const NAME_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** Ein neuer Name für den Worker. */
export function newRelayName(): string {
  return `thub-${randomChars(6)}`;
}

/** Ein neuer Zugangsschlüssel: 256 Bit, base64url. */
export function newAccessKey(): string {
  return crypto.randomBytes(32).toString('base64url');
}

/** Ein Vorschlag für die `workers.dev`-Adresse eines Kontos, das noch keine hat; ohne den Namen des Kontos. */
export function proposeSubdomain(): string {
  return `thub-${randomChars(8)}`;
}

/** Ob ein Name als `workers.dev`-Adresse taugt: Kleinbuchstaben, Ziffern, Bindestriche, höchstens 63 Zeichen. */
export function validSubdomain(name: string): boolean {
  return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(name);
}

/** Ob eine Eingabe eine Kontokennung ist (32 Zeichen hex). */
export function validAccountId(id: string): boolean {
  return /^[0-9a-f]{32}$/.test(id);
}

/** Ein Stand der Migration, den THub nicht kennt; dann wird nicht hochgeladen. */
export class UnknownMigrationError extends Error {
  constructor(readonly tag: string) {
    super(`Unbekannter Stand der Migration: ${tag}`);
    this.name = 'UnknownMigrationError';
  }
}

/**
 * Die Migration ab dem vorhandenen Stand: ohne Stand alle Schritte (`new_tag` ohne `old_tag`), bei einem älteren die
 * folgenden (mit `old_tag`), beim neuesten keine. Ein Schritt steht direkt in der Migration, mehrere in `steps`. Ein
 * unbekannter Stand wirft {@link UnknownMigrationError}.
 */
export function relayMigration(current: string | null): WorkerMigration | null {
  const tags = RELAY_MIGRATIONS.map((m) => m.tag);
  const from = current === null ? 0 : tags.indexOf(current) + 1;
  if (current !== null && from === 0) throw new UnknownMigrationError(current);
  const steps = RELAY_MIGRATIONS.slice(from);
  if (steps.length === 0) return null;
  const migration: WorkerMigration =
    steps.length === 1
      ? { new_tag: steps[0].tag, new_sqlite_classes: [...steps[0].newSqliteClasses] }
      : { new_tag: steps[steps.length - 1].tag, steps: steps.map((s) => ({ new_sqlite_classes: [...s.newSqliteClasses] })) };
  if (current !== null) migration.old_tag = current;
  return migration;
}

/** Die Angaben zum Hochladen: Modul, Stand der Laufzeit, genau die zwei Bindungen und, wenn nötig, die Migration. */
export function relayMetadata(accessKey: string, migration: WorkerMigration | null): WorkerMetadata {
  const metadata: WorkerMetadata = {
    main_module: RELAY_MAIN_MODULE,
    compatibility_date: RELAY_COMPATIBILITY_DATE,
    bindings: [
      { type: 'durable_object_namespace', name: RELAY_BINDING, class_name: RELAY_CLASS_NAME },
      { type: 'secret_text', name: ACCESS_KEY_BINDING, text: accessKey },
    ],
  };
  if (migration) metadata.migrations = migration;
  return metadata;
}

/** Die Berechtigungen des Schlüssels: Worker bearbeiten, Einstellungen des Kontos lesen (für das Auflisten). */
export const TOKEN_PERMISSIONS = [
  { key: 'workers_scripts', type: 'edit' },
  { key: 'account_settings', type: 'read' },
] as const;

/** Name des Schlüssels im ausgefüllten Formular. */
export const TOKEN_NAME = 'THub';

/**
 * Die Vorlagen-Adresse für einen Kontoschlüssel: Cloudflare fragt nach dem Konto und füllt Name und Berechtigungen aus.
 * Das Konto wählt der Nutzer dort.
 */
export function tokenTemplateUrl(): string {
  const permissions = encodeURIComponent(JSON.stringify(TOKEN_PERMISSIONS));
  return `https://dash.cloudflare.com/?to=/:account/api-tokens&permissionGroupKeys=${permissions}&name=${encodeURIComponent(TOKEN_NAME)}`;
}

/** Die Seite mit den Schlüsseln eines Kontos (zum Löschen des benutzten nach dem Einrichten). */
export function tokenListUrl(accountId: string | null): string {
  return accountId && validAccountId(accountId)
    ? `https://dash.cloudflare.com/${accountId}/api-tokens`
    : 'https://dash.cloudflare.com/?to=/:account/api-tokens';
}

/** Die Seite „Workers & Pages“ eines Kontos, auf der man die `workers.dev`-Adresse anlegt. */
export function workersPageUrl(accountId: string | null): string {
  return accountId && validAccountId(accountId)
    ? `https://dash.cloudflare.com/${accountId}/workers-and-pages`
    : 'https://dash.cloudflare.com/?to=/:account/workers-and-pages';
}

function randomChars(count: number): string {
  let text = '';
  for (let i = 0; i < count; i++) text += NAME_CHARS[crypto.randomInt(NAME_CHARS.length)];
  return text;
}
