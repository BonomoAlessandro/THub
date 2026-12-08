# 68 – Zwischenablage, Ordner und Links beim entfernten Rechner

Status: `ready-for-agent` · Typ: AFK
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

- [ ] Tests mit zwei Rechnern:
  - Einfügen mit Bracketed Paste (Claude, Git Bash), in cmd und in PowerShell; mehrzeiliger Text in PowerShell kommt als ein `^V` an und liegt vorher in der Zwischenablage des Gastgebers;
  - Einfügen per Tastatur und per Rechtsklick;
  - mit eingeschalteter Maus (`?1003h ?1006h`): Rechtsklick mit und ohne Markierung von THub, `Ctrl` + Klick auf einen Link im Klartext, auf einen OSC-8-Link, auf einen mit `file:` und daneben, nie ans Programm; andere Klicks erreichen es;
  - neuer Text beim Gastgeber kommt beim steuernden Gast im Vordergrund an; nicht beim zuschauenden, nicht im Hintergrund, nicht nach dem Verlust der Steuerung;
  - Inhalt von vor dem Steuern und eben Eingefügtes kommen nie zurück; markierter und zu grosser Inhalt ebenso;
  - zwei schnelle Änderungen: Der letzte Text gilt.
- [ ] Tests des Ports mit nachgemachtem Windows: Änderungsnummer, jede Markierung, Lesen nur nach einer Änderung, kein Abfragen ohne Beobachter. Nie die echte Zwischenablage.
- [ ] Ordner: Vorschläge mit Unterordner, Laufwerk, UNC-Pfad, ohne Treffer, mehr als 50, Zeitgrenze; ungültiger Pfad; nur Ordner, nie Dateien; ohne Steuerung liefert der Gastgeber keine Vorschläge.
- [ ] Reine Tests: Erkennen von Adressen auf den eigenen Rechner (auch `LOCALHOST`, `app.localhost`, `127.1.2.3`, `[::1]:3000`; nicht `localhost.example.com` und `128.0.0.1`), Feld mit Tasten und Vorschlägen als Markup.
- [ ] Zwei Test-Apps über CDP: Text in cmd und im nachgemachten Claude einfügen, Text beim Gastgeber ablegen und beim Gast ankommen sehen, Tab in einem eingegebenen Ordner, Klick auf `http://localhost:3000`.
- [ ] Beim eigenen Rechner sind Einfügen, Kopieren, Ordner-Dialog und Links unverändert. Die bisherigen Tests laufen weiter.
- [ ] Typecheck, `npm test` und der Build sind grün.

## Abnahme von Hand

In Ticket 72: mehrzeiliger Text in einer echten PowerShell, `/copy` in Claude, ein Passwort aus dem Passwortmanager (kommt nicht an).

## Hinweise

- **Ausserhalb dieses Tickets:** Bilder und Dateien, `localhost`-Seiten durchleiten.
- Beim Einfügen ersetzt THub, was zuhause zuletzt kopiert war. Das ist entschieden; nicht wiederherstellen, weil PowerShell die Zwischenablage erst nach dem `^V` liest und niemand weiss, wann sie fertig ist.
- **Nie die echte Zwischenablage des Nutzers** lesen oder schreiben, auch nicht in einem Test des Ports.
- Fundstellen: `src/renderer/terminal/clipboardKeys.ts`, `mouse.ts` (`pasteClipboard`, `rightClick`, `rightClickAction`, `clickBelongsToProgram`, `linkToOpen`); Verhalten von Claude bei Klicks in `termhub-v2.md`, Präzisierungen zu Ticket 25; Zwischenablage und Testmodus in `registerIpc` (`src/main/main.ts`); koffi spät geladen: `src/main/keepAwake.ts`; `src/main/openLink.ts`, `src/shared/links.ts`; `src/renderer/tabs/newTabMenu.tsx`, `src/renderer/commands.ts`; Ordner: `src/main/system.ts`, `src/main/workspace/folders.ts`.
