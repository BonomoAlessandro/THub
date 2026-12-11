import { afterEach, describe, expect, it } from 'vitest';
import { remoteStartup } from '../../src/main/remote/enabled';
import { showsSwitcher, switchKeyEnabled } from '../../src/renderer/remote/switcher';
import { TestNetwork, type TestMachine } from '../support/remoteNetwork';

// Freischalten (Ticket 72, User Story 1): Die Fernsteuerung gibt es auch in der installierten THub. Ohne eingerichteten
// Vermittler bleibt sie dort ohne jede Wirkung: keine Datei `fernsteuerung.json`, keine Verbindung zum Vermittler, kein
// Spiegel, kein Umschalter, und `Ctrl+Shift+R` geht ans Terminal. Der Rechner startet auf dem Weg der installierten THub
// (`remoteStartup` gepackt, ohne Testmodus), mit gesetzten Testvariablen eines Vermittlers. Dessen Adresse ist eine mit TLS,
// die auch die installierte THub annähme: Übernähme sie den Vermittler aus der Umgebung, entstünde die Datei (Gegenprobe
// im Entwicklungsstart). Der Vermittler im Arbeitsspeicher steht trotzdem bereit, damit eine Verbindung auffiele.

const MINUTE = 60 * 1000;

const machines: TestMachine[] = [];
afterEach(() => {
  for (const machine of machines.splice(0)) machine.workspace.mirrors.disposeAll();
});

/** Ein Vermittler mit TLS, wie ihn auch die installierte THub als Adresse nähme. */
const TLS_RELAY = 'https://thub-abc123.beispiel.workers.dev';

/**
 * Ein Rechner, gestartet über `remoteStartup` wie die installierte THub (bzw. mit `packaged: false` wie der
 * Entwicklungsstart); in der Umgebung steht ein Vermittler mit TLS.
 */
async function started(packaged = true): Promise<{ net: TestNetwork; machine: TestMachine }> {
  const net = new TestNetwork();
  const startup = remoteStartup({
    testMode: false,
    packaged,
    env: { THUB_TEST_RELAY: TLS_RELAY, THUB_TEST_RELAY_KEY: net.accessKey },
  });
  const machine = await net.machine('Zuhause', { startup });
  machines.push(machine);
  return { net, machine };
}

const installed = () => started(true);

/** Nichts ist entstanden: keine Datei, keine Verbindung, kein Spiegel, kein steuerbarer Rechner. */
function expectNoEffect(net: TestNetwork, machine: TestMachine): void {
  expect(machine.storage.file).toBeNull();
  expect(machine.storage.saves).toBe(0);
  expect(net.relay.connects).toBe(0);
  expect(net.relay.present()).toEqual([]);
  expect(machine.workspace.mirrors.size).toBe(0);
  expect(machine.workspace.mirrors.loads).toBe(0);
  expect(machine.workspace.events.some((e) => e.type === 'mirror')).toBe(false);
  expect(machine.view().status).toEqual({ kind: 'notConfigured', unreadable: false });
  const computers = machine.sides.guest.computers();
  expect(computers.computers).toEqual([]);
  expect(showsSwitcher(computers)).toBe(false);
  expect(switchKeyEnabled(computers)).toBe(false);
}

describe('installierte THub ohne eingerichteten Vermittler (Ticket 72)', () => {
  it('entsteht weder Datei noch Verbindung noch Spiegel, auch mit Tabs, Ausgabe und nach zehn Minuten', async () => {
    const { net, machine } = await installed();
    const ws = machine.workspace;
    ws.showAllViews();
    const first = ws.activeTab()!.id;
    ws.terminal.output(first, 'PS C:\\> dir\r\n');
    const second = ws.workspace.createTab();
    ws.showAllViews();
    ws.terminal.output(second, 'Hallo\r\n');
    await net.advance(10 * MINUTE);

    expect(ws.tabs()).toHaveLength(2);
    expectNoEffect(net, machine);
  });

  it('ohne Vermittler lässt sich die Freigabe nicht einschalten, und nach einem Neustart bleibt es dabei', async () => {
    const { net, machine } = await installed();
    machine.command({ type: 'setSharing', on: true });
    await net.advance(MINUTE);
    expect(machine.machines.sharing).toBe(false);
    expectNoEffect(net, machine);

    await machine.restart();
    machine.workspace.showAllViews();
    await net.advance(10 * MINUTE);
    expectNoEffect(net, machine);
  });

  it('Gegenprobe: im Entwicklungsstart übernimmt derselbe Rechner den Vermittler aus der Umgebung (Nacharbeit nach dem Review)', async () => {
    // So fiele auf, wenn die installierte THub den Vermittler aus der Umgebung durchliesse.
    const { machine } = await started(false);
    expect(machine.storage.file?.relay?.address).toBe(TLS_RELAY);
    expect(machine.storage.saves).toBeGreaterThan(0);
  });
});
