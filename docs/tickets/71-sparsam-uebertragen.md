# 71 – Sparsam übertragen und Tageslimit

Status: `ready-for-agent` · Typ: AFK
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

- [ ] Das Prüfstück aus Ticket 59 (ständig zeichnende Claude-Session) läuft mit steuerbarer Uhr eine Stunde durch zwei Rechner: höchstens 10'000 Nachrichten mit Ausgabe und höchstens 10'900 insgesamt, beide Seiten samt Bestätigungen und Lebenszeichen; in der Sparstufe höchstens 3'600 und 4'500. Gemessen im Spike: 9'924 bzw. 10'746, in der Sparstufe 3'450 bzw. 4'260. Der Inhalt beim Gast ist am Ende gleich.
- [ ] Ein gemischter Tag bleibt unter 80'000 Nachrichten, in dieser Reihenfolge: 4 Stunden Prüfstück, eine halbe Stunde Mausbewegung, 10'000 Tastendrücke mit je einem Echo über 2 Stunden, Rest des Tages Ruhe. Gemessen im Spike: 72'772. Die Sparstufe greift dabei erst beim Tippen und spart dort nichts, weil jedes Echo sofort geht; der Hebel sind die Abstände ausserhalb der Echos.
- [ ] Tippen, während Claude zeichnet: höchstens 34'000 Nachrichten pro Stunde (gemessen 33'389).
- [ ] Ein verbundener, ruhender Gast braucht höchstens 20 Nachrichten pro Stunde, ohne die Lebenszeichen (60 je Seite).
- [ ] Echo: Nach einer Eingabe geht die erste Ausgabe ohne Wartezeit weg (Uhr steht still).
- [ ] Eingaben: schnelles Tippen, Einfügen und Steuerzeichen kommen vollständig und in der richtigen Reihenfolge an. Eine Mausbewegung und `Enter` im selben Bündel: Die Antwort auf Claudes Rückfrage wird erkannt.
- [ ] Rückstau: 50 MB Ausgabe, einmal mit gestauter Strecke vom Gastgeber zum Vermittler, einmal nur vom Vermittler zum Gast; Speicher bleibt begrenzt, eine Eingabe (`Ctrl+C`) kommt sofort durch, danach stimmt das Bild; ein Wechsel des Tabs und ein Hinweis währenddessen kommen an.
- [ ] Komprimiertes Paket mit zu grosser entpackter Grösse wird abgelehnt und beendet die Sitzung.
- [ ] Zählung: Neustart, Tageswechsel in UTC, zwei Rechner, Sparstufe an und wieder aus.
- [ ] Limit: Zustand, Uhrzeit in Sommer- und Winterzeit, kein Versuch davor, Versuch danach, „Erneut versuchen“.
- [ ] Markup: Zeile in der Sparstufe, Meldung zum Limit an allen drei Stellen.
- [ ] Zwei Test-Apps über CDP mit `relay:dev`: `dir /s` auf einem grossen Ordner, dabei tippen; Zahl der Nachrichten aus der Anzeige notieren.
- [ ] Die bisherigen Tests laufen weiter. Typecheck, `npm test`, `npm run test:relay` und der Build sind grün.

## Abnahme von Hand

In Ticket 72: einen Arbeitstag lang benutzen und die Zahl in THub mit der Anzeige bei Cloudflare vergleichen.

## Hinweise

- **Ausserhalb dieses Tickets:** eine direkte Verbindung ohne Vermittler.
- Zahlen, Prüfstück und Simulation aus Ticket 59: `spikes/fernsteuerung/samples/` und `spikes/fernsteuerung/nachrichten/simulieren.mjs`.
- Laut Doku zählt Cloudflare für die Abrechnung 20 eingehende WebSocket-Nachrichten als eine Anfrage; ob das auch für das Gratis-Limit gilt, steht dort nicht. Deshalb hier ohne diesen Vorteil rechnen. Zeigt Ticket 72 etwas anderes, genügt es, die eine Zahl zu ändern.
- Fundstellen: die Übertragung aus Ticket 66, die Verbindung aus Ticket 62, das Gerüst mit zwei Rechnern aus Ticket 64.
