# 73 – Erinnerungen an Aufgaben oben rechts

Status: `erledigt` (2026-12-15, Abnahme von Hand siehe `docs/abnahme.md`) · Typ: AFK
Blockiert durch: –
Herkunft: Wunsch des Nutzers am 2026-12-15: Die Erinnerungen an Aufgaben erscheinen heute in der rechten unteren Ecke; sie sollen künftig in der rechten oberen Ecke erscheinen.
Spezifikation: [aufgaben.md](../specs/aufgaben.md), User Story 34 und die Abschnitte „Erinnerungen“ und „Kurzmeldung „Aufgabe erfasst““; Implementierungsentscheidungen „Erinnerungen“ und „Oberfläche“

## Ziel

Erinnerungen an Aufgaben erscheinen oben rechts im Fenster, unter der Titelleiste, dort, wo heute schon die Kurzmeldung „Aufgabe erfasst“ steht. Alle anderen Hinweise bleiben unten rechts. Inhalt und Verhalten der Erinnerungen bleiben, wie sie sind.

## Heute

- **Unten rechts** steht ein gemeinsamer Stapel ([`Toasts.tsx`](../../src/renderer/toasts/Toasts.tsx)):
  - die Erinnerungen an Aufgaben: „Aufgabe fällig“, „Frist erreicht“, der Sammelhinweis „5 Aufgaben fällig“ und „3 verpasste Erinnerungen“ ([`ReminderCards.tsx`](../../src/renderer/toasts/ReminderCards.tsx));
  - die Hinweise von Claude (wartet, fertig, API-Fehler, offene Punkte), auch die anderer Rechner;
  - Fehler (Wachhalten, Konto, Aufgaben nicht lesbar) und „‚…‘ gelöscht“ mit „Rückgängig“.

  Der Stapel weicht der Eingabe im sichtbaren Tab und dem Verbrauchsbalken aus (Tickets 32, 35 und 38; [`useStackPlacement.ts`](../../src/renderer/toasts/useStackPlacement.ts), [`stackPlacement.ts`](../../src/renderer/toasts/stackPlacement.ts)).
- **Oben rechts** unter der Titelleiste stehen nur die Kurzmeldungen „Aufgabe erfasst“ (Ticket 50, [`TaskCapturedNotes.tsx`](../../src/renderer/toasts/TaskCapturedNotes.tsx)): höchstens drei, darunter die Zeile „+2 weitere Aufgaben erfasst“, die neueste oben. Sie verschwinden nach rund 5 Sekunden.
- **Die Windows-Benachrichtigung** zu jeder Erinnerung zeigt Windows, wo es will; THub bestimmt ihre Lage nicht.

## Entscheidung

Der Nutzer hat am 2026-12-15 vorgegeben: Die Erinnerungen stehen künftig oben rechts.

Beim Schreiben des Tickets festgelegt (so umsetzen; eine Abweichung in den Hinweisen aus der Umsetzung begründen):

- **Nur die Erinnerungen ziehen um:** die Einzelkarte („Aufgabe fällig“, „Frist erreicht“), der Sammelhinweis und die verpassten Erinnerungen. Unten rechts bleiben die Hinweise von Claude, die Fehler und „‚…‘ gelöscht“ mit „Rückgängig“. Der Wunsch nennt nur die Erinnerungen, und die Hinweise von Claude weichen unten weiter der Eingabe aus.
- **Eine Spalte oben rechts** unter der Titelleiste, im Abstand `--toast-edge` zum Rand, wie heute die Kurzmeldung. Erinnerungen und Kurzmeldungen teilen sie:
  - **Oben die Erinnerungen, darunter die Kurzmeldungen.** Erinnerungen bleiben stehen, bis du reagierst. Stünden sie unter den Kurzmeldungen, rutschten ihre Knöpfe bei jeder neuen oder verschwindenden Kurzmeldung.
  - **Unter den Erinnerungen in der Reihenfolge ihres Erscheinens:** Eine neue Erinnerung kommt unter die bisherigen, so bleibt eine Erinnerung, auf der die Maus steht, an ihrem Platz.
  - Die Kurzmeldungen behalten ihre Regeln: neueste oben, höchstens drei und eine Zeile für den Rest.
- **Nichts weicht oben aus:** Oben rechts gibt es keine Eingabe. Die Karten verdecken die obersten Zeilen rechts im Terminal, wie heute die Kurzmeldung. Wie bei der Kurzmeldung gehen Menüs aus der Tab-Leiste über den Karten auf, und die Knöpfe der Titelleiste bleiben frei.
- **Kein Überdecken:** Die Spalte oben und der Stapel unten überdecken sich nie, auch in einem niedrigen Fenster mit vielen Karten. Reicht der Platz nicht, scrollt die Spalte oben in sich, wie heute der Stapel unten. Wo die Grenze liegt, wenn beide gross sind, entscheidet die Umsetzung; sie begründet es.
- **„Später ▾“** öffnet sein Menü ganz im Fenster, oben rechts also nach unten.
- **Unverändert:**
  - Inhalt, Knöpfe und `×` der Karten.
  - Die Karte bleibt stehen, bis du reagierst, und ist nur über ihre Knöpfe anklickbar.
  - Der Fokus bleibt im Terminal.
  - Die Erinnerungen kommen auch, wenn „Hinweise im Fenster“ aus ist.
  - Die Windows-Benachrichtigung bleibt, wie sie ist.
  - Erinnerungen gehören nur zu diesem Rechner. Zeigt das Fenster einen anderen Rechner (Fernsteuerung), stehen die eigenen Erinnerungen trotzdem oben rechts.
- **Keine Einstellung** für die Lage.
- **Bewegung:** Eine Erinnerung gleitet herein wie die Kurzmeldung; mit reduzierter Bewegung erscheint sie ohne Gleiten.

## Was gebaut wird

1. **Oberfläche:**
   - Die Erinnerungskarten kommen aus dem Stapel unten rechts heraus in eine Spalte oben rechts, gemeinsam mit den Kurzmeldungen. Möglich ist etwa eine gemeinsame Komponente für die Spalte, die die Karten aus `ReminderCards.tsx` und die Kurzmeldungen aus `TaskCapturedNotes.tsx` enthält.
   - `useStackPlacement` misst danach nur noch die Karten unten.
   - Lage und Grenzen kommen nach `app.css`, beim Stapel unten (`.toasts`) und bei der Kurzmeldung (Ticket 50).
   - Kern und Erinnerungslogik bleiben unverändert. Wo doch etwas im Kern nötig ist, begründet das Ticket es.
2. **Tests:**
   - Markup bzw. reine Logik: Der Stapel unten enthält keine Erinnerung mehr. Die Spalte oben zeigt zuerst die Erinnerungen in der Reihenfolge ihres Erscheinens, darunter die Kurzmeldungen.
   - Die bestehenden Tests der Erinnerungen und der Kurzmeldung werden angepasst.
3. **Doku:**
   - Handbuch:
     - „Erinnerungen“ → „Hinweis“: „Oben rechts“ statt „Unten rechts“.
     - Die Kurzmeldung: Die Spalte teilt sie mit den Erinnerungen, darüber stehen diese.
     - „Hinweise im Fenster“: Die Erinnerungen stehen nicht mehr im Stapel unten.
   - Spezifikation `aufgaben.md`:
     - User Story 34 auf „oben rechts“ ändern und Ticket 73 nennen.
     - Einen Absatz „Präzisierungen aus der Umsetzung (Ticket 73)“ unter „Oberfläche“ anfügen.
   - `docs/abnahme.md`: die Punkte der Abnahme von Hand.
   - `CHANGELOG.md` unter „Unveröffentlicht“, „Geändert“ (73).

## Akzeptanzkriterien

- [x] Tests für die Aufteilung: Erinnerungen stehen nur in der Spalte oben, über den Kurzmeldungen, in der Reihenfolge ihres Erscheinens. Die übrigen Hinweise stehen nur unten.
- [x] In der Test-App über CDP (Aufbau „Erinnerungen prüfen“ und „Kurzmeldung prüfen“ in `docs/entwicklung.md`, Spielregeln in [`README.md`](README.md)):
  - **Lage:** Eine fällige Aufgabe ergibt eine Erinnerung oben rechts, unter der Titelleiste, im Abstand `--toast-edge` zum rechten Rand.
  - **Unten bleibt unten:** Ein Hinweis von Claude, etwa „fertig“, steht gleichzeitig weiter unten rechts.
  - **Mit Kurzmeldung:** Eine Kurzmeldung „Aufgabe erfasst“ erscheint unter der Erinnerung. Kommt und geht sie, bleibt die Erinnerung auf den Pixel an ihrem Platz.
  - **Später ▾:** Das Menü öffnet sich ganz im Fenster, auch in einem kleinen Fenster.
  - **Viele Karten:** Mit drei Erinnerungen, drei Kurzmeldungen und mehreren Hinweisen unten in einem niedrigen Fenster überdecken sich Spalte und Stapel nicht.
  - **Bildschirmfotos** hell und dunkel: eine Erinnerung allein, eine zusammen mit einer Kurzmeldung, ein Sammelhinweis.
- [x] Die bisherigen Tests laufen weiter, darunter Fokus, Quittieren und „Hinweise im Fenster“ aus.
- [x] Handbuch, Spezifikation, Abnahme und Changelog beschreiben die Änderung.
- [x] Typecheck, `npm test` und der Build sind grün.

## Abnahme von Hand

Abgenommen vom Nutzer am 2026-12-16 (Version 0.11.0).

- [x] Eine Erinnerung an eine Aufgabe erscheint oben rechts unter der Titelleiste. „Erledigt“, „Später ▾“, „Öffnen“ und `×` funktionieren wie bisher.
- [x] Erfasst Claude eine Aufgabe, während eine Erinnerung steht, erscheint die Kurzmeldung darunter, und die Erinnerung bleibt an ihrem Platz.
- [x] Hinweise von Claude („wartet“, „fertig“) erscheinen weiterhin unten rechts.
- [x] Die Windows-Benachrichtigung zur Erinnerung kommt wie bisher.

## Hinweise

- **Ausserhalb dieses Tickets:**
  - die Lage der Hinweise von Claude und der übrigen Hinweise unten rechts;
  - die Lage der Windows-Benachrichtigung, die Windows bestimmt;
  - eine Einstellung für die Lage.
- **Eine fällige Aufgabe in der Test-App:** Ein Termin, der beim Erfassen schon vorbei ist, erinnert sofort, also eine Aufgabe über MCP (`aufgabe_erfassen`) mit einem Termin von heute in der Vergangenheit. Ab vier gleichzeitig fälligen gibt es den Sammelhinweis. Im Testmodus schreibt der Port der Benachrichtigungen nur eine Zeile in die Ausgabe.
- **Spielregeln** aus [`README.md`](README.md), besonders:
  - geerbte `THUB_*` entfernen;
  - Testmodus mit `THUB_TEST_HIDDEN=1` und `THUB_TEST_DATA_DIR`;
  - keine Eingaben über den Desktop, keine echte Windows-Benachrichtigung;
  - ein zufälliger hoher Debug-Port;
  - im PATH vorne das nachgemachte `claude`.
- Nach der Umsetzung folgt das Review (`/code-review`, Stufe high). Die Befunde werden eingearbeitet und danach committet.
- **Fundstellen:**
  - Stapel unten:
    - `Toasts.tsx`, darin `ReminderToastCard` und `ReminderBatchToastCard` aus `ReminderCards.tsx`;
    - `useStackPlacement.ts` und `stackPlacement.ts`;
    - `.toasts` in `src/renderer/styles/app.css`.
  - Spalte oben:
    - `TaskCapturedNotes.tsx`;
    - die Regel zu Ticket 50 in `app.css`;
    - `--toast-edge` in `src/renderer/styles/tokens.css`.
  - Menü „Später ▾“: `src/renderer/popup/Menu.tsx`.

## Hinweise aus der Umsetzung

- **Umgesetzt wie festgelegt:**
  - **Aufteilung:** `placeToasts` (`src/renderer/toasts/toastPlaces.ts`, rein) nimmt aus den Hinweisen des eigenen Rechners die Erinnerungen (`reminder`, auch zur Frist, und `reminderBatch`, auch „verpasst“) für oben; alles andere bleibt im Stapel unten (`Toasts.tsx`). Hinweise entfernter Rechner sind nie Erinnerungen.
  - **Spalte oben:** `TopColumn.tsx` (`.top-column`) enthält die Gruppe `.reminders` mit den Karten aus `ReminderCards.tsx` in der Reihenfolge ihres Erscheinens (Hinausgleiten wie unten über `useShownToasts`, jetzt aus `Toasts.tsx` exportiert) und darunter `TaskCapturedNotes` (`.captures`) unverändert. Ihre Befehle gehen wie bisher an den eigenen Rechner (`toastComputer`); „Öffnen“ schaltet zurück, wenn das Fenster einen anderen zeigt.
  - **CSS:** `.top-column` steht an der Titelleiste und rechts am Fensterrand, mit `--toast-edge` als Rand oben und rechts (die Karten stehen also wie bisher die Kurzmeldung 62 px oben, 18 px rechts) und 32 px links für die Schatten wie bei `.toasts`; Stapelebene 45 wie bisher die Kurzmeldung. Erinnerungen 320 px breit wie unten, Kurzmeldungen 296 px rechtsbündig darunter; 10 px zwischen den Gruppen, ohne Erinnerung kein Abstand (`.reminders:empty`). Eine Erinnerung gleitet mit `capture-in` herein; die Regel für reduzierte Bewegung gilt wie überall.
  - **Kern und Erinnerungslogik** sind unverändert. Geändert sind dort nur zwei Kommentare, die die Hinweise „unten rechts“ nannten (`taskReminders.ts`, `ToastSnapshot` in `types.ts`).
- **Grenze zwischen Spalte und Stapel (Entscheidung der Umsetzung):** `shareHeight` in `stackPlacement.ts`. Der Stapel behält sein Band aus Ticket 32 und 35 (frei, unter oder über der Eingabe); geteilt wird der Platz zwischen der ersten Karte oben und der Unterkante des Stapels unten.
  - Passen beide, bekommt jeder, was er braucht. Der Bereich des Stapels beginnt trotzdem erst 10 px (`COLUMN_GAP`) und seinen Rand unter der Spalte, damit ein neuer Hinweis unten nie in die Spalte hineinwächst, bevor neu gerechnet ist; seine Karten stehen unten und bewegen sich dabei nicht.
  - Passen sie nicht, bekommt jeder mindestens die Hälfte, solange er sie braucht, und was einer weniger braucht, bekommt der andere. Begründung: Erinnerungen bleiben bis zur Reaktion stehen, „wartet“ von Claude ebenso; beide sind wichtig, und keiner soll den anderen in einem niedrigen Fenster ganz verdrängen. Wer nicht ganz Platz hat, scrollt in sich (Mausrad, ohne Balken), wie bisher der Stapel unten.
  - Die Spalte oben bekommt nur mit Grenze `max-height` und `data-scroll` (dann `overflow-y: auto`); ohne Grenze ist sie so hoch wie ihre Karten und schneidet auch keinen Schatten ab. Ohne Hinweise unten reicht sie bis 18 px über den Fensterrand bzw. den Verbrauchsbalken.
- **Auch zwischendurch kein Überdecken:** `useStackPlacement` hält jetzt beide Orte und liegt deshalb in `App.tsx`; `Toasts` bekommt `stack`, `TopColumn` bekommt `column`, beide melden sich nach jedem Zeichnen (`drawn`). Ändert sich die Höhe der Spalte, rechnet er sofort im Layout-Effekt, nicht erst im nächsten Bild. Die Grenze gilt sofort und ohne Übergang; die Ruhe von 100 ms gilt weiter nur für das Band. Die Spalte endet immer über der Oberkante, die der Stapel wirklich hat: Hält die Maus den Stapel (Ticket 32) und rückten seine Karten mit der neuen Grenze, bleibt er stehen, und die Spalte bekommt vorerst nur den Platz darüber; gleitet er gerade nach unten, gilt bis zum Ende des Übergangs (`--dur`) seine alte Oberkante.
- **Abweichungen im Detail:**
  - `Toasts` hat keine Eigenschaft `reminderTime` mehr; sie geht an `TopColumn`. `placement` bleibt für entfernte Hinweise zum aktiven Tab.
  - **„Später ▾“** brauchte keine Änderung: `Menu.tsx` geht unter dem Knopf auf und hält das Menü im Fenster (seit Ticket 47). In der Test-App ging es auch im kleinsten Fenster unter dem Knopf auf, weil die Spalte oben dort höchstens bis zur Mitte reicht. Der Kommentar dazu nennt jetzt Ticket 73.
- **Tests:** `test/renderer/topColumn.test.ts` (12, neu: Aufteilung samt verpasstem Sammelhinweis; Stapel unten ohne Erinnerung, die übrigen in der bisherigen Reihenfolge; Spalte oben mit den Erinnerungen in der Reihenfolge ihres Erscheinens über den Kurzmeldungen, mit „+1 weitere“; dieselben Karten wie bisher; Lage, Scrollen, Abstand und Bewegung im CSS), `test/renderer/stackPlacement.test.ts` (+8 für `shareHeight`: ohne Karte oben oder unten, beide passen, je eine Seite braucht weniger als die Hälfte, beide mehr, über der Eingabe, und eine Schleife über Fensterhöhen von 360 bis 1100 px, drei Lagen der Eingabe und je fünf bis sechs Höhen oben und unten: nie ein Überdecken, Band und Unterkante unten bleiben, jeder mindestens die Hälfte, soweit er sie braucht). Angepasst: `taskCaptured.test.ts` (Lage und Stapelebene jetzt an `.top-column`), `remoteToasts.test.ts` (`stack` statt `reminderTime`), `computers.test.ts` (`TopColumn.tsx` in der Liste ohne `window.thub`). `reminderCards.test.ts` und die Kern-Tests der Erinnerungen und der Kurzmeldung laufen unverändert, darunter Fokus, Quittieren und „Hinweise im Fenster“ aus. `npm test`: 3635 Tests in 158 Dateien grün.
- **In der Test-App geprüft** (Testmodus mit eigenem Datenordner, `cmd` als Standard-Shell, eigenes harmloses `claude.cmd` vorne im PATH und der Ordner von `claude.exe` heraus, zufälliger Debug-Port, `--disable-features=CalculateNativeWinOcclusion`, `Emulation.setFocusEmulationEnabled`, CDP nur auf der eigenen Seite, Aufgaben über MCP an die Test-App, „wartet“ über `/claude/launch` und Hooks an ihre Schnittstelle, harte Zeitgrenze, danach nur der eigene Prozess; Skalierung 150 %). Ein Wächter in der Seite las in jedem Bild die Lage der Karten, beschnitten auf den sichtbaren Bereich ihrer Spalte. Im normalen Fenster drei Läufe: im ersten vier Fehlschläge am Prüfskript (rechter Rand an der gerundeten `innerWidth` gemessen, Lage während des Hereingleitens gemessen, „quittiert“ falsch erwartet, die Maus hielt nach `×` die nachrückende Kurzmeldung), danach zweimal alle 28 Prüfungen bestanden. Im niedrigen Fenster drei Läufe (zweimal 410, einmal 370 px hoch), alle bestanden:
  - **Lage:** Fenster 1219 × 810 CSS-px. Eine fällige Aufgabe ergab die Erinnerung 62 px oben (Titelleiste 44 + 18) und 18 px vom rechten Rand, 320 px breit, und in der Ausgabe die Zeile der Windows-Benachrichtigung; im Stapel unten keine Erinnerung.
  - **Unten bleibt unten:** „wartet“ eines anderen Tabs stand gleichzeitig unten rechts, Unterkante 792 px (810 − 18), 18 px vom rechten Rand; die Erinnerung blieb, wo sie war.
  - **Mit Kurzmeldung:** Sie erschien 10 px unter der Erinnerung, rechtsbündig, 296 px breit. Während zwei Kurzmeldungen kamen und gingen (einmal unter der Maus gehalten), stand die Erinnerung in allen 714 Bildern auf den Pixel gleich (62 / 881,3 / 166,4 / 1201,3).
  - **Später ▾:** Das Menü (131 px hoch) ging 4 px unter dem Knopf auf, ganz im Fenster, im normalen Fenster wie bei 919 × 410 und 919 × 370; der Fokus lag vorher und nach Escape in der Textarea des Terminals. „In 1 Stunde“ ersetzte den Termin durch jetzt + 1 Stunde, die Erinnerung verschwand, in der Ausgabe „… „Aufgabe fällig“ geschlossen“.
  - **Fokus und Quittieren:** Zwei Erinnerungen standen in der Reihenfolge ihres Erscheinens untereinander. „Erledigt“ hakte die erste ab und quittierte sie, der Fokus blieb im Terminal, die zweite rückte an ihren Platz (62 px); `×` quittierte die zweite, die Aufgabe blieb offen, Fokus unverändert.
  - **„Hinweise im Fenster“ aus:** „wartet“ verschwand; eine neue Erinnerung kam trotzdem an dieselbe Stelle oben rechts, samt Zeile der Windows-Benachrichtigung.
  - **Sammelhinweis:** Vier Aufgaben mit Termin heute ohne Uhrzeit und danach `reminderTime` 00:01 ergaben „4 Aufgaben fällig“ oben rechts (62 px), nicht unten.
  - **Viele Karten im niedrigen Fenster:** drei Erinnerungen, drei Kurzmeldungen und drei Hinweise „wartet“. Bei 919 × 410 mit dem Prompt oben (Stapel im Band unter der Eingabe) endete die Spalte bei 213 px (`max-height` 169 px: 151 px Karten, die Hälfte von 302 px), der Stapel begann bei 223 px; bei 919 × 370 mit dem Prompt in der letzten Zeile (Stapel über der Eingabe) endete die Spalte bei 176 px, der Stapel stand von 186 bis 328,7 px, die Eingabe blieb frei. Das Mausrad scrollte die Spalte (120 px). Danach gingen die Kurzmeldungen, ein Hinweis unten ging, eine vierte Erinnerung kam: In keinem der rund 750 bis 790 Bilder je Lauf überdeckten sich Karten oben und unten; der kleinste Abstand zwischen sichtbaren Karten war 20 px. Gegenprobe: Ohne die Grenze an der Spalte (von Hand weggenommen) meldete der Wächter in 20 Bildern ein Überdecken.
  - **Bildschirmfotos** hell und dunkel: eine Erinnerung allein, eine zusammen mit einer Kurzmeldung, das offene Menü „Später“, ein Sammelhinweis und die vielen Karten im niedrigen Fenster; alles lesbar. Nicht im Repository.
- **Grenzen:** Echte Mausbewegungen, ein Touchpad, eine echte Windows-Benachrichtigung und die Wirkung bei echter Arbeit (Ort, Grösse, ob die Spalte oben in einem kleinen Fenster stört) zeigt nur die Abnahme von Hand.
- **Review:** `/code-review`, Stufe high, über die Commits des Tickets: vier Befunde, alle berechtigt und behoben, siehe unten.

## Nacharbeit nach dem Review (2026-12-15)

Aus dem unabhängigen Review der Commits des Tickets (`/code-review`, Stufe high). Zu jedem Befund ein Test, der mit dem alten Verhalten scheitert; geprüft, indem die alte Logik vorübergehend wieder eingesetzt wurde (fünf Tests scheiterten, mit der Nacharbeit alle grün; die übrigen neuen Tests prüfen Funktionen, die es vorher nicht gab).

- **Verborgene Karten in der begrenzten Spalte:** Eine neue Erinnerung oder Kurzmeldung konnte unsichtbar unter dem sichtbaren Teil landen, ohne Zeichen, und eine Kurzmeldung lief dort ungesehen ab. Entschieden: ein Zeichen statt Scrollen von selbst. Am unteren Rand des sichtbaren Teils steht „2 weitere unten“ (`.top-more`, klebt mit `position: sticky` und nimmt keinen Platz); ein Klick scrollt die Spalte ans Ende, ohne dem Terminal den Fokus zu nehmen. Gezählt wird, was ganz oder teilweise verborgen ist (`cardsBelow`), neu nach jedem Zeichnen, beim Scrollen und wenn sich die Höhe der Spalte ändert. Von selbst scrollen hätte die Erinnerungen verschoben, auch eine unter der Maus, und die erste stünde nicht mehr unter der Titelleiste. Das Zeichen zählt nicht zur Höhe der Spalte. Tests: `cardsBelow`, Wortlaut, CSS, und `stackPlacer.test.ts` (das Zeichen löst keine Grenze aus).
- **Messen bei jeder Ausgabe:** Ohne Karte unten meldete jede Änderung im Terminal ein Bild an, sobald oben eine Erinnerung stand, also oft den ganzen Tag. Jetzt meldet das Terminal nur noch an, solange unten eine Karte steht; die Spalte oben folgt der Fenstergrösse und ihren eigenen Änderungen. Test: `test/renderer/stackPlacer.test.ts` (neu, `StackPlacer` dafür exportiert) mit nachgemachtem Fenster: ohne Karte unten kein Bild bei Ausgabe, bei neuer Fenstergrösse eines, mit Karte unten wie bisher eines.
- **Halten unter der Maus, wenn eine Erinnerung kommt oder geht:** Die Kurzmeldungen rücken dann; stünde die Maus danach auf keiner mehr, hielte der Countdown, falls Chromium das Verlassen nicht meldet, bis sie sich bewegt (`useTaskCaptured` prüfte `:hover` nur bei eigenen Änderungen). Jetzt merkt sich `CaptureHold` (`taskCaptured.ts`) die letzte Stelle der Maus über den Kurzmeldungen und prüft nach jeder Änderung der Erinnerungen, der Kurzmeldungen und beim Scrollen der Spalte, ob dort noch eine liegt (`recheck`, von `TopColumn` aufgerufen); gemessen an den Karten selbst, nicht an `:hover`, das stehen bleibt, bis sich die Maus bewegt. Das ersetzt die bisherige Prüfung über `:hover`. Tests: `CaptureHold` in `taskCaptured.test.ts`. In der Test-App liess sich der Fehler über CDP nicht nachstellen: Mit genau einer Kurzmeldung unter der stehenden Maus meldete Chromium das Verlassen beim Kommen wie beim Gehen einer Erinnerung auch mit dem Stand vor der Nacharbeit (6 von 6 Prüfungen, ebenso nachher). Ein erster Lauf, der das Gegenteil zeigte, hatte zwei Kurzmeldungen, und die zweite rückte unter die Maus. Die Nachprüfung bleibt als Absicherung, weil Chromium das Verlassen unter einer stehenden Maus nicht in jedem Fall meldet (eine Karte, die verschwindet, meldet keines, Ticket 50).
- **Stapel über die Eingabe hinaus:** War das Band über der Eingabe kürzer als der Platz bis zur ersten Karte oben (Eingabe in den ersten Zeilen eines kleinen Fensters), setzte `shareHeight` die Unterkante des Stapels tiefer, über die Eingabe oder den Balken. Jetzt bleibt die Unterkante, der Bereich wird höchstens leer, und die Spalte oben weicht weiter, notfalls bis in ihren Rand über der ersten Karte (Grenze dann negativ, `max-height` nie unter 0). Test mit genau diesem Fall in `stackPlacement.test.ts`.
- **Test-App:** Niedriges Fenster (919 × 410) mit drei Hinweisen unten: Eine Erinnerung mit Kurzmeldung darunter zeigte „1 weitere unten“, drei Erinnerungen mit Kurzmeldungen „4 weitere unten“, genau am unteren Rand des sichtbaren Teils (213 px) und rechtsbündig; die erste Erinnerung blieb bei 62 px. Ein Klick scrollte ans Ende, das Zeichen verschwand, der Fokus blieb im Terminal; das Mausrad scrollte zurück. Kein Überdecken in 651 Bildern, das Zeichen eingeschlossen. Halten: 6 von 6 Prüfungen. Bildschirmfotos des Zeichens hell und dunkel, nicht im Repository.
- **Ergebnisse:** Typecheck und Build grün; `npm test` 3650 Tests in 159 Dateien (vorher 3635 in 158).
