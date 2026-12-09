# 64 – Rechner koppeln und freigeben

Status: `erledigt` (2026-12-09) · Typ: AFK
Blockiert durch: 62
Herkunft: Spezifikation „Fernsteuerung zwischen Rechnern“ vom 2026-12-07.
Spezifikation: [fernsteuerung.md](../specs/fernsteuerung.md), User Stories 12 bis 29 (28 ohne die Steuerung), 37, 70 und 75; Abschnitte „Koppeln“, „Verschlüsselte Sitzung“, „Verbindung“, „Oberfläche“ (Symbol der Freigabe, Bereich „Fernsteuerung“), „Datenmodell“

## Ziel

Zwei THub koppeln sich mit einem Code und einer Prüfzahl und bauen danach von selbst eine verschlüsselte Sitzung auf. Die Einstellungen zeigen, welcher Rechner wen steuern darf und wer erreichbar ist. Steuern und sehen lässt sich noch nichts.

```
Zuhause                                         Notebook
┌ Rechner koppeln ─────────────────────┐        ┌ Mit Code koppeln ─────────────────────┐
│ thub-k3x9qa.beispiel.workers.dev     │        │ [thub-k3x9qa.beispiel.workers.dev   ] │
│ Code     K7PM-4XWD   noch 9:41       │        │ Code     [K7PM-4XWD]        [Koppeln] │
└──────────────────────────────────────┘        └───────────────────────────────────────┘
┌──────────────────────────────────────┐        ┌───────────────────────────────────────┐
│ „Notebook“ möchte diesen Rechner     │        │ Steht auf dem anderen Rechner dieselbe│
│ steuern. Steht dort dieselbe Zahl?   │        │ Zahl? Bestätige sie hier und erlaube  │
│                                      │        │ das Koppeln dort:                     │
│              482 913                 │        │              482 913                  │
│           [Ablehnen]  [Erlauben]     │        │   [Abbrechen]  [Zahl stimmt überein]  │
└──────────────────────────────────────┘        └───────────────────────────────────────┘
```

Beide Rechner bestätigen die Prüfzahl, in beliebiger Reihenfolge (Entscheidung nach dem Review, siehe „Hinweise aus der Umsetzung“).

## Was gebaut wird

1. **Verschlüsselung** (reines Modul, `src/main/remote/`): Noise mit dem Muster KK, X25519, AES-256-GCM und SHA-256, nur mit `node:crypto`. Zählende Nonces. Vorlage samt Testvektoren aus Ticket 59: `spikes/fernsteuerung/vermittler/noise.mjs` und `vektoren-kk.json`.
   - Aussen am Paket stehen eine zufällige Sitzungskennung und die Richtung (wer Gast ist); beides geht über den Prologue in die Schlüssel ein. Pakete einer unbekannten oder alten Sitzung übergeht THub. Ein verändertes, wiederholtes oder vertauschtes der eigenen Sitzung beendet sie.
   - Ein Paket enthält beliebig viele Noise-Nachrichten zu höchstens 65'535 Bytes hintereinander, zusammen höchstens 4 MiB.
   - Der Gastgeber zählt einen Gast erst nach dessen zweiter gültiger Nachricht als verbunden und ersetzt erst dann eine bestehende Sitzung; die erste lässt sich wiederholen.
2. **Identität:** zum Ed25519-Paar aus Ticket 62 ein dauerhaftes X25519-Paar für die Sitzungen, erzeugt beim ersten Gebrauch, privater Teil über den Port Geheimnisse. Beim Koppeln werden beide öffentlichen Schlüssel ausgetauscht.
3. **Raum beim Vermittler:** höchstens einer offen, zehn Minuten, ein Teilnehmer, der Code gilt einmal, nach zwanzig falschen zu. Beitreten geht ohne Zugangsschlüssel, über einen eigenen Pfad: Eine solche Verbindung erreicht nur den offenen Raum, mit Nachrichten bis 4 KB, sieht keine Anwesenheit und endet mit dem Raum. Der Raum steht im Speicher des Durable Object, nicht im Arbeitsspeicher, und läuft ab, ohne das Ruhen zu verhindern.
4. **Koppeln** nach den fünf Schritten der Spezifikation: 32 frische Zufallsbytes je Seite, Festlegen auf Schlüssel und Zufall mit einem Hash vor dem Austausch, Prüfen der Aufdeckung, sechsstellige Prüfzahl aus dem ganzen Austausch, „Erlauben“ oder „Ablehnen“ am zu steuernden Rechner, „Zahl stimmt überein“ oder „Abbrechen“ am anderen, danach Name und Zugangsschlüssel über den verschlüsselten Weg. Der zu steuernde Rechner speichert nach „Erlauben“, der andere erst, wenn sein Nutzer bestätigt hat und „Erlauben“ da ist (in beliebiger Reihenfolge); bricht er vorher ab, nimmt der zu steuernde Rechner ihn wieder heraus. Der zweite Rechner ist damit auch mit dem Vermittler eingerichtet.
   - Der Code hat acht Zeichen ohne `0`, `O`, `1`, `I`, angezeigt als `XXXX-XXXX`; bei der Eingabe zählen Gross- und Kleinschreibung, Leerzeichen und Bindestrich nicht.
   - Nennt man auf dem zweiten Rechner eine andere Adresse als die schon eingerichtete, fragt THub nach: Ein Wechsel trennt alle bisherigen Kopplungen dieses Rechners.
5. **Eine Richtung:** zwei Listen, „Dürfen diesen Rechner steuern“ und „Diese Rechner kann ich steuern“. Für die Gegenrichtung koppelt man vom anderen Rechner aus. Derselbe Rechner noch einmal in derselben Richtung ersetzt den alten Eintrag.
6. **Freigabe:** Schalter „Dieser Rechner darf gesteuert werden“, anfangs aus. Beim Einschalten ein Dialog mit dem Text zu vollem Zugriff und Firmengeräten und dem Hinweis auf die Anmeldung nach einem Neustart, mit dem Schalter „Mit Windows starten“. „Rechner koppeln“ geht nur bei eingeschalteter Freigabe.
7. **Sitzung:** THub verbindet sich mit dem Vermittler, wenn die Freigabe an ist oder eine der beiden Listen nicht leer ist, und während des Koppelns. So kann ein Rechner mit ausgeschalteter Freigabe noch „nicht freigegeben“ antworten. Schaltet er sie wieder ein, meldet er es allen anwesenden Gästen aus „Dürfen diesen Rechner steuern“, und sie bauen eine Sitzung auf. Bleibt ein Aufbau ohne Antwort, versucht es der Gast nach 5 Sekunden erneut, dann wachsend bis 60. Sonst zeigt der Bereich „bereit, noch kein Rechner gekoppelt“. Zu jedem anwesenden steuerbaren Rechner baut der Gast eine Sitzung auf. Der Gastgeber nimmt nur an, wenn Freigabe und Kopplung stimmen, und sagt sonst verschlüsselt „nicht freigegeben“ bzw. lehnt einen Unbekannten ab.
   - Der erste Austausch nennt Protokollversion samt ältester verstandener, THub-Version, Name und Fähigkeiten. Unverträgliche Versionen enden mit „Update nötig“ und dem Rechner, der es braucht. Unbekannte Nachrichten und Felder übergeht jede Seite. Fähigkeiten nennt die erste Fassung noch keine; der Weg ist mit einer erfundenen geprüft.
   - Zustand eines steuerbaren Rechners: erreichbar, nicht erreichbar, nicht freigegeben, Update nötig, nicht mehr gekoppelt.
8. **Name dieses Rechners:** Vorgabe ist der Windows-Name; änderbar (getrimmt, nicht leer, höchstens 40 Zeichen). Verbundene Rechner bekommen den neuen sofort, andere bei der nächsten Sitzung.
9. **Trennen:** Freigabe aus trennt alle Gäste, Entfernen einer Kopplung trennt diesen sofort; beides am Gastgeber und ohne Mitwirkung der anderen Seite. Beim Gast zeigt der entfernte Rechner „nicht mehr gekoppelt“; das ist nur Anzeige und löscht nichts, weil der Gast die Meldung nicht prüfen kann.
   - „Vermittler vergessen“ (Ticket 62) trennt jetzt auch alle Sitzungen, löscht beide Listen und schaltet die Freigabe aus; die Rückfrage nennt das. Dasselbe gilt überall, wo ein Rechner den Vermittler wechselt.
10. **Symbol der Freigabe** rechts in der Titelleiste neben dem Wachhalten, nur bei eingeschalteter Freigabe, hervorgehoben mit verbundenem Gast; Menü mit den verbundenen Rechnern, „Freigabe ausschalten“, „Einstellungen …“.
11. **Bereich „Fernsteuerung“:** Name, Freigabe, beide Listen mit „zuletzt verbunden am …“ bzw. Zustand, „Rechner koppeln“, „Mit Code koppeln“, „Entfernen“ mit Rückfrage.
12. **Test-Gerüst für Teststelle 1:** zwei Rechner (Workspace-Kern mit nachgemachten Ports und echter Fernsteuerung) an den echten Regeln des Vermittlers im Arbeitsspeicher, mit steuerbarer Uhr und einer Verbindung, die sich auf jeder der beiden Strecken (Gastgeber–Vermittler, Vermittler–Gast) trennen, verzögern, stauen und ohne Schliessen verstummen lässt. Die Tickets 65 bis 71 bauen darauf.
13. **Doku:** `docs/entwicklung.md` (Module, Test-Gerüst, zwei Test-Apps nebeneinander).

## Akzeptanzkriterien

- [x] Verschlüsselung gegen veröffentlichte Testvektoren; verändertes, wiederholtes, ausgelassenes und vertauschtes Paket der eigenen Sitzung beendet sie; Pakete einer alten Sitzung und einer zweiten in der Gegenrichtung stören nicht; wiederholte erste Nachricht ersetzt keine bestehende Sitzung; Inhalt von 1 MB in einem Paket; falscher Schlüssel kommt nie zustande.
- [x] Tests mit zwei Rechnern:
  - gleiche Prüfzahl, Erlauben, Ablehnen, Abbrechen auf jeder Seite; beide bestätigen, in beliebiger Reihenfolge; ein Abbruch oder ein Scheitern des Speicherns nach „Erlauben“ lässt keine einseitige Kopplung zurück;
  - falscher Code, zwanzig falsche, abgelaufen, zweites Mal derselbe Code, zweiter Teilnehmer, neuer Raum ersetzt den alten;
  - ein Vermittler, der beiden Seiten eigene Schlüssel unterschiebt, ergibt verschiedene Prüfzahlen; dieselben Rechner ergeben bei jedem Versuch eine andere; eine Aufdeckung, die nicht zur Festlegung passt, bricht ab;
  - ein Vermittler, der dem Gast einen eigenen Gastgeber unterschiebt und sofort „Erlauben“ schickt, führt ohne Klick des Gasts nie zu einer gespeicherten Kopplung;
  - vor „Erlauben“ verlässt weder Name noch Zugangsschlüssel den zu steuernden Rechner, und nichts ist gespeichert;
  - nur die bestätigte Richtung gilt; die Gegenrichtung nach eigenem Koppeln;
  - Neustart beider Seiten, danach von selbst wieder verbunden;
  - Freigabe aus → beim Gast „nicht freigegeben“, auch wenn der Gastgeber selbst niemanden steuern kann; wieder ein → „erreichbar“, ohne dass sich jemand neu verbindet; Entfernen auf jeder Seite, unbekannter Schlüssel, „Vermittler vergessen“;
  - ein Rechner verstummt, ohne sich zu schliessen: nach spätestens fünf Minuten „nicht erreichbar“;
  - drei Rechner, einer steuerbar von zwei;
  - ältere verträgliche und unverträgliche Protokollversion, unbekannte Nachricht;
  - geänderter Name kommt an.
- [x] `npm run test:relay`: Raum öffnen, beitreten, Ablauf, falsche Codes, auch nach dem Ruhen; ohne Zugangsschlüssel ist nur das Beitreten möglich, und eine solche Verbindung erreicht keinen Rechner ausserhalb des Raums.
- [x] Speicher: keine Geheimnisse im Klartext, unlesbare Geheimnisse → Kopplungen gelten als verloren, mit Erklärung.
- [x] Markup: Dialoge aus der Skizze, Dialog zur Freigabe, beide Listen in jedem Zustand, Symbol aus, an, verbunden.
- [x] Zwei Test-Apps mit eigenem Datenordner und `relay:dev` über CDP: koppeln, Zahlen gleich, „erreichbar“; eine beenden → „nicht erreichbar“; neu starten → „erreichbar“; Freigabe aus → „nicht freigegeben“. Bildschirmfotos hell und dunkel.
- [x] Die bisherigen Tests laufen weiter. Typecheck, `npm test`, `npm run test:relay` und der Build sind grün.

## Abnahme von Hand

Koppeln zweier echter Rechner steht in Ticket 72.

## Hinweise

- **Ausserhalb dieses Tickets:** Umschalter (65), Steuerung (67), Wachhalten durch die Freigabe und Rückfrage beim Schliessen (70); Text des Deinstallers (72).
- **Kein eigenes Verfahren:** Noise genau nach der [Spezifikation](https://noiseprotocol.org/noise.html) umsetzen. Beim Koppeln kennen sich die Schlüssel noch nicht; dort gilt der Austausch mit Festlegung und Prüfzahl. Beides im Kopf des Moduls kurz erklären und im Review ausdrücklich prüfen lassen.
- Der Code ist kein Schutz gegen den Vermittler, er sieht seinen Hash. Dagegen schützt die Prüfzahl, und sie nur mit dem frischen Zufall: Sonst fände ein Vermittler, der die dauerhaften Schlüssel kennt, in Minuten eigene mit derselben sechsstelligen Zahl.
- Fundstellen: `src/main/workspace/ports.ts` (Autostart für „Mit Windows starten“), `src/renderer/popup/Dialog.tsx`, `src/renderer/settings/AccountSettings.tsx` (Umbenennen, Listen, Rückfragen), Titelleiste in `src/renderer/tabs/TabBar.tsx`, Gerüst `test/support/harness.ts`.

## Hinweise aus der Umsetzung

- **Aufbau** (Einzelheiten in `docs/entwicklung.md`, Abschnitt „Fernsteuerung“):
  - Vermittler: `src/relay/rooms.ts` (Räume, rein) neben `rules.ts`, das dafür nur `liveSockets` bekam; `worker.ts` verdrahtet `/join`, den Text der Rechner und den Alarm am früheren von Suche nach Verschwundenen und Ablauf des Raums; `protocol.ts` hat die Konstanten und Leser der Räume.
  - THub, alles ohne Electron in `src/main/remote/`: `noise.ts` (Noise KK), `session.ts` (Pakete und Sitzung), `pairingCrypto.ts` (Code, Festlegung, Prüfzahl), `pairing.ts` (Ablauf des Koppelns), `machines.ts` (Name, Freigabe, Listen, Sitzungen). `remoteControl.ts` erzeugt `Machines` und reicht Anwesenheit, Pakete und Meldungen zum Raum weiter; dazu die Bedingung für die Verbindung.
  - Oberfläche in eigenen Dateien: `RemoteMachines.tsx` und `machinesText.ts` unter dem bisherigen Bereich, `SharingButton.tsx` in der Titelleiste, `remote.css`; Typen in `src/shared/remoteMachines.ts`. An bestehenden Dateien nur wenige Zeilen (`RemoteSettings.tsx`, `SettingsDialog.tsx`, `TabBar.tsx`, `App.tsx`, `main.tsx`, `main.ts`, `remote.ts`, `remoteText.ts`), damit Ticket 63 daneben wenig stört.
  - `RemoteControl.view()` bleibt Adresse und Zustand; die Kanäle zur Oberfläche liefern `fullView()` mit `machines`.
- **Protokoll:**
  - Raum: Der zu steuernde Rechner schickt `room` (`open` mit dem Hash des Codes, `close`, `send`) als Text über seine angemeldete Verbindung und bekommt `room` (`opened`, `joined`, `data`, `left`, `closed` mit `expired`, `replaced` oder `wrongCodes`). Der andere tritt über `/join` mit `x-thub-room` bei; die erste Nachricht an ihn ist `join` (ok oder `noRoom`, `wrongCode`, `used`). Close-Codes 4010 (Raum zu) und 4011 (zu gross). Hash des Codes: SHA-256 über „THub Koppeln Code 1“ und den Code.
  - Koppeln: `commit`, `keys`, `reveal`, `noise` (Handshake KK mit dem Hash des Austauschs im Prologue, danach `allow` bzw. `reject` und `saved`), `cancel`. Die Prüfzahl sind 64 Bit aus SHA-256 über den Austausch, modulo eine Million. Seit dem Review bestätigen beide (siehe „Review“): Der Gastgeber wartet nach „Erlauben“ auf `saved`, der Gast speichert erst mit eigener Bestätigung und `allow`.
  - Sitzung: Paket aus Art, Sitzungskennung, Absender und Noise-Nachrichten; Prologue aus Sitzungskennung und den Kennungen von Gast und Gastgeber. Nachrichten `ready`, `welcome`, `name`, `bye`; alles andere geht an die Abonnenten (Tickets 65 bis 71).
  - Die Version des Vermittlers bleibt 1: Die Räume gehören zur ersten Fassung, und ausgeliefert ist noch keine (Ticket 72).
- **Entscheidungen, die das Ticket offenliess:**
  - „unbekannt“ und „freigegeben“ sind Hinweise ohne Verschlüsselung (beim Unbekannten gibt es keinen Schlüssel). Sie stossen nur etwas an: „freigegeben“ einen neuen Aufbau, „unbekannt“ die Anzeige „nicht mehr gekoppelt“, und die nur als Antwort auf den eigenen laufenden Aufbau.
  - Der Gast zeigt „erreichbar“ erst mit `welcome`, das der Gastgeber nach der zweiten gültigen Nachricht schickt; bleibt es aus, baut er nach den üblichen Abständen neu auf. So sind sich beide Seiten einig, wer verbunden ist.
  - Passt ein Paket der eigenen Sitzung nicht, sagt die empfangende Seite es noch mit `bye` (ihr Senden ist unberührt), und der Gast baut nach 5 Sekunden neu auf.
  - Sitzungen enden mit der Verbindung zum Vermittler; nach `hello` bzw. `joined` baut der Gast neu auf, und der Gastgeber verwirft die Sitzung eines Gasts, der neu erscheint.
  - Ohne Vermittler ist der Schalter der Freigabe gesperrt; „Mit Code koppeln“ geht auch ohne, dabei wird der Vermittler eingerichtet. Der zweite Rechner bekommt auch den Namen des Workers, damit Ticket 63 dort aktualisieren kann.
  - Eine andere Adresse als die eingerichtete (verglichen mit der gespeicherten) meldet der Hauptprozess als `needsSwitch`; die Oberfläche fragt dann nach und schickt den Beitritt mit `switchRelay` noch einmal. Erst nach „Erlauben“ wechselt der Vermittler und mit ihm verschwinden die bisherigen Kopplungen.
  - Verlässt man die Einstellungen mitten im Koppeln, bricht es ab. „Ablehnen“ schliesst den Dialog sofort, ebenso Escape bei der Prüfzahl.
  - Lassen sich die Schlüssel nicht lesen, fallen beide Listen und das Schlüsselpaar der Sitzungen weg; der Bereich erklärt das, bis neu gekoppelt wird.
- **Abweichungen:** Drei bestehende Tests sind angepasst, weil dieses Ticket das „vorerst“ aus Ticket 62 ersetzt: Die Tests der Verbindung in `remoteControl.test.ts` und `remoteStore.test.ts` beginnen mit eingeschalteter Freigabe (`sharedStorage()` bzw. eine Datei mit `sharing`), ausser wo es um den leeren Speicher geht; `relayPackage.test.ts` kennt `rooms.ts`. Ihre Erwartungen sind sonst unverändert.
- **Zusammen mit Ticket 63:** Während der Umsetzung kam Ticket 63 auf `fernsteuerung`; dieser Zweig hat es zusammengeführt. Konflikte nur in `remoteControl.ts` (beide Methoden nebeneinander), `RemoteSettings.tsx` (Einrichten über den Rechnern), `main.tsx` (beide CSS-Dateien) und der Doku. Das Gerüst `relaySetupHarness.ts` beginnt wie die Tests aus Ticket 62 mit eingeschalteter Freigabe, sonst stünde die Fernsteuerung nach dem Einrichten auf „bereit, noch kein Rechner gekoppelt“. Inhaltlich passt es zusammen: Einrichten mit anderer Adresse und „Ersetzen“ trennen alle Kopplungen (über `configure` bzw. `forget`), Aktualisieren mit derselben Adresse lässt sie stehen.
- **Gefunden, für das Review und spätere Tickets:**
  - **Der Gast bestätigte nichts.** In der ersten Fassung bestätigte nach Spezifikation nur der zu steuernde Rechner die Prüfzahl; ein Vermittler, der dem Gast gegenüber den Gastgeber spielt, hätte sofort `allow` schicken können. Entschieden und umgesetzt im Review (siehe dort): Beide bestätigen.
  - **`safeStorage` nach hartem Beenden:** In einem neuen Datenordner schreibt Chromium den Schlüssel von `safeStorage` erst nach rund 10 Sekunden in `Local State`. Wird THub vorher hart beendet (Absturz, Task-Manager, Installer), lassen sich danach alle Geheimnisse nicht mehr lesen: neue Kennung, Vermittler und Kopplungen verloren. Gemessen mit der Test-App: hart beendet nach 4 Sekunden verloren, nach 15 Sekunden nicht. Betrifft den Port Geheimnisse aus Ticket 62; eine Lösung gibt es in Electron nicht als Schnittstelle. Als bekannte Grenze in der Spezifikation („Datenmodell“ → „Geheimnisse“) und in `docs/entwicklung.md` festgehalten; kein Code dafür.
- **Prüfungen:** Typecheck, `npm test` (vor dem Zusammenführen 114 Dateien, 2731 Tests; mit Ticket 63 120 Dateien, 2889 Tests; neu `noise`, `session`, `pairingCrypto`, `relayRooms`, `pairing`, `remoteSessions` und `remoteMachines`), `npm run test:relay` (33 bzw. mit Ticket 63 34 Tests, rund 35 Sekunden, die Räume frisch und nach dem Ruhen) und `npm run build`: grün, auch nach dem Zusammenführen. Ein Lauf von `test:relay` unter starker Last scheiterte einmal im Beitritt nach dem Ruhen; die Wartezeit dort ist jetzt grosszügiger, acht weitere Läufe waren grün.
- **Zwei Test-Apps über CDP gegen `relay:dev`** (`THUB_TEST_HIDDEN=1`, eigene Datenordner im Temp-Ordner, zufällige Debug-Ports, `--disable-features=CalculateNativeWinOcclusion`; nur der zu steuernde Rechner mit `THUB_TEST_RELAY`):
  - Vorher „bereit, noch kein Rechner gekoppelt“ bzw. „noch nicht eingerichtet“. Freigabe über den Schalter mit Rückfrage: nach 0,2 s verbunden.
  - „Rechner koppeln“ zeigt Adresse und Code; der Code klein geschrieben am anderen Rechner eingegeben: beide zeigen dieselbe Zahl (in drei Läufen 340 181, 652 250, 087 709), „„Notebook“ möchte diesen Rechner steuern. Steht dort dieselbe Zahl?“. Nach „Erlauben“ sofort „erreichbar“ bzw. „verbunden“, das Symbol der Freigabe hervorgehoben (`share-btn on`).
  - Zuhause hart beendet (nachdem `Local State` den Schlüssel hatte): beim Notebook nach 0,2 s „nicht erreichbar“; neu gestartet: wieder „erreichbar“, bevor die Seite fertig geladen war.
  - „Freigabe ausschalten“ im Menü des Symbols: beim Notebook nach wenigen Millisekunden „nicht freigegeben“, Zuhause bleibt verbunden; wieder eingeschaltet: nach 0,2 s „erreichbar“, ohne neue Verbindung.
  - In beiden `fernsteuerung.json` weder Zugangsschlüssel noch private Schlüssel im Klartext; `state.json` ohne Fernsteuerung.
  - Derselbe Ablauf noch einmal mit Ticket 63 zusammengeführt: gleich (hart beendet, „nicht erreichbar“ nach 1,0 s).
  - Bildschirmfotos hell und dunkel: Freigabe-Dialog, Code, Prüfzahl auf beiden Seiten, gekoppelt, beide Listen in den Zuständen erreichbar, nicht erreichbar, nicht freigegeben, verbunden, Symbol und sein Menü. Sie zeigen keine Pfade mit Benutzernamen (Ordner `C:\`), sind aber nicht eingecheckt.

### Review (2026-12-09)

Das Review (`/code-review`, Stufe high, über `1049add` bis zu diesem Zweig) fand zehn Befunde; alle sind berechtigt und eingearbeitet. Dazu eine Entscheidung des Nutzers.

- **Entscheidung: Beide bestätigen die Prüfzahl.** Der Gast zeigt dieselbe Zahl mit „Zahl stimmt überein“ und „Abbrechen“ und speichert erst, wenn er selbst bestätigt hat und das `allow` des Gastgebers da ist, in beliebiger Reihenfolge. Der Gastgeber gibt Name und Zugangsschlüssel weiterhin erst nach „Erlauben“ heraus, speichert dann und wartet („Warte, bis „Notebook“ die Zahl dort ebenfalls bestätigt …“) auf `saved`. Eingetragen in der Spezifikation („Koppeln“, Schritte 4 und 5, „Schutz“, User Story 14, Testentscheidungen) und oben in Skizze, „Was gebaut wird“ und Kriterien. Test: Ein Vermittler, der dem Gast einen eigenen Gastgeber unterschiebt und sofort `allow` schickt, führt auch nach einer Minute ohne Klick des Gasts zu keiner gespeicherten Kopplung, auch nicht zum Vermittler. Damit ist auch Befund 1 erledigt (Gast speicherte ohne Bestätigung).
- **2, `/join` weckte das Durable Object:** Gewöhnliche Anfragen an `/join` beantwortet der Worker selbst mit „bereit“; ans Durable Object geht nur ein WebSocket-Aufbau mit gültig geformtem Hash. Test in `test:relay`: Nach dem Ruhen drei gewöhnliche Anfragen, und nur die Abfrage des Zustands weckt es. Dass Fremde mit vielen Versuchen Anfragen verbrauchen und einen offenen Raum mit zwanzig falschen Codes schliessen können, steht als bekannte Grenze unter „Schutz“ in der Spezifikation.
- **3, Raum überlebte das Neuverbinden seines Besitzers:** Der Vermittler beendet den Raum (samt Beigetretenem), sobald sich dessen Rechner neu verbindet (`RoomRules.ownerConnected`, im Durable Object vor dem Annehmen); zusätzlich schliesst THub nach `hello` einen Raum, zu dem kein laufendes Koppeln gehört. Tests in den Regeln, in `test:relay` (frisch und nach dem Ruhen) und im Gerüst (alte Verbindung verstummt, neue kommt: Raum weg, der Gast bricht ab, der alte Code gilt nicht mehr).
- **4, Rückfrage vor einem anderen Vermittler beim Start:** verglichen wird mit der gespeicherten Adresse (`file().relay`). Test: Während der Start die Geheimnisse noch liest, ergibt eine andere Adresse die Rückfrage, und die Kopplungen bleiben.
- **5, einseitige Kopplungen nach Abbruch:** Bricht der Gast nach „Erlauben“ ab, scheitert sein Speichern oder endet der Raum vor `saved` (auch mit „Freigabe aus“), nimmt der Gastgeber ihn wieder heraus. Bricht der Gast ab, während er speichert, nimmt er den Gastgeber nicht mehr auf (der Vermittler selbst kann dann schon eingerichtet sein; Kopplungen entstehen keine). Tests für beide Seiten, das Speichern mit angehaltener Verschlüsselung (`FakeSecrets.holdSeal`).
- **6, „abgebrochen“ statt „kein Raum“:** `join()` prüft erst den Raum und führt die Verbindung danach als beigetreten; ein abgelaufener oder verwaister Raum endet also, bevor sie ihr `noRoom` bekommt. Test in den Regeln, mit einer Laufzeit, die an geschlossene Verbindungen nichts mehr schickt.
- **7, toter Zweig für `saved`:** Mit dem Warten nach „Erlauben“ (`waiting`, nicht beendet) läuft er; Kopf und Diagramm in `pairing.ts` beschreiben den neuen Ablauf. Der Test des gewöhnlichen Wegs prüft `waiting`, dann `done` erst nach `saved`, und den geschlossenen Raum.
- **8, Freigabe aus während des Koppelns:** beendet ein laufendes „Rechner koppeln“ (`notShared`), der Raum schliesst, „Erlauben“ danach schickt nichts; war schon erlaubt, kommt der Gast wieder heraus. Test.
- **9, Countdown mit der Uhr des Vermittlers:** Das Ende des Raums rechnet der Hauptprozess mit der Abweichung zur Uhr des Vermittlers (`clockOffset`) auf die eigene um. Test mit einem Vermittler, dessen Uhr zwei Stunden anders geht (`TestNetwork({ skewMs })`).
- **10, Neuverbinden bei anderem Namen:** Verglichen werden nur Adresse und Zugangsschlüssel; ein anderer Name des Workers kommt ohne Neuverbinden in die Datei. Test: Koppeln mit einem zweiten Gastgeber am selben Vermittler, dessen Worker einen Namen hat; nur die Verbindung zum Raum kommt dazu, keine Sitzung endet.
- **Dazu:** Die Beobachtung zu `safeStorage` steht als bekannte Grenze in der Spezifikation („Datenmodell“ → „Geheimnisse“) und in `docs/entwicklung.md` (Port Geheimnisse); kein Code dafür.
- **Prüfungen danach:** Typecheck, `npm test` (120 Dateien, 2902 Tests), `npm run test:relay` (38 Tests, fünfmal grün) und `npm run build`: grün.
- **Zwei Test-Apps über CDP**, wiederholt: dieselbe Zahl (271 953); nach „Erlauben“ wartet Zuhause, beim Notebook ist noch nichts gespeichert (`hosts` leer, `confirmed: false`); nach „Zahl stimmt überein“ gekoppelt und „erreichbar“. Ein zweites Koppeln (dunkel) in umgekehrter Reihenfolge: das Notebook bestätigt zuerst („Bestätigt. Warte, bis der andere Rechner das Koppeln erlaubt“), danach „Erlauben“: gekoppelt, der Eintrag ersetzt. Beenden, Neustart und Freigabe aus wie vorher. Bildschirmfotos des Gasts hell und dunkel (nicht eingecheckt).
