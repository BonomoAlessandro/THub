import * as crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  checkNumber,
  CODE_ALPHABET,
  codeHash,
  commitment,
  formatCheckNumber,
  formatCode,
  newPairingCode,
  newPairingNonce,
  normalizeCode,
  revealMatches,
  transcript,
  type PairingKeys,
} from '../../src/main/remote/pairingCrypto';

// Koppeln, der kryptografische Teil (Ticket 64): Code, Festlegung, Aufdeckung und Prüfzahl als reine Funktionen. Der
// ganze Ablauf mit zwei Rechnern und einem Vermittler, der dazwischen sitzt, steht in pairing.test.ts.

const keys = (): PairingKeys => ({ ed: crypto.randomBytes(32), x: crypto.randomBytes(32) });

describe('Code', () => {
  it('hat acht Zeichen ohne 0, O, 1 und I und wird als XXXX-XXXX gezeigt', () => {
    expect(CODE_ALPHABET).toHaveLength(32);
    expect(CODE_ALPHABET).not.toMatch(/[0O1I]/);
    for (let i = 0; i < 200; i++) {
      const code = newPairingCode();
      expect(code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
      expect(formatCode(code)).toBe(`${code.slice(0, 4)}-${code.slice(4)}`);
    }
  });

  it('bei der Eingabe zählen Gross- und Kleinschreibung, Leerzeichen und Bindestrich nicht', () => {
    expect(normalizeCode('k7pm-4xwd')).toBe('K7PM4XWD');
    expect(normalizeCode(' K7PM 4XWD ')).toBe('K7PM4XWD');
    expect(normalizeCode('K7-PM-4X-WD')).toBe('K7PM4XWD');
    expect(normalizeCode('K7PM4XW')).toBeNull();
    expect(normalizeCode('K7PM4XWD9')).toBeNull();
    expect(normalizeCode('K7PM4XW0')).toBeNull();
    expect(normalizeCode('K7PM4XWI')).toBeNull();
  });

  it('der Vermittler sieht nur seinen Hash', () => {
    expect(codeHash('K7PM4XWD')).toMatch(/^[0-9a-f]{64}$/);
    expect(codeHash('K7PM4XWD')).not.toContain('K7PM4XWD');
    expect(codeHash('K7PM4XWD')).not.toBe(codeHash('K7PM4XWE'));
  });
});

describe('Festlegung, Aufdeckung und Prüfzahl', () => {
  const room = codeHash('K7PM4XWD');

  it('eine Aufdeckung passt nur zu ihrer Festlegung', () => {
    const host = keys();
    const nonce = newPairingNonce();
    const commit = commitment(room, host, nonce);
    expect(revealMatches(commit, room, host, nonce)).toBe(true);
    expect(revealMatches(commit, room, host, newPairingNonce())).toBe(false);
    expect(revealMatches(commit, room, { ...host, x: crypto.randomBytes(32) }, nonce)).toBe(false);
    expect(revealMatches(commit, codeHash('AAAAAAAA'), host, nonce)).toBe(false);
  });

  it('dieselben Schlüssel ergeben mit frischem Zufall jedes Mal eine andere Prüfzahl', () => {
    const host = keys();
    const guest = keys();
    const numbers = new Set<string>();
    for (let i = 0; i < 20; i++) {
      const hn = newPairingNonce();
      const gn = newPairingNonce();
      const number = checkNumber(transcript(room, commitment(room, host, hn), { keys: host, nonce: hn }, { keys: guest, nonce: gn }));
      expect(number).toMatch(/^\d{6}$/);
      numbers.add(number);
    }
    expect(numbers.size).toBeGreaterThan(15);
  });

  it('beide Seiten rechnen dieselbe Zahl; untergeschobene Schlüssel ergeben verschiedene', () => {
    const host = keys();
    const guest = keys();
    const hn = newPairingNonce();
    const gn = newPairingNonce();
    const commit = commitment(room, host, hn);
    const same = checkNumber(transcript(room, commit, { keys: host, nonce: hn }, { keys: guest, nonce: gn }));
    expect(checkNumber(transcript(room, commit, { keys: host, nonce: hn }, { keys: guest, nonce: gn }))).toBe(same);
    // Ein Vermittler dazwischen: gegenüber dem Gastgeber eigene Gast-Schlüssel, gegenüber dem Gast eigene Gastgeber-Schlüssel.
    const fakeGuest = keys();
    const fakeHost = keys();
    const fhn = newPairingNonce();
    const atHost = checkNumber(transcript(room, commit, { keys: host, nonce: hn }, { keys: fakeGuest, nonce: newPairingNonce() }));
    const atGuest = checkNumber(
      transcript(room, commitment(room, fakeHost, fhn), { keys: fakeHost, nonce: fhn }, { keys: guest, nonce: gn }),
    );
    expect(atHost).not.toBe(atGuest);
  });

  it('wird als „482 913“ gezeigt', () => {
    expect(formatCheckNumber('482913')).toBe('482 913');
    expect(formatCheckNumber('004211')).toBe('004 211');
  });
});
