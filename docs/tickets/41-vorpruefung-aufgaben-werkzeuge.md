# 41 – Vorprüfung: Aufgaben-Werkzeuge mit echtem Claude Code

Status: `erledigt` (2026-12-01) · Typ: AFK
Blockiert durch: –
Herkunft: Spezifikation „Aufgaben“ vom 2026-12-01, erster Schritt der Umsetzung.
Spezifikation: [aufgaben.md](../specs/aufgaben.md), „Claude-Werkzeuge über die lokale Schnittstelle“, Punkt „Vorprüfung (Spike, erstes Ticket)“

## Ziel

Die Aufgaben kommen über einen MCP-Server auf der lokalen Schnittstelle zu Claude. THub gibt ihn jeder Claude-Session über den Starter mit (`--mcp-config`) und gibt seine Werkzeuge über die Hook-Datei frei (`permissions.allow`). Ob das mit dem installierten Claude Code so funktioniert, ist nicht gemessen. Dieses Ticket misst es, bevor Ticket 42 darauf baut. Es entsteht kein Code in `src/`.

## Was gebaut wird

1. **Wegwerf-Server** unter `spikes/claude-mcp/` (Node-Skript, kein Code aus `src/`), auf `127.0.0.1` mit eigenem Port und Token:
   - `POST /mcp` als Streamable HTTP, zustandslos, Antworten als JSON, kein SSE;
   - `initialize` mit einem Feld `instructions`, darin ein Kennwort, das sonst nirgends vorkommt;
   - `notifications/initialized`, `ping`, `tools/list` mit einem Werkzeug `aufgabe_erfassen` (Parameter `titel`, optional `termin`), `tools/call` mit einer Antwort, die mit „Jetzt: …“ beginnt;
   - `GET /mcp` mit 405, ohne gültiges Token 403;
   - Jede Anfrage wird samt Kopfzeilen (Token gekürzt) protokolliert.
2. **Dateien wie später in THub:**
   - eine MCP-Konfiguration mit dem Server `thub`, Typ `http`, fest eingetragener Adresse (`http://127.0.0.1:<Port>/mcp`) und den Kopfzeilen `X-Spike-Token: ${SPIKE_TOKEN}` und `X-Spike-Tab: ${SPIKE_TAB_ID}`;
   - eine Hook-Datei für `--settings` mit `permissions.allow: ["mcp__thub"]`.
   - Die Variablen heissen `SPIKE_*` statt `THUB_*`, damit nichts mit einer laufenden THub verwechselt wird.
3. **Messung** mit dem installierten `claude.exe` in node-pty, Aufbau wie bei den Messungen zu den Tickets 10 bis 13, 37 und 38 (siehe `docs/spikes/claude-hooks.md`, „Aufbau“): Arbeitsordner im Temp-Ordner, ohne die geerbten `CLAUDE*`- und `THUB_*`-Variablen, `--model haiku`, mit der Konfiguration des Nutzers. Zu klären:
   - **Ersetzung:** Setzt Claude `${…}` in den Kopfzeilen einer Datei aus `--mcp-config` aus der Umgebung ein?
   - **Form der Option:** Nimmt Claude `--mcp-config=<Pfad>` mit `=` an? Der Starter muss diese Form verwenden, weil `--mcp-config` beliebig viele Werte nimmt und sonst einen folgenden Prompt als weitere Konfiguration läse. Zum Vergleich einmal `--mcp-config <Pfad> "Prompt"` ohne `=` und ohne Prompt-Versand prüfen (Fehlermeldung oder Verhalten festhalten).
   - **Freigabe des Servers:** Startet Claude den Server aus `--mcp-config` ohne Rückfrage? (Bei `.mcp.json` im Projekt fragt Claude.)
   - **Freigabe der Werkzeuge:** Ruft Claude `mcp__thub__aufgabe_erfassen` ohne Rückfrage auf, wenn `permissions.allow: ["mcp__thub"]` aus `--settings` kommt? Auch im Modus `--permission-mode manual`?
   - **Anleitung:** Bekommt das Modell `instructions` zu sehen? (Claude nach dem Kennwort fragen.)
   - **Verzögertes Laden:** Lädt Claude die Werkzeuge verzögert, das heisst, das Modell sieht nur ihre Namen und holt das Schema erst über eine Werkzeugsuche? Gilt das beim Standardmodell des Nutzers und bei Haiku? Die Werkzeugliste lässt sich ohne Prompt über `/mcp` und `/context` ansehen. Wenn ja: Erreicht „Merk dir, dass ich morgen … muss“ trotzdem das Werkzeug, und kommen die `instructions` an? Den Prompt dafür nur mit Haiku schicken.
   - **Fortsetzen:** Sind Server und Werkzeuge nach `--resume <Kennung>` mit denselben Angaben wieder da?
   - **Mehrere Konfigurationen:** Nimmt Claude zwei `--mcp-config` zusammen (eine eigene des Nutzers und die von THub)? Was gilt bei gleichem Servernamen?
   - **Protokoll:** Welche Protokollversion schickt Claude bei `initialize`, mit welchem `Accept`? Kommt es mit reinen JSON-Antworten und einem 405 auf `GET` zurecht? Wie lauten die Namen der Werkzeuge im Modell (`mcp__thub__…`)?
   - **Nicht erreichbar:** Was zeigt Claude, wenn der Server beim Start nicht antwortet? Verzögert das den Start?
   - **Verwaltete Einstellungen:** Wie verhält sich Claude, wenn verwaltete Einstellungen MCP-Server einschränken (`allowedMcpServers`, `deniedMcpServers` u.ä.)? **Nur aus der Dokumentation von Claude Code**; verwaltete Einstellungen auf diesem Rechner werden nicht angelegt oder geändert.
   - **Kosten:** höchstens etwa 5 Prompts mit Haiku. Die übrigen Fragen lassen sich ohne Prompt klären (Anfragen am Server, `/mcp` in Claude).
4. **Entscheidung für Ticket 42:** Für jede Frage, deren Antwort vom Plan abweicht, die Rückfallebene der Spezifikation wählen und in Spezifikation und Ticket 42 eintragen:
   - **Ohne Ersetzung:** `/claude/launch` schreibt pro Tab eine Datei mit den Werten, und THub räumt sie beim Schliessen des Tabs ab. Dann liegt das Token auf der Platte; das in der Spezifikation ausdrücklich nennen.
   - **Ohne `instructions`:** Die Anleitung kommt über den `SessionStart`-Hook, neben der Anweisung für offene Punkte, aber unabhängig von deren Einstellung. Heute liefert `claudeHookReply` zusätzlichen Kontext nur bei eingeschalteten offenen Punkten (`src/main/workspace/workspace.ts`).
   - **Verzögertes Laden:** Die Anleitung nennt die Namen der Werkzeuge, damit die Werkzeugsuche sie findet.
   - **`=` wird nicht angenommen:** Der Starter setzt `--mcp-config <Pfad>` vor eine andere ergänzte Option, die die Wertliste beendet. Die Shell-Tests in Ticket 42 prüfen das mit einem Prompt als erstem Argument.
   - **Fragt Claude trotz Freigabe:** Befund festhalten und einen Weg vorschlagen, ohne die Einstellungen des Nutzers zu ändern.

## Akzeptanzkriterien

- [x] Die Befunde stehen in `docs/spikes/claude-hooks.md` in einem neuen Abschnitt „MCP-Werkzeuge (Ticket 41)“, mit der Version von Claude Code, dem Aufbau und einer Antwort auf jede Frage aus Punkt 3.
- [x] Ein redigierter Mitschnitt des Austauschs (`initialize`, `tools/list`, `tools/call` samt Kopfzeilen, ohne Token, Pfade, Session-Kennungen und Kontoangaben) liegt unter `spikes/claude-mcp/samples/`.
- [x] Das Skript liegt unter `spikes/claude-mcp/` und lässt sich mit einer Zeile aus den Befunden erneut ausführen.
- [x] Weicht ein Befund vom Plan ab, sind die Spezifikation (Abschnitt „Claude-Werkzeuge über die lokale Schnittstelle“) und Ticket 42 angepasst; sonst steht in den Befunden, dass der Plan gilt.
- [x] Nichts in `src/` ist geändert, `npm test` ist weiter grün.

## Abnahme von Hand

Keine. Die Prüfung mit echtem Claude im Alltag gehört zu den Tickets 42 bis 44.

## Hinweise

- Die Spielregeln aus [`README.md`](README.md) gelten, besonders: geerbte `THUB_*` entfernen, nie Anfragen an die lokale Schnittstelle der echten THub schicken, `~/.claude` nicht ändern und keine Zugangsdaten lesen.
- Der Vertrauensdialog von Claude erscheint im neuen Temp-Ordner. In 2.1.332 ist „No, exit“ vorausgewählt (siehe Spike).
- Für jeden Start von Claude eine harte Zeitgrenze setzen (Erfahrung aus Ticket 35).
- Fundstellen:
  - frühere Messungen: `spikes/claude-hooks/` (`lib.mjs`, `statuszeile.mjs`);
  - Hook-Datei: `src/main/hookFile.ts`;
  - Starter: `resources/shell/starter.ps1`.

## Hinweise aus der Umsetzung

- **Messung:** Claude Code 2.1.333, 4 Prompts mit Haiku. Die Befunde stehen in `docs/spikes/claude-hooks.md`, Abschnitt „MCP-Werkzeuge (Ticket 41)“. Skript: `spikes/claude-mcp/mcp.mjs`, Mitschnitte in `spikes/claude-mcp/samples/`, Abläufe in `spikes/claude-mcp/befunde-mcp.json`.
- **Der Plan gilt:**
  - `${…}` in den Kopfzeilen wird ersetzt, `--mcp-config=<Pfad>` mit `=` angenommen, der Server ohne Rückfrage verbunden.
  - `permissions.allow: ["mcp__thub"]` aus `--settings` gibt die Werkzeuge frei, auch im Modus „manual“. Ohne die Freigabe fragt Claude.
  - Das Modell sieht `instructions`, und nach `--resume` ist alles wieder da.
- **Rückfallebene „verzögertes Laden“:** Claude lädt MCP-Werkzeuge verzögert, bei Haiku und beim Standardmodell (Opus). Haiku fand das Werkzeug trotzdem gezielt über die Werkzeugsuche, weil es die Namen kennt. Die Anleitung nennt die Namen trotzdem; eingetragen in Spezifikation und Ticket 42.
- **Neu für Ticket 42** (in Spezifikation und Ticket eingetragen):
  - Claude fragt vor `initialize` mit `server/discover` an und fällt auf `-32601` auf `initialize` (`2025-11-25`) zurück.
  - Liegt eine verwaltete `managed-mcp.json` vor, bricht Claude mit `--mcp-config` beim Start ab. Laut Dokumentation; nicht gemessen, weil auf diesem Rechner keine verwalteten Einstellungen angelegt werden. THub nennt dann keinen Pfad.
  - Bei zwei `--mcp-config` mit gleichem Servernamen gilt die spätere. Ein eigener Server `thub` des Nutzers ersetzt also den von THub.
- **Verwaltete Einstellungen** nur aus der Dokumentation: `allowedMcpServers` und `deniedMcpServers` filtern auch Server aus `--mcp-config`, still. `allowManagedPermissionRulesOnly` hebt die Freigabe aus `--settings` auf. Beides steht künftig im Handbuch.
- **Abweichung vom Aufbau:** Die Prompts für die Prüfung der Option `--mcp-config` sperrte ein Hook `UserPromptSubmit` (`decision: block`), statt ganz auf einen Prompt zu verzichten. So liess sich prüfen, dass der Prompt als Prompt ankommt, ohne dass etwas an die API ging.
