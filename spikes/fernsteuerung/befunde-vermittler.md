# Befunde Ticket 59: Verschlüsselung, Vermittler, Echo

Stand 2026-12-09. Teil der Vorprüfung zu [Ticket 59](../../docs/tickets/59-vorpruefung-fernsteuerung.md), Fragen „Verschlüsselung“, „Vermittler“ und „Echo“. Wegwerf-Code unter `spikes/fernsteuerung/vermittler/`. Alles lief nur lokal: kein Cloudflare-Konto, keine API von Cloudflare, kein `wrangler`, `miniflare` nur auf `127.0.0.1` mit zufälligem Port, keine Anfrage an die echte THub. Installiert wurde nichts; es fehlte nichts.

## Kurz

- **Noise KK** (`Noise_KK_25519_AESGCM_SHA256`) mit `node:crypto` allein: rund 200 Zeilen, besteht alle drei veröffentlichten Testvektoren für genau diese Kombination (cacophony, snow, noise-c), in Node 24 und in Electron 45.4.1 als Node. 64 KB ver- und entschlüsseln kostet je 71 bis 76 µs in Electron (rund 890 MB/s), der Handshake beider Seiten 0,55 ms.
- **Ed25519**: in Node unterschrieben, im Worker mit `crypto.subtle.verify('Ed25519', …)` geprüft, auch Adresse, Kennung und Zeit samt Grund „Uhr“.
- **Vermittler** in `miniflare` 4: Anmeldung über Kopfzeilen, Weiterleiten mit eingesetztem Absender, Anwesenheit, Lebenszeichen über `setWebSocketAutoResponse`, Alarm. Verbindungen, Tags und `serializeAttachment` überstehen das Ruhen. Das Ruhen lässt sich mit `unsafeEvictDurableObject` auslösen und über einen Zähler im Konstruktor beobachten; von selbst ruht das Durable Object nach 8 bis 13 s ohne Nachricht, auch wenn Lebenszeichen kommen. `getWebSocketAutoResponseTimestamp` ist `null` vor dem ersten Lebenszeichen und danach auf 1 bis 2 ms genau, auch über das Ruhen hinweg. Der Alarm läuft (10 bis 28 ms spät) und weckt ein ruhendes Durable Object.
- **Abweichungen vom Plan** (Details unten): Beim Weiterleiten darf der Vermittler nichts in den Speicher schreiben (ein Zähler verdoppelte die Zeit durch den Vermittler); ein hart beendeter Rechner endet lokal in `webSocketError`, nicht in `webSocketClose`; eine verstummte Verbindung bleibt nach `close()` in `getWebSockets()`; unterschrieben wird Host und Pfad, nicht die Adresse mit Schema.
- **Echo** über den ganzen Weg (Gast, Vermittler, Gastgeber, ConPTY, Shell, zurück), verschlüsselt, je 120 Tasten: ohne Verzögerung Median 2,7 ms (cmd) bzw. 3,7 ms (PowerShell 7); mit 50 ms je Richtung 103 bzw. 105 ms; mit 150 ms je Richtung 304 bzw. 305 ms. ConPTY und Shell allein: Median 0,4 bis 1,2 ms (cmd) bzw. 1,2 bis 3,5 ms (PowerShell). Die Zeit macht das Netz.

## Versionen

| Was | Version |
|---|---|
| THub (Arbeitsstand) | 0.9.1, Zweig `fernsteuerung` |
| Node | 24.22.1 (OpenSSL 3.5.9) |
| Electron als Node | 45.4.1 (Node 24.22.3, BoringSSL) |
| `miniflare` / `workerd` | 4.20260730.0 / 1.20260730.1, `compatibilityDate` 2026-07-01 |
| node-pty | 1.1.0 aus dem Wurzelordner, mitgelieferte ConPTY (`useConptyDll: true`) wie in `src/main/ptyManager.ts` |
| `@xterm/headless` | 6.0.0 (beantwortet im Gastgeber die Anfragen von ConPTY und Shell) |
| Shells | cmd aus Windows 10.0.26300.9974; PowerShell 7.7.0 (Store-Version über den Alias in `WindowsApps`, wie THub sie findet), `-NoProfile`, eigenes `APPDATA`/`USERPROFILE`, `HistorySaveStyle SaveNothing`, `PredictionSource None` |
| Rechner | Intel Core i7-12800H, 20 logische Kerne, 64 GB. Andere Agenten liefen gleichzeitig; das erklärt die Streuung zwischen Läufen. |

## Aufbau

Alle Dateien in `spikes/fernsteuerung/vermittler/`:

| Datei | Zweck |
|---|---|
| `noise.mjs` | Noise KK nach der Spezifikation (Revision 34): CipherState, SymmetricState, HandshakeState mit Tokens, HKDF ausdrücklich über HMAC-SHA256, AESGCM-Nonce 32 Bit null plus 64 Bit big-endian, X25519 roh über die DER-Vorspänne aus RFC 8410. |
| `vektoren-kk.json` | Die drei veröffentlichten Vektoren für `Noise_KK_25519_AESGCM_SHA256`, mit Quelle, Commit und Lizenztext. |
| `noise-pruefen.mjs` | Testvektoren, Manipulation, Vergleich mit `crypto.hkdfSync`, Zeiten. |
| `relay-worker.mjs` | Worker und Durable Object `Relay` (SQLite, Hibernation-API). Pfade unter `/test/` nur zum Beobachten. |
| `relay-client.mjs`, `relay-start.mjs`, `client-kind.mjs` | Identität und Kopfzeilen in Node, `miniflare` starten, ein Rechner als eigener Prozess zum harten Beenden. |
| `vermittler-pruefen.mjs` | Fragen zum Vermittler: Teil A (Anmeldung, Ablehnung, Weiterleiten, Anwesenheit, Lebenszeichen, Ruhen, Alarm), Teil B (verschwundene Gegenseite), Teil C (Grösse einer Nachricht). |
| `pty-shell.mjs`, `gastgeber.mjs`, `echo.mjs`, `echo-protokoll.mjs` | Echo-Messung: Shell in node-pty, Gastgeber als eigener Prozess, Gast als Hauptskript. |

**Anmeldung** in Kopfzeilen, nie in der Adresse: `Authorization: Bearer <Zugangsschlüssel>`, `x-thub-schluessel` (Ed25519 roh, base64url), `x-thub-kennung` (hex SHA-256 des Schlüssels), `x-thub-zeit` (ms), `x-thub-unterschrift` über `<host><pfad>\n<kennung>\n<zeit>`. Der Worker vergleicht den Zugangsschlüssel mit `crypto.subtle.timingSafeEqual` (gibt es in workerd; verlangt gleich lange Puffer), prüft Hash, Unterschrift und Zeit (±5 min) und reicht erst dann an das Durable Object weiter.

**Pakete:** binär, 32 Bytes Kennung des Empfängers plus Inhalt; der Vermittler ersetzt die 32 Bytes durch die Kennung des Absenders. Der Inhalt ist beim Echo: 8 Bytes Sitzungskennung, 1 Byte Richtung, 1 Byte Typ, eine Noise-Nachricht. Sitzungskennung und Richtung gehen über den Prologue in die Schlüssel ein. Steuernachrichten des Vermittlers (`hallo` mit Version und Anwesenden, `da`, `weg`, `nicht-da`) sind JSON-Text. Die Kennung eines Rechners ist Tag seiner Verbindung (`acceptWebSocket(ws, [kennung])`, `getWebSockets(kennung)`).

## Verschlüsselung

### Testvektoren: Quelle und Lizenz

Für genau `Noise_KK_25519_AESGCM_SHA256` gibt es je **einen** Vektor in drei Sammlungen, alle als JSON:

| Quelle | Datei (Commit) | Lizenz | Nachrichten |
|---|---|---|---|
| cacophony | [`vectors/cacophony.txt`](https://github.com/haskell-cryptography/cacophony/blob/18b7348c54fd61fcd0c220298883de0d09c8364d/vectors/cacophony.txt) | The Unlicense (gemeinfrei) | 2 Handshake, 4 Transport |
| snow | [`tests/vectors/snow.txt`](https://github.com/mcginty/snow/blob/d00b360cc61a7fe519ce7539974dca4f36c4654a/tests/vectors/snow.txt) | Apache-2.0 oder MIT | 2 Handshake, 2 Transport |
| noise-c | [`tests/vector/noise-c-basic.txt`](https://github.com/rweather/noise-c/blob/5d0a74760320e5486ced302e36ccad91606aac43/tests/vector/noise-c-basic.txt) | MIT | 2 Handshake, 4 Transport |

Alle drei Lizenzen erlauben das Ablegen; `vektoren-kk.json` enthält nur diese drei Vektoren, unverändert, dazu die MIT-Texte von snow und noise-c. cacophony und noise-c benutzen dieselben Schlüssel mit anderem Prologue: Chiffrat gleich, nur Tags und `handshake_hash` verschieden. Das prüft den Prologue gut. snow hat eigene Schlüssel und keinen `handshake_hash`. **Wichtig für Ticket 64:** In allen drei Sammlungen wechselt die Richtung auch nach dem Handshake mit jeder Nachricht (gerade Nummer Initiator, ungerade Responder).

### Ergebnis

- Alle 42 Prüfungen der drei Vektoren (Chiffrat jeder Nachricht, Klartext zurück, `handshake_hash` beider Seiten, statische Schlüssel passen) stimmen auf Anhieb, in Node 24.22.1 und in Electron 45.4.1 als Node.
- Abgelehnt werden: falscher statischer Schlüssel (Nachricht 1 lässt sich nicht lesen), anderer Prologue (andere Sitzungskennung oder Richtung), veränderte, vertauschte, wiederholte und ausgelassene Transport-Nachricht. Nach einem abgelehnten Paket bleibt die Nonce stehen (Spezifikation 5.1); die richtige Folge ist danach lesbar. THub beendet die Sitzung trotzdem beim ersten ungültigen Paket.
- Die erste Nachricht lässt sich wiederholen: Ein zweiter Responder nimmt sie an. Das ist eine Eigenschaft von KK und im Plan schon berücksichtigt (Gast zählt erst nach der zweiten gültigen Nachricht).
- Noise-HKDF ist dasselbe wie `crypto.hkdfSync('sha256', ikm, ck, '', 64)`, auch mit leerem `ikm` (Split). Beides geht in Node und Electron.
- ChaCha20-Poly1305 gibt es in Electron nicht (`getCiphers()`), in Node schon; AES-256-GCM ist also richtig gewählt.

### Aufwand

Je Messung 2000 Wiederholungen nach dem Aufwärmen, Klartext 65'519 Bytes (= Noise-Nachricht 65'535 Bytes):

| | Node 24.22.1 (OpenSSL) | Electron 45.4.1 (BoringSSL) |
|---|---|---|
| 64 KB verschlüsseln | 156 µs | 71 µs |
| 64 KB entschlüsseln | 158 µs | 76 µs |
| Durchsatz | 417 MB/s | 890 MB/s |
| 1 Byte ver- / entschlüsseln | 10 / 8 µs | 6 / 5 µs |
| 4 MiB (65 Nachrichten) verschlüsseln | 9,1 ms | 5,1 ms |
| Handshake, beide Seiten zusammen | 1,4 ms | 0,55 ms |
| Ed25519 unterschreiben | 79 µs | 30 µs |

Das ist neben dem Netz vernachlässigbar. Über den Vermittler dauerte der ganze Handshake (zwei Nachrichten hin und zurück) 6 bis 28 ms.

### Ed25519 im Worker

Unterschrieben in Node mit `crypto.sign(null, daten, privat)`, öffentlicher Schlüssel roh aus `export({ format: 'jwk' }).x`. Geprüft in workerd mit `crypto.subtle.importKey('raw', pub, { name: 'Ed25519' }, false, ['verify'])` und `crypto.subtle.verify('Ed25519', key, sig, daten)`. Jede Anmeldung im Spike läuft so. Abgelehnt werden fremde Unterschrift, fremde Kennung, andere Adresse und eine 10 Minuten alte Zeit (diese mit Grund „uhr“ und der Zeit des Vermittlers). Zeiten im Worker lassen sich nicht messen (die Uhr steht während einer Anfrage still).

**Adresse:** Der Worker sieht `request.url` als `http://127.0.0.1:<port>/verbinden` (bei Cloudflare `https://…`), der Client verbindet sich mit `ws://…` bzw. `wss://…`. Deshalb unterschreibt der Spike Host und Pfad ohne Schema.

## Vermittler

### Anmeldung und Ablehnung

Gemessen mit einer gewöhnlichen Anfrage (`fetch`) und mit einem rohen HTTP-Aufbau mit `Upgrade: websocket`, damit Status, Kopfzeilen und Text sichtbar sind:

| Fall | gewöhnliche Anfrage | WebSocket-Aufbau |
|---|---|---|
| ohne Kopfzeilen, falscher Zugangsschlüssel, fremde Unterschrift, fremde Kennung, andere Adresse | 401, `{"grund":"zugang","version":…}` | gleich: 401 mit demselben JSON |
| Uhr 10 Minuten zurück | 401, `{"grund":"uhr","zeit":<Zeit des Vermittlers>,…}` | gleich |
| richtig | 200, `{"grund":"bereit","version":…,"zeit":…}` | 101 |
| Worker antwortet 429 (nachgestellt) | 429, `Retry-After` und eigene Kopfzeile kommen an | gleich |
| Durable Object wirft, Worker fängt | 500, eigenes JSON `{"grund":"fehler","quelle":"durable-object",…}` | gleich |
| Worker selbst wirft | 500, `text/plain` mit Stack (das ist `miniflare`; Cloudflare liefert eine eigene Fehlerseite) | gleich |

Der Worker meldet eine Ablehnung beim WebSocket-Aufbau also genau wie bei einer gewöhnlichen Anfrage: Status, Kopfzeilen und Text kommen beim Client an. Das eingebaute `WebSocket` von Node erfährt davon nichts: ein `error`-Ereignis ohne Text, dann `close` mit 1006, leerem Grund, `wasClean: false`, bei 401 wie bei 429. Der Weg des Plans (danach einmal eine gewöhnliche Anfrage) ist deshalb nötig. Wie sich `WebSocket` aus `net` von Electron verhält, steht in den Befunden zu `websocket`.

### Weiterleiten und Anwesenheit

- `hallo` beim Verbinden nennt Version, Zeit des Vermittlers und die Anwesenden; die anderen bekommen `da`.
- Weitergeleitet wird mit eingesetztem Absender; ein unbekannter Empfänger ergibt `nicht-da` an den Absender.
- Eine zweite Verbindung mit derselben Kennung ersetzt die alte: Die alte bekommt `close` 4001 „ersetzt“ (`wasClean: true`), die anderen kein `weg`.

### Lebenszeichen

- `getWebSocketAutoResponseTimestamp(ws)` ist `null` vor dem ersten Lebenszeichen, danach die Zeit des letzten, 1 bis 2 ms nach dem Senden. Die Verbindung ohne Lebenszeichen bleibt `null`.
- `pong` kommt nach 1 bis 3 ms. Das Lebenszeichen erreicht das Durable Object nicht (Zähler der Nachrichten unverändert), auch nicht im Ruhen.
- Verglichen wird genau: `Ping` statt `ping` landet im Durable Object und weckt es.

### Ruhen

- **Auslösen:** `mf.unsafeEvictDurableObject('vermittler', 'Relay', { name: 'vermittler', webSockets: 'hibernate' })` (öffentliche Methode von `Miniflare`, ruft intern `workerdUnsafe.evict`). Die Verbindungen bleiben offen.
- **Beobachten:** ein Zähler in SQLite, den der Konstruktor erhöht, dazu das Ereignis mit Zeit. Nach dem Auslösen beantwortete die Laufzeit ein Lebenszeichen in 3 ms, ohne den Konstruktor; der lief erst 7 ms nach der nächsten weitergeleiteten Nachricht (518 ms nach dem Lebenszeichen).
- **Was übersteht:** Verbindungen, Tags (`getWebSockets(kennung)` findet den Empfänger), `serializeAttachment` (Kennung, Zeit des Verbindens), Zeitstempel der Lebenszeichen, SQLite. Weiterleiten mit richtigem Absender geht sofort.
- **Von selbst:** nach 3 s und 8 s Pause kein Ruhen, nach 13 s und 30 s ja (der Grenzwert von workerd liegt dazwischen, vermutlich 10 s). Lebenszeichen alle 2 s ändern daran nichts.
- **Einschränkung:** Variablen auf Modulebene überleben lokal (Zähler im Modul = Zahl der Konstruktoren). Das Isolat bleibt also; ob Cloudflare es verwirft, lässt sich lokal nicht zeigen.
- `webSockets: 'close'` statt `'hibernate'` schliesst beide Clients mit 1006 (wie ein neues Hochladen des Workers).

### Alarm

- `setAlarm` läuft lokal. Gesetzt auf 2 s, dann das Ruhen ausgelöst: Der Alarm kam 10 bis 18 ms spät (zwei Läufe), weckte das Durable Object (Konstruktor neu) und erreichte beide ruhenden Verbindungen.
- Gesetzt auf 20 s ohne Eingriff (ruht nach rund 10 s von selbst): 28 ms spät, weckte ebenfalls.
- Wiederholend alle 2 s, solange mindestens zwei verbunden sind: 10 Alarme in 18 s. Weil das Durable Object nach rund 10 s ruht, weckt bei 2 Minuten Abstand jeder Alarm das Durable Object.

### Verschwundene Gegenseite

**Prozess hart beendet** (Kindprozess, `TerminateProcess`; Windows bricht die TCP-Verbindung sofort ab): workerd meldet nach 72 bis 163 ms (zwei Läufe) `webSocketError` mit „internal error; reference = …“ (im Log von workerd `WSARecv(): #64 Der angegebene Netzwerkname ist nicht mehr verfügbar`), **nicht** `webSocketClose`. Die Verbindung ist danach aus `getWebSockets()` verschwunden; `ws.send` an sie gibt es nicht mehr, der Vermittler antwortet `nicht-da`. Mit Behandlung in `webSocketError` kam `weg` nach 75 bis 167 ms bei den anderen an; ohne sie kam in 15 s keines.

**Leitung stumm ohne Abbau** (TCP-Proxy, der nicht mehr weiterreicht, aber nichts schliesst; wie Schlaf oder Netzausfall), mit 6 s Grenze und Alarm alle 2 s:

- `ws.send` an die stumme Verbindung wirft nie, `readyState` bleibt 1. Auch 100 Pakete zu 64 KB (6,5 MB) nahm sie ohne Fehler an.
- Ein stummer Empfänger bremst die anderen nicht: Ein kleines Paket von A an B direkt hinter den 6,5 MB an den Stummen kam nach 267 bis 312 ms an (darin das Hochladen der 6,5 MB von A), das nächste nach 3 ms.
- Erkannt nur über `getWebSocketAutoResponseTimestamp`: `weg` (verstummt) nach 6,0 s (letztes Lebenszeichen 0,5 s vor dem Verstummen, Grenze 6 s, Alarm alle 2 s).
- Nach `ws.close(4002)` bleibt die Verbindung in `getWebSockets()` mit `readyState` 2 (schliessend), nach 8 s immer noch, ohne `webSocketClose`. Erst als der Proxy die TCP-Verbindung abbaute, kam nach 24 ms `webSocketError`, und sie verschwand. Der Spike vermerkt deshalb „verstummt“ an der Verbindung und übergeht sie bei Anwesenheit und Weiterleiten.

### Grösse einer Nachricht

| Bytes | Ergebnis |
|---|---|
| 1 MiB | weitergeleitet, 46 bis 84 ms |
| 4 MiB (+64) | weitergeleitet, 218 bis 245 ms |
| 16 MiB | weitergeleitet, 732 bis 1079 ms |
| 33 MiB | workerd schliesst die Verbindung des Senders mit 1009 „Message is too large: 34603008 > 33554432“ |

Die Grenze von 32 MiB entspricht der Doku von Cloudflare. Ein Paket bis 4 MiB geht; die Grenze von 4 MiB muss der Vermittler selbst durchsetzen. Ein grosses Paket hält alles auf derselben Verbindung auf: 4 MiB brauchten lokal eine Viertelsekunde.

### Speicher im Weg einer Nachricht

Im ersten Echo-Lauf erhöhte der Vermittler bei jeder Nachricht einen Zähler in SQLite und schrieb kleine Pakete ins Protokoll. Gegenprobe mit dem Weg ohne Shell (Gastgeber schickt die Eingabe sofort zurück), je 200 Tasten, abwechselnd:

| Vermittler schreibt pro Nachricht | Median | 95. Perzentil |
|---|---|---|
| ja (zwei Läufe) | 4,8 / 5,1 ms | 6,7 / 6,9 ms |
| nein (zwei Läufe) | 2,4 / 2,4 ms | 3,5 / 3,9 ms |

Das passt zur Ausgabe-Sperre von Durable Objects: Nach einem Schreibvorgang hält die Laufzeit ausgehende Nachrichten zurück, bis er bestätigt ist. Lokal mit SQLite im Arbeitsspeicher kostet das 2,5 ms pro Weg; bei Cloudflare wartet die Sperre auf das dauerhafte Speichern (nicht gemessen). Die Zahlen unten stammen deshalb aus dem Lauf ohne Schreiben.

## Echo

**Messung:** Der Gast tippt Buchstaben. Gemessen wird von der Taste (vor der künstlichen Verzögerung) bis zum ersten Ausgabestück beim Gast, dessen sichtbarer Text (ohne Escape-Sequenzen) den Buchstaben enthält. Danach 40 ms Ruhe, alle 40 Tasten `Ctrl+C` (nicht gemessen), damit die Zeile nicht wächst. 10 Tasten zum Aufwärmen, 120 gemessen. Der Gastgeber schickt jedes Ausgabestück sofort und nennt darin die Zeit seit dem Eingang der Eingabe; so lässt sich der Anteil von ConPTY und Shell abziehen. Die künstliche Verzögerung liegt in Gast und Gastgeber vor dem Senden; `setTimeout` allein lieferte unter Windows 58 bis 62 statt 50 ms, deshalb Timer bis kurz vorher und dann `setImmediate` (Ist: Median 50,0 bzw. 150,0 ms, 95. Perzentil höchstens 50,6 bzw. 150,6 ms). „Lokal“ heisst: Shell in node-pty im selben Prozess, Taste direkt hinein, ohne Vermittler und ohne Verschlüsselung. Im Gastgeber beantwortet `@xterm/headless` die Anfrage `ESC[c` der ConPTY beim Start (Antwort `ESC[?1;2c`), wie es der Spiegel tun soll.

Alle Zeiten in ms, Lauf ohne Schreiben im Vermittler:

| Fall | Median | 95. Perzentil | Mittel | Max | davon Gastgeber: Eingang bis Ausgabe (Median / p95) | davon Vermittler, WebSocket, Krypto (Median / p95) |
|---|---|---|---|---|---|---|
| lokal cmd | 1,2 | 7,4 | 2,5 | 20,8 | – | – |
| lokal PowerShell | 3,5 | 25,6 | 7,5 | 59,7 | – | – |
| ohne Shell, 0 ms | 2,0 | 2,9 | 2,2 | 6,4 | 0,1 / 0,1 | 1,9 / 2,8 |
| cmd, 0 ms | 2,7 | 4,4 | 3,0 | 15,0 | 0,4 / 1,0 | 2,2 / 3,3 |
| PowerShell, 0 ms | 3,7 | 53,6 | 9,0 | 85,2 | 1,2 / 43,0 | 2,4 / 7,5 |
| cmd, 50 ms je Richtung | 103,4 | 104,3 | 103,5 | 105,4 | 0,5 / 0,8 | 2,8 / 3,5 |
| PowerShell, 50 ms je Richtung | 105,0 | 108,3 | 105,2 | 116,3 | 1,5 / 3,3 | 3,1 / 4,4 |
| cmd, 150 ms je Richtung | 304,3 | 311,1 | 305,2 | 333,1 | 0,7 / 3,4 | 3,6 / 6,5 |
| PowerShell, 150 ms je Richtung | 305,3 | 315,6 | 307,2 | 389,2 | 1,6 / 7,9 | 3,3 / 5,9 |

Ein früherer Lauf (Vermittler mit Zähler im Speicher, Rechner stärker belastet) ergab: lokal cmd 0,4 / 2,1, lokal PowerShell 1,8 / 8,1, ohne Shell 8,6 / 16,0, cmd 8,3 / 16,0, PowerShell 11,5 / 40,1, 50 ms 109,4 / 117,5 (cmd) und 111,9 / 116,9 (PowerShell), 150 ms 307,4 / 312,0 und 313,5 / 322,8 (Median / 95. Perzentil). Keine Taste ging verloren.

**Anteil von ConPTY und Shell:** im Median 0,4 bis 1,2 ms bei cmd und 1,2 bis 3,5 ms bei PowerShell 7, je nach Last. Das 95. Perzentil von PowerShell (bis 43 ms im Gastgeber, bis 85 ms gesamt) stammt aus PSReadLine selbst, nicht aus Netz oder Vermittler. Bei 50 ms je Richtung sind ConPTY und Shell rund 1 % des Echos, der lokale Vermittler mit beiden WebSocket-Strecken und der Verschlüsselung 2 bis 4 %; der Rest ist die Verzögerung. Über das Internet bestimmt also allein die Leitung, wie schnell ein Echo kommt; dass die erste Ausgabe nach einer Eingabe sofort weggeht (Spezifikation „Bündeln“), ist dafür entscheidend.

## Erneut ausführen

In Git Bash aus `spikes/fernsteuerung/vermittler/` (die Skripte entfernen geerbte `THUB_*` und `TERMHUB_*` zusätzlich selbst; Rohdaten landen in `%TEMP%\thub-vermittler-*` bzw. `%TEMP%\thub-echo-*`):

- Verschlüsselung, Node: `unset ${!THUB_@} ${!TERMHUB_@}; node noise-pruefen.mjs`
- Verschlüsselung, Electron: `unset ${!THUB_@} ${!TERMHUB_@}; ELECTRON_RUN_AS_NODE=1 ../../../node_modules/electron/dist/electron.exe noise-pruefen.mjs`
- Vermittler (rund 3 Minuten; `--schnell` rund 1 Minute ohne die langen Pausen, `--nur-groesse` nur Teil C): `unset ${!THUB_@} ${!TERMHUB_@}; node vermittler-pruefen.mjs`
- Echo (rund 4 Minuten; `--zaehlen=1` mit Schreiben im Vermittler, `--nur=cmd-50,pwsh-150` einzelne Fälle, `--tasten=200`): `unset ${!THUB_@} ${!TERMHUB_@}; node echo.mjs --zaehlen=0`

Die Testvektoren liegen in `vektoren-kk.json`; neu heruntergeladen wurden sie in einen eigenen Ordner unter `%TEMP%` und nur als Daten gelesen.

## Folgen für den Plan

Die Grundlagen tragen: Noise KK mit `node:crypto`, Ed25519 mit Web Crypto im Worker, Durable Object mit Hibernation, Lebenszeichen über die Laufzeit, Alarm, Grund einer Ablehnung über eine gewöhnliche Anfrage, Pakete bis 4 MiB. Abweichungen und Ergänzungen:

1. **Kein Schreiben in den Speicher beim Weiterleiten** (Spezifikation „Vermittler“, Ticket 62 Punkt 2). Ergänzen: Im Weg eines weitergeleiteten Pakets und einer Anwesenheitsmeldung schreibt das Durable Object nichts in seinen Speicher, auch keine Zähler oder Protokolle; Angaben zur Verbindung stehen nur an ihr (`serializeAttachment`, Tags). Grund: Die Ausgabe-Sperre hält sonst jedes Paket auf, bis der Schreibvorgang bestätigt ist (lokal 2,4 → 4,8 bis 5,1 ms pro Echo). Der Speicher bleibt dem Raum beim Koppeln (Ticket 64) vorbehalten.
2. **`webSocketError` gilt wie `webSocketClose`** (Spezifikation „Anwesenheit“, Ticket 62 Punkte 1 und 2). Ergänzen: Der Vermittler meldet einen Rechner auch dann als getrennt, wenn seine Verbindung mit einem Fehler endet; ein hart beendeter Prozess endet lokal nur so. Akzeptanzkriterium für `test:relay`: Ein Rechner als eigener Prozess, hart beendet, erscheint bei den anderen als getrennt.
3. **Verstummte Verbindung nach `close()` selbst als getrennt führen** (Spezifikation „Verschwundene Rechner“, Ticket 62 Punkt 1). Ergänzen: Nach dem Trennen eines verstummten Rechners vermerkt der Vermittler das an der Verbindung, weil sie bis zum Abbruch der TCP-Verbindung in `getWebSockets()` bleibt (lokal unbegrenzt); er übergeht sie bei Anwesenheit, Weiterleiten (Antwort „nicht da“), beim Ersetzen und bei der Bedingung „mindestens zwei verbunden“ für den Alarm. `ws.send` an eine stumme Verbindung wirft nie; erkennen lässt sie sich nur über das Alter des Lebenszeichens, wie geplant.
4. **Unterschrieben werden Host und Pfad, ohne Schema** (Spezifikation „Kennung beweisen“, Ticket 62 Punkt 1: „Adresse, Kennung und Zeit“). Präzisieren: „Adresse“ heisst Host samt Port und Pfad (`thub-abc123.konto.workers.dev/verbinden`), weil der Worker `https://…` sieht, THub aber `wss://…` öffnet.
5. **Ruhen in Teststelle 3 ist Pflicht** (Ticket 62 Akzeptanzkriterium `test:relay` „soweit Ticket 59 einen Weg fand“, Ticket 64 „auch nach dem Ruhen“). Der Weg: `Miniflare#unsafeEvictDurableObject(<Worker>, <Klasse>, { name, webSockets: 'hibernate' })`, beobachtet über einen Zähler im Konstruktor; die Einschränkung streichen. Zu prüfen sind danach Weiterleiten mit richtigem Absender, Anwesenheit, Alter des Lebenszeichens, Ablauf des Raums und der Alarm. In die Hinweise von Ticket 62: Von selbst ruht das Durable Object lokal nach 8 bis 13 s ohne Nachricht, auch mit Lebenszeichen. Variablen auf Modulebene überleben lokal; dass das Programm dort keinen Zustand hält, kann kein Test zeigen, das prüft das Review.
6. **Lebenszeichen als genau dieser Text** (Ticket 62 Punkt 5, Hinweis). Die Laufzeit vergleicht den Text genau; jede andere Nachricht weckt das Durable Object und zählt als Anfrage. Das Lebenszeichen ist deshalb eine feste Textnachricht und nie Teil eines Pakets.
7. **Fehler im Worker selbst abfangen** (Ticket 62 Punkt 2, „Fehler des Durable Object fängt der Worker“). Ergänzen: auch Fehler bei der Prüfung von Schlüssel und Unterschrift; eine ungefangene Ausnahme liefert in `miniflare` 500 mit Stack als Text, bei Cloudflare eine eigene Seite. THub wertet nur ein JSON mit `grund` aus und alles andere als „Fehler“.
8. **Alarm und Tageslimit** (Spezifikation „Übertragung und Limit“, Ticket 71): Weil das Durable Object nach rund 10 s ruht, weckt jeder Alarm es; bei zwei dauerhaft verbundenen Rechnern sind das 30 pro Stunde, 720 pro Tag. Ob Cloudflare sie auf die 100'000 Anfragen anrechnet, ist nicht belegt; das Ziel von Ticket 71 (rund 90'000 von 100'000) hat dafür Platz. In Ticket 72 mit echtem Cloudflare nachsehen.
9. **Grosse Pakete halten das Echo auf** (Spezifikation „Verschlüsselte Sitzung“, Ticket 66 und 71, nur Hinweis): Ein Paket von 4 MiB brauchte lokal eine Viertelsekunde durch den Vermittler, und alles dahinter auf derselben Verbindung wartet; über eine langsame Leitung entsprechend länger. Die Grenze von 4 MiB bleibt, aber ein Bild sollte komprimiert deutlich kleiner sein, und Ausgabe nach einer Eingabe nicht hinter einem grossen Bild warten.
10. **Verschlüsselung: Plan gilt** (Ticket 64 Punkt 1). Ergänzen in den Hinweisen: Prüfdatei `spikes/fernsteuerung/vermittler/vektoren-kk.json` mit den drei Vektoren und Lizenzen (frei übernehmbar); in allen drei Sammlungen wechselt die Richtung auch nach dem Handshake mit jeder Nachricht; `crypto.hkdfSync` mit Salz `ck` und leerer info ist die HKDF von Noise. Der Aufwand (unter 0,1 ms für 64 KB in Electron) spielt keine Rolle.
11. **Echo: Plan gilt.** Lokal kosten Vermittler, beide WebSocket-Strecken und die Verschlüsselung zusammen 2 bis 4 ms, ConPTY und Shell im Median 0,4 bis 3,5 ms. Für eine direkte Verbindung (WebRTC) gibt es aus diesen Zahlen keinen Grund; die echte Leitung zeigt erst Ticket 72.
