import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { Task, TaskList } from '../../shared/tasks';
import type { Timeline } from '../../shared/timeline';
import { TASKS_CLAUDE_WIDTH, type Computer, type TabSnapshot, type TasksView } from '../../shared/types';
import type { TaskActions } from '../commands';
import { PanelOpenIcon } from '../icons';
import { ControlBar } from '../remote/ControlBar';
import type { ControlBarContent } from '../remote/controlText';
import { TasksPanel } from '../tasks/TasksPanel';
import { TasksSplitter } from '../tasks/TasksSplitter';
import type { TasksOverview } from '../tasks/useTasksOverview';
import { TerminalView } from './TerminalView';
import { addTerminalView, notifyTerminalChange, removeTerminalView, terminalViews } from './terminalViews';
import { useVoice, VoiceButton } from './VoiceButton';
import { voiceTab } from './voicePlacement';

/**
 * Der Aufbau des Aufgaben-Tabs (Ticket 44): seine Ansicht und wie die Oberfläche sie ändert, dazu was die Übersicht zeigt
 * (Ticket 45) und was sie bearbeitet (Ticket 46).
 */
export interface TasksLayout {
  view: TasksView;
  /** Breite oder Einklappen des Claude-Fensters, Ansicht, Filter oder „Erledigte“ ändern; der Kern speichert es. */
  onChange(patch: Partial<TasksView>): void;
  /** Die Zeitleiste nach der Uhr der Oberfläche. */
  timeline: Timeline;
  /** Die Zeit, zu der die Zeitleiste gerechnet ist; für den Tag der Erledigung und vergangene Termine. */
  now: number;
  /** Uhrzeit für Termine und Fristen ohne Uhrzeit; aufgeklappt sind quittierte vergangene Termine gedämpft (Ticket 51). */
  reminderTime: string;
  /** Alle Listen, für Name und Farbe in den Zeilen. */
  lists: TaskList[];
  /** Alle Aufgaben, offene und erledigte; die Rückfrage zum Löschen einer Liste zählt sie. */
  tasks: Task[];
  /** „Allgemein“, die nach Liste zuerst steht. */
  generalListId: string | null;
  /** Abhaken, bearbeiten, löschen, Listen verwalten; der Kern meldet den neuen Stand mit `tasks`. */
  actions: TaskActions;
  /** Aufgeklappte Aufgabe und Scroll-Lage, die einen Tab-Wechsel überstehen. */
  overview: TasksOverview;
}

interface TerminalAreaProps {
  /** Der Rechner, zu dem die Tabs gehören (Ticket 60): Die Ansichten zeigen seine Shells und schicken ihm Eingaben. */
  computer: Computer;
  tabs: TabSnapshot[];
  activeTabId: string | null;
  /** Schriftgrösse aller Terminals. */
  fontSize: number;
  /**
   * Der aktive Tab ist der Aufgaben-Tab (Ticket 44): links die Übersicht, rechts sein Terminal, getrennt durch eine
   * ziehbare Linie. `null` bei jedem anderen Tab.
   */
  tasks: TasksLayout | null;
  /**
   * Das Fenster zeigt gerade einen anderen Rechner (Ticket 65): Die Fläche bleibt mit allen Ansichten bestehen und wird
   * nur verdeckt. Ohne Fläche behalten die Ansichten Inhalt und Grösse und bekommen weiter Ausgabe; wieder sichtbar,
   * passen sie sich an.
   */
  hidden?: boolean;
  /**
   * Ein Gast steuert diesen Rechner (Ticket 67): der Balken über dem Terminal („Wird von Notebook gesteuert“), nie im
   * Aufgaben-Tab. Die Ansichten folgen seiner Grösse und schicken nichts ans Programm, ausser der des Aufgaben-Tabs.
   */
  watched?: { bar: ControlBarContent; onReclaim(): void } | null;
  /** Einstellung „Sprach-Knopf in Claude-Tabs“ (Ticket 81); ohne Angabe gibt es ihn nicht. */
  voiceButton?: boolean;
  /** „Taste für die Aufnahme“ (Ticket 83); leer ohne. */
  voiceKey?: string;
}

/**
 * Terminal-Fläche als Karte: ein xterm.js pro Tab, alle übereinander. Inaktive Ansichten werden
 * ausgeblendet, nicht zerstört, damit Inhalt und laufende Programme erhalten bleiben. Ein pausierter
 * Claude-Tab bekommt seine Ansicht erst, wenn er angezeigt wird: Dann setzt der Kern seine Session fort.
 *
 * Im Aufgaben-Tab (Ticket 44) steht links die Übersicht, und die Karte mit dem Stapel wird schmaler; eingeklappt bleibt
 * von ihr ein schmaler Streifen zum Aufklappen. Der Stapel bleibt dabei dasselbe Element mit denselben Ansichten: In
 * einem eigenen Teilbaum baute React die Ansicht neu auf, und ihr Inhalt ginge verloren. Ändert sich so die Breite der
 * Karte, passt sich die Ansicht über den Grössenbeobachter des Stapels an.
 *
 * Links neben Claudes Eingabe steht in Claude-Tabs der Sprach-Knopf (Ticket 81). Für ihn rückt die Ansicht des Tabs nach
 * rechts (Klasse `voiced`), in den Platz, den der FitAddon dort für den ausgeblendeten Scrollbalken frei lässt; Breite und
 * Spalten bleiben gleich.
 */
export function TerminalArea({
  computer,
  tabs,
  activeTabId,
  fontSize,
  tasks,
  hidden = false,
  watched = null,
  voiceButton = false,
  voiceKey = '',
}: TerminalAreaProps) {
  const areaRef = useRef<HTMLElement>(null);
  const stackRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const voice = useVoice(computer);
  const activeRef = useRef(activeTabId);
  activeRef.current = activeTabId;
  /** Der Anteil des Claude-Fensters, solange die Trennlinie gezogen wird; danach gilt die gespeicherte Ansicht. */
  const [dragWidth, setDragWidth] = useState<number | null>(null);

  // Ändert sich die Grösse der Fläche, passt sich die sichtbare Ansicht an; verdeckte beim Anzeigen.
  useEffect(() => {
    const stack = stackRef.current;
    if (!stack) return;
    const observer = new ResizeObserver(() => {
      if (activeRef.current) terminalViews(computer).get(activeRef.current)?.fit();
    });
    observer.observe(stack);
    return () => observer.disconnect();
  }, [computer]);

  const collapsed = tasks !== null && tasks.view.claudeCollapsed;
  const claudeWidth = dragWidth ?? tasks?.view.claudeWidth ?? TASKS_CLAUDE_WIDTH.default;

  // Wieder aufgeklappt: Die Ansicht hat ihre Fläche zurück, passt sich an und bekommt den Fokus. Eingeklappt behält sie
  // ihre Grösse (`TerminalView.fit`). In beiden Fällen werten die Hinweise die Lage der Eingabe neu aus.
  const wasCollapsed = useRef(collapsed);
  useLayoutEffect(() => {
    if (wasCollapsed.current === collapsed) return;
    wasCollapsed.current = collapsed;
    const id = activeRef.current;
    if (!id) return;
    if (!collapsed) terminalViews(computer).get(id)?.show();
    notifyTerminalChange(computer, id);
  }, [computer, collapsed]);

  // Wieder sichtbar: Jede Ansicht passt sich der Fläche an (die Schrift kann sich inzwischen geändert haben), die aktive
  // bekommt den Fokus.
  const wasHidden = useRef(hidden);
  useLayoutEffect(() => {
    if (wasHidden.current === hidden) return;
    wasHidden.current = hidden;
    if (hidden) return;
    for (const view of terminalViews(computer).values()) view.fit();
    const id = activeRef.current;
    if (id) terminalViews(computer).get(id)?.show();
  }, [computer, hidden]);

  const areaClass = ['terminal-area', tasks && 'tasks', collapsed && 'collapsed', hidden && 'hidden']
    .filter(Boolean)
    .join(' ');
  const areaStyle = tasks ? ({ '--claude-width': `${claudeWidth * 100}%` } as CSSProperties) : undefined;
  const voiceScope = { enabled: voiceButton, remote: computer.remote, watched: watched !== null };
  const activeTab = tabs.find((t) => t.id === activeTabId);
  const voiceAt = voiceTab(activeTab, { ...voiceScope, hidden: hidden || collapsed });

  return (
    <main ref={areaRef} className={areaClass} style={areaStyle}>
      {/* Übersicht und Trennlinie stehen vor der Karte; die Karte behält so ihren Platz unter den Kindern. */}
      {tasks && (
        <TasksPanel
          layout={tasks}
          claudeCollapsed={collapsed}
          onToggleClaude={() => tasks.onChange({ claudeCollapsed: !collapsed })}
        />
      )}
      {tasks && !collapsed && (
        <TasksSplitter
          areaRef={areaRef}
          width={claudeWidth}
          onDrag={setDragWidth}
          onDone={(width) => {
            setDragWidth(null);
            if (width !== null) tasks.onChange({ claudeWidth: width });
          }}
        />
      )}
      <div ref={cardRef} className={watched && !tasks ? 'terminal-card watched' : 'terminal-card'}>
        {/* Zuschauen (Ticket 67): Der Aufgaben-Tab gehört immer dem eigenen Rechner und hat keinen Balken. */}
        {watched && !tasks && <ControlBar content={watched.bar} onClick={watched.onReclaim} />}
        <div className="terminal-stack" ref={stackRef}>
          {tabs
            .filter((tab) => !tab.paused)
            .map((tab) => (
              <TerminalPane
                key={tab.id}
                computer={computer}
                tabId={tab.id}
                active={tab.id === activeTabId}
                claude={tab.kind === 'claude'}
                voiced={voiceTab(tab, { ...voiceScope, hidden: false }) !== null}
                exited={tab.process === 'exited'}
                fontSize={fontSize}
                pinned={tab.special !== undefined}
                following={watched !== null}
              />
            ))}
        </div>
        {/* Nach dem Stapel: Beim ersten Messen gibt es die Ansicht des Tabs schon. */}
        {voiceAt && (
          <VoiceButton
            key={voiceAt.id}
            computer={computer}
            tab={voiceAt}
            voice={voice}
            voiceKey={voiceKey}
            cardRef={cardRef}
          />
        )}
        {tabs.length === 0 && (
          <div className="empty-state">
            <p>Kein Terminal offen.</p>
            <button className="btn primary" onClick={() => computer.send({ type: 'createTab' })}>
              Neues Terminal
            </button>
          </div>
        )}
        {collapsed && (
          <button
            className="claude-strip"
            aria-label="Claude aufklappen"
            title="Claude aufklappen"
            onClick={() => tasks.onChange({ claudeCollapsed: false })}
          >
            <PanelOpenIcon />
            <span className="claude-strip-label">Claude</span>
          </button>
        )}
      </div>
    </main>
  );
}

interface TerminalPaneProps {
  computer: Computer;
  tabId: string;
  active: boolean;
  /**
   * Ein Claude-Tab, auch der Claude im Aufgaben-Tab (Ticket 58): Am Host steht die Klasse `claude`, die den Scrollbalken
   * ausblendet. Sie folgt der Art des Tabs; die Ansicht bleibt dabei dieselbe.
   */
  claude: boolean;
  /**
   * Der Tab hat einen Sprach-Knopf (Ticket 81), auch wenn gerade keiner zu sehen ist: Beim Wechsel des Tabs und solange
   * Claude noch startet, springt so nichts.
   */
  voiced: boolean;
  exited: boolean;
  fontSize: number;
  /** Die Ansicht gehört immer dem eigenen Rechner (der Aufgaben-Tab). */
  pinned: boolean;
  /** Ein Gast steuert (Ticket 67): Die Ansicht folgt seiner Grösse. */
  following: boolean;
}

function TerminalPane({
  computer,
  tabId,
  active,
  claude,
  voiced,
  exited,
  fontSize,
  pinned,
  following,
}: TerminalPaneProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<TerminalView | null>(null);
  const fontSizeRef = useRef(fontSize);
  fontSizeRef.current = fontSize;
  const followingRef = useRef(following);
  followingRef.current = following;

  // Die Ansicht entsteht mit dem Tab und meldet sofort „bereit“; erst dann startet der Kern die Shell,
  // gleich in der Grösse, die zur eingestellten Schrift passt.
  useLayoutEffect(() => {
    const view = new TerminalView(computer, tabId, hostRef.current!, fontSizeRef.current, pinned);
    viewRef.current = view;
    addTerminalView(computer, tabId, view);
    view.setFollowing(followingRef.current);
    view.reportReady();
    return () => {
      removeTerminalView(computer, tabId);
      viewRef.current = null;
      view.dispose();
    };
  }, [computer, tabId]);

  useLayoutEffect(() => {
    viewRef.current?.setExited(exited);
  }, [exited]);

  // Wer steuert (Ticket 67); die Ereignisse des Kerns melden es den Ansichten auch selbst, vor allem, was danach kommt.
  useLayoutEffect(() => {
    viewRef.current?.setFollowing(following);
  }, [following]);

  useLayoutEffect(() => {
    if (active) viewRef.current?.show();
  }, [active]);

  // Alle Terminals zugleich, auch die verdeckten: Ihre Shells erfahren die neue Grösse sofort.
  useLayoutEffect(() => {
    viewRef.current?.setFontSize(fontSize);
  }, [fontSize]);

  return <div ref={hostRef} className={terminalHostClass(active, claude, voiced)} />;
}

/**
 * Die Klassen am Host einer Ansicht: `active` für den angezeigten Tab, `claude` für einen Claude-Tab (Ticket 58), `voiced`
 * für einen mit Sprach-Knopf (Ticket 81).
 */
export function terminalHostClass(active: boolean, claude: boolean, voiced = false): string {
  return ['terminal-host', active && 'active', claude && 'claude', voiced && 'voiced'].filter(Boolean).join(' ');
}
