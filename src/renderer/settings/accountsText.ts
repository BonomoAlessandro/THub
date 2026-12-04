// Wortlaut rund um die Claude-Konten (Ticket 53): Anmeldestand, Meldung beim Umbenennen, Rückfragen und die Hinweise des
// Kerns. Reine Funktionen ohne DOM, damit sie sich prüfen lassen.

import {
  accountNameProblem,
  accountWithName,
  type AccountRule,
  type ClaudeAccountSettings,
} from '../../shared/accounts';
import type { AccountLogin, AccountNotice, TabSnapshot } from '../../shared/types';
import { shortPath } from '../palette/shortPath';

/** Was die Liste der Konten zum Anmeldestand zeigt: wer angemeldet ist und den Stand selbst. */
export interface LoginText {
  /** E-Mail-Adresse und Organisation, wie Claude sie meldet („privat@example.com · Beispiel AG“); sonst leer. */
  identity: string;
  /** „angemeldet“, „nicht angemeldet“, „Stand unbekannt“ oder, solange noch nichts bekannt ist, „wird geprüft …“. */
  state: string;
}

/** Der Anmeldestand eines Kontos in Worten; ohne Meldung wie „unbekannt“. */
export function loginText(login: AccountLogin | undefined): LoginText {
  const shown = login ?? { state: 'unknown', checking: false };
  if (shown.state === 'loggedIn') {
    return { identity: [shown.email, shown.orgName].filter(Boolean).join(' · '), state: 'angemeldet' };
  }
  if (shown.state === 'loggedOut') return { identity: '', state: 'nicht angemeldet' };
  return { identity: '', state: shown.checking ? 'wird geprüft …' : 'Stand unbekannt' };
}

/**
 * Was das Feld beim Anlegen oder Umbenennen eines Kontos sagt: ein leerer Name oder einer, den ein anderes Konto trägt
 * (ohne Gross/Klein, auch das heutige), geht nicht. `null`, wenn der Name geht.
 * @param accountId das Konto, das umbenannt wird; `null` für ein neues
 */
export function accountNameMessage(accounts: ClaudeAccountSettings, accountId: string | null, name: string): string | null {
  switch (accountNameProblem(accounts, accountId, name)) {
    case 'empty':
      return 'Der Name darf nicht leer sein.';
    case 'taken':
      return `Ein Konto „${accountWithName(accounts, accountId, name)?.name ?? name.trim()}“ gibt es schon.`;
    default:
      return null;
  }
}

/**
 * Die offenen Tabs, die ein Konto nutzen, in der Reihenfolge der Leiste: mit ihrer laufenden oder fortzusetzenden
 * Claude-Session (Ticket 53), als von Hand gewähltes Konto oder als Ziel eines laufenden Wechsels (Ticket 54).
 */
export function accountUsers(tabs: readonly TabSnapshot[], accountId: string): TabSnapshot[] {
  return tabs.filter(
    (tab) =>
      (tab.kind === 'claude' && tab.accountId === accountId) ||
      tab.chosenAccountId === accountId ||
      tab.switchingTo === accountId,
  );
}

/** Eine Aufzählung „a“, „a und b“, „a, b und c“, jeder Eintrag in „…“. */
function quotedList(items: readonly string[]): string {
  const quoted = items.map((item) => `„${item}“`);
  if (quoted.length <= 1) return quoted.join('');
  return `${quoted.slice(0, -1).join(', ')} und ${quoted.at(-1)}`;
}

/**
 * Warum sich ein Konto gerade nicht entfernen lässt: die Tabs, die es nutzen. Der Rat gilt für einen Claude-Tab wie für
 * ein Terminal, das das Konto von Hand gewählt hat (dort steht kein Balken, bis Claude läuft; Ticket 54).
 */
export function inUseText(accountName: string, tabs: readonly string[]): string {
  const one = tabs.length === 1;
  const which = one ? `Der Tab ${quotedList(tabs)} nutzt` : `Die Tabs ${quotedList(tabs)} nutzen`;
  const them = one ? 'ihn' : 'sie';
  return (
    `${which} das Konto „${accountName}“. Schliesse ${them}, oder starte darin Claude und wechsle über den Kontonamen ` +
    `unten links auf ein anderes Konto; dann lässt es sich entfernen.`
  );
}

/**
 * Die Rückfrage vor dem Entfernen: Titel und Text, mit den Regeln, die mitgehen (lange Ordner in der Mitte gekürzt wie in
 * der Liste der Regeln).
 */
export function removeQuestion(accountName: string, rules: readonly AccountRule[]): { title: string; text: string[] } {
  const folders = rules.map((r) => shortPath(r.folder, 3));
  const text = [
    rules.length === 0
      ? 'Es gibt keine Regeln für dieses Konto.'
      : `Mit dem Konto ${rules.length === 1 ? 'verschwindet die Regel' : 'verschwinden die Regeln'} für ${quotedList(folders)}.`,
    'Sein Ordner mit Anmeldung, Einstellungen und Verlauf bleibt im Datenordner von THub liegen.',
  ];
  return { title: `Konto „${accountName}“ entfernen?`, text };
}

/**
 * Die Rückfrage vor dem Abmelden. Das heutige Konto ist der Ordner, den Claude auch ausserhalb von THub benutzt: Danach
 * ist Claude auch dort abgemeldet.
 */
export function logoutQuestion(accountName: string, isStandard: boolean): { title: string; text: string[] } {
  const text = [
    'Claude meldet das Konto auf diesem Rechner ab. Laufende Sessions mit diesem Konto merken es erst bei der nächsten Anfrage.',
  ];
  if (isStandard) {
    text.push(
      'Es ist dein heutiges Konto, das Claude auch ausserhalb von THub benutzt: Danach ist Claude auch dort abgemeldet, bis du dich wieder anmeldest.',
    );
  }
  return { title: `Konto „${accountName}“ abmelden?`, text };
}

/** Wortlaut eines Hinweises zu den Konten: Titel, Text, und ob er als Fehler markiert ist. */
export interface AccountNoticeText {
  title: string;
  message: string;
  error: boolean;
}

/** Titel, wenn ein Name abgelehnt ist: beim Anlegen bzw. beim Umbenennen. */
const NAME_REJECTED = { create: 'Konto nicht angelegt', rename: 'Konto nicht umbenannt' } as const;

export function accountNoticeText(notice: AccountNotice): AccountNoticeText {
  switch (notice.kind) {
    case 'nameEmpty':
      return { title: NAME_REJECTED[notice.action], message: 'Der Name darf nicht leer sein.', error: true };
    case 'nameTaken':
      return { title: NAME_REJECTED[notice.action], message: `Ein Konto „${notice.name}“ gibt es schon.`, error: true };
    case 'inUse':
      return { title: `Konto „${notice.account}“ nicht entfernt`, message: inUseText(notice.account, notice.tabs), error: true };
    case 'ruleExists':
      return {
        title: 'Regel nicht angelegt',
        message: `Für ${notice.folder} gibt es schon eine Regel. Ändere dort das Konto.`,
        error: true,
      };
    case 'folderFailed':
      return { title: `Konto „${notice.account}“ nicht angelegt`, message: notice.message, error: true };
    case 'logoutFailed':
      return { title: `Konto „${notice.account}“ nicht abgemeldet`, message: notice.message, error: true };
    case 'logoutUnconfirmed':
      return { title: `Konto „${notice.account}“ abgemeldet`, message: notice.message, error: false };
    case 'switchFailed':
      return {
        title: `Nicht zum Konto „${notice.account}“ gewechselt`,
        message: `Claude im Tab „${notice.tab}“ hat sich nicht beendet. Der Tab bleibt beim Konto „${notice.current}“.`,
        error: true,
      };
  }
}
