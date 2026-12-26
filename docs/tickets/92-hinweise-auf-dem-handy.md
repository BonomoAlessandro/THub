# 92 – Hinweise auf dem Handy, auch im Hintergrund

Status: `ready-for-agent` · Typ: AFK
Blockiert durch: 90, dazu die Messung auf dem Handy aus 84 („Abnahme von Hand“)
Herkunft: Spezifikation „App fürs Android-Handy“ vom 2026-12-24. Ohne Google Play Store und ohne dessen Dienste, deshalb auch ohne Push über Firebase.
Spezifikation: [android-app.md](../specs/android-app.md), User Stories 9 und 22 bis 26; „Hinweise“, „Verbindung im Hintergrund“; [fernsteuerung.md](../specs/fernsteuerung.md), „Hinweise“; Aussehen: `prototype/app/`, „Frage nach Hinweisen“, „Benachrichtigungen“, „Einstellungen“

## Ziel

Wartet Claude auf mich oder ist fertig, während ich nicht am Rechner bin, meldet sich das Handy, auch mit ausgeschaltetem Bildschirm. Ein Tippen führt in den Tab. Sitze ich am Rechner, bleibt das Handy still.

## Was gebaut wird

1. **Dienst im Vordergrund** in der Hülle, mit der Art aus Ticket 84 und dem Weg, den es für den Gast-Kern festgelegt hat. Er hält die Verbindung, solange „Im Hintergrund verbunden bleiben“ an ist.
   - Die ständige Benachrichtigung von Android steht in einem stillen Kanal: „Verbunden mit Zuhause“, bei mehreren „Verbunden mit 2 Rechnern“, mit „Trennen“. Auf dem Sperrbildschirm erscheint sie nicht.
   - Nach dem ersten Koppeln fragt die App einmal „Soll sich das Handy melden?“. Ohne Hinweise steht in der Übersicht „Hinweise sind aus“ mit „Einschalten“, bis man die Zeile wegklickt.
   - Beim ersten Einschalten erklärt die App, wozu sie Benachrichtigungen und die Ausnahme von der Akku-Optimierung braucht, und öffnet dann die Dialoge von Android. Lehnt man ab, sagt sie, was dann nicht geht, und führt in den Einstellungen zu denen von Android.
   - Nach dem Einschalten des Handys startet er wieder, soweit Android es erlaubt.
2. **Lebenszeichen und Frist** mit den Werten aus Ticket 84. Bei wiederkehrendem Netz und beim Wechsel zwischen WLAN und Mobilfunk verbindet sich die App sofort neu, sonst mit wachsendem Abstand.
3. **Sparsam im Hintergrund:** Das Handy meldet, dass es im Hintergrund ist. Der Gastgeber schickt ihm dann nur Hinweise und den Stand nur mit einem Hinweis, der ihn braucht, höchstens alle 5 Sekunden.
4. **Niemand am Rechner:** Der Port Energie meldet neu, ob Windows gesperrt ist und wie lange die letzte Eingabe her ist. Der Kern leitet daraus ab, welche Tabs für ein Handy als angeschaut gelten, und holt Hinweise nach, sobald der Rechner verlassen ist (Regeln in der Spezifikation, „Hinweise“). Am Fenster des Rechners und für Rechner als Gast ändert sich nichts.
5. **Benachrichtigungen** aus den Hinweisen: „wartet“, „fertig“, API-Fehler und offene Punkte, je Tab höchstens eine, eine neue ersetzt die alte.
   - Eigene Kanäle für „Claude wartet“ (mit Ton) und „Claude ist fertig“ (still), in den Einstellungen von Android änderbar.
   - Bei gesperrtem Handy steht nur „Claude wartet auf dich“, sonst Rechner und Tab. Freie Texte nie, auch nicht die offenen Punkte.
   - Tippen öffnet die App, verlangt bei Bedarf den Finger und zeigt den Tab.
   - Sie verschwindet, sobald der Hinweis erledigt ist, nicht aber, wenn am Rechner nur der Countdown ablief. Der Gastgeber nennt dafür den Unterschied. Wegwischen auf dem Handy nimmt den Hinweis auch am Rechner weg.
6. **Einstellungen der App:** im Hintergrund verbunden bleiben (Vorgabe aus, bis man es einschaltet), welche Hinweise, „Nur wenn niemand am Rechner ist“ (Vorgabe an).
7. **Verbindung verloren:** Ist der Rechner länger als 15 Minuten nicht erreichbar, steht es in der ständigen Benachrichtigung, ohne Ton. Steht dort das Tageslimit, nennt sie die Uhrzeit.
8. **Doku:** `docs/entwicklung.md`; `fernsteuerung.md` (Verweis bei „Hinweise“).

## Akzeptanzkriterien

- [ ] Tests im Kern mit steuerbarer Uhr: Tab im Vordergrund und jemand am Rechner → kein Hinweis ans Handy; Windows gesperrt → sofort; letzte Eingabe zwei Minuten her → dann; Claude wartete schon vorher und wartet noch → nachgeholt; Tab vorher angeschaut und Claude fertig → nicht nachgeholt; mit abgeschaltetem „Nur wenn niemand am Rechner ist“ wie bei einem Notebook.
- [ ] Hinweise, Countdown und Status am Rechner und bei einem Notebook sind in allen diesen Fällen wie vorher (die bisherigen Tests unverändert grün).
- [ ] Abgelaufener Countdown lässt die Benachrichtigung stehen; anschauen, wegklicken und erneutes Arbeiten von Claude nehmen sie weg. Wegwischen wirkt am Rechner.
- [ ] Im Hintergrund: eine Stunde ständig zeichnende Claude-Session ohne Hinweis ergibt höchstens die Lebenszeichen an Nachrichten.
- [ ] Unterbruch von zwei Stunden: Danach kommen genau die Hinweise, die noch stehen, jeder einmal, ohne die schon gezeigten zu wiederholen.
- [ ] Ein gesperrtes Handy bekommt die Hinweise ohne freie Texte (Filter aus Ticket 89).
- [ ] Im Emulator: Bildschirm aus, Oberfläche weggewischt, erzwungener Ruhezustand, Netz weg und wieder da, Neustart; jeweils kommt der nächste Hinweis, mit gemessener Zeit.
- [ ] Die Berechtigungen der APK sind genau die in der Spezifikation genannten (Test aus Ticket 87 angepasst).
- [ ] Testmodus: Der Port Energie liest dort nie die echte Leerlaufzeit.
- [ ] Typecheck, `npm test`, `npm run test:relay`, `npm run test:app` und der Build sind grün.

## Abnahme von Hand

- [ ] Rechner sperren und weggehen, Claude in den nächsten Minuten fragen lassen: Das Handy meldet sich mit ausgeschaltetem Bildschirm. (T92)
- [ ] Am Morgen nach einer Nacht im Ruhezustand kommt der nächste Hinweis innert einer Minute; Akkuverbrauch der App über einen Tag notieren. (T92)
- [ ] Am Rechner sitzen und arbeiten: Das Handy bleibt still. (T92)

## Hinweise

- **Hält die Verbindung auf dem Handy des Nutzers laut Ticket 84 nicht,** vor der Umsetzung mit ihm klären: Hinweise nur bei offener App, oder ein anderer Weg wie Firebase (Google-Konto, eigenes Projekt, ein Schlüssel am Rechner; Google sieht dann, wann eine Nachricht kommt, aber nicht, was darin steht). Ohne seine Entscheidung keinen anderen Weg bauen.
- Manche Hersteller beenden Dienste trotz Ausnahme. Was der Nutzer an seinem Handy dafür einstellen muss, gehört ins Handbuch (93).
- Der Rechner muss dafür wach und freigegeben sein; das regelt das Wachhalten durch die Freigabe (Ticket 70).
- **Sicherheit im Review:** was auf dem Sperrbildschirm (auch die ständige Benachrichtigung nennt dort keinen Rechner), in der Benachrichtigung und im Protokoll von Android steht.
- Fundstellen: `isVisible`, `markShownTabSeen`, `guestToasts` und `emitGuestToasts` in `src/main/workspace/workspace.ts`; `src/main/energy.ts` (`getSystemIdleTime`) und Port `Energy` in `workspace/ports.ts`; `src/main/remote/guestToasts.ts`, `hostSide.ts` (Versand des Stands).
