# 46 – Aufgaben von Hand bearbeiten und Listen verwalten

Status: `erledigt` (2026-12-01, Abnahme von Hand siehe `docs/abnahme.md`) · Typ: AFK
Blockiert durch: 43, 45 (die Tests zum Löschen von Listen erfassen danach im Projekt neu; die Abnahme braucht Projekt-Listen)
Herkunft: Spezifikation „Aufgaben“ vom 2026-12-01.
Spezifikation: [aufgaben.md](../specs/aufgaben.md), User Stories 61 bis 63, 66 (Ansicht, Filter, „Erledigte“), 75 (Wiederöffnen), 76 bis 85; Abschnitte „Oberfläche“ → „Übersicht“ (Kopfzeile, Aufgeklappt, Nach Liste, Erledigte), „Listen-Zuordnung“ Regel 4, „IPC“

## Ziel

In der Übersicht kann der Nutzer eine Aufgabe aufklappen, alle Angaben sehen und von Hand ändern oder löschen, mit „Rückgängig“. Er kann nach Liste gruppieren, auf eine Liste filtern, erledigte Aufgaben einblenden und Listen umbenennen, umfärben und löschen. Neue Aufgaben und Listen entstehen weiterhin nur über Claude.

## Was gebaut wird

1. **Kopfzeile der Übersicht:**
   - „Aufgaben“, Filter „Liste: alle ▾“ (alle Listen oder eine), Umschalter „Nach Zeit | Nach Liste“ und Schalter „Erledigte“.
   - Alle drei stehen in `tasksView` (seit Ticket 44) und überstehen einen Neustart.
   - Ein Filter auf eine Liste, die es nicht mehr gibt, fällt auf „alle“ zurück.
2. **Aufgeklappte Aufgabe** (Klick auf die Zeile, ein zweiter Klick klappt zu; höchstens eine ist aufgeklappt):
   - Titel zum Bearbeiten (leer ist nicht erlaubt, der alte Titel bleibt);
   - Notiz, mehrzeilig, reiner Text, gespeichert beim Verlassen des Felds;
   - Termin und Frist je als Datum mit optionaler Uhrzeit und „Entfernen“;
   - Liste als Auswahl der bestehenden Listen;
   - „Erfasst am“ und gegebenenfalls „Erledigt am“;
   - Symbol zum Löschen.
   - Änderungen gehen als `taskUpdate` an den Kern. Ein geänderter Termin oder eine geänderte Frist macht die Erinnerung wieder scharf, weil `acknowledged` nicht mehr zum Wert passt; das nutzt Ticket 47.
3. **Löschen mit Rückgängig:**
   - Das Symbol löscht ohne Rückfrage (`taskDelete`).
   - Es erscheint ein Hinweis `taskDeleted` („‚Installer testen‘ gelöscht“) mit „Rückgängig“ und dem bestehenden Countdown von 8 Sekunden, ohne Tab und unabhängig von „Hinweise im Fenster“.
   - „Rückgängig“ (`taskRestore`) stellt die Aufgabe mit derselben Kennung und demselben Stand wieder her, auch `acknowledged`.
   - Ist die Liste inzwischen gelöscht, kommt die Aufgabe nach „Allgemein“.
4. **Nach Liste:**
   - Jede Liste ist eine Gruppe mit ihrer Farbe, alphabetisch, „Allgemein“ zuerst.
   - Darin stehen die offenen Aufgaben in der Reihenfolge der Zeitleiste.
   - Auch Listen ohne offene Aufgaben stehen da, damit man sie verwalten kann.
5. **Erledigte** (eingeblendet): eine Gruppe „Erledigt“ am Ende (nach Zeit) bzw. am Ende jeder Liste, durchgestrichen, mit dem Tag der Erledigung, die neuesten zuerst. Der Kreis öffnet die Aufgabe wieder.
6. **Listen verwalten** über ein Menü am Kopf jeder Liste in „Nach Liste“:
   - **Umbenennen** im Kopf selbst (`listRename`). Ein Name, den eine andere Liste schon trägt (ohne Gross/Klein), ist nicht erlaubt; das Feld sagt es. Ähnliche Namen sind von Hand erlaubt. Der `folder` bleibt.
   - **Farbe** (`listRecolor`): die acht Farben.
   - **Löschen…** (`listDelete`): Die Rückfrage lautet „Liste ‚Post‘ mit 4 Aufgaben löschen?“ und zählt offene und erledigte Aufgaben. Bei einer leeren Liste gibt es keine Rückfrage. Gelöscht werden die Liste und alle ihre Aufgaben, ohne Rückgängig.
   - Eine gelöschte Projekt-Liste entsteht beim nächsten Erfassen im Projekt neu (Regeln aus Ticket 43), ebenso „Allgemein“.
7. **Doku:** Handbuch, Abschnitt „Aufgaben“ (Bearbeiten, Löschen, Listen verwalten), Spezifikation, Changelog.

## Akzeptanzkriterien

- [x] Kern-Tests (`test/workspace/`):
  - `taskUpdate` für jedes Feld, Entfernen von Termin und Frist, leerer Titel abgelehnt;
  - Wechsel der Liste;
  - `taskDelete` und `taskRestore` mit gleicher Kennung und gleichem `acknowledged`, auch nach gelöschter Liste;
  - `listRename` mit doppeltem Namen abgelehnt, ähnlicher Name erlaubt, `folder` bleibt;
  - `listRecolor`;
  - `listDelete` samt Aufgaben;
  - danach entsteht die Projekt-Liste beim Erfassen im Projekt neu, ebenso „Allgemein“;
  - alles wird gespeichert und übersteht einen Neustart;
  - `tasksView` mit Ansicht, Filter und „Erledigte“ übersteht einen Neustart, ein Filter auf eine gelöschte Liste fällt auf „alle“ zurück.
- [x] Reine Tests (`test/renderer/`):
  - Gruppen nach Liste mit „Allgemein“ zuerst, leere Listen;
  - Filter;
  - Erledigte nach Zeit und nach Liste, neueste zuerst;
  - Text der Rückfrage zum Löschen einer Liste;
  - Text und Countdown von `taskDeleted`.
- [x] Markup (`renderToStaticMarkup`): aufgeklappte Aufgabe mit allen Angaben, erledigte Zeile, Kopf einer Liste mit Menü.
- [x] In der Test-App über CDP auf der eigenen Seite (Ordner von `claude.exe` für die Test-App aus dem PATH genommen oder nachgemachtes `claude` aus `test/shells/stub/` vorne, wie in Ticket 44):
  - Aufgabe aufklappen, Titel und Notiz ändern, Termin entfernen, Liste wechseln;
  - löschen und rückgängig machen;
  - „Nach Liste“, Filter, „Erledigte“;
  - Liste umbenennen (auch doppelt), umfärben und löschen mit Rückfrage;
  - Bildschirmfotos hell und dunkel per `PrintWindow`.
- [x] Die bisherigen Tests laufen weiter.
- [x] Handbuch, Spezifikation und Changelog beschreiben das Verhalten (den Changelog ergänzt der Koordinator beim Zusammenführen).
- [x] Typecheck, `npm test` und der Build sind grün.

## Abnahme von Hand

- [ ] Eine Aufgabe aufklappen, Notiz schreiben, Termin und Frist ändern und entfernen. Die Zeitleiste ordnet sie sofort richtig ein.
- [ ] Löschen und „Rückgängig“ innerhalb von 8 Sekunden; nach Ablauf ist sie weg.
- [ ] „Nach Liste“: Liste „termhub“ in „THub“ umbenennen. Eine neue Aufgabe aus dem Projekt-Tab landet weiter in „THub“.
- [ ] Eine Liste löschen: Die Rückfrage nennt die richtige Zahl.
- [ ] Erledigte einblenden: durchgestrichen mit Datum. Wieder öffnen über den Kreis.
- [ ] Nach einem Neustart sind Ansicht, Filter und „Erledigte“ wie vorher.

## Hinweise

- **Ausserhalb dieses Tickets:**
  - Neue Aufgaben oder Listen von Hand anlegen. Das geht nur über Claude, ein Feld „Neue Aufgabe“ gibt es bewusst nicht.
  - Das Aufklappen aus einer Erinnerung heraus („Öffnen“, Klick auf die Benachrichtigung) bringt Ticket 47. Das Aufklappen sollte sich deshalb von aussen auslösen lassen.
- Die Spielregeln aus [`README.md`](README.md) gelten.
- Fundstellen:
  - Hinweise mit Countdown: `src/main/workspace/toasts.ts`, `src/renderer/toasts/Toasts.tsx`;
  - Rückfrage-Dialog: `src/renderer/popup/Dialog.tsx`;
  - Menüs: `src/renderer/popup/Menu.tsx`;
  - Übersicht und Zeitleiste aus Ticket 45.

## Hinweise aus der Umsetzung

- **Abweichungen und Festlegungen:**
  - **Kennungen** (Entscheidung des Koordinators): Kennungen gelöschter Aufgaben und Listen kommen nie wieder. `aufgaben.json` hat dafür den Zähler `lastIds` (`{ "task": 5, "list": 3 }`, höchste je vergebene Nummer), ohne neue Schema-Version. Er wird tolerant gelesen: fehlt er, ist er unbrauchbar oder kleiner als der Bestand, gilt die höchste Nummer im Bestand. Zwei bestehende Tests geben deshalb die neue Form an: „erfassen“ in `taskTools.test.ts` (`lastIds`) und „Schnappschuss“ in `tasksTab.test.ts` (`generalListId`).
  - **Rückgängig über den Kern:** `taskRestore` trägt nur die Kennung. Den gelöschten Stand hält der Kern im Hinweis `taskDeleted`, solange er steht; mit dem Hinweis (Countdown abgelaufen, `×`) ist die Aufgabe endgültig weg. Jede gelöschte Aufgabe hat ihren eigenen Hinweis. Der Countdown ist der von „fertig“ mit 8 Sekunden (nur bei sichtbarem Fenster, angehalten mit der Maus darauf). Die Karte selbst ist nicht anklickbar, nur „Rückgängig“ und `×`.
  - **Wortlaut:** Wie im Ticket mit einfachen Anführungszeichen: „‚Installer testen‘ gelöscht“, „Liste ‚Post‘ mit 4 Aufgaben löschen?“ (mit 1 „mit 1 Aufgabe“), dazu „Eine Liste ‚Post‘ gibt es schon.“, „Liste ‚Post‘ verwalten“ und, bei einem Filter ohne offene Aufgaben, „Keine offenen Aufgaben in ‚Post‘.“ Unter der Rückfrage steht „Gelöscht werden die Liste und alle ihre Aufgaben, offene und erledigte. Das lässt sich nicht rückgängig machen.“
  - **„Allgemein“ zuerst** heisst: die Liste mit dem Aufgaben-Ordner, auch umbenannt. Der Stand nennt sie als `TasksSnapshot.generalListId`; nach dem Namen zu gehen, stellte etwa eine Projekt-Liste „Allgemein“ vor „Allgemein (THub)“.
  - **Gespeichert und gemeldet** wird nur, was sich ändert, auch bei `aufgabe_aendern` von Claude mit unveränderten Werten (bisher wurde dort immer gespeichert).
  - **Bearbeiten:** Titel und Notiz gelten beim Verlassen des Felds (der Titel auch mit Enter), Termin und Frist beim Verlassen von Datum und Uhrzeit oder mit Enter; Escape nimmt die Eingabe zurück. Liste und „Entfernen“ gelten sofort. So springt eine Aufgabe nicht mitten im Tippen in eine andere Gruppe. Ohne Datum ist die Uhrzeit gesperrt. Ein ungültiger Wert ändert im Kern gar nichts, auch nicht die übrigen Felder desselben Befehls.
  - **Zeile und Fokus:** Der Titel ist ein Knopf (`aria-expanded`, Enter klappt auf). Ein Klick auf die Zeile ausser auf den Kreis und in die Angaben klappt auf und zu. Mit der Maus nehmen Zeile, Filter, Umschalter, „Erledigte“, Papierkorb und das Menü einer Liste dem Terminal den Fokus nicht; das Menü gibt ihn danach zurück.
  - **Tastenkürzel in Feldern:** Bisher galten nur `input`-Felder als Eingabefelder. Jetzt auch `textarea` und `select`, ausser der versteckten Textarea von xterm.js; sonst hätte `Ctrl+V` in der Notiz ins Terminal eingefügt. In der Test-App geprüft: `Ctrl+Shift+T` im Terminal legt weiter einen Tab an.
  - **Nach Liste:** Die Zeilen lassen den Namen der Liste weg, er steht im Kopf. Der Kopf zeigt die Zahl der offenen Aufgaben; ein Doppelklick auf den Namen benennt um wie bei Tabs. Ohne Listen zeigt auch „Nach Liste“ den Hinweis der leeren Übersicht.
  - **Umbenennen:** Ein vergebener Name bleibt nach Enter mit der Meldung im Feld; Escape, ein leerer Name und ein Klick daneben mit vergebenem Namen lassen den alten. Regel 4 steht als `listRenameProblem` in `src/shared/tasks.ts` und gilt in Kern und Oberfläche gleich; `sameListName` liegt dafür jetzt auch dort (`taskLists.ts` reicht es weiter).
  - **Kopfzeile:** Ist die Übersicht schmaler als 600 px, stehen Filter, Umschalter und „Erledigte“ in einer zweiten Zeile. Der Filter fällt im Kern auf „alle“ zurück beim Start, beim Löschen der Liste und für eine unbekannte Liste in `tasksViewChange` (wird nicht übernommen).
  - **Farbnamen** im Menü: Blau, Grün, Gelb, Rot, Violett, Türkis, Pink, Grau.
  - **README:** der Punkt „Aufgaben über Claude“ nennt Bearbeiten und „Rückgängig“. Den Changelog ergänzt der Koordinator.
- **Vertrag:**
  - **Gemeinsam** (`src/shared/`): `TaskEdit`, `TasksSnapshot.generalListId`, `ToastKind` `taskDeleted` mit `ToastSnapshot` (`taskId`, `title`, `countdown`), Befehle `taskUpdate` (`taskId`, `change`), `taskDelete`, `taskRestore` (`taskId`), `listRename` (`listId`, `name`), `listRecolor` (`listId`, `color`), `listDelete` (`listId`). In `tasks.ts` `sameListName`, `listNameKey`, `listRenameProblem`.
  - **Kern:** `Workspace.taskUpdate`, `taskDelete`, `taskRestore`, `listRename`, `listRecolor`, `listDelete`. `TaskCore.update` nimmt zusätzlich `listId`; neu `delete` (liefert den ganzen Stand), `restore`, `renameList`, `recolorList`, `deleteList`, `generalListId`. `ToastBoard.showTaskDeleted(task)` und `takeDeletedTask(taskId)`, `TASK_DELETED_TOAST_MS`. `TaskFile.lastIds` und `idNumber` in `taskSchema.ts`.
  - **Oberfläche:** `TasksLayout` (in `TerminalArea.tsx`) bekommt `now`, `tasks`, `generalListId`, `actions` (`TaskActions` aus `commands.ts`, umgesetzt als `taskActions`) und `overview` (`TasksOverview` aus `useTasksOverview.ts`); `onSetDone` ist jetzt `actions.setDone`. `TasksPanel` nimmt `layout`. Neu in `src/renderer/tasks/`: `TasksToolbar.tsx`, `TasksByList.tsx` (`ListHead`, `listMenuEntries`), `TaskDetails.tsx` (`TaskEditing`), `overviewGroups.ts` (`activeFilter`, `sortedLists`, `timeView`, `listView`), `useTasksOverview.ts`; in `TasksTimeline.tsx` `DoneTaskRow`, `RowOptions`, `rowState`, `EmptyOverview`; in `tasksOverview.ts` `LIST_COLOR_NAMES`, `filterLabel`, `filterEmptyText`, `LIST_EMPTY`, `listDeleteQuestion`, `listRenameMessage`, `doneDayText`. Hinweis: `TaskDeletedToastCard` in `Toasts.tsx`, Text in `toasts/taskDeletedText.ts`. Symbole `TrashIcon`, `MoreIcon`.
- **Für Ticket 47:**
  - **Aufklappen von aussen:** App.tsx hält `tasksOverview = useTasksOverview()`. `tasksOverview.show(taskId)` klappt die Aufgabe auf und merkt sie als `reveal`; sobald die Übersicht sie zeigt (auch erst nach dem Öffnen des Aufgaben-Tabs, etwa mit `openTasks()`), scrollt sie die Zeile in den sichtbaren Bereich und meldet `revealed()`. Ist die Aufgabe durch den Filter oder als erledigte ohne „Erledigte“ verborgen, steht sie nicht da; „Aufgabe zeigen“ sollte dann den Filter aufheben bzw. „Erledigte“ einschalten (`changeTasksView`).
  - **Hinweise im Stapel:** Ein Hinweis ohne Tab mit eigener Karte: Art in `ToastKind` und `ToastSnapshot` (mit `tabId?: undefined`), Lebensdauer in `LIFETIME_MS` und `REPLACES` in `toasts.ts`, eine `show…`-Methode im `ToastBoard` (Vorbild `showTaskDeleted`), ein Zweig in `Toasts` vor den Tab-Hinweisen und eine eigene Karte (Vorbild `TaskDeletedToastCard`, mit `holdToast` beim Überfahren und `CountdownLine`). `openToast` schliesst Hinweise ohne Tab nur; eigene Knöpfe schicken eigene Befehle. `clear(STATUS_TOASTS)` beim Ausschalten von „Hinweise im Fenster“ trifft solche Hinweise nicht.
  - **`taskUpdate` im Kern:** `main.ts` → `Workspace.taskUpdate(taskId, change)` → `checkTaskEdit` (nur bekannte Felder mit brauchbaren Werten, sonst nichts) → `TaskCore.update(id, { title?, note?, termin?, frist?, listId? })`. `acknowledged` bleibt dabei stehen; passt es nicht mehr zum neuen Termin oder zur neuen Frist, ist die Erinnerung wieder scharf. Gespeichert wird entprellt, gemeldet mit `tasks` über den Rückruf des Aufgaben-Kerns.
  - **`taskDelete` im Kern:** `Workspace.taskDelete` → `TaskCore.delete` (liefert den ganzen Stand) → `ToastBoard.showTaskDeleted`. `taskRestore` → `ToastBoard.takeDeletedTask` → `TaskCore.restore` (gleiche Kennung, gleiches `acknowledged`, an der Stelle der Erfassung; fehlt die Liste, nach „Allgemein“). Eine Erinnerung zu einer gelöschten Aufgabe sollte Ticket 47 mit dem Löschen schliessen; nach „Rückgängig“ gilt wieder ihr `acknowledged`.
- **Tests:** `test/workspace/taskEdit.test.ts` (41: jedes Feld, Entfernen, abgelehnte Werte, Wechsel der Liste, `acknowledged` bleibt, Löschen mit Hinweis und Countdown, Rückgängig mit gleichem Stand auch erledigt, nach gelöschter Liste und ohne „Allgemein“, × und Ablauf, Neustart, Kennungen nie wieder auch über einen Neustart, Zähler tolerant gelesen), `test/workspace/taskListManage.test.ts` (21: umbenennen, doppelt in drei Schreibweisen und leer abgelehnt, ähnlich erlaubt, eigene Schreibweise, Projekt-Aufgabe landet in der umbenannten Liste, umfärben, löschen samt offenen und erledigten Aufgaben, Projekt-Liste und „Allgemein“ entstehen neu, `generalListId`, Neustart, `tasksView` mit Filter auf gelöschte und unbekannte Liste), `test/renderer/tasksEdit.test.ts` (34: Reihenfolge der Listen, nach Liste mit leeren Listen und Erledigten, nach Zeit mit Filter und Erledigten, Filter und Beschriftung, Rückfrage, Umbenennen, Tag der Erledigung, Farbnamen, Hinweis „gelöscht“ als Text und Karte mit Countdown, aufgeklappte Aufgabe, erledigte Zeile, Zeitleiste mit Erledigten und gefilterter leerer Liste, Kopf einer Liste beim Umbenennen und mit Menü, nach Liste, Kopfzeile). `npm test`: 1732 Tests in 77 Dateien. `npm run test:shells`: 508 bestanden, 19 übersprungen (unverändert).
- **In der App geprüft** (Testmodus, eigener Datenordner mit `cmd` als Standard-Shell, Ordner von `claude.exe` aus dem PATH genommen und ein eigenes harmloses `claude.cmd` vorne, `Emulation.setFocusEmulationEnabled` und CDP nur auf der eigenen Seite, `--disable-features=CalculateNativeWinOcclusion`, Bildschirmfotos per `PrintWindow`, harte Zeitgrenze, danach nur der eigene Prozessbaum beendet), drei Läufe mit 69 Prüfungen, alle bestanden:
  - **Aufgaben** über MCP-Aufrufe an die Test-App, eine aus einem cmd-Tab in einem Ordner mit `.git` (Projekt-Liste „termhub“).
  - **Aufklappen** per Klick und mit Enter auf dem Titel; höchstens eine; zweiter Klick klappt zu. Alle Angaben in den Feldern.
  - **Bearbeiten:** Titel mit Enter, leerer Titel abgelehnt; Notiz zweizeilig, erst beim Verlassen gespeichert; Termin entfernt (Zeile von „Morgen“ nach „Diese Woche“, blieb aufgeklappt); Frist mit Uhrzeit 16:30 über Tasten; Liste über Pfeiltasten gewechselt und zurück.
  - **Löschen:** ohne Rückfrage, Hinweis „‚Installer prüfen‘ gelöscht“ mit laufendem Countdown; „Rückgängig“ brachte denselben Stand mit derselben Kennung. Löschen, neu erfassen (t7), Rückgängig: t5 und t7 beide da. Nach 8,6 s war der Hinweis weg und die Aufgabe blieb gelöscht.
  - **Erledigte, Nach Liste, Filter:** „Erledigt“ als letzte Gruppe, durchgestrichen mit „erledigt heute“; nach Liste „Allgemein, Admin, Post, termhub“, Erledigte am Ende der Liste, Wiederöffnen über den Kreis; Filter auf „Post“ in beiden Ansichten, die Zahl am Knopf blieb ungefiltert (3).
  - **Listen:** „termhub“ → „THub“ mit Ordner, eine neue Aufgabe aus dem Projekt-Tab landete in „THub“; „post“ für „Admin“ abgelehnt mit „Eine Liste ‚Post‘ gibt es schon.“, Feld blieb offen, Escape; „Admins“ erlaubt; Farbe Pink; „Liste ‚Post‘ mit 3 Aufgaben löschen?“ (zwei offene, eine erledigte), danach Post samt Aufgaben weg und der Filter auf „alle“; eine leere Liste ohne Rückfrage gelöscht.
  - **Tab-Wechsel und Neustart:** Die aufgeklappte Aufgabe blieb über einen Tab-Wechsel; nach geordnetem Beenden und Neustart waren Ansicht (nach Liste), Filter („THub“) und „Erledigte“ sowie alle Aufgaben wie vorher, `aufgaben.json` mit `lastIds`.
  - **Tastenkürzel:** `Ctrl+Shift+T` mit dem Fokus im Terminal legte weiter einen Tab an.
  - **Fokus:** Mit dem Fokus im Terminal des Aufgaben-Tabs blieb er dort nach Klicks auf eine Zeile, „Erledigte“, den Umschalter und den Papierkorb; Filter-Menü und Menü einer Liste gaben ihn danach dorthin zurück.
  - **Bildschirmfotos** hell und dunkel: Zeitleiste mit Hinweis „gelöscht“, nach Liste mit aufgeklappter Aufgabe, Umbenennen mit Meldung, Menü einer Liste, Rückfrage, schmale Übersicht mit zweizeiliger Kopfzeile. Alles lesbar; ein langer Titel im Hinweis bricht auf zwei Zeilen um.
- **Grenzen:** Ob sich Datum und Uhrzeit mit der Maus im Kalender von Chromium gut bedienen lassen und ob der Kalender dem Design folgt, zeigt die Abnahme von Hand; über CDP wurde nur mit der Tastatur eingegeben. `Ctrl+C` und `Ctrl+V` in den Feldern wurden nicht in der Test-App geprüft, weil sie die echte Zwischenablage des Nutzers benutzen; sie stehen in der Abnahme.
