# 70 – Freigegebenen Rechner wach halten, einschlafen lassen, Rückfrage beim Schliessen

Status: `erledigt` · Typ: AFK
Blockiert durch: 67
Herkunft: Spezifikation „Fernsteuerung zwischen Rechnern“ vom 2026-12-07. Wunsch des Nutzers in der Befragung: Der freigegebene Rechner bleibt automatisch wach, aber vom steuernden Rechner aus lässt er sich einschlafen lassen.
Spezifikation: [fernsteuerung.md](../specs/fernsteuerung.md), User Stories 83 bis 88; Abschnitte „Wachhalten“, „Schliessen“, „Oberfläche“ (Umschalter)

## Ziel

Ein freigegebener Rechner schläft nicht von selbst ein, ein Notebook nur am Netzteil nicht. Brauche ich ihn nicht mehr, beende ich das Wachhalten vom steuernden Rechner aus, und Windows lässt ihn nach der üblichen Zeit einschlafen. Schliesse ich THub auf einem freigegebenen Rechner, fragt es kurz nach.

```
┌ Zuhause ▾ ───────────────────┐     ┌ Zuhause einschlafen lassen? ────────────────────┐
│   Dieser Rechner             │     │ Zuhause schläft nach der dort eingestellten     │
│ ✓ ● Zuhause · 1 wartet       │     │ Zeit ein, auch wenn Claude noch arbeitet oder   │
│      ☑ Wach halten           │     │ du gerade steuerst. Aufwecken geht von hier     │
│   ○ Büro · nicht erreichbar  │     │ aus nicht.                                      │
└──────────────────────────────┘     │               [Abbrechen]  [Einschlafen lassen] │
                                     └─────────────────────────────────────────────────┘
```

## Was gebaut wird

1. **Wirksame Stufe** im Workspace-Kern: die höhere aus zwei Gründen, gemeldet an den Port Wachhalten wie heute.
   - **Von Hand:** Schalter und Stufe wie heute.
   - **Durch die Freigabe:** „nur Rechner“, wenn die Freigabe an ist, ihre Einstellung „Rechner wach halten, solange die Freigabe an ist“ an ist (Vorgabe) und der Rechner am Netzteil hängt oder keinen Akku hat.
2. **Port Energie** (erweitert): am Netzteil, auf Akku oder ohne Akku, mit Meldung bei Wechsel, und ob nach dem Aufwachen jemand den Rechner benutzt hat (Leerlaufzeit von Windows kürzer als die Zeit seit dem Aufwachen); Einschlafen und Aufwachen gibt es seit Ticket 62. Im Betrieb `powerMonitor` von Electron. Im Testmodus einstellbar über `THUB_TEST_POWER=ac|battery`.
3. **Aussetzen durch einen Gast:** hebt beide Gründe sofort auf, ohne die Einstellungen zu ändern, nur im Arbeitsspeicher. Es geht ohne Steuerung. Es endet, wenn
   - ein Gast „Wach halten“ wieder einschaltet,
   - nach dem nächsten Aufwachen jemand den Rechner benutzt (ein Aufwachen ohne Eingabe zählt nicht: Windows weckt ihn auch für Updates, und danach soll er wieder einschlafen),
   - jemand am Rechner selbst die Steuerung zurückholt,
   - jemand dort das Wachhalten von Hand einschaltet (aus und wieder ein, falls es an ist),
   - die Freigabe ausgeht,
   - THub neu startet.
4. **Umschalter:** bei jedem erreichbaren entfernten Rechner „Wach halten“ mit Häkchen nach der wirksamen Stufe. Ausschalten zeigt die Rückfrage aus der Skizze, Einschalten nicht. Hält ohne Aussetzen nichts den Rechner wach (Notebook auf Akku, Einstellung aus), ist der Eintrag ohne Häkchen und nennt den Grund („auf Akku“ bzw. „dort ausgeschaltet“); er lässt sich dann nicht einschalten.
5. **Anzeige am Rechner selbst:** Der Schalter in der Titelleiste zeigt nur die eigene Wahl. Sein Tooltip nennt zusätzlich „durch die Freigabe wach gehalten“, „auf Akku nicht durch die Freigabe wach gehalten“ bzw. „von Notebook ausgesetzt“.
6. **Bereich „Fernsteuerung“:** die Einstellung aus Punkt 1 unter der Freigabe, mit dem Zusatz „Notebooks nur am Netzteil“.
7. **Fehler** beim Wachhalten durch die Freigabe: derselbe Fehler-Hinweis wie heute, mit einem passenden Satz zur Fernsteuerung. Die Freigabe bleibt an, die Einstellung auch; der nächste Versuch folgt beim nächsten Wechsel des Grunds. Das Wachhalten von Hand verhält sich bei Fehlern wie heute.
8. **Schliessen:** Ist die Freigabe an, fragt THub beim Schliessen des Fensters nach, auch über die Taskleiste: „Dieser Rechner ist für die Fernsteuerung freigegeben. Nach dem Schliessen ist er nicht mehr erreichbar.“ mit „THub schliessen“ und „Abbrechen“. Steuert gerade ein Rechner, nennt sie ihn.
   - Ein minimiertes Fenster stellt THub vorher wieder her und holt es nach vorne.
   - Keine Rückfrage bei Abmeldung, Neustart und Herunterfahren von Windows.
   - Der Installer lässt sich nicht erkennen: Er beendet THub hart oder wie ein Klick auf `×` und wartet gut eine Sekunde. Deshalb sichert THub Zustand und Verlauf schon, wenn die Rückfrage erscheint, ohne etwas einzufrieren; den Verlauf liefern dabei die Spiegel (Ticket 66), weil die Oberfläche eines eben noch minimierten Fensters bis zu Sekunden für ihren Rückstand braucht; nach „Abbrechen“ läuft alles weiter.
   - Antwortet die Oberfläche nicht, schliesst ein zweiter Versuch ohne Rückfrage.
9. **Doku:** Handbuch und `termhub-v2.md`, Abschnitte „Rechner wach halten“ und Beenden, werden in Ticket 72 mit dem Rest geändert; hier `docs/entwicklung.md` (Port Energie, Testmodus).

## Akzeptanzkriterien

- [x] Kern-Tests mit nachgemachten Ports Wachhalten und Energie: jede Kombination aus von Hand (aus, Rechner, Rechner und Bildschirm), Freigabe, Einstellung und Netzteil/Akku/kein Akku; Wechsel des Netzteils; keine Lücke beim Wechsel des Grunds (nie kurz „aus“, wenn ein Grund bleibt).
- [x] Tests mit zwei Rechnern: Aussetzen und jedes der sechs Enden; Aufwachen ohne Eingabe beendet es nicht; Aussetzen ohne Steuerung; die Einstellungen des Gastgebers bleiben unverändert; Abbruch der Verbindung ändert das Aussetzen nicht; der Gast sieht Stand und Grund.
- [x] Fehler: durch die Freigabe ausgelöst und von Hand ausgelöst, je mit dem richtigen Hinweis und der richtigen Einstellung danach.
- [x] Markup: Eintrag im Umschalter in jedem Zustand, Rückfrage, Tooltips, Rückfrage beim Schliessen mit und ohne steuernden Rechner.
- [x] Schliessen in der Test-App: ohne Freigabe sofort; mit Freigabe Rückfrage, auch minimiert; THub während der Rückfrage hart beendet: Zustand und Verlauf sind gesichert; Abbrechen lässt alles laufen, Bestätigen sichert Zustand und Verlauf wie heute; nachgemachte Windows-Abmeldung ohne Rückfrage.
- [x] Zwei Test-Apps über CDP: Zeilen des Testmodus zum Wachhalten beim Einschalten der Freigabe, beim Aussetzen und beim Wiedereinschalten.
- [x] Ohne Freigabe ist das Wachhalten unverändert; die bisherigen Tests laufen unverändert.
- [x] Typecheck, `npm test` und der Build sind grün.

## Abnahme von Hand

In Ticket 72: Freigabe an und Rechner bleibt über die eingestellte Zeit wach; aussetzen, einschlafen lassen, von Hand wecken, verbindet sich wieder und bleibt wieder wach; Notebook ohne Netzteil schläft ein.

## Hinweise

- **Ausserhalb dieses Tickets:** sofort schlafen legen, warten, bis Claude fertig ist, aufwecken. Der Nutzer hat das in der Befragung ausdrücklich nicht gewählt.
- **Nie echt:** Agenten stellen keine echte Energie-Anforderung ausserhalb des bestehenden Tests, lassen keinen Rechner einschlafen und ändern keine Energieeinstellungen.
- Fundstellen: `reportKeepAwake` und `keepAwakeFailed` im Workspace-Kern, `src/main/keepAwake.ts`, `src/renderer/tabs/keepAwakeMenu.tsx`, `src/renderer/toasts/keepAwakeErrorText.ts`; Schliessen: `handleWindowEnd` und `onBeforeQuit` in `src/main/main.ts`; Installer `resources/installer/installer.nsh`; Tests `test/workspace/keepAwake.test.ts`, `test/main/keepAwake.test.ts`.

## Hinweise aus der Umsetzung

- **Aufbau** (Einzelheiten in `docs/entwicklung.md`, „Wachhalten“ → „Zwei Gründe“, „Fernsteuerung“ → „Wachhalten und Schliessen“, „Renderer“ und „Testmodus“):
  - Kern: die Regeln in einem eigenen Modul `src/main/workspace/keepAwakeReasons.ts` (zwei Gründe, Aussetzen, Prüfen auf Eingaben nach dem Aufwachen, Fehler der Freigabe); in `workspace.ts` nur `sharingKeepAwake`, `pauseKeepAwake`, `saveNow`, das Ereignis `keepAwake`, `keepAwake` im Schnappschuss und die Zuordnung eines Fehlers zu seinem Grund in `reportKeepAwake`/`keepAwakeFailed`.
  - Port Energie: Die Typen stehen jetzt bei den Ports des Kerns (`workspace/ports.ts`, `remote/ports.ts` reicht sie weiter); `energy.ts` liest Netzteil und Leerlaufzeit von `powerMonitor`. main.ts erzeugt einen Port für Kern und Fernsteuerung.
  - Fernsteuerung: Einstellung `keepAwake` in `fernsteuerung.json` (`machines.ts`, `setSharingKeepAwake`), `remoteSides.ts` meldet Freigabe und Einstellung dem Kern, `guestState.ts` (`awake`), `hostSide.ts` (`affectsGuests`), `guestCommands.ts` (`pauseKeepAwake`), `guestSide.ts` (`RemoteComputerEntry.awake`).
  - Schliessen: `src/main/quitQuestion.ts` (`QuitGuard`, ohne Electron), verdrahtet in `handleWindowEnd`; Kanäle `window:ask-quit` und `window:answer-quit`.
  - Oberfläche: `remote/keepAwakeText.ts` (Wortlaut), `remote/KeepAwakeDialogs.tsx` (`SleepDialog`, `QuitDialog`, `QuitQuestionHost`), Eintrag in `ComputerSwitcher.tsx`/`switcher.ts`, Tooltip in `keepAwakeMenu.tsx`, Schalter in `RemoteMachines.tsx`, Wortlaut des Fehlers in `keepAwakeErrorText.ts`; in `App.tsx`, `TabBar.tsx` und `useWorkspace.ts` nur wenige Zeilen.
- **Entscheidungen, die das Ticket offenliess:**
  - **Wem ein Fehler gehört:** beim Erhöhen dem Grund der neuen Stufe, beim Senken dem, der die alte hielt; bei Gleichstand der eigenen Wahl (dann verhält sich alles wie vor dem Ticket). Nach einem gescheiterten Setzen hält der Port nichts mehr wach; deshalb gilt danach auch die Freigabe als gescheitert, bis ihr Grund wechselt, statt es sofort noch einmal zu versuchen (ein zweiter Hinweis verdrängte den ersten). „Wechsel des Grunds“ heisst: Die Freigabe hielt kurz nichts wach (Freigabe oder Einstellung aus, auf Akku, ausgesetzt).
  - **Was der Gast sieht** (`awake`): wach gehalten, ausgesetzt (ohne das hielte etwas wach) oder warum nichts wach hält (`battery`, `off`, `failed`). Nicht: wer ausgesetzt hat, welche Stufe, ob von Hand oder durch die Freigabe. Den gedämpften Eintrag bei einem Fehler nennt der Umschalter „dort gescheitert“; das Ticket nannte nur Akku und „dort ausgeschaltet“.
  - **Feldname `awake`** statt `keepAwake` im Stand für den Gast: Der Test aus Ticket 65 prüft, dass kein Schlüssel der Einstellungen (darunter `keepAwake`) zum Gast geht; so bleibt er unverändert und gültig.
  - **Aussetzen ohne etwas, das wach hält** (etwa auf Akku) nimmt der Kern an; der Umschalter bietet es dann nicht an. Ein weiterer Gast kann fortsetzen, auch wenn ein anderer ausgesetzt hat.
  - **Zurückholen** beendet das Aussetzen nur, wenn ein Gast steuerte; dazu zählen auch ein Klick auf einen eigenen Hinweis und „Anmelden“, die die Steuerung schon in Ticket 67 zurückholen. Von Hand einschalten heisst von aus auf an; eine andere Stufe zu wählen, während es an ist, zählt nicht.
  - **Eingaben nach dem Aufwachen:** Der Kern fragt erst nach einem Aufwachen während des Aussetzens, dann alle 5 Sekunden, bis jemand den Rechner benutzt hat oder das Aussetzen anders endet. Die Leerlaufzeit von Windows kommt in ganzen Sekunden; eine Eingabe gilt erst, wenn sie sicher nach dem Aufwachen lag (Leerlauf plus eine Sekunde höchstens so lang wie die Zeit seit dem Aufwachen).
  - **Ohne Akku:** `powerMonitor` unterscheidet „ohne Akku“ nicht von „am Netzteil“; der Port meldet dann „am Netzteil“, das für das Wachhalten gleich gilt. `none` gibt es im Testmodus (`THUB_TEST_POWER=none`) und in den Tests.
  - **Schliessen:** Mit Freigabe holt THub das Fenster bei jedem Schliessen nach vorne (`bringWindowToFront`, ein minimiertes wiederhergestellt), nicht nur minimiert: Auch ein verdecktes Fenster bekäme die Frage sonst unbemerkt. `saveNow` sichert wie die regelmässige Sicherung, nur sofort; Tabs ohne vollständigen Spiegel fragt es bei der Ansicht an. Eine späte Antwort der Oberfläche nach einem zweiten Versuch hat keine Wirkung. Die Rückfrage nennt den steuernden Rechner mit „Gerade steuert ihn Notebook.“ unter dem Text des Tickets.
- **Abweichungen:**
  - Geändert sind zwei bestehende Tests, beide in Listen des Erlaubten, die genau das verlangen: `test/remote/guestState.test.ts` zählt `awake` zu den Feldern eines Gasts, `test/remote/guestCommands.test.ts` entscheidet `pauseKeepAwake` (`ohneSteuerung`, mit eigenem Test). Erweitert sind die Gerüste: `FakeEnergy` mit mehreren Empfängern, `setPower` und `used`; `startWorkspace({ energy })`; `TestMachine` gibt Kern und Fernsteuerung denselben Port. Sonst ist kein bestehender Test geändert.
  - `docs/entwicklung.md`: zusätzlich zu Port Energie und Testmodus die Abschnitte Wachhalten, IPC-Vertrag, Fernsteuerung, Renderer und Tests, je in einem eigenen Absatz.
- **Tests:** neu `test/workspace/sharingKeepAwake.test.ts` (60: alle 54 Kombinationen, Netzteil, keine Lücke, ohne Freigabe, Aussetzen und seine Enden im Kern, Fehler, `saveNow`), `test/remote/keepAwake.test.ts` (21: zwei Rechner, jedes der sechs Enden, Aufwachen ohne Eingabe, Abbruch, Akku, Lesen beim Gast), `test/main/energy.test.ts` (8), `test/main/quitQuestion.test.ts` (9), `test/renderer/keepAwakeRemote.test.ts` (13). Mit absichtlich eingebauten Fehlern geprüft: Eingabe nach dem Aufwachen übergangen, Zurückholen beendet nicht, Aussetzen speichert die Einstellungen; jeweils scheitern die passenden Tests. Typecheck, `npm test` (142 Dateien, 3386 Tests; vorher 137 und 3275), `npm run test:relay` (38) und `npm run build` grün. `npm run test:shells` ist nicht gelaufen: Am Beenden der Shells ändert sich nichts (das Beenden des Kerns meldet nur dem Port Energie ab).
- **Zwei Test-Apps über CDP gegen `relay:dev`** (`THUB_TEST_HIDDEN=1`, eigene Datenordner im Temp-Ordner mit `defaultShellId: "cmd"` und `defaultCwd: "C:\\"`, Debug-Ports 47361 und 47829, `--disable-features=CalculateNativeWinOcclusion`, Zuhause mit `THUB_TEST_RELAY`; gekoppelt über die Kanäle, umbenannt in „Zuhause“ und „Notebook“):
  - Freigabe an: in der Ausgabe von Zuhause „Testmodus: THub würde jetzt den Rechner wach halten.“; Tooltip des Schalters „Rechner wach halten: aus · durch die Freigabe wach gehalten“. Beim Notebook im Umschalter „Zuhause · erreichbar“ und darunter „Wach halten ✓“.
  - „Wach halten“ ausgeschaltet: „Zuhause einschlafen lassen?“ mit dem Text der Skizze, „Abbrechen“ hat den Fokus; „Einschlafen lassen“: bei Zuhause „… würde jetzt nichts mehr wach halten.“, Tooltip „… · von Notebook ausgesetzt“, Einstellungen unverändert (`keepAwake` aus, Freigabe und ihre Einstellung an); beim Notebook „Wach halten“ ohne Häkchen. Wieder eingeschaltet, ohne Rückfrage: „… würde jetzt den Rechner wach halten.“.
  - Schliessen mit `WM_CLOSE` an das Fenster der eigenen Test-App, während das Notebook steuert: Zeilen „Das Fenster käme jetzt nach vorne.“ und „Rückfrage beim Schliessen; Zustand und Verlauf sind gesichert.“, Rückfrage mit „Gerade steuert ihn Notebook.“, Fenster weder aktiviert noch im Vordergrund. „Abbrechen“: alles läuft weiter, Eingaben vom Notebook kommen an. Minimiert (`SW_SHOWMINNOACTIVE`, Seite `hidden`): dieselbe Rückfrage im DOM, das Fenster bleibt minimiert.
  - Minimiert, eine Zeile vom Notebook eingetippt, 0,7 Sekunden später `WM_CLOSE`, rund 1,2 Sekunden danach hart beendet (`taskkill /F /T` nach eigener PID): Die Datei des Verlaufs war 0,12 Sekunden nach `WM_CLOSE` geschrieben, mit der eben getippten Zeile, `state.json` mit dem neuen Namen des Tabs. Neu gestartet: derselbe Tab mit dem ganzen Verlauf und „Wiederhergestellt“, die Freigabe hält wieder wach, nichts ausgesetzt.
  - „THub schliessen“: beendet nach rund 1 Sekunde, Verlauf gesichert. Ohne Freigabe: keine Rückfrage, beendet nach 0,9 Sekunden. Nachgemachte Abmeldung (`WM_QUERYENDSESSION` mit `ENDSESSION_LOGOFF`, dann `WM_CLOSE`) mit Freigabe: keine Rückfrage, beendet nach 0,8 Sekunden. Zweiter Versuch während der Rückfrage: beendet nach 0,7 Sekunden.
  - Mit `THUB_TEST_POWER=battery`: Freigabe an ohne Zeile zum Wachhalten, Tooltip „… · auf Akku nicht durch die Freigabe wach gehalten“, beim Notebook gedämpft „Wach halten · auf Akku“.
  - Bildschirmfotos von Menü, Rückfrage vor dem Aussetzen und Rückfrage beim Schliessen (Ordner `C:\`, ohne Pfade mit Benutzernamen), nicht eingecheckt. In den Ausgaben der Apps keine Fehler.

### Nacharbeit nach dem Review (2026-12-10)

Das Review (`/code-review`, Stufe high) fand drei Befunde; alle sind berechtigt und eingearbeitet, der dritte mit einer bekannten Grenze, die schon vor diesem Ticket galt.

1. **`saveNow` konnte werfen:** Scheiterte das Schreiben von `state.json` oder `aufgaben.json` (Platte voll, Datei gesperrt), warf `saveNow` synchron im Ereignis `close`; es kam keine Rückfrage, Electron zeigte seinen Fehlerdialog, und das nächste `×` schloss ohne Rückfrage. Jetzt fängt `saveNow` jeden Fehler ab und schreibt ihn in die Ausgabe (Zustand und Aufgaben getrennt, der Verlauf wird trotzdem angefordert), und `QuitGuard` fängt zusätzlich Fehler beim Nach-vorne-Holen und Sichern ab; die Frage kommt immer. Tests: `sharingKeepAwake.test.ts` mit einem Speicher und einem Aufgaben-Speicher, deren `flush` wirft (wirft nicht, Verlauf trotzdem gesichert, beide Fehler in der Ausgabe; scheitert ohne die Korrektur), `quitQuestion.test.ts` mit scheiterndem Sichern und Nach-vorne-Holen.
2. **Testzeile zu früh:** „Zustand und Verlauf sind gesichert“ stand da, bevor der Verlauf geschrieben war. `saveNow` liefert jetzt ein Versprechen, das sich erfüllt, sobald der Verlauf aller angeforderten Tabs geschrieben ist oder keiner mehr kommt, höchstens nach 2 Sekunden: `true`, wenn alles gesichert ist, sonst `false` (Fehler, Zeit abgelaufen, eingefroren). Im Testmodus heisst die erste Zeile jetzt „Testmodus: Rückfrage beim Schliessen; Sichern von Zustand und Verlauf angestossen.“, und eine zweite folgt, sobald es fertig ist: „Testmodus: Zustand und Verlauf für die Rückfrage sind gesichert.“ bzw. „… liessen sich nicht vollständig sichern.“. Die Wartenden führt der Kern getrennt vom Beenden (`saveWaits`). Tests: Das Versprechen erfüllt sich erst mit geschriebenem Verlauf aus dem Spiegel; ohne Antwort nach genau 2 Sekunden mit `false`; ohne geänderten Verlauf sofort; eingefroren `false` ohne Schreiben.
3. **Abgebrochenes Herunterfahren:** `sessionEnd` galt schon bei `query-session-end` für immer. Jetzt unterscheidet `QuitGuard` die Anfrage (`sessionQuery`) vom Ende (`sessionEnd`): Nach der Anfrage schliesst THub 30 Sekunden lang ohne Rückfrage (`SESSION_END_GRACE_MS`, eine neue Anfrage beginnt die Frist neu); kommt bis dahin kein `session-end`, war das Herunterfahren abgebrochen, und THub fragt wieder. Nach `session-end` bleibt es dabei; Windows beendet THub dann ohnehin. Tests in `quitQuestion.test.ts`.
   - **Bekannte Grenze, schon vor diesem Ticket:** Beide Ereignisse rufen wie bisher `sessionEnding` des Kerns auf, und das friert ihn ein (`freeze`). Nichts hebt das wieder auf; nach einem abgebrochenen Herunterfahren ändern sich bis zum nächsten Start keine Claude-Zuordnungen mehr. Am Stand `b9b83c8` (vor diesem Zweig) ist das genauso. Eingefroren sichert `saveNow` nichts mehr (der Zustand ist beim Einfrieren geschrieben worden), die Rückfrage kommt trotzdem. Das Auftauen ist nicht Teil dieses Tickets.
- **Prüfung in der Test-App** (`relay:dev` mit demselben Port und Schlüssel, Zuhause mit Freigabe, eine Zeile in den cmd-Tab getippt): `WM_CLOSE` ergibt die beiden neuen Zeilen in dieser Reihenfolge und die Rückfrage; nach „Abbrechen“, `WM_QUERYENDSESSION` und 31 Sekunden Warten fragt THub bei `WM_CLOSE` wieder (zweite Zeile „… nicht vollständig …“, weil der Kern seit der Anfrage eingefroren ist); ein zweites `WM_CLOSE` beendet nach 0,4 Sekunden.
- Danach grün: Typecheck, `npm test` (142 Dateien, 3392 Tests), `npm run test:relay` (38) und `npm run build`.
