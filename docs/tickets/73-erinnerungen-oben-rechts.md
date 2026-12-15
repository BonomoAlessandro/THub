# 73 – Erinnerungen an Aufgaben oben rechts

Status: `ready-for-agent` · Typ: AFK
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

- [ ] Tests für die Aufteilung: Erinnerungen stehen nur in der Spalte oben, über den Kurzmeldungen, in der Reihenfolge ihres Erscheinens. Die übrigen Hinweise stehen nur unten.
- [ ] In der Test-App über CDP (Aufbau „Erinnerungen prüfen“ und „Kurzmeldung prüfen“ in `docs/entwicklung.md`, Spielregeln in [`README.md`](README.md)):
  - **Lage:** Eine fällige Aufgabe ergibt eine Erinnerung oben rechts, unter der Titelleiste, im Abstand `--toast-edge` zum rechten Rand.
  - **Unten bleibt unten:** Ein Hinweis von Claude, etwa „fertig“, steht gleichzeitig weiter unten rechts.
  - **Mit Kurzmeldung:** Eine Kurzmeldung „Aufgabe erfasst“ erscheint unter der Erinnerung. Kommt und geht sie, bleibt die Erinnerung auf den Pixel an ihrem Platz.
  - **Später ▾:** Das Menü öffnet sich ganz im Fenster, auch in einem kleinen Fenster.
  - **Viele Karten:** Mit drei Erinnerungen, drei Kurzmeldungen und mehreren Hinweisen unten in einem niedrigen Fenster überdecken sich Spalte und Stapel nicht.
  - **Bildschirmfotos** hell und dunkel: eine Erinnerung allein, eine zusammen mit einer Kurzmeldung, ein Sammelhinweis.
- [ ] Die bisherigen Tests laufen weiter, darunter Fokus, Quittieren und „Hinweise im Fenster“ aus.
- [ ] Handbuch, Spezifikation, Abnahme und Changelog beschreiben die Änderung.
- [ ] Typecheck, `npm test` und der Build sind grün.

## Abnahme von Hand

- [ ] Eine Erinnerung an eine Aufgabe erscheint oben rechts unter der Titelleiste. „Erledigt“, „Später ▾“, „Öffnen“ und `×` funktionieren wie bisher.
- [ ] Erfasst Claude eine Aufgabe, während eine Erinnerung steht, erscheint die Kurzmeldung darunter, und die Erinnerung bleibt an ihrem Platz.
- [ ] Hinweise von Claude („wartet“, „fertig“) erscheinen weiterhin unten rechts.
- [ ] Die Windows-Benachrichtigung zur Erinnerung kommt wie bisher.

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
