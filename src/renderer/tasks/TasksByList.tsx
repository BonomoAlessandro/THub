import { useLayoutEffect, useRef, useState } from 'react';
import { LIST_COLORS, type ListColor, type Task, type TaskList } from '../../shared/tasks';
import { MoreIcon, PencilIcon, TrashIcon } from '../icons';
import { Dialog } from '../popup/Dialog';
import { Menu, type MenuEntry } from '../popup/Menu';
import type { ListGroup } from './overviewGroups';
import { DoneTaskRow, rowState, TaskRow, type RowOptions } from './TasksTimeline';
import {
  LIST_COLOR_NAMES,
  LIST_EMPTY,
  listColorVar,
  listDeleteQuestion,
  listRenameMessage,
} from './tasksOverview';

/** Was das Verwalten der Listen an den Kern schickt (Ticket 46); er meldet den neuen Stand mit `tasks`. */
export interface ListManaging {
  renameList(listId: string, name: string): void;
  recolorList(listId: string, color: ListColor): void;
  deleteList(listId: string): void;
}

interface TasksByListProps extends RowOptions {
  /** Die Listen der Ansicht mit ihren Aufgaben (`listView`). */
  groups: ListGroup[];
  /** Alle Listen, auch die weggefilterten: Ein neuer Name darf keiner anderen gehören. */
  lists: TaskList[];
  /** Alle Aufgaben, offene und erledigte: Die Rückfrage zum Löschen einer Liste zählt sie. */
  tasks: Task[];
  /** Jetzt, für den Tag der Erledigung. */
  now: number;
  onSetDone(taskId: string, done: boolean): void;
  manage: ListManaging;
}

/**
 * Die Übersicht nach Liste (Ticket 46): jede Liste eine Gruppe mit ihrer Farbe, „Allgemein“ zuerst, dann alphabetisch;
 * darin die offenen Aufgaben in der Reihenfolge der Zeitleiste und, eingeblendet, am Ende die Erledigten. Auch Listen
 * ohne offene Aufgaben stehen da, damit man sie verwalten kann: Am Kopf jeder Liste öffnet ein Menü „Umbenennen“ (im
 * Kopf selbst), „Farbe“ und „Löschen…“ (mit Rückfrage, ausser die Liste ist leer).
 */
export function TasksByList({ groups, lists, tasks, now, onSetDone, manage, ...rows }: TasksByListProps) {
  const [menu, setMenu] = useState<{ listId: string; anchor: HTMLElement } | null>(null);
  const [renaming, setRenaming] = useState<{ listId: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState<{ list: TaskList; question: string } | null>(null);
  /** Wo der Fokus vor dem Menü war (meist bei Claude rechts); dorthin kehrt er zurück. */
  const focusBefore = useRef<HTMLElement | null>(null);

  const restoreFocus = () => focusBefore.current?.focus({ preventScroll: true });
  const openMenu = (listId: string, anchor: HTMLElement) => {
    if (menu?.listId === listId) {
      setMenu(null);
      return;
    }
    focusBefore.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setMenu({ listId, anchor });
  };
  const remove = (list: TaskList) => {
    const question = listDeleteQuestion(list.name, tasks.filter((t) => t.listId === list.id).length);
    if (question) setDeleting({ list, question });
    else manage.deleteList(list.id);
  };
  const finishRename = (list: TaskList, how: RenameEnd) => {
    if (!renaming) return;
    const name = renaming.name.trim();
    const ok = listRenameMessage(lists, list.id, name) === null;
    // Ein vergebener Name bleibt nach Enter im Feld stehen, damit man ihn korrigieren kann. Leer, mit Escape oder beim
    // Verlassen mit einem vergebenen Namen bleibt der alte.
    if (how === 'enter' && !ok && name !== '') return;
    if (how !== 'escape' && ok && name !== list.name) manage.renameList(list.id, name);
    setRenaming(null);
  };
  const menuList = groups.find((g) => g.list.id === menu?.listId)?.list;

  return (
    <div className="task-timeline task-lists">
      {groups.map(({ list, entries, done }) => (
        <section key={list.id} className="task-group list-group" data-list-id={list.id} aria-label={list.name}>
          <ListHead
            list={list}
            openCount={entries.length}
            menuOpen={menu?.listId === list.id}
            onMenu={(anchor) => openMenu(list.id, anchor)}
            onStartRename={() => setRenaming({ listId: list.id, name: list.name })}
            renaming={
              renaming?.listId === list.id
                ? {
                    name: renaming.name,
                    message: listRenameMessage(lists, list.id, renaming.name),
                    onChange: (name) => setRenaming({ listId: list.id, name }),
                    onDone: (how) => finishRename(list, how),
                  }
                : null
            }
          />
          {entries.length > 0 ? (
            <ul className="task-rows">
              {entries.map((entry) => (
                <TaskRow
                  key={entry.task.id}
                  entry={entry}
                  // Die Liste steht schon im Kopf; die Zeilen lassen sie weg.
                  list={undefined}
                  now={now}
                  onSetDone={onSetDone}
                  {...rowState(entry.task, rows)}
                />
              ))}
            </ul>
          ) : (
            <p className="list-empty">{LIST_EMPTY}</p>
          )}
          {done.length > 0 && (
            <>
              <h4 className="task-done-title">Erledigt</h4>
              <ul className="task-rows">
                {done.map((task) => (
                  <DoneTaskRow
                    key={task.id}
                    task={task}
                    list={undefined}
                    now={now}
                    onSetDone={onSetDone}
                    {...rowState(task, rows)}
                  />
                ))}
              </ul>
            </>
          )}
        </section>
      ))}
      {menu && menuList && (
        <Menu
          label={`Liste „${menuList.name}“`}
          anchor={menu.anchor}
          entries={listMenuEntries(menuList, {
            rename: () => setRenaming({ listId: menuList.id, name: menuList.name }),
            recolor: (color) => manage.recolorList(menuList.id, color),
            remove: () => remove(menuList),
          })}
          onClose={() => {
            setMenu(null);
            restoreFocus();
          }}
        />
      )}
      {deleting && (
        <Dialog
          title={deleting.question}
          onClose={() => {
            setDeleting(null);
            restoreFocus();
          }}
          actions={
            <>
              <button
                type="button"
                className="btn"
                data-autofocus
                onClick={() => {
                  setDeleting(null);
                  restoreFocus();
                }}
              >
                Abbrechen
              </button>
              <button
                type="button"
                className="btn danger"
                onClick={() => {
                  manage.deleteList(deleting.list.id);
                  setDeleting(null);
                  restoreFocus();
                }}
              >
                Löschen
              </button>
            </>
          }
        >
          <p>
            Gelöscht werden die Liste und alle ihre Aufgaben, offene und erledigte. Das lässt sich nicht rückgängig
            machen.
          </p>
        </Dialog>
      )}
    </div>
  );
}

/** Wie das Umbenennen endet: mit Enter, beim Verlassen des Felds oder mit Escape. */
export type RenameEnd = 'enter' | 'blur' | 'escape';

/** Was der Kopf einer Liste beim Umbenennen zeigt. */
export interface ListRenaming {
  /** Der Name im Feld. */
  name: string;
  /** Was das Feld sagt (etwa: Eine Liste „Post“ gibt es schon.); `null`, wenn der Name geht. */
  message: string | null;
  onChange(name: string): void;
  onDone(how: RenameEnd): void;
}

interface ListHeadProps {
  list: TaskList;
  /** Die Zahl der offenen Aufgaben; ohne steht keine Zahl da. */
  openCount: number;
  menuOpen: boolean;
  /** Der Knopf für das Menü wurde geklickt. */
  onMenu(anchor: HTMLElement): void;
  /** Doppelklick auf den Namen benennt um, wie bei Tabs. */
  onStartRename?(): void;
  /** Die Liste wird gerade umbenannt; `null` sonst. */
  renaming: ListRenaming | null;
}

/**
 * Der Kopf einer Liste: Punkt in ihrer Farbe, Name (beim Umbenennen ein Feld mit der Meldung darunter), die Zahl der
 * offenen Aufgaben und der Knopf für das Menü. Der Tooltip des Namens nennt den Ordner einer Projekt-Liste.
 */
export function ListHead({ list, openCount, menuOpen, onMenu, onStartRename, renaming }: ListHeadProps) {
  return (
    <div className="list-head">
      <span className="task-dot" style={{ background: listColorVar(list.color) }} />
      {renaming ? (
        <RenameField list={list} renaming={renaming} />
      ) : (
        <>
          <h3 className="list-name" title={list.folder} onDoubleClick={onStartRename}>
            {list.name}
          </h3>
          {openCount > 0 && <span className="list-count">{openCount}</span>}
          <button
            type="button"
            className="icon-btn list-menu-btn"
            aria-label={`Liste „${list.name}“ verwalten`}
            title="Liste verwalten"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            // Der Fokus bleibt, wo er war; das Menü übernimmt ihn und gibt ihn danach zurück.
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => onMenu(e.currentTarget)}
          >
            <MoreIcon />
          </button>
        </>
      )}
    </div>
  );
}

function RenameField({ list, renaming }: { list: TaskList; renaming: ListRenaming }) {
  const ref = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const errorId = `list-name-error-${list.id}`;
  return (
    <span className="list-rename">
      <input
        ref={ref}
        type="text"
        className="task-input list-name-input"
        aria-label="Name der Liste"
        aria-describedby={renaming.message ? errorId : undefined}
        aria-invalid={renaming.message !== null}
        value={renaming.name}
        onChange={(e) => renaming.onChange(e.target.value)}
        onBlur={() => renaming.onDone('blur')}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            renaming.onDone('enter');
          } else if (e.key === 'Escape') {
            e.preventDefault();
            renaming.onDone('escape');
          }
        }}
      />
      {renaming.message && (
        <span className="list-name-error" id={errorId}>
          {renaming.message}
        </span>
      )}
    </span>
  );
}

/** Die Einträge des Menüs am Kopf einer Liste: „Umbenennen“, die acht Farben (die gewählte mit Haken), „Löschen…“. */
export function listMenuEntries(
  list: TaskList,
  run: { rename(): void; recolor(color: ListColor): void; remove(): void },
): MenuEntry[] {
  return [
    { kind: 'item', label: 'Umbenennen', icon: <PencilIcon />, run: run.rename },
    { kind: 'separator' },
    { kind: 'header', label: 'Farbe' },
    ...LIST_COLORS.map(
      (color): MenuEntry => ({
        kind: 'item',
        label: LIST_COLOR_NAMES[color],
        icon: <span className="task-dot" style={{ background: listColorVar(color) }} />,
        checked: color === list.color,
        run: () => run.recolor(color),
      }),
    ),
    { kind: 'separator' },
    { kind: 'item', label: 'Löschen…', icon: <TrashIcon />, run: run.remove },
  ];
}
