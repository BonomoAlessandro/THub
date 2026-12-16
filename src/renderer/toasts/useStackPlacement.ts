import { useEffect, useLayoutEffect, useState } from 'react';
import type { Computer } from '../../shared/types';
import { onTerminalChange, terminalGeometry } from '../terminal/terminalViews';
import {
  COLUMN_GAP,
  SteadyPlacement,
  freePlacement,
  placeStack,
  shareHeight,
  stackFits,
  type ColumnMeasures,
  type StackBand,
  type StackPlacement,
} from './stackPlacement';

/** Was `.toasts` vom Hook bekommt: die Ref, das Halten unter der Maus und die Meldung nach jedem Zeichnen. */
export interface StackProps {
  ref(element: HTMLDivElement | null): void;
  onMouseEnter(): void;
  onMouseLeave(): void;
  /** Der Stapel ist neu gezeichnet (Layout-Effekt von `Toasts`). */
  drawn(): void;
}

/** Was die Spalte oben rechts (`.top-column`, Ticket 73) vom Hook bekommt: die Ref und die Meldung nach jedem Zeichnen. */
export interface ColumnProps {
  ref(element: HTMLDivElement | null): void;
  /** Die Spalte ist neu gezeichnet (Layout-Effekt von `TopColumn`). */
  drawn(): void;
}

/** Die Lage beider Orte der Hinweise: Stapel unten rechts und Spalte oben rechts. */
export interface NotePlacement {
  stack: StackProps;
  column: ColumnProps;
}

/**
 * Hält den Stapel der Hinweise aus der Eingabe des sichtbaren Tabs und den Zeilen darunter heraus (Tickets 32 und 35)
 * und teilt seit Ticket 73 die Höhe mit der Spalte oben rechts, damit sich beide nie überdecken. App.tsx hält ihn, weil
 * er beide Orte kennt; `Toasts` und `TopColumn` bekommen ihre Props. Gemessen und gesetzt wird nur, solange eine Karte
 * steht.
 * @param computer der Rechner des sichtbaren Tabs (Ticket 60)
 */
export function useStackPlacement(computer: Computer, activeTabId: string | null): NotePlacement {
  const [placer] = useState(() => new StackPlacer());
  useEffect(() => placer.start(), [placer]);
  useLayoutEffect(() => placer.showTab(computer, activeTabId), [placer, computer, activeTabId]);
  return placer.placement;
}

/**
 * Der DOM-Teil zur reinen Rechnung in `stackPlacement.ts`: misst Fenster, Titelleiste, die Eingabe des aktiven Tabs
 * (`TerminalView.inputGeometry`), den Abstand zum Fensterrand (`--toast-edge`), den Verbrauchsbalken (Ticket 38), die
 * Höhe des Stapels und die der Spalte oben (Ticket 73), wählt das Band (`placeStack`, mit dem Band, in dem der Stapel
 * gerade steht), hält es ruhig (`SteadyPlacement`), teilt die Höhe mit der Spalte (`shareHeight`) und setzt das
 * Ergebnis: an `.toasts` `top`, `bottom`, `padding-top`, `padding-bottom` und `data-band`, an `.top-column` die
 * `max-height` und `data-scroll`. Den Übergang des Stapels macht app.css.
 *
 * Ausgewertet wird höchstens einmal pro Bild: Ausgabe, Cursor, Scrollen, Grösse und Schrift des aktiven Terminals
 * (`onTerminalChange`, nur solange unten eine Karte steht: die Spalte oben hängt nicht am Terminal, und eine Erinnerung
 * steht oft den ganzen Tag), Wechsel des Tabs, Grösse des Fensters und jede neu gezeichnete Spalte melden sich nur an. Im
 * versteckten Fenster läuft `requestAnimationFrame` nicht; dort springt `setTimeout` ein. Sofort, noch vor dem
 * nächsten Bild, wird ausgewertet, wenn unten die erste Karte kommt oder die letzte geht und wenn sich die Höhe der
 * Spalte oben ändert: Sonst stünde eine neue Erinnerung für ein Bild über dem Stapel.
 *
 * Kein Überdecken (Ticket 73): Die Spalte oben endet immer `COLUMN_GAP` über der Oberkante, die der Stapel gerade hat,
 * auch solange die Maus ihn hält oder er an einen neuen Platz gleitet; der Stapel beginnt immer unter ihr.
 *
 * Exportiert nur für die Tests (`test/renderer/stackPlacer.test.ts`).
 */
export class StackPlacer {
  private element: HTMLDivElement | null = null;
  private column: HTMLDivElement | null = null;
  /** Der Rechner des sichtbaren Tabs; `null`, bis er angezeigt wird. */
  private computer: Computer | null = null;
  private tabId: string | null = null;
  /** Die Lage am Anfang ist die aus app.css: unten rechts wie bisher. */
  private readonly steady = new SteadyPlacement(freePlacement(window.innerHeight, titlebarHeight(), toastEdge()));
  /** Bei der letzten Auswertung stand keine Karte. */
  private wasEmpty = true;
  /** Höhe der Karten der Spalte oben bei der letzten Auswertung; 0 ohne Karte. */
  private columnHeight = 0;
  /** Die Maus steht auf einer Karte. */
  private held = false;
  /** Meldet die angemeldete Auswertung wieder ab; null, solange keine ansteht. */
  private cancelFrame: (() => void) | null = null;
  private settleTimer: ReturnType<typeof setTimeout> | undefined;
  /** Zuletzt gesetzte Werte, damit gleiche nicht erneut geschrieben werden. */
  private appliedKey = '';
  private columnKey = '';
  /** Die zuletzt gesetzte Lage des Stapels; null, bis eine gesetzt ist. */
  private applied: StackPlacement | null = null;
  /**
   * Gleitet der Stapel nach unten, steht seine Oberkante bis zum Ende des Übergangs noch höher: so lange gilt sie für die
   * Spalte oben (Ticket 73).
   */
  private sliding: { top: number; until: number } | null = null;

  readonly placement: NotePlacement = {
    stack: {
      ref: (element) => {
        this.element = element;
      },
      onMouseEnter: () => this.hold(true),
      onMouseLeave: () => this.hold(false),
      drawn: () => this.drawn(),
    },
    column: {
      ref: (element) => {
        this.column = element;
      },
      drawn: () => this.drawn(),
    },
  };

  /** Hört auf Terminal, Fenster und Sichtbarkeit; liefert, wie man wieder aufhört. */
  start(): () => void {
    // Das Terminal zählt nur für den Stapel unten. Ohne Karte unten bleibt es bei Grösse des Fensters und Änderungen der
    // Spalte oben, sonst würde jedes Stück Ausgabe gemessen, solange eine Erinnerung steht (Ticket 73).
    const stopTerminal = onTerminalChange((computerId, tabId) => {
      if (computerId !== this.computer?.id || tabId !== this.tabId) return;
      if (this.element && !isEmpty(this.element)) this.schedule();
    });
    window.addEventListener('resize', this.schedule);
    document.addEventListener('visibilitychange', this.onVisibility);
    return () => {
      stopTerminal();
      window.removeEventListener('resize', this.schedule);
      document.removeEventListener('visibilitychange', this.onVisibility);
      this.unschedule();
      clearTimeout(this.settleTimer);
    };
  }

  showTab(computer: Computer, tabId: string | null): void {
    this.computer = computer;
    this.tabId = tabId;
    this.schedule();
  }

  /**
   * Stapel oder Spalte sind neu gezeichnet. Kommt unten die erste Karte (oder geht die letzte), wird sofort ausgewertet
   * und ohne Übergang gesetzt: Der erste Hinweis erscheint gleich am richtigen Platz und gleitet dort herein. Ebenso
   * sofort, wenn die Spalte oben höher oder niedriger geworden ist.
   */
  private drawn(): void {
    if (!this.element) return;
    const height = this.column ? columnCardsHeight(this.column) : 0;
    if (isEmpty(this.element) !== this.wasEmpty || height !== this.columnHeight) this.update();
    else this.schedule();
  }

  /** Meldet eine Auswertung für das nächste Bild an; ohne Karten gibt es nichts zu tun. */
  private readonly schedule = (): void => {
    if (this.cancelFrame || !this.element || (isEmpty(this.element) && this.columnHeight === 0)) return;
    if (document.visibilityState === 'visible') {
      const id = requestAnimationFrame(this.update);
      this.cancelFrame = () => cancelAnimationFrame(id);
    } else {
      const id = setTimeout(this.update, 0);
      this.cancelFrame = () => clearTimeout(id);
    }
  };

  private unschedule(): void {
    this.cancelFrame?.();
    this.cancelFrame = null;
  }

  /** Ein angemeldetes Bild kommt im versteckten Fenster nie; mit der Sichtbarkeit neu anmelden. */
  private readonly onVisibility = (): void => {
    this.unschedule();
    this.schedule();
  };

  private hold(on: boolean): void {
    this.setHeld(on);
    // Danach rückt der Stapel nach, wenn inzwischen eine andere Lage ansteht.
    if (!on) this.schedule();
  }

  private setHeld(on: boolean): void {
    this.held = on;
    this.steady.hold(on);
  }

  /** Misst, wählt das Band, teilt die Höhe mit der Spalte oben und setzt beides, sobald es ruhig ist. */
  private readonly update = (): void => {
    this.unschedule();
    const element = this.element;
    if (!element) return;
    const now = performance.now();
    const empty = isEmpty(element);
    // Verschwindet die Karte unter der Maus, kommt kein `mouseleave`; ohne Karte unter der Maus hält nichts.
    if (this.held && (empty || !element.matches(':hover'))) this.setHeld(false);
    if (this.sliding && now >= this.sliding.until) this.sliding = null;

    // Steht schon eine Karte, bleibt der Stapel in seinem Band, solange er dort ganz Platz hat (Ticket 35).
    const stackHeight = empty ? 0 : measureStack(element);
    const target = this.measure(stackHeight, empty || this.wasEmpty ? null : this.steady.shown.band);
    let animate = false;
    if (empty || this.wasEmpty) {
      // Ohne Karte bewegt sich nichts Sichtbares; die erste Karte erscheint gleich am richtigen Platz.
      this.steady.jump(target);
    } else {
      this.steady.propose(target, now);
      animate = this.steady.settle(now);
    }
    this.wasEmpty = empty;

    // Ticket 73: Die Höhe mit der Spalte oben teilen. Die Grenze zu ihr gilt sofort und ohne Übergang; unter der Maus
    // nur, wenn die Karten unten dabei stehen bleiben (der Stapel vorher und nachher ganz Platz hat).
    const column = this.measureColumn();
    const shared = shareHeight(this.steady.shown, stackHeight, column);
    let stack = shared.stack;
    if (this.held && this.applied && !(stackFits(this.applied, stackHeight) && stackFits(stack, stackHeight))) {
      stack = this.applied;
    }
    this.apply(element, stack, animate, now);
    this.applyColumn(empty ? shared.column : this.columnLimit(shared.column, column, now));

    clearTimeout(this.settleTimer);
    const due = [this.steady.dueAt(), this.sliding?.until ?? null].filter((t): t is number => t !== null);
    if (due.length > 0) this.settleTimer = setTimeout(this.schedule, Math.max(0, Math.min(...due) - now));
  };

  /**
   * @param stackHeight Höhe der Karten unten samt Abständen
   * @param standing Band, in dem der Stapel gerade steht; null, solange keine Karte stand
   */
  private measure(stackHeight: number, standing: StackBand | null): StackPlacement {
    // Auch im Terminal eines entfernten Rechners (Ticket 69).
    const geometry = this.computer ? terminalGeometry(this.computer, this.tabId) : null;
    return placeStack(
      {
        windowHeight: window.innerHeight,
        titlebarHeight: titlebarHeight(),
        edge: toastEdge(),
        terminalTop: geometry?.top ?? 0,
        rowHeight: geometry?.rowHeight ?? 0,
        input: geometry?.input ?? null,
        stackHeight,
        bottomBar: usageBarHeight(),
      },
      standing,
    );
  }

  /** Die Spalte oben: wo ihre erste Karte steht, wie hoch ihre Karten sind und wie weit sie ohne Stapel reichen darf. */
  private measureColumn(): ColumnMeasures {
    const titlebar = titlebarHeight();
    const edge = toastEdge();
    this.columnHeight = this.column ? columnCardsHeight(this.column) : 0;
    return {
      top: titlebar + edge,
      height: this.columnHeight,
      bottom: freePlacement(window.innerHeight, titlebar, edge, usageBarHeight()).areaBottom,
    };
  }

  /**
   * Die Spalte oben endet `COLUMN_GAP` über der Oberkante, die der Stapel gerade wirklich hat: Hält die Maus ihn an
   * seinem Platz oder gleitet er noch nach unten, bekommt sie vorerst nur den Platz darüber.
   */
  private columnLimit(limit: number | null, column: ColumnMeasures, now: number): number | null {
    if (!this.applied) return limit;
    let stackTop = this.applied.areaTop - this.applied.padTop;
    if (this.sliding && now < this.sliding.until) stackTop = Math.min(stackTop, this.sliding.top);
    // Negativ, wenn der Stapel schon über der ersten Karte oben beginnt: Dann endet die Spalte in ihrem Rand oben.
    const room = Math.floor(stackTop - COLUMN_GAP - column.top);
    return (limit ?? column.height) > room ? room : limit;
  }

  /** Setzt die Lage an die Spalte; ohne Übergang, wenn `animate` falsch ist. */
  private apply(element: HTMLElement, placement: StackPlacement, animate: boolean, now: number): void {
    const top = placement.areaTop - placement.padTop;
    const bottom = window.innerHeight - placement.areaBottom - placement.padBottom;
    const key = `${placement.band} ${top} ${bottom} ${placement.padTop} ${placement.padBottom}`;
    if (key === this.appliedKey) return;
    this.appliedKey = key;
    const before = this.applied;
    this.applied = placement;
    // Gleitet die Oberkante nach unten, steht sie bis zum Ende des Übergangs noch weiter oben (Ticket 73).
    const beforeTop = before ? before.areaTop - before.padTop : top;
    if (animate && beforeTop < top) {
      const still = this.sliding && now < this.sliding.until ? this.sliding.top : beforeTop;
      this.sliding = { top: Math.min(beforeTop, still), until: now + transitionMs() };
    }

    const { style } = element;
    if (!animate) style.transition = 'none';
    style.top = `${top}px`;
    style.bottom = `${bottom}px`;
    style.paddingTop = `${placement.padTop}px`;
    style.paddingBottom = `${placement.padBottom}px`;
    element.dataset.band = placement.band;
    if (!animate) {
      // Erst die neue Lage ohne Übergang übernehmen lassen (Reflow), dann den Übergang aus app.css wieder zulassen.
      void element.offsetHeight;
      style.transition = '';
    }
  }

  /**
   * Setzt die Höhe der Spalte oben (Ticket 73): Mit einer Grenze endet sie dort und scrollt in sich (`data-scroll`),
   * ohne Grenze ist sie so hoch wie ihre Karten und schneidet nichts ab, auch keinen Schatten.
   * @param limit wie weit unter der Oberkante ihrer ersten Karte sie höchstens reicht (negativ: schon im Rand oben); null
   *   ohne Grenze
   */
  private applyColumn(limit: number | null): void {
    const column = this.column;
    if (!column) return;
    const key = limit === null ? '' : String(limit);
    if (key === this.columnKey) return;
    this.columnKey = key;
    if (limit === null) {
      column.style.maxHeight = '';
      delete column.dataset.scroll;
    } else {
      // Die Spalte beginnt an der Titelleiste; ihr Rand oben (`--toast-edge`) gehört zur Höhe.
      column.style.maxHeight = `${Math.max(0, toastEdge() + limit)}px`;
      column.dataset.scroll = '';
    }
  }
}

function isEmpty(element: HTMLElement): boolean {
  return element.childElementCount === 0;
}

/** Höhe aller Karten samt den Abständen dazwischen; Layout-Werte, damit die Animation der Karten nicht mitzählt. */
function measureStack(element: HTMLElement): number {
  const first = element.firstElementChild;
  const last = element.lastElementChild;
  if (!(first instanceof HTMLElement) || !(last instanceof HTMLElement)) return 0;
  return last.offsetTop + last.offsetHeight - first.offsetTop;
}

/**
 * Höhe der Karten der Spalte oben (Ticket 73): von der Oberkante der ersten bis zur Unterkante der letzten Gruppe, die
 * etwas zeigt (Erinnerungen, Kurzmeldungen); Layout-Werte wie beim Stapel, unabhängig vom Scrollen.
 */
function columnCardsHeight(column: HTMLElement): number {
  let top = Infinity;
  let bottom = -Infinity;
  for (const group of column.children) {
    // Das Zeichen für verborgene Karten (`.top-more`) liegt über den Karten und zählt nicht mit.
    if (!(group instanceof HTMLElement) || group.offsetHeight === 0 || group.classList.contains('top-more')) continue;
    top = Math.min(top, group.offsetTop);
    bottom = Math.max(bottom, group.offsetTop + group.offsetHeight);
  }
  return bottom > top ? bottom - top : 0;
}

/**
 * Höhe des Verbrauchsbalkens am unteren Fensterrand (Ticket 38); 0, wenn er nicht da ist: in einem normalen Terminal
 * und mit der Seitenleiste, deren Fuss statt des Balkens steht (Ticket 80).
 */
function usageBarHeight(): number {
  return document.querySelector<HTMLElement>('.usage-bar')?.offsetHeight ?? 0;
}

/** Höhe der Titelleiste (`--titlebar-h`), unter der die Spalte beginnt. */
function titlebarHeight(): number {
  return cssPixels('--titlebar-h');
}

/**
 * Abstand der Karten zum rechten und unteren Fensterrand (`--toast-edge`, tokens.css), derselbe zur Eingabe (Ticket 35).
 * app.css setzt damit den Innenabstand rechts und unten von `.toasts`; so bleiben die Abstände gleich.
 */
function toastEdge(): number {
  return cssPixels('--toast-edge');
}

/** Dauer des Übergangs, mit dem der Stapel an einen neuen Platz gleitet (`--dur`, tokens.css). */
function transitionMs(): number {
  return cssPixels('--dur');
}

function cssPixels(variable: string): number {
  return parseFloat(getComputedStyle(document.documentElement).getPropertyValue(variable)) || 0;
}
