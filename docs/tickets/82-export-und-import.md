# 82 – Export und Import von Einstellungen, Tabs und Aufgaben

Status: `erledigt` (2026-12-17, Abnahme von Hand siehe `docs/abnahme.md`) · Typ: AFK
Blockiert durch: –
Herkunft: Wunsch des Nutzers vom 2026-12-16, Anlass ein neuer Rechner. Der Nutzer will alle selbst gemachten Einstellungen und Konfigurationen exportieren und wieder importieren können. Umfang und Art des Imports hat er gleich entschieden (siehe „Entscheidung“).
Spezifikation: [termhub-v2.md](../specs/termhub-v2.md), „Gespeicherter Zustand (Schema Version 2)“, „Einstellungen und Aussehen“; [aufgaben.md](../specs/aufgaben.md) für die Aufgaben

## Ziel

Du exportierst in den Einstellungen deinen Stand von THub in eine Datei und importierst ihn auf einem anderen Rechner oder später wieder. Danach sind dort deine Einstellungen, Tabs und Gruppen und Aufgaben wie vorher, ohne Ordner von Hand zu kopieren.

## Heute

- Alles liegt im Datenordner `%APPDATA%\THub`:
  - `state.json`: Tabs, Gruppen, Reihenfolge, Projektfarben, Einstellungen, zuletzt benutzte Ordner, Konten und Regeln;
  - `history\`: Verlauf je Tab;
  - `aufgaben.json`, dazu der Ordner `aufgaben\`;
  - `claude-konten\`;
  - `fernsteuerung.json`;
  - `Local Storage\`: die Seitenleiste.
- Wer umzieht, kopiert den Ordner von Hand. Die Fernsteuerung kommt dabei nicht mit, weil ihre Schlüssel an die Windows-Anmeldung gebunden sind.
- Laden und Prüfen des Zustands: `src/main/store.ts`, `src/main/workspace/schema.ts` (`normalize…`), `src/main/taskStore.ts`. Einen Datei-Dialog gibt es bisher nur für Ordner (`main.ts`, im Testmodus `THUB_TEST_PICK_DIR`).

## Entscheidung

Vom Nutzer am 2026-12-16 entschieden:

- **Umfang des Exports:** Einstellungen, Tabs und Gruppen sowie Aufgaben.
- **Import ersetzt:** Die gewählten Bereiche werden durch den Export ersetzt. Vorher legt THub automatisch eine Sicherung des bisherigen Stands an, danach startet THub neu.

Beim Erfassen dazu festgelegt (so umsetzen; eine Abweichung in den Hinweisen aus der Umsetzung begründen):

- **Bereiche:**
  - **Einstellungen**: alles aus `Settings`, also Standardordner, Standard-Shell, Design, Tabs oben oder links, Schriftgrösse, Hinweise, offene Punkte, Wachhalten, Aufgaben-Einstellungen, „Mit Windows starten“. Dazu der Zustand der Seitenleiste aus `localStorage` (`thub.sidebar`: Breite, Symbolbreite, zugeklappte Gruppen) und die zuletzt benutzten Ordner.
  - **Tabs und Gruppen**:
    - je Tab Name, Ordner, Shell, Startbefehl;
    - Gruppen mit Namen, Reihenfolge und zugeklappt oder nicht;
    - der angezeigte Tab;
    - die Projektfarben;
    - die Claude-Zuordnung (Session), damit sich eine Claude-Session fortsetzen lässt, wenn ihre Daten auf dem Rechner sind.

    Der Terminal-Inhalt (Verlauf) gehört nicht dazu.
  - **Aufgaben**: alle Listen und Aufgaben mit Terminen, Fristen und Erledigtem, wie in `aufgaben.json`.
- **Nie im Export:** Anmeldungen von Claude, die Konten selbst (Namen, Regeln, ihre Ordner), Gespräche von Claude, der Verlauf der Tabs, alles zur Fernsteuerung (Vermittler, Kopplungen, Schlüssel). Der Export enthält keine Geheimnisse.
- **Tabs mit einem Konto**, das es auf dem Rechner nicht gibt, laufen nach den heutigen Regeln (Standard-Konto bzw. Regeln nach Ordner), wie nach dem Löschen eines Kontos.
- **Datei:**
  - eine JSON-Datei, vorgeschlagen als `THub-Export-<JJJJ-MM-TT>.json`, mit Kennung des Formats, Formatversion, Version von THub, Zeitpunkt und den drei Bereichen;
  - lesbar und mit eigener Formatversion, damit eine spätere THub ältere Exporte lesen kann.
  - Eine ältere THub lehnt einen Export mit neuerer Formatversion mit einer klaren Meldung ab, statt halb zu importieren.
- **Export:**
  - In den Einstellungen im Bereich „Allgemein“ unter „Daten“ ein Knopf „Exportieren …“; ebenso ein Eintrag in der Befehlspalette.
  - Er öffnet den Speichern-Dialog von Windows (Explorer), in dem du Ordner und Dateinamen wählst (Wunsch des Nutzers vom 2026-12-17):
    - vorgeschlagen `THub-Export-<JJJJ-MM-TT>.json` im Ordner des letzten Exports bzw. Imports, beim ersten Mal in „Dokumente“;
    - Filter „THub-Export (*.json)“; ein Name ohne Endung bekommt `.json`;
    - eine bestehende Datei ersetzt THub erst nach der Rückfrage von Windows;
    - „Abbrechen“ schreibt nichts.
  - Die Datei enthält immer alle drei Bereiche.
  - Danach eine Kurzmeldung mit dem Pfad.
- **Import:**
  - „Importieren …“ daneben, ebenso in der Befehlspalette. Es öffnet den Öffnen-Dialog von Windows (Explorer), in dem du die `.json`-Datei auf dem Rechner suchst und auswählst (Wunsch des Nutzers vom 2026-12-17):
    - im Ordner des letzten Exports bzw. Imports, sonst in „Dokumente“;
    - Filter „THub-Export (*.json)“, umschaltbar auf „Alle Dateien“;
    - eine Datei;
    - „Abbrechen“ ändert nichts.
  - THub prüft die Datei ganz, bevor es etwas ändert, mit denselben Regeln wie beim Laden des Zustands und der Aufgaben. Ist sie unlesbar oder unbekannt, kommt eine Meldung, und nichts ändert sich.
  - Dann eine Rückfrage:
    - welche der enthaltenen Bereiche übernommen werden (Häkchen, alle an);
    - von wann der Export stammt und aus welcher Version;
    - der Hinweis, dass die gewählten Bereiche ersetzt werden und THub danach neu startet (laufende Terminals enden, Claude-Sessions werden wie bei jedem Neustart fortgesetzt).
  - **Sicherung vorher:** Bevor THub ersetzt, schreibt es den bisherigen Stand aller drei Bereiche als Export nach `%APPDATA%\THub\sicherungen\vor-import-<Zeit>.json`. Diese Datei lässt sich wie jeder Export wieder importieren. Die Meldung nach dem Neustart nennt den Pfad.
  - Danach startet THub neu und zeigt den importierten Stand.
- **Ordner, die es nicht gibt:** Tabs aus dem Export behalten ihren Ordner. Gibt es ihn auf dem Rechner nicht, verhält sich der Tab so wie heute bei einem fehlenden Ordner nach einem Neustart.
- **Was nicht im Export ist, bleibt unberührt:** Konten, Fernsteuerung, Verlauf anderer Tabs. Beim Ersetzen der Tabs fällt der Verlauf der bisherigen Tabs weg; die Sicherung enthält ihn nicht (wie im Export).

## Was gebaut wird

1. **Kern (Main-Prozess):**
   - Export erzeugen und Import prüfen als reine, getestete Funktionen: Zustand und Aufgaben zur Datei und zurück, über die vorhandenen `normalize…`;
   - Sicherung schreiben, gewählte Bereiche ersetzen, Neustart;
   - Datei-Dialoge Speichern und Öffnen von Windows (`dialog.showSaveDialog` bzw. `dialog.showOpenDialog` am Fenster) mit Vorschlag, Filter und dem Ordner des letzten Exports bzw. Imports.
   - Im Testmodus geht kein Dialog auf: Die Wahl kommt aus `THUB_TEST_PICK_FILE`, sonst gilt sie als abgebrochen (wie `THUB_TEST_PICK_DIR`).
   - Der Neustart im Testmodus bleibt im Testmodus (verstecktes Fenster, derselbe `THUB_TEST_DATA_DIR`) oder wird dort nur in der Ausgabe gemeldet; nie ein sichtbares Fenster.
2. **Oberfläche:**
   - in „Allgemein“ der Abschnitt „Daten“ mit „Exportieren …“ und „Importieren …“;
   - die Rückfrage beim Import;
   - Kurzmeldungen;
   - Einträge in der Befehlspalette;
   - `thub.sidebar` beim Export mitgeben und beim Import setzen.
3. **Tests:**
   - Export und Import hin und zurück: gleicher Stand;
   - unbekannte und neuere Formatversion, kaputte Datei, fehlende Bereiche;
   - keine Geheimnisse im Export (kein Feld aus Konten-Anmeldung oder Fernsteuerung);
   - Sicherung vor dem Ersetzen;
   - Tabs mit unbekanntem Konto.
4. **Doku:**
   - Handbuch: ein Abschnitt „Export und Import“ und unter „Update und Deinstallation“ bzw. einem neuen „Umzug auf einen neuen Rechner“ der Weg mit Export und Import. Dazu, was nicht mitkommt: Konten und Anmeldung, Gespräche von Claude unter `.claude` bzw. `claude-konten`, Fernsteuerung, Verlauf, gleiche Pfade für Projekte.
   - `docs/entwicklung.md`, Spezifikation (User Story, Präzisierungen), Changelog unter „Unveröffentlicht“, `docs/abnahme.md`.

## Akzeptanzkriterien

- [x] „Exportieren …“ in „Allgemein“ und in der Befehlspalette öffnet den Speichern-Dialog mit Vorschlag und Filter `*.json`. Dort, wo du ihn hinlegst, schreibt es eine Datei mit Einstellungen, Tabs und Gruppen und Aufgaben; die Kurzmeldung nennt den Pfad. „Abbrechen“ schreibt nichts. (Im Testmodus über `THUB_TEST_PICK_FILE` geprüft; die Optionen des Dialogs im Test.)
- [x] Die Datei enthält keine Geheimnisse und nichts aus Konten, Fernsteuerung, Verlauf oder Gesprächen (Test und Blick in eine echte Exportdatei aus der Test-App).
- [x] „Importieren …“ öffnet den Öffnen-Dialog mit Filter `*.json`; „Abbrechen“ ändert nichts. Es prüft die gewählte Datei ganz. Ist sie kaputt, fremd oder neuer, kommt eine Meldung, und nichts ändert sich.
- [x] Die Rückfrage zeigt Zeitpunkt und Version des Exports und lässt die Bereiche wählen. „Abbrechen“ ändert nichts.
- [x] Vor dem Ersetzen liegt die Sicherung unter `sicherungen\vor-import-<Zeit>.json`, und sie lässt sich wieder importieren.
- [x] Nach dem Import und Neustart sind die gewählten Bereiche wie im Export, die übrigen unverändert.
  - Prüfung mit zwei Test-Apps: in der ersten einrichten und exportieren, in der zweiten mit eigenem Stand importieren, vergleichen.
  - Danach die Sicherung zurückimportieren: wieder der alte Stand der zweiten.
- [x] Tabs mit einem Konto, das es nicht gibt, und Tabs mit einem Ordner, den es nicht gibt, starten ohne Fehler wie heute in solchen Fällen.
- [x] Im Testmodus geht kein Dialog und kein sichtbares Fenster auf.
- [x] Typecheck, `npm test` und Build grün.
- [x] Handbuch, `docs/entwicklung.md`, Spezifikation, Changelog („Unveröffentlicht“) und `docs/abnahme.md` sind nachgeführt.

## Abnahme von Hand

- [ ] Beim Exportieren im Explorer einen Ordner und Namen wählen; die Datei liegt dort. Beim Importieren die Datei im Explorer suchen und auswählen. (T82)
- [ ] Auf dem alten Rechner exportieren, die Datei auf den neuen Rechner bringen, dort THub installieren und importieren: Einstellungen, Tabs mit Gruppen und Farben sowie Aufgaben sind da. (T82)
- [ ] Die Sicherung vom Import wieder importieren: Der Stand vor dem Import ist zurück. (T82)
- [ ] Die Exportdatei kurz ansehen: keine Anmeldung, keine Schlüssel, kein Terminal-Inhalt. (T82)

## Hinweise

- **Spielregeln** aus [`README.md`](README.md), besonders:
  - keine echten Maus- oder Tastatureingaben;
  - geerbte `THUB_*` entfernen;
  - Testmodus mit `THUB_TEST_HIDDEN=1` und eigenem `THUB_TEST_DATA_DIR`;
  - zufälliger hoher Debug-Port;
  - `--disable-features=CalculateNativeWinOcclusion`;
  - für Claude ein nachgemachtes `claude` vorne im PATH;
  - nie den echten Datenordner `%APPDATA%\THub` lesen oder schreiben, auch nicht zum Ausprobieren des Exports.
- **Review** nach der Umsetzung wie bei jedem AFK-Ticket (`/code-review`, Stufe high), mit Blick auf Geheimnisse in der Exportdatei und darauf, dass ein abgebrochener oder fehlgeschlagener Import nichts halb ändert.
- **Atomar ersetzen:** Zustand und Aufgaben wie heute atomar schreiben (`writeAtomically`). Schlägt etwas nach der Sicherung fehl, bleibt der alte Stand oder lässt sich aus der Sicherung holen; die Meldung sagt das.
- **„Mit Windows starten“** ändert im Testmodus nichts Echtes; im Testmodus schreibt der Port nur eine Zeile in die Ausgabe (Spielregeln der Aufgaben).

## Hinweise aus der Umsetzung

Umgesetzt ab Commit „Ticket 82: Umsetzung beginnt“ (`99053e3`), nach der Entscheidung oben.

- **Aufbau:** ohne Electron unter `src/main/transfer/`: `exportFile.ts` (Datei erzeugen, prüfen, Bereiche ersetzen; reine Funktionen über `readPersistedState` und `readTaskFile`), `transferDialogs.ts` (Angaben der beiden Dialoge, Ordner, Wahl im Testmodus), `transferFiles.ts` (Sicherung, vorbereitete Dateien, Ersetzen, Ergebnis für den Neustart), `dataTransfer.ts` (Ablauf mit Dialogen, Kern und Neustart als Ports). `main.ts` verdrahtet die echten Dialoge am Fenster, die vier IPC-Kanäle und den Neustart. Im Kern nur `Workspace.exportData()`, `transferDir()` und `setTransferDir()`, dazu `transferDir` im Zustand ohne neue Schema-Version.
- **Datei:** Was hineinkommt, ist Feld für Feld aufgezählt (Einstellungen ohne `claudeAccounts`, Tabs ohne `openPoints`, Claude-Zuordnung mit Session, Ordner, bestätigt, hatte Prompt und Konto-Kennung). So geht ein Feld, das der Zustand später bekommt, nie unbemerkt mit. Die Kennungen der Konten bleiben als Verweis darin (keine Namen), damit ein Tab auf einem Rechner mit demselben Konto weiterläuft.
- **Ersetzen erst nach dem Ende des Kerns:** Der Kern schreibt beim Beenden Zustand, Aufgaben und Verlauf. Deshalb bereitet das Bestätigen den neuen Stand nur als `state.json.import` und `aufgaben.json.import` vor. `main.ts` ruft `app.relaunch()` und beendet THub wie „THub schliessen“ (`onBeforeQuit`, ohne die Rückfrage der Freigabe). Nach `workspace.shutdown()` und dem Schliessen der lokalen Schnittstelle schreiben die Speicher nichts mehr (`close()`), dann ersetzt `commitImport` jede Datei per Umbenennen und löscht, wenn die Tabs ersetzt werden, `history\`. Scheitert das Ersetzen der Aufgaben, kommt der alte Zustand zurück; scheitert auch das, sagt die Meldung, dass die Sicherung hilft. Ein Absturz zwischen Vorbereiten und Ersetzen hinterlässt nur die vorbereiteten Dateien; der nächste Start löscht sie.
- **Die geprüfte Datei bleibt im Hauptprozess;** die Oberfläche bekommt eine Kennung und die Vorschau. Bestätigt wird genau das Geprüfte, und eine neue Wahl macht die alte Kennung ungültig. Grösser als 64 MiB liest THub eine gewählte Datei nicht.
- **Abweichungen vom Ticket, begründet:**
  - *Zugeklappte Gruppen* nennt das Ticket bei den Einstellungen (`thub.sidebar`) und bei den Tabs. Sie stehen bei den Tabs: Es sind Kennungen von Gruppen, die nur zu den Tabs derselben Datei passen. Breite und Symbolbreite gehören zu den Einstellungen. Die zugeklappten Gruppen anderer Rechner gehören zur Fernsteuerung und bleiben draussen; ein Import lässt sie stehen.
  - *Ansicht des Aufgaben-Tabs* (`tasksView`, mit seiner Claude-Session) gehört zu den Tabs, nicht zu den Aufgaben.
  - *Startbefehl:* Einen eigenen Startbefehl hat ein Tab nicht; was beim Start läuft, folgt aus der Claude-Zuordnung, die mitkommt.
  - *Zuletzt geschlossen* fällt mit den Tabs weg, samt Verlauf; die Liste passt nicht zu den neuen Tabs.
  - *Aufgaben-Ordner:* Der Aufgaben-Tab und die Liste „Allgemein“ (in der Datei `generalListId`) bekommen den Aufgaben-Ordner des Rechners. Er liegt im Datenordner unter dem Benutzerordner und heisst auf jedem Rechner anders; sonst entstünde „Allgemein“ beim nächsten Erfassen doppelt.
  - *Meldungen:* Eine kaputte, fremde oder neuere Datei und ein Fehler beim Export oder beim Vorbereiten des Imports zeigen einen Dialog mit „OK“ (der Nutzer sitzt gerade in den Einstellungen oder hat die Palette benutzt). Erfolg und das Ergebnis nach dem Neustart kommen als Kurzmeldung oben rechts. Sie steht 8 statt 5 Sekunden, weil sie einen Pfad nennt, und hält wie die übrigen unter der Maus an.
  - *Neustart im Testmodus:* echt, aber versteckt. Ein Versuch mit einer Electron-App ohne Fenster hat vorher gezeigt, dass `app.relaunch()` Umgebung und Argumente übernimmt und die neue App die Einzelinstanz-Sperre bekommt.
- **Tests:** 3838 vorher, 3891 nachher (+53) in vier neuen Dateien: `test/main/exportFile.test.ts` (19), `test/main/dataTransfer.test.ts` (19), `test/workspace/dataTransfer.test.ts` (4, zwei Rechner mit dem echten Kern und den echten Speichern), `test/renderer/dataTransfer.test.ts` (11); dazu eine Zeile in `settingsDialog.test.ts`.
- **Prüfung in Test-Apps über CDP** (Spielregeln aus `README.md`: `THUB_TEST_HIDDEN=1`, eigener `THUB_TEST_DATA_DIR` unter `C:\tmp`, Debug-Ports von Windows vergeben, `--disable-features=CalculateNativeWinOcclusion`, `Emulation.setFocusEmulationEnabled`, das nachgemachte `claude` vorne im PATH ohne den Ordner der echten `claude.exe`, Umgebung ohne `THUB_*`, `TERMHUB_*`, `CLAUDE*`, `ANTHROPIC*`), 37 von 37 Prüfungen:
  - **Erste App** mit Einstellungen (dunkel, Seitenleiste, Schrift 15, Hinweise aus, 07:30), vier cmd-Tabs mit einer Gruppe, einer Farbe von Hand und einem pausierten Claude-Tab mit gewähltem Konto, zwei Konten mit eigenen Namen und einer Regel, Aufgaben in zwei Listen, Seitenleiste 333 px mit zugeklappter Gruppe, Verlauf mit einem Merkwort im Terminal und dem Vermittler aus `npm run relay:dev` (miniflare auf `127.0.0.1`, `cf: false`; `fernsteuerung.json` entstand). Export über „Daten“: Kurzmeldung mit dem Pfad, Datei dort.
  - **Blick in die Exportdatei:** kein Name eines Kontos, keine Regel, keine Adresse und kein Schlüssel des Vermittlers, kein Merkwort aus dem Verlauf, keine offenen Punkte, kein Fenster, keine Limits, keine geschlossenen Tabs.
  - **Zweite App** mit eigenem Stand (hell, Tab-Leiste, eigene Konten, ein Tab, eine Aufgabe): ohne `THUB_TEST_PICK_FILE` Export und Import über die Palette und Import über „Daten“ abgebrochen (nichts geändert, keine Sicherung; die Angaben der Dialoge in der Ausgabe). Mit Wahl: kaputte, fremde und neuere Datei je mit Meldung und ohne Änderung; Rückfrage mit Zeitpunkt, Version und drei Häkchen, „Abbrechen“ ohne Änderung; dann bestätigt: Sicherung `vor-import-<Zeit>.json`, eigener Prozess beendet, die neue App versteckt (Fenster bei rund −21 800 px), Kurzmeldung mit der Sicherung. Danach Einstellungen, Tabs (Gruppe, Art, Pause, gewähltes Konto, Farbe), Gruppen, angezeigter Tab, Aufgaben und zuletzt benutzte Ordner wie in der ersten App, Konten der zweiten unverändert, Seitenleiste 333 px mit der zugeklappten Gruppe.
  - **Sicherung zurückimportiert:** wieder der alte Stand der zweiten App, Konten und Seitenleiste wie vorher, eine zweite Sicherung daneben. Am Ende keine eigenen Prozesse mehr (Apps, Vermittler, nachgemachtes `claude`).
  - **Bildschirmfotos** von „Daten“, Rückfrage und Meldung, hell und dunkel, und der Kurzmeldungen; sie liegen nicht im Repository.
- **Geprüft:** `npm run typecheck`, `npm test` (3891 Tests) und `npm run build` grün. Das Review (`/code-review`, Stufe high) folgt getrennt von dieser Umsetzung.
