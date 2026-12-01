import { useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import { TASKS_CLAUDE_WIDTH } from '../../shared/types';
import { claudeWidthAt, type AreaSpan } from './tasksLayout';

/** So weit verschieben die Pfeiltasten die Trennlinie, als Anteil der Breite. */
const KEY_STEP = 0.05;

interface TasksSplitterProps {
  /** Die Fläche, die sich Übersicht und Claude teilen (`.terminal-area`); gemessen wird sie ohne ihren Rand. */
  areaRef: RefObject<HTMLElement | null>;
  /** Der angezeigte Anteil des Claude-Fensters. */
  width: number;
  /** Beim Ziehen: der Anteil an der Stelle der Maus, nur zur Anzeige. */
  onDrag(width: number): void;
  /** Losgelassen: der neue Anteil, zum Speichern; abgebrochen: `null`. */
  onDone(width: number | null): void;
}

/**
 * Die ziehbare Trennlinie zwischen Übersicht und Claude im Aufgaben-Tab (Ticket 44). Beim Ziehen folgt das Terminal der
 * Maus, gespeichert wird beim Loslassen. Mit dem Fokus verschieben die Pfeiltasten die Linie.
 */
export function TasksSplitter({ areaRef, width, onDrag, onDone }: TasksSplitterProps) {
  const [dragging, setDragging] = useState(false);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    const area = areaRef.current;
    if (!area || e.button !== 0 || !e.isPrimary) return;
    // Kein Markieren und kein Fokuswechsel: Das Terminal behält den Fokus.
    e.preventDefault();
    const el = e.currentTarget;
    const { pointerId } = e;
    try {
      el.setPointerCapture(pointerId);
    } catch {
      return;
    }
    const at = (x: number) => claudeWidthAt(x, contentSpan(area));
    let finished = false;
    const onMove = (ev: globalThis.PointerEvent) => {
      if (ev.pointerId === pointerId) onDrag(at(ev.clientX));
    };
    const finish = (width: number | null) => {
      if (finished) return;
      finished = true;
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onCancel);
      el.removeEventListener('lostpointercapture', onCancel);
      if (el.hasPointerCapture(pointerId)) el.releasePointerCapture(pointerId);
      document.documentElement.classList.remove('col-resize');
      setDragging(false);
      onDone(width);
    };
    const onUp = (ev: globalThis.PointerEvent) => {
      if (ev.pointerId === pointerId) finish(at(ev.clientX));
    };
    const onCancel = () => finish(null);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onCancel);
    el.addEventListener('lostpointercapture', onCancel);
    document.documentElement.classList.add('col-resize');
    setDragging(true);
  };

  // Pfeil links macht Claude breiter, Pfeil rechts schmaler: Die Linie wandert in Richtung des Pfeils.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowLeft' ? KEY_STEP : e.key === 'ArrowRight' ? -KEY_STEP : 0;
    if (step === 0) return;
    e.preventDefault();
    const next = Math.min(TASKS_CLAUDE_WIDTH.max, Math.max(TASKS_CLAUDE_WIDTH.min, width + step));
    onDone(Math.round(next * 1000) / 1000);
  };

  return (
    <div
      className={dragging ? 'tasks-split dragging' : 'tasks-split'}
      role="separator"
      aria-orientation="vertical"
      aria-label="Breite des Claude-Fensters"
      aria-valuemin={Math.round(TASKS_CLAUDE_WIDTH.min * 100)}
      aria-valuemax={Math.round(TASKS_CLAUDE_WIDTH.max * 100)}
      aria-valuenow={Math.round(width * 100)}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
    />
  );
}

/** Die waagrechte Lage der Fläche ohne ihren Rand (`padding`), im Fenster. */
function contentSpan(area: HTMLElement): AreaSpan {
  const box = area.getBoundingClientRect();
  const style = getComputedStyle(area);
  return { left: box.left + parseFloat(style.paddingLeft), right: box.right - parseFloat(style.paddingRight) };
}
