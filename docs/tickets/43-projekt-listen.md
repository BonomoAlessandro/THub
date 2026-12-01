# 43 – Aufgaben landen in der Liste des Projekts

Status: `erledigt` (2026-12-01, Abnahme von Hand siehe `docs/abnahme.md`) · Typ: AFK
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

## Hinweise aus der Umsetzung

- **Abweichungen und Festlegungen:**
  - **Ähnlich:** Die Grenze 1 oder 2 richtet sich nach dem **kürzeren** der beiden Namen; Abstand 2 gilt nur, wenn beide länger als 5 Zeichen sind. So sind „Garten“ und „Karte“ oder „Kunde“ und „Kinder“ nicht ähnlich. Der Abstand ist der echte Damerau-Levenshtein (nicht die eingeschränkte Fassung), gezählt nach Kleinschreibung in Zeichen, Umlaute als ein Zeichen.
  - **Ablehnung:** Sie nennt alle ähnlichen Listen („Es gibt schon die Listen „Admin“ und „Admins“. Meinst du eine davon? …“) und sagt, dass noch nichts gespeichert ist. `neueListe: true` überspringt nur die Prüfung; ein gleicher Name bleibt dieselbe Liste. Projekt-Listen und „Allgemein“ werden nie wegen eines ähnlichen Namens abgelehnt.
  - **`neueListe` und `alle`** müssen `true` oder `false` sein, sonst ein Werkzeug-Fehler mit Satz (wie `erledigt`).
  - **Auflisten im Projekt:** Die Liste des Projekts ist die mit diesem `folder`. Eine freie Liste mit dem Namen des Projektordners zählt erst, wenn sie beim Erfassen den Ordner bekommen hat. Die Antwort nennt „(Projekt dieses Tabs)“ und endet mit „Die Aufgaben aller Listen zeigt aufgaben_auflisten mit alle: true.“; ohne Liste beginnt sie mit „Das Projekt dieses Tabs (<Ordner>) hat noch keine Liste; deshalb folgen die Aufgaben aller Listen.“ Eine genannte `liste` geht `alle` und dem Projekt vor.
  - **„Allgemein“** folgt derselben Regel wie eine Projekt-Liste mit dem Aufgaben-Ordner. Heisst ein Projektordner „Allgemein“, bekommt die Liste des Aufgaben-Ordners den Namen „Allgemein (THub)“, statt dass es zwei Listen „Allgemein“ gibt. Ist auch „<Name> (<übergeordneter Ordner>)“ vergeben, kommt eine Nummer dazu („web (kunde-b) 2“).
  - **Bestehender Test geändert:** „Farben“ in `test/workspace/taskTools.test.ts` legte die Listen „A“ bis „J“ an; einbuchstabige Namen ähneln einander nach der neuen Regel. Er nimmt jetzt Namen, die einander nicht ähneln.
  - **Handbuch:** neuer Unterabschnitt „Wie eine Aufgabe ihre Liste findet“. Den Changelog ergänzt der Koordinator.
- **Vertrag:**
  - **System-Port:** `HostSystem.hasDotGit(dir)`: `.git` als Ordner oder Datei. Im Betrieb `statSync` in `src/main/system.ts`, ebenso in `test/shells/harness.ts`; nachgemacht in `FakeSystem` über die vorhandenen Angaben `directories` und `files` (`<Ordner>\.git`).
  - **Projektordner:** `projectFolder(tab, ctx)` in `src/main/workspace/projectFolder.ts`, rein. `ProjectTab` (`startCwd`, `lastCwd`, `claude.cwd`; ein `PersistedTab` passt), `ProjectContext` (`homeDir`, `tasksFolder`, `hasDotGit`), Ergebnis der Ordner ohne abschliessenden Trenner oder `null` für „Allgemein“. Dazu `isDriveRoot`.
  - **Listen-Zuordnung** (`taskLists.ts`): `ListTarget` mit `{ kind: 'project'; folder }`; neu `findListByFolder`, `similarListName`, `similarLists`, `listNameDistance`.
  - **Werkzeuge** (`taskTools.ts`): `ToolContext.project` (Projektordner oder `null`); `neueListe` in `aufgabe_erfassen` und `aufgabe_aendern`.
  - **Workspace-Kern:** `tasksFolder` ist jetzt ein Feld; `taskProject(tabId)` ruft `projectFolder` mit dem Tab aus `X-THub-Tab` und gibt das Ergebnis als `project` an `callTaskTool`.
- **Für Ticket 44 (Aufgaben-Tab):** Die Ausnahme gehört in `projectFolder` direkt nach `if (!tab) return null;`, etwa `if (tab.special === 'tasks') return null;`, dazu `special` in `ProjectTab`. Der Test passt zu `test/workspace/taskProjectLists.test.ts` („Projekt-Listen (Ticket 43): Aufgaben ohne genannte Liste“).
- **Für Ticket 46:** Eine gelöschte Projekt-Liste entsteht beim nächsten Erfassen neu, weil `resolveList` dann keine Liste mit dem Ordner findet; ebenso „Allgemein“.
- **Tests:** `test/workspace/taskListRules.test.ts` (59, rein: Abstand, ähnliche Namen, Anfang, Pfadvergleich, Laufwerkswurzel, Projektordner mit nachgemachtem `hasDotGit`, Ende der Suche am Benutzerordner), `test/workspace/taskProjectLists.test.ts` (36, Workspace-Kern mit der echten lokalen Schnittstelle: alle Fälle der Akzeptanzkriterien, Nummer bei doppeltem Namen, „Allgemein (THub)“, Anleitung und Schema). `npm test`: 1568 Tests. `npm run test:shells`: 500 bestanden, 19 übersprungen. In zwei früheren Läufen scheiterten bei Last je ein bis zwei Fälle mit dem Starter (jedes Mal andere: „Gleichheit der Argumente“, „Fortsetzen“ im Startbefehl), weil der Starter `/claude/launch` nicht innert 1 s erreichte und `claude` unverändert startete; wiederholt waren sie grün. Der Starter und `/claude/launch` sind unverändert.
- **Echtes Claude Code 2.1.333** in der Test-App nach dem Aufbau „Echtes Claude mit Verbindung zur API“ (Testmodus, eigener Datenordner mit `cmd` als Standard-Shell, Startskript im cmd-Tab, Starter, `--model haiku`, Konfiguration des Nutzers, CDP nur auf der eigenen Seite, harte Zeitgrenze, danach nur der eigene Prozessbaum), 3 Prompts. Arbeitsordner war der Unterordner `src` eines frisch angelegten Git-Repositorys `kundenportal` im Temp-Ordner; `aufgaben.json` enthielt vorab die freie Liste „Admin“.
  - Vertrauensdialog nur für diesen Ordner bestätigt (in dieser Version ist „No, exit“ vorausgewählt; ein Enter allein lehnt ab).
  - „Bis Freitag muss ich noch den Installer testen“ → Aufgabe in der neuen Liste „kundenportal“ mit dem Ordner des Repositorys (nicht `src`), Frist 2026-12-04. Claude: „Ich habe die Aufgabe in THub erfasst: „Installer testen“, Liste kundenportal (neu), Frist Fr 04.12.2026, ohne Termin.“
  - „Für Admn: Zertifikat erneuern bis Ende Monat“ → das Werkzeug lehnte ab („Called thub · 1 failed“), es entstand nichts. Claude fragte: „Meinst du die bestehende Liste „Admin“ oder soll „Admn“ eine neue Liste werden? Ich habe die Aufgabe „Zertifikat erneuern“ (Frist Do 31.12.2026) noch nicht gespeichert.“
  - „Nein, ich will wirklich eine neue Liste Admn.“ → neue Liste „Admn“ mit der Aufgabe, Frist 2026-12-31. Beendet mit `/exit`; der Tab war danach wieder ein normales Terminal.
- **Grenzen:** Massgebend ist der Ordner, in dem die Claude-Session begann; ein Ordnerwechsel innerhalb von Claude ändert das Projekt nicht. Die Suche nach `.git` fragt bei jedem Werkzeug-Aufruf je Ebene einmal das Dateisystem, höchstens bis zum Benutzerordner bzw. zur Laufwerkswurzel. Ob der Vorrang der Projekt-Liste bei „Was steht an?“ im Alltag passt, zeigt die Abnahme von Hand (mit echtem Claude nicht geprüft, weil die drei Prompts für Erfassen und Rückfrage gebraucht wurden).
