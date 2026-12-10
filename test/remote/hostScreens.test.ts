import { describe, expect, it } from 'vitest';
import type { TabMirror } from '../../src/main/mirror/mirror';
import { HostSide, SCREEN_INTERVAL_MS, type SessionHub, type SessionMessage } from '../../src/main/remote/hostSide';
import type { SessionListener } from '../../src/main/remote/machines';
import type { ScreenItem, TerminalImage } from '../../src/shared/terminalImage';
import { startWorkspace } from '../support/harness';

// Gastgeber-Seite und Bild (Ticket 66, Nacharbeit nach dem Review) mit nachgemachten Sitzungen und einem nachgemachten
// Spiegel: Geht ein Bild nicht durch, hat das nächste weniger Scrollback; geht nur ein Stück Ausgabe nicht durch, nicht.

/** Sitzungen, die Nachrichten einer Art ablehnen können. */
class Hub implements SessionHub {
  listener: SessionListener | null = null;
  /** Diese Arten nimmt die Sitzung nicht an. */
  refuse = new Set<string>();
  readonly sent: { type: string; scrollback?: number }[] = [];

  subscribeSessions(listener: SessionListener): () => void {
    this.listener = listener;
    return () => (this.listener = null);
  }

  sendSession(_peer: string, _role: unknown, message: SessionMessage | readonly SessionMessage[]): boolean {
    // Seit Ticket 71 trägt ein Paket auch mehrere Nachrichten; abgelehnt wird es ganz.
    const list = (Array.isArray(message) ? message : [message]).map(
      (m) => JSON.parse(new TextDecoder().decode(m as Uint8Array)) as { type: string },
    );
    if (list.some((msg) => this.refuse.has(msg.type))) return false;
    for (const msg of list) this.sent.push({ type: msg.type });
    return true;
  }
}

/** Ein Spiegel, der jedes Bild sofort liefert und sich merkt, mit wie viel Scrollback es verlangt war. */
class Mirror {
  readonly scrollbacks: number[] = [];
  item: ((item: ScreenItem) => void) | null = null;

  onScreen(listener: { item?(item: ScreenItem): void }): () => void {
    this.item = listener.item ?? null;
    return () => (this.item = null);
  }

  requestImage(done: (image: TerminalImage) => void, scrollback = 1000): void {
    this.scrollbacks.push(scrollback);
    done({ cols: 80, rows: 24, seq: 0, data: '' });
  }
}

function setup() {
  const h = startWorkspace();
  const hub = new Hub();
  const mirror = new Mirror();
  const side = new HostSide({
    workspace: h.workspace,
    sessions: hub,
    clock: h.clock,
    mirrors: { watch: (_tabId, watcher) => (watcher(mirror as unknown as TabMirror), () => undefined) },
  });
  side.start();
  hub.listener?.opened?.('gast', 'host');
  const watch = new TextEncoder().encode(JSON.stringify({ type: 'watch', tabId: h.activeTab()!.id }));
  hub.listener?.message?.('gast', 'host', watch);
  return { h, hub, mirror };
}

describe('Gastgeber-Seite: Bild und Ausgabe, die nicht durchgehen', () => {
  it('geht ein Stück Ausgabe nicht durch, kommt ein neues Bild mit dem vollen Scrollback', () => {
    const { h, hub, mirror } = setup();
    expect(mirror.scrollbacks).toEqual([1000]);
    hub.refuse.add('stream');
    mirror.item?.({ seq: 1, data: 'x' });
    h.clock.advance(SCREEN_INTERVAL_MS);
    hub.refuse.clear();
    h.clock.advance(SCREEN_INTERVAL_MS);
    expect(mirror.scrollbacks).toEqual([1000, 1000]);
    expect(hub.sent.filter((m) => m.type === 'image')).toHaveLength(2);
  });

  it('geht ein Bild nicht durch, hat das nächste weniger Scrollback, danach nur den sichtbaren Bereich', () => {
    const { h, hub, mirror } = setup();
    hub.refuse.add('image');
    // Der Gast meldet den Tab noch einmal: Jede Meldung ergibt ein neues Bild.
    const watch = new TextEncoder().encode(JSON.stringify({ type: 'watch', tabId: h.activeTab()!.id }));
    hub.listener?.message?.('gast', 'host', watch);
    h.clock.advance(SCREEN_INTERVAL_MS);
    h.clock.advance(SCREEN_INTERVAL_MS);
    expect(mirror.scrollbacks).toEqual([1000, 1000, 200, 0]);
    hub.refuse.clear();
    h.clock.advance(SCREEN_INTERVAL_MS);
    expect(mirror.scrollbacks.at(-1)).toBe(0);
    expect(hub.sent.filter((m) => m.type === 'image')).toHaveLength(2);
  });
});
