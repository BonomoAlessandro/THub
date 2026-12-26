# 84 – Vorprüfung: Android-App mit Wegwerf-Code

Status: `ready-for-agent` · Typ: AFK, mit einer Messung auf dem Handy des Nutzers
Blockiert durch: –
Herkunft: Wunsch des Nutzers vom 2026-12-24: eine App für sein Android-Handy, über die er seine THub-Sessions steuert, mit Sicherheit als wichtigstem Punkt. Kein Play Store, nur eine eigene APK, die er von Hand installiert.
Spezifikation: [android-app.md](../specs/android-app.md), „Aufbau“, „Schlüssel auf dem Handy“, „APK“, „Verbindung im Hintergrund“, „Bedienung“, „Gestaltung“

## Ziel

Die Spezifikation baut auf Annahmen, die niemand gemessen hat: dass der Gast-Kern in einem WebView läuft, auch bei ausgeschaltetem Bildschirm, dass eine Verbindung im Ruhezustand hält und dass Claude auf einem schmalen Bildschirm brauchbar ist. Dieses Ticket misst sie, bevor die Tickets 85 bis 92 darauf bauen. Es entsteht kein Code in `src/`.

## Was gebaut wird

1. **Werkzeuge:** Vorhanden ist ein JDK 21, das Android SDK fehlt (Stand 2026-12-24). Das SDK kommt über die Kommandozeilen-Werkzeuge von Google in einen eigenen Ordner ausserhalb des Repositorys, ohne Administratorrechte, ohne Android Studio und ohne den PATH zu ändern. Die Lizenzen von Google nimmt der Nutzer selbst an; der Agent bereitet den Befehl vor. Versionen von SDK, Gradle und Android-Plugin festhalten.
2. **Eine Wegwerf-App** unter `spikes/android-app/`: Hülle in Kotlin, ein WebView mit einer Seite aus der APK, ein Dienst im Vordergrund, dazu ein Skript, das am Rechner den Vermittler (`relay:dev`) und eine Gegenstelle startet.
3. **Zu klären:**
   - **Emulator:** Läuft der Android-Emulator hier ohne Fenster, und wie schnell startet er? Braucht er eine Windows-Funktion, die nicht eingeschaltet ist, schaltet der Agent sie nicht ein, sondern nennt sie. Was lässt sich ohne Emulator prüfen?
   - **Kryptografie:** Noise KK mit X25519, AES-256-GCM und SHA-256 sowie Ed25519 ohne Node. Plan: `@noble/curves`, `@noble/ciphers` und `@noble/hashes` in fester Version, weil sie ohne `await` arbeiten wie `node:crypto` und der Code des Gast-Kerns gleich bleibt. Gegenprobe: Web Crypto im WebView (in Chrome gibt es X25519 seit 133 und Ed25519 seit 137, für den WebView nicht belegt). Zeit für einen Aufbau und für ein Bild von 4 MiB auf einem Handy.
   - **Entpacken:** `deflateRaw` ohne Node, mit der Obergrenze von 16 MiB schon während des Entpackens. Plan: `fflate`, sonst `DecompressionStream`.
   - **Wo der Gast-Kern läuft:** Plan A ist ein WebView, das dem Dienst gehört und das Fenster nur anzeigt. Laufen dort Zeitgeber und `WebSocket` weiter, wenn die App im Hintergrund, der Bildschirm aus oder die Oberfläche weggewischt ist? Wie stark bremst Chromium? Plan B ist ein kleiner Gast in Kotlin nur für die Hinweise.
   - **Ruhezustand:** Hält die Verbindung mit und ohne Ausnahme von der Akku-Optimierung? Im Emulator mit `dumpsys deviceidle force-idle`. Weckt ein eintreffendes Paket die App, und nach welcher Zeit?
   - **Abstand der Lebenszeichen:** Bei 1, 5, 10, 15 und 30 Minuten: Wie lange hält die Verbindung über WLAN und über Mobilfunk, und was kostet es an Akku?
   - **Art des Dienstes:** `specialUse` oder `remoteMessaging`; darf er nach dem Einschalten des Handys von selbst starten?
   - **Freischalt-Schlüssel:** ECDSA P-256 im Android Keystore mit Bestätigung bei jeder Benutzung, starke Biometrie oder Displaysperre; prüft `node:crypto` die Unterschrift? Was geschieht nach einem neuen Fingerabdruck und nach dem Entfernen der Displaysperre?
   - **Anmeldung ohne Kopfzeilen:** Der `WebSocket` eines WebView kann keine setzen. Plan: über `Sec-WebSocket-Protocol`, nie in der Adresse. Geht das mit dem Worker in `miniflare`, und kommt die Antwort auf die Frage nach dem Grund trotz fremder Herkunft (CORS) an?
   - **Claude auf dem Handy:** Bilder von Claude mit und ohne Vollbild, einer Rückfrage und einem Diff bei 40, 50 und 60 Spalten im Hochformat, dazu im Querformat und mit der Breite des Rechners samt verschiebbarem Ausschnitt. Claude läuft gegen den nachgemachten API-Server aus Ticket 49.
   - **Umgebrochen zuschauen:** Der freigegebene Entwurf zeigt beim Zuschauen die Ausgabe umgebrochen auf die Breite des Handys, ohne dass sich am Rechner etwas ändert. Geht das aus dem Bild des Spiegels, live und ohne falsche Zeilen, für eine Shell, für Claude ohne Vollbild und für ein Vollbildprogramm? Wo nicht, gilt dort die Originalbreite mit verschiebbarem Ausschnitt.
   - **Schrift:** Passen mit Cascadia Mono in 12 px und `textZoom` 100 im WebView die 47, 55 und 64 Spalten bei 360, 412 und 480 dp?
4. **Entscheidungen:** Weicht ein Befund vom Plan ab, den Weg festlegen und in Spezifikation und betroffenen Tickets eintragen, besonders: Plan A oder B, Pakete für die Kryptografie, Abstand der Lebenszeichen, Breite beim Steuern, Umbrechen beim Zuschauen.

## Akzeptanzkriterien

- [ ] Die Befunde stehen in `docs/spikes/android-app.md`, mit Versionen, Aufbau und einer Antwort auf jede Frage aus Punkt 3, mit Zahlen, wo gemessen wurde. Was nur das echte Handy zeigt, steht dort als offen, bis die Messung unten vorliegt.
- [ ] Bilder von Claude bei den genannten Breiten liegen dem Nutzer vor, mit einer Empfehlung.
- [ ] Die Schritte zum Einrichten der Werkzeuge stehen in `docs/entwicklung.md` und lassen sich auf einem anderen Rechner wiederholen.
- [ ] Die Skripte lassen sich mit einer Zeile aus den Befunden erneut ausführen.
- [ ] Spezifikation und Tickets 85 bis 92 passen zu den Befunden; sonst steht in den Befunden, dass der Plan gilt.
- [ ] Nichts in `src/` ist geändert, `npm test` ist weiter grün, und das Paket von THub enthält kein neues Modul.
- [ ] Keine Schlüssel, Adressen, Namen von Geräten oder Pfade mit Benutzernamen im Repository.

## Abnahme von Hand

Blockiert nur Ticket 92, nicht die übrigen.

- [ ] Die Wegwerf-APK aufs Handy laden und installieren: ob und welche Warnung kam, Android-Version und Hersteller. (T84)
- [ ] Eine Nacht verbunden lassen, einmal im WLAN und einmal einige Stunden im Mobilfunk: Die App zeigt danach selbst, wie oft und wann die Verbindung abriss, wie schnell Pakete ankamen und was der Akku verlor. (T84)

## Hinweise

- Für die Messung auf dem Handy braucht die Wegwerf-App einen Vermittler im Internet. Der eigene des Nutzers taugt dafür in Version 1 noch nicht (Kopfzeilen, Frist von 150 Sekunden). Den Weg dafür vorher mit dem Nutzer klären, etwa eine Messung nur im eigenen WLAN gegen `relay:dev`; nie etwas ohne ihn bei Cloudflare hochladen.
- Die Spielregeln aus [`README.md`](README.md) gelten, besonders die der [Android-App](README.md#android-app): das Handy des Nutzers nie über `adb` ansprechen, der Emulator läuft ohne Fenster und ohne Ton.
- Die Angaben von Google zu [Ruhezustand](https://developer.android.com/training/monitoring-device-state/doze-standby), [Arten von Diensten](https://developer.android.com/develop/background-work/services/fgs/service-types) und [Zeitgrenzen](https://developer.android.com/develop/background-work/services/fgs/timeout) sind gelesen (2026-12-24): Eine Ausnahme von der Akku-Optimierung erlaubt Netz und Wachhalten im Ruhezustand; ob ein Dienst im Vordergrund ohne sie Netz behält, sagen sie nicht. Die Grenze von sechs Stunden gilt nur für `dataSync` und `mediaProcessing`.
- Fundstellen: `src/main/remote/noise.ts`, `session.ts`, `identity.ts`, `pairingCrypto.ts`, `packing.ts`; `scripts/relay-dev.mjs`; Testvektoren in `test/remote/fixtures`; Aufbau früherer Messungen in [`docs/spikes/fernsteuerung.md`](../spikes/fernsteuerung.md).
