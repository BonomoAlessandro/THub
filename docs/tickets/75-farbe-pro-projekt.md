# 75 – Eine Farbe pro Projekt

Status: `erledigt` (2026-12-15, Abnahme von Hand siehe `docs/abnahme.md`) · Typ: AFK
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

- [x] Tests für Kern, Zustand, Oberfläche und Fernsteuerung wie oben; eine ältere THub liest den neuen Zustand.
- [x] In der Test-App über CDP (Spielregeln in [`README.md`](README.md)):
  - **Farben im selben Projekt:** Zwei Tabs im selben Git-Repository (im Temp-Ordner angelegt) tragen dieselbe Farbe. Ein dritter in einem anderen Repository trägt eine andere. Ein Tab im Benutzerordner hat keine Linie.
  - **Ordner und Neustart:** `cd` in das andere Repository wechselt die Farbe. Nach einem Neustart der Test-App sind dieselben Farben da.
  - **Von Hand:** Die Wahl im Rechtsklick-Menü ändert die Farbe aller Tabs des Projekts.
  - **Gruppe:** Ein Gruppen-Tab zeigt die Farbe seines gewählten Tabs; nach einem Wechsel des gewählten Tabs die neue.
  - **Bildschirmfotos** hell und dunkel: eine Leiste mit drei Projekten, einem Tab ohne Projekt, einer Gruppe und dem aktiven Tab. Linie und Balken des aktiven Tabs sind beide klar erkennbar.
  - **Fernsteuerung:** Mit zwei Test-Apps zeigt die Leiste des entfernten Rechners dessen Farben.
- [x] Die bisherigen Tests laufen weiter.
- [x] Handbuch, Spezifikation, Abnahme und Changelog beschreiben die Änderung.
- [x] Typecheck, `npm test` und der Build sind grün.

## Abnahme von Hand

Abgenommen vom Nutzer am 2026-12-16 (Version 0.11.0).

- [x] Tabs desselben Projekts tragen dieselbe Farbe, andere Projekte andere. Die Farben sind gut zu unterscheiden und nicht mit dem Status zu verwechseln.
- [x] Nach einem Neustart sind die Farben dieselben.
- [x] „Farbe des Projekts ▸“ im Rechtsklick-Menü ändert die Farbe aller Tabs des Projekts; „Automatisch“ vergibt sie neu.
- [x] Ein Gruppen-Tab trägt die Farbe seines gewählten Tabs.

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

## Hinweise aus der Umsetzung

- **Kern:** `src/main/workspace/projectColors.ts` (Klasse `ProjectColors`, reine Regeln neben `projectFolder.ts`). Der Kern ruft sie an drei Stellen: beim Start, auf jedem Weg zum Schnappschuss der Tabs (`tabSnapshots`, speichert bei einer Änderung der Zuordnung) und in `updateTab`, damit eine neue Claude-Session in einem anderen Ordner die Tabs meldet. Dazu `setProjectColor` im Abschnitt „Tabs“ von `workspace.ts`; der Abschnitt „Gruppen“ bleibt unberührt (Ticket 76).
  - **Neu gerechnet** wird pro Tab nur, wenn sich sein Ordner, der Ordner seiner Claude-Session oder die Session-Kennung ändert. Ein Test zählt die Aufrufe von `hasDotGit`: keine bei Ausgabe, wiederholter Ordner-Meldung, Umbenennen und Schnappschüssen.
  - **„Zuletzt gesehen“** (`seenAt`) setzt der Kern, wenn ein Tab mit dem Projekt erscheint (auch beim Start), es verlässt oder schliesst. Die Projekte offener Tabs fallen nie heraus.
  - **Abweichung, Höchstzahl:** Sind mehr als 64 Projekte zugleich offen, behält jedes seine Farbe, und es stehen bis zum Schliessen entsprechend mehr im Zustand; erst dann fallen die am längsten nicht gesehenen heraus. Begründung: Sonst verlöre ein sichtbarer Tab seine Linie. Ohne mehr als 64 offene Projekte gilt die Grenze genau.
  - **„Automatisch“** vergibt auch bei einer automatisch vergebenen Farbe neu, wie bei einem neuen Projekt; die Tabs des Projekts selbst zählen dabei nicht mit.
- **Gespeicherter Zustand:** `projectColors` (Ordner, Farbe, `manual`, `seenAt`), immer geschrieben, tolerant gelesen (`normalizeProjectColors`). Der Test mit dem eingefrorenen Leser von THub 0.3.1 steht in `test/workspace/projectColors.test.ts`.
- **Palette** (Werte in `tokens.css` und in der Spezifikation): Türkis, Gelb, Magenta, Limette, Rosa, Cyan, Braun, Oliv. Gesucht mit einem kleinen Programm über CIEDE2000 und Kontrast, danach in der Test-App angesehen und von Hand nachgezogen. Erreicht: zu jeder Statusfarbe und zum neutralen Balken mindestens 17,9 (dunkel) bzw. 18,5 (hell), untereinander mindestens 18,0 bzw. 17,5; als Linie mindestens 3,3 : 1 (dunkel) bzw. 3,1 : 1 (hell, Rosa auf einem überfahrenen Tab der petrolfarbenen Titelleiste). Die Statusfarben liegen untereinander bei 20,3 bzw. 14,4. Im hellen Design müssen die Farben für 3 : 1 dunkel sein; Limette ist dort ein dunkles Gelbgrün, Gelb ein Ocker.
- **Oberfläche:**
  - **Linie:** 2,5 px, als unterer Rand eines Elements mit dem Radius des Tabs; der neutrale Balken des aktiven Tabs rückt 3 px höher (`bottom: 5px`). Gemessen in der Test-App: Linie an der Unterkante, Balken 5 px darüber, auf den Bildern hell und dunkel beide klar.
  - **Abweichung, Menü:** Das Menü kennt keine Untermenüs neben sich (seit Ticket 36 „flach“). „Farbe des Projekts ›“ ersetzt das Menü an derselben Stelle durch ein Menü mit den Farben, so wie ein Rechtsklick in der Liste einer Gruppe deren Liste durch das Menü des Tabs ersetzt. Der Pfeil rechts (`MenuEntry.submenu`) zeigt, dass ein Menü folgt. Ein Untermenü daneben hätte `Menu.tsx` mit Fokus, Tasten und Klick daneben für zwei Menüs zugleich umgebaut.
  - **Befehlspalette:** Die Unterliste „Farbe des Projekts …“ zeigt Farbfelder vor den Farben. „Farben in der Befehlspalette“ ausserhalb des Tickets verstehe ich als Farben an den Tabs der Palette; die bleiben ohne.
  - **Menü an einem entfernten Rechner:** Der Eintrag fehlt beim Zuschauen, weil das Menü dann nur „Pfad kopieren“ hat (Ticket 65).
- **Fernsteuerung:** `TabSnapshot.project` geht Feld für Feld mit dem Stand an den Gast (`guestState.ts`, beim Gast geprüft: Ordner und Name als Text, Farbe 0 bis 7, `manual` als Wahrheitswert; sonst fällt nur das Projekt weg). `setProjectColor` steht in `GUEST_COMMANDS` mit Steuerung; `test/remote/guestCommands.test.ts` prüft fremde Tabs (Aufgaben-Tab, geschlossener Tab, Gruppe, erratene) und unbrauchbare Farben (8, −1, 1,5, „5“, ein Name, keine).
- **Tests:** `test/workspace/projectColors.test.ts` (17, Kern und Zustand), `test/renderer/projectColors.test.ts` (14, Palette in `tokens.css`, Linie an Tab und Gruppen-Tab, Menü, Liste, Tooltips, Palette), dazu Fälle in `test/remote/guestState.test.ts` und `test/remote/guestCommands.test.ts`.
- **In der Test-App geprüft** (Testmodus mit eigenem Datenordner und eigenem `USERPROFILE` im Temp-Ordner, `cmd` als Standard-Shell, eigenes harmloses `claude.cmd` vorne im PATH und der Ordner von `claude.exe` heraus, zufälliger Debug-Port, `--disable-features=CalculateNativeWinOcclusion`, Git-Repositorys mit `git init` im Temp-Ordner; Ablauf in `docs/entwicklung.md` unter „Farbe pro Projekt prüfen“):
  - **Farben im selben Projekt:** `alpha` und `alpha\src` Türkis, `beta` Gelb, der Tab im Benutzerordner ohne Linie.
  - **Ordner:** `cd /d …\beta` im Tab `src` machte ihn gelb, zurück nach `alpha\src` wieder türkis; der Name blieb.
  - **Von Hand:** Rechtsklick auf `alpha`, „Farbe des Projekts“, „Rosa“: `alpha` und `src` rosa, im Zustand `manual: true`. Am Benutzerordner fehlte der Eintrag. Über die Befehlspalette („Farbe“ gesucht, Unterliste, „Cyan“) ebenso, für beide Tabs.
  - **Gruppe** aus `gamma` und `delta`: mit `delta` gewählt dessen Farbe, nach der Wahl von `gamma` dessen; in der Liste je eine Marke.
  - **Tooltip:** „Projekt: alpha“ am Tab `src`.
  - **Neustart** (`window.close()`, neu gestartet): dieselben Farben an allen Tabs, `projectColors` mit vier Projekten in `state.json`.
  - **Fernsteuerung** mit zwei Test-Apps und dem Vermittler in `miniflare` (127.0.0.1, zufälliger Port, `cf: false`), gekoppelt über die Kanäle: Zuhause `plain` Türkis, `alpha` Oliv (von Hand), `beta` Magenta, das Notebook selbst `alpha` Gelb. Nach `Ctrl+Shift+R` zeigte die Leiste des Notebooks die Farben von Zuhause. Zuschauend (Zuhause hatte zurückgeholt) blieb `setProjectColor` vom Notebook ohne Wirkung, und das Menü hatte nur „Pfad kopieren“; nach dem Übernehmen galt die Wahl im Menü bei Zuhause und in der Leiste des Notebooks.
  - **Bildschirmfotos** hell und dunkel: die Leiste mit drei Projekten, einem Tab ohne Projekt, einer Gruppe und dem aktiven Tab, dazu Menü, Menü der Farben, Befehlspalette und die Leiste eines entfernten Rechners. Nicht im Repository.
- **Grenzen:** Ob die Farben bei echter Arbeit gut zu unterscheiden und ruhig genug sind, zeigt die Abnahme von Hand.
- **Review:** `/code-review`, Stufe high, über die Commits des Tickets: keine Befunde.
