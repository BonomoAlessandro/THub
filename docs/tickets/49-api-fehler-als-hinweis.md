# 49 – API-Fehler von Claude als Fehler-Hinweis

Status: `erledigt` (2026-12-03, Abnahme von Hand siehe `docs/abnahme.md`) · Typ: AFK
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

- [x] Die Befunde der Messung stehen in `docs/spikes/claude-hooks.md`, mit Version und redigierten Beispielen der Hooks für den Verbindungsabbruch und mindestens einen weiteren Fehler.
- [x] Kern-Tests (`test/workspace/`) mit den Beispielen aus der Messung:
  - Verbindungsabbruch ergibt „Fehler“ und den Hinweis `claudeError` statt „fertig“;
  - jede Art von Fehler ergibt ihren Text, eine unbekannte Art Claudes Text;
  - mit Agenten im Hintergrund kommt der Fehler erst nach dem letzten Agenten;
  - der Hinweis verschwindet beim Öffnen des Tabs, mit `×` und mit `UserPromptSubmit`;
  - keine Hinweise bei ausgeschalteten „Hinweisen im Fenster“, der rote Punkt bleibt;
  - kein Fehler, wenn der Turn normal endet; der bisherige Test „StopFailure wirkt wie Stop“ ist angepasst.
- [x] Tests der Anzeige (`test/renderer/`, Markup): Hinweis `claudeError` für jede Art, roter Punkt mit Tooltip, Gruppen-Tab mit Fehler am gewählten Tab und als Punkt am Pfeil.
- [x] In der Test-App über CDP auf der eigenen Seite:
  - Eine Meldung `StopFailure` (oder der gemessene Weg) an die Schnittstelle der Test-App, für einen Tab im Hintergrund, ergibt den roten Hinweis und den roten Punkt.
  - Ein Klick auf den Hinweis zeigt den Tab, und Punkt und Hinweis verschwinden.
  - Bildschirmfotos hell und dunkel per `PrintWindow`.
- [x] Echtes Claude Code in einem Tab der Test-App, mit dem nachgemachten API-Server aus der Messung, über den Starter gestartet: Ein Verbindungsabbruch mitten in der Antwort ergibt in THub den Fehler-Hinweis.
- [x] Die bisherigen Tests laufen weiter, auch Status, Gruppen-Status, offene Punkte und Lage der Hinweise.
- [x] Spezifikation, Handbuch, `docs/entwicklung.md` und Changelog beschreiben das Verhalten (den Changelog ergänzt der Koordinator beim Zusammenführen).
- [x] Typecheck, `npm test` und der Build sind grün.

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

## Hinweise aus der Umsetzung

- **Messung** (Claude Code 2.1.335, Befunde in `docs/spikes/claude-hooks.md`, „API-Fehler (Ticket 49)“, Skript `spikes/claude-hooks/api-fehler.mjs`, Abläufe in `befunde-api-fehler.json`, Beispiele `samples/StopFailure-*.json` und `samples/Stop-nach-wiederholung.json`):
  - In jedem Fehlerfall kommt **`StopFailure` statt `Stop`**, mit `error` und `last_assistant_message` (Claudes Fehlertext wie im Terminal), ohne `background_tasks`; `error_details` kam nie.
  - **Verbindungsabbruch mitten in der Antwort** (ein Inhaltsblock war ganz da, dann RST oder FIN): keine Wiederholung, `StopFailure` sofort mit `error: "server_error"` und „API Error: Connection lost mid-response. The response above may be incomplete.“ Bricht die Verbindung ab, bevor ein Block fertig ist, wiederholt Claude wie bei 500.
  - **500, 529, 429, 401:** Claude versucht es selbst erneut, standardmässig zehnmal über rund 3 Minuten (500: 182,8 s, 529: 187,1 s); `CLAUDE_CODE_MAX_RETRIES=2` kürzt auf rund 2 s. `error`: 500 und 529 `server_error`, 429 `rate_limit`, 401 `authentication_failed`. Gelingt eine Wiederholung, kommt nur `Stop`.
  - **Agent im Hintergrund:** `StopFailure`, während der Agent weiterrechnet; an seinem Ende `SubagentStop` und die Meldung `<task-notification>`, mit der Claude weiterarbeitet.
- **Erkannt wird über `StopFailure`** (erste Wahl des Tickets). Ein Feld in `Stop` und die Ausgabe des Terminals braucht es nicht.
- **Abweichungen und Festlegungen:**
  - **Art aus `error` und Text:** Weil Verbindungsabbruch, 500 und 529 alle `server_error` melden, entscheidet bei `server_error` und den übrigen Werten Claudes Text (Regeln in `claudeError.ts`). 500 und andere unbekannte Fälle sind „Sonstiges“ und zeigen Claudes Text ohne „API Error:“.
  - **Zwei Texte beim Verbindungsabbruch:** mitten in der Antwort der Text aus dem Ticket; kam noch nichts („Connection dropped …“, „Connection to the API was lost …“), „Verbindung zur API verloren, bevor eine Antwort kam. Die Nachricht nochmals senden.“ Unterschieden an Claudes Text („mid-response“, „may be incomplete“). Texte der übrigen Arten: „Die API ist überlastet. Die Nachricht später nochmals senden.“, „Ein Limit ist erreicht. Weiter geht es, sobald es zurückgesetzt ist.“, „Die Anmeldung ist abgelaufen oder ungültig. Claude neu anmelden, etwa mit /login.“
  - **„Zum Tab wechseln →“:** Der Hinweis hat unter den beiden Zeilen dieselbe dezente Zeile wie „wartet“ und „fertig“, weil ein Klick den Tab zeigt; die Skizze im Ticket zeigt sie nicht.
  - **Roter Punkt bei `UserPromptSubmit`:** Arbeitet Claude wieder, verschwindet mit dem Hinweis auch der Fehler am Tab (er ist überholt); endet die neue Antwort normal, wird der Tab grün. `×` lässt den roten Punkt stehen, wie den grünen.
  - **Gruppen-Tab:** Am Pfeil gilt orange vor rot vor grün; der Tooltip nennt „<Tab> hat einen API-Fehler“, der Pfeil „ein anderer Tab hat einen API-Fehler“. Hat der gewählte Tab den Fehler, nennt der Tooltip der Gruppe die Art wie der des Tabs.
  - **Tooltip am Tab:** „API-Fehler: <Grund ohne Punkt>“; Claudes eigener Text wird nach 120 Zeichen gekürzt.
  - **Ende von Claude:** Mit der Claude-Zuordnung entfällt der rote Punkt wie der grüne; ein stehender Hinweis bleibt bis zum Anzeigen, `×` oder Schliessen.
  - **Kein Speichern:** Der Fehler ist wie „fertig“ Laufzeit; nach einem Neustart ist er weg. Keine neue Schema-Version.
  - **Agenten:** Wie gemessen arbeitet Claude nach dem Ende des Agenten mit dessen Meldung weiter (`UserPromptSubmit`); damit ist der Fehler überholt, und das nächste Ende entscheidet. Bleibt die Meldung aus, kommt der Fehler nach der Frist von 3 Sekunden (Ticket 37).
  - **Messung mit Agent im Modus „manual“:** Im Modus „auto“ prüft ein Dienst der echten API jeden Werkzeugaufruf; hinter dem nachgemachten Server fragt Claude dann nach. Der Arbeitsordner steht in der eigenen Konfiguration in Kurz- und Langform (8.3), weil Claude aus einer Shell der Test-App die lange meldet.
  - **Nachgemachter API-Server** für die Prüfung mit echtem Claude: `node spikes/claude-hooks/api-fehler.mjs server <szenario>` (nur in `spikes/`), Angaben in `%TEMP%\thub-spike-api-fehler\server.json`.
  - **Changelog:** ergänzt der Koordinator beim Zusammenführen.
- **Vertrag:**
  - **Gemeinsam** (`src/shared/types.ts`): `TabStatus` mit `'error'` (Vorrang nach „arbeitet“, vor „fertig“), `ClaudeErrorKind` (`connection`, `overloaded`, `rateLimit`, `auth`, `other`), `ClaudeError` (`kind`, `message`), `TabSnapshot.error` (nur bei `status: 'error'`), `GroupDot` mit `'error'`, `ToastKind` `'claudeError'` und `ToastSnapshot` `{ kind: 'claudeError'; tabId; error }`.
  - **Kern:** `claudeError(error, message, details?)` in `src/main/workspace/claudeError.ts`; `HookFacts.error` und `HookFacts.errorDetails` (`readHook`); `ClaudeStatus.failure` und `ClaudeStatusStep.failure` (`statusAfterHook`, `statusAfterAgentReportsDue`); `StatusFacts.failed`; `STATUS_TOASTS` mit `'claudeError'`, `ToastBoard.show(tabId, 'claudeError', error)`; `groupDisplay` mit dem Punkt `'error'`. Im Workspace-Kern die Laufzeit `failed` pro Tab und die privaten `notifyEnd`, `markUnseenEnd`, `dropFailure`.
  - **Oberfläche:** `src/renderer/toasts/claudeErrorText.ts` (`claudeErrorText`, `claudeErrorTooltip`, `CLAUDE_ERROR_TITLE`), `ClaudeErrorToastCard` in `Toasts.tsx` (`.toast.error[data-toast-kind="claudeError"][data-error-kind]`), `STATUS_TEXT.error` und `tabStatusText(tab)` in `TabIcon.tsx`, CSS `--st-error`, `.st[data-s='error']`, `.grp-dot[data-s='error']`.
  - **Tests:** neue Beispielnamen in `HookSample` (`StopFailure-abbruch`, `-abbruch-fin`, `-abbruch-frueh`, `-abbruch-im-block`, `-500`, `-529`, `-429`, `-401`, `-agent`, `Stop-nach-wiederholung`).
- **Tests:** `test/workspace/claudeError.test.ts` (51: gemessene Nutzdaten, Art als reine Regel, Status und Hinweis je Fall, Verschwinden, ausgeschaltete Hinweise, Agenten, Gruppen-Tab), `test/renderer/claudeError.test.ts` (17: Wortlaut je Art, Markup des Hinweises, roter Punkt mit Tooltip und Farbe, Gruppen-Tab), angepasst „StopFailure wirkt wie Stop“ in `claudeStatus.test.ts` (jetzt rot statt grün, dazu der sichtbare Tab), Vorrang in `tabStatus.test.ts`, Punkt `'error'` in `groupStatus.test.ts`. `npm test`: 2076 Tests in 88 Dateien. `npm run test:shells`: 508 bestanden, 19 übersprungen (unverändert). Typecheck und `node build.mjs` grün.
- **In der App geprüft** (Testmodus, eigener Datenordner mit `cmd` als Standard-Shell, Ordner von `claude.exe` aus dem PATH genommen, CDP nur auf der eigenen Seite mit `Emulation.setFocusEmulationEnabled`, zufälliger hoher Debug-Port, `--disable-features=CalculateNativeWinOcclusion`, Bildschirmfotos per `PrintWindow`, harte Zeitgrenze, danach nur der eigene Prozessbaum beendet):
  - **Meldungen an die Schnittstelle der Test-App** (15 von 15 Prüfungen): `/claude/launch`, `SessionStart`, `UserPromptSubmit` und `StopFailure-abbruch` für einen Tab im Hintergrund ergaben 15 ms später den roten Hinweis „API-Fehler · <Tab> / Verbindung während der Antwort verloren. / Die Antwort ist eventuell unvollständig.“, keinen „fertig“-Hinweis, den roten Punkt (`--danger`) und den Tooltip „API-Fehler: Verbindung während der Antwort verloren“. Ein Klick auf den Hinweis zeigte den Tab, Punkt und Hinweis verschwanden. `StopFailure-529` zeigte „Die API ist überlastet.“, ein `UserPromptSubmit` nahm ihn weg. Dunkel ebenso, dazu der rote Punkt am Pfeil einer Gruppe. Bildschirmfotos hell und dunkel: Rand und Symbol rot, Text gut lesbar.
  - **Echtes Claude Code** (9 von 9): Claude 2.1.335 über den Starter in einem cmd-Tab der Test-App, mit eigener Konfiguration gegen den nachgemachten API-Server (`server abbruch`). Zweiten Tab angezeigt, im Claude-Tab einen Prompt geschickt: Der Server schickte einen Block und brach im zweiten ab; 2,1 s nach Enter stand der rote Hinweis, der Tab hatte den roten Punkt, kein „fertig“. Im Terminal stand „● API Error: Connection lost mid-response. The response above may be incomplete.“. Klick auf den Hinweis: Tab angezeigt, Punkt und Hinweis weg. Danach `/exit`.
- **Grenzen:** Gemessen und geprüft gegen einen nachgemachten Server; einen echten Abbruch der Anthropic-API und Fehler eines Abos (OAuth, „You've hit your limit“) zeigt erst der Alltag. `overloaded`, `billing_error` und die übrigen Werte von `error` kamen in der Messung nicht vor.

## Nacharbeit nach dem Review (2026-12-03)

Aus dem Review zu Ticket 49, nur Doku und Texte:

- **Entscheid des Nutzers (2026-12-03):** Ein API-Fehler verschwindet weiterhin auch, wenn Claude nach seiner Meldung über einen beendeten Hintergrund-Auftrag (`UserPromptSubmit` mit `<task-notification>`) weiterarbeitet. Das Review hatte vorgeschlagen, ihn dann bis zum Ansehen des Tabs stehen zu lassen; der Nutzer wollte es so lassen.

- **Handbuch, „Status erkennen“:** „ruht“ nennt nur noch `Stop`; die Sätze zu Esc (1,5 s) und zur Frist von 3 Sekunden, die unter „API-Fehler“ gerutscht waren, stehen wieder unter „ruht“.
- **Handbuch, Gruppen-Tab:** Die Zeilen „Andere“ und der Punkt am Pfeil nennen den API-Fehler mit („… einen API-Fehler haben …“, „db hat einen API-Fehler“).
- **Limit:** „Ein Limit ist erreicht. Die Nachricht nochmals senden, sobald es zurückgesetzt ist.“ statt „Weiter geht es, sobald es zurückgesetzt ist.“; Claude macht nicht von selbst weiter.
- **Anmeldung:** passt jetzt für Abo und API-Schlüssel („Invalid API key · Fix external API key“): „Die Anmeldung ist abgelaufen oder der API-Schlüssel ungültig. Mit /login neu anmelden oder den API-Schlüssel prüfen.“
- **Spezifikation** (`docs/specs/termhub-v2.md`): neue Texte; Tooltip am Tab „API-Fehler: <Grund>“, bei einem anderen Fehler Claudes Text ohne „API Error:“, auf 120 Zeichen gekürzt, statt „<erster Satz>“.
- Tests in `test/renderer/claudeError.test.ts` angepasst, dazu ein Fall für die Anmeldung mit Abo.
