import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import type { Computer, DictationMiss, TabSnapshot } from '../../shared/types';
import { isVoiceKey, voiceKeyLabels } from '../../shared/voiceKey';
import { CloseIcon, MicIcon } from '../icons';
import { isPopupOpen } from '../popup/popups';
import { keepTerminalFocus } from '../tabs/keepTerminalFocus';
import { isTextField } from '../textField';
import { DictationClient, type VoiceNoticeKind, type VoiceView } from './dictationClient';
import { focusTerminal, onTerminalChange, onTerminalInput, terminalViews } from './terminalViews';
import { SteadyVoice, VOICE_MIN_HEIGHT, voicePlace, type VoicePlace } from './voicePlacement';

/** Etwa dort, wo Claudes Eingabe steht, solange ihr Platz nicht bekannt ist. */
const FALLBACK_TOP = 'calc(100% - 130px)';

/** Eine Aufnahme über den Sprach-Knopf, wie die Terminal-Fläche sie hält: Sie überdauert den Knopf eines Tabs. */
export interface Voice {
  client: DictationClient;
  view: VoiceView;
  /**
   * Beginnt die Aufnahme im angezeigten Claude-Tab für einen Druck aus einem anderen Programm und liefert, warum es nicht
   * ging; `null`, solange es dort keinen Sprach-Knopf gibt.
   */
  away: RefObject<(() => DictationMiss | null) | null>;
}

/**
 * Die Aufnahme über den Sprach-Knopf für die Tabs eines Rechners (Ticket 81): verbindet `DictationClient` mit den
 * Ereignissen des Kerns und den Terminal-Ansichten.
 */
export function useVoice(computer: Computer): Voice {
  const [, redraw] = useState(0);
  const away = useRef<(() => DictationMiss | null) | null>(null);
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
      // Die Taste für die Aufnahme, in einem anderen Programm gedrückt (Ticket 83).
      if (event.type === 'voiceKey') {
        const missed = away.current ? away.current() : 'noTab';
        if (missed) computer.send({ type: 'dictationMissed', reason: missed });
      }
    });
    const stopChanges = onTerminalChange((computerId, tabId, output) => {
      if (computerId === computer.id) client.screenChanged(tabId, output);
    });
    const stopInput = onTerminalInput((computerId, tabId) => {
      if (computerId === computer.id) client.userInput(tabId);
    });
    return () => {
      stopEvents();
      stopChanges();
      stopInput();
      client.dispose();
    };
  }, [computer, client]);
  return { client, view: client.view, away };
}

interface VoiceButtonProps {
  computer: Computer;
  tab: TabSnapshot;
  voice: Voice;
  /** „Taste für die Aufnahme“ (Ticket 83); leer ohne. */
  voiceKey: string;
  /** Die Terminal-Karte, in deren linkem Rand der Knopf steht. */
  cardRef: RefObject<HTMLDivElement | null>;
}

/**
 * Der Sprach-Knopf (Ticket 81): ein runder Knopf mit Mikrofon links neben dem `❯` von Claudes Eingabe. Ein Klick
 * startet das Diktat von Claude Code, als hielte man die Leertaste, der zweite beendet es. Der Fokus bleibt im Terminal:
 * Enter schickt den Text gleich ab. Er überdeckt keine Spalte und ändert die Breite des Terminals nicht.
 *
 * Nicht bedienbar ist er, solange Claude auf eine Antwort wartet (die Leertaste wählte dort etwas aus) oder keine Eingabe
 * im Bild steht, die Tasten annimmt. `aria-disabled` statt `disabled`: Ein Klick auf einen gesperrten Knopf nähme dem
 * Terminal den Fokus. Während einer Aufnahme bleibt er immer bedienbar, auch wenn ein langes Diktat das `❯` aus dem Bild
 * schiebt: Er behält dann seinen letzten Platz, denn ohne ihn liesse sie sich nicht beenden.
 *
 * Solange er dasteht, gehört ihm auch die Taste für die Aufnahme, und während einer Aufnahme Enter (Ticket 83).
 */
export function VoiceButton({ computer, tab, voice, voiceKey, cardRef }: VoiceButtonProps) {
  const { client, view } = voice;
  const { place, present, ready } = useVoicePlace(computer, tab.id, cardRef);
  // Ohne Knopf könnte niemand die Aufnahme beenden: Mit ihm geht auch sie.
  useEffect(() => () => client.buttonGone(tab.id), [client, tab.id]);

  const phase = view.active?.tabId === tab.id ? view.active.phase : null;
  const missed = phase !== null ? null : tab.status === 'waiting' ? 'waiting' : present ? null : 'notNow';
  const usable = missed === null;
  const press = (): void => {
    if (usable) client.toggle(tab.id);
  };
  // Aus einem anderen Programm sieht niemand, ob hier nach oben gescrollt ist; das allein hält die Taste nicht auf. Im
  // verdeckten Fenster ist `ready` womöglich überholt: Dann sieht der Client selbst genauer hin.
  useAwayPress(voice, () => {
    if (missed === 'waiting') return missed;
    client.toggle(tab.id, phase === null && !ready);
    return null;
  });
  const notice = view.notice?.tabId === tab.id ? view.notice.kind : null;
  // War die Eingabe noch nie im Bild, hat der Knopf keinen Platz. Läuft trotzdem eine Aufnahme (Taste in einem anderen
  // Programm), muss sie zu sehen und zu beenden sein.
  const at = place ? `${place.top}px` : phase !== null || notice ? FALLBACK_TOP : null;
  useVoiceKeys(voice, tab.id, voiceKey, at === null ? null : press);
  if (at === null) return null;

  const label = phase === 'sending' ? 'Wird abgeschickt, Klick bricht ab' : phase ? 'Diktat beenden' : 'Diktat starten';
  const keys = voiceKeyLabels(voiceKey).join('+');
  const height = `${place?.height ?? VOICE_MIN_HEIGHT}px`;
  return (
    <div className="voice" style={{ '--voice-top': at, '--voice-height': height } as CSSProperties}>
      <button
        type="button"
        className="voice-btn"
        data-phase={phase ?? undefined}
        aria-label={label}
        aria-disabled={!usable}
        title={keys ? `${label} (${keys})` : label}
        onMouseDown={keepTerminalFocus}
        onClick={() => {
          press();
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
      {kind === 'late' && (
        <p>
          Claude wurde mit dem Text nicht rechtzeitig fertig. Drück <kbd>Enter</kbd>, sobald er dasteht.
        </p>
      )}
      <button type="button" className="voice-notice-close" aria-label="Hinweis schliessen" onClick={onClose}>
        <CloseIcon />
      </button>
    </div>
  );
}

/**
 * Die Taste für die Aufnahme und Enter im Fenster (Ticket 83), in der Capture-Phase wie die Tastenkürzel, also bevor
 * xterm.js sie sieht. In Dialogen, Menüs und Eingabefeldern gehören sie diesen, und ohne Knopf (`press` ist `null`) dem
 * Programm im Terminal.
 */
function useVoiceKeys(voice: Voice, tabId: string, voiceKey: string, press: (() => void) | null): void {
  const pressRef = useRef(press);
  pressRef.current = press;
  useEffect(() => {
    /**
     * Das gedrückte Enter hat THub genommen: Auch seine Wiederholungen gehen nie ans Programm. Der Zuhörer bleibt deshalb
     * auch ohne Knopf angemeldet.
     */
    let ownEnter = false;
    const onKeyDown = (e: KeyboardEvent): void => {
      if (isTextField(e.target) || isPopupOpen()) return;
      if (pressRef.current && isVoiceKey(voiceKey, e)) {
        // Gehalten zählt sie einmal.
        if (!e.repeat) pressRef.current();
      } else if (e.key === 'Enter' && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey && !e.isComposing) {
        if (!e.repeat) ownEnter = voice.client.submit(tabId);
        if (!ownEnter) return;
      } else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [voice.client, tabId, voiceKey]);
}

/** Nimmt einen Druck aus einem anderen Programm an, solange es den Sprach-Knopf in diesem Tab gibt. */
function useAwayPress({ away }: Voice, press: () => DictationMiss | null): void {
  const pressRef = useRef(press);
  pressRef.current = press;
  useEffect(() => {
    const own = (): DictationMiss | null => pressRef.current();
    away.current = own;
    return () => {
      if (away.current === own) away.current = null;
    };
  }, [away]);
}

/** Was `SteadyVoice` gerade sagt. */
type ShownVoice = Pick<SteadyVoice, 'place' | 'present' | 'ready'>;

/**
 * Misst, wo Claudes Eingabe steht, höchstens einmal pro Bild nach einer Änderung im Terminal oder an der Karte, und hält
 * die Lage ruhig (`SteadyVoice`). Im verdeckten Fenster läuft `requestAnimationFrame` nicht; dort springt ein Zeitgeber ein.
 */
function useVoicePlace(
  computer: Computer,
  tabId: string,
  cardRef: RefObject<HTMLDivElement | null>,
): ShownVoice {
  const [shown, setShown] = useState<ShownVoice>({ place: null, present: false, ready: true });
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
      const again = own.measured(target, geometry?.cursor ?? null, performance.now());
      if (again !== null) settleTimer = setTimeout(schedule, again);
      const { place, present, ready } = own;
      setShown((now) =>
        now.place === place && now.present === present && now.ready === ready ? now : { place, present, ready },
      );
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
