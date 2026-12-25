# Tickets für THub 2

Die Tickets zerlegen die [Spezifikation](../specs/termhub-v2.md) in Abschnitte, die sich einzeln umsetzen lassen. Die Tickets 41 bis 48 setzen die eigene Spezifikation der [Aufgaben](../specs/aufgaben.md) um (siehe [unten](#aufgaben)). Die Tickets 52 bis 55 setzen die Spezifikation [Mehrere Claude-Konten](../specs/claude-konten.md) um (siehe [unten](#claude-konten)). Die Tickets 59 bis 72 setzen die Spezifikation [Fernsteuerung zwischen Rechnern](../specs/fernsteuerung.md) um (siehe [unten](#fernsteuerung)). Die Tickets 84 bis 94 setzen die Spezifikation [App fürs Android-Handy](../specs/android-app.md) um (siehe [unten](#android-app)). Jedes Ticket ist ein durchgehender Schnitt (Kern, Oberfläche, Tests) und lässt sich für sich prüfen.

## Spielregeln

- **AFK** (Status `ready-for-agent`): Ein Agent setzt das Ticket allein um.
  - Er erfüllt die Abschnitte **„Akzeptanzkriterien“**, die alle automatisch oder am Code prüfbar sind, und liefert einen lauffähigen Stand: `npm start`, bei Bedarf ein gebautes Paket.
  - Für den Abschnitt **„Abnahme von Hand“** liefert er eine kurze Prüfliste. Die Abnahme machst du **gesammelt am Schluss** (Ticket 19), nicht nach jedem Ticket. Bis dahin gilt ein Ticket als erledigt, wenn die automatischen Kriterien erfüllt sind und der Stand auf `main` ist.
  - **Review nach jedem Ticket:** Nach der Umsetzung schaut ein Reviewer über die Commits des Tickets (`/code-review`, Stufe high). Berechtigte Befunde arbeitet der Agent ein, unberechtigte begründet er in den „Hinweisen aus der Umsetzung“; danach committet er die Nacharbeit („Ticket NN: Nacharbeit nach dem Review“) ohne Rückfrage. Pushen und einen Installer bauen nur auf Wunsch des Nutzers.
  - Agenten installieren den Installer nicht über eine bestehende THub-Installation. Zum Prüfen dient das ungepackte Paket (`release/win-unpacked`) bzw. `npm start` mit eigenem Entwicklungs-Datenordner.
- **Der Desktop des Nutzers ist tabu:** Agenten senden keine echten Maus- oder Tastatureingaben, holen keine Fenster in den Vordergrund und ändern keine Systemeinstellungen (auch nicht vorübergehend, etwa das Windows-Design). Geprüft wird über Tests, die Entwicklerwerkzeuge der App (Chrome DevTools Protocol), Fenster-Nachrichten ohne Fokuswechsel (z.B. `WM_NCHITTEST`) und Screenshots per `PrintWindow`. Was sich nur mit echter Bedienung prüfen lässt, kommt in die Prüfliste „Abnahme von Hand“.
- **Shell-Verlauf des Nutzers:** In der echten App nie Befehle in eine PowerShell mit dem echten Profil tippen; sonst landen sie im PSReadLine-Verlauf des Nutzers (`%APPDATA%\Microsoft\Windows\PowerShell\PSReadLine`). Für eigene Starts `APPDATA` und `USERPROFILE` auf einen Temp-Ordner umleiten oder einen cmd-Tab verwenden.
- **Testmodus der App:** Für jede Prüfung der echten App (`npm start`, `electron .` oder die gebaute `THub.exe`) die Umgebungsvariable `THUB_TEST_HIDDEN=1` setzen: Das Fenster öffnet ausserhalb des Bildschirms, ohne Aktivierung und ohne Taskleisten-Eintrag, speichert seine Lage nicht und kommt bei einem zweiten Start nicht nach vorne. „Ordner im Explorer öffnen“ öffnet dann kein Explorer-Fenster, der Ordner steht nur in der Ausgabe; Kopieren und Einfügen benutzen eine eigene Zwischenablage im Speicher statt der echten des Nutzers; der Ordner-Dialog von Windows geht nicht auf, als Wahl gilt `THUB_TEST_PICK_DIR` (ohne die Variable ein Abbruch). Zusätzlich `THUB_TEST_DATA_DIR=<Temp-Ordner>` setzen: Er ersetzt `%APPDATA%` als Wurzel der Datenordner (eigene Daten, eigene Einzelinstanz-Sperre). Ein umgeleitetes `APPDATA` allein genügt nicht, Electron ignoriert es. Die Prüfung nur über CDP auf der eigenen Seite fahren. Ohne `THUB_TEST_HIDDEN=1` und `THUB_TEST_DATA_DIR` die App nie starten.
- **Die installierte THub des Nutzers läuft:** Seit der Abnahme arbeitet der Nutzer in der installierten THub, oft mit genau der Claude-Sitzung darin, die die Agenten steuert. Deshalb erben Agenten-Shells `THUB_API`, `THUB_TOKEN`, `THUB_TAB_ID` und `THUB_STARTER` der echten App. Vor jedem Testlauf, jedem App-Start und jedem direkten Shell-Start diese Variablen entfernen (PowerShell: `Get-ChildItem Env:THUB_* | Remove-Item`; Bash: `unset ${!THUB_@}`). Nie Anfragen an die lokale Schnittstelle der echten App schicken; nie `THub.exe` oder andere Prozesse beenden, die der Agent nicht selbst gestartet hat; `%APPDATA%\THub` und `%LOCALAPPDATA%\Programs\THub` nicht anfassen.
- **Gebaute App:** Das gepackte `release\win-unpacked\THub.exe` ignoriert `NODE_OPTIONS`; ein Start damit öffnet ein echtes, sichtbares Fenster mit Fokus und legt `%APPDATA%\THub` an. Gepackte Prüfungen nur ohne Fenster (`ELECTRON_RUN_AS_NODE`) oder über einen eigenen Electron-Wrapper, der das Fenster ausserhalb des Bildschirms ohne Aktivierung öffnet.
- **Installer für den Nutzer:** Vorher die Version erhöhen und `CHANGELOG.md` ergänzen, falls sich an der App etwas geändert hat, committen, Tag `v<Version>` setzen und erst dann `npm run dist` (Ablauf in `docs/entwicklung.md` unter „Version und Installer“). Ein Installer entsteht nie aus einem Arbeitsstand mit Änderungen, die nicht committet sind.
- **Debug-Ports:** Für die Entwicklerwerkzeuge der App (`--remote-debugging-port`) immer einen zufälligen hohen Port verwenden, nie 9222 oder 9333; auf dem Rechner laufen andere Werkzeuge, die diese Ports nutzen. Nur mit Seiten der eigenen App verbinden.
- **HITL** (Status `ready-for-human`): Das Ticket braucht dich laufend, zum Beispiel für Rückmeldungen.
- Begriffe wie „Workspace-Kern“, „Port“, „Starter“, „Claude-Zuordnung“ oder „Einfrieren“ sind in der Spezifikation erklärt. Vor jedem Ticket die dort genannten Abschnitte lesen.

## Übersicht

| Nr. | Ticket | Typ | Blockiert durch | Stand |
|---|---|---|---|---|
| 01 | [Workspace-Kern mit Tests](01-workspace-kern-mit-tests.md) | AFK | – | erledigt |
| 02 | [Klickbarer Design-Prototyp](02-design-prototyp.md) | HITL | – | erledigt |
| 03 | [React-Oberfläche mit Tab-Leiste](03-react-tab-leiste.md) | AFK | 01, 02 | erledigt |
| 04 | [Titelleiste und Design hell/dunkel](04-titelleiste-design.md) | AFK | 03 | erledigt |
| 05 | [Ordner, Tab-Namen und Einstellungsdialog](05-ordner-und-einstellungen.md) | AFK | 04 | erledigt |
| 06 | [Shells erkennen und pro Tab wählen](06-shells.md) | AFK | 05 | erledigt |
| 07 | [Shell-Integration: Profil, aktueller Ordner, Startbefehl](07-shell-integration.md) | AFK | 06 | erledigt |
| 08 | [Verlauf normaler Tabs sichern und wiederherstellen](08-verlauf.md) | AFK | 03 | erledigt |
| 09 | [Fenster merken und nur eine Instanz](09-fenster-und-einzelinstanz.md) | AFK | 01 | erledigt |
| 10 | [Lokale Schnittstelle, Hook-Datei und Claude-Zuordnung](10-schnittstelle-und-zuordnung.md) | AFK | 01, 09 | erledigt |
| 11 | [Starter und `claude`-Ersatz](11-starter-und-ersatz.md) | AFK | 07, 10 | erledigt |
| 12 | [Claude-Sessions nach einem Neustart fortsetzen](12-claude-fortsetzen.md) | AFK | 08, 11 | erledigt |
| 13 | [Claude-Status und Prozess-Status am Tab](13-status-am-tab.md) | AFK | 11 | erledigt |
| 14 | [Hinweise im Fenster](14-hinweise.md) | AFK | 13 | erledigt |
| 15 | [Tabs schliessen mit Rückfrage und wieder öffnen](15-schliessen-und-wiederoeffnen.md) | AFK | 12, 13 | erledigt |
| 16 | [Rechtsklick-Menü und Umsortieren per Ziehen](16-rechtsklick-und-ziehen.md) | AFK | 15 | erledigt |
| 17 | [Befehlspalette](17-befehlspalette.md) | AFK | 15 | erledigt |
| 18 | [Design-Wahl und Schriftgrösse](18-design-und-schrift.md) | AFK | 05 | erledigt |
| 19 | [README und Abschluss-Prüfung auf einem frischen Rechner](19-readme-und-abschluss.md) | HITL | alle | erledigt |
| 20 | [Umbenennen in THub](20-umbenennen-thub.md) | AFK | 04, 08 | erledigt |
| 21 | [Verlauf nach dem Neustart direkt sichtbar](21-verlauf-direkt-sichtbar.md) | AFK | 08 | erledigt (verworfen) |
| 22 | [Offene Punkte aus Claudes Antworten als Hinweis](22-offene-punkte.md) | AFK | 14 | erledigt |
| 23 | [Fortsetzen ohne Starter endet nicht in einer Endlosschleife](23-fortsetzen-ohne-starter.md) | AFK | – | erledigt |
| 24 | [PowerShell in THub: flüssige Pfeiltasten, keine Befehlsvorschau](24-powershell-fluessig.md) | AFK | – | erledigt |
| 25 | [Links und Rechtsklick im Terminal](25-links-und-rechtsklick.md) | AFK | – | erledigt |
| 26 | [Tab-Leiste, neue Tabs am Ende, Stern-Farbe und Dropdown im dunklen Design](26-tableiste-und-dropdown.md) | AFK | – | erledigt |
| 27 | [Offene Punkte nur, wenn es wirklich welche gibt; Klick schliesst den Hinweis](27-offene-punkte-seltener.md) | AFK | – | erledigt |
| 28 | [Rechner wach halten](28-rechner-wach-halten.md) | AFK | – | erledigt |
| 29 | [Eigenes App-Symbol](29-app-symbol.md) | HITL | – | erledigt |
| 30 | [Versionsnummer](30-versionsnummer.md) | AFK | – | erledigt |
| 31 | [Wachhalten: Fehler zeigen und ausschalten](31-wachhalten-fehler.md) | AFK | – | erledigt |
| 32 | [Hinweise weichen der Eingabe aus](32-hinweise-ueber-der-eingabe.md) | AFK | – | erledigt |
| 33 | [Countdown von „fertig“ läuft, solange THub sichtbar ist](33-countdown-wenn-sichtbar.md) | AFK | – | erledigt |
| 34 | [Kopieren mit Ctrl+C, Einfügen mit Ctrl+V](34-ctrl-c-und-ctrl-v.md) | AFK | – | erledigt |
| 35 | [Hinweise: Abstand zur Eingabe und Lage in Claude-Tabs](35-abstand-und-claude-tabs.md) | AFK | – | erledigt |
| 36 | [Tabs zu Gruppen zusammenfassen](36-tab-gruppen.md) | AFK | – | erledigt |
| 37 | [„Arbeitet“, solange Hintergrund-Agenten rechnen](37-status-hintergrund-agenten.md) | AFK | – | erledigt |
| 38 | [Balken mit Modell, Verbrauch und Limits](38-verbrauchsbalken.md) | AFK | – | erledigt |
| 39 | [Menüs schliessen auch bei einem Klick auf die Titelleiste](39-menue-schliesst-bei-klick-auf-titelleiste.md) | AFK | – | erledigt |
| 40 | [Gruppen-Tab zeigt den Status des gewählten Tabs](40-gruppenstatus-gewaehlter-tab.md) | AFK | 37 | erledigt |
| 49 | [API-Fehler von Claude als Fehler-Hinweis](49-api-fehler-als-hinweis.md) | AFK | – | erledigt |
| 56 | [Einstellungen nach Bereichen ordnen](56-einstellungen-nach-bereichen.md) | AFK | – | erledigt |
| 57 | [Effort-Level im Verbrauchsbalken](57-effort-level-im-verbrauchsbalken.md) | AFK | – | erledigt |
| 58 | [Kein Scrollbalken in Claude-Tabs](58-kein-scrollbalken-in-claude-tabs.md) | AFK | – | erledigt |
| 74 | [Umgang mit Tabs verbessern](74-umgang-mit-tabs-verbessern.md) | HITL | – | erledigt (geschnitten in 75 bis 77) |
| 75 | [Eine Farbe pro Projekt](75-farbe-pro-projekt.md) | AFK | – | erledigt |
| 76 | [Gruppen per Ziehen bilden, ordnen und auflösen](76-gruppen-per-ziehen.md) | AFK | – | erledigt |
| 77 | [Versuch: Tabs in einer Seitenleiste](77-seitenleiste-versuch.md) | HITL | 75, 76 | erledigt (übernommen) |
| 78 | [Aufräumen nach der Seitenleiste: Tab-Leiste und Verbrauchsbalken entfernen](78-aufraeumen-nach-seitenleiste.md) | AFK | 77 | erledigt |
| 79 | [Abbild beim Ziehen in der Seitenleiste sichtbar machen](79-abbild-beim-ziehen-sichtbar.md) | AFK | 78 | erledigt |
| 80 | [Navigation wählbar: Seitenleiste links oder Tab-Leiste oben](80-navigation-waehlbar.md) | AFK | 79 | erledigt |
| 81 | [Sprach-Knopf neben Claudes Eingabe](81-claude-per-sprache.md) | AFK | – | erledigt |
| 82 | [Export und Import von Einstellungen, Tabs und Aufgaben](82-export-und-import.md) | AFK | – | erledigt |
| 83 | [Taste für die Sprachaufnahme, Enter beendet und schickt ab](83-taste-fuer-die-sprachaufnahme.md) | AFK | 81 | erledigt |

```mermaid
flowchart LR
  T01[01 Kern + Tests] --> T03[03 React + Tabs]
  T02[02 Prototyp] --> T03
  T01 --> T09[09 Fenster + Einzelinstanz]
  T03 --> T04[04 Titelleiste + Design]
  T03 --> T08[08 Verlauf]
  T04 --> T05[05 Ordner + Einstellungen]
  T05 --> T06[06 Shells]
  T05 --> T18[18 Design-Wahl + Schrift]
  T06 --> T07[07 Shell-Integration]
  T01 --> T10[10 Schnittstelle + Zuordnung]
  T09 --> T10
  T07 --> T11[11 Starter + Ersatz]
  T10 --> T11
  T08 --> T12[12 Claude fortsetzen]
  T11 --> T12
  T11 --> T13[13 Status am Tab]
  T13 --> T14[14 Hinweise]
  T12 --> T15[15 Schliessen + Wiederöffnen]
  T13 --> T15
  T15 --> T16[16 Rechtsklick + Ziehen]
  T15 --> T17[17 Befehlspalette]
  T14 --> T19[19 README + Abschluss]
  T16 --> T19
  T17 --> T19
  T18 --> T19
  T04 --> T20[20 Umbenennen in THub]
  T08 --> T20
  T08 --> T21[21 Verlauf direkt sichtbar]
  T14 --> T22[22 Offene Punkte]
```

**Parallel möglich:**
- 01 und 02 zu Beginn
- 08, 09 und 10 neben der Strecke 04 → 07
- 18, sobald 05 fertig ist
- 12 und 13
- 14 neben 15, danach 16 und 17

Tickets, die gleichzeitig am Workspace-Kern arbeiten, sollten nacheinander zusammengeführt werden.

**Tickets 75 bis 80** (aus Ticket 74, Wahl des Nutzers vom 2026-12-15, und Wunsch vom 2026-12-16):

```mermaid
flowchart LR
  T74[74 Umgang mit Tabs] --> T75[75 Farbe pro Projekt]
  T74 --> T76[76 Gruppen per Ziehen]
  T75 --> T77[77 Versuch Seitenleiste]
  T76 --> T77
  T77 --> T78[78 Aufräumen nach Seitenleiste]
  T78 --> T79[79 Abbild beim Ziehen]
  T79 --> T80[80 Navigation wählbar]
```

- **75 und 76** sind unabhängig voneinander und lassen sich nebeneinander umsetzen. Beide berühren Kern, Tab-Leiste und Fernsteuerung, deshalb nacheinander zusammenführen.
- **77** war ein Versuch im eigenen Branch `versuch/seitenleiste`, abgezweigt nach 75 und 76. Der Nutzer hat ihn nach sieben Runden Ausprobieren am 2026-12-15 übernommen: Die Seitenleiste ersetzt die Tab-Leiste oben, nur links, und ihr Fuss den Verbrauchsbalken. Fernsteuerung, Doku und das Review über alle Commits des Versuchs gehören noch zu 77; danach kommt er nach `main`.
- **78** räumt danach auf: Tab-Leiste, Liste einer Gruppe und Verbrauchsbalken, die das Fenster nicht mehr zeigt, samt ihren Tests und Hinweisen in der Entwicklungs-Doku.
- **79** macht das Abbild beim Ziehen in der Seitenleiste sichtbar; beim Aufräumen in 78 gefunden, seit 77 verdeckt.
- **80** (Wunsch vom 2026-12-16) macht die Darstellung wählbar: Seitenleiste links oder Tab-Leiste oben wie bis 0.10.0. Es holt zurück, was 78 entfernt hat, und benutzt, was 78 an gemeinsame Orte gezogen hat.
- **81** (Wunsch vom 2026-12-16, Umfang vom 2026-12-18): ein Knopf links neben Claudes Eingabe, der das Diktat von Claude Code startet; unabhängig von 80 und 82.
- **82** (Wunsch vom 2026-12-16, Anlass ein neuer Rechner): Export und Import von Einstellungen, Tabs mit Gruppen und Aufgaben; unabhängig von 80 und 81.
- **83** (Wunsch vom 2026-12-18) baut auf 81 auf: eine wählbare Taste statt des Klicks, auch aus anderen Programmen, und Enter beendet die Aufnahme und schickt den Text ab.

## Aufgaben

Die Tickets 41 bis 48 setzen die [Spezifikation der Aufgaben](../specs/aufgaben.md) um: Aufgaben über Claude erfassen, an sie erinnern und sie im Aufgaben-Tab überblicken. Begriffe wie „Aufgaben-Kern“, „Aufgaben-Tab“, „Aufgaben-Ordner“, „Termin“, „Frist“, „Ordnungswert“, „Projektordner“ und „quittieren“ erklärt diese Spezifikation. Die Spielregeln oben gelten unverändert, dazu:

- **Keine echten Benachrichtigungen, kein echter Autostart:** Agenten erzeugen nie eine echte Windows-Benachrichtigung und nie einen echten Eintrag „Mit Windows starten“. Im Testmodus schreiben beide Ports nur eine Zeile in die Ausgabe.
- **Aufgaben-Tab in der Test-App:** Er startet Claude von selbst. Für Prüfungen der Test-App deshalb den Ordner von `claude.exe` aus dem PATH nehmen oder das nachgemachte `claude` aus `test/shells/stub/` vorne in den PATH stellen, ausser ein Ticket verlangt ausdrücklich echtes Claude.
- **Echtes Claude mit Verbindung zur API** (Tickets 42 und 43). Der Aufbau aus Ticket 35 in `docs/entwicklung.md` hat keine Verbindung zur API und taugt dafür nicht. Stattdessen:
  - **Start:** Test-App im Testmodus mit eigenem Datenordner und einem cmd-Tab (`window.thub.send({ type: 'createTab', shellId: 'cmd' })`). Darin ein Startskript (`.cmd`) im Temp-Ordner aufrufen, das:
    - die geerbten `CLAUDE*`-Variablen leert;
    - den Ordner von `claude.exe` hinten an den PATH hängt;
    - in den Arbeitsordner im Temp-Ordner wechselt (für Ticket 43 ein Git-Repository dort);
    - Claude über den Starter startet: `powershell.exe -NoProfile -NoLogo -ExecutionPolicy Bypass -File "%THUB_STARTER%" --model haiku`.
  - **Konfiguration:** Claude läuft mit der Konfiguration des Nutzers, also ohne eigenes `CLAUDE_CONFIG_DIR`, ohne Platzhalter-Schlüssel und ohne umgeleitetes `ANTHROPIC_BASE_URL`. `THUB_*` im Tab stammen von der Test-App, nicht von der echten THub.
  - **Eingaben:** Prompts über `window.thub.send({ type: 'writeToTab', … })` auf der eigenen Seite, hier ausdrücklich mit Enter. Den Vertrauensdialog im Temp-Ordner bestätigen. Keine Rückfrage bestätigen, die ausserhalb des Temp-Ordners schreibt.
  - **Grenzen:** nur so viele Prompts, wie das Ticket nennt; harte Zeitgrenze für jeden Start; Ende mit `/exit`, danach den eigenen Prozessbaum der App beenden.
  - **Ablesen** über CDP (`window.thub.loadSnapshot()`) und die `aufgaben.json` im Test-Datenordner.

| Nr. | Ticket | Typ | Blockiert durch | Stand |
|---|---|---|---|---|
| 41 | [Vorprüfung: Aufgaben-Werkzeuge mit echtem Claude Code](41-vorpruefung-aufgaben-werkzeuge.md) | AFK | – | erledigt |
| 42 | [Aufgaben über Claude erfassen und abfragen](42-aufgaben-ueber-claude-erfassen.md) | AFK | 41 | erledigt |
| 43 | [Aufgaben landen in der Liste des Projekts](43-projekt-listen.md) | AFK | 42 | erledigt |
| 44 | [Aufgaben-Tab mit Claude](44-aufgaben-tab.md) | AFK | 42 | erledigt |
| 45 | [Übersicht mit Zeitleiste und Zahl am Knopf](45-uebersicht-und-zahl.md) | AFK | 44 | erledigt |
| 46 | [Aufgaben von Hand bearbeiten und Listen verwalten](46-bearbeiten-und-listen-verwalten.md) | AFK | 43, 45 | erledigt |
| 47 | [Erinnerungen mit Hinweis und Windows-Benachrichtigung](47-erinnerungen.md) | AFK | 46 | erledigt |
| 48 | [Einstellungen für Aufgaben und Start mit Windows](48-einstellungen-und-autostart.md) | AFK | 47 | erledigt |
| 50 | [Kurzmeldung oben rechts, wenn eine Aufgabe erfasst wurde](50-kurzmeldung-aufgabe-erfasst.md) | AFK | 47 | erledigt |
| 51 | [Mehrere Termine pro Aufgabe](51-mehrere-termine.md) | AFK | – | erledigt |
| 73 | [Erinnerungen an Aufgaben oben rechts](73-erinnerungen-oben-rechts.md) | AFK | – | erledigt |

```mermaid
flowchart LR
  T41[41 Vorprüfung] --> T42[42 Erfassen über Claude]
  T42 --> T43[43 Projekt-Listen]
  T42 --> T44[44 Aufgaben-Tab mit Claude]
  T44 --> T45[45 Übersicht + Zahl]
  T43 --> T46[46 Bearbeiten + Listen]
  T45 --> T46
  T46 --> T47[47 Erinnerungen]
  T47 --> T48[48 Einstellungen + Autostart]
  T47 --> T50[50 Kurzmeldung „erfasst“]
  T50 --> T73[73 Erinnerungen oben rechts]
```

- **Parallel möglich:** 43 neben 44 und 45. Alle arbeiten am Workspace-Kern; nacheinander zusammenführen.
- **Ticket 50** (Kurzmeldung, Wunsch vom 2026-12-01) kommt nach 47 und kann neben 48 laufen; beide nacheinander zusammenführen.
- **Ticket 51** (mehrere Termine, Wunsch vom 2026-12-02) baut auf 41–50 auf, die alle erledigt sind. Es ändert Datenmodell, Erinnerungen, Werkzeuge und Übersicht; neben 49 möglich, nacheinander zusammenführen.
- **Ticket 73** (Erinnerungen oben rechts, Wunsch vom 2026-12-15) baut auf 47 und 50 auf, die erledigt sind. Es ändert nur die Oberfläche der Hinweise.
- **Ticket 49** (API-Fehler) ist unabhängig von den Aufgaben. Es berührt Hinweise und Status im Kern; neben 47 nacheinander zusammenführen.
- **Ab Ticket 42** lässt sich über Claude erfassen und abfragen, **ab 45** gibt es die Übersicht, **ab 47** die Erinnerungen.
- **Abweichungen von der Reihenfolge der Spezifikation:**
  - Die gemeinsame Zeitleiste kommt schon mit Ticket 42, weil die Werkzeuge nach ihr gruppieren.
  - Der Aufgaben-Tab mit Claude (44) kommt vor der Übersicht (45), damit es nie einen Aufgaben-Tab ohne Shell gibt.

## Claude-Konten

Die Tickets 52 bis 55 setzen die [Spezifikation „Mehrere Claude-Konten“](../specs/claude-konten.md) um: weitere Claude-Konten mit eigenem Konfigurationsordner, Zuordnung über Standard-Konto und Regeln nach Ordner, Anzeige und Wechsel in der Leiste unten, Limits pro Konto und auf Wunsch alle Daten beim Deinstallieren löschen. Die Spielregeln oben gelten unverändert, dazu:

- **Konfiguration des Nutzers:** Den Ordner `.claude` und `.claude.json` nie ändern; die Datei mit der Anmeldung nie lesen oder kopieren. Nur lesende Aufrufe wie `claude auth status` sind für den heutigen Ordner erlaubt.
- **Keine echte Anmeldung:** Agenten melden kein echtes Konto an oder ab. Prompts nur gegen den nachgemachten API-Server aus Ticket 49 mit eigenem `CLAUDE_CONFIG_DIR` und Platzhalter-Schlüssel. Die Anmeldung eines Abos im Browser macht der Nutzer in der Abnahme.
- **Keine echte Deinstallation:** Agenten deinstallieren THub nie.
- **Konten in der Test-App** (seit Ticket 53): Im Testmodus laufen Anmeldestand, Anmelden und Abmelden des heutigen Kontos mit einem eigenen Ordner unter dem Test-Datenordner (`claude-konten\standard-testmodus`), nie gegen `%USERPROFILE%\.claude`; ebenso liest „übernehmen“ dort. Claude-Sessions im Tab (Starter) erben dagegen die Umgebung der Test-App: Den Ordner von `claude.exe` deshalb weiterhin aus dem PATH nehmen und ein nachgemachtes `claude` vorne einsetzen.

| Nr. | Ticket | Typ | Blockiert durch | Stand |
|---|---|---|---|---|
| 52 | [Vorprüfung: Claude-Konten mit echtem Claude Code](52-vorpruefung-claude-konten.md) | AFK | – | erledigt |
| 53 | [Claude-Konten verwalten und Claude mit dem richtigen Konto starten](53-claude-konten-und-start.md) | AFK | 52 | erledigt |
| 54 | [Konto in der Leiste: anzeigen, wechseln und Limits pro Konto](54-konto-in-der-leiste.md) | AFK | 53 | erledigt |
| 55 | [Deinstaller: auf Wunsch alle Daten löschen](55-deinstaller-alle-daten-loeschen.md) | AFK | – | erledigt |

```mermaid
flowchart LR
  T52[52 Vorprüfung] --> T53[53 Konten + Start]
  T53 --> T54[54 Leiste + Wechsel]
  T55[55 Deinstaller]
```

- **Parallel möglich:** 55 neben allen anderen; es berührt nur das Skript des Installers.
- **Ab Ticket 53** laufen Tabs nach Regeln mit dem richtigen Konto, **ab 54** siehst und wechselst du das Konto in der Leiste.

## Fernsteuerung

Die Tickets 59 bis 72 setzen die [Spezifikation „Fernsteuerung zwischen Rechnern“](../specs/fernsteuerung.md) um: THub auf einem Rechner zeigt und steuert die Tabs von THub auf einem anderen, über einen Vermittler im eigenen Cloudflare-Konto und ohne weitere Software. Begriffe wie „Vermittler“, „Freigabe“, „Kopplung“, „Gastgeber“, „Gast“, „Steuerung“, „Spiegel“ und „Bild“ erklärt diese Spezifikation. Die Spielregeln oben gelten unverändert, dazu:

- **Kein echtes Cloudflare:** Agenten rufen die API von Cloudflare nie auf, auch nicht ohne Schlüssel, und führen nie `wrangler deploy` aus. Der Vermittler läuft für Tests in `miniflare` auf `127.0.0.1` mit zufälligem Port und immer mit `cf: false`; sonst holt `miniflare` beim Start Angaben zum Standort bei Cloudflare. Die einzige Ausnahme ist Ticket 72; dort gibt der Nutzer seinen Schlüssel selbst in THub ein.
- **Zwei Test-Apps:** Für Prüfungen mit zwei Rechnern zwei Test-Apps mit `THUB_TEST_HIDDEN=1`, je eigenem `THUB_TEST_DATA_DIR`, eigenem zufälligem Debug-Port und `--disable-features=CalculateNativeWinOcclusion` starten; ohne die Option starten Shells einer verdeckten Test-App erst nach 25 bis 30 Sekunden (Ticket 59). Beide gehören dem Agenten; nie eine davon mit der echten THub des Nutzers koppeln.
- **Versteckt bis Ticket 72:** In der installierten THub gibt es die Fernsteuerung nicht. Ein Installer, der vorher für etwas anderes entsteht, darf sie nicht zeigen. Ticket 72 hat die Bedingung auf `fernsteuerung` weggenommen; ein Installer aus diesem Stand zeigt sie, ausgeliefert wird aber erst nach dem Probelauf und auf Wunsch des Nutzers.
- **Nie echt:** keine echte Zwischenablage, kein echter Schlaf, keine geänderten Energieeinstellungen.
- **Sicherheit im Review:** Das Review der Tickets 62 bis 71 prüft zusätzlich ausdrücklich, was ein Gast ohne Berechtigung erreicht und ob ein Geheimnis in Ausgabe, Datei oder Ereignis gelangt.

| Nr. | Ticket | Typ | Blockiert durch | Stand |
|---|---|---|---|---|
| 59 | [Vorprüfung: Fernsteuerung ohne Cloudflare-Konto](59-vorpruefung-fernsteuerung.md) | AFK | – | erledigt |
| 60 | [Umbau: Die Oberfläche bekommt ihren Rechner hineingereicht](60-oberflaeche-mit-rechner.md) | AFK | – | erledigt |
| 61 | [Umbau: Der Workspace-Kern kennt mehrere Seiten, und eine steuert](61-kern-mit-steuernder-seite.md) | AFK | – | erledigt |
| 62 | [Vermittler und Verbindung](62-vermittler-und-verbindung.md) | AFK | 59 | erledigt |
| 63 | [Vermittler bei Cloudflare einrichten](63-einrichten-bei-cloudflare.md) | AFK | 62 | erledigt |
| 64 | [Rechner koppeln und freigeben](64-koppeln-und-freigabe.md) | AFK | 62 | erledigt |
| 65 | [Umschalter und Tabs eines entfernten Rechners](65-umschalter-und-entfernte-tabs.md) | AFK | 60, 64 | erledigt |
| 66 | [Terminals eines entfernten Rechners live mitsehen](66-terminals-live-mitsehen.md) | AFK | 65 | erledigt |
| 67 | [Entfernten Rechner steuern und die Steuerung übernehmen](67-steuern-und-uebernehmen.md) | AFK | 61, 66 | erledigt |
| 68 | [Zwischenablage, Ordner und Links beim entfernten Rechner](68-zwischenablage-ordner-links.md) | AFK | 67 | erledigt |
| 69 | [Hinweise von allen Rechnern](69-hinweise-von-allen-rechnern.md) | AFK | 67 | erledigt |
| 70 | [Freigegebenen Rechner wach halten, einschlafen lassen, Rückfrage beim Schliessen](70-wachhalten-und-schliessen.md) | AFK | 67 | erledigt |
| 71 | [Sparsam übertragen und Tageslimit](71-sparsam-uebertragen.md) | AFK | 69 | erledigt |
| 72 | [Fernsteuerung freischalten: echtes Cloudflare, Handbuch, Abnahme](72-fernsteuerung-freischalten.md) | HITL | 63, 68, 70, 71 | erledigt |

```mermaid
flowchart LR
  T59[59 Vorprüfung] --> T62[62 Vermittler + Verbindung]
  T62 --> T63[63 Einrichten bei Cloudflare]
  T62 --> T64[64 Koppeln + Freigabe]
  T60[60 Umbau Oberfläche] --> T65[65 Umschalter + Tabs]
  T64 --> T65
  T65 --> T66[66 Live mitsehen]
  T61[61 Umbau Kern] --> T67[67 Steuern]
  T66 --> T67
  T67 --> T68[68 Zwischenablage, Ordner, Links]
  T67 --> T69[69 Hinweise]
  T67 --> T70[70 Wachhalten + Schliessen]
  T69 --> T71[71 Sparsam übertragen]
  T63 --> T72[72 Freischalten + Abnahme]
  T68 --> T72
  T70 --> T72
  T71 --> T72
```

- **Parallel möglich:** 59, 60 und 61 zu Beginn; 63 neben 64 bis 71; 68, 69 und 70 nebeneinander. 61 und 66 bis 70 arbeiten am Workspace-Kern und werden nacheinander zusammengeführt.
- **Ab Ticket 66** sieht man den anderen Rechner live, **ab 67** lässt er sich steuern; ausgeliefert wird erst nach **72**.

## Android-App

Die Tickets 84 bis 94 setzen die [Spezifikation „App fürs Android-Handy“](../specs/android-app.md) um: eine eigene App, die als weiterer Gast der Fernsteuerung die Tabs von THub zeigt und steuert. Sie kommt nicht in den Google Play Store; Ziel ist eine eigene APK, die der Nutzer von Hand aufs Handy lädt und installiert. Begriffe wie „Hülle“, „Seite“, „Gast-Kern“, „Gerätezugang“, „Freischalten“ und „gesperrte Sitzung“ erklärt diese Spezifikation. Die Spielregeln oben und die der [Fernsteuerung](#fernsteuerung) gelten unverändert, dazu:

- **Modelle** (Wunsch des Nutzers vom 2026-12-25): Wie die App aussieht, entwerfen Agenten mit Fable 5.2, höchstens zwei. Das gilt für Ticket 94 und für spätere Fragen des Aussehens. Alles andere, auch die Umsetzung des Entwurfs, entsteht mit Opus 5.6.
- **Das Handy des Nutzers ist tabu:** Agenten sprechen es nie an, auch nicht, wenn es per USB angeschlossen ist. Jeder Aufruf von `adb` nennt ausdrücklich den eigenen Emulator (`-s emulator-…`). Was ein echtes Handy braucht, steht in der „Abnahme von Hand“.
- **Emulator ohne Fenster und ohne Ton** (`-no-window -no-audio`), mit eigenem Gerät im Ordner des Agenten. Der Agent beendet nur, was er selbst gestartet hat, und schaltet dafür keine Windows-Funktion ein.
- **Nichts von Google ausser dem SDK:** kein Google-Konto, kein Play Store, keine Play-Dienste, kein Firebase, keine Registrierung als Entwickler. Die Lizenzen des SDK nimmt der Nutzer selbst an.
- **Schlüssel zum Unterschreiben:** Agenten unterschreiben mit einem eigenen Schlüssel in einem Temp-Ordner. Den des Nutzers legen sie nicht an, lesen ihn nicht und kopieren ihn nicht. Das Repository ist öffentlich: keine Schlüssel, keine APK, keine Gerätenamen.
- **Fremde Pakete auf dem Handy** nur, wenn das Ticket sie nennt, mit fester Version, und mit Begründung in den Hinweisen.
- **Sicherheit im Review:** Das Review der Tickets 85 bis 92 prüft ausdrücklich, was ein gesperrtes, ein entferntes und ein fremdes Gerät erreicht und ob ein Geheimnis in Ausgabe, Datei, Benachrichtigung oder APK gelangt.

| Nr. | Ticket | Typ | Blockiert durch | Stand |
|---|---|---|---|---|
| 84 | [Vorprüfung: Android-App mit Wegwerf-Code](84-vorpruefung-android-app.md) | AFK, mit Messung auf dem Handy | – | offen |
| 85 | [Umbau: Der Gast-Kern läuft auch ohne Node](85-gast-kern-ohne-node.md) | AFK | 84 | offen |
| 86 | [Vermittler: eigener Zugang pro Handy, der sich sperren lässt](86-geraetezugang-beim-vermittler.md) | AFK | 84 | offen |
| 87 | [App-Hülle und eine APK zum Installieren](87-app-huelle-und-apk.md) | AFK | 84, 94 | offen |
| 88 | [Handy koppeln und die Tabs sehen](88-handy-koppeln-und-tabs-sehen.md) | AFK | 85, 86, 87 | offen |
| 89 | [Freischalten mit Fingerabdruck, durchgesetzt vom Rechner](89-freischalten-mit-fingerabdruck.md) | AFK | 88 | offen |
| 90 | [Terminal auf dem Handy mitsehen](90-terminal-auf-dem-handy-mitsehen.md) | AFK | 89 | offen |
| 91 | [Vom Handy aus steuern](91-vom-handy-aus-steuern.md) | AFK | 90 | offen |
| 92 | [Hinweise auf dem Handy, auch im Hintergrund](92-hinweise-auf-dem-handy.md) | AFK | 90, Messung aus 84 | offen |
| 93 | [Android-App: echter Vermittler, Handbuch, Abnahme auf dem Handy](93-android-app-abnahme.md) | HITL | 91, 92 | offen |
| 94 | [Klickbarer Design-Prototyp der Android-App](94-design-prototyp-android-app.md) | HITL | – | in Arbeit |

```mermaid
flowchart LR
  T84[84 Vorprüfung] --> T85[85 Gast-Kern ohne Node]
  T84 --> T86[86 Gerätezugang]
  T84 --> T87[87 Hülle + APK]
  T94[94 Design-Prototyp] --> T87
  T85 --> T88[88 Koppeln + Tabs]
  T86 --> T88
  T87 --> T88
  T88 --> T89[89 Freischalten]
  T89 --> T90[90 Mitsehen]
  T90 --> T91[91 Steuern]
  T90 --> T92[92 Hinweise]
  T91 --> T93[93 Abnahme]
  T92 --> T93
```

- **94 zuerst oder neben 84:** Der Nutzer gibt das Aussehen am Prototyp frei, bevor mit 87 die erste Oberfläche entsteht. Die Tickets 87 bis 92 folgen ihm.
- **Parallel möglich:** 85, 86 und 87 nach der Vorprüfung; 91 und 92 nebeneinander, nacheinander zusammenführen (beide ändern Gastgeber-Seite und Kern).
- **Ab Ticket 87** gibt es eine APK zum Installieren, **ab 90** sieht man die Terminals, **ab 91** lassen sie sich steuern. 89 kommt bewusst vor 90: Das Handy bekommt nie Inhalt, bevor es sich freischalten muss.
- **Der Vermittler bei Cloudflare** braucht fürs Handy eine neue Version (86). Der Nutzer lädt sie in 93 mit einem neuen Schlüssel von Cloudflare hoch; will er die App vorher mit seinem echten Vermittler ausprobieren, schon nach 88.
