# 52 – Vorprüfung: Claude-Konten mit echtem Claude Code

Status: `in Arbeit` · Typ: AFK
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

- [ ] Die Befunde stehen in `docs/spikes/claude-hooks.md` in einem neuen Abschnitt „Claude-Konten (Ticket 52)“, mit der Version von Claude Code, dem Aufbau und einer Antwort auf jede Frage aus Punkt 2.
- [ ] Redigierte Ausgaben (ohne E-Mail-Adressen, Organisationen, Kennungen von Konten, Pfade mit Benutzernamen) liegen unter `spikes/claude-konten/samples/`.
- [ ] Die Skripte liegen unter `spikes/claude-konten/` und lassen sich mit einer Zeile aus den Befunden erneut ausführen.
- [ ] Weicht ein Befund vom Plan ab, sind Spezifikation und Ticket 53 angepasst; sonst steht in den Befunden, dass der Plan gilt.
- [ ] Nichts in `src/` ist geändert, `npm test` ist weiter grün.

## Abnahme von Hand

Keine. Die echte Anmeldung eines Abos prüft der Nutzer in der Abnahme von Ticket 53.

## Hinweise

- Die Spielregeln aus [`README.md`](README.md) gelten, besonders: geerbte `THUB_*` entfernen, nie Anfragen an die lokale Schnittstelle der echten THub schicken.
- **Konfiguration des Nutzers:** Den normalen Ordner `.claude` und `.claude.json` nie ändern. Die Datei mit der Anmeldung nie lesen oder kopieren. `claude auth status` für den heutigen Ordner ist erlaubt, weil es nur liest.
- **Keine echte API:** Prompts nur gegen den nachgemachten API-Server aus Ticket 49, mit eigenem `CLAUDE_CONFIG_DIR` und Platzhalter-Schlüssel. Keine Anmeldung, kein Abmelden eines echten Kontos.
- Für jeden Start von Claude eine harte Zeitgrenze setzen (Erfahrung aus Ticket 35). Im Vertrauensdialog ist „No, exit“ vorgewählt (siehe Spike zu Ticket 49).
- Das Repository ist öffentlich: In Beispielen und Befunden keine Benutzernamen, E-Mail-Adressen oder Organisationen.
