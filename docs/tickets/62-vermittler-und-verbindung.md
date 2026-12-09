# 62 – Vermittler und Verbindung

Status: `erledigt` (2026-12-09) · Typ: AFK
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

- [x] Reine Tests der Regeln: falscher und fehlender Schlüssel; falsche, alte und für eine andere Kennung oder Adresse geleistete Unterschrift; Ersetzen einer Verbindung nur mit dem richtigen Schlüsselpaar; Weiterleiten mit eingesetztem Absender (ein gefälschter wirkt nicht); Empfänger nicht da; Anwesenheit; verstummter Rechner, auch einer, der nie ein Lebenszeichen schickte; frisch verbundener gilt nicht als verschwunden; zu grosses Paket.
- [x] `npm run test:relay`: dasselbe gegen das gebündelte Programm in `miniflare` (mit `cf: false`), dazu Lebenszeichen, Antwort auf die gewöhnliche Anfrage je Grund samt Kennzeichnung, ein Rechner als eigener Prozess, hart beendet (erscheint bei den anderen als getrennt), und alles noch einmal nach dem Ruhen, ausgelöst mit `unsafeEvictDurableObject` und beobachtet über einen Zähler im Konstruktor.
- [x] Tests der Fernsteuerung mit nachgemachter Verbindung und steuerbarer Uhr: Abstände beim Wiederholen, ausbleibendes Lebenszeichen, Einschlafen und Aufwachen, wiederkehrendes Netz, abgelehnter Zugang ohne Dauerversuch, um zwei Stunden verstellte Uhr, die sich später richtigstellt, Vermittler zu alt.
- [x] Der echte Port in der Test-App (nicht nachgemacht) gegen `relay:dev`: falscher Schlüssel ergibt „Zugang abgelehnt“, beendeter Vermittler „unterbrochen“, ein Server, der auf den Aufbau nie antwortet, nach 20 Sekunden „unterbrochen“, ein Proxy, der ablehnt, „Proxy“, und eine Verbindung über einen lokalen Proxy kommt zustande (die Ausnahme von Chromium für Adressen des eigenen Rechners dabei aufgehoben).
- [x] Tests des Speichers: Neustart, beschädigte Datei beiseitegelegt, unlesbares Geheimnis, kein Geheimnis im Klartext, nichts in `state.json`.
- [x] Markup: Bereich in jedem Zustand; ohne Freischaltung kein Bereich in der Seitenleiste.
- [x] In der Test-App über CDP mit `relay:dev`: „verbunden“, Vermittler beenden, wieder starten, THub neu starten, vergessen; mit `THUB_TEST_REMOTE=0` keine Datei und keine Verbindung. Bildschirmfotos hell und dunkel.
- [x] Das ungepackte Paket enthält das Programm des Vermittlers, aber kein `miniflare`.
- [x] Die bisherigen Tests laufen weiter. Typecheck, `npm test`, `npm run test:relay` und der Build sind grün.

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

## Hinweise aus der Umsetzung

- **Aufbau:**
  - Vermittler in `src/relay/`: `protocol.ts` (gemeinsam mit THub, nur Konstanten und Typen), `login.ts` und `rules.ts` (rein; die Regeln halten keinen eigenen Zustand und bekommen die Verbindungen über `RelayHost` hineingereicht), `worker.ts` als dünne Hülle. `build.mjs` bündelt nach `dist/relay/worker.js`; `node build.mjs --relay` baut nur dieses.
  - THub-Seite in `src/main/remote/` ohne Electron, die Ports mit hineingereichtem Electron daneben in `src/main/` (`relayConnection.ts`, `secrets.ts`, `energy.ts`, `remoteStore.ts`).
  - Die Fernsteuerung hat eigene Kanäle neben dem Workspace-Kern (`remote:view`, `remote:event`, `remote:command`), und der Kern bleibt unberührt. So stört dieses Ticket die gleichzeitigen Umbauten in 60 und 61 kaum; an der Oberfläche ändern sich nur `SettingsDialog.tsx` (eine Eigenschaft `remote`), `settingsSections.ts`, `App.tsx` (eine Zeile) und `app.css`.
- **Protokoll:** Pfad `/connect`; Kopfzeilen `Authorization: Bearer`, `x-thub-key`, `x-thub-id`, `x-thub-time`, `x-thub-signature`; Meldungen `hello`, `joined`, `left`, `absent` und `tooLarge`; Close-Codes 4001 (ersetzt) und 4002 (verstummt). Die Antwort des Workers ist JSON mit `thubRelay: 1`, Grund und Version. Die Namen sind englisch wie die übrigen Bezeichner im Code, nicht deutsch wie im Spike. Die Version des Vermittlers ist 1, THub braucht mindestens 1.
- **Abweichungen und Entscheidungen:**
  - **`permessage-deflate`:** Wer das Angebot aus der Anfrage an das Durable Object nimmt oder `no_web_socket_compression` setzt, verhindert es in `miniflare` nicht; die Laufzeit handelt es dann selbst aus. Die Antwort mit der Verbindung trägt deshalb `Sec-WebSocket-Extensions: none`. Damit gibt es keine Erweiterung, und die Laufzeit lässt die Kopfzeile in der Antwort an den Client weg (gemessen in `miniflare` mit einem rohen Aufbau und mit `WebSocket` von Node). **Ticket 72** prüft bei Cloudflare mit Chromium, dass der Aufbau gelingt und `extensions` leer ist; sonst die Kopfzeile weglassen.
  - **Tageslimit:** Den Wortlaut, mit dem das Durable Object beim Gratis-Angebot scheitert, kann kein lokaler Test zeigen. Der Worker erkennt ihn an „free tier“, „exceeded allowed“ oder „daily limit“; geprüft ist nur ein nachgestellter Fehler. Die gewöhnliche Anfrage fragt dafür auch das Durable Object (`/ready`). Den Fehler 1027 des Workers erkennt Ticket 71. Hier gilt das Tageslimit als Unterbruch mit den üblichen Abständen.
  - **„Ersetzt“** (Code 4001) ist ein eigener Grund des Unterbruchs ohne weiteren Versuch: Zwei THub mit derselben Kennung verdrängten sich sonst gegenseitig. Nach dem Aufwachen oder einem Neustart versucht THub es wieder. Ebenso eigene Gründe: `heartbeat`, `closed`, `sleep`, `timeout`; der Bereich erklärt jeden in einem Satz.
  - **Uhr:** Die Abweichung zum Vermittler kommt auch mit jedem `hello`. Stellt sich die eigene Uhr später richtig, scheitert der nächste Aufbau einmal mit „Uhr“, THub rechnet neu und versucht es sofort; ein zweites „Uhr“ hintereinander wartet die üblichen Abstände ab.
  - **Abstände** beginnen nach einem `hello` wieder bei 1 Sekunde, nicht schon nach dem Öffnen.
  - **Testmodus:** `THUB_TEST_RELAY` und `THUB_TEST_RELAY_KEY` richten den Vermittler beim Start ein wie Ticket 63 (verschlüsselt in `fernsteuerung.json`); „Vermittler vergessen“ gilt bis zum nächsten Start. Sie gelten auch im Entwicklungsstart, damit `npm start` mit `relay:dev` geht. Die Geheimnisse verschlüsselt auch im Testmodus `safeStorage`, mit dem Schlüssel im Test-Datenordner.
  - **Prüfbindungen im ausgelieferten Programm:** `TEST_HOOKS`, `TEST_SILENT_MS` und `TEST_CHECK_MS` wirken nur, wenn sie gesetzt sind. Ticket 63 darf sie beim Hochladen nie setzen, `relay:dev` setzt sie nicht. Mit `TEST_HOOKS` zählt das Durable Object Konstruktor-Aufrufe und Nachrichten in SQLite und schreibt damit im Weg eines Pakets; das gibt es nur in Teststelle 3. So zeigt sie, dass das Lebenszeichen das Durable Object nie erreicht.
  - **Typen von Cloudflare:** eigene, wenige in `src/relay/cloudflare.d.ts` statt `@cloudflare/workers-types`, dessen globale Typen mit DOM und Node zusammenstiessen.
  - **`relay:dev` und `scripts/relayRuntime.mjs`** laden `src/relay/protocol.ts` direkt mit der Typ-Entfernung von Node 24. So gelten Datum der Laufzeit, Klasse und Bindung wie beim Hochladen; `--disable-warning=MODULE_TYPELESS_PACKAGE_JSON` nimmt die Warnung dazu weg.
- **Gemessen in `miniflare`:**
  - Den Close-Frame des Vermittlers (ersetzt, verstummt) bekommt ein Client von Node sofort (`readyState` `CLOSING`). Das Ereignis `close` mit Code und Grund meldet Node aber erst, wenn `miniflare` die TCP-Verbindung schliesst, und das tut es erst an seinem Ende; mit dem Programm des Spikes ebenso. Teststelle 3 prüft deshalb `CLOSING` und Code und Grund nach dem Ende des Vermittlers. Chromium gibt nach einem Close-Frame selbst auf.
  - Ein hart beendeter Rechner erscheint nach rund 0,15 s als getrennt.
- **Prüfungen:**
  - Typecheck, `npm test` (104 Dateien, 2443 Tests), `npm run test:relay` (21 Tests, rund 20 Sekunden, je Regel frisch und nach dem Ruhen) und `npm run build`: grün.
  - `npm run test:shells` (dieses Ticket ändert an Shells, Starter und Kern nichts): Im Lauf des Agenten scheiterten 36 Tests der Claude-Konten (Tickets 53 und 54), weil seine Shell `CLAUDE_CONFIG_DIR` von der echten THub erbt; der Testlauf entfernt die Variable nicht. Ohne sie gehen alle bis auf „Wechsel des Kontos (Ticket 54)“, und der scheitert genauso auf dem Stand vor diesem Ticket (`3b12277`).
  - Ins Paket kommt `dist/relay/worker.js`; `miniflare` steht nur unter `devDependencies` (`npm ls miniflare --omit=dev` ist leer), `build.files` nimmt nur `dist/` und `package.json`. Das prüft auch `test/main/relayPackage.test.ts`.
  - Alle `resolved`-Adressen in `package-lock.json` zeigen auf `registry.npmjs.org`. Kein `.wrangler/` entstanden.
- **Test-App über CDP gegen `relay:dev`** (der echte Port, `THUB_TEST_HIDDEN=1`, eigene Datenordner, zufällige Debug-Ports, `--disable-features=CalculateNativeWinOcclusion`):
  - verbunden nach 24 ms. In `fernsteuerung.json` stehen Adresse und Version 1, der Zugangsschlüssel und der private Schlüssel nicht im Klartext; `state.json` ohne Fernsteuerung. „Kopieren“ legt die Adresse in die Zwischenablage der Test-App.
  - Vermittler beendet: nach 0,2 s „unterbrochen“ (`closed`), danach `offline` mit `ERR_CONNECTION_REFUSED` bei 1, 2 und 4 s Abstand. Mit demselben Port und Schlüssel wieder gestartet: nach 1,5 s verbunden.
  - THub neu gestartet: nach 0,2 s verbunden. „Vermittler vergessen …“ mit Rückfrage: „noch nicht eingerichtet“, in der Datei kein Vermittler mehr, das Schlüsselpaar bleibt, kein weiterer Versuch.
  - Falscher Schlüssel: nach 0,3 s „Zugang abgelehnt“, in den nächsten 5 Sekunden kein weiterer Versuch.
  - Ein Server, der auf den Aufbau nie antwortet: nach 15 s noch „wird verbunden“, nach 20,2 s „unterbrochen“ (`timeout`).
  - Eigener Proxy nur für die Test-App (`--proxy-server=127.0.0.1:<Port>`, `--proxy-bypass-list=<-loopback>`): Lehnt er CONNECT ab, ist der Grund `proxy` (`ERR_TUNNEL_CONNECTION_FAILED`); lässt er durch, kommt die Verbindung über `CONNECT 127.0.0.1:<Port des Vermittlers>` zustande.
  - Mit `THUB_TEST_REMOTE=0`: `loadRemote()` liefert `null`, kein Bereich in der Seitenleiste, keine `fernsteuerung.json`, keine Verbindung zum Server aus `THUB_TEST_RELAY`.
  - Bildschirmfotos hell und dunkel: verbunden, unterbrochen, Rückfrage, nicht eingerichtet. Sie sind nicht eingecheckt, weil sie den Ordner des Nutzers im Terminal zeigen.
- **Für die nächsten Tickets:**
  - 63 lädt `dist/relay/worker.js` hoch: mit `RELAY_COMPATIBILITY_DATE`, Klasse `Relay` und Bindung `RELAY` aus `protocol.ts`, dem Geheimnis `ACCESS_KEY` und ohne die Prüfbindungen. Einrichten geht über `RemoteControl.configure`.
  - 64 findet die Anwesenden in der Fernsteuerung; Pakete übergeht sie noch. Die Regeln mit `FakeRelayHost` (`test/remote/relaySupport.ts`) taugen für das Gerüst mit zwei Rechnern im Arbeitsspeicher.
  - 71 ergänzt das Tageslimit samt 1027. 72 prüft `permessage-deflate`, den Wortlaut des Limits und das Schliessen bei Cloudflare.

### Review (2026-12-09)

Das Review (`/code-review`, Stufe high, über `3b12277..` dieses Zweigs) fand sieben Befunde; alle sind berechtigt und behoben:

- **Unbrauchbarer Vermittler aus dem Testmodus:** Scheiterte das Einrichten aus `THUB_TEST_RELAY`, blieb der Zustand für immer „wird verbunden …“ ohne Versuch. Jetzt fällt der Start auf den gespeicherten Vermittler zurück (lesbar → verbinden, unlesbar → „nicht eingerichtet“ mit Erklärung, keiner → „nicht eingerichtet“). `this.relay` setzt erst dieser Weg, der Zustand passt also immer dazu. Tests: Rückfall auf den gespeicherten, ohne gespeicherten nicht eingerichtet, auch wenn das Verschlüsseln scheitert.
- **„Vergessen“ während des Starts:** `readSecrets()` übernimmt nichts mehr selbst; `start` prüft danach, ob inzwischen vergessen wurde, und verwirft dann den gelesenen Vermittler (das Schlüsselpaar bleibt, wie beim Vergessen). Ein Einrichten wartet, bis der Start die Geheimnisse gelesen hat, und legt so kein zweites Schlüsselpaar an. Tests mit angehaltenem Lesen.
- **Verstummte in `hello`:** `accept()` sucht zuerst verschwundene Rechner. Sonst nannte `hello` einen längst verstummten als anwesend, wenn er allein verbunden war und darum kein Alarm lief. Tests in den reinen Regeln und in `test:relay`, frisch und nach dem Ruhen.
- **Geister-Verbindung:** Das Durable Object setzt den Alarm jetzt vor dem Annehmen; scheitert er, ist noch nichts angenommen und niemandem gemeldet. Scheitert danach doch etwas, schliesst es die angenommene Verbindung und führt sie als beendet. Die Entscheidung über den Alarm steht als `alarmWantedFor` in den Regeln. Test in `test:relay` mit der nachgestellten Ablehnung `x-thub-test-fail: alarm` (ergibt „Tageslimit“): Der andere bekommt kein `joined`, ein Dritter sieht nur den ersten. Der Schreibvorgang hält `hello` beim Verbinden kurz auf, nie ein Paket.
- **Fokus nach „Vergessen“:** Er geht auf den Reiter „Fernsteuerung“ der Seitenleiste, der bleibt; nach „Abbrechen“ wie bisher zurück auf „Vermittler vergessen …“. Als Markup lässt sich der Fokus nicht prüfen (kein DOM in den Tests); geprüft in der Test-App über CDP: `document.activeElement` ist danach der Reiter „Fernsteuerung“, nach „Abbrechen“ der Knopf.
- **Kopieren:** Ein Fehler der Zwischenablage wird abgefangen (`copyAddress`), und „Kopiert“ erscheint dann nicht. Test.
- **Beschädigte Datei, die sich nicht beiseitelegen lässt:** `load()` wirft nicht mehr, sondern meldet sie als beschädigt (`backup: null`) und schreibt den Fehler in die Ausgabe. Die Fernsteuerung startet ohne Vermittler, und die Datei wird beim nächsten Speichern ersetzt. Test mit nachgemachtem Umbenennen und Kopieren.

Dazu: Der Kopf von `worker.ts` nennt die Bindungen im Betrieb (`RELAY`, `ACCESS_KEY`) und die drei nur für Teststelle 3. Ticket 63 sagt unter „Hinweise“, dass das Einrichten sie nie setzt und ein Test das am hochgeladenen Inhalt prüft.

Danach grün: Typecheck, `npm test`, `npm run test:relay` (jetzt 25 Tests) und der Build.
