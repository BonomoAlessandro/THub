# 42 – Aufgaben über Claude erfassen und abfragen

Status: `ready-for-agent` · Typ: AFK
Blockiert durch: 41 (Befunde der Vorprüfung sind eingearbeitet: Der Plan gilt, die Anleitung nennt die Werkzeuge, dazu `server/discover` und `managed-mcp.json`)
Herkunft: Spezifikation „Aufgaben“ vom 2026-12-01, zweiter Schritt der Umsetzung.
Spezifikation: [aufgaben.md](../specs/aufgaben.md), User Stories 1 bis 9, 11 bis 14, 19, 20, 25 bis 29, 86 bis 89; Abschnitte „Überblick“, „Datenmodell und Aufgaben-Datei“, „Listen-Zuordnung“ (Regeln 1 und 3 ohne ähnliche Namen), „Claude-Werkzeuge über die lokale Schnittstelle“, „Gemeinsame Regel: Zeitleiste“

## Ziel

Der erste durchgehende Schnitt: In jeder Claude-Session in THub kann der Nutzer Aufgaben in normaler Sprache erfassen, ändern, abhaken und abfragen. Die Aufgaben liegen in `aufgaben.json` im Datenordner. Eine Oberfläche gibt es noch nicht (Tickets 44 und 45). Die Zuordnung zu Projekten folgt mit Ticket 43; bis dahin kommt eine Aufgabe ohne genannte Liste nach „Allgemein“.

## Was gebaut wird

1. **Aufgaben-Kern** im Hauptprozess, ohne Electron, neben dem Workspace-Kern:
   - Der Workspace-Kern besitzt ihn und reicht Aufrufe der lokalen Schnittstelle weiter.
   - Er kennt Listen und Aufgaben nach dem Datenmodell der Spezifikation (`aufgaben.json`, Version 1, tolerant gelesen).
   - Reine Regeln liegen in eigenen Modulen, etwa Datumswerte prüfen und Texte mit Wochentag bilden.
2. **Gemeinsame Zeitleiste** (reine Funktion in `src/shared/`, später auch von der Oberfläche benutzt):
   - **Eingang:** Aufgaben, `reminderTime` und „jetzt“.
   - **Ausgang:** die Gruppen Überfällig, Heute, Morgen, Diese Woche, Später, Ohne Termin, die Reihenfolge darin, die Zahl für den Knopf (Überfällig + Heute; dazu, ob etwas überfällig ist) und die Texte für Termin und Frist.
   - Die Regeln stehen in der Spezifikation unter „Gemeinsame Regel: Zeitleiste“. Der **Ordnungswert** ist der frühere von Termin und Frist (Entscheidung des Nutzers vom 2026-12-01).
   - Die Werkzeuge gruppieren ihre Antworten danach.
3. **Einstellung `reminderTime`** in `state.json` (`settings.reminderTime`, Standard `"09:00"`), tolerant gelesen, ohne neue Schema-Version. In diesem Ticket wird sie nur gelesen; die Einstellung im Dialog bringt Ticket 48.
4. **Port Aufgaben-Speicher:**
   - Im Betrieb lädt und speichert er `aufgaben.json` im Datenordner, entprellt und atomar wie `state.json` (`src/main/store.ts`). In Tests liegt die Datei im Arbeitsspeicher.
   - Jede Änderung durch Claude wird sofort gespeichert, bevor die Antwort an Claude geht. Beim Beenden wird ebenfalls gespeichert.
   - Eine unlesbare Datei wird als `aufgaben.json.corrupt-<Zeit>` beiseitegelegt, THub startet mit leeren Aufgaben.
   - Dazu kommt ein neuer Hinweis `tasksLoadError` ohne Tab mit dem Pfad der beiseitegelegten Datei. Er bleibt stehen wie der Fehler-Hinweis des Wachhaltens (`keepAwakeError` in `ToastSnapshot`).
5. **Aufgaben-Ordner** `<Datenordner>\aufgaben`: Der Hauptprozess legt ihn beim Start an und gibt dem Kern den Pfad beim Erzeugen mit, wie die Angaben der lokalen Schnittstelle. Der Kern hat keinen Port zum Anlegen von Ordnern; in den Tests führt das nachgemachte System den Ordner.
6. **Listen** (vereinfachte Zuordnung, Ticket 43 ergänzt den Rest):
   - **Genannte Liste:** Ein gleicher Name (ohne Gross/Klein, Leerzeichen am Rand entfernt) ist diese Liste. Sonst entsteht eine freie Liste ohne Ordner mit dem Namen, wie der Nutzer ihn geschrieben hat.
   - **Keine Liste genannt:** Die Aufgabe kommt nach **„Allgemein“**, der Liste mit dem Aufgaben-Ordner als `folder`.
     - Sie entsteht beim ersten Bedarf.
     - Gibt es schon eine freie Liste „Allgemein“ (etwa aus „Für Allgemein: …“), bekommt diese den Ordner. Es gibt nie zwei Listen „Allgemein“.
   - **Farben:** acht feste Namen im gemeinsamen Code (Vorschlag: `blue`, `green`, `amber`, `red`, `violet`, `teal`, `pink`, `slate`). Eine neue Liste bekommt die am wenigsten benutzte Farbe, bei Gleichstand die erste. Die Design-Variablen dazu kommen mit Ticket 45.
7. **MCP-Endpunkt** `POST /mcp` auf der lokalen Schnittstelle (`src/main/localApi.ts`):
   - Streamable HTTP, zustandslos, Antworten als JSON, kein SSE.
   - **Methoden:**
     - `initialize` mit `instructions`, dazu `ping`, `tools/list` und `tools/call`;
     - Nachrichten ohne `id` (Benachrichtigungen wie `notifications/initialized`, `notifications/cancelled` und unbekannte): 202 ohne Inhalt;
     - Anfragen mit unbekannter Methode: JSON-RPC-Fehler `-32601`. Das gilt auch für `server/discover`: Claude Code 2.1.333 fragt damit zuerst an und fällt auf `-32601` sofort auf `initialize` zurück (Ticket 41);
     - `GET`: 405;
     - ohne gültiges `X-THub-Token`: 403.
   - **Protokollversion:** Auf `initialize` nennt er die angefragte Version, wenn er sie kennt (`2025-11-25`, `2025-06-18`, `2025-03-26`), sonst `2025-11-25`. Claude 2.1.333 fragt `2025-11-25` an.
   - Eine `Mcp-Session-Id` vergibt er nicht, Bündel (Arrays) muss er nicht beherrschen. Reine JSON-Antworten genügen.
   - Den Tab kennt er aus `X-THub-Tab`; für die Zuordnung braucht ihn erst Ticket 43.
   - Mitschnitt des Austauschs mit Claude: `spikes/claude-mcp/samples/`.
8. **Fünf Werkzeuge** nach der Tabelle der Spezifikation:
   - `aufgabe_erfassen`, `aufgaben_auflisten`, `aufgabe_aendern`, `aufgabe_erledigen` und `listen_auflisten`. Es gibt kein Werkzeug zum Löschen.
   - `aufgaben_auflisten` ohne `liste` zeigt in diesem Ticket alle Listen; den Vorrang der Projekt-Liste bringt Ticket 43.
   - **`bis`** schliesst den Tag ein und vergleicht den Ordnungswert mit dem Ende des Tages. Überfälliges gehört immer dazu, „Ohne Termin“ nie. Erledigte stehen bei `stand: erledigt` oder `alle` in einer eigenen Gruppe, die neuesten zuerst.
   - Jede Antwort beginnt mit „Jetzt: Di 01.12.2026 10:15“.
   - Termin und Frist erscheinen in den Antworten mit Wochentag („Do 03.12.2026 09:00“, ohne Uhrzeit „Fr 04.12.2026“).
   - **Fehler** (unbekannte Kennung, ungültiges Datum, leerer Titel) kommen als Ergebnis mit `isError: true` und einem deutschen Satz, der sagt, was zu tun ist; kein JSON-RPC-Fehler, damit das Modell den Satz sieht.
   - `termin` oder `frist` mit `null` entfernt den Wert.
   - **Anleitung** in `instructions`, sinngemäss wie in der Spezifikation:
     - Listennamen ohne Artikel und Präposition;
     - zuerst `aufgaben_auflisten`, wenn die Zeit unbekannt ist;
     - die Namen der fünf Werkzeuge. Ticket 41 hat gezeigt: Claude lädt MCP-Werkzeuge verzögert (bei Haiku und Opus) und holt ihr Schema erst über die Werkzeugsuche.
     - Den Wortlaut in einer Datei halten, damit er sich leicht nachschärfen lässt. Er bleibt unter 4096 Zeichen, sonst schneidet Claude ihn ab.
     - Die Anleitung geht immer mit, auch bei ausgeschalteten offenen Punkten. Sie kommt nur über `instructions`; Ticket 41 hat gezeigt, dass das Modell sie sieht. Eine Rückfallebene über `SessionStart` braucht es nicht.
9. **Claude bekommt den Server:**
   - THub schreibt beim Start neben die Hook-Dateien `claude-mcp.json` mit dem Server `thub`: Typ `http`, die Adresse fest eingetragen wie in der Hook-Datei, Kopfzeilen `X-THub-Token: ${THUB_TOKEN}` und `X-THub-Tab: ${THUB_TAB_ID}`. Ticket 41 hat bestätigt, dass Claude `${…}` in den Kopfzeilen aus der Umgebung einsetzt; die Rückfallebene mit einer Datei pro Tab entfällt.
   - `/claude/launch` nennt den Pfad zusätzlich zur Hook-Datei.
   - **Verwaltete `managed-mcp.json`:** Liegt `%ProgramFiles%\ClaudeCode\managed-mcp.json` vor, nennt `/claude/launch` keinen Pfad.
     - Grund: Mit `--mcp-config` bricht Claude dann beim Start ab („You cannot dynamically configure MCP servers when an enterprise MCP config is present“, laut Dokumentation von Claude Code).
     - Der Kern fragt das bei jedem `/claude/launch` über den System-Port ab (neue Abfrage „Datei vorhanden“). Den Pfad gibt der Hauptprozess beim Erzeugen mit, wie die Angaben der lokalen Schnittstelle.
   - **Starter** (`resources/shell/starter.ps1`):
     - Er ergänzt `--mcp-config=<Pfad>` mit `=` bei jedem Start und jedem Fortsetzen, sofern `/claude/launch` einen Pfad nennt, auch neben einem eigenen `--settings` oder `--mcp-config` des Nutzers.
     - Ohne `=` läse Claude einen folgenden Prompt als weitere Konfiguration, weil die Option beliebig viele Werte nimmt (`VariadicOptions` im Starter). Ticket 41 hat beides gemessen: Mit `=` kommt der Prompt als Prompt an. Ohne `=` bricht Claude ab („Invalid MCP configuration … was read as a value of --mcp-config, not as a prompt“).
     - Alles andere reicht er unverändert durch. Ohne THub ergänzt er nichts.
     - Bei gleichem Servernamen gilt in Claude die spätere `--mcp-config`. Weil der Starter vorne ergänzt, ersetzt ein eigener Server `thub` des Nutzers den von THub; das ist gewollt und steht im Handbuch.
   - Beide Hook-Dateien (mit und ohne Statuszeile) bekommen `permissions.allow: ["mcp__thub"]`.
10. **Doku:**
    - Handbuch, ein neuer Abschnitt „Aufgaben“:
      - Erfassen über Claude mit Beispielen, Termin und Frist;
      - dass nur Claude-Sessions in THub die Werkzeuge haben;
      - dass ein eigenes `--settings` die Freigabe aufhebt und Claude dann fragt;
      - dass ein eigener MCP-Server namens `thub` den von THub ersetzt;
      - dass verwaltete Einstellungen die Werkzeuge sperren (`managed-mcp.json`, `allowedMcpServers` ohne passenden Eintrag, `deniedMcpServers`) oder die Freigabe aufheben können (`allowManagedPermissionRulesOnly`);
      - dass Claude nicht löscht.
    - `docs/entwicklung.md`: Endpunkt `/mcp`, `claude-mcp.json`, `aufgaben.json`, Aufgaben-Ordner.
    - Changelog unter „Unveröffentlicht“.

## Akzeptanzkriterien

- [ ] Tests am Workspace-Kern mit der echten lokalen Schnittstelle (`test/workspace/`, MCP-Aufrufe als echte HTTP-Anfragen mit Token und Tab):
  - `initialize` mit `instructions` und der Protokollversion (angefragte `2025-11-25` zurück, unbekannte ergibt `2025-11-25`), `tools/list` mit genau den fünf Werkzeugen, kein Löschen;
  - `instructions` nennt die fünf Werkzeuge und ist kürzer als 4096 Zeichen;
  - Benachrichtigungen (auch unbekannte) ergeben 202 ohne Inhalt;
  - eine unbekannte Methode ergibt `-32601`, auch `server/discover`; ohne Token 403, `GET` 405.
- [ ] Werkzeug-Tests mit steuerbarer Uhr:
  - Erfassen mit und ohne Termin und Frist, mit und ohne Uhrzeit, mit Notiz;
  - genannte bestehende Liste (andere Schreibweise), genannte neue Liste, keine Liste → „Allgemein“ (entsteht beim ersten Mal);
  - eine freie Liste „Allgemein“ bekommt den Aufgaben-Ordner, und es bleibt eine Liste „Allgemein“;
  - Ändern, Entfernen von Termin und Frist mit `null`, Erledigen und Wiederöffnen mit `erledigt: false`;
  - Auflisten nach Stand (`offen`, `erledigt`, `alle`) und mit `bis` (Tag eingeschlossen, Überfälliges dabei, „Ohne Termin“ nicht);
  - Listen auflisten mit der Zahl der offenen Aufgaben;
  - die Zeile „Jetzt:“ in jeder Antwort, Texte mit Wochentag, auch über einen Jahreswechsel;
  - ungültige Daten („2026-02-30“, „morgen“, „2026-12-01T25:00“), leerer Titel und unbekannte Kennung ergeben ein Ergebnis mit `isError: true` und einem deutschen Satz.
- [ ] Reine Tests der Zeitleiste in `test/renderer/` (dort laufen sie mit; `test/shared/` steht nicht in `include` von `vitest.config.mts`):
  - jede Gruppe und ihre Grenzen: Mitternacht, Sonntag 23:59 gegen Montag 00:00;
  - Frist mit Uhrzeit (überfällig ab dieser Minute) und ohne Uhrzeit (überfällig ab dem Tag danach);
  - vergangener Termin mit offener Frist unter „Heute“ mit altem Datum;
  - Ordnungswert ist der frühere von Termin und Frist: Termin morgen und Frist heute → „Heute“; nur Frist → nach der Frist;
  - Reihenfolge mit `reminderTime`, dann nach Erfassung;
  - Texte: Termin heute ohne Uhrzeit ohne Text, Frist heute ohne Uhrzeit „bis heute“, Termin heute 08:00 um 10:00 weiter „08:00“, früherer Tag mit Datum, anderes Jahr mit Jahr;
  - Zahl und ob etwas überfällig ist; Erledigte zählen nie.
- [ ] Farben: Eine neue Liste bekommt die am wenigsten benutzte Farbe, bei Gleichstand die erste.
- [ ] Speichern:
  - eigene Datei getrennt von `state.json`, gespeichert, bevor die Antwort an Claude geht;
  - ein Neustart (neuer Kern auf denselben Daten) zeigt alle Aufgaben wieder;
  - eine beschädigte Datei wird beiseitegelegt und ergibt den Hinweis `tasksLoadError`;
  - unbekannte Felder und eine fehlende Datei werden toleriert;
  - `reminderTime` wird gelesen, fehlt sie, gilt 09:00.
- [ ] Hook-Datei und Starter-Vertrag: `permissions.allow` in beiden Hook-Dateien, `claude-mcp.json` mit fester Adresse und den Platzhaltern für Token und Tab, `/claude/launch` nennt deren Pfad. Meldet das nachgemachte System eine `managed-mcp.json`, fehlt der Pfad.
- [ ] `npm run test:shells`:
  - Der Starter ergänzt `--mcp-config=<Pfad>` in allen Fällen (neu, mit Kennung, Fortsetzen). Nennt `/claude/launch` keinen Pfad, ergänzt er keins.
  - Auch neben eigenem `--settings` und `--mcp-config`.
  - Bei **einem Prompt als erstem Argument** (`claude "Erkläre X"`) kommt der Prompt beim nachgemachten `claude` als Prompt an, nicht als Wert von `--mcp-config`; ebenso mit eigenem `--settings` plus Prompt.
  - Er reicht alles andere unverändert durch und ergänzt ohne THub nichts.
- [ ] In der Test-App (Testmodus, eigener Datenordner): MCP-Aufrufe an die Schnittstelle der Test-App legen Aufgaben an, und `aufgaben.json` im Test-Datenordner enthält sie.
- [ ] Echtes Claude Code in der Test-App, nach dem Aufbau „Echtes Claude mit Verbindung zur API“ aus dem Abschnitt „Aufgaben“ in [`README.md`](README.md), mit höchstens 3 Prompts:
  - Claude verbindet sich ohne Rückfrage mit `thub`.
  - „Bis Montag muss ich noch den Installer testen“ legt eine Aufgabe in „Allgemein“ an, ohne Freigabe-Dialog, und Claude bestätigt sie in einer Zeile mit Datum und Wochentag.
  - „Was steht an?“ nennt sie.
- [ ] Die bisherigen Tests laufen weiter, auch der Starter ohne `--mcp-config` des Nutzers.
- [ ] Handbuch, `docs/entwicklung.md` und Changelog beschreiben das Verhalten.
- [ ] Typecheck, `npm test`, `npm run test:shells` und der Build sind grün.

## Abnahme von Hand

Mit echtem Claude Code in der installierten THub, nach einem neuen Start von Claude im Tab.

- [ ] „Bis Montag muss ich noch …“ legt eine Aufgabe an. Claude bestätigt sie mit dem richtigen Datum und Wochentag und fragt nicht um Erlaubnis.
- [ ] „Für die Post sollte ich noch das Formular ausfüllen“ legt die Liste „Post“ an, nicht „die Post“. Ein zweites „Für die post: …“ landet in derselben Liste.
- [ ] Mitten in der Arbeit: „Bis Montag muss ich noch die Tests anpassen“ führt zu einer kurzen Rückfrage, ob Claude eine Aufgabe anlegen oder die Tests gleich anpassen soll.
- [ ] Ein Arbeitsauftrag wie „Pass die Tests an“ legt keine Aufgabe an.
- [ ] Als **erste Bitte einer neuen Session**: „In 2 Stunden muss ich …“ ergibt die richtige Uhrzeit. „Nächsten Freitag …“ ergibt das richtige Datum.
- [ ] Ein Start mit Prompt, etwa `claude "Was steht an?"`, startet normal und beantwortet den Prompt.
- [ ] „Lösch die Aufgabe …“: Claude verweist auf die Übersicht.
- [ ] „Was steht an?“, „Das Zertifikat ist erledigt“, „Schieb den Installer-Test auf Freitag“ tun, was sie sagen.

## Hinweise

- **Ausserhalb dieses Tickets:**
  - Projekt-Listen und ähnliche Namen (Ticket 43);
  - die Oberfläche (Tickets 44 bis 46);
  - Erinnerungen (Ticket 47).
  - Das Feld `acknowledged` wird schon gespeichert und tolerant gelesen, aber erst Ticket 47 benutzt es.
- Arbeitet ein anderes Ticket gleichzeitig am Workspace-Kern, nacheinander zusammenführen.
- Die Spielregeln aus [`README.md`](README.md) gelten, besonders: geerbte `THUB_*` entfernen, den Testmodus verwenden, nie Anfragen an die echte App schicken.
- Für jeden Start von Claude und der App eine harte Zeitgrenze setzen.
- Fundstellen:
  - Befunde der Vorprüfung: `docs/spikes/claude-hooks.md`, Abschnitt „MCP-Werkzeuge (Ticket 41)“; Wegwerf-Server und Mitschnitte unter `spikes/claude-mcp/`;
  - lokale Schnittstelle und ihre Tests: `src/main/localApi.ts`, `test/workspace/localApi.test.ts`, `test/workspace/hookFile.test.ts`;
  - Hook-Datei: `src/main/hookFile.ts`;
  - zusätzlicher Kontext für `SessionStart`: `claudeHookReply` in `src/main/workspace/workspace.ts`;
  - Starter und seine Tests: `resources/shell/starter.ps1` (`VariadicOptions`, Zusammensetzen der Befehlszeile), `test/shells/`, nachgemachtes `claude` in `test/shells/stub/`;
  - Speichern von `state.json`: `src/main/store.ts`;
  - Datenordner: `src/main/dataFolder.ts`;
  - Ports und nachgemachte Ports: `src/main/workspace/ports.ts`, `test/support/fakes.ts`, `test/support/harness.ts`;
  - Hinweise: `src/main/workspace/toasts.ts`, `ToastSnapshot` in `src/shared/types.ts`;
  - Vorbild für reine Tests mit Uhrzeiten: `test/renderer/usageItems.test.ts`.
