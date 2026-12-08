# 62 – Vermittler und Verbindung

Status: `ready-for-agent` · Typ: AFK
Blockiert durch: 59
Herkunft: Spezifikation „Fernsteuerung zwischen Rechnern“ vom 2026-12-07.
Spezifikation: [fernsteuerung.md](../specs/fernsteuerung.md), User Stories 1, 11, 77, 89 und 91; Abschnitte „Überblick“, „Vermittler“, „Verbindung“ (über Chromium, Grund einer Ablehnung, neu verbinden), „Datenmodell“, „Entwicklung und Testmodus“

## Ziel

Es gibt den Vermittler als Programm, das lokal in der Laufzeit von Cloudflare läuft, und THub hält eine Verbindung zu ihm. Der neue Bereich „Fernsteuerung“ der Einstellungen zeigt die Adresse und ob die Verbindung steht. Eingerichtet wird er hier nur im Testmodus; bei Cloudflare richtet ihn Ticket 63 ein.

## Was gebaut wird

1. **Regeln des Vermittlers** (reines Modul ohne Cloudflare und ohne Node, `src/relay/`):
   - **Anmelden** mit Zugangsschlüssel (Vergleich in gleichbleibender Zeit), Kennung und Unterschrift: Die Kennung ist der Hash des öffentlichen Ed25519-Schlüssels, unterschrieben werden Adresse, Kennung und Zeit, gültig fünf Minuten vor und zurück. Eine zu alte oder zu neue Unterschrift ist ein eigener Grund („Uhr“), und der Vermittler nennt dazu seine Zeit. Eine neue Verbindung mit derselben Kennung ersetzt die alte, etwa nach dem Aufwachen.
   - **Weiterleiten** eines Pakets an die genannte Kennung, mit eingesetztem Absender; Empfänger nicht da → Meldung an den Absender; nichts wird gespeichert; Pakete über 4 MiB werden abgelehnt.
   - **Anwesenheit:** Wer verbunden ist, beim Verbinden und bei jeder Änderung.
   - **Verschwundene Rechner:** Nach 150 Sekunden ohne beantwortetes Lebenszeichen gilt ein Rechner als getrennt, gerechnet ab dem letzten oder, solange es keines gab, ab dem Verbinden. Geprüft beim Weiterleiten und alle zwei Minuten, solange mindestens zwei verbunden sind.
   - **Version** des Vermittlers, genannt beim Verbinden.
2. **Programm für Cloudflare** (`src/relay/`, dünne Hülle): ein Worker, der Schlüssel und Unterschrift prüft, bevor das Durable Object beteiligt ist, und ein Durable Object mit SQLite-Speicher und der Hibernation-API.
   - Angaben zu einer Verbindung stehen an ihr (`serializeAttachment`), weil der Arbeitsspeicher das Ruhen nicht übersteht. Das Lebenszeichen beantwortet Cloudflare (`setWebSocketAutoResponse`), sein Alter liefert `getWebSocketAutoResponseTimestamp` (`null` vor dem ersten; deshalb steht auch die Zeit des Verbindens an der Verbindung). Wiederkehrendes läuft über den Alarm des Durable Object, nie über `setTimeout` oder `setInterval`.
   - Eine gewöhnliche Anfrage mit denselben Kopfzeilen bekommt eine Antwort mit Status und Grund: bereit, Zugang abgelehnt, Uhr (mit der Zeit des Vermittlers), Tageslimit, Fehler. Fehler des Durable Object fängt der Worker und übersetzt sie.
   - Der Build bündelt das Programm zu einer Datei, die THub mitliefert.
3. **Teststelle 3:** `npm run test:relay` startet das gebündelte Programm in `miniflare` (nur Entwicklungspaket) und prüft es mit echten WebSocket-Verbindungen. `npm run relay:dev` startet es zum Ausprobieren auf `127.0.0.1` mit zufälligem Port und Schlüssel und nennt beides.
4. **Port Vermittler-Verbindung:** im Betrieb `WebSocket` aus `net` von Electron, Anmeldung in Kopfzeilen, nie in der Adresse. Er meldet offen, zu, Nachricht und den Rückstau beim Senden. Scheitert der Aufbau, fragt er einmal mit `net.fetch` nach dem Grund, weil `WebSocket` ihn nicht nennt: Zugang abgelehnt, Uhr, Tageslimit, kein Netz oder Fehler.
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
- [ ] `npm run test:relay`: dasselbe gegen das gebündelte Programm in `miniflare`, dazu Lebenszeichen, Antwort auf die gewöhnliche Anfrage je Grund und, soweit Ticket 59 einen Weg fand, das Verhalten nach dem Ruhen.
- [ ] Tests der Fernsteuerung mit nachgemachter Verbindung und steuerbarer Uhr: Abstände beim Wiederholen, ausbleibendes Lebenszeichen, Einschlafen und Aufwachen, wiederkehrendes Netz, abgelehnter Zugang ohne Dauerversuch, um zwei Stunden verstellte Uhr, die sich später richtigstellt, Vermittler zu alt.
- [ ] Der echte Port in der Test-App (nicht nachgemacht) gegen `relay:dev`: falscher Schlüssel ergibt „Zugang abgelehnt“, beendeter Vermittler „unterbrochen“, und eine Verbindung über einen lokalen Proxy kommt zustande (die Ausnahme von Chromium für Adressen des eigenen Rechners dabei aufgehoben).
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
- Geprüft: Ed25519 gibt es in Electron 45.4.1 über `node:crypto` und laut Doku in Workers über Web Crypto.
- Fundstellen:
  - Vorbild für Ports mit hineingereichtem Electron: `src/main/notifications.ts`, `src/main/autostart.ts`; für eine eigene Datei: `src/main/taskStore.ts`, `src/main/workspace/taskSchema.ts`;
  - Verdrahtung und Testmodus: `src/main/main.ts`;
  - Einstellungen: `src/renderer/settings/settingsSections.ts`, `SettingsDialog.tsx`;
  - Build: `build.mjs`; eigener Testlauf: `test/shells/vitest.config.mts`.
