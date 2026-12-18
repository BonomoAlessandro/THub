import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import type { Computer, TabSnapshot } from '../../shared/types';
import { CloseIcon, MicIcon } from '../icons';
import { keepTerminalFocus } from '../tabs/keepTerminalFocus';
import { DictationClient, type VoiceNoticeKind, type VoiceView } from './dictationClient';
import { focusTerminal, onTerminalChange, onTerminalInput, terminalViews } from './terminalViews';
import { SteadyVoice, voicePlace, type VoicePlace } from './voicePlacement';

/** Eine Aufnahme über den Sprach-Knopf, wie die Terminal-Fläche sie hält: Sie überdauert den Knopf eines Tabs. */
export interface Voice {
  client: DictationClient;
  view: VoiceView;
}

/**
 * Die Aufnahme über den Sprach-Knopf für die Tabs eines Rechners (Ticket 81): verbindet `DictationClient` mit den
 * Ereignissen des Kerns und den Terminal-Ansichten.
 */
export function useVoice(computer: Computer): Voice {
  const [, redraw] = useState(0);
  const [client] = useState(
    () =>
      new DictationClient({
        send: (command) => computer.send(command),
        screen: (tabId) => terminalViews(computer).get(tabId)?.promptScreen() ?? null,
        now: () => performance.now(),
        schedule: (ms, callback) => {
          const timer = setTimeout(callback, ms);
          return () => clearTimeout(timer);
        },
        changed: () => redraw((n) => n + 1),
      }),
  );
  useEffect(() => {
    const stopEvents = computer.onEvent((event) => {
      if (event.type === 'dictation') client.event(event.state);
    });
    const stopChanges = onTerminalChange((computerId, tabId, output) => {
      if (computerId === computer.id) client.screenChanged(tabId, output);
    });
    const stopInput = onTerminalInput((computerId, tabId, data) => {
      if (computerId === computer.id) client.userInput(tabId, data);
    });
    return () => {
      stopEvents();
      stopChanges();
      stopInput();
      client.dispose();
    };
  }, [computer, client]);
  return { client, view: client.view };
}

interface VoiceButtonProps {
  computer: Computer;
  tab: TabSnapshot;
  voice: Voice;
  /** Die Terminal-Karte, in deren linkem Rand der Knopf steht. */
  cardRef: RefObject<HTMLDivElement | null>;
}

/**
 * Der Sprach-Knopf (Ticket 81): ein Mikrofon im freien Rand der Karte, links neben dem `❯` von Claudes Eingabe. Ein Klick
 * startet das Diktat von Claude Code, als hielte man die Leertaste, der zweite beendet es. Der Fokus bleibt im Terminal:
 * Enter schickt den Text gleich ab. Er überdeckt keine Spalte und ändert die Breite des Terminals nicht.
 *
 * Nicht bedienbar ist er, solange Claude auf eine Antwort wartet (die Leertaste wählte dort etwas aus) oder keine Eingabe
 * im Bild steht, die Tasten annimmt. `aria-disabled` statt `disabled`: Ein Klick auf einen gesperrten Knopf nähme dem
 * Terminal den Fokus. Während einer Aufnahme bleibt er immer bedienbar, auch wenn ein langes Diktat das `❯` aus dem Bild
 * schiebt: Er behält dann seinen letzten Platz, denn ohne ihn liesse sie sich nicht beenden.
 */
export function VoiceButton({ computer, tab, voice, cardRef }: VoiceButtonProps) {
  const { client, view } = voice;
  const { place, present } = useVoicePlace(computer, tab.id, cardRef);
  // Ohne Knopf könnte niemand die Aufnahme beenden: Mit ihm geht auch sie.
  useEffect(() => () => client.buttonGone(tab.id), [client, tab.id]);
  if (!place) return null;

  const phase = view.active?.tabId === tab.id ? view.active.phase : null;
  const usable = phase !== null || (present && tab.status !== 'waiting');
  const label = phase ? 'Diktat beenden' : 'Diktat starten';
  const notice = view.notice?.tabId === tab.id ? view.notice.kind : null;
  return (
    <div className="voice" style={{ '--voice-top': `${place.top}px`, '--voice-height': `${place.height}px` } as CSSProperties}>
      <button
        type="button"
        className="voice-btn"
        data-phase={phase ?? undefined}
        aria-label={label}
        aria-disabled={!usable}
        title={label}
        onMouseDown={keepTerminalFocus}
        onClick={() => {
          if (usable) client.toggle(tab.id);
          focusTerminal(computer, tab.id);
        }}
      >
        <span className="voice-mark">
          <MicIcon />
        </span>
      </button>
      {notice && (
        <VoiceNotice
          kind={notice}
          onClose={() => {
            client.dismissNotice();
            focusTerminal(computer, tab.id);
          }}
        />
      )}
    </div>
  );
}

/** Der Hinweis über dem Knopf, warum nichts aufgenommen wird; er geht von selbst wieder. */
export function VoiceNotice({ kind, onClose }: { kind: VoiceNoticeKind; onClose(): void }) {
  return (
    <div className="voice-notice" role="status" onMouseDown={keepTerminalFocus}>
      {kind === 'notReady' && (
        <p>
          Das Diktat ist in Claude nicht bereit. Gib <kbd>/voice hold</kbd> ein.
        </p>
      )}
      {kind === 'notStarted' && (
        <p>
          Claude hat nicht zu hören begonnen. Prüfe das Diktat mit <kbd>/voice hold</kbd>.
        </p>
      )}
      {kind === 'notNow' && <p>Claude nimmt gerade keine Eingabe an. Versuch es gleich noch einmal.</p>}
      <button type="button" className="voice-notice-close" aria-label="Hinweis schliessen" onClick={onClose}>
        <CloseIcon />
      </button>
    </div>
  );
}

/**
 * Misst, wo Claudes Eingabe steht, höchstens einmal pro Bild nach einer Änderung im Terminal oder an der Karte, und hält
 * die Lage ruhig (`SteadyVoice`). Im verdeckten Fenster läuft `requestAnimationFrame` nicht; dort springt ein Zeitgeber ein.
 */
function useVoicePlace(
  computer: Computer,
  tabId: string,
  cardRef: RefObject<HTMLDivElement | null>,
): { place: VoicePlace | null; present: boolean } {
  const [shown, setShown] = useState<{ place: VoicePlace | null; present: boolean }>({ place: null, present: false });
  const steady = useRef<SteadyVoice | null>(null);
  useLayoutEffect(() => {
    const own = new SteadyVoice();
    steady.current = own;
    let cancel: (() => void) | null = null;
    let settleTimer: ReturnType<typeof setTimeout> | undefined;

    const measure = (): void => {
      cancel = null;
      clearTimeout(settleTimer);
      const card = cardRef.current;
      const view = terminalViews(computer).get(tabId);
      if (!card || !view) return;
      const geometry = view.promptGeometry();
      const target =
        geometry && geometry.promptRow !== null && card.clientHeight > 0
          ? voicePlace({
              cardTop: card.getBoundingClientRect().top + card.clientTop,
              cardHeight: card.clientHeight,
              terminalTop: geometry.top,
              rowHeight: geometry.rowHeight,
              promptRow: geometry.promptRow,
            })
          : null;
      const again = own.measured(target, geometry?.cursor === true, performance.now());
      if (again !== null) settleTimer = setTimeout(schedule, again);
      setShown((now) => (now.place === own.place && now.present === own.present ? now : { place: own.place, present: own.present }));
    };
    const schedule = (): void => {
      if (cancel) return;
      if (document.visibilityState === 'visible') {
        const frame = requestAnimationFrame(measure);
        cancel = () => cancelAnimationFrame(frame);
      } else {
        const timer = setTimeout(measure, 0);
        cancel = () => clearTimeout(timer);
      }
    };
    // Ein angemeldetes Bild kommt im verdeckten Fenster nie; mit der Sichtbarkeit neu anmelden.
    const onVisibility = (): void => {
      cancel?.();
      cancel = null;
      schedule();
    };

    measure();
    const stopChanges = onTerminalChange((computerId, changed) => {
      if (computerId === computer.id && changed === tabId) schedule();
    });
    const observer = new ResizeObserver(schedule);
    if (cardRef.current) observer.observe(cardRef.current);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stopChanges();
      observer.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      cancel?.();
      clearTimeout(settleTimer);
    };
  }, [computer, tabId, cardRef]);
  return shown;
}
