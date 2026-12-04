# 54 – Konto in der Leiste: anzeigen, wechseln und Limits pro Konto

Status: `erledigt` (2026-12-04, Abnahme von Hand siehe `docs/abnahme.md`) · Typ: AFK
Blockiert durch: 53
Herkunft: Spezifikation „Mehrere Claude-Konten“ vom 2026-12-03, dritter Schritt der Umsetzung.
Spezifikation: [claude-konten.md](../specs/claude-konten.md), User Stories 35 und 40 bis 53; Abschnitte „Konto für einen Start“ (Schritt 2), „Konto wechseln“, „Leiste unten“, „Datenmodell“ (Limits, Einstellung „Verbrauchsbalken“)

## Ziel

Die Leiste unten in Claude-Tabs zeigt, mit welchem Konto der aktive Tab läuft, und dort wechsle ich es. Der Verbrauchsbalken zeigt die Limits genau dieses Kontos und lässt sich nicht mehr ausschalten.

```
┌───────────────────────────────────────────────────────────────────────────────────┐
│ (Claude im Tab)                                                                   │
├───────────────────────────────────────────────────────────────────────────────────┤
│ Privat ▾ │ Opus 5.5 │ 5 h ▮▮▮▮▯▯▯▯▯▯▯▯ 32 % · 2 h 10 min │ Woche ▮▯▯▯▯▯▯▯▯▯▯▯ 8 % │
└───────────────────────────────────────────────────────────────────────────────────┘
          ┌──────────────────────────┐
          │ ✓ Privat                 │
          │   Firma                  │
          │ ──────────────────────── │
          │   Konten verwalten …     │
          └──────────────────────────┘
```

## Was gebaut wird

1. **Verbrauchsbalken immer an:**
   - Die Einstellung „Verbrauchsbalken“ fällt weg (Schalter in den Einstellungen, Feld in den Einstellungen des Zustands). Ein gespeichertes `usageBar: false` wird übergangen.
   - Die Hook-Datei, die der Starter mitgibt, enthält immer die eigene Statuszeile von THub; die Datei ohne Statuszeile entfällt, wenn nichts anderes sie braucht.
   - **Sichtbarkeit** (Präzisierung des Nutzers vom 2026-12-03): Der Balken erscheint immer, wenn der aktive Tab eine Claude-Session hat (Claude-Tab, auch der Aufgaben-Tab), und nur dann. In einem normalen Terminal-Tab gibt es ihn nicht; endet Claude in einem Tab und wird er wieder ein normales Terminal, verschwindet der Balken. Er hängt also nur noch an der Art des aktiven Tabs, nicht mehr an einer Einstellung.
2. **Limits pro Konto** im Workspace-Kern:
   - Jede Meldung an `/claude/statusline` gehört zum Konto der Session des meldenden Tabs (Claude-Zuordnung aus Ticket 53). Die Regel aus Ticket 38 „pro Limit gewinnt der neuere Stand“ gilt je Konto.
   - Im Zustand für die Oberfläche: die Limits je Konto mit Herkunft (Tab, Zeitpunkt). Nur im Arbeitsspeicher, wie heute.
   - Der Balken zeigt die Limits des Kontos des aktiven Tabs; ein Konto ohne Meldung zeigt „noch keine Angaben“ wie heute vor der ersten Antwort.
3. **Kontoname in der Leiste:**
   - Erst ab zwei Konten: links im Balken der Name des Kontos des aktiven Tabs, als Knopf mit Pfeil.
   - Tooltip: „<E-Mail-Adresse> · <Organisation>“, wie Claude sie meldet, bzw. „nicht angemeldet“. Bei einem nicht angemeldeten Konto steht im Balken „<Name> · nicht angemeldet“.
   - Der Tooltip des übrigen Balkens nennt darunter für jedes andere Konto den letzten Stand mit Name und Zeit (etwa „Firma: 5 h 40 %, Woche 12 % · Stand 10:45“) bzw. „noch keine Angaben“.
   - Mit nur einem Konto sieht der Balken aus wie heute.
4. **Auswahl:** Ein Klick auf den Kontonamen öffnet ein Menü wie die übrigen Menüs von THub: alle Konten (das aktuelle mit Haken), ein Trenner, „Konten verwalten …“ (öffnet die Einstellungen beim Abschnitt „Claude-Konten“ aus Ticket 53). Der Anmeldestand wird beim Öffnen neu geholt.
5. **Wechsel:**
   - Die Wahl eines anderen Kontos zeigt eine Rückfrage: „Claude in diesem Tab mit dem Konto <Name> neu starten? Das Gespräch beginnt neu.“ Arbeitet Claude gerade („arbeitet“ am Tab), steht eine Warnung dabei. „Abbrechen“ ändert nichts.
   - Nach der Bestätigung setzt der Kern das **von Hand gewählte Konto des Tabs** (neu, je Tab in `state.json`) und beendet den Claude-Prozess des Tabs samt Kindprozessen (der Kern kennt ihn aus `/claude/started`); die Shell bleibt.
   - Nach `/claude/exit` schreibt der Kern den Startbefehl für eine neue Session in die Shell, wie der Aufgaben-Tab beim ersten Öffnen.
   - Läuft im Tab kein Claude (pausierter Tab, der noch nicht fortgesetzt wurde, oder Claude schon beendet), setzt der Kern nur das Konto und startet eine neue Session statt fortzusetzen.
   - Endet Claude nicht innert einer kurzen Frist (Vorschlag 5 s), zeigt THub einen Fehler-Hinweis und lässt das Konto des Tabs unverändert.
   - Das alte Gespräch bleibt im Ordner des alten Kontos; THub setzt es nicht mehr fort.
   - Gilt auch für den Aufgaben-Tab.
6. **Von Hand gewähltes Konto beim Start:** In der Auflösung aus Ticket 53 kommt es als zweiter Schritt dazu: bekannte Session → von Hand gewähltes Konto des Tabs → Regel → Standard-Konto. Es bleibt beim Tab, auch für spätere neue Sessions und nach einem Neustart, bis zum nächsten Wechsel. Ein von Hand gewähltes, inzwischen entferntes Konto gilt als nicht gewählt.
7. **Entfernen eines Kontos** (Ticket 53) zählt auch Tabs mit, die es von Hand gewählt haben.
8. **Neue Fähigkeit eines Ports:** Claude-Prozess eines Tabs beenden, nur den gemeldeten Prozess und seine Kinder. Im Betrieb über den Prozessbaum wie beim Schliessen eines Tabs, im Test aufgezeichnet.
9. **Doku:** Handbuch (Verbrauchsbalken ohne Schalter, Kontoname, Auswahl, Wechsel; dass THub die eigene Statuszeile des Nutzers in Claude-Tabs nie zeigt), Spezifikation von THub 2 und Ticket 38 (Schalter entfällt), `docs/entwicklung.md` (Testmodus: Wechsel prüfen), Changelog (ergänzt der Koordinator).

## Akzeptanzkriterien

- [x] Kern-Tests mit der echten lokalen Schnittstelle (`test/workspace/`):
  - Meldungen der Statuszeile zweier Konten vermischen sich nicht; der Stand im Zustand ist je Konto; ein Konto ohne Meldung hat keinen Stand;
  - die Hook-Datei enthält die Statuszeile auch mit gespeichertem `usageBar: false`;
  - Wechsel: Rückfrage ist Sache der Oberfläche; der Befehl beendet den Claude-Prozess (Port aufgezeichnet), nach `/claude/exit` steht der Startbefehl in der Shell, der nächste `/claude/launch` nennt den Ordner des neuen Kontos;
  - Wechsel ohne laufendes Claude (pausierter Tab): neue Session statt Fortsetzen;
  - Claude endet nicht: Fehler-Hinweis, Konto unverändert;
  - von Hand gewähltes Konto vor Regel, bleibt für spätere Sessions und über einen Neustart; entferntes Konto gilt als nicht gewählt;
  - Entfernen eines Kontos, das ein Tab von Hand gewählt hat, wird abgelehnt.
- [x] Markup (`renderToStaticMarkup`): Balken mit einem Konto (wie heute) und mit zwei Konten (Kontoname, Pfeil, Tooltip angemeldet und nicht angemeldet, „<Name> · nicht angemeldet“); Tooltip mit den Ständen anderer Konten und „noch keine Angaben“; Menü der Auswahl mit Haken und „Konten verwalten …“; Rückfrage mit und ohne Warnung; Einstellungen ohne Schalter „Verbrauchsbalken“; Balken in einem Claude-Tab auch mit gespeichertem `usageBar: false`, kein Balken in einem normalen Terminal-Tab.
- [x] In der Test-App über CDP auf der eigenen Seite (Aufbau wie in Ticket 53, nachgemachtes `claude`, das `CLAUDE_CONFIG_DIR` ausgibt und wartet):
  - Sichtbarkeit: Ein cmd-Tab ohne Claude hat keinen Balken; wird er über `/claude/launch` und `SessionStart` zum Claude-Tab, erscheint der Balken; nach dem Ende von Claude (`SessionEnd`, `/claude/exit`) ist er wieder weg. Mit gespeichertem `usageBar: false` erscheint er trotzdem.
  - Zwei Konten, ein Claude-Tab: Der Balken nennt das Konto; das Menü zeigt beide.
  - Wechsel mit Rückfrage: Das nachgemachte Claude endet, ein neues startet und nennt den Ordner des anderen Kontos; der Balken nennt das neue Konto.
  - Neustart der Test-App: Der Tab bleibt beim gewählten Konto.
  - Meldungen an `/claude/statusline` aus zwei Tabs mit verschiedenen Konten: Der Balken zeigt je nach aktivem Tab die passenden Limits, der Tooltip den anderen Stand.
  - Bildschirmfotos hell und dunkel, mit offenem Menü und mit der Rückfrage.
- [x] Die bisherigen Tests laufen weiter, auch Verbrauchsbalken, Lage der Hinweise über dem Balken und Fortsetzen.
- [x] Handbuch, Spezifikation von THub 2 und `docs/entwicklung.md` beschreiben das Verhalten.
- [x] Typecheck, `npm test`, `npm run test:shells` und der Build sind grün.

## Abnahme von Hand

- [ ] Zwei angemeldete Konten: Der Balken nennt das Konto des aktiven Tabs; der Tooltip die E-Mail-Adresse.
- [ ] Die Limits im Balken stimmen für beide Konten mit claude.ai überein.
- [ ] Wechsel in einem laufenden Tab: Rückfrage, neue Session mit dem anderen Konto (in Claude mit `/status` prüfen).
- [ ] Wechsel, während Claude arbeitet: Warnung in der Rückfrage.
- [ ] THub neu starten: Der Tab bleibt beim gewählten Konto.
- [ ] Aussehen hell und dunkel.

## Hinweise

- **Ausserhalb dieses Tickets:** ein Gespräch ins andere Konto mitnehmen; Konto pro Gruppe; Kürzel oder Farbe am Tab; Limits anderer Konten über einen Neustart.
- Die Spielregeln aus [`README.md`](README.md) gelten, besonders: geerbte `THUB_*` entfernen, Testmodus, harte Zeitgrenzen, nie fremde Prozesse beenden (das Beenden im Test nur am eigenen nachgemachten `claude`).
- Fundstellen:
  - Verbrauchsbalken: Kern `src/main/workspace/usage.ts`, Oberfläche `src/renderer/usage/UsageBar.tsx` und `usageItems.ts`, Regel `src/shared/usage.ts`; Hook-Datei mit und ohne Statuszeile in `src/main/hookFile.ts` und im Workspace-Kern bei `claudeLaunch`;
  - Einstellung „Verbrauchsbalken“: `src/main/workspace/schema.ts`, `src/renderer/settings/SettingsDialog.tsx`, `src/renderer/App.tsx`;
  - Menüs: `src/renderer/popup/Menu.tsx`; Rückfragen: `src/renderer/popup/Dialog.tsx`, Vorbild `src/renderer/tabs/CloseDialog.tsx`;
  - Claude-Prozess eines Tabs: `claudePid` im Workspace-Kern, Prozess-Sonde `src/main/processProbe.ts`, `src/main/workspace/processRules.ts`; Startbefehl für eine neue Session: `newSessionCommand` in `src/main/workspace/resume.ts`;
  - Lage der Hinweise über dem Balken: `src/renderer/toasts/useStackPlacement.ts`;
  - Tests: `test/workspace/usage.test.ts`, `test/renderer/usageItems.test.ts`, `test/workspace/tasksTab.test.ts`.

## Hinweise aus der Umsetzung

- **Abweichungen und Festlegungen:**
  - **Limits des heutigen Kontos bleiben gespeichert:** Das Ticket sagt „nur im Arbeitsspeicher, wie heute“. Seit Ticket 38 speichert THub den einen Stand aber in `state.json` (`usageLimits`), damit ein pausierter Claude-Tab nach einem Neustart die Limits zeigt, und die bisherigen Tests prüfen das. Damit sich mit einem Konto nichts ändert (User Story 1), bleibt das für das heutige Konto (`standard`) so; die Limits weiterer Konten führt der Kern nur im Arbeitsspeicher (`extraLimits`), wie die Spezifikation es für „Limits anderer Konten über einen Neustart“ ausschliesst. Nach einem Neustart zeigt ein Tab eines weiteren Kontos deshalb „Noch keine Angaben von Claude“, bis Claude darin antwortet. Mit dem Entfernen eines Kontos fällt sein Stand weg.
  - **Meldung ohne Session:** Eine Meldung der Statuszeile aus einem Tab ohne Claude-Zuordnung (etwa kurz nach dem Ende) zählt für das heutige Konto, wie der bestehende Test „seine Limits zählen aber“ es verlangt.
    - **Korrigiert nach 0.8.0:** Genau so geriet die Woche des Kontos Privat in die des heutigen: Das beendete Claude meldete sich nach dem Wechsel noch einmal, und weil die Woche des heutigen Kontos früher zurückgesetzt wird, hielt `mergeLimits` den fremden Stand für den neueren. Seither zählt eine Meldung (Limits, Modell und Kosten) nur, wenn `session_id` die Session des Tabs ist; fehlt eine der Kennungen, gilt die des Tabs, und nach `SessionEnd` mit `clear` oder `resume` auch eine neue, bis SessionStart sie bringt (`TabRuntime.continuedFrom`). Ohne Zuordnung oder aus einer anderen Session zählt sie nicht (`Workspace.fromTabSession`).
  - **Der Balken bleibt während des Wechsels stehen:** Zwischen dem Ende des alten und dem Start des neuen Claude hat der Tab keine Claude-Session; nach der Regel verschwände der Balken für rund eine Sekunde, und das Terminal änderte zweimal seine Grösse. Der Kern meldet deshalb `TabSnapshot.switchingTo`, solange ein Wechsel läuft (vom Befehl bis zum neuen `/claude/launch`, nach der Ende-Meldung höchstens die 30 Sekunden der Frist nach einem Fortsetzen); der Balken steht dann und nennt schon das neue Konto, der Kontoname ist gesperrt. Endet Claude nicht oder endet die Shell, ist der Wechsel ohne Wirkung vorbei.
  - **Ablauf im Kern:** Das Konto gilt erst mit der Ende-Meldung des Starters als von Hand gewählt (bei einem gescheiterten Wechsel bleibt es so unverändert). Danach schreibt der Kern den Startbefehl „Starter ohne Argumente“ (`newSessionCommand`) mit Enter in die laufende Shell; er erscheint dort wie getippt (und landet im Verlauf der Shell). Kennt der Kern die Prozess-ID von Claude noch nicht (Start-Meldung unterwegs, etwa direkt nach einem Fortsetzen), beendet er Claude, sobald `/claude/started` kommt. Ein von THub gestartetes, noch nicht bestätigtes Fortsetzen endet beim Wechsel ohne den Fehler „Claude-Session konnte nicht fortgesetzt werden“. Während eines Wechsels und für das Konto, mit dem der Tab läuft, ändert der Befehl nichts.
  - **Wechsel ohne laufendes Claude** (pausierter Tab, Shell noch nicht gestartet): Der Tab verliert seine Zuordnung und wird ein (pausiertes) Terminal im Ordner der Session, mit dem Startbefehl für eine neue Session beim Anzeigen, wie eine Session eines entfernten Kontos aus Ticket 53. Über die Oberfläche kommt das kaum vor, weil der Balken nur den angezeigten Tab umstellt, und der wird nie pausiert.
  - **„Claude-Prozess beenden“ als Fähigkeit eines Ports:** Kein neuer Aufruf am Port, sondern wie beim Schliessen eines Tabs die bestehenden `ProcessProbe.snapshot` und `terminate` mit einer neuen reinen Regel `claudeProcesses(snapshot, root, claudePid)` in `processRules.ts`: der gemeldete Prozess und seine Nachfahren, nur wenn er in der Abfrage ein Nachfahre der Shell des Tabs ist (so trifft eine wiederverwendete Prozess-ID nie einen fremden Prozess); Shell und Starter bleiben. Im Test zeichnet `FakeProcessProbe.terminated` auf. Die Regel steht deshalb in `test/workspace/accountSwitch.test.ts`, nicht in `test/main/`.
  - **Rückfrage:** Titel „Zum Konto „Privat“ wechseln?“, darunter der Satz aus dem Ticket und gedämpft „Das bisherige Gespräch bleibt im Konto „Firma“; THub setzt es nicht mehr fort.“ Knöpfe „Abbrechen“ (mit dem Fokus, wie beim Schliessen) und „Neu starten“. Die Warnung steht auch, wenn Claude auf eine Antwort wartet („Claude wartet auf deine Antwort. Die laufende Antwort wird abgebrochen.“), weil auch dann eine Antwort verloren geht.
  - **Auswahl:** Unter jedem Konto stehen klein die E-Mail-Adresse (und Organisation) bzw. „nicht angemeldet“, damit man vor dem Wechsel sieht, ob das Konto angemeldet ist. Der Haken steht wie in den übrigen Menüs rechts. „Konten verwalten …“ hat kein Symbol, damit die Namen bündig stehen. Per Tastatur geöffnet (Enter, Leertaste) ist der erste Eintrag hervorgehoben.
  - **Anmeldestand:** Beim Öffnen der Auswahl holt die Oberfläche den Stand aller Konten neu (`accountsRefresh`). Weil THub ihn beim Start nicht holt (Ticket 53), holt die Leiste ihn ausserdem einmal je Fenster von selbst, wenn sie ab zwei Konten ein Konto mit unbekanntem Stand nennt; so stimmt „· nicht angemeldet“ von Anfang an. Der Tooltip des Kontonamens zeigt ohne E-Mail-Adresse den Stand („angemeldet“, „Stand unbekannt“).
  - **Tooltip des Balkens:** ab zwei Konten mit dem Titel „Verbrauch · <Name>“ und unter „Andere Konten“ je Konto „Session 40 %, Woche 12 % · Stand 10:45“ (dieselben Bezeichnungen wie im Balken statt „5 h“ aus der Skizze); ein abgelaufenes Limit zählt wie im Balken mit 0 %.
  - **Von Hand gewähltes Konto:** `PersistedTab.chosenAccountId`, auch in „Zuletzt geschlossen“; beim Aufgaben-Tab in `tasksView.chosenAccountId`, weil er beim Schliessen nicht unter die geschlossenen Tabs kommt und sonst das Konto verlöre. Ein Wechsel im Aufgaben-Tab vergisst seine gemerkte Session. Ein dupliziertes Tab übernimmt das gewählte Konto nicht (es ist ein neuer Tab ohne Session). Ein Konto, das es nicht mehr gibt, bleibt gespeichert und gilt als nicht gewählt.
  - **Entfernen:** Gesperrt ist ein Konto auch, solange ein offener Tab gerade darauf wechselt. Der Text „… wird benutzt“ sagt jetzt „Schliesse ihn oder wechsle darin auf ein anderes Konto“, weil das Beenden von Claude ein von Hand gewähltes Konto nicht freigibt.
  - **Hook-Datei:** Es gibt nur noch `claude-hooks.json`; `writeHookFiles` löscht eine liegengebliebene `claude-hooks-ohne-statuszeile.json`. `hookSettings` hat keine Option mehr, `LocalApiInfo.hookFileWithoutStatusLine` entfällt.
  - **„Konten verwalten …“** öffnet die Einstellungen und scrollt den Abschnitt „Claude-Konten“ nach oben, so weit es geht (im Testfenster ganz hinunter, mit der Überschrift im oberen Drittel).
- **Vertrag:**
  - **Gemeinsam** (`src/shared/accounts.ts`): `LaunchAccountInput.chosenAccount`; `launchAccount` löst auf: bekannte Session → von Hand gewähltes Konto → Regel (nicht mit `ignoreRules`) → Standard-Konto; ein unbekanntes gewähltes Konto gilt nicht.
  - **`types.ts`:** `Settings` ohne `usageBar`; `UsageSnapshot.limits` ist `Record<Kennung des Kontos, AccountLimits>` (ein Konto ohne Stand fehlt); `TabSnapshot.chosenAccountId` (nur ein bekanntes Konto) und `switchingTo`; `AccountNotice` `switchFailed` (`account`, `current`, `tab`); Befehl `accountSwitch` (`tabId`, `accountId`).
  - **Gespeichert** (`schema.ts`): `PersistedTab.chosenAccountId`, `PersistedTasksView.chosenAccountId` (tolerant gelesen, unbekannte Konten bleiben stehen); `usageLimits` ist der Stand des heutigen Kontos; `normalizeSettings` übergeht `usageBar`.
  - **Kern** (`workspace.ts`): `Workspace.accountSwitch(tabId, accountId)`; `ACCOUNT_SWITCH_EXIT_MS` = 5000; `TabRuntime.shell` (die gestartete Shell, für den Startbefehl) und `accountSwitch` (`AccountSwitch`: `accountId`, `phase` `ending` bzw. `starting`, `terminated`, `cancel`); private `chosenAccount`, `setChosenAccount`, `usesAccount`, `switchWithoutClaude`, `endClaude`, `accountSwitchEnded`, `accountSwitchFailed`, `cancelAccountSwitch`, `storedLimits`, `setLimits`, `extraLimits`. `claudeStarted` beendet ein wartendes Claude, `claudeExit` schliesst den Wechsel ab, `claudeLaunch` beendet die Phase `starting`.
  - **Regeln** (`processRules.ts`): `claudeProcesses(snapshot, root, claudePid)`.
  - **Hook-Datei** (`hookFile.ts`): `hookSettings(apiUrl, curlExe)`, `writeHookFile(file, apiUrl, curlExe?)`, `HookFiles` (`hookFile`, `mcpConfig`), `OLD_HOOK_FILE_WITHOUT_STATUS_LINE_NAME`.
  - **Oberfläche:** `src/renderer/usage/accountBar.ts` (`usageBarTab`, `shownAccount`, `accountLabel`, `accountTooltip`, `accountMenuItems`, `MANAGE_ACCOUNTS_LABEL`, `switchQuestion`, `otherAccountRows`, `NO_ACCOUNT_DATA_TEXT`), `UsageBar` mit `accounts`, `logins`, `onManageAccounts`, darin `AccountSwitcher` und `UsageTooltipContent` (exportiert), `AccountSwitchDialog.tsx`; `SettingsDialog.initialSection` (`'accounts'`); `accountUsers` zählt `chosenAccountId` und `switchingTo` mit, `accountNoticeText` kennt `switchFailed`. CSS: `.usage-fit`, `.usage-account` (`data-logged-out`), `.tip .tip-sub`, `.switch-warning`.
- **Tests:** `test/workspace/accountSwitch.test.ts` (22: Limits je Konto, ohne Meldung kein Stand, nur das heutige gespeichert; Wechsel mit Beenden samt Kindern, Startbefehl nach `/claude/exit`, neuer Start mit dem Ordner des Kontos, kein Fortsetzen der alten Session auch nach einem Neustart, Prozess-ID erst später, nicht bestätigtes Fortsetzen ohne Fehler, Frist von 5 s mit Hinweis und unverändertem Konto, Befehle ohne Wirkung, Ende der Shell, Frist nach dem Startbefehl; pausierter Tab; gewähltes Konto vor der Regel, für spätere Sessions und über einen Neustart, bekannte Session behält ihr Konto, entferntes Konto (geschlossener Tab, bearbeitete Datei); Aufgaben-Tab; Entfernen abgelehnt bei gewähltem Konto und während eines Wechsels; dazu `claudeProcesses` rein), `test/renderer/accountBar.test.ts` (18, Markup und Texte), `test/workspace/accountRules.test.ts` (+2), angepasst `usage.test.ts` (Schalter ersetzt durch „immer an“, auch mit gespeichertem `usageBar: false`), `hookFile.test.ts`, `localApi.test.ts`, `accountSettings.test.ts` (Text „wird benutzt“). Shell-Tests: je Shell ein neuer Test „Ende zu Ende“ mit echtem Kern, echter Prozess-Sonde und nachgemachtem `claude` (Wechsel: das alte endet, der getippte Startbefehl startet ein neues mit `CLAUDE_CONFIG_DIR` des Kontos, die Shell bleibt), bestanden in PowerShell 7, Windows PowerShell, cmd und Git Bash. Gegenprobe: ohne das gewählte Konto in der Auflösung scheitern 5 der Kern-Tests. Ergebnisse: Typecheck und Build grün; `npm test` 2282 Tests in 96 Dateien (vorher 2240 in 94); `npm run test:shells` 577 bestanden, 19 übersprungen (vorher 573 und 19).
- **In der Test-App geprüft** (Testmodus, eigener Datenordner mit `cmd` als Standard-Shell, gespeichertes `usageBar: false`, Ordner von `claude.exe` aus dem PATH genommen und vorne ein eigenes `claude.cmd`, das `auth status --json` beherrscht und sonst `CLAUDE_CONFIG_DIR` und seine Argumente ausgibt und mit einem Kindprozess `ping -n 901` wartet; CDP nur auf der eigenen Seite mit `Emulation.setFocusEmulationEnabled`, Debug-Port zufällig und hoch, `--disable-features=CalculateNativeWinOcclusion`, Bildschirmfotos über `Page.captureScreenshot`, harte Zeitgrenze, geordnet beendet mit `window.close()`), im letzten Lauf 39 von 39 Prüfungen bestanden; davor scheiterten Prüfungen nur am Prüfskript (der Kindprozess des zweiten Tabs, die Prüfung der Scroll-Lage, Bildschirmfotos während der Einblendung):
  - Sichtbarkeit: Ein cmd-Tab ohne Claude hat keinen Balken; nach `/claude/launch` und `SessionStart` steht er (trotz `usageBar: false`), mit einem Konto ohne Kontonamen; nach `SessionEnd` und `/claude/exit` ist er weg. Die Einstellungen enthalten kein `usageBar` mehr, auch `state.json` danach nicht.
  - Zwei Konten (das heutige in „Firma“ umbenannt, „Privat“ mit Regel für einen Ordner): `claude` im cmd-Tab ohne `CLAUDE_CONFIG_DIR`, der Balken nennt „Firma“; ein zweiter Tab im Ordner der Regel nennt den Ordner `claude-konten\k1` und „Privat“.
  - Limits je Konto über `/claude/statusline` aus beiden Tabs: Im Privat-Tab 70 % / 30 % mit Tooltip „Verbrauch · Privat“ und unter „Andere Konten“ „Firma Session 40 %, Woche 20 % · Stand …“, im Firma-Tab umgekehrt. Tooltip des Kontonamens „firma@example.com · Beispiel AG“.
  - Auswahl: Klick auf den Kontonamen zeigt Firma (angehakt, mit E-Mail-Adresse), Privat und „Konten verwalten …“; in der Ausgabe zwei neue `claude auth status`.
  - Rückfrage mit Warnung, während der Tab „arbeitet“ (`UserPromptSubmit`); „Abbrechen“ änderte nichts (Konto, kein Wechsel, beide nachgemachten Claude liefen weiter). Nach `Stop` die Rückfrage ohne Warnung, „Neu starten“: nach rund 0,8 s ein neues nachgemachtes Claude im selben Tab mit dem Ordner `claude-konten\k1` und neuer Session; das alte samt seinem `ping` beendet, das im anderen Tab lief weiter; der Tab mit `chosenAccountId: "k1"`, der Balken nennt „Privat“ und zeigt dessen Limits; die Shell blieb.
  - „Konten verwalten …“ öffnete die Einstellungen beim Abschnitt „Claude-Konten“.
  - Neustart (`window.close()`, neuer Start auf demselben Datenordner): `state.json` hielt `chosenAccountId: "k1"`, die Zuordnung mit `accountId: "k1"`, kein `usageBar` und als `usageLimits` den Stand von Firma; der Tab setzte mit `--resume <Kennung>` und dem Ordner von Privat fort, der Balken nannte „Privat“; Limits nur noch von Firma.
  - Bildschirmfotos hell und dunkel: Tooltip des Balkens mit den anderen Konten, offene Auswahl, Rückfrage mit und ohne Warnung, die Einstellungen nach „Konten verwalten …“. Alles lesbar.
- **Grenzen:** Mit echtem Claude Code ist der Wechsel nicht geprüft: ob das beendete Claude im Terminal Einstellungen hinterlässt (verborgener Cursor, Bracketed Paste), bis das neue Claude startet, und ob `/status` danach das andere Konto zeigt, steht in der Abnahme. Das Schreiben des Startbefehls in die laufende Shell nach dem Beenden prüfen die Shell-Tests in allen vier Shells mit dem nachgemachten `claude` und die Test-App nur in cmd (nie in eine PowerShell mit echtem Profil). Die Limits mit echten Abos gegen claude.ai ebenso nur in der Abnahme.

## Nacharbeit nach dem Review (2026-12-04)

Aus dem unabhängigen Review des Branches; `main` hat sich seither nicht bewegt.

- **Warnung, wenn ein Programm läuft, das Claude gestartet hat:** Ruht Claude, hat aber nach dem letzten Prompt etwa einen Dev-Server gestartet, zeigt der Tab „Prozesse laufen“, und „Neu starten“ beendete diese Nachfahren von Claude ohne Warnung (die Rückfrage vor dem Schliessen warnt im selben Fall). Jetzt steht beim Status `processes` „Es läuft noch ein Programm, das Claude gestartet hat. Es wird beim Wechsel beendet.“ (`SWITCH_WARNINGS` in `accountBar.ts`). Geprüft: Markup-Test der Rückfrage; in der Test-App ein nachgemachtes `claude`, das nach einem Prompt ein Kind startet: Der Tab zeigte „Prozesse laufen“, die Rückfrage die Warnung (Bildschirmfotos `t54-hell-rueckfrage-programm.png`, `t54-dunkel-rueckfrage-programm.png`), und nach „Neu starten“ war das Kind beendet und ein neues Claude gestartet.
- **Erneuter Versuch, wenn Claude in der Abfrage fehlt:** `endClaude` versuchte es nur einmal. Kam der Wechsel vor `/claude/started` und beantwortete die echte Sonde die Abfrage mit einer, die schon vorher lief (`this.running ??=`), fehlte Claude darin, und nach 5 s kam „hat sich nicht beendet“, obwohl nichts beendet war. Jetzt setzt ein leeres Ergebnis den Versuch zurück, und der Kern fragt nach 250 ms erneut (`ACCOUNT_SWITCH_RETRY_MS`, `AccountSwitch.retry`), bis die Frist abläuft; Ende, Schliessen und Beenden heben den Versuch auf. Geprüft: Kern-Test mit einer hängenden ersten Abfrage ohne Claude und einer zweiten mit Claude; Gegenprobe ohne das Zurücksetzen rot.
- **Frist ab dem Auftrag zum Beenden:** Gewählt ist die einfachere der beiden Lösungen: Die Frist von 5 s beginnt mit dem Befehl (sie begrenzt, wie lange der Kern auf Prozess-ID und Prozess wartet) und mit dem Auftrag zum Beenden noch einmal (`armSwitchDeadline`). Ein Claude, das erst spät gefunden wird, hat so die volle Frist bis zu seiner Ende-Meldung, ohne dass der Kern einen schon gemeldeten Fehlschlag nachträglich zurücknehmen und den Wechsel doch noch abschliessen müsste; das wäre ein zweiter Weg mit eigenem Zustand (Hinweis wegnehmen, Konto nachträglich setzen) für einen seltenen Fall. Höchstens dauert ein Wechsel so knapp 10 s bis zum Hinweis. Endet Claude nach Ablauf doch noch, wird der Tab ein Terminal mit dem bisherigen Konto, wie bisher. Geprüft: Kern-Tests „Auftrag nach 4 s, Ende nach 6 s: Wechsel gelingt“ und „Auftrag, aber kein Ende innert 5 s: Hinweis“; Gegenprobe ohne das neue Setzen der Frist rot.
- **Wiederverwendete Prozess-ID:** Der Kern merkt sich den Zeitpunkt von `/claude/started` (`TabRuntime.claudeStartedAt`); `claudeProcesses(snapshot, root, claudePid, reportedAt)` nimmt einen Prozess mit dieser ID nur, wenn er nicht später gestartet ist (mit derselben Toleranz von 2 s wie bei der Wurzel der Shell). Damit ist die Grenze aus der Umsetzung geschlossen. Geprüft: reine Tests (an der Toleranz genau, ein später gestarteter Prozess) und ein Kern-Test, in dem die ID eine Minute nach der Meldung einem neuen Kind der Shell gehört: nichts beendet, Hinweis nach der Frist; Gegenprobe ohne den Zeitpunkt rot.
- **Durchgereichte Aufrufe (`claude -p`, `/claude/account`):** Kern-Test, dass das von Hand gewählte Konto vor der Regel gilt (ein anderer Tab im selben Ordner folgt weiter der Regel); der Kommentar zu `claudeAccount` nennt das gewählte Konto.
- **Text „wird benutzt“:** „Schliesse ihn, oder starte darin Claude und wechsle über den Kontonamen unten links auf ein anderes Konto; dann lässt es sich entfernen.“ Er stimmt so auch für ein Terminal mit gewähltem Konto, das keinen Balken hat (Markup- und Text-Tests angepasst).
- **Doku:** Handbuch (Warnung bei laufendem Programm, Frist), Spezifikation der Claude-Konten (Frist, erneuter Versuch, Startzeit), `docs/entwicklung.md` (Prozess-Sonde, Prüfen der Warnung in der Test-App), Abnahme (Punkt für ein laufendes Programm).
- **Ergebnisse:** Typecheck und Build grün. `npm test`: 2289 Tests in 96 Dateien (vorher 2282). `npm run test:shells`: 577 bestanden, 19 übersprungen (unverändert; der Ende-zu-Ende-Test des Wechsels läuft in allen vier Shells mit der echten Sonde und dem erneuten Versuch). In der Test-App 43 von 43 Prüfungen bestanden (die bisherigen 39 und 4 zur Warnung bei laufendem Programm), im ersten Lauf.
