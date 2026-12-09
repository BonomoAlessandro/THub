# 60 – Umbau: Die Oberfläche bekommt ihren Rechner hineingereicht

Status: `erledigt` · Typ: AFK
Blockiert durch: –
Herkunft: Spezifikation „Fernsteuerung zwischen Rechnern“ vom 2026-12-07, Vorarbeit für den Umschalter.
Spezifikation: [fernsteuerung.md](../specs/fernsteuerung.md), „Oberfläche“ → „Quelle statt globaler Schnittstelle“, „Zwei Arbeitsflächen“, „Immer vom eigenen Rechner“

## Ziel

Heute greift fast jedes Modul der Oberfläche direkt auf `window.thub` zu. Damit kann sie nur den einen, eigenen Rechner zeigen. Nach diesem Umbau bekommt alles, was Tabs zeigt oder bedient, seinen Rechner hineingereicht. Es gibt weiterhin nur einen Rechner, und für den Nutzer ändert sich nichts. Ticket 65 setzt danach einen zweiten ein, ohne diese Module noch einmal anzufassen.

## Was gebaut wird

1. **Schnittstelle eines Rechners** (Typ in `src/shared/`): was eine Tab-Oberfläche vom Rechner braucht, also Schnappschuss, Ereignisse, Befehle, zuletzt benutzte Ordner und zuletzt geschlossene Tabs. Dazu Angaben über den Rechner: Kennung, Name, eigener oder entfernter. `window.thub` erfüllt sie für den eigenen Rechner; seine Kennung und sein Name („Dieser Rechner“) sind vorerst feste Werte in der Oberfläche.
2. **Schnittstelle des eigenen Rechners**, getrennt davon: Zwischenablage, Links öffnen, Ordner-Dialog, Explorer, Version, Design. Sie gehört immer zum Rechner, an dem man sitzt.
3. **Welche Module den Rechner bekommen:** Tab-Leiste samt Menüs für Tab, Gruppe und neuen Tab, Befehle und Tastenkürzel zu Tabs, die Tab-Einträge der Befehlspalette, Terminal-Fläche und Terminal-Ansicht, Verbrauchsbalken, die Hinweise zu Tabs und die Rückfrage vor dem Schliessen.
4. **Welche beim eigenen Rechner bleiben:** Einstellungen, Aufgaben samt Erinnerungen und Kurzmeldung, Wachhalten, Design, Schriftgrösse, Version.
5. **Zustand pro Rechner:** Der Hook, der die Anzeige mit dem Kern im Gleichstand hält, arbeitet für einen hineingereichten Rechner. Das Verzeichnis der Terminal-Ansichten gilt pro Rechner, damit gleiche Tab-Kennungen zweier Rechner sich nie treffen.
6. **Fenster-Meldungen** (Vordergrund, sichtbar) gehen an den eigenen Rechner wie heute; die Stelle ist so gebaut, dass später auch ein entfernter sie bekommt.
7. **Doku:** `docs/entwicklung.md` (Aufbau der Oberfläche: welche Schnittstelle wozu).

## Akzeptanzkriterien

- [x] In den Modulen aus Punkt 3 kommt `window.thub` nicht mehr vor. Ein Test prüft das an den Quelldateien, damit es so bleibt.
- [x] Die bisherigen Tests laufen weiter. Geändert sind daran nur die Stellen, an denen eine Schnittstelle hineingereicht statt global nachgemacht wird; keine Erwartung ändert sich.
- [x] Ein Test mit zwei nachgemachten Rechnern nebeneinander: Ein Befehl aus dem Tab-Menü, der Palette und einem Tastenkürzel geht an den Rechner, dessen Tabs gezeigt werden, und nur an ihn.
- [x] Zwei Ansichten mit derselben Tab-Kennung auf verschiedenen Rechnern bekommen nur die Ausgabe ihres Rechners.
- [x] In der Test-App über CDP, vor und nach dem Umbau gleich: Tab öffnen, umbenennen, gruppieren, verschieben, schliessen mit Rückfrage, wieder öffnen; Palette; Schriftgrösse; Aufgaben-Tab; Verbrauchsbalken eines Claude-Tabs; Neustart mit wiederhergestelltem Verlauf.
- [x] Die Kanäle zwischen Hauptprozess und Oberfläche und das Verhalten des Workspace-Kerns sind unverändert.
- [x] Typecheck, `npm test` und der Build sind grün.

## Abnahme von Hand

Keine eigene; THub verhält sich wie vorher.

## Hinweise

- **Ausserhalb dieses Tickets:** ein zweiter Rechner, Umschalter, jede sichtbare Änderung; der Workspace-Kern (61).
- Keine Gelegenheit für andere Umbauten. Je kleiner der Unterschied, desto leichter das Review.
- Das laufende Ticket 58 ändert dieselbe Terminal-Fläche; nacheinander zusammenführen.
- Fundstellen:
  - `const api = window.thub` in `src/renderer/`: `commands.ts`, `useWorkspace.ts`, `theme.ts`, `palette/Palette.tsx`, `palette/paletteEntries.ts`, `tabs/TabBar.tsx`, `tabs/tabMenu.tsx`, `tabs/groupMenu.tsx`, `tabs/newTabMenu.tsx`, `terminal/TerminalArea.tsx`, `terminal/TerminalView.ts`, `toasts/Toasts.tsx`, `toasts/ReminderCards.tsx`, `toasts/TaskCapturedNotes.tsx`, `usage/UsageBar.tsx`, `settings/`;
  - Verzeichnis der Ansichten: `src/renderer/terminal/terminalViews.ts`;
  - Typen: `THubApi` in `src/shared/types.ts`, Preload `src/preload/preload.ts`;
  - Tests, die `window.thub` nachmachen: `test/renderer/` (etwa `paletteCommands.test.ts`).

## Hinweise aus der Umsetzung

- **Zwei Schnittstellen** in `src/shared/types.ts`:
  - `ComputerApi` (Schnappschuss, Ereignisse, Befehle, zuletzt benutzte Ordner, geschlossene Tabs) und `Computer` mit `id`, `name` und `remote` dazu;
  - `OwnComputerApi` (Zwischenablage, Links, Ordner-Dialog, Explorer, Version, Design).

  `THubApi` ist beides zusammen; Preload, Kanäle und Workspace-Kern sind unverändert. Den eigenen Rechner baut `src/renderer/ownComputer.ts`: `ownComputer` mit der Kennung `own` und dem Namen „Dieser Rechner“, dazu `ownApi`. Beide lesen `window.thub` erst beim Aufruf, deshalb laden Module mit hineingereichtem Rechner auch ohne Fenster.
- **Wer den Rechner bekommt:**
  - Die Befehle zu Tabs in `commands.ts` nehmen ihn als ersten Parameter, ebenso die Menüs (`tabMenuEntries`, `groupListEntries`, `groupMenuEntries`, `newTabMenuEntries`) und `folderGroups`/`closedGroups` der Palette.
  - `UiActions` und `PaletteContext` tragen ihn; `TabBar`, `TerminalArea`, `UsageBar` (samt `AccountSwitcher`) und `Toasts` haben ihn als Prop, `TerminalView` im Konstruktor. Die Rückfrage vor dem Schliessen beantwortet `useWorkspace` beim Rechner, von dem sie kam.
  - Immer an den eigenen Rechner gehen Schriftgrösse (auch über Kürzel und Mausrad), Aufgaben, Wachhalten, Standardordner, Version, „Pfad kopieren“, „Ordner im Explorer öffnen“ sowie Zwischenablage und Links im Terminal.
  - In `Toasts.tsx` bekommen nur die Hinweise zu Tabs (`ToastCard`, `ClaudeErrorToastCard`) den Rechner. Der Fehler beim Wachhalten, die unlesbare Aufgaben-Datei, Meldungen zu den Konten und „gelöscht“ gehen an den eigenen.
  - Einstellungen, Erinnerungen, Kurzmeldung und Design benutzen `window.thub` weiter direkt.
- **Zustand pro Rechner:**
  - `terminalViews(computer)` liefert das Verzeichnis eines Rechners, `allTerminalViews()` alle für ein neues Design. Auch die Meldung an die Hinweise, dass sich ein Terminal geändert hat, nennt den Rechner.
  - Ausgabe, Ende, Hinweis und Verlauf gibt `useWorkspace` jetzt über `deliverToTerminals(computer, event)` in `terminalViews.ts` weiter. Ohne diese Funktion liesse sich ohne DOM nicht prüfen, dass zwei Ansichten mit derselben Kennung nur die Ausgabe ihres Rechners bekommen.
  - **Kleine Erweiterung:** Der Verbrauchsbalken merkt sich je Rechner und Konto, welche Anmeldestände er schon geholt hat, vorher nur je Konto. Sonst hätte das Konto `standard` eines entfernten Rechners das gleichnamige eigene unterdrückt; es ist dieselbe Frage wie beim Verzeichnis der Ansichten.
- **Fenster-Meldungen:** Die Effekte für Vordergrund und Sichtbarkeit stehen jetzt in `useWindowReports(computer)`, das `App.tsx` mit dem eigenen Rechner aufruft. Ticket 67 kann es für einen entfernten Rechner aufrufen und dort die Bedingung „zeigt diesen Rechner“ ergänzen.
- **Für Ticket 65:** `Computer.loadSnapshot` liefert vorerst einen ganzen `WorkspaceSnapshot`. Was ein entfernter Rechner davon füllt (ohne Aufgaben, Einstellungen und eigene Hinweise), entscheidet 65; `App.tsx` reicht bis dahin überall `ownComputer` hinein.
- **Nebenänderungen für den Test:** Zwei Kommentare (`clipboardKeys.ts`, `mouse.ts`) nannten `window.thub` beim Namen und sagen jetzt „ohne Schnittstelle zum Hauptprozess“. Der verirrte Kommentar „Die API, die der Preload-Skript …“ über `AppInfo` steht jetzt bei `THubApi`.
- **Tests:**
  - Neu sind `test/renderer/computers.test.ts` (17 Tests) und der nachgemachte Rechner `test/support/fakeComputer.ts`.
  - Angepasst nur, wo der Rechner jetzt hineingereicht wird: `paletteCommands`, `groupEntries`, `tasksTab`, `clipboardKeys`, `claudeError` und `accountBar` geben einen nachgemachten Rechner mit, der in dasselbe `sent` schreibt wie `window.thub`. Keine Erwartung hat sich geändert.
  - Typecheck und Build grün; `npm test` 2345 Tests in 98 Dateien (vorher 2328 in 97).
- **Test-App über CDP** (Aufbau in `docs/entwicklung.md`, „Oberfläche mit Rechner prüfen“): ein Skript mit 18 Schritten, einmal auf dem Stand vor dem Umbau (3b12277), einmal danach. Beide Läufe 18 von 18, die Berichte ohne Unterschied, keine Fehler in Konsole und Ausgabe. Geprüft:
  - Tab öffnen über `+`, `Ctrl+Shift+T` und „Ordner wählen …“; umbenennen mit F2 und über das Menü;
  - neue Gruppe mit Umbenennen, ein zweiter Tab hinein, Liste der Gruppe; verschieben per Ziehen;
  - „Pfad kopieren“ und `Ctrl+Shift+V`; einen Tab mit laufendem `ping` schliessen (Rückfrage abbrechen, dann schliessen) und mit `Ctrl+Shift+Z` wieder öffnen;
  - Palette: Einträge, Tab wählen, „Zuletzt geschlossen“, „Neues Terminal in …“, „Tab schliessen“; dazu `Ctrl+Tab`, `Ctrl+Shift+Tab` und `Ctrl+1`;
  - Schriftgrösse mit `Ctrl++`, Mausrad und `Ctrl+0`; Aufgaben-Tab mit Übersicht und nachgemachtem Claude;
  - Verbrauchsbalken eines Claude-Tabs („Haiku 5.5 · medium“, Session, Kosten, Woche), der Hinweis „fertig“ und ein Klick darauf;
  - Neustart: gleiche Tabs und Gruppe, der Verlauf im aktiven Tab wiederhergestellt, der pausierte Claude-Tab setzt beim Anzeigen seine Session fort.
- **Beobachtung beim Prüfen:** Wird die Test-App über CDP mit `window.close()` beendet, sichert sie beim Beenden keinen Verlauf, vor und nach dem Umbau gleich. Das Skript wartet deshalb auf die regelmässige Sicherung alle 30 Sekunden. Beendet wie mit `×` (`WM_CLOSE` an das eigene Testfenster, ohne Fokuswechsel) sichert sie ihn; das Schliessen durch den Nutzer ist also nicht betroffen. Beides steht in `docs/entwicklung.md`.
