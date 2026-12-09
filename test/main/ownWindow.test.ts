import { describe, expect, it } from 'vitest';
import { frontForOwn } from '../../src/main/ownWindow';
import { startWorkspaceWithApi } from '../support/harness';

// Fenster nach vorne für den eigenen Rechner (Ticket 65, Nacharbeit nach dem Review): Holt der Kern das Fenster nach
// vorne, etwa nach einem Klick auf eine Windows-Benachrichtigung, meldet der Port der Oberfläche zuerst, wieder den
// eigenen Rechner zu zeigen.

describe('Fenster nach vorne', () => {
  it('erst zum eigenen Rechner, dann nach vorne', () => {
    const order: string[] = [];
    const port = frontForOwn(
      () => order.push('nach vorne'),
      () => order.push('eigener Rechner'),
    );
    port.bringToFront();
    expect(order).toEqual(['eigener Rechner', 'nach vorne']);
  });

  it('der Kern holt das Fenster nach einem Klick auf die Benachrichtigung einer Erinnerung nach vorne und zeigt die Aufgabe', async () => {
    const h = await startWorkspaceWithApi();
    const local = new Date(h.clock.now() + 2 * 60_000);
    const pad = (n: number) => String(n).padStart(2, '0');
    const termin = `${local.getFullYear()}-${pad(local.getMonth() + 1)}-${pad(local.getDate())}T${pad(local.getHours())}:${pad(local.getMinutes())}`;
    const created = await h.mcp().callTool('aufgabe_erfassen', { titel: 'Anrufen', termine: [termin] });
    expect(created.isError, created.text).toBe(false);
    h.clock.advance(3 * 60_000);
    const [notification] = h.notifications.open();
    expect(notification).toBeDefined();

    notification.click();

    // Genau dann braucht die Oberfläche den eigenen Rechner: `frontForOwn` steht im Betrieb für diesen Port.
    expect(h.window.fronts).toBe(1);
    expect(h.eventsOfType('showTask')).toHaveLength(1);
  });
});
