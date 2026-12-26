# 87 – App-Hülle und eine APK zum Installieren

Status: `ready-for-agent` · Typ: AFK
Blockiert durch: 84, 94
Herkunft: Spezifikation „App fürs Android-Handy“ vom 2026-12-24. Vom Nutzer am selben Tag festgelegt: keine Veröffentlichung im Google Play Store, nur eine eigene APK, die er von Hand aufs Handy lädt und installiert.
Spezifikation: [android-app.md](../specs/android-app.md), User Stories 1, 2, 10 und 11; „Aufbau“, „Schlüssel auf dem Handy“, „App“, „APK“, „Gestaltung“; Aussehen: `prototype/app/`

## Ziel

Ein Befehl baut eine APK. Auf dem Handy geöffnet, installiert sie „THub“, und die App zeigt „Noch kein Rechner gekoppelt“. Sie lädt nichts aus dem Netz und kann Schlüssel sicher aufbewahren. Alles Weitere baut darauf auf.

## Was gebaut wird

1. **Hülle** in `android/` (Kotlin, ohne Capacitor, ohne Play-Dienste und ohne Firebase): ein Fenster mit einem WebView, ab Android 12 (API 31). Wem das WebView gehört, hat Ticket 84 entschieden.
2. **Seite** in `src/mobile/` (TypeScript und React), gebündelt von `build.mjs`. Sie liegt in der APK und kommt über eine feste eigene Adresse ins WebView.
   - Erster Bildschirm: „Noch kein Rechner gekoppelt“ mit „Koppeln“ (führt erst ab Ticket 88 weiter) und unten der Version.
   - Hell und dunkel nach dem Handy. Die Design-Variablen kommen aus `src/renderer/styles/tokens.css`, was die App anders oder zusätzlich braucht, aus `prototype/app/styles.css` (Spezifikation, „Gestaltung“). Werte, die gleich sind, stehen nur einmal im Repository.
   - Bausteine, die jedes weitere Ticket braucht: Leiste oben, Zeile, Knopf, Schalter, Blatt von unten, Kurzmeldung, Übergang zwischen Ansichten. Ohne fremdes Paket.
   - Cascadia Mono liegt mit ihrem Lizenztext (SIL OFL 1.1) in der APK. Die Schriftgrösse von Android wirkt auf die Oberfläche mit den Obergrenzen der Spezifikation, nicht auf das Terminal.
   - Tastatur, Aussparungen und Gesten-Leiste verdecken nichts.
   - App-Symbol aus `resources/icon/` als adaptives Symbol, dazu die einfarbige Form für Benachrichtigungen.
3. **Abgeschottet:** `Content-Security-Policy` ohne fremde Quellen und ohne `eval`; keine Navigation weg von der eigenen Seite; Links nur `http` und `https`, im Browser des Handys; kein Klartext-Verkehr; `FLAG_SECURE`; keine Datensicherung und keine Übertragung auf ein neues Handy; Debuggen des WebView nur in der Entwicklungs-Variante.
4. **Brücke** zwischen Seite und Hülle: eine Liste erlaubter Aufrufe, nur für die eigene Seite, jeder Wert in der Hülle geprüft. Anfangs: Geheimnis speichern, lesen und löschen, Zwischenablage schreiben (als vertraulich markiert) und lesen, Link öffnen, Version.
5. **Geheimnisse und Speicher:** die Ports `Secrets` und `RemoteStorage` für die App. Verschlüsselt wird mit AES-256-GCM und einem Schlüssel im Android Keystore. Ist er nicht mehr da, gelten die Kopplungen als verloren, und die App sagt es.
6. **Bauen:** `npm run app:apk` legt `release/THub-Android-<Version>.apk` ab.
   - Version aus `package.json`; die Versionsnummer für Android entsteht daraus und steigt mit jeder Version.
   - Fehlt das Android SDK, sagt der Befehl, was zu tun ist (Verweis auf `docs/entwicklung.md`).
   - **Schlüssel zum Unterschreiben:** Der erste Bau legt ihn an, ausserhalb des Repositorys, und nennt den Ort und dass man ihn sichern soll. `.gitignore` schliesst solche Dateien zusätzlich aus.
   - Kein fremder Code zur Laufzeit; Gradle und Plugins mit festen Versionen und Prüfsummen.
7. **Entwicklungs-Variante** `npm run app:dev`: eigener Name und eigene Kennung (`ch.custom.thub.dev`), eigene Daten, Vermittler auf dem Entwicklungsrechner ohne TLS erlaubt. Nur sie darf das.
8. **Teststelle 4:** `npm run test:app` startet den Emulator ohne Fenster, installiert die Entwicklungs-Variante und prüft sie. Nicht Teil von `npm test`.
9. **Doku:** `docs/entwicklung.md` (Aufbau, Brücke, Bauen, Teststelle 4).

## Akzeptanzkriterien

- [ ] `npm run app:apk` baut aus einem sauberen Stand eine unterschriebene APK; ein zweiter Bau mit höherer Version lässt sich im Emulator darüber installieren, und gespeicherte Geheimnisse sind noch da.
- [ ] Mit einem anderen Schlüssel unterschrieben, lehnt Android das Aktualisieren ab (Emulator).
- [ ] Die Berechtigungen in der fertigen APK sind genau die erwarteten (Test liest sie aus): hier nur Netz und sein Zustand. Keine Play-Dienste, kein Firebase.
- [ ] Die Seite kann keine fremde Adresse laden: `fetch`, Bild, Skript und Navigation dorthin scheitern (Test im Emulator). Ein Aufruf der Brücke, der nicht in der Liste steht, bleibt ohne Wirkung.
- [ ] Gespeicherte Geheimnisse stehen nicht im Klartext im Datenordner der App (Emulator).
- [ ] Die echte Variante lehnt einen Vermittler ohne TLS ab und lässt sich nicht debuggen.
- [ ] Schlüssel und Passwort zum Unterschreiben stehen weder im Repository noch in der Ausgabe des Baus. Der Agent legt für seine Prüfungen einen eigenen in einem Temp-Ordner an und nie den des Nutzers.
- [ ] Bildschirmfotos hell und dunkel, Hoch- und Querformat, mit offener Tastatur, aus der Entwicklungs-Variante (die echte erlaubt keine), neben derselben Ansicht des Prototyps. Abweichungen stehen mit Grund in den Hinweisen.
- [ ] Schriftgrösse von Android bei 100, 130 und 200 %: nichts abgeschnitten, Berührungsziele mindestens 48 × 48 dp.
- [ ] Der Installer von THub enthält weder die APK noch die Seite der App.
- [ ] Typecheck, `npm test`, `npm run test:app` und der Build sind grün.

## Abnahme von Hand

- [ ] `npm run app:apk` ausführen, die APK aufs Handy laden, öffnen und installieren. Die App startet und zeigt „Noch kein Rechner gekoppelt“. (T87)
- [ ] In der Übersicht der offenen Apps ist kein Inhalt zu sehen. (T87)

## Hinweise

- **Ausserhalb dieses Tickets:** Koppeln (88), Fingerabdruck (89), Dienst im Hintergrund und Benachrichtigungen (92). Hat Ticket 84 das WebView dem Dienst zugeteilt, entsteht hier schon die Aufteilung, der Dienst selbst erst in 92.
- Die Spielregeln der [Android-App](README.md#android-app) gelten.
- Der Prototyp ist Vorlage für Aussehen und Worte, nicht für den Code: Er baut Ansichten als Text zusammen und kennt weder React noch fremde Eingaben.
- Fundstellen: `build.mjs`; `src/renderer/styles/tokens.css`; Ports `Secrets` und `RemoteStorage` in `src/main/remote/ports.ts`; `src/main/openLink.ts` und `src/shared/links.ts` für Links.
