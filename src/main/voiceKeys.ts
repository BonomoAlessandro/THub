// Die Taste für die Sprachaufnahme in ganz Windows (Ticket 83): wann THub welche Taste anmeldet und was das kleine
// Anzeigefenster zeigt, solange THub nicht im Vordergrund ist. Reine Logik über zwei Ports (voiceKeysPort.ts,
// voiceOverlay.ts); den Ablauf der Aufnahme führt der Kern, beendet und gestartet wird sie auf demselben Weg wie mit dem
// Sprach-Knopf.
//
// Eine angemeldete Taste nimmt Windows allen anderen Programmen weg. Deshalb gilt:
// - Im Vordergrund ist nichts angemeldet; dort wirkt die Taste als gewöhnlicher Tastendruck im Fenster.
// - Enter ist nur während einer Aufnahme angemeldet, und nur, wenn auch die Taste in anderen Programmen wirken soll. Es
//   wird mit dem ersten Druck sofort frei, bevor etwas anderes geschieht. Dazu gibt es eine harte Grenze, falls das Ende einer Aufnahme je nicht ankommt.

import { voiceKeyAccelerator } from '../shared/voiceKey';
import type { DictationMiss, DictationState, Settings, VoiceKeyStatus } from '../shared/types';
import { MAX_RECORDING_MS } from './workspace/dictation';
import type { CancelTimer, Clock } from './workspace/ports';

/** Tasten, die in ganz Windows THub gehören. Im Testmodus meldet der Port nie eine an. */
export interface GlobalKeys {
  /** @returns `false`, wenn sie schon einem anderen Programm gehört */
  register(accelerator: string, pressed: () => void): boolean;
  unregister(accelerator: string): void;
}

/** Was das Anzeigefenster zeigt: eine laufende Aufnahme, das wartende Enter oder warum es nicht geht. */
export interface OverlayContent {
  kind: 'starting' | 'recording' | 'sending' | 'problem';
  text: string;
  /** Der Name des Tabs; leer, wenn es um keinen geht. */
  tab: string;
}

/** Das kleine Fenster über allen anderen; `null` blendet es aus. */
export interface VoiceOverlay {
  show(content: OverlayContent | null): void;
}

export interface VoiceKeysDeps {
  keys: GlobalKeys;
  overlay: VoiceOverlay;
  clock: Clock;
  /** Die Taste ist gedrückt: beginnen oder beenden. */
  press(): void;
  /** Enter ist gedrückt: beenden und abschicken. */
  submit(): void;
  tabName(tabId: string): string;
}

const ENTER = 'Enter';
/** Länger gehört Enter nie THub, auch wenn der Kern das Ende einer Aufnahme nicht meldet. */
export const ENTER_LIMIT_MS = MAX_RECORDING_MS + 10_000;
/**
 * Windows meldet eine gehaltene Taste immer wieder, zum ersten Mal nach 250 bis 1000 ms. Solange Meldungen so dicht
 * aufeinander folgen, zählen sie als ein Druck.
 */
export const KEY_REPEAT_MS = 1100;
/** So lange steht ein Grund im Anzeigefenster. */
export const PROBLEM_MS = 4000;

/** Warum keine Aufnahme begann, sie endete oder nichts abgeschickt wurde; was fehlt, braucht keine Meldung. */
const MISSED: Record<DictationMiss, string> = {
  noTab: 'In THub ist kein Claude-Tab angezeigt',
  waiting: 'Claude wartet auf eine Antwort',
  notNow: 'Claude nimmt gerade keine Eingabe an',
};
const ENDED: Partial<Record<Extract<DictationState, { phase: 'ended' }>['reason'], string>> = {
  waiting: 'Claude wartet auf eine Antwort',
  notStarted: 'Claude hat nicht zu hören begonnen',
  lost: 'Claude hat aufgehört zuzuhören',
  limit: 'Nach 10 Minuten ist Schluss',
  claude: 'Claude ist beendet',
  closed: 'Der Tab ist beendet',
};
const UNSENT: Partial<Record<Extract<DictationState, { phase: 'submitted' }>['result'], string>> = {
  // Stimmt auch, wenn Claude den Text mit `autoSubmit` selbst genommen hat, ohne dass THub es erfuhr.
  empty: 'Kein neuer Text, THub hat nichts abgeschickt',
  notHeard: 'Claude hat nicht zugehört, nichts abgeschickt',
  late: 'Claude wurde nicht fertig, nichts abgeschickt',
  waiting: 'Claude wartet auf eine Antwort, nichts abgeschickt',
};

export class VoiceKeys {
  private settings: Pick<Settings, 'voiceButton' | 'voiceKey' | 'voiceKeyGlobal'> | null = null;
  private foreground = false;
  private stopped = false;
  /** Die zuletzt gewünschte Taste; angemeldet ist sie, wenn sie nicht einem anderen Programm gehört. */
  private wanted: string | null = null;
  private registered = false;
  /** Enter ist angemeldet; die Grenze läuft. */
  private enterLimit: CancelTimer | null = null;
  /** Für diese Aufnahme gehört Enter wieder den anderen: gedrückt, oder die Grenze ist erreicht. */
  private enterDone = false;
  private run: { tabId: string; kind: 'starting' | 'recording' | 'sending' } | null = null;
  private problem: { text: string; tab: string; cancel: CancelTimer } | null = null;
  private pressedAt = -Infinity;
  private shown = '';

  constructor(private readonly deps: VoiceKeysDeps) {}

  settingsChanged(settings: Pick<Settings, 'voiceButton' | 'voiceKey' | 'voiceKeyGlobal'>): void {
    this.settings = settings;
    this.sync();
  }

  /** THub hat den Fokus bekommen oder verloren. */
  foregroundChanged(foreground: boolean): void {
    this.foreground = foreground;
    this.sync();
  }

  /** Der Kern meldet einen Schritt der Aufnahme. */
  dictation(state: DictationState): void {
    switch (state.phase) {
      case 'starting':
        this.enterDone = false;
        this.setProblem(null);
        this.run = { tabId: state.tabId, kind: 'starting' };
        break;
      case 'recording':
        this.run = { tabId: state.tabId, kind: 'recording' };
        break;
      case 'ended':
        this.run = state.reason === 'enter' ? { tabId: state.tabId, kind: 'sending' } : null;
        this.setProblem(ENDED[state.reason], state.tabId);
        break;
      case 'submitted':
        this.run = null;
        this.setProblem(UNSENT[state.result], state.tabId);
        break;
      case 'refused':
        this.setProblem(state.reason === 'notReady' ? 'Das Diktat ist in Claude nicht bereit' : MISSED.notNow, state.tabId);
        break;
      case 'closed':
        return;
    }
    this.sync();
  }

  /** Der Klick, den die Taste auslöst, fand keinen Knopf oder keine bereite Eingabe. */
  missed(reason: DictationMiss): void {
    this.setProblem(MISSED[reason]);
    this.sync();
  }

  /** Beim Beenden: alles frei, nichts mehr anzeigen. */
  stop(): void {
    this.stopped = true;
    this.run = null;
    this.setProblem(null);
    this.sync();
  }

  /**
   * Ob die gewählte Taste in anderen Programmen geht, für die Einstellungen. Im Vordergrund ist sie nicht angemeldet;
   * dann meldet THub sie für einen Augenblick an, um es zu erfahren.
   */
  status(): VoiceKeyStatus {
    const { settings } = this;
    if (!settings?.voiceKey) return 'none';
    const accelerator = voiceKeyAccelerator(settings.voiceKey);
    if (!accelerator) return 'windowOnly';
    if (this.wanted === accelerator) return this.registered ? 'free' : 'taken';
    if (this.stopped) return 'free';
    if (!this.deps.keys.register(accelerator, () => undefined)) return 'taken';
    this.deps.keys.unregister(accelerator);
    return 'free';
  }

  // ---------- An- und Abmelden ----------

  private sync(): void {
    const { settings } = this;
    const background = !this.stopped && !this.foreground;
    const wanted =
      background && settings?.voiceButton && settings.voiceKeyGlobal ? voiceKeyAccelerator(settings.voiceKey) : null;
    if (wanted !== this.wanted) this.setKey(wanted);
    const listening = this.run !== null && this.run.kind !== 'sending';
    this.setEnter(this.registered && listening && !this.enterDone);
    this.show(background);
  }

  /** Gehört sie einem anderen Programm, versucht THub es mit dem nächsten Wechsel in den Hintergrund wieder. */
  private setKey(wanted: string | null): void {
    if (this.wanted && this.registered) this.deps.keys.unregister(this.wanted);
    this.wanted = wanted;
    this.registered = wanted !== null && this.deps.keys.register(wanted, () => this.keyPressed());
  }

  private setEnter(wanted: boolean): void {
    if (wanted === (this.enterLimit !== null)) return;
    if (!wanted) {
      this.enterLimit?.();
      this.enterLimit = null;
      this.deps.keys.unregister(ENTER);
      return;
    }
    if (!this.deps.keys.register(ENTER, () => this.enterPressed())) return;
    this.enterLimit = this.deps.clock.schedule(ENTER_LIMIT_MS, () => this.releaseEnter());
  }

  private releaseEnter(): void {
    this.enterDone = true;
    this.setEnter(false);
  }

  private keyPressed(): void {
    const now = this.deps.clock.now();
    const held = now - this.pressedAt < KEY_REPEAT_MS;
    this.pressedAt = now;
    if (!held) this.deps.press();
  }

  private enterPressed(): void {
    // Zuerst frei: Was danach auch geschieht, das nächste Enter gehört wieder dem anderen Programm.
    this.releaseEnter();
    this.deps.submit();
  }

  // ---------- Anzeigefenster ----------

  private setProblem(text: string | null | undefined, tabId?: string): void {
    this.problem?.cancel();
    this.problem = null;
    // Nur, wenn es jemand im Hintergrund sieht: Im Fenster von THub sagt es der Hinweis am Knopf.
    if (!text || this.foreground) return;
    const cancel = this.deps.clock.schedule(PROBLEM_MS, () => {
      this.problem = null;
      this.sync();
    });
    this.problem = { text, tab: tabId ? this.deps.tabName(tabId) : '', cancel };
  }

  private show(background: boolean): void {
    const content = background ? this.content() : null;
    const key = JSON.stringify(content);
    if (key === this.shown) return;
    this.shown = key;
    this.deps.overlay.show(content);
  }

  private content(): OverlayContent | null {
    if (this.run) {
      const { kind, tabId } = this.run;
      const text = { starting: 'Aufnahme beginnt', recording: 'Claude hört zu', sending: 'Wird abgeschickt' }[kind];
      return { kind, text, tab: this.deps.tabName(tabId) };
    }
    return this.problem && { kind: 'problem', text: this.problem.text, tab: this.problem.tab };
  }
}
