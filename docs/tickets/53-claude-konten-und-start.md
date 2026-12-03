# 53 – Claude-Konten verwalten und Claude mit dem richtigen Konto starten

Status: `ready-for-agent` · Typ: AFK
Blockiert durch: 52
Herkunft: Spezifikation „Mehrere Claude-Konten“ vom 2026-12-03, zweiter Schritt der Umsetzung.
Spezifikation: [claude-konten.md](../specs/claude-konten.md), User Stories 1 bis 39, 54, 59 und 60 (ohne 35); Abschnitte „Überblick“, „Datenmodell“, „Konto für einen Start“, „Anmeldestand, Anmelden und Abmelden“, „Einstellungen“, „IPC“

## Ziel

THub führt mehrere Claude-Konten. Jedes weitere Konto hat einen eigenen Konfigurationsordner im Datenordner von THub; das heutige Konto erscheint als erstes Konto „Standard“. In den Einstellungen lege ich Konten an, melde sie an, benenne sie um, wähle das Standard-Konto und pflege Regeln nach Ordner. Jede neue Claude-Session startet mit dem Konto aus den Regeln, und THub setzt sie später mit genau diesem Konto fort.

Anzeige und Wechsel in der Leiste unten und die Limits pro Konto kommen mit Ticket 54.

```
┌ Einstellungen ───────────────────────────────────────────────────────────┐
│ …                                                                        │
│ CLAUDE-KONTEN                                                            │
│  ◉ Firma      firma@example.com · Beispiel AG      angemeldet   Abmelden │
│  ○ Privat     privat@example.com                   angemeldet   Abmelden │
│                                                         Entfernen        │
│  [+ Konto hinzufügen]                                                    │
│                                                                          │
│  Regeln (Ordner → Konto)                                                 │
│   C:\workspace\custom          → Privat ▾                      Entfernen │
│  [+ Regel hinzufügen]                                                    │
└──────────────────────────────────────────────────────────────────────────┘
   ◉ = Standard-Konto
```

## Was gebaut wird

1. **Datenmodell** (in `state.json`, ohne neue Schema-Version, tolerant gelesen wie die Gruppen):
   - in den Einstellungen: weitere Konten (Kennung `k1`, `k2` …, Name, Erstellung), der Name des heutigen Kontos (anfangs „Standard“), die Kennung des Standard-Kontos (anfangs `standard`), die Regeln (Ordner, Konto) und ein Zähler der höchsten je vergebenen Nummer, damit Kennungen nie wiederkommen;
   - in der Claude-Zuordnung eines Tabs das Konto der Session.
   - Unbekanntes Konto → Standard-Konto; Regel mit unbekanntem Konto fällt weg; fehlendes Standard-Konto → `standard`.
2. **Konten-Regeln** (rein, eigenes Modul ohne Electron):
   - Treffer einer Regel: Ordner gleich oder darunter, ohne Unterschied von Gross- und Kleinschreibung, mit Windows-Trennern, ohne abschliessenden Trenner; die genaueste (längster Pfad) gewinnt.
   - Auflösen für einen Start: bekannte Session → ihr Konto; sonst Regel für den Ordner beim Start; sonst Standard-Konto. (Das von Hand gewählte Konto eines Tabs kommt mit Ticket 54 als zweiter Schritt dazu.)
   - Namen: nicht leer, getrimmt, eindeutig ohne Unterschied von Gross- und Kleinschreibung, auch gegenüber dem heutigen Konto.
3. **Start über `/claude/launch`:**
   - Die Antwort enthält zusätzlich den Konfigurationsordner, wenn das aufgelöste Konto nicht `standard` ist.
   - „Bekannte Session“ heisst: Kennung aus `--resume <Kennung>` oder `--session-id`, die in der Claude-Zuordnung eines offenen oder geschlossenen Tabs steht.
   - Der Kern hält das Konto in der Claude-Zuordnung fest, sobald die Session bestätigt ist, und speichert es.
   - Fortsetzen nach einem Neustart und Wiederöffnen eines geschlossenen Tabs gehen wie heute über den Starter; das Konto kommt aus der Zuordnung. Gehörte die Session zu einem entfernten Konto, startet eine neue Session nach Regeln statt Fortsetzen.
   - Der Aufgaben-Tab startet mit dem Standard-Konto (keine Regel, auch wenn sein Ordner unter eine fällt).
4. **Starter** (alle drei Varianten: PowerShell-Starter für PowerShell und cmd, Funktion für Git Bash):
   - Enthält die Antwort einen Ordner, setzt er `CLAUDE_CONFIG_DIR` nur für den Claude-Prozess; sonst bleibt die geerbte Umgebung unverändert (auch eine vom Nutzer gesetzte Variable).
   - Die Shell des Tabs bekommt die Variable nie.
   - Ohne Antwort von THub startet er Claude unverändert wie heute.
5. **Port „Claude-Konten“** (neu, im Betrieb im Hauptprozess, Electron und Prozessaufruf hineingereicht):
   - Ordner eines Kontos anlegen (im Datenordner, Unterordner für Claude-Konten, benannt nach der Kennung); auf Wunsch settings.json und die persönliche CLAUDE.md aus dem heutigen Ordner bzw. dem Ordner des Standard-Kontos kopieren, sonst nichts.
   - Anmeldestand lesen (angemeldet ja/nein, E-Mail-Adresse, Organisation) mit `claude auth status --json` (Weg aus Ticket 52), mit dem Ergebnis zwischengespeichert:
     - für ein weiteres Konto mit `CLAUDE_CONFIG_DIR` auf seinen Ordner, für das heutige Konto mit unveränderter Umgebung;
     - das JSON auch bei Exit-Code 1 lesen (1 heisst nicht angemeldet): `loggedIn`, `email`, `orgName`; `email` und `orgName` können fehlen oder `null` sein;
     - Zeitgrenze von etwa 10 s; läuft sie ab oder ist die Ausgabe kein JSON, gilt der Stand als unbekannt;
     - nicht die Dateien von Claude lesen (`.credentials.json`, `oauthAccount`): Ihr Format ist nicht dokumentiert, und unter Windows kann die Anmeldung in der Anmeldeverwaltung von Windows liegen.
   - Abmelden mit `claude auth logout` und `CLAUDE_CONFIG_DIR` des Kontos. Exit-Code 0 heisst abgemeldet, auch mit der Warnung „Logged out on this computer, but Anthropic didn't confirm the login was revoked …“ auf stdout; die zeigt THub als Hinweis. Ein anderer Exit-Code ist ein Fehler-Hinweis mit Claudes Text. Danach den Anmeldestand neu holen.
   - Nie einen Ordner ausserhalb des Datenordners anlegen, ändern oder löschen; den heutigen Ordner nur lesen (und daraus kopieren). Der erste `claude auth status` legt im Ordner eines neuen Kontos `.claude.json` an; das ist erwartet.
   - **Testmodus:** wie im Betrieb, aber Claude kommt aus dem PATH der Test-App (dort das nachgemachte `claude`). Das nachgemachte `claude` kennt dafür `auth status --json`, `auth logout` und `auth login` mit den Ausgaben aus `spikes/claude-konten/samples/` (`status-leer`, `status-attrappe`, `logout`, `login-leer`).
6. **Anmelden:** „Anmelden“ öffnet einen neuen Tab „Anmeldung · <Name>“ im Standardordner für neue Tabs und führt darin `claude auth login` ohne Option aus (Weg aus Ticket 52):
   - Der Befehl meldet direkt ein Abo (claude.ai) im Browser an, ohne Auswahl im Terminal. Er zeigt die Adresse und „Paste code here if prompted >“ und endet nach der Anmeldung mit „Login successful.“ (Exit-Code 0), bei Abbruch mit 130.
   - `CLAUDE_CONFIG_DIR` des Kontos gilt nur für diesen Aufruf. Der Starter reicht Unterbefehle wie `auth` ohne `/claude/launch` durch; THub setzt die Variable deshalb selbst, ohne dass die Shell des Tabs sie behält (etwa über einen Kindprozess).
   - Endet der Prozess im Tab, holt THub den Anmeldestand neu. Der Tab bleibt danach ein normales Terminal.
7. **Anmeldestand neu holen:** beim Öffnen der Einstellungen, nach dem Ende einer Claude-Session in diesem Konto und nach dem Ende des Anmelde-Tabs.
8. **Einstellungen, Abschnitt „Claude-Konten“** (Skizze oben):
   - Liste: heutiges Konto zuerst, dann die weiteren in der Reihenfolge der Erstellung. Name direkt umbenennbar (Enter oder Verlassen übernimmt, Escape verwirft, ein ungültiger Name zeigt eine Meldung unter dem Feld wie beim Umbenennen einer Liste). Auswahl des Standard-Kontos. Anmeldestand mit E-Mail-Adresse bzw. Organisation oder „nicht angemeldet“. „Anmelden“ bzw. „Abmelden“ (mit Rückfrage). „Entfernen“ bei allen ausser dem heutigen Konto.
   - „Konto hinzufügen“: Name und das Häkchen „Einstellungen und persönliche CLAUDE.md vom Standard-Konto übernehmen“, anfangs aus.
   - Regeln: Ordner über den Ordner-Dialog von Windows, Konto über eine Auswahl, „Entfernen“; die genaueste gewinnt, gleiche Ordner gibt es nur einmal.
   - **Entfernen:** Nutzt ein offener Tab das Konto (laufende oder fortzusetzende Session), nennt THub die Tabs und entfernt nichts. Sonst eine Rückfrage, die die Regeln nennt, die mitgehen; danach verschwinden Konto und Regeln, der Ordner bleibt liegen, und war es das Standard-Konto, wird das heutige Konto wieder Standard.
9. **Tab:** Der Tooltip eines Claude-Tabs nennt sein Konto, sobald es mehr als ein Konto gibt.
10. **IPC:** Befehle zum Anlegen, Umbenennen, Standard setzen, Entfernen, Anmelden, Abmelden, Anmeldestand neu holen und für Regeln; im Zustand die Konten samt Anmeldestand, die Regeln und je Tab das Konto. Abgelehnte Befehle als Fehler-Hinweis wie andere abgelehnte Änderungen.
11. **Doku:** Handbuch (Abschnitt „Claude-Konten“ mit dem Hinweis auf verwaltete Einstellungen, die eine Anmeldung auf eine Organisation beschränken können, auf die Vertrauensfrage in neuen Konten und darauf, dass Unterbefehle wie `claude mcp add …` im Tab dem Standard-Konto gelten), Spezifikation von THub 2 (Verweis), `docs/entwicklung.md` (Module, Testmodus: Konten in der Test-App), Changelog (ergänzt der Koordinator).

## Akzeptanzkriterien

- [ ] Reine Tests der Konten-Regeln: Treffer, Unterordner, genaueste Regel, Gross- und Kleinschreibung, abschliessender Trenner, keine Regel; Auflösen mit bekannter Session; Namen.
- [ ] Kern-Tests mit der echten lokalen Schnittstelle (`test/workspace/`) und nachgemachtem Port „Claude-Konten“:
  - ohne weiteres Konto kein Ordner in der Antwort von `/claude/launch` (bisherige Tests unverändert grün);
  - Regel trifft, Unterordner, genaueste gewinnt, ohne Regel Standard-Konto, geändertes Standard-Konto;
  - Fortsetzen einer Session mit ihrem Konto trotz geänderter Regel, auch nach einem Neustart des Kerns und beim Wiederöffnen eines geschlossenen Tabs;
  - Session eines entfernten Kontos → neue Session statt Fortsetzen;
  - Aufgaben-Tab mit Standard-Konto;
  - Verwalten: Anlegen mit und ohne Übernehmen (Port aufgezeichnet), doppelter und leerer Name abgelehnt, Umbenennen auch des heutigen Kontos, Standard wechseln, Entfernen mit offenem Tab abgelehnt (Tabs genannt) und ohne (Regeln weg, Standard zurück, Ordner nicht gelöscht), Kennungen nie wiederverwendet;
  - alles übersteht einen Neustart; eine beschädigte Angabe in `state.json` fällt tolerant zurück.
- [ ] Tests des Ports (`test/main/`, Dateisystem und Prozessaufruf hineingereicht): Ordner im richtigen Unterordner, Übernehmen nur von settings.json und CLAUDE.md, Anmeldestand aus der Ausgabe von `claude auth status --json` wie in Ticket 52 (angemeldet mit und ohne E-Mail-Adresse, nicht angemeldet mit Exit-Code 1, unlesbar, Zeitgrenze), `CLAUDE_CONFIG_DIR` nur für weitere Konten, Abmelden (mit und ohne Warnung, Fehler), nie ausserhalb des Datenordners schreiben.
- [ ] Shell-Tests (`npm run test:shells`) mit dem nachgemachten `claude`, das seine Umgebung ausgibt: Der Starter setzt `CLAUDE_CONFIG_DIR` mit Ordner in der Antwort und lässt es ohne Ordner unverändert, auch eine geerbte Variable; die Shell bekommt die Variable nicht. In PowerShell, cmd und Git Bash.
- [ ] Markup (`renderToStaticMarkup`): Abschnitt „Claude-Konten“ mit einem und mit drei Konten, angemeldet und nicht angemeldet, Formular zum Anlegen mit Häkchen (aus), Regeln, kein „Entfernen“ beim heutigen Konto, Meldung bei ungültigem Namen; Tooltip eines Claude-Tabs mit Konto.
- [ ] In der Test-App über CDP auf der eigenen Seite (Ordner von `claude.exe` aus dem PATH genommen, eigenes `claude.cmd` vorne, das `CLAUDE_CONFIG_DIR` ausgibt; Ordner-Dialog über `THUB_TEST_PICK_DIR`):
  - Konto „Privat“ anlegen, Regel für einen Ordner, cmd-Tab dort, `claude` tippen: Die Ausgabe nennt den Ordner des Kontos im Test-Datenordner.
  - Ein Tab ausserhalb der Regel startet ohne die Variable.
  - Neustart der Test-App: Die fortgesetzte Session startet wieder mit dem Ordner des Kontos, auch nach einer geänderten Regel.
  - Entfernen bei offenem Tab abgelehnt; nach Schliessen des Tabs entfernt, Ordner liegt noch da.
  - Bildschirmfotos des Abschnitts hell und dunkel.
- [ ] Die bisherigen Tests laufen weiter, auch Fortsetzen, Aufgaben-Tab und Starter.
- [ ] Handbuch, Spezifikation von THub 2 und `docs/entwicklung.md` beschreiben das Verhalten.
- [ ] Typecheck, `npm test`, `npm run test:shells` und der Build sind grün.

## Abnahme von Hand

- [ ] Ein Konto „Privat“ anlegen und über „Anmelden“ mit dem privaten Abo anmelden; danach stehen „angemeldet“ und die E-Mail-Adresse in der Liste.
- [ ] Das heutige Konto in „Firma“ umbenennen; die E-Mail-Adresse stimmt.
- [ ] Regel für einen privaten Projektordner; ein neuer Claude-Tab dort läuft mit dem privaten Konto (in Claude mit `/status` prüfen).
- [ ] THub neu starten: Die Sessions laufen mit ihren Konten weiter.
- [ ] Das Häkchen „Einstellungen … übernehmen“ bei einem weiteren Test-Konto: settings.json und CLAUDE.md sind im neuen Ordner, sonst nichts.
- [ ] Aussehen hell und dunkel.

## Hinweise

- **Ausserhalb dieses Tickets:** Kontoname, Auswahl und Wechsel in der Leiste, von Hand gewähltes Konto eines Tabs, Limits pro Konto, Verbrauchsbalken immer an (alles Ticket 54); Deinstaller (Ticket 55).
- Die Spielregeln aus [`README.md`](README.md) gelten, besonders: geerbte `THUB_*` entfernen, Testmodus, nie in eine PowerShell mit echtem Profil tippen. Den Ordner `.claude` des Nutzers nie ändern; die Datei mit seiner Anmeldung nie lesen.
- Den Befund aus Ticket 52 zum Anmeldestand und zum Anmelden vor Beginn lesen; weicht er vom Plan hier ab, gilt er. Befunde in `docs/spikes/claude-hooks.md`, Abschnitt „Claude-Konten (Ticket 52)“; die Festlegungen stehen oben in den Punkten 5 und 6. Kurz:
  - Hook-Datei, MCP-Konfiguration und Statuszeile laufen mit einem fremden `CLAUDE_CONFIG_DIR` unverändert; der Starter setzt nur die Variable.
  - `--resume <Kennung>` mit dem falschen Ordner endet mit „No conversation found with session ID“ und Exit-Code 1; das Konto beim Fortsetzen muss also stimmen.
  - `loggedIn: true` heisst nur, dass eine Anmeldung gespeichert ist, nicht, dass sie noch gilt.
- Fundstellen:
  - Start über den Starter: `resources/shell/starter.ps1` (Abfrage `/claude/launch`, Start mit `ProcessStartInfo`), die Bash-Integration in `resources/shell/integration.bash`, die Antwort in `src/main/localApi.ts` und `claudeLaunch` im Workspace-Kern (`src/main/workspace/workspace.ts`);
  - Fortsetzen und Startbefehle: `src/main/workspace/resume.ts`; Claude-Zuordnung: `src/main/workspace/claude.ts`, Schema in `src/main/workspace/schema.ts`;
  - Vorbild für Regeln nach Ordner: Projekt-Listen (`src/main/workspace/taskLists.ts`, `projectFolder.ts`);
  - Vorbild für einen Port mit Electron als Parameter: `src/main/notifications.ts`, `src/main/autostart.ts`;
  - Einstellungen: `src/renderer/settings/SettingsDialog.tsx`, Vorbild für einen Abschnitt `TaskSettings.tsx`; Umbenennen mit Meldung wie bei Listen in `src/renderer/tasks/TasksByList.tsx`;
  - Tests: `test/workspace/claudeLink.test.ts`, `resume.test.ts`, `restore.test.ts`, `tasksTab.test.ts`, `settings.test.ts`; Starter in `test/shells/` mit `test/shells/stub/`.
