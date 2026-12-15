import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import {
  RELAY_SETUP_IDLE,
  type CloudflareAccountChoice,
  type RelaySetupCommand,
  type RelaySetupFailure,
  type RelaySetupStep,
  type RelaySetupView,
  type RelayWaitView,
} from '../../shared/relaySetup';
import type { RemoteView } from '../../shared/remote';
import { ownApi } from '../ownComputer';
import { Dialog } from '../popup/Dialog';
import { useRelaySetup } from '../remote/useRelaySetup';
import {
  ACCOUNT_ID_INVALID,
  accountIdText,
  CHOOSE_ACCOUNT_TEXT,
  doneText,
  failureText,
  foreignRelayText,
  keyFormIntro,
  ownUnreadableText,
  renewQuestion,
  replaceQuestion,
  stepText,
  SUBDOMAIN_INVALID,
  SUBDOMAIN_TEXT,
  subdomainByHandText,
  WAIT_PAUSED_TEXT,
  waitReasonText,
  waitText,
} from './relaySetupText';

/** Das Einrichten im Bereich „Fernsteuerung“, verbunden mit dem Hauptprozess. */
export function RelaySetupArea({ remote }: { remote: RemoteView }) {
  const view = useRelaySetup();
  return (
    <RelaySetup
      view={view ?? RELAY_SETUP_IDLE}
      configured={remote.address !== null}
      tooOld={remote.status.kind === 'relayTooOld'}
      send={(command) => ownApi.sendRelaySetup(command)}
    />
  );
}

export interface RelaySetupProps {
  view: RelaySetupView;
  /** Ein Vermittler ist eingerichtet: statt des Formulars „Erneut hochladen …“ bzw. „Vermittler aktualisieren …“. */
  configured: boolean;
  /** Der eingerichtete Vermittler ist älter, als diese THub braucht. */
  tooOld: boolean;
  send(command: RelaySetupCommand): void;
  /** Nur für Tests des Markups: das Formular zum Aktualisieren ist schon offen. */
  initialOpen?: boolean;
  /** Nur für Tests des Markups: die Rückfrage vor dem Ersetzen ist schon offen. */
  initialQuestion?: boolean;
}

/**
 * Vermittler bei Cloudflare einrichten (Ticket 63): ohne Vermittler die zwei Schritte „Schlüssel bei Cloudflare
 * erstellen“ und „Schlüssel einfügen“; mit Vermittler „Erneut hochladen …“ bzw. „Vermittler aktualisieren …“, wenn diese
 * THub einen neueren braucht. Während des Einrichtens die gelungenen Schritte, der laufende und, wo nötig, eine Wahl:
 * Konto, Kontokennung, `workers.dev`-Adresse, fremder Vermittler bzw. eigener mit unlesbarem Zugangsschlüssel mit
 * Rückfrage. Abbrechen geht in jedem Schritt bis zum Speichern. Ticket 72: Beim Warten auf die erste Antwort erklärt der
 * Bereich, dass es dauern kann und keinen Schlüssel mehr braucht, mit dem zuletzt festgestellten Grund; danach (nach
 * „Abbrechen“, einem gescheiterten Warten oder einem Neustart) „Weiter warten“ statt eines neuen Schlüssels.
 */
export function RelaySetup({ view, configured, tooOld, send, initialOpen = false, initialQuestion = false }: RelaySetupProps) {
  const { phase, waiting } = view;
  const [open, setOpen] = useState(initialOpen);
  /** Ticket 72: ein hochgeladener Vermittler, auf den THub gerade nicht wartet: „Weiter warten“. */
  const paused = waiting && !waiting.active ? waiting : null;
  const panel = useRef<HTMLDivElement>(null);
  const shownPhase = useRef(phase.kind);

  // Wechselt der Abschnitt, ist das Bedienelement mit dem Fokus verschwunden: Er geht auf das erste des neuen.
  useEffect(() => {
    if (shownPhase.current === phase.kind) return;
    shownPhase.current = phase.kind;
    if (phase.kind !== 'idle') setOpen(false);
    panel.current?.querySelector<HTMLElement>('[data-setup-focus]')?.focus();
  }, [phase.kind]);

  const cancel = () => send({ type: 'cancel' });
  const formKind = !configured ? 'setup' : tooOld ? 'tooOld' : 'again';

  if (phase.kind === 'idle' && configured && !open && !paused) {
    return (
      <button type="button" className={tooOld ? 'btn sm primary relay-again' : 'btn sm relay-again'} onClick={() => setOpen(true)}>
        {tooOld ? 'Vermittler aktualisieren …' : 'Erneut hochladen …'}
      </button>
    );
  }

  return (
    <div className="relay-setup" data-phase={phase.kind} ref={panel}>
      <Progress view={view} />
      {phase.kind === 'idle' && paused && !open && <WaitPaused waiting={paused} send={send} onUpload={() => setOpen(true)} />}
      {phase.kind === 'idle' && (!paused || open) && (
        <KeyForm
          kind={formKind}
          send={send}
          focus={open}
          onClose={configured || paused ? () => setOpen(false) : undefined}
          closeLabel="Abbrechen"
        />
      )}
      {phase.kind === 'running' && phase.step === 'wait' && waiting && <WaitInfo waiting={waiting} />}
      {phase.kind === 'running' && phase.step !== 'save' && (
        <div className="relay-actions">
          <button type="button" className="btn sm" data-setup-focus onClick={cancel}>
            Abbrechen
          </button>
        </div>
      )}
      {phase.kind === 'chooseAccount' && <AccountChoice accounts={phase.accounts} send={send} onCancel={cancel} />}
      {phase.kind === 'enterAccountId' && (
        <AccountIdForm reason={phase.reason} invalid={phase.invalid} send={send} onCancel={cancel} />
      )}
      {phase.kind === 'nameSubdomain' && (
        <SubdomainForm key={phase.proposal} proposal={phase.proposal} invalid={phase.invalid} send={send} onCancel={cancel} />
      )}
      {phase.kind === 'subdomainByHand' && (
        <div className="relay-form">
          <p className="set-desc">{subdomainByHandText(phase.stillMissing)}</p>
          {phase.message && <p className="set-desc relay-message">Cloudflare meldet: {phase.message}</p>}
          <div className="relay-actions">
            <button type="button" className="btn sm" data-setup-focus onClick={() => send({ type: 'openSubdomainPage' })}>
              Bei Cloudflare öffnen
            </button>
            <button type="button" className="btn sm primary" onClick={() => send({ type: 'continue' })}>
              Weiter
            </button>
            <button type="button" className="btn sm" onClick={cancel}>
              Abbrechen
            </button>
          </div>
        </div>
      )}
      {phase.kind === 'foreignRelay' && (
        <ReplaceRelay
          lines={foreignRelayText(phase.name)}
          action="Ersetzen"
          question={replaceQuestion(phase.name)}
          send={send}
          onCancel={cancel}
          initialQuestion={initialQuestion}
        />
      )}
      {phase.kind === 'ownUnreadable' && (
        <ReplaceRelay
          lines={ownUnreadableText(phase.name)}
          action="Neu einrichten"
          question={renewQuestion(phase.name)}
          send={send}
          onCancel={cancel}
          initialQuestion={initialQuestion}
        />
      )}
      {phase.kind === 'failed' && (
        <>
          <FailureBox failure={phase.failure} />
          {paused && (
            <div className="relay-actions">
              <button type="button" className="btn sm primary" data-setup-focus onClick={() => send({ type: 'keepWaiting' })}>
                Weiter warten
              </button>
            </div>
          )}
          <KeyForm kind={formKind} send={send} onClose={() => send({ type: 'dismiss' })} closeLabel="Schliessen" />
        </>
      )}
      {phase.kind === 'done' && (
        <div className="relay-done" role="status">
          <div className="relay-done-title">{doneText(view.mode).title}</div>
          <p className="set-desc">{doneText(view.mode).text}</p>
          <div className="relay-actions">
            <button type="button" className="btn sm" onClick={() => send({ type: 'openTokenList' })}>
              Schlüssel bei Cloudflare löschen
            </button>
            <button type="button" className="btn sm primary" data-setup-focus onClick={() => send({ type: 'dismiss' })}>
              Fertig
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Die gelungenen Schritte dieses Versuchs, dazu der laufende bzw. der gescheiterte. */
function Progress({ view }: { view: RelaySetupView }) {
  const items: { step: RelaySetupStep; state: 'done' | 'running' | 'failed' }[] = view.done.map((step) => ({ step, state: 'done' }));
  if (view.phase.kind === 'running') items.push({ step: view.phase.step, state: 'running' });
  if (view.phase.kind === 'failed') items.push({ step: view.phase.step, state: 'failed' });
  if (items.length === 0) return null;
  return (
    <ol className="relay-progress" aria-live="polite">
      {items.map(({ step, state }) => (
        <li key={`${state}-${step}`} className="relay-step" data-step={step} data-state={state}>
          {stepText(step, state)}
        </li>
      ))}
    </ol>
  );
}

/** Ticket 72: THub wartet auf die erste Antwort: dass es dauern kann, ohne Schlüssel weitergeht, und der letzte Grund. */
function WaitInfo({ waiting }: { waiting: RelayWaitView }) {
  return (
    <div className="relay-wait">
      <p className="set-desc">{waitText(waiting.stored)}</p>
      {waiting.reason && (
        <p className="set-desc relay-wait-reason" role="status">
          Stand: {waitReasonText(waiting.reason)}
        </p>
      )}
    </div>
  );
}

/**
 * Ticket 72: Der Vermittler ist hochgeladen, THub wartet gerade nicht (nach „Abbrechen“): „Weiter warten“ ohne Schlüssel,
 * oder mit einem Schlüssel erneut hochladen.
 */
function WaitPaused({ waiting, send, onUpload }: { waiting: RelayWaitView; send(command: RelaySetupCommand): void; onUpload(): void }) {
  return (
    <div className="relay-form relay-wait">
      <p className="set-desc">{WAIT_PAUSED_TEXT}</p>
      {waiting.reason && <p className="set-desc relay-wait-reason">Zuletzt: {waitReasonText(waiting.reason)}</p>}
      <div className="relay-actions">
        <button type="button" className="btn sm primary" data-setup-focus onClick={() => send({ type: 'keepWaiting' })}>
          Weiter warten
        </button>
        <button type="button" className="btn sm" onClick={onUpload}>
          Erneut hochladen …
        </button>
      </div>
    </div>
  );
}

/** Die zwei Schritte: Schlüssel bei Cloudflare erstellen, Schlüssel einfügen. Das Feld leert sich nach dem Abschicken. */
function KeyForm({
  kind,
  send,
  focus = false,
  onClose,
  closeLabel,
}: {
  kind: 'setup' | 'again' | 'tooOld';
  send(command: RelaySetupCommand): void;
  /** Den Fokus beim Erscheinen ins Feld legen (nach „Erneut hochladen …“). */
  focus?: boolean;
  onClose?(): void;
  closeLabel: string;
}) {
  const [key, setKey] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  useLayoutEffect(() => {
    if (focus) input.current?.focus();
  }, []);
  const submit = () => {
    const value = key.trim();
    if (value === '') return;
    setKey('');
    send({ type: 'start', key: value });
  };
  return (
    <div className="relay-form">
      <p className="set-desc relay-intro">{keyFormIntro(kind)}</p>
      <ol className="relay-key-steps">
        <li>
          <button type="button" className="btn sm" onClick={() => send({ type: 'openTokenPage' })}>
            Schlüssel bei Cloudflare erstellen
          </button>
          <span className="set-desc">öffnet den Browser mit einem ausgefüllten Formular</span>
        </li>
        <li>
          <label htmlFor={id}>Schlüssel einfügen</label>
          <input
            ref={input}
            id={id}
            type="password"
            className="relay-input relay-key"
            autoComplete="off"
            spellCheck={false}
            data-setup-focus
            value={key}
            onChange={(e) => setKey(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                submit();
              }
            }}
          />
          <button type="button" className="btn sm primary" disabled={key.trim() === ''} onClick={submit}>
            {kind === 'setup' ? 'Einrichten' : kind === 'tooOld' ? 'Aktualisieren' : 'Hochladen'}
          </button>
        </li>
      </ol>
      {onClose && (
        <div className="relay-actions">
          <button type="button" className="btn sm" onClick={onClose}>
            {closeLabel}
          </button>
        </div>
      )}
    </div>
  );
}

/** Mehrere Konten: eines wählen. */
function AccountChoice({
  accounts,
  send,
  onCancel,
}: {
  accounts: CloudflareAccountChoice[];
  send(command: RelaySetupCommand): void;
  onCancel(): void;
}) {
  const [chosen, setChosen] = useState(accounts[0]?.id ?? '');
  const name = useId();
  return (
    <div className="relay-form">
      <p className="set-desc">{CHOOSE_ACCOUNT_TEXT}</p>
      <div className="relay-accounts" role="radiogroup" aria-label="Cloudflare-Konto">
        {accounts.map((account, i) => (
          <label key={account.id} className="relay-account">
            <input
              type="radio"
              name={name}
              value={account.id}
              checked={chosen === account.id}
              onChange={() => setChosen(account.id)}
              {...(i === 0 ? { 'data-setup-focus': true } : {})}
            />
            <span>{account.name}</span>
          </label>
        ))}
      </div>
      <div className="relay-actions">
        <button type="button" className="btn sm primary" disabled={!chosen} onClick={() => send({ type: 'chooseAccount', accountId: chosen })}>
          Weiter
        </button>
        <button type="button" className="btn sm" onClick={onCancel}>
          Abbrechen
        </button>
      </div>
    </div>
  );
}

/** Auflisten abgelehnt oder kein Konto: die Kontokennung eingeben, mit dem Hinweis, wo sie steht. */
function AccountIdForm({
  reason,
  invalid,
  send,
  onCancel,
}: {
  reason: 'refused' | 'none';
  invalid: boolean;
  send(command: RelaySetupCommand): void;
  onCancel(): void;
}) {
  const [value, setValue] = useState('');
  const id = useId();
  const { intro, hint } = accountIdText(reason);
  const submit = () => value.trim() && send({ type: 'enterAccountId', accountId: value.trim() });
  return (
    <div className="relay-form">
      <p className="set-desc">{intro}</p>
      <div className="relay-field">
        <label htmlFor={id}>Kontokennung</label>
        <input
          id={id}
          type="text"
          className="relay-input"
          spellCheck={false}
          autoComplete="off"
          data-setup-focus
          aria-invalid={invalid}
          aria-describedby={`${id}-hint`}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              submit();
            }
          }}
        />
      </div>
      {invalid && <p className="relay-invalid">{ACCOUNT_ID_INVALID}</p>}
      <p className="set-desc relay-hint" id={`${id}-hint`}>
        {hint}
      </p>
      <div className="relay-actions">
        <button type="button" className="btn sm primary" disabled={value.trim() === ''} onClick={submit}>
          Weiter
        </button>
        <button type="button" className="btn sm" onClick={onCancel}>
          Abbrechen
        </button>
      </div>
    </div>
  );
}

/** Das Konto hat keine `workers.dev`-Adresse: Name bestätigen oder ändern, dann anlegen. */
function SubdomainForm({
  proposal,
  invalid,
  send,
  onCancel,
}: {
  proposal: string;
  invalid: boolean;
  send(command: RelaySetupCommand): void;
  onCancel(): void;
}) {
  const [value, setValue] = useState(proposal);
  const id = useId();
  const submit = () => value.trim() && send({ type: 'createSubdomain', name: value.trim() });
  return (
    <div className="relay-form">
      <p className="set-desc">{SUBDOMAIN_TEXT}</p>
      <div className="relay-field">
        <label htmlFor={id}>workers.dev-Adresse</label>
        <input
          id={id}
          type="text"
          className="relay-input"
          spellCheck={false}
          autoComplete="off"
          data-setup-focus
          aria-invalid={invalid}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              submit();
            }
          }}
        />
        <span className="relay-suffix">.workers.dev</span>
      </div>
      {invalid && <p className="relay-invalid">{SUBDOMAIN_INVALID}</p>}
      <div className="relay-actions">
        <button type="button" className="btn sm primary" disabled={value.trim() === ''} onClick={submit}>
          Anlegen
        </button>
        <button type="button" className="btn sm" onClick={onCancel}>
          Abbrechen
        </button>
      </div>
    </div>
  );
}

/**
 * Ein Vermittler im Konto, den THub nur mit neuem Zugangsschlüssel hochladen kann (ein fremder oder der eigene mit
 * unlesbarem Zugangsschlüssel): erklären, „Ersetzen …“ bzw. „Neu einrichten …“ mit Rückfrage oder abbrechen.
 */
function ReplaceRelay({
  lines,
  action,
  question,
  send,
  onCancel,
  initialQuestion,
}: {
  lines: string[];
  action: string;
  question: { title: string; text: string[] };
  send(command: RelaySetupCommand): void;
  onCancel(): void;
  initialQuestion: boolean;
}) {
  const [asking, setAsking] = useState(initialQuestion);
  const replaceButton = useRef<HTMLButtonElement>(null);
  const { title, text } = question;
  return (
    <div className="relay-form relay-foreign">
      {lines.map((line, i) => (
        <p key={i} className="set-desc">
          {line}
        </p>
      ))}
      <div className="relay-actions">
        <button type="button" ref={replaceButton} className="btn sm danger" onClick={() => setAsking(true)}>
          {action} …
        </button>
        <button type="button" className="btn sm" data-setup-focus onClick={onCancel}>
          Abbrechen
        </button>
      </div>
      {asking && (
        <Dialog
          title={title}
          onClose={() => {
            setAsking(false);
            replaceButton.current?.focus();
          }}
          actions={
            <>
              <button
                type="button"
                className="btn"
                data-autofocus
                onClick={() => {
                  setAsking(false);
                  replaceButton.current?.focus();
                }}
              >
                Abbrechen
              </button>
              <button
                type="button"
                className="btn danger"
                onClick={() => {
                  setAsking(false);
                  send({ type: 'replaceRelay' });
                }}
              >
                {action}
              </button>
            </>
          }
        >
          {text.map((line, i) => (
            <p key={i}>{line}</p>
          ))}
        </Dialog>
      )}
    </div>
  );
}

/** Der Fehler eines Versuchs: Titel, was zu tun ist, und die Meldung von Cloudflare. */
function FailureBox({ failure }: { failure: RelaySetupFailure }) {
  const { title, text, message } = failureText(failure);
  return (
    <div className="relay-error" role="alert" data-failure={failure.kind}>
      <div className="relay-error-title">{title}</div>
      <p className="set-desc">{text}</p>
      {message && <p className="set-desc relay-message">{message}</p>}
    </div>
  );
}
