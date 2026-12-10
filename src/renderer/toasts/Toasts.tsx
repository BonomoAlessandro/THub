import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Computer, GroupSnapshot, TabSnapshot, ToastCountdown, ToastSnapshot } from '../../shared/types';
import { AlertIcon, ArrowRightIcon, CloseIcon, ListIcon, TrashIcon } from '../icons';
import { TabIcon } from '../tabs/TabIcon';
import { tabLabel } from '../tabs/tabLabel';
import { focusTerminal } from '../terminal/terminalViews';
import { CLAUDE_ERROR_TITLE, claudeErrorText } from './claudeErrorText';
import { accountNoticeText } from '../settings/accountsText';
import { keepAwakeErrorText } from './keepAwakeErrorText';
import { ReminderBatchToastCard, ReminderToastCard } from './ReminderCards';
import {
  remoteTabName,
  remoteTitle,
  stackToasts,
  unreachableText,
  type RemoteToastList,
  type StackToast,
} from './remoteToasts';
import { taskDeletedText } from './taskDeletedText';
import { tasksLoadErrorText } from './tasksLoadErrorText';
import { useStackPlacement } from './useStackPlacement';

interface ToastsProps {
  /**
   * Der Rechner, von dem Hinweise und Tabs kommen (Ticket 60): Jeder Hinweis schickt seine Befehle an ihn, und der Stapel
   * weicht der Eingabe in seinem sichtbaren Tab aus.
   */
  computer: Computer;
  /** Die Hinweise, wie der Kern sie meldet: in der Reihenfolge ihres Erscheinens, ältester zuerst. */
  toasts: ToastSnapshot[];
  tabs: TabSnapshot[];
  /** Die Gruppen (Ticket 36): Ein Hinweis nennt einen Tab in einer Gruppe „Gruppenname › Tabname“. */
  groups: GroupSnapshot[];
  activeTabId: string | null;
  /** Uhrzeit für Termine ohne Uhrzeit, für die Zeiten im Menü „Später“ einer Erinnerung (Ticket 47). */
  reminderTime: string;
  /**
   * Ticket 69: die Hinweise entfernter Rechner, je mit dem Rechner, an den ihre Befehle gehen; einen Klick, der einen Tab
   * zeigen soll, leitet App.tsx um (umschalten, übernehmen, zeigen).
   */
  remote?: readonly RemoteToastSource[];
  /**
   * Ticket 69: der Rechner, dessen Tabs das Fenster zeigt, und sein aktiver Tab: Der Stapel weicht der Eingabe in dessen
   * Terminal aus, auch bei einem entfernten. Ohne Angabe der eigene mit `activeTabId`.
   */
  placement?: { computer: Computer; activeTabId: string | null };
  /** Ticket 69: Ein Rechner war beim Klick auf seinen Hinweis nicht mehr erreichbar; das steht da, bis ein Klick schliesst. */
  unreachable?: { name: string; onDismiss(): void } | null;
}

/** Die Hinweise eines entfernten Rechners (Ticket 69) mit dem Rechner, an den ihre Befehle gehen. */
export interface RemoteToastSource extends RemoteToastList {
  computer: Computer;
}

/**
 * Hinweise unten rechts im Fenster, wie im Prototyp gestapelt, der neueste oben. Welche stehen, entscheidet der Kern;
 * hier gleitet ein neuer herein und ein verschwindender hinaus. Ein Hinweis, den ein neuer desselben Tabs ersetzt,
 * verschwindet ohne Animation. Hinweise nehmen dem Terminal nie den Fokus. Der Stapel weicht der Eingabe im sichtbaren
 * Tab aus und steht dann über ihr (Ticket 32, `useStackPlacement`). Ein Klick zeigt den Tab an, auch einen Tab in einer
 * Gruppe, der dabei ihr gewählter Tab wird (Ticket 36).
 *
 * Seit Ticket 69 stehen die Hinweise entfernter Rechner im selben Stapel, in der Reihenfolge des Eintreffens, mit dem
 * Namen des Rechners vor dem Tab („Zuhause · projekt“).
 */
export function Toasts({
  computer,
  toasts,
  tabs,
  groups,
  activeTabId,
  reminderTime,
  remote = NO_REMOTE,
  placement,
  unreachable = null,
}: ToastsProps) {
  const items = useMemo(() => stackToasts(computer.id, toasts, remote), [computer.id, toasts, remote]);
  const [shown, forget] = useShownToasts(items);
  const stack = useStackPlacement(placement?.computer ?? computer, placement ? placement.activeTabId : activeTabId);
  // Ein Hinweis, der hinausgleitet, nachdem sein Rechner verschwand, behält den zuletzt bekannten.
  const sources = useRef(new Map<string, RemoteToastSource>());
  for (const source of remote) sources.current.set(source.computerId, source);

  // Ein geschlossener Tab nimmt seinen Hinweis ohne Animation mit: Ohne Tab gibt es nichts mehr zu zeigen. Der Fehler
  // beim Wachhalten gehört zu keinem Tab und gleitet immer hinaus.
  useEffect(() => {
    for (const { item, leaving } of shown) {
      const { toast, source } = item;
      if (leaving && source.kind === 'own' && toast.tabId !== undefined && !tabs.some((t) => t.id === toast.tabId)) {
        forget(item.key);
      }
    }
  }, [shown, tabs, forget]);

  return (
    <div
      className="toasts"
      aria-live="polite"
      ref={stack.ref}
      onMouseEnter={stack.onMouseEnter}
      onMouseLeave={stack.onMouseLeave}
    >
      {unreachable && <UnreachableCard name={unreachable.name} onDismiss={unreachable.onDismiss} />}
      {shown
        .slice()
        .reverse()
        .map(({ item, leaving }) => {
          const { toast, source } = item;
          if (source.kind === 'remote') {
            const from = sources.current.get(source.computerId);
            if (!from) return null;
            const active = placement?.computer.id === source.computerId && placement.activeTabId === toast.tabId;
            return (
              <RemoteToastCard
                key={item.key}
                computer={from.computer}
                item={item}
                active={active}
                leaving={leaving}
                onLeft={() => forget(item.key)}
              />
            );
          }
          const left = () => forget(item.key);
          if (toast.kind === 'keepAwakeError' || toast.kind === 'tasksLoadError' || toast.kind === 'accountNotice') {
            return <ErrorToastCard key={item.key} computer={computer} toast={toast} leaving={leaving} onLeft={left} />;
          }
          if (toast.kind === 'taskDeleted') {
            return (
              <TaskDeletedToastCard key={item.key} computer={computer} toast={toast} leaving={leaving} onLeft={left} />
            );
          }
          if (toast.kind === 'reminder') {
            return (
              <ReminderToastCard
                key={item.key}
                computer={computer}
                toast={toast}
                leaving={leaving}
                onLeft={left}
                reminderTime={reminderTime}
              />
            );
          }
          if (toast.kind === 'reminderBatch') {
            return (
              <ReminderBatchToastCard
                key={item.key}
                computer={computer}
                toast={toast}
                leaving={leaving}
                onLeft={left}
              />
            );
          }
          const tab = tabs.find((t) => t.id === toast.tabId);
          if (!tab) return null;
          if (toast.kind === 'claudeError') {
            return (
              <ClaudeErrorToastCard
                key={item.key}
                computer={computer}
                toast={toast}
                tabName={tabLabel(tab, groups)}
                active={tab.id === activeTabId}
                leaving={leaving}
                onLeft={left}
              />
            );
          }
          return (
            <ToastCard
              key={item.key}
              computer={computer}
              toast={toast}
              tabName={tabLabel(tab, groups)}
              active={tab.id === activeTabId}
              leaving={leaving}
              onLeft={left}
            />
          );
        })}
    </div>
  );
}

/** Keine entfernten Rechner. */
const NO_REMOTE: readonly RemoteToastSource[] = [];

export interface ShownToast {
  item: StackToast;
  /** Der Kern hat ihn weggenommen; er gleitet gerade hinaus. */
  leaving: boolean;
}

/**
 * Die angezeigten Hinweise: die der Kerne, dazu die verschwindenden, bis ihre Animation zu Ende ist. Liefert dazu, wie
 * ein verschwundener vergessen wird (nach seinem Schlüssel, Ticket 69).
 */
function useShownToasts(items: StackToast[]): [ShownToast[], (key: string) => void] {
  const [state, setState] = useState(() => ({ source: items, shown: items.map((item) => ({ item, leaving: false })) }));
  let current = state;
  // Neue Meldung eines Kerns: noch während des Zeichnens abgleichen, damit kein Bild mit dem alten Stand entsteht.
  if (state.source !== items) {
    current = { source: items, shown: mergeToasts(state.shown, items) };
    setState(current);
  }
  const forget = useCallback((key: string) => {
    setState((s) => ({ ...s, shown: s.shown.filter((shown) => !(shown.leaving && shown.item.key === key)) }));
  }, []);
  return [current.shown, forget];
}

/**
 * Gleicht die angezeigten Hinweise mit der neuen Meldung ab: Bestehende bekommen ihren neuen Stand (etwa den
 * Countdown), weggenommene gleiten an ihrem Platz hinaus, neue kommen hinten dazu, von welchem Rechner auch immer. Ein
 * weggenommener Hinweis, dessen Tab gerade einen neuen bekommt, verschwindet sofort, wie im Prototyp.
 */
export function mergeToasts(shown: ShownToast[], next: StackToast[]): ShownToast[] {
  const known = new Set(shown.map((s) => s.item.key));
  const added = next.filter((item) => !known.has(item.key));
  const replacedTabs = new Set(added.map((item) => item.tabKey));
  const result: ShownToast[] = [];
  for (const s of shown) {
    const update = next.find((item) => item.key === s.item.key);
    if (update) result.push({ item: update, leaving: false });
    else if (!replacedTabs.has(s.item.tabKey)) result.push({ item: s.item, leaving: true });
  }
  for (const item of added) result.push({ item, leaving: false });
  return result;
}

type ErrorToast = Extract<ToastSnapshot, { kind: 'keepAwakeError' | 'tasksLoadError' | 'accountNotice' }>;
type ClaudeErrorToast = Extract<ToastSnapshot, { kind: 'claudeError' }>;
type TaskDeletedToast = Extract<ToastSnapshot, { kind: 'taskDeleted' }>;
type ReminderToasts = Extract<ToastSnapshot, { kind: 'reminder' | 'reminderBatch' }>;
type TabToast = Exclude<ToastSnapshot, ErrorToast | ClaudeErrorToast | TaskDeletedToast | ReminderToasts>;

/**
 * Titel und Zeilen eines Hinweises ohne Tab: Fehler beim Wachhalten, unlesbare Aufgaben-Datei oder ein Hinweis zu den
 * Claude-Konten (Ticket 53); nur die Warnung beim Abmelden ist kein Fehler.
 */
function errorToastText(toast: ErrorToast): { title: string; lines: string[]; error: boolean } {
  if (toast.kind === 'accountNotice') {
    const { title, message, error } = accountNoticeText(toast.notice);
    return { title, lines: [message], error };
  }
  const { title, reason, consequence } =
    toast.kind === 'keepAwakeError' ? keepAwakeErrorText(toast.failure) : tasksLoadErrorText(toast.backup);
  return { title, lines: [reason, consequence], error: true };
}

/**
 * Fehler beim Wachhalten (Ticket 31), unlesbare Aufgaben-Datei (Ticket 42) oder ein Hinweis zu den Claude-Konten (Ticket
 * 53), als Fehler markiert: Fehlersymbol und Rand in der Fehlerfarbe, für Screenreader `role="alert"`. Die Warnung beim
 * Abmelden eines Kontos steht ohne diese Markierung da. Er gehört zu keinem Tab; ein Klick oder das × schliesst ihn.
 */
export function ErrorToastCard({
  computer,
  toast,
  leaving,
  onLeft,
  from,
}: {
  /** Der Rechner, von dem der Hinweis stammt (Ticket 60). */
  computer: Computer;
  toast: ErrorToast;
  leaving: boolean;
  onLeft(toastId: string): void;
  /** Ticket 69: der Name eines entfernten Rechners, von dem der Hinweis stammt; er steht vor dem Titel. */
  from?: string;
}) {
  const text = errorToastText(toast);
  const { lines, error } = text;
  const title = from === undefined ? text.title : remoteTitle(from, text.title);
  const dismiss = () => computer.send({ type: 'dismissToast', toastId: toast.id });
  const className = ['toast', error && 'error', leaving && 'out'].filter(Boolean).join(' ');
  return (
    <div
      className={className}
      role={error ? 'alert' : 'status'}
      title="Hinweis schliessen"
      data-toast-kind={toast.kind}
      // Nie den Fokus nehmen, wie bei den übrigen Hinweisen.
      onMouseDown={(e) => e.preventDefault()}
      onClick={dismiss}
      onAnimationEnd={(e) => {
        if (leaving && e.target === e.currentTarget) onLeft(toast.id);
      }}
    >
      <span className={error ? 't-err' : 't-info'} aria-hidden="true">
        <AlertIcon />
      </span>
      <div className="t-body">
        <div className="t-title">{title}</div>
        {lines.map((line, i) => (
          <div key={i} className="t-msg">
            {line}
          </div>
        ))}
      </div>
      <button
        type="button"
        className="t-close"
        aria-label="Hinweis schliessen"
        tabIndex={-1}
        onClick={(e) => {
          e.stopPropagation();
          dismiss();
        }}
      >
        <CloseIcon />
      </button>
    </div>
  );
}

interface ClaudeErrorToastCardProps {
  /** Der Rechner des Tabs (Ticket 60). */
  computer: Computer;
  toast: ClaudeErrorToast;
  /** Name des Tabs, in einer Gruppe „Gruppenname › Tabname“ (Ticket 36). */
  tabName: string;
  /** Der Tab des Hinweises ist der aktive (etwa wenn das Fenster im Hintergrund war). */
  active: boolean;
  leaving: boolean;
  onLeft(toastId: string): void;
}

/**
 * Claudes Antwort endete mit einem API-Fehler (Ticket 49), als Fehler markiert wie der Fehler beim Wachhalten:
 * Fehlersymbol, Rand in der Fehlerfarbe, `role="alert"`, Titel „API-Fehler · <Tab>“, darunter der Text zur Art und die
 * dezente Zeile „Zum Tab wechseln →“. Ohne Countdown. Die ganze Karte zeigt den Tab an, wie bei „wartet“ und „fertig“;
 * das × nimmt nur den Hinweis weg, der rote Punkt bleibt.
 */
export function ClaudeErrorToastCard({ computer, toast, tabName, active, leaving, onLeft }: ClaudeErrorToastCardProps) {
  const { reason, consequence } = claudeErrorText(toast.error);
  // Der Kern zeigt den Tab an; ist er schon aktiv, bekommt nur sein Terminal den Fokus.
  const open = () => {
    computer.send({ type: 'openToast', toastId: toast.id });
    if (active) focusTerminal(computer, toast.tabId);
  };
  return (
    <div
      className={leaving ? 'toast error out' : 'toast error'}
      role="alert"
      title={`„${tabName}“ öffnen`}
      data-toast-kind="claudeError"
      data-error-kind={toast.error.kind}
      // Nie den Fokus nehmen, wie bei den übrigen Hinweisen.
      onMouseDown={(e) => e.preventDefault()}
      onClick={open}
      onAnimationEnd={(e) => {
        if (leaving && e.target === e.currentTarget) onLeft(toast.id);
      }}
    >
      <span className="t-err" aria-hidden="true">
        <AlertIcon />
      </span>
      <div className="t-body">
        <div className="t-title">
          {CLAUDE_ERROR_TITLE} · {tabName}
        </div>
        <div className="t-msg">{reason}</div>
        {consequence && <div className="t-msg">{consequence}</div>}
        <div className="t-hint">
          Zum Tab wechseln <ArrowRightIcon />
        </div>
      </div>
      <button
        type="button"
        className="t-close"
        aria-label="Hinweis schliessen"
        tabIndex={-1}
        onClick={(e) => {
          e.stopPropagation();
          computer.send({ type: 'dismissToast', toastId: toast.id });
        }}
      >
        <CloseIcon />
      </button>
    </div>
  );
}

/**
 * Eine Aufgabe wurde in der Übersicht gelöscht (Ticket 46): „Installer testen“ gelöscht mit dem Knopf „Rückgängig“ und
 * dem Countdown als Linie wie bei „fertig“; solange die Maus auf der Karte steht, hält er an. Die Karte gehört zu keinem
 * Tab; ein Klick daneben tut nichts, damit nichts aus Versehen zurückkommt. Das × nimmt sie weg, die Aufgabe bleibt dann
 * gelöscht.
 */
export function TaskDeletedToastCard({
  computer,
  toast,
  leaving,
  onLeft,
}: {
  /** Der Rechner, von dem der Hinweis stammt (Ticket 60). */
  computer: Computer;
  toast: TaskDeletedToast;
  leaving: boolean;
  onLeft(toastId: string): void;
}) {
  const text = taskDeletedText(toast.title);
  const hold = (on: boolean) => computer.send({ type: 'holdToast', toastId: toast.id, hold: on });
  return (
    <div
      className={leaving ? 'toast deleted out' : 'toast deleted'}
      role="status"
      data-toast-kind="taskDeleted"
      // Nie den Fokus nehmen, wie bei den übrigen Hinweisen.
      onMouseDown={(e) => e.preventDefault()}
      onMouseEnter={() => hold(true)}
      onMouseLeave={() => hold(false)}
      onAnimationEnd={(e) => {
        if (leaving && e.target === e.currentTarget) onLeft(toast.id);
      }}
    >
      <span className="t-ic" aria-hidden="true">
        <TrashIcon />
      </span>
      <div className="t-body">
        <div className="t-title" title={text.title}>
          {text.title}
        </div>
        <button
          type="button"
          className="t-action"
          tabIndex={-1}
          onClick={() => computer.send({ type: 'taskRestore', taskId: toast.taskId })}
        >
          {text.action}
        </button>
      </div>
      <button
        type="button"
        className="t-close"
        aria-label="Hinweis schliessen"
        tabIndex={-1}
        onClick={() => computer.send({ type: 'dismissToast', toastId: toast.id })}
      >
        <CloseIcon />
      </button>
      <CountdownLine key={`${toast.countdown.remainingMs}:${toast.countdown.running}`} countdown={toast.countdown} />
    </div>
  );
}

interface ToastCardProps {
  /** Der Rechner des Tabs (Ticket 60). */
  computer: Computer;
  toast: TabToast;
  /** Name des Tabs, in einer Gruppe „Gruppenname › Tabname“ (Ticket 36). */
  tabName: string;
  /** Der Tab des Hinweises ist der aktive (etwa wenn das Fenster im Hintergrund war). */
  active: boolean;
  leaving: boolean;
  onLeft(toastId: string): void;
}

/**
 * Eine Karte: Symbol, Tab-Name, Inhalt der Art und die dezente Zeile „Zum Tab wechseln →“. Die ganze Karte zeigt den
 * Tab an (ein Hinweis mit offenen Punkten verschwindet dabei), das × (beim Überfahren) nimmt nur den Hinweis weg. Ein
 * Countdown erscheint als Linie am unteren Rand; solange die Maus auf der Karte steht, hält er an.
 */
function ToastCard({ computer, toast, tabName, active, leaving, onLeft }: ToastCardProps) {
  const hold = (on: boolean) => {
    if (toast.kind === 'finished') computer.send({ type: 'holdToast', toastId: toast.id, hold: on });
  };
  // Der Kern zeigt den Tab an und nimmt einen Hinweis mit offenen Punkten dabei weg; ist der Tab schon aktiv, bekommt
  // nur sein Terminal den Fokus.
  const open = () => {
    computer.send({ type: 'openToast', toastId: toast.id });
    if (active) focusTerminal(computer, toast.tabId);
  };
  const { icon, message } = toastContent(toast);

  return (
    <div
      className={leaving ? 'toast out' : 'toast'}
      role="button"
      title={`„${tabName}“ öffnen`}
      // Nie den Fokus nehmen: Ohne den Standard von mousedown bleibt er im Terminal, auch beim Klick aufs ×.
      onMouseDown={(e) => e.preventDefault()}
      onClick={open}
      onMouseEnter={() => hold(true)}
      onMouseLeave={() => hold(false)}
      onAnimationEnd={(e) => {
        if (leaving && e.target === e.currentTarget) onLeft(toast.id);
      }}
    >
      {icon}
      <div className="t-body">
        <div className="t-title">{tabName}</div>
        {message}
        <div className="t-hint">
          Zum Tab wechseln <ArrowRightIcon />
        </div>
      </div>
      <button
        type="button"
        className="t-close"
        aria-label="Hinweis schliessen"
        tabIndex={-1}
        onClick={(e) => {
          e.stopPropagation();
          computer.send({ type: 'dismissToast', toastId: toast.id });
        }}
      >
        <CloseIcon />
      </button>
      {toast.kind === 'finished' && (
        <CountdownLine key={`${toast.countdown.remainingMs}:${toast.countdown.running}`} countdown={toast.countdown} />
      )}
    </div>
  );
}

/**
 * Ein Hinweis eines entfernten Rechners (Ticket 69), wie die eigenen gezeichnet, mit dem Namen des Rechners vor dem Tab
 * bzw. vor dem Titel. Seine Befehle gehen an diesen Rechner; ein Klick, der den Tab zeigen soll, schaltet um und übernimmt
 * (App.tsx). Hinweise ohne Tab schliesst ein Klick nur.
 */
export function RemoteToastCard({
  computer,
  item,
  active,
  leaving,
  onLeft,
}: {
  computer: Computer;
  item: StackToast;
  /** Das Fenster zeigt diesen Rechner, und sein aktiver Tab ist der des Hinweises. */
  active: boolean;
  leaving: boolean;
  onLeft(): void;
}) {
  const { toast, source } = item;
  if (source.kind !== 'remote') return null;
  if (toast.kind === 'keepAwakeError' || toast.kind === 'accountNotice') {
    return (
      <ErrorToastCard computer={computer} toast={toast} leaving={leaving} onLeft={onLeft} from={source.computerName} />
    );
  }
  if (!source.tab) return null;
  const tabName = remoteTabName(source.computerName, source.tab);
  if (toast.kind === 'claudeError') {
    return (
      <ClaudeErrorToastCard
        computer={computer}
        toast={toast}
        tabName={tabName}
        active={active}
        leaving={leaving}
        onLeft={onLeft}
      />
    );
  }
  if (toast.kind === 'waiting' || toast.kind === 'finished' || toast.kind === 'openPoints') {
    return (
      <ToastCard computer={computer} toast={toast} tabName={tabName} active={active} leaving={leaving} onLeft={onLeft} />
    );
  }
  // Andere Arten schickt kein Gastgeber; die Gast-Seite liest sie gar nicht erst.
  return null;
}

/**
 * Ticket 69: Ein Rechner war beim Klick auf seinen Hinweis nicht mehr erreichbar. THub sagt es, statt umzuschalten; ein
 * Klick oder das × schliesst die Meldung.
 */
export function UnreachableCard({ name, onDismiss }: { name: string; onDismiss(): void }) {
  const { title, message } = unreachableText(name);
  return (
    <div
      className="toast error"
      role="alert"
      title="Hinweis schliessen"
      data-toast-kind="unreachable"
      onMouseDown={(e) => e.preventDefault()}
      onClick={onDismiss}
    >
      <span className="t-err" aria-hidden="true">
        <AlertIcon />
      </span>
      <div className="t-body">
        <div className="t-title">{title}</div>
        <div className="t-msg">{message}</div>
      </div>
      <button
        type="button"
        className="t-close"
        aria-label="Hinweis schliessen"
        tabIndex={-1}
        onClick={(e) => {
          e.stopPropagation();
          onDismiss();
        }}
      >
        <CloseIcon />
      </button>
    </div>
  );
}

/** So viele offene Punkte zeigt eine Karte höchstens; die übrigen fasst „+ k weitere“ zusammen. */
const SHOWN_POINTS = 4;

/**
 * Was eine Karte je Art zeigt: das Symbol und den Inhalt unter dem Tab-Namen. „Wartet“ und „fertig“ zeigen das
 * Status-Symbol des Tabs und den Wortlaut aus dem Prototyp; offene Punkte ein Aufzählungssymbol, „Offene Punkte (n)“
 * und höchstens vier Punkte, jeder höchstens zwei Zeilen (ganz im Tooltip).
 */
function toastContent(toast: TabToast): { icon: ReactNode; message: ReactNode } {
  switch (toast.kind) {
    case 'waiting':
      return {
        icon: <TabIcon kind="claude" status="waiting" />,
        message: <div className="t-msg">Claude wartet auf deine Bestätigung.</div>,
      };
    case 'finished':
      return {
        icon: <TabIcon kind="claude" status="finished" />,
        message: <div className="t-msg">Claude ist fertig.</div>,
      };
    case 'openPoints': {
      const { points } = toast;
      const more = points.length - SHOWN_POINTS;
      return {
        icon: (
          <span className="st" data-s="points" aria-hidden="true">
            <ListIcon />
          </span>
        ),
        message: (
          <>
            <div className="t-msg">Offene Punkte ({points.length})</div>
            <ul className="t-points">
              {points.slice(0, SHOWN_POINTS).map((point, k) => (
                <li key={k} title={point}>
                  <span>{point}</span>
                </li>
              ))}
            </ul>
            {more > 0 && <div className="t-more">+ {more} weitere</div>}
          </>
        ),
      };
    }
  }
}

/**
 * Die Linie am unteren Rand: Sie schrumpft vom übrigen Anteil bis auf null, in der übrigen Zeit. Hält der Countdown
 * an, steht sie still; bei jeder Meldung des Kerns beginnt sie neu (`key`) mit seinem Stand. Auch für die Kurzmeldung
 * „Aufgabe erfasst“ (Ticket 50), deren Countdown die Oberfläche selbst führt.
 */
export function CountdownLine({ countdown }: { countdown: ToastCountdown }) {
  const style = {
    '--p': String(countdown.remainingMs / countdown.totalMs),
    '--d': `${countdown.remainingMs}ms`,
    animationPlayState: countdown.running ? 'running' : 'paused',
  } as CSSProperties;
  return <div className="t-progress" style={style} />;
}
