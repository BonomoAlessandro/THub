// Breite der Seitenleiste am rechten Rand ziehen (Ticket 77, Nacharbeit nach dem Review), ohne React: Der Griff fängt
// den Zeiger, die Breite folgt der Maus, Loslassen übernimmt sie. Griff und Wurzel kommen von aussen, damit sich das
// Ziehen ohne Fenster prüfen lässt.

/** Der Griff am rechten Rand, wie das Ziehen ihn braucht: Zeiger fangen und Ereignisse hören. */
export interface ResizeGrip extends Pick<EventTarget, 'addEventListener' | 'removeEventListener'> {
  setPointerCapture(pointerId: number): void;
  releasePointerCapture(pointerId: number): void;
  hasPointerCapture(pointerId: number): boolean;
}

/** Die Wurzel des Dokuments: Solange gezogen wird, trägt sie `col-resize` (Zeiger, kein Markieren). */
export interface ResizeRoot {
  classList: { add(name: string): void; remove(name: string): void };
}

export interface ResizeHooks {
  /** Die Breite, solange gezogen wird; `null`, sobald es vorbei ist, auch nach einem Abbruch. */
  preview(width: number | null): void;
  /** Losgelassen: die neue Breite zum Speichern. */
  commit(width: number): void;
  /**
   * Das Ziehen mit der Maus ist vorbei, losgelassen oder vom Browser abgebrochen. Hat der Griff dabei den Fokus
   * bekommen, gehört er wieder dem Terminal; sonst gingen getippte Zeichen und die Pfeiltasten an den Griff.
   */
  release(): void;
}

/** Klasse an der Wurzel, solange gezogen wird. */
export const RESIZING_CLASS = 'col-resize';

/**
 * Beginnt das Ziehen am Griff mit dem Zeiger `pointerId`. `widthAt` rechnet aus der Lage der Maus (`clientX`) die
 * Breite. Liefert den Abbruch, etwa wenn die Seitenleiste während des Ziehens ausgehängt wird: Dann bekommt der Griff
 * kein `lostpointercapture` mehr, und ohne Abbruch blieben `col-resize` an der Wurzel und die Listener. Der Abbruch
 * übernimmt keine Breite und rührt den Fokus nicht an. `null`, wenn sich der Zeiger nicht fangen liess.
 */
export function startResize(
  grip: ResizeGrip,
  root: ResizeRoot,
  pointerId: number,
  widthAt: (clientX: number) => number,
  hooks: ResizeHooks,
): (() => void) | null {
  try {
    grip.setPointerCapture(pointerId);
  } catch {
    return null;
  }
  let finished = false;
  const onMove = (ev: Event) => {
    const e = ev as PointerEvent;
    if (e.pointerId === pointerId) hooks.preview(widthAt(e.clientX));
  };
  const onUp = (ev: Event) => {
    const e = ev as PointerEvent;
    if (e.pointerId === pointerId) finish(widthAt(e.clientX), true);
  };
  const onCancel = () => finish(null, true);
  const finish = (width: number | null, byPointer: boolean) => {
    if (finished) return;
    finished = true;
    grip.removeEventListener('pointermove', onMove);
    grip.removeEventListener('pointerup', onUp);
    grip.removeEventListener('pointercancel', onCancel);
    grip.removeEventListener('lostpointercapture', onCancel);
    try {
      if (grip.hasPointerCapture(pointerId)) grip.releasePointerCapture(pointerId);
    } catch {
      // Ausgehängt oder schon losgelassen: nichts mehr zu lösen.
    }
    root.classList.remove(RESIZING_CLASS);
    hooks.preview(null);
    if (width !== null) hooks.commit(width);
    if (byPointer) hooks.release();
  };
  grip.addEventListener('pointermove', onMove);
  grip.addEventListener('pointerup', onUp);
  grip.addEventListener('pointercancel', onCancel);
  grip.addEventListener('lostpointercapture', onCancel);
  root.classList.add(RESIZING_CLASS);
  return () => finish(null, false);
}
