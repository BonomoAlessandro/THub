# 50 – Kurzmeldung oben rechts, wenn eine Aufgabe erfasst wurde

Status: `erledigt` (2026-12-02, Abnahme von Hand siehe `docs/abnahme.md`) · Typ: AFK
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

- [x] Kern-Tests (`test/workspace/`, MCP-Aufrufe als echte HTTP-Anfragen):
  - `aufgabe_erfassen` ergibt genau ein Ereignis `taskCaptured` mit Titel, Liste, Termin und Frist und der Angabe, ob die Liste neu ist;
  - abgelehnte Aufrufe, `aufgabe_aendern`, `aufgabe_erledigen` und `taskRestore` ergeben keines;
  - Aufrufe aus einem Projekt-Tab und aus dem Aufgaben-Tab ergeben beide eines.
- [x] Reine Tests und Markup (`test/renderer/`, `renderToStaticMarkup`):
  - Text der Meldung mit und ohne Termin und Frist, mit neuer Liste, mit langem Titel;
  - Stapel mit vier Meldungen ergibt drei und „+1 weitere Aufgabe erfasst“;
  - Lage oben rechts unter der Titelleiste.
- [x] In der Test-App über CDP auf der eigenen Seite (Ordner von `claude.exe` aus dem PATH genommen und ein harmloses `claude.cmd` vorne, wie in den Tickets 44 bis 47):
  - Ein MCP-Aufruf `aufgabe_erfassen` an die Test-App ergibt die Kurzmeldung oben rechts.
  - Sie verschwindet nach etwa 5 Sekunden und bleibt stehen, solange die Maus darüber ist (Mausbewegung über CDP).
  - Ein Klick öffnet den Aufgaben-Tab mit der aufgeklappten Aufgabe.
  - „Rückgängig“ löscht die Aufgabe, und unten rechts steht der Hinweis zum Löschen.
  - Das Terminal behält den Fokus.
  - Bildschirmfotos hell und dunkel per `PrintWindow`, mit einer und mit vier Meldungen.
- [x] Die bisherigen Tests laufen weiter, auch Hinweise und ihre Lage.
- [x] Spezifikation, Handbuch und `docs/entwicklung.md` beschreiben das Verhalten. Den Eintrag im Changelog ergänzt der Koordinator.
- [x] Typecheck, `npm test` und der Build sind grün.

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

## Hinweise aus der Umsetzung

- **Abweichungen und Festlegungen:**
  - **Vorschläge** wie im Ticket: immer, auch im Aufgaben-Tab; nur für neue Aufgaben; unabhängig von „Hinweise im Fenster“; „Rückgängig“ über `taskDelete` mit dem bestehenden Hinweis zum Löschen; keine Windows-Benachrichtigung.
  - **Countdown in der Oberfläche:** Der Kern meldet nur `taskCaptured`. Stapel, Lebensdauer (5 Sekunden) und Countdown führt die Oberfläche (`useTaskCaptured`), gezählt nur, solange die Seite sichtbar ist (`document.visibilityState`, dieselbe Grösse, die sie dem Kern seit Ticket 33 als `windowVisible` meldet).
  - **Halten:** Steht die Maus auf einer Kurzmeldung, halten alle an, nicht nur diese; sonst liefe eine darüber ab, und die unter der Maus rückte nach. Erscheint ein neuer Stapel unter der stehenden Maus, hält auch er an, bis die Maus sich bewegt, wie bei den Hinweisen unten rechts.
  - **„+1 weitere Aufgabe erfasst“:** drei Karten und darunter eine schmale Zeile, bei vier Meldungen also drei Karten und die Zeile, wie im Akzeptanzkriterium. Was darin zählt, hat seinen eigenen Countdown und läuft als älteres zuerst ab; wird eine Karte weggenommen, rückt die nächste nach. Ein Klick auf die Zeile öffnet den Aufgaben-Tab und nimmt sie weg; ein `×` hat sie nicht.
  - **Klick auf die Karte:** neuer Befehl `showTask`. Der Kern zeigt die Aufgabe auf demselben Weg wie „Aufgabe zeigen“ aus Ticket 47 (Aufgaben-Tab, Filter aufheben, bei einer inzwischen erledigten Aufgabe „Erledigte“ ein) und antwortet mit dem Ereignis `showTask`; für eine gelöschte nur mit dem Aufgaben-Tab.
  - **Heutiger Stand:** Die Karte zeigt Titel, Liste, Termin und Frist aus dem Stand der Oberfläche, falls Claude die Aufgabe gleich danach ändert; „neue Liste“ bleibt vom Erfassen. Gibt es die Aufgabe nicht mehr (in der Übersicht gelöscht, mit ihrer Liste weg), gleitet die Karte hinaus.
  - **Termin heute ohne Uhrzeit:** In der Zeitleiste hat er keinen Text (dort sagt es die Gruppe „Heute“), in der Kurzmeldung heisst er „heute“. Die Texte liefert dafür `taskDateTexts` aus `src/shared/timeline.ts`, dieselbe Rechnung wie in der Zeitleiste.
  - **Schreiben gescheitert:** Die Kurzmeldung kommt auch dann; die Aufgabe steht in der Übersicht, und Claude erfährt den Fehler.
  - **Lage:** `top: calc(var(--titlebar-h) + var(--toast-edge))`, `right: var(--toast-edge)`, Stapelebene 45 zwischen den Hinweisen (40) und Menüs (50), Dialogen (60) und Tooltip (70). In einem kleinen Fenster mit vielen Hinweisen kann die Spalte unten rechts bis unter die Kurzmeldung reichen; dann liegt die Kurzmeldung darüber, die Hinweise weichen ihr nicht aus.
  - **Aussehen:** 296 statt 320 px breit, Titel 13 px, der Haken im Kreis wie am Knopf „Aufgaben“, die Linie des Countdowns grün wie bei „fertig“; sie gleitet von oben herein und nach rechts hinaus und rückt beim Überfahren nicht; `×` erscheint beim Überfahren wie bei den Hinweisen.
  - **README** bleibt unverändert, weil Ticket 48 gleichzeitig daran arbeitet. Den Changelog ergänzt der Koordinator.
- **Vertrag:**
  - **Gemeinsam:** `TaskCapture` (`taskId`, `title`, `list` mit `name` und `color`, `listCreated`, `termin`, `frist`), Ereignis `{ type: 'taskCaptured', capture }`, Befehl `{ type: 'showTask', taskId }` in `src/shared/types.ts`; `taskDateTexts(task, now)` in `src/shared/timeline.ts`.
  - **Kern:** `callTaskTool` liefert `TaskToolResult` mit `captured` (nur `aufgabe_erfassen`); `Workspace.claudeToolCall` meldet daraus `taskCaptured`, nach dem Ereignis `tasks`; `Workspace.showTask(taskId)` ruft `revealTask`; `main.ts` reicht `showTask` weiter.
  - **Oberfläche:** `src/renderer/toasts/taskCaptured.ts` (`TASK_CAPTURED_MS`, `TASK_CAPTURED_SHOWN`, `taskCapturedText`, `moreCapturedText`, `currentCapture`, `CapturedNote`, `addCaptured`, `runCaptured`, `remainingAt`, `capturedStack`, `removeCaptured`, `expireCaptured`, `forgetCaptured`, `dropHidden`, `nextExpiry`) und `TaskCapturedNotes.tsx` (`useTaskCaptured`, `TaskCapturedNotes`, `TaskCapturedCard`); `CountdownLine` aus `Toasts.tsx` ist exportiert; `useWorkspace(onGroupCreated, onShowTask, onTaskCaptured)`; CSS `.captures`, `.capture`, `.t-dates`, `.captures-more` und `@keyframes capture-in`.
- **Tests:** `test/workspace/taskCaptured.test.ts` (19: ein Ereignis mit allen Angaben, zweite Aufgabe in derselben Liste, nach `tasks`, Projekt-Tab und Aufgaben-Tab, abgelehnte Aufrufe, `neueListe`, übrige Werkzeuge, Befehle der Übersicht samt `taskRestore`, ohne „Hinweise im Fenster“, ohne Hinweis und Windows-Benachrichtigung, Reihenfolge; `showTask` mit neuem und offenem Aufgaben-Tab, Filter auf eine andere und die eigene Liste, erledigte Aufgabe, gelöschte und unbekannte Aufgabe, unbrauchbare Werte, nach dem Beenden), `test/renderer/taskCaptured.test.ts` (29: Wortlaut mit und ohne Termin und Frist, heute, anderes Jahr, neue Liste, „+N weitere“; heutiger Stand; Stapel, Wegnehmen mit und ohne Hinausgleiten, „+1 weitere“ angeklickt; Countdown; Karte und Stapel als Markup, auch mit langem Titel und gelöschter Aufgabe; Lage und Stapelebene im CSS). Gegenprobe: Ohne die Meldung im Kern scheitern 11 der 19 Kern-Tests. `npm test`: 1879 Tests in 83 Dateien (ein Lauf brach einmal im Registry-Test von `shells.test.ts` an seiner Zeitgrenze ab, allein grün). `npm run test:shells`: 508 bestanden, 19 übersprungen (unverändert).
- **In der App geprüft** (Testmodus, eigener Datenordner mit `cmd` als Standard-Shell, Ordner von `claude.exe` aus dem PATH genommen und ein eigenes harmloses `claude.cmd` vorne, `Emulation.setFocusEmulationEnabled` und CDP nur auf der eigenen Seite, Debug-Port zufällig und vorher probeweise belegt, `--disable-features=CalculateNativeWinOcclusion`, Bildschirmfotos per `PrintWindow`, harte Zeitgrenze, danach nur der eigene Prozessbaum beendet), drei Läufe, im letzten alle 37 Prüfungen bestanden; in den beiden früheren lagen die Fehlschläge am Prüfskript (die Maus blieb über dem nächsten Stapel stehen) bzw. am langsamen Beenden (siehe Grenzen):
  - **Erscheinen:** Ein MCP-Aufruf `aufgabe_erfassen` an die Test-App ergab 27 bis 51 ms später „Aufgabe erfasst · neue Liste THub / Installer testen / Do 03.12. 09:00 · bis Fr 04.12. / Rückgängig“ mit blauem Punkt, 62 px vom oberen Rand (Titelleiste bis 44 px) und 18 px vom rechten; kein Hinweis unten rechts, der Fokus blieb im Terminal.
  - **Dauer:** weg nach 5,0 s; mit der Maus darauf (`mouseMoved` über CDP) nach 7 s noch da, die Linie angehalten; nach dem Wegbewegen weg nach 4,0 s, dem Rest.
  - **Klick:** öffnete den Aufgaben-Tab, hob den Filter auf eine andere Liste auf und zeigte die Aufgabe aufgeklappt im sichtbaren Bereich; die Kurzmeldung verschwand, der Fokus lag im Terminal des Aufgaben-Tabs.
  - **Aus dem Aufgaben-Tab:** „Aufgabe erfasst · neue Liste Allgemein“, ohne Datumszeile. „Rückgängig“ löschte die Aufgabe, unten rechts stand „„Aus dem Aufgaben-Tab“ gelöscht“; dessen „Rückgängig“ holte sie zurück, ohne neue Kurzmeldung. Fokus unverändert.
  - **`×`** nahm nur die Kurzmeldung weg; ein Termin heute zeigte nur die Uhrzeit.
  - **Vier auf einmal:** drei Karten, die neueste oben, und „+1 weitere Aufgabe erfasst“; der lange Titel einzeilig mit „…“; ein Klick auf die Zeile öffnete die Übersicht. Das Menü „Stufe wählen“ aus der Titelleiste lag über der Kurzmeldung.
  - **„Hinweise im Fenster“ aus:** Die Kurzmeldung kam trotzdem; in der Ausgabe keine Zeile „Windows-Benachrichtigung“.
  - **Bildschirmfotos** hell und dunkel mit einer und mit vier Kurzmeldungen, dazu mit der Maus darauf, nach dem Klick, nach „Rückgängig“ und mit dem Menü darüber: alles lesbar.
- **Grenzen:** Ob die Kurzmeldung bei echter Bedienung angenehm wirkt (Ort, Dauer, Grösse) und ob Claude mit mehreren Aufgaben in einer Antwort sie so stapelt wie die MCP-Aufrufe der Prüfung, zeigt die Abnahme von Hand. Echte Mausbewegungen und das Halten, wenn ein Stapel unter der stehenden Maus erscheint, sind nur über CDP geprüft. Das geordnete Beenden der Test-App dauerte in zwei kurzen Läufen 17 und über 20 s, auch in einem Lauf ganz ohne Kurzmeldung, in den übrigen rund 1 s; das liegt an der Umgebung, nicht an diesem Ticket.
