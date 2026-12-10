import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { RemoteCommand } from '../../shared/remote';
import {
  cleanMachineName,
  MACHINE_NAME_MAX,
  type GuestEntryView,
  type HostEntryView,
  type MachinesView,
  type PairingView,
} from '../../shared/remoteMachines';
import { Dialog, OWN_ESCAPE } from '../popup/Dialog';
import {
  guestStateText,
  hostStateText,
  PAIRING_FAILURE,
  remaining,
  removeQuestion,
  shareQuestion,
  switchQuestion,
} from './machinesText';

export interface RemoteMachinesProps {
  machines: MachinesView;
  /** Adresse des eingerichteten Vermittlers; `null` ohne. Füllt „Mit Code koppeln“ vor. */
  address: string | null;
  /** Ob die Verbindung zum Vermittler steht; „Rechner koppeln“ braucht sie. */
  connected: boolean;
  send(command: RemoteCommand): void;
  /** „Mit Windows starten“ für den Dialog beim Einschalten der Freigabe (eine Einstellung des Kerns). */
  openAtLogin: boolean;
  setOpenAtLogin(on: boolean): void;
  /** Nur für Tests des Markups: die Uhr und was schon offen ist. */
  now?: number;
  initial?: {
    share?: boolean;
    join?: boolean;
    remove?: { list: 'guests' | 'hosts'; id: string };
  };
}

/**
 * Gekoppelte Rechner im Bereich „Fernsteuerung“ (Ticket 64): Name dieses Rechners, Freigabe, „Dürfen diesen Rechner
 * steuern“ mit „zuletzt verbunden am …“ und „Rechner koppeln“, „Diese Rechner kann ich steuern“ mit Zustand und „Mit Code
 * koppeln“, „Entfernen“ mit Rückfrage. Die Dialoge zum Koppeln zeigen, was der Hauptprozess meldet; verlässt man den
 * Bereich mitten im Koppeln, bricht es ab.
 */
export function RemoteMachines({
  machines,
  address,
  connected,
  send,
  openAtLogin,
  setOpenAtLogin,
  now,
  initial = {},
}: RemoteMachinesProps) {
  const [sharing, setSharing] = useState(initial.share ?? false);
  const [joining, setJoining] = useState(initial.join ?? false);
  const [removing, setRemoving] = useState<{ list: 'guests' | 'hosts'; id: string } | null>(initial.remove ?? null);
  const pairButton = useRef<HTMLButtonElement>(null);
  const joinButton = useRef<HTMLButtonElement>(null);
  const shareSwitch = useRef<HTMLButtonElement>(null);
  const { pairing } = machines;

  // Verlässt man die Einstellungen mitten im Koppeln, bricht es ab. Nur beim Aushängen: `send` ist bei jedem Zeichnen neu.
  const pairingRef = useRef(pairing);
  pairingRef.current = pairing;
  const sendRef = useRef(send);
  sendRef.current = send;
  useEffect(
    () => () => {
      if (pairingRef.current) sendRef.current({ type: 'cancelPairing' });
    },
    [],
  );

  const removeEntry = removing ? machines[removing.list].find((e) => e.id === removing.id) : undefined;
  const closePairing = (focus: HTMLButtonElement | null) => {
    send({ type: 'cancelPairing' });
    setJoining(false);
    focus?.focus();
  };

  return (
    <div className="remote-machines">
      {machines.lost && (
        <p className="set-desc remote-lost" role="note">
          Die Schlüssel dieses Rechners liessen sich nicht lesen, etwa nach einem Wechsel des Windows-Kontos. Die
          Kopplungen gelten deshalb als verloren; kopple die Rechner neu.
        </p>
      )}
      <div className="set-row remote-name-row">
        <div>
          <div className="set-label">Name dieses Rechners</div>
          <div className="set-desc">So sehen ihn die anderen Rechner.</div>
        </div>
        <div className="set-ctl">
          <MachineNameField name={machines.name} send={send} />
        </div>
      </div>
      <div className="set-row remote-share-row">
        <div>
          <div className="set-label">Dieser Rechner darf gesteuert werden</div>
          <div className="set-desc">
            {address
              ? 'Gekoppelte Rechner aus der Liste unten können diesen Rechner dann steuern.'
              : 'Geht, sobald ein Vermittler eingerichtet ist.'}
          </div>
        </div>
        <div className="set-ctl">
          <button
            type="button"
            role="switch"
            ref={shareSwitch}
            className={machines.sharing ? 'switch on' : 'switch'}
            aria-checked={machines.sharing}
            aria-label="Dieser Rechner darf gesteuert werden"
            disabled={!address && !machines.sharing}
            onClick={() => (machines.sharing ? send({ type: 'setSharing', on: false }) : setSharing(true))}
          />
        </div>
      </div>
      <SharingKeepAwakeRow on={machines.keepAwake !== false} send={send} />

      <div className="acct-sub remote-sub">Dürfen diesen Rechner steuern</div>
      <MachineList
        label="Dürfen diesen Rechner steuern"
        entries={machines.guests}
        empty="Noch kein Rechner."
        state={(e) => {
          const guest = e as GuestEntryView;
          return { kind: guest.connected ? 'connected' : 'idle', label: guestStateText(guest), detail: null };
        }}
        onRemove={(id) => setRemoving({ list: 'guests', id })}
      />
      <div className="remote-actions">
        <button
          type="button"
          ref={pairButton}
          className="btn sm remote-pair"
          disabled={!machines.sharing || !connected || (pairing !== null && pairing.stage !== 'failed' && pairing.stage !== 'done')}
          onClick={() => send({ type: 'startPairing' })}
        >
          Rechner koppeln
        </button>
        {!machines.sharing && <span className="set-desc remote-hint">Geht nur mit eingeschalteter Freigabe.</span>}
        {machines.sharing && !connected && <span className="set-desc remote-hint">Geht, sobald der Vermittler verbunden ist.</span>}
      </div>

      <div className="acct-sub remote-sub">Diese Rechner kann ich steuern</div>
      <MachineList
        label="Diese Rechner kann ich steuern"
        entries={machines.hosts}
        empty="Noch kein Rechner."
        state={(e) => {
          const host = e as HostEntryView;
          return { kind: host.state.kind, ...hostStateText(host.state, host.name) };
        }}
        onRemove={(id) => setRemoving({ list: 'hosts', id })}
      />
      <div className="remote-actions">
        <button type="button" ref={joinButton} className="btn sm remote-join" onClick={() => setJoining(true)}>
          Mit Code koppeln
        </button>
      </div>

      {sharing && (
        <ShareDialog
          openAtLogin={openAtLogin}
          setOpenAtLogin={setOpenAtLogin}
          onConfirm={() => {
            send({ type: 'setSharing', on: true });
            setSharing(false);
            shareSwitch.current?.focus();
          }}
          onClose={() => {
            setSharing(false);
            shareSwitch.current?.focus();
          }}
        />
      )}
      {removing && removeEntry && (
        <RemoveQuestion
          list={removing.list}
          name={removeEntry.name}
          onConfirm={() => {
            send({ type: 'removeMachine', list: removing.list, id: removing.id });
            setRemoving(null);
            (removing.list === 'guests' ? pairButton : joinButton).current?.focus();
          }}
          onClose={() => setRemoving(null)}
        />
      )}
      {pairing?.role === 'host' && (
        <HostPairingDialog
          pairing={pairing}
          now={now}
          send={send}
          onClose={() => closePairing(pairButton.current)}
        />
      )}
      {(joining || pairing?.role === 'guest') && pairing?.role !== 'host' && (
        <JoinDialog
          pairing={pairing}
          address={address}
          send={send}
          onClose={() => closePairing(joinButton.current)}
        />
      )}
    </div>
  );
}

/** Eine der beiden Listen: Name, Zustand mit Punkt, „Entfernen“. */
function MachineList({
  label,
  entries,
  empty,
  state,
  onRemove,
}: {
  label: string;
  entries: (GuestEntryView | HostEntryView)[];
  empty: string;
  state(entry: GuestEntryView | HostEntryView): { kind: string; label: string; detail: string | null };
  onRemove(id: string): void;
}) {
  if (entries.length === 0) return <p className="set-desc remote-empty">{empty}</p>;
  return (
    <ul className="remote-list" aria-label={label}>
      {entries.map((entry) => {
        const s = state(entry);
        return (
          <li key={entry.id} className="remote-machine" data-machine-id={entry.id}>
            <span className="remote-machine-name">{entry.name}</span>
            <span className="remote-machine-state" data-state={s.kind}>
              {s.label}
            </span>
            <button type="button" className="btn sm" aria-label={`${entry.name} entfernen`} onClick={() => onRemove(entry.id)}>
              Entfernen
            </button>
            {s.detail && <span className="set-desc remote-machine-detail">{s.detail}</span>}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Der Name dieses Rechners zum direkten Umbenennen: Enter oder Verlassen übernimmt, Escape verwirft. Leer oder länger als
 * 40 Zeichen geht nicht; die Meldung steht unter dem Feld.
 */
function MachineNameField({ name, send }: { name: string; send(command: RemoteCommand): void }) {
  const [draft, setDraft] = useState(name);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (document.activeElement !== ref.current) setDraft(name);
  }, [name]);
  const clean = cleanMachineName(draft);
  const message = draft === name || clean ? null : `Der Name darf nicht leer sein und höchstens ${MACHINE_NAME_MAX} Zeichen haben.`;

  const finish = (how: 'enter' | 'blur' | 'escape') => {
    if (how === 'enter' && !clean) return;
    if (how !== 'escape' && clean && clean !== name) send({ type: 'setMachineName', name: clean });
    setDraft(how !== 'escape' && clean ? clean : name);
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
    <div className="acct-name remote-name">
      <input
        ref={ref}
        type="text"
        className="acct-name-input remote-name-input"
        aria-label="Name dieses Rechners"
        aria-invalid={message !== null}
        aria-describedby={message ? 'remote-name-error' : undefined}
        spellCheck={false}
        value={draft}
        {...{ [OWN_ESCAPE]: '' }}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => finish('blur')}
        onKeyDown={onKeyDown}
      />
      {message && (
        <div className="acct-name-error" id="remote-name-error">
          {message}
        </div>
      )}
    </div>
  );
}

/**
 * „Rechner wach halten, solange die Freigabe an ist“ (Ticket 70), unter der Freigabe; Vorgabe an. Notebooks hält THub nur
 * am Netzteil wach. Gesteuerte Rechner können das Wachhalten im Umschalter aussetzen, ohne diese Einstellung zu ändern.
 */
function SharingKeepAwakeRow({ on, send }: { on: boolean; send(command: RemoteCommand): void }) {
  return (
    <div className="set-row remote-awake-row">
      <div>
        <div className="set-label">Rechner wach halten, solange die Freigabe an ist</div>
        <div className="set-desc">Notebooks nur am Netzteil.</div>
      </div>
      <div className="set-ctl">
        <button
          type="button"
          role="switch"
          className={on ? 'switch on' : 'switch'}
          aria-checked={on}
          aria-label="Rechner wach halten, solange die Freigabe an ist"
          onClick={() => send({ type: 'setSharingKeepAwake', on: !on })}
        />
      </div>
    </div>
  );
}

/** Rückfrage beim Einschalten der Freigabe: voller Zugriff, Firmengeräte, Anmeldung nach einem Neustart. */
function ShareDialog({
  openAtLogin,
  setOpenAtLogin,
  onConfirm,
  onClose,
}: {
  openAtLogin: boolean;
  setOpenAtLogin(on: boolean): void;
  onConfirm(): void;
  onClose(): void;
}) {
  const { title, text } = shareQuestion();
  return (
    <Dialog
      title={title}
      className="remote-share"
      onClose={onClose}
      actions={
        <>
          <button type="button" className="btn" data-autofocus onClick={onClose}>
            Abbrechen
          </button>
          <button type="button" className="btn primary" onClick={onConfirm}>
            Freigeben
          </button>
        </>
      }
    >
      {text.map((line, i) => (
        <p key={i}>{line}</p>
      ))}
      <div className="set-row remote-autostart">
        <div className="set-label">Mit Windows starten</div>
        <div className="set-ctl">
          <button
            type="button"
            role="switch"
            className={openAtLogin ? 'switch on' : 'switch'}
            aria-checked={openAtLogin}
            aria-label="Mit Windows starten"
            onClick={() => setOpenAtLogin(!openAtLogin)}
          />
        </div>
      </div>
    </Dialog>
  );
}

function RemoveQuestion({
  list,
  name,
  onConfirm,
  onClose,
}: {
  list: 'guests' | 'hosts';
  name: string;
  onConfirm(): void;
  onClose(): void;
}) {
  const { title, text } = removeQuestion(list, name);
  return (
    <Dialog
      title={title}
      onClose={onClose}
      actions={
        <>
          <button type="button" className="btn" data-autofocus onClick={onClose}>
            Abbrechen
          </button>
          <button type="button" className="btn danger" onClick={onConfirm}>
            Entfernen
          </button>
        </>
      }
    >
      <p className="acct-question">{text}</p>
    </Dialog>
  );
}

/** Die Prüfzahl, gross und gut lesbar. */
function CheckNumber({ number }: { number: string }) {
  return (
    <div className="remote-number" aria-label={`Prüfzahl ${number.split('').join(' ')}`}>
      {number.slice(0, 3)} {number.slice(3)}
    </div>
  );
}

/** Die Sekunden laufen, solange der Code gezeigt wird. */
function useNow(active: boolean, fixed?: number): number {
  const [now, setNow] = useState(() => fixed ?? Date.now());
  useEffect(() => {
    if (!active || fixed !== undefined) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active, fixed]);
  return fixed ?? now;
}

/** „Rechner koppeln“ am Rechner, der gesteuert werden soll: Code, dann „… möchte diesen Rechner steuern“ mit der Zahl. */
function HostPairingDialog({
  pairing,
  now,
  send,
  onClose,
}: {
  pairing: Extract<PairingView, { role: 'host' }> | Extract<PairingView, { stage: 'failed' }>;
  now?: number;
  send(command: RemoteCommand): void;
  onClose(): void;
}) {
  const time = useNow(pairing.stage === 'code', now);
  const cancel = (
    <button type="button" className="btn" data-autofocus onClick={onClose}>
      Abbrechen
    </button>
  );
  switch (pairing.stage) {
    case 'opening':
    case 'exchanging':
      return (
        <Dialog title="Rechner koppeln" className="remote-pairing" onClose={onClose} actions={cancel}>
          <p className="remote-progress">
            {pairing.stage === 'opening' ? 'Der Vermittler öffnet einen Raum …' : 'Die Schlüssel werden ausgetauscht …'}
          </p>
        </Dialog>
      );
    case 'code':
      return (
        <Dialog title="Rechner koppeln" className="remote-pairing" onClose={onClose} actions={cancel}>
          <p>Gib auf dem anderen Rechner unter „Mit Code koppeln“ diese Adresse und den Code ein.</p>
          <dl className="remote-code">
            <dt>Adresse</dt>
            <dd className="remote-code-address">{pairing.address}</dd>
            <dt>Code</dt>
            <dd>
              <span className="remote-code-value">{pairing.code}</span>
              <span className="remote-code-left">noch {remaining(pairing.expiresAt, time)}</span>
            </dd>
          </dl>
        </Dialog>
      );
    case 'confirm':
      return (
        <Dialog
          title="Rechner koppeln"
          className="remote-pairing"
          onClose={() => send({ type: 'answerPairing', allow: false })}
          actions={
            <>
              <button type="button" className="btn" data-autofocus onClick={() => send({ type: 'answerPairing', allow: false })}>
                Ablehnen
              </button>
              <button type="button" className="btn primary" onClick={() => send({ type: 'answerPairing', allow: true })}>
                Erlauben
              </button>
            </>
          }
        >
          <p className="remote-question">
            „{pairing.guestName}“ möchte diesen Rechner steuern. Steht dort dieselbe Zahl?
          </p>
          <CheckNumber number={pairing.number} />
        </Dialog>
      );
    case 'waiting':
      return (
        <Dialog title="Rechner koppeln" className="remote-pairing" onClose={onClose} actions={cancel}>
          <p className="remote-progress">Warte, bis „{pairing.guestName}“ die Zahl dort ebenfalls bestätigt …</p>
        </Dialog>
      );
    case 'done':
      return (
        <Dialog
          title="Rechner koppeln"
          className="remote-pairing"
          onClose={onClose}
          actions={<FinishButton onClose={onClose} label="Fertig" />}
        >
          <p>„{pairing.guestName}“ darf diesen Rechner jetzt steuern.</p>
        </Dialog>
      );
    case 'failed':
      return (
        <Dialog title="Rechner koppeln" className="remote-pairing" onClose={onClose} actions={<FinishButton onClose={onClose} />}>
          <p className="remote-failed">{PAIRING_FAILURE[pairing.reason]}</p>
        </Dialog>
      );
  }
}

function FinishButton({ onClose, label = 'Schliessen' }: { onClose(): void; label?: string }) {
  return (
    <button type="button" className="btn primary" data-autofocus onClick={onClose}>
      {label}
    </button>
  );
}

/**
 * „Mit Code koppeln“ am Rechner, der steuern will: Adresse und Code, bei einer anderen Adresse als der eingerichteten die
 * Rückfrage, dann dieselbe Zahl wie am anderen Rechner.
 */
function JoinDialog({
  pairing,
  address,
  send,
  onClose,
}: {
  pairing: Extract<PairingView, { role: 'guest' }> | Extract<PairingView, { stage: 'failed' }> | null;
  address: string | null;
  send(command: RemoteCommand): void;
  onClose(): void;
}) {
  const [form, setForm] = useState({ address: address ?? '', code: '' });
  const join = (switchRelay = false) =>
    send({ type: 'joinPairing', address: form.address.trim(), code: form.code, switchRelay });

  if (pairing?.stage === 'failed' && pairing.reason === 'needsSwitch' && address) {
    const { title, text } = switchQuestion(address);
    return (
      <Dialog
        title={title}
        className="remote-pairing"
        onClose={onClose}
        actions={
          <>
            <button type="button" className="btn" data-autofocus onClick={onClose}>
              Abbrechen
            </button>
            <button type="button" className="btn danger" onClick={() => join(true)}>
              Wechseln und koppeln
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

  if (pairing === null || pairing.stage === 'failed') {
    return (
      <Dialog
        title="Mit Code koppeln"
        className="remote-pairing remote-join-form"
        onClose={onClose}
        actions={
          <>
            <button type="button" className="btn" onClick={onClose}>
              Abbrechen
            </button>
            <button
              type="button"
              className="btn primary"
              disabled={form.address.trim() === '' || form.code.trim() === ''}
              onClick={() => join()}
            >
              Koppeln
            </button>
          </>
        }
      >
        <p>Gib die Adresse des Vermittlers und den Code ein, den der andere Rechner unter „Rechner koppeln“ zeigt.</p>
        <label className="remote-field">
          <span>Adresse</span>
          <input
            type="text"
            className="remote-input"
            spellCheck={false}
            placeholder="https://thub-….workers.dev"
            value={form.address}
            data-autofocus={form.address === '' ? '' : undefined}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
          />
        </label>
        <label className="remote-field">
          <span>Code</span>
          <input
            type="text"
            className="remote-input remote-code-input"
            spellCheck={false}
            autoComplete="off"
            placeholder="XXXX-XXXX"
            value={form.code}
            data-autofocus={form.address === '' ? undefined : ''}
            onChange={(e) => setForm({ ...form, code: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && form.address.trim() !== '' && form.code.trim() !== '') {
                e.preventDefault();
                join();
              }
            }}
          />
        </label>
        {pairing?.stage === 'failed' && (
          <p className="remote-failed" role="alert">
            {PAIRING_FAILURE[pairing.reason]}
          </p>
        )}
      </Dialog>
    );
  }

  const cancel = (
    <button type="button" className="btn" data-autofocus onClick={onClose}>
      Abbrechen
    </button>
  );
  switch (pairing.stage) {
    case 'compare':
      // Beide Seiten bestätigen: Gespeichert wird erst mit „Zahl stimmt überein“ hier und „Erlauben“ dort.
      return (
        <Dialog
          title="Mit Code koppeln"
          className="remote-pairing"
          onClose={onClose}
          actions={
            pairing.confirmed ? (
              cancel
            ) : (
              <>
                <button type="button" className="btn" data-autofocus onClick={onClose}>
                  Abbrechen
                </button>
                <button type="button" className="btn primary" onClick={() => send({ type: 'answerPairing', allow: true })}>
                  Zahl stimmt überein
                </button>
              </>
            )
          }
        >
          <p className="remote-question">
            {pairing.confirmed
              ? 'Bestätigt. Warte, bis der andere Rechner das Koppeln erlaubt:'
              : 'Steht auf dem anderen Rechner dieselbe Zahl? Bestätige sie hier und erlaube das Koppeln dort:'}
          </p>
          <CheckNumber number={pairing.number} />
        </Dialog>
      );
    case 'done':
      return (
        <Dialog
          title="Mit Code koppeln"
          className="remote-pairing"
          onClose={onClose}
          actions={<FinishButton onClose={onClose} label="Fertig" />}
        >
          <p>Gekoppelt: Du kannst „{pairing.hostName}“ jetzt steuern.</p>
        </Dialog>
      );
    default:
      return (
        <Dialog title="Mit Code koppeln" className="remote-pairing" onClose={onClose} actions={cancel}>
          <p className="remote-progress">
            {pairing.stage === 'joining' ? 'Verbinde mit dem Vermittler …' : 'Die Schlüssel werden ausgetauscht …'}
          </p>
        </Dialog>
      );
  }
}
