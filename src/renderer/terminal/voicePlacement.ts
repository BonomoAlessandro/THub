// Wo der Sprach-Knopf steht (Ticket 81): im Rand der Terminal-Karte links von Claudes Eingabe, auf der Höhe ihrer ersten
// Zeile mit dem `❯`. Reine Rechnung ohne DOM; die Masse liefert VoiceButton.tsx.

import type { TabSnapshot } from '../../shared/types';

/** Mindesthöhe der Klickfläche: etwas mehr als der Kreis von 28 px, damit man ihn auch knapp daneben trifft. */
export const VOICE_MIN_HEIGHT = 36;

/** Eine neue Lage gilt erst, wenn sie so lange gleich blieb: Claude zeichnet laufend neu (wie bei den Hinweisen). */
export const VOICE_SETTLE_MS = 100;

/**
 * Fehlt der Cursor so lange in der Eingabe, ist sie nicht bereit (etwa weil ein Menü offen ist, das sie stehen lässt), und
 * der Knopf wird blass. Beim Zeichnen hat Claude ihn immer wieder kurz anderswo; dabei soll nichts flackern.
 */
export const CURSOR_AWAY_MS = 1000;

/** Lage der Klickfläche in der Karte, in CSS-Pixeln ab ihrer Oberkante. */
export interface VoicePlace {
  top: number;
  height: number;
}

export interface VoiceMeasures {
  /** Innere Oberkante und Höhe der Karte; die Oberkante vom oberen Fensterrand. */
  cardTop: number;
  cardHeight: number;
  /** Oberkante der obersten sichtbaren Zeile, vom oberen Fensterrand. */
  terminalTop: number;
  rowHeight: number;
  /** Die Zeile mit dem `❯`. */
  promptRow: number;
}

/**
 * Die Klickfläche, mittig auf der Zeile mit dem `❯` und mindestens so hoch wie sie; der Kreis steht in ihrer Mitte.
 * Ragte sie oben oder unten aus der Karte (sehr niedriges Fenster), rückt sie hinein.
 */
export function voicePlace({ cardTop, cardHeight, terminalTop, rowHeight, promptRow }: VoiceMeasures): VoicePlace {
  const height = Math.min(Math.max(rowHeight, VOICE_MIN_HEIGHT), cardHeight);
  const middle = terminalTop - cardTop + (promptRow + 0.5) * rowHeight;
  return { top: Math.max(0, Math.min(Math.round(middle - height / 2), cardHeight - height)), height };
}

/**
 * Hält den Knopf ruhig: Er übernimmt eine neue Lage erst, wenn sie `VOICE_SETTLE_MS` lang gleich blieb, die erste sofort.
 * Steht keine Eingabe im Bild (Rückfrage, Menü, nach oben gescrollt) oder fehlt ihr dauerhaft der Cursor, bleibt er, wo er
 * ist, und gilt als nicht bedienbar. Die Zeit kommt von aussen.
 */
export class SteadyVoice {
  private shownPlace: VoicePlace | null = null;
  private shownPresent = false;
  private pending: VoicePlace | null = null;
  private since: number | null = null;
  /** Der Cursor steht in der Eingabe; ein Wechsel gilt erst nach einer Weile, seit `cursorSince`. */
  private cursor = true;
  private cursorSince: number | null = null;

  /** Wo der Knopf steht; `null`, solange in diesem Tab noch nie eine Eingabe zu sehen war. */
  get place(): VoicePlace | null {
    return this.shownPlace;
  }

  /** Claudes Eingabe steht im Bild und nimmt Tasten an. */
  get present(): boolean {
    return this.shownPresent && this.cursor;
  }

  /** Claudes Eingabe nimmt Tasten an, auch wenn sie nach oben gescrollt nicht im Bild ist. */
  get ready(): boolean {
    return this.cursor;
  }

  /**
   * Eine neue Messung.
   * @param place `null` ohne Eingabe im Bild
   * @param cursor der Cursor steht in der Eingabe; `null`, wenn es keine gibt, auch nicht ausserhalb des Bilds
   * @returns wann frühestens wieder zu messen ist, in ms ab jetzt; `null`, wenn nichts ansteht
   */
  measured(place: VoicePlace | null, cursor: boolean | null, now: number): number | null {
    const next = [this.placeMeasured(place, now), cursor === null ? null : this.cursorMeasured(cursor, now)];
    const due = next.filter((ms) => ms !== null);
    return due.length > 0 ? Math.min(...due) : null;
  }

  private cursorMeasured(cursor: boolean, now: number): number | null {
    if (cursor === this.cursor) {
      this.cursorSince = null;
      return null;
    }
    this.cursorSince ??= now;
    const left = this.cursorSince + (cursor ? VOICE_SETTLE_MS : CURSOR_AWAY_MS) - now;
    if (left > 0) return left;
    this.cursor = cursor;
    this.cursorSince = null;
    return null;
  }

  private placeMeasured(place: VoicePlace | null, now: number): number | null {
    if (place && !this.shownPlace) return this.take(place);
    const same = place ? this.shownPresent && samePlace(place, this.shownPlace) : !this.shownPresent;
    if (same) {
      this.since = null;
      return null;
    }
    if (this.since === null || !samePlace(place, this.pending)) {
      this.pending = place;
      this.since = now;
    }
    const left = this.since + VOICE_SETTLE_MS - now;
    return left > 0 ? left : this.take(place);
  }

  private take(place: VoicePlace | null): null {
    if (place) this.shownPlace = place;
    this.shownPresent = place !== null;
    this.pending = null;
    this.since = null;
    return null;
  }
}

function samePlace(a: VoicePlace | null, b: VoicePlace | null): boolean {
  return a === b || (a !== null && b !== null && a.top === b.top && a.height === b.height);
}

/** Was darüber entscheidet, ob es den Knopf im angezeigten Tab gibt. */
export interface VoiceScope {
  /** Einstellung „Sprach-Knopf in Claude-Tabs“. */
  enabled: boolean;
  /** Die Fläche zeigt einen entfernten Rechner: Claude hörte dort auf dessen Mikrofon. */
  remote: boolean;
  /** Das Fenster zeigt gerade einen anderen Rechner, oder das Claude-Fenster im Aufgaben-Tab ist eingeklappt. */
  hidden: boolean;
  /** Ein Gast steuert; der Aufgaben-Tab gehört trotzdem dem eigenen Rechner. */
  watched: boolean;
}

/** Der Tab, neben dessen Eingabe der Knopf steht: der angezeigte, wenn darin ein eigenes Claude läuft. */
export function voiceTab(tab: TabSnapshot | undefined, scope: VoiceScope): TabSnapshot | null {
  if (!tab || !scope.enabled || scope.remote || scope.hidden) return null;
  if (tab.kind !== 'claude' || tab.paused || tab.process !== 'running') return null;
  return scope.watched && tab.special === undefined ? null : tab;
}
