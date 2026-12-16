import type { SpecialTab, TabKind, TabSnapshot, TabStatus } from '../../shared/types';
import { GroupTypeIcon, PauseIcon, SparkIcon, TasksIcon, TerminalTypeIcon } from '../icons';
import { claudeErrorTooltip } from '../toasts/claudeErrorText';

/** Status als Text, für den Tooltip des Tabs (Wortlaut aus dem Prototyp). */
export const STATUS_TEXT: Record<TabStatus, string> = {
  idle: 'Ruht',
  working: 'Claude arbeitet',
  waiting: 'Claude wartet auf dich',
  processes: 'Prozesse laufen',
  error: 'API-Fehler',
  finished: 'Claude ist fertig (noch nicht angeschaut)',
  paused: 'Pausiert, wird beim Öffnen fortgesetzt',
};

/**
 * Status eines Tabs als Text für seinen Tooltip; beim API-Fehler (Ticket 49) mit der Art, etwa „API-Fehler: Verbindung
 * während der Antwort verloren“.
 */
export function tabStatusText(tab: Pick<TabSnapshot, 'status' | 'error'>): string {
  if (tab.status === 'error' && tab.error) return claudeErrorTooltip(tab.error);
  return STATUS_TEXT[tab.status];
}

interface TabIconProps {
  kind: TabKind;
  status: TabStatus;
  /** Der Aufgaben-Tab (Ticket 44): ruhend der Haken im Kreis wie am Knopf „Aufgaben“. */
  special?: SpecialTab;
}

/**
 * Symbol-Platz links vom Tab-Namen, wie im Prototyp. Im Ruhezustand zeigt er gedämpft die Art des Tabs (`>_` bzw.
 * Claude-Stern), sonst den Status: violetter Stern, der rotiert und pulsiert (arbeitet); oranger Punkt mit
 * Ping-Ring (wartet); blauer, atmender Punkt (Prozesse laufen); roter Punkt (API-Fehler, Ticket 49); grüner Punkt
 * (fertig); graues Pause-Symbol.
 * Die Animationen stehen im CSS (`.st[data-s=…]`).
 */
export function TabIcon({ kind, status, special }: TabIconProps) {
  return (
    <span className="st" data-s={status} aria-hidden="true">
      <StatusGlyph kind={kind} status={status} special={special} />
    </span>
  );
}

/**
 * Symbol-Platz an der Kopfzeile einer zugeklappten Gruppe (Ticket 36, seit Ticket 77 in der Seitenleiste): der Status
 * des gewählten Tabs (Ticket 40; der Kern schickt ihn mit der Gruppe), mit denselben Symbolen und Animationen wie am
 * Tab; ruht er, gedämpft das Ordner-Symbol.
 */
export function GroupIcon({ status }: { status: TabStatus }) {
  return (
    <span className="st" data-s={status} aria-hidden="true">
      {status === 'idle' ? <GroupTypeIcon /> : <StatusGlyph kind="terminal" status={status} />}
    </span>
  );
}

function StatusGlyph({ kind, status, special }: TabIconProps) {
  switch (status) {
    case 'idle':
      if (special === 'tasks') return <TasksIcon type />;
      return kind === 'claude' ? <SparkIcon /> : <TerminalTypeIcon />;
    case 'working':
      return <SparkIcon />;
    case 'waiting':
      // Punkt und Ring sind beide 8 px und liegen mittig übereinander (siehe .st-ping).
      return (
        <>
          <span className="st-dot" />
          <span className="st-ping" />
        </>
      );
    case 'paused':
      return <PauseIcon />;
    case 'processes':
    case 'error':
    case 'finished':
      return <span className="st-dot" />;
  }
}
