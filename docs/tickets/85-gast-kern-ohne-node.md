# 85 – Umbau: Der Gast-Kern läuft auch ohne Node

Status: `ready-for-agent` · Typ: AFK
Blockiert durch: 84
Herkunft: Spezifikation „App fürs Android-Handy“ vom 2026-12-24.
Spezifikation: [android-app.md](../specs/android-app.md), „Aufbau“ und „Testen“; [fernsteuerung.md](../specs/fernsteuerung.md), „Verschlüsselte Sitzung“ und „Koppeln“

## Ziel

Verbinden, Koppeln, Sitzung, Stand und Terminal eines Gasts laufen mit demselben Code in THub und in einem Browser. An THub ändert sich nichts Sichtbares. Ohne diesen Umbau bräuchte die App eine zweite Fassung der Verschlüsselung, und zwei Fassungen laufen auseinander.

## Was gebaut wird

1. **Port Kryptografie:** Was der Gast-Kern braucht, in einer Schnittstelle: Zufall, SHA-256, HMAC, X25519, Ed25519, AES-256-GCM, Vergleich in gleichbleibender Zeit. Schlüssel sind darin undurchsichtige Werte, keine `KeyObject`.
   - Fassung für THub: `node:crypto` wie heute.
   - Fassung für die App: die Pakete aus Ticket 84, in fester Version.
2. **Port Packen:** `deflateRaw` und Entpacken mit Obergrenze, in beiden Fassungen. Die Grenze von 16 MiB gilt schon während des Entpackens.
3. **Kein `Buffer`** und kein anderer Name aus Node in den Modulen des Gast-Kerns; base64url, hex und Zusammensetzen über kleine gemeinsame Funktionen.
4. **Ort:** Was beide benutzen, zieht aus `src/main/remote/` an einen Ort, der nicht nach Hauptprozess aussieht (Vorschlag `src/remote/`). Was nur THub braucht, bleibt: Gastgeber-Seite, Einrichten bei Cloudflare, Ports mit Electron, Speicher.
5. **Rolle nur Gast:** `RemoteControl` und `Machines` lassen sich ohne die Gastgeber-Hälfte betreiben. Eine App, die nur Gast ist, nimmt nie eine Sitzung als Gastgeber an und öffnet keinen Raum.
6. **Wächter:** Ein Test bündelt den Einstieg des Gast-Kerns für den Browser und scheitert, wenn darin ein Modul von Node oder Electron, `Buffer` oder `process` vorkommt.
7. **Doku:** `docs/entwicklung.md` (Module, Ports, Wächter).

## Akzeptanzkriterien

- [ ] Die Testvektoren von Noise und alle Tests zu Koppeln und Sitzung laufen mit beiden Fassungen, dazu gemischt: Gastgeber mit der einen, Gast mit der anderen.
- [ ] Jedes veränderte, wiederholte oder vertauschte Paket beendet die Sitzung in beiden Fassungen. Ein Paket, das beim Entpacken über 16 MiB käme, ebenso, ohne vorher so viel Speicher zu belegen.
- [ ] Bestehende Schlüssel in `fernsteuerung.json` bleiben lesbar: Test mit einer Datei aus 0.14.0 (erzeugt, ohne echte Schlüssel), Kopplungen gültig.
- [ ] Der Wächter schlägt an, wenn man probeweise `node:crypto` in den Gast-Kern importiert (von Hand geprüft, in den Hinweisen vermerkt).
- [ ] Als reiner Gast: Eine Sitzung, die jemand zu ihm als Gastgeber aufbaut, bleibt ohne Wirkung.
- [ ] Zwei Test-Apps von THub koppeln und steuern sich wie vorher.
- [ ] Die Pakete für die App stehen nicht im Paket von THub.
- [ ] Die bisherigen Tests laufen weiter, ohne dass eine Erwartung geändert wurde; geänderte Importe zählen nicht. Typecheck, `npm test`, `npm run test:relay` und der Build sind grün.

## Abnahme von Hand

Keine.

## Hinweise

- **Ausserhalb dieses Tickets:** neue Nachrichten, neue Felder in der Kopplung, alles Sichtbare.
- Verschieben und Ändern in getrennten Commits, damit sich das Review lesen lässt.
- Zeit, Zeitgeber und Speicher sind schon Ports (`Clock`, `RemoteStorage`, `Secrets`); die App bringt eigene mit.
- **Review** mit Blick auf Geheimnisse: Die Fassung für THub bleibt bei `node:crypto` und wird nicht „der Einfachheit halber“ ersetzt.
- Fundstellen: `src/main/remote/noise.ts`, `session.ts`, `identity.ts`, `pairingCrypto.ts`, `packing.ts`, `machines.ts`, `remoteControl.ts`, `guestSide.ts`, `guestState.ts`, `guestToasts.ts`; Verdrahtung in `remoteSides.ts` und `src/main/main.ts`; Tests in `test/remote/`.
