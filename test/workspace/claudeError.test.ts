import { describe, expect, it } from 'vitest';
import { claudeError } from '../../src/main/workspace/claudeError';
import type { ClaudeError, GroupSnapshot, ToastSnapshot } from '../../src/shared/types';
import { hookPayload, type HookSample } from '../support/apiClient';
import { startScene, type ClaudeTab } from '../support/claudeTab';
import type { TestWorkspace } from '../support/harness';

// API-Fehler von Claude als Fehler-Hinweis (Ticket 49) über die echte lokale Schnittstelle: `StopFailure` in der Form,
// wie es Claude Code 2.1.335 gegen den nachgemachten API-Server geschickt hat (spikes/claude-hooks/samples,
// docs/spikes/claude-hooks.md, „API-Fehler (Ticket 49)“), Befehle der Oberfläche direkt am Kern und eine steuerbare Uhr.

/** Frist nach dem Ende der Agenten, solange noch eine Meldung über einen Agenten aussteht (Ticket 37). */
const AGENT_REPORT_QUIET_MS = 3000;
const AGENT = 'af053c0681f736663';

/** Claudes Text im Terminal beim Verbindungsabbruch mitten in der Antwort (gemessen). */
const CONNECTION_LOST = 'API Error: Connection lost mid-response. The response above may be incomplete.';

/** Die gemessenen Fälle: Beispiel, `error` und erwartete Art. */
const MEASURED: [HookSample, string, ClaudeError['kind']][] = [
  ['StopFailure-abbruch', 'server_error', 'connection'],
  ['StopFailure-abbruch-fin', 'server_error', 'connection'],
  ['StopFailure-abbruch-frueh', 'server_error', 'connection'],
  ['StopFailure-abbruch-im-block', 'server_error', 'connection'],
  ['StopFailure-529', 'server_error', 'overloaded'],
  ['StopFailure-429', 'rate_limit', 'rateLimit'],
  ['StopFailure-401', 'authentication_failed', 'auth'],
  ['StopFailure-500', 'server_error', 'other'],
];

/** Ein laufender Agent im Hintergrund, wie ihn `background_tasks` aufführt. */
const running = (id: string) => ({
  id,
  type: 'subagent',
  status: 'running',
  description: 'Warten und melden',
  agent_type: 'general-purpose',
});

function errorToasts(h: TestWorkspace): Extract<ToastSnapshot, { kind: 'claudeError' }>[] {
  return h.snapshot().toasts.filter((t): t is Extract<ToastSnapshot, { kind: 'claudeError' }> => t.kind === 'claudeError');
}

function groupOf(h: TestWorkspace, groupId: string): GroupSnapshot {
  const found = h.snapshot().groups.find((g) => g.id === groupId);
  if (!found) throw new Error(`Keine Gruppe ${groupId}`);
  return found;
}

/** Claude beginnt eine Antwort, die mit dem gemessenen Verbindungsabbruch endet. */
async function connectionLost(tab: ClaudeTab): Promise<void> {
  await tab.send('UserPromptSubmit');
  await tab.send('StopFailure-abbruch');
}

describe('API-Fehler von Claude (Ticket 49)', () => {
  describe('gemessene Nutzdaten', () => {
    it.each(MEASURED)('%s: error %s', (sample, error) => {
      const payload = hookPayload(sample);
      expect(payload).toMatchObject({ hook_event_name: 'StopFailure', error });
      expect(typeof payload.last_assistant_message).toBe('string');
      // Kein `background_tasks` und kein `error_details` in 2.1.335.
      expect(payload).not.toHaveProperty('background_tasks');
    });
  });

  describe('Art des Fehlers (reine Regel)', () => {
    it.each(MEASURED)('%s → %s → %s', (sample, _error, kind) => {
      const payload = hookPayload(sample);
      const message = payload.last_assistant_message as string;
      expect(claudeError(payload.error as string, message)).toEqual({ kind, message });
    });

    it('der Verbindungsabbruch mitten in der Antwort: server_error, erst der Text sagt „Verbindung“', () => {
      expect(claudeError('server_error', CONNECTION_LOST)).toEqual({ kind: 'connection', message: CONNECTION_LOST });
      // Dieselbe Art ohne Text wäre ein gewöhnlicher Fehler der API.
      expect(claudeError('server_error', undefined)).toEqual({ kind: 'other', message: '' });
    });

    it('Claudes weitere Texte zum Verbindungsabbruch', () => {
      for (const message of [
        'API Error: Connection lost before a response was produced. Try again.',
        'API Error: Connection dropped (ECONNRESET). Check the gateway set in ANTHROPIC_BASE_URL, then try again.',
        'API Error: The response stopped arriving. The response above may be incomplete.',
        'API Error: Part of the response never arrived. The response above may be incomplete.',
        'API Error: Your computer went to sleep mid-response. The response above may be incomplete.',
        'API Error: Unable to connect to API (ECONNREFUSED)',
      ]) {
        expect(claudeError('server_error', message).kind).toBe('connection');
      }
    });

    it('error sagt die Art, wo er sie kennt, auch ohne Text', () => {
      expect(claudeError('rate_limit', undefined).kind).toBe('rateLimit');
      expect(claudeError('overloaded', undefined).kind).toBe('overloaded');
      expect(claudeError('authentication_failed', undefined).kind).toBe('auth');
      expect(claudeError('oauth_org_not_allowed', undefined).kind).toBe('auth');
    });

    it('Abo-Limit und abgelaufene Anmeldung am Text', () => {
      expect(claudeError('unknown', "You've hit your limit · resets 5pm").kind).toBe('rateLimit');
      expect(claudeError('unknown', 'OAuth token has expired. Please run /login').kind).toBe('auth');
    });

    it('unbekannte Art: „Sonstiges“ mit Claudes Text, ohne Text die Einzelheiten', () => {
      expect(claudeError('billing_error', 'Credit balance is too low')).toEqual({
        kind: 'other',
        message: 'Credit balance is too low',
      });
      expect(claudeError('constructor', 'Etwas ist schiefgegangen.')).toEqual({ kind: 'other', message: 'Etwas ist schiefgegangen.' });
      expect(claudeError('unknown', '', 'stream ended early')).toEqual({ kind: 'other', message: 'stream ended early' });
      expect(claudeError(undefined, undefined)).toEqual({ kind: 'other', message: '' });
    });
  });

  describe('Status und Hinweis', () => {
    it('Verbindungsabbruch in einem Tab im Hintergrund: „Fehler“ und der Hinweis claudeError statt „fertig“', async () => {
      const { h, a } = await startScene();

      await connectionLost(a);

      expect(a.status()).toBe('error');
      expect(a.toasts()).toEqual([
        { id: expect.any(String), tabId: a.id, kind: 'claudeError', error: { kind: 'connection', message: CONNECTION_LOST } },
      ]);
      // Kein grünes „fertig“, auch nicht kurz; der Tab nennt den Fehler für seinen Tooltip.
      expect(h.eventsOfType('toasts').some((e) => e.toasts.some((t) => t.kind === 'finished'))).toBe(false);
      expect(h.eventsOfType('tabs').some((e) => e.tabs.some((t) => t.id === a.id && t.status === 'finished'))).toBe(false);
      expect(h.tabs().find((t) => t.id === a.id)?.error).toEqual({ kind: 'connection', message: CONNECTION_LOST });
      expect(h.eventsOfType('toasts').at(-1)).toEqual({ type: 'toasts', toasts: h.snapshot().toasts });
    });

    it.each(MEASURED)('%s ergibt den Hinweis mit Art %s und Claudes Text', async (sample, _error, kind) => {
      const { a } = await startScene();

      await a.send('UserPromptSubmit');
      await a.send(sample);

      const message = hookPayload(sample).last_assistant_message as string;
      expect(a.status()).toBe('error');
      expect(a.toast()).toEqual({ id: expect.any(String), tabId: a.id, kind: 'claudeError', error: { kind, message } });
    });

    it('der Hinweis hat keinen Countdown: Er steht auch nach Minuten mit sichtbarem Fenster', async () => {
      const { h, a } = await startScene();
      await connectionLost(a);

      h.clock.advance(10 * 60_000);

      expect(a.toast()?.kind).toBe('claudeError');
      expect(a.status()).toBe('error');
    });

    it('kein Fehler, wenn der Turn normal endet: Stop ergibt grün und „fertig“', async () => {
      const { a } = await startScene();

      await a.answer();

      expect(a.status()).toBe('finished');
      expect(a.toast()?.kind).toBe('finished');
      expect(a.toasts().some((t) => t.kind === 'claudeError')).toBe(false);
    });

    it('gelingt Claudes Wiederholung nach einem Fehler der API, kommt nur Stop: kein Fehler (gemessen mit 529)', async () => {
      const { a } = await startScene();

      await a.send('UserPromptSubmit');
      await a.send('Stop-nach-wiederholung');

      expect(a.status()).toBe('finished');
      expect(a.toast()?.kind).toBe('finished');
    });

    it('im sichtbaren Tab: kein Hinweis und kein roter Punkt', async () => {
      const { h, a } = await startScene();
      h.workspace.activateTab(a.id);

      await connectionLost(a);

      expect(a.status()).toBe('idle');
      expect(h.snapshot().toasts).toEqual([]);
    });

    it('Fenster im Hintergrund: Auch für den aktiven Tab kommen Hinweis und roter Punkt', async () => {
      const { h, a } = await startScene();
      h.workspace.activateTab(a.id);
      h.workspace.windowForeground(false);

      await connectionLost(a);

      expect(a.status()).toBe('error');
      expect(a.toast()?.kind).toBe('claudeError');
    });

    it('keine offenen Punkte nach einem Fehler, auch wenn Claudes Text danach aussähe', async () => {
      const { a } = await startScene();
      await a.send('UserPromptSubmit');

      await a.send('StopFailure-abbruch', {
        last_assistant_message: 'Teil der Antwort.\n\n**Offene Punkte**\n- Soll der alte Login bleiben?',
      });

      expect(a.pointsToast()).toBeUndefined();
      expect(a.toast()?.kind).toBe('claudeError');
    });
  });

  describe('der Hinweis verschwindet', () => {
    it('beim Öffnen des Tabs, mit dem roten Punkt', async () => {
      const { h, a } = await startScene();
      await connectionLost(a);

      h.workspace.activateTab(a.id);

      expect(a.status()).toBe('idle');
      expect(errorToasts(h)).toEqual([]);
      expect(h.tabs().find((t) => t.id === a.id)?.error).toBeUndefined();
    });

    it('mit einem Klick auf den Hinweis: Er zeigt den Tab an; Punkt und Hinweis verschwinden', async () => {
      const { h, a } = await startScene();
      await connectionLost(a);

      h.workspace.openToast(a.toast()!.id);

      expect(h.activeTab()?.id).toBe(a.id);
      expect(a.status()).toBe('idle');
      expect(errorToasts(h)).toEqual([]);
    });

    it('mit ×: nur der Hinweis, der rote Punkt bleibt bis zum Öffnen des Tabs', async () => {
      const { h, a } = await startScene();
      await connectionLost(a);

      h.workspace.dismissToast(a.toast()!.id);

      expect(errorToasts(h)).toEqual([]);
      expect(a.status()).toBe('error');
      h.workspace.activateTab(a.id);
      expect(a.status()).toBe('idle');
    });

    it('mit UserPromptSubmit: Claude arbeitet wieder; endet die neue Antwort normal, wird der Tab grün', async () => {
      const { h, a } = await startScene();
      await connectionLost(a);

      // Etwa eine Meldung über eine Hintergrund-Aufgabe; getippt wird im Hintergrund-Tab ja nicht.
      await a.send('UserPromptSubmit-task-notification');

      expect(errorToasts(h)).toEqual([]);
      expect(a.status()).toBe('working');
      await a.stop();
      expect(a.status()).toBe('finished');
      expect(a.toast()?.kind).toBe('finished');
    });

    it('ein neuer Fehler ersetzt den alten Hinweis des Tabs', async () => {
      const { h, a } = await startScene();
      await connectionLost(a);
      const first = a.toast()!.id;

      await a.send('UserPromptSubmit-task-notification');
      await a.send('StopFailure-529');

      expect(errorToasts(h)).toEqual([
        { id: expect.not.stringMatching(first), tabId: a.id, kind: 'claudeError', error: expect.objectContaining({ kind: 'overloaded' }) },
      ]);
    });

    it('beim Schliessen des Tabs', async () => {
      const { h, a } = await startScene();
      await connectionLost(a);

      h.workspace.closeTab(a.id);

      expect(errorToasts(h)).toEqual([]);
    });

    it('Hinweise anderer Tabs bleiben stehen', async () => {
      const { h, a, b } = await startScene();
      await connectionLost(a);
      await b.answer();

      h.workspace.activateTab(b.id);

      expect(a.toast()?.kind).toBe('claudeError');
      expect(b.toast()).toBeUndefined();
    });
  });

  describe('Hinweise im Fenster ausgeschaltet', () => {
    it('kein Hinweis, der rote Punkt bleibt', async () => {
      const { h, a } = await startScene();
      h.workspace.updateSettings({ notifications: false });

      await connectionLost(a);

      expect(h.snapshot().toasts).toEqual([]);
      expect(a.status()).toBe('error');
    });

    it('beim Ausschalten verschwindet ein stehender Fehler-Hinweis, der Punkt bleibt', async () => {
      const { h, a } = await startScene();
      await connectionLost(a);

      h.workspace.updateSettings({ notifications: false });

      expect(errorToasts(h)).toEqual([]);
      expect(a.status()).toBe('error');
    });
  });

  describe('mit Agenten im Hintergrund (gemessen)', () => {
    /** Claude startet einen Agenten im Hintergrund; die Antwort danach bricht ab, während der Agent rechnet. */
    async function failWhileAgentRuns(a: ClaudeTab): Promise<void> {
      await a.send('UserPromptSubmit');
      await a.send('PreToolUse-Agent');
      await a.send('SubagentStart', { agent_id: AGENT });
      await a.send('PostToolUse-Agent');
      await a.send('StopFailure-agent');
    }

    it('der Fehler kommt erst nach dem letzten Agenten; bis dahin „arbeitet“, ohne Hinweis', async () => {
      const { h, a } = await startScene();

      await failWhileAgentRuns(a);
      expect(a.status()).toBe('working');
      expect(h.snapshot().toasts).toEqual([]);

      // Wie gemessen: SubagentStop, bei dem der Agent selbst noch in background_tasks steht.
      await a.send('SubagentStop', { agent_id: AGENT, background_tasks: [running(AGENT)] });
      expect(a.status()).toBe('working');
      expect(h.snapshot().toasts).toEqual([]);

      // Bleibt die Meldung über den Agenten aus, gilt nach der Frist der Fehler.
      h.clock.advance(AGENT_REPORT_QUIET_MS);
      expect(a.status()).toBe('error');
      expect(a.toast()).toMatchObject({ kind: 'claudeError', error: { kind: 'connection', message: CONNECTION_LOST } });
    });

    it('endet der Agent ohne ausstehende Meldung, kommt der Fehler sofort mit ihm', async () => {
      const { a } = await startScene();
      await failWhileAgentRuns(a);

      await a.send('SubagentStop', { agent_id: AGENT, background_tasks: [] });

      expect(a.status()).toBe('error');
      expect(a.toast()?.kind).toBe('claudeError');
    });

    it('wie gemessen: Die Meldung über den Agenten lässt Claude weiterarbeiten; endet das normal, ist der Tab grün', async () => {
      const { h, a } = await startScene();
      await failWhileAgentRuns(a);
      await a.send('SubagentStop', { agent_id: AGENT, background_tasks: [running(AGENT)] });

      await a.send('UserPromptSubmit-task-notification-agent', {
        prompt:
          `<task-notification>\n<task-id>${AGENT}</task-id>\n<tool-use-id>toolu_spike</tool-use-id>\n` +
          '<status>completed</status>\n<summary>Agent "Warten und melden" completed</summary>\n</task-notification>',
      });
      expect(a.status()).toBe('working');
      await a.send('Stop', { background_tasks: [] });

      expect(a.status()).toBe('finished');
      expect(errorToasts(h)).toEqual([]);
      expect(a.toast()?.kind).toBe('finished');
    });

    it('es zählt, ob der Tab beim Ende des letzten Agenten sichtbar ist, wie bei „fertig“', async () => {
      const { h, a } = await startScene();
      h.workspace.activateTab(a.id);
      await failWhileAgentRuns(a);
      h.workspace.activateTab(h.workspace.createTab());

      await a.send('SubagentStop', { agent_id: AGENT, background_tasks: [] });

      // Beim StopFailure war der Tab sichtbar, beim Ende des Agenten nicht mehr: Jetzt kommt der Fehler.
      expect(a.status()).toBe('error');
      expect(a.toast()?.kind).toBe('claudeError');
    });
  });

  describe('Gruppen-Tab (Regeln aus Ticket 40)', () => {
    it('Fehler am gewählten Tab: Der Gruppen-Tab zeigt „Fehler“', async () => {
      const { h, a, b } = await startScene();
      const group = h.workspace.createGroup(a.id);
      h.workspace.moveTabToGroup(b.id, group);
      h.workspace.activateTab(a.id);
      h.workspace.activateTab(h.workspace.createTab());

      await connectionLost(a);

      expect(groupOf(h, group)).toMatchObject({ selectedTabId: a.id, status: 'error', dot: 'none' });
    });

    it('Fehler an einem anderen Tab: roter Punkt am Pfeil; orange geht vor, rot vor grün', async () => {
      const { h, a, b } = await startScene();
      const group = h.workspace.createGroup(a.id);
      h.workspace.moveTabToGroup(b.id, group);
      const c = h.workspace.createTab();
      h.workspace.moveTabToGroup(c, group);
      h.workspace.activateTab(c);
      h.workspace.activateTab(h.workspace.createTab());

      await connectionLost(a);
      expect(groupOf(h, group)).toMatchObject({ selectedTabId: c, status: 'idle', dot: 'error' });

      await b.answer();
      expect(groupOf(h, group).dot).toBe('error');

      await b.askPermission();
      expect(groupOf(h, group).dot).toBe('waiting');
    });
  });
});
