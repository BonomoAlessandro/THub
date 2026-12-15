# Spike: Fernsteuerung ohne Cloudflare-Konto (Ticket 59)

> Vorprüfung zur Spezifikation [Fernsteuerung zwischen Rechnern](../specs/fernsteuerung.md), gemessen am 2026-12-09. Fünf Teile liefen parallel, jeder mit eigenen Skripten unter [`spikes/fernsteuerung/`](../../spikes/fernsteuerung). Diese Datei fasst zusammen und hält die Entscheidungen fest; Einzelheiten, Rohzahlen und alle Fälle stehen in den Befund-Dateien der Teile:
>
> - [Bild, Anfragen an das Terminal, Grösse](../../spikes/fernsteuerung/befunde-bild.md)
> - [Gebremste Oberfläche und Kosten des Spiegels](../../spikes/fernsteuerung/befunde-kosten.md)
> - [Nachrichten, gemischter Tag, Maus](../../spikes/fernsteuerung/befunde-nachrichten.md)
> - [Verschlüsselung, Vermittler, Echo](../../spikes/fernsteuerung/befunde-vermittler.md)
> - [`WebSocket` aus `net`](../../spikes/fernsteuerung/befunde-websocket.md)

## Ergebnis in Kürze

- **Der Plan trägt.** Spiegel im Hauptprozess, Noise KK mit `node:crypto`, ein Vermittler als Durable Object mit Hibernation und die Verbindung über Chromium funktionieren. Das Echo über den ganzen Weg kostet lokal 3 bis 4 ms; den Rest macht später das Netz.
- **Drei Abweichungen:**
  - **Bild:** Der Serialisierer von xterm.js reicht nicht. THub bekommt einen eigenen, abgeleitet von dem in xterm.js.
  - **Bündeln:** Nur noch das Echo nach einer Eingabe geht sofort; das spart rund 30 % der Nachrichten.
  - **Verbindung:** Den Grund einer Ablehnung liest THub mit `fetch` derselben Session, und es gibt Obergrenzen für Rückstau und Wartezeiten.
- **Dazu Präzisierungen** für Vermittler, Spiegel und Port Vermittler-Verbindung, unten unter „Entscheidungen“.

## Versionen

| Was | Version |
|---|---|
| THub | 0.9.1, Zweig `fernsteuerung` |
| Electron | 45.4.1 (Chromium 156.0.8078.100, Node 24.22.3, BoringSSL) |
| Node | 24.22.1 |
| xterm.js | `@xterm/xterm` 6.0.0, `@xterm/headless` 6.0.0, `@xterm/addon-serialize` 0.14.0 |
| node-pty | 1.1.0 mit der mitgelieferten ConPTY (`useConptyDll: true`) wie in THub |
| Claude Code | 2.1.340, nur gegen einen nachgemachten API-Server |
| `miniflare` / `workerd` | 4.20260730.0 / 1.20260730.1, `compatibilityDate` 2026-07-01, ohne Cloudflare-Konto |
| Windows | 11 Pro 10.0.26300 |

Die Teile liefen gleichzeitig auf einem Rechner (Intel i7-12800H, 64 GB). Zeiten streuen deshalb zwischen Läufen; die Befund-Dateien nennen beide Läufe, wo es zwei gab.

## Aufbau

- **Skripte** in `spikes/fernsteuerung/<Teil>/`, Pakete in `spikes/fernsteuerung/package.json` (`@xterm/headless`, `@xterm/addon-serialize`, `miniflare`); node-pty und `@xterm/xterm` aus dem Wurzelordner. THub selbst bekam kein neues Paket.
- **Claude** lief wie in den Spikes zu den Tickets 49 und 52: eigenes `CLAUDE_CONFIG_DIR`, `HOME` und `USERPROFILE` im Temp-Ordner, Platzhalter-Schlüssel, `ANTHROPIC_BASE_URL` auf einen nachgemachten API-Server, harte Zeitgrenze je Lauf. Keine Anfrage erreichte die echte API.
- **Shells:** PowerShell nur mit `-NoProfile` und eigenem `APPDATA`/`USERPROFILE`.
- **Test-Apps** (gebremste Oberfläche): `THUB_TEST_HIDDEN=1`, eigenes `THUB_TEST_DATA_DIR`, zufällige Debug-Ports; minimiert mit `ShowWindowAsync(SW_SHOWMINNOACTIVE)` nur das eigene Fenster.
- **Vermittler** nur in `miniflare` auf `127.0.0.1`. **Kein Cloudflare:** kein Konto, keine API.
  - Ein Nebenbefund dazu: `miniflare` holt ohne `cf: false` beim Start von sich aus die Angaben zu `request.cf` (Standort, Anbieter) bei Cloudflare und legt sie unter `.wrangler/` ab. Das ist im Spike inzwischen abgeschaltet, und `.wrangler/` steht in `.gitignore`.
- **Rohdaten** liegen in `%TEMP%`, nicht im Repository. Eingecheckt sind Skripte, Befunde, die redigierten Aufnahmen in `spikes/fernsteuerung/samples/`, die Ergebnisse des Teils WebSocket und die Testvektoren für Noise.

## Antworten

### Bild

- **Verfahren:** Sechs echte Aufnahmen liefen durch einen Spiegel (`@xterm/headless`): cmd, beide PowerShell, `less`, Claude mit und ohne Vollbild, auch mit Grössenwechseln. An 156 Stellen mitten in der Ausgabe entstand ein Bild, ein zweites Terminal baute sich daraus auf und bekam den Rest.
- **Ergebnis:** Mit Ergänzungen und angefangenem Rest war es in 135 von 156 Fällen am Ende gleich (Zellen samt Farben und Attributen, Cursor, Modi, aktiver Puffer, Scrollback). Die übrigen 21, alle Claude ohne Vollbild, unterscheiden sich nur in OSC-8-Links.
- **Fehler des Serialisierers von xterm.js:**
  - Links werden zu durchgehend unterstrichenem Text, und nach einem offenen Link bleibt alles unterstrichen.
  - Unterstreichungsart und -farbe gehen verloren.
  - Vor `?1049h` setzt er die falsche Farbe; nach dem Ende von Claude oder `less` erscheint Text falsch gefärbt.
  - Nach dem Verkleinern rechnet er im Vollbild-Puffer mit der alten Zeilenlänge.
- **Was im Moment des Bilds fehlt:** vor allem der versteckte Cursor (Claude in 26 bzw. 27 von 27 Bildern) und bei Claude im Vollbild die Mauskodierung `?1006` (26 von 27). Ohne `?1006` meldet xterm.js Klicks über `onBinary`, und darauf hört THub nicht: Klicks des Gasts gingen still verloren.
- **Angefangener Rest:** Eine Zustandsmaschine nach der Tabelle des Parsers von xterm.js (`incompleteTail()` in `bild/lib.mjs`) stimmte in 5044 zufälligen Schnitten mit dem internen Zustand von xterm.js überein. Stücke von node-pty enden selten mitten in einer Sequenz (6 von 11'001), nie mitten in einem Zeichen.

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


### Anfragen an das Terminal

- **Wer fragt:**
  - Die mitgelieferte ConPTY fragt bei jedem Start DA1 und startet die Shell erst nach der Antwort; ohne Antwort 3,0 s später.
  - Claude fragt beim Start XTVERSION, `CSI ? u`, `OSC 7501;?` und DA1, im Betrieb nichts.
  - cmd, beide PowerShell und Git Bash fragen nichts; ihre Fragen über die Konsolen-API beantwortet die ConPTY selbst.
  - Farben fragte niemand.
- **Wer antwortet:** `@xterm/headless` beantwortet DA1, DA2, DSR, DECRQM und DECRQSS selbst, genau wie das Browser-Paket ohne `open()` (42 von 42 Fällen gleich). Farben beantwortet erst die Oberfläche mit `open()`; der Spiegel nennt sie über eigene OSC-Handler im selben Format, mit den Werten der Design-Variablen.
- **Unterdrücken:** Über `parser.registerCsiHandler`, `registerOscHandler` und `registerDcsHandler` bleiben alle 42 Anfragen ohne Antwort, während Tastatur, Einfügen, Mausmeldungen und Fokus unverändert kommen. Das Browser-Paket meldet aber beim Einschalten von `?1004` sofort den Fokus, also auch beim Aufbau aus einem Bild.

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


### Grösse

- `write('', () => resize(…))` setzt die neue Grösse genau an die Stelle der Ausgabe; ein direktes `resize()` zieht sie vor.
- Spiegel und Gast blieben bei 200×50 → 120×30 → 200×50 während laufender Ausgabe in allen Bildern gleich, mit Claude (mit und ohne Vollbild), PowerShell und `less`. Claude, `less` und die ConPTY zeichnen 2 bis 34 ms nach dem Wechsel neu.
- `windowsPty: { backend: 'conpty' }` ändert nur das Vergrössern der Zeilenzahl (leere Zeilen unten statt Zeilen aus dem Scrollback).
- `@xterm/headless` 6.0.0 verlangt `allowProposedApi: true` schon für `buffer` und `parser`.

### Gebremste Oberfläche

Zeit von `requestHistory` bis `saveHistory` in der Test-App:

| Zustand der Oberfläche | ohne Rückstand | nach 64 KB | nach 1 MB |
|---|---|---|---|
| sichtbar | 5 ms | 142 ms | 137 ms |
| minimiert 1 min, ohne Vorgeschichte | 0,5 s | 9,1 min (erst nach dem Wiederherstellen) | 113 ms in einem anderen Lauf |
| minimiert 10 min, ohne Vorgeschichte | 14 ms | 38 ms | 130 ms |
| minimiert 1 min, nachdem die Seite schon gerechnet hatte | 1,5 s | 8,8 s | 24,5 min (erst nach dem Wiederherstellen) |
| minimiert, mit laufender Ausgabe von rund 20 KB/s | keine Antwort in 9 bzw. 18 min | – | – |
| verdeckt wie im Testmodus | 23 ms | 25 s | keine Antwort in 31 min |

- Minimiert meldet die Seite sofort `hidden`. Hat sie im Hintergrund schon gerechnet, bekommt sie nur noch 0,1 bis 1,2 % eines Kerns. Wann sie antwortet, lässt sich nicht vorhersagen. Damit ist belegt, warum Bild und Antworten aus einem Spiegel im Hauptprozess kommen müssen.
- `setBackgroundThrottling(false)` löst die Bremse sofort (Antwort 0,54 s danach), aber die minimierte Seite meldet dann `visible`.
- Verdeckte Test-Apps starten ihre Shell 25 bis über 30 s verzögert; mit `--disable-features=CalculateNativeWinOcclusion` nicht.

### Kosten des Spiegels

- 4,0 bis 4,5 MB pro gefülltem Terminal (200×50, 1000 Zeilen), 20 Stück 80 bis 90 MB; in Ruhe keine Prozessorzeit.
- Durchsatz 14 bis 29 MB/s. Die ConPTY liefert höchstens rund 0,5 MB/s; ein Tab mit voller Ausgabe kostet den Spiegel also 2 bis 4 % eines Kerns.
- Ein Bild aus 1000 Zeilen: Serialisieren 6 bis 64 ms, roh 187 bis 632 KB, mit `deflateRawSync` Stufe 1 57 bis 165 KB in 1,4 bis 8 ms. Stufe 6 spart nur 15 bis 20 % mehr und braucht drei- bis siebenmal so lang.
- **Überlauf:** `write` wirft ab 50'003'968 Zeichen, und danach verarbeitet xterm.js die angenommenen 50 MB trotzdem (2 bis 3 s Prozessorzeit); `reset()` und `dispose()` halten das nicht an. Mit Rückruf als Flusskontrolle (höchstens 1 MB bei xterm.js, eigene Liste bis 8 MB) gab es keinen Fehler und rund 4 MB Speicher.

### Nachrichten

- **Prüfstück:** Claude zeichnet beim Arbeiten ohne Pause, 7,2 Stücke pro Sekunde, rund 600 B/s, längste Lücke 0,55 s, mit und ohne Vollbild fast gleich. Vier Aufnahmen liegen gepackt in [`spikes/fernsteuerung/samples/`](../../spikes/fernsteuerung/samples) (je rund 700 KB entpackt), durchgelesen und ohne Benutzer, Pfade, E-Mail-Adressen, Kennungen oder Schlüssel. Sie sind das Prüfstück für Ticket 71.
- **Pro Stunde** mit einer durchgehend sichtbaren, ständig zeichnenden Session:

| Regel | Nachrichten mit Ausgabe | insgesamt mit Bestätigungen und Lebenszeichen | Sparstufe (1 s) |
|---|---|---|---|
| Plan der Spezifikation (sofort nach Ruhe, 100 ms nach einer Eingabe, sonst 250 ms) | 14'292 | 15'132 | 3'606 / 4'452 |
| nur das Echo sofort, sonst 250 ms (Entscheidung) | 9'924 | 10'746 | 3'450 / 4'260 |
| nur das Echo sofort, sonst 500 ms | 7'206 | 8'052 | – |

- **Tasten:** Eine Taste in Claude ergibt ein Stück mit rund 45 Bytes nach 3 bis 4 ms, also zwei Nachrichten pro Taste. Claude in Ruhe gibt nichts aus.
- **Gemischter Tag** aus Ticket 71 (4 h Prüfstück, eine halbe Stunde Maus, 10'000 Tasten über 2 h, Rest Ruhe): 90'338 Nachrichten nach Plan, 72'772 mit „nur das Echo sofort“ samt Sparstufe.
- **Tippen, während Claude zeichnet:** 48'815 Nachrichten pro Stunde nach Plan, weil das 100-ms-Fenster nach jeder Taste dauernd offen ist; mit „nur das Echo sofort“ 33'389, in der Sparstufe 30'413.
- **Maus:** Claude im Vollbild lässt sich jede Bewegung melden (`?1003h`), reagiert aber nur über Links. Eine Minute mit 60 Hz ergab 3'385 Bewegungen und 19 Ausgabe-Stücke. Gedrosselt auf 250 ms schickt der Gast 240 Nachrichten pro Minute.
- **Bytes:** roh 2,2 MB pro Stunde. Einzeln komprimiert ab 512 Bytes trifft es nur 1,4 % der Nachrichten; die Bytes sind nicht das Limit.

### Verschlüsselung

- `Noise_KK_25519_AESGCM_SHA256` mit `node:crypto` allein (rund 200 Zeilen) besteht alle 42 Prüfungen der drei veröffentlichten Vektoren für genau diese Kombination, in Node 24 und in Electron 45.4.1 als Node. Quellen: cacophony (Unlicense), snow (Apache-2.0 oder MIT), noise-c (MIT); abgelegt samt Lizenzen in `spikes/fernsteuerung/vermittler/vektoren-kk.json`.
- Veränderte, vertauschte, wiederholte und ausgelassene Nachrichten, ein falscher Schlüssel und ein anderer Prologue werden abgelehnt. `crypto.hkdfSync` mit dem Salz `ck` und leerer info ist die HKDF von Noise.
- Aufwand in Electron: 64 KB ver- bzw. entschlüsseln 71 bzw. 76 µs, Handshake beider Seiten 0,55 ms.
- Ed25519: in Node unterschrieben, im Worker mit `crypto.subtle.verify('Ed25519', …)` geprüft; Zugangsschlüssel mit `crypto.subtle.timingSafeEqual`.

### Vermittler

- Anmeldung über Kopfzeilen, Weiterleiten mit eingesetztem Absender, Anwesenheit und das Lebenszeichen über `setWebSocketAutoResponse` funktionieren.
- **Ruhen:** Verbindungen, Tags und `serializeAttachment` überstehen es. Auslösen lässt es sich lokal mit `Miniflare#unsafeEvictDurableObject(…, { webSockets: 'hibernate' })`, beobachten über einen Zähler im Konstruktor. Von selbst ruht das Durable Object nach 8 bis 13 s ohne Nachricht, auch wenn Lebenszeichen kommen. Variablen auf Modulebene überleben lokal; ob das Programm dort Zustand hält, kann kein lokaler Test zeigen.
- `getWebSocketAutoResponseTimestamp` ist `null` vor dem ersten Lebenszeichen, danach auf 1 bis 2 ms genau, auch über das Ruhen hinweg. Der Alarm läuft (10 bis 28 ms spät) und weckt ein ruhendes Durable Object.
- **Verschwundene Gegenseite:** Ein hart beendeter Prozess endet lokal nur in `webSocketError`, nicht in `webSocketClose`. Eine verstummte Verbindung bleibt nach `close()` in `getWebSockets()`, bis TCP abbricht; `ws.send` an sie wirft nie.
- **Speicher im Weg eines Pakets:** Ein Zähler pro Paket verdoppelte die Zeit durch den Vermittler (2,4 auf 4,8 bis 5,1 ms), weil die Ausgabe-Sperre jedes Paket bis zur Bestätigung des Schreibens hält.
- **Ablehnung:** Beim WebSocket-Aufbau wie bei einer gewöhnlichen Anfrage kommen Status und JSON des Workers beim Client an. Eine ungefangene Ausnahme liefert in `miniflare` 500 mit dem Stack als Text.
- Pakete bis 32 MiB gehen durch; 4 MiB brauchten lokal rund 0,23 s und halten alles dahinter auf derselben Verbindung auf.

### Echo

Von der Taste beim Gast bis zum Zeichen zurück beim Gast, über Vermittler, Gastgeber, ConPTY und Shell, verschlüsselt, je 120 Tasten, Median / 95. Perzentil in ms:

| künstliche Verzögerung je Richtung | cmd | PowerShell 7 |
|---|---|---|
| keine | 2,7 / 4,4 | 3,7 / 53,6 |
| 50 ms | 103,4 / 104,3 | 105,0 / 108,3 |
| 150 ms | 304,3 / 311,1 | 305,3 / 315,6 |

ConPTY und Shell allein brauchen im Median 0,4 bis 1,2 ms (cmd) bzw. 1,2 bis 3,5 ms (PowerShell); die Ausreisser von PowerShell kommen aus PSReadLine. Vermittler, beide WebSocket-Strecken und die Verschlüsselung kosten zusammen 2 bis 4 ms. Für eine direkte Verbindung gibt es aus diesen Zahlen keinen Grund.

### `WebSocket` aus `net`

- **Ablehnung:** Das Ereignis `error` ist leer. Das folgende `close` (immer 1006) trägt im `reason` den Text von Chromium mit dem Status, etwa „Unexpected response code: 429“, oder eine Kennung wie `net::ERR_CONNECTION_REFUSED`; bei 401 nur „HTTP Authentication failed“, ohne Zahl. Den Text der Antwort gibt es nie. Ein `fetch` mit denselben Kopfzeilen liefert Status, Kopfzeilen und Text vollständig. Antwortet der Server auf den Aufbau nie, gibt Chromium erst nach 240 s auf.
- **Kopfzeilen:** Eigene kommen unverändert an, auch 8 KB und `Authorization`. Chromium setzt `Origin`, `User-Agent` (mit App-Name), `Accept-Language` und bietet immer `permessage-deflate` an; `Origin` in `headers` wird übergangen. Cookies nur mit `useSessionCookies`.
- **Rückstau:** `bufferedAmount` zählt nur, was Electron noch nicht an den Netzwerk-Dienst von Chromium gegeben hat; rund 128 KiB je `send()` und 320 KiB Puffer dahinter sieht man nicht. Es gibt keine Grenze (611 MiB angenommen, der Hauptprozess wuchs entsprechend) und kein Ereignis beim Leerlaufen.
- **Getrennt:** FIN oder RST ohne Close-Frame melden sich nach 1 bis 2 ms als `close` 1006. Eine verstummte Verbindung meldet in 300 s nichts; Chromium schickt keine Pings. `close()` gegen eine stumme Gegenseite endet erst nach 60 s, mit vollem Sendepuffer auch in 90 s nicht.
- **Proxy:** `session.setProxy` gilt für `WebSocket` (immer über CONNECT) und für `fetch` derselben Session, nicht für `net.fetch`. `<-loopback>` hebt die Ausnahme für den eigenen Rechner auf. Fehler: `ERR_TUNNEL_CONNECTION_FAILED`, „Proxy authentication failed“ (kein Ereignis `login`), `ERR_PROXY_CONNECTION_FAILED`.
- **Vor `ready`** werfen `net.WebSocket` und `net.fetch`. Beim Beenden schickt Electron sofort einen Close-Frame 1001.
- **Ungeklärt:** Zweimal, vermutlich dreimal erreichte in einem frischen Electron-Prozess keine Verbindung den Server, ohne jedes Ereignis, einmal 100 s lang, bei stark belastetem Rechner. In sechs Kontrollläufen trat es nicht auf. Die Zeitgrenze für den Aufbau (unten) fängt es ab.

## Entscheidungen

Die Spezifikation und die Tickets 62 bis 72 sind entsprechend angepasst. Was hier nicht steht, gilt wie geplant.

1. **Eigener Serialisierer** statt `@xterm/addon-serialize` für das Bild, abgeleitet vom `StringSerializeHandler` in xterm.js (MIT): Er schreibt OSC-8-Links als Links, Unterstreichungsart und -farbe, rechnet überall mit den Spalten des Terminals und setzt vor und nach `?1049h` die richtige Farbe. Die Ergänzungen der Tabelle oben liest er aus dem Terminal, auch aus internen Feldern, statt sie mitzuverfolgen. So taugt er auch für den Stand, den die Oberfläche beim Einschalten der Freigabe liefert. Dazu `@xterm/xterm` und `@xterm/headless` auf genau eine Version und ein Test, der die benutzten internen Felder prüft und bei einem Update laut scheitert. (Ticket 66)
2. **Antworten an Programme:** Der Spiegel beantwortet DA1 und alles, was `@xterm/headless` selbst beantwortet, dazu Farben über eigene OSC-Handler; alle Ansichten unterdrücken mit den Handlern aus der Tabelle. Eine Ansicht, die sich aus einem Bild aufbaut, verwirft die Fokusmeldung, die das Einschalten von `?1004` auslöst. (Ticket 66, 67)
3. **Stand beim Einschalten der Freigabe:** Für die Abfrage bei der Oberfläche löst der Hauptprozess deren Bremse höchstens 5 Sekunden lang und setzt sie danach wieder; solange übergeht der Kern ihre Meldung `windowVisible`. Dauerhaft gelöst wird die Bremse nie. (Ticket 66)
4. **Flusskontrolle statt Abfangen:** Der Spiegel schreibt in Stücken bis 64 KB mit Rückruf, hält höchstens 1 MB bei xterm.js und den Rest in einer eigenen Liste. Wächst sie über 8 MB, verwirft er sie und beginnt mit einem neuen Terminal; Gäste bekommen ein neues Bild. (Ticket 66)
5. **Verlauf aus dem Spiegel:** Solange ein Tab einen Spiegel hat, liefert der Spiegel den Verlauf zum Sichern, regelmässig und beim Schliessen; sonst wie heute die Oberfläche. (Ticket 66)
6. **Bündeln:** Nur die erste Ausgabe nach einer Eingabe geht sofort; sonst sammelt Ausgabe höchstens 250 ms. „Sofort nach Ruhe“ und das 100-ms-Fenster nach einer Eingabe entfallen. Mausbewegungen in der Sparstufe höchstens jede Sekunde. Neue Ziele: höchstens 10'000 Nachrichten mit Ausgabe und 10'900 insgesamt pro Stunde, in der Sparstufe 3'600 und 4'500; der gemischte Tag unter 80'000. (Spezifikation „Übertragung und Limit“, Ticket 71)
7. **Komprimieren** mit `deflateRaw` Stufe 1; die entpackte Grösse ist auf 16 MiB begrenzt. (Ticket 71)
8. **Vermittler:**
   - Im Weg eines Pakets und einer Meldung zur Anwesenheit schreibt das Durable Object nichts in seinen Speicher.
   - `webSocketError` gilt wie `webSocketClose` als Trennung.
   - Eine verstummte Verbindung, die er getrennt hat, vermerkt er an ihr selbst und übergeht sie überall.
   - Unterschrieben werden Host samt Port und Pfad, ohne Schema.
   - Das Lebenszeichen ist genau ein fester Text und nie Teil eines Pakets.
   - Der Worker fängt alle eigenen Fehler und antwortet als JSON mit einer eigenen Kennzeichnung; was keine trägt, gilt als Fehler oder Proxy.
   - Er handelt `permessage-deflate` nicht aus.
   - Die Prüfung des Ruhens in Teststelle 3 ist Pflicht.
   - `miniflare` läuft dort mit `cf: false`.
   - (Ticket 62, 64)
9. **Port Vermittler-Verbindung:**
   - Den Grund einer Ablehnung liest er zuerst aus dem `reason` (nur über Muster) und dann mit `fetch` derselben Session, die ihm hineingereicht wird, nicht mit `net.fetch`.
   - Zeitgrenzen: 20 s für den Aufbau, eigene für den `fetch`.
   - Auf `close` wartet er nie: Eine aufgegebene Verbindung gilt sofort als beendet, ihre späteren Ereignisse übergeht er.
   - Ab 1 MiB in `bufferedAmount` sendet er keine Ausgabe mehr, ab 8 MiB gibt er die Verbindung auf; er fragt `bufferedAmount` ab, weil es kein Ereignis gibt.
   - Proxy-Fehler sind ein eigener Grund.
   - Close-Codes nur 1000 und 3000 bis 4999.
   - Er entsteht erst nach `app.whenReady()`.
   - (Ticket 62)
10. **Tests:** „Die Oberfläche antwortet nicht“ erzwingt ein nachgemachter Renderer im Kern-Test, nicht ein minimiertes Fenster. Zwei Test-Apps für Prüfungen über CDP starten mit `--disable-features=CalculateNativeWinOcclusion`, sonst startet ihre Shell erst nach 25 bis 30 s. (README der Tickets, Ticket 66)
11. **Noch offen für Ticket 72:**
   - ob Alarme auf das Tageslimit zählen (bei zwei dauernd verbundenen Rechnern 720 pro Tag);
   - echte Netze und Schlaf;
   - Proxys mit NTLM, Kerberos oder eigener Prüfung der Verbindung; eine Proxy-Anmeldung mit Basic geht nicht (kein Ereignis `login`) und gehört ins Handbuch.

## Nebenbefunde ausserhalb der Fernsteuerung

- **Mausklicks ohne SGR:** Programme, die die Maus ohne `?1006` einschalten, bekommen auch heute in THub keine Klicks, weil THub die Meldungen über `onBinary` nicht weiterleitet. Claude ist nicht betroffen, es schaltet `?1006` ein.
- **Sicherung des Verlaufs bei minimierter THub:** Gerät die minimierte oder verdeckte Oberfläche mit der Ausgabe in Rückstand, fällt die regelmässige Sicherung des Verlaufs schon heute für unbestimmte Zeit aus (gemessen bis 31 Minuten). Mit Freigabe behebt das Entscheidung 5; ohne Freigabe bleibt es.

## Offen bis zum Probelauf (Ticket 72)

Der Probelauf mit echtem Cloudflare (Ticket 72, Punkt 1) lief am 2026-12-14: Der Nutzer richtete aus der Entwicklungs-THub einen Vermittler in einem neuen, kostenlosen Konto ein und gab den Schlüssel selbst in THub ein; ein Agent wertete aus. Netz mit eigenem DNS-Server im LAN, kein Proxy. Danach koppelte der Nutzer die Entwicklungs-THub und die installierte THub auf demselben Rechner über diesen Vermittler. Die Antworten stehen hier ohne Adresse, Kontokennung oder Schlüssel. Was abwich, ist mit Test behoben (Ticket 72, „Probelauf mit echtem Cloudflare“). Den Tagesvergleich der Zählung mit Cloudflare (F4, F34) und die Messungen aus Punkt 2 gab es nicht; diese Fragen sind **weiter offen**. Die Schritte von Hand stehen in [docs/abnahme.md](../abnahme.md) unter „Fernsteuerung“.

| Frage | Stand | Wo es in THub hängt | Abnahme |
|---|---|---|---|
| Reichen die angefragten Berechtigungen (`workers_scripts` bearbeiten, `account_settings` lesen) für das Auflisten der Konten? Die Doku nennt für das Auflisten keine. | **beantwortet:** reicht. Das Formular kam mit dem Namen „THub“ ausgefüllt; der Schlüssel durfte die Konten auflisten, eine Kontokennung war nicht nötig. | Ausweg von Hand bleibt: Kontokennung eingeben | F1 |
| Lässt sich die `workers.dev`-Adresse in einem ganz neuen Konto über die API anlegen? | **beantwortet:** geht. THub bot im neuen Konto „Anlegen“ an (die Annahme, dass `GET …/workers/subdomain` ohne Adresse 404 liefert, stimmt also) und legte sie an. | Ausweg von Hand bleibt: „Bei Cloudflare öffnen“, dann „Weiter“ | F1 |
| Wie lange dauert es vom ersten Hochladen bis zur ersten Antwort des Vermittlers, und reichen die zwei Minuten, die THub wartet? | **beantwortet:** Nein. Nach dem ersten Hochladen (Migration `v1`) meldete THub nach zwei Minuten „Vermittler antwortet nicht“. Die Adresse des Vermittlers (unter der frisch angelegten `workers.dev`-Adresse) hatte beim öffentlichen Resolver von Cloudflare nach rund 7 Minuten A- und AAAA-Einträge, mit Aussetzern (NXDOMAIN, SERVFAIL) bis rund 23 Minuten nach dem Hochladen. Der DNS-Server des lokalen Netzes lieferte NXDOMAIN bis rund 30 Minuten nach dem Hochladen: negatives Caching, ausgelöst durch die frühen Fragen von THub (alle 3 s ab Sekunde 0); das SOA von `workers.dev` nennt 1800 s. `workers.dev` selbst löste normal auf. Danach antwortete der Vermittler sofort. „Erneut hochladen …“ (gleicher Name, Migration keine) war nach 4 s wieder eingerichtet. **Behoben:** Warten bis 45 Minuten ohne Cloudflare-Schlüssel, erst DNS über HTTPS, gespeichert über einen Neustart. | `relayWait.ts`, `relaySetup.ts` | F1, F2 |
| Zählt das Gratis-Limit WebSocket-Nachrichten einzeln oder 20 eingehende als eine Anfrage, wie bei der Abrechnung? Zählen die Lebenszeichen, die Cloudflare selbst beantwortet? | **weiter offen** (kein Tagesvergleich mit Cloudflare) | nur `DAILY_MESSAGE_LIMIT` bzw. die Zählung in `remoteUsage.ts` ändern | F4, F34 |
| Zählen die Alarme des Durable Object mit (bei zwei dauernd verbundenen Rechnern rund 720 pro Tag)? | **weiter offen** | Abstand des Alarms in `protocol.ts` | F4 |
| Ruht das Durable Object bei Cloudflare wie in `miniflare`, und bleiben die Verbindungen dabei offen? | **weiter offen** | `worker.ts` | F5 |
| Wie sieht die Ablehnung beim Erreichen des Tageslimits wirklich aus (Status, „error code: 1027“ oder ein Fehler des Durable Object mit „free tier“, „exceeded allowed“, „daily limit“), und was geschieht mit bestehenden Verbindungen? Nur aus der Doku und, falls es im Alltag passiert; das Limit nicht absichtlich ausschöpfen. | **weiter offen** (das Limit wurde nicht erreicht) | `isCloudflareDailyLimit` in `relayConnection.ts`, Erkennung im Worker | F6 |
| Gelingt der Aufbau mit Chromium bei Cloudflare trotz `Sec-WebSocket-Extensions: none` in der Antwort des Durable Object, ohne `permessage-deflate` (Ticket 62)? | **beantwortet:** gelingt; zwei THub verbanden sich über den echten Vermittler und koppelten sich (Prüfzahl gleich). | `worker.ts` | F1, F9 |
| Antworten der API, die die Doku nicht belegt (Ticket 63): `GET …/workers/subdomain` ohne Adresse (THub nimmt 404 oder eine leere Antwort als „keine“), die Codes eines ungültigen Schlüssels (401, 1000, 6111, 6003), ob die als „deprecated“ markierten Aufrufe für Worker noch gehen, und `session.fetch` von Electron mit einem `PUT` aus Bytes. | **beantwortet bis auf die Codes:** Ohne Adresse bot THub „Anlegen“ an; Hochladen (ein `PUT` aus Bytes über `session.fetch`) und Freischalten gingen mit den „deprecated“ markierten Aufrufen. Mit anderem Text aus der Zwischenablage statt des Schlüssels kam mehrmals „Schlüssel ungültig“; ob Cloudflare dabei gefragt wurde und mit welchem Code es ablehnte, ist nicht festgehalten, die Codes sind **weiter offen**. | `cloudflare.ts`, `cloudflarePort.ts` | F1, F2 |
| Können halb geschlossene Verbindungen über `/join` das Durable Object bis zu seiner Höchstzahl an Verbindungen füllen (aus der Sicherheitsprüfung in Ticket 72)? | **weiter offen** | `worker.ts`, `rooms.ts` | – (nur lesen in der Doku von Cloudflare, nicht ausprobieren) |
| Zeit von der Taste bis zum Echo über das Internet aus mindestens zwei Netzen, Nachrichten eines Arbeitstags (Ticket 72, Punkt 2). | **weiter offen** (gekoppelt nur auf einem Rechner, kein Arbeitstag gezählt) | Abstände in `hostSide.ts`; reicht es nicht, entscheidet der Nutzer über ein Folgeticket | F13, F34 |
| Gehen Proxys mit einer Anmeldung über NTLM oder Kerberos (Handbuch „Grenzen“)? | **weiter offen** (Probelauf ohne Proxy) | `relayConnection.ts`, `cloudflare.ts` (beide über die Session) | F13 |

## Erneut ausführen

Vorher `npm ci` im Wurzelordner und in `spikes/fernsteuerung/`; geerbte `THUB_*`, `TERMHUB_*`, `CLAUDE*` und `ANTHROPIC*` entfernen (die Skripte tun es zusätzlich selbst). Die genauen Aufrufe und Optionen stehen in den Befund-Dateien.

| Teil | Aufruf | Dauer |
|---|---|---|
| Bild | in `spikes/fernsteuerung/bild/`: Aufnahmen mit `node aufnahme.mjs <Fall>`, danach `node bild.mjs alle`, `node anfragen.mjs alle`, `node startzeit.mjs 3`, `node groesse.mjs alle` | rund 30 min |
| Gebremste Oberfläche | im Wurzelordner nach `npm run build`: `node spikes/fernsteuerung/kosten/oberflaeche.mjs --phasen=1,10` (dazu `--modus=sauber` und `--modus=bremse`) | 30 bis 35 min |
| Kosten | `node spikes/fernsteuerung/kosten/kosten.mjs`, unter Electron mit `ELECTRON_RUN_AS_NODE=1 node_modules/electron/dist/electron.exe spikes/fernsteuerung/kosten/kosten.mjs` | wenige Minuten |
| Nachrichten | `node spikes/fernsteuerung/nachrichten/simulieren.mjs --json` (auf den abgelegten Aufnahmen) | 15 s |
| Verschlüsselung | in `spikes/fernsteuerung/vermittler/`: `node noise-pruefen.mjs` | Sekunden |
| Vermittler | in `spikes/fernsteuerung/vermittler/`: `node vermittler-pruefen.mjs` (`--schnell` ohne die langen Pausen) | rund 3 min |
| Echo | in `spikes/fernsteuerung/vermittler/`: `node echo.mjs --zaehlen=0` | rund 4 min |
| `WebSocket` aus `net` | im Wurzelordner: `node spikes/fernsteuerung/websocket/run.mjs <Teil>` | je Teil Minuten |

## Grenzen

- Ein Rechner, keine echte Netzlaufzeit, kein Schlaf; mehrere Teile liefen gleichzeitig.
- Claude lief mit fest eingestelltem Design „dark“ und ohne Werkzeuge; mit anderen Einstellungen fragt es vielleicht nach Farben.
- Das Browser-Paket von xterm.js lief ohne `open()`; was nur mit DOM geht, stammt aus dem Quelltext.
- Die ConPTY von Windows (Rückfall in THub) ist nicht gemessen.
- Der Vermittler lief nur in `miniflare`. Im Probelauf (Ticket 72) lief er bei Cloudflare; wie Cloudflare selbst ruht, zählt und ablehnt, ist weiter offen.
