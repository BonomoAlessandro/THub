import { PanelCloseIcon, PanelOpenIcon } from '../icons';

interface TasksPanelProps {
  /** Das Claude-Fenster rechts ist eingeklappt. */
  claudeCollapsed: boolean;
  /** Klappt das Claude-Fenster ein bzw. auf. */
  onToggleClaude(): void;
}

/**
 * Die linke Seite des Aufgaben-Tabs (Ticket 44): die Fläche der Übersicht. Bis Ticket 45 steht darin nur die Kopfzeile
 * „Aufgaben“ mit dem Knopf, der das Claude-Fenster rechts ein- und aufklappt.
 */
export function TasksPanel({ claudeCollapsed, onToggleClaude }: TasksPanelProps) {
  const label = claudeCollapsed ? 'Claude aufklappen' : 'Claude einklappen';
  return (
    <section className="tasks-panel" aria-label="Aufgaben">
      <header className="tasks-head">
        <h2>Aufgaben</h2>
        <button
          className="icon-btn"
          aria-label={label}
          aria-expanded={!claudeCollapsed}
          title={label}
          onClick={onToggleClaude}
        >
          {claudeCollapsed ? <PanelOpenIcon /> : <PanelCloseIcon />}
        </button>
      </header>
    </section>
  );
}
