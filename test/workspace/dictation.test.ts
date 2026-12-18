import { describe, expect, it } from 'vitest';
import { ERASE_WINDOW_MS, MAX_RECORDING_MS } from '../../src/main/workspace/dictation';
import { MIRROR_STATE_WAIT_MS } from '../../src/main/workspace/workspace';
import { SPACE_INTERVAL_MS } from '../../src/shared/dictation';
import type { DictationState, WorkspaceEvent } from '../../src/shared/types';
import { ClaudeTab, startScene } from '../support/claudeTab';
import { startWorkspace, startWorkspaceWithApi, type TestWorkspace } from '../support/harness';

// Der Sprach-Knopf im Workspace-Kern (Ticket 81), mit echten Hook-Ereignissen über die lokale Schnittstelle: Ein Klick
// hält die Leertaste nur in einem eigenen, angezeigten Claude-Tab mit eingeschaltetem Diktat, und alles, was dagegen
// spricht, beendet die Aufnahme, ohne dass danach noch ein Leerzeichen ankommt.

function states(h: TestWorkspace): DictationState[] {
  return h.events.filter((e) => e.type === 'dictation').map((e) => e.state);
}

const last = (h: TestWorkspace): DictationState | undefined => states(h).at(-1);

const spaces = (h: TestWorkspace): number => h.terminal.writes.filter((w) => w.data === ' ').length;

/** Zwei Claude-Tabs, A wird angezeigt; in A läuft eine Aufnahme, die Claude erkannt hat. */
async function recording() {
  const scene = await startScene();
  const { h, a } = scene;
  h.workspace.activateTab(a.id);
  h.workspace.dictationStart(a.id);
  h.clock.advance(400);
  const run = runOf(h);
  h.workspace.dictationSeen(run, 'recording');
  expect(last(h)).toEqual({ phase: 'recording', run, tabId: a.id });
  return { ...scene, run };
}

function runOf(h: TestWorkspace): number {
  const state = states(h).findLast((s) => s.phase === 'starting');
  if (state?.phase !== 'starting') throw new Error('Keine Aufnahme');
  return state.run;
}

/** Die Aufnahme ist mit diesem Grund zu Ende, und es kommt nichts mehr an. */
function expectEnded(h: TestWorkspace, reason: string, sent = spaces(h)): void {
  expect(last(h)).toMatchObject({ phase: 'ended', reason });
  h.clock.advance(5000);
  expect(spaces(h)).toBe(sent);
}

describe('Klick auf den Sprach-Knopf', () => {
  it('schickt Leerzeichen im Takt an den Tab, der zweite Klick beendet sie; nie Enter', async () => {
    const { h, a } = await recording();
    const before = spaces(h);
    h.clock.advance(10 * SPACE_INTERVAL_MS);
    expect(spaces(h)).toBe(before + 10);
    h.workspace.dictationStop();
    expectEnded(h, 'stopped');
    expect(h.terminal.writes.every((w) => w.tabId === a.id && w.data === ' ')).toBe(true);
    // Für den Status am Tab ist ein Leerzeichen keine Antwort und kein Esc.
    expect(a.status()).toBe('idle');
  });

  it('läuft weiter, während Claude arbeitet und fertig wird und wenn das Fenster den Vordergrund verliert', async () => {
    const { h, a } = await recording();
    await a.send('UserPromptSubmit');
    h.workspace.windowForeground(false);
    h.workspace.windowVisible(false);
    // xterm.js meldet dem Programm den verlorenen Fokus; das ist keine Taste.
    h.workspace.writeToTab(a.id, '\x1b[O');
    await a.send('PreToolUse-Bash');
    await a.stop();
    const before = spaces(h);
    h.clock.advance(10 * SPACE_INTERVAL_MS);
    expect(spaces(h)).toBe(before + 10);
  });

  it('im Status „wartet“, in einem normalen Terminal und in einem verdeckten Tab schickt ein Klick nichts', async () => {
    const { h, shownId, a, b } = await startScene();
    h.workspace.dictationStart(shownId);
    expect(last(h)).toEqual({ phase: 'refused', tabId: shownId, reason: 'blocked' });
    h.workspace.dictationStart(a.id);
    expect(last(h)).toEqual({ phase: 'refused', tabId: a.id, reason: 'blocked' });
    h.workspace.activateTab(b.id);
    await b.askPermission();
    h.workspace.dictationStart(b.id);
    expect(last(h)).toEqual({ phase: 'refused', tabId: b.id, reason: 'blocked' });
    h.workspace.dictationStart('gibt es nicht');
    expect(last(h)).toMatchObject({ phase: 'refused', reason: 'blocked' });
    h.clock.advance(5000);
    expect(h.terminal.writes).toEqual([]);
  });

  it('bei ausgeschaltetem Diktat und `tap` schickt er nichts und sagt es; gelesen wird bei jedem Klick', async () => {
    const { h, a } = await startScene();
    h.workspace.activateTab(a.id);
    for (const mode of ['off', 'tap'] as const) {
      h.accounts.voiceModes.set('standard', mode);
      h.workspace.dictationStart(a.id);
      expect(last(h)).toEqual({ phase: 'refused', tabId: a.id, reason: 'notReady' });
    }
    h.clock.advance(5000);
    expect(h.terminal.writes).toEqual([]);
    h.accounts.voiceModes.set('standard', 'hold');
    h.workspace.dictationStart(a.id);
    expect(last(h)).toMatchObject({ phase: 'starting', tabId: a.id });
    expect(h.accounts.voiceReads).toEqual(['standard', 'standard', 'standard']);
  });

  it('liest die Einstellung des Kontos, mit dem der Tab läuft', async () => {
    const h = await startWorkspaceWithApi({ homeDir: 'C:\\Users\\anna' });
    h.workspace.windowForeground(true);
    const id = h.workspace.accountCreate('Zweites', false);
    h.workspace.accountSetDefault(id);
    h.showAllViews();
    const tab = await ClaudeTab.launch(h, h.activeTab()!.id);
    h.accounts.voiceModes.set(id, 'off');
    h.workspace.dictationStart(tab.id);
    expect(h.accounts.voiceReads).toEqual([id]);
    expect(last(h)).toMatchObject({ phase: 'refused', reason: 'notReady' });
  });
});

describe('Was die Aufnahme beendet', () => {
  it('eine Taste: zuerst ist Schluss, dann kommt die Taste an', async () => {
    const { h, a } = await recording();
    h.workspace.writeToTab(a.id, '\r');
    expectEnded(h, 'input');
    expect(h.terminal.writes.at(-1)).toEqual({ tabId: a.id, data: '\r' });
    expect(h.terminal.writes.filter((w) => w.data === '\r')).toHaveLength(1);
  });

  it('eine Rückfrage, auch die eines Agenten', async () => {
    const own = await recording();
    await own.a.send('UserPromptSubmit');
    await own.a.send('PermissionRequest-Bash');
    expectEnded(own.h, 'waiting');

    const agent = await recording();
    await agent.a.send('SubagentStart');
    await agent.a.send('PermissionRequest-aus-agent');
    expectEnded(agent.h, 'waiting');
  });

  it('eine angekündigte Frage schon mit PreToolUse, also bevor sie erscheint', async () => {
    const { h, a, b } = await recording();
    // In einem anderen Tab beendet sie nichts.
    await b.send('PreToolUse-AskUserQuestion');
    expect(last(h)).toMatchObject({ phase: 'recording' });
    await a.send('PreToolUse-AskUserQuestion');
    expectEnded(h, 'waiting');
  });

  it('ein anderer Tab und der Aufgaben-Tab', async () => {
    const one = await recording();
    one.h.workspace.activateTab(one.b.id);
    expectEnded(one.h, 'tab');

    const two = await recording();
    two.h.workspace.openTasks();
    expectEnded(two.h, 'tab');
  });

  it('das Ende von Claude, mit SessionEnd und mit der Meldung des Starters', async () => {
    const one = await recording();
    await one.a.send('SessionEnd-prompt_input_exit');
    expectEnded(one.h, 'claude');

    const two = await recording();
    await two.h.api.exit(two.a.id, two.a.sessionId, 1);
    expectEnded(two.h, 'claude');
  });

  it('das Schliessen des Tabs und das Ende seiner Shell', async () => {
    const one = await recording();
    one.h.workspace.closeTab(one.a.id);
    expectEnded(one.h, 'closed');

    const two = await recording();
    two.h.terminal.exit(two.a.id, 0);
    expectEnded(two.h, 'closed');
  });

  it('das Ausschalten der Einstellung; eine andere Einstellung nicht', async () => {
    const { h } = await recording();
    h.workspace.updateSettings({ fontSize: 18 });
    expect(last(h)).toMatchObject({ phase: 'recording' });
    h.workspace.updateSettings({ voiceButton: false });
    expectEnded(h, 'setting');
  });

  it('die Zeitgrenze und das Neuladen der Oberfläche', async () => {
    const one = await recording();
    one.h.clock.advance(MAX_RECORDING_MS);
    expectEnded(one.h, 'limit');

    const two = await recording();
    two.h.workspace.dictationStop('reload');
    expectEnded(two.h, 'reload');
  });

  it('das Beenden von THub', async () => {
    const { h, a } = await recording();
    const sent = spaces(h);
    const done = h.workspace.shutdown();
    expect(last(h)).toMatchObject({ phase: 'ended', reason: 'closed', tabId: a.id });
    h.clock.advance(5000);
    await done;
    expect(spaces(h)).toBe(sent);
  });

  it('ein Gast, der die Steuerung übernimmt; er bekommt vom Sprach-Knopf nichts', async () => {
    const { h } = await recording();
    const seen: WorkspaceEvent[] = [];
    h.workspace.connectGuest({ id: 'gast', name: 'Notebook' }, (event) => seen.push(event));
    expect(last(h)).toMatchObject({ phase: 'recording' });
    h.workspace.takeControl('gast');
    expectEnded(h, 'control');
    expect(seen.some((e) => e.type === 'dictation')).toBe(false);
  });

  it('steuert ein Gast, schickt ein Klick nichts, ausser im Aufgaben-Tab: Der gehört immer dem eigenen Rechner', async () => {
    const { h, a } = await startScene();
    h.workspace.activateTab(a.id);
    h.workspace.connectGuest({ id: 'gast', name: 'Notebook' }, () => undefined);
    h.workspace.takeControl('gast');
    h.workspace.dictationStart(a.id);
    expect(last(h)).toMatchObject({ phase: 'refused', reason: 'blocked' });

    const tasksId = h.workspace.openTasks();
    h.showAllViews();
    await ClaudeTab.launch(h, tasksId);
    h.workspace.dictationStart(tasksId);
    expect(last(h)).toMatchObject({ phase: 'starting', tabId: tasksId });
    h.clock.advance(SPACE_INTERVAL_MS);
    expect(h.terminal.writes.filter((w) => w.data === ' ').every((w) => w.tabId === tasksId)).toBe(true);
  });
});

describe('Bremse der Oberfläche während einer Aufnahme', () => {
  it('gelöst nur im verdeckten Fenster, bis die Aufnahme vorbei ist; „verdeckt“ gilt so lange weiter', async () => {
    const { h, b } = await recording();
    expect(h.window.throttleReleased).toBe(false);
    h.workspace.windowForeground(false);
    h.workspace.windowVisible(false);
    expect(h.window.throttleReleased).toBe(true);
    // Mit gelöster Bremse meldet sich die Seite immer als sichtbar. Der Countdown von „fertig“ steht trotzdem.
    h.workspace.windowVisible(true);
    await b.answer('Fertig.');
    const before = b.toast();
    expect(before).toMatchObject({ kind: 'finished', countdown: { running: false } });
    h.clock.advance(30_000);
    expect(b.toast()).toEqual(before);

    h.workspace.dictationStop();
    expect(h.window.throttleReleased).toBe(false);
    expect(h.window.throttleRestores).toBe(1);
    // Danach meldet sich die Seite neu, und es gilt wieder, was sie sagt.
    h.workspace.windowVisible(true);
    expect(b.toast()).toMatchObject({ countdown: { running: true } });
  });

  it('kommt das Fenster nach vorne, gilt sie sofort wieder, und die Aufnahme läuft weiter', async () => {
    const { h } = await recording();
    h.workspace.windowForeground(false);
    h.workspace.windowVisible(false);
    h.workspace.windowForeground(true);
    expect(h.window.throttleReleased).toBe(false);
    expect(last(h)).toMatchObject({ phase: 'recording' });
    // Und noch einmal verdeckt.
    h.workspace.windowVisible(false);
    expect(h.window.throttleReleased).toBe(true);
    h.workspace.dictationStop();
    expect(h.window.throttleReleased).toBe(false);
  });

  it('bleibt gelöst, solange Leerzeichen wegzuräumen sind, höchstens zehn Sekunden', async () => {
    const { h, a } = await startScene();
    h.workspace.activateTab(a.id);
    h.workspace.dictationStart(a.id);
    h.workspace.windowVisible(false);
    h.clock.advance(1000);
    h.workspace.dictationSeen(runOf(h), 'typing');
    expect(last(h)).toMatchObject({ phase: 'ended', reason: 'notStarted' });
    expect(h.window.throttleReleased).toBe(true);
    h.clock.advance(ERASE_WINDOW_MS);
    expect(h.window.throttleReleased).toBe(false);
  });

  it('ohne Aufnahme bleibt sie, auch verdeckt', async () => {
    const { h } = await startScene();
    h.workspace.windowVisible(false);
    h.clock.advance(60_000);
    expect(h.window.throttleReleases).toBe(0);
  });

  it('Spiegel und Aufnahme ziehen sie sich nicht gegenseitig an', async () => {
    const { h } = await recording();
    h.workspace.windowVisible(false);
    h.workspace.mirrorTerminals(true);
    expect(h.window.throttleReleases).toBe(2);
    // Der Spiegel gibt nach 5 Sekunden auf; die Aufnahme braucht sie noch.
    h.clock.advance(MIRROR_STATE_WAIT_MS);
    expect(h.window.throttleRestores).toBe(1);
    expect(h.window.throttleReleased).toBe(true);
    h.workspace.dictationStop();
    expect(h.window.throttleReleased).toBe(false);

    // Umgekehrt: Die Aufnahme endet zuerst.
    const other = await recording();
    other.h.workspace.windowVisible(false);
    other.h.workspace.mirrorTerminals(true);
    other.h.workspace.dictationStop();
    expect(other.h.window.throttleReleased).toBe(true);
    other.h.clock.advance(MIRROR_STATE_WAIT_MS);
    expect(other.h.window.throttleReleased).toBe(false);
  });
});

describe('Eigene Leerzeichen entfernen', () => {
  /** In A begann keine Aufnahme. */
  async function notStarted() {
    const scene = await startScene();
    const { h, a } = scene;
    h.workspace.activateTab(a.id);
    h.workspace.dictationStart(a.id);
    h.clock.advance(1000);
    h.workspace.dictationSeen(runOf(h), 'typing');
    expect(last(h)).toMatchObject({ phase: 'ended', reason: 'notStarted', recorded: false });
    const sent = spaces(h);
    h.terminal.writes.length = 0;
    return { ...scene, run: runOf(h), sent };
  }

  it('höchstens so viele Rücktasten, wie Leerzeichen gingen', async () => {
    const { h, a, run, sent } = await notStarted();
    h.workspace.dictationErase(run, 1000);
    expect(h.terminal.writes).toEqual([{ tabId: a.id, data: '\x7f'.repeat(sent) }]);
  });

  it('keine, sobald der Nutzer tippt, Claude fragt oder endet', async () => {
    const typed = await notStarted();
    typed.h.workspace.writeToTab(typed.a.id, 'x');
    typed.h.workspace.dictationErase(typed.run, 3);
    expect(typed.h.terminal.writes).toEqual([{ tabId: typed.a.id, data: 'x' }]);

    const asked = await notStarted();
    await asked.a.askPermission();
    asked.h.workspace.dictationErase(asked.run, 3);
    expect(asked.h.terminal.writes).toEqual([]);

    const gone = await notStarted();
    await gone.a.send('SessionEnd-prompt_input_exit');
    gone.h.workspace.dictationErase(gone.run, 3);
    expect(gone.h.terminal.writes).toEqual([]);
  });
});

describe('Einstellung „Sprach-Knopf in Claude-Tabs“', () => {
  const stateWith = (settings: Record<string, unknown>) => ({ version: 2, settings, tabs: [], activeTabId: null });

  it('ist an, auch nach einem Update ohne gespeicherte Wahl', () => {
    expect(startWorkspace().snapshot().settings.voiceButton).toBe(true);
    expect(startWorkspace({ state: stateWith({ theme: 'dark' }) }).snapshot().settings.voiceButton).toBe(true);
    expect(startWorkspace({ state: stateWith({ voiceButton: 'nein' }) }).snapshot().settings.voiceButton).toBe(true);
  });

  it('wirkt sofort, wird gespeichert und übersteht einen Neustart; Unbrauchbares ändert nichts', async () => {
    const h = startWorkspace();
    h.workspace.updateSettings({ voiceButton: false });
    expect(h.events.at(-1)).toMatchObject({ type: 'settings', settings: { voiceButton: false } });
    expect(h.storedState().settings.voiceButton).toBe(false);
    await h.restart();
    expect(h.snapshot().settings.voiceButton).toBe(false);
    h.workspace.updateSettings({ voiceButton: 'an' as never });
    expect(h.snapshot().settings.voiceButton).toBe(false);
  });
});
