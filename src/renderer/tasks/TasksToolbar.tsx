import { useRef, useState } from 'react';
import type { TaskList } from '../../shared/tasks';
import type { TasksView } from '../../shared/types';
import { ChevronIcon } from '../icons';
import { Menu, type MenuEntry } from '../popup/Menu';
import { activeFilter, sortedLists } from './overviewGroups';
import { filterLabel, listColorVar } from './tasksOverview';

interface TasksToolbarProps {
  view: TasksView;
  /** Alle Listen, für den Filter. */
  lists: TaskList[];
  /** „Allgemein“, die im Filter zuerst steht. */
  generalListId: string | null;
  /** Ändert die Ansicht; der Kern speichert sie in `tasksView`. */
  onChange(patch: Partial<TasksView>): void;
}

/**
 * Die Einstellungen der Übersicht in ihrer Kopfzeile (Ticket 46): Filter „Liste: alle ▾“, Umschalter „Nach Zeit | Nach
 * Liste“ und Schalter „Erledigte“. Alle drei stehen in `tasksView` und überstehen einen Neustart. Ein Klick mit der Maus
 * lässt den Fokus, wo er ist (meist bei Claude rechts).
 */
export function TasksToolbar({ view, lists, generalListId, onChange }: TasksToolbarProps) {
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  /** Wo der Fokus vor dem Menü war; dorthin kehrt er zurück. */
  const focusBefore = useRef<HTMLElement | null>(null);
  const filter = activeFilter(view.filter, lists);
  const filtered = lists.find((l) => l.id === filter);
  const keepFocus = (e: { preventDefault(): void }) => e.preventDefault();

  return (
    <div className="tasks-tools">
      <button
        type="button"
        className="tasks-filter"
        title="Nur die Aufgaben einer Liste zeigen"
        aria-haspopup="menu"
        aria-expanded={menuAnchor !== null}
        onMouseDown={keepFocus}
        onClick={(e) => {
          if (menuAnchor) {
            setMenuAnchor(null);
            return;
          }
          focusBefore.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          setMenuAnchor(e.currentTarget);
        }}
      >
        {filtered && <span className="task-dot" style={{ background: listColorVar(filtered.color) }} />}
        <span className="tasks-filter-label">{filterLabel(filter, lists)}</span>
        <ChevronIcon />
      </button>
      <div className="seg tasks-groupby" role="group" aria-label="Ansicht">
        {(['time', 'list'] as const).map((groupBy) => (
          <button
            key={groupBy}
            type="button"
            className={view.groupBy === groupBy ? 'on' : undefined}
            aria-pressed={view.groupBy === groupBy}
            onMouseDown={keepFocus}
            onClick={() => onChange({ groupBy })}
          >
            {groupBy === 'time' ? 'Nach Zeit' : 'Nach Liste'}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="tasks-done"
        role="switch"
        aria-checked={view.showDone}
        title="Erledigte Aufgaben einblenden"
        onMouseDown={keepFocus}
        onClick={() => onChange({ showDone: !view.showDone })}
      >
        <span className={view.showDone ? 'switch sm on' : 'switch sm'} aria-hidden="true" />
        Erledigte
      </button>
      {menuAnchor && (
        <Menu
          label="Liste"
          anchor={menuAnchor}
          entries={filterMenuEntries(sortedLists(lists, generalListId), filter, (next) => onChange({ filter: next }))}
          onClose={() => {
            setMenuAnchor(null);
            focusBefore.current?.focus({ preventScroll: true });
          }}
        />
      )}
    </div>
  );
}

/** Die Einträge des Filters: „Alle Listen“, dann jede Liste mit ihrem Punkt; die gewählte mit Haken. */
function filterMenuEntries(lists: TaskList[], filter: string | null, choose: (filter: string | null) => void): MenuEntry[] {
  return [
    { kind: 'item', label: 'Alle Listen', checked: filter === null, run: () => choose(null) },
    { kind: 'separator' },
    ...lists.map(
      (list): MenuEntry => ({
        kind: 'item',
        label: list.name,
        icon: <span className="task-dot" style={{ background: listColorVar(list.color) }} />,
        checked: list.id === filter,
        run: () => choose(list.id),
      }),
    ),
  ];
}
