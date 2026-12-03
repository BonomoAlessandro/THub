# 53 – Claude-Konten verwalten und Claude mit dem richtigen Konto starten

Status: `erledigt` (2026-12-03, Abnahme von Hand siehe `docs/abnahme.md`) · Typ: AFK
Blockiert durch: 52
Herkunft: Spezifikation „Mehrere Claude-Konten“ vom 2026-12-03, zweiter Schritt der Umsetzung.
Spezifikation: [claude-konten.md](../specs/claude-konten.md), User Stories 1 bis 39, 54, 59 und 60 (ohne 35); Abschnitte „Überblick“, „Datenmodell“, „Konto für einen Start“, „Anmeldestand, Anmelden und Abmelden“, „Einstellungen“, „IPC“

## Ziel

THub führt mehrere Claude-Konten. Jedes weitere Konto hat einen eigenen Konfigurationsordner im Datenordner von THub; das heutige Konto erscheint als erstes Konto „Standard“. In den Einstellungen lege ich Konten an, melde sie an, benenne sie um, wähle das Standard-Konto und pflege Regeln nach Ordner. Jede neue Claude-Session startet mit dem Konto aus den Regeln, und THub setzt sie später mit genau diesem Konto fort.

Anzeige und Wechsel in der Leiste unten und die Limits pro Konto kommen mit Ticket 54.

```
┌ Einstellungen ───────────────────────────────────────────────────────────┐
│ …                                                                        │
│ CLAUDE-KONTEN                                                            │
│  ◉ Firma      firma@example.com · Beispiel AG      angemeldet   Abmelden │
│  ○ Privat     privat@example.com                   angemeldet   Abmelden │
│                                                         Entfernen        │
│  [+ Konto hinzufügen]                                                    │
│                                                                          │
│  Regeln (Ordner → Konto)                                                 │
│   C:\workspace\custom          → Privat ▾                      Entfernen │
│  [+ Regel hinzufügen]                                                    │
└──────────────────────────────────────────────────────────────────────────┘
   ◉ = Standard-Konto
```

## Was gebaut wird

1. **Datenmodell** (in `state.json`, ohne neue Schema-Version, tolerant gelesen wie die Gruppen):
   - in den Einstellungen: weitere Konten (Kennung `k1`, `k2` …, Name, Erstellung), der Name des heutigen Kontos (anfangs „Standard“), die Kennung des Standard-Kontos (anfangs `standard`), die Regeln (Ordner, Konto) und ein Zähler der höchsten je vergebenen Nummer, damit Kennungen nie wiederkommen;
   - in der Claude-Zuordnung eines Tabs das Konto der Session.
   - Unbekanntes Konto → Standard-Konto; Regel mit unbekanntem Konto fällt weg; fehlendes Standard-Konto → `standard`.
2. **Konten-Regeln** (rein, eigenes Modul ohne Electron):
   - Treffer einer Regel: Ordner gleich oder darunter, ohne Unterschied von Gross- und Kleinschreibung, mit Windows-Trennern, ohne abschliessenden Trenner; die genaueste (längster Pfad) gewinnt.
   - Auflösen für einen Start: bekannte Session → ihr Konto; sonst Regel für den Ordner beim Start; sonst Standard-Konto. (Das von Hand gewählte Konto eines Tabs kommt mit Ticket 54 als zweiter Schritt dazu.)
   - Namen: nicht leer, getrimmt, eindeutig ohne Unterschied von Gross- und Kleinschreibung, auch gegenüber dem heutigen Konto.
3. **Start über `/claude/launch`:**
   - Die Antwort enthält zusätzlich den Konfigurationsordner, wenn das aufgelöste Konto nicht `standard` ist.
   - „Bekannte Session“ heisst: Kennung aus `--resume <Kennung>` oder `--session-id`, die in der Claude-Zuordnung eines offenen oder geschlossenen Tabs steht.
   - Der Kern hält das Konto in der Claude-Zuordnung fest, sobald die Session bestätigt ist, und speichert es.
   - Fortsetzen nach einem Neustart und Wiederöffnen eines geschlossenen Tabs gehen wie heute über den Starter; das Konto kommt aus der Zuordnung. Gehörte die Session zu einem entfernten Konto, startet eine neue Session nach Regeln statt Fortsetzen.
   - Der Aufgaben-Tab startet mit dem Standard-Konto (keine Regel, auch wenn sein Ordner unter eine fällt).
4. **Starter** (alle drei Varianten: PowerShell-Starter für PowerShell und cmd, Funktion für Git Bash):
   - Enthält die Antwort einen Ordner, setzt er `CLAUDE_CONFIG_DIR` nur für den Claude-Prozess; sonst bleibt die geerbte Umgebung unverändert (auch eine vom Nutzer gesetzte Variable).
   - Die Shell des Tabs bekommt die Variable nie.
   - Ohne Antwort von THub startet er Claude unverändert wie heute.
5. **Port „Claude-Konten“** (neu, im Betrieb im Hauptprozess, Electron und Prozessaufruf hineingereicht):
   - Ordner eines Kontos anlegen (im Datenordner, Unterordner für Claude-Konten, benannt nach der Kennung); auf Wunsch settings.json und die persönliche CLAUDE.md aus dem heutigen Ordner bzw. dem Ordner des Standard-Kontos kopieren, sonst nichts.
   - Anmeldestand lesen (angemeldet ja/nein, E-Mail-Adresse, Organisation) mit `claude auth status --json` (Weg aus Ticket 52), mit dem Ergebnis zwischengespeichert:
     - für ein weiteres Konto mit `CLAUDE_CONFIG_DIR` auf seinen Ordner, für das heutige Konto mit unveränderter Umgebung;
     - das JSON auch bei Exit-Code 1 lesen (1 heisst nicht angemeldet): `loggedIn`, `email`, `orgName`; `email` und `orgName` können fehlen oder `null` sein;
     - Zeitgrenze von etwa 10 s; läuft sie ab oder ist die Ausgabe kein JSON, gilt der Stand als unbekannt;
     - nicht die Dateien von Claude lesen (`.credentials.json`, `oauthAccount`): Ihr Format ist nicht dokumentiert, und unter Windows kann die Anmeldung in der Anmeldeverwaltung von Windows liegen.
   - Abmelden mit `claude auth logout` und `CLAUDE_CONFIG_DIR` des Kontos. Exit-Code 0 heisst abgemeldet, auch mit der Warnung „Logged out on this computer, but Anthropic didn't confirm the login was revoked …“ auf stdout; die zeigt THub als Hinweis. Ein anderer Exit-Code ist ein Fehler-Hinweis mit Claudes Text. Danach den Anmeldestand neu holen.
   - Nie einen Ordner ausserhalb des Datenordners anlegen, ändern oder löschen; den heutigen Ordner nur lesen (und daraus kopieren). Der erste `claude auth status` legt im Ordner eines neuen Kontos `.claude.json` an; das ist erwartet.
   - **Testmodus:** wie im Betrieb, aber Claude kommt aus dem PATH der Test-App (dort das nachgemachte `claude`). Das nachgemachte `claude` kennt dafür `auth status --json`, `auth logout` und `auth login` mit den Ausgaben aus `spikes/claude-konten/samples/` (`status-leer`, `status-attrappe`, `logout`, `login-leer`).
6. **Anmelden:** „Anmelden“ öffnet einen neuen Tab „Anmeldung · <Name>“ im Standardordner für neue Tabs und führt darin `claude auth login` ohne Option aus (Weg aus Ticket 52):
   - Der Befehl meldet direkt ein Abo (claude.ai) im Browser an, ohne Auswahl im Terminal. Er zeigt die Adresse und „Paste code here if prompted >“ und endet nach der Anmeldung mit „Login successful.“ (Exit-Code 0), bei Abbruch mit 130.
   - `CLAUDE_CONFIG_DIR` des Kontos gilt nur für diesen Aufruf. Der Starter reicht Unterbefehle wie `auth` ohne `/claude/launch` durch; THub setzt die Variable deshalb selbst, ohne dass die Shell des Tabs sie behält (etwa über einen Kindprozess).
   - Endet der Prozess im Tab, holt THub den Anmeldestand neu. Der Tab bleibt danach ein normales Terminal.
7. **Anmeldestand neu holen:** beim Öffnen der Einstellungen, nach dem Ende einer Claude-Session in diesem Konto und nach dem Ende des Anmelde-Tabs.
8. **Einstellungen, Abschnitt „Claude-Konten“** (Skizze oben):
   - Liste: heutiges Konto zuerst, dann die weiteren in der Reihenfolge der Erstellung. Name direkt umbenennbar (Enter oder Verlassen übernimmt, Escape verwirft, ein ungültiger Name zeigt eine Meldung unter dem Feld wie beim Umbenennen einer Liste). Auswahl des Standard-Kontos. Anmeldestand mit E-Mail-Adresse bzw. Organisation oder „nicht angemeldet“. „Anmelden“ bzw. „Abmelden“ (mit Rückfrage). „Entfernen“ bei allen ausser dem heutigen Konto.
   - „Konto hinzufügen“: Name und das Häkchen „Einstellungen und persönliche CLAUDE.md vom Standard-Konto übernehmen“, anfangs aus.
   - Regeln: Ordner über den Ordner-Dialog von Windows, Konto über eine Auswahl, „Entfernen“; die genaueste gewinnt, gleiche Ordner gibt es nur einmal.
   - **Entfernen:** Nutzt ein offener Tab das Konto (laufende oder fortzusetzende Session), nennt THub die Tabs und entfernt nichts. Sonst eine Rückfrage, die die Regeln nennt, die mitgehen; danach verschwinden Konto und Regeln, der Ordner bleibt liegen, und war es das Standard-Konto, wird das heutige Konto wieder Standard.
9. **Tab:** Der Tooltip eines Claude-Tabs nennt sein Konto, sobald es mehr als ein Konto gibt.
10. **IPC:** Befehle zum Anlegen, Umbenennen, Standard setzen, Entfernen, Anmelden, Abmelden, Anmeldestand neu holen und für Regeln; im Zustand die Konten samt Anmeldestand, die Regeln und je Tab das Konto. Abgelehnte Befehle als Fehler-Hinweis wie andere abgelehnte Änderungen.
11. **Doku:** Handbuch (Abschnitt „Claude-Konten“ mit dem Hinweis auf verwaltete Einstellungen, die eine Anmeldung auf eine Organisation beschränken können, auf die Vertrauensfrage in neuen Konten und darauf, dass Unterbefehle wie `claude mcp add …` im Tab dem Standard-Konto gelten), Spezifikation von THub 2 (Verweis), `docs/entwicklung.md` (Module, Testmodus: Konten in der Test-App), Changelog (ergänzt der Koordinator).

## Akzeptanzkriterien

- [x] Reine Tests der Konten-Regeln: Treffer, Unterordner, genaueste Regel, Gross- und Kleinschreibung, abschliessender Trenner, keine Regel; Auflösen mit bekannter Session; Namen.
- [x] Kern-Tests mit der echten lokalen Schnittstelle (`test/workspace/`) und nachgemachtem Port „Claude-Konten“:
  - ohne weiteres Konto kein Ordner in der Antwort von `/claude/launch` (bisherige Tests unverändert grün);
  - Regel trifft, Unterordner, genaueste gewinnt, ohne Regel Standard-Konto, geändertes Standard-Konto;
  - Fortsetzen einer Session mit ihrem Konto trotz geänderter Regel, auch nach einem Neustart des Kerns und beim Wiederöffnen eines geschlossenen Tabs;
  - Session eines entfernten Kontos → neue Session statt Fortsetzen;
  - Aufgaben-Tab mit Standard-Konto;
  - Verwalten: Anlegen mit und ohne Übernehmen (Port aufgezeichnet), doppelter und leerer Name abgelehnt, Umbenennen auch des heutigen Kontos, Standard wechseln, Entfernen mit offenem Tab abgelehnt (Tabs genannt) und ohne (Regeln weg, Standard zurück, Ordner nicht gelöscht), Kennungen nie wiederverwendet;
  - alles übersteht einen Neustart; eine beschädigte Angabe in `state.json` fällt tolerant zurück.
- [x] Tests des Ports (`test/main/`, Dateisystem und Prozessaufruf hineingereicht): Ordner im richtigen Unterordner, Übernehmen nur von settings.json und CLAUDE.md, Anmeldestand aus der Ausgabe von `claude auth status --json` wie in Ticket 52 (angemeldet mit und ohne E-Mail-Adresse, nicht angemeldet mit Exit-Code 1, unlesbar, Zeitgrenze), `CLAUDE_CONFIG_DIR` nur für weitere Konten, Abmelden (mit und ohne Warnung, Fehler), nie ausserhalb des Datenordners schreiben.
- [x] Shell-Tests (`npm run test:shells`) mit dem nachgemachten `claude`, das seine Umgebung ausgibt: Der Starter setzt `CLAUDE_CONFIG_DIR` mit Ordner in der Antwort und lässt es ohne Ordner unverändert, auch eine geerbte Variable; die Shell bekommt die Variable nicht. In PowerShell, cmd und Git Bash.
- [x] Markup (`renderToStaticMarkup`): Abschnitt „Claude-Konten“ mit einem und mit drei Konten, angemeldet und nicht angemeldet, Formular zum Anlegen mit Häkchen (aus), Regeln, kein „Entfernen“ beim heutigen Konto, Meldung bei ungültigem Namen; Tooltip eines Claude-Tabs mit Konto.
- [x] In der Test-App über CDP auf der eigenen Seite (Ordner von `claude.exe` aus dem PATH genommen, eigenes `claude.cmd` vorne, das `CLAUDE_CONFIG_DIR` ausgibt; Ordner-Dialog über `THUB_TEST_PICK_DIR`):
  - Konto „Privat“ anlegen, Regel für einen Ordner, cmd-Tab dort, `claude` tippen: Die Ausgabe nennt den Ordner des Kontos im Test-Datenordner.
  - Ein Tab ausserhalb der Regel startet ohne die Variable.
  - Neustart der Test-App: Die fortgesetzte Session startet wieder mit dem Ordner des Kontos, auch nach einer geänderten Regel.
  - Entfernen bei offenem Tab abgelehnt; nach Schliessen des Tabs entfernt, Ordner liegt noch da.
  - Bildschirmfotos des Abschnitts hell und dunkel.
- [x] Die bisherigen Tests laufen weiter, auch Fortsetzen, Aufgaben-Tab und Starter.
- [x] Handbuch, Spezifikation von THub 2 und `docs/entwicklung.md` beschreiben das Verhalten.
- [x] Typecheck, `npm test`, `npm run test:shells` und der Build sind grün.

## Abnahme von Hand

- [ ] Ein Konto „Privat“ anlegen und über „Anmelden“ mit dem privaten Abo anmelden; danach stehen „angemeldet“ und die E-Mail-Adresse in der Liste.
- [ ] Das heutige Konto in „Firma“ umbenennen; die E-Mail-Adresse stimmt.
- [ ] Regel für einen privaten Projektordner; ein neuer Claude-Tab dort läuft mit dem privaten Konto (in Claude mit `/status` prüfen).
- [ ] THub neu starten: Die Sessions laufen mit ihren Konten weiter.
- [ ] Das Häkchen „Einstellungen … übernehmen“ bei einem weiteren Test-Konto: settings.json und CLAUDE.md sind im neuen Ordner, sonst nichts.
- [ ] Aussehen hell und dunkel.

## Hinweise

- **Ausserhalb dieses Tickets:** Kontoname, Auswahl und Wechsel in der Leiste, von Hand gewähltes Konto eines Tabs, Limits pro Konto, Verbrauchsbalken immer an (alles Ticket 54); Deinstaller (Ticket 55).
- Die Spielregeln aus [`README.md`](README.md) gelten, besonders: geerbte `THUB_*` entfernen, Testmodus, nie in eine PowerShell mit echtem Profil tippen. Den Ordner `.claude` des Nutzers nie ändern; die Datei mit seiner Anmeldung nie lesen.
- Den Befund aus Ticket 52 zum Anmeldestand und zum Anmelden vor Beginn lesen; weicht er vom Plan hier ab, gilt er. Befunde in `docs/spikes/claude-hooks.md`, Abschnitt „Claude-Konten (Ticket 52)“; die Festlegungen stehen oben in den Punkten 5 und 6. Kurz:
  - Hook-Datei, MCP-Konfiguration und Statuszeile laufen mit einem fremden `CLAUDE_CONFIG_DIR` unverändert; der Starter setzt nur die Variable.
  - `--resume <Kennung>` mit dem falschen Ordner endet mit „No conversation found with session ID“ und Exit-Code 1; das Konto beim Fortsetzen muss also stimmen.
  - `loggedIn: true` heisst nur, dass eine Anmeldung gespeichert ist, nicht, dass sie noch gilt.
- Fundstellen:
  - Start über den Starter: `resources/shell/starter.ps1` (Abfrage `/claude/launch`, Start mit `ProcessStartInfo`), die Bash-Integration in `resources/shell/integration.bash`, die Antwort in `src/main/localApi.ts` und `claudeLaunch` im Workspace-Kern (`src/main/workspace/workspace.ts`);
  - Fortsetzen und Startbefehle: `src/main/workspace/resume.ts`; Claude-Zuordnung: `src/main/workspace/claude.ts`, Schema in `src/main/workspace/schema.ts`;
  - Vorbild für Regeln nach Ordner: Projekt-Listen (`src/main/workspace/taskLists.ts`, `projectFolder.ts`);
  - Vorbild für einen Port mit Electron als Parameter: `src/main/notifications.ts`, `src/main/autostart.ts`;
  - Einstellungen: `src/renderer/settings/SettingsDialog.tsx`, Vorbild für einen Abschnitt `TaskSettings.tsx`; Umbenennen mit Meldung wie bei Listen in `src/renderer/tasks/TasksByList.tsx`;
  - Tests: `test/workspace/claudeLink.test.ts`, `resume.test.ts`, `restore.test.ts`, `tasksTab.test.ts`, `settings.test.ts`; Starter in `test/shells/` mit `test/shells/stub/`.

## Hinweise aus der Umsetzung

- **Abweichungen und Festlegungen:**
  - **Konto schon beim Start in der Zuordnung:** Der Kern hält das Konto mit `/claude/launch` in der (noch unbestätigten) Claude-Zuordnung fest, nicht erst mit der Bestätigung durch einen Hook. So trägt auch eine Session ohne Hooks (Sicherheitsnetz) ihr Konto und wird mit ihm fortgesetzt; eine neue Kennung nach `/clear` behält es (gleicher Claude-Prozess). Das heutige Konto steht nie in der Zuordnung: Fehlt `accountId`, ist es `standard`. So bleibt der Zustand mit nur einem Konto wie bisher, Zuordnungen von vor Ticket 53 gelten als heutiges Konto, und die bisherigen Tests laufen unverändert.
  - **Bekannte Session:** Dazu zählt auch die gemerkte Session des Aufgaben-Tabs (`tasksView.claude`, jetzt mit `accountId`), damit `claude --resume <Kennung>` sie auch in einem anderen Tab mit ihrem Konto fortsetzt.
  - **Session eines entfernten Kontos:** Beim Wiederöffnen und nach einem Neustart beginnt der Tab eine neue Session (Startbefehl „Starter ohne Argumente“ wie beim Aufgaben-Tab) im Ordner der Session; nicht angezeigt ist er bis dahin pausiert wie ein fortzusetzender Tab. Beim Aufgaben-Tab ebenso. Die Angabe des entfernten Kontos bleibt in der Zuordnung stehen, sonst ginge verloren, dass die Session nicht mehr fortsetzbar ist; für Tooltip und Entfernen gilt ein unbekanntes Konto als Standard-Konto. Tippt jemand `claude --resume <Kennung>` einer solchen Session, gelten die Regeln (Claude findet sie dann nicht, wie ohne THub).
  - **Anmelde-Tab:** Der Startbefehl ist in allen Shells ein Windows PowerShell mit dem Skript als `-EncodedCommand`, als Kindprozess der Shell: Es setzt `CLAUDE_CONFIG_DIR` nur für sich und `claude`, sucht `claude` wie der Starter (claude.exe vor claude.cmd), schreibt vorher „THub: Anmeldung für das Claude-Konto „<Name>““ und meldet das Ende an einen neuen Endpunkt `POST /claude/login-exit` (`{ tabId, exitCode }`). Pfade mit Leerzeichen, Umlauten oder `&` brauchen so in keiner Shell Anführungszeichen. Endet die Shell oder schliesst der Tab vorher, holt der Kern den Stand ebenfalls neu. Ein zweites „Anmelden“ für dasselbe Konto zeigt den laufenden Anmelde-Tab statt eines zweiten. Shell ist die Standard-Shell, ohne Integration (WSL) die erste mit Integration. „Anmelden“ schliesst die Einstellungen, damit der Tab sichtbar ist.
  - **Anmeldestand nach dem Ende einer Claude-Session** holt der Kern nur ab zwei Konten: Mit einem Konto zeigt ihn nur der Einstellungsdialog, der ihn beim Öffnen ohnehin holt, und so läuft nicht nach jeder Session ein `claude auth status`. Beim Start von THub holt er ihn nicht; bis zum ersten Öffnen ist er „Stand unbekannt“. Während einer Abfrage oder eines Abmeldens meldet der Zustand `checking`.
  - **Hinweise:** neue Art `accountNotice` (ohne Tab und Countdown, unabhängig von „Hinweise im Fenster“, ein neuer ersetzt den vorigen) für abgelehnte Befehle (leerer oder vergebener Name, Konto in Gebrauch mit den Tabs, Regel für den Ordner gibt es schon), einen Ordner, der sich nicht anlegen liess, und das Abmelden (Fehler mit Claudes Text; die Warnung „Anthropic didn't confirm …“ ohne Fehlermarkierung). Weil der Einstellungsdialog den Stapel unten rechts deckt, steht der jüngste zusätzlich im Abschnitt, mit `×`.
  - **Entfernen:** Die Oberfläche kennt das Konto jedes Claude-Tabs (`TabSnapshot.accountId`) und zeigt bei offenem Tab statt der Rückfrage gleich, welche Tabs es nutzen; der Kern prüft trotzdem und lehnt mit dem Hinweis ab. Ein Anmelde-Tab zählt nicht.
  - **Oberfläche:** Die Liste ist zweizeilig (Standard-Wahl, Name und Knöpfe, darunter E-Mail-Adresse bzw. Organisation und Stand), weil der Dialog 520 px breit ist. Rückfragen sind ein zweiter Dialog über den Einstellungen; dafür ist `Dialog` stapelbar (Escape und Tab gehören nur dem obersten), und ein Feld mit `data-own-escape` behandelt Escape selbst (das Namensfeld verwirft, statt den Dialog zu schliessen). Eine neue Regel bekommt zuerst das erste Konto, das nicht Standard ist, geändert wird in der Auswahl; lange Ordner sind in der Mitte gekürzt (`shortPath`), ganz im Tooltip. Der Ordner-Dialog hat den Zweck `accountRule` („Ordner für die Regel wählen“). Der Tooltip des Gruppen-Tabs nennt das Konto seines gewählten Claude-Tabs ebenso.
  - **Port:** Der heutige Ordner (Quelle für „übernehmen“, wenn das heutige Konto Standard ist) ist `CLAUDE_CONFIG_DIR` aus der Umgebung von THub, sonst `%USERPROFILE%\.claude`. `claude` sucht er im PATH wie der Starter und ruft es mit der Umgebung der Shells (`shellEnv`) auf, eine claude.cmd über cmd.exe; nach der Zeitgrenze beendet er den eigenen Prozessbaum. Im Testmodus schreibt er jeden Aufruf in die Ausgabe und meldet das heutige Konto nie ab (Fehler-Hinweis statt Aufruf), zusätzlich zum nachgemachten `claude` der Test-App. Scheitert das Anlegen des Ordners, ist die Nummer trotzdem verbraucht.
  - `updateSettings` übergeht `claudeAccounts`; die Konten ändern sich nur über ihre eigenen Befehle.
- **Vertrag** (für Ticket 54):
  - **Gemeinsam** (`src/shared/accounts.ts`): `STANDARD_ACCOUNT_ID`, `ClaudeAccount`, `AccountRule`, `ClaudeAccountSettings` (`standardName`, `extra`, `defaultId`, `rules`, `lastNumber`), `defaultAccountSettings`, `accountEntries`, `hasAccount`, `accountName`, `hasSeveralAccounts`, `extraAccountNumber`, `accountNameProblem`, `sameAccountName`, `accountWithName`, `folderKey`, `sameFolder`, `folderInRule`, `matchingRule`, `rulesOf`, `LaunchAccountInput` und `launchAccount(accounts, { sessionAccount?, cwd, ignoreRules? })`. **Von Hand gewähltes Konto (Ticket 54):** als neues Feld in `LaunchAccountInput` zwischen `sessionAccount` und der Regel einfügen (ein entferntes gilt wie dort als nicht gewählt) und in `launchAccountFor` im Kern mitgeben; der Aufgaben-Tab nutzt `ignoreRules`.
  - **`types.ts`:** `Settings.claudeAccounts`, `AccountLogin` (`state`, `email?`, `orgName?`, `checking`), `AccountNotice`, `ToastKind` `accountNotice`, `TabSnapshot.accountId` (nur Claude-Tabs), `WorkspaceSnapshot.accountLogins`, Ereignis `accountLogins`, Befehle `accountCreate`, `accountRename`, `accountSetDefault`, `accountRemove`, `accountLogin`, `accountLogout`, `accountsRefresh`, `accountRuleAdd`, `accountRuleChange`, `accountRuleRemove`, `DirectoryPurpose` `accountRule`.
  - **Kern** (`workspace.ts`): `PersistedClaudeLink.accountId` und `TasksClaudeSession.accountId` (fehlt: `standard`), `normalizeClaudeAccounts` in `schema.ts`, `linkAfterLaunch(previous, sessionId, cwd, accountId)` in `claude.ts`. Private Teile, auf die Ticket 54 aufbaut: `launchAccountFor(tab, resumed, cwd, previous)` und `knownSessionAccount`; `linkAccount(link)` (Konto einer Zuordnung, unbekannt: Standard-Konto) für Tooltip, Entfernen und das Ende einer Session; in `accountRemove` die Liste `users` (dort die Tabs mit von Hand gewähltem Konto ergänzen); `refreshLogin(accountId)` (für „Anmeldestand beim Öffnen der Auswahl“), `loginsSnapshot`, `emitLogins`; `setAccounts(next)` speichert und meldet `settings`.
  - **Claude-Prozess beenden** (Ticket 54) ist hier nicht gebaut. Bausteine: `runtime.claudePid` aus `/claude/started` (unverändert), die Prozess-Sonde mit `shellProcesses` bzw. den Regeln in `processRules.ts` für die Nachfahren und `ProcessProbe.terminate`; danach der Startbefehl für eine neue Session über `runtime.newSession` und `newSessionCommand` wie beim Aufgaben-Tab.
  - **Limits pro Konto** (Ticket 54) ebenfalls nicht: `claudeStatusLine` führt weiter einen Stand in `state.usageLimits`. Das Konto der meldenden Session ist `this.linkAccount(tab.claude)`.
  - **Ports:** `ClaudeAccounts` (`folder`, `create(accountId, copyFrom?)`, `status` → `AccountStatus | null`, `logout` → `LogoutResult`) in `WorkspacePorts.accounts`; im Betrieb `createClaudeAccounts({ dataDir, standardDir, env, testMode, run?, files?, findClaude?, log? })` in `src/main/claudeAccounts.ts` (`ACCOUNTS_FOLDER_NAME` = `claude-konten`, `readAuthStatus`, `readLogout`, `findClaudeInPath`, `isInside`, `runProcess`). Nachgemacht: `FakeClaudeAccounts` in `test/support/fakes.ts` (`calls`, `callsOf`, `folders`, `statuses`, `logoutResult`, `createError`, `holdStatus`, `releaseStatus`), `TestWorkspace.accounts`, `CoreShell.accounts`.
  - **Lokale Schnittstelle und Starter:** `ClaudeLaunchResponse.configDir`; `POST /claude/login-exit` → `ClaudeReceiver.claudeLoginExit(tabId, exitCode)`. Der Starter setzt `$psi.EnvironmentVariables['CLAUDE_CONFIG_DIR']` aus `$launch.configDir`. Anmelde-Tab: `loginTabName`, `loginScript`, `loginCommand(integration, accountName, configDir)` in `src/main/workspace/accountLogin.ts`.
  - **Oberfläche:** `src/renderer/settings/AccountSettings.tsx` (`AccountSettings` mit `section.accounts`, das „Konten verwalten …“ aus Ticket 54 ansteuern kann; `AccountAddForm`), `accountsText.ts` (`loginText` für den Tooltip „<E-Mail-Adresse> · <Organisation>“ bzw. „nicht angemeldet“, `accountNameMessage`, `accountUsers`, `inUseText`, `removeQuestion`, `logoutQuestion`, `accountNoticeText`), `src/renderer/tabs/TabTip.tsx` (`accountTipRow`, `tabTipRows`, `TabTipContent`), `groupTipRows(group, selected, tabs, accounts?)`, `ErrorToastCard` exportiert, `Dialog` mit `OWN_ESCAPE` und Stapel; `TabBar` bekommt `accounts`, `SettingsDialog` `accountLogins`, `tabs` und `toasts`; `WorkspaceView.accountLogins`.
- **Tests:** `test/workspace/accountRules.test.ts` (17, rein), `test/workspace/accounts.test.ts` (46, Workspace-Kern mit echter lokaler Schnittstelle: alle Fälle der Akzeptanzkriterien, dazu `/clear`, der Ordner nach `cd`, die Session des Aufgaben-Tabs, der Leser von 0.3.1, ganz unbrauchbare Angaben, Anmeldestand, Abmelden, Anmelde-Tab mit `/claude/login-exit`), `test/main/claudeAccounts.test.ts` (35, Port mit den Ausgaben der Vorprüfung aus `spikes/claude-konten/samples/`, dazu der echte Prozessaufruf mit einer claude.cmd und mit Zeitgrenze), `test/renderer/accountSettings.test.ts` (15, Markup und Texte). Shell-Tests: je Shell 9 neue (Starter mit und ohne Ordner, mit geerbter Variable, Unterbefehle, die Shell ohne Variable, je mit claude.exe und claude.cmd; Anmelde-Tab für ein weiteres und das heutige Konto mit Exit-Code 0 und 130). `npm test`: 2189 Tests in 92 Dateien (vorher 2076 in 88). `npm run test:shells`: 544 bestanden, 19 übersprungen (vorher 508 und 19). Unter Last scheiterte im vollen `npm test` zweimal der bestehende Test „liest Zeichenketten aus der Registry“ (`reg.exe` mit 2 s Zeitgrenze); allein und in zwei weiteren vollen Läufen grün.
- **In der Test-App geprüft** (Testmodus, eigener Datenordner mit `cmd` als Standard-Shell, Ordner von `claude.exe` aus dem PATH genommen und vorne ein eigenes `claude.cmd`, das `auth status --json`, `auth login`, `auth logout` beherrscht und sonst `CLAUDE_CONFIG_DIR` und seine Argumente ausgibt und wartet; `THUB_TEST_PICK_DIR` auf den Ordner der Regel; CDP nur auf der eigenen Seite mit `Emulation.setFocusEmulationEnabled`, Debug-Port zufällig und hoch, `--disable-features=CalculateNativeWinOcclusion`, Bildschirmfotos über `Page.captureScreenshot`, harte Zeitgrenze, geordnet beendet mit `window.close()`), im letzten Lauf alle 28 Prüfungen bestanden; davor scheiterten Prüfungen nur am Prüfskript (umbrochene Zeilen im Terminal, Anführungszeichen der claude.cmd, ein fehlendes `--json` im Muster) und einmal an der Ausgabe des Ports (die Zeile „angelegt“ fehlte ohne Übernehmen; korrigiert):
  - Einstellungen öffnen holt den Anmeldestand: das heutige Konto „firma@example.com · Beispiel AG, angemeldet“ (vom nachgemachten `claude`).
  - Konto „Privat“ über das Formular angelegt: `k1`, Ordner `claude-konten\k1` im Test-Datenordner, „nicht angemeldet“.
  - „+ Regel hinzufügen“: Regel für den Ordner aus `THUB_TEST_PICK_DIR` mit Konto Privat; in der Ausgabe „Testmodus: Ordner-Dialog (accountRule) liefert …“.
  - cmd-Tab im Ordner der Regel, `claude` getippt: Das nachgemachte Claude meldet `CLAUDE_CONFIG_DIR` = `<Test-Datenordner>\THub-dev\claude-konten\k1`; der Tab ist ein Claude-Tab mit Konto `k1`. Ein cmd-Tab ausserhalb der Regel: `CLAUDE_CONFIG_DIR` leer.
  - „Anmelden“ bei Privat: Die Einstellungen gehen zu, der Tab „Anmeldung · Privat“ im Standardordner zeigt „THub: Anmeldung für das Claude-Konto „Privat““, den Ordner des Kontos beim nachgemachten `auth login` und „Login successful.“; danach meldet der Zustand Privat „angemeldet“ mit `privat@example.com`. In der Shell des Tabs ergibt `echo [%CLAUDE_CONFIG_DIR%]` `[%CLAUDE_CONFIG_DIR%]` (keine Variable), der Tab bleibt ein Terminal.
  - Das heutige Konto im Namensfeld mit Enter in „Firma“ umbenannt; „firma“ bei einem anderen Konto zeigt „Ein Konto „Firma“ gibt es schon.“ unter dem Feld, Escape verwirft und lässt den Dialog offen. Formular: Häkchen „übernehmen“ aus, Meldung bei „privat“.
  - Entfernen von Privat bei offenem Claude-Tab: Rückfrage „Konto „Privat“ wird benutzt“ mit dem Tab „privat“; der Befehl an den Kern direkt ergibt den Hinweis `inUse`, auch im Abschnitt.
  - Regel auf das heutige Konto geändert, `window.close()`, Neustart auf demselben Datenordner: Der Claude-Tab setzt mit `--resume <Kennung>` und dem Ordner `claude-konten\k1` fort; `state.json` hielt `accountId: "k1"`.
  - Tab geschlossen, Entfernen: Rückfrage nennt die Regel, die mitgeht; danach sind Konto und Regel weg, der Ordner `claude-konten\k1` (samt nachgemachter Anmeldung) liegt noch da.
  - Bildschirmfotos hell und dunkel: der Abschnitt mit drei Konten (zwei angemeldet, eines nicht) und drei Regeln, das Formular mit Meldung, die Rückfragen „wird benutzt“ und „entfernen“, der Hinweis im Abschnitt und unten rechts. Alles lesbar.
- **Grenzen:** Die Anmeldung eines echten Abos im Browser, was `claude auth login` danach in den Ordner schreibt, und eine Anmeldung in der Anmeldeverwaltung von Windows prüft nur die Abnahme. Ob `claude auth status` mit dem echten Konto in der installierten THub gleich schnell antwortet wie in der Vorprüfung (rund 0,3 s), ebenso. Kontoname und Wechsel in der Leiste, das von Hand gewählte Konto und Limits je Konto folgen mit Ticket 54; bis dahin vermischt der Verbrauchsbalken die Limits mehrerer Konten.
