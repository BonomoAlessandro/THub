# 50 – Kurzmeldung oben rechts, wenn eine Aufgabe erfasst wurde

Status: `ready-for-agent` · Typ: AFK
Blockiert durch: 47 (beide ändern die Hinweise im Fenster; erst nach dem Zusammenführen von 47 beginnen)
Herkunft: Wunsch des Nutzers am 2026-12-01. Legt Claude eine neue Aufgabe an, soll oben rechts im Fenster eine kleine Meldung erscheinen. So sieht der Nutzer, wann eine Aufgabe entstanden ist, und es entstehen keine Aufgaben unbemerkt.
Spezifikation: [aufgaben.md](../specs/aufgaben.md), neue User Stories ab 90, Abschnitt „Oberfläche“ → „Kurzmeldung ‚Aufgabe erfasst‘“ (neu)

## Ziel

Heute bestätigt Claude eine neue Aufgabe nur in seiner Antwort. Erfasst Claude eine Aufgabe in einem Tab, den der Nutzer gerade nicht ansieht, oder legt es eine an, die er nicht wollte, merkt er das erst in der Übersicht.

Künftig erscheint bei jeder neuen Aufgabe oben rechts im Fenster eine kleine Kurzmeldung mit Titel, Liste, Termin und Frist. Sie verschwindet nach wenigen Sekunden von selbst.

```
┌───────────────────────────────────────────────────────────────────────────────────┐
│ THub   [api] [web] [✓ Aufgaben]                                   [✓ 3]  ⚙  ─ □ ✕ │
├───────────────────────────────────────────────────────────────────────────────────┤
│                                         ┌───────────────────────────────────────┐ │
│ (Terminal)                              │ ✓ Aufgabe erfasst · THub            × │ │
│                                         │ Installer testen                      │ │
│                                         │ Do 03.12. 09:00 · bis Fr 04.12.       │ │
│                                         │ [Rückgängig]                          │ │
│                                         └───────────────────────────────────────┘ │
│                                                                                   │
└───────────────────────────────────────────────────────────────────────────────────┘
```

## Vorschläge, die der Nutzer noch bestätigen kann

- **Immer, auch im Aufgaben-Tab.** Auch wenn der Nutzer gerade im Claude der Übersicht erfasst, kommt die Kurzmeldung. Das ist einheitlich, und die Meldung nennt die Liste, in der die Aufgabe gelandet ist.
- **Nur für neue Aufgaben.** Ändern und Abhaken durch Claude ergeben keine Kurzmeldung; Claude bestätigt sie in seiner Antwort.
- **Unabhängig von „Hinweise im Fenster“.** Diese Einstellung betrifft den Status von Claude. Die Kurzmeldung soll gerade verhindern, dass Aufgaben unbemerkt entstehen, deshalb kommt sie immer. Eine eigene Einstellung gibt es nicht.
- **Knopf „Rückgängig“:** Er löscht die eben erfasste Aufgabe wieder, für den Fall, dass Claude eine angelegt hat, die der Nutzer nicht wollte. Danach erscheint wie beim Löschen in der Übersicht der Hinweis mit „Rückgängig“ (Ticket 46).
- **Keine Windows-Benachrichtigung,** nur die Meldung im Fenster.

## Was gebaut wird

1. **Auslöser im Kern:** Jede Aufgabe, die `aufgabe_erfassen` neu anlegt, ergibt eine Kurzmeldung, gleich aus welchem Tab.
   - Sie trägt Kennung, Titel, Liste (Name und Farbe), Termin, Frist und ob die Liste dabei neu entstanden ist.
   - Abgelehnte Aufrufe ergeben keine, etwa bei einem ähnlichen Listennamen oder einem ungültigen Datum.
   - Aufgaben, die „Rückgängig“ in der Übersicht zurückholt, ergeben ebenfalls keine.
   - Weg zur Oberfläche: Vorschlag ist ein eigenes Ereignis (`taskCaptured`), nicht der Stapel der Hinweise unten rechts. Die Kurzmeldung hat einen anderen Ort und eine andere Lebensdauer.
2. **Kurzmeldung in der Oberfläche:**
   - **Lage:** oben rechts im Fenster, unter der Titelleiste, mit dem Abstand der Hinweise unten rechts zum Rand. Sie verdeckt weder die Knöpfe der Titelleiste noch Menüs, die aus der Tab-Leiste aufgehen.
   - **Inhalt:**
     - Titel „Aufgabe erfasst · <Liste>“ mit dem farbigen Punkt der Liste, bei einer neuen Liste „Aufgabe erfasst · neue Liste <Liste>“;
     - darunter der Titel der Aufgabe, einzeilig, zu lang mit „…“;
     - Termin und Frist mit den Texten der gemeinsamen Zeitleiste; ohne beides entfällt die Zeile;
     - Knöpfe „Rückgängig“ und `×`.
   - **Lebensdauer:** etwa 5 Sekunden, mit der Linie des Countdowns wie bei „fertig“. Der Countdown läuft nur, solange THub sichtbar ist (Ticket 33), und hält an, solange die Maus über der Meldung ist.
   - **Mehrere:** Mehrere Kurzmeldungen stapeln sich nach unten, die neueste oben, höchstens drei. Bei mehr fasst die unterste zusammen: „+2 weitere Aufgaben erfasst“.
   - **Klick:** Ein Klick auf die Meldung öffnet den Aufgaben-Tab und klappt die Aufgabe auf (`tasksOverview.show` aus Ticket 46, mit dem Aufheben eines Filters wie bei „Aufgabe zeigen“ aus Ticket 47). Die Meldung verschwindet.
   - **„Rückgängig“:** löscht die Aufgabe über den bestehenden Befehl `taskDelete`. Dann erscheint unten rechts der Hinweis „„Installer testen“ gelöscht“ mit „Rückgängig“.
   - **Fokus:** Die Meldung nimmt dem Terminal den Fokus nicht, auch nicht beim Klick auf ihre Knöpfe.
   - **Aussehen:** hell und dunkel nach den bestehenden Design-Tokens, kleiner und ruhiger als die Hinweise unten rechts.
3. **Doku:**
   - Spezifikation „Aufgaben“: neue User Stories ab 90 und ein Abschnitt zur Kurzmeldung.
   - Handbuch: Abschnitt „Aufgaben“.
   - `docs/entwicklung.md`: das neue Ereignis.

## Akzeptanzkriterien

- [ ] Kern-Tests (`test/workspace/`, MCP-Aufrufe als echte HTTP-Anfragen):
  - `aufgabe_erfassen` ergibt genau ein Ereignis `taskCaptured` mit Titel, Liste, Termin und Frist und der Angabe, ob die Liste neu ist;
  - abgelehnte Aufrufe, `aufgabe_aendern`, `aufgabe_erledigen` und `taskRestore` ergeben keines;
  - Aufrufe aus einem Projekt-Tab und aus dem Aufgaben-Tab ergeben beide eines.
- [ ] Reine Tests und Markup (`test/renderer/`, `renderToStaticMarkup`):
  - Text der Meldung mit und ohne Termin und Frist, mit neuer Liste, mit langem Titel;
  - Stapel mit vier Meldungen ergibt drei und „+1 weitere Aufgabe erfasst“;
  - Lage oben rechts unter der Titelleiste.
- [ ] In der Test-App über CDP auf der eigenen Seite (Ordner von `claude.exe` aus dem PATH genommen und ein harmloses `claude.cmd` vorne, wie in den Tickets 44 bis 47):
  - Ein MCP-Aufruf `aufgabe_erfassen` an die Test-App ergibt die Kurzmeldung oben rechts.
  - Sie verschwindet nach etwa 5 Sekunden und bleibt stehen, solange die Maus darüber ist (Mausbewegung über CDP).
  - Ein Klick öffnet den Aufgaben-Tab mit der aufgeklappten Aufgabe.
  - „Rückgängig“ löscht die Aufgabe, und unten rechts steht der Hinweis zum Löschen.
  - Das Terminal behält den Fokus.
  - Bildschirmfotos hell und dunkel per `PrintWindow`, mit einer und mit vier Meldungen.
- [ ] Die bisherigen Tests laufen weiter, auch Hinweise und ihre Lage.
- [ ] Spezifikation, Handbuch und `docs/entwicklung.md` beschreiben das Verhalten. Den Eintrag im Changelog ergänzt der Koordinator.
- [ ] Typecheck, `npm test` und der Build sind grün.

## Abnahme von Hand

- [ ] In einem Projekt-Tab mit Claude „Bis Freitag muss ich noch …“: Oben rechts erscheint „Aufgabe erfasst · <Projekt>“ mit Titel und Datum und verschwindet nach einigen Sekunden.
- [ ] Ein Klick auf die Meldung öffnet die Übersicht mit der Aufgabe.
- [ ] „Rückgängig“ löscht die Aufgabe; der Hinweis unten rechts holt sie zurück.
- [ ] Mehrere Aufgaben in einer Antwort von Claude: Die Meldungen stapeln sich und verdecken nichts Wichtiges.
- [ ] Beim Tippen in Claude verliert das Terminal den Fokus nicht.
- [ ] Aussehen hell und dunkel.

## Hinweise

- **Ausserhalb dieses Tickets:** Kurzmeldungen für Änderungen durch Claude und für Erinnerungen; Erinnerungen haben ihre eigenen Hinweise (Ticket 47).
- Die Spielregeln aus [`README.md`](README.md) gelten.
- Fundstellen:
  - Werkzeug `aufgabe_erfassen`: `src/main/workspace/taskTools.ts`, Aufgaben-Kern `src/main/workspace/tasks.ts`;
  - Hinweise und Countdown als Vorbild: `src/main/workspace/toasts.ts`, `src/renderer/toasts/` (`Toasts.tsx`, `stackPlacement.ts`);
  - Aufklappen von aussen: `useTasksOverview` in `src/renderer/tasks/useTasksOverview.ts`;
  - Datumstexte: `src/shared/timeline.ts`, `src/shared/taskDates.ts`;
  - Listenfarben: `listColorVar` in `src/renderer/tasks/tasksOverview.ts`.
