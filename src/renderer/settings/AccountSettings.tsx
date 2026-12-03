import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  accountEntries,
  accountName,
  rulesOf,
  STANDARD_ACCOUNT_ID,
  type AccountEntry,
  type AccountRule,
  type ClaudeAccountSettings,
} from '../../shared/accounts';
import type { AccountLogin, ToastSnapshot, TabSnapshot, WorkspaceCommand } from '../../shared/types';
import { AlertIcon, CloseIcon } from '../icons';
import { shortPath } from '../palette/shortPath';
import { Dialog, OWN_ESCAPE } from '../popup/Dialog';
import {
  accountNameMessage,
  accountNoticeText,
  accountUsers,
  inUseText,
  loginText,
  logoutQuestion,
  removeQuestion,
} from './accountsText';

/** Ein Hinweis des Kerns zu den Konten, wie er unten rechts steht; der Abschnitt zeigt ihn zusätzlich bei sich. */
type AccountNoticeToast = Extract<ToastSnapshot, { kind: 'accountNotice' }>;

export interface AccountSettingsProps {
  accounts: ClaudeAccountSettings;
  /** Der Anmeldestand je Konto, wie der Kern ihn meldet. */
  logins: Record<string, AccountLogin>;
  /** Die offenen Tabs, um vor dem Entfernen zu sagen, welche das Konto nutzen. */
  tabs: TabSnapshot[];
  /** Der jüngste Hinweis des Kerns zu den Konten, falls einer steht. */
  notice: AccountNoticeToast | null;
  /** Schickt einen Befehl an den Kern. */
  send(command: WorkspaceCommand): void;
  /** Der Ordner-Dialog von Windows für eine Regel; `null` heisst abgebrochen. */
  pickFolder(): Promise<string | null>;
  /** „Anmelden“ hat einen Tab geöffnet; die Einstellungen gehen zu, damit er sichtbar ist. */
  onLoginOpened(): void;
  /** Nur für Tests des Markups: das Formular „Konto hinzufügen“ ist schon offen. */
  initialAdding?: boolean;
}

/** Die offene Rückfrage des Abschnitts. */
type Question =
  | { kind: 'logout'; accountId: string }
  | { kind: 'remove'; accountId: string }
  | { kind: 'inUse'; accountId: string; tabs: string[] };

/**
 * Abschnitt „Claude-Konten“ im Einstellungsdialog (Ticket 53): die Konten (das heutige zuerst) mit Wahl des
 * Standard-Kontos, Name zum direkten Umbenennen, Anmeldestand, „Anmelden“ bzw. „Abmelden“ und „Entfernen“ (nicht beim
 * heutigen); darunter „Konto hinzufügen“ und die Regeln „Ordner → Konto“. Was gilt, entscheidet der Kern; der Abschnitt
 * zeigt, was er meldet.
 */
export function AccountSettings({
  accounts,
  logins,
  tabs,
  notice,
  send,
  pickFolder,
  onLoginOpened,
  initialAdding = false,
}: AccountSettingsProps) {
  const [adding, setAdding] = useState(initialAdding);
  const [question, setQuestion] = useState<Question | null>(null);
  const entries = accountEntries(accounts);
  /** Der Knopf, der die Rückfrage geöffnet hat; danach bekommt er den Fokus zurück. */
  const questionFrom = useRef<HTMLElement | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const ask = (next: Question) => {
    questionFrom.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setQuestion(next);
  };
  // Nach der Rückfrage geht der Fokus zurück zum auslösenden Knopf; ist er weg (Konto entfernt), zu „+ Konto hinzufügen“.
  useEffect(() => {
    if (question) return;
    const from = questionFrom.current;
    questionFrom.current = null;
    if (from?.isConnected && from !== document.body) from.focus();
    else if (from) addButton.current?.focus();
  }, [question]);

  const login = (accountId: string) => {
    send({ type: 'accountLogin', accountId });
    onLoginOpened();
  };
  const remove = (accountId: string) => {
    const users = accountUsers(tabs, accountId).map((t) => t.name);
    ask(users.length > 0 ? { kind: 'inUse', accountId, tabs: users } : { kind: 'remove', accountId });
  };
  const addRule = () => {
    void pickFolder().then((folder) => {
      if (!folder) return;
      // Meist soll eine Regel vom Standard-Konto abweichen: zuerst das erste andere Konto, ändern geht in der Auswahl.
      const other = entries.find((e) => e.id !== accounts.defaultId) ?? entries[0];
      send({ type: 'accountRuleAdd', folder, accountId: other.id });
    });
  };

  return (
    <section className="set-section accounts" aria-label="Claude-Konten">
      <h4>Claude-Konten</h4>
      <p className="set-desc acct-intro">
        Jedes weitere Konto hat einen eigenen Ordner mit Anmeldung, Einstellungen und Verlauf. Neue Claude-Sessions starten
        mit dem Konto der passenden Regel, sonst mit dem Standard-Konto (◉).
      </p>
      <div className="acct-list" role="radiogroup" aria-label="Standard-Konto">
        {entries.map((entry) => (
          <AccountRow
            key={entry.id}
            entry={entry}
            accounts={accounts}
            login={logins[entry.id]}
            isDefault={accounts.defaultId === entry.id}
            send={send}
            onLogin={() => login(entry.id)}
            onLogout={() => ask({ kind: 'logout', accountId: entry.id })}
            onRemove={() => remove(entry.id)}
          />
        ))}
      </div>
      {adding ? (
        <AccountAddForm accounts={accounts} send={send} onDone={() => setAdding(false)} />
      ) : (
        <button type="button" ref={addButton} className="btn sm acct-add" onClick={() => setAdding(true)}>
          + Konto hinzufügen
        </button>
      )}

      <div className="acct-sub">Regeln (Ordner → Konto)</div>
      <p className="set-desc">Gilt für neue Sessions in diesem Ordner und darunter; die genaueste Regel gewinnt.</p>
      <div className="acct-rules">
        {accounts.rules.map((rule) => (
          <RuleRow key={rule.folder} rule={rule} entries={entries} send={send} />
        ))}
      </div>
      <button type="button" className="btn sm acct-add" onClick={addRule}>
        + Regel hinzufügen
      </button>

      {notice && <AccountNoticeLine toast={notice} send={send} />}
      {question && (
        <AccountQuestion
          question={question}
          accounts={accounts}
          send={(command) => {
            // Mit dem Konto verschwindet sein „Entfernen“: Der Fokus geht dann zu „+ Konto hinzufügen“.
            if (command.type === 'accountRemove') questionFrom.current = addButton.current;
            send(command);
          }}
          onClose={() => setQuestion(null)}
        />
      )}
    </section>
  );
}

interface AccountRowProps {
  entry: AccountEntry;
  accounts: ClaudeAccountSettings;
  login: AccountLogin | undefined;
  isDefault: boolean;
  send(command: WorkspaceCommand): void;
  onLogin(): void;
  onLogout(): void;
  onRemove(): void;
}

/** Ein Konto: Standard-Wahl, Name, darunter der Anmeldestand, rechts „Anmelden“/„Abmelden“ und „Entfernen“. */
function AccountRow({ entry, accounts, login, isDefault, send, onLogin, onLogout, onRemove }: AccountRowProps) {
  const { identity, state } = loginText(login);
  const loggedIn = login?.state === 'loggedIn';
  return (
    <div className={isDefault ? 'acct-row default' : 'acct-row'} data-account-id={entry.id}>
      <input
        type="radio"
        className="acct-default"
        name="claude-default-account"
        checked={isDefault}
        aria-label={`${entry.name} als Standard-Konto`}
        title="Standard-Konto"
        onChange={() => send({ type: 'accountSetDefault', accountId: entry.id })}
      />
      <AccountNameField entry={entry} accounts={accounts} send={send} />
      <div className="acct-actions">
        <button type="button" className="btn sm" onClick={loggedIn ? onLogout : onLogin}>
          {loggedIn ? 'Abmelden' : 'Anmelden'}
        </button>
        {entry.id !== STANDARD_ACCOUNT_ID && (
          <button type="button" className="btn sm" onClick={onRemove}>
            Entfernen
          </button>
        )}
      </div>
      <div className="acct-login" data-login={login?.state ?? 'unknown'}>
        {identity && <span className="acct-identity">{identity}</span>}
        <span className="acct-state">{state}</span>
      </div>
    </div>
  );
}

/**
 * Der Name eines Kontos zum direkten Umbenennen: Enter oder Verlassen übernimmt, Escape verwirft. Ein ungültiger Name
 * zeigt eine Meldung unter dem Feld wie beim Umbenennen einer Liste; nach Enter bleibt ein vergebener Name stehen, damit
 * man ihn korrigieren kann, beim Verlassen und mit einem leeren Namen bleibt der alte.
 */
function AccountNameField({
  entry,
  accounts,
  send,
}: {
  entry: AccountEntry;
  accounts: ClaudeAccountSettings;
  send(command: WorkspaceCommand): void;
}) {
  const [draft, setDraft] = useState(entry.name);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (document.activeElement !== ref.current) setDraft(entry.name);
  }, [entry.name]);
  const message = draft === entry.name ? null : accountNameMessage(accounts, entry.id, draft);
  const errorId = `acct-name-error-${entry.id}`;

  const finish = (how: 'enter' | 'blur' | 'escape') => {
    const name = draft.trim();
    const ok = accountNameMessage(accounts, entry.id, name) === null;
    if (how === 'enter' && !ok && name !== '') return;
    if (how !== 'escape' && ok && name !== entry.name) send({ type: 'accountRename', accountId: entry.id, name });
    else setDraft(entry.name);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      finish('enter');
    } else if (e.key === 'Escape') {
      e.preventDefault();
      finish('escape');
    }
  };

  return (
    <div className="acct-name">
      <input
        ref={ref}
        type="text"
        className="acct-name-input"
        aria-label={`Name des Kontos ${entry.name}`}
        aria-invalid={message !== null}
        aria-describedby={message ? errorId : undefined}
        spellCheck={false}
        value={draft}
        {...{ [OWN_ESCAPE]: '' }}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => finish('blur')}
        onKeyDown={onKeyDown}
      />
      {message && (
        <div className="acct-name-error" id={errorId}>
          {message}
        </div>
      )}
    </div>
  );
}

/**
 * „Konto hinzufügen“: Name und das Häkchen „Einstellungen und persönliche CLAUDE.md vom Standard-Konto übernehmen“,
 * anfangs aus. Ein leerer oder vergebener Name lässt sich nicht anlegen; ein vergebener zeigt die Meldung unter dem Feld.
 */
export function AccountAddForm({
  accounts,
  send,
  onDone,
  initialName = '',
}: {
  accounts: ClaudeAccountSettings;
  send(command: WorkspaceCommand): void;
  onDone(): void;
  /** Nur für Tests des Markups: der schon eingegebene Name. */
  initialName?: string;
}) {
  const [name, setName] = useState(initialName);
  const [copy, setCopy] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => ref.current?.focus(), []);
  const message = name.trim() === '' ? null : accountNameMessage(accounts, null, name);
  const valid = name.trim() !== '' && message === null;
  const create = () => {
    if (!valid) return;
    send({ type: 'accountCreate', name: name.trim(), copySettings: copy });
    onDone();
  };
  return (
    <div className="acct-add-form">
      <div className="acct-name">
        <input
          ref={ref}
          type="text"
          className="acct-name-input"
          aria-label="Name des neuen Kontos"
          placeholder="Name, etwa „Privat“"
          aria-invalid={message !== null}
          aria-describedby={message ? 'acct-name-error-new' : undefined}
          spellCheck={false}
          value={name}
          {...{ [OWN_ESCAPE]: '' }}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              create();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              onDone();
            }
          }}
        />
        {message && (
          <div className="acct-name-error" id="acct-name-error-new">
            {message}
          </div>
        )}
      </div>
      <label className="acct-copy">
        <input type="checkbox" checked={copy} onChange={(e) => setCopy(e.target.checked)} />
        Einstellungen und persönliche CLAUDE.md vom Standard-Konto übernehmen
      </label>
      <div className="acct-form-actions">
        <button type="button" className="btn sm" onClick={onDone}>
          Abbrechen
        </button>
        <button type="button" className="btn sm primary" disabled={!valid} onClick={create}>
          Konto anlegen
        </button>
      </div>
    </div>
  );
}

/** Eine Regel: Ordner (ein langer in der Mitte gekürzt, ganz im Tooltip), Pfeil, Auswahl des Kontos, „Entfernen“. */
function RuleRow({
  rule,
  entries,
  send,
}: {
  rule: AccountRule;
  entries: AccountEntry[];
  send(command: WorkspaceCommand): void;
}) {
  return (
    <div className="acct-rule" data-folder={rule.folder}>
      <span className="path-box" title={rule.folder}>
        {shortPath(rule.folder, 2)}
      </span>
      <span className="acct-arrow" aria-hidden="true">
        →
      </span>
      <select
        className="select"
        aria-label={`Konto für ${rule.folder}`}
        value={rule.accountId}
        onChange={(e) => send({ type: 'accountRuleChange', folder: rule.folder, accountId: e.target.value })}
      >
        {entries.map((entry) => (
          <option key={entry.id} value={entry.id}>
            {entry.name}
          </option>
        ))}
      </select>
      <button type="button" className="btn sm" onClick={() => send({ type: 'accountRuleRemove', folder: rule.folder })}>
        Entfernen
      </button>
    </div>
  );
}

/** Der jüngste Hinweis des Kerns zu den Konten im Abschnitt selbst; `×` schliesst ihn hier und unten rechts. */
function AccountNoticeLine({ toast, send }: { toast: AccountNoticeToast; send(command: WorkspaceCommand): void }) {
  const { title, message, error } = accountNoticeText(toast.notice);
  return (
    <div className={error ? 'acct-notice error' : 'acct-notice'} role={error ? 'alert' : 'status'}>
      <AlertIcon />
      <div>
        <div className="acct-notice-title">{title}</div>
        <div>{message}</div>
      </div>
      <button
        type="button"
        className="icon-btn"
        aria-label="Hinweis schliessen"
        onClick={() => send({ type: 'dismissToast', toastId: toast.id })}
      >
        <CloseIcon />
      </button>
    </div>
  );
}

/** Rückfrage vor dem Abmelden oder Entfernen, oder warum sich ein Konto gerade nicht entfernen lässt. */
function AccountQuestion({
  question,
  accounts,
  send,
  onClose,
}: {
  question: Question;
  accounts: ClaudeAccountSettings;
  send(command: WorkspaceCommand): void;
  onClose(): void;
}) {
  const name = accountName(accounts, question.accountId);
  if (question.kind === 'inUse') {
    return (
      <Dialog
        title={`Konto „${name}“ wird benutzt`}
        onClose={onClose}
        actions={
          <button type="button" className="btn primary" data-autofocus onClick={onClose}>
            OK
          </button>
        }
      >
        <p>{inUseText(name, question.tabs)}</p>
      </Dialog>
    );
  }
  const { title, text } =
    question.kind === 'logout'
      ? logoutQuestion(name, question.accountId === STANDARD_ACCOUNT_ID)
      : removeQuestion(name, rulesOf(accounts, question.accountId));
  const confirm = () => {
    send(
      question.kind === 'logout'
        ? { type: 'accountLogout', accountId: question.accountId }
        : { type: 'accountRemove', accountId: question.accountId },
    );
    onClose();
  };
  return (
    <Dialog
      title={title}
      onClose={onClose}
      actions={
        <>
          <button type="button" className="btn" data-autofocus onClick={onClose}>
            Abbrechen
          </button>
          <button type="button" className="btn danger" onClick={confirm}>
            {question.kind === 'logout' ? 'Abmelden' : 'Entfernen'}
          </button>
        </>
      }
    >
      {text.map((line, i) => (
        <p key={i} className="acct-question">
          {line}
        </p>
      ))}
    </Dialog>
  );
}
