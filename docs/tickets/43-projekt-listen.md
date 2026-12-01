# 43 – Aufgaben landen in der Liste des Projekts

Status: `ready-for-agent` · Typ: AFK
Blockiert durch: 42
Herkunft: Spezifikation „Aufgaben“ vom 2026-12-01.
Spezifikation: [aufgaben.md](../specs/aufgaben.md), User Stories 10, 15 bis 18, 21, 22, 24; Abschnitt „Listen-Zuordnung“

## Ziel

Eine Aufgabe, die der Nutzer in einem Projekt-Tab ohne Liste erfasst, kommt in die Liste dieses Projekts. Das Projekt ist das Git-Repository des Tabs, sonst sein Ordner. Ein Name, der einer bestehenden Liste ähnelt, erzeugt nicht stillschweigend eine zweite Liste. „Was steht an?“ nennt im Projekt-Tab zuerst die Aufgaben des Projekts.

## Was gebaut wird

1. **Projektordner** (reine Regel mit dem System-Port):
   - **Ausgangspunkt** ist der Tab aus `X-THub-Tab`, genauer der Ordner seiner Claude-Session (`claude.cwd`), sonst der letzte Ordner des Tabs.
   - **„Allgemein“** gilt bei einem unbekannten Tab, im Aufgaben-Ordner, im Benutzerordner und auf einer Laufwerkswurzel; beim Aufgaben-Tab ab Ticket 44.
   - **Projektordner:** Vom Ausgangspunkt aus wird nach oben das nächste Git-Repository gesucht, also ein Ordner mit `.git` (als Ordner oder bei Worktrees als Datei). Ohne Repository gilt der Ordner selbst.
   - **Grenze der Suche:** Sie endet am Benutzerordner. Ist der gefundene Projektordner der Benutzerordner (etwa ein Repository für Einstellungsdateien), eine Laufwerkswurzel oder der Aufgaben-Ordner, gilt ebenfalls „Allgemein“. So entsteht nie eine Liste mit dem Benutzernamen.
   - Der **System-Port** bekommt dafür eine Abfrage, ob in einem Ordner `.git` liegt; der nachgemachte Port in den Tests ebenso.
   - **Pfade** werden ohne Unterschied von Gross- und Kleinschreibung verglichen, mit Windows-Trennern und ohne abschliessenden Trenner.
2. **Zuordnung ohne genannte Liste**, nach den Regeln der Spezifikation:
   - Gibt es eine Liste mit diesem `folder`, ist es diese Liste.
   - Sonst bekommt eine freie Liste mit dem Namen des Projektordners den `folder` und wird verwendet.
   - Sonst entsteht eine neue Liste mit dem Ordnernamen und dem `folder`.
   - Ist der Name schon von einer Liste mit anderem Ordner belegt, heisst die neue Liste „<Name> (<Name des übergeordneten Ordners>)“.
3. **Ähnliche Namen bei einer genannten Liste:**
   - Ähnelt der Name einer bestehenden Liste, lehnt das Werkzeug mit einem Werkzeug-Fehler ab und nennt die ähnliche Liste („Es gibt schon die Liste ‚Admin‘. Meinst du diese? Für eine neue Liste erneut mit neueListe: true aufrufen.“).
   - Mit `neueListe: true` entsteht die neue Liste trotzdem.
   - **Ähnlich** heisst nach Kleinschreibung:
     - ein Damerau-Levenshtein-Abstand von höchstens 1 bei Namen bis 5 Zeichen, höchstens 2 bei längeren;
     - oder ein Name ist der Anfang des anderen, ab 3 Zeichen.
   - Gilt gleich für `aufgabe_aendern` mit `liste`.
4. **Auflisten:** `aufgaben_auflisten` ohne `liste` und ohne `alle` zeigt im Projekt-Tab die Liste des Projekts. Hat das Projekt noch keine Liste, zeigt es alle, mit einem Satz dazu. Ausserhalb eines Projekts zeigt es wie bisher alle.
5. **Anleitung an Claude:** Prüfen, ob die Anleitung aus Ticket 42 die Ablehnung wegen eines ähnlichen Namens und das Vorgehen mit `neueListe` klar genug beschreibt, und sie bei Bedarf nachschärfen.
6. **Doku:** Handbuch, Abschnitt „Aufgaben“: wie eine Aufgabe ihre Liste findet (Projekt, genannte Liste, „Allgemein“, ähnliche Namen). Changelog.

## Akzeptanzkriterien

- [ ] Tests am Workspace-Kern mit der echten lokalen Schnittstelle, nachgemachtes Dateisystem für `.git`:
  - Tab im Repository und in einem Unterordner davon → dieselbe Liste mit dem Namen des Repositorys;
  - Tab ohne Repository → Liste mit dem Namen des Ordners;
  - Worktree mit `.git`-Datei → eigene Liste des Worktree-Ordners;
  - Benutzerordner, Laufwerkswurzel, Aufgaben-Ordner und unbekannter Tab → „Allgemein“;
  - Benutzerordner mit `.git` und ein Tab in `~\Downloads` ohne eigenes Repository → „Allgemein“;
  - `claude.cwd` geht dem letzten Ordner des Tabs vor;
  - eine freie Liste „web“ bekommt beim ersten Erfassen im Repository `web` den Ordner, und es gibt danach nur eine Liste „web“;
  - gleicher Ordnername in zwei Repositories → „web“ und „web (kunde-b)“;
  - Pfade in anderer Schreibweise und mit abschliessendem Trenner treffen dieselbe Liste.
- [ ] Ähnliche Namen:
  - „Admn“ und „Admins“ neben „Admin“ werden abgelehnt; „admin“ ist keine Ablehnung, sondern dieselbe Liste;
  - „Weiterbildung“ neben „Weiterbldung“ abgelehnt, neben „Bildung“ nicht;
  - „Pos“ neben „Post“ abgelehnt (Anfang), „Po“ nicht;
  - mit `neueListe: true` entsteht die Liste;
  - die Fehlermeldung nennt die ähnliche Liste.
- [ ] Auflisten: im Projekt-Tab nur die Projekt-Liste, mit `alle` alle Listen, im Projekt ohne Liste alle mit dem Satz dazu.
- [ ] Reine Tests der Regeln (Abstand, Anfang, Pfadvergleich, Laufwerkswurzel) ohne Kern.
- [ ] Echtes Claude Code in der Test-App nach dem Aufbau „Echtes Claude mit Verbindung zur API“ aus dem Abschnitt „Aufgaben“ in [`README.md`](README.md), Arbeitsordner ein Git-Repository im Temp-Ordner, höchstens 3 Prompts: Eine Aufgabe ohne Liste landet in der Liste des Repositorys; „Für Admn: …“ neben „Admin“ führt zu einer Rückfrage.
- [ ] Die bisherigen Tests laufen weiter.
- [ ] Handbuch und Changelog beschreiben das Verhalten.
- [ ] Typecheck, `npm test` und der Build sind grün.

## Abnahme von Hand

- [ ] Eine Aufgabe aus einem Projekt-Tab landet in der Liste des Projekts, auch aus einem Unterordner.
- [ ] Eine Aufgabe aus einem Tab im Benutzerordner landet in „Allgemein“.
- [ ] Ein Tippfehler im Listennamen führt zu einer Rückfrage von Claude statt zu einer neuen Liste.
- [ ] „Was steht an?“ in einem Projekt-Tab nennt zuerst die Aufgaben des Projekts, „alle“ dann alle.

## Hinweise

- Ein Projekt-Tab, dessen Liste der Nutzer gelöscht hat, legt sie beim nächsten Erfassen neu an. Das ergibt sich aus den Regeln; den Test dazu bringt Ticket 46 mit dem Löschen von Listen.
- Die Ausnahme für den Aufgaben-Tab selbst baut Ticket 44 samt Test ein, weil es den Tab erst dort gibt. Sie greift, wenn Claude im Aufgaben-Tab in einem anderen Ordner läuft; sonst führt schon die Regel für den Aufgaben-Ordner nach „Allgemein“.
- Arbeitet ein anderes Ticket gleichzeitig am Workspace-Kern (etwa 44), nacheinander zusammenführen.
- Die Spielregeln aus [`README.md`](README.md) gelten.
- Fundstellen:
  - Claude-Zuordnung und `claude.cwd`: `src/main/workspace/claude.ts`;
  - Ordner der Tabs: `src/main/workspace/cwdReport.ts`, `src/main/workspace/folders.ts`;
  - System-Port: `src/main/workspace/ports.ts`, `src/main/system.ts`, nachgemacht in `test/support/fakes.ts`.
