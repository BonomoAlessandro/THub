import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { folderOfInput, folderQuery } from '../../shared/folderInput';
import type { Computer } from '../../shared/types';
import { Dialog } from '../popup/Dialog';
import {
  answered,
  FOLDER_FIELD_DEBOUNCE_MS,
  fieldKey,
  fieldMessage,
  folderFieldTitle,
  FolderOpening,
  openField,
  typed,
  type FolderField,
} from './remoteFolder';

interface FolderFieldViewProps {
  hostName: string;
  field: FolderField;
  onChange(value: string): void;
  onKeyDown(event: KeyboardEvent<HTMLInputElement>): void;
  /** Ein Klick auf einen Vorschlag übernimmt ihn. */
  onPick(index: number): void;
  onOpen(): void;
  onCancel(): void;
}

/** Das Feld „Ordner auf Zuhause“ als Markup: Feld, Vorschläge, Meldung, Knöpfe. */
export function FolderFieldView({ hostName, field, onChange, onKeyDown, onPick, onOpen, onCancel }: FolderFieldViewProps) {
  const message = fieldMessage(field, hostName);
  return (
    <Dialog
      title={folderFieldTitle(hostName)}
      className="folder-field"
      onClose={onCancel}
      actions={
        <>
          <button type="button" className="btn" onClick={onCancel}>
            Abbrechen
          </button>
          <button type="button" className="btn primary" onClick={onOpen}>
            Öffnen
          </button>
        </>
      }
    >
      <input
        className="remote-input folder-field-input"
        aria-label={folderFieldTitle(hostName)}
        value={field.value}
        spellCheck={false}
        autoComplete="off"
        data-autofocus
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
      />
      {field.suggestions.length > 0 && (
        <ul className="folder-field-list" role="listbox" aria-label="Unterordner">
          {field.suggestions.map((name, index) => (
            <li
              key={name}
              role="option"
              aria-selected={index === field.selected}
              onMouseDown={(e) => {
                e.preventDefault();
                onPick(index);
              }}
            >
              {name}
            </li>
          ))}
        </ul>
      )}
      {message && <p className="folder-field-message">{message}</p>}
    </Dialog>
  );
}

interface FolderFieldDialogProps {
  /** Der entfernte Rechner; er liefert die Vorschläge (`suggestFolders`) und öffnet den Tab. */
  computer: Computer;
  /** Der Ordner des aktiven Tabs. */
  cwd: string;
  onClose(): void;
}

/**
 * „Ordner wählen …“ beim entfernten Rechner (Ticket 68): ein Feld mit Vorschlägen für Unterordner auf ihm, statt des
 * Ordner-Dialogs von Windows. Gefragt wird entprellt nach jeder Änderung; eine überholte Antwort zählt nicht.
 */
export function FolderFieldDialog({ computer, cwd, onClose }: FolderFieldDialogProps) {
  const [field, setField] = useState(() => openField(cwd));
  const asked = useRef(0);
  const suggest = computer.suggestFolders;

  useEffect(() => {
    const value = field.value;
    if (!suggest || !folderQuery(value)) return;
    const id = ++asked.current;
    const timer = setTimeout(() => {
      void suggest(value).then((result) => {
        if (asked.current === id) setField((current) => answered(current, value, result));
      });
    }, FOLDER_FIELD_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [field.value, suggest]);

  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  // Öffnet den Tab genau einmal; steht nicht fest, dass es den Ordner gibt, fragt es vorher noch einmal. Nach dem
  // Schliessen öffnet eine späte Antwort nichts mehr (Nacharbeit nach dem Review).
  const opening = useRef<FolderOpening | null>(null);
  opening.current ??= new FolderOpening(
    (folder) => {
      computer.send({ type: 'createTab', cwd: folder });
      closeRef.current();
    },
    (folder) => computer.suggestFolders?.(folder) ?? Promise.resolve(null),
    (folder) =>
      setField((current) => (folderOfInput(current.value) === folder ? { ...current, missing: true } : current)),
  );
  useEffect(() => () => opening.current?.close(), []);
  const cancel = (): void => {
    opening.current?.close();
    closeRef.current();
  };

  const run = (key: string, shift: boolean): boolean => {
    const result = fieldKey(field, key, shift);
    // Nur, was die Taste ändert: Ein Buchstabe ändert das Feld erst über `onChange`.
    if (result.field !== field) setField(result.field);
    if (result.cancel) cancel();
    if (result.open) opening.current?.open(result.open.folder, result.open.known);
    return result.handled;
  };

  return (
    <FolderFieldView
      hostName={computer.name}
      field={field}
      onChange={(value) => setField((current) => typed(current, value))}
      onKeyDown={(event) => {
        // Escape schliesst der Dialog selbst.
        if (event.key === 'Escape') return;
        if (run(event.key, event.shiftKey)) event.preventDefault();
      }}
      onPick={(index) => {
        const picked = fieldKey({ ...field, selected: index }, 'Tab');
        setField(picked.field);
      }}
      onOpen={() => run('Enter', false)}
      onCancel={cancel}
    />
  );
}
