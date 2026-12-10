import { FitAddon } from '@xterm/addon-fit';
import { SerializeAddon } from '@xterm/addon-serialize';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { Terminal } from '@xterm/xterm';
import type { Computer } from '../../shared/types';
import { suppressAnswers } from '../../shared/terminalAnswers';
import { serializeTerminal, type ImageTerminal } from '../../shared/terminalSerializer';
import { TailTracker } from '../../shared/terminalTail';
import { exitText, noticeText } from '../../shared/terminalText';
import { ownApi } from '../ownComputer';
import { cssVar, terminalTheme } from '../theme';
import { clipboardKeyAction, type ClipboardKeyAction } from './clipboardKeys';
import { restoredHistory, serializeHistory, startArea } from './history';
import { findInput, type InputRows } from './inputArea';
import { removeLinkUnderline } from './linkUnderline';
import { notifyDenied } from '../remote/controlText';
import { fitScale, MIN_GUEST_FONT, scaledFontSize } from '../remote/guestScreen';
import { clickBelongsToProgram, copySelection, linkToOpen, pasteClipboard, rightClick, type TerminalClipboard } from './mouse';
import { notifyTerminalChange } from './terminalViews';

/**
 * Die Zwischenablage des eigenen Rechners über den Hauptprozess (im Testmodus eine eigene im Speicher), auch im Terminal
 * eines anderen Rechners (Ticket 60).
 */
const clipboard: TerminalClipboard = {
  read: () => ownApi.readClipboard(),
  write: (text) => ownApi.writeClipboard(text),
};

/** Wo die Eingabe eines Terminals im Fenster steht, in CSS-Pixeln (Ticket 32). */
export interface TerminalInputGeometry {
  /** Oberkante der obersten sichtbaren Zeile, vom oberen Fensterrand. */
  top: number;
  rowHeight: number;
  /** Die Zeilen der Eingabe und darunter; null, wenn der Cursor nicht im Bild ist (nach oben gescrollt). */
  input: InputRows | null;
}

/** Platz für den Scrollbalken neben den Zeilen, wie ihn xterm.js 6 über den Inhalt legt. */
const SCROLLBAR_WIDTH = 14;

/** Tasten, die mit Shift beim Zuschauen nur die eigene Ansicht bewegen und nichts ans Programm schicken. */
const VIEW_KEYS = new Set(['PageUp', 'PageDown', 'Home', 'End']);

/**
 * Ein xterm.js-Terminal, gekoppelt an die Shell eines Tabs. Die Shell startet der Kern des Rechners, zu dem der Tab
 * gehört; Eingaben, Grösse und „Ansicht bereit“ gehen an ihn (Ticket 60).
 * Das Host-Element gehört der React-Komponente; die Ansicht wird darin geöffnet.
 *
 * Zuschauen (Ticket 67): Steuert ein Gast, folgt die Ansicht seiner Grösse. Sie ändert sie erst mit dem Ereignis
 * `resize` des Kerns, an dessen Stelle in der Ausgabe, und meldet weiter die Grösse, die in ihre eigene Fläche passt, nie
 * die eigene; passt sie nicht hinein, wird ihre Schrift kleiner, nie grösser. Tasten, Einfügen und Klicks fürs Programm
 * gehen dann nicht; ein Versuch lässt den Balken aufleuchten. Scrollen, Markieren und Kopieren gehen. Der Aufgaben-Tab
 * gehört immer dem eigenen Rechner (`pinned`) und folgt nie.
 */
export class TerminalView {
  private readonly term: Terminal;
  private readonly fitAddon = new FitAddon();
  private readonly serializeAddon = new SerializeAddon();
  private exited = false;
  /** Angeforderte Verläufe, die auf die Verarbeitung der bisherigen Ausgabe warten (`serializeHistory`). */
  private readonly pendingHistory = new Set<() => void>();
  /**
   * Ob die Ansicht Anfragen von Programmen beantwortet (Ticket 66). Solange der Tab einen Spiegel hat, antwortet nur er;
   * gewechselt wird genau an der Stelle der Ausgabe, die der Kern nennt.
   */
  private answering = true;
  /** Ob die bisherige Ausgabe mitten in einer Sequenz endet; für den Stand, den der Spiegel bekommt. */
  private readonly tail = new TailTracker();
  /** Ein Gast steuert (Ticket 67): Die Ansicht folgt seiner Grösse und schickt nichts ans Programm. */
  private following = false;
  /** Die eingestellte Schrift; beim Zuschauen kann die Ansicht kleiner zeichnen. */
  private fontSize: number;
  /** Was die Ansicht zuletzt als ihre Grösse gemeldet hat. */
  private reported: { cols: number; rows: number } | null = null;

  /**
   * @param pinned die Ansicht gehört immer dem eigenen Rechner und folgt nie einem Gast (der Aufgaben-Tab)
   */
  constructor(
    private readonly computer: Computer,
    readonly tabId: string,
    private readonly host: HTMLElement,
    fontSize: number,
    private readonly pinned = false,
  ) {
    this.fontSize = fontSize;
    this.term = new Terminal({
      fontFamily: cssVar('--font-mono'),
      fontSize,
      cursorBlink: true,
      scrollback: 5000,
      windowsPty: { backend: 'conpty' },
      theme: terminalTheme(),
      // OSC-8-Links (etwa von Claude) öffnet Ctrl+Klick; ersetzt die Rückfrage per window.confirm von xterm.js.
      // Links mit anderen Protokollen als http und https erkennt xterm.js gar nicht erst (allowNonHttpProtocols).
      linkHandler: { activate: this.openLink },
    });
    this.term.loadAddon(this.fitAddon);
    this.term.loadAddon(this.serializeAddon);
    // URLs im Klartext, etwa die Adresse eines Dev-Servers.
    this.term.loadAddon(new WebLinksAddon(this.openLink));
    if (!removeLinkUnderline(this.term)) console.warn('xterm.js: Die gestrichelte Linie unter Links bleibt.');
    this.term.open(host);
    // Hat der Tab einen Spiegel, antwortet er; die Ansicht schluckt dann die Anfragen (Ticket 66).
    suppressAnswers(this.term, () => !this.answering);

    this.term.onData((data) => {
      // Beim Zuschauen geht nichts ans Programm, auch keine Fokus- oder Mausmeldung (Ticket 67).
      if (this.following) return;
      if (this.exited) {
        // Den leeren Bereich für die neue Shell schickt der Kern vor ihrem Start (`restart`, Ticket 66). Weitere Tasten
        // bis zum Start schicken nur noch die Anfrage; der Kern übergeht sie.
        this.computer.send({ type: 'restartTab', tabId: this.tabId });
        return;
      }
      this.computer.send({ type: 'writeToTab', tabId: this.tabId, data });
    });
    this.term.onResize(({ cols, rows }) => {
      // Beim Zuschauen kommt die Grösse vom Kern; gemeldet wird nur, was in die eigene Fläche passt (Ticket 67).
      if (!this.following) this.report(cols, rows);
      this.changed();
    });
    this.term.attachCustomKeyEventHandler(this.onKey);
    // Die Hinweise weichen der Eingabe aus (Ticket 32): Sie werten deren Lage nach verarbeiteter Ausgabe, nach
    // Bewegungen des Cursors und nach dem Scrollen neu aus.
    this.term.onWriteParsed(this.changed);
    this.term.onCursorMove(this.changed);
    this.term.onScroll(this.changed);

    // Rechtsklick wie in der Windows-Konsole: mit Auswahl kopieren, sonst einfügen. Hat das Programm die Mausmeldung
    // eingeschaltet (Claude), gehört er ihm, ausser mit Shift (`rightClickAction`).
    host.addEventListener('contextmenu', this.onContextMenu);
    // Beim Zuschauen gehören Klicks nie dem Programm (Ticket 67).
    host.addEventListener('mousedown', this.onMouseDown, true);
  }

  /**
   * Meldet dem Kern „Ansicht bereit“ mit der Grösse, die in die Fläche passt. Eine verdeckte Ansicht meldet ihre
   * beste bekannte Grösse und passt sie beim Anzeigen an. Sie folgt der Grösse eines steuernden Gasts (`follows`).
   */
  reportReady(): void {
    this.fit();
    const size = this.following ? (this.proposed() ?? { cols: this.term.cols, rows: this.term.rows }) : this.term;
    this.reported = { cols: size.cols, rows: size.rows };
    this.computer.send({
      type: 'viewReady',
      tabId: this.tabId,
      cols: size.cols,
      rows: size.rows,
      ...(this.pinned ? {} : { follows: true }),
    });
  }

  /**
   * Ein Gast steuert bzw. nicht mehr (Ticket 67). Steuert wieder der eigene Rechner, passt sich die Ansicht sofort ihrer
   * Fläche an; steuert ein Gast, behält sie ihre Grösse, bis der Kern seine schickt.
   */
  setFollowing(following: boolean): void {
    const next = following && !this.pinned;
    if (next === this.following) return;
    this.following = next;
    this.fit();
  }

  /**
   * Die Shell hat jetzt diese Grösse, weil ein Gast steuert (Ereignis `resize`, Ticket 67): Die Ansicht übernimmt sie,
   * nachdem sie alles davor verarbeitet hat, und verkleinert sich, wenn sie sonst nicht passt.
   */
  resizeFromKernel(cols: number, rows: number): void {
    this.term.write('', () => {
      if (!this.following) return;
      if (this.term.cols !== cols || this.term.rows !== rows) this.term.resize(cols, rows);
      this.scaleToFit();
    });
  }

  /** Beendete Shells startet die nächste Taste über den Kern neu. */
  setExited(exited: boolean): void {
    this.exited = exited;
  }

  write(data: string): void {
    this.put(data);
  }

  markExited(exitCode: number): void {
    this.put(exitText(exitCode));
  }

  /** Die beendete Shell startet neu: Sie beginnt oben links in einem leeren Bereich, das Bisherige bleibt im Scrollback. */
  restart(): void {
    this.put(startArea(this.term.rows));
  }

  /**
   * Ab hier beantwortet der Spiegel die Anfragen der Programme (`on`), bzw. wieder die Ansicht (Ticket 66). Gewechselt
   * wird genau an dieser Stelle der Ausgabe: Was davor steht, verarbeitet xterm.js noch nach der bisherigen Regel. Mit
   * `wantState` liefert die Ansicht genau hier ihren Stand für den Spiegel, mit der Nummer `seq` des Kerns.
   */
  mirror(on: boolean, seq: number, wantState: boolean): void {
    // Der Rest gehört zu genau dem, was bis hier geschrieben ist.
    const tail = this.tail.tail();
    this.term.write('', () => {
      this.answering = !on;
      if (!wantState) return;
      const data = serializeTerminal(this.term as unknown as ImageTerminal) + tail;
      this.computer.send({
        type: 'mirrorState',
        tabId: this.tabId,
        seq,
        image: { cols: this.term.cols, rows: this.term.rows, seq, data },
      });
    });
  }

  /**
   * Hinweis des Kerns im Terminal. Kommt er vor dem ersten Start der Shell (`beforeStart`), landet er wie
   * der wiederhergestellte Verlauf direkt über der ersten Zeile der Shell, sonst wird er einfach angehängt.
   */
  notice(level: 'info' | 'error', text: string, beforeStart = false): void {
    this.put(noticeText(level, text, beforeStart, this.term.rows));
  }

  /**
   * Schreibt den gesicherten Verlauf ins noch leere Terminal, bevor die Shell etwas ausgibt: ausgegraut,
   * mit Trennlinie und ganz im Scrollback, damit ihn das Leeren durch ConPTY beim Start nicht trifft.
   */
  restoreHistory(content: string, savedAt: number): void {
    this.put(restoredHistory(content, savedAt, this.term.cols, this.term.rows));
  }

  /**
   * Der aktuelle Inhalt zum Sichern. Serialisiert wird erst, wenn alle bisher empfangenen Ausgaben
   * verarbeitet sind; xterm.js schreibt verzögert. Wird die Ansicht vorher geschlossen (der Kern fordert den Verlauf
   * eines Tabs an, den er gerade schliesst), gilt der Inhalt bis dahin.
   */
  serializeHistory(): Promise<string> {
    return new Promise((resolve) => {
      const serialize = (): void => {
        if (!this.pendingHistory.delete(serialize)) return;
        resolve(serializeHistory(this.term, this.serializeAddon));
      };
      this.pendingHistory.add(serialize);
      this.term.write('', serialize);
    });
  }

  /**
   * Die Ansicht ist gerade sichtbar geworden: Grösse anpassen und Fokus holen. Ein offenes
   * Eingabefeld (etwa beim Umbenennen eines Tabs) behält den Fokus.
   */
  show(): void {
    this.fit();
    if (!(document.activeElement instanceof HTMLInputElement)) this.term.focus();
  }

  focus(): void {
    this.term.focus();
  }

  /** Das Design hat gewechselt: Farbschema neu aus den Design-Variablen übernehmen. */
  updateTheme(): void {
    this.term.options.theme = terminalTheme();
  }

  /**
   * Neue Schriftgrösse: Spalten und Zeilen passen sich der Fläche an, und die Shell erfährt die neue
   * Grösse (über `onResize`). Auch verdeckte Ansichten lassen sich messen, sie sind nur unsichtbar.
   */
  setFontSize(size: number): void {
    if (this.fontSize === size && this.term.options.fontSize === size) return;
    this.fontSize = size;
    this.term.options.fontSize = size;
    this.fit();
    // Mit der Schrift ändert sich die Zeilenhöhe, auch wenn die Zahl der Zeilen gleich bleibt.
    this.changed();
  }

  /**
   * Wo die Eingabe steht, für die Hinweise (Ticket 32): Cursorzeile im sichtbaren Ausschnitt (Cursor im Puffer abzüglich
   * der Scroll-Position), Anfang der Eingabe und die geschützten Zeilen darunter (`findInput`, Ticket 35), Lage der
   * obersten Zeile und Zeilenhöhe. Alles über die
   * öffentliche Schnittstelle von xterm.js; die Zeilenhöhe ist die Höhe des Terminal-Elements geteilt durch die Zahl der
   * Zeilen. Null, solange das Terminal keine Grösse hat.
   */
  inputGeometry(): TerminalInputGeometry | null {
    const element = this.term.element;
    const { rows, cols } = this.term;
    if (!element || rows <= 0) return null;
    const { top, height } = element.getBoundingClientRect();
    if (height <= 0) return null;
    const buffer = this.term.buffer.active;
    const input = findInput({
      cursorRow: buffer.baseY + buffer.cursorY - buffer.viewportY,
      rows,
      cols,
      lineAt: (row) => {
        const line = buffer.getLine(buffer.viewportY + row);
        return line && { text: line.translateToString(true), isWrapped: line.isWrapped };
      },
    });
    return { top, rowHeight: height / rows, input };
  }

  fit(): void {
    // Ohne Fläche (das eingeklappte Claude-Fenster im Aufgaben-Tab, Ticket 44) behält die Ansicht ihre Grösse; sonst
    // bekäme die Shell zwei Spalten, und Claude zeichnete seine Ausgabe dafür neu.
    if (this.host.clientWidth === 0 || this.host.clientHeight === 0) return;
    if (this.following) {
      // Beim Zuschauen meldet sie, was in ihre Fläche passt, behält aber die Grösse der steuernden Seite (Ticket 67).
      const size = this.proposed();
      if (size) this.report(size.cols, size.rows);
      this.scaleToFit();
      return;
    }
    if (this.term.options.fontSize !== this.fontSize) this.term.options.fontSize = this.fontSize;
    try {
      this.fitAddon.fit();
    } catch {
      // Passiert, wenn der Host (noch) keine Grösse hat.
    }
  }

  /** Die Grösse, die mit der eingestellten Schrift in die Fläche passt; `null` ohne Fläche. */
  private proposed(): { cols: number; rows: number } | null {
    if (this.term.options.fontSize !== this.fontSize) this.term.options.fontSize = this.fontSize;
    try {
      const size = this.fitAddon.proposeDimensions();
      return size && size.cols > 0 && size.rows > 0 ? { cols: size.cols, rows: size.rows } : null;
    } catch {
      return null;
    }
  }

  /** Meldet dem Kern die Grösse dieser Ansicht, wenn sie sich geändert hat. */
  private report(cols: number, rows: number): void {
    if (this.reported?.cols === cols && this.reported.rows === rows) return;
    this.reported = { cols, rows };
    this.computer.send({ type: 'resizeTab', tabId: this.tabId, cols, rows });
  }

  /**
   * Beim Zuschauen: Passt die Grösse der steuernden Seite nicht in die Fläche, wird die Schrift kleiner, bis sie passt,
   * nie grösser als die eingestellte (wie die Ansicht eines entfernten Terminals, Ticket 66).
   */
  private scaleToFit(): void {
    const term = this.term;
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

  /**
   * Was `Ctrl+C` (`copy`) bzw. `Ctrl+V` (`paste`) in diesem Terminal tut, beim Tastendruck entschieden (Ticket 34):
   * kopieren, einfügen oder die Taste dem Programm lassen (`clipboardKeyAction`).
   * @param shellId Kennung der Shell, mit der der Tab läuft
   */
  clipboardKey(key: 'copy' | 'paste', shellId: string | undefined): ClipboardKeyAction {
    return clipboardKeyAction(key, this.term, shellId);
  }

  copySelection(): Promise<void> {
    return copySelection(this.term, clipboard);
  }

  paste(): Promise<void> {
    // Beim Zuschauen geht nichts ans Programm (Ticket 67).
    if (this.following) {
      notifyDenied();
      return Promise.resolve();
    }
    return pasteClipboard(this.term, clipboard);
  }

  dispose(): void {
    for (const serialize of [...this.pendingHistory]) serialize();
    this.host.removeEventListener('contextmenu', this.onContextMenu);
    this.host.removeEventListener('mousedown', this.onMouseDown, true);
    this.term.dispose();
  }

  private readonly changed = (): void => notifyTerminalChange(this.computer, this.tabId);

  /** Alles, was ins Terminal kommt, geht hier durch: So weiss die Ansicht, ob es mitten in einer Sequenz endet. */
  private put(data: string): void {
    this.tail.feed(data);
    this.term.write(data);
  }

  private readonly onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
    if (this.following) {
      // Beim Zuschauen kopiert er eine Markierung; einfügen geht nicht (Ticket 67).
      if (this.term.hasSelection()) void copySelection(this.term, clipboard);
      else notifyDenied();
      return;
    }
    void rightClick(this.term, e, clipboard);
  };

  /** Beim Zuschauen: Ein Klick, der dem Programm gehörte, bewirkt nichts und lässt den Balken aufleuchten (Ticket 67). */
  private readonly onMouseDown = (e: MouseEvent): void => {
    if (this.following && e.button !== 2 && clickBelongsToProgram(this.term, e)) notifyDenied();
  };

  /**
   * Tasten beim Zuschauen (Ticket 67): Was ans Programm ginge, bewirkt nichts und lässt den Balken aufleuchten. Shift mit
   * Bild auf, Bild ab, Pos1 und Ende bewegen nur die eigene Ansicht; Kopieren regeln die Tastenkürzel vorher.
   */
  private readonly onKey = (event: KeyboardEvent): boolean => {
    if (!this.following || event.type !== 'keydown') return true;
    if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(event.key)) return true;
    if (event.shiftKey && VIEW_KEYS.has(event.key)) return true;
    notifyDenied();
    return false;
  };

  /**
   * Klick auf einen Link (OSC 8 oder URL im Klartext). xterm.js meldet das Loslassen jeder Maustaste; geöffnet wird nur
   * bei Ctrl mit der linken Taste, nur http und https und nur, wenn der Klick nicht dem Programm gehört (`linkToOpen`).
   */
  private readonly openLink = (event: MouseEvent, uri: string): void => {
    const url = linkToOpen(this.term, event, uri);
    if (url) void ownApi.openLink(url);
  };
}
