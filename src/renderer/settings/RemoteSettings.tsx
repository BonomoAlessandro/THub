import { useEffect, useRef, useState } from 'react';
import type { RemoteCommand, RemoteView } from '../../shared/remote';
import { Dialog } from '../popup/Dialog';
import { RelaySetupArea } from './RelaySetup';
import { RETRY_LABEL, usageLine } from '../remote/usageText';
import { RemoteMachines } from './RemoteMachines';
import { forgetQuestion, remoteStateText } from './remoteText';

export interface RemoteSettingsProps {
  view: RemoteView;
  /** Schickt einen Befehl an die Fernsteuerung im Hauptprozess. */
  send(command: RemoteCommand): void;
  /** Legt Text in die Zwischenablage (im Testmodus in die eigene im Speicher). */
  copy(text: string): Promise<void>;
  /**
   * Nach „Vergessen“: Der Knopf, der die Rückfrage geöffnet hat, verschwindet mit dem Vermittler. Der Dialog legt den
   * Fokus deshalb auf etwas, das bleibt (den Reiter „Fernsteuerung“ der Seitenleiste).
   */
  onForgotten?(): void;
  /** Nur für Tests des Markups: die Rückfrage ist schon offen. */
  initialQuestion?: boolean;
  /** Ticket 64: „Mit Windows starten“ für den Dialog beim Einschalten der Freigabe. */
  openAtLogin?: boolean;
  setOpenAtLogin?(on: boolean): void;
  /** Nur für Tests des Markups (Ticket 71): die Zeitzone für die Uhrzeit nach dem Tageslimit. */
  timeZone?: string;
}

/**
 * Kopiert die Adresse; `true`, wenn es gelang. Ein Fehler der Zwischenablage wird kein unbehandelter Fehler, und
 * „Kopiert“ erscheint dann nicht.
 */
export async function copyAddress(copy: (text: string) => Promise<void>, address: string): Promise<boolean> {
  try {
    await copy(address);
    return true;
  } catch {
    return false;
  }
}

/**
 * Bereich „Fernsteuerung“ in den Einstellungen (Ticket 62): Adresse des Vermittlers mit „Kopieren“ und Zustand der
 * Verbindung (verbunden, wird verbunden, unterbrochen, Zugang abgelehnt, Vermittler zu alt), ohne Vermittler „noch nicht
 * eingerichtet“; dazu „Vermittler vergessen …“ mit Rückfrage. Einrichten bei Cloudflare steht in RelaySetup.tsx
 * (Ticket 63). Darunter Name, Freigabe und die gekoppelten Rechner (Ticket 64, RemoteMachines.tsx). Den Bereich gibt
 * es nur, wenn es die Fernsteuerung gibt. Seit Ticket 71 die Nachrichten des Tages („Heute rund … von 100'000
 * Nachrichten“, in der Sparstufe mit „THub überträgt sparsamer“) und nach dem Tageslimit „Erneut versuchen“.
 */
export function RemoteSettings({
  view,
  send,
  copy,
  onForgotten,
  initialQuestion = false,
  openAtLogin = false,
  setOpenAtLogin = () => {},
  timeZone,
}: RemoteSettingsProps) {
  const [asking, setAsking] = useState(initialQuestion);
  const [copied, setCopied] = useState(false);
  const forgetButton = useRef<HTMLButtonElement>(null);
  const { label, detail } = remoteStateText(view.status, timeZone);
  const { address } = view;
  // Ticket 71: Nachrichten des Tages (in der Sparstufe mit dem Hinweis) und „Erneut versuchen“ nach dem Tageslimit.
  const usage = usageLine(view.usage);
  const limited = view.status.kind === 'interrupted' && view.status.reason === 'dailyLimit';

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1500);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const closeQuestion = () => {
    setAsking(false);
    forgetButton.current?.focus();
  };

  return (
    <>
      <p className="set-desc remote-intro">
        Über einen Vermittler in deinem Cloudflare-Konto finden sich deine Rechner. Er reicht nur verschlüsselte Pakete
        weiter.
      </p>
      <div className="set-row remote-relay">
        <div>
          <div className="set-label">Vermittler</div>
          <div className="set-desc remote-state" data-state={view.status.kind} role="status">
            {label}
          </div>
        </div>
        <div className="set-ctl">
          {address ? (
            <>
              <span className="path-box remote-address" title={address}>
                {address}
              </span>
              <button
                type="button"
                className="btn sm"
                aria-label={`Adresse kopieren: ${address}`}
                onClick={() => void copyAddress(copy, address).then((ok) => ok && setCopied(true))}
              >
                {copied ? 'Kopiert' : 'Kopieren'}
              </button>
            </>
          ) : (
            <span className="path-box placeholder">Keine Adresse</span>
          )}
        </div>
      </div>
      {detail && <p className="set-desc remote-detail">{detail}</p>}
      {limited && (
        <button type="button" className="btn sm remote-retry" onClick={() => send({ type: 'retryRelay' })}>
          {RETRY_LABEL}
        </button>
      )}
      {usage && (
        <p className={view.usage?.sparing ? 'set-desc remote-usage sparing' : 'set-desc remote-usage'} role="status">
          {usage}
        </p>
      )}
      {/* Einrichten bei Cloudflare (Ticket 63): ohne Vermittler das Formular, mit ihm „Erneut hochladen …“. */}
      <RelaySetupArea remote={view} />
      {/* Ticket 72: auch, wenn ein hochgeladener Vermittler noch auf seine erste Antwort wartet. */}
      {(address || view.waiting) && (
        <button type="button" ref={forgetButton} className="btn sm remote-forget" onClick={() => setAsking(true)}>
          Vermittler vergessen …
        </button>
      )}
      {view.machines && (
        <RemoteMachines
          machines={view.machines}
          address={address}
          connected={view.status.kind === 'connected'}
          send={send}
          openAtLogin={openAtLogin}
          setOpenAtLogin={setOpenAtLogin}
        />
      )}
      {asking && (
        <ForgetQuestion
          onConfirm={() => {
            send({ type: 'forgetRelay' });
            setAsking(false);
            onForgotten?.();
          }}
          onClose={closeQuestion}
        />
      )}
    </>
  );
}

/** Rückfrage vor „Vermittler vergessen“; „Abbrechen“ und Escape gehen zu `onClose`, „Vergessen“ zu `onConfirm`. */
function ForgetQuestion({ onConfirm, onClose }: { onConfirm(): void; onClose(): void }) {
  const { title, text } = forgetQuestion();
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
            Vergessen
          </button>
        </>
      }
    >
      {text.map((line, i) => (
        <p key={i}>{line}</p>
      ))}
    </Dialog>
  );
}
