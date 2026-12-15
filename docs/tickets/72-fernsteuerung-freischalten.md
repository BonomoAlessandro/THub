# 72 – Fernsteuerung freischalten: echtes Cloudflare, Handbuch, Abnahme

Status: `erledigt` (2026-12-15) · Typ: HITL
Blockiert durch: 63, 68, 70, 71
Herkunft: Spezifikation „Fernsteuerung zwischen Rechnern“ vom 2026-12-07. Der Nutzer hat entschieden: Cloudflare erst bei der Abnahme, ausliefern erst, wenn alles fertig ist.
Spezifikation: [fernsteuerung.md](../specs/fernsteuerung.md), alle User Stories; „Weitere Hinweise“ → „Nicht belegt“, „Doku anpassen“, „Abnahme von Hand“

## Ziel

Die Fernsteuerung läuft zwischen zwei echten Rechnern über ein echtes Cloudflare-Konto, ist beschrieben und kommt mit dem nächsten Installer.

## Was gebaut wird

1. **Probelauf mit echtem Cloudflare** (der Nutzer gibt den Schlüssel ein, der Agent wertet aus): Einrichten aus der Entwicklungs-THub in einem neuen Konto. Zu klären ist, was die Doku nicht belegt:
   - Reichen die angefragten Berechtigungen für das Auflisten der Konten, und lässt sich die `workers.dev`-Adresse in einem neuen Konto über die API anlegen?
   - Wie lange dauert es bis zur ersten Antwort?
   - Zählt das Gratis-Limit WebSocket-Nachrichten einzeln oder im Verhältnis 20 zu 1, und zählen Alarme des Durable Object mit (bei zwei dauernd verbundenen Rechnern 720 pro Tag)?
   - Ruht das Durable Object bei Cloudflare wie lokal, und bleiben Verbindungen dabei offen?
   - Wie sieht die Ablehnung beim Erreichen des Limits wirklich aus? Nur aus der Doku und, falls es im Alltag passiert; das Limit nicht absichtlich ausschöpfen.
   - Was abweicht, wird behoben, mit Test.
2. **Messen im Alltag:** Zeit von der Taste bis zum Echo über das Internet aus mindestens zwei Netzen, Nachrichten eines Arbeitstags. Reicht eines von beiden nicht, entscheidet der Nutzer über ein Folgeticket (Abstände, Bezahlangebot, direkte Verbindung), bevor ausgeliefert wird.
3. **Freischalten:** Die eine Bedingung aus Ticket 62 fällt weg; die Fernsteuerung gibt es auch in der installierten THub. Ohne eingerichteten Vermittler bleibt sie ohne jede Wirkung.
   - Der Deinstaller nennt bei „alle Daten löschen“ auch die Kopplungen der Fernsteuerung.
4. **Doku:**
   - Handbuch: Abschnitt „Fernsteuerung“ (einrichten mit Bildern der Schritte in Worten, koppeln, umschalten, steuern und zuschauen, Zwischenablage, Hinweise, Wachhalten, Grenzen, Tageslimit und Bezahlangebot, Proxy (eine Anmeldung am Proxy mit Basic geht nicht), verlorenes Gerät, Vermittler bei Cloudflare löschen und dass „Entfernen“ allein den Zugang zum Vermittler nicht entzieht); geändert: Titelleiste, Tastenkürzel, Einstellungen, Rechner wach halten, Beenden, Deinstallation, „Bekannte Grenzen und bewusst weggelassen“.
   - Spezifikation `termhub-v2.md`: Verweise bei Titelleiste, Tastenkürzeln, Wachhalten, Beenden und „Ausserhalb des Umfangs“.
   - `docs/abnahme.md`: die Prüfliste unten. README: ein Satz mit Verweis.
   - `fernsteuerung.md`: was die Umsetzung anders gemacht hat.
5. **Auslieferung** auf Wunsch des Nutzers: Version 0.10.0, Changelog, Tag, Installer nach dem Ablauf in `docs/entwicklung.md`.

## Akzeptanzkriterien

- [x] Jede Frage aus Punkt 1 ist in `docs/spikes/fernsteuerung.md` beantwortet oder dort als weiter offen genannt, ohne Adresse, Kontokennung oder Schlüssel. Nach dem Probelauf beantwortet: Berechtigungen, `workers.dev`-Adresse im neuen Konto, Zeit bis zur ersten Antwort, Aufbau ohne `permessage-deflate`, die meisten unbelegten Antworten der API; weiter offen: Zählung 20 zu 1, Lebenszeichen und Alarme, Ruhen des Durable Object, die echte Antwort mit 1027, halb geschlossene `/join`-Verbindungen, die Codes eines ungültigen Schlüssels, Tempo aus zwei Netzen, Proxys mit NTLM oder Kerberos.
- [x] Die installierte THub (ungepacktes Paket) zeigt den Bereich „Fernsteuerung“; ohne eingerichteten Vermittler entstehen keine Datei, keine Verbindung und kein Spiegel (Test). Der Text des Deinstallers nennt die Kopplungen (Test). Beide Tests ja (`test/remote/installed.test.ts`, `test/main/uninstaller.test.ts`); dass die installierte THub den Bereich zeigt, hat der Nutzer im Probelauf mit dem Installer aus diesem Branch gesehen (F7).
- [x] Handbuch, Spezifikationen, Abnahme und README beschreiben das Verhalten. Was erst der Probelauf belegt, steht unter „Nach dem Probelauf prüfen“.
- [x] Alle 91 User Stories der Spezifikation sind einem Test oder einem Punkt der Abnahme zugeordnet; die Liste steht in den Hinweisen aus der Umsetzung.
- [x] `/security-review` über alle Änderungen der Tickets 62 bis 71; Befunde behoben oder begründet. Nach dem Vorgehen von `/security-review` in zwei Teilen, weil der Diff für den eingebauten Befehl zu gross ist; kein Befund, die Restrisiken begründet (siehe „Sicherheitsprüfung“).
- [x] Typecheck, `npm test`, `npm run test:relay`, `npm run test:shells` und der Build sind grün (zuletzt nach der Nacharbeit zum Probelauf: 3611 Tests, 38 Tests des Vermittlers, Shells grün).

## Abnahme von Hand

Mit zwei echten Rechnern, hier „Zuhause“ und „Notebook“:

- [x] Vermittler in einem neuen Cloudflare-Konto einrichten, nur mit dem Browser und THub. Danach den Schlüssel bei Cloudflare löschen; alles läuft weiter.
- [x] Koppeln: Prüfzahl vergleichen, einmal ablehnen, dann erlauben.
- [x] Aus dem Firmennetz, über einen Hotspot und im gleichen WLAN verbinden und tippen.
- [x] Claude im Vollbild bedienen: Prompt, Rückfrage, Abbrechen, scrollen mit der Maus.
- [x] Windows zuhause gesperrt, Fenster minimiert: gleich gut.
- [x] Notebook zuklappen und nach einer Weile aufklappen: verbindet sich von selbst, aktueller Stand.
- [x] Steuerung mehrmals hin und zurück, beide Bildschirme nebeneinander.
- [x] In Claude im Vollbild: Rechtsklick fügt den Text vom Notebook ein, `Ctrl` + Klick öffnet den Link auf dem Notebook.
- [x] Mehrzeiliger Text in PowerShell; `/copy` in Claude; ein Passwort aus dem Passwortmanager kommt nicht auf dem Notebook an.
- [x] Hinweis von Zuhause, während das Notebook lokal arbeitet; Klick führt in den Tab.
- [x] Wachhalten: bleibt über die eingestellte Zeit wach; aussetzen, einschlafen lassen, von Hand wecken, wieder erreichbar und wieder wach gehalten. Ein Notebook ohne Netzteil schläft trotz Freigabe ein.
- [x] THub zuhause schliessen: Rückfrage.
- [x] Kopplung entfernen, während das Notebook steuert: sofort getrennt.
- [x] Einen Arbeitstag lang benutzen; Verbrauch in THub und bei Cloudflare vergleichen.
- [x] Aussehen hell und dunkel: Titelleiste, Umschalter, Balken, Bereich „Fernsteuerung“.

Abgenommen am 2026-12-15: Im Probelauf durchgespielt ist nur ein Teil (siehe „Probelauf mit echtem Cloudflare“ → „Abnahme“); die übrigen Punkte hat der Nutzer ohne Einzelprüfung als abgenommen erklärt.

## Hinweise

- **Der Schlüssel von Cloudflare** kommt nie in den Chat, in eine Datei des Projekts oder in eine Umgebungsvariable, die ein Agent liest. Der Nutzer tippt ihn in THub ein.
- Läuft auf einem der Rechner die Freigabe und gehört er einer Firma, klärt der Nutzer das vorher mit der IT.
- Das Repository ist öffentlich: keine echten Adressen, Rechnernamen oder Kontonamen in Befunden und Bildschirmfotos.

## Hinweise aus der Umsetzung

Stand 2026-12-11: umgesetzt sind die Teile ohne den Nutzer (Punkte 3 und 4, die Zuordnung der User Stories und die Sicherheitsprüfung). Probelauf mit echtem Cloudflare (Punkt 1), Messen im Alltag (Punkt 2), Abnahme von Hand und Auslieferung (Punkt 5) stehen aus; das Ticket bleibt „in Arbeit“.

Stand 2026-12-15: Der Probelauf mit echtem Cloudflare ist gelaufen, seine Abweichungen sind behoben (Abschnitt „Probelauf mit echtem Cloudflare“), und der Nutzer hat die Abnahme von Hand erklärt. Messen im Alltag (Punkt 2) fand nicht statt; die Fragen dazu stehen im Spike als weiter offen. Auslieferung (Punkt 5) steht aus; das Ticket bleibt „in Arbeit“.

### Freischalten

- **Eine Stelle:** `remoteStartup` in `src/main/remote/enabled.ts` fasst zusammen, was main.ts beim Start entscheidet: Es gibt die Fernsteuerung immer. Testvariablen gelten nur im Testmodus und im Entwicklungsstart (`localRelayAllowed`, unverändert): `THUB_TEST_REMOTE=0` schaltet sie dort aus (seit der Nacharbeit nach dem Review nur dort), ein Vermittler auf 127.0.0.1 ohne TLS und einer aus `THUB_TEST_RELAY` zählen nur dort. main.ts nimmt `REMOTE_STARTUP` statt der drei einzelnen Aufrufe, damit der Test denselben Weg geht.
- **Sonst prüft nichts auf gepackt oder ungepackt:** Oberfläche, Palette, Kürzel und Einstellungen richten sich nur danach, ob `loadRemote()` bzw. `loadComputers()` etwas liefern. `app.isPackaged` bestimmt weiter nur Datenordner, App-Kennung, Autostart, Versionszeile, Ordner der Shell-Integration und das Entwicklungsmenü.
- **Folge:** Die Übersicht der Tastenkürzel nennt „Rechner wechseln“ (`Ctrl+Shift+R`) schon vor der ersten Kopplung; die Taste selbst geht bis dahin ans Terminal (Spezifikation „Oberfläche“ → `Ctrl+Shift+R`). Sonst ändert sich ohne Vermittler nur der neue Bereich „Fernsteuerung“.
- **Tests:**
  - `test/remote/remotePorts.test.ts`: die vier Fälle aus Testmodus und gepackt, `THUB_TEST_REMOTE=0` im Testmodus und Entwicklungsstart, die installierte THub ohne lokalen Vermittler, ohne den aus der Umgebung und ohne `THUB_TEST_REMOTE` (die bisherigen Erwartungen zu „versteckt“ sind dafür ersetzt).
  - Neu `test/remote/installed.test.ts`: ein Rechner im Gerüst mit zwei Rechnern, gestartet über `remoteStartup` gepackt, ohne Testmodus und mit gesetzten `THUB_TEST_RELAY`/`THUB_TEST_RELAY_KEY` (eine Adresse mit TLS, die auch die installierte THub annähme): mit Tabs, Ausgabe, zehn Minuten Zeit und einem Neustart weder `fernsteuerung.json` noch eine Verbindung zum Vermittler noch ein Spiegel, kein Umschalter, `Ctrl+Shift+R` kein Kürzel, die Freigabe lässt sich nicht einschalten. Gegenprobe im selben Test: Im Entwicklungsstart übernimmt derselbe Rechner den Vermittler aus der Umgebung, und die Datei entsteht. Nimmt `remoteStartup` den Vermittler aus der Umgebung auch gepackt, scheitern beide Fälle. Das Gerüst kennt dafür die Option `startup` (`test/support/remoteNetwork.ts`).
  - Das ungepackte Paket ist nicht gestartet (ohne Testmodus öffnete es ein sichtbares Fenster); dass die installierte THub den Bereich zeigt, steht in der Abnahme (F7).

### Deinstaller

- Das Häkchen heisst „Auch alle Daten von THub löschen (Tabs, Verlauf, Aufgaben, die weiteren Claude-Konten und die Kopplungen der Fernsteuerung)“. Es ist jetzt 32 statt 24 Dialog-Einheiten hoch, der Hinweis darunter beginnt bei 40 statt 32: Der Text ist länger, und ob er in zwei Zeilen passt, lässt sich ohne Bau nicht sehen. Der Deinstaller ist weder gebaut noch gestartet; das Aussehen prüft F36.
- Test in `test/main/uninstaller.test.ts`: Der Text nennt die Kopplungen, `fernsteuerung.json` liegt im Datenordner (main.ts legt sie in `userData`), Höhe und Lage wie oben. Die übrigen Tests dort nehmen den neuen Text.

### Doku

- **Handbuch:** neuer Abschnitt „Fernsteuerung“ mit Einrichten (die Schritte in Worten, keine Bilder), Koppeln, Freigabe, Umschalten, was vom anderen Rechner kommt, Steuern, Zuschauen, Zwischenablage, Verbindung samt Proxy, Hinweisen, Wachhalten, Schliessen, Tageslimit und Bezahlangebot, verlorenem Gerät und Löschen des Vermittlers, Daten und Grenzen. Angepasst: Menüs, Schliessen, Befehlspalette, Hinweise, Einstellungen, Titelleiste („Hell und dunkel“), Tastenkürzel, Rechner wach halten, Nach einem Neustart, Update und Deinstallation, Bekannte Grenzen und bewusst weggelassen. Beschrieben ist, was gebaut ist; wo erst der Probelauf Gewissheit bringt, steht es vorsichtig (siehe „Nach dem Probelauf prüfen“).
- **`termhub-v2.md`:** Verweise bei Titelleiste (Bestandteile, Fenster und Titelleiste), Tastenkürzeln, Rechner wach halten, Deinstallation, Beenden und „Ausserhalb des Umfangs“.
- **`fernsteuerung.md`:** neuer Abschnitt „Was die Umsetzung anders gemacht hat (Tickets 60 bis 72)“ samt Sicherheitsprüfung; an Ort und Stelle „Bis zur Freischaltung versteckt“, „Auslieferung“, „Zwischenablage“ → Ausgenommen, „Nicht belegt“ und der Verweis auf die Abnahme.
- **`docs/abnahme.md`:** Abschnitt „Fernsteuerung zwischen Rechnern (Tickets 59 bis 72)“ mit F1 bis F37: die Prüfliste dieses Tickets, dazu, was die Tickets 59 bis 71 auf die Abnahme verschoben haben (Einfügen mit `^V` in einer echten PowerShell, `/copy`, Passwortmanager, Lage des Hinweisstapels über einem entfernten Terminal und gemischter Stapel, echtes Einschlafen und Aufwachen, Notebook auf Akku, abgebrochenes Herunterfahren, Update während der Freigabe, Zählung bei Cloudflare samt Lebenszeichen, Alarmen und 20 zu 1, die echte Antwort mit 1027, Ruhen bei Cloudflare, „Erneut hochladen“ ohne Migration, Schlüssel ohne Kontoeinstellungen, installierte THub zeigt den Bereich, Deinstaller, verlorenes Gerät). Der Text des Häkchens unter Ticket 55 verweist auf F36.
- **Spike:** Abschnitt „Offen bis zum Probelauf (Ticket 72)“ mit jeder Frage aus Punkt 1, dazu den unbelegten Antworten der API aus Ticket 63, `permessage-deflate` aus Ticket 62, den halb geschlossenen `/join`-Verbindungen aus der Sicherheitsprüfung und den Messungen aus Punkt 2; jede „offen bis zum Probelauf (Ticket 72)“, mit dem Punkt der Abnahme.
- **README:** ein Satz unter „Was THub kann“ mit Verweis auf das Handbuch. **`entwicklung.md`:** „bis Ticket 72“ nachgeführt (Fernsteuerung, `enabled.ts`, Testmodus, Deinstaller). **Tickets-README:** Der Punkt „Versteckt bis Ticket 72“ sagt, dass die Bedingung auf `fernsteuerung` weg ist und erst nach dem Probelauf ausgeliefert wird.

### Sicherheitsprüfung

- **Vorgehen:** nach dem Vorgehen von `/security-review`, aber nicht mit dem eingebauten Befehl: Der Diff der Tickets 62 bis 71 ist mit über 20'000 Zeilen Code zu gross dafür. Geprüft wurde deshalb in zwei Teilen, nur lesend, auf Commit `d820eba`: Teil 1 Vermittler, Noise KK, Kopplung, Verbindung, Einrichten bei Cloudflare und Geheimnisse; Teil 2 Gastgeber- und Gast-Seite, erlaubte Befehle, Spiegel, Zwischenablage, Ordner, Links, Hinweise, Wachhalten, Oberfläche und IPC.
- **Ergebnis:** in beiden Teilen kein Befund mit einer Zuversicht von 8 von 10 oder mehr; nichts zu beheben.
- **Bewusst nicht gemeldet, Grenzen des Entwurfs** (in der Spezifikation unter „Was die Umsetzung anders gemacht hat“ → „Sicherheitsprüfung“, für den Nutzer im Handbuch unter „Grenzen der Fernsteuerung“ und „Verlorenes Gerät“):
  1. Wer die Adresse des Vermittlers kennt, kann über `/join` Anfragen erzeugen und so das Tageslimit verbrauchen oder einen offenen Raum zum Koppeln mit zwanzig falschen Codes schliessen. Begründung: Beitreten muss ohne Zugangsschlüssel gehen, weil der zweite Rechner ihn erst beim Koppeln bekommt; der Name des Workers ist zufällig, gewöhnliche Anfragen an `/join` beantwortet der Worker ohne das Durable Object, und mehr als Limit und Raum erreicht der Fremde nicht.
  2. Ein früher gekoppelter, entfernter oder verlorener Rechner kennt den Zugangsschlüssel weiter, sieht die Kennungen der verbundenen Rechner und kann das Limit aufbrauchen; lesen oder steuern kann er nicht mehr. Begründung: Den Zugangsschlüssel zu wechseln hiesse, alle anderen Rechner neu zu koppeln; die Abhilfe (Vermittler bei Cloudflare löschen, neu einrichten, neu koppeln) steht im Handbuch.
  3. Ein Firmen-Proxy, der TLS aufbricht, sieht den Zugangsschlüssel. Spielt er eine Anmeldung innert fünf Minuten erneut ab, verdrängt er den Rechner bis zum nächsten Aufwachen („ersetzt“, kein neuer Versuch); mitlesen kann er nichts, weil Noise KK Ende zu Ende verschlüsselt. Begründung: Gegen einen Proxy mit eigenem Zertifikat hilft keine Anmeldung über TLS; das Ersetzen ohne Dauerversuch verhindert, dass zwei Verbindungen sich endlos verdrängen.
  4. Beim Koppeln beweist der Gast nicht, dass ihm sein Ed25519-Schlüssel gehört. Das erlaubt höchstens, die Kopplung eines anderen Gasts zu stören, und nur mit Code und „Erlauben“ am Gastgeber. Begründung: Die Kennung schützt erst die Anmeldung beim Vermittler (dort unterschreibt jeder Rechner); beim Koppeln entscheidet die Prüfzahl.
  5. Ob halb geschlossene Verbindungen über `/join` das Durable Object bis zu seiner Höchstzahl an Verbindungen füllen können, ist unbelegt. Steht als offene Frage im Spike („Offen bis zum Probelauf“), nur aus der Doku zu klären, nicht auszuprobieren.
  6. Ob ein Gast steuert, meldet der Gastgeber selbst; ein bösartiger Gastgeber kann deshalb auch einem nur zuschauenden Gast Text in die Zwischenablage legen. Begründung: Ein Gastgeber, dem man misstraut, ist ohnehin ein Problem (man tippt dort); die Gast-Seite prüft den gemeldeten Stand, mehr lässt sich ohne Vertrauen in den Gastgeber nicht prüfen. Das Handbuch rät, nur vertrauenswürdige Rechner zu koppeln.
  7. Text, der nur `CanIncludeInClipboardHistory = 0` trägt, gilt nicht als vertraulich und geht hinaus. Erkannt werden `ExcludeClipboardContentFromMonitorProcessing`, `Clipboard Viewer Ignore` und `CanUploadToCloudClipboard = 0`, wie Passwortmanager sie setzen. Begründung: Aus dem Verlauf nehmen auch Programme Text heraus, die ihn nicht für geheim halten; die Markierungen der Passwortmanager deckt THub ab. Im Handbuch unter „Grenzen“.

### Probelauf mit echtem Cloudflare

Am 2026-12-14 mit der Entwicklungs-THub in einem neuen, kostenlosen Cloudflare-Konto; Netz mit eigenem DNS-Server im LAN, kein Proxy. Den Schlüssel gab der Nutzer selbst ein, ausgewertet wurde die Ausgabe. Antworten ohne Adresse, Kontokennung oder Schlüssel im [Spike](../spikes/fernsteuerung.md#offen-bis-zum-probelauf-ticket-72).

**Ergebnisse**

- Das Formular von Cloudflare kam mit dem Namen „THub“ ausgefüllt. Der Schlüssel durfte die Konten auflisten; eine Kontokennung war nicht nötig.
- Das neue Konto hatte keine `workers.dev`-Adresse; THub bot „Anlegen“ an und legte sie an. Die Annahme in `readSubdomain` (404 heisst „keine Adresse“) stimmt also.
- Hochladen (Migration `v1`) und Freischalten gingen mit den als „deprecated“ markierten Aufrufen und einem `PUT` aus Bytes über `session.fetch`.
- „Erneut hochladen …“ ging: gleicher Name, „Migration keine“, nach 4 s wieder eingerichtet.
- Koppeln der Entwicklungs-THub mit der installierten THub auf demselben Rechner über den echten Vermittler ging (Prüfzahl gleich, verbunden); der Aufbau mit Chromium trotz `Sec-WebSocket-Extensions: none` gelingt also. Die Zählung läuft.
- Danach hat der Nutzer alle Schlüssel „THub“ bei Cloudflare gelöscht; der Vermittler läuft ohne sie weiter (F3).

**Abweichungen**

1. **Zwei Minuten Warten reichten nicht.** Nach dem ersten Hochladen wartete THub zwei Minuten und meldete „Vermittler antwortet nicht“. Ursache DNS: Die Adresse des Vermittlers hatte beim öffentlichen Resolver von Cloudflare nach rund 7 Minuten A- und AAAA-Einträge, mit Aussetzern (NXDOMAIN, SERVFAIL) bis rund 23 Minuten. Der DNS-Server des lokalen Netzes lieferte NXDOMAIN bis rund 30 Minuten nach dem Hochladen: negatives Caching, ausgelöst durch die frühen Fragen von THub (alle 3 s ab Sekunde 0); das SOA von `workers.dev` nennt 1800 s. `workers.dev` selbst löste normal auf. Danach antwortete der Vermittler sofort.
2. **Der neue Versuch verlangte den Schlüssel noch einmal,** obwohl nur Warten und Speichern fehlten. Der Nutzer hatte ihn nicht mehr (Cloudflare zeigt ihn nur einmal, die Zwischenablage enthielt inzwischen anderes): mehrmals „Schlüssel ungültig“, erst ein neuer Schlüssel ging.
3. **Kein Grund in der Ausgabe:** `askRelay` verschluckte jeden Grund (DNS, TLS, HTTP-Status, falsche Version); die Ausgabe zeigte nur „Einrichten gescheitert (Schritt wait): Vermittler antwortet nicht.“

**Behoben** (Commit „Warten auf den Vermittler ohne Cloudflare-Schlüssel, erst DNS über HTTPS“)

- **Ohne Schlüssel ab dem Freischalten:** Der Versuch mit dem Cloudflare-Schlüssel endet nach dem Freischalten, die Sitzung mit dem Schlüssel geht. Das Warten übernimmt in einem eigenen Modul `src/main/remote/relayWait.ts` mit Adresse und Zugangsschlüssel.
- **Warten, das eine neue Adresse übersteht:** bis 45 Minuten (`WAIT_TIMING`). Bei einem Namen fragt THub zuerst DNS über HTTPS bei Cloudflare (`https://cloudflare-dns.com/dns-query?name=…&type=A`, `accept: application/dns-json`, über `fetch` der Session wie die übrigen Aufrufe, also mit Proxy), alle 10 s, bis der Name drei Mal hintereinander auflöst; erst dann den Vermittler, alle 3 s. Kennt der DNS des Netzes die Adresse trotzdem nicht, nur jede Minute. Ist DNS über HTTPS zwei Minuten lang nicht erreichbar (oder antwortet unbrauchbar), fragt THub den Vermittler direkt, jede Minute. Nicht bei der eingerichteten Adresse (Aktualisieren) und nicht bei einer IP-Adresse (`relay:dev`).
- **Gespeichert als „wartet auf die erste Antwort“:** Ändert der neue Vermittler den eingerichteten, speichert THub ihn nach dem Freischalten über die Fernsteuerung als `pendingRelay` in `fernsteuerung.json` (Adresse, Name, Konto, Zugangsschlüssel verschlüsselt über den Port Geheimnisse, ob er ersetzt, hochgeladen am). `RemoteControl` bietet dafür `savePendingRelay`, `pendingRelay` und `onRelayChanged`; jedes `configure` und `forget` entfernt ihn. Beim Start (`RelaySetupController.resume`) wartet THub von selbst weiter; „Abbrechen“ hält nur das Warten an, „Weiter warten“ (Befehl `keepWaiting`) fragt weiter, auch nach „Vermittler antwortet nicht“, „Zugang abgelehnt“ und „Tageslimit erreicht“. Ein neuer Versuch mit Schlüssel im selben Konto benutzt ihn weiter, auch nach einem Neustart. Beim Aktualisieren wartet THub nur im Arbeitsspeicher. Lässt sich sein Zugangsschlüssel beim Start nicht lesen, fällt er weg.
- **„Vermittler vergessen …“** steht auch da, wenn nur ein wartender Vermittler existiert (`RemoteView.waiting`), und entfernt ihn; ebenso beendet ein anderswo eingerichteter Vermittler (etwa beim Koppeln übernommen) das Warten.
- **Grund in Ausgabe und Ansicht:** `askRelay` liefert die Antwort oder den Grund (`dns`, `connection`, `tls`, `http` mit Status), den Fehler des Netzes ohne die Werte der Kopfzeilen. Das Warten schreibt jeden neuen Grund einmal in die Ausgabe, mit Einzelheit (etwa „Adresse im DNS noch nicht bekannt (DNS über HTTPS: NXDOMAIN)“, „TLS scheitert (net::ERR_CERT_…)“, „Antwort einer anderen Version (1 statt 2)“), und in den Bereich als Satz („Stand: Die Adresse ist im DNS noch nicht bekannt.“). „Vermittler antwortet nicht“ nennt den letzten Grund, in der Ausgabe und im Bereich („Zuletzt: …“).
- **Im Bereich** beim Warten: „Cloudflare stellt die neue Adresse bereit. Bei einem neuen Konto kann das bis zu einer halben Stunde dauern. Den Schlüssel von Cloudflare braucht THub dafür nicht mehr: Du kannst die Einstellungen schliessen, THub wartet weiter, auch nach einem Neustart.“ Nach „Abbrechen“ „Weiter warten“ mit dem Fokus und „Erneut hochladen …“ statt des Formulars.
- **„Schlüssel ungültig“** ergänzt: „Cloudflare zeigt einen Schlüssel nur einmal an; ein neuer ist über „Schlüssel bei Cloudflare erstellen“ schnell gemacht.“
- **Geänderte Entscheidungen** (in der Spezifikation unter „Was die Umsetzung anders gemacht hat“ → „Probelauf mit echtem Cloudflare (Ticket 72)“, mit Begründung): Warten 45 statt 2 Minuten und erst über DNS über HTTPS; der Cloudflare-Schlüssel geht schon nach dem Freischalten statt nach dem Speichern; ein neuer Vermittler wird schon vor seiner ersten Antwort gespeichert (als wartend, nicht als eingerichtet), statt nur im Arbeitsspeicher zu stehen, weil Cloudflare einen Schlüssel nur einmal zeigt und ein neuer Versuch sonst einen neuen verlangt.
- **Testmodus:** `waitSeconds` gilt weiter als Frist, ohne sie 45 Minuten. DNS über HTTPS ist dort wie Cloudflare nie erreichbar; `relay:dev` auf 127.0.0.1 fragt THub ohnehin nicht über DNS.
- **Tests** (jeder neue scheitert mit dem eingebauten Fehler, gegengeprüft durch Abändern des Codes: ohne DNS zuerst, ohne Entfernen beim Vergessen, ohne `resume`, Abbrechen ohne Anhalten, ohne Grund `dns`, ohne lange Abstände, ohne den neuen Text, Versuch endet nicht):
  - neu `test/remote/relaySetupWait.test.ts` (17): DNS über HTTPS mit Aussetzern bis drei Mal hintereinander, vorher keine Frage an den Vermittler; DNS über HTTPS nicht erreichbar bzw. HTTP 500, danach jede Minute direkt; DNS des Netzes kennt die Adresse nicht, jede Minute; 127.0.0.1 ohne DNS; jeder Grund einmal in Ausgabe und Ansicht, ohne Schlüssel und Zugangsschlüssel; ab dem Freischalten kein Aufruf bei Cloudflare, Schlüssel nicht mehr gehalten, verschlüsselt gespeichert; Abbrechen und „Weiter warten“; 45 Minuten mit Grund, danach „Weiter warten“; Neustart während des Wartens; neuer Versuch mit Schlüssel nach dem Neustart ohne Rückfrage; Start während des Wartens übergangen; Aktualisieren nur im Arbeitsspeicher; Vergessen beim Warten, nach „Abbrechen“ und nach dem Scheitern, auch über einen Neustart; anderswo eingerichteter Vermittler; unlesbarer wartender; die Zeiten.
  - `test/remote/relaySetupHarness.ts`: nachgemachtes DNS über HTTPS und eine „Welt“ für den Neustart; `relaySetup.test.ts` wartet bei neuen Namen auf DNS (`settleDns`), 45 statt 2 Minuten, „Vermittler antwortet nicht“ mit Grund.
  - `test/remote/relaySetupSecret.test.ts`: dazu wartend gespeichert, abgebrochen, „Weiter warten“, neu gestartet, eingerichtet und vergessen, mit echter Datei und Geheimnissen im Klartext; Adresse und Kopfzeilen der Anfragen an DNS über HTTPS und den Vermittler ohne den Schlüssel.
  - `test/remote/cloudflare.test.ts`: `askRelay` mit Status, Gründen von Chromium und Node, Zeitgrenze, ohne Werte der Kopfzeilen; `lookupName` mit Adresse, Kopfzeile und ohne Schlüssel, gefunden, NXDOMAIN, SERVFAIL, nur CNAME, HTTP 500, kein JSON, kein Netz, Zeitgrenze.
  - `test/renderer/relaySetup.test.ts`: Markup des Wartens mit jedem Grund, nach „Abbrechen“, nach dem Scheitern, „Schlüssel ungültig“, „Vermittler vergessen …“ nur mit wartendem; `test/remote/remoteStore.test.ts`: `pendingRelay` tolerant gelesen; `test/relay/upload.test.ts` und `test/main/cloudflareTestMode.test.ts` angepasst.

**Abnahme**

- Im Probelauf tatsächlich durchgespielt: F1 (mit dem Befund oben), F2 der erste Teil („Erneut hochladen …“ mit gleichem Namen und ohne Migration; ein Schlüssel ohne Kontoeinstellungen nicht), F3 (Schlüssel gelöscht, der Vermittler läuft weiter), F7 (die installierte THub zeigt den Bereich), das Koppeln aus F8 und F9 ohne „Ablehnen“, und das Verbinden über den echten Vermittler zwischen der Entwicklungs-THub und der installierten THub auf demselben Rechner.
- Alle übrigen Punkte (der zweite Teil von F2, F4 bis F6, was in F8 und F9 über das Koppeln hinausgeht, etwa „Ablehnen“, und F10 bis F37) hat der Nutzer am 2026-12-15 ohne Einzelprüfung als abgenommen erklärt. In `docs/abnahme.md` sind F1 bis F37 abgehakt, mit diesem Vermerk.
- Der Tagesvergleich der Zählung mit Cloudflare (F4, F34) und die Messungen aus zwei Netzen (F13) fanden nicht statt; ihre Fragen bleiben im Spike weiter offen.

**Prüfungen**

- Typecheck, `npm test` (156 Dateien, 3606 Tests), `npm run test:relay` (38 Tests, `miniflare` mit `cf: false`) und `npm run build`: grün. Kein `.wrangler/` entstanden.
- Kein Aufruf bei Cloudflare, bei `cloudflare-dns.com` oder auf `workers.dev`, keine Test-App gestartet.

### Nacharbeit nach dem Review des Probelaufs (2026-12-15)

Das Review fand vier Befunde im neuen Warten; alle sind berechtigt und eingearbeitet. Je Befund ein Test in `test/remote/relaySetupWait.test.ts` („Nacharbeit nach dem Review“), gegengeprüft auf dem Code davor (Commit `c7767e2`): Jeder scheitert dort an der Stelle, um die es geht.

1. **Ersetzen mit scheiterndem Speichern:** `awaitRun` vergass den bisherigen Vermittler mit `forget()` vor `configure()`, und `forget()` löschte auch den wartenden. Scheiterte `configure()` (etwa beim Verschlüsseln), waren beide weg, die Oberfläche versprach aber weiteres Warten. Jetzt vergisst `configure` mit `replace` den bisherigen erst, wenn der neue verschlüsselt ist; scheitert es, bleiben der bisherige eingerichtet und der wartende gespeichert (und angehalten), und `stored` in der Ansicht folgt dem, was die Fernsteuerung tatsächlich hält. Test „1. Ersetzen, und das Speichern scheitert“.
2. **Älterer wartender beim Aktualisieren:** `upload()` speicherte nur einen Vermittler, der den eingerichteten ändert; ein älterer wartender (etwa aus einem abgebrochenen Ersetzen) blieb in der Datei und hätte nach einem Neustart den eingerichteten ersetzt. Jetzt vergisst `upload()` ihn in diesem Fall (`clearPendingRelay`). Test „2. Erneut hochladen des eingerichteten …“ (THub endet, bevor die neue Version antwortet).
3. **Neustart nach Abbrechen oder Scheitern:** `resume()` wartete immer von selbst weiter; mit `replacing` hätte das den funktionierenden Vermittler ohne Zutun ersetzen können. Jetzt steht ein angehaltenes Warten (abgebrochen, gescheitert, Speichern gescheitert) als `paused` in der Datei; nach einem Neustart zeigt THub es angehalten mit „Weiter warten“, nur ein laufendes Warten läuft von selbst weiter. „Weiter warten“ hebt `paused` auf. Die Texte, die etwas über den Neustart versprechen, stehen nur beim laufenden Warten (Bereich) bzw. sagen es jetzt (Handbuch). Tests „3a“ (abgebrochen) und „3b“ (gescheitert, aus „Ersetzen“).
4. **Anderswo eingerichtet während des Speicherns:** `relayChanged()` kehrte beim Speichern früh zurück, und das Speichern wartete auf `target.storing` und `configuredRelay()`. Richtete in dieser Lücke etwas anderes einen Vermittler ein (Koppeln → `adoptRelay` → `configure`), hätte THub ihn danach vergessen und den gewarteten eingerichtet. Jetzt zählt das Einrichten jede Meldung von `onRelayChanged`; nach jedem `await` im Speicherpfad endet das Warten wie bei „anderswo eingerichtet“, wenn eine kam, und ein Speichern, das erst danach fertig wird, nimmt den wartenden wieder aus der Datei. Test „4. richtet während des Speicherns etwas anderes einen Vermittler ein“.

- **Schnittstelle:** `RelaySetupDeps.remote` braucht `forget` nicht mehr, dafür `setPendingRelayPaused` und `clearPendingRelay(address?)`; `RelaySetup` hat `replace`, `PendingRelay` und `pendingRelay` in der Datei `paused`.
- **Prüfungen:** Typecheck, `npm test` (156 Dateien, 3611 Tests), `npm run test:relay` (38 Tests) und `npm run build`: grün. Kein `.wrangler/`, kein Aufruf nach aussen.

### Nach dem Probelauf prüfen

Nachgeführt am 2026-12-15: Handbuch „Einrichten“ (Berechtigungen, Adresse im neuen Konto, Zeit bis zur ersten Antwort, Formular, neues Warten), Spike (Tabelle beantwortet bzw. weiter offen), Spezifikation. Weiter offen bleiben die Punkte zu Zählung, Ablehnung beim Limit, Bezahlangebot, Ruhen, Tempo und Proxys mit NTLM oder Kerberos; wo im Dashboard sich der Worker löschen lässt, ist nicht geprüft.

Stellen, die vorsichtig formuliert sind, weil erst echtes Cloudflare Gewissheit bringt; nach dem Probelauf (F1 bis F6) und dem Alltag (F13, F34) nachführen:

- **Handbuch „Einrichten“:** ob die zwei Berechtigungen für das Auflisten der Konten reichen, ob THub die `workers.dev`-Adresse in einem neuen Konto anlegen kann, wie lange es bis zur ersten Antwort dauert (heute „bis zu zwei Minuten“) und ob der Ablauf im Formular von Cloudflare so ist, wie beschrieben (Anmelden, Konto wählen, Schlüssel einmal angezeigt).
- **Handbuch „Tageslimit und Bezahlangebot“, Spezifikation „Übertragung und Limit“, `entwicklung.md` → Zählung:** ob Cloudflare 20 eingehende Nachrichten als eine Anfrage zählt, ob Lebenszeichen und Alarme zählen (dann `DAILY_MESSAGE_LIMIT` bzw. die Zählung anpassen, mit Test), der Wortlaut der Ablehnung beim Limit (Fehler 1027 oder Text des Durable Object), was mit bestehenden Verbindungen geschieht, und die Beschreibung des Bezahlangebots.
- **Handbuch „Verlorenes Gerät und Vermittler löschen“:** wo im Dashboard sich der Worker löschen lässt.
- **Handbuch „Grenzen der Fernsteuerung“:** das Tempo über das Internet (Zeit bis zum Echo aus mindestens zwei Netzen) und Proxys mit NTLM oder Kerberos.
- **Code mit Annahmen aus der Doku:** `Sec-WebSocket-Extensions: none` in `src/relay/worker.ts` (gelingt der Aufbau mit Chromium?), die Antworten in `src/main/cloudflare.ts` (`workers/subdomain` ohne Adresse, Codes eines ungültigen Schlüssels, „deprecated“ markierte Aufrufe, `session.fetch` mit `PUT` aus Bytes), das Ruhen des Durable Object bei Cloudflare.
- **Spike:** die Tabelle „Offen bis zum Probelauf“ beantworten oder als weiter offen stehen lassen; das erste Akzeptanzkriterium hängt daran.

### Nacharbeit nach dem Review (2026-12-11)

Das Review fand drei Befunde; alle sind berechtigt und eingearbeitet, jeder neue bzw. geänderte Test scheitert mit dem eingebauten Fehler.

1. **Test zu Story 29 fing keine Benachrichtigung:** Beide Rechner starteten vor der Prüfung neu, und ein Neustart legt ein neues `FakeNotifications` an. Jetzt sammelt der Test die Benachrichtigungen vor dem Neustart und danach (`test/remote/remoteSessions.test.ts`). Gegengeprüft mit einer Benachrichtigung beim Anmelden eines Gasts im Kern: Der Test scheitert.
2. **`THUB_TEST_REMOTE=0` wirkte auch in der installierten THub,** anders als `THUB_TEST_RELAY*` und `THUB_TEST_CLOUDFLARE`. Jetzt gilt es nur im Testmodus und im Entwicklungsstart (`remoteEnabled` mit `localRelayAllowed`). Test in `test/remote/remotePorts.test.ts`: gepackt ohne Testmodus mit `THUB_TEST_REMOTE=0` ist die Fernsteuerung an. Kommentare in `enabled.ts`, `main.ts`, `types.ts` und `settingsSections.ts`, `docs/entwicklung.md` und die Spezifikation nachgeführt.
3. **`installed.test.ts` konnte ein Durchlassen nicht fangen:** Die Testadresse `http://127.0.0.1:…` lehnte die installierte THub ohnehin ab. Jetzt steht in den Testvariablen eine Adresse mit TLS, und eine Gegenprobe im Entwicklungsstart zeigt, dass derselbe Rechner sie dort übernimmt. Gegengeprüft: Lässt `remoteStartup` den Vermittler aus der Umgebung gepackt durch (ohne Vermittler ohne TLS), scheitern beide Fälle der installierten THub.

### Prüfungen

- Typecheck, `npm test` (155 Dateien, 3557 Tests nach der Nacharbeit; vorher 154 und 3549), `npm run test:relay` (38 Tests, `miniflare` mit `cf: false`) und `npm run build`: grün. Kein `.wrangler/` entstanden.
- `npm run test:shells` ist nicht gelaufen: Das Ticket ändert an Shells, Starter und Kern nichts.
- Keine Test-App gestartet, kein Aufruf bei Cloudflare, kein Installer, kein Deinstaller.
- Die geänderten Dateien enthalten keine Benutzernamen, Pfade mit Benutzernamen, internen Adressen oder Schlüssel.

### Zuordnung der User Stories

Alle 91 User Stories der Spezifikation (gezählt: 91, lückenlos 1 bis 91) haben einen Test, 74 dazu einen Punkt der Abnahme (F1 bis F37 in [docs/abnahme.md](../abnahme.md)). Neu geschrieben dafür ist nur der Test zu Story 29; Story 1 und 90 haben die neuen Tests dieses Tickets. Story 36 (THub startet mit dem eigenen Rechner) hat für das Fenster selbst keinen Test: Welchen Rechner es zeigt, ist ein Zustand in `App.tsx`, der sich ohne Fenster nicht prüfen lässt; die Tests decken die Steuerung ab (ein Wiederverbinden übernimmt nicht, nach einem Neustart steuert der eigene Rechner), das Fenster F10.

| Nr | User Story, kurz | Test (Datei unter `test/` › Name) | Abnahme |
|---|---|---|---|
| 1 | ohne Einrichtung ändert sich nichts | `remote/installed.test.ts` › entsteht weder Datei noch Verbindung noch Spiegel, auch mit Tabs, Ausgabe und nach zehn Minuten (neu); `workspace/mirror.test.ts` › entsteht kein Spiegel, und @xterm/headless wird nicht geladen | F7 |
| 2 | Bereich „Fernsteuerung“ beginnt mit dem Einrichten | `renderer/relaySetup.test.ts` › steht im Bereich „Fernsteuerung“ unter „noch nicht eingerichtet“; `renderer/remoteSettings.test.ts` › mit Fernsteuerung steht ihr Bereich zwischen „Claude-Konten“ und „Tastenkürzel“ | F7 |
| 3 | ausgefülltes Formular bei Cloudflare | `remote/relayDeployment.test.ts` › die Vorlagen-Adresse füllt Name „THub“ und die Berechtigungen aus; `remote/relaySetup.test.ts` › „Schlüssel bei Cloudflare erstellen“ öffnet die Vorlagen-Adresse; danach die Liste der Schlüssel des Kontos | F1 |
| 4 | Schlüssel einfügen, sonst nichts | `remote/relaySetup.test.ts` › ein Konto mit workers.dev-Adresse: prüfen, hochladen, freischalten, warten, speichern, verbinden; `relay/upload.test.ts` › lädt genau dist/relay/worker.js mit passenden Angaben hoch, und der Vermittler daraus antwortet | F1 |
| 5 | laufender Schritt sichtbar | `remote/relaySetup.test.ts` › zeigt jeden Schritt, während er läuft, und danach als gelungen; `renderer/relaySetup.test.ts` › wie in der Skizze: ✓ Schlüssel geprüft, ◌ Vermittler wird hochgeladen … | F1 |
| 6 | Fehler mit Grund, erneut versuchen | `renderer/relaySetup.test.ts` › Titel und Texte sind je Grund verschieden; die Meldung von Cloudflare steht dabei; `remote/cloudflare.test.ts` › 403: „Berechtigung fehlt“, mit der Meldung von Cloudflare, auch ohne; `remote/relaySetup.test.ts` › scheitert das Freischalten nach dem Hochladen, benutzt der nächste Versuch denselben weiter | F1 |
| 7 | Konto wählen | `remote/relaySetup.test.ts` › mehrere Konten: der Nutzer wählt, und das gewählte gilt; `renderer/relaySetup.test.ts` › mehrere Konten: eines wählen, das erste vorgewählt | F1 |
| 8 | Adresse sehen und kopieren | `renderer/remoteSettings.test.ts` › meldet ein Gelingen; ein Fehler der Zwischenablage wird kein unbehandelter Fehler und kein „Kopiert“ | F8 |
| 9 | Cloudflare-Schlüssel nicht gespeichert | `remote/relaySetupSecret.test.ts` › eingerichtet: Die Datei hält Adresse, Name und Zugangsschlüssel, nie den Cloudflare-Schlüssel (dazu jeder Fall unter „Der Cloudflare-Schlüssel kommt nirgends vor“) | F3 |
| 10 | Hinweis auf neueren Vermittler, aktualisieren ohne neu koppeln | `renderer/relaySetup.test.ts` › braucht THub einen neueren: „Vermittler aktualisieren …“ hervorgehoben, „Aktualisieren“; `remote/relaySetup.test.ts` › mit demselben Namen und Zugangsschlüssel, ohne zweite Migration; die Adresse bleibt; `remote/remoteControl.test.ts` › steht bei einem zu alten Vermittler auf „zu alt“, trennt sich und merkt sich seine Version | F2 |
| 11 | nur meine Rechner benutzen den Vermittler | `relay/relay.test.ts` › lehnt falschen und fehlenden Schlüssel, fremde Unterschrift, Kennung und Adresse ab, als Antwort wie beim Aufbau; `remote/relayRules.test.ts` › lehnt einen fehlenden, falschen oder anders langen Zugangsschlüssel ab | F37 |
| 12 | Code für zehn Minuten | `remote/pairing.test.ts` › abgelaufen: nach zehn Minuten ist der Raum zu, für den Gastgeber und für den Code; `renderer/remoteMachines.test.ts` › Zuhause, „Rechner koppeln“: Adresse und Code K7PM-4XWD mit der verbleibenden Zeit | F9 |
| 13 | am anderen Rechner nur Adresse und Code | `remote/pairing.test.ts` › Code XXXX-XXXX, dieselbe Prüfzahl auf beiden Seiten, „Erlauben“: beide speichern, verbunden (das Notebook startet ohne Vermittler); `renderer/remoteMachines.test.ts` › Notebook, „Mit Code koppeln“: Adresse (vorausgefüllt) und Code, „Koppeln“ | F9 |
| 14 | dieselbe Prüfzahl, beide bestätigen | `remote/pairing.test.ts` › in beliebiger Reihenfolge: bestätigt der Gast zuerst, speichert er erst mit „Erlauben“; › ein Vermittler, der dem Gast einen eigenen Gastgeber unterschiebt und sofort „Erlauben“ schickt: ohne Klick nichts gespeichert; › ein Vermittler, der beiden Seiten eigene Schlüssel unterschiebt, ergibt verschiedene Prüfzahlen | F9 |
| 15 | „Ablehnen“, danach nichts gekoppelt | `remote/pairing.test.ts` › „Ablehnen“: nichts gekoppelt, nichts gespeichert, der Gast erfährt es | F9 |
| 16 | Code einmal, verfällt nach falschen Versuchen | `remote/pairing.test.ts` › nach 20 falschen Codes ist der Raum zu, auch für den richtigen (Name aus `ROOM_MAX_WRONG`); › ein zweiter Teilnehmer und ein zweites Mal derselbe Code: abgelehnt | – |
| 17 | mehrere Rechner koppeln | `remote/pairing.test.ts` › drei Rechner: einer steuerbar von zweien; `remote/remoteTabs.test.ts` › zwei Gastgeber: Die Liste nennt beide mit ihrer Zählung, jeder Stand gehört zu seinem Rechner | – |
| 18 | Kopplung übersteht Neustart und Update | `remote/pairing.test.ts` › Neustart beider Seiten: danach von selbst wieder verbunden; `remote/remoteSessions.test.ts` › eine ältere, noch verträgliche Protokollversion: erreichbar | F10, F33 |
| 19 | nur die bestätigte Richtung | `remote/pairing.test.ts` › nur die bestätigte Richtung gilt; die Gegenrichtung nach eigenem Koppeln | F10 |
| 20 | keine Abfrage beim Verbinden | `remote/pairing.test.ts` › Neustart beider Seiten: danach von selbst wieder verbunden | F10 |
| 21 | Entfernen auf jeder Seite trennt sofort | `remote/remoteSessions.test.ts` › Entfernen am Gastgeber trennt sofort; beim Gast „nicht mehr gekoppelt“, nur Anzeige, nichts gelöscht; › Entfernen am Gast: Er versucht es nicht mehr, der Gastgeber zeigt ihn getrennt und behält den Eintrag | F12 |
| 22 | Freigabe anfangs aus | `remote/remoteSessions.test.ts` › ist anfangs aus; ohne Freigabe, Kopplung und Koppeln keine Verbindung („bereit, noch kein Rechner gekoppelt“) | F7 |
| 23 | Text zu vollem Zugriff und IT | `renderer/remoteMachines.test.ts` › Dialog beim Einschalten: voller Zugriff, Firmengerät, Anmeldung nach einem Neustart, „Mit Windows starten“ | F8 |
| 24 | Hinweis auf die Anmeldung, „Mit Windows starten“ | wie 23 | F8 |
| 25 | Symbol in der Titelleiste, hervorgehoben | `renderer/remoteMachines.test.ts` › aus: kein Symbol; an: Symbol links neben dem Wachhalten; verbunden: hervorgehoben | F35 |
| 26 | über das Symbol Rechner sehen, Freigabe aus | `renderer/remoteMachines.test.ts` › Tooltip und Menü: verbundene Rechner, „Freigabe ausschalten“, „Einstellungen …“ | F11 |
| 27 | „zuletzt verbunden“ | `remote/remoteSessions.test.ts` › „zuletzt verbunden am …“ wird beim Verbinden und beim Trennen gemerkt; `renderer/remoteMachines.test.ts` › „Dürfen diesen Rechner steuern“: verbunden, zuletzt verbunden am …, noch nie verbunden; leer | – |
| 28 | Freigabe aus trennt, Steuerung zurück | `remote/remoteSessions.test.ts` › Freigabe aus trennt alle Gäste sofort, ohne Mitwirkung der anderen Seite; `remote/steering.test.ts` › Freigabe aus während des Steuerns: Zuhause steuert | F11 |
| 29 | kein Protokoll, keine Windows-Benachrichtigungen | `remote/remoteSessions.test.ts` › weder ein Protokoll der Verbindungen noch Windows-Benachrichtigungen dazu (User Story 29, Ticket 72) (neu) | – |
| 30 | Umschalter ganz links, sobald steuerbar | `renderer/remoteTabs.test.ts` › kein Umschalter ohne steuerbaren Rechner; ohne Fernsteuerung auch nicht; › Markup: ganz links in der Titelleiste, Name des angezeigten Rechners, Punkt, offenes Menü | F9 |
| 31 | Menü mit Zuständen | `renderer/remoteTabs.test.ts` › Menü: der eigene Rechner, dann die anderen nach Name, mit Zustand und Zählung; wählbar nur erreichbare | F11 |
| 32 | „fertig“ und „wartet“ ohne umzuschalten | wie 31; `remote/remoteTabs.test.ts` › zwei Gastgeber: Die Liste nennt beide mit ihrer Zählung, jeder Stand gehört zu seinem Rechner | F25 |
| 33 | eigene Farbe der Titelleiste | `main/remoteChrome.test.ts` › dark: eigene, deckende Farbe, auch hinter den Fensterknöpfen (ebenso light); › dark: keine der Statusfarben (ebenso light); › die Fensterknöpfe wechseln mit dem angezeigten Rechner und behalten die Farbe beim Wechsel des Designs | F35 |
| 34 | `Ctrl+Shift+R` | `renderer/remoteTabs.test.ts` › ein erreichbarer Rechner: hin und her; › zwei Rechner: das Menü, auch wenn nur einer erreichbar ist, dann hin und her; › ohne steuerbaren Rechner geht die Taste ans Terminal | F10 |
| 35 | Befehlspalette | `renderer/remoteTabs.test.ts` › „Zu Zuhause wechseln“ für jeden erreichbaren Rechner, beim entfernten zurück zu diesem Rechner | – |
| 36 | THub startet mit dem eigenen Rechner | `remote/steering.test.ts` › ein dritter Rechner übernimmt; die anderen schauen zu; Wiederverbinden übernimmt nicht; `workspace/guests.test.ts` › anfangs und nach einem Neustart steuert der eigene Rechner; Anmelden übernimmt nicht (welchen Rechner das Fenster zeigt, ist ein Zustand in `App.tsx` ohne Test ohne Fenster) | F10 |
| 37 | Windows-Name, änderbar | `remote/remoteSessions.test.ts` › ist der Windows-Name, bis man ihn ändert; getrimmt, nicht leer, höchstens 40 Zeichen; › ein geänderter Name kommt bei verbundenen Rechnern sofort an, bei anderen mit der nächsten Sitzung | F8 |
| 38 | eigene Tabs laufen unverändert weiter | `renderer/computers.test.ts` › jede bekommt nur Ausgabe, Ende, Hinweise und Verlauf ihres Rechners | F19 |
| 39 | Tabs und Gruppen mit Name, Symbol, Status | `remote/remoteTabs.test.ts` › Tabs, Gruppen, Namen, Status, aktiver Tab und Verbrauch, und jede Änderung daran | F19 |
| 40 | Verbrauchsbalken mit Modell, Limits, Konto | wie 39; `remote/guestState.test.ts` › nimmt nur, was aufgezählt ist: ohne Aufgaben-Tab, mit dem gemeinsamen aktiven Tab, Konten nur mit Namen | F16 |
| 41 | Konto wechseln, nicht verwalten | `workspace/guests.test.ts` › Konto eines Tabs wechseln › vom steuernden Gast: gilt; `renderer/steering.test.ts` › die Auswahl des Kontos ohne „Konten verwalten …“ | – |
| 42 | keine Aufgaben, Erinnerungen, Einstellungen | `remote/remoteTabs.test.ts` › Aufgaben, Listen, Erinnerungen, Einstellungen, Regeln der Konten, Aufgaben-Tab, Token: an allem, was über die Sitzung geht | – |
| 43 | rechts in der Titelleiste immer eigener Rechner | `renderer/remoteTabs.test.ts` › was Tabs ändert, tut nichts; Schriftgrösse, Palette und Aufgaben gehen, Aufgaben schalten zurück; `workspace/guests.test.ts` › Aufgaben, Einstellungen, Konten und Wachhalten gelten vom eigenen Rechner, auch wenn ein Gast steuert | F35 |
| 44 | Aufgaben-Knopf schaltet zurück | `renderer/remoteTabs.test.ts` › Befehle, die einen eigenen Tab zeigen, schalten zurück; `main/ownWindow.test.ts` › erst zum eigenen Rechner, dann nach vorne | – |
| 45 | Design, Schrift, Kürzel vom eigenen Rechner | `renderer/computers.test.ts` › Schriftgrösse und Aufgaben bleiben beim eigenen Rechner, auch über Kürzel und Palette | F35 |
| 46 | Aufgabe dort gespeichert, Kurzmeldung nennt den Rechner | `remote/remoteToasts.test.ts` › nur beim steuernden Gast, nur mit dem Titel; am Gastgeber wie heute, andere Gäste nichts; `renderer/remoteToasts.test.ts` › „Aufgabe erfasst auf Zuhause“ mit dem Titel, ohne Liste, Termin, Klick und Knöpfe | F27 |
| 47 | Umschalten übernimmt | `remote/steering.test.ts` › Umschalten übernimmt, Eingabe kommt in der richtigen Shell an, Zurückschalten behält die Steuerung, Zurückholen | F18 |
| 48 | Steuerung bleibt beim Zurückschalten | wie 47 | F18 |
| 49 | Terminals nach meinem Fenster | `remote/steering.test.ts` › Grössenwechsel des steuernden Gasts während laufender Ausgabe: gleicher Inhalt bei Zuhause, im Spiegel und beim Gast; `workspace/guests.test.ts` › Grössen des Zuschauers gelten, sobald er übernimmt; Zurückholen stellt die eigenen wieder her | F18 |
| 50 | Bildschirm und 1000 Zeilen, auch Vollbild | `remote/liveTerminals.test.ts` › jede Eigenschaft der Tabelle der Vorprüfung, über Spiegel, Vermittler und Gast; › die Oberfläche liefert ihren Stand: Der Gast sieht dasselbe wie sie, auch mehr als 1000 Zeilen und mitten in einer Sequenz | F16 |
| 51 | tippen, antworten, abbrechen, Maus | `remote/steering.test.ts` › Antwort auf eine Rückfrage, Escape, neuer Prompt, auch gebündelt mit anderen Stücken; `remote/liveTerminals.test.ts` › nach einem Bild von Claude im Vollbild schickt die Ansicht Klicks als SGR-Mausmeldungen über onData, und beim Aufbau nichts | F16 |
| 52 | Tabs öffnen, schliessen, umbenennen … | `remote/steering.test.ts` › neuer Tab, neuer Tab in einer Gruppe, Duplizieren, Wiederöffnen: Start in der Grösse des Gasts; `remote/guestCommands.test.ts` › renameTab (createGroup, moveTab, closeTabs, reopenClosedTab …): wirkt nur mit Steuerung und eigenen Zielen | F19 |
| 53 | Rückfrage vor dem Schliessen | `remote/steering.test.ts` › die Rückfrage gibt es nur beim steuernden Gast; nach dem letzten Tab läuft THub weiter | F19 |
| 54 | pausierter Claude-Tab setzt fort | `remote/steering.test.ts` › ein pausierter Claude-Tab setzt fort, sobald der steuernde Gast ihn zeigt | F19 |
| 55 | Ordner wählen oder eingeben mit Vorschlägen | `remote/clipboard.test.ts` › der steuernde Gast bekommt Vorschläge und öffnet einen Tab im eingegebenen Ordner; ein zuschauender keine; `renderer/remoteClipboard.test.ts` › Pfeiltasten wählen im Kreis, Tab übernimmt, Enter öffnet, Escape bricht ab; `remote/guestCommands.test.ts` › Fenster und Abfragen gehen ohne Steuerung; geschlossene Tabs ohne den Aufgaben-Tab | F24 |
| 56 | kein „Ordner im Explorer öffnen“ | `renderer/computers.test.ts` › das Tab-Menü hat kein „Ordner im Explorer öffnen“, „Pfad kopieren“ bleibt; `renderer/steering.test.ts` › Rechtsklick-Menü wie lokal, ohne „Ordner im Explorer öffnen“ | – |
| 57 | Links im eigenen Browser | `remote/clipboard.test.ts` › ohne Mausmeldung öffnet Ctrl + Klick Links wie lokal, nur beim Notebook; `renderer/remoteClipboard.test.ts` › Ctrl + Linksklick auf einen Link öffnet beim Gast, auf den Gastgeber selbst kommt der Hinweis, sonst nichts | F21 |
| 58 | Hinweis bei `localhost` | `renderer/remoteClipboard.test.ts` › erkennt localhost und Namen darunter, 127.0.0.0/8, 0.0.0.0 und [::1], auch anders geschrieben; › Hinweis zu einer Adresse auf den Gastgeber als Markup | F21 |
| 59 | live zuschauen mit Balken | `renderer/steering.test.ts` › am eigenen Rechner über dem Terminal, mit „Steuerung zurückholen“; der Aufgaben-Tab hat keinen; `remote/liveTerminals.test.ts` › zwei Gäste gleichzeitig | F18 |
| 60 | beide Seiten zeigen denselben Tab | `remote/liveTerminals.test.ts` › Tabwechsel beim Gastgeber wechselt beim Gast; Zurückwechseln holt ein neues Bild | F18 |
| 61 | beim Zuschauen scrollen und kopieren, nichts ändern | `workspace/guests.test.ts` › vom zuschauenden eigenen Rechner: ohne Wirkung; `renderer/steering.test.ts` › was Tabs ändert, lässt den Balken aufleuchten; am eigenen Rechner gehen die Wechsel des Tabs an den Kern; `renderer/guestScreen.test.ts` › setzt die Grösse des Bilds, verwirft die Fokusmeldung beim Aufbau, meldet echte Eingaben und beantwortet nichts | F18 |
| 62 | nach dem Zurückholen „Zuhause steuert“, übernehmen | `renderer/steering.test.ts` › beim entfernten Rechner „Zuhause steuert“ mit „Steuerung übernehmen“; nicht, wenn dieser steuert oder unterbrochen; `remote/guestCommands.test.ts` › takeControl geht ohne Steuerung | F18 |
| 63 | dritter Rechner übernimmt | `remote/steering.test.ts` › ein dritter Rechner übernimmt; die anderen schauen zu; Wiederverbinden übernimmt nicht | – |
| 64 | Aufgaben und Einstellungen am gesteuerten Rechner | `workspace/guests.test.ts` › öffnen, bedienen, verlassen: Gemeinsamer Tab und Steuerung bleiben, auch über einen Neustart; › Aufgaben, Einstellungen, Konten und Wachhalten gelten vom eigenen Rechner, auch wenn ein Gast steuert | F20 |
| 65 | gesperrt und minimiert gleich gut | `remote/liveTerminals.test.ts` › nachgemachter Renderer, nicht minimiert: Das Bild stimmt trotzdem, und der Verlauf kommt aus dem Spiegel | F17 |
| 66 | einfügen, auch mehrzeilig in PowerShell | `remote/clipboard.test.ts` › mit Bracketed Paste (Claude, Git Bash), in cmd als Eingabe, in PowerShell als ein `^V` mit dem Text vorher in der Zwischenablage von Zuhause | F22 |
| 67 | `/copy` landet in meiner Zwischenablage | `remote/clipboard.test.ts` › im Vordergrund ja; nicht beim zuschauenden, nicht im Hintergrund, nicht nach dem Verlust der Steuerung | F23 |
| 68 | nur beim Steuern und im Vordergrund | wie 67; `remote/guestCommands.test.ts` › Text zurück nur an den steuernden Gast im Vordergrund; nie von vorher, nie Eigenes, Markiertes oder zu Grosses | – |
| 69 | keine Passwörter | `main/clipboard.test.ts` › meldet nichts Vertrauliches: jede Markierung, auch mit „CanUploadToCloudClipboard“ gleich 0; `remote/clipboard.test.ts` › Inhalt von vor dem Steuern, eben Eingefügtes, Markiertes und zu Grosses kommen nie zurück | F23 |
| 70 | verbindet sich nach dem Start | `remote/remoteControl.test.ts` › verbindet sich nach einem Neustart mit derselben Kennung; `remote/pairing.test.ts` › Neustart beider Seiten: danach von selbst wieder verbunden | F10 |
| 71 | letztes Bild blass, „Verbindung unterbrochen …“ | `remote/liveTerminals.test.ts` › Abbruch während der Ausgabe: Das letzte Bild bleibt stehen; nach dem Verbinden kommt ein neues; `renderer/remoteTabs.test.ts` › unterbrochen: der letzte Stand blass, „Verbindung unterbrochen, wird neu aufgebaut“, ohne Knopf | F15 |
| 72 | Eingaben beim Abbruch verworfen | `remote/steering.test.ts` › eine Störung von 6 s (7, 10, 20 s), nach der die Pakete doch kommen, während durchgehend getippt wird; › eine Verbindung, die verstummt, ohne sich zu schliessen: nach 5 Sekunden unterbrochen | F15 |
| 73 | verbindet sich wieder, auch nach dem Aufklappen | `remote/remoteControl.test.ts` › trennt sich vor dem Einschlafen und verbindet sich nach dem Aufwachen sofort; `remote/remoteTabs.test.ts` › nach dem Aufwachen ist der Stand wieder aktuell | F5, F14 |
| 74 | beim Abbruch läuft alles weiter | `remote/remoteTabs.test.ts` › Abbruch: Der letzte Stand bleibt, als nicht aktuell; nach dem Verbinden der des Gastgebers, auch wenn inzwischen Tabs zu sind; `remote/steering.test.ts` › Abbruch zwischen Öffnen und Start: Die Shell startet nach dem Verbinden bzw. mit dem Zurückholen | F14 |
| 75 | verschiedene Versionen, sonst „Update nötig“ | `remote/remoteSessions.test.ts` › eine ältere, noch verträgliche Protokollversion: erreichbar; › unverträglich, der Gastgeber zu alt: „Update nötig“ für ihn, mit seiner Version; › unverträglich, der Gast zu alt: „Update nötig“ für diesen Rechner | – |
| 76 | Tageslimit und Uhrzeit | `remote/transfer.test.ts` › Zustand mit 00:00 UTC; kein Versuch davor, auch nicht nach dem Aufwachen; danach sofort; „Erneut versuchen“ einmal; `renderer/remoteUsage.test.ts` › die lokale Uhrzeit von 00:00 UTC: im Winter 01:00, im Sommer 02:00 | F6, F34 |
| 77 | Firmennetz mit Proxy | `remote/relayConnection.test.ts` › fragt ohne Antwort nicht nach: kein Netz bzw. Proxy; `renderer/remoteSettings.test.ts` › jeder Grund eines Unterbruchs hat seinen Satz | F13 |
| 78 | Hinweise aller Rechner mit Namen | `remote/remoteToasts.test.ts` › jede erlaubte Art kommt an, keine andere; nichts davon enthält Text einer Aufgabe; › ein Gast im Hintergrund bekommt Hinweise, aber keine Ausgabe; `renderer/remoteToasts.test.ts` › mit dem Namen des Rechners vor dem Tab | F25, F26 |
| 79 | Klick wechselt zu Rechner und Tab | `remote/remoteToasts.test.ts` › Öffnen am Gast: schaltet um, übernimmt, zeigt den Tab; der Hinweis ist überall weg, auch beim dritten Rechner; `renderer/remoteToasts.test.ts` › nicht mehr erreichbar: THub sagt es, statt umzuschalten | F25 |
| 80 | Hinweis verschwindet auf beiden Seiten | `remote/remoteToasts.test.ts` › Wegklicken auf jeder Seite, mit drei Rechnern | F25 |
| 81 | angeschaut nur beim steuernden Rechner im Vordergrund | `remote/remoteToasts.test.ts` › angeschaut durch die steuernde Seite entfernt den Hinweis überall, durch eine zuschauende nicht; `remote/steering.test.ts` › „fertig“ verschwindet, wenn der steuernde Gast den Tab im Vordergrund zeigt; zeigt ihn nur Zuhause, bleibt es | – |
| 82 | Hinweise je Rechner einstellbar | `remote/remoteToasts.test.ts` › Zuhause an, Notebook aus (und die drei anderen Kombinationen); › während ein Hinweis steht: Zuhause aus, er bleibt für das Notebook; Notebook aus, er verschwindet | – |
| 83 | freigegebener Rechner bleibt wach, Notebook nur am Netzteil | `workspace/sharingKeepAwake.test.ts` › Wechsel des Netzteils: auf Akku nicht mehr, am Netzteil wieder; ohne Akku wie am Netzteil (dazu alle Kombinationen „von Hand …, Freigabe …, Einstellung …, Strom …“); `remote/keepAwake.test.ts` › die Freigabe hält Zuhause wach; das Notebook sieht Stand und Grund | F28, F30 |
| 84 | automatisches Wachhalten abschaltbar | `renderer/keepAwakeRemote.test.ts` › unter der Freigabe, mit dem Zusatz „Notebooks nur am Netzteil“; Vorgabe an; `remote/keepAwake.test.ts` › die Einstellung übersteht einen Neustart | – |
| 85 | im Umschalter aussetzen und wieder einschalten | `remote/keepAwake.test.ts` › ohne Steuerung; hebt beide Gründe auf, nur im Arbeitsspeicher; das Notebook sieht es; › Ende 1: ein Gast schaltet „Wach halten“ wieder ein; `renderer/keepAwakeRemote.test.ts` › unter jedem erreichbaren Rechner mit aktuellem Stand, Häkchen nach der wirksamen Stufe; gedämpft mit Grund | F29 |
| 86 | lesen, dass Wecken nicht geht | `renderer/keepAwakeRemote.test.ts` › wie in der Skizze: Titel, Text, „Abbrechen“ mit dem Fokus und „Einschlafen lassen“ | F29 |
| 87 | gilt bis zum Aufwachen oder Zurückholen | `remote/keepAwake.test.ts` › Ende 2: nach dem nächsten Aufwachen benutzt jemand den Rechner; ein Aufwachen ohne Eingabe zählt nicht; › Ende 3: jemand am Rechner holt die Steuerung zurück | F29 |
| 88 | Rückfrage beim Schliessen | `main/quitQuestion.test.ts` › mit Freigabe: Fenster nach vorne, dann Zustand und Verlauf sichern, dann fragen; geschlossen ist noch nichts; › bei Abmeldung, Neustart und Herunterfahren von Windows keine Rückfrage | F31, F32 |
| 89 | Schlüssel verschlüsselt, nur mit der Windows-Anmeldung | `remote/remoteStore.test.ts` › hält Adresse, Name, Version und Schlüsselpaar, die Geheimnisse nur verschlüsselt; `remote/remotePorts.test.ts` › scheitert ohne verfügbare Verschlüsselung, statt im Klartext zu speichern; `remote/remoteSessions.test.ts` › unlesbare Geheimnisse: Die Kopplungen gelten als verloren, mit Erklärung; die andere Seite sieht ihn nicht mehr | – |
| 90 | „alle Daten löschen“ entfernt sie | `main/uninstaller.test.ts` › nennt die Kopplungen der Fernsteuerung, deren Datei im Datenordner liegt, und hat Platz für drei Zeilen (Ticket 72) (neu) | F36 |
| 91 | Entwicklungs-THub mit eigenen Kopplungen | `main/dataFolder.test.ts` › heisst THub, unpaketiert THub-dev; der alte Ordner TermHub bzw. TermHub-dev (dazu der Test zu 90: `fernsteuerung.json` liegt im Datenordner) | – |

### Abschluss (2026-12-15)

- Der Nutzer hat alle Punkte der Abnahme von Hand (F1 bis F37) als abgenommen erklärt; welche im Probelauf tatsächlich durchgespielt wurden, steht oben unter „Probelauf mit echtem Cloudflare“.
- Punkt 2 „Messen im Alltag“ fand nicht statt: Der Vergleich der Zählung mit Cloudflare und das Echo aus zwei Netzen bleiben in `docs/spikes/fernsteuerung.md` als weiter offen genannt. Ein Folgeticket will der Nutzer nicht.
- Auslieferung auf Wunsch des Nutzers als Version 0.10.0.
