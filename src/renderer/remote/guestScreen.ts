// Die Ansicht eines entfernten Terminals beim Gast (Ticket 66), ohne DOM, damit sie sich mit einem echten xterm.js in
// Node testen lässt: Sie baut sich aus einem Bild auf und bekommt danach Ausgabe und Grössen an derselben Stelle wie der
// Gastgeber. Dazu, wie stark sie verkleinert wird, wenn sie nicht in die Fläche passt.
//
// - Vor dem Bild setzt sie Spalten und Zeilen des Bilds; eine neue Grösse danach gilt erst, wenn alle frühere Ausgabe
//   verarbeitet ist (`write('', …)`), genau wie beim Gastgeber.
// - Sie beantwortet keine Anfragen von Programmen (das tut der Spiegel beim Gastgeber). Eingaben (Tasten, Maus, Fokus)
//   gibt sie nur an `onInput` weiter, nie während sie ein Bild schreibt: Das Einschalten von `?1004` aus dem Bild löst in
//   xterm.js von selbst eine Fokusmeldung aus; die zählt nicht, später nur echte Wechsel. In diesem Ticket schickt die
//   Ansicht nichts (`onInput` fehlt); Ticket 67 schliesst die Eingaben an.

import type { IDisposable, IParser } from '@xterm/xterm';
import { suppressAnswers } from '../../shared/terminalAnswers';
import { isResize, type ScreenItem, type TerminalImage } from '../../shared/terminalImage';

/** Was die Ansicht von xterm.js braucht; das Browser-Paket hat es, in Node auch ohne `open()`. */
export interface GuestTerminal {
  readonly cols: number;
  readonly rows: number;
  readonly parser: IParser;
  resize(cols: number, rows: number): void;
  write(data: string, callback?: () => void): void;
  onData(listener: (data: string) => void): IDisposable;
}

export class GuestScreen {
  /** Schreibt gerade ein Bild: Was xterm.js dabei von selbst meldet, ist keine Eingabe. */
  private building = 0;
  private readonly disposables: IDisposable[] = [];

  constructor(
    private readonly term: GuestTerminal,
    private readonly onInput: ((data: string) => void) | null = null,
  ) {
    this.disposables.push(suppressAnswers(term, () => true));
    this.disposables.push(
      term.onData((data) => {
        if (this.building === 0) this.onInput?.(data);
      }),
    );
  }

  /** Baut die Ansicht aus einem Bild auf: erst die Grösse des Bilds, dann sein Inhalt. */
  show(image: TerminalImage, done?: () => void): void {
    if (this.term.cols !== image.cols || this.term.rows !== image.rows) this.term.resize(image.cols, image.rows);
    this.building++;
    this.term.write(image.data, () => {
      this.building--;
      done?.();
    });
  }

  /** Ausgabe und Grössen nach dem Bild, der Reihe nach; `resized` nach jeder neuen Grösse. */
  apply(items: readonly ScreenItem[], resized?: () => void): void {
    for (const item of items) {
      if (isResize(item)) {
        this.term.write('', () => {
          this.term.resize(item.cols, item.rows);
          resized?.();
        });
      } else {
        this.term.write(item.data);
      }
    }
  }

  dispose(): void {
    for (const d of this.disposables.splice(0)) d.dispose();
  }
}

/** Fläche in CSS-Pixeln. */
export interface Size {
  width: number;
  height: number;
}

/**
 * Wie stark die Ansicht verkleinert wird: Passt sie in die Fläche, gar nicht (1); ist sie zu breit, zu hoch oder beides,
 * so weit, dass sie ganz hineinpasst. Vergrössert wird nie.
 */
export function fitScale(content: Size, area: Size): number {
  if (content.width <= 0 || content.height <= 0 || area.width <= 0 || area.height <= 0) return 1;
  return Math.min(1, area.width / content.width, area.height / content.height);
}

/** Kleinste Schrift einer verkleinerten Ansicht; darunter wäre nichts mehr zu lesen. */
export const MIN_GUEST_FONT = 6;

/**
 * Die Schriftgrösse, mit der eine Ansicht in die Fläche passt: die eigene, verkleinert um `fitScale`, auf halbe Pixel
 * abgerundet und nie unter `MIN_GUEST_FONT`.
 */
export function scaledFontSize(fontSize: number, scale: number): number {
  if (scale >= 1) return fontSize;
  return Math.max(MIN_GUEST_FONT, Math.floor(fontSize * scale * 2) / 2);
}
