import { createElement, isValidElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { RemoteToast } from '../../src/shared/remoteComputers';
import type { TabSnapshot, TaskCapture, THubApi, ToastSnapshot, WorkspaceCommand } from '../../src/shared/types';
import { fakeComputer } from '../support/fakeComputer';

// Hinweise von allen Rechnern in der Oberfläche (Ticket 69), als Markup ohne Fenster: ein Hinweis mit dem Namen des
// Rechners, mit Rechner und Gruppe, der gemischte Stapel in der Reihenfolge des Eintreffens, Hinweise ohne Tab, die
// Meldung „nicht erreichbar“ und die Kurzmeldung „Aufgabe erfasst auf Zuhause“ ohne Klick und Knöpfe. `window.thub` und
// was die Lage des Stapels misst, sind nachgemacht.

const viaWindow: WorkspaceCommand[] = [];
const thub = { send: (command) => void viaWindow.push(command) } satisfies Partial<THubApi>;
vi.stubGlobal('window', { innerHeight: 800, thub });
vi.stubGlobal('document', { documentElement: {}, visibilityState: 'visible' });
vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '' }));

// Erst jetzt laden; die Hinweise lesen `window` beim Zeichnen.
const { Toasts, RemoteToastCard, UnreachableCard, mergeToasts } = await import('../../src/renderer/toasts/Toasts');
const { stackToasts, remoteTabName, unreachableText } = await import('../../src/renderer/toasts/remoteToasts');
const { RemoteCapturedCard, TaskCapturedNotes } = await import('../../src/renderer/toasts/TaskCapturedNotes');
const { addCaptured, addRemoteCaptured, capturedStack, TASK_CAPTURED_MS } = await import(
  '../../src/renderer/toasts/taskCaptured'
);

const OWN = fakeComputer('own');
const HOME = fakeComputer('zuhause', { remote: true });

/** Der sichtbare Text eines Markups, mit Leerzeichen zwischen den Elementen. */
function text(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tab(id: string, name: string): TabSnapshot {
  return {
    id,
    name,
    shellId: 'cmd',
    shellName: 'Eingabeaufforderung',
    cwd: 'C:\\dev',
    process: 'running',
    kind: 'claude',
    status: 'finished',
    paused: false,
  };
}

const finished = (id: string, tabId: string): ToastSnapshot => ({
  id,
  tabId,
  kind: 'finished',
  countdown: { totalMs: 6000, remainingMs: 6000, running: true },
});
const waiting = (id: string, tabId: string): ToastSnapshot => ({ id, tabId, kind: 'waiting' });

/** Der Stapel mit eigenen Hinweisen und denen von Zuhause, wie App.tsx ihn zeichnet. */
function stackHtml(own: ToastSnapshot[], remote: RemoteToast[]): string {
  return renderToStaticMarkup(
    createElement(Toasts, {
      computer: OWN,
      toasts: own,
      tabs: [tab('t1', 'notizen')],
      groups: [],
      activeTabId: null,
      remote: [{ computerId: HOME.id, computerName: 'Zuhause', toasts: remote, computer: HOME }],
      stack: { ref: vi.fn(), onMouseEnter: vi.fn(), onMouseLeave: vi.fn(), drawn: vi.fn() },
    }),
  );
}

describe('Hinweise eines entfernten Rechners', () => {
  it('mit dem Namen des Rechners vor dem Tab', () => {
    const html = stackHtml([], [{ toast: finished('toast-1', 't1'), tab: { name: 'projekt' } }]);
    expect(text(html)).toBe('Zuhause · projekt Claude ist fertig. Zum Tab wechseln');
    expect(html).toContain('title="„Zuhause · projekt“ öffnen"');
    expect(html).toContain('class="t-progress"');
  });

  it('mit Rechner und Gruppe', () => {
    const html = stackHtml([], [{ toast: waiting('toast-1', 't1'), tab: { name: 'web', group: 'Kunde' } }]);
    expect(text(html)).toBe('Zuhause · Kunde › web Claude wartet auf deine Bestätigung. Zum Tab wechseln');
    expect(remoteTabName('Büro', { name: 'api' })).toBe('Büro · api');
  });

  it('ohne Tab: der Fehler beim Wachhalten und der gescheiterte Wechsel eines Kontos, mit dem Rechner vor dem Titel', () => {
    const html = stackHtml(
      [],
      [
        { toast: { id: 'toast-1', kind: 'keepAwakeError', failure: { action: 'on', reason: 'windows', code: 5 } } },
        {
          toast: {
            id: 'toast-2',
            kind: 'accountNotice',
            notice: { kind: 'switchFailed', account: 'Privat', current: 'Standard', tab: 'api' },
          },
        },
      ],
    );
    expect(text(html)).toContain('Zuhause · Rechner wach halten ausgeschaltet');
    expect(text(html)).toContain('Zuhause · Nicht zum Konto „Privat“ gewechselt');
    expect(html.match(/role="alert"/g)).toHaveLength(2);
  });

  it('der gemischte Stapel: der neueste oben, egal, von welchem Rechner', () => {
    const own = [finished('toast-1', 't1')];
    const remote: RemoteToast[] = [{ toast: waiting('toast-1', 't1'), tab: { name: 'projekt' } }];
    const html = stackHtml(own, remote);
    // Gleiche Kennungen und gleiche Tabs auf zwei Rechnern stören sich nicht.
    expect(text(html)).toBe(
      'Zuhause · projekt Claude wartet auf deine Bestätigung. Zum Tab wechseln notizen Claude ist fertig. Zum Tab wechseln',
    );

    // Reihenfolge des Eintreffens: eigener, dann entfernter, dann wieder eigener.
    let shown = mergeToasts([], stackToasts(OWN.id, own, []));
    shown = mergeToasts(shown, stackToasts(OWN.id, own, [{ computerId: HOME.id, computerName: 'Zuhause', toasts: remote }]));
    const later = [...own, waiting('toast-2', 't2')];
    shown = mergeToasts(shown, stackToasts(OWN.id, later, [{ computerId: HOME.id, computerName: 'Zuhause', toasts: remote }]));
    expect(shown.map((s) => s.item.key)).toEqual(['own:toast-1', 'zuhause:toast-1', 'own:toast-2']);
    // Der entfernte verschwindet: Er gleitet an seinem Platz hinaus; ein neuer eigener zum Tab t1 ersetzt ihn nicht.
    shown = mergeToasts(shown, stackToasts(OWN.id, [...later, waiting('toast-3', 't1')], []));
    expect(shown.map((s) => [s.item.key, s.leaving])).toEqual([
      ['own:toast-1', false],
      ['zuhause:toast-1', true],
      ['own:toast-2', false],
      ['own:toast-3', false],
    ]);
  });

  it('seine Befehle gehen an seinen Rechner, nie an den eigenen', () => {
    const toasts: RemoteToast[] = [{ toast: finished('toast-9', 't1'), tab: { name: 'projekt' } }];
    const items = stackToasts(OWN.id, [], [{ computerId: HOME.id, computerName: 'Zuhause', toasts }]);
    const card = RemoteToastCard({ computer: HOME, item: items[0], active: false, leaving: false, onLeft: vi.fn() });
    expect(isValidElement(card)).toBe(true);
    const props = (card as ReactElement<{ computer: unknown; tabName: string }>).props;
    expect(props.computer).toBe(HOME);
    expect(props.tabName).toBe('Zuhause · projekt');
    expect(OWN.sent).toEqual([]);
    expect(viaWindow).toEqual([]);
  });

  it('nicht mehr erreichbar: THub sagt es, statt umzuschalten', () => {
    const onDismiss = vi.fn();
    const html = renderToStaticMarkup(createElement(UnreachableCard, { name: 'Zuhause', onDismiss }));
    expect(text(html)).toBe(`${unreachableText('Zuhause').title} ${unreachableText('Zuhause').message}`);
    expect(text(html)).toMatch(/^Zuhause ist nicht erreichbar /);
    expect(html).toContain('data-toast-kind="unreachable"');
  });
});

describe('Kurzmeldung „Aufgabe erfasst“ eines entfernten Rechners', () => {
  const countdown = { totalMs: TASK_CAPTURED_MS, remainingMs: TASK_CAPTURED_MS, running: true };

  it('„Aufgabe erfasst auf Zuhause“ mit dem Titel, ohne Liste, Termin, Klick und Knöpfe', () => {
    const html = renderToStaticMarkup(
      createElement(RemoteCapturedCard, {
        from: 'Zuhause',
        title: 'Installer testen',
        countdown,
        leaving: false,
        onLeft: vi.fn(),
      }),
    );
    expect(text(html)).toBe('Aufgabe erfasst auf Zuhause Installer testen');
    expect(html).toMatch(/^<div class="capture remote" role="status">/);
    expect(html).not.toContain('<button');
    expect(html).not.toContain('role="button"');
    expect(html).not.toContain('task-dot');
    expect(html).toContain('class="t-progress"');
  });

  it('„+N weitere Aufgaben erfasst“ zählt nur eigene: Die Zeile öffnet die eigene Übersicht', () => {
    const local = (id: string): TaskCapture => ({
      taskId: id,
      title: id,
      list: { name: 'THub', color: 'blue' },
      listCreated: false,
      termine: [],
      frist: null,
    });
    // Die neueste zuerst: drei eigene stehen als Karten, die entfernte darunter zählt nicht mit.
    let notes = addRemoteCaptured([], 'remote-1', 'Zuhause', 'Entfernt', 0, true);
    for (const id of ['a1', 'a2', 'a3']) notes = addCaptured(notes, local(id), 0, true);
    expect(capturedStack(notes).more).toBe(0);
    // Umgekehrt: drei entfernte als Karten, die eigene darunter zählt.
    let mixed = addCaptured([], local('a1'), 0, true);
    for (const key of ['remote-1', 'remote-2', 'remote-3']) mixed = addRemoteCaptured(mixed, key, 'Zuhause', key, 0, true);
    expect(capturedStack(mixed).more).toBe(1);
  });

  it('im Stapel neben eigenen; sie gehört zu keiner eigenen Aufgabe und bleibt stehen', () => {
    const notes = addRemoteCaptured([], 'remote-1', 'Zuhause', 'Installer testen', 0, true);
    expect(notes[0]).toMatchObject({ from: 'Zuhause', capture: { taskId: 'remote-1', title: 'Installer testen' } });
    // Dieselbe Kennung kommt nicht zweimal.
    expect(addRemoteCaptured(notes, 'remote-1', 'Zuhause', 'Anderes', 0, true)).toBe(notes);
    const html = renderToStaticMarkup(
      createElement(TaskCapturedNotes, {
        captured: {
          notes,
          add: vi.fn(),
          remove: vi.fn(),
          removeWhere: vi.fn(),
          removeHidden: vi.fn(),
          forget: vi.fn(),
          stack: { ref: vi.fn(), onMouseEnter: vi.fn(), onMouseLeave: vi.fn() },
        },
        tasks: [],
        lists: [],
        now: 0,
      }),
    );
    expect(html).toContain('<div class="capture remote" role="status">');
    expect(text(html)).toBe('Aufgabe erfasst auf Zuhause Installer testen');
  });
});
