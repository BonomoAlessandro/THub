import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { inputFits } from '../../shared/remoteInput';
import type { ScreenItem, TerminalImage } from '../../shared/terminalImage';
import type { Computer } from '../../shared/types';
import { ownApi } from '../ownComputer';
import { clipboardKeyAction, type ClipboardKeyAction } from '../terminal/clipboardKeys';
import { removeLinkUnderline } from '../terminal/linkUnderline';
import { clickBelongsToProgram } from '../terminal/mouse';
import { terminalInputGeometry } from '../terminal/inputGeometry';
import type { TerminalInputGeometry } from '../terminal/TerminalView';
import { addRemoteTerminal, notifyTerminalChange } from '../terminal/terminalViews';
import { cssVar, onTerminalThemeChange, terminalTheme } from '../theme';
import { notifyDenied } from './controlText';
import { fitScale, GuestScreen, MIN_GUEST_FONT, scaledFontSize } from './guestScreen';

/** Platz für den Scrollbalken neben den Zeilen, wie ihn xterm.js 6 über den Inhalt legt. */
const SCROLLBAR_WIDTH = 14;

/** Tasten, die mit Shift nur die eigene Ansicht bewegen und nichts ans Programm schicken. */
const VIEW_KEYS = new Set(['PageUp', 'PageDown', 'Home', 'End']);
const MODIFIERS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock']);

/** Der angezeigte Tab des entfernten Rechners, wie die Ansicht ihn braucht. */
export interface RemoteTab {
  id: string;
  /** Die Shell, mit der er läuft (für `Ctrl+V`). */
  shellId: string;
  /** Die Shell ist beendet: Die nächste Taste startet sie neu. */
  exited: boolean;
}

/**
 * Die Ansicht des angezeigten Tabs eines entfernten Rechners (Ticket 66): ein xterm.js, jedes Mal neu aus einem Bild,
 * danach mit Ausgabe und Grössen des Gastgebers. Design und Schrift kommen vom eigenen Rechner; passt die Ansicht nicht
 * in die Fläche, wird ihre Schrift verkleinert, nie vergrössert, und sie steht oben links. Scrollen, Markieren und
 * Kopieren in die eigene Zwischenablage gehen.
 *
 * Steuern (Ticket 67): Steuert dieser Rechner, gehen Tasten, Maus und Einfügen an den Gastgeber; sonst bewirken sie nichts
 * und lassen den Balken aufleuchten. Bis Ticket 68 bewirken `Ctrl+V` in PowerShell ohne Bracketed Paste und, bei
 * eingeschalteter Maus, Rechtsklick und `Ctrl` + Klick nichts: Das Programm griffe sonst zur Zwischenablage und zum Browser
 * des Gastgebers.
 */
class RemoteTerminalView {
  private term: Terminal | null = null;
  private screen: GuestScreen | null = null;
  /** Der Tab des gezeigten Bilds; `null` ohne Bild. */
  tabId: string | null = null;
  /** Dieser Rechner steuert den Gastgeber. */
  controlling = false;
  /** Der aktive Tab des Gastgebers. */
  active: RemoteTab | null = null;
  /** Eine Einfügung war zu gross und ging nicht hinaus. */
  onRefused: () => void = () => undefined;

  constructor(
    private readonly host: HTMLElement,
    private readonly computer: Computer,
    private fontSize: number,
  ) {
    host.addEventListener('mousedown', this.onMouse, true);
    host.addEventListener('mouseup', this.onMouse, true);
    host.addEventListener('contextmenu', this.onContextMenu, true);
  }

  /** Ein neues Bild (oder keines): Die bisherige Ansicht verschwindet, eine neue baut sich daraus auf. */
  show(tabId: string, image: TerminalImage | null): void {
    // Den Fokus nimmt die neue Ansicht nur, wenn ihn die vorige hatte oder ihn niemand sonst hat (er steht auf der Seite
    // selbst oder in der Fläche des Rechners): Ein offener Dialog, etwa die Rückfrage vor dem Schliessen, behält ihn.
    const active = document.activeElement;
    const focused = this.host.contains(active);
    const free = active === null || active === document.body || this.host.closest('.remote-area')?.contains(active) === true;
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
    // Ticket 69: Die Hinweise weichen auch der Eingabe dieses Terminals aus; jede Änderung, die sie verschiebt, meldet sich.
    const changed = () => notifyTerminalChange(this.computer, tabId);
    term.onWriteParsed(changed);
    term.onCursorMove(changed);
    term.onScroll(changed);
    term.onResize(changed);
    this.term = term;
    this.tabId = tabId;
    this.screen = new GuestScreen(term, (data) => this.input(data));
    this.screen.show(image, () => this.fit());
    this.fit();
    // Steuert dieser Rechner, bekommt die neue Ansicht die Tasten, wie ein eigenes Terminal beim Anzeigen.
    if (focused || (this.controlling && free)) term.focus();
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

  focus(): void {
    this.term?.focus();
  }

  /** Wo die Eingabe steht, für die Hinweise (Ticket 69); ohne Bild nirgends. */
  inputGeometry(): TerminalInputGeometry | null {
    return this.term ? terminalInputGeometry(this.term) : null;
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

  /**
   * Fügt die eigene Zwischenablage ein, mit Bracketed Paste, wenn das Programm es verlangt; der Text geht als Eingabe an
   * den Gastgeber. Beim Zuschauen nichts.
   */
  async paste(): Promise<void> {
    if (!this.controlling) {
      notifyDenied();
      return;
    }
    const text = await ownApi.readClipboard();
    if (!text || !this.controlling) return;
    // Was der Gastgeber abwiese, geht gar nicht erst hinaus.
    if (!inputFits(text)) {
      this.onRefused();
      return;
    }
    this.term?.paste(text);
  }

  /** Wem `Ctrl+C` und `Ctrl+V` gehören, wie bei einem eigenen Terminal (Ticket 34). */
  clipboardKey(key: 'copy' | 'paste', shellId: string | undefined): ClipboardKeyAction {
    if (!this.term) return 'program';
    return clipboardKeyAction(key, this.term, shellId);
  }

  dispose(): void {
    this.host.removeEventListener('mousedown', this.onMouse, true);
    this.host.removeEventListener('mouseup', this.onMouse, true);
    this.host.removeEventListener('contextmenu', this.onContextMenu, true);
    this.clear();
  }

  private clear(): void {
    const shown = this.term ? this.tabId : null;
    this.screen?.dispose();
    this.screen = null;
    this.term?.dispose();
    this.term = null;
    this.tabId = null;
    // Ticket 69: Die Eingabe dieses Terminals gibt es nicht mehr; die Hinweise weichen ihr nicht länger aus.
    if (shown !== null) notifyTerminalChange(this.computer, shown);
  }

  /** Eine Eingabe der Ansicht (Tasten, Maus, Fokus, Einfügen): nur, wenn dieser Rechner steuert. */
  private input(data: string): void {
    if (!this.controlling || !this.tabId || this.active?.id !== this.tabId) return;
    // Eine beendete Shell startet mit der nächsten Taste neu, wie im eigenen Terminal.
    if (this.active.exited) this.computer.send({ type: 'restartTab', tabId: this.tabId });
    else this.computer.send({ type: 'writeToTab', tabId: this.tabId, data });
  }

  /** Die Maus hat das Programm eingeschaltet (Claude im Vollbild), und der Klick ist ohne Shift. */
  private programClick(event: MouseEvent): boolean {
    return this.term !== null && clickBelongsToProgram(this.term, event);
  }

  /**
   * Klicks: Beim Zuschauen bekommt das Programm keinen. Steuert dieser Rechner, bewirken bei eingeschalteter Maus
   * Rechtsklick und `Ctrl` + Klick bis Ticket 68 nichts; alle anderen bekommt das Programm.
   */
  private readonly onMouse = (event: MouseEvent): void => {
    if (!this.programClick(event)) return;
    const blocked = !this.controlling || event.button === 2 || (event.button === 0 && event.ctrlKey);
    if (!blocked) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!this.controlling && event.type === 'mousedown') notifyDenied();
  };

  /** Rechtsklick wie im eigenen Terminal: mit Markierung kopieren, sonst einfügen; beim Zuschauen nur kopieren. */
  private readonly onContextMenu = (event: MouseEvent): void => {
    event.preventDefault();
    if (this.programClick(event)) return;
    if (this.copySelection()) {
      this.term?.clearSelection();
      return;
    }
    void this.paste();
  };

  /**
   * Tasten: `Ctrl+C` mit Markierung kopiert. `Ctrl+V` geht nie als `^V` an den Gastgeber; einfügen regeln die
   * Tastenkürzel (`takesSharedKey`), und in PowerShell ohne Bracketed Paste bewirkt es bis Ticket 68 nichts. Beim Zuschauen
   * bewirkt jede Taste, die ans Programm ginge, nichts und lässt den Balken aufleuchten.
   */
  private readonly onKey = (event: KeyboardEvent): boolean => {
    if (event.type !== 'keydown') return true;
    const ctrlOnly = event.ctrlKey && !event.altKey && !event.metaKey;
    const copy = ctrlOnly && (event.key === 'c' || event.key === 'C');
    if (copy && this.copySelection()) return false;
    if (ctrlOnly && !event.shiftKey && (event.key === 'v' || event.key === 'V')) return false;
    if (this.controlling || MODIFIERS.has(event.key) || (event.shiftKey && VIEW_KEYS.has(event.key))) return true;
    notifyDenied();
    return false;
  };
}

interface RemoteTerminalProps {
  /** Der entfernte Rechner; seine Ereignisse `image` und `stream` bauen die Ansicht. */
  computer: Computer;
  /** Schriftgrösse des eigenen Rechners. */
  fontSize: number;
  /** Meldet jedes neue Bild: zu welchem Tab es gehört und ob es eines gibt (sonst pausiert bzw. Shell lief noch nicht). */
  onImage(tabId: string, has: boolean): void;
  /** Dieser Rechner steuert den Gastgeber (Ticket 67). */
  controlling?: boolean;
  /** Der aktive Tab des Gastgebers; `null` ohne Tabs. */
  active?: RemoteTab | null;
  /** Eine Einfügung war zu gross für den Gastgeber und ging nicht hinaus. */
  onPasteRefused?(): void;
}

/**
 * Die Fläche für die Ansicht eines entfernten Tabs. Sie lebt so lange wie die Fläche des Rechners, damit kein Bild
 * verloren geht, das kommt, während React den neuen Tab noch nicht gezeichnet hat; welches sie zeigt, meldet sie.
 *
 * Grösse (Ticket 67): Sie meldet dem Gastgeber für den aktiven Tab die Grösse, die mit der eigenen Schrift in ihre Fläche
 * passt (gemessen an einem unsichtbaren xterm.js, nie an der angezeigten Ansicht), beim Anzeigen eines Tabs, bei jedem
 * Bild und wenn sich Fläche oder Schrift ändern. Der Kern merkt sie sich auch beim Zuschauen; wirksam ist sie, wenn dieser
 * Rechner steuert. Die Ansicht selbst ändert ihre Grösse erst mit der Ausgabe des Gastgebers.
 */
export function RemoteTerminal({
  computer,
  fontSize,
  onImage,
  controlling = false,
  active = null,
  onPasteRefused,
}: RemoteTerminalProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const sizerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<RemoteTerminalView | null>(null);
  const fontRef = useRef(fontSize);
  fontRef.current = fontSize;
  const reportRef = useRef(onImage);
  reportRef.current = onImage;
  const activeRef = useRef(active);
  activeRef.current = active;
  const refusedRef = useRef(onPasteRefused);
  refusedRef.current = onPasteRefused;
  /** Meldet die Grösse für den aktiven Tab, wenn sie sich geändert hat; gesetzt, sobald es den Messer gibt. */
  const sizeRef = useRef<(force?: boolean) => void>(() => undefined);

  // Zuerst da, dann abonniert: Das Fenster meldet den gezeigten Rechner erst danach (App.tsx), und erst dann kommt ein Bild.
  useLayoutEffect(() => {
    const host = hostRef.current;
    const sizerHost = sizerRef.current;
    if (!host || !sizerHost) return;
    const view = new RemoteTerminalView(host, computer, fontRef.current);
    view.controlling = controlling;
    view.active = activeRef.current;
    view.onRefused = () => refusedRef.current?.();
    viewRef.current = view;
    // Ein unsichtbares xterm.js mit der eigenen Schrift misst, was in die Fläche passt; mit Scrollback, damit der Platz
    // für den Scrollbalken abgeht wie bei der Ansicht.
    const sizer = new Terminal({ fontFamily: cssVar('--font-mono'), fontSize: fontRef.current, scrollback: 1000 });
    const fitAddon = new FitAddon();
    sizer.loadAddon(fitAddon);
    sizer.open(sizerHost);
    let reported: { tabId: string; cols: number; rows: number } | null = null;
    sizeRef.current = (force = false) => {
      const tab = activeRef.current;
      if (!tab) return;
      if (sizer.options.fontSize !== fontRef.current) sizer.options.fontSize = fontRef.current;
      let size: { cols: number; rows: number } | undefined;
      try {
        size = fitAddon.proposeDimensions();
      } catch {
        size = undefined;
      }
      if (!size || !(size.cols > 0) || !(size.rows > 0)) return;
      const same = reported?.tabId === tab.id && reported.cols === size.cols && reported.rows === size.rows;
      if (same && !force) return;
      reported = { tabId: tab.id, cols: size.cols, rows: size.rows };
      computer.send({ type: 'viewReady', tabId: tab.id, cols: size.cols, rows: size.rows });
    };
    const stopRegistry = addRemoteTerminal(computer, {
      get tabId() {
        return view.tabId;
      },
      handle: view,
      geometry: () => view.inputGeometry(),
    });
    const stopEvents = computer.onEvent((event) => {
      if (event.type === 'image') {
        view.show(event.tabId, event.image);
        reportRef.current(event.tabId, event.image !== null);
        // Nach jedem Bild, auch nach einem neuen Aufbau der Sitzung, kennt der Gastgeber die Grösse sicher.
        if (event.tabId === activeRef.current?.id) sizeRef.current(true);
      } else if (event.type === 'stream') {
        view.apply(event.tabId, event.items);
      }
    });
    const stopTheme = onTerminalThemeChange(() => view.updateTheme());
    const observer = new ResizeObserver(() => {
      view.fit();
      sizeRef.current();
    });
    observer.observe(host);
    return () => {
      observer.disconnect();
      stopTheme();
      stopEvents();
      stopRegistry();
      view.dispose();
      sizer.dispose();
      viewRef.current = null;
      sizeRef.current = () => undefined;
    };
    // `controlling` gilt beim Entstehen; Wechsel setzt der Effekt unten.
  }, [computer]);

  useEffect(() => {
    if (viewRef.current) viewRef.current.controlling = controlling;
  }, [controlling]);

  // Ein anderer aktiver Tab oder eine beendete Shell; einen neuen Tab meldet sie sofort mit seiner Grösse.
  const activeId = active?.id ?? null;
  useEffect(() => {
    if (viewRef.current) viewRef.current.active = active;
  }, [active]);
  useEffect(() => {
    sizeRef.current();
  }, [activeId, controlling]);

  useEffect(() => {
    viewRef.current?.setFontSize(fontSize);
    sizeRef.current();
  }, [fontSize]);

  // Der Messer liegt neben der Ansicht, mit derselben Fläche: So findet weder der Fokus noch die Auswahl ihn.
  return (
    <>
      <div ref={hostRef} className="remote-terminal" />
      <div ref={sizerRef} className="remote-sizer" aria-hidden="true" />
    </>
  );
}
