# 65 – Umschalter und Tabs eines entfernten Rechners

Status: `erledigt` (2026-12-09) · Typ: AFK
Blockiert durch: 60, 64
Herkunft: Spezifikation „Fernsteuerung zwischen Rechnern“ vom 2026-12-07.
Spezifikation: [fernsteuerung.md](../specs/fernsteuerung.md), User Stories 30 bis 36, 38 bis 40, 42 bis 45, 71, 73 und 74; Abschnitte „Was der Gast bekommt und darf“ (Zustand), „Verbindung“, „Oberfläche“ (Umschalter, Farbe, Zwei Arbeitsflächen, Immer vom eigenen Rechner, Kürzel, Unterbrochen)

## Ziel

Links in der Titelleiste wechsle ich zum entfernten Rechner und sehe dessen Tabs, Gruppen, Status und Verbrauch live. Den Inhalt der Terminals bringt Ticket 66, das Bedienen Ticket 67; bis dahin steht in der Terminal-Fläche ein Platzhalter, und die Tabs sind nur zum Ansehen.

```
┌──────────────────────────────────────────────────────────────────────────┐
│ [Zuhause ▾]  ✳ projekt ●   build   Gruppe ▾           ☑ 3  ☕  ⚙  ─ ☐ ✕  │  ← eigene Farbe
├──────────────────────────────┬───────────────────────────────────────────┤
│   Dieser Rechner · 1 fertig  │                                           │
│ ✓ ● Zuhause · 1 wartet       │                                           │
│   ○ Büro · nicht erreichbar  │                                           │
└──────────────────────────────┴───────────────────────────────────────────┘
```

## Was gebaut wird

1. **Gastgeber-Seite:** Sie abonniert den Workspace-Kern und schickt jedem Gast den erlaubten Zustand, als Aufzählung des Erlaubten und nicht als Liste von Verbotenem:
   - Tabs und Gruppen ohne den Aufgaben-Tab, aktiver Tab, Shells und Standard-Shell;
   - Verbrauch, dazu Namen und Anmeldestand der Konten, soweit der Verbrauchsbalken sie braucht.
   - Aktiver Tab ist der gemeinsame aus dem Kern. Liegt Ticket 61 noch nicht auf `main`, gilt bei angezeigtem Aufgaben-Tab der zuletzt aktive andere.
   - Änderungen gehen gebündelt, höchstens alle 250 ms, und nur, wenn sich für den Gast etwas ändert.
2. **Gast-Seite:** Sie hält den Stand jedes verbundenen Rechners, auch im Hintergrund, und bietet der Oberfläche die Schnittstelle eines Rechners aus Ticket 60. Befehle nimmt sie noch keine an. Nach einem Abbruch ersetzt der neue Stand den alten vollständig.
3. **Kanäle** zwischen Hauptprozess und Oberfläche für entfernte Rechner: Liste der Rechner mit Zustand, Schnappschuss und Ereignisse eines Rechners.
4. **Umschalter** ganz links in der Titelleiste, nur wenn „Diese Rechner kann ich steuern“ nicht leer ist. Menü: eigener Rechner, dann die anderen nach Name, mit Zustand und „2 fertig“ bzw. „1 wartet“ aus dem Status ihrer Tabs; wählbar ist nur ein erreichbarer. Alle anderen (nicht erreichbar, nicht freigegeben, Update nötig, nicht mehr gekoppelt) sind gedämpft und nennen den Grund, „Update nötig“ auch den Rechner. Der Knopf selbst trägt einen Punkt, wenn ein anderer Rechner etwas Fertiges oder Wartendes hat.
5. **Umschalten** über Menü, `Ctrl+Shift+R` und die Befehlspalette („Zu Zuhause wechseln“). Das Kürzel zählt nach dem erzeugten Buchstaben und steht in der Übersicht unter „Fenster“; bei genau einem steuerbaren und erreichbaren Rechner wechselt es hin und her, sonst öffnet es das Menü; ohne steuerbaren Rechner geht die Taste ans Terminal. Ohne Freischaltung (Ticket 62) gibt es weder Kürzel noch Eintrag in Übersicht und Palette. Im Entwicklungsstart bekommt „Neu laden erzwingen“ im Menü ein anderes Kürzel, weil Electron ihm `Ctrl+Shift+R` gibt. THub startet immer mit dem eigenen Rechner.
6. **Zwei Arbeitsflächen:** Die Fläche des eigenen Rechners bleibt beim Umschalten bestehen und wird nur verdeckt; ihre Ansichten behalten Inhalt und Grösse und bekommen weiter Ausgabe. Für den eigenen Kern gilt dann kein eigener Tab als angeschaut.
7. **Farbe:** eigene Design-Variablen für die Titelleiste eines entfernten Rechners, hell und dunkel, auch hinter den Fensterknöpfen von Windows.
8. **Immer vom eigenen Rechner:** Aufgaben-Knopf mit Zahl, Wachhalten, Symbol der Freigabe, Zahnrad, Design, Schriftgrösse. Der Aufgaben-Knopf und `Ctrl+Shift+A` schalten zurück und öffnen den eigenen Aufgaben-Tab; ebenso „Öffnen“ an einer eigenen Erinnerung und ein Klick auf einen eigenen Hinweis.
9. **Nur ansehen:** Tabs des entfernten Rechners lassen sich noch nicht wählen, verschieben oder schliessen. Das Rechtsklick-Menü hat nur „Pfad kopieren“. Tastenkürzel und Palette zeigen und tun nichts, was Tabs ändert; was den eigenen Rechner betrifft, geht.
10. **Unterbrochen:** Bricht die Verbindung des angezeigten Rechners ab, bleibt sein letzter Stand stehen, blass und gesperrt, mit „Verbindung unterbrochen, wird neu aufgebaut“; danach kommt der aktuelle Stand. Endet sie, weil er nicht mehr freigegeben oder gekoppelt ist, steht stattdessen das, mit einem Knopf „Zu diesem Rechner zurück“.
11. **Doku:** `docs/entwicklung.md` (Gastgeber-Seite, Gast-Seite, Arbeitsflächen).

## Akzeptanzkriterien

- [x] Tests mit zwei Rechnern:
  - Der Gast sieht Tabs, Gruppen, Namen, Status, aktiven Tab und Verbrauch und jede Änderung daran;
  - was den Gast erreicht, enthält nie Aufgaben, Listen, Erinnerungen, Einstellungen, Regeln der Konten, den Aufgaben-Tab oder Token der lokalen Schnittstelle. Geprüft an allem, was über die Sitzung geht, mit auffälligen Werten in jedem dieser Felder;
  - Aufgaben-Tab aktiv: Der Gast behält den vorigen Tab;
  - viele Änderungen kurz nacheinander ergeben wenige Nachrichten, der letzte Stand stimmt;
  - Abbruch und Verbinden: Stand wie beim Gastgeber, auch wenn inzwischen Tabs geschlossen wurden;
  - nach dem Aufwachen ist der Stand wieder aktuell;
  - ein Befehl des Gasts zu einem Tab ändert beim Gastgeber nichts.
- [x] Reine Tests und Markup: Umschalter in jedem Zustand und mit Zählung, kein Umschalter ohne steuerbaren Rechner, Kürzel auf der Schweizer Tastatur mit null, einem erreichbaren, einem nicht erreichbaren und zwei Rechnern und ohne Freischaltung, Palette, Rechtsklick-Menü nur mit „Pfad kopieren“, Anzeige bei Unterbruch und bei entzogener Freigabe.
- [x] Design-Variablen: Kontrast der Schrift in der Titelleiste eines entfernten Rechners hell und dunkel mindestens 4,5 : 1; die Farbe ist keine der Statusfarben.
- [x] Zwei Test-Apps über CDP: umschalten und zurück; die eigenen Terminals haben danach denselben Inhalt, dieselben Spalten und Zeilen; ein Claude-Tab auf dem anderen Rechner wechselt sichtbar den Status; Aufgaben-Knopf schaltet zurück; Vermittler beenden und starten. Bildschirmfotos hell und dunkel.
- [x] Die bisherigen Tests laufen weiter. Typecheck, `npm test` und der Build sind grün.

## Abnahme von Hand

- [ ] Aussehen der Titelleiste bei einem entfernten Rechner, hell und dunkel (gesammelt in Ticket 72).

## Hinweise

- **Ausserhalb dieses Tickets:** Ausgabe der Terminals (66), Tabs bedienen (67), entfernte Hinweise (69), „Wach halten“ im Menü des Umschalters (70).
- Die Titelleiste ist eine Zieh-Fläche mit eigenen Regeln für offene Menüs (Ticket 39) und begrenzter Breite für die Tabs (Ticket 26); der Umschalter darf beides nicht stören.
- Fundstellen: `src/renderer/tabs/TabBar.tsx`, `src/renderer/popup/Menu.tsx`, `menuOpenMark.ts`, `src/renderer/shortcuts.ts`, `src/renderer/palette/paletteEntries.ts`, `src/renderer/styles/tokens.css`; Fensterknöpfe `windowChrome` in `src/main/theme.ts`; Entwicklungsmenü `src/main/devMenu.ts`; „angeschaut“ `isVisible` und `markShownTabSeen` im Workspace-Kern; `snapshot`, `subscribe`, `emit` im Workspace-Kern.

## Hinweise aus der Umsetzung

- **Aufbau** (Einzelheiten in `docs/entwicklung.md`, „Fernsteuerung“ → „Gastgeber- und Gast-Seite“ und „Renderer“ → „Umschalter und zwei Arbeitsflächen“):
  - Hauptprozess, ohne Electron in `src/main/remote/`: `guestState.ts` (was ein Gast bekommt, als Aufzählung des Erlaubten, dazu das Lesen beim Gast), `hostSide.ts` (Gastgeber-Seite), `guestSide.ts` (Gast-Seite), `remoteSides.ts` (beide an Kern und Fernsteuerung angeschlossen, in `main.ts` wie im Test-Gerüst). Der Workspace-Kern ist unverändert; die Gastgeber-Seite liest ihn über `snapshot` und `subscribe`. Einen Gast als Seite anmelden (`connectGuest`) bleibt Ticket 67.
  - Kanäle `computers:view`, `computers:event`, `computer:snapshot`, `computer:event` und `window:shows-remote`; Typen in `src/shared/remoteComputers.ts` und `types.ts`.
  - Oberfläche in eigenen Dateien unter `src/renderer/remote/` (`switcher.ts`, `ComputerSwitcher.tsx`, `RemoteArea.tsx`, `remoteComputer.ts`, `useComputers.ts`) und `styles/remoteTabs.css`; an bestehenden Dateien vor allem `App.tsx`, dazu je einige Zeilen in `TabBar.tsx`, `Tab.tsx`, `tabMenu.tsx`, `commands.ts`, `shortcuts.ts`, `paletteEntries.ts`, `UsageBar.tsx`, `TerminalArea.tsx`, `Menu.tsx`, `useWorkspace.ts`.
- **Schnappschuss eines Rechners** (die Frage aus Ticket 60): `ComputerApi.loadSnapshot` liefert jetzt einen `ComputerSnapshot` (Tabs, Gruppen, aktiver und gemeinsamer Tab, Steuerung, Shells, Standard-Shell, Verbrauch, Anmeldestand und aus den Einstellungen nur `claudeAccounts`); `WorkspaceSnapshot` erweitert ihn um Einstellungen, Benutzerordner, Hinweise und Aufgaben und ist in seinen Feldern unverändert. `onEvent` liefert `ComputerEvent`: die Ereignisse des Kerns oder, beim entfernten Rechner, `snapshot` mit dem ganzen neuen Stand. Der eigene Rechner hat den Typ `OwnComputer` (`ownComputer.ts`), dem `useWorkspace` folgt; einem entfernten folgt `useComputerView`.
- **Entscheidungen, die das Ticket offenliess:**
  - **Ganzer Stand statt einzelner Ereignisse:** Die Gastgeber-Seite schickt bei jeder Änderung den ganzen erlaubten Stand (Nachricht `state`), die Gast-Seite ersetzt den alten damit. So ist er nach einem Abbruch ohne Weiteres vollständig. Sparsamer übertragen bleibt Ticket 71.
  - **Bündeln:** Die erste Änderung nach einer ruhigen Zeit geht mit einem Zeitgeber von 0 ms (alles aus derselben Handlung kommt mit), jede weitere frühestens 250 ms nach dem letzten Versand; ein Gast bekommt nur, was anders ist als sein letzter Stand. Eine neue Sitzung bekommt den Stand sofort.
  - **Konten:** Namen und Anmeldestand mit E-Mail-Adresse und Organisation, weil Tooltip und Auswahl des Verbrauchsbalkens sie zeigen. Nicht: Regeln, Standard-Konto, Erstellungszeit, Zähler. Die Gast-Seite füllt `ClaudeAccountSettings` dafür mit leeren Regeln.
  - **Wer steuert** steht im Stand (die Spezifikation zählt es auf); die Oberfläche braucht es erst ab Ticket 67.
  - **Zählung:** „fertig“ ist der Status `finished`, „wartet“ `waiting`; ein API-Fehler zählt nicht mit. Für entfernte Rechner nur aus einem aktuellen Stand, sonst null. Beim eigenen Rechner zählt der Aufgaben-Tab mit.
  - **Name des eigenen Rechners** im Umschalter und Menü ist „Dieser Rechner“ (wie `ownComputer.name`), nicht der Name aus dem Bereich „Fernsteuerung“. Zurück geht es in der Palette mit „Zu diesem Rechner wechseln“.
  - **Unterbrochen oder beendet:** Beendet (mit „Zu diesem Rechner zurück“) heisst nicht mehr freigegeben, nicht mehr gekoppelt (auch hier entfernt) und Update nötig, weil es dann nicht von selbst weitergeht. Unterbrochen gilt auch, solange ein wieder erreichbarer Rechner seinen neuen Stand noch nicht geschickt hat. Platzhalter und Meldung stehen untereinander; Ticket 66 legt die Meldung über das blasse Bild.
  - **Nur ansehen im Einzelnen:** Klick, Doppelklick, Ziehen, `×` und mittlere Maustaste an einem entfernten Tab tun nichts, ebenso Klick und Rechtsklick am Gruppen-Tab; `+` und der Pfeil daneben sind gesperrt. Kürzel, die Tabs ändern, und Einfügen tun nichts (`worksViewOnly`); die Palette zeigt die entfernten Tabs nicht, weil Wählen einen Tab ändert. Der Kontoname im Verbrauchsbalken hat keine Auswahl.
  - **Eigene Hinweise** bleiben stehen, während ein entfernter Rechner gezeigt wird (Hinweise anderer Rechner bringt Ticket 69). Was einen eigenen Tab zeigt, schaltet zurück (`showsOwnTab`): Klick auf einen Hinweis, „Öffnen“ an einer Erinnerung, „Aufgaben öffnen“; dazu ein Klick auf die Kurzmeldung „Aufgabe erfasst“.
  - **Verdeckt** heisst `display: none`: Ohne Fläche ändert `TerminalView.fit` nichts, die Shells behalten ihre Grösse. Eine neue Schriftgrösse in dieser Zeit übernehmen die Ansichten beim Zurückschalten.
  - **`Ctrl+Shift+R`** mit genau einem erreichbaren Rechner, während ein anderer (unterbrochener) gezeigt wird: zurück zum eigenen.
  - **Menü der Entwicklungsversion:** `DEV_MENU` bleibt das Menü ohne Fernsteuerung (der bestehende Test, dass kein Eintrag ein eigenes Kürzel hat, bleibt unverändert); `devMenu(true)` gibt „Neu laden erzwingen“ `Ctrl+Shift+F5`, und `main.ts` nimmt `devMenu(REMOTE)`.
  - **Farbe:** Petrol, `--titlebar-remote` dunkel `#0d3436`, hell `#cfeee9`. Gemessen: `--text` 11,4 bzw. 14,0 : 1, `--text-muted` 5,3 bzw. 5,4 : 1, die Schrift eines inaktiven Tabs 5,6 bzw. 4,9 : 1; zu jeder Statusfarbe ΔE (CIELAB) über 25.
- **Abweichungen:** keine vom Ticket. Der Satz „Liegt Ticket 61 noch nicht auf `main` …“ entfällt, weil 61 auf `fernsteuerung` liegt; aktiv ist der gemeinsame Tab des Kerns. Kein bestehender Test ist geändert; erweitert sind nur die Test-Gerüste (`remoteNetwork.ts`: beide Seiten an jedem Rechner, Option `api`; `harness.ts`: `startTestApi`).
- **Tests:** neu `test/remote/remoteTabs.test.ts` (15, zwei und drei Rechner), `test/remote/guestState.test.ts` (7), `test/renderer/remoteTabs.test.ts` (22), `test/main/remoteChrome.test.ts` (8). Mit absichtlich eingebauten Fehlern geprüft: Aufgaben-Tab nicht herausgefiltert, Einstellungen im Stand und Bündeln ohne Abstand fallen jeweils auf. `npm test`: 124 Dateien, 2954 Tests (vorher 120 und 2902); Typecheck, `npm run test:relay` (38 Tests) und `npm run build` grün. `npm run test:shells` ist nicht gelaufen: Das Ticket ändert an Shells, Starter und Kern nichts.
- **Zwei Test-Apps über CDP gegen `relay:dev`** (`THUB_TEST_HIDDEN=1`, eigene Datenordner im Temp-Ordner, Debug-Ports von Windows vergeben, `--disable-features=CalculateNativeWinOcclusion`, das nachgemachte `claude` vorne im PATH, der Ordner des echten heraus; gekoppelt wie in Ticket 64):
  - Umschalter „Dieser Rechner“, Menü „Dieser Rechner ✓“ und „Zuhause · erreichbar“; gewählt: Titelleiste in Petrol, die Tabs von Zuhause (samt Gruppe „Kunde“) ohne `×`, `+` gesperrt, der aktive wie bei Zuhause, die eigene Fläche verdeckt mit ihrer Ansicht, der Platzhalter. Rechtsklick auf einen entfernten Tab: nur „Pfad kopieren“; ein Klick ändert bei Zuhause nichts.
  - Claude im Hintergrund von Zuhause (über `/claude/launch` und Hooks an dessen Schnittstelle): beim Notebook ruhend, arbeitet, fertig; als aktiver Tab von Zuhause der Verbrauchsbalken mit „Haiku 5.5 · medium“.
  - `Ctrl+Shift+R` zurück: das eigene cmd-Terminal mit demselben Text, denselben 43 Zeilen, `mode con` 142 Spalten, dieselbe Fläche; am Knopf der grüne Punkt für das Fertige auf Zuhause. Ein `ping` im eigenen Tab, gestartet während Zuhause gezeigt wird, steht danach mit allen vier Antworten da, Spalten und Zeilen unverändert.
  - Angeschaut: Ein eigener Claude-Tab, aktiv und mit Fenster im Vordergrund (`Emulation.setFocusEmulationEnabled`), wird fertig, während Zuhause gezeigt wird: Status `finished` und Punkt am Knopf; zurück beim eigenen ist er angeschaut.
  - Aufgaben-Knopf bei Zuhause: zurück zum eigenen Rechner und dessen Aufgaben-Tab. Vermittler beendet: nach wenigen Sekunden „Verbindung unterbrochen, wird neu aufgebaut“, die Tabs blass; Zuhause benennt währenddessen einen Tab um; Vermittler mit demselben Port und Schlüssel neu: aktuell, mit dem neuen Namen. Freigabe aus: „Zuhause ist nicht mehr freigegeben.“ mit „Zu diesem Rechner zurück“, der Knopf schaltet zurück.
  - Fensterknöpfe per `PrintWindow`: hinter ihnen `#cfeee9` bzw. dunkel `#0d3436` bei Zuhause, `#f3f3f6` beim eigenen. Neu geladen: wieder der eigene Rechner. Eine dritte Test-App mit `THUB_TEST_REMOTE=0`: `loadComputers()` liefert `null`, kein Umschalter, kein Bereich „Fernsteuerung“, kein „Rechner wechseln“ in der Übersicht. In keiner Ausgabe ein Fehler.
  - Bildschirmfotos hell und dunkel (Umschalter und Menü, entfernte Tabs, Claude arbeitet und fertig, Verbrauchsbalken, Punkt am Knopf, unterbrochen, nicht freigegeben, Fensterknöpfe). Sie zeigen keine Pfade mit Benutzernamen (Ordner `C:\`), sind aber nicht eingecheckt.
- **Beobachtungen beim Prüfen:** „Abbrechen“ des Koppelns am Gastgeber, bevor er `saved` hat, nimmt den Gast wieder heraus („„Notebook“ hat nicht gespeichert“), wie in Ticket 64 vorgesehen; ein Skript muss auf `done` an beiden Rechnern warten. Zufällige Debug-Ports können in einem von Windows reservierten Bereich liegen; dann starten die Entwicklerwerkzeuge nicht. Beides steht in `docs/entwicklung.md`.
- **Für die nächsten Tickets:**
  - 66: Die Fläche eines entfernten Rechners ist `RemoteArea.tsx`; der Platzhalter macht dort der Ansicht Platz. `useComputerView` gibt Ereignisse zum Terminal schon an `deliverToTerminals` weiter. Die Gast-Seite nimmt bisher nur `state`-Nachrichten, die Gastgeber-Seite übergeht alles, was ein Gast schickt.
  - 67: `remoteComputer.ts` schickt keine Befehle (`send` tut nichts), `loadRecentDirs` und `loadClosedTabs` liefern nichts. Das nur Ansehen hängt an einem Schalter (`viewOnly` an `TabBar`, `UiActions`, `PaletteContext`, `UsageBar`, `tabMenuEntries`), der für das Zuschauen beider Richtungen taugt. `useWindowReports(computer, shown)` meldet einem entfernten Rechner noch nichts.
  - 69: Die Hinweise zeigen nur die eigenen; ein Klick schaltet zurück.

### Review (2026-12-09)

Das Review (`/code-review`, Stufe high, über `67503fe` bis zu diesem Zweig) fand vier Befunde; alle sind berechtigt und eingearbeitet.

- **Windows-Benachrichtigung schaltete nicht zurück:** Ein Klick auf die Benachrichtigung einer Erinnerung öffnete beim eigenen Rechner den Aufgaben-Tab, die Oberfläche blieb aber beim entfernten. Jetzt schaltet sie bei jedem Ereignis `showTask` des eigenen Kerns zurück, und allgemein, wenn der Kern das Fenster nach vorne holt: Sein Port Fenster (`frontForOwn` in `src/main/ownWindow.ts`) meldet der Oberfläche zuerst `window:show-own` (`ownApi.onShowOwn`), dann kommt das Fenster nach vorne. Andere Wege, auf denen der Hauptprozess das Fenster für einen Tab nach vorne holt, gibt es bisher nicht; ein späterer nimmt denselben Port. Tests: `test/main/ownWindow.test.ts` (Reihenfolge; der Kern holt das Fenster beim Klick auf die Benachrichtigung nach vorne und meldet `showTask`). Den Klick selbst gibt es im Testmodus nicht; in der Test-App über CDP geprüft: `window:show-own` aus dem Hauptprozess (über `--inspect`) und `showTask` (Befehl an den eigenen Kern) schalten beide vom entfernten zum eigenen Rechner zurück, `showTask` samt Aufgaben-Tab.
- **Gastgeber-Seite merkte sich nicht Gesendetes:** `opened` und `flush` hielten einen Stand für gesendet, bevor die Sitzung ihn angenommen hatte. Jetzt gilt er erst mit Erfolg von `sendSession` als gesendet; sonst bleibt der alte Wert, und nach 250 ms kommt ein neuer Versuch, bis die Sitzung annimmt oder endet. Tests: `test/remote/hostSide.test.ts` mit Sitzungen, die zeitweise nichts annehmen (erster Stand, Änderung, zwei Gäste, Ende der Sitzung; drei der vier scheitern mit dem alten Stand), dazu in `remoteTabs.test.ts` eine gestaute Strecke des Gastgebers und des Gasts: Der Stand kommt, sobald sie wieder geht, ohne weitere Änderung. Im Gerüst nimmt eine Sitzung, solange sie steht, immer an (die Verbindung puffert); erst die nachgemachten Sitzungen zeigen den Fehler.
- **Gruppen ohne Prüfung:** Doppelte Gruppen vom Gastgeber und Tabs in mehreren Gruppen kamen durch. Jetzt gibt es jede Gruppe nur einmal (die erste zählt), und eine Gruppe nimmt nur Tabs, die sie selbst als Gruppe nennen, jeden einmal; ein Tab, den seine Gruppe nicht nennt, steht einzeln. Test in `guestState.test.ts`.
- **`__proto__` als Kennung:** Anmeldestand, Verbrauch nach Tab und Limits nach Konto entstanden als gewöhnliche Objekte, und der Schlüssel `__proto__` aus `JSON.parse` hätte ihren Prototyp gesetzt. Jetzt übergeht das Lesen diesen Schlüssel (`entries`). Test in `guestState.test.ts`, auch mit dem Objekt direkt aus `JSON.parse`.

Danach grün: Typecheck, `npm test` (126 Dateien, 2964 Tests), `npm run test:relay` (38) und `npm run build`; die Prüfung mit zwei Test-Apps über CDP lief noch einmal vollständig durch, mit den beiden Wegen zurück.
