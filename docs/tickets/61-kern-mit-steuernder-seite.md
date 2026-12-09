# 61 – Umbau: Der Workspace-Kern kennt mehrere Seiten, und eine steuert

Status: `erledigt` (2026-12-09) · Typ: AFK
Blockiert durch: –
Herkunft: Spezifikation „Fernsteuerung zwischen Rechnern“ vom 2026-12-07, Vorarbeit für das Steuern. Aus dem Review vom 2026-12-08: Der Umbau des Kerns ist gross genug für ein eigenes Ticket.
Spezifikation: [fernsteuerung.md](../specs/fernsteuerung.md), „Steuerung im Workspace-Kern“, „Hinweise“ → „Angeschaut“

## Ziel

Der Workspace-Kern geht an vielen Stellen davon aus, dass es genau eine Oberfläche gibt: eine Ansicht mit einer Grösse pro Tab, ein Fenster im Vordergrund, ein aktiver Tab. Nach diesem Umbau kennt er mehrere Seiten, von denen genau eine steuert. Im Betrieb gibt es weiterhin nur den eigenen Rechner, und für den Nutzer ändert sich nichts. Ticket 67 schliesst danach einen Gast an, ohne den Kern noch einmal umzubauen.

## Was gebaut wird

1. **Seiten:** der eigene Rechner, immer da, und beliebig viele Gäste, die sich an- und abmelden (Kennung, Name). Der Kern führt, wer steuert, nur im Arbeitsspeicher; nach einem Neustart der eigene Rechner. Übernehmen, Zurückholen und Entziehen gibt es als Methoden, und ein Ereignis meldet jeden Wechsel.
2. **Herkunft:** Befehle zu Tabs, Gruppen und Terminals nennen ihre Seite. Sie zählen nur von der steuernden; andere übergeht der Kern. Ohne Angabe gilt der eigene Rechner, damit die bestehenden Aufrufe und Tests bleiben.
   - `saveHistory` gilt immer vom eigenen Rechner, auch wenn ein Gast steuert, und nie von einem Gast. `requestHistory` geht nur an den eigenen und nur für Tabs, für die er eine Ansicht hat; sonst wartet das Beenden auf eine Antwort, die nie kommt.
   - Befehle zu Aufgaben, Einstellungen, Konten und Wachhalten gelten nur vom eigenen Rechner, unabhängig von der Steuerung; ausgenommen der Wechsel des Kontos eines Tabs, der zu den Tabs zählt.
3. **Bereit und Grösse je Seite:** Der Kern merkt sich „Ansicht bereit“ und Grösse pro Tab und Seite. Wirksam ist die der steuernden Seite, beim Start einer Shell wie bei einer Änderung; beim Wechsel gilt sofort die gemerkte der neuen. Hat die neue Seite für einen Tab noch keine, behält er seine.
   - Startet eine Shell, bevor die Ansicht des eigenen Rechners bereit ist, hält der Kern für ihn zurück, was dieser Tab anzeigen soll (Verlauf, Hinweise, Ausgabe, Ende der Shell), und liefert es mit seinem „bereit“ in der richtigen Reihenfolge nach. Begrenzt auf 2 MB pro Tab; darüber fällt das Älteste weg.
4. **Gemeinsamer aktiver Tab und Aufgaben-Tab:** Der gemeinsame aktive Tab ist nie der Aufgaben-Tab. Ob der eigene Rechner gerade den Aufgaben-Tab zeigt, führt der Kern getrennt. Für den eigenen Rechner ergibt beides zusammen den aktiven Tab wie heute: `activeTabId` in Schnappschuss, Ereignissen und `state.json` bleibt der am eigenen Rechner gezeigte, der gemeinsame kommt als zusätzliches Feld dazu.
   - Öffnet er den Aufgaben-Tab, ohne zu steuern, ändert sich der gemeinsame nicht. Klickt er dann auf irgendeinen anderen Tab, zeigt er wieder den gemeinsamen.
   - Der Aufgaben-Tab gehört immer dem eigenen Rechner: Eingabe, Grösse, Start und Schliessen gelten von ihm auch ohne Steuerung und von einem Gast nie.
   - Nach einem Neustart mit angezeigtem Aufgaben-Tab ist der gemeinsame der, der es vorher war. Gespeichert wird das tolerant und ohne neue Schema-Version; eine ältere THub liest den Zustand weiter.
5. **Sicht eines Gasts auf die Leiste:** Positionen (`moveTab`, `moveGroup`, `activateTabAt`, `activateRelativeTab`) zählen für einen Gast ohne den Aufgaben-Tab. „Andere Tabs schliessen“ eines Gasts lässt ihn offen. Wird nach dem Schliessen ein Nachbar aktiv, ist es für den gemeinsamen Tab nie der Aufgaben-Tab.
6. **Angeschaut:** Ein Tab gilt als angeschaut, wenn die steuernde Seite ihn gerade zeigt und ihr Fenster im Vordergrund ist. Ein Gast zeigt den gemeinsamen Tab nur, wenn sein Fenster diesen Rechner zeigt; der eigene Rechner zeigt ihn nicht, solange er den Aufgaben-Tab zeigt. Ist sie nicht verbunden, gilt nichts als angeschaut. Beim Aufgaben-Tab zählt immer das eigene Fenster.
7. **Übernehmen zeigt an:** Übernimmt eine Seite und zeigt sie den gemeinsamen Tab nach der Regel oben, setzt ein pausierter Claude-Tab fort. Fällt die Steuerung zurück, während der eigene Rechner den Aufgaben-Tab zeigt, setzt nichts fort.
8. **Ausdrückliche Handlungen am eigenen Rechner,** die einen Tab brauchen, holen die Steuerung zurück: Klick auf einen Hinweis zu einem Tab und „Anmelden“ bei einem Claude-Konto. Ein Hinweis des Aufgaben-Tabs nicht; der gehört ohnehin dem eigenen Rechner.
9. **Doku:** `docs/entwicklung.md` (Seiten und Steuerung im Kern).

## Akzeptanzkriterien

- [x] Alle bisherigen Tests laufen unverändert: kein geänderter Aufruf, keine geänderte Erwartung.
- [x] Neue Kern-Tests mit einem Gast, der direkt am Kern angemeldet ist (ohne Netz):
  - jeder Befehl zu Tabs, Gruppen und Terminals vom steuernden Gast, vom zuschauenden Gast und vom zuschauenden eigenen Rechner;
  - Übernehmen, Zurückholen, Entziehen, zwei Gäste, Abmelden des steuernden Gasts (Steuerung bleibt), Neustart;
  - Grössen beim Wechsel, auch für Tabs, die nur eine Seite kennt; Gast öffnet einen Tab und verschwindet vor „bereit“, danach Zurückholen: Die Shell startet;
  - Shell startet durch den Gast, bevor der eigene Rechner bereit ist: Er bekommt danach Verlauf, Hinweis, Ausgabe und Ende der Shell vollständig und in der richtigen Reihenfolge; Überlauf der 2 MB; Gast schliesst den Tab vorher: Das Beenden wartet nicht;
  - Aufgaben-Tab in der Mitte der Leiste: alle vier Befehle mit Position, „Andere Tabs schliessen“, Schliessen des aktiven Tabs, jeder Befehl mit seiner Kennung von einem Gast;
  - Aufgaben-Tab am gesteuerten Rechner öffnen, bedienen, verlassen; Neustart dabei;
  - angeschaut in jeder Kombination aus steuernder Seite, Vordergrund und Aufgaben-Tab; auch ohne Gast: Aufgaben-Tab offen, Claude im anderen Tab wird fertig, der Hinweis kommt;
  - Verlauf: regelmässig, beim Schliessen eines Tabs und beim Beenden, während ein Gast steuert; `saveHistory` von einem Gast ohne Wirkung;
  - Hinweis angeklickt und „Anmelden“ am zuschauenden eigenen Rechner.
- [x] Der gespeicherte Zustand ist für den Leser der älteren Version brauchbar (Vorbild: `test/workspace/fixtures/schema-0.3.1.ts`).
- [x] In der Test-App über CDP, vor und nach dem Umbau gleich: Tabs, Gruppen, Aufgaben-Tab öffnen und schliessen, Neustart mit aktivem Aufgaben-Tab, Fenstergrösse, Schriftgrösse, Status „fertig“ im Hintergrund.
- [ ] Typecheck, `npm test`, `npm run test:shells` und der Build sind grün. Typecheck, `npm test` und Build ja; in `npm run test:shells` scheitern hier 6 Tests, die schon vor dem Umbau scheitern (siehe „Hinweise aus der Umsetzung“).

## Abnahme von Hand

Keine eigene; THub verhält sich wie vorher.

## Hinweise

- **Ausserhalb dieses Tickets:** Netz, Filter für Gäste, Hinweise für mehrere Seiten (69), jede Änderung an der Oberfläche.
- `saveHistory` ist leicht zu übersehen: Es ist ein Befehl zu einem Tab, kommt aber als Antwort auf eine Frage des Kerns. Wird es beim Fernsteuern verworfen, fehlt der Verlauf, und das Beenden wartet jedes Mal das Zeitlimit ab.
- Die Oberfläche meldet „bereit“ genau einmal, wenn die Ansicht entsteht. Eine verworfene Meldung kommt nicht wieder; deshalb merkt sich der Kern sie für jede Seite.
- Fundstellen im Workspace-Kern (`src/main/workspace/workspace.ts`): `runtime.view`, `foreground`, `state.activeTabId`; `viewReady`, `resizeTab`, `writeToTab`, `restartTab`, `startShell`, `restoreHistory`, `saveHistory`, `collectHistory`, `activateTab`, `activateRelativeTab`, `activateTabAt`, `moveEntry`, `closeOtherTabs`, `closeTabs`, `neighbourAt`, `openTasks`, `showTab`, `isVisible`, `markShownTabSeen`, `openToast`, `accountLogin`; Schema in `schema.ts`; Meldung „bereit“ in `src/renderer/terminal/TerminalArea.tsx`.

## Hinweise aus der Umsetzung

- **In zwei Schritten:** Zuerst kennt der Kern die steuernde Seite und den gemeinsamen Tab, mit dem eigenen Rechner als einziger Seite; alle bisherigen Tests blieben grün, dazu kam `test/workspace/control.test.ts`. Danach kamen Gäste als Seiten dazu (`test/workspace/guests.test.ts`). Netz gibt es keines; Gäste meldet nur der Test direkt am Kern an. Die Oberfläche ist unverändert.
- **Schnittstelle für Ticket 67:**
  - `connectGuest({ id, name }, listener)` und `disconnectGuest(id)`: Ein Gast bekommt die Ereignisse über seinen eigenen Empfänger, der eigene Rechner wie bisher über `subscribe`. So kann der Kern ein Ereignis an eine Seite richten: `askClose` und `groupCreated` gehen nur an die Seite, die den Befehl gab, `requestHistory` und `restoreHistory` nur an den eigenen Rechner. Den Rest filtert die Gastgeber-Seite, wie es die Spezifikation vorsieht.
  - Befehle zu Tabs, Gruppen und Terminals nehmen als letztes Argument `side` (ohne Angabe `LOCAL_SIDE`), auch `accountSwitch`. Befehle zu Aufgaben, Einstellungen, Konten und Wachhalten haben keines und gelten immer vom eigenen Rechner. Ein Befehl, der nicht zählt, bleibt ohne Rückmeldung, wie heute ein unbrauchbarer Wert.
  - `takeControl(guestId)`, `reclaimControl()`, `revokeControl(guestId)` und `controller()`; das Ereignis `control` geht an alle Seiten. **Abweichung:** `controller` steht zusätzlich im Schnappschuss. Das Ticket verlangte nur das Ereignis; ohne den Stand im Schnappschuss wüsste eine Oberfläche, die neu lädt, nicht, wer steuert.
  - `guestWindow(guestId, { foreground, showsHost })` meldet Vordergrund und „zeigt diesen Rechner“ eines Gasts, für „angeschaut“ und das Fortsetzen; Ticket 67, Punkt 9, liefert genau diese Angaben.
- **Gemeinsamer Tab im Zustand:** Im Kern führen `sharedTabId` und `localTasks` den gemeinsamen Tab und ob der eigene Rechner den Aufgaben-Tab zeigt; `activeTabId` ergibt sich daraus und wird beim Speichern geschrieben. `sharedActiveTabId` steht in `state.json` nur, solange der Aufgaben-Tab angezeigt ist, und im Schnappschuss und im Ereignis `tabs` immer. Ohne angezeigten Aufgaben-Tab sieht die Datei aus wie bisher.
- **Steuert der eigene Rechner, bleibt alles wie vorher,** auch wo die neuen Regeln für Gäste anders lauten:
  - Schliesst er den angezeigten Tab und ist dessen Nachbar der Aufgaben-Tab, zeigt er diesen; gemeinsam wird der Nachbar ohne den Aufgaben-Tab.
  - Schliesst er den Aufgaben-Tab, während er ihn zeigt, wird dessen Nachbar der gemeinsame Tab, wie bisher der aktive, nicht der gemeinsame von vorher.
  - Der gewählte Tab einer Gruppe folgt dem Tab, den die steuernde Seite zeigt. Zeigt der steuernde eigene Rechner den Aufgaben-Tab, folgt er also wie bisher keinem.
- **Entscheidungen, die das Ticket offenliess:**
  - Zuschauend erreicht und verlässt der eigene Rechner seinen Aufgaben-Tab auch mit `Ctrl+Tab` und `Ctrl+1` … `Ctrl+9`, nicht nur per Klick. Den Aufgaben-Tab verschieben (`moveTab`) geht nur mit der Steuerung; das Ticket nennt für ihn Anzeigen, Eingabe, Grösse, Start und Schliessen.
  - Verschiebt ein Gast einen Eintrag, bleibt der Aufgaben-Tab an seiner Stelle in der Leiste; die anderen stehen genau in der Reihenfolge, die der Gast in seiner Leiste ohne ihn gewollt hat.
  - Gespeicherte Verläufe (`restoreHistory`) schickt der Kern nie an einen Gast, statt das dem Filter der Gastgeber-Seite zu überlassen; die Spezifikation schliesst sie für den Gast ausdrücklich aus. Ausgabe, Ende und Hinweise im Terminal bekommt ein Gast sofort, ausser zum Aufgaben-Tab (siehe „Review“).
  - Die Grenze von 2 MB zählt Zeichen von Verlauf, Hinweisen und Ausgabe; darüber fallen ganze Ausgaben weg (siehe „Review“).
  - Ansichten und Grössen eines Gasts merkt sich der Kern über sein Abmelden hinaus; meldet er sich wieder an und übernimmt, gelten sie sofort.
- **Tests:** `control.test.ts` (15) und `guests.test.ts` (130, nach dem Review 133): jeder Befehl zu Tabs und Gruppen aus einer Tabelle von allen drei Seiten (der zuschauende Fall vergleicht Zustand, Gespeichertes, Terminal-Backend und Ereignisse vorher und nachher), die Befehle zu Terminals und der Wechsel des Kontos einzeln, „angeschaut“ in allen 32 Kombinationen aus steuernder Seite, Aufgaben-Tab, eigenem Vordergrund, Vordergrund des Gasts und „zeigt diesen Rechner“. Mit absichtlich eingebauten Fehlern geprüft, ob die Tests sie finden: Steuerung immer erlaubt, nichts zurückgehalten, Aufgaben-Tab in der Leiste des Gasts, Nachbar mit dem Aufgaben-Tab, `saveHistory` vom Gast und Verlauf ohne Ansicht am eigenen Rechner fielen auf; für den letzten kam ein Test dazu. Unbemerkt bleibt nur, wenn der Kern ein „bereit“ eines Gasts für den Aufgaben-Tab doch annähme; es wirkte ohnehin nie. `npm test`: 2473 Tests in 99 Dateien (vorher 2328 in 97), nach dem Review 2476.
- **`npm run test:shells`** scheitert in dieser Umgebung schon ohne den Umbau:
  - Erbt der Testlauf die `CLAUDE_*`-Variablen der Claude-Sitzung, die ihn startet (hier `CLAUDE_CONFIG_DIR` eines weiteren Kontos), scheitern 40 Tests. Ohne sie bleiben 6 von 596.
  - Die 6 gehören alle zu einer Familie: Nach `Ctrl+C` oder dem Beenden von Claude kommt `/claude/exit` des Starters nicht innert 15 Sekunden („Meldungen … meldet exit auch nach Ctrl+C“, „Ende zu Ende … das Ende macht ihn wieder normal“, „Wechsel des Kontos (Ticket 54)“). Welche Shells es trifft, wechselt von Lauf zu Lauf.
  - Dieselbe Auswahl auf dem Stand vor dem Umbau (`3b12277`, entpackt mit `git archive`) scheitert ebenso, mit 5 von 16. Die Meldungen-Tests laufen ganz ohne den Workspace-Kern. Ein Lauf mit wieder eingeschaltetem `Ctrl+C` (`SetConsoleCtrlHandler(NULL, FALSE)`) änderte nichts.
  - Der ganze Lauf dauerte 13 statt rund 3 Minuten; neben ihm liefen die Tests anderer Agenten. Auf einem ruhigen Rechner nachprüfen.
- **Test-App über CDP** (Testmodus, eigener Datenordner, zufälliger Debug-Port, `--disable-features=CalculateNativeWinOcclusion`, `defaultShellId: "cmd"`, das nachgemachte `claude` aus `test/shells/stub/` vorne im PATH und kein Ordner mit einem echten `claude`): Derselbe Ablauf lief gegen den Stand vor dem Umbau (`3b12277`, mit `git archive` in einen Temp-Ordner entpackt und gebaut) und danach; die Ergebnisse sind gleich bis auf das neue Feld in `state.json`.
  - Tabs anlegen, umbenennen, verschieben; Gruppe anlegen (Umbenennen mit Escape abgebrochen), umbenennen, Tab hinein, Tab der Gruppe schliessen und wieder öffnen; Leiste im Fenster (`[role="tab"]`) und Schnappschuss gleich.
  - Aufgaben-Tab öffnen (`.terminal-area.tasks`, Claude darin über den Starter), schliessen (Nachbar aktiv, Fläche weg), wieder öffnen, `window.close()`: `state.json` hat `activeTabId` „Aufgaben“, nachher zusätzlich `sharedActiveTabId` „alpha“ (der Tab, der davor aktiv war). Nach dem Neustart ist wieder der Aufgaben-Tab angezeigt; ein Klick auf einen anderen Tab zeigt ihn.
  - Fenstergrösse über `Emulation.setDeviceMetricsOverride` und Schriftgrösse über `stepFontSize`, abgelesen mit `mode con` im cmd-Tab: 142, 91, 142 Spalten bzw. 110 bei Schrift 18 und wieder 142, vorher wie nachher.
  - „Fertig“ über die Schnittstelle der Test-App (`/claude/launch`, `SessionStart`, `UserPromptSubmit`, `Stop`) mit `Emulation.setFocusEmulationEnabled` und `windowForeground`: im Hintergrund-Tab Status `finished`, der Punkt am Tab und der Hinweis zu „alpha“ im Fenster; im aktiven Tab kein Hinweis; bei angezeigtem Aufgaben-Tab kommt der Hinweis für den zuvor aktiven Tab, und zurück im Tab ist er angeschaut.

### Review (2026-12-09)

Das Review (`/code-review`, Stufe high, über `3b12277` bis zu diesem Zweig) fand drei Fehler, alle berechtigt und behoben:

- **Halbe Stücke beim Überlauf der 2 MB:** `holdForLocal` schnitt das älteste Stück an beliebiger Stelle ab, auch mitten in einer Escape-Sequenz oder einem Surrogat-Paar, und ein zurückgehaltener Verlauf über der Grenze fiel ganz weg; die nächste Sicherung hätte dann den Verlauf auf der Platte überschrieben. Jetzt fallen nur ganze Ausgaben weg, die ältesten zuerst; Verlauf, Hinweise und das Ende der Shell bleiben. Wo Ausgabe fehlt, steht eine Lücke: Mit dem „bereit“ des eigenen Rechners kommen dort ein leerer Bereich (wie `startArea` der Oberfläche, aus der Zeilenzahl der eben gemeldeten Ansicht) und darüber der Hinweis „Hier fehlt ältere Ausgabe …“ (`beforeStart`), danach die Ausgabe, die blieb. Die Tests prüfen die Folge der Ereignisse (nur ganze Stücke) und dass ein Verlauf über 2 MB vollständig ankommt und die nächste Sicherung ihn behält.
- **Ereignisse zum Aufgaben-Tab an Gäste:** Gäste bekamen Ausgabe, Hinweise im Terminal und Ende des Aufgaben-Tabs, dazu `tasks`, `taskCaptured`, `showTask` und die Hinweise. Jetzt geht jedes Ereignis für einen Gast durch `forGuest`, mit jeder Art von Ereignis ausdrücklich, damit eine neue entschieden werden muss: nichts zu Aufgaben, nichts zum Terminal des Aufgaben-Tabs, bis Ticket 69 keine Hinweise; im Ereignis `tabs` fehlt der Aufgaben-Tab, und `activeTabId` ist der gemeinsame Tab. Beim Test fiel zusätzlich der Verbrauch auf: Modell und Kosten des Aufgaben-Tabs standen darin, und der Stand der Limits nannte ihn als Quelle. `usageForGuest` lässt beides weg; ein Stand aus einem Tab, den der Gast nicht sieht, steht ohne Tab da, wie ihn die Oberfläche auch sonst zeigt. Der Filter der Gastgeber-Seite (Ticket 65) kommt zusätzlich. Der Test spielt Ausgabe, Claude mit Statuszeile und „fertig“, eine über MCP erfasste Aufgabe, „Aufgabe zeigen“ und eine geänderte Ansicht im Aufgaben-Tab durch und findet die Kennung des Aufgaben-Tabs in keinem Ereignis des Gasts.
- **Ein Empfänger, der wirft:** Er brach ab, was der Kern gerade tat. Jetzt steht jeder Aufruf in `try`/`catch`; der Kern protokolliert den Fehler und meldet den Gast ab. Der Test: Ein Gast wirft bei jedem Ereignis, der neue Tab entsteht trotzdem, der eigene Rechner und ein zweiter Gast bekommen ihre Ereignisse, und der erste bekommt danach keine mehr und kann nicht übernehmen.

Ergebnisse: Typecheck und Build grün; `npm test` 2476 Tests in 99 Dateien. Die Shell-Tests sind nach dem Review nicht neu gelaufen.
