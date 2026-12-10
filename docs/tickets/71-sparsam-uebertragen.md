# 71 – Sparsam übertragen und Tageslimit

Status: `erledigt` (2026-12-10) · Typ: AFK
Blockiert durch: 69
Herkunft: Spezifikation „Fernsteuerung zwischen Rechnern“ vom 2026-12-07.
Spezifikation: [fernsteuerung.md](../specs/fernsteuerung.md), User Story 76; Abschnitt „Übertragung und Limit“

## Ziel

Ein Arbeitstag mit Fernsteuerung bleibt im Gratis-Angebot von Cloudflare, und Tippen fühlt sich trotzdem direkt an. Viel Ausgabe oder ein langsames Netz blockieren weder Shell noch Eingabe. Wird das Limit doch erreicht, sagt THub das und nennt die Uhrzeit, ab der es weitergeht.

## Was gebaut wird

1. **Ausgabe bündeln** auf der Gastgeber-Seite, wie in Ticket 59 gemessen und entschieden:
   - die erste Ausgabe nach einer Eingabe des Gasts sofort (Echo);
   - sonst höchstens alle 250 ms, auch nach einer Ruhepause.
   - Zustand, Hinweise und Bestätigungen fahren mit der Ausgabe mit. Gibt es keine, gehen sie höchstens alle 250 ms.
2. **Eingaben** gehen sofort; was innerhalb von 15 ms dazukommt, geht zusammen. Reihenfolge und Inhalt bleiben, und ein Bündel behält die einzelnen Stücke, weil der Kern aus einzelnen Tasten den Claude-Status ableitet.
   - **Mausbewegungen ohne gedrückte Taste** (Claude im Vollbild lässt sich jede melden): nur die letzte, höchstens alle 250 ms, in der Sparstufe jede Sekunde. Sie zählen beim Bündeln der Ausgabe nicht als Eingabe. Der Gastgeber bestätigt sie nicht. Klicks, Ziehen und Mausrad gehen vollständig.
3. **Komprimieren** von Bildern und Bündeln ab 512 Bytes vor dem Verschlüsseln mit `deflateRaw` Stufe 1, wenn sie dadurch kleiner werden. Die Gegenseite entpackt höchstens 16 MiB.
4. **Rückstau:** Der Gast bestätigt die zuletzt verarbeitete Nummer der Ausgabe, spätestens alle 128 KB oder 5 Sekunden, möglichst zusammen mit einer Eingabe. Sind mehr als 256 KB unbestätigt, verwirft der Gastgeber die aufgelaufene Ausgabe des gezeigten Tabs und schickt ein neues Bild, sobald der Gast alles Gesendete bestätigt hat. Der Sendepuffer allein genügt nicht, weil `bufferedAmount` nur zeigt, was Electron noch nicht an das Netz gegeben hat. Ab 1 MiB darin geht keine Ausgabe mehr, nur Eingaben, Bestätigungen und Lebenszeichen; ab 8 MiB gibt der Port die Verbindung auf (Ticket 62). Zustand, Hinweise und Steuerung gehen vor und gehen nie verloren. Die Shell läuft dabei ungebremst weiter.
5. **Zählen:** Jede THub zählt ihre gesendeten Nachrichten pro Tag (UTC), auch Lebenszeichen und Verbindungsaufbau, und speichert die Zahl in `fernsteuerung.json`, höchstens einmal pro Minute. Die Zahl fährt in beide Richtungen in Nachrichten mit, die ohnehin gehen, und löst nie selbst eine aus; die Summe der bekannten gilt als Verbrauch.
6. **Sparstufe** ab 70 % von 100'000: Ausgabe höchstens einmal pro Sekunde, ausser dem Echo nach einer Eingabe; Mausbewegungen höchstens jede Sekunde. Der Bereich „Fernsteuerung“ zeigt „Heute rund 72'000 von 100'000 Nachrichten; THub überträgt sparsamer“. Um 00:00 UTC endet sie.
7. **Limit erreicht:** Lehnt Cloudflare eine Verbindung wegen des Tageslimits ab, steht am Umschalter, im Bereich „Fernsteuerung“ und über einem angezeigten entfernten Rechner „Tageslimit bei Cloudflare erreicht, weiter ab 01:00“, mit der lokalen Uhrzeit von 00:00 UTC (im Sommer 02:00). THub versucht es erst dann wieder, dazu einmal nach „Erneut versuchen“.
   - Erkannt wird es über die Anfrage nach dem Grund aus Ticket 62: an der Antwort des Vermittlers oder, wenn schon der Worker nicht mehr läuft, am Fehler 1027 von Cloudflare. Ist nicht sicher, ob es das Limit ist, gilt die Verbindung als unterbrochen mit den üblichen Abständen.
8. **Doku:** `docs/entwicklung.md` (Abstände, Zählung, Prüfstück).

## Akzeptanzkriterien

- [x] Das Prüfstück aus Ticket 59 (ständig zeichnende Claude-Session) läuft mit steuerbarer Uhr eine Stunde durch zwei Rechner: höchstens 10'000 Nachrichten mit Ausgabe und höchstens 10'900 insgesamt, beide Seiten samt Bestätigungen und Lebenszeichen; in der Sparstufe höchstens 3'600 und 4'500. Gemessen im Spike: 9'924 bzw. 10'746, in der Sparstufe 3'450 bzw. 4'260. Der Inhalt beim Gast ist am Ende gleich.
- [x] Ein gemischter Tag bleibt unter 80'000 Nachrichten, in dieser Reihenfolge: 4 Stunden Prüfstück, eine halbe Stunde Mausbewegung, 10'000 Tastendrücke mit je einem Echo über 2 Stunden, Rest des Tages Ruhe. Gemessen im Spike: 72'772. Die Sparstufe greift dabei erst beim Tippen und spart dort nichts, weil jedes Echo sofort geht; der Hebel sind die Abstände ausserhalb der Echos.
- [x] Tippen, während Claude zeichnet: höchstens 34'000 Nachrichten pro Stunde (gemessen 33'389).
- [x] Ein verbundener, ruhender Gast braucht höchstens 20 Nachrichten pro Stunde, ohne die Lebenszeichen (60 je Seite).
- [x] Echo: Nach einer Eingabe geht die erste Ausgabe ohne Wartezeit weg (Uhr steht still).
- [x] Eingaben: schnelles Tippen, Einfügen und Steuerzeichen kommen vollständig und in der richtigen Reihenfolge an. Eine Mausbewegung und `Enter` im selben Bündel: Die Antwort auf Claudes Rückfrage wird erkannt.
- [x] Rückstau: 50 MB Ausgabe, einmal mit gestauter Strecke vom Gastgeber zum Vermittler, einmal nur vom Vermittler zum Gast; Speicher bleibt begrenzt, eine Eingabe (`Ctrl+C`) kommt sofort durch, danach stimmt das Bild; ein Wechsel des Tabs und ein Hinweis währenddessen kommen an.
- [x] Komprimiertes Paket mit zu grosser entpackter Grösse wird abgelehnt und beendet die Sitzung.
- [x] Zählung: Neustart, Tageswechsel in UTC, zwei Rechner, Sparstufe an und wieder aus.
- [x] Limit: Zustand, Uhrzeit in Sommer- und Winterzeit, kein Versuch davor, Versuch danach, „Erneut versuchen“.
- [x] Markup: Zeile in der Sparstufe, Meldung zum Limit an allen drei Stellen.
- [x] Zwei Test-Apps über CDP mit `relay:dev`: `dir /s` auf einem grossen Ordner, dabei tippen; Zahl der Nachrichten aus der Anzeige notieren.
- [x] Die bisherigen Tests laufen weiter. Typecheck, `npm test`, `npm run test:relay` und der Build sind grün.

## Abnahme von Hand

In Ticket 72: einen Arbeitstag lang benutzen und die Zahl in THub mit der Anzeige bei Cloudflare vergleichen.

## Hinweise

- **Ausserhalb dieses Tickets:** eine direkte Verbindung ohne Vermittler.
- Zahlen, Prüfstück und Simulation aus Ticket 59: `spikes/fernsteuerung/samples/` und `spikes/fernsteuerung/nachrichten/simulieren.mjs`.
- Laut Doku zählt Cloudflare für die Abrechnung 20 eingehende WebSocket-Nachrichten als eine Anfrage; ob das auch für das Gratis-Limit gilt, steht dort nicht. Deshalb hier ohne diesen Vorteil rechnen. Zeigt Ticket 72 etwas anderes, genügt es, die eine Zahl zu ändern.
- Fundstellen: die Übertragung aus Ticket 66, die Verbindung aus Ticket 62, das Gerüst mit zwei Rechnern aus Ticket 64.

## Hinweise aus der Umsetzung

- **Aufbau** (Einzelheiten in `docs/entwicklung.md`, „Fernsteuerung“ → „Sparsam übertragen“ und „Tests“ → „Sparsam übertragen“):
  - Neu und rein: `src/main/remote/usage.ts` (`MessageCounter`: Zählung pro Tag in UTC, Zahlen der anderen, Sparstufe, Speichern höchstens einmal pro Minute), `src/main/remote/packing.ts` (Packen und Komprimieren eines Pakets, Entpacken mit Grenze), `src/shared/remoteUsage.ts` (Limit, Schwelle der Sparstufe, Rundung), `src/renderer/remote/usageText.ts` (Wortlaut, Uhrzeit nach dem Limit).
  - `machines.ts`: `sendSession` nimmt eine Liste und schickt sie in einem Paket, gepackt ab 512 Bytes; `readPacket` entpackt (zu viel beendet die Sitzung); die Zählung fährt höchstens alle 10 Sekunden je Rechner mit (`usage`) und geht an die Fernsteuerung, nie an die Abonnenten; `backlog()` reicht `bufferedAmount` weiter.
  - `hostSide.ts`: ein Postfach je Gast (`plan`, `flushGuest`, `sendDue`) statt eines gemeinsamen Zeitgebers für den Stand und je eines für die Ausgabe; Echo, Sparstufe, Rückstau (`seen`, `stall`, `UNCONFIRMED_LIMIT_CHARS`, `OUTPUT_HOLD_BYTES`). `GUEST_MESSAGES` kennt `seen`.
  - `guestSide.ts`: Bündel der Eingaben (`bundleInput`), gedrosselte Mausbewegungen (`mouseMove`), Bestätigung der Ausgabe (`processed`, `takeSeen`), mehrere Nachrichten in einem Paket (`transmit` mit einer Liste); in der Liste für den Umschalter das Tageslimit (`limit`).
  - `remoteControl.ts`: Zählung über `countingConnector` (jeder Aufbau, jede Frage nach dem Grund, jede gesendete Nachricht), das Tageslimit (`waitForLimit`, `armLimit`, `limitWaits`), der Befehl `retryRelay`; `fullView().usage`. `relayConnection.ts`: Fehler 1027 (`isCloudflareDailyLimit`) und `asked`. `remoteSchema.ts`: `usage` in `fernsteuerung.json`.
  - Oberfläche: Zeile und „Erneut versuchen“ in `RemoteSettings.tsx` (Zustand in `remoteText.ts`), die Meldung am Umschalter (`ComputerSwitcher.tsx`, `notice`) und über der Fläche (`remoteShown` in `switcher.ts`), verdrahtet in `App.tsx`.
- **Entscheidungen, die das Ticket offenliess:**
  - **Ein Paket, mehrere Nachrichten:** Was zusammen geht (Stand, Hinweise, Ereignisse, Ausgabe bzw. Bild, Quittung, Zählung), geht in einem Paket als einzelne Nachrichten; so bleiben Leser und Prüfungen der Nachrichten unverändert. Die Reihenfolge darin: Stand, Hinweise, Ereignisse, Quittung, Ausgabe; Ereignisse, die Tabs nennen, kommen so nach dem Stand, der sie bringt.
  - **„Sofort“:** Beim Gast am Ende des laufenden Ablaufs (Microtask), damit Zeichen, die im selben Ablauf kommen, zusammen gehen; jede Taste der Oberfläche kommt im Betrieb als eigene IPC-Nachricht und geht damit allein. Beim Gastgeber gleich, ausser für den Stand und Hinweise aus einem Ereignis des Kerns: die gehen über den Zeitgeber ohne Wartezeit, nie mitten im Ereignis (was der Kern im selben Zug noch ändert, geht mit). Ausgabe, die wartet, fährt mit jedem Paket mit, das ohnehin geht; ein Ereignis des Kerns, das für den Gast nichts ändert, schickt aber keine Ausgabe vor ihrer Zeit.
  - **Erster Stand:** Wie seit Ticket 65 zählt der erste Stand einer Sitzung für die 250 ms nicht; eine Änderung gleich danach geht sofort.
  - **Mausbewegungen** erkennt `isMouseMove` (SGR, Cb 35 plus die Bits für Umschalt, Alt und Ctrl). Kommt eine Eingabe in denselben Tab, während eine Bewegung wartet, geht die Bewegung davor im selben Bündel; so bleibt die Reihenfolge, und Enter ist trotzdem ein eigenes Stück.
  - **Komprimiert wird das Paket**, nicht jede Nachricht einzeln: alle Nachrichten mit je vier Bytes Länge davor, ein Byte 0x01 davor. Die 16 MiB gelten je Paket über alle gepackten Nachrichten; die eigene Seite schickt nichts, was entpackt grösser wäre.
  - **Rückstau:** Die 256 KB zählen ohne Bilder. Sonst wäre ein Bild aus 1000 Zeilen allein schon über der Grenze, und jedes neue Bild ergäbe gleich das nächste. Für „alles Gesendete bestätigt“ zählen Bilder mit. Die Bestätigung (`seen`) fährt mit jedem Paket des Gasts mit; eine eigene geht nach 128 KB oder 5 Sekunden.
  - **Zählung:** Jede Seite nennt alle Zahlen des Tages, die sie kennt (eigene und die der anderen, höchstens 32); pro Rechner gilt die grösste. So kennen auch zwei Gäste desselben Gastgebers den Verbrauch des anderen. Gezählt werden auch der Aufbau (`/connect` und `/join`) und die Frage nach dem Grund, seit dem Review nur, was Cloudflare erreicht (siehe dort). Gespeichert wird frühestens eine Minute nach dem Start, danach höchstens einmal pro Minute und seit dem Review beim geordneten Beenden, was seither dazukam.
  - **Anzeige:** Die Zeile „Heute rund … von 100'000 Nachrichten“ steht immer, sobald heute etwas gezählt ist, nicht erst in der Sparstufe; sonst liesse sich die Zahl bei der Prüfung über CDP nicht ablesen. Gerundet unter 1000 auf Zehner, unter 10'000 auf Hunderter, sonst auf Tausender. In `fullView()` steht nur die gerundete Zahl, damit nicht jede Nachricht eine neue Ansicht an die Oberfläche schickt; die genaue liefern `usage()` und `ownMessages()`. `view()` bleibt ohne, wie die Tests aus Ticket 62 es erwarten.
  - **Fehler 1027** gilt nur mit einem Status ab 400 und der Kennung als „error code: 1027“, „Error 1027“ oder auf der Fehlerseite; ein 429 ohne die Kennung gilt als Unterbruch mit den üblichen Abständen.
  - **„Erneut versuchen“** steht im Bereich „Fernsteuerung“ unter der Meldung. Am Umschalter steht die Meldung gedämpft über allen Rechnern im Menü und am Knopf (`aria-label`, `data-notice`). Scheitert der Versuch an etwas anderem als dem Limit (etwa ohne Netz), gelten die üblichen Abstände.
- **Abweichungen:**
  - **Hinweise ohne laufende Ausgabe gehen sofort**, nicht „höchstens alle 250 ms“: Wartet Ausgabe, fahren sie mit ihr mit; sonst gehen sie wie in Ticket 69 sofort. Sie sind selten (einige pro Stunde), eine Wartezeit spart dort nichts Messbares, und die Tests aus Ticket 69 erwarten sie ohne Wartezeit. Die Grenzen dieses Tickets werden damit eingehalten.
  - **Angepasste Tests,** jeweils mit Begründung im Kommentar: Die nachgemachten Sitzungen in `guestCommands.test.ts`, `hostSide.test.ts` und `hostScreens.test.ts` nehmen Pakete mit mehreren Nachrichten (ihre Erwartungen sind unverändert); `guestCommands.test.ts` kennt `seen` in `GUEST_MESSAGES` (dafür ist die Zeile da). Wegen des Komprimierens: Die beiden Einfügungen über 300 kbit/s in `steering.test.ts` bestehen aus Text, der sich kaum komprimieren lässt, sonst wären sie in wenigen Sekunden da und prüften nicht mehr, was sie sollen; dazu Teile ab 45'000 statt 60'000 Bytes und mehr als 20 statt 25 Sekunden (komprimiert gut 80 %). Das Bild, das nicht in ein Paket passt (`liveTerminals.test.ts`), hat jetzt zufällige Farben für Vorder- und Hintergrund auf 500 Spalten und kommt in Stücken, sonst passte es komprimiert in ein Paket.
- **Gemessen** im Gerüst mit nachgemachter Uhr (`test/remote/transfer.test.ts`, gezählt beim Vermittler wie bei Cloudflare; die eigene Zählung beider Rechner stimmt damit genau überein):

| Fall | Grenze | gemessen | Vorprüfung |
|---|---|---|---|
| Prüfstück eine Stunde: mit Ausgabe / insgesamt | 10'000 / 10'900 | 9'938 / 10'755 (dazu 697 Bestätigungen, 120 Lebenszeichen) | 9'924 / 10'746 |
| Prüfstück in der Sparstufe | 3'600 / 4'500 | 3'449 / 4'258 | 3'450 / 4'260 |
| gemischter Tag | unter 80'000 | 72'809 (nach 4 h Prüfstück 43'000, nach der Maus 50'411, nach dem Tippen 70'711; Sparstufe ab dem Tippen) | 72'772 |
| Tippen, während Claude zeichnet (14'754 Tasten) | 34'000 | 33'282 | 33'389 |
| ruhender Gast, eine Stunde, ohne Lebenszeichen | 20 | 0 | – |
| Rückstau, 50 MB mit 1 Mbit/s und 6 s Stau, beide Richtungen | Speicher begrenzt | höchstens 99 KB auf der Strecke, 0 KB in `bufferedAmount`, Spiegel höchstens 64 KB; `Ctrl+C` ohne Wartezeit; Tabwechsel und Hinweis 0,75 s nach dem Stau | – |
| Sparstufe an und aus | – | Ausgabe 57 je Minute in der Sparstufe, um 00:00 UTC wieder 163 bis 172 | – |

  Ein Prüfstück von einer Stunde läuft in rund 3 Sekunden, der gemischte Tag in rund 13; dafür verarbeiten die Spiegel im Gerüst jedes Stück sofort (`test/support/syncMirror.ts`). Mit dem gewöhnlichen `write` von xterm.js brauchten 4'368 Stücke unter Windows 67 Sekunden, weil xterm.js jedes erst nach einem `setTimeout` verarbeitet.
- **Prüfungen:** Typecheck, `npm test` (154 Dateien, 3542 Tests; vorher 149 und 3487), `npm run test:relay` (38) und `npm run build` grün. `npm run test:shells` ist nicht gelaufen: Der Weg in die Shell ist unverändert, die Gastgeber-Seite gibt jedes Stück eines Bündels einzeln an den Kern wie vorher jede Nachricht.
- **Zwei Test-Apps über CDP gegen `relay:dev`** (`THUB_TEST_HIDDEN=1`, eigene Datenordner im Temp-Ordner mit `defaultShellId: "cmd"` und `defaultCwd: "C:\\"`, Debug-Ports von Windows vergeben, `--disable-features=CalculateNativeWinOcclusion`, der Ordner von `claude.exe` aus dem PATH; gekoppelt über die Kanäle, umbenannt in „Zuhause“ und „Notebook“): Das Notebook übernimmt mit `Ctrl+Shift+R` und tippt in den cmd-Tab von Zuhause `dir /s C:\Windows\System32` (34'586 Dateien, rund 27 Sekunden Ausgabe), nach 3 Sekunden mitten in der Ausgabe `echo tippen-waehrend-dir` Zeichen für Zeichen, danach `Ctrl+C`. Beide Seiten zeigen am Ende dieselben letzten Zeilen, das Getippte kam an, ein Zeichen danach stand nach 160 ms beim Notebook (gemessen über CDP mit 150 ms Abfrage). Die Anzeige im Bereich „Fernsteuerung“: vorher „rund 20“ bzw. „rund 30“, danach auf beiden Rechnern „Heute rund 140 von 100'000 Nachrichten“ (im ersten Lauf 130). Bildschirmfotos des Bereichs und des Terminals zeigen keine Pfade mit Benutzernamen, sind aber nicht eingecheckt. Das Tageslimit lässt sich mit `relay:dev` nicht auslösen (den Prüfpfad dafür gibt es nur in Teststelle 3); es ist im Gerüst und als Markup geprüft.
- **Für Ticket 72:**
  - Bei Cloudflare prüfen, wie die Antwort beim Tageslimit wirklich aussieht (Status, Text „error code: 1027“), ob Lebenszeichen und ihre automatische Antwort zählen und ob 20 eingehende Nachrichten als eine Anfrage zählen; dann nur `DAILY_MESSAGE_LIMIT` bzw. die Zählung anpassen.
  - Was mit bestehenden Verbindungen geschieht, wenn das Limit erreicht wird, zeigt erst Cloudflare; THub erkennt es beim nächsten Aufbau.
- **Bekannte Grenzen:** Nach einem harten Ende (Absturz, Task-Manager) fehlen höchstens die Nachrichten der letzten Minute. Ein gekoppelter Rechner kann eine zu grosse Zahl melden und damit die Sparstufe auslösen; mehr bewirkt eine falsche Zahl nicht (geprüft wird Form und Bereich).

### Nacharbeit nach dem Review (2026-12-10)

Das Review (`/code-review`, Stufe high) fand sieben Befunde; alle sind berechtigt und eingearbeitet. Jeder neue Test scheitert mit dem Stand davor.

1. **Verbinden vor 00:00 UTC über `refresh()`:** Ging die Fernsteuerung nach dem Tageslimit auf „bereit“ (Freigabe aus, keine Kopplung) und wurde dann wieder gebraucht, verband sie sich sofort. Jetzt steht in diesem Fall wieder das Tageslimit da, und der Zeitgeber bis Mitternacht läuft (`refresh` mit `limitWaits`, `armLimit`). Test in `transfer.test.ts`: Limit um 20:00 UTC, Freigabe und Kopplung weg, Freigabe wieder an, kein Aufbau vor Mitternacht, danach einer.
2. **Bündel mit mehr als 1000 Stücken:** Der Gastgeber nahm sie nicht an, hatte sie aber schon bestätigt; Tasten gingen verloren. Jetzt geht ein Bündel ab, bevor es mehr als `MAX_INPUT_PIECES` (1000, jetzt in `remoteInput.ts` für beide Seiten) Stücke hätte, das eingemischte Mausstück mitgezählt; `GuestSide.input` nimmt mehr gar nicht an. Test: 2'500 Eingaben im selben Ablauf kommen in drei Bündeln vollständig und in ihrer Reihenfolge an.
3. **Zählung ohne Antwort:** Jeder Aufbau und jedes Senden zählten, auch ohne Netz und vor dem Öffnen. Jetzt zählt `countingConnector` nur, was Cloudflare erreicht: einen Aufbau, wenn er zustande kommt oder mit Antwort abgelehnt wird (dann mit der Frage nach dem Grund zwei), und Gesendetes nur über eine offene Verbindung. Tests: rein mit nachgemachtem Port (`usage.test.ts`) und im Gerüst (fünf Minuten ohne Netz zählen nichts).
4. **Zählung beim Beenden:** Der Kommentar versprach es, `stop()` speicherte aber nichts. Jetzt liefert `MessageCounter.stop()`, was seit dem letzten Speichern dazukam, und `shutdown` schreibt es vor dem `flush`; nur nach einem harten Ende fehlt noch bis zu einer Minute. Tests in `usage.test.ts` und im Gerüst (nach dem Neustart fehlt nichts). Dafür ändert `remoteSessions.test.ts` („ein unbekannter Schlüssel …“) die Datei jetzt, während THub nicht läuft; vorher änderte der Test sie mitten im Betrieb, und das Schreiben beim Beenden ersetzte sie.
5. **Mausbewegung überholte Tasten:** Taste in A wartet, Bewegung in B wartet, neue Taste in A: Die Bewegung ging allein vor der ersten Taste. Jetzt geht zuerst alles, was wartet (Bündel, dann Bewegung), und dann beginnt ein neues Bündel. Test zur Reihenfolge über zwei Tabs.
6. **Echo ohne Ende:** Nach einer Taste ohne Ausgabe (Passwort, übergangene Taste) ging Minuten später fremde Ausgabe sofort hinaus. Jetzt gilt nur Ausgabe bis 500 ms nach der Eingabe als Echo (`ECHO_WINDOW_MS`; gemessen kommt es nach 3 bis 54 ms). Test mit nachgemachter Uhr: Ausgabe zwei Sekunden nach einer Taste wartet ihre 250 ms.
7. **Unbestätigtes nach einem neuen Bild:** `attach` leerte die Liste auch nach einem Bild wegen Überlauf oder Fehlschlag, sodass rund doppelt so viel unbestätigt draussen sein konnte. Jetzt bleibt, was nach der letzten Bestätigung gesendet wurde, und das Bild kommt dazu. Test in `hostBacklog.test.ts`: Nach 192 KB unterwegs und einem Überlauf gehen nur noch zwei Stücke zu 64 KB.

Die gemessenen Zahlen sind gleich geblieben: Prüfstück 9'938 / 10'755, Sparstufe 3'449 / 4'258, gemischter Tag 72'809, Tippen beim Zeichnen 33'282, ruhender Gast 0. Danach grün: Typecheck, `npm test` (154 Dateien, 3549 Tests), `npm run test:relay` (38) und `npm run build`.
