import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { defaultAccountSettings } from '../../src/shared/accounts';
import type { ComputerSnapshot, TabSnapshot, THubApi } from '../../src/shared/types';
import { fakeComputer } from '../support/fakeComputer';

// Kein Scrollbalken in Claude-Tabs (Ticket 58) ohne Fenster: Der Host der Ansicht eines Claude-Tabs trägt die Klasse
// `claude`, die den Balken von xterm.js ausblendet (app.css), der eines normalen Terminals nicht, aktiv wie inaktiv. Ebenso
// die Ansicht des aktiven Tabs eines anderen Rechners. Die Ansichten selbst entstehen erst im Fenster (Layout-Effekte);
// das Markup zeigt nur ihre Hosts.

vi.stubGlobal('window', { thub: {} satisfies Partial<THubApi> });

// Erst jetzt laden; `window.thub` ist ab hier nachgemacht.
const { TerminalArea, terminalHostClass } = await import('../../src/renderer/terminal/TerminalArea');
const { RemoteArea } = await import('../../src/renderer/remote/RemoteArea');

function tab(id: string, overrides: Partial<TabSnapshot> = {}): TabSnapshot {
  return {
    id,
    name: id,
    shellId: 'cmd',
    shellName: 'cmd',
    cwd: 'C:\\',
    process: 'running',
    kind: 'terminal',
    status: 'idle',
    paused: false,
    ...overrides,
  };
}

/** Die Klassen der Hosts im Markup der Terminal-Fläche, in der Reihenfolge der Tabs. */
function hostClasses(tabs: TabSnapshot[], activeTabId: string): string[] {
  const html = renderToStaticMarkup(
    createElement(TerminalArea, { computer: fakeComputer('own'), tabs, activeTabId, fontSize: 14, tasks: null }),
  );
  return [...html.matchAll(/<div class="(terminal-host[^"]*)"/g)].map((match) => match[1]);
}

describe('Klasse am Host der Ansicht', () => {
  it('Claude-Tab mit `claude`, normales Terminal ohne, je aktiv und inaktiv', () => {
    expect(terminalHostClass(true, true)).toBe('terminal-host active claude');
    expect(terminalHostClass(false, true)).toBe('terminal-host claude');
    expect(terminalHostClass(true, false)).toBe('terminal-host active');
    expect(terminalHostClass(false, false)).toBe('terminal-host');
  });

  it('`voiced` nur mit Sprach-Knopf (Ticket 81): Claude-Tabs, aktiv wie verdeckt, nicht ausgeschaltet oder beim Zuschauen', () => {
    const tabs = [tab('a', { kind: 'claude' }), tab('shell'), tab('b', { kind: 'claude' }), tab('t', { kind: 'claude', special: 'tasks' })];
    const voiced = (props: Partial<Parameters<typeof TerminalArea>[0]>) =>
      [
        ...renderToStaticMarkup(
          createElement(TerminalArea, { computer: fakeComputer('own'), tabs, activeTabId: 'a', fontSize: 14, tasks: null, ...props }),
        ).matchAll(/<div class="(terminal-host[^"]*)"/g),
      ].map((match) => match[1].includes('voiced'));
    const watched = { bar: { text: '', button: '' }, onReclaim: vi.fn() } as unknown as Parameters<typeof TerminalArea>[0]['watched'];
    expect(voiced({ voiceButton: true })).toEqual([true, false, true, true]);
    expect(voiced({ voiceButton: false })).toEqual([false, false, false, false]);
    expect(voiced({})).toEqual([false, false, false, false]);
    // Steuert ein Gast, gehört nur noch der Aufgaben-Tab dem eigenen Rechner.
    expect(voiced({ voiceButton: true, watched })).toEqual([false, false, false, true]);
  });

  it('Terminal-Fläche: die Klasse folgt der Art jedes Tabs', () => {
    const tabs = [tab('claude-aktiv', { kind: 'claude' }), tab('shell'), tab('claude-verdeckt', { kind: 'claude' })];
    expect(hostClasses(tabs, 'claude-aktiv')).toEqual(['terminal-host active claude', 'terminal-host', 'terminal-host claude']);
    expect(hostClasses(tabs, 'shell')).toEqual(['terminal-host claude', 'terminal-host active', 'terminal-host claude']);
  });

  it('der Claude im Aufgaben-Tab zählt als Claude-Tab', () => {
    const tabs = [tab('aufgaben', { kind: 'claude', special: 'tasks' }), tab('shell')];
    expect(hostClasses(tabs, 'aufgaben')).toEqual(['terminal-host active claude', 'terminal-host']);
  });
});

describe('Ansicht eines Tabs auf einem anderen Rechner', () => {
  function snapshot(active: TabSnapshot): ComputerSnapshot {
    return {
      tabs: [active, tab('anderer', { kind: active.kind === 'claude' ? 'terminal' : 'claude' })],
      groups: [],
      activeTabId: active.id,
      sharedActiveTabId: active.id,
      controller: { side: 'local' },
      settings: { claudeAccounts: defaultAccountSettings() },
      shells: [],
      defaultShellId: 'cmd',
      usage: { tabs: {}, limits: {} },
      accountLogins: {},
    };
  }

  function remoteTerminalClass(active: TabSnapshot): string | undefined {
    const html = renderToStaticMarkup(
      createElement(RemoteArea, {
        computer: fakeComputer('zuhause', { remote: true }),
        name: 'Zuhause',
        view: snapshot(active),
        shown: { kind: 'live' },
        onBack: vi.fn(),
      }),
    );
    return /<div class="(remote-terminal[^"]*)"/.exec(html)?.[1];
  }

  it('ist der aktive Tab ein Claude-Tab, trägt sie `claude`, sonst nicht', () => {
    expect(remoteTerminalClass(tab('claude', { kind: 'claude' }))).toBe('remote-terminal claude');
    expect(remoteTerminalClass(tab('shell'))).toBe('remote-terminal');
  });
});
