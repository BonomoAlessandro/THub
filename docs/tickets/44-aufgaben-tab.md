# 44 – Aufgaben-Tab mit Claude

Status: `ready-for-agent` · Typ: AFK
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

- [ ] Kern-Tests (`test/workspace/`):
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
- [ ] Reine Tests (`test/renderer/`):
  - „Aufgaben öffnen“ in der Palette, ohne „Tab umbenennen“ und „Neue Gruppe“ bei aktivem Aufgaben-Tab;
  - `Ctrl+Shift+A` auch auf der Schweizer Tastatur;
  - das Rechtsklick-Menü des Aufgaben-Tabs ohne Umbenennen, Gruppen-Einträge und Duplizieren;
  - Knopf als Markup (`renderToStaticMarkup`).
- [ ] Shell-Tests (`npm run test:shells`): Der neue Startbefehl startet den Starter ohne Argumente in jeder Shell, und ohne `THUB_STARTER` greift der Rückfall.
- [ ] In der Test-App über CDP auf der eigenen Seite:
  - Für die Test-App ist der Ordner von `claude.exe` aus dem PATH genommen, oder das nachgemachte `claude` aus `test/shells/stub/` steht vorne. Sonst startet der Aufgaben-Tab das echte Claude mit der Konfiguration des Nutzers.
  - Knopf und `Ctrl+Shift+A` (als Befehl) öffnen den Tab.
  - Trennlinie ziehen (über CDP) ändert die Spalten des Terminals; der Inhalt bleibt.
  - Einklappen und Aufklappen.
  - Wechsel zu einem anderen Tab und zurück: Der Inhalt des Terminals ist noch da.
  - Bildschirmfotos hell und dunkel per `PrintWindow`.
- [ ] Die bisherigen Tests laufen weiter, auch Tab-Leiste, Gruppen, Verbrauchsbalken und Lage der Hinweise.
- [ ] Handbuch, Spezifikation und Changelog beschreiben das Verhalten.
- [ ] Typecheck, `npm test`, `npm run test:shells` und der Build sind grün.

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
