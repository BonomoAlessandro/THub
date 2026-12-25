# THub: App fürs Android-Handy

> Status: `ready-for-agent`
> Entstanden am 2026-12-24 aus dem Wunsch des Nutzers, seine THub-Sessions vom Handy aus zu steuern, „wichtig dabei wäre natürlich die Sicherheit“. Baut auf der [Fernsteuerung zwischen Rechnern](fernsteuerung.md) auf: Begriffe wie „Vermittler“, „Freigabe“, „Kopplung“, „Gastgeber“, „Gast“, „Steuerung“, „Zuschauen“, „Spiegel“, „Bild“ und „Stand“ haben dort ihre Bedeutung. Umsetzung in den Tickets 84 bis 94 ([docs/tickets](../tickets/README.md#android-app)).

## Problemstellung

Von einem anderen Rechner aus lassen sich meine Sessions seit THub 0.10.0 steuern. Unterwegs habe ich aber nur das Handy dabei.

- Ich erfahre nicht, dass Claude auf eine Antwort wartet oder fertig ist.
- Ich kann nicht nachsehen, was in einem Tab steht, und keine Antwort geben.
- Die Fernsteuerung von Claude Code zeigt auf dem Handy nur einzelne Claude-Sessions, keine Shells, keine Gruppen und keine Hinweise von THub.

## Lösung

Eine eigene App für mein Android-Handy. Sie ist ein weiterer Gast der bestehenden Fernsteuerung: derselbe Vermittler, dieselbe Kopplung mit Prüfzahl, dieselbe Verschlüsselung von Ende zu Ende. Ausgeführt wird alles auf dem Rechner.

- **Eine APK von Hand:** Ich baue die App auf meinem Rechner, lade die Datei aufs Handy und installiere sie dort. Sie erscheint in keinem Store.
- **Überblick:** Alle Tabs mit Gruppe, Farbe und Status.
- **Mitsehen und steuern:** Ein Tab füllt den Bildschirm. Tippen, diktieren und Sondertasten gehen über eine eigene Eingabezeile.
- **Hinweise:** Das Handy meldet sich, wenn Claude wartet oder fertig ist, ohne Dienst von Google.
- **Gesperrt:** Ohne Fingerabdruck, Gesicht oder Displaysperre zeigt der Rechner dem Handy keinen Inhalt und nimmt keine Eingabe an.

## Vom Nutzer entschieden

- Nur Android, und nur für das eigene Handy (2026-12-24).
- Keine Veröffentlichung im Google Play Store. Ziel ist allein eine eigene APK, die er von Hand aufs Handy lädt und installiert (2026-12-24).
- Sicherheit geht vor Bequemlichkeit (2026-12-24).
- Die App soll hochwertig, intuitiv und sauber aussehen, wie von einem professionellen Team entworfen und gebaut. Der Nutzer gibt das Aussehen an einem klickbaren Prototyp frei, bevor die Oberfläche entsteht (2026-12-25, Ticket 94).

Alles Übrige ist beim Schreiben festgelegt. Wer davon abweicht, begründet es in den „Hinweisen aus der Umsetzung“.

## Begriffe

| Begriff | Bedeutung |
|---|---|
| **App** | THub fürs Handy. In dieser Spezifikation nie die Desktop-THub. |
| **Hülle** | Der kleine Teil der App in Kotlin: Fenster, Schlüssel, Fingerabdruck, Dienst, Benachrichtigungen. |
| **Seite** | Die Oberfläche der App in TypeScript und React. Sie liegt in der APK und läuft in einem WebView. |
| **Gast-Kern** | Die Module der Gast-Seite (Verbindung, Koppeln, Sitzung, Stand, Terminal), gemeinsam für Desktop und App. |
| **Gerätezugang** | Ein eigener Zugangsschlüssel zum Vermittler, der nur für ein Handy gilt und sich sperren lässt. |
| **Freischalten** | Das Handy beweist dem Gastgeber mit Fingerabdruck, Gesicht oder Displaysperre, dass ich es bin. |
| **Gesperrte Sitzung** | Eine Sitzung ohne gültiges Freischalten: Hinweise und Status ja, Inhalt und Eingaben nein. |

## User Stories

### Installieren und koppeln

1. Als Nutzer möchte ich mit einem Befehl eine APK bauen, die ich aufs Handy laden und dort öffnen kann.
2. Als Nutzer möchte ich eine neue Version über die alte installieren, ohne neu zu koppeln.
3. Als Nutzer möchte ich auf dem Handy die Adresse des Vermittlers und den Code eingeben und auf beiden Geräten dieselbe Prüfzahl vergleichen, wie zwischen zwei Rechnern.
4. Als Nutzer möchte ich am Rechner sehen, dass ein Handy koppeln will, nicht ein Rechner.
5. Als Nutzer möchte ich mehrere Rechner mit dem Handy koppeln und zwischen ihnen wechseln können.

### Sicherheit

6. Als Nutzer möchte ich, dass niemand mit meinem entsperrten Handy meine Terminals sieht oder bedient, ohne sich noch einmal auszuweisen.
7. Als Nutzer möchte ich, dass der Rechner das durchsetzt und nicht nur die App.
8. Als Nutzer möchte ich ein verlorenes Handy an einem meiner Rechner entfernen, sodass es auch beim Vermittler nicht mehr hineinkommt.
9. Als Nutzer möchte ich, dass weder Google noch Cloudflare lesen kann, was in meinen Terminals steht.
10. Als Nutzer möchte ich, dass die App ihren Code nur aus der APK lädt, nie aus dem Netz.
11. Als Nutzer möchte ich, dass Terminal-Inhalt weder in der Übersicht der offenen Apps noch in einer Datensicherung des Handys landet.

### Überblick

12. Als Nutzer möchte ich alle Tabs mit Name, Gruppe, Farbe und Status sehen, was auf mich wartet zuoberst.
13. Als Nutzer möchte ich sehen, ob der Rechner erreichbar ist, und sonst, warum nicht.
14. Als Nutzer möchte ich den Verbrauch meiner Claude-Session und Woche sehen.

### Mitsehen und steuern

15. Als Nutzer möchte ich einen Tab live sehen, ohne dass sich am Rechner etwas ändert.
16. Als Nutzer möchte ich die Schrift mit zwei Fingern vergrössern und im Verlauf blättern.
17. Als Nutzer möchte ich die Steuerung ausdrücklich übernehmen und wieder abgeben.
18. Als Nutzer möchte ich in eine gewöhnliche Eingabezeile schreiben, mit Autokorrektur und Diktat meiner Tastatur, und den Text dann abschicken.
19. Als Nutzer möchte ich Esc, Tab, Shift+Tab, Pfeile, Enter und Ctrl-Kombinationen antippen können, weil die Bildschirmtastatur sie nicht hat.
20. Als Nutzer möchte ich einen neuen Tab öffnen, einen pausierten Claude-Tab fortsetzen und einen Tab schliessen.
21. Als Nutzer möchte ich, dass die Steuerung an den Rechner zurückgeht, wenn ich das Handy weglege, damit dort nicht alles schmal bleibt.

### Hinweise

22. Als Nutzer möchte ich eine Benachrichtigung bekommen, wenn Claude wartet, fertig ist oder an einem API-Fehler hängt, auch bei ausgeschaltetem Bildschirm.
23. Als Nutzer möchte ich auf dem Sperrbildschirm nur lesen, dass Claude wartet, nicht in welchem Tab.
24. Als Nutzer möchte ich mit einem Tippen auf die Benachrichtigung in den Tab kommen.
25. Als Nutzer möchte ich, dass eine Benachrichtigung verschwindet, sobald ich den Hinweis am Rechner erledigt habe.
26. Als Nutzer möchte ich einstellen können, wovon mich das Handy benachrichtigt, und die Verbindung im Hintergrund ganz abschalten.

## Aufbau

```mermaid
flowchart LR
  subgraph H[Handy]
    S[Seite im WebView] <--> K[Gast-Kern]
    K <--> N[Hülle: Schlüssel, Dienst, Benachrichtigungen]
  end
  subgraph Z[Zuhause, Gastgeber]
    HS[Gastgeber-Seite] <--> W[Workspace-Kern]
  end
  K <-- Ende zu Ende verschlüsselt --> V((Vermittler))
  V <--> HS
```

- **Gemeinsamer Gast-Kern:** Koppeln, Sitzung, Stand und Terminal gibt es schon in `src/main/remote/`, ohne Electron. Fünf Module hängen an Node (`noise`, `session`, `identity` und `pairingCrypto` an `node:crypto`, `packing` an `node:zlib`), dazu `Buffer` an weiteren Stellen. Das zieht hinter einen Port; Desktop und App benutzen danach denselben Code.
- **Eigene, dünne Hülle statt eines Baukastens** wie Capacitor oder React Native: Was die App braucht (Dienst, Schlüsselspeicher, Fingerabdruck, Benachrichtigungen), müsste man dort ohnehin selbst schreiben, und jedes fremde Paket auf dem Handy ist ein weiterer Weg zu einem Gerät mit vollem Zugriff auf meinen Rechner.
- **Verworfen:**
  - eine Webseite oder PWA (wer die Seite ausliefert, kann ihren Code austauschen und so die Verschlüsselung umgehen, auch der Vermittler);
  - ein VPN mit einer SSH-App (zusätzliche Software, keine Tabs, kein Status, keine Hinweise);
  - Firebase für Benachrichtigungen (Google-Konto, Projekt und Schlüssel am Rechner, und Google sähe, wann Claude auf mich wartet).

## Sicherheit

Ein gekoppeltes Handy hat dieselbe Macht wie ein gekoppelter Rechner: Es kann auf dem Gastgeber Befehle ausführen. Eine Beschränkung auf Claude-Tabs brächte wenig, weil Claude selbst Befehle ausführt.

### Schlüssel auf dem Handy

- **Kennung und Sitzungsschlüssel** (Ed25519 und X25519, wie auf dem Desktop) liegen verschlüsselt im privaten Speicher der App. Der Schlüssel dazu (AES-256-GCM) entsteht im Android Keystore und verlässt ihn nie. Sie sind ohne Fingerabdruck lesbar, weil Hinweise auch bei gesperrtem Handy kommen sollen.
- **Freischalt-Schlüssel:** ein zweites Paar (ECDSA P-256) im Android Keystore, das bei **jeder** Benutzung Fingerabdruck, Gesicht (nur starke Biometrie) oder die Displaysperre verlangt. Den öffentlichen Teil bekommt der Gastgeber beim Koppeln über den verschlüsselten Weg. Ohne eingerichtete Displaysperre lässt sich die App nicht koppeln. Entfernt man die Displaysperre später, macht Android den Schlüssel unbrauchbar, und man koppelt neu.

### Freischalten

1. Steht die Sitzung, ist sie gesperrt. Der Gastgeber schickt 32 zufällige Bytes.
2. Die App zeigt den Dialog von Android. Danach unterschreibt der Freischalt-Schlüssel eine feste Kennzeichnung, die Kennungen beider Geräte, die Sitzungskennung und den Zufall.
3. Der Gastgeber prüft die Unterschrift und schaltet frei. Jeder Zufall gilt einmal und höchstens 60 Sekunden.

- **Gesperrt** bekommt das Handy nur Name und Status der Tabs, Gruppen, Erreichbarkeit und Hinweise ohne freie Texte (kein Text von Claude, keine offenen Punkte). Es darf freischalten, melden, ob es im Vordergrund ist, und einen Hinweis wegklicken. Alles andere übergeht der Gastgeber: Bild, Ausgabe, Eingaben, Befehle zu Tabs, Ordner, Zwischenablage.
- **Ende:** Der Gastgeber sperrt wieder, sobald die App fünf Minuten nicht im Vordergrund war oder die Sitzung so lange unterbrochen ist, sonst nach höchstens zwölf Stunden. Ein kürzerer Unterbruch, etwa beim Wechsel von WLAN zu Mobilfunk, verlangt keinen neuen Fingerabdruck. Die Zeit misst der Gastgeber.
- **Mit dem Sperren** geht auch die Steuerung an den eigenen Rechner zurück, und die Terminals bekommen dessen Grösse wieder.
- **Rechner als Gast** betrifft das nicht. Dort bleibt es bei der Entscheidung, dass die Windows-Anmeldung genügt.
- **Kein Umgehen:** Ob ein Gast ein Handy ist, steht beim Gastgeber in der Kopplung, nicht in dem, was der Gast beim Verbinden sagt.

### Gerätezugang beim Vermittler

Heute teilen sich alle Rechner einen Zugangsschlüssel. Ein verlorenes Gerät kommt damit weiter zum Vermittler, bis man ihn ersetzt und alles neu koppelt.

- **Eigener Schlüssel:** Ein Handy bekommt beim Koppeln nur `HMAC-SHA-256(Zugangsschlüssel, Kennzeichnung und Kennung des Handys)`. Der Worker rechnet ihn nach und muss nichts speichern. Aus ihm lässt sich weder der Zugangsschlüssel noch der Zugang eines anderen Geräts ableiten.
- **Weniger Rechte:** Mit einem Gerätezugang kann man sich verbinden und Pakete schicken, aber keinen Raum zum Koppeln öffnen und niemanden sperren.
- **Sperren:** Der Vermittler führt eine Liste gesperrter Kennungen. Ändern kann sie nur, wer den Zugangsschlüssel hat. Geprüft wird beim Verbinden; eine bestehende Verbindung endet sofort. Im Weg eines Pakets liest und schreibt der Vermittler weiterhin nichts.
- **„Entfernen“** eines Handys am Rechner trennt es und sperrt es beim Vermittler. Ist der Vermittler gerade nicht erreichbar, holt THub das Sperren nach.
- **Bekannte Grenze:** Wer die Adresse des Vermittlers kennt, kann weiterhin abgelehnte Anfragen schicken und so das Tageslimit angreifen. Das gilt heute für jeden und ändert sich nicht.

### App

- Die Seite kommt nur aus der APK. Der WebView lädt keine andere Adresse; Verbindungen gehen nur zum eingerichteten Vermittler und nur mit TLS (`Content-Security-Policy`, kein Klartext-Verkehr). Links öffnen im Browser des Handys, nur `http` und `https`.
- Die Brücke zwischen Seite und Hülle ist auf die eigene Seite beschränkt und kennt nur aufgezählte Aufrufe. Werte prüft die Hülle wie Daten von aussen.
- Kein Bild in der Übersicht der Apps und keine Bildschirmfotos (`FLAG_SECURE`), keine Datensicherung durch Android, kein Debuggen des WebView in der echten App.
- Die Zwischenablage des Rechners kommt nur beim Steuern und nur bei der App im Vordergrund aufs Handy, wie beim Notebook, und dort als vertraulich markiert.
- Nur Berechtigungen, die gebraucht werden: Netz und sein Zustand, Biometrie, Benachrichtigungen, Dienst im Vordergrund, Start nach dem Einschalten, Ausnahme von der Akku-Optimierung. Keine Kamera, kein Mikrofon, keine Kontakte, kein Speicher.

### Was bleibt

- Ein freigeschaltetes Handy in fremder Hand hat bis zu fünf Minuten nach dem Weglegen vollen Zugriff auf den Rechner.
- Wer die Displaysperre des Handys kennt, kann freischalten.
- Schadsoftware mit Root-Rechten auf dem Handy sieht, was ich sehe.

Das Handbuch nennt alle drei.

## APK

- **Bauen:** `npm run app:apk` baut Seite und Hülle und legt `release/THub-Android-<Version>.apk` ab. Die Version ist die von THub. Android Studio ist nicht nötig, nur ein JDK und das Android SDK.
- **Unterschreiben:** mit einem eigenen Schlüssel, den der erste Bau anlegt, ausserhalb des Repositorys. Das Repository ist öffentlich; der Schlüssel gehört nie hinein. Geht er verloren, muss man die App deinstallieren und neu koppeln, mehr nicht.
- **Installieren:** Datei aufs Handy laden (USB, eigener Cloud-Speicher), öffnen und der App, mit der man sie öffnet, das Installieren erlauben. Play Protect kann dabei warnen.
- **Entwickler-Verifizierung von Google** (Stand der [Angaben von Google](https://developer.android.com/developer-verification/guides/faq) am 2026-12-24): Sie gilt seit dem 30.09.2026 in Brasilien, Indonesien, Singapur und Thailand, weltweit ist sie für 2027 angekündigt. Danach geht das Installieren einer nicht registrierten APK auf drei Wegen:
  - einmalig den erweiterten Ablauf am Handy durchlaufen, mit Entwicklermodus, Neustart und einem Tag Wartezeit;
  - die APK mit `adb install` über USB installieren, das ist ausgenommen;
  - die App über ein kostenloses Konto mit begrenzter Verteilung registrieren, ohne Play Store.

  Das Handbuch beschreibt den ersten und den zweiten Weg. Ticket 93 prüft den dann gültigen Stand.
- **Android-Version:** ab Android 12 (API 31).
- **Zwei Varianten:** die echte App (`ch.custom.thub`) und eine zum Entwickeln (`ch.custom.thub.dev`) mit eigenem Namen, eigenen Schlüsseln und erlaubtem Vermittler auf dem Entwicklungsrechner. Sie stören sich nicht.

## Verbindung im Hintergrund

- **Dienst im Vordergrund:** Solange „Im Hintergrund verbunden bleiben“ an ist, hält ein Dienst der App die Verbindung, mit der von Android verlangten ständigen Benachrichtigung in einem stillen Kanal.
- **Schlafendes Handy:** Im Ruhezustand (Doze) nimmt Android gewöhnlichen Apps das Netz weg. Die App bittet deshalb um die Ausnahme von der Akku-Optimierung. Google rät von eigenen Dauerverbindungen ab und empfiehlt den eigenen Dienst; für eine App ohne Play Store ist das eine Empfehlung, keine Schranke.
- **Lebenszeichen:** Ein Rechner meldet sich alle 60 Sekunden und gilt nach 150 Sekunden als verschwunden. Ein Handy müsste dafür ständig aufwachen. Mit einem Gerätezugang nennt es deshalb beim Verbinden seine eigene Frist, höchstens 30 Minuten. Welcher Abstand im Mobilfunk hält, misst Ticket 84.
- **Sparsam:** Ist die App nicht im Vordergrund, schickt der Gastgeber nur Hinweise und dazu den Stand, wenn ein Hinweis ihn braucht, nicht jede Änderung. Das schont Akku und Tageslimit.
- **Nichts geht verloren:** Nach jedem neuen Aufbau der Sitzung kommen alle Hinweise, die noch stehen. Das ist schon heute so.
- **Hält die Verbindung auf dem Handy des Nutzers nicht,** entscheidet er in Ticket 92 zwischen Hinweisen nur bei offener App und einem anderen Weg. Gebaut wird kein anderer Weg ohne diese Entscheidung.

## Hinweise

Welche Hinweise ein Gast bekommt, regelt die [Fernsteuerung](fernsteuerung.md#hinweise): „wartet“, „fertig“, API-Fehler und offene Punkte. Fürs Handy reichen ihre Regeln an zwei Stellen nicht:

- **Niemand am Rechner:** Heute entsteht kein Hinweis zu einem Tab, den THub gerade im Vordergrund zeigt. Gehe ich weg und lasse den Claude-Tab offen, erführe das Handy nie etwas. Ein Tab gilt deshalb fürs Handy nur als angeschaut, wenn am Rechner auch jemand ist: Windows ist nicht gesperrt, und die letzte Eingabe ist weniger als zwei Minuten her. Wartet oder endet Claude vorher, holt THub den Hinweis nach, sobald der Rechner verlassen ist und Claude im Tab noch wartet bzw. niemand das Ergebnis angeschaut hat.
- **Umgekehrt ruhig:** Sitzt jemand am Rechner, meldet sich das Handy nicht („Nur wenn niemand am Rechner ist“, Vorgabe an, in der App abschaltbar).
- **Abgelaufen ist nicht erledigt:** „Fertig“ verschwindet am Rechner nach sechs Sekunden von selbst. Die Benachrichtigung auf dem Handy bleibt, bis der Tab angeschaut, der Hinweis weggeklickt oder Claude dort wieder beschäftigt ist.
- **Am Rechner ändert sich nichts:** Hinweise, Countdown und Status im Fenster bleiben, wie sie sind.

## Bedienung

- **Hochformat zuerst,** Querformat geht auch. Hell und dunkel nach dem Handy, Farben und Symbole wie auf dem Desktop.
- **Übersicht:** oben Rechner und Verbindung, darunter die Tabs in der Reihenfolge der Leiste mit ihren Gruppen; ein Abschnitt „Wartet auf dich“ steht zuoberst, wenn es etwas gibt. Der Aufgaben-Tab fehlt wie bei jedem Gast.
- **Tab:** oben Name, Status und Zurück, in der Mitte das Terminal, unten Eingabezeile und Tastenreihe. Beim Zuschauen steht dort stattdessen „Zuhause steuert“ mit „Steuern“.
- **Zuschauen ist der Anfang:** Anders als ein Rechner übernimmt das Handy die Steuerung nie schon beim Öffnen. Der gemeinsame aktive Tab wechselt deshalb auch erst beim Steuern; beim Zuschauen zeigt das Handy einen Tab, ohne ihn am Rechner nach vorne zu holen.
- **Breite:** Beim Steuern gilt die Grösse des Handys, wie bei jedem Gast. Taugt Claude bei 40 bis 60 Spalten nicht, bleibt die Breite des Rechners, und man verschiebt den Ausschnitt; das entscheidet Ticket 84 an Bildern.
- **Eingabezeile statt Tippen ins Terminal:** Bildschirmtastaturen mit Autokorrektur und Diktat schicken keine einzelnen Tasten, und xterm.js kommt damit schlecht zurecht. Die Zeile ist ein gewöhnliches Textfeld. „Senden“ fügt den Text ein und schickt Enter, ein zweiter Knopf fügt nur ein.
- **Tastenreihe:** Esc, Tab, Shift+Tab, Pfeile, Enter, Ctrl+C und „Ctrl“ für die nächste Taste.

## Was der Gast-Kern und das Protokoll neu brauchen

- **Art des Geräts** in der Kopplung (`phone` neben Rechnern), samt öffentlichem Freischalt-Schlüssel. Eine Kopplung ohne Angabe ist ein Rechner; bestehende bleiben gültig.
- **Fähigkeit** für Freischalten und sparsames Übertragen. Kennt der Gastgeber sie nicht, sagt die App „THub auf Zuhause braucht ein Update“. Die Protokollversion bleibt 1.
- **Vermittler Version 2** mit Gerätezugang, Sperrliste, eigener Frist und Anmeldung ohne eigene Kopfzeilen (ein WebView kann bei `WebSocket` keine setzen). Rechner untereinander kommen weiter mit Version 1 aus; nur ein Handy braucht die 2. Koppelt man eines, solange Version 1 läuft, führt THub zu „Vermittler aktualisieren“. Dafür gibt der Nutzer noch einmal einen Schlüssel von Cloudflare ein, wie beim Einrichten.

## Testen

- **Teststelle 1:** Der Gast-Kern mit der Kryptografie der App gegen den echten Gastgeber im bestehenden Gerüst; Regeln für Freischalten, Filter und Sparsamkeit; Oberfläche ohne DOM bzw. als Markup.
- **Teststelle 3:** Gerätezugang, Sperrliste, Frist und Anmeldung in `miniflare`.
- **Teststelle 4 (neu):** die App im Android-Emulator ohne Fenster, gegen eine Test-App von THub und `relay:dev`. Ein eigener Testlauf, der nicht zu `npm test` gehört, weil er das Android SDK braucht.
- **Von Hand:** alles, was ein echtes Handy braucht: Fingerabdruck, Akku, Mobilfunk, Ruhezustand des Herstellers, das Installieren.

## Ausserhalb des Umfangs

- iPhone und Tablet-Ansicht.
- Google Play Store, andere Stores, Verteilen an andere Personen, automatische Updates der App.
- Koppeln über einen QR-Code: Es geschieht einmal, und die App bräuchte dafür die Kamera oder die Play-Dienste.
- Direktes Tippen ins Terminal mit der Bildschirmtastatur; Tasten einer angeschlossenen Tastatur.
- Aufgaben, Erinnerungen und Einstellungen des Rechners auf dem Handy, Konten verwalten.
- Tabs umsortieren, gruppieren und einfärben vom Handy aus.
- Bilder und Dateien übertragen.
- Den Rechner aufwecken.
- Das Handy als Gastgeber.
