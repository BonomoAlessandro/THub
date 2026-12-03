import { describe, expect, it } from 'vitest';
import { STANDARD_ACCOUNT_ID } from '../../src/shared/accounts';
import type { AccountNotice, WorkspaceEvent } from '../../src/shared/types';
import { hookEvent, hookPayload, type HookSample } from '../support/apiClient';
import { expectHookReply } from '../support/claudeTab';
import { settle, startWorkspaceWithApi, type TestWorkspace, type TestWorkspaceOptions } from '../support/harness';
import { readPersistedState as readStateLikeThub031 } from './fixtures/schema-0.3.1';

// Claude-Konten im Workspace-Kern (Ticket 53) mit der echten lokalen Schnittstelle und einem nachgemachten Port
// „Claude-Konten“: das Konto für einen Start über `/claude/launch` (Regeln, Standard-Konto, bekannte Session, Aufgaben-Tab),
// Fortsetzen nach einem Neustart und beim Wiederöffnen, das Verwalten der Konten und Regeln, der Anmeldestand, Anmelden
// und Abmelden. Starter und Hooks gehen wie im Betrieb als HTTP-Anfragen an die Schnittstelle.

const HOME = 'C:\\Users\\tester';
const DATA = `${HOME}\\AppData\\Roaming\\THub`;
const CUSTOM = 'C:\\workspace\\custom';
const THUB = `${CUSTOM}\\thub`;
const KUNDE = `${CUSTOM}\\kunde`;
const PROJ = 'C:\\proj';

/** Der Ordner eines weiteren Kontos, wie der nachgemachte Port ihn nennt. */
const folderOf = (id: string): string => `${DATA}\\claude-konten\\${id}`;

const PS = '"$env:SystemRoot\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -NoProfile -NoLogo -ExecutionPolicy Bypass';
/** Startbefehl „Starter ohne Argumente“ (neue Session) in PowerShell. */
const psNew = `if ($env:THUB_STARTER) { & ${PS} -File $env:THUB_STARTER } else { claude }`;
/** Startbefehl „Starter mit --resume <Kennung>“ in PowerShell. */
const psResume = (id: string): string =>
  `if ($env:THUB_STARTER) { & ${PS} -File $env:THUB_STARTER --resume ${id} } else { claude --resume ${id} }`;

async function setup(options: TestWorkspaceOptions = {}): Promise<TestWorkspace> {
  const h = await startWorkspaceWithApi({ homeDir: HOME, directories: [CUSTOM, THUB, KUNDE, `${KUNDE}\\api`, PROJ], ...options });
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

/** Der Starter meldet einen Start von Claude im Tab, im Ordner `cwd` (der aktuelle Ordner der Shell). */
async function launch(
  h: TestWorkspace,
  tabId: string,
  cwd: string,
  request: { case?: 'new' | 'withId' | 'withoutId'; sessionId?: string } = {},
): Promise<Launch> {
  const res = await h.api.launch({ tabId, case: request.case ?? 'new', sessionId: request.sessionId, cwd });
  return res.status === 200 ? { status: res.status, ...JSON.parse(res.body) } : { status: res.status };
}

async function hook(h: TestWorkspace, tabId: string, sample: HookSample, overrides: Record<string, unknown>): Promise<void> {
  const event = hookEvent(sample);
  expectHookReply(await h.api.hook(tabId, event, hookPayload(sample, overrides)), event);
}

/** `claude` im Tab in diesem Ordner, mit SessionStart und einem Prompt: eine fortzusetzende Session. */
async function claudeWithPrompt(h: TestWorkspace, tabId: string, cwd: string): Promise<{ id: string; configDir?: string }> {
  const started = await launch(h, tabId, cwd);
  const id = started.sessionId!;
  await hook(h, tabId, 'SessionStart-startup', { session_id: id, cwd });
  await hook(h, tabId, 'UserPromptSubmit', { session_id: id, cwd });
  return { id, configDir: started.configDir };
}

/** Legt ein Konto an und liefert seine Kennung. */
function create(h: TestWorkspace, name: string, copySettings = false): string {
  return h.workspace.accountCreate(name, copySettings);
}

/** Konto „Privat“ und eine Regel für C:\workspace\custom dorthin. */
function privatWithRule(h: TestWorkspace): string {
  const id = create(h, 'Privat');
  h.workspace.accountRuleAdd(CUSTOM, id);
  return id;
}

function accounts(h: TestWorkspace) {
  return h.snapshot().settings.claudeAccounts;
}

/** Die Hinweise zu den Konten, die gerade stehen. */
function notices(h: TestWorkspace): AccountNotice[] {
  return h.snapshot().toasts.flatMap((t) => (t.kind === 'accountNotice' ? [t.notice] : []));
}

function startCommands(h: TestWorkspace, tabId: string): (string | undefined)[] {
  return h.terminal.startsFor(tabId).map((s) => s.order.startCommand);
}

/** Das Skript, das der Startbefehl des Anmelde-Tabs als `-EncodedCommand` mitgibt. */
function loginScript(command: string | undefined): string {
  const encoded = /-EncodedCommand (\S+)$/.exec(command ?? '')?.[1];
  if (!encoded) throw new Error(`Kein Skript im Startbefehl: ${command}`);
  return Buffer.from(encoded, 'base64').toString('utf16le');
}

describe('Claude-Konten', () => {
  describe('Konto für einen Start (/claude/launch)', () => {
    it('ohne weiteres Konto: kein Ordner in der Antwort, die Zuordnung wie bisher, im Zustand das heutige Konto', async () => {
      const h = await setup();
      const tab = h.activeTab()!.id;
      const res = await launch(h, tab, PROJ);

      expect(res.status).toBe(200);
      expect(res).not.toHaveProperty('configDir');
      expect(h.storedTab(tab)?.claude).toEqual({ sessionId: res.sessionId, cwd: PROJ, confirmed: false, hadPrompt: false });
      expect(h.activeTab()).toMatchObject({ kind: 'claude', accountId: STANDARD_ACCOUNT_ID });
      expect(h.snapshot().settings.claudeAccounts).toEqual({
        standardName: 'Standard',
        extra: [],
        defaultId: STANDARD_ACCOUNT_ID,
        rules: [],
        lastNumber: 0,
      });
    });

    it('eine Regel trifft: die Antwort nennt den Ordner des Kontos, die Zuordnung hält das Konto fest', async () => {
      const h = await setup();
      const privat = privatWithRule(h);
      const tab = h.activeTab()!.id;

      const res = await launch(h, tab, CUSTOM);

      expect(res.configDir).toBe(folderOf(privat));
      expect(h.storedTab(tab)?.claude).toMatchObject({ sessionId: res.sessionId, accountId: privat });
      expect(h.activeTab()).toMatchObject({ kind: 'claude', accountId: privat });
    });

    it('auch in einem Unterordner, ohne Unterschied von Gross- und Kleinschreibung und abschliessendem Trenner', async () => {
      const h = await setup();
      const privat = privatWithRule(h);
      const tab = h.activeTab()!.id;

      expect((await launch(h, tab, 'c:\\WORKSPACE\\Custom\\thub\\')).configDir).toBe(folderOf(privat));
    });

    it('die genaueste Regel gewinnt', async () => {
      const h = await setup();
      const privat = privatWithRule(h);
      const kunde = create(h, 'Kunde');
      h.workspace.accountRuleAdd(KUNDE, kunde);
      const tab = h.activeTab()!.id;

      expect((await launch(h, tab, `${KUNDE}\\api`)).configDir).toBe(folderOf(kunde));
      expect((await launch(h, tab, THUB)).configDir).toBe(folderOf(privat));
    });

    it('ohne passende Regel das Standard-Konto; ein geändertes Standard-Konto gilt für den nächsten Start', async () => {
      const h = await setup();
      const privat = privatWithRule(h);
      const tab = h.activeTab()!.id;
      expect(await launch(h, tab, PROJ)).not.toHaveProperty('configDir');

      h.workspace.accountSetDefault(privat);
      expect((await launch(h, tab, PROJ)).configDir).toBe(folderOf(privat));

      // Eine Regel auf das heutige Konto ist eine Ausnahme vom Standard-Konto.
      h.workspace.accountRuleChange(CUSTOM, STANDARD_ACCOUNT_ID);
      expect(await launch(h, tab, THUB)).not.toHaveProperty('configDir');
    });

    it('es zählt der Ordner beim Start, auch nach cd, nicht der Startordner des Tabs', async () => {
      const h = await setup();
      const privat = privatWithRule(h);
      const tab = h.workspace.createTab({ cwd: PROJ });
      h.workspace.viewReady(tab, 80, 24);

      expect((await launch(h, tab, THUB)).configDir).toBe(folderOf(privat));
    });

    it('nach /clear läuft die neue Session mit demselben Konto weiter', async () => {
      const h = await setup();
      const privat = privatWithRule(h);
      const tab = h.activeTab()!.id;
      const { id } = await claudeWithPrompt(h, tab, CUSTOM);

      await hook(h, tab, 'SessionEnd-clear', { session_id: id, cwd: CUSTOM });
      await hook(h, tab, 'SessionStart-clear', { session_id: 'nach-clear', cwd: CUSTOM });

      expect(h.storedTab(tab)?.claude).toMatchObject({ sessionId: 'nach-clear', accountId: privat, confirmed: true });
    });
  });

  describe('Fortsetzen mit dem Konto der Session', () => {
    it('--resume einer bekannten Session nimmt ihr Konto, auch nach einer geänderten Regel und ausserhalb jeder Regel', async () => {
      const h = await setup();
      const privat = privatWithRule(h);
      const tab = h.activeTab()!.id;
      const { id, configDir } = await claudeWithPrompt(h, tab, CUSTOM);
      expect(configDir).toBe(folderOf(privat));

      h.workspace.accountRuleRemove(CUSTOM);
      const other = h.workspace.createTab({ cwd: PROJ });
      h.workspace.viewReady(other, 80, 24);

      expect((await launch(h, tab, CUSTOM, { case: 'withId', sessionId: id })).configDir).toBe(folderOf(privat));
      // Auch in einem anderen Tab und Ordner: Die Session gehört zum Konto, nicht zum Tab.
      expect((await launch(h, other, PROJ, { case: 'withId', sessionId: id })).configDir).toBe(folderOf(privat));
      // Eine unbekannte Kennung startet nach den Regeln.
      expect(await launch(h, other, PROJ, { case: 'withId', sessionId: 'fremd' })).not.toHaveProperty('configDir');
    });

    it('eine Session mit dem heutigen Konto bleibt beim heutigen, auch wenn eine Regel oder das Standard-Konto anders sagt', async () => {
      const h = await setup();
      const tab = h.activeTab()!.id;
      const { id } = await claudeWithPrompt(h, tab, CUSTOM);
      const privat = privatWithRule(h);
      h.workspace.accountSetDefault(privat);

      expect(await launch(h, tab, CUSTOM, { case: 'withId', sessionId: id })).not.toHaveProperty('configDir');
    });

    it('nach einem Neustart des Kerns: Startbefehl zum Fortsetzen, und /claude/launch nennt den Ordner des Kontos', async () => {
      const h = await setup();
      const privat = privatWithRule(h);
      const tab = h.activeTab()!.id;
      const { id } = await claudeWithPrompt(h, tab, CUSTOM);
      h.workspace.accountRuleRemove(CUSTOM);

      await h.restart();
      h.showAllViews();

      expect(startCommands(h, tab)).toEqual([psResume(id)]);
      expect(h.activeTab()).toMatchObject({ kind: 'claude', accountId: privat });
      expect((await launch(h, tab, CUSTOM, { case: 'withId', sessionId: id })).configDir).toBe(folderOf(privat));
    });

    it('beim Wiederöffnen eines geschlossenen Tabs ebenso', async () => {
      const h = await setup();
      const privat = privatWithRule(h);
      const tab = h.workspace.createTab({ cwd: CUSTOM });
      h.workspace.viewReady(tab, 80, 24);
      const { id } = await claudeWithPrompt(h, tab, CUSTOM);
      h.workspace.closeTab(tab);
      h.workspace.accountRuleChange(CUSTOM, STANDARD_ACCOUNT_ID);

      h.workspace.reopenClosedTab();
      h.workspace.viewReady(tab, 80, 24);

      expect(startCommands(h, tab).at(-1)).toBe(psResume(id));
      expect((await launch(h, tab, CUSTOM, { case: 'withId', sessionId: id })).configDir).toBe(folderOf(privat));
    });

    it('eine Session eines entfernten Kontos: Wiederöffnen beginnt eine neue Session nach den Regeln, statt fortzusetzen', async () => {
      const h = await setup();
      const privat = privatWithRule(h);
      const kunde = create(h, 'Kunde');
      const tab = h.workspace.createTab({ cwd: CUSTOM });
      h.workspace.viewReady(tab, 80, 24);
      await claudeWithPrompt(h, tab, CUSTOM);
      h.workspace.closeTab(tab);
      h.workspace.accountRemove(privat);
      h.workspace.accountRuleAdd(CUSTOM, kunde);

      h.workspace.reopenClosedTab();
      h.workspace.viewReady(tab, 80, 24);

      const start = h.terminal.startsFor(tab).at(-1)!;
      expect(start.order).toMatchObject({ cwd: CUSTOM, startCommand: psNew });
      expect(h.activeTab()).toMatchObject({ id: tab, kind: 'terminal' });
      expect((await launch(h, tab, CUSTOM)).configDir).toBe(folderOf(kunde));
    });

    it('nach einem Neustart mit einer Session eines Kontos, das es nicht mehr gibt (von Hand bearbeitet), ebenso', async () => {
      const state = {
        version: 2,
        settings: { defaultShellId: 'pwsh' },
        tabs: [
          {
            id: 'tab-a',
            name: 'custom',
            shellId: 'pwsh',
            startCwd: CUSTOM,
            claude: { sessionId: 'alt', cwd: CUSTOM, confirmed: true, hadPrompt: true, accountId: 'k7' },
          },
        ],
        activeTabId: 'tab-a',
      };
      const h = await setup({ state });
      expect(h.terminal.startsFor('tab-a')[0].order).toMatchObject({ cwd: CUSTOM, startCommand: psNew });
      expect(h.storedTab('tab-a')).not.toHaveProperty('claude');
      expect(await launch(h, 'tab-a', CUSTOM)).not.toHaveProperty('configDir');
    });
  });

  describe('Aufgaben-Tab', () => {
    it('startet mit dem Standard-Konto, auch wenn sein Ordner unter eine Regel fällt', async () => {
      const h = await setup();
      const privat = create(h, 'Privat');
      h.workspace.accountRuleAdd(HOME, privat);
      const tasks = h.workspace.openTasks();
      h.workspace.viewReady(tasks, 80, 24);

      expect(await launch(h, tasks, h.tasksFolder)).not.toHaveProperty('configDir');
      const kunde = create(h, 'Kunde');
      h.workspace.accountSetDefault(kunde);
      expect((await launch(h, tasks, h.tasksFolder)).configDir).toBe(folderOf(kunde));
    });

    it('setzt seine Session nach einem Neustart mit ihrem Konto fort, auch nach einem anderen Standard-Konto', async () => {
      const h = await setup();
      const privat = create(h, 'Privat');
      h.workspace.accountSetDefault(privat);
      const tasks = h.workspace.openTasks();
      h.workspace.viewReady(tasks, 80, 24);
      const { id } = await claudeWithPrompt(h, tasks, h.tasksFolder);
      expect(h.storedState().tasksView.claude).toMatchObject({ sessionId: id, accountId: privat });
      h.workspace.accountSetDefault(STANDARD_ACCOUNT_ID);

      await h.restart();
      h.showAllViews();

      expect(startCommands(h, tasks)).toEqual([psResume(id)]);
      expect((await launch(h, tasks, h.tasksFolder, { case: 'withId', sessionId: id })).configDir).toBe(folderOf(privat));
    });

    it('gehörte seine gemerkte Session zu einem entfernten Konto, beginnt beim Öffnen eine neue', async () => {
      const h = await setup();
      const privat = create(h, 'Privat');
      h.workspace.accountSetDefault(privat);
      const tasks = h.workspace.openTasks();
      h.workspace.viewReady(tasks, 80, 24);
      await claudeWithPrompt(h, tasks, h.tasksFolder);
      h.workspace.closeTab(tasks);
      h.workspace.accountRemove(privat);

      const again = h.workspace.openTasks();
      h.workspace.viewReady(again, 80, 24);

      expect(startCommands(h, again)).toEqual([psNew]);
    });
  });

  describe('Verwalten', () => {
    it('Anlegen ohne Übernehmen: Ordner über den Port, Konto in den Einstellungen, Anmeldestand geholt', async () => {
      const h = await setup();
      h.accounts.statuses.set('k1', { loggedIn: false });

      const id = create(h, '  Privat ');
      await settle();

      expect(id).toBe('k1');
      expect(h.accounts.callsOf('create')).toEqual([{ call: 'create', accountId: 'k1' }]);
      expect(h.accounts.callsOf('status')).toEqual([{ call: 'status', accountId: 'k1' }]);
      expect(accounts(h).extra).toEqual([{ id: 'k1', name: 'Privat', createdAt: h.clock.now() }]);
      expect(accounts(h).lastNumber).toBe(1);
      expect(h.eventsOfType('settings').at(-1)?.settings.claudeAccounts.extra).toHaveLength(1);
      expect(h.storedState().settings.claudeAccounts.extra).toEqual(accounts(h).extra);
      expect(h.snapshot().accountLogins).toEqual({
        standard: { state: 'unknown', checking: false },
        k1: { state: 'loggedOut', checking: false },
      });
    });

    it('Anlegen mit Übernehmen: vom Standard-Konto, also dem heutigen oder einem weiteren', async () => {
      const h = await setup();
      const privat = create(h, 'Privat', true);
      h.workspace.accountSetDefault(privat);
      create(h, 'Kunde', true);

      expect(h.accounts.callsOf('create')).toEqual([
        { call: 'create', accountId: 'k1', copyFrom: STANDARD_ACCOUNT_ID },
        { call: 'create', accountId: 'k2', copyFrom: 'k1' },
      ]);
    });

    it('ein doppelter (auch gegenüber dem heutigen Konto, ohne Gross/Klein) oder leerer Name wird abgelehnt', async () => {
      const h = await setup();
      create(h, 'Privat');

      expect(create(h, 'PRIVAT')).toBe('');
      expect(notices(h)).toEqual([{ kind: 'nameTaken', action: 'create', name: 'Privat' }]);
      expect(create(h, ' standard ')).toBe('');
      expect(notices(h)).toEqual([{ kind: 'nameTaken', action: 'create', name: 'Standard' }]);
      expect(create(h, '   ')).toBe('');
      expect(notices(h)).toEqual([{ kind: 'nameEmpty', action: 'create' }]);

      expect(h.accounts.callsOf('create')).toHaveLength(1);
      expect(accounts(h).extra.map((a) => a.name)).toEqual(['Privat']);
      expect(accounts(h).lastNumber).toBe(1);
    });

    it('Umbenennen, auch des heutigen Kontos; ein vergebener oder leerer Name ändert nichts', async () => {
      const h = await setup();
      const privat = create(h, 'Privat');

      h.workspace.accountRename(STANDARD_ACCOUNT_ID, '  Firma ');
      h.workspace.accountRename(privat, 'Hobby');
      expect(accounts(h)).toMatchObject({ standardName: 'Firma', extra: [{ id: privat, name: 'Hobby' }] });

      h.workspace.accountRename(privat, 'firma');
      expect(notices(h)).toEqual([{ kind: 'nameTaken', action: 'rename', name: 'Firma' }]);
      h.workspace.accountRename(STANDARD_ACCOUNT_ID, '');
      expect(notices(h)).toEqual([{ kind: 'nameEmpty', action: 'rename' }]);
      // Nur Gross- und Kleinschreibung des eigenen Namens ändern geht.
      h.workspace.accountRename(privat, 'HOBBY');
      expect(accounts(h)).toMatchObject({ standardName: 'Firma', extra: [{ name: 'HOBBY' }] });
    });

    it('Standard wechseln; ein unbekanntes Konto ändert nichts', async () => {
      const h = await setup();
      const privat = create(h, 'Privat');

      h.workspace.accountSetDefault(privat);
      expect(accounts(h).defaultId).toBe(privat);
      h.workspace.accountSetDefault('k9');
      expect(accounts(h).defaultId).toBe(privat);
      h.workspace.accountSetDefault(STANDARD_ACCOUNT_ID);
      expect(accounts(h).defaultId).toBe(STANDARD_ACCOUNT_ID);
    });

    it('Entfernen mit offenem Tab wird abgelehnt und nennt die Tabs, auch einen pausierten nach einem Neustart', async () => {
      const h = await setup();
      const privat = privatWithRule(h);
      const a = h.workspace.createTab({ cwd: CUSTOM });
      const b = h.workspace.createTab({ cwd: THUB });
      h.showAllViews();
      await claudeWithPrompt(h, a, CUSTOM);
      await claudeWithPrompt(h, b, THUB);

      h.workspace.accountRemove(privat);
      expect(notices(h)).toEqual([{ kind: 'inUse', account: 'Privat', tabs: ['custom', 'thub'] }]);
      expect(accounts(h).extra).toHaveLength(1);

      // Angezeigt ist das erste Terminal; die Claude-Tabs sind nach dem Neustart pausiert.
      h.workspace.activateTab(h.tabs()[0].id);
      await h.restart();
      expect(h.tabNamed('thub')).toMatchObject({ paused: true, accountId: privat });
      h.workspace.closeTab(a);
      h.workspace.accountRemove(privat);
      expect(notices(h)).toEqual([{ kind: 'inUse', account: 'Privat', tabs: ['thub'] }]);
    });

    it('Entfernen ohne Tab: Konto und seine Regeln weg, das heutige wieder Standard, der Ordner bleibt', async () => {
      const h = await setup();
      const privat = privatWithRule(h);
      const kunde = create(h, 'Kunde');
      h.workspace.accountRuleAdd(KUNDE, kunde);
      h.workspace.accountRuleAdd(PROJ, privat);
      h.workspace.accountSetDefault(privat);
      const tab = h.activeTab()!.id;
      await claudeWithPrompt(h, tab, CUSTOM);
      await h.api.exit(tab, undefined, 0);

      h.workspace.accountRemove(privat);

      expect(notices(h)).toEqual([]);
      expect(accounts(h)).toMatchObject({
        extra: [{ id: kunde, name: 'Kunde' }],
        defaultId: STANDARD_ACCOUNT_ID,
        rules: [{ folder: KUNDE, accountId: kunde }],
      });
      expect(h.accounts.folders.has(folderOf(privat))).toBe(true);
      expect(Object.keys(h.snapshot().accountLogins)).toEqual([STANDARD_ACCOUNT_ID, kunde]);
      // Das heutige Konto lässt sich nicht entfernen.
      h.workspace.accountRemove(STANDARD_ACCOUNT_ID);
      expect(accounts(h).standardName).toBe('Standard');
    });

    it('ein Ordner, den es schon gibt (etwa nach einer beiseitegelegten state.json), wird übersprungen, nie übernommen', async () => {
      const h = await setup();
      h.accounts.folders.add(folderOf('k1'));
      h.accounts.folders.add(folderOf('k2'));
      h.accounts.folders.add(folderOf('k4'));

      expect(create(h, 'Privat')).toBe('k3');
      expect(create(h, 'Kunde')).toBe('k5');
      expect(h.accounts.callsOf('create').map((c) => c.accountId)).toEqual(['k3', 'k5']);
      expect(accounts(h).lastNumber).toBe(5);
    });

    it('Kennungen kommen nie wieder, auch nicht nach einem Neustart oder einem gescheiterten Anlegen', async () => {
      const h = await setup();
      expect(create(h, 'A')).toBe('k1');
      expect(create(h, 'B')).toBe('k2');
      h.workspace.accountRemove('k2');
      expect(create(h, 'B')).toBe('k3');

      h.accounts.createError = new Error('Zugriff verweigert');
      expect(create(h, 'C')).toBe('');
      expect(notices(h)).toEqual([{ kind: 'folderFailed', account: 'C', message: 'Zugriff verweigert' }]);
      h.accounts.createError = null;

      await h.restart();
      expect(create(h, 'C')).toBe('k5');
      expect(accounts(h).extra.map((a) => a.id)).toEqual(['k1', 'k3', 'k5']);
    });

    it('Einstellungen aus der Oberfläche ändern die Konten nie', async () => {
      const h = await setup();
      const privat = create(h, 'Privat');

      h.workspace.updateSettings({ claudeAccounts: { standardName: 'X', extra: [], defaultId: 'standard', rules: [], lastNumber: 0 } });

      expect(accounts(h).extra.map((a) => a.id)).toEqual([privat]);
      expect(accounts(h).standardName).toBe('Standard');
    });
  });

  describe('Regeln', () => {
    it('anlegen, ändern und entfernen; jeden Ordner gibt es nur einmal', async () => {
      const h = await setup();
      const privat = create(h, 'Privat');

      h.workspace.accountRuleAdd(`${CUSTOM}\\`, privat);
      expect(accounts(h).rules).toEqual([{ folder: CUSTOM, accountId: privat }]);

      h.workspace.accountRuleAdd('c:/workspace/CUSTOM', STANDARD_ACCOUNT_ID);
      expect(notices(h)).toEqual([{ kind: 'ruleExists', folder: CUSTOM }]);
      expect(accounts(h).rules).toEqual([{ folder: CUSTOM, accountId: privat }]);

      h.workspace.accountRuleChange('c:\\workspace\\custom', STANDARD_ACCOUNT_ID);
      expect(accounts(h).rules).toEqual([{ folder: CUSTOM, accountId: STANDARD_ACCOUNT_ID }]);

      h.workspace.accountRuleAdd(PROJ, 'k9');
      h.workspace.accountRuleChange(CUSTOM, 'k9');
      expect(accounts(h).rules).toEqual([{ folder: CUSTOM, accountId: STANDARD_ACCOUNT_ID }]);

      h.workspace.accountRuleRemove(`${CUSTOM}\\`);
      expect(accounts(h).rules).toEqual([]);
    });
  });

  describe('über einen Neustart', () => {
    it('Konten, Namen, Standard-Konto, Regeln und das Konto jeder Session bleiben', async () => {
      const h = await setup();
      const privat = privatWithRule(h);
      h.workspace.accountRename(STANDARD_ACCOUNT_ID, 'Firma');
      h.workspace.accountSetDefault(privat);
      const tab = h.activeTab()!.id;
      await claudeWithPrompt(h, tab, CUSTOM);
      const before = accounts(h);

      await h.restart();

      expect(accounts(h)).toEqual(before);
      expect(h.storedTab(tab)?.claude?.accountId).toBe(privat);
    });

    it('eine beschädigte Angabe in state.json fällt tolerant zurück', async () => {
      const raw = {
        version: 2,
        settings: {
          claudeAccounts: {
            standardName: '   ',
            extra: [
              { id: 'k2', name: 'Privat', createdAt: 5 },
              { id: 'k2', name: 'Doppelt' },
              { id: 'privat', name: 'Ohne Nummer' },
              { id: 'k4', name: ' privat ' },
              { id: 'k6' },
              'kaputt',
            ],
            defaultId: 'k9',
            rules: [
              { folder: CUSTOM, accountId: 'k2' },
              { folder: 'c:\\WORKSPACE\\custom\\', accountId: 'standard' },
              { folder: PROJ, accountId: 'k9' },
              { folder: '', accountId: 'k2' },
            ],
            lastNumber: 1,
          },
        },
      };
      const h = await setup({ state: raw });

      expect(accounts(h)).toEqual({
        standardName: 'Standard',
        extra: [
          { id: 'k2', name: 'Privat', createdAt: 5 },
          { id: 'k4', name: 'privat (k4)', createdAt: 0 },
        ],
        defaultId: STANDARD_ACCOUNT_ID,
        rules: [{ folder: CUSTOM, accountId: 'k2' }],
        lastNumber: 4,
      });
      expect(create(h, 'Neu')).toBe('k5');
    });

    it('eine ältere THub (Leser von 0.3.1) übergeht Konten und das Konto der Session', async () => {
      const h = await setup();
      privatWithRule(h);
      const tab = h.activeTab()!.id;
      const { id } = await claudeWithPrompt(h, tab, CUSTOM);

      const old = readStateLikeThub031(JSON.parse(JSON.stringify(h.storedState())), { homeDir: HOME, defaultShellId: 'pwsh' });

      expect(old.state.settings).not.toHaveProperty('claudeAccounts');
      expect(old.state.tabs[0].claude).toEqual({ sessionId: id, cwd: CUSTOM, confirmed: true, hadPrompt: true });
    });

    it.each([['kaputt'], [null], [[]], [{ extra: 'x', rules: 7 }]])('ganz unbrauchbar (%j): nur das heutige Konto', async (value) => {
      const h = await setup({ state: { version: 2, settings: { claudeAccounts: value } } });
      expect(accounts(h)).toEqual({ standardName: 'Standard', extra: [], defaultId: 'standard', rules: [], lastNumber: 0 });
    });
  });

  describe('Anmeldestand', () => {
    it('wird beim Neuholen für alle Konten abgefragt: angemeldet mit E-Mail-Adresse und Organisation, nicht angemeldet, unbekannt', async () => {
      const h = await setup();
      create(h, 'Privat');
      create(h, 'Kunde');
      await settle();
      h.accounts.calls.length = 0;
      h.accounts.statuses.set(STANDARD_ACCOUNT_ID, { loggedIn: true, email: 'firma@example.com', orgName: 'Beispiel AG' });
      h.accounts.statuses.set('k1', { loggedIn: true, email: 'privat@example.com' });
      h.accounts.statuses.set('k2', null);

      h.workspace.accountsRefresh();
      await settle();

      expect(h.accounts.callsOf('status').map((c) => c.accountId)).toEqual([STANDARD_ACCOUNT_ID, 'k1', 'k2']);
      expect(h.snapshot().accountLogins).toEqual({
        standard: { state: 'loggedIn', email: 'firma@example.com', orgName: 'Beispiel AG', checking: false },
        k1: { state: 'loggedIn', email: 'privat@example.com', checking: false },
        k2: { state: 'unknown', checking: false },
      });
      expect(h.eventsOfType('accountLogins').at(-1)?.logins).toEqual(h.snapshot().accountLogins);
    });

    it('meldet „wird geprüft“, solange die Abfrage läuft; eine neuere Abfrage gewinnt', async () => {
      const h = await setup();
      h.accounts.holdStatus();
      h.workspace.accountsRefresh();
      expect(h.snapshot().accountLogins.standard).toEqual({ state: 'unknown', checking: true });

      h.accounts.statuses.set(STANDARD_ACCOUNT_ID, { loggedIn: true, email: 'a@example.com' });
      h.accounts.releaseStatus();
      await settle();
      expect(h.snapshot().accountLogins.standard).toEqual({ state: 'loggedIn', email: 'a@example.com', checking: false });
    });

    it('nach dem Ende einer Claude-Session in einem Konto, sobald es mehrere Konten gibt', async () => {
      const h = await setup();
      const tab = h.activeTab()!.id;
      await claudeWithPrompt(h, tab, CUSTOM);
      await h.api.exit(tab, undefined, 0);
      await settle();
      // Mit nur einem Konto zeigt nichts den Stand; die Einstellungen holen ihn beim Öffnen.
      expect(h.accounts.callsOf('status')).toEqual([]);

      const privat = privatWithRule(h);
      await settle();
      h.accounts.calls.length = 0;
      await claudeWithPrompt(h, tab, CUSTOM);
      await h.api.exit(tab, undefined, 0);
      await settle();
      expect(h.accounts.callsOf('status')).toEqual([{ call: 'status', accountId: privat }]);
    });

    it.each([
      ['/exit', 'SessionEnd-prompt_input_exit'],
      ['zweimal Ctrl+C', 'SessionEnd-other'],
    ] as const)('auch wenn SessionEnd vor der Ende-Meldung kommt (%s): einmal, für das Konto der Session', async (_name, sample) => {
      const h = await setup();
      const privat = privatWithRule(h);
      const tab = h.activeTab()!.id;
      const { id } = await claudeWithPrompt(h, tab, CUSTOM);
      await settle();
      h.accounts.calls.length = 0;

      await hook(h, tab, sample, { session_id: id, cwd: CUSTOM });
      await settle();
      expect(h.activeTab()?.kind).toBe('terminal');
      expect(h.accounts.callsOf('status')).toEqual([{ call: 'status', accountId: privat }]);

      await h.api.exit(tab, id, 0);
      await settle();
      expect(h.accounts.callsOf('status')).toEqual([{ call: 'status', accountId: privat }]);
    });

    it('ein /clear (SessionEnd clear) beendet die Session nicht und holt nichts', async () => {
      const h = await setup();
      privatWithRule(h);
      const tab = h.activeTab()!.id;
      const { id } = await claudeWithPrompt(h, tab, CUSTOM);
      await settle();
      h.accounts.calls.length = 0;

      await hook(h, tab, 'SessionEnd-clear', { session_id: id, cwd: CUSTOM });
      await settle();

      expect(h.accounts.callsOf('status')).toEqual([]);
    });
  });

  describe('Durchgereichte Aufrufe mit Session (/claude/account)', () => {
    async function account(h: TestWorkspace, body: Record<string, unknown>): Promise<{ status: number; json?: unknown }> {
      const res = await h.api.post('/claude/account', body);
      return res.status === 200 ? { status: 200, json: JSON.parse(res.body) } : { status: res.status };
    }

    it('nennt den Ordner des Kontos nach der Regel für den Ordner, ohne eine Claude-Zuordnung anzulegen', async () => {
      const h = await setup();
      const privat = privatWithRule(h);
      const tab = h.activeTab()!.id;

      expect(await account(h, { tabId: tab, cwd: THUB })).toEqual({ status: 200, json: { configDir: folderOf(privat) } });
      expect(await account(h, { tabId: tab, cwd: PROJ })).toEqual({ status: 200, json: {} });
      expect(h.activeTab()).toMatchObject({ kind: 'terminal' });
      expect(h.storedTab(tab)).not.toHaveProperty('claude');
      expect(h.terminal.writes).toEqual([]);
    });

    it('eine bekannte Session aus --resume behält ihr Konto, auch gegen die Regel; ein Standard-Konto gilt ohne Regel', async () => {
      const h = await setup();
      const privat = privatWithRule(h);
      const tab = h.activeTab()!.id;
      const { id } = await claudeWithPrompt(h, tab, CUSTOM);
      h.workspace.accountRuleRemove(CUSTOM);
      const other = h.workspace.createTab({ cwd: PROJ });
      h.workspace.viewReady(other, 80, 24);

      expect(await account(h, { tabId: other, sessionId: id, cwd: PROJ })).toEqual({ status: 200, json: { configDir: folderOf(privat) } });
      h.workspace.accountSetDefault(privat);
      expect(await account(h, { tabId: other, cwd: PROJ })).toEqual({ status: 200, json: { configDir: folderOf(privat) } });
      // Die Claude-Zuordnung des anderen Tabs bleibt, wie sie war.
      expect(h.storedTab(tab)?.claude).toMatchObject({ sessionId: id, accountId: privat });
    });

    it('ein unbekannter Tab bekommt 404, eine Anfrage ohne Tab 400', async () => {
      const h = await setup();
      expect((await h.api.post('/claude/account', { tabId: 'gibt-es-nicht', cwd: PROJ })).status).toBe(404);
      expect((await h.api.post('/claude/account', { cwd: PROJ })).status).toBe(400);
    });
  });

  describe('Abmelden', () => {
    it('meldet über den Port ab und holt den Stand neu', async () => {
      const h = await setup();
      const privat = create(h, 'Privat');
      h.accounts.statuses.set(privat, { loggedIn: true, email: 'privat@example.com' });
      h.workspace.accountsRefresh();
      await settle();
      h.accounts.calls.length = 0;

      h.workspace.accountLogout(privat);
      expect(h.snapshot().accountLogins[privat]).toMatchObject({ state: 'loggedIn', checking: true });
      await settle();

      expect(h.accounts.calls).toEqual([
        { call: 'logout', accountId: privat },
        { call: 'status', accountId: privat },
      ]);
      expect(h.snapshot().accountLogins[privat]).toEqual({ state: 'loggedOut', checking: false });
      expect(notices(h)).toEqual([]);
    });

    it('die Warnung, dass Anthropic den Widerruf nicht bestätigt hat, kommt als Hinweis ohne Fehler', async () => {
      const h = await setup();
      const privat = create(h, 'Privat');
      const warning =
        "Logged out on this computer, but Anthropic didn't confirm the login was revoked. It may still work until you revoke it at https://claude.ai/settings/claude-code";
      h.accounts.logoutResult = { ok: true, warning };

      h.workspace.accountLogout(privat);
      await settle();

      expect(notices(h)).toEqual([{ kind: 'logoutUnconfirmed', account: 'Privat', message: warning }]);
    });

    it('ein Fehler kommt als Fehler-Hinweis mit Claudes Text; der Stand wird trotzdem neu geholt', async () => {
      const h = await setup();
      h.accounts.logoutResult = { ok: false, message: "Couldn't log out: EPERM" };

      h.workspace.accountLogout(STANDARD_ACCOUNT_ID);
      await settle();

      expect(notices(h)).toEqual([{ kind: 'logoutFailed', account: 'Standard', message: "Couldn't log out: EPERM" }]);
      expect(h.accounts.callsOf('status')).toEqual([{ call: 'status', accountId: STANDARD_ACCOUNT_ID }]);
    });
  });

  describe('Anmelden', () => {
    it('öffnet einen Tab „Anmeldung · <Name>“ im Standardordner, der claude auth login mit dem Ordner des Kontos ausführt', async () => {
      const h = await setup();
      const privat = create(h, 'Privat');
      h.workspace.updateSettings({ defaultCwd: PROJ });

      const tab = h.workspace.accountLogin(privat);
      h.workspace.viewReady(tab, 80, 24);

      expect(h.activeTab()).toMatchObject({ id: tab, name: 'Anmeldung · Privat', cwd: PROJ, kind: 'terminal' });
      const order = h.terminal.startsFor(tab)[0].order;
      expect(order.cwd).toBe(PROJ);
      // Die Shell des Tabs bekommt die Variable nie, nur das Kind, das claude startet.
      expect(Object.keys(order.env)).not.toContain('CLAUDE_CONFIG_DIR');
      expect(order.startCommand).toMatch(/^& "\$env:SystemRoot\\System32\\WindowsPowerShell\\v1\.0\\powershell\.exe" -NoProfile -NoLogo -ExecutionPolicy Bypass -EncodedCommand \S+$/);
      const script = loginScript(order.startCommand);
      expect(script).toContain(`$env:CLAUDE_CONFIG_DIR = '${folderOf(privat)}'`);
      expect(script).toContain('& $claude auth login');
      expect(script).toContain("'/claude/login-exit'");
    });

    it('für das heutige Konto mit dem Ordner, den der Port für claude auth nennt (im Testmodus unter dem Test-Datenordner)', async () => {
      const h = await setup();
      h.accounts.standardAuthDir = `${DATA}\\claude-konten\\standard-testmodus`;

      const tab = h.workspace.accountLogin(STANDARD_ACCOUNT_ID);
      h.workspace.viewReady(tab, 80, 24);

      expect(loginScript(h.terminal.startsFor(tab)[0].order.startCommand)).toContain(
        `$env:CLAUDE_CONFIG_DIR = '${DATA}\\claude-konten\\standard-testmodus'`,
      );
    });

    it('für das heutige Konto ohne CLAUDE_CONFIG_DIR, in cmd als Aufruf von Windows PowerShell', async () => {
      const h = await setup();
      h.workspace.updateSettings({ defaultShellId: 'cmd' });

      const tab = h.workspace.accountLogin(STANDARD_ACCOUNT_ID);
      h.workspace.viewReady(tab, 80, 24);

      const order = h.terminal.startsFor(tab)[0].order;
      expect(order.integration).toBe('cmd');
      expect(order.startCommand).toMatch(/^"%SystemRoot%\\System32\\WindowsPowerShell\\v1\.0\\powershell\.exe" -NoProfile -NoLogo -ExecutionPolicy Bypass -EncodedCommand \S+$/);
      expect(loginScript(order.startCommand)).not.toContain('CLAUDE_CONFIG_DIR');
      expect(h.activeTab()?.name).toBe('Anmeldung · Standard');
    });

    it('das Ende der Anmeldung (/claude/login-exit) holt den Anmeldestand des Kontos neu; der Tab bleibt ein Terminal', async () => {
      const h = await setup();
      const privat = create(h, 'Privat');
      const tab = h.workspace.accountLogin(privat);
      h.workspace.viewReady(tab, 80, 24);
      await settle();
      h.accounts.calls.length = 0;
      h.accounts.statuses.set(privat, { loggedIn: true, email: 'privat@example.com' });

      const res = await h.api.post('/claude/login-exit', { tabId: tab, exitCode: 0 });
      await settle();

      expect(res.status).toBe(200);
      expect(h.accounts.calls).toEqual([{ call: 'status', accountId: privat }]);
      expect(h.snapshot().accountLogins[privat]).toEqual({ state: 'loggedIn', email: 'privat@example.com', checking: false });
      expect(h.activeTab()).toMatchObject({ id: tab, kind: 'terminal', process: 'running' });
      // Nur einmal; ein Neustart der Shell meldet nicht noch einmal an.
      await h.api.post('/claude/login-exit', { tabId: tab, exitCode: 0 });
      h.terminal.exit(tab, 0);
      h.workspace.restartTab(tab);
      await settle();
      expect(h.accounts.calls).toHaveLength(1);
      expect(startCommands(h, tab)[1]).toBeUndefined();
    });

    it('eine unbrauchbare Meldung (ohne Exit-Code) ändert nichts', async () => {
      const h = await setup();
      const tab = h.workspace.accountLogin(STANDARD_ACCOUNT_ID);
      h.workspace.viewReady(tab, 80, 24);
      expect((await h.api.post('/claude/login-exit', { tabId: tab })).status).toBe(400);
      expect(h.accounts.callsOf('status')).toEqual([]);
    });

    it('läuft die Anmeldung schon, zeigt „Anmelden“ ihren Tab; Schliessen des Tabs holt den Stand neu', async () => {
      const h = await setup();
      const privat = create(h, 'Privat');
      const tab = h.workspace.accountLogin(privat);
      h.workspace.viewReady(tab, 80, 24);
      const other = h.workspace.createTab();
      await settle();
      h.accounts.calls.length = 0;

      expect(h.workspace.accountLogin(privat)).toBe(tab);
      expect(h.snapshot().activeTabId).toBe(tab);
      expect(h.tabs().filter((t) => t.name === 'Anmeldung · Privat')).toHaveLength(1);

      h.workspace.closeTab(tab);
      await settle();
      expect(h.accounts.calls).toEqual([{ call: 'status', accountId: privat }]);
      expect(h.tabs().map((t) => t.id)).toContain(other);
    });

    it('ein unbekanntes Konto öffnet keinen Tab', async () => {
      const h = await setup();
      const before = h.tabs().length;
      expect(h.workspace.accountLogin('k9')).toBe('');
      expect(h.tabs()).toHaveLength(before);
    });
  });

  it('jede Änderung der Konten meldet die Einstellungen', async () => {
    const h = await setup();
    const kinds = (events: WorkspaceEvent[]) => events.filter((e) => e.type === 'settings').length;
    const before = kinds(h.events);
    const privat = create(h, 'Privat');
    h.workspace.accountRename(privat, 'Hobby');
    h.workspace.accountSetDefault(privat);
    h.workspace.accountRuleAdd(CUSTOM, privat);
    h.workspace.accountRuleChange(CUSTOM, STANDARD_ACCOUNT_ID);
    h.workspace.accountRuleRemove(CUSTOM);
    h.workspace.accountRemove(privat);
    expect(kinds(h.events) - before).toBe(7);
  });
});
