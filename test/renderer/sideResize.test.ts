import { describe, expect, it, vi } from 'vitest';
import { RESIZING_CLASS, startResize, type ResizeGrip } from '../../src/renderer/tabs/sidebar/sideResize';

// Breite der Seitenleiste am rechten Rand ziehen (Ticket 77, Nacharbeit nach dem Review), ohne Fenster: Der Griff ist
// ein EventTarget mit nachgemachtem Fangen des Zeigers, die Wurzel nur ihre Klassen.

/** Ein Griff, der den Zeiger fängt und Ereignisse hört; `listeners` zählt, wer gerade hört. */
function grip(options: { refuse?: boolean } = {}) {
  const target = new EventTarget();
  let captured: number | null = null;
  let listeners = 0;
  const g: ResizeGrip & { listeners(): number; fire(type: string, init?: { pointerId?: number; clientX?: number }): void } = {
    addEventListener: (type: string, cb: EventListenerOrEventListenerObject | null) => {
      listeners++;
      target.addEventListener(type, cb);
    },
    removeEventListener: (type: string, cb: EventListenerOrEventListenerObject | null) => {
      listeners--;
      target.removeEventListener(type, cb);
    },
    setPointerCapture: (id: number) => {
      if (options.refuse) throw new Error('Kein Zeiger');
      captured = id;
    },
    releasePointerCapture: () => {
      captured = null;
    },
    hasPointerCapture: (id: number) => captured === id,
    listeners: () => listeners,
    fire: (type, init = {}) => target.dispatchEvent(Object.assign(new Event(type), { pointerId: 1, clientX: 0, ...init })),
  };
  return g;
}

function root() {
  const names = new Set<string>();
  return { names, classList: { add: (n: string) => names.add(n), remove: (n: string) => names.delete(n) } };
}

function hooks() {
  return { preview: vi.fn(), commit: vi.fn(), release: vi.fn() };
}

/** Die Breite: Lage der Maus minus 10 px Rand. */
const widthAt = (x: number) => x - 10;

describe('Seitenleiste: Breite am rechten Rand ziehen', () => {
  it('folgt der Maus, Loslassen übernimmt die Breite, danach kein col-resize und keine Listener', () => {
    const g = grip();
    const r = root();
    const h = hooks();
    expect(startResize(g, r, 1, widthAt, h)).not.toBeNull();
    expect(r.names.has(RESIZING_CLASS)).toBe(true);
    g.fire('pointermove', { clientX: 300 });
    g.fire('pointermove', { pointerId: 2, clientX: 900 });
    expect(h.preview.mock.calls).toEqual([[290]]);
    g.fire('pointerup', { clientX: 310 });
    expect(h.commit).toHaveBeenCalledWith(300);
    expect(h.preview).toHaveBeenLastCalledWith(null);
    expect(r.names.has(RESIZING_CLASS)).toBe(false);
    expect(g.listeners()).toBe(0);
    expect(g.hasPointerCapture(1)).toBe(false);
  });

  it('nach dem Ziehen mit der Maus geht der Fokus ans Terminal zurück, auch nach einem Abbruch durch den Browser', () => {
    const up = hooks();
    startResize(grip(), root(), 1, widthAt, up);
    expect(up.release).not.toHaveBeenCalled();
    const g = grip();
    startResize(g, root(), 1, widthAt, up);
    g.fire('pointerup', { clientX: 200 });
    expect(up.release).toHaveBeenCalledTimes(1);

    const lost = hooks();
    const g2 = grip();
    startResize(g2, root(), 1, widthAt, lost);
    g2.fire('lostpointercapture');
    expect(lost.release).toHaveBeenCalledTimes(1);
    expect(lost.commit).not.toHaveBeenCalled();
  });

  it('Abbruch beim Aushängen: kein col-resize mehr, keine Listener, keine Breite, der Fokus bleibt', () => {
    const g = grip();
    const r = root();
    const h = hooks();
    const abort = startResize(g, r, 1, widthAt, h);
    g.fire('pointermove', { clientX: 300 });
    abort?.();
    expect(r.names.has(RESIZING_CLASS)).toBe(false);
    expect(g.listeners()).toBe(0);
    expect(h.preview).toHaveBeenLastCalledWith(null);
    expect(h.commit).not.toHaveBeenCalled();
    expect(h.release).not.toHaveBeenCalled();
    // Ein späteres Loslassen ändert nichts mehr, ein zweiter Abbruch auch nicht.
    g.fire('pointerup', { clientX: 400 });
    abort?.();
    expect(h.commit).not.toHaveBeenCalled();
    expect(h.preview).toHaveBeenCalledTimes(2);
  });

  it('lässt sich der Zeiger nicht fangen, beginnt nichts', () => {
    const g = grip({ refuse: true });
    const r = root();
    expect(startResize(g, r, 1, widthAt, hooks())).toBeNull();
    expect(r.names.size).toBe(0);
    expect(g.listeners()).toBe(0);
  });
});
