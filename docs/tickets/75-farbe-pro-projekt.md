# 75 – Eine Farbe pro Projekt

Status: `ready-for-agent` · Typ: AFK
Blockiert durch: –
Herkunft: [Ticket 74](74-umgang-mit-tabs-verbessern.md), Vorschlag D; vom Nutzer am 2026-12-15 gewählt („D soll bestimmt kommen“).
Spezifikation: [termhub-v2.md](../specs/termhub-v2.md), User Stories 119 bis 121 („Projekt-Farben“); Implementierungsentscheidungen „Oberfläche (Renderer)“ und „Gespeicherter Zustand“; dazu „Ausserhalb des Umfangs“. Für das Projekt eines Tabs die Spezifikation [Aufgaben](../specs/aufgaben.md), „Listen-Zuordnung“.

## Ziel

Jeder Tab zeigt mit einer feinen farbigen Linie, zu welchem Projekt er gehört. Tabs desselben Projekts haben dieselbe Farbe, auch nach einem Neustart. Die Farbe kommt von selbst und lässt sich von Hand ändern.

## Heute

- Alle Tabs sehen gleich aus. Welche zu welchem Projekt gehören, zeigt nur der Name, und der ist oft nur der Name des Ordners („termhub“, „termhub 2“).
- THub kennt das Projekt eines Tabs schon: `projectFolder` in [`src/main/workspace/projectFolder.ts`](../../src/main/workspace/projectFolder.ts) (Ticket 43). Damit findet eine Aufgabe ihre Liste. Das Projekt ist das Git-Repository vom Ordner der Claude-Session bzw. vom letzten Ordner des Tabs aus, sonst der Ordner selbst. „Allgemein“ (`null`) gilt im Benutzerordner, an einer Laufwerkswurzel, im Aufgaben-Ordner und für den Aufgaben-Tab.
- Die Spezifikation sagt bisher: „Eine Akzentfarbe gibt es bewusst nicht“, und unter „Ausserhalb des Umfangs“ stehen „Farben für Gruppen“.

## Entscheidung

Der Nutzer hat am 2026-12-15 Vorschlag D aus Ticket 74 gewählt. Die Skizze dazu zeigt eine farbige Linie am unteren Rand jedes Tabs.

Beim Schreiben des Tickets festgelegt (so umsetzen; eine Abweichung in den Hinweisen aus der Umsetzung begründen):

- **Projekt:** dieselbe Regel wie bei den Aufgaben-Listen (`projectFolder`). Ein Tab ohne Projekt (`null`) bleibt neutral, ohne Linie.
  - Ein Worktree zählt wie dort als eigenes Projekt.
  - Die Farbe folgt dem aktuellen Ordner wie der Tooltip: Wechselt ein Tab mit `cd` in ein anderes Repository, wechselt seine Farbe. Der Name bleibt wie heute.
- **Darstellung:**
  - Eine Linie von rund 2 bis 3 px am unteren Rand des Tabs, in der vollen Breite seiner Fläche, mit den runden Ecken des Tabs.
  - Der neutrale Balken unter dem Namen des aktiven Tabs bleibt und muss daneben klar erkennbar sein.
  - Ein Gruppen-Tab zeigt die Farbe seines gewählten Tabs, wie beim Status (Ticket 40).
  - In der Liste einer Gruppe steht vor jedem Eintrag eine kleine Marke in seiner Farbe.
  - Die Tooltips nennen das Projekt in einer Zeile („Projekt: termhub“, nach dem letzten Teil des Projektordners).
- **Palette:**
  - Acht Farben, je ein Wert für hell und dunkel, als Design-Variablen in `tokens.css`.
  - Keine Farbe darf mit einer Statusfarbe verwechselbar sein: Violett für arbeitet, Orange für wartet, Blau für Prozesse, Grün für fertig, Rot für Fehler, Grau für pausiert. Die Linie darf auch beim aktiven Tab nicht nach Status aussehen.
  - Ruhig und gut unterscheidbar, auf beiden Hintergründen lesbar.
- **Vergabe:**
  - Ein Projekt bekommt beim ersten Erscheinen die erste Farbe der Palette, die kein Projekt eines offenen Tabs trägt. Sind alle vergeben, bekommt es die Farbe, die die wenigsten offenen Tabs tragen.
  - Danach behält es seine Farbe, auch nach einem Neustart und wenn es eine Weile keinen Tab hatte.
  - Gespeichert werden höchstens 64 Projekte. Wer am längsten nicht mehr gesehen wurde, fällt zuerst heraus.
- **Von Hand:** Im Rechtsklick-Menü am Tab gibt es den Eintrag „Farbe des Projekts ▸“ mit den acht Farben und „Automatisch“.
  - Die Wahl gilt für alle Tabs des Projekts und bleibt gespeichert.
  - „Automatisch“ vergibt die Farbe neu nach der Regel oben.
  - Der Eintrag fehlt bei Tabs ohne Projekt und beim Aufgaben-Tab.
  - Dieselbe Wahl bietet die Befehlspalette für den aktiven Tab.
- **Fernsteuerung:**
  - Projekt und Farbe bestimmt der Rechner, dem der Tab gehört. Die Tabs eines entfernten Rechners zeigen dessen Farben.
  - Die Wahl von Hand ist ein neuer Befehl in der Liste der erlaubten Befehle des Gasts (`GUEST_COMMANDS` in `src/main/remote/guestCommands.ts`), mit Prüfung der Eingaben und Test.
  - Ein Gast ohne Steuerung kann die Farbe nicht ändern.
- **Spezifikation:** „Eine Akzentfarbe gibt es bewusst nicht“ bleibt. Die Projekt-Farben sind ein Kennzeichen, keine Akzentfarbe der Oberfläche. „Farben für Gruppen“ ist mit diesem Ticket aus „Ausserhalb des Umfangs“ gestrichen; Gruppen tragen die Farbe ihres gewählten Tabs.

## Was gebaut wird

1. **Kern:**
   - Das Projekt jedes Tabs (Ordner und Anzeigename) und seine Farbe (Nummer der Palette) im Snapshot der Tabs.
   - Die Zuordnung Projekt → Farbe (automatisch oder von Hand, zuletzt gesehen) im gespeicherten Zustand.
   - Neu gerechnet wird, wenn sich der Ordner eines Tabs oder seine Claude-Session ändert, nicht bei jeder Ausgabe.
   - Die Prüfung auf `.git` geht wie bisher über den System-Port.
2. **Gespeicherter Zustand:**
   - Ein neues Feld, tolerant gelesen; fehlt es, beginnt die Zuordnung leer.
   - Ein Test belegt, dass eine ältere THub den neuen Zustand noch liest, wie bei den Gruppen (Ticket 36: eingefrorene Kopie des Lesers).
3. **Oberfläche:**
   - Die Linie an Tab und Gruppen-Tab, die Marke in der Liste der Gruppe, die Zeile im Tooltip.
   - Der Eintrag im Rechtsklick-Menü und der Befehl in der Befehlspalette.
   - Die Palette in `tokens.css` für hell und dunkel.
4. **Fernsteuerung:** der neue Befehl in `GUEST_COMMANDS` samt Test. Die Farben kommen mit dem Snapshot der Tabs.
5. **Tests:**
   - **Kern:** Vergabe (erste freie Farbe, alle vergeben, Farbe bleibt nach Neustart, Wahl von Hand, „Automatisch“, Höchstzahl), Wechsel mit dem Ordner, kein Projekt, Aufgaben-Tab.
   - **Zustand:** Laden mit und ohne Feld; Lesen durch eine ältere THub.
   - **Oberfläche:**
     - die Linie bzw. ihr Fehlen;
     - der Gruppen-Tab mit der Farbe des gewählten Tabs;
     - der Eintrag im Menü fehlt dort, wo er fehlen soll;
     - die Palette enthält keine Statusfarbe, als Test über die Werte in `tokens.css`.
   - **Fernsteuerung:** Der Befehl wird geprüft und nur mit Steuerung ausgeführt.
6. **Doku:**
   - **Handbuch:**
     - ein neuer Abschnitt „Farbe pro Projekt“ unter „Bedienung“;
     - „Rechtsklick-Menü am Tab“ und „Befehlspalette“ ergänzen;
     - unter „Gruppen“ „Farben für Gruppen“ aus „Nicht dabei“ streichen.
   - **Spezifikation:**
     - „Präzisierungen aus der Umsetzung (Ticket 75)“ unter „Oberfläche (Renderer)“;
     - das neue Feld unter „Gespeicherter Zustand“.
   - `docs/abnahme.md`; `CHANGELOG.md` unter „Unveröffentlicht“, „Neu“.

## Akzeptanzkriterien

- [ ] Tests für Kern, Zustand, Oberfläche und Fernsteuerung wie oben; eine ältere THub liest den neuen Zustand.
- [ ] In der Test-App über CDP (Spielregeln in [`README.md`](README.md)):
  - **Farben im selben Projekt:** Zwei Tabs im selben Git-Repository (im Temp-Ordner angelegt) tragen dieselbe Farbe. Ein dritter in einem anderen Repository trägt eine andere. Ein Tab im Benutzerordner hat keine Linie.
  - **Ordner und Neustart:** `cd` in das andere Repository wechselt die Farbe. Nach einem Neustart der Test-App sind dieselben Farben da.
  - **Von Hand:** Die Wahl im Rechtsklick-Menü ändert die Farbe aller Tabs des Projekts.
  - **Gruppe:** Ein Gruppen-Tab zeigt die Farbe seines gewählten Tabs; nach einem Wechsel des gewählten Tabs die neue.
  - **Bildschirmfotos** hell und dunkel: eine Leiste mit drei Projekten, einem Tab ohne Projekt, einer Gruppe und dem aktiven Tab. Linie und Balken des aktiven Tabs sind beide klar erkennbar.
  - **Fernsteuerung:** Mit zwei Test-Apps zeigt die Leiste des entfernten Rechners dessen Farben.
- [ ] Die bisherigen Tests laufen weiter.
- [ ] Handbuch, Spezifikation, Abnahme und Changelog beschreiben die Änderung.
- [ ] Typecheck, `npm test` und der Build sind grün.

## Abnahme von Hand

- [ ] Tabs desselben Projekts tragen dieselbe Farbe, andere Projekte andere. Die Farben sind gut zu unterscheiden und nicht mit dem Status zu verwechseln.
- [ ] Nach einem Neustart sind die Farben dieselben.
- [ ] „Farbe des Projekts ▸“ im Rechtsklick-Menü ändert die Farbe aller Tabs des Projekts; „Automatisch“ vergibt sie neu.
- [ ] Ein Gruppen-Tab trägt die Farbe seines gewählten Tabs.

## Hinweise

- **Ausserhalb dieses Tickets:**
  - Farben in der Befehlspalette, in den Hinweisen und im Aufgaben-Tab;
  - eigene Farben ausserhalb der Palette;
  - Farben pro Gruppe statt pro Projekt;
  - ein Worktree mit der Farbe seines Haupt-Repositorys.
- **Neben Ticket 76** möglich. Beide berühren Kern, Leiste und Fernsteuerung; nacheinander zusammenführen.
- **Spielregeln** aus [`README.md`](README.md), besonders:
  - geerbte `THUB_*` entfernen;
  - Testmodus mit `THUB_TEST_HIDDEN=1` und `THUB_TEST_DATA_DIR`;
  - ein zufälliger hoher Debug-Port;
  - im PATH vorne das nachgemachte `claude`;
  - Git-Repositories nur im Temp-Ordner.
- Nach der Umsetzung folgt das Review (`/code-review`, Stufe high). Die Befunde werden eingearbeitet und danach committet.
- **Fundstellen:**
  - `projectFolder.ts` und sein Aufruf in `workspace.ts`;
  - der Snapshot der Tabs in `src/shared/types.ts`;
  - `Tab.tsx`, `GroupTab.tsx`, `groupMenu.tsx`, `tabMenu.tsx`, `TabTip.tsx` in `src/renderer/tabs/`;
  - `.tab` in `src/renderer/styles/app.css`;
  - `src/renderer/styles/tokens.css`;
  - `guestCommands.ts`.
