// Claude-Konten (Ticket 53): die Konten-Regeln als reine Funktionen, ohne Electron und ohne Node, damit Kern und
// Oberfläche dieselben Regeln haben. Hier stehen die Konten in den Einstellungen, die Namen und ihre Prüfung, die Regeln
// nach Ordner und wie der Kern das Konto für einen Start von Claude auflöst.

/** Die feste Kennung des heutigen Kontos: der Ordner, den Claude auch ausserhalb von THub benutzt, ohne eigenen Ordner. */
export const STANDARD_ACCOUNT_ID = 'standard';

/** Der Name des heutigen Kontos, bis der Nutzer es umbenennt. */
export const STANDARD_ACCOUNT_NAME = 'Standard';

/** Kennungen weiterer Konten: `k1`, `k2` …; sie benennen auch den Ordner und kommen nie wieder. */
const EXTRA_ACCOUNT_ID = /^k([1-9][0-9]*)$/;

/** Ein weiteres Claude-Konto mit eigenem Konfigurationsordner im Datenordner von THub. */
export interface ClaudeAccount {
  /** `k1`, `k2` …; nie wiederverwendet. */
  id: string;
  name: string;
  /** Wann es angelegt wurde, in Millisekunden seit 1970. */
  createdAt: number;
}

/** Eine Regel „Ordner → Konto“: Neue Claude-Sessions in diesem Ordner und darunter starten mit diesem Konto. */
export interface AccountRule {
  /** Der Ordner, wie ihn der Ordner-Dialog geliefert hat, ohne abschliessenden Trenner. */
  folder: string;
  accountId: string;
}

/**
 * Die Claude-Konten in den Einstellungen (`Settings.claudeAccounts`). Ändern lassen sie sich nur über die Befehle der
 * Konten, nie über `updateSettings`.
 */
export interface ClaudeAccountSettings {
  /** Name des heutigen Kontos (`standard`), anfangs „Standard“. */
  standardName: string;
  /** Die weiteren Konten, in der Reihenfolge ihrer Erstellung. */
  extra: ClaudeAccount[];
  /** Das Standard-Konto: Mit ihm starten neue Sessions ohne passende Regel und der Aufgaben-Tab. */
  defaultId: string;
  /** Die Regeln nach Ordner; jeden Ordner gibt es höchstens einmal. */
  rules: AccountRule[];
  /** Die höchste je vergebene Nummer eines weiteren Kontos, damit eine Kennung nie wiederkommt. */
  lastNumber: number;
}

/** Ein Konto, wie Liste und Auswahl es zeigen. */
export interface AccountEntry {
  id: string;
  name: string;
}

/** Die Konten eines neuen Zustands: nur das heutige, das auch Standard ist, ohne Regeln. */
export function defaultAccountSettings(): ClaudeAccountSettings {
  return { standardName: STANDARD_ACCOUNT_NAME, extra: [], defaultId: STANDARD_ACCOUNT_ID, rules: [], lastNumber: 0 };
}

/** Alle Konten in der Reihenfolge der Liste: das heutige zuerst, dann die weiteren in der Reihenfolge der Erstellung. */
export function accountEntries(accounts: ClaudeAccountSettings): AccountEntry[] {
  return [
    { id: STANDARD_ACCOUNT_ID, name: accounts.standardName },
    ...accounts.extra.map(({ id, name }) => ({ id, name })),
  ];
}

/** Ob es dieses Konto gibt: das heutige oder ein weiteres. */
export function hasAccount(accounts: ClaudeAccountSettings, accountId: string | undefined): boolean {
  if (accountId === STANDARD_ACCOUNT_ID) return true;
  return accountId !== undefined && accounts.extra.some((a) => a.id === accountId);
}

/** Der Name eines Kontos; ein unbekanntes Konto gilt als das heutige. */
export function accountName(accounts: ClaudeAccountSettings, accountId: string | undefined): string {
  const extra = accounts.extra.find((a) => a.id === accountId);
  return extra ? extra.name : accounts.standardName;
}

/** Ob es mehr als ein Konto gibt; erst dann nennen Tooltip und Leiste das Konto eines Tabs. */
export function hasSeveralAccounts(accounts: ClaudeAccountSettings): boolean {
  return accounts.extra.length > 0;
}

/** Die Nummer einer Kennung `k<Nummer>`; `null` für alles andere. */
export function extraAccountNumber(accountId: string): number | null {
  const match = EXTRA_ACCOUNT_ID.exec(accountId);
  return match ? Number(match[1]) : null;
}

// ---------- Namen ----------

/** Warum ein Name nicht geht: leer oder schon vergeben (ohne Unterschied von Gross- und Kleinschreibung). */
export type AccountNameProblem = 'empty' | 'taken';

/** Ein Kontoname zum Vergleichen: ohne Leerzeichen am Rand, klein geschrieben. */
function accountNameKey(name: string): string {
  return name.trim().normalize('NFC').toLocaleLowerCase('de');
}

/** Ob zwei Kontonamen gleich sind, ohne Unterschied von Gross- und Kleinschreibung. */
export function sameAccountName(a: string, b: string): boolean {
  return accountNameKey(a) === accountNameKey(b);
}

/**
 * Ob ein Name für ein Konto geht: nicht leer (getrimmt) und unter allen Konten eindeutig, auch gegenüber dem heutigen.
 * @param accountId das Konto, das umbenannt wird; `null` für ein neues
 */
export function accountNameProblem(
  accounts: ClaudeAccountSettings,
  accountId: string | null,
  name: string,
): AccountNameProblem | null {
  if (name.trim() === '') return 'empty';
  const taken = accountEntries(accounts).some((a) => a.id !== accountId && sameAccountName(a.name, name));
  return taken ? 'taken' : null;
}

/** Das Konto, das einen Namen schon trägt (ohne Gross/Klein), ausser `accountId` selbst. */
export function accountWithName(
  accounts: ClaudeAccountSettings,
  accountId: string | null,
  name: string,
): AccountEntry | undefined {
  return accountEntries(accounts).find((a) => a.id !== accountId && sameAccountName(a.name, name));
}

// ---------- Regeln nach Ordner ----------

/**
 * Ein Ordner zum Vergleichen: Windows-Trenner, keine doppelten (ausser am Anfang eines Netzwerkpfads), ohne
 * abschliessenden Trenner (ausser bei einer Laufwerkswurzel wie `c:\`), klein geschrieben.
 */
export function folderKey(folder: string): string {
  let key = folder.trim().replace(/\//g, '\\');
  const unc = key.startsWith('\\\\');
  key = key.replace(/\\{2,}/g, '\\');
  if (unc) key = `\\${key}`;
  key = key.replace(/\\+$/, '');
  if (/^[a-z]:$/i.test(key)) key += '\\';
  return key.toLowerCase();
}

/** Ob zwei Ordner derselbe sind, ohne Unterschied von Gross- und Kleinschreibung und abschliessendem Trenner. */
export function sameFolder(a: string, b: string): boolean {
  return folderKey(a) === folderKey(b);
}

/** Ob ein Ordner unter eine Regel fällt: gleich oder darunter. */
export function folderInRule(ruleFolder: string, dir: string): boolean {
  const rule = folderKey(ruleFolder);
  const key = folderKey(dir);
  if (rule === '' || key === '') return false;
  if (key === rule) return true;
  return key.startsWith(rule.endsWith('\\') ? rule : `${rule}\\`);
}

/** Die genaueste Regel für einen Ordner: unter allen, unter die er fällt, die mit dem längsten Pfad. */
export function matchingRule(rules: readonly AccountRule[], dir: string): AccountRule | undefined {
  let best: AccountRule | undefined;
  for (const rule of rules) {
    if (!folderInRule(rule.folder, dir)) continue;
    if (!best || folderKey(rule.folder).length > folderKey(best.folder).length) best = rule;
  }
  return best;
}

// ---------- Konto für einen Start ----------

/** Was der Kern über einen Start von Claude weiss, um das Konto aufzulösen. */
export interface LaunchAccountInput {
  /**
   * Das Konto der Session, wenn der Start eine Session fortsetzt, die THub kennt (`--resume <Kennung>` oder
   * `--session-id`); auch eines, das es nicht mehr gibt.
   */
  sessionAccount?: string;
  /**
   * Das von Hand gewählte Konto des Tabs (Ticket 54, Wechsel in der Leiste); auch eines, das es nicht mehr gibt. Es gilt
   * für jede neue Session im Tab, bis zum nächsten Wechsel.
   */
  chosenAccount?: string;
  /** Der Ordner, in dem Claude startet: der aktuelle Ordner der Shell. */
  cwd: string;
  /** Der Aufgaben-Tab startet ohne Regel: mit dem von Hand gewählten Konto, sonst mit dem Standard-Konto. */
  ignoreRules?: boolean;
}

/**
 * Das Konto für einen Start: eine bekannte Session mit ihrem Konto, sonst das von Hand gewählte Konto des Tabs (Ticket
 * 54), sonst die genaueste Regel für den Ordner, sonst das Standard-Konto. Eine Session eines Kontos, das es nicht mehr
 * gibt, startet wie eine neue; ein von Hand gewähltes Konto, das es nicht mehr gibt, gilt als nicht gewählt.
 */
export function launchAccount(accounts: ClaudeAccountSettings, input: LaunchAccountInput): string {
  if (input.sessionAccount !== undefined && hasAccount(accounts, input.sessionAccount)) return input.sessionAccount;
  if (input.chosenAccount !== undefined && hasAccount(accounts, input.chosenAccount)) return input.chosenAccount;
  if (!input.ignoreRules) {
    const rule = matchingRule(accounts.rules, input.cwd);
    if (rule && hasAccount(accounts, rule.accountId)) return rule.accountId;
  }
  return hasAccount(accounts, accounts.defaultId) ? accounts.defaultId : STANDARD_ACCOUNT_ID;
}

/** Die Regeln, die mit einem Konto verschwinden, in ihrer Reihenfolge. */
export function rulesOf(accounts: ClaudeAccountSettings, accountId: string): AccountRule[] {
  return accounts.rules.filter((r) => r.accountId === accountId);
}
