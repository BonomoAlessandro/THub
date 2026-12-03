import { useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react';
import { reminderAt } from '../../shared/reminders';
import { DEFAULT_REMINDER_TIME, formatMoment, isTaskDate } from '../../shared/taskDates';
import type { Task, TaskList } from '../../shared/tasks';
import type { TaskEdit } from '../../shared/types';
import { TrashIcon } from '../icons';
import { changedTermine, termineRows } from './termineRows';

/** Was die aufgeklappte Aufgabe zum Bearbeiten braucht (Ticket 46). */
export interface TaskEditing {
  /** Die Listen zur Auswahl, in der Reihenfolge der Übersicht (`sortedLists`). */
  lists: TaskList[];
  /** Schickt eine Änderung an den Kern; er meldet den neuen Stand mit `tasks`. */
  onUpdate(taskId: string, change: TaskEdit): void;
  /** Löscht die Aufgabe ohne Rückfrage; der Kern zeigt den Hinweis mit „Rückgängig“. */
  onDelete(taskId: string): void;
  /** Jetzt, für vergangene Termine (Ticket 51); ohne Angabe die Zeit beim Zeichnen. */
  now?: number;
  /** Uhrzeit für Termine ohne Uhrzeit, für vergangene Termine; ohne Angabe 09:00. */
  reminderTime?: string;
}

interface TaskDetailsProps extends TaskEditing {
  task: Task;
  /** Kennung des Elements, auf die der Titel der Zeile mit `aria-controls` zeigt. */
  id: string;
}

/**
 * Die aufgeklappte Aufgabe (Ticket 46): Titel, Notiz, Termine und Frist (je Datum mit optionaler Uhrzeit und
 * „Entfernen“), Liste, „Erfasst am“, gegebenenfalls „Erledigt am“, und das Symbol zum Löschen. Neue Aufgaben und Listen
 * entstehen nur über Claude. Texte gelten beim Verlassen des Felds oder mit Enter, Escape nimmt die Eingabe zurück;
 * Liste und „Entfernen“ gelten sofort. So springt eine Aufgabe nicht mitten im Tippen in eine andere Gruppe.
 * Ticket 51: Jeder Termin ist eine eigene Zeile, „+ Termin“ fügt eine an.
 */
export function TaskDetails({ task, id, lists, onUpdate, onDelete, now, reminderTime }: TaskDetailsProps) {
  const update = (change: TaskEdit) => onUpdate(task.id, change);
  const at = now ?? Date.now();
  const time = reminderTime ?? DEFAULT_REMINDER_TIME;
  // Gedämpft: Termine, deren Erinnerung quittiert ist und deren Zeitpunkt vorbei ist.
  const past = task.termine.filter((v) => task.acknowledged.termine.includes(v) && (reminderAt(v, time) ?? 0) <= at);
  return (
    <div className="task-details" id={id}>
      <span className="task-field-label">Titel</span>
      <TextField
        value={task.title}
        label="Titel"
        trim
        // Ein leerer Titel ist nicht erlaubt; der alte bleibt.
        onCommit={(title) => title !== '' && (update({ title }), true)}
      />
      <span className="task-field-label">Notiz</span>
      <TextField value={task.note} label="Notiz" multiline onCommit={(note) => (update({ note }), true)} />
      <span className="task-field-label">{task.termine.length > 1 ? 'Termine' : 'Termin'}</span>
      <TermineField termine={task.termine} past={past} onCommit={(termine) => update({ termine })} />
      <span className="task-field-label">Frist</span>
      <DateField label="Frist" value={task.frist} onCommit={(frist) => update({ frist })} />
      <span className="task-field-label">Liste</span>
      <div className="task-field">
        <select
          className="select task-list-select"
          aria-label="Liste"
          value={task.listId}
          onChange={(e) => update({ listId: e.target.value })}
        >
          {lists.map((list) => (
            <option key={list.id} value={list.id}>
              {list.name}
            </option>
          ))}
        </select>
      </div>
      <div className="task-details-foot">
        <span>Erfasst am {formatMoment(task.createdAt)}</span>
        {task.doneAt !== null && <span>Erledigt am {formatMoment(task.doneAt)}</span>}
        <button
          type="button"
          className="icon-btn task-delete"
          aria-label="Aufgabe löschen"
          title="Aufgabe löschen"
          // Die Zeile verschwindet gleich; der Fokus bleibt, wo er war.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onDelete(task.id)}
        >
          <TrashIcon />
        </button>
      </div>
    </div>
  );
}

interface TextFieldProps {
  value: string;
  label: string;
  /** Mehrzeilig (Notiz): Enter macht eine neue Zeile, gespeichert wird beim Verlassen. */
  multiline?: boolean;
  /** Ohne Leerzeichen am Rand übernehmen (Titel). */
  trim?: boolean;
  /** Übernimmt den Text; `false` heisst abgelehnt, dann steht wieder der bisherige Wert da. */
  onCommit(value: string): boolean;
}

/** Ein Textfeld mit eigenem Entwurf: Was Claude inzwischen ändert, erscheint, solange man nicht darin tippt. */
function TextField({ value, label, multiline = false, trim = false, onCommit }: TextFieldProps) {
  const [draft, setDraft] = useState(value);
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  useEffect(() => {
    if (document.activeElement !== ref.current) setDraft(value);
  }, [value]);

  const commit = () => {
    const next = trim ? draft.trim() : draft;
    setDraft(next !== value && onCommit(next) ? next : value);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      setDraft(value);
    } else if (e.key === 'Enter' && !multiline) {
      e.preventDefault();
      commit();
    }
  };
  const props = {
    ref,
    className: multiline ? 'task-input task-note' : 'task-input',
    'aria-label': label,
    value: draft,
    onChange: (e: { target: { value: string } }) => setDraft(e.target.value),
    onBlur: commit,
    onKeyDown,
  };
  return <div className="task-field">{multiline ? <textarea rows={2} {...props} /> : <input type="text" {...props} />}</div>;
}

interface TermineFieldProps {
  /** Die Termine der Aufgabe, sortiert. */
  termine: string[];
  /** Quittierte vergangene Termine; sie stehen gedämpft da. */
  past: string[];
  /** Die vollständige neue Liste; kommt nur, wenn sich etwas ändert. */
  onCommit(termine: string[]): void;
}

/**
 * Die Termine einer Aufgabe (Ticket 51): jeder eine Zeile mit Datum, Uhrzeit und „Entfernen“, wie das Feld der Frist.
 * Ohne Termin steht eine leere Zeile da. „+ Termin“ fügt eine leere Zeile an und setzt den Fokus in ihr Datum; eine
 * Zeile ohne Datum fällt beim Verlassen ohne Änderung weg. Ab `MAX_TERMINE` fehlt der Knopf. Jede Änderung schickt die
 * ganze neue Liste; der Kern sortiert sie. Gilt sie mit Enter, bleibt der Fokus in der Zeile des neuen Werts, auch wenn
 * sie dabei an eine andere Stelle rückt. Zeilen und Listen rechnet `termineRows.ts`.
 */
function TermineField({ termine, past, onCommit }: TermineFieldProps) {
  const [adding, setAdding] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  /** Nach einer Änderung mit Enter: der neue Wert, in dessen Zeile der Fokus gehört, sobald sie da ist. */
  const focusAfter = useRef<string | null>(null);
  const key = termine.join('|');
  useLayoutEffect(() => {
    const value = focusAfter.current;
    focusAfter.current = null;
    if (value === null) return;
    const row = [...(ref.current?.querySelectorAll<HTMLElement>('.task-date') ?? [])].find((r) => r.dataset.termin === value);
    row?.querySelector<HTMLInputElement>('input[type="date"]')?.focus();
  }, [key]);

  /** Eine Zeile gilt: von ihrem bisherigen Termin `from` (leere Zeile `null`) zu `to` (entfernt `null`). */
  const commit = (from: string | null, to: string | null) => {
    const next = changedTermine(termine, from, to);
    if (next === null) return;
    focusAfter.current = to !== null && ref.current?.contains(document.activeElement) ? to : null;
    onCommit(next);
  };
  const { rows, canAdd } = termineRows(termine, past, adding);
  return (
    <div className="task-termine" ref={ref}>
      {rows.map((row) =>
        row.value === null ? (
          <DateField
            key={row.key}
            label={row.label}
            value={null}
            autoFocus={adding}
            onCommit={(next) => {
              setAdding(false);
              commit(null, next);
            }}
            onLeaveEmpty={() => setAdding(false)}
          />
        ) : (
          <DateField
            key={row.key}
            label={row.label}
            value={row.value}
            past={row.past}
            onCommit={(next) => commit(row.value, next)}
          />
        ),
      )}
      {canAdd && (
        <button type="button" className="task-add" onClick={() => setAdding(true)}>
          + Termin
        </button>
      )}
    </div>
  );
}

interface DateFieldProps {
  /** „Termin“, „Termin 2“ oder „Frist“, für die Beschriftung der Felder. */
  label: string;
  /** `JJJJ-MM-TT` oder `JJJJ-MM-TTTHH:MM`, ohne Wert `null`. */
  value: string | null;
  /** Der neue Wert; `null` entfernt ihn. Kommt nur, wenn er sich ändert. */
  onCommit(value: string | null): void;
  /** Ein quittierter vergangener Termin: gedämpft, aber änderbar (Ticket 51). */
  past?: boolean;
  /** Beim Erscheinen den Fokus ins Datum setzen („+ Termin“). */
  autoFocus?: boolean;
  /** Der Fokus verlässt die Zeile, und sie hat weder Wert noch Datum. */
  onLeaveEmpty?(): void;
}

/**
 * Datum mit optionaler Uhrzeit und „Entfernen“. Übernommen wird, wenn der Fokus Datum und Uhrzeit verlässt oder mit
 * Enter; ohne Datum gibt es keine Uhrzeit, und ein geleertes Datum entfernt den Wert.
 */
function DateField({ label, value, onCommit, past = false, autoFocus = false, onLeaveEmpty }: DateFieldProps) {
  const [date, time] = splitTaskDate(value);
  const [draft, setDraft] = useState({ date, time });
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current?.contains(document.activeElement)) setDraft({ date, time });
  }, [date, time]);
  // Nur beim Erscheinen.
  useEffect(() => {
    if (autoFocus) ref.current?.querySelector<HTMLInputElement>('input[type="date"]')?.focus();
  }, []);

  const commit = () => {
    const next = joinTaskDate(draft.date, draft.time);
    if (next === value) {
      if (next === null) onLeaveEmpty?.();
      return;
    }
    if (next === null || isTaskDate(next)) onCommit(next);
    else setDraft({ date, time });
  };
  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (!ref.current?.contains(e.relatedTarget as Node | null)) commit();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commit();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setDraft({ date, time });
    }
  };

  return (
    <div
      className={past ? 'task-field task-date past' : 'task-field task-date'}
      ref={ref}
      onBlur={onBlur}
      data-termin={value ?? undefined}
    >
      <input
        type="date"
        className="task-input"
        aria-label={`${label}, Datum`}
        value={draft.date}
        onChange={(e) => setDraft((d) => ({ ...d, date: e.target.value }))}
        onKeyDown={onKeyDown}
      />
      <input
        type="time"
        className="task-input"
        aria-label={`${label}, Uhrzeit`}
        disabled={draft.date === ''}
        value={draft.time}
        onChange={(e) => setDraft((d) => ({ ...d, time: e.target.value }))}
        onKeyDown={onKeyDown}
      />
      {value !== null && (
        <button
          type="button"
          className="task-remove"
          aria-label={`${label} entfernen`}
          // Der Fokus bleibt, wo er war. Sonst verliesse ihn beim Drücken eine leere Zeile aus „+ Termin“, sie verschwände,
          // alles darunter rückte hoch, und das Loslassen träfe „Entfernen“ der Frist nicht mehr.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setDraft({ date: '', time: '' });
            onCommit(null);
          }}
        >
          Entfernen
        </button>
      )}
    </div>
  );
}

/** „2026-12-03T09:00“ → Datum und Uhrzeit für die Felder; ohne Wert oder Uhrzeit leer. */
function splitTaskDate(value: string | null): [string, string] {
  if (value === null) return ['', ''];
  const [date, time = ''] = value.split('T');
  return [date, time];
}

/** Datum und Uhrzeit aus den Feldern → Termin oder Frist; ohne Datum `null`. */
function joinTaskDate(date: string, time: string): string | null {
  if (date === '') return null;
  return time === '' ? date : `${date}T${time}`;
}
