import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createRemoteControl } from '../../src/main/remote/remoteControl';
import { readRemoteFile, REMOTE_FILE_VERSION } from '../../src/main/remote/remoteSchema';
import { REMOTE_FILE_NAME, RemoteFileStore } from '../../src/main/remoteStore';
import { FakeClock } from '../support/fakes';
import { makeTempDir } from '../support/tempDir';
import { FakeConnector, FakeSecrets } from './remoteFakes';

// Fernsteuerungs-Speicher (Ticket 62): `fernsteuerung.json` im Datenordner mit eigener Schema-Version, über die echte Datei
// in einem Temp-Ordner. Neustart, beschädigte Datei beiseitegelegt, unlesbares Geheimnis, kein Geheimnis im Klartext,
// nichts in state.json, und ohne Vermittler gar keine Datei. Seit Ticket 64 verbindet sich die Fernsteuerung nur mit
// einem Grund; `start` legt deshalb eine Datei mit eingeschalteter Freigabe an, ausser wo es um keine Datei geht.

const RELAY = { address: 'http://127.0.0.1:5555', accessKey: 'zugang-0123456789abcdef-geheim' };

function start(dir: string, secrets = new FakeSecrets(), shared = true) {
  const file = path.join(dir, REMOTE_FILE_NAME);
  if (shared && !fs.existsSync(file)) fs.writeFileSync(file, '{"version":1,"sharing":true}\n');
  const storage = new RemoteFileStore(path.join(dir, REMOTE_FILE_NAME), () => {});
  const connector = new FakeConnector();
  const logs: string[] = [];
  const control = createRemoteControl({
    connector,
    clock: new FakeClock(),
    storage,
    secrets,
    allowLocalRelay: true,
    log: (line) => logs.push(line),
  });
  return { storage, connector, control, logs, file: path.join(dir, REMOTE_FILE_NAME) };
}

describe('fernsteuerung.json', () => {
  it('entsteht ohne eingerichteten Vermittler nicht', async () => {
    const dir = makeTempDir();
    const t = start(dir, undefined, false);
    await t.control.start();
    t.control.shutdown();
    expect(fs.readdirSync(dir)).toEqual([]);
  });

  it('hält Adresse, Name, Version und Schlüsselpaar, die Geheimnisse nur verschlüsselt', async () => {
    const dir = makeTempDir();
    const t = start(dir);
    await t.control.start(RELAY);
    t.connector.last.accept(Date.now());
    t.control.shutdown();
    const text = fs.readFileSync(t.file, 'utf8');
    const raw = JSON.parse(text);
    expect(raw.version).toBe(REMOTE_FILE_VERSION);
    expect(raw.relay).toMatchObject({ address: RELAY.address, name: null, version: 1 });
    expect(raw.identity.publicKey).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(text).not.toContain(RELAY.accessKey);
    expect(text).not.toContain('MC4CAQAwBQYDK2Vw');
    expect(await new FakeSecrets().open(raw.relay.accessKey)).toBe(RELAY.accessKey);
  });

  it('übersteht einen Neustart: derselbe Vermittler, dieselbe Kennung', async () => {
    const dir = makeTempDir();
    const secrets = new FakeSecrets();
    const first = start(dir, secrets);
    await first.control.start(RELAY);
    const id = first.control.identityId();
    first.control.shutdown();
    const second = start(dir, secrets);
    await second.control.start();
    expect(second.control.view().address).toBe(RELAY.address);
    expect(second.connector.last.target.headers['x-thub-id']).toBe(id);
    expect(second.connector.last.target.headers.authorization).toBe(`Bearer ${RELAY.accessKey}`);
  });

  it('legt eine beschädigte Datei beiseite und beginnt ohne Vermittler', async () => {
    const dir = makeTempDir();
    fs.writeFileSync(path.join(dir, REMOTE_FILE_NAME), '{ kaputt');
    const t = start(dir);
    await t.control.start();
    expect(t.control.view().status).toEqual({ kind: 'notConfigured', unreadable: false });
    const files = fs.readdirSync(dir);
    expect(files.some((f) => f.startsWith(`${REMOTE_FILE_NAME}.corrupt-`))).toBe(true);
    expect(fs.readFileSync(path.join(dir, files.find((f) => f.includes('.corrupt-'))!), 'utf8')).toBe('{ kaputt');
    expect(t.connector.links).toEqual([]);
  });

  it('meldet eine beschädigte Datei auch dann, wenn sie sich nicht beiseitelegen lässt, und startet trotzdem', async () => {
    const dir = makeTempDir();
    const file = path.join(dir, REMOTE_FILE_NAME);
    fs.writeFileSync(file, '{ kaputt');
    const errors: string[] = [];
    const failing = {
      renameSync: () => {
        throw new Error('EPERM: umbenennen geht nicht');
      },
      copyFileSync: () => {
        throw new Error('EPERM: kopieren geht nicht');
      },
    };
    const storage = new RemoteFileStore(file, (message) => errors.push(message), failing);
    expect(storage.load()).toEqual({ kind: 'corrupt', backup: null });
    expect(errors).toEqual([`${REMOTE_FILE_NAME} konnte nicht gelesen und auch nicht beiseitegelegt werden:`]);
    // Die Fernsteuerung startet darauf ohne Vermittler, statt abzubrechen.
    const logs: string[] = [];
    const control = createRemoteControl({
      connector: new FakeConnector(),
      clock: new FakeClock(),
      storage,
      secrets: new FakeSecrets(),
      allowLocalRelay: true,
      log: (line) => logs.push(line),
    });
    await control.start();
    expect(control.view().status).toEqual({ kind: 'notConfigured', unreadable: false });
    expect(logs.join('\n')).toContain('liess sich nicht beiseitelegen');
  });

  it('gilt mit unlesbaren Geheimnissen als nicht eingerichtet und überschreibt die Datei nicht', async () => {
    const dir = makeTempDir();
    const secrets = new FakeSecrets();
    const first = start(dir, secrets);
    await first.control.start(RELAY);
    first.control.shutdown();
    const before = fs.readFileSync(first.file, 'utf8');
    secrets.broken = true;
    const second = start(dir, secrets);
    await second.control.start();
    second.control.shutdown();
    expect(second.control.view()).toEqual({ address: null, status: { kind: 'notConfigured', unreadable: true } });
    expect(second.connector.links).toEqual([]);
    expect(fs.readFileSync(first.file, 'utf8')).toBe(before);
  });

  it('ein neues Einrichten nach unlesbaren Geheimnissen ersetzt Zugangsschlüssel und Schlüsselpaar', async () => {
    const dir = makeTempDir();
    const secrets = new FakeSecrets();
    const first = start(dir, secrets);
    await first.control.start(RELAY);
    const oldId = first.control.identityId();
    first.control.shutdown();
    const oldPublicKey = JSON.parse(fs.readFileSync(first.file, 'utf8')).identity.publicKey;
    secrets.broken = true;
    const second = start(dir, secrets);
    await second.control.start();
    secrets.broken = false;
    expect(await second.control.configure(RELAY)).toBe(true);
    expect(second.control.identityId()).not.toBe(oldId);
    expect(second.connector.last.target.headers['x-thub-id']).toBe(second.control.identityId());
    second.control.shutdown();
    expect(JSON.parse(fs.readFileSync(second.file, 'utf8')).identity.publicKey).not.toBe(oldPublicKey);
  });

  it('schreibt nichts in state.json und keine weitere Datei', async () => {
    const dir = makeTempDir();
    const state = path.join(dir, 'state.json');
    fs.writeFileSync(state, '{"version":2,"settings":{}}\n');
    const t = start(dir);
    await t.control.start(RELAY);
    t.connector.last.accept(Date.now());
    t.control.forget();
    t.control.shutdown();
    expect(fs.readFileSync(state, 'utf8')).toBe('{"version":2,"settings":{}}\n');
    expect(fs.readdirSync(dir).sort()).toEqual([REMOTE_FILE_NAME, 'state.json']);
    // Vergessen nimmt den Vermittler aus der Datei; das Schlüsselpaar bleibt.
    const raw = JSON.parse(fs.readFileSync(t.file, 'utf8'));
    expect(raw.relay).toBeUndefined();
    expect(raw.identity).toBeDefined();
  });

  it('liest tolerant: unbrauchbare Teile fallen weg, unbekannte Felder werden übergangen', () => {
    expect(readRemoteFile(null)).toEqual({ version: 1 });
    expect(readRemoteFile({ version: 7, relay: { address: '' }, identity: { publicKey: 'x' }, neu: true })).toEqual({ version: 1 });
    expect(
      readRemoteFile({ relay: { address: 'https://a.example', accessKey: 'k', name: 5, version: 1.5, extra: 1 } }),
    ).toEqual({ version: 1, relay: { address: 'https://a.example', accessKey: 'k', name: null, version: null } });
  });

  it('Ticket 72: liest den wartenden Vermittler tolerant; ohne Adresse, Name, Konto, Schlüssel oder Zeit fällt er weg', () => {
    const pending = { address: 'https://a.example', name: 'thub-abc123', accountId: 'k1', accessKey: 'v', replacing: true, since: 5, paused: true };
    expect(readRemoteFile({ pendingRelay: { ...pending, extra: 1 } })).toEqual({ version: 1, pendingRelay: pending });
    expect(readRemoteFile({ pendingRelay: { ...pending, replacing: 'ja' } }).pendingRelay?.replacing).toBe(false);
    // Nacharbeit nach dem Review: ohne „angehalten“ läuft das Warten.
    expect(readRemoteFile({ pendingRelay: { ...pending, paused: undefined } }).pendingRelay?.paused).toBe(false);
    for (const field of ['address', 'name', 'accountId', 'accessKey', 'since'] as const) {
      expect(readRemoteFile({ pendingRelay: { ...pending, [field]: undefined } }), field).toEqual({ version: 1 });
    }
    expect(readRemoteFile({ pendingRelay: { ...pending, since: Number.NaN } })).toEqual({ version: 1 });
  });

  it('übernimmt eine Datei mit BOM', () => {
    const dir = makeTempDir();
    const file = path.join(dir, REMOTE_FILE_NAME);
    fs.writeFileSync(file, '﻿{"version":1}');
    expect(new RemoteFileStore(file, () => {}).load()).toEqual({ kind: 'loaded', content: { version: 1 } });
  });
});
