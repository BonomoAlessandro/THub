// Wachhalten aus zwei Gründen (Ticket 70, Spezifikation „Fernsteuerung“ → „Wachhalten“), ohne Electron: von Hand
// (Schalter in der Titelleiste, Einstellung des Kerns) und durch die Freigabe („nur Rechner“, wenn die Freigabe und ihre
// Einstellung an sind und der Rechner am Netzteil hängt oder keinen Akku hat). Wirksam ist die höhere Stufe.
//
// - Aussetzen durch einen Gast hebt beide Gründe sofort auf, nur im Arbeitsspeicher; die Einstellungen bleiben. Es endet,
//   wenn ein Gast wieder einschaltet, nach dem nächsten Aufwachen jemand den Rechner benutzt (ein Aufwachen ohne Eingabe
//   zählt nicht: Windows weckt ihn auch für Updates, und danach soll er wieder einschlafen), jemand am Rechner die
//   Steuerung zurückholt oder das Wachhalten von Hand einschaltet, die Freigabe ausgeht, und mit THub.
// - Scheitert das Setzen einer Stufe, hält der Port danach nichts mehr wach. Die Freigabe gilt dann als gescheitert und
//   versucht es erst beim nächsten Wechsel ihres Grunds wieder (Freigabe, Einstellung, Netzteil, Aussetzen).
// - Den Port Wachhalten bedient der Kern; dieses Modul rechnet nur aus, was gilt, und meldet jede Änderung.

import type { KeepAwakeState } from '../../shared/types';
import type { CancelTimer, Clock, Energy, KeepAwakeLevel, PowerSource } from './ports';

/** In diesem Abstand prüft der Kern nach einem Aufwachen, ob jemand den Rechner benutzt hat, solange ausgesetzt ist. */
export const INPUT_CHECK_MS = 5000;

/** Welcher Grund eine Stufe hält: die eigene Wahl oder die Freigabe. */
export type KeepAwakeReason = 'hand' | 'sharing';

const RANK: Record<KeepAwakeLevel, number> = { off: 0, system: 1, display: 2 };

/** Ob `a` mehr wach hält als `b`. */
export function higherLevel(a: KeepAwakeLevel, b: KeepAwakeLevel): boolean {
  return RANK[a] > RANK[b];
}

const POWER_SOURCES: readonly PowerSource[] = ['ac', 'battery', 'none'];

export interface KeepAwakeReasonsDeps {
  clock: Clock;
  /** Netzteil, Aufwachen und Eingaben danach; ohne den Port gilt der Rechner als am Netzteil, und nichts wacht auf. */
  energy?: Energy;
  /** Die eigene Wahl aus den Einstellungen: `off` oder die gewählte Stufe. */
  hand(): KeepAwakeLevel;
  /** Etwas hat sich geändert, das die wirksame Stufe oder ihren Stand ändern kann. */
  changed(): void;
}

export class KeepAwakeReasons {
  /** Die Freigabe ist an. */
  private sharing = false;
  /** „Rechner wach halten, solange die Freigabe an ist“; Vorgabe an. */
  private setting = true;
  private power: PowerSource;
  /** Ein Gast hat ausgesetzt: sein Name. */
  private pausedBy: string | null = null;
  /** Seit dem Aussetzen ist der Rechner aufgewacht; ab dann zählt eine Eingabe am Rechner. */
  private resumedSincePause = false;
  private inputTimer: CancelTimer | null = null;
  /** Das Wachhalten durch die Freigabe scheiterte; bis zum nächsten Wechsel ihres Grunds kein neuer Versuch. */
  private sharingFailed = false;
  private stopEnergy: (() => void) | null;

  constructor(private readonly deps: KeepAwakeReasonsDeps) {
    this.power = readPower(deps.energy?.power()) ?? 'ac';
    this.stopEnergy =
      deps.energy?.subscribe({
        power: (source) => this.powerChanged(source),
        resume: () => this.resumed(),
      }) ?? null;
  }

  /** Die wirksame Stufe: die höhere aus beiden Gründen, `off` während des Aussetzens. */
  level(): KeepAwakeLevel {
    if (this.pausedBy !== null) return 'off';
    const hand = this.deps.hand();
    const sharing: KeepAwakeLevel = this.sharingState() === 'awake' ? 'system' : 'off';
    return higherLevel(sharing, hand) ? sharing : hand;
  }

  /** Welcher Grund diese Stufe hält; bei Gleichstand die eigene Wahl, damit ein Fehler wie bisher gilt. */
  owner(level: KeepAwakeLevel): KeepAwakeReason {
    return this.pausedBy === null && this.deps.hand() === level ? 'hand' : 'sharing';
  }

  state(): KeepAwakeState {
    return { level: this.level(), sharing: this.sharingState(), pausedBy: this.pausedBy };
  }

  /** Freigabe an oder aus und ihre Einstellung. Geht die Freigabe aus, endet ein Aussetzen. */
  sharingChanged(sharing: boolean, setting: boolean): void {
    if (sharing === this.sharing && setting === this.setting) return;
    this.sharing = sharing;
    this.setting = setting;
    if (!sharing) this.endPause();
    this.update();
  }

  /** Ein Gast setzt das Wachhalten aus; ein weiterer Gast nur mit seinem Namen. */
  pause(guestName: string): void {
    if (this.pausedBy === guestName) return;
    if (this.pausedBy === null) this.resumedSincePause = false;
    this.pausedBy = guestName;
    this.update();
  }

  /** Ein Gast schaltet „Wach halten“ wieder ein. */
  unpause(): void {
    if (this.endPause()) this.update();
  }

  /**
   * Am Rechner selbst: Steuerung zurückgeholt oder das Wachhalten von Hand eingeschaltet. Das Aussetzen endet; der Kern
   * meldet die neue Stufe selbst.
   */
  endPauseHere(): boolean {
    return this.endPause();
  }

  /** Das Setzen einer Stufe scheiterte; der Port hält nichts mehr wach. Die Freigabe versucht es erst wieder später. */
  setFailed(): void {
    if (this.sharingState() === 'awake' && this.pausedBy === null) this.sharingFailed = true;
  }

  /** Beim Beenden von THub: nichts mehr melden, nichts mehr prüfen. */
  stop(): void {
    this.stopEnergy?.();
    this.stopEnergy = null;
    this.stopInputCheck();
  }

  private sharingState(): KeepAwakeState['sharing'] {
    if (!this.sharing || !this.setting) return 'off';
    if (this.power === 'battery') return 'battery';
    return this.sharingFailed ? 'failed' : 'awake';
  }

  /** Beendet ein Aussetzen; ob eines lief. */
  private endPause(): boolean {
    if (this.pausedBy === null) return false;
    this.pausedBy = null;
    this.resumedSincePause = false;
    this.stopInputCheck();
    return true;
  }

  /** Hält die Freigabe gerade nichts wach (aus, auf Akku, ausgesetzt), gilt ein früherer Fehler nicht mehr. */
  private clearFailure(): void {
    if (this.pausedBy !== null || !this.sharing || !this.setting || this.power === 'battery') this.sharingFailed = false;
  }

  private update(): void {
    this.clearFailure();
    this.deps.changed();
  }

  private powerChanged(source: unknown): void {
    const power = readPower(source);
    if (!power || power === this.power) return;
    this.power = power;
    this.update();
  }

  /** Aufgewacht: Ist ausgesetzt, zählt ab jetzt eine Eingabe am Rechner. */
  private resumed(): void {
    if (this.pausedBy === null || !this.stopEnergy) return;
    this.resumedSincePause = true;
    this.checkInput();
  }

  /** Hat seit dem letzten Aufwachen jemand den Rechner benutzt, endet das Aussetzen; sonst in 5 Sekunden wieder. */
  private checkInput(): void {
    this.stopInputCheck();
    if (this.pausedBy === null || !this.resumedSincePause || !this.stopEnergy) return;
    if (this.deps.energy?.usedSinceResume() === true) {
      this.endPause();
      this.update();
      return;
    }
    this.inputTimer = this.deps.clock.schedule(INPUT_CHECK_MS, () => {
      this.inputTimer = null;
      this.checkInput();
    });
  }

  private stopInputCheck(): void {
    this.inputTimer?.();
    this.inputTimer = null;
  }
}

function readPower(value: unknown): PowerSource | undefined {
  return POWER_SOURCES.includes(value as PowerSource) ? (value as PowerSource) : undefined;
}
