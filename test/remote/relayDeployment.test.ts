import { describe, expect, it } from 'vitest';
import {
  newAccessKey,
  newRelayName,
  proposeSubdomain,
  RELAY_SCRIPT_PATTERN,
  relayMetadata,
  relayMigration,
  tokenListUrl,
  tokenTemplateUrl,
  UnknownMigrationError,
  validAccountId,
  validSubdomain,
  workersPageUrl,
} from '../../src/main/remote/relayDeployment';
import { RELAY_BINDING, RELAY_CLASS_NAME, RELAY_COMPATIBILITY_DATE } from '../../src/relay/protocol';

// Was beim Einrichten bei Cloudflare hochgeladen wird (Ticket 63): genau die zwei Bindungen des Betriebs, nie die
// Prüfbindungen von Teststelle 3, die Migration nur beim ersten Mal bzw. ab dem vorhandenen Stand, die Vorlagen-Adresse
// mit Name und Berechtigungen.

describe('Angaben zum Hochladen', () => {
  it('genau die Bindungen RELAY und ACCESS_KEY, keine Prüfbindungen', () => {
    const metadata = relayMetadata('zugang', relayMigration(null));
    expect(metadata.main_module).toBe('worker.js');
    expect(metadata.compatibility_date).toBe(RELAY_COMPATIBILITY_DATE);
    expect(metadata.bindings).toEqual([
      { type: 'durable_object_namespace', name: RELAY_BINDING, class_name: RELAY_CLASS_NAME },
      { type: 'secret_text', name: 'ACCESS_KEY', text: 'zugang' },
    ]);
    expect(JSON.stringify(metadata)).not.toMatch(/TEST_/);
    expect(Object.keys(metadata).sort()).toEqual(['bindings', 'compatibility_date', 'main_module', 'migrations']);
  });

  it('Migration: beim ersten Mal new_sqlite_classes ohne old_tag, ab v1 keine, ein unbekannter Stand wirft', () => {
    expect(relayMigration(null)).toEqual({ new_tag: 'v1', new_sqlite_classes: [RELAY_CLASS_NAME] });
    expect(relayMigration('v1')).toBeNull();
    expect(relayMetadata('k', null)).not.toHaveProperty('migrations');
    expect(() => relayMigration('v7')).toThrow(UnknownMigrationError);
  });
});

describe('Namen und Schlüssel', () => {
  it('Name `thub-` und sechs Zeichen, zufällig', () => {
    const names = new Set(Array.from({ length: 50 }, () => newRelayName()));
    for (const name of names) expect(name).toMatch(RELAY_SCRIPT_PATTERN);
    expect(names.size).toBeGreaterThan(45);
  });

  it('Zugangsschlüssel: 256 Bit in base64url', () => {
    const key = newAccessKey();
    expect(key).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(key, 'base64url')).toHaveLength(32);
    expect(newAccessKey()).not.toBe(key);
  });

  it('Vorschlag für die workers.dev-Adresse taugt und nennt nichts vom Konto', () => {
    const proposal = proposeSubdomain();
    expect(validSubdomain(proposal)).toBe(true);
    expect(proposal).toMatch(/^thub-[a-z0-9]{8}$/);
  });

  it('workers.dev-Adresse und Kontokennung prüfen', () => {
    for (const ok of ['a', 'beispiel', 'mein-konto-2', 'x'.repeat(63)]) expect(validSubdomain(ok)).toBe(true);
    for (const bad of ['', '-a', 'a-', 'Gross', 'mit punkt.', 'ä', 'x'.repeat(64), 'a b']) expect(validSubdomain(bad)).toBe(false);
    expect(validAccountId('0123456789abcdef0123456789abcdef')).toBe(true);
    expect(validAccountId('0123456789ABCDEF0123456789abcdef')).toBe(false);
    expect(validAccountId('0123')).toBe(false);
  });
});

describe('Adressen bei Cloudflare', () => {
  it('die Vorlagen-Adresse füllt Name „THub“ und die Berechtigungen aus', () => {
    const url = new URL(tokenTemplateUrl());
    expect(url.origin).toBe('https://dash.cloudflare.com');
    expect(url.searchParams.get('to')).toBe('/:account/api-tokens');
    expect(url.searchParams.get('name')).toBe('THub');
    expect(JSON.parse(url.searchParams.get('permissionGroupKeys')!)).toEqual([
      { key: 'workers_scripts', type: 'edit' },
      { key: 'account_settings', type: 'read' },
    ]);
    // Wie im Beispiel der Doku: das ganze JSON kodiert.
    expect(tokenTemplateUrl()).toContain(
      'permissionGroupKeys=%5B%7B%22key%22%3A%22workers_scripts%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22account_settings%22%2C%22type%22%3A%22read%22%7D%5D',
    );
  });

  it('Schlüssel und Workers eines Kontos, ohne bekanntes Konto über die Wahl bei Cloudflare', () => {
    const id = '0123456789abcdef0123456789abcdef';
    expect(tokenListUrl(id)).toBe(`https://dash.cloudflare.com/${id}/api-tokens`);
    expect(tokenListUrl(null)).toBe('https://dash.cloudflare.com/?to=/:account/api-tokens');
    expect(workersPageUrl(id)).toBe(`https://dash.cloudflare.com/${id}/workers-and-pages`);
    expect(workersPageUrl('../boese')).toBe('https://dash.cloudflare.com/?to=/:account/workers-and-pages');
  });
});
