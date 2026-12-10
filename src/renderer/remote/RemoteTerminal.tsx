import { Terminal } from '@xterm/xterm';
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { ScreenItem, TerminalImage } from '../../shared/terminalImage';
import type { Computer } from '../../shared/types';
import { ownApi } from '../ownComputer';
import { removeLinkUnderline } from '../terminal/linkUnderline';
import { cssVar, onTerminalThemeChange, terminalTheme } from '../theme';
import { fitScale, GuestScreen, MIN_GUEST_FONT, scaledFontSize } from './guestScreen';

/** Platz für den Scrollbalken neben den Zeilen, wie ihn xterm.js 6 über den Inhalt legt. */
const SCROLLBAR_WIDTH = 14;

/**
 * Die Ansicht des angezeigten Tabs eines entfernten Rechners (Ticket 66): ein xterm.js, jedes Mal neu aus einem Bild,
 * danach mit Ausgabe und Grössen des Gastgebers. Design und Schrift kommen vom eigenen Rechner; passt die Ansicht nicht
 * in die Fläche, wird ihre Schrift verkleinert, nie vergrössert, und sie steht oben links. Scrollen, Markieren und
 * Kopieren in die eigene Zwischenablage gehen; sie schickt nichts an den Gastgeber.
 */
class RemoteTerminalView {
  private term: Terminal | null = null;
  private screen: GuestScreen | null = null;
  /** Der Tab des gezeigten Bilds; `null` ohne Bild. */
  tabId: string | null = null;

  constructor(
    private readonly host: HTMLElement,
    private fontSize: number,
  ) {}

  /** Ein neues Bild (oder keines): Die bisherige Ansicht verschwindet, eine neue baut sich daraus auf. */
  show(tabId: string, image: TerminalImage | null): void {
    this.clear();
    if (!image) return;
    const term = new Terminal({
      cols: image.cols,
      rows: image.rows,
      fontFamily: cssVar('--font-mono'),
      fontSize: this.fontSize,
      cursorBlink: true,
      scrollback: 1000,
      windowsPty: { backend: 'conpty' },
      theme: terminalTheme(),
      // Links beim Gast öffnet erst Ticket 68; bis dahin tut ein Klick darauf nichts (statt der Rückfrage von xterm.js).
      linkHandler: { activate: () => undefined },
    });
    removeLinkUnderline(term);
    term.open(this.host);
    term.attachCustomKeyEventHandler(this.onKey);
    this.term = term;
    this.tabId = tabId;
    this.screen = new GuestScreen(term);
    this.screen.show(image, () => this.fit());
    this.fit();
  }

  /** Ausgabe und Grössen des gezeigten Tabs nach dem Bild. */
  apply(tabId: string, items: ScreenItem[]): void {
    if (tabId !== this.tabId) return;
    this.screen?.apply(items, () => this.fit());
  }

  setFontSize(size: number): void {
    this.fontSize = size;
    this.fit();
  }

  updateTheme(): void {
    if (this.term) this.term.options.theme = terminalTheme();
  }

  /**
   * Verkleinert die Schrift, bis die Ansicht in die Fläche passt; passt sie mit der eigenen Schrift, bleibt diese.
   * Spalten und Zeilen bleiben die des Gastgebers.
   */
  fit(): void {
    const term = this.term;
    if (!term) return;
    const area = { width: this.host.clientWidth, height: this.host.clientHeight };
    if (area.width <= 0 || area.height <= 0) return;
    const measure = (): { width: number; height: number } => {
      const screen = term.element?.querySelector<HTMLElement>('.xterm-screen');
      return { width: (screen?.offsetWidth ?? 0) + SCROLLBAR_WIDTH, height: screen?.offsetHeight ?? 0 };
    };
    if (term.options.fontSize !== this.fontSize) term.options.fontSize = this.fontSize;
    const scale = fitScale(measure(), area);
    if (scale >= 1) return;
    let size = scaledFontSize(this.fontSize, scale);
    term.options.fontSize = size;
    // Zeichen werden nicht genau linear kleiner: notfalls in halben Pixeln weiter.
    while (size > MIN_GUEST_FONT && fitScale(measure(), area) < 1) {
      size -= 0.5;
      term.options.fontSize = size;
    }
  }

  /** Kopiert die Markierung in die eigene Zwischenablage; ohne Markierung nichts. */
  copySelection(): boolean {
    const term = this.term;
    if (!term?.hasSelection()) return false;
    void ownApi.writeClipboard(term.getSelection());
    return true;
  }

  dispose(): void {
    this.clear();
  }

  private clear(): void {
    this.screen?.dispose();
    this.screen = null;
    this.term?.dispose();
    this.term = null;
    this.tabId = null;
  }

  /** `Ctrl+C` mit Markierung kopiert; alle anderen Tasten gehen an xterm.js, das sie in diesem Ticket nirgends hinschickt. */
  private readonly onKey = (event: KeyboardEvent): boolean => {
    const copy = event.type === 'keydown' && event.ctrlKey && !event.altKey && (event.key === 'c' || event.key === 'C');
    if (copy && this.copySelection()) return false;
    return true;
  };
}

interface RemoteTerminalProps {
  /** Der entfernte Rechner; seine Ereignisse `image` und `stream` bauen die Ansicht. */
  computer: Computer;
  /** Schriftgrösse des eigenen Rechners. */
  fontSize: number;
  /** Meldet jedes neue Bild: zu welchem Tab es gehört und ob es eines gibt (sonst pausiert bzw. Shell lief noch nicht). */
  onImage(tabId: string, has: boolean): void;
}

/**
 * Die Fläche für die Ansicht eines entfernten Tabs. Sie lebt so lange wie die Fläche des Rechners, damit kein Bild
 * verloren geht, das kommt, während React den neuen Tab noch nicht gezeichnet hat; welches sie zeigt, meldet sie.
 */
export function RemoteTerminal({ computer, fontSize, onImage }: RemoteTerminalProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<RemoteTerminalView | null>(null);
  const fontRef = useRef(fontSize);
  fontRef.current = fontSize;
  const reportRef = useRef(onImage);
  reportRef.current = onImage;

  // Zuerst da, dann abonniert: Das Fenster meldet den gezeigten Rechner erst danach (App.tsx), und erst dann kommt ein Bild.
  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const view = new RemoteTerminalView(host, fontRef.current);
    viewRef.current = view;
    const stopEvents = computer.onEvent((event) => {
      if (event.type === 'image') {
        view.show(event.tabId, event.image);
        reportRef.current(event.tabId, event.image !== null);
      } else if (event.type === 'stream') {
        view.apply(event.tabId, event.items);
      }
    });
    const stopTheme = onTerminalThemeChange(() => view.updateTheme());
    const observer = new ResizeObserver(() => view.fit());
    observer.observe(host);
    const onContextMenu = (e: MouseEvent): void => {
      // Rechtsklick wie im eigenen Terminal: mit Markierung kopieren. Einfügen gibt es hier nicht.
      e.preventDefault();
      view.copySelection();
    };
    host.addEventListener('contextmenu', onContextMenu);
    return () => {
      host.removeEventListener('contextmenu', onContextMenu);
      observer.disconnect();
      stopTheme();
      stopEvents();
      view.dispose();
      viewRef.current = null;
    };
  }, [computer]);

  useEffect(() => {
    viewRef.current?.setFontSize(fontSize);
  }, [fontSize]);

  return <div ref={hostRef} className="remote-terminal" />;
}
