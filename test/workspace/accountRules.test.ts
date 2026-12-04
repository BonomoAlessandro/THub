import { describe, expect, it } from 'vitest';
import {
  accountEntries,
  accountName,
  accountNameProblem,
  defaultAccountSettings,
  folderInRule,
  folderKey,
  hasSeveralAccounts,
  launchAccount,
  matchingRule,
  rulesOf,
  sameFolder,
  STANDARD_ACCOUNT_ID,
  type AccountRule,
  type ClaudeAccountSettings,
} from '../../src/shared/accounts';

// Konten-Regeln (Ticket 53) als reine Funktionen: Treffer einer Regel nach Ordner, die genaueste Regel, Gross- und
// Kleinschreibung, abschliessender Trenner, keine Regel; das Konto für einen Start mit und ohne bekannte Session; Namen.

/** Das heutige Konto „Firma“ und die weiteren „Privat“ (k1) und „Kunde“ (k3; k2 wurde entfernt). */
function accounts(change: Partial<ClaudeAccountSettings> = {}): ClaudeAccountSettings {
  return {
    standardName: 'Firma',
    extra: [
      { id: 'k1', name: 'Privat', createdAt: 1 },
      { id: 'k3', name: 'Kunde', createdAt: 3 },
    ],
    defaultId: STANDARD_ACCOUNT_ID,
    rules: [],
    lastNumber: 3,
    ...change,
  };
}

const RULES: AccountRule[] = [
  { folder: 'C:\\workspace\\custom', accountId: 'k1' },
  { folder: 'C:\\workspace\\custom\\kunde', accountId: 'k3' },
  { folder: 'D:\\', accountId: 'k1' },
];

describe('Konten-Regeln: Treffer nach Ordner', () => {
  it('trifft den Ordner selbst und alle Unterordner, nicht aber einen Nachbarn mit gleichem Anfang', () => {
    expect(folderInRule('C:\\workspace\\custom', 'C:\\workspace\\custom')).toBe(true);
    expect(folderInRule('C:\\workspace\\custom', 'C:\\workspace\\custom\\app\\src')).toBe(true);
    expect(folderInRule('C:\\workspace\\custom', 'C:\\workspace\\customer')).toBe(false);
    expect(folderInRule('C:\\workspace\\custom', 'C:\\workspace')).toBe(false);
    expect(folderInRule('C:\\workspace\\custom', 'D:\\workspace\\custom')).toBe(false);
  });

  it('ohne Unterschied von Gross- und Kleinschreibung, mit / oder \\ und ohne abschliessenden Trenner', () => {
    expect(folderInRule('C:\\Workspace\\Custom\\', 'c:\\workspace\\custom\\app')).toBe(true);
    expect(folderInRule('c:/workspace/custom', 'C:\\WORKSPACE\\CUSTOM\\')).toBe(true);
    expect(folderInRule('C:\\workspace\\custom\\\\', 'C:\\workspace\\\\custom\\app')).toBe(true);
    expect(sameFolder('C:\\Workspace\\Custom\\', 'c:/workspace/custom')).toBe(true);
    expect(folderKey('C:\\Workspace\\')).toBe('c:\\workspace');
  });

  it('eine Laufwerkswurzel trifft alles auf dem Laufwerk', () => {
    expect(folderInRule('D:\\', 'D:\\')).toBe(true);
    expect(folderInRule('D:', 'D:\\projekte\\x')).toBe(true);
    expect(folderInRule('D:\\', 'C:\\x')).toBe(false);
    expect(folderKey('d:')).toBe('d:\\');
  });

  it('ein Netzwerkpfad bleibt einer', () => {
    expect(folderInRule('\\\\server\\freigabe', '\\\\SERVER\\Freigabe\\projekt')).toBe(true);
    expect(folderInRule('\\\\server\\freigabe', 'C:\\server\\freigabe')).toBe(false);
  });

  it('die genaueste Regel gewinnt (längster passender Pfad), unabhängig von der Reihenfolge', () => {
    expect(matchingRule(RULES, 'C:\\workspace\\custom\\kunde\\api')?.accountId).toBe('k3');
    expect(matchingRule([...RULES].reverse(), 'C:\\workspace\\custom\\kunde\\api')?.accountId).toBe('k3');
    expect(matchingRule(RULES, 'C:\\workspace\\custom\\thub')?.accountId).toBe('k1');
    expect(matchingRule(RULES, 'D:\\irgendwo')?.accountId).toBe('k1');
  });

  it('ohne passende Regel keine; ein leerer Ordner trifft nie', () => {
    expect(matchingRule(RULES, 'C:\\Users\\tester')).toBeUndefined();
    expect(matchingRule([], 'C:\\workspace\\custom')).toBeUndefined();
    expect(matchingRule(RULES, '')).toBeUndefined();
  });

  it('die Regeln eines Kontos', () => {
    expect(rulesOf(accounts({ rules: RULES }), 'k1').map((r) => r.folder)).toEqual(['C:\\workspace\\custom', 'D:\\']);
    expect(rulesOf(accounts({ rules: RULES }), STANDARD_ACCOUNT_ID)).toEqual([]);
  });
});

describe('Konten-Regeln: Konto für einen Start', () => {
  it('ohne Regel das Standard-Konto, auch ein weiteres', () => {
    expect(launchAccount(accounts(), { cwd: 'C:\\proj' })).toBe(STANDARD_ACCOUNT_ID);
    expect(launchAccount(accounts({ defaultId: 'k3' }), { cwd: 'C:\\proj' })).toBe('k3');
  });

  it('eine passende Regel vor dem Standard-Konto, die genaueste zuerst', () => {
    const a = accounts({ rules: RULES, defaultId: 'k3' });
    expect(launchAccount(a, { cwd: 'C:\\Workspace\\Custom\\thub' })).toBe('k1');
    expect(launchAccount(a, { cwd: 'C:\\workspace\\custom\\kunde' })).toBe('k3');
  });

  it('eine bekannte Session behält ihr Konto, auch gegen eine Regel und ein anderes Standard-Konto', () => {
    const a = accounts({ rules: RULES, defaultId: 'k3' });
    expect(launchAccount(a, { sessionAccount: STANDARD_ACCOUNT_ID, cwd: 'C:\\workspace\\custom' })).toBe(STANDARD_ACCOUNT_ID);
    expect(launchAccount(a, { sessionAccount: 'k1', cwd: 'C:\\Users\\tester' })).toBe('k1');
  });

  it('die Session eines entfernten Kontos startet nach den Regeln', () => {
    const a = accounts({ rules: RULES });
    expect(launchAccount(a, { sessionAccount: 'k2', cwd: 'C:\\workspace\\custom' })).toBe('k1');
    expect(launchAccount(a, { sessionAccount: 'k2', cwd: 'C:\\proj' })).toBe(STANDARD_ACCOUNT_ID);
  });

  it('der Aufgaben-Tab (ohne Regeln) startet mit dem Standard-Konto, auch in einem Ordner unter einer Regel', () => {
    const a = accounts({ rules: [{ folder: 'C:\\Users\\tester', accountId: 'k1' }], defaultId: 'k3' });
    expect(launchAccount(a, { cwd: 'C:\\Users\\tester\\AppData\\Roaming\\THub\\aufgaben', ignoreRules: true })).toBe('k3');
  });

  it('ein Standard-Konto oder eine Regel mit unbekanntem Konto gilt nicht', () => {
    const a = accounts({ rules: [{ folder: 'C:\\proj', accountId: 'k9' }], defaultId: 'k9' });
    expect(launchAccount(a, { cwd: 'C:\\proj' })).toBe(STANDARD_ACCOUNT_ID);
  });

  it('das von Hand gewählte Konto des Tabs (Ticket 54) nach der bekannten Session, vor Regel und Standard-Konto', () => {
    const a = accounts({ rules: RULES, defaultId: 'k3' });
    expect(launchAccount(a, { chosenAccount: STANDARD_ACCOUNT_ID, cwd: 'C:\\workspace\\custom\\thub' })).toBe(STANDARD_ACCOUNT_ID);
    expect(launchAccount(a, { chosenAccount: 'k1', cwd: 'C:\\proj' })).toBe('k1');
    expect(launchAccount(a, { sessionAccount: 'k3', chosenAccount: 'k1', cwd: 'C:\\proj' })).toBe('k3');
    // Auch im Aufgaben-Tab, der sonst ohne Regel mit dem Standard-Konto startet.
    expect(launchAccount(a, { chosenAccount: 'k1', cwd: 'C:\\proj', ignoreRules: true })).toBe('k1');
  });

  it('ein von Hand gewähltes Konto, das es nicht mehr gibt, gilt als nicht gewählt', () => {
    const a = accounts({ rules: RULES });
    expect(launchAccount(a, { chosenAccount: 'k2', cwd: 'C:\\workspace\\custom' })).toBe('k1');
    expect(launchAccount(a, { chosenAccount: 'k2', cwd: 'C:\\proj' })).toBe(STANDARD_ACCOUNT_ID);
  });
});

describe('Konten-Regeln: Namen', () => {
  it('ein neuer Name: nicht leer, getrimmt, eindeutig ohne Gross/Klein, auch gegenüber dem heutigen Konto', () => {
    const a = accounts();
    expect(accountNameProblem(a, null, 'Hobby')).toBeNull();
    expect(accountNameProblem(a, null, '')).toBe('empty');
    expect(accountNameProblem(a, null, '   ')).toBe('empty');
    expect(accountNameProblem(a, null, 'privat')).toBe('taken');
    expect(accountNameProblem(a, null, '  PRIVAT ')).toBe('taken');
    expect(accountNameProblem(a, null, 'firma')).toBe('taken');
  });

  it('beim Umbenennen zählt der eigene Name nicht, auch beim heutigen Konto', () => {
    const a = accounts();
    expect(accountNameProblem(a, 'k1', 'PRIVAT')).toBeNull();
    expect(accountNameProblem(a, STANDARD_ACCOUNT_ID, 'FIRMA')).toBeNull();
    expect(accountNameProblem(a, STANDARD_ACCOUNT_ID, 'Kunde')).toBe('taken');
  });

  it('die Liste: das heutige Konto zuerst, dann die weiteren in der Reihenfolge der Erstellung', () => {
    expect(accountEntries(accounts())).toEqual([
      { id: STANDARD_ACCOUNT_ID, name: 'Firma' },
      { id: 'k1', name: 'Privat' },
      { id: 'k3', name: 'Kunde' },
    ]);
    expect(accountName(accounts(), 'k3')).toBe('Kunde');
    // Ein unbekanntes Konto gilt als das heutige.
    expect(accountName(accounts(), 'k2')).toBe('Firma');
  });

  it('ein neuer Zustand hat nur das heutige Konto „Standard“; erst mit einem weiteren gibt es mehrere', () => {
    expect(accountEntries(defaultAccountSettings())).toEqual([{ id: STANDARD_ACCOUNT_ID, name: 'Standard' }]);
    expect(hasSeveralAccounts(defaultAccountSettings())).toBe(false);
    expect(hasSeveralAccounts(accounts())).toBe(true);
  });
});
