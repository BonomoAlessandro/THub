# 49 – API-Fehler von Claude als Fehler-Hinweis

Status: `ready-for-agent` · Typ: AFK
Blockiert durch: –
Herkunft: Wunsch des Nutzers am 2026-12-01. Bricht eine Antwort von Claude mit „● API Error: Connection lost mid-response. The response above may be incomplete.“ ab, soll THub das erkennen und einen Fehler-Hinweis zeigen.
Spezifikation: [termhub-v2.md](../specs/termhub-v2.md), neue User Stories ab 110, Abschnitte „Status am Tab“, „Hinweise im Fenster“ und „Claude-Status: Zustandsautomat pro Tab“

## Ziel

Heute meldet THub nach einem abgebrochenen Turn „fertig“ (grün), als wäre die Antwort vollständig. Der Nutzer arbeitet dann womöglich mit einer halben Antwort weiter oder merkt den Abbruch in einem Tab im Hintergrund gar nicht.

Künftig erkennt THub den Abbruch und zeigt statt „fertig“ einen **Fehler-Hinweis** im Fenster, rot markiert. Der Tab zeigt dazu einen roten Punkt.

```
                                   ┌──────────────────────────────────────────────┐
                                   │ API-Fehler · api                           × │
                                   │ Verbindung während der Antwort verloren.     │
                                   │ Die Antwort ist eventuell unvollständig.     │
                                   └──────────────────────────────────────────────┘
```

## Entscheidung

Der Nutzer hat am 2026-12-01 bestätigt:

- **Alle API-Fehler, die eine Antwort beenden,** nicht nur der Verbindungsabbruch, etwa Überlastung, Limit erreicht oder Anmeldung abgelaufen. Der Weg zum Erkennen ist derselbe; der Hinweis nennt die Art des Fehlers.
- **Fehler-Hinweis im Fenster,** keine Windows-Benachrichtigung. THub 2 schliesst Windows-Benachrichtigungen für den Claude-Status aus (User Story 55).
- **Verhalten wie „Wartet auf dich“:** Der Hinweis bleibt stehen, bis der Nutzer den Tab öffnet, den Hinweis schliesst oder Claude dort wieder arbeitet. Er kommt unter denselben Bedingungen wie „wartet“ und „fertig“, also nur für einen Tab, den der Nutzer gerade nicht sieht, und nicht bei ausgeschalteten „Hinweisen im Fenster“.
- **Roter Punkt am Tab** statt des grünen „fertig“. Er verschwindet wie der grüne, sobald der Nutzer den Tab öffnet.

## Was gebaut wird

1. **Zuerst messen** mit dem installierten Claude Code (Version notieren), Befunde in `docs/spikes/claude-hooks.md` in einem neuen Abschnitt „API-Fehler (Ticket 49)“, redigierte Beispiele unter `spikes/claude-hooks/samples/`:
   - **Aufbau ohne echte API:**
     - Wie die Messungen zu den Tickets 10 bis 13, 37 und 38: eigener Empfänger für die Hooks, Hook-Datei per `--settings`, `claude.exe` in node-pty, Arbeitsordner im Temp-Ordner.
     - Dazu wie in Ticket 35 ein eigenes `CLAUDE_CONFIG_DIR` mit Platzhalter-Schlüssel und `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1`.
     - `ANTHROPIC_BASE_URL` zeigt aber auf einen **eigenen nachgemachten API-Server** auf `127.0.0.1`. Er spricht genug von der Messages-API mit Streaming (SSE), dass Claude eine Antwort beginnt.
     - Weil keine Anfrage die echte API erreicht, darf hier Enter gedrückt werden; es entstehen keine Kosten.
   - **Fälle:**
     - Die Antwort beginnt (`message_start`, einige `content_block_delta`), dann schliesst der Server die Verbindung hart. Erwartet wird „API Error: Connection lost mid-response“.
     - Antworten mit 500, 529 (überlastet), 429 (Limit) und 401.
   - **Zu klären je Fall:**
     - Welcher Text erscheint im Terminal?
     - Versucht Claude es selbst erneut, wie oft und wie lange? Endet der Turn erst danach? Lassen sich die Wiederholungen für die Messung abkürzen?
     - Welcher Hook kommt: `StopFailure` mit welchen Feldern (`error`, `error_details`, `last_assistant_message`)? Oder nur `Stop`, oder keiner?
     - Was steht im Transkript (etwa `isApiErrorMessage`)?
     - Wie verhalten sich Agenten im Hintergrund dabei?
2. **Erkennen** nach dem Befund, in dieser Reihenfolge der Vorliebe:
   1. über `StopFailure`. Das Ereignis ist schon in der Hook-Datei registriert und wirkt heute wie `Stop` (`src/main/workspace/tabStatus.ts`).
   2. über ein Feld in `Stop`, das den Fehler zeigt.
   3. als letzte Rückfallebene über die Ausgabe des Terminals: die Zeile „API Error:“ von Claude, nur in Claude-Tabs und nur nach einem Turn. Diese Ebene nur nehmen, wenn 1 und 2 den Verbindungsabbruch nicht erkennen, und dann im Ticket begründen.
   - Gelingt eine Wiederholung durch Claude, gibt es keinen Fehler.
3. **Workspace-Kern**, als reine Regeln mit Tests:
   - Ein Turn, der mit einem API-Fehler endet, ergibt am Tab den Zustand **„Fehler“** statt „fertig“.
     - Mit der Art des Fehlers (Verbindungsabbruch, Überlastung, Limit, Anmeldung, Sonstiges) und Claudes Text.
     - Wie „fertig“ wartet er auf Agenten im Hintergrund (Ticket 37) und gilt erst, wenn keiner mehr läuft.
   - **Neuer Hinweis `claudeError`** für den Tab, als Fehler markiert wie `keepAwakeError`, ohne Countdown. Er ersetzt den „fertig“-Hinweis dieses Turns.
   - **Er verschwindet**, wenn der Nutzer den Tab öffnet, ihn schliesst oder mit `×` wegklickt, oder wenn Claude dort wieder arbeitet (`UserPromptSubmit`).
   - **Der rote Punkt** verschwindet wie der grüne beim Öffnen des Tabs.
   - **Offene Punkte** (Ticket 22) gibt es nach einem Fehler wie bisher nicht.
4. **Oberfläche:**
   - **Hinweis:** rot markiert wie der Fehler des Wachhaltens.
     - Titel „API-Fehler · <Tab>“, darunter ein deutscher Text je Art. Beim Verbindungsabbruch: „Verbindung während der Antwort verloren. Die Antwort ist eventuell unvollständig.“ Bei unbekannter Art Claudes Text.
     - Ein Klick zeigt den Tab.
   - **Tab:** ein roter Punkt mit dem Tooltip „API-Fehler: …“.
   - **Gruppen-Tab:** Er zeigt den Fehler wie andere Zustände nach den Regeln aus Ticket 40, also am gewählten Tab bzw. als Punkt am Pfeil.
   - Die Lage im Stapel der Hinweise gilt wie für die übrigen Hinweise (Tickets 32, 35 und 38).
5. **Doku:**
   - Spezifikation:
     - neue User Stories ab 110;
     - Zustand „Fehler“ im Zustandsautomaten;
     - Hinweis in „Hinweise im Fenster“.
   - Handbuch: Status am Tab, Hinweise.
   - `docs/entwicklung.md`: wie man den Fehler in der Test-App auslöst.
   - Changelog.

## Akzeptanzkriterien

- [ ] Die Befunde der Messung stehen in `docs/spikes/claude-hooks.md`, mit Version und redigierten Beispielen der Hooks für den Verbindungsabbruch und mindestens einen weiteren Fehler.
- [ ] Kern-Tests (`test/workspace/`) mit den Beispielen aus der Messung:
  - Verbindungsabbruch ergibt „Fehler“ und den Hinweis `claudeError` statt „fertig“;
  - jede Art von Fehler ergibt ihren Text, eine unbekannte Art Claudes Text;
  - mit Agenten im Hintergrund kommt der Fehler erst nach dem letzten Agenten;
  - der Hinweis verschwindet beim Öffnen des Tabs, mit `×` und mit `UserPromptSubmit`;
  - keine Hinweise bei ausgeschalteten „Hinweisen im Fenster“, der rote Punkt bleibt;
  - kein Fehler, wenn der Turn normal endet; der bisherige Test „StopFailure wirkt wie Stop“ ist angepasst.
- [ ] Tests der Anzeige (`test/renderer/`, Markup): Hinweis `claudeError` für jede Art, roter Punkt mit Tooltip, Gruppen-Tab mit Fehler am gewählten Tab und als Punkt am Pfeil.
- [ ] In der Test-App über CDP auf der eigenen Seite:
  - Eine Meldung `StopFailure` (oder der gemessene Weg) an die Schnittstelle der Test-App, für einen Tab im Hintergrund, ergibt den roten Hinweis und den roten Punkt.
  - Ein Klick auf den Hinweis zeigt den Tab, und Punkt und Hinweis verschwinden.
  - Bildschirmfotos hell und dunkel per `PrintWindow`.
- [ ] Echtes Claude Code in einem Tab der Test-App, mit dem nachgemachten API-Server aus der Messung, über den Starter gestartet: Ein Verbindungsabbruch mitten in der Antwort ergibt in THub den Fehler-Hinweis.
- [ ] Die bisherigen Tests laufen weiter, auch Status, Gruppen-Status, offene Punkte und Lage der Hinweise.
- [ ] Spezifikation, Handbuch, `docs/entwicklung.md` und Changelog beschreiben das Verhalten.
- [ ] Typecheck, `npm test` und der Build sind grün.

## Abnahme von Hand

Ein echter Verbindungsabbruch lässt sich schlecht herbeiführen. Abgenommen wird, sobald er im Alltag vorkommt, sonst mit dem nachgemachten API-Server aus der Messung.

- [ ] Ein abgebrochener Turn in einem Tab im Hintergrund: roter Hinweis „API-Fehler“ mit dem Namen des Tabs und roter Punkt am Tab, kein grünes „fertig“.
- [ ] Klick auf den Hinweis: Der Tab erscheint, Punkt und Hinweis verschwinden.
- [ ] Eine neue Eingabe in diesem Tab lässt einen stehenden Hinweis verschwinden.
- [ ] Aussehen hell und dunkel.

## Hinweise

- **Ausserhalb dieses Tickets:**
  - Windows-Benachrichtigungen für Claude-Fehler;
  - die abgebrochene Antwort selbst wiederholen.
- Arbeitet ein anderes Ticket gleichzeitig an Hinweisen oder am Status im Kern (etwa Ticket 47), nacheinander zusammenführen.
- Die Spielregeln aus [`README.md`](README.md) gelten, besonders: geerbte `THUB_*` entfernen, den Testmodus verwenden, nie Meldungen an die echte App schicken.
- Der nachgemachte API-Server ist nur für die Messung und die Prüfung da. Er gehört nach `spikes/`, nicht nach `src/`.
- Für jeden Start von Claude und der App eine harte Zeitgrenze setzen.
- Fundstellen:
  - Status-Regeln: `src/main/workspace/tabStatus.ts` (`StopFailure`), Fakten aus den Hooks: `src/main/workspace/claude.ts`;
  - Hinweise im Kern: `src/main/workspace/toasts.ts`, `ToastSnapshot` in `src/shared/types.ts`;
  - Hinweise in der Oberfläche: `src/renderer/toasts/`, Fehler-Hinweis als Vorbild: `keepAwakeErrorText.ts`;
  - Gruppen-Status: `test/workspace/groupStatus.test.ts`;
  - bestehende Tests: `test/workspace/claudeStatus.test.ts` („StopFailure wirkt wie Stop“), `test/workspace/openPointsToasts.test.ts`;
  - Aufbau mit echtem Claude in der Test-App: `docs/entwicklung.md`, Abschnitt „Testmodus“.
