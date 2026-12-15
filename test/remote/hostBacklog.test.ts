import { describe, expect, it } from 'vitest';
import type { TabMirror } from '../../src/main/mirror/mirror';
import {
  HostSide,
  OUTPUT_HOLD_BYTES,
  SCREEN_INTERVAL_MS,
  UNCONFIRMED_LIMIT_CHARS,
  type SessionHub,
  type SessionMessage,
} from '../../src/main/remote/hostSide';
import type { SessionListener } from '../../src/main/remote/machines';
import type { ScreenItem, TerminalImage } from '../../src/shared/terminalImage';
import { startWorkspace } from '../support/harness';

// Rückstau bei der Gastgeber-Seite (Ticket 71) mit nachgemachten Sitzungen und einem nachgemachten Spiegel: Ab 1 MiB im
// Sendepuffer geht keine Ausgabe, Stand und Quittungen aber schon; sind mehr als 256 KB Ausgabe unbestätigt, verfällt die
// aufgelaufene, und ein neues Bild kommt erst, wenn der Gast alles Gesendete bestätigt hat.

class Hub implements SessionHub {
  listener: SessionListener | null = null;
  /** Was Electron noch nicht ans Netz gegeben hat. */
  buffered = 0;
  readonly sent: Record<string, unknown>[] = [];

  subscribeSessions(listener: SessionListener): () => void {
    this.listener = listener;
    return () => (this.listener = null);
  }

  sendSession(_peer: string, _role: unknown, message: SessionMessage | readonly SessionMessage[]): boolean {
    for (const m of Array.isArray(message) ? message : [message]) {
      this.sent.push(JSON.parse(new TextDecoder().decode(m as Uint8Array)) as Record<string, unknown>);
    }
    return true;
  }

  backlog(): number {
    return this.buffered;
  }

  types(): string[] {
    return this.sent.map((m) => m.type as string);
  }

  /** Was der Gast schickt. */
  guest(message: Record<string, unknown>): void {
    this.listener?.message?.('gast', 'host', new TextEncoder().encode(JSON.stringify({ t: 0, ...message })));
  }
}

class Mirror {
  readonly scrollbacks: number[] = [];
  item: ((item: ScreenItem) => void) | null = null;
  seq = 0;

  onScreen(listener: { item?(item: ScreenItem): void }): () => void {
    this.item = listener.item ?? null;
    return () => (this.item = null);
  }

  requestImage(done: (image: TerminalImage) => void, scrollback = 1000): void {
    this.scrollbacks.push(scrollback);
    done({ cols: 80, rows: 24, seq: this.seq, data: 'Bild' });
  }

  output(data: string): number {
    this.item?.({ seq: ++this.seq, data });
    return this.seq;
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
  hub.guest({ type: 'watch', tabId: h.activeTab()!.id });
  return { h, hub, mirror, tab: h.activeTab()!.id };
}

describe('Rückstau bei der Gastgeber-Seite', () => {
  it('ab 1 MiB im Sendepuffer keine Ausgabe, Stand und Quittungen aber schon; danach geht es weiter', () => {
    const { h, hub, mirror, tab } = setup();
    expect(hub.types()).toContain('image');
    hub.buffered = OUTPUT_HOLD_BYTES;
    mirror.output('wartet');
    h.clock.advance(2 * SCREEN_INTERVAL_MS);
    expect(hub.types()).not.toContain('stream');
    // Stand und Quittung gehen trotzdem.
    h.workspace.renameTab(tab, 'umbenannt');
    hub.guest({ type: 'window', foreground: true, showsHost: true, n: 1 });
    h.clock.advance(1000);
    expect(hub.types().filter((t) => t === 'state').length).toBeGreaterThanOrEqual(2);
    expect(hub.sent.some((m) => m.type === 'ack' && m.ack === 1)).toBe(true);
    expect(hub.types()).not.toContain('stream');
    // Der Sendepuffer leert sich: Die Ausgabe geht beim nächsten Nachsehen.
    hub.buffered = 0;
    h.clock.advance(SCREEN_INTERVAL_MS);
    expect(hub.sent.filter((m) => m.type === 'stream')).toHaveLength(1);
  });

  it('mehr als 256 KB unbestätigt: Die aufgelaufene Ausgabe verfällt, ein neues Bild kommt erst nach der Bestätigung', () => {
    const { h, hub, mirror, tab } = setup();
    const chunk = 'x'.repeat(64 * 1024);
    let lastSent = 0;
    // Ohne Bestätigung des Gasts: Nach gut 256 KB geht keine Ausgabe mehr.
    for (let i = 0; i < 12; i++) {
      mirror.output(chunk);
      h.clock.advance(SCREEN_INTERVAL_MS);
    }
    const streams = hub.sent.filter((m) => m.type === 'stream') as { items: ScreenItem[] }[];
    const chars = streams.reduce((sum, s) => sum + s.items.reduce((n, i) => n + ('data' in i ? i.data.length : 0), 0), 0);
    expect(chars).toBeGreaterThan(UNCONFIRMED_LIMIT_CHARS);
    expect(chars).toBeLessThanOrEqual(UNCONFIRMED_LIMIT_CHARS + 128 * 1024);
    lastSent = streams.at(-1)!.items.at(-1)!.seq;
    const images = mirror.scrollbacks.length;
    // Eine Bestätigung, die nicht alles nennt, ändert nichts.
    hub.guest({ type: 'seen', tabId: tab, seq: lastSent - 1 });
    mirror.output('mehr');
    h.clock.advance(SCREEN_INTERVAL_MS);
    expect(mirror.scrollbacks.length).toBe(images);
    expect(hub.sent.filter((m) => m.type === 'stream')).toHaveLength(streams.length);
    // Alles bestätigt: ein neues Bild, danach wieder Ausgabe.
    hub.guest({ type: 'seen', tabId: tab, seq: lastSent });
    expect(mirror.scrollbacks.length).toBe(images + 1);
    expect(hub.types().at(-1)).toBe('image');
    mirror.output('weiter');
    h.clock.advance(SCREEN_INTERVAL_MS);
    expect(hub.types().at(-1)).toBe('stream');
  });

  it('ein neues Bild nach einem Überlauf zählt, was schon unbestätigt unterwegs ist (Nacharbeit nach dem Review)', () => {
    const { h, hub, mirror } = setup();
    const chunk = 'x'.repeat(64 * 1024);
    // 192 KB unterwegs, unbestätigt.
    for (let i = 0; i < 3; i++) {
      mirror.output(chunk);
      h.clock.advance(SCREEN_INTERVAL_MS);
    }
    expect(hub.sent.filter((m) => m.type === 'stream')).toHaveLength(3);
    // Mehr als 512 KB auf einmal: neues Bild.
    const images = mirror.scrollbacks.length;
    mirror.output('y'.repeat(600 * 1024));
    expect(mirror.scrollbacks.length).toBe(images + 1);
    const afterImage = hub.sent.length;
    for (let i = 0; i < 8; i++) {
      mirror.output(chunk);
      h.clock.advance(SCREEN_INTERVAL_MS);
    }
    // Die 192 KB von vorher zählen weiter: Bis 256 KB gehen noch zwei Stücke, danach wartet die Gastgeber-Seite.
    const streams = hub.sent.slice(afterImage).filter((m) => m.type === 'stream');
    expect(streams.length).toBe(2);
  });

  it('eine Bestätigung für einen anderen Tab oder ohne Zahl bewirkt nichts', () => {
    const { h, hub, mirror, tab } = setup();
    for (let i = 0; i < 8; i++) {
      mirror.output('y'.repeat(64 * 1024));
      h.clock.advance(SCREEN_INTERVAL_MS);
    }
    const images = mirror.scrollbacks.length;
    for (const seen of [{ tabId: 'anderer', seq: 999 }, { tabId: tab, seq: 'viel' }, { tabId: tab }]) hub.guest({ type: 'seen', ...seen });
    expect(mirror.scrollbacks.length).toBe(images);
  });
});
