import { useLayoutEffect, useRef, type KeyboardEvent } from 'react';

/** Was gerade umbenannt wird: ein Tab (auch einer in einer Gruppe) oder eine Gruppe (Ticket 36). */
export type RenameTarget = { kind: 'tab'; id: string } | { kind: 'group'; id: string };

interface RenameInputProps {
  initial: string;
  onFinish(name: string | null): void;
  /** Name des Felds für Screenreader. */
  label?: string;
}

/**
 * Der Name wird zum Eingabefeld: Enter übernimmt, Escape bricht ab, Verlassen übernimmt. In der Tab-Leiste wird der Tab
 * selbst zum Feld, am Gruppen-Tab der Name der Gruppe oder ihres gewählten Tabs (Ticket 36); in der Seitenleiste
 * (Ticket 77) die Zeile eines Tabs, die Kopfzeile einer Gruppe und auf Symbolbreite ein Feld rechts neben der Zeile.
 */
export function RenameInput({ initial, onFinish, label = 'Name des Tabs' }: RenameInputProps) {
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);

  useLayoutEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);

  const finish = (name: string | null) => {
    if (done.current) return;
    done.current = true;
    onFinish(name);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    e.stopPropagation();
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      finish(e.currentTarget.value);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      finish(null);
    }
  };

  return (
    <input
      ref={ref}
      className="tab-rename"
      defaultValue={initial}
      spellCheck={false}
      aria-label={label}
      onKeyDown={onKeyDown}
      onBlur={(e) => finish(e.currentTarget.value)}
      onDoubleClick={(e) => e.stopPropagation()}
    />
  );
}
