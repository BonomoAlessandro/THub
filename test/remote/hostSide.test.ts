import { describe, expect, it } from 'vitest';
import { HostSide, STATE_INTERVAL_MS, type SessionHub, type SessionMessage } from '../../src/main/remote/hostSide';
import type { SessionListener } from '../../src/main/remote/machines';
import { startWorkspace } from '../support/harness';

// Gastgeber-Seite (Ticket 65, Nacharbeit nach dem Review) mit nachgemachten Sitzungen: Ein Stand gilt erst als gesendet,
// wenn die Sitzung ihn angenommen hat. Nimmt sie ihn nicht an, versucht es die Gastgeber-Seite wieder, auch ohne neue
// Änderung beim Gastgeber.

/** Sitzungen, die sich sperren lassen: `accepts` falsch heisst, `sendSession` nimmt nichts an. */
class FakeHub implements SessionHub {
  accepts = true;
  listener: SessionListener | null = null;
  /** Was angenommen wurde, als Text. */
  readonly delivered: { peer: string; text: string }[] = [];
  attempts = 0;

  subscribeSessions(listener: SessionListener): () => void {
    this.listener = listener;
    return () => (this.listener = null);
  }

  sendSession(peer: string, _role: unknown, message: SessionMessage | readonly SessionMessage[]): boolean {
    this.attempts++;
    if (!this.accepts) return false;
    // Seit Ticket 71 trägt ein Paket auch mehrere Nachrichten.
    for (const m of Array.isArray(message) ? message : [message]) {
      this.delivered.push({ peer, text: new TextDecoder().decode(m as Uint8Array) });
    }
    return true;
  }

  /** Die Tab-Namen im zuletzt angenommenen Stand eines Gasts. */
  lastNames(peer: string): string[] | undefined {
    const last = this.delivered.filter((d) => d.peer === peer).at(-1);
    return last && (JSON.parse(last.text).state.tabs as { name: string }[]).map((t) => t.name);
  }
}

function setup() {
  const h = startWorkspace({ directories: ['C:\\kunde\\web'] });
  const hub = new FakeHub();
  const side = new HostSide({ workspace: h.workspace, sessions: hub, clock: h.clock });
  side.start();
  return { h, hub, side };
}

describe('Gastgeber-Seite: nur Angenommenes gilt als gesendet', () => {
  it('nimmt die Sitzung den ersten Stand nicht an, kommt er später, ohne Änderung beim Gastgeber', () => {
    const { h, hub } = setup();
    hub.accepts = false;
    hub.listener?.opened?.('gast', 'host');
    expect(hub.delivered).toEqual([]);

    h.clock.advance(STATE_INTERVAL_MS);
    expect(hub.delivered).toEqual([]);
    hub.accepts = true;
    h.clock.advance(STATE_INTERVAL_MS);
    expect(hub.lastNames('gast')).toEqual(h.tabs().map((t) => t.name));
    // Danach nichts mehr, solange sich nichts ändert.
    const attempts = hub.attempts;
    h.clock.advance(10 * STATE_INTERVAL_MS);
    expect(hub.attempts).toBe(attempts);
  });

  it('eine Änderung, die nicht angenommen wird, geht beim nächsten Versuch; der Stand ist der neueste', () => {
    const { h, hub } = setup();
    hub.listener?.opened?.('gast', 'host');
    const tab = h.workspace.createTab({ cwd: 'C:\\kunde\\web' });
    hub.accepts = false;
    h.workspace.renameTab(tab, 'eins');
    h.clock.advance(STATE_INTERVAL_MS);
    h.workspace.renameTab(tab, 'zwei');
    h.clock.advance(STATE_INTERVAL_MS);
    expect(hub.lastNames('gast')).not.toContain('zwei');

    hub.accepts = true;
    h.clock.advance(STATE_INTERVAL_MS);
    expect(hub.lastNames('gast')).toContain('zwei');
    expect(hub.lastNames('gast')).not.toContain('eins');
  });

  it('endet die Sitzung, hört der Versuch auf', () => {
    const { h, hub } = setup();
    hub.accepts = false;
    hub.listener?.opened?.('gast', 'host');
    hub.listener?.closed?.('gast', 'host');
    const attempts = hub.attempts;
    h.clock.advance(10 * STATE_INTERVAL_MS);
    expect(hub.attempts).toBe(attempts);
  });

  it('ein Gast, der angenommen hat, bekommt den Stand nicht doppelt, während es beim anderen wiederholt', () => {
    const { h, hub } = setup();
    hub.listener?.opened?.('a', 'host');
    hub.listener?.opened?.('b', 'host');
    const tab = h.workspace.createTab({ cwd: 'C:\\kunde\\web' });
    // Nur „b“ nimmt nicht an.
    const send = hub.sendSession.bind(hub);
    hub.sendSession = (peer, role, message) => (peer === 'b' ? (hub.attempts++, false) : send(peer, role, message));
    h.workspace.renameTab(tab, 'neu');
    h.clock.advance(STATE_INTERVAL_MS);
    const toA = hub.delivered.filter((d) => d.peer === 'a').length;
    h.clock.advance(5 * STATE_INTERVAL_MS);
    expect(hub.delivered.filter((d) => d.peer === 'a').length).toBe(toA);
    hub.sendSession = send;
    h.clock.advance(STATE_INTERVAL_MS);
    expect(hub.lastNames('b')).toContain('neu');
    expect(hub.delivered.filter((d) => d.peer === 'a').length).toBe(toA);
  });
});
