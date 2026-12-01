import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react';
import { formatMoment, isTaskDate } from '../../shared/taskDates';
import type { Task, TaskList } from '../../shared/tasks';
import type { TaskEdit } from '../../shared/types';
import { TrashIcon } from '../icons';

/** Was die aufgeklappte Aufgabe zum Bearbeiten braucht (Ticket 46). */
export interface TaskEditing {
  /** Die Listen zur Auswahl, in der Reihenfolge der Übersicht (`sortedLists`). */
  lists: TaskList[];
  /** Schickt eine Änderung an den Kern; er meldet den neuen Stand mit `tasks`. */
  onUpdate(taskId: string, change: TaskEdit): void;
  /** Löscht die Aufgabe ohne Rückfrage; der Kern zeigt den Hinweis mit „Rückgängig“. */
  onDelete(taskId: string): void;
}

interface TaskDetailsProps extends TaskEditing {
  task: Task;
  /** Kennung des Elements, auf die der Titel der Zeile mit `aria-controls` zeigt. */
  id: string;
}

/**
 * Die aufgeklappte Aufgabe (Ticket 46): Titel, Notiz, Termin und Frist (je Datum mit optionaler Uhrzeit und
 * „Entfernen“), Liste, „Erfasst am“, gegebenenfalls „Erledigt am“, und das Symbol zum Löschen. Neue Aufgaben und Listen
 * entstehen nur über Claude. Texte gelten beim Verlassen des Felds oder mit Enter, Escape nimmt die Eingabe zurück;
 * Liste und „Entfernen“ gelten sofort. So springt eine Aufgabe nicht mitten im Tippen in eine andere Gruppe.
 */
export function TaskDetails({ task, id, lists, onUpdate, onDelete }: TaskDetailsProps) {
  const update = (change: TaskEdit) => onUpdate(task.id, change);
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
      <span className="task-field-label">Termin</span>
      <DateField label="Termin" value={task.termin} onCommit={(termin) => update({ termin })} />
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

interface DateFieldProps {
  /** „Termin“ oder „Frist“, für die Beschriftung der Felder. */
  label: string;
  /** `JJJJ-MM-TT` oder `JJJJ-MM-TTTHH:MM`, ohne Wert `null`. */
  value: string | null;
  /** Der neue Wert; `null` entfernt ihn. Kommt nur, wenn er sich ändert. */
  onCommit(value: string | null): void;
}

/**
 * Datum mit optionaler Uhrzeit und „Entfernen“. Übernommen wird, wenn der Fokus Datum und Uhrzeit verlässt oder mit
 * Enter; ohne Datum gibt es keine Uhrzeit, und ein geleertes Datum entfernt den Wert.
 */
function DateField({ label, value, onCommit }: DateFieldProps) {
  const [date, time] = splitTaskDate(value);
  const [draft, setDraft] = useState({ date, time });
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current?.contains(document.activeElement)) setDraft({ date, time });
  }, [date, time]);

  const commit = () => {
    const next = joinTaskDate(draft.date, draft.time);
    if (next === value) return;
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
    <div className="task-field task-date" ref={ref} onBlur={onBlur}>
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
