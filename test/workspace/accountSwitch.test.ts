import { describe, expect, it } from 'vitest';
import type { ProcessInfo } from '../../src/main/workspace/ports';
import { claudeProcesses } from '../../src/main/workspace/processRules';
import { STANDARD_ACCOUNT_ID } from '../../src/shared/accounts';
import type { AccountNotice, TabSnapshot } from '../../src/shared/types';
import { hookEvent, hookPayload, statusLinePayload, type HookSample } from '../support/apiClient';
import { expectHookReply } from '../support/claudeTab';
import { settle, startWorkspaceWithApi, type TestWorkspace, type TestWorkspaceOptions } from '../support/harness';

// Konto in der Leiste (Ticket 54) im Workspace-Kern mit der echten lokalen Schnittstelle: Limits je Konto aus der
// Statuszeile, der Wechsel des Kontos eines Tabs (Claude-Prozess beenden, Startbefehl nach der Ende-Meldung, neuer Start
// mit dem Ordner des Kontos), Wechsel ohne laufendes Claude, Claude endet nicht, das von Hand gewählte Konto vor der
// Regel und über einen Neustart, Entfernen eines gewählten Kontos. Dazu die reine Regel, welche Prozesse beim Wechsel
// enden. Die Rückfrage vor dem Wechsel stellt die Oberfläche; der Kern bekommt nur den bestätigten Befehl.

const HOME = 'C:\\Users\\tester';
const DATA = `${HOME}\\AppData\\Roaming\\THub`;
const CUSTOM = 'C:\\workspace\\custom';
const THUB = `${CUSTOM}\\thub`;
const PROJ = 'C:\\proj';
const HOUR = 3_600_000;
const MINUTE = 60_000;

/** Der Ordner eines weiteren Kontos, wie der nachgemachte Port ihn nennt. */
const folderOf = (id: string): string => `${DATA}\\claude-konten\\${id}`;

const PS = '"$env:SystemRoot\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -NoProfile -NoLogo -ExecutionPolicy Bypass';
/** Startbefehl „Starter ohne Argumente“ (neue Session) in PowerShell, der Standard-Shell der Tests. */
const psNew = `if ($env:THUB_STARTER) { & ${PS} -File $env:THUB_STARTER } else { claude }`;
/** Startbefehl „Starter mit --resume <Kennung>“ in PowerShell. */
const psResume = (id: string): string =>
  `if ($env:THUB_STARTER) { & ${PS} -File $env:THUB_STARTER --resume ${id} } else { claude --resume ${id} }`;

/** Prozess-ID, die der Starter in den Tests für Claude meldet. */
const CLAUDE_PID = 7000;

async function setup(options: TestWorkspaceOptions = {}): Promise<TestWorkspace> {
  const h = await startWorkspaceWithApi({ homeDir: HOME, directories: [CUSTOM, THUB, PROJ], ...options });
  h.showAllViews();
  h.workspace.windowForeground(true);
  return h;
}

/** Was `/claude/launch` antwortet. */
interface Launch {
  status: number;
  sessionId?: string;
  configDir?: string;
}

async function launch(
  h: TestWorkspace,
  tabId: string,
  cwd: string,
  request: { case?: 'new' | 'withId'; sessionId?: string } = {},
): Promise<Launch> {
  const res = await h.api.launch({ tabId, case: request.case ?? 'new', sessionId: request.sessionId, cwd });
  return res.status === 200 ? { status: res.status, ...JSON.parse(res.body) } : { status: res.status };
}

async function hook(h: TestWorkspace, tabId: string, sample: HookSample, overrides: Record<string, unknown>): Promise<void> {
  const event = hookEvent(sample);
  expectHookReply(await h.api.hook(tabId, event, hookPayload(sample, overrides)), event);
}

/**
 * `claude` im Tab, über den Starter: Start, SessionStart, Prozess-ID; mit `prompt` dazu ein Prompt (fortzusetzende
 * Session). Liefert Kennung und Konfigurationsordner der Antwort.
 */
async function claude(
  h: TestWorkspace,
  tabId: string,
  cwd: string,
  { prompt = false, pid = CLAUDE_PID }: { prompt?: boolean; pid?: number } = {},
): Promise<{ id: string; configDir?: string }> {
  const started = await launch(h, tabId, cwd);
  const id = started.sessionId!;
  await hook(h, tabId, 'SessionStart-startup', { session_id: id, cwd });
  if (prompt) await hook(h, tabId, 'UserPromptSubmit', { session_id: id, cwd });
  await h.api.started(tabId, pid);
  return { id, configDir: started.configDir };
}

/**
 * Die Prozesse eines Tabs, wie die Sonde sie sieht: die Shell (Prozess-ID von node-pty), darunter der Starter, darunter
 * Claude mit einem Kind und einem Enkel; daneben ein fremdes Claude, das nicht zum Tab gehört.
 */
function processesOf(h: TestWorkspace, tabId: string, claudePid = CLAUDE_PID): ProcessInfo[] {
  const shell = h.terminal.startsFor(tabId).at(-1)!.pid;
  const t = h.clock.now();
  return [
    { pid: 4, ppid: 0, name: 'System', startTime: t - HOUR },
    { pid: shell, ppid: 4, name: 'pwsh.exe', startTime: t },
    { pid: claudePid - 1, ppid: shell, name: 'powershell.exe', startTime: t + 1 },
    { pid: claudePid, ppid: claudePid - 1, name: 'claude.exe', startTime: t + 2 },
    { pid: claudePid + 1, ppid: claudePid, name: 'node.exe', startTime: t + 3 },
    { pid: claudePid + 2, ppid: claudePid + 1, name: 'git.exe', startTime: t + 4 },
    { pid: 9999, ppid: 4, name: 'claude.exe', startTime: t + 5 },
  ];
}

/** Was der Kern in die Shell des Tabs geschrieben hat (nicht über die Oberfläche). */
function written(h: TestWorkspace, tabId: string): string[] {
  return h.terminal.writes.filter((w) => w.tabId === tabId).map((w) => w.data);
}

function startCommands(h: TestWorkspace, tabId: string): (string | undefined)[] {
  return h.terminal.startsFor(tabId).map((s) => s.order.startCommand);
}

function tabOf(h: TestWorkspace, tabId: string): TabSnapshot {
  const tab = h.tabs().find((t) => t.id === tabId);
  if (!tab) throw new Error(`Kein Tab ${tabId}`);
  return tab;
}

/** Die Hinweise zu den Konten, die gerade stehen. */
function notices(h: TestWorkspace): AccountNotice[] {
  return h.snapshot().toasts.flatMap((t) => (t.kind === 'accountNotice' ? [t.notice] : []));
}

/** Sekunden seit 1970, wie Claude `resets_at` meldet. */
const seconds = (ms: number) => Math.round(ms / 1000);

/** `rate_limits` mit Session und Woche, Resets relativ zur Uhr des Tests. */
function rateLimits(h: TestWorkspace, session: number, week: number, sessionResetIn = 2 * HOUR, weekResetIn = 50 * HOUR) {
  const now = h.clock.now();
  return {
    five_hour: { used_percentage: session, resets_at: seconds(now + sessionResetIn) },
    seven_day: { used_percentage: week, resets_at: seconds(now + weekResetIn) },
  };
}

/** Claude meldet über die Statuszeile diese Limits, mit der Kennung seiner Session. */
async function reportLimits(h: TestWorkspace, tabId: string, sessionId: string, limits: object): Promise<void> {
  await h.api.statusLine(tabId, statusLinePayload({ session_id: sessionId, rate_limits: limits }));
}

/** Ein Tab mit Claude im Konto Privat (Regel für C:\workspace\custom) und einer mit dem heutigen Konto. */
async function twoAccounts(h: TestWorkspace): Promise<{
  privat: string;
  firma: string;
  privatTab: string;
  firmaSession: string;
  privatSession: string;
}> {
  const privat = h.workspace.accountCreate('Privat', false);
  h.workspace.accountRuleAdd(CUSTOM, privat);
  const firma = h.activeTab()!.id;
  const { id: firmaSession } = await claude(h, firma, PROJ);
  const privatTab = h.workspace.createTab();
  h.showAllViews();
  const { id: privatSession } = await claude(h, privatTab, THUB, { pid: 8000 });
  h.workspace.renameTab(privatTab, 'privat');
  return { privat, firma, privatTab, firmaSession, privatSession };
}

describe('Konto in der Leiste (Ticket 54)', () => {
  describe('Limits je Konto', () => {
    it('Meldungen zweier Konten vermischen sich nicht; der Stand ist je Konto, mit Tab und Zeitpunkt', async () => {
      const h = await setup();
      const { privat, firma, privatTab, firmaSession, privatSession } = await twoAccounts(h);
      const firstAt = h.clock.now();

      await reportLimits(h, firma, firmaSession, rateLimits(h, 40, 20));
      h.clock.advance(5 * MINUTE);
      // Ein höherer Stand des anderen Kontos ersetzt den Stand des heutigen nicht mehr (Ticket 38 rechnete beide zusammen).
      await reportLimits(h, privatTab, privatSession, rateLimits(h, 90, 70));

      const { limits } = h.snapshot().usage;
      expect(Object.keys(limits).sort()).toEqual([privat, STANDARD_ACCOUNT_ID].sort());
      expect(limits[STANDARD_ACCOUNT_ID]).toMatchObject({
        session: { usedPercent: 40 },
        week: { usedPercent: 20 },
        reportedAt: firstAt,
        tabId: firma,
      });
      expect(limits[privat]).toMatchObject({
        session: { usedPercent: 90 },
        week: { usedPercent: 70 },
        reportedAt: firstAt + 5 * MINUTE,
        tabId: privatTab,
        tabName: 'privat',
      });
      expect(h.eventsOfType('usage').at(-1)?.usage.limits).toEqual(limits);
    });

    it('ein Konto ohne Meldung hat keinen Stand; ein entferntes Konto verliert seinen', async () => {
      const h = await setup();
      const { privat, firma, privatTab, firmaSession, privatSession } = await twoAccounts(h);
      const kunde = h.workspace.accountCreate('Kunde', false);
      await reportLimits(h, firma, firmaSession, rateLimits(h, 40, 20));

      expect(h.snapshot().usage.limits).not.toHaveProperty(privat);
      expect(h.snapshot().usage.limits).not.toHaveProperty(kunde);

      await reportLimits(h, privatTab, privatSession, rateLimits(h, 10, 5));
      h.workspace.closeTab(privatTab);
      h.workspace.accountRemove(privat);

      expect(h.snapshot().settings.claudeAccounts.extra.map((a) => a.id)).toEqual([kunde]);
      expect(Object.keys(h.snapshot().usage.limits)).toEqual([STANDARD_ACCOUNT_ID]);
      expect(h.eventsOfType('usage').at(-1)?.usage.limits).not.toHaveProperty(privat);
    });

    it('gespeichert wird nur der Stand des heutigen Kontos; die anderen gelten bis zum Neustart', async () => {
      const h = await setup();
      const { privat, firma, privatTab, firmaSession, privatSession } = await twoAccounts(h);
      await reportLimits(h, firma, firmaSession, rateLimits(h, 40, 20));
      await reportLimits(h, privatTab, privatSession, rateLimits(h, 10, 5));

      expect(h.storedState().usageLimits).toMatchObject({ session: { usedPercent: 40 }, tabId: firma });

      await h.restart();

      expect(h.snapshot().usage.limits[STANDARD_ACCOUNT_ID]).toMatchObject({ session: { usedPercent: 40 } });
      expect(h.snapshot().usage.limits).not.toHaveProperty(privat);
    });

    it('meldet sich ein beendetes Claude nach dem Wechsel noch einmal, zählt das für kein Konto', async () => {
      // Gemessen mit THub 0.8.0: Das Claude des Kontos Privat meldete sich nach dem Wechsel auf das heutige Konto noch
      // einmal. THub schlug seine Limits dem heutigen Konto zu; weil dessen Woche früher zurückgesetzt wird, galt der
      // fremde Stand als der neuere und blieb dort bis zum Reset stehen.
      const h = await setup();
      const privat = h.workspace.accountCreate('Privat', false);
      h.workspace.accountRuleAdd(CUSTOM, privat);
      const tab = h.activeTab()!.id;
      const old = await claude(h, tab, THUB, { prompt: true });
      expect(old.configDir).toBe(folderOf(privat));
      const privatLimits = rateLimits(h, 32, 18, 2 * HOUR, 98 * HOUR);
      await reportLimits(h, tab, old.id, privatLimits);
      h.processes.set(processesOf(h, tab));

      h.workspace.accountSwitch(tab, STANDARD_ACCOUNT_ID);
      await settle();
      await h.api.exit(tab, old.id, 1);
      // Der Tab hat keine Claude-Zuordnung mehr.
      await reportLimits(h, tab, old.id, privatLimits);

      expect(h.snapshot().usage.limits).not.toHaveProperty(STANDARD_ACCOUNT_ID);

      const next = await launch(h, tab, THUB);
      expect(next.configDir).toBeUndefined();
      await h.api.statusLine(tab, statusLinePayload({ session_id: next.sessionId, cost: { total_cost_usd: 0 }, rate_limits: undefined }));
      // Das neue Claude läuft schon mit dem heutigen Konto; Modell und Kosten des beendeten zählen auch nicht.
      await h.api.statusLine(
        tab,
        statusLinePayload({
          session_id: old.id,
          model: { id: 'claude-opus-5-5', display_name: 'Opus 5.5' },
          cost: { total_cost_usd: 3.2 },
          rate_limits: privatLimits,
        }),
      );

      expect(h.snapshot().usage.limits).not.toHaveProperty(STANDARD_ACCOUNT_ID);
      expect(h.storedState().usageLimits).toBeUndefined();
      expect(h.snapshot().usage.tabs[tab]).toEqual({ modelId: 'claude-haiku-5-5', modelName: 'Haiku 5.5', effort: 'medium', costUsd: 0 });

      // Die Meldung des neuen Claude zählt, auch mit dem früheren Reset der Woche.
      await reportLimits(h, tab, next.sessionId!, rateLimits(h, 1, 97, 5 * HOUR, 19 * HOUR));

      expect(h.snapshot().usage.limits[STANDARD_ACCOUNT_ID]).toMatchObject({
        session: { usedPercent: 1 },
        week: { usedPercent: 97 },
      });
      expect(h.snapshot().usage.limits[privat]).toMatchObject({ session: { usedPercent: 32 }, week: { usedPercent: 18 } });
      expect(h.storedState().usageLimits).toMatchObject({ week: { usedPercent: 97 } });
    });
  });

  describe('Wechsel in einem Tab mit laufendem Claude', () => {
    it('beendet Claude samt Kindern, schreibt nach der Ende-Meldung den Startbefehl und startet mit dem neuen Konto', async () => {
      const h = await setup();
      const privat = h.workspace.accountCreate('Privat', false);
      const tab = h.activeTab()!.id;
      const old = await claude(h, tab, PROJ, { prompt: true });
      expect(old.configDir).toBeUndefined();
      h.processes.set(processesOf(h, tab));

      h.workspace.accountSwitch(tab, privat);
      await settle();

      // Nur Claude und seine Nachfahren; Shell, Starter und das fremde Claude bleiben.
      expect(h.processes.terminatedPids()).toEqual([CLAUDE_PID, CLAUDE_PID + 1, CLAUDE_PID + 2]);
      expect(h.terminal.kills).toEqual([]);
      // Bis zur Ende-Meldung läuft der Tab noch mit dem bisherigen Konto; der Balken nennt schon das neue.
      expect(tabOf(h, tab)).toMatchObject({ kind: 'claude', accountId: STANDARD_ACCOUNT_ID, switchingTo: privat });
      expect(tabOf(h, tab)).not.toHaveProperty('chosenAccountId');
      expect(written(h, tab)).toEqual([]);

      await h.api.exit(tab, old.id, 1);

      expect(written(h, tab)).toEqual([`${psNew}\r`]);
      expect(tabOf(h, tab)).toMatchObject({ kind: 'terminal', chosenAccountId: privat, switchingTo: privat });
      expect(h.storedTab(tab)?.chosenAccountId).toBe(privat);
      // Kein Fehler-Hinweis wie nach einem gescheiterten Fortsetzen, auch wenn Claude mit 1 endet.
      expect(h.eventsOfType('notice')).toEqual([]);
      expect(notices(h)).toEqual([]);

      const next = await launch(h, tab, PROJ);

      expect(next.configDir).toBe(folderOf(privat));
      expect(tabOf(h, tab)).toMatchObject({ kind: 'claude', accountId: privat, chosenAccountId: privat });
      expect(tabOf(h, tab)).not.toHaveProperty('switchingTo');
      expect(h.storedTab(tab)?.claude).toMatchObject({ sessionId: next.sessionId, accountId: privat });
    });

    it('das alte Gespräch setzt THub nicht mehr fort, auch nicht nach einem Neustart', async () => {
      const h = await setup();
      const privat = h.workspace.accountCreate('Privat', false);
      const tab = h.activeTab()!.id;
      const old = await claude(h, tab, PROJ, { prompt: true });
      h.processes.set(processesOf(h, tab));
      h.workspace.accountSwitch(tab, privat);
      await settle();
      await h.api.exit(tab, old.id, 1);
      const next = await launch(h, tab, PROJ);
      await hook(h, tab, 'SessionStart-startup', { session_id: next.sessionId, cwd: PROJ });
      await hook(h, tab, 'UserPromptSubmit', { session_id: next.sessionId, cwd: PROJ });

      await h.restart();
      h.showAllViews();

      expect(startCommands(h, tab)).toEqual([psResume(next.sessionId!)]);
      const resumed = await launch(h, tab, PROJ, { case: 'withId', sessionId: next.sessionId });
      expect(resumed.configDir).toBe(folderOf(privat));
    });

    it('meldet der Starter die Prozess-ID erst später, endet Claude dann', async () => {
      const h = await setup();
      const privat = h.workspace.accountCreate('Privat', false);
      const tab = h.activeTab()!.id;
      const started = await launch(h, tab, PROJ);
      h.processes.set(processesOf(h, tab));

      h.workspace.accountSwitch(tab, privat);
      await settle();
      expect(h.processes.terminatedPids()).toEqual([]);

      await h.api.started(tab, CLAUDE_PID);
      await settle();
      expect(h.processes.terminatedPids()).toEqual([CLAUDE_PID, CLAUDE_PID + 1, CLAUDE_PID + 2]);

      await h.api.exit(tab, started.sessionId, 1);
      expect(written(h, tab)).toEqual([`${psNew}\r`]);
    });

    it('fehlt Claude in der Abfrage (eine geteilte, ältere Abfrage), versucht es der Kern erneut, bis er es findet', async () => {
      // Die echte Sonde beantwortet eine Abfrage, die schon vor /claude/started lief, mit demselben Ergebnis: Claude
      // fehlt darin. Hier: Die erste Abfrage hängt und kommt ohne Claude zurück, erst die nächste zeigt es.
      const h = await setup();
      const privat = h.workspace.accountCreate('Privat', false);
      const tab = h.activeTab()!.id;
      const started = await launch(h, tab, PROJ);
      const withClaude = processesOf(h, tab);
      h.processes.set(withClaude.filter((p) => p.pid < CLAUDE_PID - 1 || p.pid === 9999));
      h.processes.hold();
      h.workspace.accountSwitch(tab, privat);

      await h.api.started(tab, CLAUDE_PID);
      h.processes.release();
      await settle();
      expect(h.processes.terminatedPids()).toEqual([]);

      h.processes.set(withClaude);
      h.clock.advance(250);
      await settle();
      expect(h.processes.terminatedPids()).toEqual([CLAUDE_PID, CLAUDE_PID + 1, CLAUDE_PID + 2]);

      await h.api.exit(tab, started.sessionId, 1);
      expect(written(h, tab)).toEqual([`${psNew}\r`]);
      expect(notices(h)).toEqual([]);
    });

    it('die Frist für das Ende beginnt mit dem Auftrag zum Beenden neu; ein spät gefundenes Claude hat die volle Frist', async () => {
      const h = await setup();
      const privat = h.workspace.accountCreate('Privat', false);
      const tab = h.activeTab()!.id;
      const started = await launch(h, tab, PROJ);
      h.processes.set(processesOf(h, tab));
      h.workspace.accountSwitch(tab, privat);
      await settle();

      h.clock.advance(4000);
      await h.api.started(tab, CLAUDE_PID);
      await settle();
      expect(h.processes.terminatedPids()).toEqual([CLAUDE_PID, CLAUDE_PID + 1, CLAUDE_PID + 2]);

      // 6 s nach dem Befehl, 2 s nach dem Auftrag: noch kein Hinweis.
      h.clock.advance(2000);
      expect(notices(h)).toEqual([]);
      expect(tabOf(h, tab).switchingTo).toBe(privat);

      await h.api.exit(tab, started.sessionId, 1);
      expect(written(h, tab)).toEqual([`${psNew}\r`]);
      expect(tabOf(h, tab).chosenAccountId).toBe(privat);
    });

    it('endet Claude nach dem Auftrag nicht innert 5 Sekunden, gilt der Wechsel als gescheitert', async () => {
      const h = await setup();
      const privat = h.workspace.accountCreate('Privat', false);
      const tab = h.activeTab()!.id;
      h.workspace.renameTab(tab, 'api');
      await claude(h, tab, PROJ);
      h.processes.set(processesOf(h, tab));
      h.workspace.accountSwitch(tab, privat);
      await settle();
      expect(h.processes.terminatedPids()).toEqual([CLAUDE_PID, CLAUDE_PID + 1, CLAUDE_PID + 2]);

      h.clock.advance(4999);
      expect(notices(h)).toEqual([]);
      h.clock.advance(1);

      expect(notices(h)).toEqual([{ kind: 'switchFailed', account: 'Privat', current: 'Standard', tab: 'api' }]);
      expect(tabOf(h, tab)).not.toHaveProperty('switchingTo');
    });

    it('ein Prozess mit der gemeldeten ID, der erst nach der Meldung startete, ist nicht Claude: nichts wird beendet', async () => {
      const h = await setup();
      const privat = h.workspace.accountCreate('Privat', false);
      const tab = h.activeTab()!.id;
      await claude(h, tab, PROJ);
      // Claude ist ohne Ende-Meldung weg, und Windows hat seine Prozess-ID eine Minute später einem neuen Kind der Shell
      // gegeben: In der Abfrage steht unter der Shell ein Prozess mit dieser ID, gestartet lange nach der Meldung.
      h.clock.advance(60_000);
      h.processes.set(processesOf(h, tab));

      h.workspace.accountSwitch(tab, privat);
      await settle();
      h.clock.advance(5000);
      await settle();

      expect(h.processes.terminatedPids()).toEqual([]);
      expect(notices(h).map((n) => n.kind)).toEqual(['switchFailed']);
    });

    it('nach einem Neustart: ein Fortsetzen, das Claude noch nicht bestätigt hat, endet ohne Fehler-Hinweis', async () => {
      const h = await setup();
      const privat = h.workspace.accountCreate('Privat', false);
      const tab = h.activeTab()!.id;
      const old = await claude(h, tab, PROJ, { prompt: true });
      await h.restart();
      h.showAllViews();
      expect(startCommands(h, tab)).toEqual([psResume(old.id)]);
      await launch(h, tab, PROJ, { case: 'withId', sessionId: old.id });
      await h.api.started(tab, CLAUDE_PID);
      h.processes.set(processesOf(h, tab));

      h.workspace.accountSwitch(tab, privat);
      await settle();
      await h.api.exit(tab, old.id, 1);

      expect(h.eventsOfType('notice').filter((n) => n.level === 'error')).toEqual([]);
      expect(written(h, tab)).toEqual([`${psNew}\r`]);
    });

    it('Claude endet nicht innert 5 Sekunden: Fehler-Hinweis, das Konto bleibt, eine späte Ende-Meldung startet nichts', async () => {
      const h = await setup();
      const privat = h.workspace.accountCreate('Privat', false);
      const tab = h.activeTab()!.id;
      h.workspace.renameTab(tab, 'api');
      const old = await claude(h, tab, PROJ);
      // Die Sonde findet Claude nicht (etwa schon ohne Ende-Meldung weg): Es gibt nichts zu beenden.
      h.processes.set([]);

      h.workspace.accountSwitch(tab, privat);
      await settle();
      h.clock.advance(4999);
      expect(notices(h)).toEqual([]);
      h.clock.advance(1);

      expect(notices(h)).toEqual([{ kind: 'switchFailed', account: 'Privat', current: 'Standard', tab: 'api' }]);
      expect(tabOf(h, tab)).toMatchObject({ kind: 'claude', accountId: STANDARD_ACCOUNT_ID });
      expect(tabOf(h, tab)).not.toHaveProperty('switchingTo');
      expect(h.storedTab(tab)).not.toHaveProperty('chosenAccountId');

      await h.api.exit(tab, old.id, 0);
      expect(written(h, tab)).toEqual([]);
      expect((await launch(h, tab, PROJ)).configDir).toBeUndefined();
    });

    it('ändert nichts für das Konto, mit dem der Tab schon läuft, ein unbekanntes Konto, einen normalen Tab und während eines Wechsels', async () => {
      const h = await setup();
      const privat = h.workspace.accountCreate('Privat', false);
      const kunde = h.workspace.accountCreate('Kunde', false);
      const tab = h.activeTab()!.id;
      await claude(h, tab, PROJ);
      const terminal = h.workspace.createTab();
      h.showAllViews();
      h.processes.set(processesOf(h, tab));

      h.workspace.accountSwitch(tab, STANDARD_ACCOUNT_ID);
      h.workspace.accountSwitch(tab, 'k99');
      h.workspace.accountSwitch(terminal, privat);
      h.workspace.accountSwitch('gibt-es-nicht', privat);
      await settle();
      expect(h.processes.terminatedPids()).toEqual([]);
      expect(h.tabs().some((t) => t.switchingTo !== undefined)).toBe(false);

      h.workspace.accountSwitch(tab, privat);
      h.workspace.accountSwitch(tab, kunde);
      await settle();
      expect(tabOf(h, tab).switchingTo).toBe(privat);
      expect(h.processes.terminatedPids()).toEqual([CLAUDE_PID, CLAUDE_PID + 1, CLAUDE_PID + 2]);
    });

    it('endet die Shell während des Wechsels, ist er ohne Hinweis vorbei', async () => {
      const h = await setup();
      const privat = h.workspace.accountCreate('Privat', false);
      const tab = h.activeTab()!.id;
      await claude(h, tab, PROJ);
      h.processes.set([]);

      h.workspace.accountSwitch(tab, privat);
      h.terminal.exit(tab, 0);
      h.clock.advance(10_000);

      expect(notices(h)).toEqual([]);
      expect(tabOf(h, tab)).toMatchObject({ kind: 'terminal', process: 'exited' });
      expect(tabOf(h, tab)).not.toHaveProperty('switchingTo');
      expect(tabOf(h, tab)).not.toHaveProperty('chosenAccountId');
    });

    it('meldet der Starter den neuen Start nicht, ist der Wechsel nach der Frist vorbei (der Balken geht)', async () => {
      const h = await setup();
      const privat = h.workspace.accountCreate('Privat', false);
      const tab = h.activeTab()!.id;
      const old = await claude(h, tab, PROJ);
      h.processes.set(processesOf(h, tab));
      h.workspace.accountSwitch(tab, privat);
      await settle();
      await h.api.exit(tab, old.id, 1);
      expect(tabOf(h, tab).switchingTo).toBe(privat);

      h.clock.advance(30_000);

      expect(tabOf(h, tab)).not.toHaveProperty('switchingTo');
      expect(tabOf(h, tab)).toMatchObject({ kind: 'terminal', chosenAccountId: privat });
    });
  });

  describe('Wechsel ohne laufendes Claude', () => {
    it('pausierter Tab: das Konto gilt sofort, und beim Anzeigen beginnt eine neue Session statt fortzusetzen', async () => {
      const h = await setup();
      const privat = h.workspace.accountCreate('Privat', false);
      const tab = h.activeTab()!.id;
      await claude(h, tab, PROJ, { prompt: true });
      const other = h.workspace.createTab();
      h.showAllViews();
      await h.restart();
      h.showAllViews();
      expect(tabOf(h, tab)).toMatchObject({ kind: 'claude', paused: true });
      expect(h.activeTab()?.id).toBe(other);

      h.workspace.accountSwitch(tab, privat);
      await settle();

      expect(h.processes.terminatedPids()).toEqual([]);
      expect(tabOf(h, tab)).toMatchObject({ kind: 'terminal', chosenAccountId: privat, cwd: PROJ });
      expect(h.storedTab(tab)).not.toHaveProperty('claude');
      expect(h.storedTab(tab)?.chosenAccountId).toBe(privat);

      h.workspace.activateTab(tab);

      expect(startCommands(h, tab)).toEqual([psNew]);
      expect(h.terminal.startsFor(tab).at(-1)?.order.cwd).toBe(PROJ);
      const next = await launch(h, tab, PROJ);
      expect(next.configDir).toBe(folderOf(privat));
      expect(tabOf(h, tab)).toMatchObject({ kind: 'claude', accountId: privat });
    });
  });

  describe('Von Hand gewähltes Konto', () => {
    it('geht der Regel vor und bleibt für spätere Sessions im Tab und über einen Neustart', async () => {
      const h = await setup();
      const privat = h.workspace.accountCreate('Privat', false);
      h.workspace.accountRuleAdd(CUSTOM, privat);
      const tab = h.activeTab()!.id;
      const old = await claude(h, tab, THUB);
      expect(old.configDir).toBe(folderOf(privat));
      h.processes.set(processesOf(h, tab));

      // Wechsel auf das heutige Konto, obwohl die Regel Privat sagt.
      h.workspace.accountSwitch(tab, STANDARD_ACCOUNT_ID);
      await settle();
      await h.api.exit(tab, old.id, 1);
      const second = await launch(h, tab, THUB);
      expect(second.configDir).toBeUndefined();
      expect(tabOf(h, tab)).toMatchObject({ accountId: STANDARD_ACCOUNT_ID, chosenAccountId: STANDARD_ACCOUNT_ID });

      // Claude endet, später tippt man wieder `claude`: weiter das gewählte Konto.
      await h.api.exit(tab, second.sessionId, 0);
      expect((await launch(h, tab, THUB)).configDir).toBeUndefined();
      await h.api.exit(tab, undefined, 0);

      await h.restart();
      h.showAllViews();

      expect(h.storedTab(tab)?.chosenAccountId).toBe(STANDARD_ACCOUNT_ID);
      expect(tabOf(h, tab).chosenAccountId).toBe(STANDARD_ACCOUNT_ID);
      expect((await launch(h, tab, THUB)).configDir).toBeUndefined();
      // Ein anderer Tab im selben Ordner folgt weiter der Regel.
      const fresh = h.workspace.createTab({ cwd: THUB });
      h.showAllViews();
      expect((await launch(h, fresh, THUB)).configDir).toBe(folderOf(privat));
    });

    it('gilt auch für durchgereichte Aufrufe mit Session (claude -p, /claude/account), vor der Regel', async () => {
      const h = await setup();
      const privat = h.workspace.accountCreate('Privat', false);
      h.workspace.accountRuleAdd(CUSTOM, privat);
      const tab = h.activeTab()!.id;
      const old = await claude(h, tab, THUB);
      h.processes.set(processesOf(h, tab));
      h.workspace.accountSwitch(tab, STANDARD_ACCOUNT_ID);
      await settle();
      await h.api.exit(tab, old.id, 1);
      expect(tabOf(h, tab).chosenAccountId).toBe(STANDARD_ACCOUNT_ID);

      const res = await h.api.post('/claude/account', { tabId: tab, cwd: THUB });

      expect(res.status).toBe(200);
      expect(JSON.parse(res.body)).toEqual({});
      // Ein Tab ohne gewähltes Konto folgt im selben Ordner weiter der Regel.
      const other = h.workspace.createTab();
      expect(JSON.parse((await h.api.post('/claude/account', { tabId: other, cwd: THUB })).body)).toEqual({
        configDir: folderOf(privat),
      });
    });

    it('eine bekannte Session behält trotzdem ihr Konto (Fortsetzen mit --resume)', async () => {
      const h = await setup();
      const privat = h.workspace.accountCreate('Privat', false);
      const other = h.activeTab()!.id;
      const known = await claude(h, other, PROJ, { prompt: true });
      const tab = h.workspace.createTab();
      h.showAllViews();
      const old = await claude(h, tab, PROJ, { pid: 8000 });
      h.processes.set(processesOf(h, tab, 8000));
      h.workspace.accountSwitch(tab, privat);
      await settle();
      await h.api.exit(tab, old.id, 1);
      expect(tabOf(h, tab).chosenAccountId).toBe(privat);

      const resumed = await launch(h, tab, PROJ, { case: 'withId', sessionId: known.id });

      expect(resumed.configDir).toBeUndefined();
      expect(tabOf(h, tab)).toMatchObject({ accountId: STANDARD_ACCOUNT_ID, chosenAccountId: privat });
    });

    it('ein entferntes Konto gilt als nicht gewählt: geschlossener Tab', async () => {
      const h = await setup();
      const privat = h.workspace.accountCreate('Privat', false);
      const tab = h.activeTab()!.id;
      const old = await claude(h, tab, PROJ);
      h.processes.set(processesOf(h, tab));
      h.workspace.accountSwitch(tab, privat);
      await settle();
      await h.api.exit(tab, old.id, 1);
      h.workspace.createTab();
      h.showAllViews();

      // Geschlossen nutzt ihn kein offener Tab mehr: Das Konto lässt sich entfernen.
      h.workspace.closeTab(tab);
      h.workspace.accountRemove(privat);
      expect(h.snapshot().settings.claudeAccounts.extra).toEqual([]);
      expect(h.storedState().closedTabs[0].tab.chosenAccountId).toBe(privat);

      h.workspace.reopenClosedTab(tab);
      h.showAllViews();

      expect(tabOf(h, tab)).not.toHaveProperty('chosenAccountId');
      expect((await launch(h, tab, PROJ)).configDir).toBeUndefined();
    });

    it('ein entferntes Konto gilt als nicht gewählt: von Hand bearbeitete Datei', async () => {
      const h = await setup({
        state: {
          version: 2,
          settings: {
            claudeAccounts: {
              standardName: 'Firma',
              extra: [{ id: 'k1', name: 'Privat', createdAt: 1 }],
              defaultId: 'standard',
              rules: [{ folder: CUSTOM, accountId: 'k1' }],
              lastNumber: 2,
            },
          },
          tabs: [{ id: 't1', name: 'thub', nameIsManual: false, shellId: 'pwsh', startCwd: THUB, chosenAccountId: 'k2' }],
          activeTabId: 't1',
        },
      });

      expect(tabOf(h, 't1')).not.toHaveProperty('chosenAccountId');
      expect((await launch(h, 't1', THUB)).configDir).toBe(folderOf('k1'));
    });
  });

  describe('Aufgaben-Tab', () => {
    it('lässt sich umstellen; das Konto übersteht das Schliessen und gilt für die nächste neue Session', async () => {
      const h = await setup();
      const privat = h.workspace.accountCreate('Privat', false);
      const tasks = h.workspace.openTasks();
      h.showAllViews();
      const first = await launch(h, tasks, `${DATA}\\aufgaben`);
      expect(first.configDir).toBeUndefined();
      await hook(h, tasks, 'SessionStart-startup', { session_id: first.sessionId, cwd: `${DATA}\\aufgaben` });
      await h.api.started(tasks, CLAUDE_PID);
      h.processes.set(processesOf(h, tasks));

      h.workspace.accountSwitch(tasks, privat);
      await settle();
      await h.api.exit(tasks, first.sessionId, 1);

      expect(written(h, tasks)).toEqual([`${psNew}\r`]);
      expect(h.storedState().tasksView.chosenAccountId).toBe(privat);
      expect(h.storedState().tasksView).not.toHaveProperty('claude');
      expect(h.snapshot().tasks.view).not.toHaveProperty('chosenAccountId');
      expect(tabOf(h, tasks).chosenAccountId).toBe(privat);
      const second = await launch(h, tasks, `${DATA}\\aufgaben`);
      expect(second.configDir).toBe(folderOf(privat));
      await hook(h, tasks, 'SessionStart-startup', { session_id: second.sessionId, cwd: `${DATA}\\aufgaben` });

      // Geschlossen und wieder geöffnet: Die Session ohne Prompt lässt sich nicht fortsetzen, eine neue startet mit Privat.
      h.workspace.closeTab(tasks);
      const again = h.workspace.openTasks();
      h.showAllViews();
      expect(startCommands(h, again)).toEqual([psNew]);
      expect(tabOf(h, again).chosenAccountId).toBe(privat);
      expect((await launch(h, again, `${DATA}\\aufgaben`)).configDir).toBe(folderOf(privat));
    });
  });

  describe('Entfernen eines Kontos', () => {
    it('wird abgelehnt, solange ein offener Tab es von Hand gewählt hat, auch ohne laufendes Claude', async () => {
      const h = await setup();
      const privat = h.workspace.accountCreate('Privat', false);
      const tab = h.activeTab()!.id;
      h.workspace.renameTab(tab, 'api');
      const old = await claude(h, tab, PROJ);
      h.processes.set(processesOf(h, tab));
      h.workspace.accountSwitch(tab, privat);
      await settle();
      await h.api.exit(tab, old.id, 1);
      // Der Startbefehl ist geschrieben, aber Claude läuft noch nicht: Der Tab ist ein normales Terminal.
      expect(tabOf(h, tab).kind).toBe('terminal');

      h.workspace.accountRemove(privat);

      expect(notices(h)).toEqual([{ kind: 'inUse', account: 'Privat', tabs: ['api'] }]);
      expect(h.snapshot().settings.claudeAccounts.extra.map((a) => a.id)).toEqual([privat]);

      h.workspace.closeTab(tab);
      h.workspace.accountRemove(privat);
      expect(h.snapshot().settings.claudeAccounts.extra).toEqual([]);
    });

    it('wird abgelehnt, solange ein Tab gerade auf das Konto wechselt', async () => {
      const h = await setup();
      const privat = h.workspace.accountCreate('Privat', false);
      const tab = h.activeTab()!.id;
      h.workspace.renameTab(tab, 'api');
      await claude(h, tab, PROJ);
      h.processes.set(processesOf(h, tab));
      h.workspace.accountSwitch(tab, privat);

      h.workspace.accountRemove(privat);

      expect(notices(h)).toEqual([{ kind: 'inUse', account: 'Privat', tabs: ['api'] }]);
    });
  });
});

describe('Claude-Prozess eines Tabs beenden (Ticket 54)', () => {
  const T = 1_800_000_000_000;
  const root = { pid: 100, startedAt: T };
  const snapshot: ProcessInfo[] = [
    { pid: 4, ppid: 0, name: 'System', startTime: T - HOUR },
    { pid: 100, ppid: 4, name: 'cmd.exe', startTime: T },
    { pid: 200, ppid: 100, name: 'powershell.exe', startTime: T + 1 },
    { pid: 300, ppid: 200, name: 'claude.exe', startTime: T + 2 },
    { pid: 310, ppid: 300, name: 'node.exe', startTime: T + 3 },
    { pid: 311, ppid: 310, name: 'conhost.exe', startTime: T + 4 },
    { pid: 320, ppid: 300, name: 'bash.exe', startTime: T + 5 },
    // Ein Prozess, dessen Eltern-ID auf Claude zeigt, der aber älter ist: Die ID gehörte früher einem anderen Prozess.
    { pid: 330, ppid: 300, name: 'alt.exe', startTime: T - MINUTE },
    { pid: 400, ppid: 100, name: 'node.exe', startTime: T + 6 },
    { pid: 500, ppid: 4, name: 'claude.exe', startTime: T + 7 },
  ];

  it('nur der gemeldete Prozess und seine Nachfahren, Eltern vor Kindern; Shell und Starter bleiben', () => {
    expect(claudeProcesses(snapshot, root, 300).map((p) => p.pid)).toEqual([300, 310, 320, 311]);
  });

  it('keiner, wenn der gemeldete Prozess nicht zur Shell des Tabs gehört (Prozess-ID wiederverwendet)', () => {
    expect(claudeProcesses(snapshot, root, 500)).toEqual([]);
    expect(claudeProcesses(snapshot, root, 100)).toEqual([]);
    expect(claudeProcesses(snapshot, root, 999)).toEqual([]);
  });

  it('keiner, wenn der Prozess mit der gemeldeten ID erst nach der Meldung gestartet ist (ID wiederverwendet)', () => {
    // Gemeldet kurz nach dem Start; die Uhren dürfen um bis zu 2 s auseinanderliegen.
    expect(claudeProcesses(snapshot, root, 300, T + 2).map((p) => p.pid)).toEqual([300, 310, 320, 311]);
    expect(claudeProcesses(snapshot, root, 300, T + 2 - 2000).map((p) => p.pid)).toEqual([300, 310, 320, 311]);
    expect(claudeProcesses(snapshot, root, 300, T + 2 - 2001)).toEqual([]);
    expect(claudeProcesses(snapshot, root, 300, T - MINUTE)).toEqual([]);
  });

  it('keiner ohne die Shell des Tabs in der Abfrage oder mit einer älteren Shell gleicher Prozess-ID', () => {
    expect(claudeProcesses(snapshot.filter((p) => p.pid !== 100), root, 300)).toEqual([]);
    expect(claudeProcesses(snapshot, { pid: 100, startedAt: T + HOUR }, 300)).toEqual([]);
  });
});
