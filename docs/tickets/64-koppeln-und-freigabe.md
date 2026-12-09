# 64 – Rechner koppeln und freigeben

Status: `ready-for-agent` · Typ: AFK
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
│ „Notebook“ möchte diesen Rechner     │        │ Vergleiche die Zahl mit der auf dem   │
│ steuern. Steht dort dieselbe Zahl?   │        │ anderen Rechner und bestätige dort:   │
│              482 913                 │        │              482 913                  │
│           [Ablehnen]  [Erlauben]     │        │                         [Abbrechen]   │
└──────────────────────────────────────┘        └───────────────────────────────────────┘
```

## Was gebaut wird

1. **Verschlüsselung** (reines Modul, `src/main/remote/`): Noise mit dem Muster KK, X25519, AES-256-GCM und SHA-256, nur mit `node:crypto`. Zählende Nonces. Vorlage samt Testvektoren aus Ticket 59: `spikes/fernsteuerung/vermittler/noise.mjs` und `vektoren-kk.json`.
   - Aussen am Paket stehen eine zufällige Sitzungskennung und die Richtung (wer Gast ist); beides geht über den Prologue in die Schlüssel ein. Pakete einer unbekannten oder alten Sitzung übergeht THub. Ein verändertes, wiederholtes oder vertauschtes der eigenen Sitzung beendet sie.
   - Ein Paket enthält beliebig viele Noise-Nachrichten zu höchstens 65'535 Bytes hintereinander, zusammen höchstens 4 MiB.
   - Der Gastgeber zählt einen Gast erst nach dessen zweiter gültiger Nachricht als verbunden und ersetzt erst dann eine bestehende Sitzung; die erste lässt sich wiederholen.
2. **Identität:** zum Ed25519-Paar aus Ticket 62 ein dauerhaftes X25519-Paar für die Sitzungen, erzeugt beim ersten Gebrauch, privater Teil über den Port Geheimnisse. Beim Koppeln werden beide öffentlichen Schlüssel ausgetauscht.
3. **Raum beim Vermittler:** höchstens einer offen, zehn Minuten, ein Teilnehmer, der Code gilt einmal, nach zwanzig falschen zu. Beitreten geht ohne Zugangsschlüssel, über einen eigenen Pfad: Eine solche Verbindung erreicht nur den offenen Raum, mit Nachrichten bis 4 KB, sieht keine Anwesenheit und endet mit dem Raum. Der Raum steht im Speicher des Durable Object, nicht im Arbeitsspeicher, und läuft ab, ohne das Ruhen zu verhindern.
4. **Koppeln** nach den fünf Schritten der Spezifikation: 32 frische Zufallsbytes je Seite, Festlegen auf Schlüssel und Zufall mit einem Hash vor dem Austausch, Prüfen der Aufdeckung, sechsstellige Prüfzahl aus dem ganzen Austausch, „Erlauben“ oder „Ablehnen“ am zu steuernden Rechner, danach Name und Zugangsschlüssel über den verschlüsselten Weg. Erst dann speichern beide. Der zweite Rechner ist damit auch mit dem Vermittler eingerichtet.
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

- [ ] Verschlüsselung gegen veröffentlichte Testvektoren; verändertes, wiederholtes, ausgelassenes und vertauschtes Paket der eigenen Sitzung beendet sie; Pakete einer alten Sitzung und einer zweiten in der Gegenrichtung stören nicht; wiederholte erste Nachricht ersetzt keine bestehende Sitzung; Inhalt von 1 MB in einem Paket; falscher Schlüssel kommt nie zustande.
- [ ] Tests mit zwei Rechnern:
  - gleiche Prüfzahl, Erlauben, Ablehnen, Abbrechen auf jeder Seite;
  - falscher Code, zwanzig falsche, abgelaufen, zweites Mal derselbe Code, zweiter Teilnehmer, neuer Raum ersetzt den alten;
  - ein Vermittler, der beiden Seiten eigene Schlüssel unterschiebt, ergibt verschiedene Prüfzahlen; dieselben Rechner ergeben bei jedem Versuch eine andere; eine Aufdeckung, die nicht zur Festlegung passt, bricht ab;
  - vor „Erlauben“ verlässt weder Name noch Zugangsschlüssel den zu steuernden Rechner, und nichts ist gespeichert;
  - nur die bestätigte Richtung gilt; die Gegenrichtung nach eigenem Koppeln;
  - Neustart beider Seiten, danach von selbst wieder verbunden;
  - Freigabe aus → beim Gast „nicht freigegeben“, auch wenn der Gastgeber selbst niemanden steuern kann; wieder ein → „erreichbar“, ohne dass sich jemand neu verbindet; Entfernen auf jeder Seite, unbekannter Schlüssel, „Vermittler vergessen“;
  - ein Rechner verstummt, ohne sich zu schliessen: nach spätestens fünf Minuten „nicht erreichbar“;
  - drei Rechner, einer steuerbar von zwei;
  - ältere verträgliche und unverträgliche Protokollversion, unbekannte Nachricht;
  - geänderter Name kommt an.
- [ ] `npm run test:relay`: Raum öffnen, beitreten, Ablauf, falsche Codes, auch nach dem Ruhen; ohne Zugangsschlüssel ist nur das Beitreten möglich, und eine solche Verbindung erreicht keinen Rechner ausserhalb des Raums.
- [ ] Speicher: keine Geheimnisse im Klartext, unlesbare Geheimnisse → Kopplungen gelten als verloren, mit Erklärung.
- [ ] Markup: Dialoge aus der Skizze, Dialog zur Freigabe, beide Listen in jedem Zustand, Symbol aus, an, verbunden.
- [ ] Zwei Test-Apps mit eigenem Datenordner und `relay:dev` über CDP: koppeln, Zahlen gleich, „erreichbar“; eine beenden → „nicht erreichbar“; neu starten → „erreichbar“; Freigabe aus → „nicht freigegeben“. Bildschirmfotos hell und dunkel.
- [ ] Die bisherigen Tests laufen weiter. Typecheck, `npm test`, `npm run test:relay` und der Build sind grün.

## Abnahme von Hand

Koppeln zweier echter Rechner steht in Ticket 72.

## Hinweise

- **Ausserhalb dieses Tickets:** Umschalter (65), Steuerung (67), Wachhalten durch die Freigabe und Rückfrage beim Schliessen (70); Text des Deinstallers (72).
- **Kein eigenes Verfahren:** Noise genau nach der [Spezifikation](https://noiseprotocol.org/noise.html) umsetzen. Beim Koppeln kennen sich die Schlüssel noch nicht; dort gilt der Austausch mit Festlegung und Prüfzahl. Beides im Kopf des Moduls kurz erklären und im Review ausdrücklich prüfen lassen.
- Der Code ist kein Schutz gegen den Vermittler, er sieht seinen Hash. Dagegen schützt die Prüfzahl, und sie nur mit dem frischen Zufall: Sonst fände ein Vermittler, der die dauerhaften Schlüssel kennt, in Minuten eigene mit derselben sechsstelligen Zahl.
- Fundstellen: `src/main/workspace/ports.ts` (Autostart für „Mit Windows starten“), `src/renderer/popup/Dialog.tsx`, `src/renderer/settings/AccountSettings.tsx` (Umbenennen, Listen, Rückfragen), Titelleiste in `src/renderer/tabs/TabBar.tsx`, Gerüst `test/support/harness.ts`.
