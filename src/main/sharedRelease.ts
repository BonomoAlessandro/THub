/**
 * Etwas, das mehrere zugleich gelöst halten können, ohne voneinander zu wissen: die Bremse der Oberfläche, gelöst für den
 * Stand der Spiegel (Ticket 66) und für eine Aufnahme über den Sprach-Knopf (Ticket 81). Gelöst wird mit dem Ersten,
 * gesetzt erst wieder mit dem Letzten; sonst zöge der eine sie an, während der andere sie noch braucht.
 */
export class SharedRelease {
  private holders = 0;

  /**
   * @param release löst sie; `false`, wenn es gerade nichts zu lösen gibt (kein Fenster): Dann zählt der Aufruf nicht
   * @param restore setzt sie wieder
   */
  constructor(
    private readonly release: () => boolean,
    private readonly restore: () => void,
  ) {}

  /** Löst und liefert, wie man seinen Teil wieder setzt; mehrfach aufgerufen zählt das nur einmal. */
  hold(): () => void {
    if (this.holders === 0 && !this.release()) return () => undefined;
    this.holders++;
    let held = true;
    return () => {
      if (!held) return;
      held = false;
      this.holders--;
      if (this.holders === 0) this.restore();
    };
  }
}
