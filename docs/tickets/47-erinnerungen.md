# 47 – Erinnerungen mit Hinweis und Windows-Benachrichtigung

Status: `erledigt` (2026-12-01, Abnahme von Hand siehe `docs/abnahme.md`) · Typ: AFK
Blockiert durch: 46
Herkunft: Spezifikation „Aufgaben“ vom 2026-12-01.
Spezifikation: [aufgaben.md](../specs/aufgaben.md), User Stories 30 bis 32, 34 bis 48; Abschnitte „Erinnerungen“, „Überblick“ (Port Benachrichtigungen, Testmodus), „IPC“

## Ziel

THub erinnert zum Termin einer offenen Aufgabe und, orange, beim Erreichen ihrer Frist:
- mit einem Hinweis unten rechts, der stehen bleibt, bis der Nutzer reagiert („Erledigt“, „Später“, „Öffnen“, Schliessen);
- und immer zusätzlich mit einer Windows-Benachrichtigung.

Was THub verpasst hat, weil es geschlossen war, zeigt es beim nächsten Start. Eine Erinnerung ohne Reaktion kommt nach einem Neustart wieder.

```
                                   ┌────────────────────────────────────────────────┐
                                   │ Aufgabe fällig · THub                        × │
                                   │ Installer testen                               │
                                   │ [Erledigt]  [Später ▾]  [Öffnen]               │
                                   └────────────────────────────────────────────────┘
```

## Was gebaut wird

1. **Reine Regeln der Erinnerungen** (eigenes Modul ohne Electron):
   - **Zeitpunkt** eines Werts: mit Uhrzeit genau diese; ohne Uhrzeit `reminderTime` an diesem Tag.
   - **Fällig** ist eine Erinnerung, wenn alles davon gilt:
     - die Aufgabe ist offen;
     - der Wert ist gesetzt und sein Zeitpunkt erreicht;
     - `acknowledged` hält für diese Art nicht genau diesen Wert.
   - **Arten:** `termin` (normal) und `frist` (orange, „Frist erreicht“). Fallen beide auf denselben Zeitpunkt, gibt es nur die Frist-Erinnerung.
   - **„Später“** setzt den **Termin** mit Uhrzeit, die Frist bleibt (auch bei einer Frist-Erinnerung). Zur Wahl stehen:
     - in 1 Stunde und in 3 Stunden, ab jetzt auf die Minute;
     - morgen früh, also morgen um `reminderTime`;
     - nächsten Montag früh, also der nächste Montag nach heute um `reminderTime`.
   - **Bündeln:** bis zu drei einzelne Erinnerungen, ab vier eine Sammel-Erinnerung.
2. **Uhr im Aufgaben-Kern:**
   - Er plant über den Port Uhr den nächsten Zeitpunkt, **höchstens bis zur nächsten Minutenprüfung**, und prüft zusätzlich einmal pro Minute. Bei jedem Auslösen bewertet er neu mit `clock.now()`. Nach Ruhezustand oder Zeitumstellung holt er so spätestens nach einer Minute nach.
   - Grund für die Grenze: `setTimeout` von Node setzt jede Verzögerung über 2 147 483 647 ms (rund 24,8 Tage) auf 1 ms. Ein Termin in fünf Wochen feuerte sonst sofort, und neues Planen ergäbe eine Schleife im Hauptprozess (`systemClock` in `src/main/system.ts` reicht die Verzögerung unverändert durch).
   - Neu geprüft wird auch bei jeder Änderung an Aufgaben und an `reminderTime`.
3. **Quittieren:** Eine Erinnerung gilt als quittiert, sobald der Nutzer reagiert:
   - „Erledigt“, „Später“, „Öffnen“ oder Schliessen des Hinweises;
   - ein Klick auf die Windows-Benachrichtigung;
   - oder wenn die Aufgabe anders erledigt, gelöscht oder ihr Wert geändert wird (über Claude oder von Hand).

   Erst dann setzt der Kern `acknowledged`, speichert sofort und schliesst den Hinweis und die zugehörige Windows-Benachrichtigung.
   - **Gespeichert wird der Wert, zu dem die Erinnerung gehörte**, also bei einer Wertänderung der alte. Der neue Wert ist damit wieder scharf und erinnert zu seiner Zeit (Story 47).
   - Unquittierte Erinnerungen kommen nach einem Neustart wieder.
4. **Beim Start:** Alles, was beim Laden schon fällig ist, gilt als verpasst. Eine einzelne verpasste Erinnerung erscheint einzeln, mehrere als Sammelhinweis „N verpasste Erinnerungen“ mit einer Windows-Benachrichtigung desselben Titels.
5. **Hinweise** im bestehenden Stapel unten rechts:
   - **`reminder`:** Titel, Liste, Art (Frist orange), Knöpfe „Erledigt“, „Später ▾“ (die vier Zeiten), „Öffnen“ und `×`.
   - **`reminderBatch`:** „5 Aufgaben fällig“ bzw. „3 verpasste Erinnerungen“, die ersten Titel, „Übersicht öffnen“ und `×`.
     - Kommen zu einem stehenden Sammelhinweis weitere dazu, zählt er hoch.
     - „Übersicht öffnen“ oder Schliessen quittiert alle darin.
   - Erinnerungen haben keinen Countdown, gehören zu keinem Tab und erscheinen auch, wenn „Hinweise im Fenster“ aus ist.
   - Die Lage im Stapel und das Ausweichen über der Eingabe (Tickets 32, 35 und 38) gelten wie für die übrigen Hinweise.
   - Ein neuer Befehl `reminderAction` (`done`, `later` mit Wahl, `open`, `dismiss`).
6. **„Öffnen“:** Der Aufgaben-Tab öffnet sich (oder wird angezeigt), und die Aufgabe ist aufgeklappt und sichtbar (Aufklappen aus Ticket 46). Bei einem Sammelhinweis öffnet sich nur die Übersicht.
7. **Port Benachrichtigungen** (neu):
   - **Im Betrieb** `Notification` von Electron: Titel „Aufgabe fällig“, „Frist erreicht“ bzw. „5 Aufgaben fällig“, Text „<Titel> · <Liste>“, ohne Knöpfe.
   - Gezeigt wird immer, auch wenn THub im Vordergrund ist; gleich gebündelt wie die Hinweise. Eine neue Sammel-Benachrichtigung ersetzt die alte.
   - **Schliessen:** Der Kern schliesst die Benachrichtigung beim Quittieren.
   - **Klick:** Der Port meldet ihn an den Kern. Der holt das Fenster nach vorne, auch aus dem minimierten Zustand, und schickt der Oberfläche ein Ereignis „Aufgabe zeigen“ (bei der Sammel-Benachrichtigung nur die Übersicht).
   - **Port „Fenster nach vorne“** (neu): Der Kern hat bisher keinen Weg zum Fenster. Im Betrieb ruft der Port `bringWindowToFront` aus `src/main/main.ts` auf, in Tests zeichnet er auf.
   - **App-Kennung:** Damit Windows die Benachrichtigungen THub zuordnet, setzt der Hauptprozess `app.setAppUserModelId`. In der installierten THub (`app.isPackaged`) ist es die `appId` des Installers (`ch.custom.thub`), im Entwicklungsstart eine eigene (`ch.custom.thub.dev`). Sonst ordnete Windows die Entwicklungs-THub in Taskleiste und Infocenter der installierten zu.
   - Unterdrückt Windows sie (etwa „Nicht stören“), bleibt der Hinweis in THub; der Port meldet keinen Fehler.
   - **Grenze:** Electron schliesst nur Benachrichtigungen, die der laufende Prozess erzeugt hat. Benachrichtigungen aus einem früheren Lauf bleiben im Infocenter; das steht im Handbuch.
   - **Testbar bauen:** Im Testlauf wirft jeder Import von `electron` (Alias auf `test/support/noElectron.ts`). `Notification` und `app` werden dem Port deshalb hineingereicht, wie `nativeTheme` an `src/main/theme.ts`.
   - **Testmodus** (`THUB_TEST_HIDDEN=1`): Der Port zeigt nichts und schreibt nur eine Zeile in die Ausgabe („Testmodus: Windows-Benachrichtigung ‚Aufgabe fällig‘ – Installer testen · THub“). **Agenten erzeugen nie echte Windows-Benachrichtigungen.**
8. **Doku:**
   - Handbuch: Abschnitt „Aufgaben“ → „Erinnerungen“, mit der Grenze bei Benachrichtigungen aus einem früheren Lauf. Der Satz „Windows-Benachrichtigungen … gibt es nie“ im Abschnitt „Hinweise im Fenster“ und der Punkt „Windows-Benachrichtigungen und Blinken in der Taskleiste“ in der Liste dessen, was bewusst nicht dabei ist, gelten künftig nur für den Claude-Status.
   - Spezifikation von THub 2: Der Ausschluss „Windows-Benachrichtigungen“ gilt nur noch für den Claude-Status, mit Verweis auf die Aufgaben.
   - Changelog.

## Akzeptanzkriterien

- [x] Kern-Tests mit steuerbarer Uhr (`test/workspace/`), aufzeichnender Port Benachrichtigungen (gezeigt, geschlossen, Klick einspeisbar):
  - Termin mit Uhrzeit und ohne (09:00 und eine geänderte `reminderTime`);
  - Frist-Erinnerung zusätzlich, nur eine bei gleichem Zeitpunkt;
  - keine Erinnerung für Erledigtes;
  - ein neuer Termin macht die Erinnerung wieder scharf;
  - Quittieren über jede Reaktion (vier Knöpfe, Schliessen, Klick auf die Benachrichtigung, Erledigen über Claude, Löschen, Ändern), jeweils mit Schliessen der Benachrichtigung und gespeichertem `acknowledged`;
  - „Später“ mit allen vier Zeiten, auch an einem Montag, über einen Monatswechsel und bei einer Frist-Erinnerung;
  - drei einzeln, vier gebündelt, der Sammelhinweis zählt hoch, die Sammel-Benachrichtigung wird ersetzt;
  - verpasste nach einem Neustart einzeln und gesammelt;
  - unquittierte kommen nach einem Neustart wieder, quittierte nicht;
  - Erinnerungen bei ausgeschalteten „Hinweisen im Fenster“;
  - die Uhr springt vorwärts (Ruhezustand): Nachholen spätestens nach der Minutenprüfung. Dafür bekommt `FakeClock` eine Methode `jump(ms)`, die die Zeit vorstellt, ohne Zeitgeber auszulösen (`advance` löst alle dazwischen aus);
  - ein Termin in 60 Tagen plant keinen Zeitgeber über die nächste Minutenprüfung hinaus und erinnert nicht vorher;
  - Termin ändern, während die Erinnerung steht: Hinweis und Benachrichtigung schliessen, `acknowledged` hält den alten Wert, der neue erinnert zu seiner Zeit;
  - Klick auf die Benachrichtigung: Port „Fenster nach vorne“ aufgerufen, Aufgaben-Tab offen, Ereignis „Aufgabe zeigen“.
- [x] Reine Tests der Regeln (Zeitpunkt, Fälligkeit, „Später“, Bündeln) ohne Kern.
- [x] Tests des Ports (`test/main/`, `Notification` und `app` hineingereicht): Testmodus nur mit Ausgabe, Zeigen, Schliessen, Klick-Meldung, `setAppUserModelId` gepackt mit der Kennung des Installers und ungepackt mit `ch.custom.thub.dev`.
- [x] Markup (`renderToStaticMarkup`): Hinweis `reminder` normal und als Frist (orange), `reminderBatch` normal und verpasst, Menü „Später“.
- [x] In der Test-App über CDP auf der eigenen Seite (Ordner von `claude.exe` für die Test-App aus dem PATH genommen oder nachgemachtes `claude` aus `test/shells/stub/` vorne, wie in Ticket 44):
  - Eine Aufgabe mit Termin in einer Minute (über MCP an die Test-App) ergibt den Hinweis und in der Ausgabe die Zeile des Testmodus.
  - „Später → in 1 Stunde“ verschiebt den Termin in der Übersicht.
  - „Öffnen“ zeigt die aufgeklappte Aufgabe.
  - Ein Neustart der Test-App über einen Termin hinweg zeigt die verpasste Erinnerung.
  - Bildschirmfotos hell und dunkel per `PrintWindow`, auch mit einem Hinweis von Claude daneben.
- [x] Die bisherigen Tests laufen weiter, auch Hinweise und ihre Lage.
- [x] Handbuch, beide Spezifikationen und Changelog beschreiben das Verhalten (den Changelog ergänzt der Koordinator beim Zusammenführen).
- [x] Typecheck, `npm test` und der Build sind grün.

## Abnahme von Hand

Mit dem Installer, denn im Entwicklungsstart zeigt Windows die Benachrichtigungen unter Umständen nicht, weil die Verknüpfung mit der App-Kennung fehlt.

- [ ] Eine Erinnerung zur vollen Minute: Hinweis in THub und Windows-Benachrichtigung „Aufgabe fällig“.
- [ ] THub minimiert, Klick auf die Benachrichtigung: THub kommt nach vorne, und die Aufgabe ist in der Übersicht aufgeklappt.
- [ ] „Erledigt“ im Hinweis: Die Benachrichtigung verschwindet auch aus dem Infocenter von Windows.
- [ ] „Später → morgen früh“: Der Termin steht morgen um 09:00.
- [ ] Frist erreicht: oranger Hinweis „Frist erreicht“.
- [ ] THub über einen Termin hinweg geschlossen und wieder gestartet: Die verpasste Erinnerung erscheint.
- [ ] „Nicht stören“ in Windows an: Der Hinweis in THub erscheint trotzdem.
- [ ] Aussehen hell und dunkel, auch neben einem Hinweis von Claude.

## Hinweise

- **Ausserhalb dieses Tickets:**
  - die Erinnerungszeit im Einstellungsdialog und „Mit Windows starten“ (Ticket 48);
  - Knöpfe in der Windows-Benachrichtigung;
  - Weiterlaufen im Infobereich nach dem Schliessen.
- Die Spielregeln aus [`README.md`](README.md) gelten, besonders der Testmodus: Ohne `THUB_TEST_HIDDEN=1` die App nie starten, damit keine echte Benachrichtigung entsteht.
- Fundstellen:
  - Hinweise im Kern und ihre Tests: `src/main/workspace/toasts.ts`, `test/workspace/toasts.test.ts`, `test/workspace/openPointsToasts.test.ts`;
  - Hinweise in der Oberfläche: `src/renderer/toasts/`;
  - Fenster nach vorne holen und Einzelinstanz: `src/main/main.ts`;
  - Port Uhr: `src/main/workspace/ports.ts`, im Betrieb `systemClock` in `src/main/system.ts`, nachgemacht in `test/support/fakes.ts` (`FakeClock`);
  - Vorbild für Electron als Parameter: `src/main/theme.ts`;
  - Vorbild für einen Port mit Testmodus: Wachhalten (`src/main/keepAwake.ts`, `test/main/keepAwake.test.ts`).

## Hinweise aus der Umsetzung

- **Abweichungen und Festlegungen:**
  - **Eine Erinnerung pro Aufgabe und Prüfung:** Werden Termin und Frist einer Aufgabe in derselben Prüfung fällig, nicht nur bei gleichem Zeitpunkt (etwa beide verpasst oder nach einem Ruhezustand), gibt es nur die Frist-Erinnerung; sie gehört zu beiden Werten und quittiert beide. Sonst stünden zwei Karten zur selben Aufgabe nebeneinander. Wird die Frist fällig, während die Erinnerung zum Termin noch steht, kommt sie zusätzlich, wie im Ticket. Vom Nutzer mit „ok“ zur Kenntnis genommen.
  - **Überholt:** Eine stehende Erinnerung gilt als quittiert, sobald ihre Aufgabe erledigt oder gelöscht ist oder sich einer der Werte ändert, zu denen sie gehört. Eine neue Frist lässt die Erinnerung zum Termin stehen; Titel und Liste im Hinweis folgen Änderungen. Beim Löschen einer Liste verschwinden die Erinnerungen ihrer Aufgaben ohne Quittieren (die Aufgaben sind endgültig weg).
  - **Sofort fällig:** Ein Wert, der beim Erfassen oder Ändern schon erreicht ist (etwa „heute“ um 10:15 bei `reminderTime` 09:00), erinnert sofort; die Regeln kennen keine Ausnahme für neue Aufgaben. Vom Nutzer mit „ok“ zur Kenntnis genommen.
  - **Sammelhinweis:** eine Zeile pro Aufgabe. Wird eine Aufgabe darin anders erledigt, gelöscht oder geändert, zählt er herunter (die Sammel-Benachrichtigung bleibt, bis er leer ist). „Verpasst“ heisst er nur, solange alle darin beim Start schon fällig waren; kommen danach weitere dazu, heisst er „N Aufgaben fällig“. Einzahl „1 Aufgabe fällig“, „1 verpasste Erinnerung“. Die Sammel-Benachrichtigung nennt die ersten drei Titel („A, B, C und 2 weitere“).
  - **Beenden:** Beim geordneten Beenden schliesst der Kern die Windows-Benachrichtigungen der unquittierten Erinnerungen; sie kommen beim nächsten Start als verpasst mit einer neuen Benachrichtigung wieder. So liegen nach einem Neustart keine doppelten im Infocenter. Vom Nutzer mit „ok“ zur Kenntnis genommen.
  - **Karte:** nicht anklickbar, nur ihre Knöpfe (wie „gelöscht“), damit nichts aus Versehen quittiert wird. `openToast` auf eine Erinnerung wirkt wie „Öffnen“, `dismissToast` wie `×`. Das Menü „Später ▾“ nennt rechts den neuen Termin („11:15“, „Mi 02.12. 09:00“); es geht über dem Knopf auf, wenn darunter kein Platz ist (neu in `Menu.tsx` für alle Menüs an einem Element).
  - **„Aufgabe zeigen“:** Der Kern öffnet den Aufgaben-Tab, hebt einen Filter auf, der die Aufgabe verbirgt (bei einer erledigten schaltet er „Erledigte“ ein), und meldet `showTask`; die Oberfläche ruft `tasksOverview.show`. Beim Sammelhinweis öffnet er nur den Tab, ohne Ereignis.
  - **Testmodus:** Ausser der Zeile beim Zeigen schreibt der Port beim Schliessen „Testmodus: Windows-Benachrichtigung „Aufgabe fällig“ geschlossen“; „Fenster nach vorne“ schreibt „Testmodus: Das Fenster käme jetzt nach vorne.“ (auch beim zweiten Start). In der Zeile stehen doppelte Anführungszeichen wie in der Oberfläche.
  - **README:** Der Punkt „Aufgaben über Claude“ nennt die Erinnerungen. Den Changelog ergänzt der Koordinator.
- **Vertrag:**
  - **Gemeinsam** (`src/shared/reminders.ts`): `ReminderKind`, `ReminderValues`, `reminderAt`, `dueReminders(tasks, reminderTime, now, open?)`, `nextReminderAt`, `reminderOutdated`, `LaterChoice`, `LATER_CHOICES`, `isLaterChoice`, `laterTermin`, `remindersBundled`, `reminderTitle`, `reminderBatchTitle`, `reminderBatchBody`, `reminderBody`, `BATCH_SHOWN_TITLES`. In `types.ts`: `ToastKind` `reminder` (`taskId`, `title`, `list`, `reminder`) und `reminderBatch` (`count`, `titles`, `missed`), `ReminderAction`, Befehl `reminderAction` (`toastId`, `action`, `later?`), Ereignis `showTask` (`taskId`).
  - **Ports** (`ports.ts`): `Notifications.show(content, clicked)` → `CloseNotification`; `AppWindow.bringToFront()`; beide in `WorkspacePorts` (`notifications`, `window`). Im Betrieb `src/main/notifications.ts` (`createNotifications({ testMode, Notification })`, `ElectronNotifications`, `TestModeNotifications`, `setAppId(app)` mit `PACKAGED_APP_ID` und `DEV_APP_ID`) und `bringWindowToFront` in `main.ts`.
  - **Kern:** `TaskReminders` (`src/main/workspace/taskReminders.ts`, `REMINDER_CHECK_MS` = 60 000): `start`, `tasksChanged`, `reminderTimeChanged`, `owns`, `act`, `taskDeleting`, `stop`. Der Workspace-Kern ruft `tasksChanged` aus dem Rückruf des Aufgaben-Kerns (vor dem Ereignis `tasks`), `reminderTimeChanged` in `updateSettings`, `taskDeleting` vor `TaskCore.delete`, `stop` in `shutdown`. `TaskCore.acknowledge(id, values)`. `ToastBoard.showReminder(content)` und `updateReminder(toastId, content)` mit `ReminderToastContent`. `Workspace.reminderAction(toastId, action, later?)`.
  - **Oberfläche:** `src/renderer/toasts/ReminderCards.tsx` (`ReminderToastCard`, `ReminderBatchToastCard`, `laterMenuEntries`), `reminderText.ts` (`reminderText`, `reminderBatchText`, `laterMenuItems`, `REMINDER_BUTTONS`, `REMINDER_BATCH_OPEN`), `BellIcon`. `Toasts` nimmt `reminderTime`; `useWorkspace(onGroupCreated, onShowTask)`.
  - **Tests:** `FakeClock.jump(ms)` (die Uhr springt vor, wartende Zeitgeber behalten ihre restliche Zeit) und `pendingDelays()`, `FakeNotifications` (`shown` mit `closed` und `click()`, `open()`), `FakeWindow` (`fronts`), `TestWorkspace.notifications`, `.window` und `restart({ downtimeMs })`.
- **Für Ticket 48:**
  - **`reminderTime`:** Sie steht schon in `Settings` und wird in `normalizeSettings` geprüft (`isTimeOfDay`, sonst 09:00). `Workspace.updateSettings` erkennt eine Änderung (`reminderTimeChanged`), ruft `this.reminders.reminderTimeChanged()` (bewertet sofort neu und plant den nächsten Zeitpunkt) und meldet `tasks`. Der Einstellungsdialog muss also nur `updateSettings({ reminderTime })` schicken; stehende Erinnerungen bleiben, weil sie an ihrem Wert hängen, nicht an der Zeit.
  - **Einstellungen im Kern:** `Settings` in `src/shared/types.ts`, gelesen in `normalizeSettings` (`src/main/workspace/schema.ts`), geändert in `Workspace.updateSettings`; Nebenwirkungen pro Einstellung stehen dort hinter dem Speichern (Beispiel `reportKeepAwake` für das Wachhalten: meldet die Stufe beim Start und nur bei einer Änderung an den Port).
  - **Port Autostart:** Vorbild ist der Port Benachrichtigungen: Schnittstelle in `ports.ts` und `WorkspacePorts`, Umsetzung in einem eigenen Modul unter `src/main/` mit hineingereichtem `app` (wie `setAppId` hier und `nativeTheme` in `theme.ts`), Testmodus als eigene Klasse mit einer Zeile in der Ausgabe (`TestModeNotifications`, `TestModeKeepAwake`), Wahl in einer `create…`-Funktion, verdrahtet in `main.ts`; nachgemacht in `test/support/fakes.ts` und in `test/support/harness.ts` sowie `test/shells/harness.ts` eingetragen. Der Kern meldet wie beim Wachhalten (`reportKeepAwake`) beim Start und bei jeder Änderung von `openAtLogin`. Im Entwicklungsstart tut der Port nichts (`app.isPackaged`).
- **Tests:** `test/workspace/reminderRules.test.ts` (26, rein: Zeitpunkt, Fälligkeit auch mit offenen Erinnerungen, nächster Zeitpunkt, überholt, „Später“ über Mitternacht, Monats- und Jahreswechsel und an einem Montag, Bündeln, Texte), `test/workspace/reminders.test.ts` (53, Workspace-Kern mit der echten lokalen Schnittstelle und steuerbarer Uhr: alle Fälle der Akzeptanzkriterien, dazu `reminderTime` prüft sofort neu, kein Countdown, Titel folgt, Löschen der Liste, unbrauchbare Werte, Sammelhinweis zählt herunter und nimmt die Frist einer Aufgabe darin auf, Neustart mit Aufgaben-Datei von Hand, kein Zeitgeber nach dem Beenden), `test/main/notifications.test.ts` (11: Zeigen, Klick, Schliessen, nicht unterstützt, gescheitert, Erzeugen wirft, Testmodus mit einem `Notification`, das jede Benutzung laut scheitern lässt und nie benutzt wird, App-Kennung gegen `build.appId` aus `package.json`), `test/renderer/reminderCards.test.ts` (9: Termin, Frist, Sammelhinweis normal und verpasst, Menü „Später“). Gegenprobe: Ohne die Grenze von 60 Sekunden beim Planen scheitern die Tests „Ruhezustand“ und „60 Tage“. `npm test`: 1831 Tests in 81 Dateien. `npm run test:shells`: 508 bestanden, 19 übersprungen (unverändert). Ein Lauf nach der Pause hatte einen Fehlschlag, dessen Name die gekürzte Ausgabe nicht festhielt; der Code war seit dem grünen Lauf davor unverändert (nur Doku), und die Wiederholung war grün, wie bei den Lastfehlern des Starters aus den Tickets 43 und 44.
- **In der App geprüft** (Testmodus, eigener Datenordner mit `cmd` als Standard-Shell, Ordner von `claude.exe` aus dem PATH genommen und ein eigenes harmloses `claude.cmd` vorne, `Emulation.setFocusEmulationEnabled` und CDP nur auf der eigenen Seite, Debug-Port zufällig und vorher probeweise belegt, `--disable-features=CalculateNativeWinOcclusion`, Bildschirmfotos per `PrintWindow`, harte Zeitgrenze, danach nur der eigene Prozessbaum beendet), drei Läufe, im letzten alle 24 Prüfungen bestanden. In den beiden früheren lagen die Fehlschläge am Prüfskript (eine Karte glitt noch hinaus; eine erwartete Liste); ein Lauf wurde beim Pausieren abgebrochen:
  - **Termin in der nächsten Minute** über einen MCP-Aufruf an die Test-App: vorher kein Hinweis; innerhalb von 0,15 s nach Beginn der Minute (abgefragt alle 0,15 s) der Hinweis „Aufgabe fällig · Allgemein / Installer testen“ und in der Ausgabe „Testmodus: Windows-Benachrichtigung „Aufgabe fällig“ – Installer testen · Allgemein“.
  - **Frist** in der Vergangenheit: sofort der orange Hinweis „Frist erreicht · Post“ (Rand `--task-today`) und seine Zeile in der Ausgabe.
  - **Hinweis von Claude daneben:** offene Punkte über `/claude/launch` und die Hooks `SessionStart`, `UserPromptSubmit` und `Stop` an die eigene Schnittstelle; drei Karten übereinander.
  - **„Später → in 1 Stunde“** per Klick über CDP: Das Menü ging über dem Knopf auf, mit den vier Zeiten und rechts dem neuen Termin. Danach stand der Termin auf jetzt plus eine Stunde, `acknowledged` hielt den alten Wert, in der Ausgabe „… geschlossen“, und die Übersicht zeigte den neuen Termin.
  - **„Öffnen“** aus einem anderen Tab: Aufgaben-Tab aktiv, die Aufgabe aufgeklappt und im sichtbaren Bereich, der Hinweis weg.
  - **Vier zur selben Minute:** ein Sammelhinweis „4 Aufgaben fällig“ mit drei Titeln und „+ 1 weitere“, eine einzige Sammel-Benachrichtigung; „Übersicht öffnen“ quittierte alle.
  - **Neustart über einen Termin hinweg:** geordnet beendet, nach dem Termin neu gestartet: die verpasste Erinnerung einzeln, mit ihrer Zeile in der Ausgabe (die Aufgabe lag in der Liste des Test-Datenordners, weil der nachgemachte `SessionStart` des cmd-Tabs dort begann); beim Beenden „… geschlossen“ für die unquittierte. `aufgaben.json` hielt die quittierten Werte.
  - **Bildschirmfotos** hell und dunkel: Termin, Frist (orange) und offene Punkte von Claude übereinander, das offene Menü „Später“, die aufgeklappte Aufgabe, der Sammelhinweis, die verpasste Erinnerung. Alles lesbar; Orange und Neutral gut zu unterscheiden.
- **Grenzen:** Ob Windows die echte Benachrichtigung zeigt, ein Klick darauf THub aus dem minimierten Zustand nach vorne holt und „Erledigt“ sie aus dem Infocenter nimmt, zeigt nur die Abnahme mit dem Installer (Agenten erzeugen nie echte Benachrichtigungen). Im Entwicklungsstart zeigt Windows sie unter Umständen nicht, weil keine Verknüpfung die Kennung `ch.custom.thub.dev` trägt. Einen Klick auf eine Benachrichtigung aus einem früheren Lauf bekommt THub nicht gemeldet.
