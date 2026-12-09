# 62 – Vermittler und Verbindung

Status: `ready-for-agent` · Typ: AFK
Blockiert durch: 59
Herkunft: Spezifikation „Fernsteuerung zwischen Rechnern“ vom 2026-12-07.
Spezifikation: [fernsteuerung.md](../specs/fernsteuerung.md), User Stories 1, 11, 77, 89 und 91; Abschnitte „Überblick“, „Vermittler“, „Verbindung“ (über Chromium, Grund einer Ablehnung, neu verbinden), „Datenmodell“, „Entwicklung und Testmodus“

## Ziel

Es gibt den Vermittler als Programm, das lokal in der Laufzeit von Cloudflare läuft, und THub hält eine Verbindung zu ihm. Der neue Bereich „Fernsteuerung“ der Einstellungen zeigt die Adresse und ob die Verbindung steht. Eingerichtet wird er hier nur im Testmodus; bei Cloudflare richtet ihn Ticket 63 ein.

## Was gebaut wird

1. **Regeln des Vermittlers** (reines Modul ohne Cloudflare und ohne Node, `src/relay/`):
   - **Anmelden** mit Zugangsschlüssel (Vergleich in gleichbleibender Zeit), Kennung und Unterschrift: Die Kennung ist der Hash des öffentlichen Ed25519-Schlüssels, unterschrieben werden Host samt Port und Pfad (ohne Schema), Kennung und Zeit, gültig fünf Minuten vor und zurück. Eine zu alte oder zu neue Unterschrift ist ein eigener Grund („Uhr“), und der Vermittler nennt dazu seine Zeit. Eine neue Verbindung mit derselben Kennung ersetzt die alte, etwa nach dem Aufwachen.
   - **Weiterleiten** eines Pakets an die genannte Kennung, mit eingesetztem Absender; Empfänger nicht da → Meldung an den Absender; nichts wird gespeichert; Pakete über 4 MiB werden abgelehnt.
   - **Anwesenheit:** Wer verbunden ist, beim Verbinden und bei jeder Änderung. Eine Verbindung, die mit einem Fehler endet, gilt wie eine geschlossene als getrennt.
   - **Verschwundene Rechner:** Nach 150 Sekunden ohne beantwortetes Lebenszeichen gilt ein Rechner als getrennt. Weil seine Verbindung bis zum Abbruch von TCP bleibt, vermerkt der Vermittler das an ihr und übergeht sie bei Anwesenheit, Weiterleiten, Ersetzen und der Bedingung für den Alarm. Gerechnet wird ab dem letzten beantworteten Lebenszeichen oder, solange es keines gab, ab dem Verbinden. Geprüft beim Weiterleiten und alle zwei Minuten, solange mindestens zwei verbunden sind.
   - **Version** des Vermittlers, genannt beim Verbinden.
2. **Programm für Cloudflare** (`src/relay/`, dünne Hülle): ein Worker, der Schlüssel und Unterschrift prüft, bevor das Durable Object beteiligt ist, und ein Durable Object mit SQLite-Speicher und der Hibernation-API.
   - Angaben zu einer Verbindung stehen an ihr (`serializeAttachment`), weil der Arbeitsspeicher das Ruhen nicht übersteht. Im Weg eines Pakets und einer Meldung zur Anwesenheit schreibt das Durable Object nichts in seinen Speicher; ein Schreibvorgang hält das Paket bis zur Bestätigung auf. Auch auf Modulebene hält das Programm keinen Zustand.
   - Das Lebenszeichen ist genau ein fester Text, nie Teil eines Pakets; jeder andere Text weckt das Durable Object.
   - `permessage-deflate` handelt der Worker nicht aus. Das Lebenszeichen beantwortet Cloudflare (`setWebSocketAutoResponse`), sein Alter liefert `getWebSocketAutoResponseTimestamp` (`null` vor dem ersten; deshalb steht auch die Zeit des Verbindens an der Verbindung). Wiederkehrendes läuft über den Alarm des Durable Object, nie über `setTimeout` oder `setInterval`.
   - Eine gewöhnliche Anfrage mit denselben Kopfzeilen bekommt eine Antwort mit Status und Grund: bereit, Zugang abgelehnt, Uhr (mit der Zeit des Vermittlers), Tageslimit, Fehler. Sie ist JSON mit einer eigenen Kennzeichnung, damit sich eine Antwort des Vermittlers von der eines Proxys unterscheidet. Alle eigenen Fehler, auch bei der Prüfung von Schlüssel und Unterschrift, und die des Durable Object fängt der Worker und übersetzt sie.
   - Der Build bündelt das Programm zu einer Datei, die THub mitliefert.
3. **Teststelle 3:** `npm run test:relay` startet das gebündelte Programm in `miniflare` (nur Entwicklungspaket) und prüft es mit echten WebSocket-Verbindungen. `npm run relay:dev` startet es zum Ausprobieren auf `127.0.0.1` mit zufälligem Port und Schlüssel und nennt beides.
4. **Port Vermittler-Verbindung:** im Betrieb `WebSocket` aus `net` von Electron, Anmeldung in Kopfzeilen, nie in der Adresse. Er entsteht erst nach `app.whenReady()` und bekommt die Session hineingereicht. Er meldet offen, zu, Nachricht und den Rückstau beim Senden (`bufferedAmount`, abgefragt, weil es kein Ereignis gibt).
   - **Grund:** Scheitert der Aufbau, liest er aus dem Grund des `close` über Muster (`net::ERR_…`, `response code: NNN`), ob überhaupt eine Antwort kam. Kam eine, fragt er einmal mit `fetch` derselben Session nach dem Grund: Zugang abgelehnt, Uhr, Tageslimit oder Fehler. Ohne Antwort ist es „kein Netz“, bei den Proxy-Fehlern von Chromium „Proxy“. Eine Antwort ohne die Kennzeichnung des Vermittlers gilt als Fehler bzw. Proxy.
   - **Zeitgrenzen:** 20 Sekunden für den Aufbau, danach `close()`; eine eigene für den `fetch`.
   - **Nie auf `close` warten:** Eine aufgegebene Verbindung gilt sofort als beendet, ihre späteren Ereignisse übergeht er, und die nächste entsteht nach dem üblichen Abstand.
   - **Obergrenze:** Ab 8 MiB in `bufferedAmount` gibt er die Verbindung auf, weil Electron jeden Rückstau ohne Grenze im Hauptprozess hält.
   - Close-Codes nur 1000 und 3000 bis 4999; für „ersetzt durch eine neue Verbindung“ ein eigener Code, damit daraus kein Dauerversuch wird.
5. **Fernsteuerung** (neues Modul ohne Electron, `src/main/remote/`): hält die eine Verbindung.
   - Lebenszeichen alle 60 Sekunden; nach zwei fehlenden Antworten gilt sie als unterbrochen.
   - Neu verbinden nach 1 Sekunde, dann wachsend bis 30 Sekunden; nach dem Aufwachen und bei wiederkehrendem Netz sofort. Ob es ein Netz gibt, fragt THub nur während eines Unterbruchs ab, alle 5 Sekunden.
   - Bei „Zugang abgelehnt“ kein Dauerversuch, sondern dieser Zustand, bis sich die Einrichtung ändert.
   - Beim Grund „Uhr“ rechnet THub die Abweichung ein, unterschreibt neu und versucht es einmal sofort, danach mit den üblichen Abständen. Die Uhr von Windows ändert es nie.
   - Verbunden wird vorerst, sobald ein Vermittler eingerichtet ist; die genaue Bedingung kommt mit Ticket 64.
6. **Port Energie** (Einschlafen und Aufwachen, über `powerMonitor`): Vor dem Einschlafen trennt sich THub, nach dem Aufwachen verbindet es sich.
7. **Schlüssel des Rechners:** das Ed25519-Paar für die Anmeldung, erzeugt beim ersten Gebrauch. Das zweite Paar für Sitzungen kommt mit Ticket 64.
8. **Port Geheimnisse:** `safeStorage` von Electron. **Port Fernsteuerungs-Speicher:** `fernsteuerung.json` im Datenordner mit eigener Schema-Version, entprellt und atomar geschrieben, beschädigt beiseitegelegt wie `aufgaben.json`. Darin Adresse, Name und Version des Vermittlers, dazu verschlüsselt Zugangsschlüssel und privater Schlüssel. Lassen sie sich nicht lesen, gilt der Vermittler als nicht eingerichtet, und der Bereich erklärt das.
9. **Bereich „Fernsteuerung“** in den Einstellungen, zwischen „Claude-Konten“ und „Tastenkürzel“: Adresse mit „Kopieren“ und Zustand (verbunden, wird verbunden, unterbrochen, Zugang abgelehnt, Vermittler zu alt); ohne Vermittler „noch nicht eingerichtet“. Dazu „Vermittler vergessen …“ mit Rückfrage: Adresse, Name und Zugangsschlüssel verschwinden, die Verbindung endet, der Vermittler bei Cloudflare bleibt.
10. **Versteckt:** Eine einzige Stelle im Hauptprozess entscheidet, ob es die Fernsteuerung gibt: im Testmodus und im Entwicklungsstart ja, in der installierten THub nein. Ist sie aus, entsteht keine Verbindung, keine Datei, kein Bereich und später auch kein Kürzel und kein Eintrag der Palette. Ticket 72 nimmt die Bedingung weg. Für Prüfungen schaltet `THUB_TEST_REMOTE=0` sie auch im Testmodus aus.
11. **Testmodus:** `THUB_TEST_RELAY=<Adresse>` und `THUB_TEST_RELAY_KEY=<Schlüssel>` gelten als eingerichteter Vermittler. Nur Testmodus und Entwicklungsstart nehmen eine Adresse auf `127.0.0.1` ohne TLS.
12. **Doku:** `docs/entwicklung.md` (Module, Teststelle 3, `relay:dev`, Testmodus). Das Handbuch folgt in Ticket 72.

## Akzeptanzkriterien

- [ ] Reine Tests der Regeln: falscher und fehlender Schlüssel; falsche, alte und für eine andere Kennung oder Adresse geleistete Unterschrift; Ersetzen einer Verbindung nur mit dem richtigen Schlüsselpaar; Weiterleiten mit eingesetztem Absender (ein gefälschter wirkt nicht); Empfänger nicht da; Anwesenheit; verstummter Rechner, auch einer, der nie ein Lebenszeichen schickte; frisch verbundener gilt nicht als verschwunden; zu grosses Paket.
- [ ] `npm run test:relay`: dasselbe gegen das gebündelte Programm in `miniflare` (mit `cf: false`), dazu Lebenszeichen, Antwort auf die gewöhnliche Anfrage je Grund samt Kennzeichnung, ein Rechner als eigener Prozess, hart beendet (erscheint bei den anderen als getrennt), und alles noch einmal nach dem Ruhen, ausgelöst mit `unsafeEvictDurableObject` und beobachtet über einen Zähler im Konstruktor.
- [ ] Tests der Fernsteuerung mit nachgemachter Verbindung und steuerbarer Uhr: Abstände beim Wiederholen, ausbleibendes Lebenszeichen, Einschlafen und Aufwachen, wiederkehrendes Netz, abgelehnter Zugang ohne Dauerversuch, um zwei Stunden verstellte Uhr, die sich später richtigstellt, Vermittler zu alt.
- [ ] Der echte Port in der Test-App (nicht nachgemacht) gegen `relay:dev`: falscher Schlüssel ergibt „Zugang abgelehnt“, beendeter Vermittler „unterbrochen“, ein Server, der auf den Aufbau nie antwortet, nach 20 Sekunden „unterbrochen“, ein Proxy, der ablehnt, „Proxy“, und eine Verbindung über einen lokalen Proxy kommt zustande (die Ausnahme von Chromium für Adressen des eigenen Rechners dabei aufgehoben).
- [ ] Tests des Speichers: Neustart, beschädigte Datei beiseitegelegt, unlesbares Geheimnis, kein Geheimnis im Klartext, nichts in `state.json`.
- [ ] Markup: Bereich in jedem Zustand; ohne Freischaltung kein Bereich in der Seitenleiste.
- [ ] In der Test-App über CDP mit `relay:dev`: „verbunden“, Vermittler beenden, wieder starten, THub neu starten, vergessen; mit `THUB_TEST_REMOTE=0` keine Datei und keine Verbindung. Bildschirmfotos hell und dunkel.
- [ ] Das ungepackte Paket enthält das Programm des Vermittlers, aber kein `miniflare`.
- [ ] Die bisherigen Tests laufen weiter. Typecheck, `npm test`, `npm run test:relay` und der Build sind grün.

## Abnahme von Hand

Keine eigene.

## Hinweise

- **Ausserhalb dieses Tickets:** Einrichten bei Cloudflare (63); Koppeln, Räume, Sitzungen, Freigabe (64); Meldung und Wartezeit beim Tageslimit (71).
- Die Spielregeln aus [`README.md`](README.md) gelten, besonders: die API von Cloudflare nie aufrufen, `miniflare` nur auf `127.0.0.1`.
- Die Befunde aus Ticket 59 vor Beginn lesen; weichen sie vom Plan hier ab, gelten sie.
- Gemessen in Ticket 59 ([Spike](../spikes/fernsteuerung.md)): Ed25519 in Node unterschrieben und im Worker mit Web Crypto geprüft; der Zugangsschlüssel lässt sich mit `crypto.subtle.timingSafeEqual` vergleichen. Von selbst ruht das Durable Object lokal nach 8 bis 13 Sekunden ohne Nachricht, auch mit Lebenszeichen. `miniflare` holt ohne `cf: false` beim Start Angaben zum Standort bei Cloudflare. Vorbild für Worker und Prüfungen: `spikes/fernsteuerung/vermittler/`, für den Port: `spikes/fernsteuerung/websocket/`.
- Fundstellen:
  - Vorbild für Ports mit hineingereichtem Electron: `src/main/notifications.ts`, `src/main/autostart.ts`; für eine eigene Datei: `src/main/taskStore.ts`, `src/main/workspace/taskSchema.ts`;
  - Verdrahtung und Testmodus: `src/main/main.ts`;
  - Einstellungen: `src/renderer/settings/settingsSections.ts`, `SettingsDialog.tsx`;
  - Build: `build.mjs`; eigener Testlauf: `test/shells/vitest.config.mts`.
