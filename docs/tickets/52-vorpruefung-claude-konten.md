# 52 – Vorprüfung: Claude-Konten mit echtem Claude Code

Status: `erledigt` (2026-12-03) · Typ: AFK
Blockiert durch: –
Herkunft: Spezifikation „Mehrere Claude-Konten“ vom 2026-12-03, erster Schritt der Umsetzung.
Spezifikation: [claude-konten.md](../specs/claude-konten.md), „Testentscheidungen“ → „Vorprüfung mit echtem Claude“; „Anmeldestand, Anmelden und Abmelden“

## Ziel

THub trennt Konten über einen eigenen Konfigurationsordner pro Konto (`CLAUDE_CONFIG_DIR`). Wie Claude Code den Anmeldestand eines Ordners meldet, ob `claude auth login` ein Abo anmeldet und ob Hook-Datei, MCP-Konfiguration und Statuszeile in einem fremden Ordner genauso laufen, ist nicht gemessen. Dieses Ticket misst es, bevor Ticket 53 darauf baut. Es entsteht kein Code in `src/`.

## Was gebaut wird

1. **Messung** mit dem installierten `claude.exe`, Aufbau wie bei den Messungen zu den Tickets 10 bis 13, 37, 38 und 49 (siehe `docs/spikes/claude-hooks.md`, „Aufbau“): Arbeitsordner und Konfigurationsordner im Temp-Ordner, ohne die geerbten `CLAUDE*`- und `THUB_*`-Variablen. Skripte unter `spikes/claude-konten/`.
2. **Zu klären:**
   - **Anmeldestand, leerer Ordner:** Was meldet `claude auth status` (als Text und, falls es das gibt, als JSON) mit `CLAUDE_CONFIG_DIR` auf einen leeren Ordner? Exit-Code, Ausgabe, Dauer, braucht es Netz? Legt der Aufruf Dateien im Ordner an?
   - **Anmeldestand, heutiger Ordner:** Was meldet `claude auth status` für den normalen Ordner des Nutzers (ohne `CLAUDE_CONFIG_DIR`)? Welche Felder nennen E-Mail-Adresse, Organisation und Art des Abos? **Nur lesen**, nichts ändern; die Ausgabe mit Konto-Angaben nie einchecken.
   - **Dateien statt Aufruf:** Zeigen die Dateien von Claude denselben Stand: Gibt es die Anmeldung im Ordner (nur ob die Datei existiert, nie ihren Inhalt lesen), und welche Felder hat `oauthAccount` in `.claude.json` (nur die Namen der Felder und für den Test-Ordner die Werte)? Ist das Lesen der Dateien gleich zuverlässig wie der Aufruf? Was davon ist dokumentiert?
   - **Anmelden:** Bietet `claude auth login` in einem leeren Ordner die Anmeldung für ein Abo (claude.ai) an, oder nur für die Console? Nur bis zur Auswahl im Terminal, ohne sich anzumelden; dann abbrechen. Zum Vergleich: Was zeigt ein interaktives `claude` im leeren Ordner zuerst (Design, Anmeldung, Vertrauen)?
   - **Abmelden:** Was tut `claude auth logout` in einem leeren Ordner (Exit-Code, Ausgabe)? In einem angemeldeten Ordner wird nicht abgemeldet.
   - **Fremder Ordner im Betrieb:** Laufen Hook-Datei (`--settings`), MCP-Konfiguration (`--mcp-config=`) und die eigene Statuszeile von THub auch mit einem fremden `CLAUDE_CONFIG_DIR`? Gemessen mit dem nachgemachten API-Server aus Ticket 49 (`spikes/claude-hooks/api-fehler.mjs`, Modus `server`) und einem Platzhalter-Schlüssel, ohne echte API. Kommen die Hooks und `/claude/statusline` wie gewohnt?
   - **Vertrauensfrage:** Fragt Claude in einem neuen Ordner wieder nach Vertrauen, und wo hält es die Antwort fest?
   - **Fortsetzen:** Findet `--resume <Kennung>` eine Session, die mit einem anderen `CLAUDE_CONFIG_DIR` entstand, nicht (wie die Doku sagt)?
3. **Entscheidung für Ticket 53:** Für jede Frage, deren Antwort vom Plan der Spezifikation abweicht, den Weg festlegen und in Spezifikation und Ticket 53 eintragen, besonders:
   - Anmeldestand über `claude auth status` oder über die Dateien (Vorzug: dokumentiert und zuverlässig; Dauer festhalten);
   - Anmelden über `claude auth login` oder über ein interaktives `claude`.

## Akzeptanzkriterien

- [x] Die Befunde stehen in `docs/spikes/claude-hooks.md` in einem neuen Abschnitt „Claude-Konten (Ticket 52)“, mit der Version von Claude Code, dem Aufbau und einer Antwort auf jede Frage aus Punkt 2.
- [x] Redigierte Ausgaben (ohne E-Mail-Adressen, Organisationen, Kennungen von Konten, Pfade mit Benutzernamen) liegen unter `spikes/claude-konten/samples/`.
- [x] Die Skripte liegen unter `spikes/claude-konten/` und lassen sich mit einer Zeile aus den Befunden erneut ausführen.
- [x] Weicht ein Befund vom Plan ab, sind Spezifikation und Ticket 53 angepasst; sonst steht in den Befunden, dass der Plan gilt.
- [x] Nichts in `src/` ist geändert, `npm test` ist weiter grün.

## Abnahme von Hand

Keine. Die echte Anmeldung eines Abos prüft der Nutzer in der Abnahme von Ticket 53.

## Hinweise

- Die Spielregeln aus [`README.md`](README.md) gelten, besonders: geerbte `THUB_*` entfernen, nie Anfragen an die lokale Schnittstelle der echten THub schicken.
- **Konfiguration des Nutzers:** Den normalen Ordner `.claude` und `.claude.json` nie ändern. Die Datei mit der Anmeldung nie lesen oder kopieren. `claude auth status` für den heutigen Ordner ist erlaubt, weil es nur liest.
- **Keine echte API:** Prompts nur gegen den nachgemachten API-Server aus Ticket 49, mit eigenem `CLAUDE_CONFIG_DIR` und Platzhalter-Schlüssel. Keine Anmeldung, kein Abmelden eines echten Kontos.
- Für jeden Start von Claude eine harte Zeitgrenze setzen (Erfahrung aus Ticket 35). Im Vertrauensdialog ist „No, exit“ vorgewählt (siehe Spike zu Ticket 49).
- Das Repository ist öffentlich: In Beispielen und Befunden keine Benutzernamen, E-Mail-Adressen oder Organisationen.

## Hinweise aus der Umsetzung

- **Messung:** Claude Code 2.1.335, ein Prompt an den nachgemachten API-Server aus Ticket 49, keine Kosten, keine echte Anmeldung. Befunde in `docs/spikes/claude-hooks.md`, Abschnitt „Claude-Konten (Ticket 52)“. Skript: `spikes/claude-konten/konten.mjs`, redigierte Ausgaben in `spikes/claude-konten/samples/`, Abläufe in `spikes/claude-konten/befunde-konten.json`.
- **Entscheidung für Ticket 53, Anmeldestand:** über `claude auth status --json`, nicht über die Dateien.
  - Der Aufruf ist dokumentiert (JSON, Exit-Code 0 bzw. 1, `configDirectory`), braucht kein Netz und dauert rund 0,3 s; E-Mail-Adresse und Organisation stehen in `email` und `orgName`.
  - Er liest dieselben Dateien, aber mit Regeln, die THub sonst nachbauen müsste: nur `oauthAccount` heisst nicht angemeldet, nur die Anmeldung heisst angemeldet ohne E-Mail-Adresse, eine kaputte Datei heisst nicht angemeldet.
  - Das Format der Dateien ist nicht dokumentiert, und laut Programm kann die Anmeldung unter Windows auch in der Anmeldeverwaltung von Windows liegen.
- **Entscheidung für Ticket 53, Anmelden:** über `claude auth login` ohne Option. Er meldet direkt ein Abo an (Adresse auf claude.ai), ohne Auswahl im Terminal, und endet nach der Anmeldung von selbst. So kann THub den Stand beim Ende des Prozesses neu holen. Ein interaktives `claude` fragt erst nach Design und Art der Anmeldung (Abo, Console, Drittanbieter) und läuft danach weiter.
- **Neu für Ticket 53** (in Spezifikation und Ticket 53 eingetragen):
  - Der Starter reicht Unterbefehle wie `auth` ohne `/claude/launch` durch. THub muss `CLAUDE_CONFIG_DIR` für den Anmelde-Tab selbst setzen; vom Nutzer getippte Unterbefehle gelten dem Standard-Konto (Handbuch).
  - `claude auth logout` endet auch mit 0, wenn Anthropic den Widerruf nicht bestätigt; die Warnung zeigt THub als Hinweis.
  - `loggedIn: true` heisst nur, dass eine Anmeldung gespeichert ist; auch eine abgelaufene zählt.
  - Das nachgemachte `claude` der Test-App braucht `auth status --json`, `auth logout` und `auth login`.
- **Der Plan gilt** für den Betrieb: Hook-Datei, MCP-Konfiguration und Statuszeile laufen mit einem fremden `CLAUDE_CONFIG_DIR` unverändert, aus `~/.claude` wirkt nichts. Die Vertrauensfrage kommt im neuen Konto wieder (Antwort in `.claude.json` des Kontos). `--resume` findet eine Session aus einem anderen Ordner nicht („No conversation found with session ID“, Exit-Code 1).
- **Abweichung vom Aufbau:** Ein eigener Proxy lehnte jede Verbindung nach aussen ab und protokollierte sie; so zeigte sich, welcher Aufruf Netz braucht. Nur für das interaktive `claude` liess er die Prüfung der Verbindung zu `api.anthropic.com` und `platform.claude.com` durch, ohne die Claude sofort endet. `BROWSER` zeigte auf `where.exe`, damit sich kein Browser öffnet.
