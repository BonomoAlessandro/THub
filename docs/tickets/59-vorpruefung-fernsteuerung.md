# 59 – Vorprüfung: Fernsteuerung ohne Cloudflare-Konto

Status: `erledigt` · Typ: AFK
Blockiert durch: –
Herkunft: Spezifikation „Fernsteuerung zwischen Rechnern“ vom 2026-12-07, erster Schritt der Umsetzung. Der Nutzer hat entschieden, zuerst nur lokal zu prüfen; echtes Cloudflare kommt erst in Ticket 72.
Spezifikation: [fernsteuerung.md](../specs/fernsteuerung.md), „Weitere Hinweise“ → „Vorprüfung“; „Spiegel und Bild“, „Übertragung und Limit“, „Verschlüsselte Sitzung“, „Verbindung“, „Vermittler“

## Ziel

Die Spezifikation baut auf Annahmen, die niemand gemessen hat: dass ein Terminal ohne Anzeige Claude vollständig abbildet und für Programme antworten kann, dass die Zahl der Nachrichten ins Gratis-Angebot passt und dass der Vermittler nach dem Ruhen weiterläuft. Dieses Ticket misst sie mit Wegwerf-Code, bevor die Tickets 62 bis 71 darauf bauen. Es entsteht kein Code in `src/`.

## Was gebaut wird

1. **Skripte** unter `spikes/fernsteuerung/` mit eigener `package.json` (`@xterm/headless`, `@xterm/addon-serialize`, `miniflare`, `node-pty` in den Versionen von THub). Claude läuft gegen den nachgemachten API-Server aus Ticket 49 (`spikes/claude-hooks/api-fehler.mjs`, Modus `server`) mit eigenem `CLAUDE_CONFIG_DIR` und Platzhalter-Schlüssel, nie gegen die echte API.
2. **Zu klären:**
   - **Bild:** Claude mit und ohne Vollbild, `less`, eine PowerShell mit farbiger Ausgabe und umbrochenen Zeilen laufen in node-pty; ein Terminal ohne Anzeige bekommt die Ausgabe. Aus ihm entsteht an mehreren Stellen mitten in der Ausgabe ein Bild, ein zweites Terminal baut sich daraus auf und bekommt danach den Rest. Sind beide am Ende gleich (Zellen mit Farben, Cursor, Modi, aktiver Puffer)? Auch, wenn das Bild mitten in einer Escape-Sequenz oder einem Zeichen aus mehreren Teilen entsteht: Wie erkennt der Spiegel den angefangenen Rest, um ihn roh anzuhängen? Was lässt der Serialisierer aus (bekannt: Kodierung der Mausmeldungen `?1006`; zu prüfen: versteckter Cursor, Cursorform, Scrollbereich, gespeicherter Cursor, offene Hyperlinks, Tastaturmodi), und womit lässt es sich ergänzen?
   - **Anfragen an das Terminal:** Welche stellen die mitgelieferte ConPTY, PowerShell, Git Bash und Claude beim Start und im Betrieb (Merkmale, Cursor, Farben, Modi)? Welche davon beantwortet `@xterm/headless` selbst, welche nicht (vermutet: Farben), und wie unterscheidet sich die Antwort von der des xterm.js mit Anzeige?
   - **Anfragen unterdrücken:** Lässt sich einem xterm.js über seine öffentliche Schnittstelle (`parser.registerCsiHandler` usw.) abgewöhnen, solche Anfragen zu beantworten, ohne dass Eingaben, Mausmeldungen und Fokus leiden?
   - **Grösse:** Wie bekommt man eine neue Grösse an die richtige Stelle der Ausgabe (xterm.js zieht `resize` wartender Ausgabe vor; `write('', …)` als Weg), und was ändert `windowsPty`? Was passiert mit Claude und PowerShell, wenn die Grösse bei laufender Ausgabe von 200×50 auf 120×30 und zurück wechselt? Bleiben Terminal ohne Anzeige und Terminal mit Anzeige gleich, wenn beide die Grösse an derselben Stelle der Ausgabe ändern?
   - **Gebremste Oberfläche:** Wie lange braucht die Oberfläche einer minimierten Test-App heute, bis sie `requestHistory` beantwortet, nach 1 und nach 10 Minuten? Die Zahl belegt, warum es den Spiegel braucht.
   - **Kosten:** Speicher und Prozessorzeit für 20 Terminals ohne Anzeige mit je 1000 Zeilen, in Ruhe und bei einem Tab mit viel Ausgabe.
   - **Nachrichten:** Eine ständig zeichnende Claude-Session (langsamer Stream, Wartezeichen) zehn Minuten lang aufzeichnen, mit Zeitstempel je Stück. Wie viele Nachrichten und Bytes ergeben die geplanten Abstände (sofort nach Ruhe und nach einer Eingabe, dann eine halbe Sekunde lang alle 100 ms, 250 ms sonst, 1 s in der Sparstufe), roh und komprimiert? Auf eine Stunde hochgerechnet: Passt das Ziel der Spezifikation, auch für den gemischten Tag mit 10'000 Tastendrücken? Dazu dieselbe Messung mit einer Minute Mausbewegung über Claude im Vollbild.
   - **Verschlüsselung:** Noise mit dem Muster KK (X25519, AES-256-GCM, SHA-256) nur mit `node:crypto`, unter Electron als Node (`ELECTRON_RUN_AS_NODE`), gegen veröffentlichte Testvektoren. Wo liegen die Vektoren für genau diese Kombination? Dazu Ed25519 unterschreiben in Node und prüfen mit Web Crypto im Worker.
   - **Vermittler:** ein kleiner Worker mit einem Durable Object und der Hibernation-API in `miniflare`: zwei Verbindungen, Weiterleiten, Anwesenheit, feste Antwort auf das Lebenszeichen. Überstehen Verbindungen und ihre Angaben (`serializeAttachment`) das Ruhen, und lässt sich das Ruhen lokal auslösen? Liefert `getWebSocketAutoResponseTimestamp` lokal brauchbare Werte, und läuft der Alarm?
   - **Echo:** Zeit von der Taste bis zum Zeichen über den ganzen Weg (Gast, Vermittler in `miniflare`, Gastgeber, cmd und PowerShell), ohne und mit künstlichen 50 und 150 ms je Richtung.
   - **`WebSocket` aus `net`:** Was erfährt THub, wenn der Server den Aufbau mit 401, 429 oder 500 ablehnt, und reicht danach eine Anfrage mit `net.fetch`, um den Grund zu lesen? Dazu Kopfzeilen, `bufferedAmount` bei langsamer Gegenstelle, Verhalten bei hart getrennter Verbindung, Verbindung über einen lokalen Proxy (`session.setProxy`).
3. **Entscheidungen:** Weicht ein Befund vom Plan ab, den Weg festlegen und in Spezifikation und betroffenen Tickets eintragen, besonders:
   - Bild aus dem Spiegel (Plan) oder ein anderer Weg;
   - Antworten an Programme durch den Spiegel (Plan) samt der Liste der Anfragen;
   - die Abstände beim Bündeln.

## Akzeptanzkriterien

- [x] Die Befunde stehen in `docs/spikes/fernsteuerung.md`, mit Versionen (THub, Electron, xterm.js, Claude Code, `miniflare`), Aufbau und einer Antwort auf jede Frage aus Punkt 2, mit Zahlen, wo gemessen wurde.
- [x] Für das Bild steht dort eine Tabelle: Eigenschaft, im Serialisierer enthalten ja/nein, wie ergänzt. Für die Anfragen eine Tabelle: Anfrage, wer stellt sie, beantwortet der Spiegel sie, wie der Gast sie unterdrückt.
- [x] Die Aufzeichnung der ständig zeichnenden Session liegt unter `spikes/fernsteuerung/samples/`, ohne Pfade mit Benutzernamen, E-Mail-Adressen oder Kennungen. Sie dient Ticket 71 als Prüfstück.
- [x] Die Skripte lassen sich mit einer Zeile aus den Befunden erneut ausführen.
- [x] Spezifikation und Tickets 62 bis 71 passen zu den Befunden; sonst steht in den Befunden, dass der Plan gilt.
- [x] Nichts in `src/` ist geändert, `npm test` ist weiter grün, und das Paket von THub enthält kein neues Modul.

## Abnahme von Hand

Keine.

## Hinweise

- Die Spielregeln aus [`README.md`](README.md) gelten, besonders: geerbte `THUB_*` und `CLAUDE*` entfernen, nie Anfragen an die lokale Schnittstelle der echten THub, harte Zeitgrenze für jeden Start von Claude.
- **Kein Cloudflare:** kein Konto, kein Schlüssel, kein Aufruf der API von Cloudflare, kein `wrangler deploy`. `miniflare` läuft nur auf `127.0.0.1` mit zufälligem Port.
- PowerShell nur mit `-NoProfile` und eigenem `APPDATA`, damit nichts im Verlauf des Nutzers landet.
- Das Repository ist öffentlich: Aufzeichnungen vor dem Einchecken lesen.
- Schon geprüft (2026-12-07): X25519, AES-256-GCM und HKDF gibt es in Electron 45.4.1 über `node:crypto`, `chacha20-poly1305` nicht. `@xterm/headless` gibt es in 6.0.0.
- Fundstellen: Start der Shells mit der mitgelieferten ConPTY in `src/main/ptyManager.ts`; heutiges Serialisieren in `src/renderer/terminal/history.ts`; `requestHistory` im Workspace-Kern; Aufbau früherer Messungen in `docs/spikes/claude-hooks.md`.

## Hinweise aus der Umsetzung

- **Ergebnis** in [docs/spikes/fernsteuerung.md](../spikes/fernsteuerung.md), Einzelheiten je Teil in `spikes/fernsteuerung/befunde-*.md`. Fünf Teile liefen parallel als eigene Agenten; die Zahlen streuen deshalb etwas zwischen Läufen.
- **Der Plan trägt.** Drei Abweichungen sind entschieden und in Spezifikation und Tickets eingetragen: ein eigener Serialisierer für das Bild (Ticket 66), sparsameres Bündeln mit nur dem Echo sofort (Ticket 71) und der Grund einer Ablehnung über `fetch` derselben Session samt Zeitgrenzen und Obergrenze für den Rückstau (Ticket 62). Dazu Präzisierungen für Vermittler (62), Spiegel (66), Verlauf beim Schliessen (70) und die offenen Punkte für die Abnahme (72).
- **Gefunden beim Einchecken:**
  - Die Lock-Datei des Spikes nannte die interne Paketquelle des Rechners; sie zeigt jetzt auf die öffentliche npm-Quelle (gleiche Prüfsummen).
  - `miniflare` holt ohne `cf: false` beim Start Angaben zum Standort bei Cloudflare und legt sie unter `.wrangler/` ab. Im Spike abgeschaltet, `.wrangler/` steht in `.gitignore`, und die Spielregeln verlangen `cf: false`.
- **Ungeklärt:** In einem frischen Electron-Prozess erreichte zwei- bis dreimal keine WebSocket-Verbindung den Server, ohne jedes Ereignis, bei stark belastetem Rechner. Die Zeitgrenze für den Aufbau aus Ticket 62 fängt das ab.
- **Review** (`/code-review`, Stufe high, über die Commits des Tickets), neun Befunde:
  - **Behoben:**
    - Die Tagesrechnung der Nachrichten rechnete die entschiedene Regel noch mit dem 100-ms-Fenster nach einer Eingabe. `simulieren.mjs` rechnet sie jetzt ausdrücklich; die Zahlen in Spezifikation, Ticket 71 und Befund sind nachgeführt (gemischter Tag 72'772, Tippen während Claude zeichnet 33'389 pro Stunde). An der Entscheidung ändert das nichts.
    - Vorlage Vermittler: eine verstummte Verbindung wurde bei jedem Paket erneut als weg gemeldet, und eine ersetzte zählte bis zum Abbruch von TCP noch als Ziel und als anwesend. Beide gelten jetzt überall als aufgegeben.
    - Vorlage Bild: Eine Farbsequenz, die setzt und zugleich fragt, verlor die gesetzten Farben; Unterstreichungsart und -farbe des gespeicherten und des aktuellen Attributs fehlten im Bild.
    - Vorlage Noise: Eine zu grosse Nachricht liess den Handshake halb fortgeschritten zurück, und zu grosser Klartext beim Transport wurde gar nicht abgewiesen.
    - Echo-Messung: Ein unlesbares Paket beendete den Lauf ohne Bericht.
    - Kommentar und Bezeichnungen in `simulieren.mjs` nannten noch die verworfene Regel als „Plan“.
  - **Nicht behoben:** Der Gastgeber im Echo-Spike ersetzt seine Sitzung bei jedem ersten Handshake und beendet sie bei einem unlesbaren Paket. Das ist Wegwerf-Code für die Zeitmessung; für die Umsetzung legen Spezifikation und Ticket 64 schon fest, dass eine Sitzung erst nach der zweiten gültigen Nachricht ersetzt wird. Dass ein nicht prüfbares Paket der eigenen Sitzung sie beendet, bleibt bewusst so: Ein Vermittler, der Pakete verfälscht, kann ohnehin welche verwerfen.
  - Gegenprobe: Prüfungen von Noise und Vermittler (`noise-pruefen.mjs`, `vermittler-pruefen.mjs --schnell`) und die Simulation laufen ohne Fehler; die Korrekturen an Farben, Unterstreichung und Noise sind einzeln nachgeprüft.
- **Nebenbefunde ausserhalb der Fernsteuerung** (keine Tickets dafür):
  - Programme, die die Maus ohne SGR-Kodierung (`?1006`) einschalten, bekommen in THub keine Klicks, weil THub `onBinary` nicht weiterleitet. Claude ist nicht betroffen.
  - Bei minimierter oder verdeckter THub fällt die regelmässige Sicherung des Verlaufs für unbestimmte Zeit aus, sobald die gebremste Oberfläche mit der Ausgabe in Rückstand gerät (gemessen bis 31 Minuten).
