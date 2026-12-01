# 45 – Übersicht mit Zeitleiste und Zahl am Knopf

Status: `erledigt` (2026-12-01, Abnahme von Hand siehe `docs/abnahme.md`) · Typ: AFK
Blockiert durch: 44
Herkunft: Spezifikation „Aufgaben“ vom 2026-12-01.
Spezifikation: [aufgaben.md](../specs/aufgaben.md), User Stories 52, 53, 56 bis 60, 64, 65, 67, 75 (Abhaken); Abschnitte „Oberfläche“ (Knopf mit Zahl, Übersicht: Zeitleiste, Zeile, Leer, Uhr der Oberfläche), „Gemeinsame Regel: Zeitleiste“, „IPC“ (`taskSetDone`)

## Ziel

Der Nutzer sieht auf einen Blick, was ansteht. Der Knopf „Aufgaben“ zeigt die Zahl der überfälligen und heute fälligen Aufgaben, rot bei Überfälligem. Links im Aufgaben-Tab steht die Zeitleiste. Was Claude rechts anlegt, steht sofort links. Abhaken geht mit einem Klick.

```
┌───────────────────────────────────────────────────────────────────────────────────┐
│ THub   [api] [web] [✓ Aufgaben]                                   [✓ 3]  ⚙  ─ □ ✕ │
├───────────────────────────────────────────────────────────┬───────────────────────┤
│ Aufgaben                                                  ┃                       │
│                                                           ┃ (Claude)              │
│ ÜBERFÄLLIG                                                ┃                       │
│ ○ Zertifikat erneuern  ● Admin      bis Mo 30.11.         ┃                       │
│ HEUTE                                                     ┃                       │
│ ○ Formular ausfüllen   ● Post       14:00                 ┃                       │
│ ○ Review lesen         ● THub       Mo 30.11.             ┃                       │
│ MORGEN                                                    ┃                       │
│ ○ Installer testen     ● THub       09:00  bis Fr 04.12.  ┃                       │
│ OHNE TERMIN                                               ┃                       │
│ ○ Doku aufräumen       ● Allgemein                        ┃                       │
└───────────────────────────────────────────────────────────┴───────────────────────┘
```

## Was gebaut wird

1. **Zahl am Knopf** aus der gemeinsamen Zeitleiste (Ticket 42):
   - Überfällig + Heute; rot bei mindestens einer überfälligen Aufgabe, sonst neutral; bei 0 fehlt die Zahl.
   - Tooltip „Aufgaben – 1 überfällig, 2 heute“.
2. **Zeitleiste** links im Aufgaben-Tab:
   - **Kopfzeile** „Aufgaben“. Filter, Ansicht und „Erledigte“ kommen mit Ticket 46.
   - **Gruppen** aus der gemeinsamen Funktion, ohne leere Gruppen.
   - **Zeile:** Kreis zum Abhaken, Titel, Liste als farbiger Punkt mit Name, Termin und Frist („bis Fr 04.12.“, rot wenn überfällig, orange wenn heute), mit den Texten der gemeinsamen Funktion.
   - **Abhaken:** Ein Klick auf den Kreis hakt ab (`taskSetDone`, neuer Befehl). Die Aufgabe verschwindet aus der Zeitleiste, bis Ticket 46 „Erledigte“ einblendet.
   - **Leer:** „Noch keine Aufgaben. Erfasse sie rechts mit Claude, etwa: ‚Bis Freitag muss ich noch …‘“
   - **Sofort aktuell:** Jedes Ereignis `tasks` zeichnet die Zeitleiste neu, auch bei Änderungen durch Claude.
3. **Uhr der Oberfläche:** Zeitleiste und Zahl werden im Minutentakt neu berechnet, wie die Uhrzeiten im Verbrauchsbalken. Dafür gibt es keine Meldungen des Kerns.
4. **Listenfarben:** acht Design-Variablen, hell und dunkel, zu den Namen aus Ticket 42. Sie bleiben in beiden Designs lesbar, auch als Punkt auf dem Hintergrund der Zeile.
5. **Doku:** Handbuch, Abschnitt „Aufgaben“ (Übersicht und Zahl), Spezifikation, Changelog.

## Akzeptanzkriterien

- [x] Kern-Tests (`test/workspace/`): `taskSetDone` hin und zurück, gespeichert, mit Ereignis `tasks`.
- [x] Reine Tests (`test/renderer/`): Tooltip-Text des Knopfs (überfällig, heute, beides, keines).
- [x] Markup (`renderToStaticMarkup`, wie Gruppen-Tab und Verbrauchsbalken):
  - Knopf mit Zahl, rot, ohne Zahl;
  - Zeile mit Termin und Frist, rot und orange, mit Listenfarbe;
  - Zeitleiste ohne leere Gruppen;
  - leere Übersicht.
- [x] In der Test-App über CDP auf der eigenen Seite (Ordner von `claude.exe` aus dem PATH genommen oder nachgemachtes `claude` vorne, wie in Ticket 44):
  - Ein MCP-Aufruf an die Test-App erscheint sofort in der Zeitleiste und in der Zahl.
  - Abhaken per Klick über CDP.
  - Eine Aufgabe mit Frist in zwei Minuten wird ohne weiteres Zutun überfällig, und die Zahl wird rot.
  - Bildschirmfotos hell und dunkel per `PrintWindow`, leer und mit Aufgaben in mehreren Gruppen.
- [x] Die bisherigen Tests laufen weiter.
- [x] Handbuch, Spezifikation und Changelog beschreiben das Verhalten (den Changelog ergänzt der Koordinator beim Zusammenführen).
- [x] Typecheck, `npm test` und der Build sind grün.

## Abnahme von Hand

- [ ] Der Knopf zeigt die richtige Zahl, rot bei Überfälligem; der Tooltip stimmt.
- [ ] Rechts mit Claude erfassen: Die Aufgabe erscheint sofort links in der richtigen Gruppe.
- [ ] Eine Aufgabe mit Termin morgen und Frist heute steht unter „Heute“.
- [ ] Um Mitternacht (oder mit einer Frist in wenigen Minuten) wandern Aufgaben ohne Neustart in die richtige Gruppe.
- [ ] Aussehen hell und dunkel, die acht Listenfarben gut unterscheidbar.

## Hinweise

- **Ausserhalb dieses Tickets:** Bearbeiten von Hand, Löschen, „Nach Liste“, Filter, „Erledigte“ und Listen verwalten (Ticket 46).
- Die Spielregeln aus [`README.md`](README.md) gelten.
- Fundstellen:
  - gemeinsame Zeitleiste aus Ticket 42 (`src/shared/`);
  - Verbrauchsbalken als Vorbild für Uhr und Markup-Tests: `src/renderer/usage/`, `test/renderer/usageItems.test.ts`;
  - Tooltip: `src/renderer/tabs/Tooltip.tsx`;
  - Design-Variablen: `src/renderer/styles/tokens.css`.

## Hinweise aus der Umsetzung

- **Abweichungen und Festlegungen:**
  - **Tooltip mit Kürzel:** Der Tooltip behält das Kürzel aus Ticket 44: „Aufgaben (Ctrl+Shift+A) – 1 überfällig, 2 heute“, ohne Fälliges „Aufgaben (Ctrl+Shift+A)“. Was 0 ist, fehlt („– 2 heute“). Er wird beim Zeichnen gebildet, stimmt also auch, wenn die Zahl wechselt, während er offen ist.
  - **Alle erledigt:** „Noch keine Aufgaben. …“ steht nur, solange es gar keine Aufgaben gibt. Sind alle abgehakt, heisst der Hinweis „Keine offenen Aufgaben. Erfasse neue rechts mit Claude, etwa: ‚Bis Freitag muss ich noch …‘“.
  - **Spalten:** Alle Zeilen teilen sich die Spalten Titel, Liste, Termin und Frist (`subgrid`), damit Listen und Daten untereinander stehen wie im Bild des Tickets. Die Spalten folgen auf den längsten Titel, der freie Platz bleibt rechts. Leere Felder bleiben als leere Zellen stehen. Ist die Übersicht schmaler als 520 px (Container-Abfrage auf `.tasks-body`), stehen Liste, Termin und Frist klein unter dem Titel. Lange Titel brechen um, lange Listennamen enden ab 13 em mit „…“.
  - **Farben:** Neue Design-Variablen `--task-overdue` (rot) und `--task-today` (orange) für Frist und Zahl. Hell ist „heute“ `#b45309` statt der Warnfarbe `--st-waiting` (`#ea580c`, nur 3,6 : 1 und zu nah am Rot); dunkel ist es dieselbe wie `--st-waiting`. Die acht Listenfarben `--list-blue` bis `--list-slate`: hell als Punkt mindestens 3 : 1 auf der Zeile und beim Überfahren, untereinander mindestens 17 (CIEDE2000); dunkel mindestens 5,6 : 1 und 18. „slate“ ist ein neutrales Grau, damit es sich von Blau und Violett abhebt.
  - **Kreis:** Beim Überfahren zeigt er den Haken. Ein Klick mit der Maus nimmt dem Terminal den Fokus nicht; mit der Tastatur ist der Kreis erreichbar (`role="checkbox"`, „Abhaken: <Titel>“).
  - **Knopf:** `aria-label` bleibt „Aufgaben“ (Prüfungen und Doku wählen ihn so aus); die Zahl steht als Text daneben (`.tasks-count`, rot mit `data-overdue`), der Knopf wird dafür breiter (`.counted`).
  - **Uhr:** `useMinuteClock` aus dem Verbrauchsbalken liegt jetzt in `src/renderer/useMinuteClock.ts`; der Balken benutzt dieselbe Funktion. Für die Zeitleiste gibt sie nur den Takt: Gerechnet wird mit `Date.now()` beim Rechnen, damit ein Ereignis `tasks` kurz vor dem Minutenwechsel nicht mit einer alten Zeit zeichnet.
  - **README:** der Punkt „Aufgaben über Claude“ nennt Zahl und Zeitleiste. Den Changelog ergänzt der Koordinator.
- **Vertrag:**
  - **Kern:** `Workspace.taskSetDone(taskId, done)`, ruft `TaskCore.setDone`; unbekannte Kennungen und andere Werte als Zeichenkette bzw. `true`/`false` ändern nichts. Gespeichert wird entprellt; das Ereignis `tasks` kommt über den Rückruf des Aufgaben-Kerns, nur bei einer Änderung.
  - **IPC:** `WorkspaceCommand` `{ type: 'taskSetDone'; taskId; done }`, weitergereicht in `main.ts`; in der Oberfläche `setTaskDone(taskId, done)` in `commands.ts`.
  - **Oberfläche:** `App.tsx` rechnet mit `useMinuteClock` einmal `timeline(tasks, reminderTime, now)` und gibt sie an `TabBar` (`tasksDue`) und über `TasksLayout` (`timeline`, `lists`, `onSetDone`) an `TasksPanel`. In `src/renderer/tasks/`: `tasksOverview.ts` (`TasksDue`, `tasksDue`, `tasksButtonTooltip`, `TASKS_EMPTY`, `TASKS_ALL_DONE`, `listColorVar`), `TasksTimeline.tsx` (`TasksTimeline`, `TaskRow`), `TasksButton` mit `due`. Der Tooltip in `TabBar` hat die Art `tasks`.
- **Für Ticket 46:**
  - **Kopfzeile:** `.tasks-head` in `TasksPanel.tsx`; `h2` hat `flex: 1`, Filter, Umschalter und „Erledigte“ kommen zwischen Titel und Knopf zum Ein- und Aufklappen.
  - **Aufklappen:** `TaskRow` ist ein `li.task-row` mit den Spalten der Zeitleiste (`grid-template-columns: subgrid`); ein aufgeklappter Teil kann als weiteres Element darin mit `grid-column: 2 / -1` in eine eigene Zeile. Heute ist nur der Kreis bedienbar; ein Klick auf die Zeile muss am Kreis aufhören (`stopPropagation`). Welche Zeile offen ist, muss über `TasksPanel` liegen (App oder `useWorkspace`), weil `TasksPanel` beim Tab-Wechsel verschwindet; dasselbe gilt für die Scroll-Lage, die heute beim Tab-Wechsel oben beginnt.
  - **Zeilen-Bausteine:** `TaskRow({ entry, list, onSetDone })` nimmt einen `TimelineEntry` und ruft immer `onSetDone(id, true)`; für Erledigte (`timeline.done` sind `Task`, keine Einträge) braucht es eine Variante mit `aria-checked="true"`, durchgestrichenem Titel, Tag der Erledigung und `onSetDone(id, false)`. „Nach Liste“ und Filter lassen sich aus `timeline.groups` (Reihenfolge der Zeitleiste) und `lists` bilden; die Zahl am Knopf sollte ungefiltert bleiben. Die Farbwahl hat mit `LIST_COLORS` und `listColorVar` alles, was sie braucht.
- **Tests:** `test/workspace/taskSetDone.test.ts` (6: hin und zurück, gespeichert, `tasks`, Claude sieht sie erledigt, Neustart, zweites Abhaken, unbrauchbare Werte), `test/renderer/tasksOverview.test.ts` (19: Zahl, Tooltip in vier Fällen, Knopf mit Zahl, rot, ohne Zahl, hervorgehoben; Zeilen mit Termin und Frist, rot, orange, leer, alter Termin; Zeitleiste ohne leere Gruppen, ohne Erledigte; leere Übersicht und alle erledigt; Listenfarben hell und dunkel in `tokens.css`), angepasst `test/renderer/tasksTab.test.ts` (Knopf mit `due`). `npm test`: 1636 Tests in 74 Dateien. `npm run test:shells`: 508 bestanden, 19 übersprungen.
- **In der App geprüft** (Testmodus, eigener Datenordner mit `cmd` als Standard-Shell, Ordner von `claude.exe` aus dem PATH genommen und ein eigenes `claude.cmd` vorne, CDP nur auf der eigenen Seite, `--disable-features=CalculateNativeWinOcclusion`, Bildschirmfotos per `PrintWindow`, harte Zeitgrenze, danach nur der eigene Prozessbaum beendet), 28 Prüfungen, im letzten von drei Läufen alle bestanden:
  - **Leer:** Hinweis „Noch keine Aufgaben …“, keine Zahl, Tooltip „Aufgaben (Ctrl+Shift+A)“.
  - **Sofort:** Neun MCP-Aufrufe an die Schnittstelle der Test-App (acht Listen mit `neueListe`, eine Aufgabe ohne Liste); jede Aufgabe stand 1 bis 6 ms nach der Antwort in der richtigen Gruppe, Zahl entsprechend. Alle sechs Gruppen in ihrer Reihenfolge, acht verschiedene Listenfarben, Zahl 5 rot, Tooltip „Aufgaben (Ctrl+Shift+A) – 2 überfällig, 3 heute“.
  - **Uhr:** Eine Aufgabe mit Frist in zwei Minuten stand unter „Heute“ mit oranger Frist und neutraler Zahl 1. Ohne weiteres Zutun sprang sie in drei Läufen 105 bis 139 ms nach Beginn der Fristminute nach „Überfällig“, die Frist wurde rot und die Zahl rot.
  - **Abhaken** per Klick über CDP auf den Kreis: Zeile nach rund 40 ms weg, Zahl um eins kleiner, der Fokus blieb, wo er war; im Kern `doneAt` gesetzt, nach 2 s in `aufgaben.json`, `aufgaben_auflisten` mit `stand: erledigt` nennt sie. Alle abgehakt: „Keine offenen Aufgaben …“ und keine Zahl.
  - **Schmal und breit:** Bei 440 px Breite stehen Liste, Termin und Frist unter dem Titel, bei 715 px in Spalten.
  - **Bildschirmfotos** hell und dunkel, leer, mit Aufgaben in sechs Gruppen, schmal und mit dem Haken im Kreis beim Überfahren: alles lesbar, Rot und Orange auseinanderzuhalten, die acht Punkte unterscheidbar.
- **Grenzen:** Zeitleiste und Zahl folgen der Uhr der Oberfläche. Nach dem Ruhezustand stimmen sie spätestens eine Minute nach dem Aufwachen, mit einem Ereignis `tasks` sofort (gerechnet wird immer mit der Zeit beim Rechnen; die Uhr gibt nur den Takt). Ob die Farben auf dem Bildschirm des Nutzers gut unterscheidbar sind, zeigt die Abnahme von Hand.
