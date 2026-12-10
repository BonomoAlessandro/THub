# 68 – Zwischenablage, Ordner und Links beim entfernten Rechner

Status: `erledigt` (2026-12-10) · Typ: AFK
Blockiert durch: 67
Herkunft: Spezifikation „Fernsteuerung zwischen Rechnern“ vom 2026-12-07.
Spezifikation: [fernsteuerung.md](../specs/fernsteuerung.md), User Stories 55 bis 58 und 66 bis 69; Abschnitte „Zwischenablage“, „Was der Gast bekommt und darf“ (Ordner vorschlagen), „Oberfläche“ (Neuer Tab in einem Ordner, Links)

## Ziel

Was an der Zwischenablage, am Ordner-Dialog und am Browser des falschen Rechners hängen bliebe, funktioniert beim Steuern wie lokal: mehrzeiligen Text in PowerShell einfügen, mit `/copy` aus Claude kopieren, einen neuen Tab in einem bestimmten Ordner öffnen und Links anklicken.

## Was gebaut wird

1. **Einfügen in PowerShell:** Wo THub `Ctrl+V` heute dem Programm überlässt (PowerShell und Windows PowerShell ohne Bracketed Paste), schickt der steuernde Gast den Text aus seiner Zwischenablage mit. Der Gastgeber legt ihn in seine Zwischenablage und schickt danach `^V` an die Shell. Überall sonst fügt der Gast selbst ein. Leerer oder nicht als Text vorhandener Inhalt bewirkt nichts. Text über 1 MB lehnt THub mit einem Hinweis ab.
2. **Klicks bei eingeschalteter Maus:** Schaltet ein Programm die Maus ein (Claude im Vollbild), gehören ihm lokal auch Rechtsklick und `Ctrl` + Klick; Claude fügt dann selbst aus der Zwischenablage ein und öffnet Links selbst. Bei einem entfernten Tab nimmt THub beide immer selbst und gibt sie nicht ans Programm:
   - Rechtsklick fügt den Text des Gasts ein (mit Bracketed Paste, wenn verlangt); hat THub etwas markiert, kopiert er wie lokal.
   - `Ctrl` + Linksklick auf einen Link öffnet ihn beim Gast (Punkt 6). Ohne Link bewirkt er nichts: Claude öffnet auch Links mit anderen Protokollen (etwa `file:`), die THub nicht erkennt, und täte es auf dem Gastgeber.
   - Alle anderen Klicks, Ziehen und das Mausrad gehen weiter ans Programm. Was Claude selbst markiert hat, kopiert `Ctrl+C`; es kommt über Punkt 4 zurück.
3. **Port Zwischenablage:** Text lesen und schreiben (heute direkt in `main.ts`) und, solange gewünscht, Änderungen melden. Er erkennt sie an der Änderungsnummer von Windows (`GetClipboardSequenceNumber` über koffi), alle 300 ms, und liest den Inhalt nur nach einer Änderung.
   - Er meldet nichts, wenn der Inhalt als vertraulich markiert ist: Format `ExcludeClipboardContentFromMonitorProcessing` oder `Clipboard Viewer Ignore` vorhanden, oder `CanUploadToCloudClipboard` mit dem Wert 0.
   - Im Testmodus eine eigene Zwischenablage im Speicher, wie heute, mit denselben Meldungen und einstellbarer Markierung.
4. **Zurück zum Gast:** Solange ein Gast steuert und den Rechner im Vordergrund zeigt, schickt der Gastgeber ihm jeden neuen Text (höchstens 1 MB). Der Gast legt ihn in seine Zwischenablage. Nie übertragen werden der Inhalt von vorher und was THub selbst dort abgelegt hat. Nimmt der Gast den Rechner aus dem Vordergrund oder verliert er die Steuerung, hört das Beobachten sofort auf.
5. **Ordner eingeben:** Beim entfernten Rechner öffnen „Ordner wählen …“ im Menü neben dem `+` und der Eintrag der Palette statt des Windows-Dialogs ein Feld „Ordner auf Zuhause“, vorbelegt mit dem Ordner des aktiven Tabs.
   - Beim Tippen fragt der Gast, entprellt, nach passenden Unterordnern. Der Gastgeber liefert höchstens 50 Namen, ohne Unterschied von Gross- und Kleinschreibung, innert einer Zeitgrenze von 2 Sekunden (ein langsames Netzlaufwerk darf nichts blockieren). `%VARIABLE%` und `~` löst er nicht auf.
   - Pfeiltasten und `Tab` übernehmen einen Vorschlag, Enter öffnet den Tab, Escape bricht ab. Gibt es den Ordner nicht, steht es unter dem Feld.
6. **Links:** `http` und `https` öffnen im Browser des Gasts. Zeigt die Adresse auf den Rechner selbst (`localhost` und Namen darunter, `127.0.0.0/8`, `0.0.0.0`, `[::1]`), erscheint bei einem entfernten Tab stattdessen: „Diese Seite läuft auf Zuhause und ist von hier aus nicht erreichbar.“ mit „Adresse kopieren“. Beim eigenen Rechner ändert sich nichts.
7. **Doku:** `docs/entwicklung.md` (Port Zwischenablage, Testmodus).

## Akzeptanzkriterien

- [x] Tests mit zwei Rechnern:
  - Einfügen mit Bracketed Paste (Claude, Git Bash), in cmd und in PowerShell; mehrzeiliger Text in PowerShell kommt als ein `^V` an und liegt vorher in der Zwischenablage des Gastgebers;
  - Einfügen per Tastatur und per Rechtsklick;
  - mit eingeschalteter Maus (`?1003h ?1006h`): Rechtsklick mit und ohne Markierung von THub, `Ctrl` + Klick auf einen Link im Klartext, auf einen OSC-8-Link, auf einen mit `file:` und daneben, nie ans Programm; andere Klicks erreichen es;
  - neuer Text beim Gastgeber kommt beim steuernden Gast im Vordergrund an; nicht beim zuschauenden, nicht im Hintergrund, nicht nach dem Verlust der Steuerung;
  - Inhalt von vor dem Steuern und eben Eingefügtes kommen nie zurück; markierter und zu grosser Inhalt ebenso;
  - zwei schnelle Änderungen: Der letzte Text gilt.
- [x] Tests des Ports mit nachgemachtem Windows: Änderungsnummer, jede Markierung, Lesen nur nach einer Änderung, kein Abfragen ohne Beobachter. Nie die echte Zwischenablage.
- [x] Ordner: Vorschläge mit Unterordner, Laufwerk, UNC-Pfad, ohne Treffer, mehr als 50, Zeitgrenze; ungültiger Pfad; nur Ordner, nie Dateien; ohne Steuerung liefert der Gastgeber keine Vorschläge.
- [x] Reine Tests: Erkennen von Adressen auf den eigenen Rechner (auch `LOCALHOST`, `app.localhost`, `127.1.2.3`, `[::1]:3000`; nicht `localhost.example.com` und `128.0.0.1`), Feld mit Tasten und Vorschlägen als Markup.
- [x] Zwei Test-Apps über CDP: Text in cmd und im nachgemachten Claude einfügen, Text beim Gastgeber ablegen und beim Gast ankommen sehen, Tab in einem eingegebenen Ordner, Klick auf `http://localhost:3000`.
- [x] Beim eigenen Rechner sind Einfügen, Kopieren, Ordner-Dialog und Links unverändert. Die bisherigen Tests laufen weiter.
- [x] Typecheck, `npm test` und der Build sind grün.

## Abnahme von Hand

In Ticket 72: mehrzeiliger Text in einer echten PowerShell, `/copy` in Claude, ein Passwort aus dem Passwortmanager (kommt nicht an).

## Hinweise

- **Ausserhalb dieses Tickets:** Bilder und Dateien, `localhost`-Seiten durchleiten.
- Beim Einfügen ersetzt THub, was zuhause zuletzt kopiert war. Das ist entschieden; nicht wiederherstellen, weil PowerShell die Zwischenablage erst nach dem `^V` liest und niemand weiss, wann sie fertig ist.
- **Nie die echte Zwischenablage des Nutzers** lesen oder schreiben, auch nicht in einem Test des Ports.
- Fundstellen: `src/renderer/terminal/clipboardKeys.ts`, `mouse.ts` (`pasteClipboard`, `rightClick`, `rightClickAction`, `clickBelongsToProgram`, `linkToOpen`); Verhalten von Claude bei Klicks in `termhub-v2.md`, Präzisierungen zu Ticket 25; Zwischenablage und Testmodus in `registerIpc` (`src/main/main.ts`); koffi spät geladen: `src/main/keepAwake.ts`; `src/main/openLink.ts`, `src/shared/links.ts`; `src/renderer/tabs/newTabMenu.tsx`, `src/renderer/commands.ts`; Ordner: `src/main/system.ts`, `src/main/workspace/folders.ts`.

## Hinweise aus der Umsetzung

- **Aufbau** (Einzelheiten in `docs/entwicklung.md`, „Fernsteuerung“ → Port Zwischenablage und „Zwischenablage, Ordner und Links“, „Renderer“ → „Zwischenablage, Links und Ordner beim entfernten Tab“, „Testmodus“):
  - Hauptprozess: `src/main/clipboard.ts` (Port Zwischenablage: `WatchedClipboard` über Text von Electron und Windows über koffi, `MemoryClipboard` für Testmodus und Tests, `createClipboard`, `loadClipboardWindows`), `src/main/remote/folderSuggestions.ts` (`FolderSuggester`, Port `FolderFs`, `nodeFolderFs`); in `hostSide.ts` die Nachrichten `paste` und `folders` und das Beobachten für den steuernden Gast im Vordergrund, in `guestSide.ts` `pasteViaClipboard`, `folders` und `clipboard`; `remoteSides.ts` nimmt beide Ports (`RemoteSidePorts`), `main.ts` verdrahtet sie und benutzt den Port auch für `clipboard:read` und `clipboard:write`.
  - Gemeinsam: `src/shared/folderInput.ts` (Pfad teilen, Ordner für den Tab, Grenzen), in `src/shared/remoteInput.ts` `MAX_CLIPBOARD_BYTES` und `clipboardFits`, in `src/shared/links.ts` `isLocalAddress`; Kanäle `computer:paste` und `computer:folders`, `Computer.pasteViaClipboard` und `suggestFolders`.
  - Oberfläche: `remote/remoteMouse.ts` (Klicks, `Ctrl+V`, Links als reine Regeln), `remote/remoteFolder.ts` (Feld als reine Regeln, Öffnen aus Menü und Palette), `remote/FolderField.tsx`, dazu `RemoteTerminal.tsx` (Links, Maus, Einfügen), `RemoteArea.tsx` (Shell des Tabs, `HostLinkNotice`), `App.tsx` (Feld), `commands.ts`, `newTabMenu.tsx`, `paletteEntries.ts`, `styles/remoteTabs.css`.
- **Entscheidungen, die das Ticket offenliess:**
  - **1 MB** gilt für den Weg über die Zwischenablage (Einfügen in PowerShell und zurück zum Gast), als JSON gezählt wie die Teile einer Eingabe: Gewöhnlicher Text zählt wie in UTF-8, ein Steuerzeichen bis sechs Bytes, so passt jede Nachricht in ein Paket. Das Einfügen als Eingabe behält die Grenze aus Ticket 67 (16 Mi Zeichen); beide sagen „Der Text ist zu gross …“.
  - **Rechtsklick** fügt wie lokal immer als Eingabe ein, auch in PowerShell; nur `Ctrl+V` geht dort über die Zwischenablage des Gastgebers.
  - **Electron 45** liest und schreibt die Zwischenablage asynchron. Die Gastgeber-Seite schickt `^V` deshalb erst, wenn der Text dort liegt, und hält weitere Eingaben desselben Gasts bis dahin an; endet die Sitzung dazwischen, verfällt alles.
  - **Was THub selbst ablegt**, erkennt der Port an der Änderungsnummer nach dem Schreiben und, bis etwas anderes kommt, am Text (falls ein Verlauf der Zwischenablage ihn noch einmal ablegt). Das gilt für jedes Schreiben über den Port, auch „Pfad kopieren“ und Kopieren am Gastgeber selbst.
  - **`CanUploadToCloudClipboard`** liest der Port mit `OpenClipboard`, `GetClipboardData` und `GlobalLock`; hält ein anderes Programm die Zwischenablage, versucht er es 300 ms später. Den Text liest er mit Electron und prüft danach die Änderungsnummer: Kam inzwischen Neues, gilt das beim nächsten Mal.
  - **Text zurück zum Gast:** Die Gastgeber-Seite folgt der Meldung `window` des Gasts (aus Ticket 67) und dem Ereignis `control`; die Gast-Seite prüft zusätzlich selbst, dass sie steuert und den Gastgeber im Vordergrund zeigt.
  - **Ordner:** Ohne Steuerung antwortet der Gastgeber sofort ohne Vorschläge (`exists: null`) und fragt das Dateisystem nicht. Nach der Zeitgrenze ist offen, ob es den Ordner gibt (`exists: null`); Enter öffnet dann trotzdem (der Kern fällt wie beim Start auf den Standardordner zurück). Höchstens eine Suche zur Zeit, damit ein hängendes Netzlaufwerk nicht alle Threads von Node belegt. `C:` gilt als `C:\`, Geräte (`\\?\`) nicht. Das Feld ist mit dem Ordner des aktiven Tabs und `\` vorbelegt, damit gleich seine Unterordner kommen; bis zur nächsten Antwort bleiben die noch passenden Vorschläge stehen. Ein relativer Pfad, `~` und `%VARIABLE%` ergeben die Meldung „gilt nur ein ganzer Pfad“.
  - **Hinweis zu `localhost`:** über dem Terminal mit der Adresse, „Adresse kopieren“ und „Schliessen“. Erkannt werden auch `[::]` und `127.0.0.0/8` in IPv6.
  - **Beim Zuschauen** nimmt THub Rechtsklick und `Ctrl` + Klick ebenfalls selbst (das Ticket sagt „immer“): Rechtsklick kopiert eine Markierung oder lässt den Balken aufleuchten, ein Link öffnet im eigenen Browser.
- **Abweichungen:**
  - **Bestehende Tests:** Geändert ist nur die Zeile in `test/remote/guestCommands.test.ts`, die `GUEST_MESSAGES` mit der Aufzählung vergleicht; sie ist dafür da, bei neuen Nachrichten zu scheitern, bis jemand entscheidet. Erweitert sind die Gerüste (`scene` dort mit Ports, `TestMachine` mit `clipboardMemory`, `clipboard`, `folderTree` und `shells`). Die Tests aus Ticket 65 und 67, dass ein entfernter Rechner kein „Ordner wählen …“ hat, laufen unverändert: Der Eintrag erscheint nur bei einem Rechner, der Ordner vorschlagen kann (`suggestFolders`), und ihre nachgemachten Rechner können es nicht.
  - **Die echten Aufrufe in user32** prüft ein Test nur beim Binden über koffi, ohne einen aufzurufen: Auch die Änderungsnummer gehört zur echten Zwischenablage des Nutzers.
- **Tests:** neu `test/main/clipboard.test.ts` (12), `test/remote/folderSuggestions.test.ts` (10), `test/remote/clipboard.test.ts` (8, zwei und drei Rechner), `test/renderer/remoteClipboard.test.ts` (12), in `test/remote/guestCommands.test.ts` 4 weitere. `npm test`: 141 Dateien, 3320 Tests (vorher 137 und 3274); Typecheck, `npm run test:relay` (38) und `npm run build` grün.
- **`npm run test:shells`** (der Weg des Einfügens in die Shell ist neu: `^V` über die Zwischenablage, Eingaben, die dahinter warten): 596 Tests, 577 gut, 19 übersprungen, keiner gescheitert (unter Last neben den Test-Apps rund 450 s). Die bekannt wackeligen Fälle nach `Ctrl+C` liefen diesmal durch.
- **Zwei Test-Apps über CDP gegen `relay:dev`** (`THUB_TEST_HIDDEN=1`, eigene Datenordner im Temp-Ordner mit `defaultShellId: "cmd"` und `defaultCwd: "C:\\"`, Debug-Ports von Windows vergeben, `--disable-features=CalculateNativeWinOcclusion`, das nachgemachte `claude` vorne im PATH, der Ordner des echten heraus; gekoppelt über die Kanäle; Zuhause mit `THUB_TEST_CLIPBOARD`), 31 Prüfungen, alle gut:
  - `Ctrl+Shift+R` beim Notebook übernimmt. In cmd fügen `Ctrl+V` und Rechtsklick des Notebooks ein; der Text steht in der Shell von Zuhause. Über `window.thub.pasteToComputer` in einen cmd-Tab: Der Text liegt danach in der Zwischenablage von Zuhause, `^V` steht in der Shell, und der Text kommt nicht zum Notebook zurück. Eine echte PowerShell ist nach den Spielregeln nicht geprüft (Abnahme von Hand).
  - Ein Node-Skript wie Claude im Vollbild (Vollbild-Puffer, `?1000h ?1002h ?1003h ?1006h`, Bracketed Paste) in einem cmd-Tab von Zuhause schreibt jede Eingabe in eine Datei: `Ctrl+V` beim Notebook kommt genau einmal als `\u001b[200~Zeile eins\rZeile zwei\u001b[201~` an, ein Rechtsklick ebenso, ohne Mausmeldung der rechten Taste. `Ctrl` + Klick auf `http://localhost:3000/` zeigt beim Notebook „Diese Seite läuft auf Zuhause und ist von hier aus nicht erreichbar.“, „Adresse kopieren“ legt sie in seine Zwischenablage; auf den OSC-8-Link steht „Testmodus: Der Browser würde https://example.com/thub-doku öffnen.“ in der Ausgabe des Notebooks, nie bei Zuhause; auf den `file:`-Link und daneben geschieht nichts. Keiner dieser Klicks kommt als Mausmeldung an; ein gewöhnlicher Linksklick schon (`\u001b[<0;…M` und `m`).
  - Eine neue Datei `THUB_TEST_CLIPBOARD` bei Zuhause („Testmodus: Ein anderes Programm legt 28 Zeichen in die Zwischenablage.“) steht kurz danach in der Zwischenablage des Notebooks; markiert (`CanUploadToCloudClipboard` 0) nicht. Zeigt das Notebook den eigenen Rechner, kommt nichts an, und zurück bei Zuhause auch nicht, was dazwischen kam; was danach kommt, schon.
  - Beim eigenen Rechner des Notebooks wie bisher: `Ctrl+V` in cmd, `Ctrl` + Klick auf `http://localhost:3000/` öffnet (Testmodus-Zeile) ohne Hinweis, „Ordner wählen …“ öffnet den Ordner-Dialog des Testmodus.
  - „Ordner wählen …“ beim entfernten Rechner: „Ordner auf Zuhause“ mit `C:\`; `C:\gibtsnicht-thub68` ergibt „Diesen Ordner gibt es auf Zuhause nicht.“, Enter öffnet nichts; `C:\win` schlägt „Windows“ vor, `Tab` ergibt `C:\Windows\`, `sys` „System, System32, SystemApps, SystemResources, SystemTemp, SysWOW64“, Pfeil nach unten bis System32 und Enter öffnet bei Zuhause einen Tab in `C:\Windows\System32`. Keine Fehler in den Ausgaben.
  - Bildschirmfotos (Hinweis über dem Vollbildprogramm, Feld mit Vorschlägen) zeigen keine Pfade mit Benutzernamen, sind aber nicht eingecheckt.

### Nacharbeit nach dem Review (2026-12-10)

Das Review (`/code-review`, Stufe high) fand neun Befunde; alle sind berechtigt und eingearbeitet. Die neuen Tests scheitern mit dem Stand davor (geprüft für die Befunde 4, 5, 6 und 8; bei 7 bliebe die Frage an ein anderes Laufwerk hängen).

1. **Zweimal Enter im Feld „Ordner auf …“** öffnete zwei Tabs, Escape während der Frage, ob es den Ordner gibt, trotzdem einen. Jetzt öffnet `FolderOpening` (`remote/remoteFolder.ts`) genau einen; solange die Frage läuft, zählen weitere Versuche nicht, und nach dem Schliessen öffnet eine späte Antwort nichts mehr. Test in `test/renderer/remoteClipboard.test.ts`.
2. **Wurzel einer Freigabe ohne `\` am Ende** (`\\Server\Freigabe`) gilt jetzt als Ordner, in `folderQuery` und `folderOfInput`. Tests in `test/remote/folderSuggestions.test.ts`.
3. **Steuerung verloren bei offenem Feld:** `App.tsx` vergisst das Feld, sobald dieser Rechner nicht mehr steuert; beim Übernehmen kommt es nicht von selbst wieder. Ohne Test (braucht ein Fenster).
4. **Zwei eigene Schreibvorgänge kurz nacheinander:** Der Port schreibt jetzt nacheinander, und jeder gilt an seiner Änderungsnummer als eigen. Test in `test/main/clipboard.test.ts`.
5. **Derselbe Text nach einer fremden Änderung:** Das Erkennen am Text endet mit jeder fremden Änderung, auch vertraulichem, leerem oder nicht als Text vorhandenem Inhalt; nur dieselbe Ablage gleich danach gilt noch als eigen. Test in `test/main/clipboard.test.ts`.
6. **Befehle überholten `^V`:** Während einer Einfügung über die Zwischenablage warten jetzt auch die Befehle desselben Gasts zu Tabs (`cmd` ausser der Grösse der eigenen Ansicht) in `record.held`. Test in `test/remote/guestCommands.test.ts`.
7. **Hängende Suche hielt alle Vorschläge auf:** Gesucht wird je Laufwerk bzw. Server nacheinander. Hat eine Suche ihre Zeitgrenze überschritten und läuft noch, bekommen weitere Fragen dorthin sofort keine Vorschläge, bis sie endet; andere Laufwerke und Server gehen weiter. Test in `test/remote/folderSuggestions.test.ts` (auch, dass es danach wieder geht).
8. **Neuer Beobachter während einer Abfrage:** Jeder Beobachter merkt sich die Änderungsnummer bei seinem Beginn und bekommt nie, was er vorfand. Test in `test/main/clipboard.test.ts`.
9. **Hinweis zu `localhost` blieb stehen:** `RemoteArea` nimmt ihn bei einem anderen Tab und beim Unterbruch weg. Ohne Test (braucht ein Fenster).

Danach grün: Typecheck, `npm test` (141 Dateien, 3325 Tests; im ganzen Lauf scheiterte einmal `mirrorPackage.test.ts` mit Zeitüberschreitung unter Last neben anderen Agenten, allein wiederholt grün), `npm run test:relay` (38) und `npm run build`. Die Shell-Tests und die Prüfung über CDP sind nicht neu gelaufen: Am Weg in die Shell ändert die Nacharbeit nur die Reihenfolge von Befehlen hinter `^V`.
