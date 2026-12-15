# Befunde Ticket 59: gebremste Oberfläche und Kosten des Spiegels

Teil der Vorprüfung zu [Ticket 59](../../docs/tickets/59-vorpruefung-fernsteuerung.md), Fragen „Gebremste Oberfläche“ und „Kosten“. Gemessen am 2026-12-09.

## Versionen

| Was | Version |
|---|---|
| THub | 0.9.1, Zweig `fernsteuerung`, Commit `2156ceb`, gebaut mit `npm run build` |
| Electron | 45.4.1 (Chromium 156.0.8078.100, Node 24.22.3) |
| Node | 24.22.1 (V8 13.6) |
| xterm.js der Oberfläche | `@xterm/xterm` 6.0.0 |
| Spiegel | `@xterm/headless` 6.0.0, `@xterm/addon-serialize` 0.14.0 (aus `spikes/fernsteuerung/package.json`) |
| Rechner | Windows 11 Pro 10.0.26300, Intel i7-12800H (20 Threads), 64 GB |

Fehlende Pakete: keine. Installiert wurde nichts.

## Gebremste Oberfläche

### Aufbau

Skript [`kosten/oberflaeche.mjs`](kosten/oberflaeche.mjs), Auswertung [`kosten/auswertung.mjs`](kosten/auswertung.mjs). Drei Test-Apps aus `dist/` (`npm run build`), je mit `THUB_TEST_HIDDEN=1`, eigenem `THUB_TEST_DATA_DIR` im Temp-Ordner, einer `state.json` mit cmd als Standard-Shell und je einem zufälligen hohen Port für die Seite (`--remote-debugging-port`) und den Hauptprozess (`--inspect`). Geerbte `THUB_*`, `TERMHUB_*`, `CLAUDE*` und `ANTHROPIC*` sind entfernt. Jede App hat einen cmd-Tab.

- **V:** mit `--disable-features=CalculateNativeWinOcclusion`, die Seite ist also sichtbar (Fenster ausserhalb des Bildschirms, ohne Fokus). Nach der ersten Messung minimiert mit `ShowWindowAsync(hwnd, SW_SHOWMINNOACTIVE)` auf das eigene Fenster: Handle aus `getNativeWindowHandle()`, Besitzer vorher mit `GetWindowThreadProcessId` geprüft, das Vordergrundfenster blieb dasselbe. Am Ende mit `SW_SHOWNOACTIVATE` wiederhergestellt.
- **H:** ohne die Option, also verdeckt wie im Testmodus üblich.
- **S:** wie V, aber im Tab läuft dauernd Ausgabe (`for /L … do @(type strom.txt & ping -n 2 127.0.0.1 >nul)`, rund 20 KB farbiger Text pro Sekunde, etwa ein Claude, das ständig zeichnet); 30 s sichtbar, dann minimiert.
- **Mithörer im Hauptprozess** (über `--inspect`): Eine Hülle um `webContents.send` gibt alles unverändert weiter, zählt dabei die Ausgabe je Tab und merkt sich jede Anforderung `requestHistory` des Kerns mit Zeit. Ein zusätzlicher Empfänger an `ipcMain` nimmt jede Antwort `saveHistory`. Jede Antwort gehört zur ältesten offenen Anforderung desselben Tabs; die Oberfläche antwortet der Reihe nach, weil `serializeHistory` sich mit `write('', …)` hinter die bisherige Ausgabe stellt. Alle Zeiten mit `Date.now()` im Hauptprozess.
- **Auslösen:** Der Spike schickt `{ type: 'requestHistory', tabIds: [tab] }` über denselben Kanal wie der Kern; für die Oberfläche ist das dasselbe. So kommt die Anforderung genau im gewünschten Moment statt nur alle 30 s. Die regelmässigen Anforderungen des Kerns liefen trotzdem mit und sind mit ausgewertet.
- **Je Messpunkt drei Anforderungen:**
  - **ohne Rückstand:** `echo` im Tab, 3 s warten, anfordern;
  - **nach 64 KB** und **nach 1 MB:** `type <Datei mit farbigem Text „dicht“> & echo <Marke>`. Die Anforderung geht im Hauptprozess los, sobald die Marke ankommt, also direkt nach der letzten Ausgabe von `type`. (cmd setzt den Fenstertitel mit der Marke schon kurz vor der Ausgabe von `echo`; die Anforderung kam deshalb vor der Zeile mit der Marke, aber nach der ganzen Datei. Das Skript sucht die Marke inzwischen ohne OSC-Sequenzen.)
  - Höchste Wartezeit je Anforderung 2 bis 9 Minuten; eine offene Anforderung bleibt in der Warteschlange der Oberfläche und verzögert die nächsten.
- **Messpunkte:** V sichtbar, 1 und 10 Minuten nach dem Minimieren, wiederhergestellt; H gleich nach dem Start und zu denselben Zeiten wie V; S sichtbar, 1 und 10 Minuten minimiert, wiederhergestellt. Weil bei V die Messung nach 10 Minuten noch hinter dem Rückstand der 1-Minuten-Messung stand, gibt es einen zweiten Lauf (`--modus=sauber`) mit je einer eigenen App ohne Vorgeschichte: Z1 und Z10, beide gleich nach dem Start minimiert, ohne Ausgabe bis zur Messung nach 1 bzw. 10 Minuten, danach wiederhergestellt.
- **Abgelesen:** Prozessorzeit des Hauptthreads der Seite über CDP `Performance.getMetrics` (`TaskDuration` in Thread-Zeit); `document.visibilityState` über CDP und einen Mithörer an `visibilitychange`; `isMinimized()`, `isVisible()`, `getBackgroundThrottling()` im Hauptprozess.
- **Zusatz „Bremse lösen“** (`--modus=bremse`, eigene App): Ausgabe wie S, 90 s minimiert, dann eine Anforderung. Kommt nach 10 s keine Antwort, `webContents.setBackgroundThrottling(false)` wie beim Beenden in `handleWindowEnd`, nach der Antwort wieder `true`. Eine erste Fassung desselben Zusatzes ohne laufende Ausgabe (frisch gestartet, 60 s minimiert, dann 1 MB) ergab den Messpunkt „minimiert, ohne Vorgeschichte“.

### Sichtbarkeit

- **Minimiert ist die Seite `hidden`:** Gleich nach `SW_SHOWMINNOACTIVE` meldete `document.visibilityState` `hidden` (`visibilitychange` innert einer Sekunde), `isMinimized()` war `true`, `isVisible()` `false`, `getBackgroundThrottling()` `true`. Nach `SW_SHOWNOACTIVATE` wieder `visible`. Das Vordergrundfenster blieb beide Male dasselbe.
- **Testmodus ohne Option** (H): `hidden` vom Start bis zum Ende.
- **Mit `--disable-features=CalculateNativeWinOcclusion`:** `visible`, ohne Fokus, bis zum Minimieren.
- **`setBackgroundThrottling(false)` bei minimiertem Fenster:** Die Seite meldete sofort `visible`, obwohl das Fenster minimiert blieb; mit `true` wieder `hidden`. Die Spezifikation hat recht: Wer die Bremse dauerhaft löst, verfälscht die Sichtbarkeit.

### Wartezeit bis zur Antwort

Von der Anforderung `requestHistory` bis zur Antwort `saveHistory` im Hauptprozess. „1 MB“ und „64 KB“: Anforderung direkt nach der letzten Ausgabe von `type`.

| Zustand der Oberfläche | ohne Rückstand | nach 64 KB | nach 1 MB |
|---|---|---|---|
| sichtbar (V) | 5 ms | 142 ms | 137 ms |
| verdeckt wie im Testmodus, 0,5 min nach dem Start (H) | 23 ms | 25 s | keine Antwort in 31 min |
| verdeckt, 6 und 17 min (H) | keine Antwort in 31 min (Rückstand von oben) | dito | dito |
| minimiert 1 min, ohne Vorgeschichte, erster Versuch (B) | – | – | 113 ms |
| minimiert 1 min, ohne Vorgeschichte, zweiter Versuch (Z1) | 462 ms | 9,1 min, erst nach dem Wiederherstellen | – (stand hinter den 64 KB) |
| minimiert 10 min, ohne Vorgeschichte (Z10) | 14 ms | 38 ms | 130 ms |
| minimiert 1 min, nachdem die Seite 1 MB sichtbar verarbeitet und zweimal gesichert hatte (V) | 1,5 s | 8,8 s | 24,5 min, erst nach dem Wiederherstellen |
| minimiert 10 min (V, mit dem Rückstand von 1 min) | 16 min, erst nach dem Wiederherstellen | dito | dito |
| laufende Ausgabe rund 20 KB/s, minimiert 1 und 10 min (S) | 18 bzw. 9 min, erst nach dem Wiederherstellen | – | – |
| laufende Ausgabe, 90 s minimiert, dann `setBackgroundThrottling(false)` nach 10 s ohne Antwort | 10,6 s, also 0,54 s nach dem Lösen | – | – |
| wiederhergestellt (V) | 18 ms | 123 ms | 233 ms |

- **Wiederherstellen** arbeitet den Rückstand zügig ab: V beantwortete alle 54 offenen Anforderungen (rund 3 MB Rückstand) 1,1 s nach `SW_SHOWNOACTIVATE`, Z1 seine 11 offenen nach 0,3–0,6 s; S (rund 15 MB Ausgabe in den 19 Minuten minimiert) brauchte für die erste Anforderung danach 8,5 s, bei 8,1 s Prozessorzeit der Seite.
- **Die regelmässige Sicherung des Kerns** (alle 30 s) hing an derselben Warteschlange: Gleich nach dem Minimieren dauerte sie bei V 34 s (Anforderung 23 s nach dem Minimieren) und bei S 33 s (1 s danach). Danach sicherten V rund 25 Minuten und S 18 Minuten lang gar keinen Verlauf mehr, H ab der zweiten Minute bis zum Ende (31 Minuten) nicht.

### Was dahinter steckt

- **xterm.js schreibt über Zeitgeber:** Die Oberfläche verarbeitet Ausgabe in Scheiben zu 12 ms, jede Scheibe in einem `setTimeout`. `serializeHistory` wartet mit `write('', …)` auf alles vorher Angekommene, und das Serialisieren von bis zu 1000 Zeilen läuft selbst in so einer Scheibe.
- **Chromium bremst Zeitgeber verborgener Seiten, aber nicht vorhersagbar:** Zwei frisch gestartete, 1 Minute minimierte Apps verhielten sich verschieden: B verarbeitete 1 MB ungebremst (1,3 s Prozessorzeit, Antwort nach 113 ms), Z1 blieb an 64 KB 9 Minuten hängen. Z10, 10 Minuten minimiert ohne Ausgabe, antwortete ungebremst. War die Seite gebremst, bekam sie gemessen nur noch 0,1–0,3 % eines Kerns (V, H, Z1) bzw. rund 1,2 % mit laufender Ausgabe (S, Verlauf über 18 Minuten). Sichtbar verbrauchte dieselbe Seite für 1 MB 2,8 s (Parsen und Zeichnen). Nach welchen Regeln Chromium 156 genau bremst (Ausrichten der Zeitgeber, Budget an Rechenzeit, verschärftes Bremsen verketteter Zeitgeber), haben die Messungen nicht getrennt; für den Plan zählt nur, dass es keine verlässliche Obergrenze gibt.
- **Einmal im Rückstand, holt die Seite nicht mehr auf:** 20 KB/s brauchen mehr als das, was die gebremste Seite bekommt. Das Mass ist also nicht „Sekunden“, sondern „unbestimmt lange“: Die Wartezeit lässt sich weder vorhersagen noch begrenzen.

### Weitere Beobachtungen

- **Start im Testmodus:** Die verdeckte App H zeigte die erste Ausgabe der Shell nach 25,6 s, V und S nach 5,7 s; in einem Probelauf blieb H über 30 s stumm. Die Shell startet erst nach „Ansicht bereit“, und das kommt aus der gebremsten Seite. Ist die Eingabeaufforderung schon vor dem Mithörer da, braucht es ein Enter, um wieder Ausgabe zu sehen; das Skript schickt eines.
- **Ausgabe bei minimiertem Fenster:** `type` einer 1-MB-Datei brauchte bis in den Hauptprozess sichtbar 2,7 s, verdeckt (H) 1,0–1,4 s, minimiert bei Z10 2,1 s, bei Z1 3,9 s, bei V aber 18,7 bzw. 23,5 s (wiederhergestellt 5,0 s). Die durch `ping` gedrosselte Ausgabe von S kam minimiert gleich schnell an wie sichtbar (rund 18 KB/s). Die Ursache der langsamen Fälle ist nicht untersucht (denkbar: Windows drosselt Prozesse minimierter Fenster, EcoQoS; oder Rückstau zur gebremsten Seite).
- **Stücke der ConPTY:** im Mittel 76–95 Bytes (1 MB in 11'142 bis 13'727 Stücken), also ein Ereignis pro rund 90 Bytes.

## Kosten des Spiegels

### Aufbau

Skript [`kosten/kosten.mjs`](kosten/kosten.mjs), Text aus [`kosten/farbtext.mjs`](kosten/farbtext.mjs). Jeder Teil läuft in einem eigenen Kindprozess derselben Laufzeit, einmal unter Node 24, einmal unter Electron als Node (`ELECTRON_RUN_AS_NODE=1`). Terminals: `new Terminal({ cols: 200, rows: 50, scrollback: 1000, allowProposedApi: true })`.

- **Text:** reproduzierbar aus einem Startwert, Zeilen mit rund 188 sichtbaren Zeichen.
  - **„dicht“:** jedes Wort mit eigener Farbe (16 Farben, 256 Farben, Truecolor, fett, Hintergrund), rund 70 % der Bytes sind Escape-Sequenzen. Dichter als jede echte Ausgabe.
  - **„typisch“:** ein bis drei farbige Wörter pro Zeile, rund 12 % Escape-Sequenzen.
- **Speicher:** `process.memoryUsage()` nach zweimal `gc()`, vor dem Anlegen, nach dem Anlegen und nach dem Füllen mit je 1050 Zeilen „dicht“ (686 KB, also 1000 Zeilen Scrollback plus 50 sichtbare).
- **Ruhe:** 5 s abklingen lassen, dann `process.cpuUsage()` über 10 s.
- **Durchsatz:** 20 MB in eines der 20 gefüllten Terminals, die anderen ruhen; vorher 2 MB zum Aufwärmen. Ohne Flusskontrolle (alles sofort an `write`, Zeit bis zum letzten Rückruf) und mit Flusskontrolle über den Rückruf (höchstens 1 MB unverarbeitet, weiter ab 256 KB). Blockieren der Ereignisschleife mit `monitorEventLoopDelay` (Auflösung 1 ms).
- **Bild:** `SerializeAddon.serialize()` mit Standardoptionen (ganzer Scrollback, Vollbild-Puffer, Modi) aus einem Terminal mit 1050 Zeilen; Median aus 6 Läufen nach einem ersten. Grösse in UTF-8, dazu `zlib.deflateRawSync` mit Stufe 1 und 6 (Median aus 5). „Aufbau“: das Bild in ein frisches Terminal schreiben, wie es der Gast tut (Median aus 3), danach Text aller Zeilen verglichen.
- **Überlauf:** 52 MB Text in Stücken zu 64 KB bzw. 1 MB ohne Warten an `write`, bis es wirft. Danach: wann nimmt `write` wieder an, wann ist alles verarbeitet, was tun `reset()` und `dispose()`. Zuletzt ein Spiegel mit Rückruf als Flusskontrolle, dem eine „Shell“ 60 MB schneller anliefert, als er verarbeiten kann.

### Ergebnisse

Wo zwei Zahlen stehen: Node / Electron als Node. Die Zahlen streuen zwischen Läufen um etwa den Faktor 1,5 (zwei Läufe unter Node, einer unter Electron; parallel lief die Messung der Oberfläche).

**Speicher und Ruhe (20 Terminals 200×50, 1000 Zeilen Scrollback):**

| Messung | Node | Electron als Node |
|---|---|---|
| 20 leere Terminals | +4,3 MB RSS | +3,5 MB RSS |
| 20 gefüllte Terminals | +89 MB RSS (davon 58 MB Zeilenpuffer ausserhalb des Heaps, 11 MB Heap) | +80 MB RSS |
| pro gefülltes Terminal | 4,5 MB | 4,0 MB |
| Füllen aller 20 (je 686 KB) | 0,5–1,2 s | 0,6 s |
| Prozessorzeit in Ruhe | 0 ms | 0 ms |

Die Terminals selbst haben in Ruhe keine Zeitgeber. In den ersten rund 10 s nach dem Füllen räumt V8 auf (80–150 ms Prozessorzeit); das tut es gleich auch ohne Terminals (Vergleich in einem eigenen Prozess mit und ohne die 20 Terminals).

**Durchsatz eines Terminals (20 MB, die anderen 19 ruhen):**

| Text, Stücke | Node MB/s | Electron MB/s | Ereignisschleife blockiert höchstens |
|---|---|---|---|
| dicht, 64 KB | 15–24 | 14 | 29–33 ms |
| dicht, 4 KB | 19 | 26 | 23–29 ms |
| dicht, 256 B | 14–16 | 24 | 29–56 ms |
| typisch, 4 KB | 19–24 | 29 | 19–29 ms |
| dicht, 4 KB, Flusskontrolle 1 MB / 256 KB | 18–22 | 29 | 19–27 ms |

- Die Arbeit läuft synchron in Scheiben zu 12 ms (`WRITE_TIMEOUT_MS` in xterm.js), dazwischen ein `setTimeout(0)`. Ein Stück wird aber immer ganz verarbeitet: Mit Stücken zu 1 MB blockiert die Schleife 55–84 ms (siehe Überlauf).
- Prozessorzeit: unter Node rund 0,7–1,4 s für 20 MB, also etwa so viel wie die Laufzeit (ein Kern voll). `process.cpuUsage()` lieferte unter Electron als Node unplausibel kleine Werte; dort gilt die Laufzeit als Mass.
- Zum Vergleich, was wirklich ankommt: `type` einer 1-MB-Datei in cmd liefert über die mitgelieferte ConPTY rund 0,4–0,5 MB/s, in Stücken von im Mittel 75–95 Bytes (11'142 bis 13'727 Stücke für 1 MB; Messung der Oberfläche oben). Ein Spiegel braucht für einen Tab, der so schnell ausgibt, wie die ConPTY kann, also etwa 2–4 % eines Kerns.

**Bild (1050 Zeilen, 200 Spalten):**

| Inhalt | dicht | typisch | ohne Farbe |
|---|---|---|---|
| Eingabe | 670 KB | 225 KB | 199 KB |
| `serialize()` Median | 54–64 / 27 ms | 16–19 / 6 ms | 15–20 / 9 ms |
| roh (UTF-8) | 632 KB | 211 KB | 187 KB |
| `deflateRawSync` Stufe 1 | 165 KB in 7–8 / 4 ms | 68 KB in 3–4 / 1,4 ms | 57 KB in 2–3 ms |
| `deflateRawSync` Stufe 6 | 132 KB in 19–26 / 12 ms | 57 KB in 16–17 / 9 ms | 48 KB in 12–17 ms |
| Entpacken | 2–4 ms | 1 ms | 1 ms |
| nur sichtbarer Bereich (`scrollback: 0`) | 31 KB in 0,6–1,8 ms | 10 KB in 0,3–0,6 ms | 9 KB in 0,4–0,7 ms |
| Aufbau beim Gast (Bild parsen) | 34–42 ms | 14–16 ms | 14–21 ms |
| Text danach gleich | ja | ja | ja |

- Der erste Aufruf von `serialize()` ist kalt etwas langsamer (bis 76 ms bei „dicht“). In einem Probelauf mit stark belastetem Rechner (drei Test-Apps im Start) kamen 163–188 ms für „dicht“ und 643 ms für den kalten Aufbau vor.
- Stufe 6 macht das Bild nur 15–20 % kleiner als Stufe 1, braucht aber drei- bis siebenmal so lang.

**Überlauf ab 50 MB:**

| Messung | Stücke zu 64 KB | Stücke zu 1 MB |
|---|---|---|
| `write` wirft ab | 50'003'968 Zeichen (763 Stücke) | 50'331'648 Zeichen (48 Stücke) |
| Fehler | `write data discarded, use flow control to avoid losing data` | gleich |
| weitere `write` gleich danach | werfen ebenfalls | werfen ebenfalls |
| `write` nimmt wieder an nach | 21–38 ms | 62–82 ms |
| alles Angenommene verarbeitet nach | 2,2–3,3 s (14–21 MB/s), 1,8–2,0 s Prozessorzeit | 1,8–2,3 s, 1,6–2,0 s Prozessorzeit |
| Ereignisschleife blockiert höchstens | 31–34 ms | 55–84 ms |
| ein Zeitgeber alle 10 ms kam dabei | 50–62 Mal pro Sekunde | 21–27 Mal pro Sekunde |

- Die Grenze zählt Zeichen eines Strings (`data.length`), nicht Bytes, und gilt für das, was angenommen, aber noch nicht verarbeitet ist (`_pendingData` in `WriteBuffer`). Sobald ein paar Stücke verarbeitet sind, nimmt `write` wieder an; verloren ist nur, was dazwischen kam.
- **`reset()`** leert die Warteschlange nicht: Die 50 MB werden danach trotzdem verarbeitet (2,0–2,7 s).
- **`dispose()`** hält die Verarbeitung nicht an: In den 3 s danach liefen noch 1,8–2,3 s Prozessorzeit, Rückrufe kamen noch 2,3–3,0 s nach `dispose()`, ohne Fehler.
- **Speicher:** Im Versuch waren alle Stücke Ausschnitte eines einzigen Strings, darum wuchs der Speicher beim Fehler nicht. Echte Stücke von node-pty sind eigene Strings: 50 Mio. Zeichen kosten 50 MB, sobald ein Zeichen über U+00FF darin steht (Rahmenlinien, `❯`) 100 MB.
- **Rückruf als Flusskontrolle:** Der Spiegel gibt xterm.js höchstens 1 MB und hält den Rest in einer eigenen Liste; über 8 MB verwirft er sie. Bei 60 MB, angeliefert in 1,2 s: 3–4 Überläufe, 24–32 MB verworfen, nie mehr als 1 MB bei xterm.js, kein Fehler, Ereignisschleife höchstens 28–31 ms blockiert, Speicher +4 MB. Der Durchsatz mit Rückruf ist gleich wie ohne (Tabelle Durchsatz): Ein `write` aus dem Rückruf heraus hängt sich an die laufende Scheibe an, ohne neuen Zeitgeber.

## Erneut ausführen

Im Wurzelordner, nach `npm install` in `spikes/fernsteuerung` (einmalig) und für die Oberfläche nach `npm run build`; vorher `THUB_*` aus der Umgebung entfernen (`unset ${!THUB_@}`).

- Kosten unter Node: `node spikes/fernsteuerung/kosten/kosten.mjs`
- Kosten unter Electron als Node: `ELECTRON_RUN_AS_NODE=1 node_modules/electron/dist/electron.exe spikes/fernsteuerung/kosten/kosten.mjs`
- Gebremste Oberfläche (rund 30–35 Minuten): `node spikes/fernsteuerung/kosten/oberflaeche.mjs --phasen=1,10`
- Bremse lösen (rund 3 Minuten): `node spikes/fernsteuerung/kosten/oberflaeche.mjs --modus=bremse`
- Je eine App ohne Vorgeschichte, 1 und 10 Minuten minimiert (rund 11–20 Minuten): `node spikes/fernsteuerung/kosten/oberflaeche.mjs --modus=sauber`
- Zusammenfassung eines Laufs: `node spikes/fernsteuerung/kosten/auswertung.mjs <Pfad zu ergebnis.json>` (für den Hauptlauf)

Rohdaten landen in `%TEMP%\thub-spike-kosten\`.

## Folgen für den Plan

1. **Spiegel im Hauptprozess: Plan gilt.** Die Oberfläche einer minimierten oder verdeckten THub beantwortet eine Anforderung nach 0,1 s, nach Sekunden oder auch nach über 30 Minuten nicht, je nach Vorgeschichte; mit laufender Ausgabe holt sie nie auf. Als Quelle für Bild und Antworten taugt sie nicht. Die Begründung in der Spezifikation („Spiegel und Bild“ → „Warum“) lässt sich mit diesen Zahlen belegen.
2. **Startinhalt beim Einschalten der Freigabe** (Spezifikation „Spiegel und Bild“ → „Einschalten bei laufenden Shells“; Ticket 66, Punkt 3, „Freigabe ein bei laufenden Shells“): Die Frist von 5 s bleibt, läuft aber bei minimiertem Fenster meist ab, und der Spiegel beginnt leer. **Ergänzen:** Für die Dauer dieser Abfrage löst der Hauptprozess die Bremse der Seite (`webContents.setBackgroundThrottling(false)`, wie `handleWindowEnd` beim Beenden) und setzt sie nach der letzten Antwort oder nach den 5 s wieder auf `true`. Gemessen kam die Antwort 0,54 s nach dem Lösen. Weil die Seite in dieser Zeit `visible` meldet, übergeht der Kern solange ihre Meldung `windowVisible` (sonst liefe der Countdown von „fertig“ kurz an). Die Spezifikation („Spiegel und Bild“ → „Warum“) und der Hinweis in Ticket 66 („Das Bremsen nicht mit `setBackgroundThrottling(false)` abschalten“) meinen das dauerhafte Lösen; dort „dauerhaft“ ergänzen und die kurze Ausnahme nennen.
3. **Überlauf anders lösen** (Spezifikation „Spiegel und Bild“ → „Überlauf“; Ticket 66, Punkt 3, zweiter Unterpunkt, und Akzeptanzkriterium „Mehr als 50 MB Ausgabe auf einmal“): Den Fehler von xterm.js abzufangen genügt nicht. Bis er kommt, hält der Hauptprozess 50–100 MB, danach verarbeitet xterm.js die angenommenen 50 MB trotzdem (2–3 s Prozessorzeit im Hauptprozess), und weder `reset()` noch `dispose()` hält das an. **Stattdessen:** Der Spiegel schreibt mit Rückruf und hält höchstens 1 MB bei xterm.js; den Rest führt er in einer eigenen Liste. Wächst sie über eine Grenze (Vorschlag 8 MB), verwirft er sie, legt ein neues Terminal an und beginnt leer; Gäste, die den Tab zeigen, bekommen ein neues Bild. Die 50-MB-Grenze von xterm.js wird so nie erreicht. Stücke über 64 KB teilt er vorher, weil xterm.js ein Stück am Stück verarbeitet (1 MB blockierte die Ereignisschleife 55–84 ms). Akzeptanzkriterium neu: „Mehr Ausgabe, als der Spiegel verarbeiten kann: xterm.js wirft nie, der Speicher bleibt unter rund 15 MB pro Spiegel, die Shell läuft weiter, danach stimmt das Bild wieder.“ Praktisch kommt das kaum vor: Die ConPTY liefert höchstens rund 0,5 MB/s, der Spiegel verarbeitet 14–29 MB/s.
4. **Kosten: Plan gilt.** Ein gefüllter Spiegel kostet 4–4,5 MB, 20 Tabs also 80–90 MB im Hauptprozess; in Ruhe keine Prozessorzeit; ein Tab mit voller Ausgabe der ConPTY rund 2–4 % eines Kerns. 1000 Zeilen Scrollback sind tragbar.
5. **Bild: Plan gilt,** mit Zahlen für Ticket 66: `serialize()` von 1000 Zeilen blockiert den Hauptprozess 6–64 ms (typisch bis dicht farbig, unter Last bis rund 190 ms), einmal pro Anzeige eines Tabs beim Gast. Der Gast baut es in 14–42 ms auf. Ein Bild nur des sichtbaren Bereichs wäre 0,3–1,8 ms und 9–31 KB; nötig ist das nicht.
6. **Komprimieren festlegen** (Spezifikation „Übertragung und Limit“ → „Komprimieren“; Ticket 71, Punkt 3): `deflateRaw` mit **Stufe 1**. Ein Bild wird damit 3–4-mal kleiner (57–165 KB statt 187–632 KB) in 1,4–8 ms; Stufe 6 spart nur weitere 15–20 % und braucht drei- bis siebenmal so lang. Ein komprimiertes Bild braucht 1–3 Noise-Nachrichten und passt in ein Paket. Für „Die Gegenseite begrenzt die entpackte Grösse“ eine Zahl nennen: 16 MiB (schlimmster Fall eines Bilds rund 8 MB, wenn jede der 210'000 Zellen eigene Truecolor-Farben für Vorder- und Hintergrund hat).
7. **Verlauf beim Schliessen mit Freigabe** (Spezifikation „Schliessen“; Ticket 70, Punkt 8): „THub sichert Zustand und Verlauf schon, wenn die Rückfrage erscheint“. Minimiert kann die Oberfläche einen Rückstand von Minuten haben; das Wiederherstellen vor der Rückfrage hebt die Bremse auf, das Abarbeiten dauerte aber bis 8,5 s, länger als die gut eine Sekunde des Installers. **Ergänzen:** Solange ein Tab einen Spiegel hat, liefert der Spiegel den Verlauf zum Sichern (letzte 1000 Zeilen des normalen Puffers ohne Vollbild-Puffer und Modi, wie `serializeHistory`), beim Schliessen und auch alle 30 s; sonst wie heute die Oberfläche. Das passt zu „Den Verlauf zum Sichern liefert immer der eigene Rechner“.
8. **Tests im Testmodus** (Ticket 66, Akzeptanzkriterien „die Oberfläche des Gastgebers antwortet nie (minimiert)“ und „Zwei Test-Apps über CDP“): Die Bremse ist nicht vorhersagbar; eine frisch minimierte Seite antwortete nach 0,1 s. Den Fall „antwortet nicht“ deshalb mit einer Oberfläche erzwingen, die nicht antwortet (nachgemachter Renderer im Kern-Test), nicht mit Minimieren. Verdeckte Test-Apps starten ihre Shell 25 bis über 30 s verzögert; für Prüfungen über CDP `--disable-features=CalculateNativeWinOcclusion` nehmen oder lange genug warten. Ein Hinweis dazu gehört in `docs/entwicklung.md` (Testmodus).
9. **Offen, in Ticket 66 nachmessen:** Bei einer der minimierten Apps kam die Ausgabe von `type` 7- bis 9-mal langsamer im Hauptprozess an als sichtbar, bei anderen nicht (siehe „Weitere Beobachtungen“). Bremst das auch die Shell, wäre es unabhängig vom Spiegel, aber für „Rechner wird ferngesteuert, Fenster minimiert“ wichtig: in der Prüfung „Zwei Test-Apps über CDP“ die Ausgabe bei minimiertem Gastgeber mit der sichtbaren vergleichen.

**Nebenbefund ausserhalb der Fernsteuerung:** Die regelmässige Sicherung des Verlaufs fällt bei minimierter oder verdeckter THub schon heute für unbestimmte Zeit aus (gemessen bis 31 Minuten), sobald die gebremste Seite mit der Ausgabe in Rückstand gerät. Mit Punkt 7 wäre das bei eingeschalteter Freigabe behoben, ohne Freigabe bleibt es.
