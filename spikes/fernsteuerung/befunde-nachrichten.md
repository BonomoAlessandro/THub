# Befunde Ticket 59: Nachrichten

Teil „Nachrichten“ der Vorprüfung ([Ticket 59](../../docs/tickets/59-vorpruefung-fernsteuerung.md)): Wie viele Nachrichten und Bytes ergeben die geplanten Abstände beim Bündeln ([Spezifikation](../../docs/specs/fernsteuerung.md), „Übertragung und Limit“, „Verbindung“ → „Quittungen“; [Ticket 71](../../docs/tickets/71-sparsam-uebertragen.md))?

Stand: 2026-12-09 · Claude Code 2.1.340 · Windows 11 Pro 10.0.26300 · Node 24.22.1 · node-pty 1.1.0 mit der mitgelieferten ConPTY 1.23.251008001 (`useConptyDll` wie in THub) · `@xterm/headless` 6.0.0

## Kurzfassung

1. **Prüfstück:** Claude zeichnet beim Arbeiten ohne Pause: 7,2 Stücke pro Sekunde, rund 600 B/s, nie 1 s still (längste Lücke 0,55 s). Vollbild und ohne Vollbild unterscheiden sich kaum. Die Aufnahmen liegen redigiert unter [`samples/`](samples/).
2. **Plan erfüllt die Ziele, knapp:** 14'292 Nachrichten mit Ausgabe pro Stunde (Ziel ≤ 14'400), mit 720 Bestätigungen und 120 Lebenszeichen 15'132 (Ziel ≤ 15'300). Sparstufe: 3'606 bzw. 4'452 (Ziel 3'600 bzw. 4'500; die 6 über 3'600 sind ein Randeffekt des Fensters: 601 Nachrichten in 600 s). Die Drosselung ist dauernd am Anschlag.
3. **„Sofort nach Ruhe“ kostet ein Drittel:** Ohne diese Regel (Ausgabe nach einer Pause sammelt 250 ms) sind es 9'924 bzw. 10'746 pro Stunde, also 29 % weniger. Die grösste Verzögerung bleibt 250 ms, die mittlere steigt von 121 auf 154 ms. Das Echo bleibt sofort, weil die Regel „erste Ausgabe nach einer Eingabe sofort“ dafür sorgt.
4. **Tasten:** Eine Taste in Claude ergibt 1,0 Stücke mit rund 45 Bytes, 3 bis 4 ms nach der Taste (Median). Gebündelt sind es 2,0 Nachrichten pro Taste (Eingabe und Echo). Claude in Ruhe gibt nichts aus (0 Stücke in 60 s, mit und ohne Vollbild).
5. **Gemischter Tag:** 90'338 Nachrichten, unter 100'000. Die Sparstufe beginnt nach 4,72 h und spart an diesem Tag nichts: Danach kommen nur noch Tasten (das Echo geht immer sofort) und Ruhe. Grössere Abstände in der Sparstufe (2 s) ändern deshalb nichts; ohne „sofort nach Ruhe“ wären es 72'811.
6. **Tippen, während Claude zeichnet:** 48'815 Nachrichten pro Stunde. Das 100-ms-Fenster nach jeder Taste ist dabei dauernd offen, und die Sparstufe wirkt nicht (46'667). Wenn nach einer Eingabe nur das Echo sofort geht, sind es 35'069, in der Sparstufe 30'485.
7. **Maus:** Claude im Vollbild schaltet `?1003h` ein und reagiert nur über Links (OSC 8: Unterstreichen an und aus). Bei 60 Hz ergab eine Minute 3'385 Bewegungen und 19 Stücke (2,9 KB). Gedrosselt auf 250 ms sind es 240 Nachrichten pro Minute vom Gast (14'400 pro Stunde, so viel wie eine zeichnende Session) und 5 Ausgabe-Nachrichten.
8. **Bytes:** Roh 2,2 MB pro Stunde (0,6 KB/s). Nachrichten einzeln zu komprimieren (ab 512 B) trifft nur 1,4 % der Nachrichten und spart 21 %. Ein durchgehender Kompressor käme auf rund 0,23 MB pro Stunde (−89 %).

## Aufbau

- **Claude:** das installierte `claude.exe` in node-pty mit 200×50, `--model haiku`, Arbeitsordner im Temp-Ordner. Eigene Ordner für `CLAUDE_CONFIG_DIR`, `HOME` und `USERPROFILE` mit Platzhalter-Schlüssel. Dazu `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1`, `DISABLE_AUTOUPDATER=1`, `CLAUDE_CODE_HIDE_CWD=1` und `API_TIMEOUT_MS=3600000` (die Antwort dauert länger als die üblichen 10 Minuten). Die geerbten `CLAUDE*`, `ANTHROPIC*`, `THUB_*` und `TERMHUB_*` sind entfernt. Ohne Vollbild läuft es mit `CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN=1`. Den Vertrauensdialog gab es nicht, weil der Ordner in `.claude.json` als vertraut eingetragen war.
- **Nachgemachter API-Server** auf `127.0.0.1`, gebaut wie in Ticket 49 (`spikes/claude-hooks/api-fehler.mjs`). Er läuft im Skript selbst, weil `api-fehler.mjs` beim Import gleich losläuft. Nebenanfragen (Titel u. Ä.) beantwortet er sofort. Für das Prüfstück antwortet er auf den Prompt so:
  - 20 s gar nichts;
  - danach abwechselnd 45–90 s Text, als Blöcke zu 6–20 s mit einem Wort alle 120–450 ms (Überschriften, Listen, Codeblöcke), und 15–35 s Stillstand, in dem nur alle 3 s ein SSE-`ping` kommt.

  Der Zufall ist fest gesetzt, die Läufe sind also wiederholbar. **Claude Code 2.1.340 zeigt einen Textblock erst, wenn er abgeschlossen ist.** Bis dahin steht am Wartezeichen nur „↓ n tokens“; deshalb kommt der Text in Blöcken. Keine Anfrage erreichte die echte API.
- **Terminal:** Die Ausgabe ging in ein `@xterm/headless`, wie beim geplanten Spiegel. Dessen Antworten an Programme gingen an Claude zurück (etwa DA1 `ESC[?1;2c`), wie heute aus der Oberfläche.
- **Aufnahme:** Zu jedem Stück aus `onData` die Zeit (ms seit Start), die Länge (UTF-8) und die Daten. Dazu Ereignisse: Tasten, Mausmeldungen, Antworten des Terminals und Marken.
- **Zeitgrenze:** Jeder Lauf hatte eine harte Zeitgrenze (12,5 min fürs Zeichnen, 8 min fürs Bedienen, von aussen zusätzlich `timeout`). Am Ende kam `taskkill /T /F` auf die eigene PID.
- **Parallel:** Die beiden Läufe fürs Zeichnen und einer fürs Bedienen liefen gleichzeitig.
- **Simulation** (`simulieren.mjs`) ohne Netzlaufzeit. Gezählt wird jede Nachricht an den Vermittler, von beiden Seiten. Die Regeln:

  | Was | Regel |
  |---|---|
  | Ausgabe | Ist die letzte Nachricht mindestens ein Intervall her, geht sie sofort („sofort nach Ruhe“). Die erste Ausgabe nach einer Eingabe geht immer sofort. Bis 500 ms nach einer Eingabe gilt ein Intervall von 100 ms, sonst 250 ms (Sparstufe 1 s). |
  | Eingaben | gehen sofort; was innerhalb von 15 ms dazukommt, geht zusammen |
  | Mausbewegungen | nur die letzte, höchstens alle 250 ms; zählen nicht als Eingabe, keine Quittung |
  | Quittungen des Gastgebers | mit der nächsten Ausgabe, sonst gesammelt nach 1 s |
  | Bestätigungen des Gasts | spätestens nach 128 KB (roh) oder 5 s; eine Eingabe nimmt sie mit |
  | Lebenszeichen | 60 pro Stunde und Seite |
  | Kompression | jede Nachricht einzeln mit `zlib.deflateRawSync`, ab 512 B und nur, wenn sie kleiner wird |

  Zum Vergleich steht eine Spalte „fortlaufend“ dabei: ein Kompressor über alle Nachrichten, angenähert mit den letzten 32 KB als Wörterbuch.

## 1. Aufzeichnung (Prüfstück)

| Datei | Inhalt | Zeilen | entpackt | gepackt |
|---|---|---|---|---|
| `samples/claude-zeichnet-vollbild.jsonl.gz` | Start, Prompt, 600 s Zeichnen im Vollbild | 4'432 | 694 KB | 61 KB |
| `samples/claude-zeichnet-normal.jsonl.gz` | dasselbe ohne Vollbild | 4'443 | 653 KB | 49 KB |
| `samples/claude-bedienen-vollbild.jsonl.gz` | kurze Antwort, 60 s Ruhe, Tippen, Löschen, Maus (60 Hz, dann 4 Hz) | 4'766 | 264 KB | 32 KB |
| `samples/claude-bedienen-normal.jsonl.gz` | dasselbe ohne Vollbild und ohne Maus | 1'103 | 95 KB | 12 KB |

- **Format:** JSON Lines. Die erste Zeile ist der Kopf (Lauf, Version, 200×50, Vollbild, Datum, Versionen). Danach folgt je Stück `{"t": ms, "n": Bytes, "d": "…"}` oder je Ereignis `{"t", "e": "start"|"taste"|"maus"|"antwort"|"marke"|"exit"|"ende", "d"?, "name"?}`.
- **Fenster:** Das Prüfstück ist das Stück zwischen den Marken `zeichnen-start` und `zeichnen-ende` (600 s, ohne jede Eingabe). Davor stehen der Start von Claude und das Tippen des Prompts; so lässt sich die Datei ab `t = 0` in ein frisches Terminal spielen. Für eine Stunde (Ticket 71) spielt man den Kopf einmal und das Fenster sechsmal.
- **Gepackt** abgelegt, aber nicht gekürzt. Die zehn Minuten bleiben ganz, weil sie alle Phasen enthalten (Warten, Text, Stillstand) und eine Stunde aus sechs Wiederholungen entsteht. Die Ausgabe ist voller Escape-Sequenzen und in JSON kaum lesbar; gepackt ist sie elfmal kleiner. Lesen geht mit `zlib.gunzipSync` (siehe `load()` in `simulieren.mjs`).
- **Redigiert und gelesen:** `ablegen.mjs` ersetzt:
  - Benutzername (lang und als 8.3-Kurzname) und Rechnername;
  - Pfade unter `C:\Users\…`;
  - E-Mail-Adressen, UUIDs und Schlüssel;
  - die PID fällt weg.

  Danach prüft es, dass nichts davon übrig ist. Es gab nichts zu ersetzen: Der Fenstertitel ist „claude“ bzw. „◐ Claude Code“, ohne Pfad. Den sichtbaren Text aller vier Aufnahmen (`ablegen.mjs --lesen`, jede Zeile einmal) habe ich durchgelesen. Er enthält:
  - Claudes Startbild (Version, „Haiku 5.5 · API Usage Billing“, Hinweis auf den Modus „auto“ mit Link auf code.claude.com);
  - den Prompt;
  - Text aus einer festen Wortliste;
  - Wartezeichen, Tipps und eine Uhrzeit („done 9:32“).

**Was Claude beim Arbeiten zeichnet** (10 min Fenster):

| | Vollbild | ohne Vollbild |
|---|---|---|
| Stücke | 4'299 (7,16/s; je Sekunde 4 bis 11) | 4'315 (7,19/s) |
| Bytes | 369 KB (630 B/s) | 350 KB (597 B/s) |
| Abstand zwischen Stücken | Median 115 ms, 10 % ≤ 50 ms, 90 % ≤ 230 ms, längste Lücke 549 ms | Median 115 ms, längste Lücke 587 ms |
| Grösse | Median 51 B, 99 % ≤ 129 B, 33 Stücke ≥ 512 B (fertige Textblöcke), grösstes 5'123 B | Median 58 B, 99 % ≤ 151 B, grösstes 2'815 B |
| Fenstertitel (OSC 0 „◐ Claude Code“ mit drehendem Zeichen) | 624 Stücke, rund 1 pro Sekunde | 624 |

Ein typisches Stück ist das Wartezeichen: `ESC[H \r ESC[44B ESC[38;2;240;112;113m ✢ ESC[39m ESC[50;1H ESC[48;3H`, also hinspringen, ein Zeichen in Farbe und zurück zum Eingabefeld. Dazu kommen der schimmernde Verb-Text („Orchestrating…“), die Sekunden und der Zähler „↓ n tokens“. Ohne Vollbild bewegt Claude den Cursor relativ, sonst ist es dasselbe.

## 2. Nachrichten beim Bündeln

Prüfstück im Vollbild, 600 s, hochgerechnet auf eine Stunde (×6). „total/h“ zählt Ausgabe, Bestätigungen des Gasts und 120 Lebenszeichen. Die Bytes sind Nutzdaten ohne Hülle (Noise-Tag, Kopf, WebSocket), mit rund 50–60 B pro Nachricht wären es bei 14'400 Nachrichten etwa 0,8 MB pro Stunde mehr.

| Variante | Nachr. 10 min | Ausgabe/h | Bestät./h | total/h | Ziel | roh/h | komprimiert/h (Plan) | fortlaufend/h | Verzögerung Ø / 95 % / max |
|---|---|---|---|---|---|---|---|---|---|
| jedes Stück einzeln | 4'299 | 25'794 | 708 | 26'622 | – | 2'216 KB | 1'763 KB | 268 KB | 0 / 0 / 0 ms |
| **Plan:** sofort nach Ruhe, dann 250 ms | 2'382 | **14'292** | 720 | **15'132** | 14'400 / 15'300 ✓ | 2'216 KB | 1'752 KB | 232 KB | 121 / 236 / 250 ms |
| 250 ms ohne „sofort nach Ruhe“ | 1'654 | 9'924 | 702 | 10'746 | ✓ | 2'216 KB | 1'745 KB | 218 KB | 154 / 250 / 250 ms |
| 500 ms (sofort nach Ruhe) | 1'201 | 7'206 | 726 | 8'052 | ✓ | 2'216 KB | 1'735 KB | 210 KB | 249 / 478 / 500 ms |
| **Sparstufe:** 1 s (sofort nach Ruhe) | 601 | **3'606** | 726 | **4'452** | 3'600 / 4'500 ✓¹ | 2'216 KB | 1'304 KB | 200 KB | 495 / 931 / 1000 ms |

¹ 601 Nachrichten in 600 s, weil das Fenster mit einer Nachricht beginnt und endet. Über eine Stunde sind es höchstens 3'600 plus eine.

Ohne Vollbild sind die Zahlen fast gleich:

| Variante | Ausgabe/h | Bestät./h | total/h | roh/h | komprimiert/h | Verzögerung Ø / 95 % / max |
|---|---|---|---|---|---|---|
| jedes Stück einzeln | 25'889 | 708 | 26'716 | 2'097 KB | 1'774 KB | 0 / 0 / 0 ms |
| Plan | 14'279 | 720 | 15'119 | 2'097 KB | 1'750 KB | 124 / 237 / 250 ms |
| 250 ms ohne „sofort nach Ruhe“ | 9'995 | 696 | 10'811 | 2'097 KB | 1'745 KB | 153 / 250 / 250 ms |
| 500 ms | 7'206 | 726 | 8'052 | 2'097 KB | 1'727 KB | 253 / 471 / 500 ms |
| Sparstufe 1 s | 3'606 | 726 | 4'452 | 2'097 KB | 1'143 KB | 540 / 932 / 1000 ms |

Was die Zahlen zeigen:

- **Die Drosselung ist dauernd am Anschlag.** Die Ausgabe hat praktisch nie 250 ms Pause. Der Plan schickt deshalb fast genau alle 250 ms (99 % des Höchstwerts). Jede andere ständig zeichnende Session wird ebenso nahe bei 14'400 liegen; der Test in Ticket 71 prüft also vor allem die Drosselung.
- **Warum „ohne sofort nach Ruhe“ so viel spart:** Mit der Regel geht nach jeder Lücke von 250 ms das nächste Stück allein weg, danach wird gedrosselt. Ohne sie sammelt das erste Stück 250 ms, und bis zum nächsten Stück vergeht noch die Lücke. Der Takt liegt dann bei rund 360 ms statt 250 ms.
- **Bestätigungen:** 720 pro Stunde, alle aus der 5-s-Regel. 128 KB in 5 s kommen nie vor (rund 3 KB pro 5 s).
- **Kompression nach Plan:** Nur 33 von 2'382 Nachrichten erreichen 512 B, und der Gewinn liegt bei 21 %. In der Sparstufe sind die Bündel grösser (197 ab 512 B), dort spart sie 41 %.
- **Einordnung:** 2,2 MB pro Stunde sind 0,6 KB/s und auch für einen Hotspot kein Problem.

## 3. Tasten und gemischter Tag

**Messung an echtem Claude:** In `bedienen-*` ist das Eingabefeld leer, über ihm steht eine kurze Antwort. Zuerst 60 s Ruhe, danach getippt wie ein Mensch:
- je Zeichen 90–220 ms;
- nach einem Wort 100–400 ms mehr;
- nach 4–7 Wörtern eine Pause von 1,5–3 s.

Insgesamt 231 Zeichen, danach 40-mal Rücktaste im Abstand von 100–180 ms. Einer Taste zählen alle Stücke bis zur nächsten Taste (höchstens 1 s).

| Tasten (Vollbild) | Anzahl | ohne Ausgabe | Stücke Ø / Median / max | Bytes Ø / Median / max | erstes Stück nach (Median / 95 %) |
|---|---|---|---|---|---|
| alle | 271 | 0 | 1,00 / 1 / 2 | 48 / 41 / 1'031 | 3 / 4 ms |
| Zeichen | 192 | 0 | 1,01 / 1 / 2 | 45 / 40 / 881 | 3 / 4 ms |
| Leerschlag | 39 | 0 | 1 / 1 / 1 | 41 / 40 / 42 | 3 / 4 ms |
| Rücktaste | 40 | 0 | 1 / 1 / 1 | 67 / 42 / 1'031 | 2 / 4 ms |

| Tasten (ohne Vollbild) | Anzahl | ohne Ausgabe | Stücke Ø / Median / max | Bytes Ø / Median / max | erstes Stück nach (Median / 95 %) |
|---|---|---|---|---|---|
| alle | 271 | 1 | 1,00 / 1 / 2 | 50 / 44 / 793 | 4 / 34 ms |
| Rücktaste | 40 | 1 | 1 / 1 / 2 | 63 / 45 / 781 | 12 / 85 ms |

- Das Echo ist ein Stück wie `ESC[H \r ESC[3C ESC[47B i ESC[7m␠ESC[27m ESC[50;1H ESC[48;5H`: das Zeichen und Claudes eigener Cursor als invertiertes Leerzeichen. Mehr kommt nur, wenn die Eingabe umbricht (bis 1 KB).
- Gebündelt nach Plan: 271 Tasten ergeben 271 Eingaben (15 ms bündeln nichts bei menschlichem Tippen), 272 Ausgabe-Nachrichten, keine Quittung ohne Ausgabe und eine Bestätigung des Gasts. Das sind **2,0 Nachrichten pro Taste**, so wie Ticket 71 rechnet.
- **Ruhe:** In 60 s Ruhe nach der Antwort gab Claude nichts aus, mit und ohne Vollbild. Der ruhende Gast (Ticket 71: höchstens 20 pro Stunde ohne Lebenszeichen) ist damit kein Problem, solange keine Statuszeile mit `refreshInterval` läuft (hier nicht gemessen).

**Gemischter Tag** (Ticket 71, in dieser Reihenfolge):
- 4 h Prüfstück im Vollbild, das Fenster 24-mal;
- 30 min Maus, die gedrosselte Minute aus Frage 4 30-mal;
- 10'000 Tasten über 2 h: 60 Prompts mit 40–300 Zeichen im gemessenen Rhythmus, dazwischen gleich lange Pausen. Jede Taste bekommt die gemessene Reaktion einer zufälligen Taste derselben Art;
- der Rest des Tages Ruhe.

Ab 70'000 gezählten Nachrichten gilt die Sparstufe.

| Abschnitt | Stunden | ohne Sparstufe | mit Sparstufe | gezählt | Summe | davon |
|---|---|---|---|---|---|---|
| Prüfstück | 4 | 60'486 | 17'762 | 60'486 | 60'486 | Ausgabe 57'145, Bestätigungen 2'860, Lebenszeichen 480 |
| Maus | 0,5 | 7'411 | 7'411 | 7'411 | 67'897 | Mausbewegungen 7'200, Ausgabe 150, Lebenszeichen 60 |
| 10'000 Tasten | 2 | 20'341 | 20'341 | 20'340 | 88'237 | Eingaben 10'000, Ausgabe 10'041, Bestätigungen 60, Lebenszeichen 240; Sparstufe ab Minute 13 |
| Ruhe | 17,5 | 2'101 | 2'101 | 2'101 | **90'338** | Lebenszeichen 2'100 |

| Variante des Tages | Summe | Sparstufe ab |
|---|---|---|
| Plan (Sparstufe 1 s) | **90'338** | 4,72 h |
| ohne Sparstufe | 90'339 | – |
| Sparstufe 2 s | 90'338 | 4,72 h |
| Sparstufe 1 s, Maus in der Sparstufe 1 s | 90'338 | 4,72 h |
| ohne „sofort nach Ruhe“ (250 ms, Sparstufe 1 s) | 72'811 | 6,41 h |

Mit Tasten aus der Messung ohne Vollbild kommt fast dasselbe heraus (90'338 bzw. 72'812).

- **Der Tag bleibt unter 100'000**, mit 9'662 Nachrichten Reserve, und passt zur Rechnung von Ticket 71 („rund 90'000“).
- **Die Sparstufe spart an diesem Tag nichts.** Sie beginnt erst beim Tippen, und eine Taste kostet immer zwei Nachrichten (Eingabe und sofortiges Echo). Der Hinweis in Ticket 71 („reicht es nicht, zuerst die Abstände der Sparstufe vergrössern“) hilft bei diesem Tag nicht.

**Tippen, während Claude zeichnet** (das 10-min-Prüfstück, darüber ununterbrochen im gemessenen Rhythmus getippt, 2'470 Tasten, also rund 4 pro Sekunde; pro Stunde):

| Variante | Ausgabe/h | Eingaben/h | Bestätigungen/h | total/h |
|---|---|---|---|---|
| Plan (100 ms bis 0,5 s nach Eingabe, sonst 250 ms) | 33'869 | 14'820 | 6 | **48'815** |
| nach einer Eingabe nur das Echo sofort, sonst 250 ms | 20'124 | 14'820 | 6 | 35'069 |
| dazu ohne „sofort nach Ruhe“ | 18'444 | 14'820 | 6 | 33'389 |
| Sparstufe nach Plan (100 ms nach Eingabe, sonst 1 s) | 31'721 | 14'820 | 6 | 46'667 |
| Sparstufe, nach einer Eingabe nur das Echo sofort, sonst 1 s | 15'540 | 14'820 | 6 | 30'485 |

Ohne Vollbild sind die Zahlen gleich (48'453 bzw. 35'152 bzw. 30'490). Weil alle 0,25 s eine Taste kommt, ist das 100-ms-Fenster dauernd offen. Es verdoppelt fast die Ausgabe und hebelt die Sparstufe aus. Bei Claude in Ruhe bringt das Fenster nichts: Das Echo ist ein einziges Stück, 3 bis 4 ms nach der Taste.

## 4. Maus

Claude im Vollbild ist nach einer kurzen Antwort in Ruhe; über dem Eingabefeld stehen Text und zwei Links (OSC 8). Claude schaltet `?1000h ?1002h ?1003h ?1006h` ein, meldet sich also jede Bewegung. Die Maus läuft eine Minute lang:
- waagrecht hin und her mit 60 Spalten pro Sekunde;
- senkrecht als Sinus über die ganze Höhe;
- je Bild `ESC[<35;x;yM`, wie xterm.js nur, wenn die Zelle wechselt.

Zuerst mit 60 Hz, nach 10 s Pause dieselbe Bahn gedrosselt: nur die letzte Lage alle 250 ms, so wie es beim Gastgeber ankäme.

| | Bewegungen | Stücke | Bytes | Nachrichten vom Gast | Ausgabe-Nachrichten (Plan / Sparstufe) |
|---|---|---|---|---|---|
| 60 Hz, 60 s | 3'385 | 19 (0,006 je Bewegung) | 2'883 | 241 nach der Drosselung | 19 / 13 |
| gedrosselt 250 ms, 60 s | 240 | 5 | 668 | 240 | 5 / 5 |

- **Was Claude zeichnet:** nur das Unterstreichen eines Links, solange die Maus darüber steht (OSC 8 neu geschrieben, mit und ohne `ESC[4m`, 136–176 B). Dazu kommt einmal zu Beginn ein Stück, das die Modi erneut setzt (`?2004h ?1000h ?1002h ?1003h ?1006h`); dasselbe kam auch bei der ersten Taste nach der Ruhe. Text, Eingabefeld und leere Flächen lösen nichts aus.
- **Gegenrichtung:** Die Drosselung ergibt 240 Nachrichten pro Minute, solange die Maus sich bewegt, also 14'400 pro Stunde oder 7'200 für die halbe Stunde des gemischten Tags. Bestätigungen fallen keine an; die Ausgabe (150 in 30 min) ist Nebensache. Die Maus kostet damit vom Gast so viel wie eine zeichnende Session vom Gastgeber, und die Sparstufe gilt für sie nach Plan nicht.

## Folgen für den Plan

> **Nachtrag nach dem Review (Ticket 59):** Die Tagesrechnung „ohne sofort nach Ruhe“ (72'811) behielt das 100-ms-Fenster nach einer Eingabe bei. Entschieden ist Vorschlag 1 und 2 zusammen: nur das Echo sofort, sonst 250 ms, auch in der Sparstufe ohne Fenster. `simulieren.mjs` rechnet diese Regel jetzt ausdrücklich als „Entscheidung“: gemischter Tag 72'772, Tippen während Claude zeichnet 33'389 pro Stunde (Sparstufe 30'413), zeichnende Session in der Sparstufe 3'450 bzw. 4'260 pro Stunde. Die übrigen Zahlen unten gelten unverändert.

**Der Plan gilt:** Die Ziele werden erreicht, mit 15'132 bzw. 4'452 pro Stunde und 90'338 für den gemischten Tag. Die Reserve ist aber klein (168 bzw. 48 pro Stunde, 9'662 am Tag). Zwei Lücken zeigt die Messung, und eine Regel kostet viel und bringt wenig. Vorschläge, nach Wirkung geordnet:

1. **„Sofort nach Ruhe“ streichen** (Spezifikation „Bündeln“, Ticket 71 Punkt 1). Nur die erste Ausgabe nach einer Eingabe geht sofort; sonst wartet Ausgabe höchstens 250 ms und sammelt.
   - Das Echo bleibt ohne Wartezeit, und die grösste Verzögerung bleibt 250 ms.
   - Die zeichnende Session braucht 10'746 statt 15'132 Nachrichten pro Stunde (−29 %).
   - Der gemischte Tag kommt auf 72'811.
   - Eine dauernd sichtbare, zeichnende Session reicht etwa 13,6 h statt 11,4 h (6,5 h bis zur Sparstufe, danach 4'253 pro Stunde).
   - Den Satz in der Spezifikation („Ausgabe nach einer Ruhepause … sofort“) ersetzen durch: „Die erste Ausgabe nach einer Eingabe geht sofort, damit ein Echo ohne Verzögerung kommt; sonst sammelt Ausgabe höchstens 250 ms.“
2. **Nach einer Eingabe nur das Echo sofort, kein 100-ms-Fenster.** In Claude bringt das Fenster nichts, denn das Echo ist ein einziges Stück in 3 bis 4 ms. Wer tippt, während Claude zeichnet, hält das Fenster aber dauernd offen: 48'815 statt 35'069 Nachrichten pro Stunde, und in der Sparstufe 46'667 statt 30'485. Mindestens in der Sparstufe sollte das Fenster wegfallen; die Spezifikation sagt dort heute „ausser direkt nach einer Eingabe“. Ob Shells (PSReadLine) nach einer Taste mehrere Stücke schicken, misst der Teil „Echo“.
3. **Mausbewegungen in der Sparstufe höchstens jede Sekunde.** Claude reagiert nur auf Links, und ein späteres Unterstreichen merkt niemand. Die halbe Stunde Maus kostet dann 2'013 statt 7'411 Nachrichten. Im gemischten Tag ändert das nichts, weil die Maus vor der Sparstufe liegt; es hilft, wenn jemand nach 70'000 viel mit der Maus fährt.
4. **Ticket 71, Hinweis zum gemischten Tag:** Statt „reicht es nicht, zuerst die Abstände der Sparstufe vergrössern“ sollte stehen: Die Sparstufe greift in diesem Tag erst beim Tippen und spart dort nichts. Der Hebel sind Vorschlag 1 und die Zahl der Tasten.
5. **Kompression unverändert.** Einzeln ab 512 B trifft im Strom kaum etwas (1,4 % der Nachrichten, −21 % Bytes) und lohnt sich für Bilder und grosse Bündel. Ein durchgehender Kompressor pro Sitzung brächte −89 %, aber die Bytes sind nicht das Limit. Ausserdem wären geheime Ausgabe und Eingaben des Gasts im selben Kontext, was über die Paketgrösse etwas verraten kann. Nicht vorgeschlagen.
6. **Bestätigungen unverändert.** 720 pro Stunde kommen allein aus der 5-s-Regel, 128 KB werden nie erreicht. Wer Reserve braucht, nimmt 10 s (360 pro Stunde).

Grenzen der Messung:
- ein Rechner, keine Netzlaufzeit;
- Claude Code 2.1.340 ohne eigene Statuszeile;
- Wartezeichen mit Standardeinstellungen (mit weniger Bewegung, falls Claude das anbietet, zeichnet es vielleicht seltener);
- drei Claude-Prozesse liefen gleichzeitig;
- das Tippen über 2 h ist aus 231 gemessenen Tasten zusammengesetzt; Claudes Antworten auf die Prompts sind wie in Ticket 71 nicht mitgerechnet.

## Erneut ausführen

Vorher `npm ci` im Wurzelordner (node-pty) und in `spikes/fernsteuerung/` (`@xterm/headless`). Die Skripte entfernen die geerbten `CLAUDE*`, `ANTHROPIC*`, `THUB_*` und `TERMHUB_*` selbst; die Rohdaten landen unter `%TEMP%\thub-spike-fs-nachrichten\<lauf>`.

- Nur die Simulation auf den abgelegten Aufnahmen (rund 15 s):
  `node spikes/fernsteuerung/nachrichten/simulieren.mjs --json`
- Neu aufnehmen, ablegen und simulieren (rund 25 min; die beiden Läufe fürs Zeichnen dauern je 10,5 min und können parallel laufen):
  `cd spikes/fernsteuerung/nachrichten; node aufzeichnen.mjs zeichnen-vollbild; node aufzeichnen.mjs zeichnen-normal; node aufzeichnen.mjs bedienen-vollbild; node aufzeichnen.mjs bedienen-normal; node ablegen.mjs --lesen; node simulieren.mjs --json`

Dateien:
- `nachrichten/aufzeichnen.mjs`: Aufnahme samt nachgemachtem API-Server;
- `nachrichten/ablegen.mjs`: redigieren und packen;
- `nachrichten/simulieren.mjs`: Bündeln, Zählen, gemischter Tag;
- `nachrichten/ergebnis.json`: alle Zahlen;
- `samples/claude-*.jsonl.gz`: die Aufnahmen.
