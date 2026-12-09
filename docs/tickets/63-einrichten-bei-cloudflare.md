# 63 – Vermittler bei Cloudflare einrichten

Status: `erledigt` (2026-12-09) · Typ: AFK
Blockiert durch: 62
Herkunft: Spezifikation „Fernsteuerung zwischen Rechnern“ vom 2026-12-07. Wunsch des Nutzers in der Befragung: THub übernimmt die Einrichtung selbst.
Spezifikation: [fernsteuerung.md](../specs/fernsteuerung.md), User Stories 2 bis 10; Abschnitt „Einrichten bei Cloudflare“; „Weitere Hinweise“ → „Aus der Doku von Cloudflare“

## Ziel

Der Nutzer holt bei Cloudflare über ein ausgefülltes Formular einen Schlüssel und fügt ihn in THub ein. THub lädt den Vermittler hoch, prüft ihn und verbindet sich. Den Schlüssel vergisst es danach.

```
┌ Einstellungen ─────────────────────────────────────────────────────────────┐
│ Allgemein         │ FERNSTEUERUNG                                          │
│ …                 │                                                        │
│ Claude-Konten     │ Vermittler                                             │
│ Fernsteuerung   ◀ │  1. [Schlüssel bei Cloudflare erstellen]  (Browser)    │
│ Tastenkürzel      │  2. Schlüssel einfügen  [••••••••••••••]  [Einrichten] │
│                   │     ✓ Schlüssel geprüft                                │
│                   │     ◌ Vermittler wird hochgeladen …                    │
└────────────────────────────────────────────────────────────────────────────┘
```

## Was gebaut wird

1. **Port Cloudflare:** im Betrieb `fetch` derselben Session wie die Verbindung, damit Proxy und Zertifikate von Windows gelten wie dort; `net.fetch` liefe an einem Proxy der Session vorbei. Er kann:
   - Schlüssel prüfen und Konten auflisten;
   - die `workers.dev`-Adresse eines Kontos lesen und anlegen;
   - einen vorhandenen Vermittler von THub erkennen (Name `thub-` mit sechs Zeichen) samt Stand seiner Migration;
   - hochladen: Programm, Bindung an das Durable Object, Migration mit `new_sqlite_classes` nur beim ersten Mal bzw. ab dem vorhandenen Stand, Zugangsschlüssel als `secret_text`;
   - auf `workers.dev` freischalten.
   - Jeder Fehler ist einer von: Schlüssel ungültig, Berechtigung fehlt, Cloudflare nicht erreichbar, Vermittler antwortet nicht, unerwartete Antwort (mit der Meldung von Cloudflare).
2. **Ablauf** nach den sechs Schritten der Spezifikation, mit laufender Anzeige des Schritts:
   - Die Vorlagen-Adresse fragt `workers_scripts` (bearbeiten) und `account_settings` (lesen) an und öffnet im Browser.
   - Bei mehreren Konten wählt der Nutzer. Lehnt Cloudflare das Auflisten ab, gibt er die Kontokennung ein, mit dem Hinweis, wo sie steht.
   - Ohne `workers.dev`-Adresse schlägt THub einen Namen vor und legt sie an. Lehnt Cloudflare das ab, führt THub mit einem Link dorthin und macht nach „Weiter“ weiter.
   - Nach dem Hochladen wartet THub bis zu zwei Minuten auf die erste Antwort.
   - Abbrechen geht in jedem Schritt. Ein erneuter Versuch benutzt einen halb eingerichteten Vermittler dieses Rechners weiter, statt einen zweiten anzulegen.
3. **Der Cloudflare-Schlüssel** lebt nur im Hauptprozess und nur während des Einrichtens, nie in Datei, Ausgabe, Ereignis oder Fehlermeldung. Das Eingabefeld leert sich nach dem Abschicken. Danach rät THub, ihn bei Cloudflare zu löschen.
4. **Aktualisieren** mit demselben Zugangsschlüssel und demselben Namen; alle Kopplungen bleiben gültig. Angeboten, wenn THub eine neuere Version des Vermittlers braucht, sonst unter „Erneut hochladen“.
5. **Fremder Vermittler** im Konto, dessen Zugangsschlüssel dieser Rechner nicht kennt: THub erklärt, dass man diesen Rechner stattdessen koppeln kann und dass ein Ersetzen alle bisherigen Kopplungen trennt. Ersetzt wird nur nach Bestätigung; was dieser Rechner bisher eingerichtet hatte, vergisst er dabei wie mit „Vermittler vergessen“ (Ticket 62).
6. **Testmodus:** kein Aufruf bei Cloudflare. `THUB_TEST_CLOUDFLARE=<Datei>` gibt die Antworten der Schritte vor (Erfolg mit der Adresse von `relay:dev`, jeder Fehler); ohne sie scheitert das Einrichten mit „Cloudflare nicht erreichbar“.
7. **Doku:** `docs/entwicklung.md` (Port Cloudflare, Testmodus). Das Handbuch folgt in Ticket 72.

## Akzeptanzkriterien

- [x] Tests des Ports mit nachgemachten Antworten nach der Doku: erstes Einrichten; fehlende `workers.dev`-Adresse, anlegbar und abgelehnt; kein, ein und mehrere Konten; Auflisten abgelehnt; Aktualisieren ohne zweite Migration; fremder Vermittler; halb fertiger Vermittler; jeder Fehler mit eigenem Text. Die Anfragen (Pfad, Methode, Teile des Uploads) sind gegen die Doku geprüft.
- [x] Ein Test lässt jeden Schritt einmal scheitern und sucht den Cloudflare-Schlüssel in allen Ausgaben, Fehlern, Ereignissen und im Datenordner: Er kommt nirgends vor.
- [x] Das hochgeladene Programm ist genau das aus Ticket 62, geprüft an der gebündelten Datei.
- [x] Markup: jeder Schritt, jede Auswahl, jeder Fehler, eingerichtet, „aktualisieren“, fremder Vermittler mit Rückfrage.
- [x] In der Test-App über CDP mit `relay:dev` und vorgegebenen Antworten: einrichten bis „verbunden“; Fehler in jedem Schritt und danach erfolgreich. Bildschirmfotos hell und dunkel.
- [x] Die bisherigen Tests laufen weiter. Typecheck, `npm test` und der Build sind grün.

## Abnahme von Hand

Das Einrichten in einem echten Cloudflare-Konto steht in Ticket 72.

## Hinweise

- **Ausserhalb dieses Tickets:** Koppeln und Freigabe (64).
- **Prüfbindungen nie setzen (aus Ticket 62):** Das hochgeladene Programm `dist/relay/worker.js` enthält Prüfhaken für Teststelle 3, die nur mit den Bindungen `TEST_HOOKS`, `TEST_SILENT_MS` und `TEST_CHECK_MS` wirken (ohne Anmeldung lesbarer Pfad `/test/state`, nachgestellte Fehler, kürzere Fristen; Kopf von `src/relay/worker.ts`). Das Einrichten und Aktualisieren setzt sie nie, auch nicht im Testmodus. Erlaubt sind nur die Bindung `RELAY` an das Durable Object und das Geheimnis `ACCESS_KEY`. Ein Test prüft das am hochgeladenen Inhalt (Metadaten des Uploads: genau diese zwei Bindungen, keine weiteren).
- Die API von Cloudflare nie aufrufen, auch nicht ohne Schlüssel. Die Doku lesen ist erlaubt und nötig, nicht aus dem Gedächtnis arbeiten: [Hochladen](https://developers.cloudflare.com/workers/configuration/multipart-upload-metadata/), [`workers.dev` pro Worker](https://developers.cloudflare.com/api/resources/workers/subresources/scripts/subresources/subdomain/), [pro Konto](https://developers.cloudflare.com/api/resources/workers/subresources/subdomains/), [Konten](https://developers.cloudflare.com/api/resources/accounts/methods/list/), [Vorlagen-Adresse](https://developers.cloudflare.com/fundamentals/api/how-to/account-owned-token-template/), [Migrationen](https://developers.cloudflare.com/durable-objects/reference/durable-objects-migrations/).
- `migrations` und das neuere `exports` schliessen sich aus, und von `exports` führt kein Weg zurück. Es bleibt bei `migrations`.
- Dieses Ticket kann neben 64 bis 71 laufen; die brauchen nur den Vermittler aus Ticket 62.
- Fundstellen: `src/renderer/settings/AccountSettings.tsx` (Formulare, Rückfragen), `src/main/openLink.ts` (Browser öffnen), die Module aus Ticket 62.

## Hinweise aus der Umsetzung

- **Aufbau** (Einzelheiten in `docs/entwicklung.md`, „Fernsteuerung“ → „Einrichten bei Cloudflare“):
  - Ohne Electron in `src/main/remote/`: `relaySetup.ts` (der Ablauf), `cloudflarePort.ts` (der Port, Fehlerarten, `scrubKey`), `relayDeployment.ts` (was hochgeladen wird: Bindungen, Migration, Namen, Zugangsschlüssel, Vorlagen-Adresse).
  - Daneben in `src/main/`: `cloudflare.ts` (der Port mit hineingereichtem `fetch`), `cloudflareTestMode.ts` (das nachgemachte Cloudflare), `relaySetupMain.ts` (Verdrahtung im Hauptprozess). Typen der Oberfläche in `src/shared/relaySetup.ts`.
  - Oberfläche: `RelaySetup.tsx`, `relaySetupText.ts`, `useRelaySetup.ts`, `styles/relaySetup.css`.
  - Weil Ticket 64 gleichzeitig `src/main/remote/` und den Bereich „Fernsteuerung“ ändert, steht das Einrichten in eigenen Dateien und auf eigenen Kanälen (`relay-setup:view`, `relay-setup:event`, `relay-setup:command`), neben `RemoteView` und `RemoteCommand`. Bestehende Dateien ändern sich nur wenig: `RemoteControl` bekommt `configuredRelay()` (der gespeicherte Vermittler mit Namen und, wenn lesbar, Zugangsschlüssel; nach dem Review), `RemoteSettings.tsx` eine Zeile für das Einrichten, dazu Kanäle in `types.ts`, `preload.ts`, `ownComputer.ts`, die Verdrahtung in `main.ts` und der Import des CSS in `main.tsx`.
- **Nach der Doku von Cloudflare** (abgerufen am 2026-12-09):
  - Die Vorlagen-Adresse erzeugt einen Kontoschlüssel (`?to=/:account/api-tokens`, Name „THub“, `workers_scripts` bearbeiten, `account_settings` lesen). Ihn prüft `GET /accounts/{konto}/tokens/verify`; `/user/tokens/verify` prüft nur Benutzerschlüssel. THub fragt deshalb zuerst die Konten ab, prüft dann für das gewählte Konto und versucht es danach als Benutzerschlüssel.
  - Die Aufrufe für Worker (auflisten, hochladen, `workers.dev` pro Worker) stehen in der Doku als „deprecated“, ohne Ersatz. Nur sie beschreiben Migrationen beim Hochladen („Script Upload API only“), also nimmt THub sie.
  - Hochgeladen wird `multipart/form-data` mit dem Teil `metadata` (JSON) und dem Modul als eigenem Teil (Name und Dateiname `worker.js`, `application/javascript+module`), wie im Beispiel der Doku. THub baut den Inhalt selbst statt mit `FormData`; so steht fest, was ankommt, und die Tests lesen genau diese Bytes.
- **Abweichungen und Entscheidungen:**
  - **Halb eingerichteter Vermittler:** Name, Konto und Zugangsschlüssel merkt sich das Einrichten vor dem Hochladen im Arbeitsspeicher. Ein erneuter Versuch in derselben Sitzung benutzt ihn weiter, auch wenn Cloudflare ihn noch nicht nennt. Nach einem Neustart von THub gilt ein halb eingerichteter Vermittler als fremd; „Ersetzen“ lädt dann unter demselben Namen hoch, ein zweiter entsteht also nie. In `fernsteuerung.json` steht er nicht, weil sich deren Schema gleichzeitig mit Ticket 64 ändert.
  - **Aktualisieren** benutzt Namen und Zugangsschlüssel des eingerichteten Vermittlers. Fehlt er im gewählten Konto (etwa bei Cloudflare gelöscht), entsteht er dort neu, mit Migration; in einem anderen Konto ändert sich dabei die Adresse. Steht ein fremder daneben, aktualisiert THub den eigenen ohne Rückfrage. Von mehreren fremden gilt der zuletzt geänderte. Ein unbekannter Stand der Migration wird nicht überschrieben („unerwartete Antwort“).
  - **Ein eigener Schritt „Speichern“** (Schritt 6 der Spezifikation) nach dem Warten: Erst dann steht der Vermittler in `fernsteuerung.json`, und die Fernsteuerung verbindet sich. Scheitert das Warten, ist nichts gespeichert.
  - **Warten:** alle 3 Sekunden eine gewöhnliche Anfrage an `/connect` (Ticket 62), angemeldet mit einem eigenen Schlüsselpaar nur dafür; der Vermittler kennt keine Rechner im Voraus, nur den Zugangsschlüssel. Nur „bereit“ zählt. Bei „Uhr“ rechnet THub die Abweichung ein.
  - **Fehler:** Ein Fehler beendet den Versuch, und der Schlüssel ist weg; ein neuer Versuch braucht ihn wieder (das Feld leert sich ohnehin nach dem Abschicken). Was kein Schlüssel sein kann (Leerzeichen, Umlaute, unter 10 oder über 500 Zeichen), scheitert sofort mit „Schlüssel ungültig“ und kommt nie in eine Kopfzeile: `fetch` von Node nennt eine ungültige Kopfzeile samt Wert in seinem Fehler. Lehnt Cloudflare das Anlegen der `workers.dev`-Adresse ab (403 oder eine andere Antwort), führt THub zu „Workers & Pages“ des Kontos; fehlt danach die Adresse noch, sagt es das.
  - **Vorschlag für die `workers.dev`-Adresse:** `thub-` und acht zufällige Zeichen, nicht der Name des Kontos, weil die Adresse des Kontos in den öffentlichen Verzeichnissen der Zertifikate steht.
  - **Testmodus:** Das nachgemachte Cloudflare antwortet unter dem echten Port, nicht an seiner Stelle; so läuft der Port auch in der Test-App. Der hochgeladene Vermittler ist dort `relay:dev`: Adresse und Zugangsschlüssel aus der Datei ersetzen die von Cloudflare und den erzeugten, weil `relay:dev` seinen eigenen Schlüssel hat. Mit `waitSeconds` lässt sich das Warten kürzen.
  - **Kein allgemeiner Stil für gesperrte Knöpfe** in THub: `relaySetup.css` gibt einem gesperrten Knopf im Einrichten die Deckkraft der gesperrten Knöpfe der Schriftgrösse.
- **Prüfungen:**
  - Typecheck, `npm test` (113 Dateien, 2763 Tests; vorher 107 und 2621, alle unverändert grün), `npm run test:relay` (26 Tests, neu `upload.test.ts`) und `npm run build`: grün. Kein `.wrangler/` entstanden.
  - Dass der Schlüssel nirgends vorkommt, prüft `relaySetupSecret.test.ts`; gegengeprüft, indem der Schlüssel testweise ins Einrichten bzw. in die Konsole geschrieben wurde: Dann scheitern 32 bzw. 31 der 32 Fälle.
- **Test-App über CDP** gegen `relay:dev` mit dem nachgemachten Cloudflare (`THUB_TEST_HIDDEN=1`, eigener Datenordner, zufälliger Debug-Port, `--disable-features=CalculateNativeWinOcclusion`, `defaultCwd` `C:\`):
  - Fehler in jedem Schritt, jeder mit seinem Text und das Feld danach leer: ohne `THUB_TEST_CLOUDFLARE` „Cloudflare nicht erreichbar“; Konten und Prüfen „Schlüssel ungültig“; `workers.dev` lesen „Berechtigung fehlt“; Vermittler suchen „nicht erreichbar“; Hochladen „Berechtigung fehlt“; Freischalten „Unerwartete Antwort“ mit der Meldung; ein Vermittler, der nicht antwortet, nach der Frist „Vermittler antwortet nicht“. Nach dem Scheitern beim Hochladen, Freischalten und Warten benutzten die nächsten Versuche denselben Namen.
  - `workers.dev`-Adresse abgelehnt: „Bei Cloudflare öffnen“ (nur eine Zeile in der Ausgabe), „Weiter“ ohne Adresse, „Abbrechen“.
  - Danach mit zwei Konten: Konto gewählt, `workers.dev`-Adresse angelegt, eingerichtet und 0,3 s nach „Anlegen“ „verbunden“; in `fernsteuerung.json` Adresse, Name `thub-…` und Version 1, der Zugangsschlüssel verschlüsselt.
  - „Erneut hochladen …“: derselbe Name, keine Migration (`Migration keine` in der Ausgabe), wieder verbunden. Fremder Vermittler: Erklärung, „Ersetzen …“ mit Rückfrage, ersetzt und verbunden. Abbrechen beim Warten: zurück, die Verbindung bleibt.
  - Der Cloudflare-Schlüssel stand danach in keiner der 80 Dateien des Datenordners und nicht in der Ausgabe, der Zugangsschlüssel von `relay:dev` ebenso nicht in der Ausgabe. Der Browser öffnete nie (drei Zeilen „Testmodus: Der Browser würde … öffnen.“).
  - Bildschirmfotos hell und dunkel von zwölf Zuständen (Formular, Fehler, `workers.dev` von Hand, Konto wählen, `workers.dev` anlegen, eingerichtet, „Erneut hochladen …“ und sein Formular, fremder Vermittler, Rückfrage, Warten). Sie zeigen keinen Benutzernamen, sind aber nicht eingecheckt, wie bisher keine Bildschirmfotos.
- **Für Ticket 72** (echtes Cloudflare, von Hand):
  - Was die Doku nicht belegt: die Antwort auf `GET …/workers/subdomain` ohne Adresse (THub nimmt 404 oder eine leere als „keine“), die Codes für einen ungültigen Schlüssel (THub nimmt 401 sowie 1000 und 6111, 6003 nur beim Prüfen und Auflisten), welche Berechtigung das Auflisten der Konten braucht, ob sich die `workers.dev`-Adresse in einem neuen Konto über die API anlegen lässt, ob die als „deprecated“ markierten Aufrufe für Worker noch gehen.
  - `session.fetch` von Electron mit einem `PUT` und einem Inhalt aus Bytes ist nur in Ticket 72 zu sehen: Im Testmodus beantwortet das nachgemachte Cloudflare das Hochladen, nur die Fragen an `relay:dev` gehen durch die Session.
  - Ob zwei Minuten Warten nach dem ersten Hochladen reichen.
  - Prüfliste: Schlüssel über „Schlüssel bei Cloudflare erstellen“ (Formular ausgefüllt mit „THub“ und beiden Berechtigungen), einrichten bis „verbunden“, „Erneut hochladen …“ ohne neue Migration, den Schlüssel danach über „Schlüssel bei Cloudflare löschen“ löschen; ein Schlüssel ohne `account_settings` führt zur Eingabe der Kontokennung.
- **Für Ticket 64:** Beim Ersetzen eines fremden Vermittlers ruft das Einrichten `RemoteControl.forget()`; was „Vermittler vergessen“ mit Ticket 64 zusätzlich trennt und löscht, gilt damit auch hier. Der Text zum fremden Vermittler nennt „Mit Code koppeln“.

### Review (2026-12-09)

Das Review (`/code-review`, Stufe high, über `acc5946..` dieses Zweigs) fand acht Befunde; alle sind berechtigt und behoben:

- **Antwort des alten Vermittlers:** Direkt nach dem Hochladen antwortet womöglich noch der bisherige. Beim Warten zählt jetzt nur „bereit“ mit der Version des mitgelieferten Programms (`RELAY_VERSION`), sonst wartet THub weiter. Tests: Ein älterer antwortet zuerst; antwortet nur er, ist es nach zwei Minuten „Vermittler antwortet nicht“.
- **„Ersetzen“ vergass zu früh:** Den bisherigen Vermittler vergisst THub erst, wenn der neue geantwortet hat, direkt vor dem Speichern. Scheitert der Versuch vorher oder bricht der Nutzer ab, bleibt der bisherige eingerichtet und verbunden. Ein halb ersetzter Vermittler, den ein späterer Versuch weiter benutzt, vergisst den bisherigen beim Speichern ebenso. Test.
- **Tageslimit und abgelehnter Zugang beim Warten:** Das Tageslimit beendet das Warten sofort, ein abgelehnter Zugang, der eine Minute anhält (`ACCESS_GRACE_MS`), ebenso; beide mit eigenem Text („Tageslimit erreicht“, „Zugang abgelehnt“). Ein kurzer abgelehnter Zugang, etwa vom bisherigen Vermittler beim Ersetzen, beendet nichts. Tests.
- **Abbrechen beim Speichern:** Ab dem Speichern gibt es kein „Abbrechen“ mehr (kein Knopf, der Befehl wirkt nicht). Gibt `configure()` true zurück, gilt „eingerichtet“, und der halb eingerichtete Vermittler ist vergessen. Test mit angehaltenem Speichern.
- **Eigener Vermittler als fremd:** Statt `configured()` fragt das Einrichten `configuredRelay()`, das auf das Lesen der Geheimnisse beim Start wartet und den gespeicherten Namen auch dann nennt, wenn sich der Zugangsschlüssel nicht lesen lässt. Dann erklärt THub das (neuer Abschnitt `ownUnreadable`) und bietet „Neu einrichten …“ mit Rückfrage an: derselbe Name, ein neuer Zugangsschlüssel. Eine Sackgasse wäre es sonst: Ohne lesbaren Zugangsschlüssel zeigt der Bereich keine Adresse und kein „Vermittler vergessen …“. Der Befehl heisst deshalb `replaceRelay` statt `replaceForeign`. Tests: Start liest noch, unlesbarer Zugangsschlüssel.
- **Vorrang beim Aktualisieren:** Der eingerichtete Vermittler geht einem halb eingerichteten vor; diesen benutzt THub nur, wenn der eingerichtete nicht im Konto steht. Test mit beiden im Konto, der halb eingerichtete zuerst.
- **Konto bei einem Benutzerschlüssel:** Nach `/user/tokens/verify` prüft der Port das Konto mit `GET /accounts/{konto}`; das geht nach der Doku unter anderem mit „Workers Scripts Read“. 403 oder 404 sind der neue Fehler „Konto unbekannt“ mit der Meldung von Cloudflare. Tests im Port und im Ablauf. Das nachgemachte Cloudflare kennt den Aufruf auch.
- **6003:** „Invalid request headers“ heisst nur beim Prüfen des Schlüssels und beim Auflisten der Konten „Schlüssel ungültig“, sonst ist es eine unerwartete Antwort mit der Meldung von Cloudflare. Test.

Danach grün: Typecheck, `npm test` (113 Dateien, 2779 Tests), `npm run test:relay` (26 Tests) und der Build. Die Prüfung der Test-App über CDP ist nicht wiederholt; die Änderungen an der Oberfläche (kein „Abbrechen“ beim Speichern, der neue Abschnitt) prüfen die Tests des Markups.
