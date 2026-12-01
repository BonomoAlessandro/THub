# 47 – Erinnerungen mit Hinweis und Windows-Benachrichtigung

Status: `ready-for-agent` · Typ: AFK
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

- [ ] Kern-Tests mit steuerbarer Uhr (`test/workspace/`), aufzeichnender Port Benachrichtigungen (gezeigt, geschlossen, Klick einspeisbar):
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
- [ ] Reine Tests der Regeln (Zeitpunkt, Fälligkeit, „Später“, Bündeln) ohne Kern.
- [ ] Tests des Ports (`test/main/`, `Notification` und `app` hineingereicht): Testmodus nur mit Ausgabe, Zeigen, Schliessen, Klick-Meldung, `setAppUserModelId` gepackt mit der Kennung des Installers und ungepackt mit `ch.custom.thub.dev`.
- [ ] Markup (`renderToStaticMarkup`): Hinweis `reminder` normal und als Frist (orange), `reminderBatch` normal und verpasst, Menü „Später“.
- [ ] In der Test-App über CDP auf der eigenen Seite (Ordner von `claude.exe` für die Test-App aus dem PATH genommen oder nachgemachtes `claude` aus `test/shells/stub/` vorne, wie in Ticket 44):
  - Eine Aufgabe mit Termin in einer Minute (über MCP an die Test-App) ergibt den Hinweis und in der Ausgabe die Zeile des Testmodus.
  - „Später → in 1 Stunde“ verschiebt den Termin in der Übersicht.
  - „Öffnen“ zeigt die aufgeklappte Aufgabe.
  - Ein Neustart der Test-App über einen Termin hinweg zeigt die verpasste Erinnerung.
  - Bildschirmfotos hell und dunkel per `PrintWindow`, auch mit einem Hinweis von Claude daneben.
- [ ] Die bisherigen Tests laufen weiter, auch Hinweise und ihre Lage.
- [ ] Handbuch, beide Spezifikationen und Changelog beschreiben das Verhalten.
- [ ] Typecheck, `npm test` und der Build sind grün.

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

## Übergabe (Stand 2026-12-01)

Auf Wunsch des Nutzers pausiert, sobald die Implementierung fertig war. Status bleibt `ready-for-agent`.

- **Fertig (Code und automatische Tests):**
  - **Reine Regeln** in `src/shared/reminders.ts` (gemeinsam, weil das Menü „Später“ der Oberfläche die Zeiten braucht): `reminderAt`, `dueReminders(tasks, reminderTime, now, open?)`, `nextReminderAt`, `reminderOutdated`, `LaterChoice`, `LATER_CHOICES`, `isLaterChoice`, `laterTermin`, `remindersBundled`, Texte (`reminderTitle`, `reminderBatchTitle`, `reminderBatchBody`, `reminderBody`).
  - **Erinnerungen des Aufgaben-Kerns** in `src/main/workspace/taskReminders.ts` (`TaskReminders`: `start`, `tasksChanged`, `reminderTimeChanged`, `owns`, `act`, `taskDeleting`, `stop`): ein Zeitgeber zum nächsten Zeitpunkt, höchstens 60 s (`REMINDER_CHECK_MS`), bei jedem Auslösen und jeder Änderung neu bewertet; verpasste beim Laden; Quittieren mit dem alten Wert (`TaskCore.acknowledge`), sofort geschrieben; Bündeln; „Später“, „Öffnen“, Klick auf die Benachrichtigung. Der Workspace-Kern ruft `tasksChanged` aus dem Rückruf des Aufgaben-Kerns, `reminderTimeChanged` in `updateSettings`, `taskDeleting` vor dem Löschen, `stop` beim Beenden; `reminderAction`, `openToast` und `dismissToast` gehen an `act`; „Aufgabe zeigen“ (`revealTask`) öffnet den Aufgaben-Tab, hebt einen verbergenden Filter auf und meldet `showTask`.
  - **Hinweise:** `ToastKind` `reminder` und `reminderBatch` (`ToastBoard.showReminder`, `updateReminder`), Befehl `reminderAction`, Ereignis `showTask` in `src/shared/types.ts`.
  - **Ports:** `Notifications` und `AppWindow` in `ports.ts` und `WorkspacePorts`; im Betrieb `src/main/notifications.ts` (`createNotifications({ testMode, Notification })`, `ElectronNotifications`, `TestModeNotifications`, `setAppId(app)`: gepackt `ch.custom.thub`, ungepackt `ch.custom.thub.dev`) und `bringWindowToFront` in `main.ts` (im Testmodus nur eine Zeile in der Ausgabe).
  - **Oberfläche:** `src/renderer/toasts/ReminderCards.tsx` und `reminderText.ts` (Karte zum Termin, orange zur Frist, Sammelhinweis, Menü „Später ▾“ mit dem neuen Termin rechts), `BellIcon`, CSS in `app.css`; `useWorkspace` meldet `showTask` an `tasksOverview.show`. `Menu.tsx` geht über dem Element auf, wenn darunter kein Platz ist.
  - **Tests:** `test/workspace/reminderRules.test.ts` (26), `test/workspace/reminders.test.ts` (53, alle Fälle der Kern-Kriterien), `test/main/notifications.test.ts` (11, Testmodus erzeugt nie ein `Notification`), `test/renderer/reminderCards.test.ts` (9). `FakeClock.jump(ms)` und `pendingDelays()`, `FakeNotifications`, `FakeWindow`, `restart({ downtimeMs })` im Testgerüst. Gegenprobe: Ohne die Grenze von 60 s scheitern „Ruhezustand“ und „60 Tage“.
  - **Doku:** Handbuch (neuer Abschnitt „Erinnerungen“; „Hinweise im Fenster“ und „Bewusst nicht dabei“ gelten für Windows-Benachrichtigungen nur noch beim Claude-Status), Spezifikation „Aufgaben“ (Umsetzung unter „Erinnerungen“, „Überblick“/Testmodus und „IPC“), Spezifikation THub 2 (Story 55 und „Ausserhalb des Umfangs“ mit Verweis), `docs/entwicklung.md`, README.
- **Testergebnis beim Pausieren:** `npm run typecheck` grün; `npm test` 1831 Tests in 81 Dateien grün (vorher 1732). Vorher im selben Stand: `npm run test:shells` 508 bestanden, 19 übersprungen; `npm run build` grün.
- **Fehlt noch:**
  - **Prüfung in der Test-App über CDP und Bildschirmfotos** (aufgeschoben). Ein erster, vorläufiger Lauf lief schon (Testmodus, eigener Datenordner, eigenes `claude.cmd`, Debug-Port vorher probeweise belegt, weil zufällige Ports in von Windows reservierten Bereichen scheiterten): Hinweis 30 bis 40 ms nach Beginn der Terminminute samt Zeile des Testmodus, oranger Frist-Hinweis neben offenen Punkten von Claude, „Später → in 1 Stunde“ verschob den Termin in der Übersicht, „Öffnen“ zeigte die aufgeklappte Aufgabe, Sammelhinweis bei vier, verpasste Erinnerung nach einem Neustart, „… geschlossen“ beim Beenden. Das muss morgen noch einmal vollständig laufen; die Aufgaben landeten dort nach dem nachgemachten `SessionStart` in der Liste des Test-Datenordners, nicht in „Allgemein“ (Folge des Aufbaus, kein Fehler).
  - Abschnitt „Erinnerungen (Ticket 47)“ in `docs/abnahme.md` (die Punkte „Abnahme von Hand“ oben, die mit neuen Aufgaben mit **[Claude]** markiert).
  - Status `erledigt`, Haken an den Akzeptanzkriterien, Abschnitt „Hinweise aus der Umsetzung“ (aus dieser Übergabe), „Stand“ in `docs/tickets/README.md`.
  - Changelog (Koordinator).
- **Nächste Schritte:** CDP-Prüfung wie in `docs/entwicklung.md` unter „Erinnerungen prüfen (Ticket 47)“ mit Bildschirmfotos hell und dunkel; danach Abnahme-Abschnitt, Ticket abschliessen, committen.
- **Festlegungen, die vom Ticket abweichen oder es genauer machen** (offene Fragen an den Nutzer, falls er es anders will):
  - **Eine Erinnerung pro Aufgabe und Prüfung:** Werden Termin und Frist in derselben Prüfung fällig, nicht nur bei gleichem Zeitpunkt (etwa beide verpasst oder nach einem Ruhezustand), gibt es nur die Frist-Erinnerung; sie quittiert beide.
  - **Sofort fällig:** Ein Wert, der beim Erfassen schon erreicht ist (etwa „heute“ ohne Uhrzeit um 10:15), erinnert sofort.
  - **Beim Beenden** schliesst THub die Windows-Benachrichtigungen unquittierter Erinnerungen; sie kommen beim nächsten Start neu.
  - **Sammelhinweis:** eine Zeile pro Aufgabe; zählt herunter, wenn eine Aufgabe darin anders erledigt, gelöscht oder geändert wird; „verpasst“ nur, solange alle darin verpasst sind.
  - **Karte** nicht anklickbar, nur ihre Knöpfe (wie „gelöscht“); in der Zeile des Testmodus doppelte Anführungszeichen („Testmodus: Windows-Benachrichtigung „Aufgabe fällig“ – Installer testen · THub“), dazu eine Zeile beim Schliessen.
- **Für Ticket 48:** `reminderTime` ist schon in `Settings` und `normalizeSettings`; `Workspace.updateSettings` ruft bei einer Änderung `this.reminders.reminderTimeChanged()` (sofort neu bewertet) und meldet `tasks`; der Dialog muss nur `updateSettings({ reminderTime })` schicken. Vorbild für den Port Autostart: der Port Benachrichtigungen (Schnittstelle in `ports.ts`, Modul unter `src/main/` mit hineingereichtem `app`, Testmodus als eigene Klasse mit einer Zeile in der Ausgabe, `create…`-Funktion in `main.ts`, nachgemacht in `test/support/fakes.ts`, eingetragen in beiden Testgerüsten); melden wie `reportKeepAwake` beim Start und bei jeder Änderung von `openAtLogin`.
