# Befunde: Bild, Anfragen an das Terminal und Grösse (Ticket 59)

Stand: 2026-12-09 · Teil der Vorprüfung aus [Ticket 59](../../docs/tickets/59-vorpruefung-fernsteuerung.md): die Fragen „Bild“, „Anfragen an das Terminal“, „Anfragen unterdrücken“ und „Grösse“. Skripte in `spikes/fernsteuerung/bild/`, Rohdaten nur im Temp-Ordner (`%TEMP%\thub-spike-fernsteuerung-bild`), nicht eingecheckt.

## Kurzfassung

1. **Bild aus dem Spiegel trägt**, aber nicht mit dem Serialisierer allein. Mit den Ergänzungen unten und dem angefangenen Rest (46 der 156 Schnitte lagen mitten in einer Sequenz) war das zweite Terminal nach dem Rest in **135 von 156** Bildern aus sechs echten Aufnahmen gleich wie der Spiegel (Zellen samt Farben und Attributen, Cursor, Modi, aktiver Puffer, Scrollback). Die übrigen 21 (alle Claude ohne Vollbild) unterscheiden sich nur in **OSC-8-Links**: Die verliert der Serialisierer immer, hier 48 bis 92 Zellen je Bild.
2. **Im Moment des Bilds** fehlen ohne Ergänzung vor allem der versteckte Cursor (Claude 26 bzw. 27 von 27 Bildern, Windows PowerShell 20 von 25) und bei Claude im Vollbild die Mauskodierung `?1006` (26 von 27). Ohne `?1006` meldet xterm.js Klicks im X10-Format über `onBinary`, und das leitet THub nicht weiter: Klicks beim Gast gingen still verloren.
3. **Der Serialisierer hat eigene Fehler:** Links werden zu durchgehend unterstrichenem Text (xterm.js meldet `isUnderline()` für Links), ein offener Link lässt alles danach unterstrichen; vor `?1049h` setzt er die Farbe des Vollbild-Puffers, sodass nach dem Beenden von Claude oder `less` Text in falscher Farbe erscheint (2 von 27 bzw. 5 von 26 Bildern); nach dem Verkleinern rechnet er im Vollbild-Puffer mit der alten Zeilenlänge und hinterlässt Striche „-“ (`less`, 2 von 26 Bildern). Unterstreichungsart und -farbe gehen verloren.
4. **Ergänzen:** Versteckter Cursor, Cursorform, Blinken, Mauskodierung, synchronisierte Ausgabe, Titel, offener Link und Zeichensätze G0–G3 lassen sich über die öffentliche Parser-Schnittstelle verfolgen. Scrollbereich, gespeicherter Cursor, SO/SI, Tabstopps, Origin-Modus und die gespeicherte Farbe vor `?1049h` gehen nur über interne Felder (`_core`). Links und Unterstreichungsart nur mit einem eigenen Serialisierer, ebenfalls über interne Felder.
5. **Angefangener Rest:** `incompleteTail()` (in `lib.mjs`, Zustandsmaschine wie der Parser von xterm.js) stimmte in 5044 zufälligen Schnitten durch 13 Aufnahmen mit dem internen Zustand von xterm.js überein. Steuerzeichen, die xterm.js mitten in ESC/CSI schon ausführt, dürfen im Rest nicht noch einmal stehen. Stücke von node-pty enden selten mitten in einer Sequenz (6 von 11'001 Grenzen, alle bei pwsh), nie mitten in einem Zeichen.
6. **Anfragen:** Gemessen fragen nur die ConPTY (DA1 beim Start jeder Shell) und Claude (DA1, XTVERSION, `CSI ? u`, `OSC 7501;?` beim Start). Antworten braucht davon nur DA1; das kann `@xterm/headless` selbst. Ohne Antwort startet die ConPTY die Shell erst nach **3,0 s** (statt 0,04 bis 2 s). Farben fragte niemand; der Spiegel kann sie über eigene OSC-Handler im Format des Browser-Pakets nennen. `@xterm/headless` und `@xterm/xterm` ohne `open()` antworten gleich.
7. **Unterdrücken** geht über `parser.registerCsiHandler`/`registerOscHandler`/`registerDcsHandler`: keine der 42 Anfragen bekam danach eine Antwort; Tastatur, Einfügen (Bracketed Paste), Mausmeldungen (SGR) und Fokus kamen unverändert. Achtung: Das Browser-Paket meldet beim Einschalten von `?1004` sofort den Fokus (`ESC[O`/`ESC[I`), also auch beim Aufbau aus einem Bild.
8. **Grösse:** `write('', () => resize())` setzt die Grösse genau an die Stelle der Ausgabe; ein direktes `resize()` zieht sie vor. Spiegel, Browser-Paket und Gast aus einem Bild blieben bei 200×50 → 120×30 → 200×50 während laufender Ausgabe gleich (Claude mit und ohne Vollbild, PowerShell, `less`). Claude, `less` und ConPTY zeichnen 2 bis 34 ms nach dem Wechsel neu; selbst eine 20 Stücke zu früh gesetzte Grösse oder ein Terminal ohne `windowsPty` waren 1 s später wieder gleich. `windowsPty` ändert nur das Vergrössern der Zeilenzahl (neue leere Zeilen unten statt Zeilen aus dem Scrollback).
9. **`@xterm/headless` 6.0.0 verlangt `allowProposedApi: true`** schon für `buffer` und `parser`; ohne wirft auch der Serialisierer.

## Versionen

| | Version |
|---|---|
| THub | 0.9.1 (Zweig `fernsteuerung`) |
| Electron | 45.4.1 (nicht benutzt; Messungen in Node 24.22.1) |
| `@xterm/xterm` (Wurzelordner) | 6.0.0 |
| `@xterm/headless` | 6.0.0 |
| `@xterm/addon-serialize` | 0.14.0 |
| `node-pty` | 1.1.0, mitgelieferte ConPTY 1.23.251008001 (`useConptyDll: true`) |
| Claude Code | 2.1.340 |
| PowerShell 7 | 7.7.0 (PSReadLine 2.4.5) |
| Windows PowerShell | 5.1.26100.9818 |
| Git Bash / less | bash 5.2.37 (MSYS), less 668 |
| Windows | 11 Pro 10.0.26300 |

## Aufbau

- **Aufnahme** (`aufnahme.mjs`): Das Programm läuft in node-pty wie in `src/main/ptyManager.ts` (`name: 'xterm-256color'`, `useConpty: true`, `useConptyDll: true`), Start mit 200×50. Ein Spiegel (`@xterm/headless`, 1000 Zeilen Scrollback, `windowsPty: { backend: 'conpty' }`) bekommt jedes Stück Ausgabe und beantwortet Anfragen über `onData` an die pty, so wie es die Spezifikation plant. Jedes Stück, jede Antwort, Eingabe und Grösse steht mit Zeitstempel in `events.jsonl`. Grössenwechsel gehen gleichzeitig an die pty und, über `write('', …)`, an den Spiegel.
- **Programme:** cmd; Windows PowerShell und PowerShell 7 mit `-NoProfile`, eigenem `APPDATA`/`LOCALAPPDATA`/`USERPROFILE` und `SaveNothing` (farbige Ausgabe, umbrochene Zeilen, bei pwsh 260 Zeilen in 6,5 s mit Grössenwechsel); Git Bash mit eigenem `HOME` und `less -R` auf eine farbige Datei (Blättern, Suchen, Grössenwechsel); Claude Code mit Vollbild (Standard) und ohne (`CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN=1`).
- **Claude** läuft nur gegen einen nachgemachten API-Server auf `127.0.0.1` nach dem Vorbild von `spikes/claude-hooks/api-fehler.mjs`, mit eigenem `CLAUDE_CONFIG_DIR`, `HOME`, `USERPROFILE`, `APPDATA` im Temp-Ordner, Platzhalter-Schlüssel, `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1`, `DISABLE_AUTOUPDATER=1`, ohne geerbte `THUB_*`, `TERMHUB_*`, `CLAUDE*`, `ANTHROPIC*`. Der Server streamt eine lange Markdown-Antwort in 16 Textblöcken (Claude zeigt einen Block erst, wenn er fertig ist) mit Umlauten, Emoji aus zwei UTF-16-Teilen, breiten Zeichen, Kombinationszeichen, Code, Tabelle und Link, rund 25 s lang. Harte Zeitgrenze je Lauf 150 s (Shells 90 s), danach `taskkill /T /F` auf die eigene PID. Keine Anfrage ging an die echte API oder an die lokale Schnittstelle von THub.
- **Varianten:** jede Aufnahme mit Antworten durch den Spiegel, dazu `--antworten=keine` (nichts wird beantwortet, Anfragen nur protokolliert) und für Claude im Vollbild `--antworten=spiegel+farben`. `startzeit.mjs` misst die Startzeit kurzer Befehle je dreimal mit und ohne Antwort.
- **Bild** (`bild.mjs aufnahmen`): Je Aufnahme 25 bis 27 Schnitte (gleichmässig auf Stückgrenzen, zufällig mitten im Text, gezielt mitten in CSI, OSC und zwischen zwei UTF-16-Teilen). Der Spiegel bekommt die Ausgabe bis zum Schnitt, daraus entsteht ein Bild in drei Stufen (nur Serialisierer; plus öffentlich verfolgte Ergänzungen; plus interne Felder), jeweils mit dem angefangenen Rest. Ein zweites Terminal (headless und Browser-Paket) baut sich in der Grösse des Spiegels aus dem Bild auf, bekommt den Rest samt Grössenwechseln an ihrer Stelle und wird am Ende mit einem Spiegel verglichen, der alles am Stück bekommen hat. Zusätzlich „Bild allein“: das zweite Terminal direkt nach dem Bild gegen den Spiegel am Schnitt.
- **Vergleich** (`termState`/`diffStates` in `lib.mjs`): je Zelle Zeichen, Breite, Vorder- und Hintergrund mit Farbmodus, neun Attribute, Unterstreichungsart und -farbe, Link-Adresse; je Zeile die Umbruch-Markierung; Zeilenzahl, `baseY`, Cursor; `term.modes`; dazu interne Felder (versteckter Cursor, Cursorform, Mauskodierung und -protokoll, Scrollbereich, gespeicherter Cursor und Farbe, aktuelle Farbe, Zeichensätze, Tabstopps, Titel, offener Link, angefangener Umbruch).
- **Eigenschaften** (`bild.mjs eigenschaften`): je Eigenschaft ein kleiner Fall (Zustand setzen, Bild, Rest, der den Zustand sichtbar macht), 44 Fälle, headless und Browser-Paket.

## Bild (Frage 1)

### Echte Aufnahmen

Gleich nach dem Rest (Anzahl Bilder), je Stufe:

| Aufnahme | Zeichen / Stücke | Schnitte | nur Serialisierer | + öffentlich | + intern | intern, Gast im Browser-Paket | ohne Rest (nur Schnitte mit Rest) |
|---|---|---|---|---|---|---|---|
| cmd | 850 / 27 | 26 | 26 | 26 | 26 | 26 | 1 von 8 |
| Windows PowerShell | 62'829 / 703 | 25 | 25 | 25 | 25 | 25 | 7 von 9 |
| PowerShell 7, Grössenwechsel | 237'027 / 2319 | 25 | 25 | 25 | 25 | 25 | 6 von 8 |
| Git Bash + less, Grössenwechsel | 54'472 / 1129 | 26 | 21 | 26 | 26 | 26 | 3 von 3 |
| Claude Vollbild, Grössenwechsel | 59'987 / 369 | 27 | 25 | 27 | 27 | 27 | 7 von 8 |
| Claude ohne Vollbild, Grössenwechsel | 55'166 / 358 | 27 | 6 | 6 | 6 | 6 | 1 von 10 |

- Alle Abweichungen bei Claude ohne Vollbild in den Stufen „öffentlich“ und „intern“ sind **Links**: Zellen, die beim Spiegel einen OSC-8-Link tragen (Claudes Hinweis auf die Doku, die URL in der Antwort), haben ihn im zweiten Terminal nicht. Im Vollbild zeichnet Claude den Bildschirm laufend neu und schreibt die Links dabei wieder; im normalen Puffer bleiben sie verloren.
- Bei „nur Serialisierer“ sind die übrigen Abweichungen die falsche Farbe nach `?1049l` (Claude 2, less 5; siehe unten).
- **Bild allein** (direkt nach dem Aufbau, gegen den Spiegel am Schnitt): Mit dem Serialisierer allein fehlten der versteckte Cursor (Claude Vollbild 26/27, ohne Vollbild 27/27, PowerShell 20/25, pwsh 12/25), die Mauskodierung `?1006` (Claude Vollbild 26/27), der Titel (Claude 27/27, cmd 11/26) und einmal der angefangene Umbruch (PowerShell). Mit allen Ergänzungen blieben nur Links (Claude, 24 bzw. 26 von 27), bei `less` zweimal Striche aus dem Fehler mit der Zeilenlänge und einmal die Umbruch-Markierung der obersten Zeile, ein gespeicherter Cursor, der im Scrollback liegt (bedeutungslos, lässt sich nicht setzen), und einmal gleich wirkende, aber andere Rohbits der aktuellen Farbe (xterm.js lässt nach `38;2;…` und `31` alte RGB-Bits stehen).
- **Grösse des Bilds:** 8 Bytes bis 34 KB (unkomprimiert; pwsh mit 1000 Zeilen Scrollback), Erstellen 1,3 bis 49 ms in Node.
- Gast im Browser-Paket (wie die Oberfläche von THub) und Gast in `@xterm/headless` verhielten sich in allen Schnitten gleich.

### Tabelle: Eigenschaft, im Serialisierer, wie ergänzt

„gleich“ heisst: Das zweite Terminal ist nach Bild und Rest gleich wie das Bezugsterminal. Fälle in `bild.mjs` (`PROPS`), Ergebnisse in `bild-eigenschaften.json`.

| Eigenschaft | im Serialisierer | wie ergänzt |
|---|---|---|
| Zellen: Zeichen, Farben (16, 256, RGB), fett, kursiv, gedämpft, unterstrichen, invers, durchgestrichen, Overline, unsichtbar, blinkend | ja | – |
| Breite Zeichen, Emoji aus zwei UTF-16-Teilen, Kombinationszeichen (auch über das Bild geteilt) | ja | – |
| Scrollback bis 1000 Zeilen, umbrochene Zeilen | ja, mit `serialize({ scrollback: 1000 })`; `range` (wie heute in `history.ts`) setzt den Cursor nicht | – (die erste Zeile des Bereichs verliert ihre Umbruch-Markierung; harmlos) |
| Aktuelle Farbe (SGR noch offen) | ja | – |
| Vollbild-Puffer aktiv (`?1049h`) mit Inhalt und Cursor, Rückkehr mit `?1049l` | ja | – |
| Farbe beim Wechsel in den Vollbild-Puffer | **falsch:** setzt vor `?1049h` die aktuelle Farbe (die des Vollbild-Puffers), `?1049h` merkt sie sich als gespeicherte Farbe des normalen Puffers, und der Vollbild-Teil rechnet ab Grundfarbe | Vor `?1049h` die gespeicherte Farbe des normalen Puffers setzen (intern: `_core._bufferService.buffers.normal.savedCurAttrData`, öffentlich ersatzweise `ESC[0m`), nach `?1049h ESC[H` `ESC[0m`. Gemessen: ohne Korrektur Text nach dem Beenden von Claude bzw. `less` farbig |
| Versteckter Cursor `?25l` | nein | öffentlich: `registerCsiHandler({ prefix: '?', final: 'h'/'l' })` beobachten (Rückgabe `false`), DECSTR und RIS setzen zurück; oder intern `_core.coreService.isCursorHidden` |
| Cursorform DECSCUSR (`CSI n SP q`) | nein | öffentlich: `registerCsiHandler({ intermediates: ' ', final: 'q' })`; oder intern `decPrivateModes.cursorStyle/cursorBlink` |
| Blinken `?12` | nein (ändert `options.cursorBlink`) | öffentlich: `term.options.cursorBlink` lesen bzw. `?12` beobachten |
| Mausprotokoll `?9`, `?1000`, `?1002`, `?1003` | ja | – |
| Mauskodierung `?1006`, `?1016` | nein | öffentlich: `?1006`/`?1016` beobachten; oder intern `coreMouseService.activeEncoding` |
| Bracketed Paste `?2004`, Fokus `?1004`, Cursortasten `?1`, Ziffernblock (`ESC =`, als `?66h`), Einfügemodus, `?7`, `?45` | ja | – |
| Synchronisierte Ausgabe `?2026` | nein (absichtlich) | öffentlich: `?2026` beobachten; ohne zeigt der Gast eine angefangene Synchronisierung sofort |
| Origin-Modus `?6` | ja, aber `?6h` am Ende setzt den Cursor an den Anfang des Scrollbereichs, und der Bereich fehlt | intern: Scrollbereich setzen, danach Cursor relativ zum Bereich |
| Scrollbereich DECSTBM | nein | intern `_core.buffer.scrollTop/scrollBottom`, vor dem Setzen des Cursors ausgeben. Verfolgen über Handler wäre unsicher: Grösse, DECSTR, RIS und je Puffer eigener Bereich |
| Gespeicherter Cursor `ESC 7` / `CSI s` (Lage, Farbe) | nein | intern `savedX/savedY/savedCurAttrData`: Cursor hin, Farbe setzen, `ESC 7`, Cursor und Farbe zurück. Liegt er im Scrollback (Claude, PowerShell nach `ESC 7 ESC[r ESC 8`), lässt er sich nicht setzen und ist bedeutungslos |
| Offener OSC-8-Link (Text danach gehört noch zum Link) | nein; **schlimmer:** die aktuelle Farbe bekommt SGR 4, alles danach bleibt unterstrichen | öffentlich: `registerOscHandler(8, …)` beobachten, im Bild `ESC[24m` und den Link neu öffnen; echtes Unterstreichen ist nur intern (`_curAttrData.fg & 0x10000000`) davon zu trennen |
| OSC-8-Links in vorhandenen Zellen | **nein:** werden zu durchgehend unterstrichenem Text, nicht klickbar | nur mit eigenem Serialisierer: je Zelle `cell.extended.urlId` (nach `hasExtendedAttrs()`) und `_core._oscLinkService.getLinkData(id)` (intern), Läufe mit `OSC 8` umschliessen und SGR 4 der Links weglassen |
| Unterstreichungsart (`4:3` gewellt …) und -farbe (SGR 58) | nein (wird SGR 4) | nur mit eigenem Serialisierer (`cell.extended.underlineStyle/underlineColor`, intern). In den Aufnahmen nicht vorgekommen |
| Zeichensatz G0–G3 (`ESC ( 0` …) | nein | öffentlich: `registerEscHandler({ intermediates: '(' … })` beobachten; oder intern `_charsetService._charsets` |
| Aktiver Zeichensatz SO/SI (G1) | nein | nur intern (`_charsetService.glevel`); C0-Steuerzeichen haben keinen öffentlichen Handler. Claude sendet beim Beenden `ESC ( B` und SI (harmlos) |
| Tabstopps HTS/TBC | nein | intern `_core.buffer.tabs`: `CSI 3 g` und HTS je Stopp. Kein gemessenes Programm setzt welche |
| Fenstertitel OSC 0/2 | nein | öffentlich: `onTitleChange` bzw. OSC-Handler. THub zeigt den Titel nicht |
| Angefangener Umbruch (Cursor hinter der letzten Spalte) | nur, wenn der Cursor am Ende des Inhalts steht | öffentlich: `buffer.active.cursorX === cols` erkennen und das letzte Zeichen an seinem Platz noch einmal schreiben |
| Tastaturprotokoll kitty (`CSI > n u`), win32-input-mode `?9001` | – | xterm.js 6.0.0 kennt beide nicht und antwortet auf `CSI ? u` nicht; nichts zu tun. Die ConPTY sendet `?9001h` bei jedem Start |
| Zeilen des Vollbild-Puffers nach dem Verkleinern | **Fehler:** rechnet bei umbrochenen Zeilen mit `line.length` (alte Breite) statt `cols`, das Bild enthält Striche „-“ | nur mit eigenem Serialisierer (überall `cols`); `less` nach 200 → 120: 2 von 26 Bildern, je 30 Striche in einer Zeile |
| Angefangene Escape-Sequenz (ESC, CSI, OSC, DCS, SOS/PM/APC) am Ende | nein | `incompleteTail()` und roh anhängen; Fälle mitten in CSI, CSI mit Steuerzeichen darin, OSC 8, ESC des ST, DCS (DECRQSS), `ESC (`: alle 6 mit Rest gleich, ohne Rest falsch |
| Hohes UTF-16-Surrogat am Ende | nein | `incompleteTail()`; mit Rest gleich, ohne Rest Ersatzzeichen |
| Angefangenes UTF-8-Zeichen (nur wenn Bytes übertragen werden) | nein | `incompleteUtf8()`: 18 von 18 Schnitten durch „Grüsse 🎉 日本“ mit Rest gleich, ohne Rest 0 von 8 Schnitten mitten im Zeichen |

### Angefangener Rest

- **Funktion:** `scan()` in `lib.mjs` ist die VT500-Tabelle aus `EscapeSequenceParser.ts` von xterm.js 6.0.0, auf Codepunkten. `incompleteTail(text)` liefert den Rest ab dem Anfang der angefangenen Sequenz (ESC, `0x9b`, `0x9d`, `0x90`, `0x98`/`0x9e`/`0x9f`; `[`, `]`, `P` nach ESC setzen sie nur fort) und hängt ein einzelnes hohes Surrogat am Ende an.
- **Feinheiten**, die der Parser von xterm.js vorgibt: Steuerzeichen (C0) mitten in ESC/CSI führt xterm.js sofort aus; ihre Wirkung steckt schon im Bild, im Rest dürfen sie nicht noch einmal stehen (Fall `a ESC[1 \n` → Rest `ESC[1`). Ein ESC mitten in OSC oder DCS beendet die Sequenz sofort, der Rest ist dann nur dieses ESC. CAN/SUB brechen ab, der Rest ist leer.
- **Prüfung:** 24 feste Fälle richtig; in 5044 zufälligen Schnitten durch 13 Aufnahmen sagte die Funktion jedes Mal dasselbe wie der interne Zustand von xterm.js (`_parser.currentState`, `_stringDecoder._interim`), davon 2475 mitten in einer Sequenz.
- **Wie oft nötig:** Ein Bild entsteht, nachdem der Spiegel ganze Stücke von node-pty verarbeitet hat. Von 11'001 Stückgrenzen lagen 6 mitten in einer Sequenz (alle bei pwsh, langer Ausgabe), keine mitten in einem Zeichen: node-pty liefert Text mit eigenem UTF-8-Dekoder. Der Rest ist also selten, aber nötig.

## Anfragen an das Terminal (Frage 2)

### Wer fragt was

Aus der rohen Ausgabe aller Aufnahmen (`anfragen.mjs aufnahmen`, Zeiten ab dem Start des Programms):

- **Mitgelieferte ConPTY** (THub-Weg), bei jedem Start vor der Shell: `CSI 1 t` (Fenster hervorholen, keine Anfrage), `CSI c` (DA1), `?1004h`, `?9001h`. Sie startet die Shell erst nach der Antwort auf DA1. Der Spiegel antwortete in 1 bis 12 ms mit `CSI ?1;2c`.
- **cmd, Windows PowerShell, PowerShell 7, Git Bash:** keine eigenen Anfragen an das Terminal. Die Shells fragen über die Konsolen-API (etwa PSReadLine nach dem Cursor); das beantwortet die ConPTY aus ihrem eigenen Puffer, im Terminal kommt nichts an. PowerShell schreibt jede Zeichnung zwischen `?25l` und `?25h` (Windows PowerShell 252, pwsh 564 Paare). `less` schaltet `?1049`, `?1`, `ESC =` und sichert den Titel mit `CSI 22;0;0 t`/`CSI 23;0;0 t` (keine Anfrage).
- **Claude Code 2.1.340** beim Start, mit und ohne Vollbild, nach der ConPTY: `CSI > 0 q` (XTVERSION), `CSI ? u` (kitty-Tastatur), `OSC 7501;?` (eigene Abfrage), dann `CSI c` (DA1) als Schlussmarke. Im Betrieb keine weiteren Anfragen. Laut Programm fragt Claude weiter (etwa DECRQM `?2026`, eine Grafikabfrage), wenn XTVERSION antwortet; xterm.js antwortet nicht, also bleibt es bei diesen vier. Farben (OSC 10/11) fragte Claude nicht, auch nicht im Lauf mit Farbantworten; die eigene Konfiguration hat das Design „dark“ fest eingestellt.
- **Einstellungen**, die Claude schickt: `?2004h`, `?2031h` (Farbwechsel melden; xterm.js kennt es nicht), `?1004h`, `?9001l?9001h`, Titel per OSC 0 (35 bis 37 Mal), OSC-8-Links (4 bis 15 Paare), `ESC 7 ESC[r ESC 8` beim Start, `CSI > 4 m` (XTMODKEYS), im Vollbild `?1049h`, `?1000h ?1002h ?1003h ?1006h`, `?25l`; beim Beenden alles zurück, dazu `ESC ( B` und SI.

### Antworten: `@xterm/headless` und Browser-Paket

`anfragen.mjs antworten`: 42 Anfragen, je in einem frischen Terminal nach etwas Text (Cursor in Zeile 2, Spalte 6) und `?2004h ?1004h`. **`@xterm/headless` und `@xterm/xterm` ohne `open()` antworten in allen 42 Fällen gleich**; beide teilen denselben `InputHandler`. Unterschiede gibt es nur mit `open()` (also in der Oberfläche von THub): Erst `open()` legt den `ThemeService` an, der OSC 4/10/11/12 mit den Theme-Farben beantwortet; XTWINOPS 14/16 beantwortet die Oberfläche nur mit eingeschalteten `windowOptions` (THub: aus). Laut Quelltext antwortet sie dann mit `ESC]11;rgb:1414/1414/1717 ESC\` im Format `rgb:rrrr/gggg/bbbb`.

Der Spiegel nennt die Farben selbst über eigene OSC-Handler (`answerColors` in `lib.mjs`, im selben Format), mit den Werten aus `src/renderer/styles/tokens.css` und `terminalTheme()`:

| | dunkel | hell |
|---|---|---|
| OSC 10 Vordergrund (`--term-fg`) | `rgb:d4d4/d4d4/dcdc` | `rgb:2424/2424/2b2b` |
| OSC 11 Hintergrund (`--term-bg`) | `rgb:1414/1414/1717` | `rgb:ffff/ffff/ffff` |
| OSC 12 Cursor (`--accent`) | `rgb:f4f4/f4f4/f5f5` | `rgb:1818/1818/1b1b` |
| OSC 4;0–7 | `3a3a/3a3a/4343`, `f8f8/7171/7171`, `4a4a/dede/8080`, `fafa/cccc/1515`, `6060/a5a5/fafa`, `c0c0/8484/fcfc`, `2222/d3d3/eeee`, `d4d4/d4d4/dcdc` | `2424/2424/2b2b`, `c6c6/2828/2828`, `1a1a/7f7f/3737`, `9a9a/6767/0000`, `0505/5050/aeae`, `8282/5050/dfdf`, `0e0e/7474/9090`, `2424/2424/2b2b` |
| OSC 4;8–15 | `6e6e/6e6e/7a7a`, 9–14 wie 1–6, `f4f4/f4f4/f5f5` | `8a8a/8a8a/9595`, 9–14 wie 1–6, `1111/1111/1414` |
| OSC 4;16–255 | Würfel 6×6×6 und Grautöne wie xterm.js (z.B. 196 = `rgb:ffff/0000/0000`) | gleich |

### Tabelle: Anfrage, wer stellt sie, Antworten, Unterdrücken

| Anfrage | wer stellt sie (gemessen) | beantwortet `@xterm/headless` sie | Antwort Browser-Paket | wie der Gast sie unterdrückt |
|---|---|---|---|---|
| DA1 `CSI c` | ConPTY beim Start jeder Shell; Claude beim Start | ja: `CSI ?1;2c` | gleich | `registerCsiHandler({ final: 'c' }, () => true)` |
| DA2 `CSI > c` | – | ja: `CSI >0;276;0c` | gleich | `{ prefix: '>', final: 'c' }` |
| DA3 `CSI = c` | – | nein | nein | vorsorglich `{ prefix: '=', final: 'c' }` |
| DSR 5, CPR (DSR 6) | – (Cursorabfragen der Shells beantwortet die ConPTY) | ja: `CSI 0n`, `CSI 2;6R` | gleich | `{ final: 'n' }` |
| DECXCPR `CSI ? 6 n`, weitere `CSI ? n` | – | ja: `CSI ?2;6R`; `?996n` nein | gleich | `{ prefix: '?', final: 'n' }` |
| DECRQM `CSI n $ p`, `CSI ? n $ p` | – | ja: `CSI ?n;v$y` (z.B. `?2026;2`, `?9001;0`) | gleich | `{ intermediates: '$', final: 'p' }` und `{ prefix: '?', intermediates: '$', final: 'p' }` |
| XTVERSION `CSI > 0 q` | Claude beim Start | nein | nein | – |
| kitty-Tastatur `CSI ? u` | Claude beim Start | nein | nein | – |
| `OSC 7501;?` | Claude beim Start | nein | nein | – |
| OSC 10/11/12 `;?` | – | nein | ohne `open()` nein; mit `open()` ja, aus dem Theme | `registerOscHandler(10/11/12, (d) => d.split(';').includes('?'))` |
| OSC 4 `;n;?` | – | nein | wie OSC 10 | `registerOscHandler(4, …)` wie oben; Setzen ohne `?` geht weiter |
| XTWINOPS 11, 13, 14, 16, 18, 19, 21 | – | nein (`windowOptions` aus) | nein; mit `open()` nur 14/16 und nur mit `windowOptions` | `{ final: 't' }`, nur für diese Nummern `true` |
| DECRQSS `DCS $ q … ST` | – | ja: `DCS 1$r0m ST` usw. | gleich | `registerDcsHandler({ intermediates: '$', final: 'q' }, () => true)` |
| XTGETTCAP, `OSC 52;c;?`, DECID `ESC Z`, ENQ, XTQMODKEYS | – | nein | nein | – |

### Ohne Antwort

`startzeit.mjs`, je dreimal ein kurzer Befehl bis zur Ausgabe von „bereit“:

| Programm | mit Antwort des Spiegels | ohne Antwort |
|---|---|---|
| cmd `/c echo` | 39 bis 53 ms | 3030 bis 3045 ms |
| Git Bash `-c echo` | 46 bis 67 ms | 3057 bis 3067 ms |
| PowerShell 7 `-Command` | 449 bis 546 ms | 3520 bis 3706 ms |
| Windows PowerShell `-Command` | 1794 bis 2505 ms | 4876 bis 5546 ms |

- Die ConPTY wartet ohne Antwort auf DA1 **3,0 s** und startet die Shell dann trotzdem; sonst ändert sich nichts.
- Claude: Eingabe bereit nach 1,8 bis 2,1 s mit Antwort, 5,0 bis 5,4 s ohne; die Differenz ist die Wartezeit der ConPTY. Die unbeantworteten eigenen Anfragen (XTVERSION, `?u`, OSC 7501, DA1) verzögerten die Eingabe nicht sichtbar; ohne Vollbild kam die nächste Ausgabe nach den Anfragen erst 1,75 s später statt nach 2 ms.

## Anfragen unterdrücken (Frage 3)

`anfragen.mjs unterdruecken` mit `suppressAnswers()` aus `lib.mjs` (nur `registerCsiHandler`, `registerOscHandler`, `registerDcsHandler`):

- **Keine der 42 Anfragen** bekam danach eine Antwort, im Browser-Paket wie in `@xterm/headless`.
- **Echte Eingaben gehen weiter** (nach `?1h ?2004h ?1004h ?1000h ?1002h ?1003h ?1006h`): `input('a')` → `a`; `paste()` → `ESC[200~zwei\rZeilen ESC[201~`; Linksklick → `ESC[<0;5;3M`, `ESC[<0;5;3m`; Bewegung ohne Taste → `ESC[<35;11;6M`; Fokus rein/raus (Weg der Oberfläche, `_handleTextAreaFocus/Blur` ohne DOM nachgestellt) → `ESC[I`, `ESC[O`. Alle Modi stehen danach wie ohne Unterdrücken. Tastatur, Einfügen, Maus und Fokus laufen in xterm.js über `coreService.triggerDataEvent` und nie über den Parser; die Handler können sie nicht treffen.
- **Fokusmeldung beim Einschalten:** Das Browser-Paket meldet beim Einschalten von `?1004` sofort den aktuellen Fokus (`ESC[O`, mit Fokus `ESC[I`), `@xterm/headless` nicht. Baut sich eine Ansicht aus einem Bild mit `?1004h` auf, schickt sie also eine Fokusmeldung, ohne dass sich der Fokus geändert hat.
- **Mausmeldungen ohne `?1006`** gehen in xterm.js über `onBinary` (`ESC[M %#`), nicht über `onData`. THub hört heute nur auf `onData`; ohne Mauskodierung im Bild kämen Klicks beim Gast nie an. Programme, die die Maus ohne `?1006` einschalten, erreichen Klicks auch lokal heute nicht.
- **Der Spiegel** antwortet auf DA1, DA2, DSR, CPR, DECRQM und DECRQSS selbst, aus seinem eigenen Zustand; CPR stimmt, weil er die Ausgabe in Reihenfolge verarbeitet. Farben beantwortet er über `answerColors` (Werte oben). `@xterm/headless` muss dafür mit `allowProposedApi: true` laufen (sonst wirft `term.parser`).

## Grösse (Frage 4)

### An der richtigen Stelle

`groesse.mjs reihenfolge`: 30 Zeilen Text mit absoluten Positionen (Spalte 90, Zeile 9) bei 100×10, dann 60×10, dann „Ende“; Bezug: Text ganz verarbeitet, dann `resize`, dann „Ende“.

| Weg | headless | Browser-Paket |
|---|---|---|
| `write(A); resize(); write(B)` | anders: 2042 Zellen, Zeilenzahl, Cursor | ebenso anders |
| `write(A); write('', () => resize()); write(B)` | gleich wie Bezug | gleich wie Bezug |
| `write(A, () => resize()); write(B)` | gleich wie Bezug | gleich wie Bezug |

`resize()` wirkt sofort, auch wenn noch Ausgabe wartet; der Callback von `write` läuft genau zwischen zwei Stücken (WriteBuffer ruft ihn in derselben Schleife). Reiner Text ohne Positionen wäre durch den Reflow auch mit dem falschen Weg gleich geworden; erst Positionen machen den Unterschied sichtbar.

### Was `windowsPty: { backend: 'conpty' }` ändert

`groesse.mjs windowspty`, 50 Zeilen bei 80×20:

| Schritt | `windowsPty` conpty (THub) | ohne `windowsPty` | conpty mit `buildNumber` 19041 |
|---|---|---|---|
| Zeilen 20 → 10 | `baseY` 40, Cursor in Zeile 9 | gleich | gleich |
| Zeilen 10 → 20 | 10 neue leere Zeilen unten, `baseY` bleibt 40, Cursor bleibt in Zeile 9 | 10 Zeilen kommen aus dem Scrollback zurück, `baseY` 30, Cursor in Zeile 19 | wie conpty |
| Spalten 80 → 40 | Reflow, 10 Zeilen umbrochen | Reflow | **kein** Reflow |
| Spalten 40 → 80 | Reflow zurück | Reflow zurück | kein Reflow |

Ohne `buildNumber` ändert die Angabe nur das Vergrössern der Zeilenzahl: Sie passt zur ConPTY, die neue Zeilen unten anhängt. Mit einer Build-Nummer unter 21376 schaltete xterm.js den Reflow ab.

### Laufende Ausgabe: 200×50 → 120×30 → 200×50

`groesse.mjs aufnahmen`; pty und Spiegel wechseln gleichzeitig, der Spiegel an derselben Stelle der Ausgabe.

| Aufnahme | nach dem Wechsel | Bytes 1 s vorher / nachher | Spiegel = Browser-Paket | ohne `windowsPty`, Grösse 1/5/20 Stücke zu früh (am Ende und 1 s nach dem Wechsel) |
|---|---|---|---|---|
| PowerShell 7 | Ausgabe läuft nach 2 ms weiter, ConPTY passt die Zeilen an; alle 260 Zeilen genau einmal, keine doppelt | 3184 / 4208, 5744 / 6315 | gleich | gleich |
| Claude Vollbild | nach 9 bis 20 ms: Mausmodi neu, `ESC[2J`, ganzer Bildschirm neu | 600 / 2784, 620 / 5368 | gleich | gleich |
| Claude ohne Vollbild | nach 16 bis 34 ms: Claude löscht seinen Bereich Zeile für Zeile (`ESC[2K ESC[1B` …) und zeichnet neu, auch das Gespräch darüber; jede Zeile der Antwort am Ende genau einmal im Puffer | 728 / 3383, 588 / 3574 | gleich | gleich |
| less | nach 9 bis 28 ms: `ESC[H ESC[2J`, Seite neu | 6112 / 8972, 3189 / 6130 | gleich | gleich |

- **Spiegel und zweites Terminal bleiben gleich,** wenn beide die Grösse an derselben Stelle der Ausgabe ändern: in allen Bildern vor, zwischen und nach den Wechseln (Tabelle „Echte Aufnahmen“), mit Gast in `@xterm/headless` und im Browser-Paket.
- **Wie empfindlich die Stelle ist:** Bei diesen Programmen gar nicht messbar, weil sie innert 34 ms neu zeichnen und der Reflow umbrochenen Text angleicht. Bei absoluten Positionen ohne Neuzeichnen (synthetisch oben) macht sie den Unterschied.

## Erneut ausführen

Im Ordner `spikes/fernsteuerung/bild/` (nach `npm ci` im Wurzelordner und in `spikes/fernsteuerung/`), PowerShell:

- Aufnahmen: `foreach ($s in 'cmd','powershell','pwsh','gitbash-less','claude-vollbild','claude-normal') { node aufnahme.mjs $s; node aufnahme.mjs $s --antworten=keine }; node aufnahme.mjs claude-vollbild --antworten=spiegel+farben`
- Bild: `node bild.mjs alle` (Rest, Eigenschaften, Aufnahmen; rund 10 min)
- Anfragen: `node anfragen.mjs alle`
- Startzeit: `node startzeit.mjs 3`
- Grösse: `node groesse.mjs alle`
- Hilfen: `node zeige.mjs claude-normal 10500 14500` (Bildschirm zu Zeitpunkten), `node zeiten.mjs` (Zeiten ab dem Start)

Rohdaten und Auswertungen landen in `%TEMP%\thub-spike-fernsteuerung-bild` (`SPIKE_DIR` ändert den Ort).

## Folgen für den Plan

Abweichungen von Spezifikation und Tickets; alles nicht Genannte gilt.

1. **Eigener Serialisierer statt `@xterm/addon-serialize`** (Spezifikation „Spiegel und Bild“, Punkt „Bild“; Ticket 66, Punkt 5). Der Serialisierer von xterm.js verliert OSC-8-Links (macht sie zu unterstrichenem Text), Unterstreichungsart und -farbe, setzt vor `?1049h` die falsche Farbe und rechnet nach dem Verkleinern mit der alten Zeilenlänge. Ergänzungen von aussen beheben das nicht. Empfehlung: ein eigenes Modul in THub nach dem Vorbild von `StringSerializeHandler` (rund 400 Zeilen, MIT), das Links als OSC 8 schreibt, Unterstreichungsart und -farbe als SGR 4:x/58, überall `cols` nimmt und vor und nach `?1049h` die richtige Farbe setzt. Sonst gehört in die Spezifikation: „Links und Unterstreichungsart gehen im Bild verloren; Text mit Link erscheint unterstrichen“, und Ticket 68 (Ctrl+Klick auf OSC-8-Links beim Gast) gilt nur für Ausgabe nach dem Bild.
2. **Ergänzungen aus internen Feldern lesen statt verfolgen** (Spezifikation „Bild“: „der Spiegel merkt sich das selbst“; Ticket 66, Punkt 5). Verfolgen über Parser-Handler deckt Scrollbereich, gespeicherten Cursor, SO/SI, Tabstopps, Origin-Modus und die gespeicherte Farbe vor `?1049h` nicht ab und kennt nur, was seit dem Start des Spiegels kam. Beim Einschalten der Freigabe bei laufenden Shells liefert aber die Oberfläche den Stand; sie hat keine Verfolgung. Interne Felder gibt es in beiden Paketen gleich (`_core.coreService`, `_core.coreMouseService`, `_core.buffer`, `_core._bufferService.buffers`, `_core._charsetService`, `_core._inputHandler`, `_core._oscLinkService`). Liste der Ergänzungen: Tabelle „Eigenschaft, im Serialisierer, wie ergänzt“.
3. **Versionen fest** (Ticket 66, Punkt 3): Wegen der internen Felder `@xterm/xterm`, `@xterm/headless` (und, falls er bleibt, `@xterm/addon-serialize`) auf eine genaue Version setzen statt `^6.0.0`/`^0.14.0`, mit einem Test, der die benutzten internen Felder prüft und bei einem Update laut scheitert.
4. **`@xterm/headless` mit `allowProposedApi: true`** (Ticket 66, Punkt 3): Version 6.0.0 verlangt es schon für `buffer` und `parser`; ohne wirft der Serialisierer.
5. **Liste der Anfragen** (Ticket 66, Punkt 4 und Punkt 7; Spezifikation „Antworten an Programme“): die Tabelle oben. Gemessen braucht nur DA1 eine Antwort (ConPTY und Claude); Farben fragte niemand, die Spezifikation darf sie trotzdem behalten (billig, Werte oben). Unterdrücken in Oberfläche und Gast mit den Handlern aus `suppressAnswers()`.
6. **Fokusmeldung beim Aufbau aus dem Bild verwerfen** (Ticket 66, Punkt 7; Ticket 67): Das Browser-Paket meldet beim Einschalten von `?1004` sofort den Fokus. Eine Ansicht, die sich aus einem Bild aufbaut, darf diese Meldung nicht schicken; also `onData` während des Schreibens des Bilds verwerfen und danach den Fokus nur bei echten Wechseln melden.
7. **Mauskodierung ist Pflicht im Bild** (bestätigt die Spezifikation): ohne `?1006` gehen Klicks des Gasts über `onBinary` verloren. Ticket 66, Akzeptanzkriterium „Mausmeldung mit Kodierung“, passt; dazu ein Test, dass der Gast nach einem Bild von Claude im Vollbild SGR-Mausmeldungen über `onData` schickt.
8. **Angefangener Rest** (Spezifikation „Bild“, Ticket 66 Punkt 5): Plan gilt, mit zwei Präzisierungen: Steuerzeichen, die xterm.js mitten in ESC/CSI schon ausgeführt hat, gehören nicht in den Rest, und ein hohes Surrogat am Ende gehört dazu. UTF-8 ist nur nötig, wenn Bytes statt Text übertragen werden. `incompleteTail()` aus `lib.mjs` taugt als Vorlage samt Testfällen. Das Akzeptanzkriterium „mitten in einem breiten Zeichen“ (Ticket 66) besser „mitten in einem Zeichen aus zwei UTF-16-Teilen“.
9. **Grösse:** Plan gilt (`write('', …)` für Spiegel und Gast; Ticket 66, Punkt 3 und 7). Ergänzung für Ticket 66, Punkt 7: Der Gast setzt Spalten und Zeilen des Bilds, bevor er das Bild schreibt. Die eigene Oberfläche ändert ihre Grösse heute mit `fit()` sofort; das hat in den Messungen keinen bleibenden Unterschied gemacht, die Spezifikation verlangt aber auch dort `write('', …)` („gilt überall erst, nachdem alle frühere Ausgabe verarbeitet ist“), und das bleibt richtig.
10. **Startzeit** (Ticket 66, Akzeptanz „Ein Tab startet mit Freigabe nicht langsamer als ohne“): passt, solange der Spiegel vor dem Startauftrag steht und DA1 sofort beantwortet (gemessen 1 bis 12 ms); antwortet niemand, kostet jeder Start 3,0 s.

## Grenzen

- Gemessen in Node 24 statt in Electron; dieselben Pakete wie THub, aber nicht im Hauptprozess der App. Das Browser-Paket lief ohne `open()`; was nur mit DOM geht (Farbantworten aus dem Theme, Tastaturereignisse, echter Fokus), steht aus dem Quelltext oder ist nachgestellt.
- Claude lief mit fest eingestelltem Design „dark“ und ohne Werkzeuge; mit „auto“ oder anderen Einstellungen fragt es vielleicht nach Farben. Die Antworten kamen vom nachgemachten Server, nicht von der echten API.
- Die ConPTY von Windows (`useConptyDll: false`) ist nicht gemessen; THub nimmt sie nur, wenn die mitgelieferte nicht startet.
- Je Aufnahme ein Lauf; die Startzeiten schwanken auf dem belasteten Rechner (PowerShell 1,8 bis 2,5 s).
- Ein eigener Serialisierer ist nicht gebaut, nur die Ergänzungen um den bestehenden (`makeImage` in `lib.mjs`).
