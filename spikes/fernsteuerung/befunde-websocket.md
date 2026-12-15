# Befunde Ticket 59: `WebSocket` aus `net`

Stand 2026-12-09. Teil der Vorprüfung zu [Ticket 59](../../docs/tickets/59-vorpruefung-fernsteuerung.md), Frage „`WebSocket` aus `net`“. Wegwerf-Code unter `spikes/fernsteuerung/websocket/`. Alles lief nur lokal: Electron-Hauptprozess ohne Fenster gegen eigene Server in Node auf `127.0.0.1` mit zufälligen Ports, kein Cloudflare, keine Anfrage an die echte THub, kein Proxy für Windows (nur für eigene Sessions). Installiert wurde nichts; `ws` 8.21.0 liegt schon als Abhängigkeit von `miniflare` in `spikes/fernsteuerung/node_modules`.

## Kurz

- **Ablehnung:** Der Client bekommt `error` (ein leeres `Event` ohne Felder) und `close` mit Code 1006, `wasClean: false` und einem **Grund von Chromium mit Status**: „Error during WebSocket handshake: Unexpected response code: 429 (net::ERR_FAILED)“. Bei 401 steht dort nur „HTTP Authentication failed; no valid credentials available (net::OK)“, ohne Zahl. Den Text der Antwort gibt es nie. `net.fetch` mit denselben Kopfzeilen liefert Status, Kopfzeilen und Text vollständig. Kopfzeilen eines Upgrades lassen sich mit `net.fetch` nicht schicken (`net::ERR_INVALID_ARGUMENT`). Antwortet der Server auf den Aufbau nie, gibt Chromium erst nach 240 s auf.
- **Kopfzeilen:** Eigene Kopfzeilen kommen unverändert an (44, 64, 200 Zeichen, `Authorization`, auch 8 KB). Chromium setzt selbst `Origin` (http-Gegenstück der Adresse), `User-Agent` (mit App-Name und Version), `Accept-Language`, `Accept-Encoding`, `Pragma`/`Cache-Control: no-cache` und bietet immer `permessage-deflate` an. Cookies nur mit `useSessionCookies: true`. `Origin` in `headers` wird stillschweigend übergangen (dafür gibt es die Option `origin`).
- **Rückstau:** `bufferedAmount` zeigt nur, was Electron noch nicht an den Netzwerk-Dienst von Chromium übergeben hat. Bis rund 128 KiB pro `send()` gehen sofort weg; liest die Gegenseite nicht, verschwinden lokal rund 320 KiB spurlos in Puffern, danach wächst `bufferedAmount` 1:1. **Es gibt keine Grenze:** 611 MiB nahm `send()` ohne Fehler an, der Hauptprozess wuchs entsprechend. Ein Ereignis beim Leerlaufen gibt es nicht.
- **Getrennt:** FIN oder RST ohne Close-Frame melden sich nach 1 bis 2 ms als `close` 1006 (ohne `error`). Eine verstummte Verbindung meldet nie etwas, Chromium schickt keine Pings. **`close()` gegen eine stumme Gegenseite endet erst nach 60 s**, mit vollem Sendepuffer auch in 90 s nicht.
- **Proxy:** `session.setProxy` gilt für `WebSocket` (immer über CONNECT, auch `ws://`) und für `fetch` derselben Session, nicht für `net.fetch`. `<-loopback>` hebt die Ausnahme für den eigenen Rechner auf. Lehnt der Proxy ab: `net::ERR_TUNNEL_CONNECTION_FAILED`, bei 407 „Proxy authentication failed“, Proxy nicht erreichbar: `net::ERR_PROXY_CONNECTION_FAILED`. Ein `login`-Ereignis gibt es nicht.
- **Vor `ready`:** `new net.WebSocket` und `net.fetch` werfen. **Ende:** Bei `app.quit()`, `app.exit()` und `process.exit()` schickt Electron einen Close-Frame 1001 und setzt die Verbindung dann zurück, sofort; ein harter Abbruch ergibt nach rund 0,8 s ein RST.

## Versionen

| Was | Version |
|---|---|
| THub (Arbeitsstand) | 0.9.1, Zweig `fernsteuerung` |
| Electron | 45.4.1 (Chromium 156.0.8078.100, Node 24.22.3) |
| Node für die Server | 24.22.1 |
| `ws` (Echo-Server) | 8.21.0, aus `spikes/fernsteuerung/node_modules` (Abhängigkeit von `miniflare`) |
| Windows | 11 Pro 10.0.26300.9974 |
| Rechner | Intel Core i7-12800H, 64 GB; andere Agenten liefen gleichzeitig. |

## Aufbau

Alle Dateien in `spikes/fernsteuerung/websocket/`:

| Datei | Zweck |
|---|---|
| `run.mjs` | Runner unter Node: startet die Server, entfernt geerbte `THUB_*`, `TERMHUB_*` und `ELECTRON_RUN_AS_NODE`, startet `node_modules/electron/dist/electron.exe client.mjs` mit eigenem Datenordner im Temp, harter Zeitgrenze (Client und Runner) und schreibt `ergebnisse/<teil>.json`. Beendet nur den eigenen Prozessbaum, solange er läuft. |
| `server.mjs` | HTTP-Server mit Upgrade: Ablehnungen (401, 429, 500, 503, auch mit `WWW-Authenticate`), Abbrüche, falscher `Sec-WebSocket-Accept`, Umleitung, stummer Aufbau; Echo über `ws` mit und ohne `permessage-deflate`; ein **roher WebSocket-Server**, der Frames zählt (Daten, Ping, Pong, Close mit Code) und sich über `GET /ctl` fernsteuern lässt (Lesen anhalten, drosseln, Close-Frame, FIN, RST, Ping, verstummen). Dazu ein kleiner HTTP-Proxy mit CONNECT und absoluten Adressen, Modus `ok`, `403`, `407`, `schliessen`. |
| `client.mjs` | Electron-Hauptprozess ohne Fenster: Fehlerfänger (kein Fehlerdialog), `app.setName('THub-Spike-WebSocket')`, `app.setPath('userData', <Temp>)`, keine GPU-Beschleunigung, keine Einzelinstanz-Sperre, kein Debug-Port. Lädt `teile.mjs`. |
| `teile.mjs` | Die Prüfungen je Teil. Steuert den rohen Server über `node:http` (nicht über Chromium). |
| `ergebnisse/*.json` | Rohdaten aller Läufe: Ereignisse von Client, Server und Proxy mit Zeit. Keine Pfade, keine Namen; die Schlüssel sind Zufall. |

Erneut ausführen, jeweils aus dem Wurzelordner von THub (ohne laufende THub-Variablen, der Runner entfernt sie ohnehin):

```text
node spikes/fernsteuerung/websocket/run.mjs ablehnung        # Frage 1, rund 12 s
node spikes/fernsteuerung/websocket/run.mjs aufbau --aufbau=300  # Frage 1, Aufbau ohne Antwort, rund 240 s
node spikes/fernsteuerung/websocket/run.mjs kopfzeilen       # Frage 2, rund 2 s
node spikes/fernsteuerung/websocket/run.mjs rueckstau        # Frage 3, rund 2,5 min
node spikes/fernsteuerung/websocket/run.mjs getrennt         # Frage 4, rund 2 min
node spikes/fernsteuerung/websocket/run.mjs still --still=300    # Frage 4, stille Verbindung, 300 s
node spikes/fernsteuerung/websocket/run.mjs proxy            # Frage 5, rund 2 s
node spikes/fernsteuerung/websocket/run.mjs vorready         # Frage 6, unter 1 s
node spikes/fernsteuerung/websocket/run.mjs ende             # Frage 6, sechs Starts, rund 16 s
node spikes/fernsteuerung/websocket/run.mjs diagnose         # Proxy-Entscheidung der Standard-Session
node spikes/fernsteuerung/websocket/run.mjs proxywahl        # erste Verbindung: Standard-Session, Partition, direct
node spikes/fernsteuerung/websocket/run.mjs alle             # alles ausser aufbau, still, diagnose, proxywahl
```

Die Zeiten zwischen Server und Client stammen aus `Date.now()` beider Prozesse auf demselben Rechner (ms genau).

## 1. Ablehnung

Kopfzeilen bei jedem Versuch: `X-THub-Zugang` (44 Zeichen) und `Authorization: Bearer …`. Danach je ein `net.fetch` auf dieselbe Adresse mit `http://` und denselben Kopfzeilen (`ergebnisse/ablehnung.json`).

| Fall | Ereignisse | `close` (Code, Grund) | nach | `net.fetch` danach |
|---|---|---|---|---|
| 401 | `error`, `close` | 1006, „HTTP Authentication failed; no valid credentials available (net::OK)“ | 3 bis 10 ms (erste Verbindung im Prozess 260 bis 350 ms) | 401 „Unauthorized“, Kopfzeilen und Text `{"grund":"zugang",…}` |
| 401 mit `WWW-Authenticate: Basic` oder `Bearer` | `error`, `close` | wie 401 | 3 bis 10 ms | 401 samt `www-authenticate`; kein `login`-Ereignis, mit und ohne Handler |
| 429 mit `Retry-After: 3600` | `error`, `close` | 1006, „Error during WebSocket handshake: Unexpected response code: 429 (net::ERR_FAILED)“ | 2 ms | 429 samt `retry-after: 3600` und Text |
| 500 | `error`, `close` | 1006, „… Unexpected response code: 500 (net::ERR_FAILED)“ | 9 ms | 500 samt Text |
| 503 | `error`, `close` | 1006, „… Unexpected response code: 503 (net::ERR_FAILED)“ | 12 ms | 503 samt Text |
| 302 auf `/echo` | `error`, `close` | 1006, „… Unexpected response code: 302 (net::ERR_FAILED)“ (keine Umleitung) | 12 ms | – |
| Server trennt beim Upgrade sofort | `error`, `close` | 1006, „Connection closed before receiving a handshake response (net::ERR_EMPTY_RESPONSE)“ | 11 ms | wirft `Error: net::ERR_EMPTY_RESPONSE` |
| Server trennt mitten in der Antwort | `error`, `close` | 1006, „Error during WebSocket handshake: net::ERR_CONNECTION_CLOSED“ | 70 ms | – |
| falscher `Sec-WebSocket-Accept` | `error`, `close` | 1006, „Error during WebSocket handshake: Incorrect 'Sec-WebSocket-Accept' header value (net::ERR_FAILED)“ | 12 ms | – |
| niemand lauscht | `error`, `close` | 1006, „Error in connection establishment: net::ERR_CONNECTION_REFUSED“ | 1 ms | wirft `Error: net::ERR_CONNECTION_REFUSED` |
| Server antwortet nie | nichts in 10 s; `readyState` bleibt 0 | erst nach `close()`: 1006, Grund leer, **ohne `error`**, sofort | – | – |
| Server antwortet nie, ohne `close()` | `error`, `close` | 1006, „WebSocket opening handshake timed out (net::ERR_TIMED_OUT)“ | **240 s** | – |

- Das `error`-Ereignis ist ein nacktes `Event`: keine Felder ausser den üblichen, kein `message`. Alles Wissen steckt im `reason` des `close`-Ereignisses. Das ist eine Eigenheit von Electron (der Standard für Browser sieht hier einen leeren Grund vor) und kein festes Format; sicher erkennbar sind `net::ERR_[A-Z_]+` und `response code: (\d{3})`.
- `net.fetch` wirft bei Netzfehlern ein `Error` mit genau der Chromium-Kennung als `message` (`net::ERR_CONNECTION_REFUSED`, `net::ERR_EMPTY_RESPONSE`), sonst liefert es die Antwort mit Status, Kopfzeilen und Text. Beim Server kommen dieselben eigenen Kopfzeilen an (Namen klein geschrieben), dazu `Sec-Fetch-Site/Mode/Dest`, kein `Origin`.
- `net.fetch` mit `Upgrade`, `Connection`, `Sec-WebSocket-Key` und `-Version` wirft `net::ERR_INVALID_ARGUMENT`. Der Vermittler muss den Grund also auf eine gewöhnliche Anfrage ohne Upgrade nennen (so steht es in Ticket 62).
- `send()` im Zustand CONNECTING wirft `InvalidStateError: Still in CONNECTING state.`
- **Aufbau ohne Antwort:** Chromium gibt erst nach 240 s auf (`run.mjs aufbau`: 240'081 ms). Vorher bleibt `readyState` 0 ohne jedes Ereignis.

**Hänger:** Zweimal (vermutlich dreimal) erreichte in einem frischen Electron-Prozess keine Verbindung den Server, weder `WebSocket` noch `net.fetch`, ohne jedes Ereignis: einmal 100 s lang über vier neue Verbindungen hinweg (je 15 s ohne `close`, 10 s ohne `fetch`-Antwort), einmal 10 s bis zum Abbruch des Laufs. Der Server antwortete gleichzeitig anderen Clients. Einmal lief davor ein von aussen abgebrochener Lauf, dessen Electron-Prozesse sich minutenlang nicht beenden liessen; das andere Mal lief nichts Eigenes daneben. Danach liefen alle Läufe normal. Die Proxy-Erkennung ist als Ursache nicht belegt: Windows hat hier „Einstellungen automatisch erkennen“ an, aber in sechs Läufen von `run.mjs proxywahl` öffneten Standard-Session, neue Partition mit Proxy von Windows und neue Partition mit `mode: 'direct'` alle gleich schnell (erste Verbindung 69 bis 225 ms, erste `resolveProxy` 66 bis 196 ms, auch bei `direct`; Ergebnis immer `DIRECT`). Die Ursache bleibt offen; der Rechner war durch viele Electron-Prozesse anderer Agenten stark belastet. Für den Port heisst das: eigene Zeitgrenzen für Aufbau und `fetch`, und ein Aufbau, der an der Zeitgrenze scheitert, zählt wie jeder andere Fehlversuch (neu verbinden mit wachsendem Abstand), nicht als „Zugang abgelehnt“.

## 2. Kopfzeilen

Beim Server angekommen (`ergebnisse/kopfzeilen.json`, Reihenfolge wie gesendet):

```text
Host: 127.0.0.1:<port>
Connection: Upgrade
Pragma: no-cache
Cache-Control: no-cache
X-THub-Zugang: <44 Zeichen Base64>
X-THub-Signatur: <200 Zeichen Base64>
X-THub-Kennung: <64 Zeichen hex>
Authorization: Bearer <44 Zeichen>
Upgrade: websocket
Origin: http://127.0.0.1:<port>
Sec-WebSocket-Version: 13
User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) THub-Spike-WebSocket/45.4.1 Chrome/156.0.8078.100 Electron/45.4.1 Safari/537.36
Accept-Encoding: gzip, deflate, br, zstd
Accept-Language: de
Sec-WebSocket-Key: <zufällig>
Sec-WebSocket-Extensions: permessage-deflate; client_max_window_bits
```

- **Eigene Kopfzeilen** kommen unverändert an, mit Gross- und Kleinschreibung. Eine Kopfzeile mit 8 KB kam an; 32 KB und 128 KB lehnte der Node-Server mit 431 ab (seine Grenze von 16 KB, nicht die von Chromium). Zeilenumbruch im Wert oder leerer Name: `TypeError: Invalid header name or value` schon im Konstruktor. Nicht-ASCII (`Zürich`) geht als UTF-8-Bytes hinaus; Base64 vermeidet die Frage.
- **Was sich überschreiben lässt:** `User-Agent`, `Accept-Language`, `Cache-Control` und `Cookie` (geht dann roh mit). **Stillschweigend übergangen** werden `Origin`, `Host`, `Connection`, `Accept-Encoding`, `Sec-WebSocket-Key`, `Sec-WebSocket-Extensions` und `Sec-WebSocket-Protocol`. `Origin` setzt nur die Option `origin` (`https://thub.local` kam an), Unterprotokolle nur das zweite Argument oder `protocols` (`ws.protocol` ist danach `thub.v1`).
- **User-Agent** enthält App-Name und App-Version (bei THub `THub/0.9.1`), Chromium und Electron. **`Accept-Language`** verrät die Sprache des Systems.
- **Cookies:** Ohne `useSessionCookies` gehen keine mit, auch wenn die Session welche hat, und `Set-Cookie` aus dem Handshake wird nicht gespeichert. Mit `useSessionCookies: true` geht `Cookie: probe=eins` mit und `Set-Cookie` landet in der Session.
- **`permessage-deflate`** bietet Chromium immer an (abschalten lässt es sich vom Client nicht); nimmt der Server an, steht `ws.extensions === 'permessage-deflate'`. Gemessen auf der Leitung (Client an Server, inklusive Rahmen und einer Zählnachricht von rund 12 B):

| Nachricht | Nutzdaten | mit deflate | ohne |
|---|---|---|---|
| Text, wiederholt (Terminal-ähnlich) | 262'144 B | 845 B | 262'204 B |
| Zufall (wie verschlüsselte Pakete) | 262'144 B | 262'277 B | 262'208 B |
| 80 × `x` | 80 B | 21 B | 98 B |

  Für verschlüsselte Pakete bringt es nichts (+69 B je 256 KiB, dazu Rechenzeit). Die Spezifikation komprimiert richtig vor dem Verschlüsseln.
- **Nachrichten:** Text kommt als `string`, Binäres als `Buffer` (`binaryType` ist `nodebuffer`), nach `binaryType = 'arraybuffer'` als `ArrayBuffer`. Grosse Nachrichten gehen in beide Richtungen ohne Grenze auf Seite von Electron: gesendet 4, 32 und 100 MiB (Echo zurück in 99, 699, 1210 ms), empfangen 4, 32, 128 und 200 MiB (57, 253, 1415, 1615 ms). Die Grenze von 32 MiB setzt erst Cloudflare.

## 3. Rückstau

Gegen den rohen Server ohne `permessage-deflate` (`ergebnisse/rueckstau.json`).

**Übergabe bei lesendem Server:**

| `send()` | `bufferedAmount` direkt danach | leer nach |
|---|---|---|
| 1 KiB | 0 | sofort |
| 64 KiB | 0 | sofort |
| 1 MiB | 917'576 (= 1 MiB − 131'000) | 13 ms |
| 16 MiB | 16'646'216 (= 16 MiB − 131'000) | 64 ms |

Rund 128 KiB übernimmt Chromium im selben Aufruf; nur der Rest erscheint in `bufferedAmount`.

**Server liest gar nicht** (Socket pausiert ab dem Handshake), Client schickt alle 2 ms 16 KiB:

| Zeit | gesendet | `bufferedAmount` | übergeben (gesendet − buffered) |
|---|---|---|---|
| 7 ms | 16 KiB | 0 | 16 KiB |
| 0,5 s | 544 KiB | 224 KiB | 320 KiB |
| 2,1 s | 2,1 MiB | 1,8 MiB | 320 KiB |
| 7,8 s | 8,1 MiB | 7,8 MiB | 320 KiB |

- Ab rund **320 KiB (327'608 B) ohne Lesen** wächst `bufferedAmount` genau mit dem Gesendeten. Davon hatte der Server-Prozess 16'957 B in seinen eigenen Puffer gelesen; der Rest steckt im Netzwerk-Dienst von Chromium und in den Puffern von Windows. Über ein echtes Netz kommen Sendepuffer und das, was unterwegs ist, dazu.
- Nach 3 s Ruhe unverändert (8'388'680 B). Liest der Server wieder, ist der Puffer in 75 ms leer und alles (8'716'288 B) angekommen.
- **Antwort auf die Frage:** `bufferedAmount` zeigt nur, was Electron noch nicht an das Netz gegeben hat, nicht, was beim Server fehlt. Kleine Nachrichten an eine Gegenseite, die nichts mehr liest, lassen es bei 0 (siehe Frage 4, Lebenszeichen).

**Langsamer Server** (liest 256 KiB/s), 50 × 1 MiB auf einmal:

- Die 50 `send()` dauern 58 ms, `bufferedAmount` danach 51'511'800. Es sinkt mit 262 KB/s, also genau mit dem Tempo des Servers; zwischen „übergeben“ und „beim Server“ liegen dabei dauernd 650 bis 850 KB.
- Speicher (Arbeitssatz): Hauptprozess 145 → 246 MB nach den `send()`, wieder 136 MB nach dem Leerlaufen. Netzwerk-Dienst unverändert 96 MB. Der Rückstau liegt im Hauptprozess.

**Grenze?** Server liest nicht, 1-MiB-Nachrichten bis 512 MiB, dann eine einzelne von 100 MiB:

| gesendet | `bufferedAmount` | Hauptprozess | `readyState` |
|---|---|---|---|
| 50 MiB | 49,38 MiB | 188 MB | 1 |
| 128 MiB | 127,38 MiB | 266 MB | 1 |
| 256 MiB | 255,38 MiB | 395 MB | 1 |
| 512 MiB | 511,38 MiB | 653 MB | 1 |
| + 100 MiB einzeln | 611,38 MiB | 742 MB | 1 |

- Kein Fehler, kein Ereignis, bis 611 MiB keine Grenze. 50 MB sind also kein Problem für Electron, nur für den Speicher (rund 1 MB Arbeitssatz je MB Rückstau).
- `close()` mit 611 MiB im Puffer: `readyState` sofort 2, aber **kein `close` in 90 s**; erst als der Server die Verbindung abbrach, kam `close` 1006. Danach war der Speicher wieder frei (126 MB). `bufferedAmount` bleibt nach dem Ende stehen (641'073'512), es wird nicht zurückgesetzt.
- Ein Ereignis beim Leerlaufen (`bufferedamountlow`, `drain`) gibt es nicht; wer es wissen will, muss abfragen.

## 4. Getrennt

Gegen den rohen Server (`ergebnisse/getrennt.json`). „Nach“ = von der Aktion des Servers bis zum `close` beim Client.

| Server tut | Client meldet | nach |
|---|---|---|
| Close-Frame 4001 „ersetzt“, dann FIN | nur `close` 4001, „ersetzt“, `wasClean: true`; Client schickt 4001 zurück | 12 ms |
| Close-Frame 4002, TCP bleibt offen | Client antwortet mit Close-Frame, schliesst TCP selbst nach 2 s; `close` 4002, `wasClean: true` | 2013 ms |
| FIN ohne Close-Frame | nur `close` 1006, Grund leer, `wasClean: false` (kein `error`) | 1 ms |
| RST (`resetAndDestroy`) | nur `close` 1006 | 1 ms |
| `destroy()` | nur `close` 1006 | 2 ms |
| Ping | Pong mit denselben Daten, sofort; kein Ereignis beim Client | < 1 ms |
| verstummt (liest nicht, schreibt nicht, TCP offen) | nichts; 20 Lebenszeichen à 1 s, `bufferedAmount` blieb dabei 0 | – |
| verstummt, Client ruft `close(1000)` | `readyState` sofort 2, `close` 1006, Grund leer, `wasClean: false` | **60,0 s** |
| still (liest, schreibt nicht), Client schickt nichts, 30 s | nichts; der Server sah **keinen Ping** und keine Daten von Chromium | – |
| still, 300 s (`run.mjs still`) | nichts; ausser dem Handshake (550 B) kein Byte von Chromium, kein Ping; danach normales `close()` in 3 ms | – |

- Ein `close()` des Clients bei einem gewöhnlichen Server endet in 4 ms mit Code und Grund des Clients (`4100`, „tschüss“ kommt UTF-8 an). Erlaubt sind nur 1000 und 3000 bis 4999; `close(1001)` wirft `InvalidAccessError: The close code must be either 1000, or between 3000 and 4999.` Nach `close()` wirft `send()` nicht, die Daten verschwinden, `bufferedAmount` steigt um ihre Länge.
- Wie lange ein Rechner braucht, der wirklich verschwindet (Netz weg, Schlaf, keine Antwort von TCP), lässt sich lokal nicht nachstellen: Windows bestätigt auf `127.0.0.1` jedes Paket. Mit Daten im Puffer gibt TCP nach seinen Wiederholungen auf; ohne Daten hilft nur das Lebenszeichen der App.

## 5. Proxy

Eigener Proxy in Node (CONNECT und absolute Adressen), eingestellt mit `ses.setProxy` auf einer eigenen Partition (`ergebnisse/proxy.json`). `resolveProxy` zeigt die Entscheidung.

| Einstellung | `WebSocket` (`ws://`) | `ses.fetch` `http://` | `ses.fetch` `https://` |
|---|---|---|---|
| `proxyRules: 127.0.0.1:P` ohne Ausnahme-Regel | direkt (`DIRECT`), Proxy sieht nichts | direkt | direkt |
| dazu `proxyBypassRules: '<-loopback>'` | über `CONNECT 127.0.0.1:S` | `GET http://127.0.0.1:S/…` über den Proxy | `CONNECT` |
| dieselbe Partition über `{ partition }` statt `{ session }` | über `CONNECT` | – | – |
| ohne Session (Standard-Session), `net.fetch` | direkt | direkt | – |
| nur `http=127.0.0.1:P` | über `CONNECT` | über den Proxy | direkt |
| nur `https=127.0.0.1:P` | über `CONNECT` | direkt | `CONNECT` |
| `127.0.0.1:<tot>,direct://` | direkt (Ausweg greift) | direkt | direkt |

- `WebSocket` geht immer durch einen Tunnel, auch `ws://`. Der Proxy sieht dabei nur `Host`, `Proxy-Connection` und `User-Agent`; eigene Kopfzeilen bleiben im Tunnel. Bei `http://` über den Proxy sieht er dagegen alle Kopfzeilen samt Schlüssel.
- **Fehler, wenn der Proxy nicht will:**

| Proxy | `WebSocket` (`close`-Grund, Code 1006) | `ses.fetch` `https://` | `ses.fetch` `http://` |
|---|---|---|---|
| CONNECT mit 403 | „Establishing a tunnel via proxy server failed. (net::ERR_TUNNEL_CONNECTION_FAILED)“ | `net::ERR_TUNNEL_CONNECTION_FAILED` | **Antwort des Proxys**: 403 „Proxy: verboten“ |
| 407 mit `Proxy-Authenticate: Basic` | „Proxy authentication failed (net::OK)“ | `net::ERR_TUNNEL_CONNECTION_FAILED` | Antwort des Proxys: 407 |
| trennt sofort | „Error in connection establishment: net::ERR_EMPTY_RESPONSE“ | `net::ERR_EMPTY_RESPONSE` | `net::ERR_EMPTY_RESPONSE` |
| nicht erreichbar | „Error in connection establishment: net::ERR_PROXY_CONNECTION_FAILED“ | `net::ERR_PROXY_CONNECTION_FAILED` | `net::ERR_PROXY_CONNECTION_FAILED` |

- Ein `login`-Ereignis der App kam bei 407 weder für `WebSocket` noch für `fetch`, auch mit Handler. Ein Proxy mit Basic-Anmeldung geht so nicht. NTLM und Kerberos (Anmeldung mit dem Windows-Konto, häufig in Firmen) macht Chromium selbst; das liess sich lokal nicht prüfen.
- Die Standard-Session folgt dem Proxy von Windows (hier `DIRECT`); `session.setProxy` auf einer eigenen Session ändert daran nichts.

## 6. Vor `app.whenReady` und am Ende

**Vor `ready`** (`ergebnisse/vorready.json`, `app.isReady()` war beim Laden `false`):

- `new net.WebSocket(…)` wirft `Error: net.WebSocket can only be used after app is ready`.
- `net.fetch(…)` wirft synchron `TypeError: Session can only be received when app is ready`, ebenso `session.fromPartition`.
- `net.online` geht (`true`).

**Programm endet mit offener Verbindung** (je ein eigener Start, `ergebnisse/ende.json`; der Server liest und antwortet auf Close-Frames):

| Wie | Server sieht | nach dem Aufruf | `close` beim Client | Prozess weg nach |
|---|---|---|---|---|
| `app.quit()` | Close-Frame **1001**, leerer Grund, dann RST (`ECONNRESET`) | 1 bis 3 ms | nein | 110 bis 360 ms |
| `app.exit(0)` | dasselbe | 1 ms | nein | 260 bis 300 ms |
| `process.exit(0)` | dasselbe | 1 ms | nein | 100 bis 120 ms |
| `ws.close(1000, 'THub endet')`, dann `app.quit()` | Close-Frame 1000 „THub endet“, dann FIN | 0 ms | nein | 90 ms |
| `app.quit()` mit 19 MiB Rückstau (Server liest nicht) | nichts Lesbares; `quit` wartet nicht auf den Puffer | – | nein | 120 bis 130 ms |
| harter Abbruch (`taskkill /F`) | RST, kein Close-Frame | 0,83 bis 0,89 s | – | 0,85 bis 0,98 s |

`before-quit`, `will-quit` und `quit` kommen bei `app.quit()` wie gewohnt; die Verbindung ist dabei noch offen (`readyState` 1).

**Nebenbefund Umgebung:** Nach `app.exit(0)` am Ende eines Laufs verging bis zum Ende des Prozesses mal 25 ms, mal 10 bis 42 s, auch ohne offene Verbindung; zweimal hingen hart beendete Electron-Prozesse minutenlang im Beenden. Das passt zu einem stark belasteten Rechner (viele Electron-Prozesse anderer Agenten) und gehört nicht zum WebSocket; in den Läufen zu Frage 6 endeten alle Prozesse unter 0,4 s.

## Folgen für den Plan

Der Weg über Chromium trägt: eigene Kopfzeilen, Proxy der Session, grosse Nachrichten, sauberes Ende. Abweichungen und Ergänzungen:

1. **Spezifikation „Verbindung“ → „Grund einer Ablehnung“:** Der Satz „`WebSocket` nennt bei einem gescheiterten Aufbau weder Status noch Text“ stimmt für Electron nur halb. Richtig: Das `error`-Ereignis ist leer, aber das folgende `close` (Code 1006) trägt im `reason` den Text von Chromium mit dem Status (ausser bei 401) oder der Kennung `net::ERR_…`. Den Text der Antwort gibt es nie. Der Plan mit dem `fetch` danach gilt; der Port nutzt den `reason` zusätzlich: Steht darin `net::ERR_…` ohne HTTP-Antwort (`CONNECTION_REFUSED`, `NAME_NOT_RESOLVED`, `PROXY_CONNECTION_FAILED`, `TUNNEL_CONNECTION_FAILED` …), ist es „kein Netz“ bzw. Proxy, und der `fetch` scheitert ohnehin gleich. Den `reason` nur mit Mustern lesen (`net::ERR_[A-Z_]+`, `response code: (\d{3})`), nie als festes Format.
2. **Ticket 62, Punkt 4 (Port Vermittler-Verbindung):** Nicht `net.fetch`, sondern `fetch` **derselben Session** wie der `WebSocket` (`ses.fetch`). `net.fetch` läuft immer über die Standard-Session und ignoriert einen Proxy, den der Test über eine eigene Session setzt. Der Port bekommt die Session (oder Partition) hineingereicht; im Betrieb die Standard-Session, in der Abnahme von Ticket 62 eine eigene mit Proxy und `<-loopback>`.
3. **Ticket 62, Punkt 2 (Antwort des Workers):** Die Antwort auf die gewöhnliche Anfrage muss als Antwort des Vermittlers erkennbar sein (eigene Kopfzeile wie `X-THub-Grund` oder JSON mit eigenem Feld), nicht nur am Status. Ein Proxy kann selbst 403 oder 407 antworten (bei `http://` gemessen); ohne Kennzeichen wird daraus „Zugang abgelehnt“. Eine Antwort ohne Kennzeichen gilt als „Fehler“ bzw. Proxy. Der Worker darf 401 auch mit `WWW-Authenticate` schicken; es kommt kein `login` und nichts hängt.
4. **Ticket 62, Punkt 4/5 (Zeitgrenzen):** Chromium gibt einen Aufbau ohne Antwort erst nach 240 s auf, und `fetch` kann hängen (siehe „Hänger“ in Frage 1). Der Port braucht eine eigene Zeitgrenze für den Aufbau (Vorschlag 20 s, danach `close()`; das `close` kommt dann sofort) und `AbortSignal.timeout` für den `fetch`.
5. **Ticket 62, Punkt 5 (Lebenszeichen, neu verbinden):** **Nie auf `close` warten.** Gegen eine stumme Gegenseite kommt `close` erst 60 s nach `close()`, mit vollem Sendepuffer auch in 90 s nicht (erst, wenn die Gegenseite TCP abbricht). Wenn THub eine Verbindung aufgibt (zwei Lebenszeichen fehlen, Einschlafen, Aufwachen, „Vermittler vergessen“), ruft es `close()`, betrachtet sie im selben Moment als beendet, übergeht alle späteren Ereignisse dieser Instanz und baut sofort bzw. nach dem üblichen Abstand die nächste auf. Das gilt besonders nach dem Aufwachen: Eine im Schlaf gestorbene Verbindung sieht aus wie die stumme hier. Das Lebenszeichen der App bleibt nötig: Chromium schickt keine Pings, und eine stumme Verbindung meldet nichts.
6. **Spezifikation „Übertragung und Limit“ → „Rückstau“:** Der Satz „Er zeigt nur den Weg bis Cloudflare“ ist zu optimistisch: `bufferedAmount` zeigt nicht einmal den Weg bis Cloudflare, sondern nur, was noch nicht an den Netzwerk-Dienst von Chromium übergeben ist (rund 128 KiB je `send()` und mindestens 320 KiB Puffer dahinter bleiben unsichtbar). Die Quittungen des Gasts sind damit die einzige echte Rückmeldung; der Plan gilt. **Ergänzen:** eine Obergrenze für `bufferedAmount` (Vorschlag: ab 1 MiB keine Ausgabe mehr senden, nur Quittungen, Lebenszeichen und Eingaben; ab z. B. 8 MiB die Verbindung aufgeben), weil Electron jeden Rückstau ohne Grenze im Hauptprozess hält (611 MiB gemessen). Den Rückstau fragt der Port ab (es gibt kein Ereignis), etwa bei jedem Senden und im Takt des Bündelns.
7. **Ticket 62, Punkt 4 (Zustände):** Proxy-Fehler (`ERR_TUNNEL_CONNECTION_FAILED`, „Proxy authentication failed“, `ERR_PROXY_CONNECTION_FAILED`) sind ein eigener Grund neben „kein Netz“, damit der Bereich „Fernsteuerung“ sagen kann, dass der Proxy die Verbindung nicht zulässt. Ein Proxy mit Basic-Anmeldung geht nicht (kein `login`-Ereignis); das gehört in die Grenzen im Handbuch (Ticket 72) und in die Abnahme im Firmennetz.
8. **Close-Codes:** THub darf nur 1000 und 3000 bis 4999 schicken (sonst wirft `close()`); der Vermittler bekommt beim Beenden von THub ohnehin sofort einen Close-Frame (1001 bzw. den eigenen). Für „ersetzt durch eine neue Verbindung mit derselben Kennung“ schlägt der Spike einen eigenen Code im Bereich 4000 vor (kommt mit Grund und `wasClean: true` an), damit THub daraus keinen Dauerversuch macht.
9. **Verdrahtung (Ticket 62):** Den Port erst nach `app.whenReady()` erzeugen; vorher werfen `net.WebSocket` und `net.fetch`.
10. **`permessage-deflate`:** Chromium bietet es immer an. Für verschlüsselte Pakete ist es nutzlos; der Worker soll es nicht aushandeln (falls Cloudflare es anbietet). Komprimiert wird wie geplant vor dem Verschlüsseln.

Unverändert gilt: Anmeldung in Kopfzeilen (auch `Authorization`, 200 Zeichen Base64 kein Problem), Pakete bis 4 MiB (Electron kennt keine Grenze), Vorrang von `https` in der installierten THub (bei `http` über einen Proxy sähe dieser den Schlüssel), Trennen vor dem Einschlafen.

**Nicht lokal prüfbar:** echtes Verschwinden der Gegenseite (Schlaf, Netz weg), Verhalten nach dem Aufwachen, Proxy mit NTLM/Kerberos, prüfender Firmen-Proxy mit eigenem Zertifikat. Das gehört in die Abnahme von Ticket 72.
