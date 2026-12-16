import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeComputer } from '../support/fakeComputer';

// Der DOM-Teil der Lage von Stapel und Spalte (`StackPlacer` in useStackPlacement.ts, Ticket 73, Nacharbeit nach dem
// Review), mit nachgemachtem Fenster und nachgemachten Elementen: wann er misst und was er an der Spalte oben setzt.
// `requestAnimationFrame` zeichnet nur auf; ein angemeldetes Bild läuft erst, wenn der Test es ausführt.

/** Ein nachgemachtes Element mit den Werten, die der Platzierer liest und setzt. */
class FakeElement {
  style: Record<string, string> = {};
  dataset: Record<string, string> = {};
  children: FakeElement[] = [];
  classList: { contains(name: string): boolean };
  offsetTop = 0;
  offsetHeight = 0;
  constructor(classes: string[] = []) {
    this.classList = { contains: (name) => classes.includes(name) };
  }
  get childElementCount(): number {
    return this.children.length;
  }
  get firstElementChild(): FakeElement | null {
    return this.children[0] ?? null;
  }
  get lastElementChild(): FakeElement | null {
    return this.children[this.children.length - 1] ?? null;
  }
  matches(): boolean {
    return false;
  }
}

/** Eine Karte bzw. Gruppe an dieser Stelle. */
function block(offsetTop: number, offsetHeight: number, classes: string[] = []): FakeElement {
  return Object.assign(new FakeElement(classes), { offsetTop, offsetHeight });
}

const frames: (() => void)[] = [];
const listeners = new Map<string, () => void>();
vi.stubGlobal('HTMLElement', FakeElement);
vi.stubGlobal('requestAnimationFrame', (callback: () => void) => frames.push(callback));
vi.stubGlobal('cancelAnimationFrame', () => undefined);
vi.stubGlobal('window', {
  innerHeight: 800,
  addEventListener: (type: string, listener: () => void) => listeners.set(type, listener),
  removeEventListener: (type: string) => listeners.delete(type),
});
vi.stubGlobal('document', {
  visibilityState: 'visible',
  documentElement: {},
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
  querySelector: () => null,
});
const CSS: Record<string, string> = { '--titlebar-h': '44px', '--toast-edge': '18px', '--dur': '180ms' };
vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: (name: string) => CSS[name] ?? '' }));

const { StackPlacer } = await import('../../src/renderer/toasts/useStackPlacement');
const { notifyTerminalChange } = await import('../../src/renderer/terminal/terminalViews');

const COMPUTER = fakeComputer('own');
const stops: (() => void)[] = [];
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
  frames.length = 0;
});

/** Ein Platzierer mit Stapel unten und Spalte oben, gestartet und mit dem Tab `t1` des eigenen Rechners. */
function setup({ bottomCards = 0, column = [block(18, 104)] }: { bottomCards?: number; column?: FakeElement[] } = {}) {
  const placer = new StackPlacer();
  stops.push(placer.start());
  const stack = new FakeElement();
  stack.children = Array.from({ length: bottomCards }, (_, i) => block(i * 110, 100));
  const top = new FakeElement();
  top.children = column;
  placer.placement.stack.ref(stack as unknown as HTMLDivElement);
  placer.placement.column.ref(top as unknown as HTMLDivElement);
  placer.showTab(COMPUTER, 't1');
  // Die Spalte ist gezeichnet: Ihre Höhe hat sich geändert, er rechnet sofort.
  placer.placement.column.drawn();
  frames.length = 0;
  return { placer, stack, top };
}

describe('wann gemessen wird (Ticket 73)', () => {
  it('ohne Karte unten misst Ausgabe im Terminal nichts, auch wenn oben eine Erinnerung steht', () => {
    setup();

    for (let i = 0; i < 5; i++) notifyTerminalChange(COMPUTER, 't1');

    expect(frames).toHaveLength(0);
  });

  it('ohne Karte unten rechnet er bei einer neuen Fenstergrösse weiter, für die Spalte oben', () => {
    setup();

    listeners.get('resize')?.();

    expect(frames).toHaveLength(1);
  });

  it('mit einer Karte unten weicht der Stapel der Eingabe weiter aus: Ausgabe meldet ein Bild an', () => {
    setup({ bottomCards: 1 });

    notifyTerminalChange(COMPUTER, 't1');
    notifyTerminalChange(COMPUTER, 't1');

    expect(frames).toHaveLength(1);
  });
});

describe('Höhe der Spalte oben', () => {
  it('ist sie zu hoch für das Fenster, bekommt sie eine Grenze und scrollt', () => {
    // Fenster 800 px: Platz von 62 bis 782 px, also 720 px; die Karten sind 900 px hoch.
    const { top } = setup({ column: [block(18, 900)] });

    expect(top.style.maxHeight).toBe(`${18 + 720}px`);
    expect('scroll' in top.dataset).toBe(true);
  });

  it('das Zeichen für verborgene Karten zählt nicht zur Höhe der Karten', () => {
    // Ohne das Zeichen passen die Karten (500 px); es liegt über ihnen und darf keine Grenze auslösen.
    const { top } = setup({ column: [block(18, 500), block(800, 26, ['top-more'])] });

    expect(top.style.maxHeight ?? '').toBe('');
    expect('scroll' in top.dataset).toBe(false);
  });
});
