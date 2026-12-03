# 51 – Mehrere Termine pro Aufgabe

Status: `erledigt` (2026-12-02, Abnahme von Hand siehe `docs/abnahme.md`) · Typ: AFK
Blockiert durch: –
Herkunft: Wunsch des Nutzers am 2026-12-02. Er wollte an zwei Tagen an dieselbe Aufgabe erinnert werden; Claude hat dafür zwei Aufgaben angelegt, weil eine Aufgabe nur einen Termin hat.
Spezifikation: [aufgaben.md](../specs/aufgaben.md), neue User Stories ab 97; Abschnitte „Datenmodell und Aufgaben-Datei“, „Claude-Werkzeuge über die lokale Schnittstelle“, „Erinnerungen“, „Oberfläche“, „Gemeinsame Regel: Zeitleiste“

## Ziel

Eine Aufgabe hat beliebig viele Termine statt höchstens einen. Jeder Termin erinnert für sich. „Erinnere mich am Montag und am Mittwoch an den Bericht“ ergibt **eine** Aufgabe mit zwei Terminen, nicht zwei Aufgaben. Die Frist bleibt eine.

```
Zeitleiste:
  DIESE WOCHE
  ○  Bericht abgeben              ● THub    Mo 07.12. +1    bis Fr 11.12.

Aufgeklappt:
  ○  Bericht abgeben              ● THub    Mo 07.12. +1    bis Fr 11.12.
     Titel    [Bericht abgeben                          ]
     Notiz    [                                         ]
     Termine  [Mo 07.12.2026] [09:00]  Entfernen
              [Mi 09.12.2026] [     ]  Entfernen
              + Termin
     Frist    [Fr 11.12.2026] [     ]  Entfernen
     Liste    [THub ▾]
```

## Vom Nutzer bestätigt (2026-12-02)

- Eine Aufgabe hat beliebig viele Termine; die Frist bleibt eine.
- Jeder Termin erinnert für sich. „Später“ verschiebt nur den Termin, zu dem die Erinnerung gehört; „Erledigt“ schliesst die ganze Aufgabe.
- Die Zeitleiste ordnet nach dem nächsten offenen Termin.
- Aufgeklappt gibt es „+ Termin“.
- Claude versteht „Erinnere mich am Montag und am Mittwoch“ als eine Aufgabe mit zwei Terminen.

## Einzelheiten, vom Nutzer ebenfalls bestätigt (2026-12-02)

Der Koordinator hat sie beim Schreiben festgelegt, der Nutzer hat sie danach bestätigt:

- **Höchstens 10 Termine** pro Aufgabe beim Erfassen und Ändern (Werkzeuge und „+ Termin“). Das schützt die Übersicht vor einem Aufruf, der Dutzende Termine setzt. „Später“ und das Lesen der Datei kennen keine Grenze.
- **Vergangene Termine bleiben stehen**, bis der Nutzer sie entfernt, wie heute der eine Termin. Aufgeklappt sind quittierte vergangene Termine gedämpft.
- **„Später“ an einer Frist-Erinnerung** fügt einen Termin hinzu (heute überschreibt es den einen Termin). Gehört die Erinnerung zugleich zu Terminen, ersetzt es diese.
- **In der Zeile** steht der massgebliche Termin (siehe unten), dahinter „+N“ für die weiteren offenen Termine; der Tooltip nennt alle.
- **Claude ändert Termine als ganze Liste:** `aufgabe_aendern` nimmt die vollständige neue Liste. Für „erinnere mich zusätzlich am Freitag“ liest Claude die Termine aus `aufgaben_auflisten` und gibt alle mit. Das hält die Werkzeuge klein.

## Was gebaut wird

1. **Datenmodell** (`src/shared/tasks.ts`, `taskSchema.ts`):
   - `termin: string | null` wird `termine: string[]`. Gespeichert ohne Doppelte und lexikografisch sortiert; das ergibt die Reihenfolge nach Datum und am selben Tag den Termin ohne Uhrzeit zuerst.
   - `acknowledged.termin` wird `acknowledged.termine: string[]`: die Termine, deren Erinnerung quittiert ist. Es enthält nur Werte, die in `termine` stehen; Werte, die wegfallen, fallen bei jeder Änderung auch dort weg. Ein entfernter und später wieder gesetzter Termin erinnert also wieder, und ein geänderter Termin ist wie heute wieder scharf (Story 47).
   - `aufgaben.json` bekommt **Schema-Version 2**. Version 1 wird beim Lesen übernommen: `termin` → `termine` (`[termin]` oder `[]`), `acknowledged.termin` → `acknowledged.termine`, wenn der Wert noch der Termin ist. Geschrieben wird immer Version 2. Tolerant wie bisher: ungültige Einträge in `termine` fallen weg, Doppelte werden zusammengefasst.
   - `TaskEdit` (Änderungen von Hand und über Claude) nimmt `termine` als vollständige neue Liste.
2. **Massgeblicher Termin und Zeitleiste** (`src/shared/timeline.ts`):
   - **Massgeblich** ist der früheste nicht quittierte Termin; sind alle quittiert, der späteste. Mit einem einzigen Termin ist das genau das heutige Verhalten.
   - Der **Ordnungswert** ist der frühere von massgeblichem Termin und Frist; Gruppen, Reihenfolge und die Zahl am Knopf folgen daraus wie bisher. Beispiel: Termine Mo und Mi; nach dem Quittieren am Montag rückt die Aufgabe am Dienstag unter „Morgen“.
   - `terminText` ist der Text des massgeblichen Termins wie heute, dazu neu `moreTermine` (Zahl der übrigen nicht quittierten Termine) und `termineTexts` (alle Termine, für den Tooltip). `taskDateTexts` (Kurzmeldung) liefert dasselbe.
3. **Erinnerungen** (`src/shared/reminders.ts`, `src/main/workspace/taskReminders.ts`):
   - Jeder nicht quittierte Termin, dessen Zeitpunkt erreicht ist, ist fällig. `ReminderValues.termin` wird `termine: string[]`.
   - **Eine Erinnerung pro Aufgabe und Prüfung** wie bisher: Werden mehrere Termine (und die Frist) derselben Aufgabe in derselben Prüfung fällig, etwa nach einem Neustart, gibt es eine Erinnerung, die zu allen gehört. Quittieren quittiert alle.
   - Wird ein weiterer Termin fällig, während eine Erinnerung zu einem früheren Termin derselben Aufgabe noch steht, gehört die stehende Erinnerung auch zu ihm. Keine zweite Karte; die Windows-Benachrichtigung kommt neu (die alte schliesst), damit der Nutzer zum neuen Zeitpunkt etwas merkt. Wie bisher kommt eine Frist-Erinnerung zusätzlich, wenn eine Termin-Erinnerung steht.
   - **„Später“** setzt einen Termin zur gewählten Zeit und quittiert die Erinnerung:
     - an einer Termin-Erinnerung ersetzt er die Termine, zu denen sie gehört;
     - an einer Frist-Erinnerung ersetzt er die Termine, zu denen sie zusätzlich gehört, sonst kommt er dazu;
     - gibt es den neuen Wert schon, bleibt er einmal stehen (und ist scharf).
   - „Erledigt“, „Öffnen“, Schliessen und der Klick auf die Windows-Benachrichtigung wirken wie bisher. Eine Erinnerung ist überholt, sobald einer ihrer Termine wegfällt oder sich ändert; weitere Termine dazu ändern an ihr nichts.
4. **Werkzeuge für Claude** (`taskTools.ts`, `taskInstructions.ts`):
   - `aufgabe_erfassen`: `termine` als Liste von Daten (`JJJJ-MM-TT` oder `JJJJ-MM-TTTHH:MM`), höchstens 10. Das alte Feld `termin` steht nicht mehr im Schema, wird aber weiter angenommen (wie `termine: [termin]`), für Sessions, die noch die alte Beschreibung kennen; beide zusammen werden vereinigt.
   - `aufgabe_aendern`: `termine` ersetzt die ganze Liste; `[]` oder `null` entfernt alle. Die Beschreibung sagt, dass Claude zum Hinzufügen oder Entfernen eines einzelnen Termins die ganze neue Liste angibt. `termin` wird auch hier weiter angenommen (ersetzt die Liste durch diesen einen Wert, `null` entfernt alle).
   - Mehr als 10 Termine lehnt das Werkzeug mit einer klaren Meldung ab, ohne etwas zu speichern. Doppelte werden ohne Fehler zusammengefasst.
   - Antworten und `aufgaben_auflisten` nennen alle Termine mit Wochentag („Termine: Mo 07.12.2026, Mi 09.12.2026 09:00“; einer: „Termin: …“, keiner: „Termin: keiner“).
   - **Anleitung an Claude** (unter 4096 Zeichen bleiben): Mehrere Zeitpunkte, an die der Nutzer bei derselben Sache denken will, sind eine Aufgabe mit mehreren Terminen, nie mehrere Aufgaben. Will er zu einer bestehenden Aufgabe zusätzlich erinnert werden, ändert Claude diese und gibt alle Termine an.
5. **Übersicht** (`src/renderer/tasks/`):
   - **Zeile:** der Text des massgeblichen Termins, dahinter gedämpft „+N“; der Tooltip auf dem Termin nennt alle Termine. Die Spalten bleiben untereinander (Subgrid aus Ticket 45).
   - **Aufgeklappt** (Ticket 46): Die Beschriftung heisst „Termine“ (bei höchstens einem „Termin“). Jeder Termin ist eine Zeile mit Datum, Uhrzeit und „Entfernen“, so wie heute das eine Feld. Ohne Termin steht eine leere Zeile da, wie heute.
   - **„+ Termin“** fügt eine leere Zeile an und setzt den Fokus in ihr Datum. Eine Zeile ohne Datum fällt beim Verlassen ohne Änderung weg. Ab 10 Terminen ist der Knopf ausgeblendet.
   - Quittierte vergangene Termine sind gedämpft; ändern und entfernen lassen sie sich trotzdem.
   - Escape, Fokus und Speichern beim Verlassen eines Felds wie bei den bestehenden Feldern für Termin und Frist.
6. **Kurzmeldung „Aufgabe erfasst“** (Ticket 50): Die Zeile mit den Daten zeigt den massgeblichen Termin mit „+N“ wie die Übersicht („Mo 07.12. +1 · bis Fr 11.12.“).
7. **Doku:**
   - Spezifikation „Aufgaben“: neue User Stories ab 97, die genannten Abschnitte samt JSON-Beispiel (Version 2) und dem Abschnitt „Ausserhalb des Umfangs“ (wiederkehrende Aufgaben bleiben draussen).
   - Handbuch, Abschnitt „Aufgaben“.
   - `docs/entwicklung.md`, Testmodus: wie man eine Aufgabe mit mehreren Terminen in der Test-App anlegt und abliest.
   - Changelog (ergänzt der Koordinator beim Zusammenführen).

## Akzeptanzkriterien

- [x] Tests des Schemas: Version 1 mit und ohne Termin, mit quittiertem und mit überholtem `acknowledged.termin`; Version 2 mit Doppelten, ungültigen Einträgen und falscher Reihenfolge; geschrieben wird Version 2.
- [x] Reine Tests der Zeitleiste: massgeblicher Termin (keiner, einer, mehrere, teils und alle quittiert), Ordnungswert mit Frist davor und danach, Gruppenwechsel nach dem Quittieren (Mo/Mi-Beispiel), `moreTermine`, `termineTexts`, Zahl am Knopf.
- [x] Reine Tests der Erinnerungen: jeder Termin einzeln fällig; mehrere Termine und Frist in einer Prüfung ergeben eine Erinnerung; „Später“ an Termin- und an Frist-Erinnerung (mit und ohne zugehörige Termine, neuer Wert schon vorhanden).
- [x] Kern-Tests mit steuerbarer Uhr (`test/workspace/`), aufzeichnender Port Benachrichtigungen:
  - zwei Termine erinnern zu ihren Zeiten, jede Erinnerung quittiert nur ihren Termin;
  - ein weiterer Termin wird fällig, während die Erinnerung zum früheren steht: keine zweite Karte, Benachrichtigung neu, Quittieren quittiert beide;
  - verpasste Termine nach einem Neustart als eine Erinnerung pro Aufgabe;
  - Entfernen eines Termins schliesst seine stehende Erinnerung; Hinzufügen lässt sie stehen;
  - ein entfernter und wieder gesetzter Termin erinnert erneut;
  - „Erledigt“ schliesst die Aufgabe samt aller Termine.
- [x] Tests der Werkzeuge über die echte lokale Schnittstelle (MCP): Erfassen mit `termine` (0, 1, 3, Doppelte, 11 abgelehnt ohne Speichern), das alte `termin` beim Erfassen und Ändern, Ändern mit vollständiger Liste, `[]` und `null`, Antworten und `aufgaben_auflisten` mit allen Terminen samt Wochentag, `bis`-Filter nach dem massgeblichen Termin; die Anleitung bleibt unter 4096 Zeichen.
- [x] Markup (`renderToStaticMarkup`): Zeile mit „+N“ und Tooltip; aufgeklappt mit keinem, einem und mehreren Terminen, gedämpftem vergangenen Termin und ohne „+ Termin“ bei 10; Kurzmeldung mit „+N“.
- [x] In der Test-App über CDP auf der eigenen Seite (Aufbau wie in Ticket 47, Ordner von `claude.exe` aus dem PATH genommen):
  - Eine Aufgabe mit zwei Terminen über MCP ergibt eine Zeile mit „+1“.
  - Aufgeklappt: zwei Zeilen; „+ Termin“ mit Datum ergibt drei (in `aufgaben.json` sortiert), „Entfernen“ wieder zwei.
  - Ein Termin in der nächsten Minute erinnert; nach `×` rückt die Aufgabe zum nächsten Termin.
  - Eine `aufgaben.json` der Version 1 vor dem Start wird übernommen und als Version 2 geschrieben.
  - Bildschirmfotos hell und dunkel, auch in der schmalen Übersicht (unter 520 px).
- [x] Mit echtem Claude (Aufbau „Echtes Claude mit Verbindung zur API“ in [README.md](README.md#aufgaben), `--model haiku`, höchstens drei Prompts):
  - „Erinnere mich am Montag und am Mittwoch an den Bericht“ ergibt eine Aufgabe mit zwei Terminen;
  - „Erinnere mich zusätzlich am Freitag daran“ ergibt dieselbe Aufgabe mit drei Terminen.
- [x] Die bisherigen Tests laufen weiter, angepasst auf `termine`.
- [x] Spezifikation, Handbuch und `docs/entwicklung.md` beschreiben das Verhalten.
- [x] Typecheck, `npm test` und der Build sind grün.

## Abnahme von Hand

Mit dem Installer, über die eigene `aufgaben.json` hinweg (Version 1 aus 0.6.0):

- [ ] Nach dem Update sind alle bisherigen Aufgaben mit ihrem Termin da.
- [ ] „Erinnere mich morgen um 9 und übermorgen um 14 Uhr an …“ in einem Claude-Tab ergibt eine Aufgabe mit zwei Terminen und eine Kurzmeldung mit „+1“.
- [ ] Die Erinnerung kommt zum ersten Termin; nach `×` steht die Aufgabe unter dem Tag des zweiten.
- [ ] „Später → in 1 Stunde“ verschiebt nur diesen Termin.
- [ ] Aufgeklappt: Termin hinzufügen, ändern und entfernen.
- [ ] Aussehen hell und dunkel.

## Hinweise

- **Ausserhalb dieses Tickets:** wiederkehrende Aufgaben („jeden Montag“), mehrere Fristen, Erinnerungen relativ zur Frist („zwei Tage vorher“).
- **Ältere THub:** Eine THub 0.6.0 übergeht `termine` und schreibt die Aufgaben ohne Termine zurück. Ein Zurückwechseln auf 0.6.0 verliert die Termine; das steht im Changelog.
- **Spielregeln:** Die Regeln aus [`README.md`](README.md) gelten, besonders der Testmodus und keine echten Windows-Benachrichtigungen.
- **Bestehende Doppel:** Aufgaben, die heute wegen zweier Termine doppelt angelegt sind, führt THub nicht zusammen; das macht der Nutzer von Hand.
- **Fundstellen:**
  - Datenmodell und Schema: `src/shared/tasks.ts`, `src/main/workspace/taskSchema.ts`;
  - Aufgaben-Kern: `src/main/workspace/tasks.ts` (`add`, `update`, `acknowledge`);
  - Zeitleiste: `src/shared/timeline.ts`;
  - Erinnerungen: `src/shared/reminders.ts` (`dueReminders`, `laterTermin`, `reminderOutdated`), `src/main/workspace/taskReminders.ts`;
  - Werkzeuge und Anleitung: `src/main/workspace/taskTools.ts`, `src/main/workspace/taskInstructions.ts`;
  - Oberfläche: `src/renderer/tasks/TaskDetails.tsx` (`DateField`), `TasksTimeline.tsx`, `TasksByList.tsx`, Kurzmeldung `src/renderer/toasts/taskCaptured.ts`;
  - Tests: `test/workspace/` (Kern, Werkzeuge, Erinnerungen), `test/renderer/`.

## Hinweise aus der Umsetzung

- **Abweichungen und Festlegungen:**
  - **„Früheste“ nach dem Zeitpunkt:** Der massgebliche Termin ist der früheste bzw. späteste nach seinem Zeitpunkt, ein Termin ohne Uhrzeit also zu `reminderTime`, bei Gleichstand nach der gespeicherten Reihenfolge. Sonst stünde bei „Mo 07.12.“ und „Mo 07.12. 08:00“ der ohne Uhrzeit vorne, obwohl der um 08:00 zuerst erinnert. Deshalb bekommt `taskDateTexts` (Kurzmeldung) `reminderTime` mit, und `TaskCapturedNotes` reicht sie durch. Mit einem einzigen Termin ändert sich nichts.
  - **Grenze von 10 beim Ändern:** Abgelehnt wird eine Liste mit mehr als 10 verschiedenen Terminen nur, wenn es mehr sind als bisher (`tooManyTermine`), über die Werkzeuge wie von Hand. Sonst liesse sich eine Aufgabe, die über „Später“ an einer Frist-Erinnerung mehr als 10 bekommen hat, in der Übersicht gar nicht mehr ändern, auch kein einzelner Termin. Beim Erfassen gilt die Grenze immer.
  - **Version 2 beim nächsten Schreiben:** Eine Datei der Version 1 wird beim Lesen übernommen und mit der nächsten Änderung als Version 2 geschrieben, nicht schon beim Start; bis dahin bleibt sie, wie sie ist. In der Test-App stand nach dem ersten Erfassen über MCP Version 2 ohne `termin` auf der Platte.
  - **Zeile mit „+N“:** Ist der massgebliche Termin heute ohne Uhrzeit, steht wie bisher kein Text da (die Gruppe „Heute“ sagt es), nur „+N“. Die Kurzmeldung sagt dann „heute +1“. Den Tooltip gibt es erst ab zwei Terminen; er nennt auch quittierte, ein Termin heute ohne Uhrzeit heisst darin „heute“. „+N“ ist `--text-faint` in 12 px auf der Grundlinie des Termins (in der Test-App 0,2 px Abstand der Unterkanten), ohne eigenen Versatz wie Kreis und Punkt.
  - **„+ Termin“** fehlt ohne Termin (die leere Zeile steht schon da) und solange eine leere Zeile offen ist. Mit mehreren Zeilen heissen die Felder „Termin 1, Datum“, „Termin 2, Uhrzeit“ usw.; „Entfernen“ hat `aria-label` „Termin 2 entfernen“. Escape in der neuen Zeile nimmt die Eingabe zurück; die Zeile fällt beim Verlassen weg.
  - **Fokus nach Enter:** Eine Zeile gilt mit Enter; danach steht der Fokus im Datum der Zeile des neuen Werts, auch wenn sie sich dabei neu einsortiert (die Zeilen hängen am Wert). Beim Verlassen mit Maus oder Tab bleibt er, wo er hingeht.
  - **Gedämpft** ist ein Termin, der quittiert und vorbei ist, beides geprüft; dafür bekommt `TaskEditing` `now` und `reminderTime` (aus `TasksLayout`).
  - **Werkzeuge nachsichtig:** `termine` als einzelner Text gilt als Liste mit diesem Wert, ein Text mit einer JSON-Liste als diese Liste; leere Einträge fallen weg. Beim Ändern werden `termin` und `termine` wie beim Erfassen vereinigt. `aufgaben_auflisten` nennt alle Termine, auch quittierte, ohne sie zu kennzeichnen.
  - **Erinnerungen:** Ein weiterer Termin gehört nur zu einer stehenden **einzelnen** Erinnerung derselben Aufgabe; steht die Aufgabe in einem Sammelhinweis, kommt er wie bisher die Frist zu ihrer Zeile (die Sammel-Benachrichtigung wird ersetzt). Kommen in einer Prüfung ein weiterer Termin und die Frist zugleich, gibt es wie bisher eine zusätzliche Frist-Erinnerung, die auch zu diesem Termin gehört.
  - **`TaskEdit.termin` entfällt** ersatzlos: Oberfläche und Kern kommen immer zusammen, eine Übergangsform braucht es nur für Claude.
  - **Echtes Claude:** Haiku 5.5 (Claude Code 2.1.334) fasste „am Mittwoch“ am Mittwoch, dem 02.12., als den Mittwoch der kommenden Woche auf und sagte das in seiner Antwort, „am Freitag“ als den 04.12. Das ist Claudes Auslegung, nicht THub. Im Vertrauensdialog ist in dieser Version „No, exit“ vorgewählt; das steht jetzt in `docs/entwicklung.md` unter „Aufgaben prüfen“.
  - Den Changelog ergänzt der Koordinator beim Zusammenführen.
- **Vertrag:**
  - **Datenmodell** (`src/shared/tasks.ts`): `Task.termine: string[]` statt `termin`, `TaskAcknowledged.termine: string[]` statt `termin`; neu `MAX_TERMINE` (10), `normalizeTermine`, `tooManyTermine(next, before?)`.
  - **Schema** (`taskSchema.ts`): `TASK_FILE_VERSION` (2), `TaskFile.version: 2`; `readTaskFile` übernimmt Version 1 (`readTermine`, `readAcknowledged(raw, termine)`).
  - **Zeitleiste** (`src/shared/timeline.ts`): `leadingTermin(task, reminderTime)`, `TaskDates`, `TaskDateTexts` (`terminText`, `moreTermine`, `termineTexts`, `fristText`), `TimelineEntry.termin` (der massgebliche Wert); `taskDateTexts(task, reminderTime, now)` mit neuem zweiten Parameter.
  - **Erinnerungen** (`src/shared/reminders.ts`): `ReminderValues` ist `{ termine?: string[]; frist?: string }`; `ReminderOpen(taskId, kind, value)` für `dueReminders`; neu `mergeReminderValues`, `reminderKindOf`, `postponed(task, values, termin)`. Im Kern `TaskReminders` mit `extend` (intern); `TaskCore.acknowledge(id, values: ReminderValues)` und neu `TaskCore.postpone(id, values, termin)`.
  - **Aufgaben-Kern** (`tasks.ts`): `NewTask.termine`, `TaskChange.termine` (vollständige Liste) statt `termin`.
  - **Werkzeuge** (`taskTools.ts`): Schema `termine` in `aufgabe_erfassen` (`array`) und `aufgabe_aendern` (`["array", "null"]`), ohne `termin`; intern `readTermine`, `readDateList`, `termineLabel`, `termineText`. Anleitung (`taskInstructions.ts`) 3773 Zeichen (vorher 3273).
  - **IPC** (`types.ts`): `TaskEdit.termine` statt `termin`, `TaskCapture.termine` statt `termin`. Im Workspace-Kern `checkTaskEdit(raw, termine)`.
  - **Oberfläche:** `TaskEditing.now` und `.reminderTime` (freiwillig), `TasksLayout.reminderTime`; in `TaskDetails.tsx` `TermineField` und `DateField` mit `past`, `autoFocus`, `onLeaveEmpty`; `termineTooltip` in `tasksOverview.ts`; `TaskCapturedNotes.reminderTime`, `TaskCapturedCard.reminderTime`, `taskCapturedText(capture, now, reminderTime?)`. CSS: `.task-more`, `.task-termine`, `.task-add`, `.task-date.past`, Attribut `data-termin` an jeder Zeile.
- **Tests:** `npm test` 2000 Tests in 86 Dateien, alle grün. Neu oder erweitert: `test/renderer/timeline.test.ts` (8 neue: massgeblicher Termin, Zeitpunkt mit `reminderTime`, Ordnungswert, Mo/Mi-Beispiel, `moreTermine`, `termineTexts`, `taskDateTexts`, Zahl), `test/workspace/reminderRules.test.ts` (10 neue: jeder Termin einzeln, eine Erinnerung für mehrere und Frist, `open` pro Wert, nächster Zeitpunkt, überholt, Zusammenführen, „Später“ an Termin- und Frist-Erinnerung mit und ohne Termine und mit schon vorhandenem Wert), `test/workspace/reminders.test.ts` (9 neue unter „Mehrere Termine“), `test/workspace/taskTools.test.ts` (10 neue), `test/workspace/tasksStorage.test.ts` (Version 1 in fünf Fällen, Version 2 tolerant, als Version 2 geschrieben), `test/workspace/taskEdit.test.ts` (Listen, Ablehnungen, quittierte Termine, Grenze), `test/workspace/tasksMcp.test.ts` (Anleitung, Schema), `test/renderer/tasksEdit.test.ts`, `tasksOverview.test.ts` und `taskCaptured.test.ts` (Markup). Die übrigen Tests der Aufgaben laufen auf `termine` angepasst; einige Aufrufe mit dem alten `termin` bleiben absichtlich, als Prüfung der Rückwärtsverträglichkeit. Typecheck und `node build.mjs` grün.
- **In der Test-App geprüft** (Testmodus, eigener Datenordner mit `cmd` als Standard-Shell, Ordner von `claude.exe` aus dem PATH genommen und ein eigenes `claude.cmd` vorne, Debug-Port zufällig zwischen 40000 und 60000 und vorher probeweise belegt, `--disable-features=CalculateNativeWinOcclusion`, `Emulation.setFocusEmulationEnabled`, CDP nur auf der eigenen Seite, harte Zeitgrenze, beendet mit `window.close()`, danach kein Electron-Prozess mehr): zwei Läufe, im zweiten alle 30 Prüfungen bestanden; der eine Fehlschlag im ersten lag am Prüfskript (es zählte die Zeile der Frist mit).
  - **Version 1** vor dem Start (zwei Aufgaben, eine mit quittiertem Termin): übernommen, der quittierte erinnert nicht; nach dem ersten Erfassen stand Version 2 ohne `termin` in `aufgaben.json`.
  - **Zwei Termine über MCP:** Antwort „Termine: Mo 07.12.2026, Mi 09.12.2026 09:00“, Kurzmeldung „Mo 07.12. +1 · bis Fr 11.12.“, eine Zeile „Mo 07.12. +1“ mit dem Tooltip „Termine: Mo 07.12., Mi 09.12. 09:00“.
  - **Aufgeklappt:** „Termine“ mit zwei Zeilen; „+ Termin“ setzte den Fokus in „Termin 3, Datum“, Ziffern als Tasten und Enter ergaben drei sortierte Termine in `aufgaben.json`, der Fokus stand danach in der neuen Zeile, die Zeile „Mo 07.12. +2“; „Entfernen“ wieder zwei; eine leere Zeile aus „+ Termin“ fiel beim Klick in die Notiz ohne Änderung weg.
  - **Erinnerung:** ein Termin in der nächsten Minute und einer übermorgen: der Hinweis „Aufgabe fällig“ und die Zeile des Testmodus; vorher unter „Heute“, nach `×` unter „Diese Woche“ mit „Fr 04.12.“; aufgeklappt war der quittierte Termin gedämpft.
  - **Bildschirmfotos** hell und dunkel, breit und schmal (451 px): Übersicht, aufgeklappt mit drei Terminen, mit gedämpftem Termin, Kurzmeldung, Erinnerung neben einem orangen Hinweis zur Frist. Alles lesbar, „+N“ ruhig auf der Grundlinie.
- **Mit echtem Claude** (Aufbau aus dem README, Startskript im cmd-Tab, `--model haiku`, Konfiguration des Nutzers, `THUB_*` von der Test-App): zwei Prompts, Ende mit `/exit`. „Erinnere mich am Montag und am Mittwoch an den Bericht“ ergab eine Aufgabe „Bericht“ mit `["2026-12-07", "2026-12-09"]` und die Antwort „Erfasst: Bericht, Erinnerungen am Mo 07.12.2026 und Mi 09.12.2026 (Kennung t1)“; „Erinnere mich zusätzlich am Freitag daran“ dieselbe Aufgabe t1 mit `["2026-12-04", "2026-12-07", "2026-12-09"]` („Geändert: Bericht (t1). Erinnerungen jetzt am Fr 04.12.2026, Mo 07.12.2026 und Mi 09.12.2026.“). Drei vorherige Starts von Claude endeten ohne Prompt am Prüfskript (Vertrauensdialog mit „No, exit“ vorgewählt, das Enter kam zu früh und blieb wirkungslos; dann die Erkennung der Eingabezeile).

## Nacharbeit nach dem Review (2026-12-03)

Aus dem Review zu Ticket 51 und den Commits 04071c8 (Kreis und Punkt) und 8cc4b59 (Glocke und Fähnchen):

- **Fehler behoben: Ein fälliger Termin ging in einer stehenden Frist-Erinnerung auf.** `present` in `taskReminders.ts` führte einen weiteren Termin mit irgendeiner einzelnen Karte derselben Aufgabe zusammen, auch mit einer reinen Frist-Erinnerung. Bei Frist 10:20 und Termin 10:40 blieb um 10:40 die Karte „Frist erreicht“, die Windows-Benachrichtigung kam nochmals als „Frist erreicht“, `×` quittierte den Termin mit, und „Später“ ersetzte ihn. Jetzt kommt ein Termin nur zu einer Karte, deren Erinnerung schon Termine hat (`remindsOfTermine`, auch eine Frist-Erinnerung, die zugleich zu einem früheren Termin gehört); sonst erinnert er mit eigener Karte „Aufgabe fällig“. Drei Kern-Tests in `test/workspace/reminders.test.ts` (eigene Karte neben der Frist-Erinnerung mit eigener Benachrichtigung und eigenem Quittieren, „Später“ daran ersetzt nur den Termin, ein Termin kommt zur Frist-Erinnerung, die schon zu einem Termin gehört); die ersten beiden scheiterten mit dem alten Code. Spezifikation („eine einzelne Erinnerung derselben Aufgabe zu einem früheren Termin“) und Handbuch nachgeführt.
- **Doku nach 8cc4b59 nachgeführt:** `docs/specs/aufgaben.md` (Zeile der Übersicht mit Glocke, Fähnchen und Tooltips, `--task-col-space`, „heute“ beim Termin heute ohne Uhrzeit, Kurzmeldung mit zwei Teilen und Symbolen statt „ · “, Texte der Zeitleiste, Tests), `docs/entwicklung.md` (`terminTooltip` und `fristTooltip` statt `termineTooltip`).
- **`termineTexts` entfernt:** Die Zeitleiste liefert für einen Termin heute ohne Uhrzeit jetzt selbst `terminText` „heute“; Zeile und Kurzmeldung brauchen keinen eigenen Ersatz mehr, und `termineTexts` diente nur noch als Prüfung „hat Termine“.
- **Tooltips:** mehrere Termine „Erinnerungen am Mo 07.12. und am Mi 09.12. um 09:00“; mehrere am selben Tag nennen den Tag einmal („Erinnerungen heute und um 14:00“, „am Mo 07.12. um 08:00 und um 14:00“); überfällige Frist „Frist vorbei: sollte bis Mo 30.11. erledigt sein“.
- **Vermutung 1 bestätigt, in abgeschwächter Form:** Ist die leere Zeile aus „+ Termin“ offen und drückt man „Entfernen“ der Frist, verschwindet die leere Zeile schon beim Drücken. Weil „+ Termin“ an ihre Stelle tritt, rückt die Frist nur um rund 8 px hoch, nicht um eine ganze Zeile. In der Test-App ging der Klick in der Mitte des 20 px hohen Knopfs durch, am unteren Rand (2 px darüber) nicht: `mouseup` und `click` gingen an `.task-details`, die Frist blieb. Behoben: „Entfernen“ nimmt mit der Maus den Fokus nicht (`preventDefault` bei `mousedown`, wie beim Symbol zum Löschen). Danach blieb die Zeile stehen, der Klick am unteren Rand traf, die Frist war weg, und der Fokus blieb in der leeren Zeile.
- **Vermutung 2 bestätigt:** In der Kurzmeldung (Daten 223 px breit) brauchten „Di 05.01.2027 09:00 +2“ und „bis Fr 08.01.2027 17:00“ zusammen 280 px; der Text der Frist verschwand hinter „…“, nur ihr Fähnchen blieb stehen. Behoben: `.t-dates` umbricht (Flexbox), die Frist rückt in eine zweite Zeile, und ein Text, der allein nicht passt, endet mit „…“ (`.t-date-text`). Termin und Frist ohne Jahr (98 und 103 px) stehen weiter nebeneinander. Bildschirmfotos hell und dunkel vorher und nachher.
- **Logik von `TermineField` als reine Funktionen:** `termineRows` (Zeilen, Beschriftung, leere Zeile, „+ Termin“) und `changedTermine` (Liste beim Ändern, Entfernen, Hinzufügen, ohne Änderung `null`) in `src/renderer/tasks/termineRows.ts`, getestet in `test/renderer/termineRows.test.ts`; das Verhalten bleibt, Fokus und Zustand führt weiter die Komponente.
