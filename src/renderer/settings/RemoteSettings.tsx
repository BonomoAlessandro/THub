import { useEffect, useRef, useState } from 'react';
import type { RemoteCommand, RemoteView } from '../../shared/remote';
import { Dialog } from '../popup/Dialog';
import { forgetQuestion, remoteStateText } from './remoteText';

export interface RemoteSettingsProps {
  view: RemoteView;
  /** Schickt einen Befehl an die Fernsteuerung im Hauptprozess. */
  send(command: RemoteCommand): void;
  /** Legt Text in die Zwischenablage (im Testmodus in die eigene im Speicher). */
  copy(text: string): Promise<void>;
  /** Nur für Tests des Markups: die Rückfrage ist schon offen. */
  initialQuestion?: boolean;
}

/**
 * Bereich „Fernsteuerung“ in den Einstellungen (Ticket 62): Adresse des Vermittlers mit „Kopieren“ und Zustand der
 * Verbindung (verbunden, wird verbunden, unterbrochen, Zugang abgelehnt, Vermittler zu alt), ohne Vermittler „noch nicht
 * eingerichtet“; dazu „Vermittler vergessen …“ mit Rückfrage. Einrichten bei Cloudflare kommt mit Ticket 63, Koppeln und
 * Freigabe mit Ticket 64. Den Bereich gibt es nur, wenn es die Fernsteuerung gibt.
 */
export function RemoteSettings({ view, send, copy, initialQuestion = false }: RemoteSettingsProps) {
  const [asking, setAsking] = useState(initialQuestion);
  const [copied, setCopied] = useState(false);
  const forgetButton = useRef<HTMLButtonElement>(null);
  const { label, detail } = remoteStateText(view.status);
  const { address } = view;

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
                onClick={() => void copy(address).then(() => setCopied(true))}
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
      {address && (
        <button type="button" ref={forgetButton} className="btn sm remote-forget" onClick={() => setAsking(true)}>
          Vermittler vergessen …
        </button>
      )}
      {asking && <ForgetQuestion onConfirm={() => send({ type: 'forgetRelay' })} onClose={closeQuestion} />}
    </>
  );
}

/** Rückfrage vor „Vermittler vergessen“. */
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
          <button
            type="button"
            className="btn danger"
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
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
