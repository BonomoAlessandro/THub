# 44 – Aufgaben-Tab mit Claude

Status: `erledigt` (2026-12-01, Abnahme von Hand siehe `docs/abnahme.md`) · Typ: AFK
Blockiert durch: 42
Herkunft: Spezifikation „Aufgaben“ vom 2026-12-01.
Spezifikation: [aufgaben.md](../specs/aufgaben.md), User Stories 23, 54, 55, 66 (Breite und Einklappen), 68 bis 74; Abschnitte „Oberfläche“ (Knopf ohne Zahl, Aufgaben-Tab, Claude im Aufgaben-Tab, Aufbau), „IPC“ (`openTasks`, `tasksViewChange`)

## Ziel

Ein Knopf „Aufgaben“ in der Titelleiste, `Ctrl+Shift+A` und die Befehlspalette öffnen einen eigenen Tab. Links ist Platz für die Übersicht (Ticket 45), rechts läuft ein Claude, mit dem der Nutzer direkt erfassen kann. Der Tab gibt es höchstens einmal. Er setzt seine Claude-Session fort, auch nach dem Schliessen und nach einem Neustart von THub.

Die Spezifikation nennt die Übersicht vor dem Claude-Fenster. Dieses Ticket kommt zuerst, damit es nie einen Aufgaben-Tab ohne Shell gibt. Bis Ticket 45 steht links nur ein Platzhalter.

```
┌───────────────────────────────────────────────────────────────────────────────────┐
│ THub   [api] [web] [✓ Aufgaben]                                     [✓]  ⚙  ─ □ ✕ │
├───────────────────────────────────────────────────────────┬───────────────────────┤
│ Aufgaben                                                  ┃ (Claude)              │
│                                                           ┃                       │
│ (Übersicht, Ticket 45)                                    ┃                       │
│                                                           ┃                       │
└───────────────────────────────────────────────────────────┴───────────────────────┘
```

## Was gebaut wird

1. **IPC:**
   - `WorkspaceSnapshot` bekommt die Aufgaben (Listen, Aufgaben, `reminderTime`, `tasksView`).
   - Ein neues `WorkspaceEvent` `tasks` meldet jede Änderung als ganzen neuen Stand, auch Änderungen durch Claude.
   - Neue Befehle `openTasks` und `tasksViewChange`.
2. **`tasksView`** in `state.json`, tolerant gelesen wie die Gruppen, ohne neue Schema-Version. Es enthält:
   - Ansicht, Filter und „Erledigte“ (erst Ticket 46 benutzt sie);
   - die Breite des Claude-Fensters (Anteil, Standard 0,4) und ob es eingeklappt ist;
   - `claude`, die gemerkte Claude-Session des Aufgaben-Tabs: Kennung, ob sie einen Prompt hatte und ob Claude sie bestätigt hat.
3. **Knopf „Aufgaben“** in der Titelleiste links neben dem Zahnrad:
   - Symbol (Haken im Kreis), noch ohne Zahl (Ticket 45).
   - Ein Klick öffnet den Aufgaben-Tab oder springt zu ihm.
   - `Ctrl+Shift+A` tut dasselbe (in der Tabelle der Tastenkürzel und im Dialog der Kürzel). In der Befehlspalette heisst der Eintrag „Aufgaben öffnen“.
4. **Aufgaben-Tab** (Eintrag in `tabs` mit `"special": "tasks"`):
   - Es gibt ihn höchstens einmal. Er heisst fest „Aufgaben“ und trägt das Symbol des Knopfs, bei laufendem Claude mit dem Status wie ein Claude-Tab.
   - Beim ersten Öffnen kommt er ans Ende der Leiste und lässt sich wie jeder Tab verschieben.
   - **Nicht umbenennbar, nicht gruppierbar, nicht duplizierbar:**
     - Der Kern lehnt Umbenennen, Gruppieren, Verschieben in eine Gruppe und Duplizieren für ihn ab.
     - Die Einträge dazu fehlen im Rechtsklick-Menü und in der Befehlspalette („Tab umbenennen“, „Neue Gruppe“ u.ä. bei aktivem Aufgaben-Tab).
     - F2 und Doppelklick benennen nicht um.
     - Ziehen auf einen Gruppen-Tab oder in eine Gruppe ist nicht möglich.
   - **Schliessen** ohne Rückfrage, auch wenn Claude läuft. Der Tab kommt nicht in „Zuletzt geschlossen“.
   - **Nach einem Neustart** ist ein offener Aufgaben-Tab wieder da.
   - **Ältere THub:** Sie übergeht das Merkmal und zeigt einen gewöhnlichen Claude-Tab im Aufgaben-Ordner. Das prüft ein neuer Test mit der eingefrorenen Kopie des Lesers aus 0.3.1, wie in `test/workspace/groups.test.ts`.
5. **Claude im Aufgaben-Tab:**
   - **Shell:** Der Tab hat eine Shell wie jeder Tab, mit der Standard-Shell, im Aufgaben-Ordner (Pfad aus Ticket 42). Er startet nie im Standardordner für neue Tabs.
   - **Merken:** THub merkt sich die Claude-Session des Tabs in `tasksView.claude`.
     - Auch nach dem Schliessen des Tabs und nachdem Claude darin beendet wurde; `claudeExit` löscht die Claude-Zuordnung, nicht aber diesen Eintrag.
     - Startet der Nutzer im Tab mit `claude` eine neue Session, merkt sich THub die neue.
   - **Start:** Beim Öffnen, Wiederöffnen und nach jedem Neustart startet der Tab Claude über den Starter.
     - Lässt sich die gemerkte Session nach den bestehenden Regeln fortsetzen (`sessionToResume`), setzt er sie fort (`resumeCommand`).
     - Sonst, auch beim allerersten Mal, beginnt er eine neue Session. Dafür gibt es einen neuen Startbefehl „Starter ohne Argumente“, pro Shell wie `resumeCommand`, mit demselben Rückfall ohne `THUB_STARTER`.
   - **Neustart:** Nach einem Neustart ist der Tab pausiert wie andere Claude-Tabs und startet, sobald er angezeigt wird.
   - **Claude beendet:** Beendet der Nutzer Claude, bleibt die Shell; `claude` startet es neu wie in jedem Tab.
   - **Zuordnung:** Aufgaben aus diesem Claude ohne genannte Liste kommen immer nach „Allgemein“, auch wenn Claude dort in einem anderen Ordner läuft. Das ist die Ausnahme „Aufgaben-Tab“ der Listen-Zuordnung (Spezifikation, Regel 2); ist Ticket 43 schon da, kommt sie zu dessen Regeln dazu.
   - **Verbrauchsbalken:** Er erscheint unter dem Aufgaben-Tab wie unter jedem Claude-Tab.
6. **Aufbau des Tabs:**
   - Links die Fläche der Übersicht, bis Ticket 45 nur mit der Kopfzeile „Aufgaben“.
   - Rechts das Terminal mit Claude (Anteil aus `tasksView`, Standard 40 %), getrennt durch eine ziehbare Linie. Eingeklappt bleibt rechts ein schmaler Streifen zum Aufklappen.
   - **Terminal:** Es ist dieselbe xterm.js-Ansicht wie in jedem Tab und bleibt im gemeinsamen Stapel der Terminal-Ansichten (`TerminalArea.tsx`). Wird sie in einem eigenen Teilbaum gerendert, baut React sie neu auf, und der Inhalt geht verloren. Für den Aufgaben-Tab ist die Ansicht nur schmaler, mit der Übersicht daneben.
   - **Grösse:** Der bestehende `ResizeObserver` beobachtet den Stapel, nicht die Ansicht. Beim Ziehen und Einklappen muss die Ansicht ihre Grösse deshalb selbst neu melden (eigene Beobachtung oder `fit()`).
   - Die Hinweise im Fenster (Tickets 32 und 35) liegen weiter richtig über der Eingabe von Claude.
7. **Doku:**
   - Handbuch, Abschnitt „Aufgaben“: Knopf, Kürzel, Aufgaben-Tab mit Claude;
   - Tabelle der Tastenkürzel;
   - Spezifikation;
   - Changelog.

## Akzeptanzkriterien

- [x] Kern-Tests (`test/workspace/`):
  - `openTasks` zweimal ergibt einen Tab;
  - Start im Aufgaben-Ordner, nie im Standardordner, mit dem neuen Startbefehl;
  - mit gemerkter Session der Startbefehl zum Fortsetzen;
  - Fortsetzen derselben Session nach Schliessen und Wiederöffnen und nach einem Neustart;
  - Session **ohne Prompt**, dann Neustart: neue Session statt eines gewöhnlichen Terminals;
  - Claude **beendet**, dann Tab geschlossen und wieder geöffnet: die gemerkte Session wird fortgesetzt;
  - neue Session mit `claude` im Tab wird gemerkt;
  - Schliessen ohne Rückfrage, nicht in „Zuletzt geschlossen“;
  - Umbenennen, Gruppieren, Verschieben in eine Gruppe und Duplizieren werden abgelehnt, der Tab bleibt unverändert;
  - ein MCP-Aufruf mit der Kennung des Aufgaben-Tabs und `claude.cwd` in einem Repository ergibt „Allgemein“;
  - ein MCP-Aufruf ergibt ein Ereignis `tasks` mit dem neuen Stand;
  - `tasksView` übersteht einen Neustart;
  - `state.json` mit dem Aufgaben-Tab wird vom Leser der älteren Version weiter gelesen.
- [x] Reine Tests (`test/renderer/`):
  - „Aufgaben öffnen“ in der Palette, ohne „Tab umbenennen“ und „Neue Gruppe“ bei aktivem Aufgaben-Tab;
  - `Ctrl+Shift+A` auch auf der Schweizer Tastatur;
  - das Rechtsklick-Menü des Aufgaben-Tabs ohne Umbenennen, Gruppen-Einträge und Duplizieren;
  - Knopf als Markup (`renderToStaticMarkup`).
- [x] Shell-Tests (`npm run test:shells`): Der neue Startbefehl startet den Starter ohne Argumente in jeder Shell, und ohne `THUB_STARTER` greift der Rückfall.
- [x] In der Test-App über CDP auf der eigenen Seite:
  - Für die Test-App ist der Ordner von `claude.exe` aus dem PATH genommen, oder das nachgemachte `claude` aus `test/shells/stub/` steht vorne. Sonst startet der Aufgaben-Tab das echte Claude mit der Konfiguration des Nutzers.
  - Knopf und `Ctrl+Shift+A` (als Befehl) öffnen den Tab.
  - Trennlinie ziehen (über CDP) ändert die Spalten des Terminals; der Inhalt bleibt.
  - Einklappen und Aufklappen.
  - Wechsel zu einem anderen Tab und zurück: Der Inhalt des Terminals ist noch da.
  - Bildschirmfotos hell und dunkel per `PrintWindow`.
- [x] Die bisherigen Tests laufen weiter, auch Tab-Leiste, Gruppen, Verbrauchsbalken und Lage der Hinweise.
- [x] Handbuch, Spezifikation und Changelog beschreiben das Verhalten (den Changelog ergänzt der Koordinator beim Zusammenführen).
- [x] Typecheck, `npm test`, `npm run test:shells` und der Build sind grün.

## Abnahme von Hand

- [ ] Erstes Öffnen des Aufgaben-Tabs: Claude fragt, ob es dem Aufgaben-Ordner vertraut. Danach lässt sich rechts erfassen.
- [ ] Trennlinie ziehen, Claude einklappen und aufklappen. Nach einem Neustart von THub ist alles wie vorher, und Claude setzt die Session fort.
- [ ] Aufgaben-Tab schliessen und mit `Ctrl+Shift+A` wieder öffnen: dieselbe Claude-Session.
- [ ] In Claude `/exit`, Tab schliessen, wieder öffnen: Claude setzt die letzte Session fort.
- [ ] Der Aufgaben-Tab lässt sich verschieben, aber nicht umbenennen, nicht duplizieren und nicht in eine Gruppe ziehen.
- [ ] Aussehen hell und dunkel.

## Hinweise

- **Ausserhalb dieses Tickets:**
  - die Übersicht, die Zahl am Knopf und die Listenfarben (Ticket 45);
  - Bearbeiten von Hand, „Nach Liste“, Filter und „Erledigte“ (Ticket 46).
- Arbeitet ein anderes Ticket gleichzeitig am Workspace-Kern (etwa 43), nacheinander zusammenführen.
- Die Spielregeln aus [`README.md`](README.md) gelten.
- Fundstellen:
  - Tab-Leiste und Menüs: `src/renderer/tabs/` (`TabBar.tsx`, `tabMenu.tsx`, `useTabDrag.ts`);
  - Titelleiste und Fenster: `src/renderer/App.tsx`;
  - Palette und Kürzel: `src/renderer/palette/paletteEntries.ts`, `src/renderer/shortcuts.ts`, `src/renderer/settings/ShortcutsDialog.tsx`;
  - Terminal: `src/renderer/terminal/TerminalArea.tsx` (Stapel und `ResizeObserver`), `src/renderer/terminal/TerminalView.ts`;
  - Fortsetzen: `src/main/workspace/resume.ts` (`sessionToResume`, `resumeCommand`), `claudeExit` in `src/main/workspace/workspace.ts`;
  - Zustand und Tabs: `src/main/workspace/schema.ts`, `src/main/workspace/workspace.ts`;
  - Leser der älteren Version: `test/workspace/fixtures/schema-0.3.1.ts`, benutzt in `test/workspace/groups.test.ts` und `test/workspace/usage.test.ts`.

## Hinweise aus der Umsetzung

- **Abweichungen vom Ticket:**
  - **Gescheitertes Fortsetzen:** Endet das Fortsetzen der gemerkten Session mit einem Fehler, ohne dass Claude sich gemeldet hat (dieselbe Regel wie für den Hinweis „Claude-Session konnte nicht fortgesetzt werden“), vergisst THub `tasksView.claude`. Das nächste Öffnen beginnt eine neue Session, statt jedes Mal wieder zu scheitern, etwa nachdem Claude alte Sessions aufgeräumt hat. In der Spezifikation ergänzt.
  - **Ordner:** Der Aufgaben-Tab startet immer im Aufgaben-Ordner, auch beim Fortsetzen; `tasksView.claude` kennt keinen Ordner. Startet der Nutzer im Tab nach `cd` ein Claude anderswo, merkt THub sich auch diese Session; ihr Fortsetzen im Aufgaben-Ordner scheitert dann einmal und wird vergessen (siehe oben). Gibt es den Aufgaben-Ordner nicht, startet die Shell im Benutzerordner, nie im Standardordner.
  - **Ohne Verlauf und ohne Ordner-Liste:** Der Aufgaben-Tab sichert nie einen Verlauf (auch nicht, solange darin nur die Shell läuft), und der Aufgaben-Ordner kommt weder beim Öffnen noch beim Schliessen unter die zuletzt benutzten Ordner.
  - **Neustart der Shell:** Nach `exit` und einer Taste startet nur die Shell neu, nicht Claude. Claude startet von selbst beim Öffnen, Wiederöffnen und nach einem Neustart von THub.
  - **Trennlinie:** Ausser mit der Maus lässt sie sich mit dem Fokus darauf mit den Pfeiltasten verschieben (5 %). Neben den Grenzen 0,15 bis 0,85 bleiben die Übersicht mindestens 220 px und Claude mindestens 280 px breit. Eingeklappt und aufgeklappt wird über einen Knopf rechts in der Kopfzeile der Übersicht; der eingeklappte Streifen zeigt senkrecht „Claude“.
  - **Grösse:** Statt der Ansicht wird die Karte mit dem Stapel schmaler. So genügt der bestehende Grössenbeobachter des Stapels, eine eigene Beobachtung der Ansicht braucht es nicht. Eingeklappt hat der Stapel keine Fläche (`display: none`); `TerminalView.fit` lässt die Grösse einer Ansicht ohne Fläche stehen, sonst bekäme die Shell zwei Spalten.
  - **Kürzel:** `Ctrl+Shift+A` steht in der Übersicht unter „Fenster“ und zählt nach dem erzeugten Buchstaben wie `Ctrl+Shift+Z`, also auch auf der französischen Tastatur.
  - **Listen-Zuordnung:** Die Ausnahme steht nach dem Zusammenführen mit Ticket 43 in `projectFolder` (`src/main/workspace/projectFolder.ts`): Ein Tab mit `special: 'tasks'` ergibt `null`, also „Allgemein“, wie ein unbekannter Tab; `ProjectTab` kennt dafür `special`. Der Kern-Test mit `claude.cwd` in einem Repository war vor dieser Zeile rot und ist es danach nicht mehr; dazu ein Fall in `test/workspace/taskListRules.test.ts`.
  - **README:** `Ctrl+Shift+A` in „Die wichtigsten Tastenkürzel“ und ein Punkt „Aufgaben über Claude“ unter „Was THub kann“. Den Changelog ergänzt der Koordinator.
- **Vertrag:**
  - **Gemeinsam** (`src/shared/types.ts`): `SpecialTab` (`'tasks'`), `TabSnapshot.special`, `TasksView` (`groupBy`, `filter`, `showDone`, `claudeWidth`, `claudeCollapsed`), `TASKS_CLAUDE_WIDTH` (0,15, 0,85, Standard 0,4), `TasksSnapshot` (`lists`, `tasks`, `reminderTime`, `view`), `WorkspaceSnapshot.tasks`, Ereignis `{ type: 'tasks', tasks }`, Befehle `{ type: 'openTasks' }` und `{ type: 'tasksViewChange', patch }`.
  - **Kern:** `Workspace.openTasks()` (liefert die Kennung) und `tasksViewChange(patch)`. In `schema.ts`: `PersistedTab.special`, `PersistedState.tasksView` (`PersistedTasksView` mit `claude: TasksClaudeSession`), `normalizeTasksView`, `applyTasksViewPatch`, `clampClaudeWidth`, `TASKS_TAB_NAME`. In `resume.ts`: `newSessionCommand(integration)`. `TaskCore` nimmt als viertes Argument einen Rückruf, den es nach jedem Speichern aufruft (nicht beim Laden); der Workspace-Kern meldet damit `tasks`. `tasks` kommt auch bei geänderter Ansicht und geänderter `reminderTime`, nicht bei Werkzeugen, die nur lesen.
  - **Oberfläche:** `src/renderer/tasks/` mit `TasksButton`, `TasksPanel`, `TasksSplitter` und `tasksLayout.ts` (`claudeWidthAt`, `MIN_OVERVIEW_PX`, `MIN_CLAUDE_PX`). `TerminalArea` nimmt `tasks: TasksLayout | null`. `useWorkspace` liefert `view.tasks` und `changeTasksView(patch)` (zeigt sofort, der Kern bestätigt mit `tasks`). Dazu die Aktion `openTasks` in `shortcuts.ts`, `openTasks()` in `commands.ts`, das Palettensymbol `tasks`, `DragEntry.solo`, `TabIcon` mit `special` und die Symbole `TasksIcon`, `PanelCloseIcon`, `PanelOpenIcon`.
- **Für Ticket 45:**
  - Die Fläche der Übersicht ist `TasksPanel` (`src/renderer/tasks/TasksPanel.tsx`): eine Karte `.tasks-panel` mit der Kopfzeile `.tasks-head` (Titel „Aufgaben“, rechts der Knopf zum Ein- und Aufklappen von Claude). Der Inhalt kommt unter die Kopfzeile; Filter, Umschalter und „Erledigte“ (Ticket 46) gehören links neben den Knopf.
  - Die Daten stehen in `App.tsx` unter `view.tasks` (`TasksSnapshot`), laufend nachgeführt über das Ereignis `tasks`. `TerminalArea` reicht bisher nur die Ansicht durch; für die Übersicht `lists`, `tasks` und `reminderTime` zusätzlich an `TasksPanel` geben, etwa über `TasksLayout`.
  - `TasksPanel` steht nur im DOM, solange der Aufgaben-Tab angezeigt wird. Was die Übersicht über einen Tab-Wechsel behalten soll (etwa aufgeklappte Zeilen), muss sie höher halten.
  - Die Zahl kommt in `TasksButton` (`active`, `onClick`, `onHover`); den Tooltip „Aufgaben (Ctrl+Shift+A)“ setzt `TabBar.tsx`.
- **Tests:** `test/workspace/tasksTab.test.ts` (25), `test/renderer/tasksTab.test.ts` (17), angepasst `test/renderer/paletteCommands.test.ts` und `test/renderer/shortcutOverview.test.ts` (neuer Befehl, neues Kürzel), nach dem Zusammenführen mit Ticket 43 ein Fall in `test/workspace/taskListRules.test.ts`. `npm test`: 1611 Tests in 72 Dateien (mit Ticket 43). `npm run test:shells`: 508 bestanden, 19 übersprungen; neu sind zwei Fälle je Shell im Block „Startbefehl“ (Starter ohne Argumente, Rückfall ohne `THUB_STARTER`). Ein Lauf unter Last brach einmal in zwei älteren Fällen von Ticket 42 ab (der Starter erreichte die nachgemachte Schnittstelle nicht rechtzeitig); die Wiederholung war grün.
- **In der App geprüft** (Testmodus, eigener Datenordner mit `cmd` als Standard-Shell, Ordner von `claude.exe` aus dem PATH genommen und ein eigenes `claude.cmd` vorne, das seine Argumente in eine Datei schreibt und bei jeder Änderung die Spalten ausgibt; CDP nur auf der eigenen Seite, `--disable-features=CalculateNativeWinOcclusion`, Bildschirmfotos per `PrintWindow`, harte Zeitgrenze, danach nur der eigene Prozessbaum beendet), 38 Prüfungen:
  - **Öffnen:** Der Knopf öffnet den Tab am Ende der Leiste, im Aufgaben-Ordner, mit Übersicht links, Trennlinie und Terminal rechts; der Knopf ist hervorgehoben, am Tab steht der Haken im Kreis. Claude startete über den Starter mit `--session-id <Kennung von THub> -n Aufgaben`; der Tab wurde ein Claude-Tab mit Verbrauchsbalken.
  - **Trennlinie:** Ziehen um 260 px nach links machte aus 54 Spalten 86 (Anteil 0,619, gespeichert), der Inhalt blieb.
  - **Einklappen und Aufklappen:** schmaler Streifen von 36 px, gespeichert; danach dieselben 86 Spalten ohne Grössenänderung dazwischen, Inhalt da, Fokus im Terminal.
  - **Tab-Wechsel:** Beim cmd-Tab verschwindet der Aufbau; `Ctrl+Shift+A` (als Tastendruck über CDP) und `openTasks` (als Befehl) springen zurück, der Inhalt ist da, es bleibt ein Aufgaben-Tab.
  - **Fester Tab:** `F2` und Doppelklick benennen nicht um; das Rechtsklick-Menü zeigt nur „Ordner im Explorer öffnen“, „Pfad kopieren“, „Schliessen“ und „Andere Tabs schliessen“. Über der Mitte eines Gruppen-Tabs wird dieser kein Ziel, und der Tab bleibt einzeln; an den linken Rand gezogen, steht er vor der Gruppe.
  - **Aufgaben:** Ein MCP-Aufruf an die Schnittstelle der Test-App mit der Kennung des Aufgaben-Tabs legte die Aufgabe in „Allgemein“ an; die Oberfläche bekam das Ereignis `tasks`.
  - **Hinweis:** Offene Punkte aus einem `Stop` für den sichtbaren Aufgaben-Tab erschienen über der Eingabe in der untersten Zeile, auf der Seite von Claude.
  - **Schliessen:** ohne Rückfrage, während Claude arbeitete; nicht in „Zuletzt geschlossen“. Wieder geöffnet startete der Starter mit `--resume <dieselbe Kennung>`.
  - **Neustart:** Geordnet beendet; `state.json` enthielt den Tab mit `special` und `tasksView.claude`. Nach dem Neustart war der Tab wieder da und aktiv, die Ansicht unverändert, und Claude setzte dieselbe Session fort.
  - **Bildschirmfotos** hell und dunkel, aufgeklappt und eingeklappt: Karten, Linie, Streifen und Knopf in beiden Designs lesbar.
