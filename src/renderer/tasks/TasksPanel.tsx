import { useLayoutEffect, useMemo, useRef } from 'react';
import { PanelCloseIcon, PanelOpenIcon } from '../icons';
import type { TasksLayout } from '../terminal/TerminalArea';
import { activeFilter, listView, sortedLists } from './overviewGroups';
import type { TaskEditing } from './TaskDetails';
import { TasksByList } from './TasksByList';
import { TasksTimeline } from './TasksTimeline';
import { TasksToolbar } from './TasksToolbar';

interface TasksPanelProps {
  /** Was die Übersicht zeigt und was sie an den Kern schickt. */
  layout: TasksLayout;
  /** Das Claude-Fenster rechts ist eingeklappt. */
  claudeCollapsed: boolean;
  /** Klappt das Claude-Fenster ein bzw. auf. */
  onToggleClaude(): void;
}

/**
 * Die linke Seite des Aufgaben-Tabs: die Übersicht. Oben die Kopfzeile „Aufgaben“ mit Filter, Ansicht und „Erledigte“
 * (Ticket 46) und dem Knopf, der das Claude-Fenster rechts ein- und aufklappt (Ticket 44). Darunter die Zeitleiste
 * (Ticket 45) oder die Listen (Ticket 46), die allein scrollen. Aufgeklappte Aufgabe und Scroll-Lage liegen in App.tsx,
 * weil die Übersicht beim Tab-Wechsel verschwindet.
 */
export function TasksPanel({ layout, claudeCollapsed, onToggleClaude }: TasksPanelProps) {
  const { view, timeline, now, reminderTime, lists, tasks, generalListId, actions, overview } = layout;
  const label = claudeCollapsed ? 'Claude aufklappen' : 'Claude einklappen';
  const bodyRef = useRef<HTMLDivElement>(null);
  const filter = activeFilter(view.filter, lists);
  const sorted = useMemo(() => sortedLists(lists, generalListId), [lists, generalListId]);
  const edit: TaskEditing = {
    lists: sorted,
    now,
    reminderTime,
    onUpdate: actions.update,
    onDelete: (taskId) => {
      overview.collapse();
      actions.delete(taskId);
    },
  };
  const rows = { expandedTaskId: overview.expandedTaskId, onToggle: overview.toggle, edit };

  // Nach einem Tab-Wechsel steht die Übersicht wieder, wo sie war.
  const { scrollTop, reveal, revealed } = overview;
  useLayoutEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = scrollTop.current;
  }, [scrollTop]);
  // Eine eben aufgeklappte Aufgabe (auch von aussen, Ticket 47) kommt ganz in den sichtbaren Bereich.
  useLayoutEffect(() => {
    if (!reveal) return;
    const row = bodyRef.current?.querySelector(`[data-task-id="${CSS.escape(reveal)}"]`);
    row?.scrollIntoView({ block: 'nearest' });
    revealed();
  }, [reveal, revealed]);

  return (
    <section className="tasks-panel" aria-label="Aufgaben">
      <header className="tasks-head">
        <h2>Aufgaben</h2>
        <TasksToolbar view={view} lists={lists} generalListId={generalListId} onChange={layout.onChange} />
        <button
          className="icon-btn tasks-collapse"
          aria-label={label}
          aria-expanded={!claudeCollapsed}
          title={label}
          onClick={onToggleClaude}
        >
          {claudeCollapsed ? <PanelOpenIcon /> : <PanelCloseIcon />}
        </button>
      </header>
      <div
        className="tasks-body"
        ref={bodyRef}
        onScroll={(e) => {
          scrollTop.current = e.currentTarget.scrollTop;
        }}
      >
        {view.groupBy === 'list' && lists.length > 0 ? (
          <TasksByList
            groups={listView(timeline, lists, generalListId, filter, view.showDone)}
            lists={lists}
            tasks={tasks}
            now={now}
            onSetDone={actions.setDone}
            manage={actions}
            {...rows}
          />
        ) : (
          <TasksTimeline
            timeline={timeline}
            lists={lists}
            onSetDone={actions.setDone}
            filter={filter}
            showDone={view.showDone}
            now={now}
            {...rows}
          />
        )}
      </div>
    </section>
  );
}
