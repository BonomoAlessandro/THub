# 51 – Mehrere Termine pro Aufgabe

Status: `in Arbeit` · Typ: AFK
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

- [ ] Tests des Schemas: Version 1 mit und ohne Termin, mit quittiertem und mit überholtem `acknowledged.termin`; Version 2 mit Doppelten, ungültigen Einträgen und falscher Reihenfolge; geschrieben wird Version 2.
- [ ] Reine Tests der Zeitleiste: massgeblicher Termin (keiner, einer, mehrere, teils und alle quittiert), Ordnungswert mit Frist davor und danach, Gruppenwechsel nach dem Quittieren (Mo/Mi-Beispiel), `moreTermine`, `termineTexts`, Zahl am Knopf.
- [ ] Reine Tests der Erinnerungen: jeder Termin einzeln fällig; mehrere Termine und Frist in einer Prüfung ergeben eine Erinnerung; „Später“ an Termin- und an Frist-Erinnerung (mit und ohne zugehörige Termine, neuer Wert schon vorhanden).
- [ ] Kern-Tests mit steuerbarer Uhr (`test/workspace/`), aufzeichnender Port Benachrichtigungen:
  - zwei Termine erinnern zu ihren Zeiten, jede Erinnerung quittiert nur ihren Termin;
  - ein weiterer Termin wird fällig, während die Erinnerung zum früheren steht: keine zweite Karte, Benachrichtigung neu, Quittieren quittiert beide;
  - verpasste Termine nach einem Neustart als eine Erinnerung pro Aufgabe;
  - Entfernen eines Termins schliesst seine stehende Erinnerung; Hinzufügen lässt sie stehen;
  - ein entfernter und wieder gesetzter Termin erinnert erneut;
  - „Erledigt“ schliesst die Aufgabe samt aller Termine.
- [ ] Tests der Werkzeuge über die echte lokale Schnittstelle (MCP): Erfassen mit `termine` (0, 1, 3, Doppelte, 11 abgelehnt ohne Speichern), das alte `termin` beim Erfassen und Ändern, Ändern mit vollständiger Liste, `[]` und `null`, Antworten und `aufgaben_auflisten` mit allen Terminen samt Wochentag, `bis`-Filter nach dem massgeblichen Termin; die Anleitung bleibt unter 4096 Zeichen.
- [ ] Markup (`renderToStaticMarkup`): Zeile mit „+N“ und Tooltip; aufgeklappt mit keinem, einem und mehreren Terminen, gedämpftem vergangenen Termin und ohne „+ Termin“ bei 10; Kurzmeldung mit „+N“.
- [ ] In der Test-App über CDP auf der eigenen Seite (Aufbau wie in Ticket 47, Ordner von `claude.exe` aus dem PATH genommen):
  - Eine Aufgabe mit zwei Terminen über MCP ergibt eine Zeile mit „+1“.
  - Aufgeklappt: zwei Zeilen; „+ Termin“ mit Datum ergibt drei (in `aufgaben.json` sortiert), „Entfernen“ wieder zwei.
  - Ein Termin in der nächsten Minute erinnert; nach `×` rückt die Aufgabe zum nächsten Termin.
  - Eine `aufgaben.json` der Version 1 vor dem Start wird übernommen und als Version 2 geschrieben.
  - Bildschirmfotos hell und dunkel, auch in der schmalen Übersicht (unter 520 px).
- [ ] Mit echtem Claude (Aufbau „Echtes Claude mit Verbindung zur API“ in [README.md](README.md#aufgaben), `--model haiku`, höchstens drei Prompts):
  - „Erinnere mich am Montag und am Mittwoch an den Bericht“ ergibt eine Aufgabe mit zwei Terminen;
  - „Erinnere mich zusätzlich am Freitag daran“ ergibt dieselbe Aufgabe mit drei Terminen.
- [ ] Die bisherigen Tests laufen weiter, angepasst auf `termine`.
- [ ] Spezifikation, Handbuch und `docs/entwicklung.md` beschreiben das Verhalten.
- [ ] Typecheck, `npm test` und der Build sind grün.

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
