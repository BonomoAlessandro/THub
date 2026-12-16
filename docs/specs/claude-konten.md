# THub: Mehrere Claude-Konten

> Status: `ready-for-agent`
> Entstanden aus einer Befragung am 2026-12-03 (vier Runden). Baut auf THub 2 auf ([termhub-v2.md](termhub-v2.md)): Begriffe wie „Workspace-Kern“, „Port“, „Starter“, „Hook-Datei“, „lokale Schnittstelle“, „Claude-Tab“, „Claude-Zuordnung“, „Hinweis“ und „Datenordner“ haben dort ihre Bedeutung; den Aufgaben-Tab beschreibt [aufgaben.md](aufgaben.md), den Verbrauchsbalken Ticket 38. Umsetzung in den Tickets 52 bis 55 ([docs/tickets](../tickets/README.md#claude-konten)).

## Problemstellung

Ich arbeite in THub mit Claude in mehreren Projekten, und nicht alle gehören zum selben Claude-Konto. Für die Firma habe ich ein Firmen-Abo, für eigene Projekte ein privates Abo. Claude Code kennt pro Konfigurationsordner genau eine Anmeldung, und THub startet jede Session mit dem normalen Ordner `.claude`.

- Will ich in einem Tab mit dem privaten Konto arbeiten, muss ich mich ab- und wieder anmelden. Damit gilt das andere Konto plötzlich auch für alle anderen Tabs.
- Firmenarbeit landet so auf dem privaten Konto und umgekehrt, samt Verbrauch, Verlauf und Gedächtnis.
- Der Verbrauchsbalken zeigt die Limits aus der neuesten Antwort irgendeines Claude-Tabs. Mit zwei Konten würde er die beiden vermischen.
- Ich sehe nirgends, mit welchem Konto ein Tab gerade läuft.

## Lösung

THub führt mehrere Claude-Konten nebeneinander, jedes unter einem Namen, den ich vergebe, etwa „Firma“ und „Privat“.

- **Getrennte Konten:** Jedes weitere Konto bekommt einen eigenen Konfigurationsordner von Claude Code im Datenordner von THub, mit eigener Anmeldung, eigenen Einstellungen, Plugins, eigenem Gedächtnis und Verlauf. Mein heutiges Konto bleibt, wie es ist, und erscheint als erstes Konto „Standard“.
- **Automatische Zuordnung:** Ein Standard-Konto und Regeln nach Ordner („alles unter `C:\workspace\custom` läuft mit Privat“) bestimmen, mit welchem Konto eine neue Claude-Session startet. Eine Session behält ihr Konto, auch beim Fortsetzen nach einem Neustart.
- **Anzeigen und Wechseln in der Leiste unten:** Ab zwei Konten steht links im Verbrauchsbalken der Name des Kontos des aktiven Tabs. Ein Klick öffnet die Auswahl; ein Wechsel startet Claude im Tab nach einer Rückfrage als neue Session mit dem anderen Konto. Der Verbrauchsbalken zeigt die Limits genau dieses Kontos und lässt sich nicht mehr ausschalten.
- **Verwalten in den Einstellungen:** Ein Abschnitt „Claude-Konten“ listet die Konten mit Anmeldestand und E-Mail-Adresse. Dort lege ich Konten an, melde sie an und ab, benenne sie um, wähle das Standard-Konto und pflege die Regeln.
- **Deinstallation:** Der Deinstaller kann auf Wunsch alle Daten von THub löschen, auch die weiteren Konten. Mein normaler Ordner `.claude` bleibt immer unberührt.

## User Stories

### Konten einrichten

1. Als Nutzer möchte ich, dass sich mit nur einem Konto nichts ändert, damit THub ohne Einrichtung weiter so funktioniert wie bisher.
2. Als Nutzer möchte ich mein heutiges Konto in der Liste als erstes Konto „Standard“ sehen, damit ich es nicht erst einrichten muss.
3. Als Nutzer möchte ich mein heutiges Konto umbenennen können (etwa in „Firma“), damit die Namen zu meinem Alltag passen.
4. Als Nutzer möchte ich, dass sich mein heutiges Konto nicht entfernen lässt, weil es der Ordner ist, den Claude auch ausserhalb von THub benutzt.
5. Als Nutzer möchte ich ein weiteres Konto mit einem eigenen Namen anlegen können, damit ich etwa ein privates Abo neben dem Firmen-Abo nutzen kann.
6. Als Nutzer möchte ich, dass Namen von Konten eindeutig sein müssen (ohne Unterschied von Gross- und Kleinschreibung) und nicht leer sein dürfen, damit ich Konten nie verwechsle.
7. Als Nutzer möchte ich, dass ein neues Konto leer startet, damit Firmen-Plugins, Firmen-Verbindungen und Berechtigungen nicht ungewollt ins private Konto wandern.
8. Als Nutzer möchte ich beim Anlegen per Häkchen einmalig meine Einstellungen (settings.json) und meine persönliche CLAUDE.md aus dem Standard-Konto übernehmen können, damit ich nicht alles von Hand nachbauen muss, wenn ich das will.
9. Als Nutzer möchte ich, dass dieses Häkchen anfangs aus ist, damit nichts aus dem Firmenkonto übernommen wird, ohne dass ich es bewusst wähle.
10. Als Nutzer möchte ich mit „Anmelden“ einen Tab öffnen können, in dem Claude für dieses Konto die Anmeldung zeigt, damit ich mich wie gewohnt über den Browser anmelde.
11. Als Nutzer möchte ich, dass THub danach von selbst erkennt, dass das Konto angemeldet ist, und es in der Liste zeigt, damit ich nichts bestätigen muss.
12. Als Nutzer möchte ich zu jedem Konto die E-Mail-Adresse bzw. Organisation sehen, wie Claude sie meldet, damit ich merke, wenn sich hinter „Privat“ versehentlich das Firmenkonto angemeldet hat.
13. Als Nutzer möchte ich ein Konto abmelden können, damit ich die Anmeldung wechseln oder ein Konto stilllegen kann.
14. Als Nutzer möchte ich jedes Konto zum Standard-Konto machen können, damit neue Sessions ohne passende Regel mit dem Konto starten, das ich am meisten brauche.

### Konten entfernen

15. Als Nutzer möchte ich ein weiteres Konto entfernen können, wenn ich es nicht mehr brauche.
16. Als Nutzer möchte ich, dass das nur geht, wenn kein offener Tab das Konto nutzt, und dass THub mir sonst diese Tabs nennt, damit keine laufende Session ihr Konto verliert.
17. Als Nutzer möchte ich vor dem Entfernen eine Rückfrage, die nennt, welche Regeln nach Ordner mit dem Konto verschwinden.
18. Als Nutzer möchte ich, dass der Ordner eines entfernten Kontos liegen bleibt, bis ich THub mit „alle Daten löschen“ deinstalliere, damit Anmeldung und Verlauf nicht mit einem Klick verloren gehen.
19. Als Nutzer möchte ich, dass mein heutiges Konto wieder Standard wird, wenn ich das Standard-Konto entferne, damit es immer ein Standard-Konto gibt.
20. Als Nutzer möchte ich, dass ein geschlossener Tab eines entfernten Kontos beim Wiederöffnen mit dem Standard-Konto in einer neuen Session startet, damit er nicht ins Leere läuft.
21. Als Nutzer möchte ich, dass ein neu angelegtes Konto immer einen neuen, leeren Ordner bekommt, auch wenn es heisst wie ein früher entferntes.

### Regeln nach Ordner

22. Als Nutzer möchte ich Regeln „Ordner → Konto“ anlegen können, damit Tabs in meinen privaten Projekten automatisch mit dem privaten Konto laufen.
23. Als Nutzer möchte ich den Ordner einer Regel über den Ordner-Dialog von Windows wählen, damit ich keine Pfade tippen muss.
24. Als Nutzer möchte ich, dass eine Regel auch für alle Unterordner gilt, damit eine Regel für `C:\workspace\custom` alle Projekte darunter abdeckt.
25. Als Nutzer möchte ich, dass bei mehreren passenden Regeln die genaueste gewinnt (der längste passende Pfad), damit ich Ausnahmen für einzelne Unterordner festlegen kann.
26. Als Nutzer möchte ich, dass ohne passende Regel das Standard-Konto gilt.
27. Als Nutzer möchte ich, dass der Ordner zählt, in dem Claude startet (der aktuelle Ordner des Tabs in diesem Moment, also auch nach `cd`), damit die Regel zu dem Projekt passt, in dem ich wirklich arbeite.
28. Als Nutzer möchte ich, dass Gross- und Kleinschreibung und ein abschliessender Trenner im Pfad keine Rolle spielen.
29. Als Nutzer möchte ich Regeln ändern und entfernen können.
30. Als Nutzer möchte ich, dass eine geänderte Regel nur für neue Sessions gilt, damit laufende und fortgesetzte Sessions nicht plötzlich das Konto wechseln.

### Sessions und Konten

31. Als Nutzer möchte ich, dass jede neue Claude-Session in einem Tab ihr Konto automatisch aus Regeln und Standard-Konto bekommt.
32. Als Nutzer möchte ich, dass das auch gilt, wenn ich in einem Shell-Tab selbst `claude` tippe, damit es keinen Unterschied macht, wie Claude startet.
33. Als Nutzer möchte ich, dass THub sich zu jeder Session ihr Konto merkt und sie nach einem Neustart von THub mit genau diesem Konto fortsetzt, damit das Gespräch nicht verloren geht.
34. Als Nutzer möchte ich, dass das auch beim Wiederöffnen eines geschlossenen Tabs gilt.
35. Als Nutzer möchte ich, dass ein von Hand gewähltes Konto beim Tab bleibt, auch für spätere neue Sessions darin und nach einem Neustart von THub, bis ich wieder wechsle.
36. Als Nutzer möchte ich, dass der Aufgaben-Tab mit dem Standard-Konto läuft und sich wie jeder Tab umstellen lässt.
37. Als Nutzer möchte ich, dass Status am Tab, Hinweise, offene Punkte, Verbrauchsbalken und Aufgaben-Werkzeuge in jedem Konto genauso funktionieren.
38. Als Nutzer möchte ich, dass Claude ausserhalb von THub unverändert mit meinem normalen Ordner `.claude` läuft.
39. Als Nutzer möchte ich, dass THub Claude auch mit einem nicht angemeldeten Konto startet und Claude die Anmeldung im Tab selbst zeigt, damit ich mich dort direkt anmelden kann.

### Anzeige und Wechsel in der Leiste unten

Geändert mit Ticket 77 ([termhub-v2.md](termhub-v2.md), User Stories 126 und 127): Den Verbrauchsbalken unten gibt es nicht mehr. Was die User Stories dieses Abschnitts der Leiste unten zuschreiben (Konto ab zwei Konten, Auswahl, Rückfrage, Limits des Kontos, Stand der anderen Konten im Tooltip), zeigt der Fuss der Seitenleiste, ebenfalls nur in Claude-Tabs.

40. Als Nutzer möchte ich, dass der Verbrauchsbalken immer da ist, sobald der aktive Tab eine Claude-Session hat, und in einem normalen Terminal-Tab nie, und dass die Einstellung zum Ausschalten wegfällt, damit ich das Konto jederzeit sehe und wechseln kann.
41. Als Nutzer möchte ich ab zwei Konten links im Verbrauchsbalken den Namen des Kontos sehen, mit dem der aktive Tab läuft.
42. Als Nutzer möchte ich, dass der Tooltip des Kontonamens die E-Mail-Adresse bzw. Organisation zeigt, wie Claude sie meldet.
43. Als Nutzer möchte ich bei einem nicht angemeldeten Konto „Privat · nicht angemeldet“ lesen, damit ich weiss, warum Claude nach einer Anmeldung fragt.
44. Als Nutzer möchte ich mit einem Klick auf den Kontonamen eine Auswahl öffnen, die alle Konten nennt und das aktuelle mit einem Haken markiert.
45. Als Nutzer möchte ich in dieser Auswahl einen Eintrag „Konten verwalten …“, der die Einstellungen beim Abschnitt „Claude-Konten“ öffnet (seit Ticket 56 ein eigener Bereich der Einstellungen).
46. Als Nutzer möchte ich beim Wechsel eine Rückfrage („Claude in diesem Tab mit dem Konto Privat neu starten? Das Gespräch beginnt neu.“), damit ich nicht aus Versehen ein laufendes Gespräch beende.
47. Als Nutzer möchte ich in der Rückfrage eine Warnung, wenn Claude gerade arbeitet.
48. Als Nutzer möchte ich, dass THub nach der Bestätigung Claude im Tab beendet und im selben Ordner eine neue Session mit dem gewählten Konto startet, ohne dass sich die Shell des Tabs schliesst.
49. Als Nutzer möchte ich, dass das alte Gespräch im Ordner des alten Kontos erhalten bleibt, damit ich es bei Bedarf ausserhalb von THub noch fortsetzen kann.
50. Als Nutzer möchte ich, dass ein Abbruch der Rückfrage nichts ändert.
51. Als Nutzer möchte ich, dass der Verbrauchsbalken die Limits des Kontos des aktiven Tabs zeigt, damit ich sehe, wie viel ich in genau diesem Konto noch habe.
52. Als Nutzer möchte ich im Tooltip des Verbrauchsbalkens den letzten bekannten Stand der anderen Konten sehen, mit Name und Zeitpunkt.
53. Als Nutzer möchte ich, dass ein Konto ohne bisherige Meldung „noch keine Angaben“ zeigt, statt Zahlen eines anderen Kontos.

### Tab

54. Als Nutzer möchte ich, dass der Tooltip eines Claude-Tabs sein Konto nennt, ohne dass die Tab-Leiste dafür Platz braucht.

### Deinstallation

55. Als Nutzer möchte ich im Deinstaller ein Häkchen „Auch alle Daten von THub löschen (Tabs, Verlauf, Aufgaben und die weiteren Claude-Konten)“, damit beim Entfernen von THub keine Konten zurückbleiben, wenn ich das will.
56. Als Nutzer möchte ich, dass dieses Häkchen anfangs aus ist, damit eine Deinstallation zum Neuinstallieren nichts verliert.
57. Als Nutzer möchte ich, dass ein Update nie Daten löscht.
58. Als Nutzer möchte ich, dass mein normaler Ordner `.claude` dabei immer unberührt bleibt.

### Daten

59. Als Nutzer möchte ich, dass Konten, Standard-Konto, Regeln und die Zuordnung von Tabs und Sessions einen Neustart von THub überstehen.
60. Als Nutzer möchte ich, dass die Entwicklungs-THub mit ihrem eigenen Datenordner auch ihre eigenen Konten hat und die installierte THub nie berührt.

## Implementierungsentscheidungen

### Überblick

- **Trennung über `CLAUDE_CONFIG_DIR`:** Laut Doku von Claude Code verlegt die Variable den ganzen Ordner `.claude` samt `.claude.json` und, unter Windows, die Anmeldung (`.credentials.json`). Das ist der dokumentierte Weg, gleichzeitig mit mehreren Konten angemeldet zu sein. Ein Schlüssel pro Konto aus `claude setup-token` wurde verworfen: Er teilte Einstellungen, Plugins und Verlauf, müsste jährlich erneuert und von THub gespeichert werden, und ob die Limits in der Statuszeile damit erscheinen, ist nicht dokumentiert.
- **Die Variable gehört in die Umgebung des Prozesses:** Eine Einstellungsdatei (auch `--settings`) kann `CLAUDE_CONFIG_DIR` nicht setzen. Der Starter setzt sie deshalb nur für den Claude-Prozess, den er startet, nicht für die Shell des Tabs.
- **Module:**
  - **Konten-Regeln** (rein, ohne Electron): Auflösen des Kontos für einen Start, Treffer der Regeln nach Ordner, Prüfen von Namen.
  - **Workspace-Kern:** führt Konten, Standard-Konto und Regeln in den Einstellungen, merkt sich das Konto je Tab und je Claude-Session, beantwortet `/claude/launch` mit dem Konfigurationsordner, führt die Limits pro Konto, wechselt das Konto eines Tabs und verwaltet Konten.
  - **Port „Claude-Konten“** (neu): legt den Ordner eines Kontos an und übernimmt auf Wunsch settings.json und CLAUDE.md, liest den Anmeldestand (angemeldet, E-Mail-Adresse, Organisation) und meldet ab. Im Testmodus wie im Betrieb, aber nur in Ordnern unter dem Test-Datenordner.
  - **Claude im Tab beenden** (neue Fähigkeit eines bestehenden Ports): Der Kern kennt den Claude-Prozess eines Tabs aus `/claude/started`. Er beendet ihn samt Kindprozessen; die Shell des Tabs bleibt.
  - **Starter:** setzt `CLAUDE_CONFIG_DIR` aus der Antwort von `/claude/launch`.
  - **Oberfläche:** Kontoname und Auswahl im Verbrauchsbalken, Rückfrage beim Wechsel, Abschnitt „Claude-Konten“ in den Einstellungen, Konto im Tooltip des Tabs.
  - **Deinstaller:** Schritt „alle Daten löschen“ im eigenen Skript des Installers.

### Datenmodell

- **In `state.json`**, ohne neue Schema-Version und tolerant gelesen wie die Gruppen:
  - in den Einstellungen die Liste der weiteren Konten (Kennung, Name, Zeitpunkt der Erstellung), der Name des heutigen Kontos, die Kennung des Standard-Kontos und die Regeln (Ordner, Kennung des Kontos);
  - je Tab ein von Hand gewähltes Konto (fehlt ohne Wahl);
  - in der Claude-Zuordnung eines Tabs das Konto der Session.
- **Kennungen:** Das heutige Konto hat die feste Kennung `standard` und keinen eigenen Ordner; THub lässt für es die Umgebung unverändert. Weitere Konten bekommen Kennungen wie `k1`, `k2`, die nie wiederverwendet werden (wie bei Aufgaben und Listen ein Zähler der höchsten je vergebenen Nummer).
- **Ordner eines weiteren Kontos:** im Datenordner von THub in einem Unterordner für Claude-Konten, benannt nach der Kennung, nicht nach dem Namen (Namen lassen sich ändern).
- **Tolerant:** Ein unbekanntes Konto (etwa nach dem Entfernen oder aus einer von Hand bearbeiteten Datei) gilt als Standard-Konto; eine Regel mit unbekanntem Konto fällt weg; fehlt das Standard-Konto, ist es `standard`.
- **Limits pro Konto** führt der Kern nur im Arbeitsspeicher, wie heute den einen Stand.
  - **Umsetzung (Ticket 54):** „Wie heute“ stimmte nicht ganz: Seit Ticket 38 speichert THub den einen Stand in `state.json` (`usageLimits`), damit ein pausierter Claude-Tab nach einem Neustart die Limits zeigt. Damit sich mit einem Konto nichts ändert, bleibt das für das heutige Konto so; die Limits weiterer Konten stehen nur im Arbeitsspeicher. Das von Hand gewählte Konto eines Tabs heisst `chosenAccountId` (beim Aufgaben-Tab in `tasksView`, damit es dessen Schliessen übersteht).
- **Einstellung „Verbrauchsbalken“** fällt weg. Ein gespeichertes `usageBar: false` wird übergangen; die Hook-Datei enthält immer die eigene Statuszeile von THub.

### Konto für einen Start

`/claude/launch` meldet wie heute Tab, Fall, Kennung und Ordner; die Antwort enthält zusätzlich den Konfigurationsordner, falls das Konto nicht `standard` ist. Der Kern löst das Konto so auf:

1. **Fortsetzen einer bekannten Session** (Fall mit Kennung, etwa `--resume <Kennung>`): das Konto, das THub für diese Session kennt, aus der Claude-Zuordnung eines offenen oder geschlossenen Tabs.
2. **Sonst das von Hand gewählte Konto des Tabs**, falls es eines gibt.
3. **Sonst die genaueste passende Regel** für den Ordner beim Start (längster Pfad; ohne Unterschied von Gross- und Kleinschreibung, mit Windows-Trennern, ohne abschliessenden Trenner, ein Ordner passt auf sich selbst und seine Unterordner).
4. **Sonst das Standard-Konto.**

- Der Kern hält das aufgelöste Konto in der Claude-Zuordnung fest, sobald die Session bestätigt ist (wie die Kennung heute).
- **Starter:** Enthält die Antwort einen Ordner, setzt er `CLAUDE_CONFIG_DIR` für den Claude-Prozess; sonst lässt er die geerbte Umgebung unverändert. Ohne Antwort von THub (THub nicht erreichbar) startet er Claude unverändert. Startet Claude ohne Starter, gilt das Standard-Konto.
- **Durchgereichte Aufrufe mit eigener Session** (`-p`/`--print`, `--bg`/`--background`, `--cloud`; Nacharbeit zu Ticket 53): Der Starter fragt THub nur nach dem Konto (`/claude/account`, gleiche Auflösung, ohne Claude-Zuordnung) und setzt `CLAUDE_CONFIG_DIR` wie oben. Unterbefehle (`auth`, `mcp`, `plugin` …), `--version`, `--help` und `--desktop` gehen ohne Anfrage durch und gelten dem heutigen Konto bzw. der geerbten Umgebung.
- **Fortsetzen nach einem Neustart:** Der Startbefehl zum Fortsetzen geht wie heute über den Starter; das Konto kommt über `/claude/launch` aus Schritt 1.
- **Wiederöffnen eines geschlossenen Tabs** eines entfernten Kontos: neue Session mit Standard-Konto und Regeln, nicht Fortsetzen.

### Konto wechseln

- Die Oberfläche fragt nach (Text siehe User Story 46, mit Warnung, falls der Tab „arbeitet“). Erst die Bestätigung schickt den Befehl an den Kern.
- **Der Kern:**
  - setzt das von Hand gewählte Konto des Tabs;
  - beendet den Claude-Prozess des Tabs samt Kindprozessen;
  - wartet auf `/claude/exit` des Starters;
  - schreibt den Startbefehl für eine neue Session in die Shell, wie der Aufgaben-Tab beim ersten Öffnen.
- Läuft im Tab gerade kein Claude (pausierter Tab, der noch nicht fortgesetzt wurde, oder beendetes Claude), setzt der Kern nur das Konto und startet eine neue Session statt fortzusetzen.
- Das alte Gespräch bleibt im Ordner des alten Kontos; THub setzt es nicht mehr fort.
- Endet Claude nicht innert kurzer Frist, zeigt THub einen Fehler-Hinweis und lässt das Konto des Tabs unverändert.
- **Umsetzung (Ticket 54):** Die Frist ist 5 Sekunden, für das Finden und Beenden und ab dem Auftrag zum Beenden noch einmal für die Ende-Meldung. Beendet wird der Prozess aus `/claude/started` samt Nachfahren, nur wenn er ein Nachfahre der Shell des Tabs ist und nicht nach der Meldung gestartet ist; meldet der Starter ihn erst später, beendet der Kern ihn dann, und fehlt er in einer Abfrage der Sonde, fragt der Kern alle 250 ms erneut. Das Konto gilt erst mit der Ende-Meldung des Starters als gewählt; danach schreibt der Kern den Startbefehl „Starter ohne Argumente“ in die laufende Shell. Bis der neue Start gemeldet ist (höchstens 30 Sekunden), bleibt der Balken stehen und nennt schon das neue Konto, damit er und die Grösse des Terminals nicht kurz springen. Die Warnung steht auch, wenn Claude auf eine Antwort wartet und wenn ein Programm läuft, das Claude gestartet hat („Prozesse laufen“), weil der Wechsel es beendet. Ein noch nicht bestätigtes Fortsetzen nach einem Neustart endet beim Wechsel ohne den Fehler „Claude-Session konnte nicht fortgesetzt werden“.

### Anmeldestand, Anmelden und Abmelden

Gemessen in der Vorprüfung (Ticket 52, [Spike](../spikes/claude-hooks.md#claude-konten-ticket-52)):

- **Anmeldestand:** Der Port ruft `claude auth status --json` auf, für ein weiteres Konto mit `CLAUDE_CONFIG_DIR` auf seinen Ordner, für das heutige Konto mit unveränderter Umgebung.
  - Er liest das JSON auch bei Exit-Code 1 (nicht angemeldet): angemeldet heisst `loggedIn: true`, die E-Mail-Adresse steht in `email`, die Organisation in `orgName`; beide können fehlen.
  - Rund 0,3 s pro Konto, ohne Netz. Mit Zeitgrenze; läuft sie ab oder ist die Ausgabe unlesbar, gilt der Stand als unbekannt.
  - **Nicht aus den Dateien:** Ihr Format (`.credentials.json`, `oauthAccount` in `.claude.json`) ist nicht dokumentiert, und unter Windows kann die Anmeldung auch in der Anmeldeverwaltung von Windows liegen. `claude auth status` deckt beides ab, dazu eine Anmeldung aus der Umgebung.
  - `loggedIn` heisst nur, dass eine Anmeldung gespeichert ist; eine abgelaufene merkt Claude erst bei der Nutzung.
  - Der Stand wird zwischengespeichert und neu geholt: beim Öffnen der Einstellungen und der Auswahl, nach dem Ende einer Claude-Session in diesem Konto und nach dem Ende des Anmelde-Tabs.
- **Anmelden:** öffnet einen neuen Tab „Anmeldung · <Name>“ im Standardordner für neue Tabs und führt darin `claude auth login` ohne Option aus, mit `CLAUDE_CONFIG_DIR` des Kontos nur für diesen Aufruf.
  - Der Befehl meldet direkt ein Abo (claude.ai) im Browser an, ohne Auswahl im Terminal. Er zeigt die Adresse und „Paste code here if prompted >“ und endet nach der Anmeldung mit „Login successful.“ (Exit-Code 0), bei Abbruch mit 130.
  - Der Starter reicht Unterbefehle wie `auth` ohne `/claude/launch` durch. THub setzt die Variable deshalb selbst, ohne dass die Shell des Tabs sie behält.
  - Endet der Aufruf, holt THub den Anmeldestand neu. Ein interaktives `claude` wäre schlechter: Es fragt zuerst nach Design und Art der Anmeldung und endet nach der Anmeldung nicht.
- **Abmelden:** über Claude Code für diesen Ordner (`claude auth logout`), ohne Tab, nach einer kurzen Rückfrage.
  - Er löscht die Anmeldung und `oauthAccount` im Ordner und versucht, die Anmeldung bei Anthropic zu widerrufen.
  - Exit-Code 0 auch, wenn der Widerruf nicht bestätigt ist; dann steht eine Warnung auf stdout („Logged out on this computer, but Anthropic didn't confirm the login was revoked …“), die THub als Hinweis zeigt. Ein anderer Exit-Code ist ein Fehler.

### Einstellungen

- Neuer Abschnitt **„Claude-Konten“** (seit Ticket 56 ein eigener Bereich in der Seitenleiste der Einstellungen):
  - **Liste der Konten:** Name (umbenennbar), Standard (eines ist gewählt), Anmeldestand mit E-Mail-Adresse bzw. Organisation, „Anmelden“ oder „Abmelden“, „Entfernen“ (nicht beim heutigen Konto).
  - **„Konto hinzufügen“:** Name und das Häkchen „Einstellungen und persönliche CLAUDE.md vom Standard-Konto übernehmen“, anfangs aus.
  - **Regeln:** Ordner (Ordner-Dialog von Windows) → Konto (Auswahl), Entfernen.
- **Entfernen:** Nutzt ein offener Tab das Konto (laufende Session oder von Hand gewählt), nennt THub die Tabs und entfernt nichts. Sonst eine Rückfrage, die die betroffenen Regeln nennt; danach verschwinden Konto und Regeln, der Ordner bleibt, und war es das Standard-Konto, wird `standard` wieder Standard.
- Der Abschnitt „Verbrauchsbalken“ mit seinem Schalter fällt weg.

### Leiste unten

Geändert mit Ticket 77: Die Regeln dieses Abschnitts gelten für den Fuss der Seitenleiste, der den Verbrauchsbalken ersetzt (termhub-v2.md, „Präzisierungen aus der Umsetzung (Ticket 77)“). Er nutzt dieselben Teile (`AccountSwitcher`, `accountMenuItems`, `switchQuestion`, `otherAccountRows`).

- **Sichtbarkeit** (Präzisierung des Nutzers vom 2026-12-03): Der Verbrauchsbalken erscheint immer, wenn der aktive Tab eine Claude-Session hat (Claude-Tab, auch der Aufgaben-Tab), und nur dann. In einem normalen Terminal-Tab gibt es ihn nicht; endet Claude in einem Tab und wird er wieder ein normales Terminal, verschwindet der Balken. Ausschalten lässt er sich nicht mehr.
- **Ab zwei Konten** steht links der Name des Kontos des aktiven Tabs, als Knopf mit dem Tooltip „<E-Mail-Adresse> · <Organisation>“ bzw. „nicht angemeldet“. Der Klick öffnet ein Menü wie die übrigen Menüs von THub: die Konten (das aktuelle mit Haken), ein Trenner, „Konten verwalten …“.
- **Limits:** Der Balken zeigt den Stand des Kontos des aktiven Tabs. Der Kern ordnet jede Meldung der Statuszeile dem Konto der Session des meldenden Tabs zu; die Regel „pro Limit gewinnt der neuere Stand“ aus Ticket 38 gilt je Konto. Der Tooltip nennt darunter für jedes andere Konto den letzten Stand mit Name und Zeit („Privat: 5 h 40 %, Woche 12 % · Stand 10:45“).
- Mit nur einem Konto sieht der Balken aus wie heute.
- **Umsetzung (Ticket 54):** Die Auswahl nennt unter jedem Konto die E-Mail-Adresse bzw. „nicht angemeldet“; beim Öffnen holt THub den Anmeldestand aller Konten neu. Ist der Anmeldestand seit dem Start noch unbekannt, holt die Leiste ihn einmal von selbst, damit „· nicht angemeldet“ von Anfang an stimmt. Der Tooltip des Balkens heisst ab zwei Konten „Verbrauch · <Name>“ und nennt die anderen Konten unter „Andere Konten“ mit „Session 40 %, Woche 12 % · Stand 10:45“ (dieselben Bezeichnungen wie im Balken).

### Deinstaller

- Das eigene Skript des Installers bekommt beim Deinstallieren ein Häkchen „Auch alle Daten von THub löschen (Tabs, Verlauf, Aufgaben und die weiteren Claude-Konten)“, anfangs aus. Lässt electron-builder kein Häkchen auf einer Seite des Deinstallers zu, ist es eine Rückfrage mit vorgewähltem „Nein“.
- Gewählt, löscht der Deinstaller den Datenordner der installierten THub ganz.
- Nie bei einem Update (`${isUpdated}`), nie bei einer stillen Deinstallation, nie den Ordner `.claude` oder einen anderen Ordner ausserhalb des Datenordners.
- **Umsetzung (Ticket 55):** Es ist ein Häkchen, auf einer eigenen ersten Seite des Deinstallers, die die Willkommensseite ersetzt (Makro `customUnWelcomePage` von electron-builder). Gelöscht wird nur der Datenordner des an der Sitzung angemeldeten Kontos (im erhöhten Deinstaller über `UAC_AsUser_Call` bestimmt, sonst nur, wenn der Deinstaller unter diesem Konto läuft), mit `rmdir /s` von cmd, weil `RMDir /r` von NSIS Junctions folgt, und zwar nachdem electron-builder THub beendet hat, aber vor dem Entfernen der Programmdateien. Gründe in den Hinweisen aus der Umsetzung des Tickets.

### IPC

- **Neue Befehle** an den Kern:
  - Konto anlegen (Name, Übernehmen ja oder nein), umbenennen, zum Standard machen, entfernen;
  - anmelden, abmelden, Anmeldestand neu holen;
  - Regel anlegen, ändern, entfernen;
  - Konto eines Tabs wechseln.
- **Neue Teile des Zustands** für die Oberfläche: die Konten mit Name, Standard, Anmeldestand, E-Mail-Adresse und Organisation; die Regeln; je Tab das Konto; die Limits je Konto mit Zeitpunkt.
- **Antworten auf abgelehnte Befehle** (doppelter Name, Konto in Gebrauch) kommen als Fehler-Hinweis wie bei anderen abgelehnten Änderungen.

## Testentscheidungen

### Was einen guten Test ausmacht

Wie in THub 2: Getestet wird äusseres Verhalten an den bestehenden Teststellen, nicht der innere Aufbau.

- Ein Test schickt Befehle oder HTTP-Anfragen hinein und prüft, was herauskommt: Antworten der Schnittstelle, Ereignisse, Hinweise, gespeicherter Stand.
- Kein Test greift auf innere Felder des Kerns zu.
- Ein Neustart ist ein neuer Kern auf denselben gespeicherten Daten.

### Vorprüfung mit echtem Claude

Ein kurzer Spike vor der Umsetzung, Befunde in den Spike-Notizen zu den Hooks (erledigt mit Ticket 52, Abschnitt [Claude-Konten (Ticket 52)](../spikes/claude-hooks.md#claude-konten-ticket-52)):

- Was `claude auth status` (Text und JSON, falls es das gibt) mit einem leeren Konfigurationsordner meldet, ohne Netz und ohne Anmeldung, und was es für den heutigen Ordner des Nutzers meldet (nur lesen, nichts ändern).
- Ob die Dateien von Claude den Anmeldestand und `oauthAccount` gleich zuverlässig zeigen.
- Ob `claude auth login` in einem leeren Ordner die Anmeldung für ein Abo anbietet (nur bis zur Auswahl im Terminal, ohne sich anzumelden).
- Dass `CLAUDE_CONFIG_DIR` aus der Umgebung des Prozesses wirkt und Hook-Datei, MCP-Konfiguration und Statuszeile per `--settings` und `--mcp-config` in einem fremden Ordner genauso laufen.
- Die eigentliche Anmeldung im Browser macht der Nutzer in der Abnahme.

### Teststelle 1: Workspace-Kern mit der echten lokalen Schnittstelle

Mit den nachgemachten Ports aus der Testunterstützung und einem nachgemachten Port „Claude-Konten“ (Anmeldestand einstellbar, Anlegen und Übernehmen aufgezeichnet). Die Anfragen gehen als echte HTTP-Anfragen an `/claude/launch`, `/claude/started`, `/claude/exit`, die Hooks und `/claude/statusline`, wie in den bestehenden Tests zu Zuordnung, Fortsetzen und Verbrauchsbalken.

- **Konto für einen Start:** ohne weiteres Konto kein Ordner in der Antwort; Regel trifft, Unterordner, genaueste gewinnt, Gross- und Kleinschreibung, keine Regel; von Hand gewähltes Konto vor Regel; Fortsetzen einer bekannten Session mit ihrem Konto trotz geänderter Regel; Fortsetzen nach einem Neustart des Kerns; Wiederöffnen eines geschlossenen Tabs; entferntes Konto → Standard; Aufgaben-Tab mit Standard-Konto.
- **Verwalten:** Anlegen mit und ohne Übernehmen, doppelter und leerer Name, Umbenennen (auch des heutigen Kontos), Standard wechseln, Entfernen mit offenem Tab (abgelehnt, Tabs genannt) und ohne (Regeln weg, Standard zurück, Ordner nicht gelöscht), Kennungen nie wiederverwendet; alles übersteht einen Neustart.
- **Wechseln:** Claude-Prozess beendet, nach `/claude/exit` Startbefehl in der Shell, nächster `/claude/launch` mit dem neuen Konto; pausierter Tab ohne Claude; Claude endet nicht (Fehler-Hinweis, Konto unverändert).
- **Limits pro Konto:** Meldungen zweier Konten vermischen sich nicht; der Stand für den aktiven Tab folgt dessen Konto; andere Konten im Zustand mit Zeitpunkt; ein Konto ohne Meldung hat keinen Stand.
- **Verbrauchsbalken immer an:** Die Hook-Datei enthält die Statuszeile auch mit gespeichertem `usageBar: false`.
- Vorbilder: die Tests zu Claude-Zuordnung und Fortsetzen, zum Verbrauchsbalken (Ticket 38) und zum Aufgaben-Tab (Ticket 44).

### Teststelle 1: reine Logik und Markup der Oberfläche

- Verbrauchsbalken mit einem und mit zwei Konten, Tooltip des Kontonamens (angemeldet, nicht angemeldet), Menü der Auswahl, Tooltip mit den Ständen anderer Konten.
- Rückfrage beim Wechsel mit und ohne Warnung.
- Abschnitt „Claude-Konten“: Liste, Formular zum Anlegen mit Häkchen, Regeln, kein „Entfernen“ beim heutigen Konto, kein Schalter „Verbrauchsbalken“ mehr.
- Tooltip eines Claude-Tabs mit Konto.
- Vorbilder: die Markup-Tests zu Verbrauchsbalken, Einstellungen und Tooltips der Tabs.

### Teststelle 2: echte Shells

- Der Starter setzt `CLAUDE_CONFIG_DIR` für Claude, wenn die Antwort einen Ordner nennt, und lässt die Umgebung sonst unverändert (auch eine geerbte Variable); die Shell des Tabs bleibt ohne die Variable. Geprüft mit dem nachgemachten `claude`, das seine Umgebung ausgibt, in PowerShell, cmd und Git Bash.
- Vorbild: die bestehenden Tests des Starters mit nachgemachtem `claude`.

### Teststelle 1, Hauptprozess

- Port „Claude-Konten“ mit hineingereichtem Dateisystem und Prozessaufruf: Ordner anlegen, Übernehmen nur von settings.json und CLAUDE.md, Anmeldestand aus der Ausgabe von `claude auth status --json` (angemeldet mit und ohne E-Mail-Adresse, nicht angemeldet, unlesbar, Zeitgrenze), Abmelden mit und ohne Warnung, nie ein Ordner ausserhalb des Datenordners (ausser dem Lesen des heutigen Kontos).
- Claude im Tab beenden: nur der gemeldete Prozess und seine Kinder.
- Deinstaller: Das Skript enthält den Schritt mit Häkchen bzw. Rückfrage, nur in `${ifNot} ${isUpdated}`, und löscht nur den Datenordner. Vorbild: der Test zum Schritt „Mit Windows starten“ (Ticket 48).

### Nicht automatisch getestet

- Die Anmeldung eines echten Abos im Browser.
- Ein echter Lauf des Deinstallers.
- Beides steht in der Abnahme von Hand.

## Ausserhalb des Umfangs

- Ein Gespräch beim Wechsel ins andere Konto mitnehmen (etwa den Verlauf kopieren).
- Konten pro Gruppe von Tabs.
- Konten über einen Schlüssel aus `claude setup-token`, API-Schlüssel oder Cloud-Anbieter.
- Einstellungen, Plugins oder Gedächtnis zwischen Konten laufend abgleichen; übernommen wird nur einmal beim Anlegen.
- Ein Kürzel oder eine Farbe des Kontos am Tab.
- Einen bestehenden Ordner als Konfigurationsordner eines Kontos wählen.
- Den Ordner eines Kontos beim Entfernen löschen.
- Limits anderer Konten über einen Neustart hinweg merken.
- Konten für Claude ausserhalb von THub.

## Weitere Hinweise

- **Befunde aus der Doku von Claude Code** (abgerufen am 2026-12-03):
  - `CLAUDE_CONFIG_DIR` verlegt alles unter `.claude` und `.claude.json`, unter Windows auch `.credentials.json`; „give each account its own configuration directory“ ist der dokumentierte Weg für Firma und privat.
  - Ausnahme: Eine Anmeldung an der Console ohne API-Schlüssel liegt ausserhalb des Ordners; Abos betrifft das nicht.
  - Die Statuszeile meldet `rate_limits` nur für Abos und nennt kein Konto. THub ordnet die Limits deshalb über die Session zu.
  - `--resume <Kennung>` sucht nur im aktiven Konfigurationsordner. Darum lässt sich ein Gespräch nicht im anderen Konto fortsetzen, und das Konto muss beim Fortsetzen stimmen.
  - Keine verwalteten Einstellungen (`forceLoginOrgUUID`, `forceLoginMethod`) auf dem Rechner des Nutzers am 2026-12-03; mit ihnen liesse sich ein privates Konto nicht anmelden. Das Handbuch erwähnt das.
- **Befunde aus der Vorprüfung** (Ticket 52, Claude Code 2.1.335, [Spike](../spikes/claude-hooks.md#claude-konten-ticket-52)):
  - Hook-Datei (`--settings`), MCP-Konfiguration (`--mcp-config=`) und Statuszeile laufen mit einem fremden `CLAUDE_CONFIG_DIR` unverändert. Einstellungen, Verlauf und Transkripte kommen aus dem Ordner des Kontos; aus `~/.claude` wirkt nichts.
  - `--resume <Kennung>` mit dem falschen Ordner endet mit „No conversation found with session ID“ und Exit-Code 1.
  - **Unterbefehle im Tab:** Der Starter reicht `claude auth …`, `claude mcp …`, `claude plugin …` usw. ohne `/claude/launch` durch. Tippt der Nutzer sie in einem Tab, gelten sie dem Standard-Konto bzw. der geerbten Umgebung, auch in einem Ordner mit Regel. Das Handbuch nennt das.
  - Ein neues Konto versucht beim ersten Start, den offiziellen Plugin-Marktplatz zu holen (`plugins/marketplaces/` im Ordner des Kontos).
  - Ausserhalb des Ordners eines Kontos fand die Vorprüfung nur Zwischenspeicher, für alle Konten gemeinsam (MCP-Protokolle unter `%LOCALAPPDATA%\claude-cli-nodejs`). Profile der Console ohne Schlüssel lägen unter `%APPDATA%\Anthropic` (auf dem Rechner des Nutzers keine).
- **Vertrauensfrage:** In einem neuen Konto fragt Claude beim ersten Start in jedem Ordner wieder, ob es ihm vertraut, weil das Vertrauen in `.claude.json` des Kontos steht (`projects["<Ordner>"].hasTrustDialogAccepted`, in der Vorprüfung bestätigt).
- **Eigene Statuszeile:** Weil der Verbrauchsbalken immer an ist, zeigt Claude in THub nie die eigene Statuszeile des Nutzers; ausserhalb von THub bleibt sie.
- **Reihenfolge der Umsetzung:**
  1. Vorprüfung mit echtem Claude.
  2. Konten im Kern samt Start über `/claude/launch`, Starter, Abschnitt „Claude-Konten“ (ohne Leiste). Ab hier laufen Tabs nach Regeln mit dem richtigen Konto.
  3. Leiste: Verbrauchsbalken immer an, Kontoname, Auswahl, Wechsel, Limits pro Konto.
  4. Deinstaller.
- **Handbuch und Spezifikation von THub 2 anpassen:** Abschnitt „Claude-Konten“ im Handbuch; der Schalter „Verbrauchsbalken“ entfällt in Handbuch und Spezifikation; Deinstallation mit „alle Daten löschen“.
- **Abnahme von Hand** (Sammlung für die Prüflisten der Tickets):
  - ein privates Abo anlegen und im Anmelde-Tab anmelden; E-Mail-Adresse in der Liste;
  - Regel für einen Ordner, neuer Tab dort mit dem privaten Konto, Limits im Balken passen zu claude.ai;
  - Wechsel in einem laufenden Tab mit Rückfrage;
  - Neustart von THub: fortgesetzte Sessions bleiben bei ihrem Konto;
  - Deinstallation einmal ohne und einmal mit „alle Daten löschen“; `.claude` bleibt.
