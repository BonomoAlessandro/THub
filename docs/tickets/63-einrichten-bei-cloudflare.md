# 63 – Vermittler bei Cloudflare einrichten

Status: `ready-for-agent` · Typ: AFK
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

- [ ] Tests des Ports mit nachgemachten Antworten nach der Doku: erstes Einrichten; fehlende `workers.dev`-Adresse, anlegbar und abgelehnt; kein, ein und mehrere Konten; Auflisten abgelehnt; Aktualisieren ohne zweite Migration; fremder Vermittler; halb fertiger Vermittler; jeder Fehler mit eigenem Text. Die Anfragen (Pfad, Methode, Teile des Uploads) sind gegen die Doku geprüft.
- [ ] Ein Test lässt jeden Schritt einmal scheitern und sucht den Cloudflare-Schlüssel in allen Ausgaben, Fehlern, Ereignissen und im Datenordner: Er kommt nirgends vor.
- [ ] Das hochgeladene Programm ist genau das aus Ticket 62, geprüft an der gebündelten Datei.
- [ ] Markup: jeder Schritt, jede Auswahl, jeder Fehler, eingerichtet, „aktualisieren“, fremder Vermittler mit Rückfrage.
- [ ] In der Test-App über CDP mit `relay:dev` und vorgegebenen Antworten: einrichten bis „verbunden“; Fehler in jedem Schritt und danach erfolgreich. Bildschirmfotos hell und dunkel.
- [ ] Die bisherigen Tests laufen weiter. Typecheck, `npm test` und der Build sind grün.

## Abnahme von Hand

Das Einrichten in einem echten Cloudflare-Konto steht in Ticket 72.

## Hinweise

- **Ausserhalb dieses Tickets:** Koppeln und Freigabe (64).
- **Prüfbindungen nie setzen (aus Ticket 62):** Das hochgeladene Programm `dist/relay/worker.js` enthält Prüfhaken für Teststelle 3, die nur mit den Bindungen `TEST_HOOKS`, `TEST_SILENT_MS` und `TEST_CHECK_MS` wirken (ohne Anmeldung lesbarer Pfad `/test/state`, nachgestellte Fehler, kürzere Fristen; Kopf von `src/relay/worker.ts`). Das Einrichten und Aktualisieren setzt sie nie, auch nicht im Testmodus. Erlaubt sind nur die Bindung `RELAY` an das Durable Object und das Geheimnis `ACCESS_KEY`. Ein Test prüft das am hochgeladenen Inhalt (Metadaten des Uploads: genau diese zwei Bindungen, keine weiteren).
- Die API von Cloudflare nie aufrufen, auch nicht ohne Schlüssel. Die Doku lesen ist erlaubt und nötig, nicht aus dem Gedächtnis arbeiten: [Hochladen](https://developers.cloudflare.com/workers/configuration/multipart-upload-metadata/), [`workers.dev` pro Worker](https://developers.cloudflare.com/api/resources/workers/subresources/scripts/subresources/subdomain/), [pro Konto](https://developers.cloudflare.com/api/resources/workers/subresources/subdomains/), [Konten](https://developers.cloudflare.com/api/resources/accounts/methods/list/), [Vorlagen-Adresse](https://developers.cloudflare.com/fundamentals/api/how-to/account-owned-token-template/), [Migrationen](https://developers.cloudflare.com/durable-objects/reference/durable-objects-migrations/).
- `migrations` und das neuere `exports` schliessen sich aus, und von `exports` führt kein Weg zurück. Es bleibt bei `migrations`.
- Dieses Ticket kann neben 64 bis 71 laufen; die brauchen nur den Vermittler aus Ticket 62.
- Fundstellen: `src/renderer/settings/AccountSettings.tsx` (Formulare, Rückfragen), `src/main/openLink.ts` (Browser öffnen), die Module aus Ticket 62.
