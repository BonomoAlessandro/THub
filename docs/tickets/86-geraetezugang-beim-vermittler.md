# 86 – Vermittler: eigener Zugang pro Handy, der sich sperren lässt

Status: `ready-for-agent` · Typ: AFK
Blockiert durch: 84
Herkunft: Spezifikation „App fürs Android-Handy“ vom 2026-12-24. Ein Handy geht leichter verloren als ein Rechner; heute käme es auch entkoppelt weiter zum Vermittler, bis man ihn ersetzt und alles neu koppelt.
Spezifikation: [android-app.md](../specs/android-app.md), User Story 8; „Gerätezugang beim Vermittler“, „Verbindung im Hintergrund“ (Lebenszeichen), „Was der Gast-Kern und das Protokoll neu brauchen“; [fernsteuerung.md](../specs/fernsteuerung.md), „Vermittler“

## Ziel

Der Vermittler kennt neben dem Zugangsschlüssel der Rechner einen Zugang, der nur für ein Gerät gilt, weniger darf und sich sperren lässt. Er lässt ein Gerät seltener Lebenszeichen schicken und nimmt die Anmeldung auch von einem WebView an. Benutzt wird das ab Ticket 88.

## Was gebaut wird

1. **Gerätezugang:** `HMAC-SHA-256(Zugangsschlüssel, feste Kennzeichnung und Kennung des Geräts)` in base64url. Der Worker nimmt bei der Anmeldung den Zugangsschlüssel oder den Gerätezugang der bewiesenen Kennung an, beides in gleichbleibender Zeit verglichen. Die Unterschrift mit Ed25519 bleibt in beiden Fällen Pflicht. An der Verbindung steht, welcher Zugang es war.
2. **Weniger Rechte:** Mit Gerätezugang kein Raum zum Koppeln, kein Sperren. Verbinden, Pakete, Anwesenheit und Lebenszeichen gehen.
3. **Sperrliste** im Speicher des Durable Object:
   - Nachrichten zum Sperren und Aufheben einer Kennung, nur mit vollem Zugang, mit Antwort, ob es geschah;
   - geprüft beim Verbinden, vor dem Annehmen, nur bei Gerätezugang;
   - eine bestehende Verbindung der Kennung endet sofort, mit eigenem Close-Code, und gilt für die anderen als getrennt;
   - ein gesperrtes Gerät bekommt einen eigenen Grund, damit die App nicht dauernd neu versucht;
   - höchstens 100 Einträge.
4. **Eigene Frist:** Mit Gerätezugang nennt das Gerät beim Verbinden, nach welcher Zeit ohne Lebenszeichen es als verschwunden gilt, zwischen 150 Sekunden und 30 Minuten; alles andere ergibt 150 Sekunden. Für Rechner bleibt es bei 150 Sekunden. Die Frist steht an der Verbindung.
5. **Anmeldung ohne eigene Kopfzeilen:** dieselben fünf Werte über `Sec-WebSocket-Protocol`, wie in Ticket 84 geprüft, nie in der Adresse. Der Worker antwortet nur mit dem festen Namen des Protokolls, nie mit den Werten. Ebenso das Beitreten zu einem Raum. Die Frage nach dem Grund beantwortet er auch einer fremden Herkunft (CORS), ohne Cookies und nur für die nötigen Kopfzeilen.
6. **Version 2:** `RELAY_VERSION` steigt auf 2, `MIN_RELAY_VERSION` bleibt 1. Rechner untereinander arbeiten mit beiden. Läuft bei Cloudflare noch die 1, zeigt der Bereich „Fernsteuerung“ unaufdringlich „Neue Version verfügbar, nötig fürs Handy“ mit „Vermittler aktualisieren …“; das Hochladen selbst gibt es seit Ticket 63.
7. **Doku:** `docs/entwicklung.md` (Vermittler), `fernsteuerung.md` (Verweis bei „Zugang“ und „Verlorenes Gerät“).

## Akzeptanzkriterien

- [ ] Reine Tests der Anmeldung: Gerätezugang mit der richtigen Kennung geht; mit fremder Kennung, veränderter Unterschrift, alter Zeit oder dem Gerätezugang eines anderen Zugangsschlüssels nicht. Der volle Zugang geht wie vorher.
- [ ] Reine Tests der Rechte: Mit Gerätezugang bleiben Raum öffnen, Sperren und Aufheben ohne Wirkung.
- [ ] Sperren: bestehende Verbindung endet, neue wird mit eigenem Grund abgelehnt, die anderen sehen das Gerät als getrennt, Aufheben lässt es wieder herein. Ein Rechner mit vollem Zugang lässt sich so nicht aussperren, und das steht im Kommentar begründet.
- [ ] Frist: ein Gerät mit 15 Minuten gilt nach 3 Minuten noch als verbunden und nach 16 nicht mehr; 0, negative, zu grosse und unlesbare Werte ergeben 150 Sekunden; ein Rechner kann keine eigene nennen.
- [ ] `npm run test:relay`: alles davon gegen das gebündelte Programm in `miniflare`, dazu Sperrliste und Frist nach dem Ruhen, die Anmeldung über `Sec-WebSocket-Protocol` mit einem echten `WebSocket` aus Chromium und die Antwort an eine fremde Herkunft.
- [ ] Beim Weiterleiten und bei Meldungen zur Anwesenheit liest und schreibt das Durable Object nichts in seinem Speicher (Test wie bisher).
- [ ] Ein Vermittler in Version 1 und eine THub von heute: verbunden wie vorher, keine Aufforderung ausser der einen Zeile. Ein Vermittler in Version 2 und THub 0.14.0: Die alten Tests der Anmeldung laufen unverändert.
- [ ] Kein Zugangsschlüssel und kein Gerätezugang in Ausgabe, Antwort oder Fehlermeldung.
- [ ] Markup: die Zeile zur neuen Version, hell und dunkel.
- [ ] Typecheck, `npm test`, `npm run test:relay` und der Build sind grün.

## Abnahme von Hand

Mit echtem Cloudflare in Ticket 93.

## Hinweise

- **Ausserhalb dieses Tickets:** Wer den Gerätezugang bekommt und wann THub sperrt (88).
- **Bekannte Grenze**, unverändert: Wer die Adresse kennt, kann abgelehnte Anfragen schicken und so das Tageslimit angreifen. Ein gesperrtes Gerät weckt beim Versuch weiterhin das Durable Object, weil die Liste dort liegt.
- Der Alarm für verschwundene Rechner läuft alle zwei Minuten und bleibt so; er liest die Frist von der Verbindung.
- Die Spielregeln der [Fernsteuerung](README.md#fernsteuerung) gelten: kein echtes Cloudflare, `miniflare` nur auf `127.0.0.1` mit `cf: false`.
- **Sicherheit im Review:** ausdrücklich prüfen, was ein Gerätezugang erreicht und ob sich aus ihm etwas ableiten lässt.
- Fundstellen: `src/relay/protocol.ts`, `login.ts`, `rules.ts` (`checkSilent`), `rooms.ts`, `worker.ts`; `src/main/remote/identity.ts` (`loginHeaders`), `remoteControl.ts` (`relayTooOld`), `relayWait.ts` (vergleicht mit `RELAY_VERSION`); `src/renderer/settings/RelaySetup.tsx`; `test/relay/relay.test.ts`, `test/remote/relayRules.test.ts`.
