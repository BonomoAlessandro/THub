// Die Spiegel aller Tabs (Ticket 66): Der Workspace-Kern lässt sie entstehen und enden (Port `TerminalMirrors`), die
// Gastgeber-Seite schaut ihnen zu (`watch`). Lädt `@xterm/headless` erst mit dem ersten Spiegel; ohne Freigabe nie.
// Ohne Electron.

import type { TerminalColors } from '../../shared/terminalColors';
import type { MirrorOptions, TerminalMirrors } from '../workspace/ports';
import { loadHeadless, type HeadlessKit } from './headless';
import { TabMirror } from './mirror';

/** Wer einem Tab zuschaut: bekommt seinen Spiegel, sobald es einen gibt, einen neuen nach einem Überlauf, `null` danach. */
export type MirrorWatcher = (mirror: TabMirror | null) => void;

export interface MirrorHubOptions {
  /** Die Terminal-Farben des geltenden Designs, für Antworten auf Farbanfragen. */
  colors(): TerminalColors;
  /** Lädt xterm.js ohne Anzeige; für Tests ersetzbar, die zählen, ob es geladen wird. */
  load?: () => HeadlessKit;
}

export class MirrorHub implements TerminalMirrors {
  private readonly mirrors = new Map<string, TabMirror>();
  private readonly watchers = new Map<string, Set<MirrorWatcher>>();
  private kit: HeadlessKit | null = null;
  /** Wie oft xterm.js ohne Anzeige geladen wurde (höchstens einmal). */
  loads = 0;

  constructor(private readonly options: MirrorHubOptions) {}

  create(tabId: string, options: MirrorOptions): TabMirror {
    this.remove(tabId, 'now');
    const mirror = new TabMirror(this.headless(), { ...options, colors: () => this.options.colors() });
    // Nach einem Überlauf braucht, wer zuschaut, ein neues Bild.
    mirror.onScreen({ reset: () => this.notify(tabId) });
    this.mirrors.set(tabId, mirror);
    this.notify(tabId);
    return mirror;
  }

  remove(tabId: string, how: 'drain' | 'now'): void {
    const mirror = this.mirrors.get(tabId);
    if (!mirror) return;
    this.mirrors.delete(tabId);
    if (how === 'drain') mirror.close();
    else mirror.dispose();
    this.notify(tabId);
  }

  /** Der Spiegel eines Tabs, falls es einen gibt. */
  get(tabId: string): TabMirror | undefined {
    return this.mirrors.get(tabId);
  }

  /** Wie viele Spiegel es gibt. */
  get size(): number {
    return this.mirrors.size;
  }

  /** Schaut einem Tab zu: sofort mit dem jetzigen Spiegel (oder `null`), danach bei jedem Wechsel. */
  watch(tabId: string, watcher: MirrorWatcher): () => void {
    let set = this.watchers.get(tabId);
    if (!set) {
      set = new Set();
      this.watchers.set(tabId, set);
    }
    set.add(watcher);
    watcher(this.mirrors.get(tabId) ?? null);
    return () => {
      const current = this.watchers.get(tabId);
      current?.delete(watcher);
      if (current?.size === 0) this.watchers.delete(tabId);
    };
  }

  /** Erfüllt sich, wenn alle Spiegel verarbeitet haben, was sie bis jetzt angenommen haben (für Tests). */
  async whenIdle(): Promise<void> {
    await Promise.all([...this.mirrors.values()].map((m) => m.whenIdle()));
  }

  /** Beim Beenden: alle Spiegel sofort weg. */
  disposeAll(): void {
    for (const tabId of [...this.mirrors.keys()]) this.remove(tabId, 'now');
  }

  private headless(): HeadlessKit {
    if (!this.kit) {
      this.kit = (this.options.load ?? loadHeadless)();
      this.loads++;
    }
    return this.kit;
  }

  private notify(tabId: string): void {
    const mirror = this.mirrors.get(tabId) ?? null;
    for (const watcher of [...(this.watchers.get(tabId) ?? [])]) watcher(mirror);
  }
}
