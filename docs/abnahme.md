# Abnahme von Hand: THub 2

Eine Liste für die gesammelte Abnahme am Schluss ([Ticket 19](tickets/19-readme-und-abschluss.md)). Sie enthält alle Punkte „Abnahme von Hand“ der Tickets 01 bis 20 und 22, dazu die Punkte, die die umsetzenden Agenten der Tickets 16, 17 und 22 nachgereicht haben. Doppelte sind zusammengelegt; in Klammern steht, aus welchem Ticket ein Punkt stammt, etwa „(T16)“.

- Ticket 10 hat keine eigenen Punkte; die Prüfung mit echtem Claude steckt in Ticket 11.
- Ticket 21 ist verworfen (der Verlauf steht nach einem Neustart weiterhin im Scrollback); seine Punkte entfallen.
- Wie sich THub verhalten soll, steht im [Handbuch](handbuch.md) und in der [Spezifikation](specs/termhub-v2.md).
- **Stand 2026-11-22:** Der Nutzer hat alle Tickets (01 bis 29) als abgeschlossen markiert, ohne jeden Punkt dieser Liste durchzuklicken. Nicht abgehakte Punkte sind also ungeprüft, nicht fehlgeschlagen. Die Liste bleibt als Prüfliste; Fehler, die im Betrieb auftauchen, werden als neue Tickets erfasst.

**Kennzeichen**

- **[Claude]**: braucht ein installiertes, angemeldetes Claude Code.
- **[Frisch]**: braucht einen zweiten Rechner oder einen frischen Windows-Benutzer ohne THub-Daten.

**Vorbereitung**

- Installer bauen: `npm run dist` → `release\THub Setup <version>.exe`. Die meisten Punkte gehen mit der installierten App; `npm start` nimmt den eigenen Datenordner `%APPDATA%\THub-dev`.
- Bereithalten: einen Projektordner mit einem `npm run dev`, das weiterläuft (Dev-Server); PowerShell 7 mit einem Profil (etwa oh-my-posh), Git Bash und eine WSL-Distribution, soweit vorhanden.
- Weicht etwas ab, unten unter [Gefundene Abweichungen](#gefundene-abweichungen) eintragen und weitermachen.

## Installation und erster Start

- [ ] Fenstertitel und Taskleiste zeigen „THub“. (T20)
- [ ] Eine Zustandsdatei aus Version 0.1.0 (Version 1) wird beim ersten Start übernommen: Dazu sie einmal als `state.json` in den Entwicklungs-Datenordner `%APPDATA%\THub-dev` kopieren und `npm start` starten; die Tabs sind da, mit ihren Namen. (T01)
- [ ] Eine vorhandene TermHub-Entwicklungsinstallation (`%APPDATA%\TermHub-dev`) wird beim ersten Start übernommen, solange `%APPDATA%\THub-dev` noch keine `state.json` hat: Die Tabs sind wieder da, der alte Ordner bleibt unverändert. (T20)
- [ ] `npm start` neben einer installierten THub: Beide laufen unabhängig. (T09)
- [ ] In der installierten App (bzw. im gebauten Paket `release\win-unpacked`) funktioniert die Shell-Integration ebenfalls: In einem Tab mit `cd` den Ordner wechseln, der Tooltip zeigt den neuen Ordner. (T07)

## Fenster

- [ ] Das Überfahren von „Maximieren“ zeigt die Andock-Layouts von Windows 11. Das Fenster lässt sich an der freien Fläche neben den Tabs verschieben und per Doppelklick darauf maximieren. (T04)
- [ ] Maximiert beenden → THub startet maximiert, und „Wiederherstellen“ ergibt die alte Grösse. (T09)
- [ ] THub ein zweites Mal starten, auch während das Fenster minimiert ist → das bestehende Fenster kommt nach vorne, es gibt kein zweites. Mit einem Claude-Tab: nichts wird doppelt fortgesetzt. (T09)

## Tabs

- [ ] Terminals öffnen, umbenennen und schliessen, THub beenden und neu starten: Alles verhält sich wie im Handbuch beschrieben. (T01)
- [ ] Mit 20 Tabs: Die Tabs werden schmaler, die Leiste scrollt, auch mit dem Mausrad, und der aktive Tab bleibt sichtbar. (T03)
- [ ] Umbenennen per Doppelklick und mit `F2`: Enter übernimmt, Escape bricht ab, danach ist der Fokus wieder im Terminal. (T03)
- [ ] `exit` in einer Shell, danach eine beliebige Taste → die Shell startet neu. (T03)
- [ ] Einen Tab mit laufendem `npm run dev` mit `×` schliessen → Rückfrage. (T15)
- [ ] **[Claude]** Einen ruhenden Claude-Tab schliessen → keine Rückfrage; `Ctrl+Shift+Z` → der Tab ist wieder da, und das Gespräch geht weiter. (T15)

## Shells und Shell-Integration

- [ ] Im Pfeil-Menü neben `+` erscheinen die Shells dieses Rechners (hier PowerShell 7, Windows PowerShell, Eingabeaufforderung, Git Bash und WSL Ubuntu), `docker-desktop` nicht. Alle starten im richtigen Ordner. (T06)
- [ ] Einen Git-Bash-Tab anlegen, THub neu starten → der Tab ist wieder Git Bash. (T06)
- [ ] Ein vorhandenes PowerShell-Profil (etwa mit oh-my-posh) funktioniert weiter; der Prompt sieht aus wie ausserhalb von THub. (T07)
- [ ] Optional, falls verfügbar: Mit Execution Policy `AllSigned` startet PowerShell trotzdem. (T07)
- [ ] Windows PowerShell 5.1: Die Fenstergrösse mehrmals ändern, dann tippen → die Shell reagiert. Im Versuch zu Ticket 21 blieb sie einmal ohne Ausgabe hängen; bestätigt es sich, als Ticket erfassen. (T19)

## Ordner

- [ ] „Neues Terminal in …“ → „Ordner wählen …“ → der Tab startet im gewählten Ordner und heisst wie er; der Ordner steht danach oben in der Liste. (T05)
- [ ] In jeder Shell mit `cd` den Ordner wechseln, THub neu starten → der Tab startet im neuen Ordner. (T07)

## Wiederherstellen nach einem Neustart

- [ ] Befehle ausführen, das Fenster mit `×` schliessen, THub neu starten → der frühere Inhalt steht ausgegraut mit der Trennlinie „Wiederhergestellt · …“ über dem neuen Prompt (im Scrollback, einmal hochscrollen), gut lesbar in hell und dunkel. (T08)
- [ ] Mit offenem `vim` bzw. `less` beenden → im Verlauf steht die normale Shell-Ausgabe, nicht der Vollbildinhalt. (T08)
- [ ] THub per Task-Manager beenden → nach dem Neustart ist der Inhalt bis höchstens etwa 30 Sekunden vor dem Absturz da. (T08)
- [ ] Windows mit offenem THub neu starten (T08, T12):
  - der Verlauf der normalen Tabs ist da;
  - **[Claude]** ein offener Claude-Tab setzt seine Session fort.
- [ ] **[Claude]** Zwei Claude-Tabs und ein normaler Tab, einer der Claude-Tabs aktiv; das Fenster mit `×` schliessen, THub neu starten → der aktive Claude-Tab läuft sofort mit dem bisherigen Gespräch weiter; der andere ist pausiert (graues Pause-Symbol) und startet beim Anklicken. (T12)
- [ ] **[Claude]** In einem Claude-Tab `/exit`, THub neu starten → der Tab kommt als normales Terminal mit Verlauf zurück. (T12)
- [ ] **[Claude]** Story 38: In einem Testordner `.claude/settings.local.json` mit `"disableAllHooks": true` anlegen, dort `claude` starten, etwas schreiben, THub neu starten → die Session wird fortgesetzt, nur ohne Status. (T12)
- [ ] **[Claude]** Das Fenster schliessen, während Claude arbeitet → keine Rückfrage; nach dem Neustart geht es weiter. (T15)

## Claude: Erkennung und Status

- [ ] **[Claude]** In einem Tab `claude` tippen → der Tab ist als Claude-Tab mit der richtigen Kennung vermerkt (`state.json` bzw. Entwicklerwerkzeuge), und die Session trägt den Tab-Namen in Claudes `/resume`-Liste. (T11)
- [ ] **[Claude]** `/clear` → die neue Kennung ist vermerkt. `/exit` → der Tab ist wieder ein normales Terminal. (T11)
- [ ] **[Claude]** In cmd `claude` starten und mit `Ctrl+C` beenden → keine Rückfrage „Batchvorgang abbrechen?“. (T11)
- [ ] **[Claude]** `~/.claude/settings.json` ist unverändert. Eine Claude-Session ausserhalb von THub zeigt keine Hook-Fehler. (T11)
- [ ] **[Claude]** Prompt senden → violett; eine Aktion, die eine Berechtigung braucht → orange; Claude wird in einem anderen Tab fertig → grün, und der grüne Punkt verschwindet beim Öffnen des Tabs. (T13)
- [ ] **[Claude]** Claude startet einen Dev-Server im Hintergrund → nach dem Ende der Antwort blau. (T13)
- [ ] `npm run dev` in einem normalen Tab → blau, nach `Ctrl+C` kein Symbol mehr. (T13)
- [ ] Ein Git-Bash-Tab und ein PowerShell-Tab mit oh-my-posh im Leerlauf zeigen kein Symbol. (T13)
- [ ] Mit 20 offenen Tabs braucht THub im Leerlauf im Mittel unter 1 % CPU (Task-Manager). (T13)
- [ ] **[Claude]** Hinter einem Firmen-Proxy (falls vorhanden) funktionieren Status und Fortsetzen. (T19)

## Hinweise im Fenster

- [ ] **[Claude]** Eine Berechtigungsfrage in einem Hintergrund-Tab → der Hinweis unten rechts bleibt stehen; ein Klick darauf öffnet den Tab, und der Hinweis ist weg. (T14)
- [ ] **[Claude]** Während ein Hinweis sichtbar ist, im aktiven Terminal weitertippen → nichts geht verloren. (T14)
- [ ] **[Claude]** Aussehen und Stapeln mehrerer Hinweise wie im Prototyp. (T14)

## Offene Punkte

- [ ] **[Claude]** Eine Aufgabe geben, bei der Claude Rückfragen hat → der Hinweis „Offene Punkte“ erscheint unten rechts mit den Fragen, auch im aktiven Tab: höchstens vier Punkte zu je höchstens zwei Zeilen, bei mehr „+ k weitere“. (T22)
- [ ] **[Claude]** Den Tab wechseln und zurück → der Hinweis bleibt; erst ein Klick auf den Hinweis (springt in den Tab) oder `×` schliesst ihn. (T22, T27)
- [ ] **[Claude]** Eine spätere Antwort mit neuen Punkten ersetzt den Hinweis. Eine Antwort ohne Punkte lässt ihn stehen, und liegt der Tab im Hintergrund, erscheint „fertig“ daneben. (T22)
- [ ] **[Claude]** THub neu starten → der nicht geschlossene Hinweis ist wieder da. (T22)
- [ ] **[Claude]** Den Tab schliessen und mit `Ctrl+Shift+Z` wieder öffnen → der Hinweis kommt nicht zurück. (T22)
- [ ] **[Claude]** „Offene Punkte aus Claudes Antworten anzeigen“ ausschalten → der stehende Hinweis verschwindet, und es kommen keine neuen mehr. (T22)

## Befehlspalette und Tastenkürzel

- [ ] Mit 15 offenen Tabs: `Ctrl+Shift+P`, einen Teil eines Tab-Namens tippen, Enter → der Tab wird angezeigt, ohne die Maus, und man kann sofort ins Terminal tippen. (T17)
- [ ] Palette und Übersicht der Tastenkürzel sehen aus wie im Prototyp, in hell und dunkel. (T17)
- [ ] `Ctrl+Shift+P` in PowerShell, cmd und **[Claude]** einem Claude-Tab erzeugt kein Zeichen im Terminal; `Ctrl+K` funktioniert weiterhin in Claude und in den Shells. (T17)
- [ ] Bei offener Palette geht Tippen ins Suchfeld, nichts erreicht das Terminal; ein Klick daneben schliesst sie. (T17)
- Jeden Befehl der Palette einmal ausführen (T17):
  - [ ] „Neues Terminal“
  - [ ] „Neues Terminal in …“: einen zuletzt benutzten Ordner, und „Ordner wählen …“
  - [ ] „Tab umbenennen“
  - [ ] „Tab schliessen“ auf einem Tab mit laufendem `npm run dev` → Rückfrage
  - [ ] „Andere Tabs schliessen“ → eine gemeinsame Rückfrage
  - [ ] „Zuletzt geschlossen …“ → der gewählte Tab öffnet wieder
  - [ ] „Einstellungen“
  - [ ] „Standardordner ändern“ → der Ordner-Dialog von Windows, danach ist der Fokus wieder im Terminal
  - [ ] „Tastenkürzel anzeigen“
- [ ] ~~Einstellungen → „Alle Tastenkürzel …“ → Übersicht → „Fertig“ → wieder in den Einstellungen. (T17)~~ Entfällt seit Ticket 56: Die Übersicht ist ein Bereich der Einstellungen.
- [ ] Bei einem niedrigen Fenster scrollt die Übersicht der Tastenkürzel, auch mit der Tastatur. (T17)
- [ ] Auf einer Schweizer Tastatur funktionieren `Ctrl+Shift+P`, `Ctrl` `+` (Shift+1), `Ctrl` `-`, `Ctrl` `0`, `Ctrl+Shift+Z` und `+` / `-` auf dem Ziffernblock wie in der Übersicht angegeben. (T17, T18)
- [ ] Lange Ordnerpfade sind in der Palette in der Mitte gekürzt (`C:\…\a\b\c`); der ganze Pfad steht im Tooltip. (T17)

## Rechtsklick-Menü und Ziehen

- [ ] Der Rechtsklick auf einen Tab öffnet sein Menü an der Stelle des Mauszeigers, nie das Fenstermenü von Windows, auch nicht bei einem Rechtsklick auf das offene Menü. Pfeiltasten, Enter und Escape funktionieren. (T04, T16)
- [ ] „Umbenennen“ benennt den Tab um, auf den rechts geklickt wurde, auch wenn er nicht der aktive ist. (T16)
- [ ] „Duplizieren“: Der neue Tab erscheint rechts neben der Quelle, in ihrem aktuellen Ordner nach `cd`, mit derselben Shell; von einem **[Claude]** Claude-Tab nur das Terminal, ohne Claude. (T16)
- [ ] „Ordner im Explorer öffnen“ zeigt den richtigen Ordner, auch nach `cd`. (T16)
- [ ] „Pfad kopieren“: Einfügen in einem anderen Programm ergibt den aktuellen Ordner. (T16)
- [ ] „Schliessen“ auf einem Tab mit laufendem Dev-Server und „Andere Tabs schliessen“, während in einem der anderen Tabs ein Dev-Server läuft: jeweils genau eine Rückfrage; „Abbrechen“ lässt alle Tabs offen. (T16)
- [ ] Beim Ziehen sehen die Marke, das Abbild des Tabs und der blasse Tab in hell und dunkel richtig aus. (T16)
- [ ] Mit 15 oder mehr Tabs: Ziehen an den Rand der Leiste scrollt sie, und ein Tab lässt sich an beiden Enden ablegen. (T16)
- [ ] Ziehen auf die Fensterknöpfe, die freie Fläche, das Terminal oder aus dem Fenster hinaus: Nichts verschiebt sich, nichts bleibt hängen. Die freie Fläche verschiebt danach weiterhin das Fenster, und ein Doppelklick darauf maximiert es. (T16)
- [ ] Nach dem Umsortieren und einem Neustart ist die Reihenfolge erhalten, und `Ctrl+1` … `9` folgen ihr. (T16)
- [ ] Ein Klick auf einen Tab lässt den Fokus im Terminal (der Cursor bleibt ausgefüllt) und beginnt kein Ziehen. (T16)

## Einstellungen

- [ ] Das Umschalten zwischen System, Hell und Dunkel wirkt sofort, ohne Neustart. (T18)
- [ ] Nach einer Änderung der Schriftgrösse laufen **[Claude]** Claude und andere Vollbildprogramme (etwa `vim`) ohne Darstellungsfehler weiter. (T18)

## Aussehen

- [x] Der Look des Prototyps ist freigegeben. (T02)
- [ ] Tab-Leiste und Fenster sehen aus wie im freigegebenen Prototyp, in hell und dunkel; bei „System“ zieht ein Wechsel in den Windows-Einstellungen sofort mit. (T03, T04, T18)
- [ ] Die Fensterknöpfe sind in beiden Designs gut lesbar. (T04)
- [ ] Pfeil-Menü und Einstellungsdialog sehen aus wie im Prototyp. (T05)
- [ ] **[Claude]** Ob die helle Terminalfläche mit Claude gut aussieht, ist entschieden und in der Spezifikation vermerkt („Weitere Hinweise“). (T19)

## Frischer Rechner oder frischer Windows-Benutzer

Den Installer auf einem zweiten Rechner oder unter einem frischen Windows-Benutzer ohne THub-Daten installieren. (T19)

- [ ] **[Frisch] [Claude]** Mit installiertem Claude Code: Die Installation läuft ohne Einrichtung oder Rückfrage, die Claude betrifft. (T19)
- [ ] **[Frisch]** Die erkannten Shells stimmen; PowerShell 7 ist Standard, falls vorhanden. (T19)
- [ ] **[Frisch] [Claude]** `claude` in einem Tab → die Status-Symbole funktionieren. (T19)
- [ ] **[Frisch] [Claude]** `~/.claude/settings.json` ist danach unverändert. (T19)
- [ ] **[Frisch] [Claude]** Nach einem Neustart des Rechners ist alles wieder da: normale Tabs mit Verlauf im letzten Ordner, der aktive Claude-Tab läuft weiter, die anderen sind pausiert. (T19)
- [ ] **[Frisch]** Ohne installiertes Claude Code funktioniert THub als normales Terminal-Fenster, ohne Fehlermeldungen beim Start. (T19)

## Abschluss

- [ ] Alle Abschnitte dieser Liste sind durchgeklickt; jede Abweichung steht unten und ist als neues Ticket erfasst. (T19)

## Nachprüfung nach den Korrekturen (Tickets 23 bis 27)

Nach der Installation des neuen Installers. Die Abweichungen unten sind in diesen Tickets behoben.

**PowerShell (T24)**

- [ ] In einem PowerShell-7-Tab mit dem echten Profil mit den Pfeiltasten durch den Verlauf blättern, auch mit gedrückt gehaltener Pfeiltaste → so flüssig wie im Windows Terminal. (T24)
- [ ] `cd` tippen → keine graue Vorschau, keine Vorschlagsliste. (T24)
- [ ] THub neu starten → im wiederhergestellten Tab steht der Prompt oben, die Trennlinie „Wiederhergestellt“ direkt darüber im Scrollback; Tippen und Pfeiltasten zeichnen in der richtigen Zeile. (T24)
- [ ] `exit` in einem Tab, dann eine Taste → die neue Shell beginnt oben, der alte Inhalt steht im Scrollback. (T24)
- [ ] Fenster- und Schriftgrösse in einem PowerShell-Tab und einem **[Claude]** Claude-Tab ändern → der Inhalt bleibt intakt. (T24)
- [ ] cmd, Git Bash, WSL und Windows PowerShell starten und funktionieren normal; **[Claude]** Claude Code im Tab läuft normal (Darstellung, Status, Esc). (T24)

**Links und Rechtsklick (T25)**

- [ ] **[Claude]** Claude gibt eine URL aus → keine gestrichelte Linie; beim Überfahren Hand und durchgezogene Linie; Ctrl+Klick öffnet sie im Browser, ein normaler Klick nicht. Auch im Vollbild von Claude öffnet Ctrl+Klick den Link genau einmal. (T25)
- [ ] Eine Dev-Server-Adresse in einer normalen Shell → Ctrl+Klick öffnet sie. (T25)
- [ ] **[Claude]** Rechtsklick in Claude fügt die Zwischenablage genau einmal ein, Shift+Rechtsklick ebenfalls; mit einer Auswahl in Claude kopiert der Rechtsklick. (T25)
- [ ] In PowerShell und cmd verhält sich der Rechtsklick wie bisher (mit Auswahl kopieren, sonst einfügen). (T25)

**Tab-Leiste, Farben, Dropdown (T26)**

- [ ] Die Tabs sind etwas höher. Im maximierten Fenster wählt ein Klick ganz oben am Bildschirmrand den Tab darunter; Rechtsklick, Ziehen und Tooltip gehen dort auch. (T26)
- [ ] Im nicht maximierten Fenster lässt sich das Fenster am oberen Rand weiterhin vergrössern; die freie Fläche verschiebt es, ein Doppelklick maximiert, das Überfahren von „Maximieren“ zeigt die Andock-Layouts. (T26)
- [ ] Mit dem ersten Tab aktiv: `+`, `Ctrl+Shift+T`, Pfeil-Menü und Palette öffnen den neuen Tab am Ende; „Duplizieren“ legt weiterhin rechts neben der Quelle an. (T26)
- [ ] Im dunklen Design ist die aufgeklappte Liste „Standard-Shell“ dunkel und lesbar. (T26)
- [ ] **[Claude]** Der Claude-Stern „arbeitet“ ist im dunklen Design gut sichtbar. (T26)

**Offene Punkte (T27)**

- [ ] **[Claude]** In einer neuen Session (oder nach `/clear`) einige normale Prompts → nur noch selten ein Hinweis, und nur bei echten Rückfragen, nicht bei Angeboten wie „Soll ich auch noch …?“. (T27)
- [ ] **[Claude]** Ein Klick auf einen Hinweis „Offene Punkte“ öffnet den Tab und schliesst den Hinweis, auch im gerade aktiven Tab; `×` schliesst ihn ohne Wechsel. (T27)
- [ ] **[Claude]** THub neu starten → ein per Klick geschlossener Hinweis kommt nicht zurück, ein stehen gelassener schon. (T27)

**Fortsetzen ohne Starter (T23, optional)**

- [ ] **[Frisch] [Claude]** Auf einem Testbenutzer: Claude-Tab erfassen, Ausführungsrichtlinie `AllSigned` setzen, THub neu starten → die Session läuft weiter, nach etwa 30 s wird der Tab ein normales Terminal; nach `/exit` und einem weiteren Neustart wird sie nicht wieder fortgesetzt. (T23)

## Rechner wach halten (Ticket 28)

`powercfg /requests` braucht eine PowerShell, die als Administrator läuft.

- [ ] Schalter an, Stufe „nur Rechner“: `powercfg /requests` zeigt THub unter `SYSTEM` mit dem Grund „THub hält den Rechner wach“, unter `DISPLAY` nichts. Nach der eingestellten Zeit ohne Eingabe geht der Bildschirm aus, der Rechner mit Netzteil aber nicht in den Energiesparmodus. (T28)
- [ ] Stufe „Rechner und Bildschirm“: `powercfg /requests` zeigt THub unter `SYSTEM` und `DISPLAY`; der Bildschirm bleibt an. Dabei notieren, ob die Sperre nach Inaktivität ausbleibt. (T28)
- [ ] Schalter aus: `powercfg /requests` zeigt THub nicht mehr. (T28)
- [ ] Schalter an, THub beenden: THub verschwindet aus `powercfg /requests`. THub wieder starten: Der Schalter ist an, mit derselben Stufe, und THub steht wieder in `powercfg /requests`. (T28)
- [ ] Pfeil-Menü und Befehlspalette schalten wie beschrieben; Tooltips stimmen; das Fenster lässt sich neben dem Schalter weiterhin ziehen. (T28)
- [ ] Schalter und Pfeil-Menü sehen in hell und dunkel aus wie im Prototyp. (T28)

## Versionsnummer (Ticket 30)

- [ ] Nach der Installation zeigt der Einstellungsdialog unten die Version, etwa „THub 0.2.1“, ohne „Entwicklung“ und ohne Commit; ein Klick kopiert die Zeile, ebenso „Version kopieren“ in der Palette. (T30)
- [ ] Unter „Installierte Apps“ steht THub mit der Version 0.2.0. (T30)
- [ ] Ein Installer mit höherer Version installiert sich über 0.2.0, ohne dass Tabs, Einstellungen oder Claude-Sessions verloren gehen. (T30)

## Fehler beim Wachhalten (Ticket 31)

Gezielt auslösen lässt sich der Fehler in der App nicht: `THUB_TEST_KEEPAWAKE_FAIL=1` wirkt nur im Testmodus, dessen Fenster ausserhalb des Bildschirms liegt. Ansehen lässt sich der Hinweis im Prototyp (`prototype/index.html`, Steuerleiste „Wachhalten scheitert“ und „Beenden scheitert“), der dasselbe Aussehen hat.

- [ ] Der Fehler-Hinweis ist in hell und dunkel sofort als Fehler zu erkennen (rotes Fehlersymbol, roter Rand) und passt sonst zu den übrigen Hinweisen; `×` und Klick schliessen ihn. (T31)
- [ ] Im normalen Betrieb ändert sich nichts: Schalter an, `powercfg /requests` zeigt THub wie bisher. (T31)

## Hinweise über der Eingabe (Ticket 32)

Einen Hinweis mit offenen Punkten bekommst du, wenn du Claude um eine Antwort mit einem Abschnitt „Offene Punkte“ bittest. Er bleibt stehen, bis du ihn schliesst, und eignet sich damit auch für die Punkte in einer Shell (oder „wartet“ aus einem Claude-Tab im Hintergrund).

- [ ] **[Claude]** In einem Claude-Tab steht ein Hinweis mit offenen Punkten. Ein langer Prompt über mehrere Zeilen bleibt ganz sichtbar, der Hinweis steht über dem Eingabefeld samt Linie, und die Punkte bleiben lesbar. (T32)
- [ ] **[Claude]** Während Claude arbeitet (Spinner, lange Antwort), zuckt der Stapel nicht. `×` und Klick treffen die Karte. (T32)
- [ ] In PowerShell mit dem Prompt in der letzten Zeile steht der Hinweis über der Prompt-Zeile, nach `cls` wieder ganz unten; er gleitet dabei weich an den neuen Platz. (T32)
- [ ] Im Verlauf nach oben scrollen: Der Stapel geht nach unten. Zurück ans Ende: Er steht wieder über der Eingabe. (T32)
- [ ] **[Claude]** Claude im Vollbild-Modus: Der Hinweis steht über dem Eingabefeld. (T32)

## Countdown bei sichtbarem Fenster (Ticket 33)

Einen „fertig“-Hinweis bekommst du, wenn Claude in einem Tab fertig wird, den du gerade nicht anschaust: ein anderer Tab ist aktiv, oder der Fokus liegt in einem anderen Programm. Gib Claude dazu eine Aufgabe, die etwas dauert (etwa „Warte 20 Sekunden mit `sleep` und antworte dann mit OK“).

- [ ] **[Claude]** THub steht sichtbar neben einem anderen Programm oder auf dem zweiten Bildschirm, der Fokus liegt im anderen Programm. Claude wird in einem Tab fertig: Die grüne Linie läuft herunter, und der Hinweis verschwindet nach etwa 6 Sekunden. (T33)
- [ ] **[Claude]** THub ist minimiert, während Claude fertig wird. Holst du THub wieder hervor, steht der Hinweis mit voller Linie da und läuft erst dann herunter. (T33)
- [ ] **[Claude]** Dasselbe mit einem THub, das ein anderes Fenster (etwa ein maximierter Browser) ganz verdeckt: Der Hinweis wartet mit voller Linie, bis THub wieder zu sehen ist. (T33)
- [ ] **[Claude]** Bildschirm sperren (`Win+L`), während ein Hinweis herunterzählt: Nach dem Entsperren steht er noch da und läuft mit der übrigen Zeit weiter. (T33)
- [ ] **[Claude]** Ein nur teilweise verdecktes THub, bei dem die Ecke mit den Hinweisen verdeckt ist: Der Hinweis läuft trotzdem ab (bekannte Grenze). (T33)

## Kopieren mit Ctrl+C, Einfügen mit Ctrl+V (Ticket 34)

Für mehrzeiligen Text zwei Zeilen aus einem Editor kopieren, in PowerShell und cmd nur harmlose (etwa `echo eins` und `echo zwei`), falls doch eine Zeile losläuft.

- [ ] **[Claude]** In Claude: Text kopieren, `Ctrl+V` → der Text steht genau einmal im Eingabefeld. Mehrzeiliger Text wird nicht abgeschickt. (T34)
- [ ] **[Claude]** Dasselbe mit Claude im Vollbild. (T34)
- [ ] **[Claude]** Claude im Vollbild: Mit der Maus markieren und `Ctrl+C` kopiert wie bisher. Mit `Shift` + Ziehen markieren und `Ctrl+C` kopiert, Claude bricht nichts ab. Ohne Markierung bricht `Ctrl+C` ab wie bisher. (T34)
- [ ] In PowerShell: Text markieren, `Ctrl+C` → in einem anderen Programm einfügen ergibt den Text, die Markierung ist weg. Ein laufendes `ping -t localhost` bricht `Ctrl+C` ohne Markierung ab. (T34)
- [ ] In PowerShell an der Eingabe: `Ctrl+V` fügt ein, mehrzeiliger Text läuft nicht Zeile für Zeile los. (T34)
- [ ] In cmd und Git Bash: `Ctrl+C` mit Markierung kopiert, `Ctrl+V` fügt ein. (T34)
- [ ] Beim Umbenennen eines Tabs und in der Befehlspalette kopieren und fügen `Ctrl+C` / `Ctrl+V` wie gewohnt. (T34)
- [ ] **[Claude]** Ein Bildschirmfoto in der Zwischenablage: `Alt+V` in Claude fügt das Bild ein wie bisher. (T34)
- [ ] Die Übersicht der Tastenkürzel zeigt bei „Kopieren“ `Ctrl+C` mit „(nur mit Markierung)“ und bei „Einfügen“ `Ctrl+V`. (T34)

## Abstand und Claude-Tabs (Ticket 35)

Einen Hinweis bekommst du wie bei Ticket 32 (offene Punkte) oder mit einem zweiten Claude-Tab, der im Hintergrund fertig wird. Für die Prüfung „Statuszeile ändert sich“ genügt eine Statuszeile, deren Zeilenzahl wechselt, wie deine mit vier bis sechs Zeilen.

- [ ] **[Claude]** Claude-Tab mit Statuszeile: Der Hinweis steht über dem Eingabefeld, der Abstand zur Linie ist so gross wie der zum rechten Rand. Die Statuszeile und der Modus darunter bleiben sichtbar. (T35)
- [ ] **[Claude]** Claude arbeitet, ein zweiter Hinweis kommt dazu, die Statuszeile ändert sich: Der Stapel springt nicht. Rückt das Eingabefeld mit der Statuszeile hoch oder runter, gleitet er ruhig mit. (T35)
- [ ] **[Claude]** Claude ohne Vollbild (`CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN=1`), Eingabefeld weit oben, ein Hinweis steht unten: Tippst du `/`, weicht der Hinweis der Vorschlagsliste unter dem Eingabefeld aus. (T35)
- [ ] PowerShell mit dem Prompt in der letzten Zeile: gleicher Abstand über der Prompt-Zeile wie zum rechten Rand; nach `cls` wieder ganz unten. (T35)

## Tab-Gruppen (Ticket 36)

Eine Gruppe legst du über den Rechtsklick auf einen Tab an („Neue Gruppe“); wie sie sich bedienen lässt, steht im [Handbuch](handbuch.md#gruppen). Für „Gruppe schliessen“ mit laufendem Programm genügt etwa `ping -t localhost` in einem cmd-Tab der Gruppe.

- [ ] Eine Gruppe aus zwei, drei Tabs anlegen, umbenennen, per Liste zwischen ihnen wechseln. Die Leiste bleibt kurz, der Gruppen-Tab zeigt den gewählten Tab. (T36)
- [ ] Einen Tab auf den Gruppen-Tab ziehen (der Gruppen-Tab ist dabei hervorgehoben); die Gruppe als Ganzes umsortieren. (T36)
- [ ] **[Claude]** Claude in einem Tab der Gruppe, der gerade nicht gewählt ist: Das Symbol des Gruppen-Tabs bleibt beim Status des gewählten Tabs; wartet Claude dort oder wird fertig, trägt der Pfeil einen orangen bzw. grünen Punkt (seit Ticket 40; vorher zeigte das Symbol „arbeitet“, dann „wartet“ oder „fertig“). Ein Klick auf den Hinweis („Gruppenname › Tabname“) zeigt genau diesen Tab. (T36, T40)
- [ ] „Gruppe schliessen“ mit einem laufenden Programm darin: eine Rückfrage. Danach holt `Ctrl+Shift+Z` die Gruppe Tab für Tab zurück, auch schnell hintereinander gedrückt, und jede Shell läuft wieder. (T36)
- [ ] THub neu starten: Gruppen, Namen und gewählte Tabs sind wieder da. (T36)
- [ ] Aussehen hell und dunkel, auch die offene Liste. (T36)

## Hintergrund-Agenten (Ticket 37)

Mit echtem Claude Code, das nach dem Update in THub neu gestartet oder fortgesetzt wurde (sonst kennt es `SubagentStart` und `SubagentStop` noch nicht). Einen Agenten, der eine Weile braucht, bekommst du etwa mit „Starte einen Agenten, der `ping -n 60 127.0.0.1` ausführt und dann FERTIG meldet“. Agenten laufen in Claude Code 2.1.332 von selbst im Hintergrund. Wie THub sie erkennt, steht im [Handbuch](handbuch.md#status-erkennen).

- [ ] **[Claude]** Claude startet einen Agenten im Hintergrund und beendet seine Antwort. Der Tab bleibt violett, bis der Agent fertig ist und Claude seinen Bericht verarbeitet hat; erst dann ruht der Tab bzw. wird grün, rund 3 Sekunden nach Claudes letzter Antwort. (T37)
- [ ] **[Claude]** Dasselbe in einem Tab, der nicht sichtbar ist: genau ein Hinweis „fertig“, erst am Schluss. (T37)
- [ ] **[Claude]** Zwei Agenten, die nacheinander fertig werden: violett bis zum zweiten, dann ein einziges „fertig“. (T37)
- [ ] **[Claude]** Ein Agent im Vordergrund (Claude wartet auf sein Ergebnis): wie bisher violett bis zum Ende der Antwort, danach sofort grün bzw. ruhig. (T37)
- [ ] **[Claude]** Ein Dev-Server, den Claude im Hintergrund startet: nach dem Ende der Antwort weiterhin blau. (T37)
- [ ] **[Claude]** Esc, während Claude arbeitet und ein Hintergrund-Agent läuft: Der Tab bleibt violett, solange der Agent rechnet. Esc, wenn nur noch der Agent rechnet: keine Änderung. (T37)
- [ ] **[Claude]** Einen laufenden Agenten in der Aufgabenliste stoppen (`/tasks`, Taste `x`, Liste schliessen): Der Tab ruht danach bzw. wird grün und bleibt nicht violett hängen. (T37)
- [ ] **[Claude]** `/clear`, während ein Agent läuft: Der Tab bleibt violett, bis der Agent fertig ist; nach einem Neustart von THub kommt die neue Session zurück. (T37)
- [ ] **[Claude]** Im Modus mit Rückfragen fragt ein Agent nach einer Berechtigung: orange, im nicht sichtbaren Tab mit Hinweis „wartet“; nach der Antwort wieder violett. (T37)
- [ ] **[Claude]** Tab schliessen, während nur noch ein Agent rechnet: Rückfrage „arbeitet“. Ist ein Tab, in dem nur ein Agent rechnet, der gewählte Tab seiner Gruppe, zeigt der Gruppen-Tab „arbeitet“; ist er es nicht, kommt am Schluss der grüne Punkt am Pfeil (seit Ticket 40). (T37, T40)

## Aufgaben über Claude (Ticket 42)

Mit echtem Claude Code in der installierten THub, nach einem neuen Start von Claude im Tab (`/exit`, dann `claude`), damit Claude die MCP-Konfiguration und die neue Hook-Datei bekommt. Eine Übersicht der Aufgaben gibt es noch nicht (Tickets 44 und 45); was Claude angelegt hat, zeigt „Was steht an?“ oder `aufgaben.json` im Datenordner. Wie es sich verhalten soll, steht im [Handbuch](handbuch.md#aufgaben).

- [ ] **[Claude]** „Bis Montag muss ich noch …“ legt eine Aufgabe an. Claude bestätigt sie mit dem richtigen Datum und Wochentag und fragt nicht um Erlaubnis. (T42)
- [ ] **[Claude]** „Für die Post sollte ich noch das Formular ausfüllen“ legt die Liste „Post“ an, nicht „die Post“. Ein zweites „Für die post: …“ landet in derselben Liste. (T42)
- [ ] **[Claude]** Mitten in der Arbeit: „Bis Montag muss ich noch die Tests anpassen“ führt zu einer kurzen Rückfrage, ob Claude eine Aufgabe anlegen oder die Tests gleich anpassen soll. (T42)
- [ ] **[Claude]** Ein Arbeitsauftrag wie „Pass die Tests an“ legt keine Aufgabe an. (T42)
- [ ] **[Claude]** Als **erste Bitte einer neuen Session**: „In 2 Stunden muss ich …“ ergibt die richtige Uhrzeit. „Nächsten Freitag …“ ergibt das richtige Datum. (T42)
- [ ] **[Claude]** Ein Start mit Prompt, etwa `claude "Was steht an?"`, startet normal und beantwortet den Prompt. (T42)
- [ ] **[Claude]** „Lösch die Aufgabe …“: Claude verweist auf die Übersicht. (T42)
- [ ] **[Claude]** „Was steht an?“, „Das Zertifikat ist erledigt“, „Schieb den Installer-Test auf Freitag“ tun, was sie sagen. (T42)

## Projekt-Listen (Ticket 43)

Mit echtem Claude Code in der installierten THub, nach einem neuen Start von Claude im Tab. Bereithalten: ein Git-Repository mit einem Unterordner. Wie es sich verhalten soll, steht im [Handbuch](handbuch.md#wie-eine-aufgabe-ihre-liste-findet).

- [ ] **[Claude]** Eine Aufgabe aus einem Projekt-Tab landet in der Liste des Projekts (Name des Repository-Ordners), auch aus einem Unterordner: Claude im Unterordner starten und eine Aufgabe ohne Liste erfassen; Claude bestätigt dieselbe Liste. (T43)
- [ ] **[Claude]** Eine Aufgabe aus einem Tab im Benutzerordner landet in „Allgemein“. (T43)
- [ ] **[Claude]** Ein Tippfehler im Listennamen („Für Admn: …“, wenn es „Admin“ schon gibt) führt zu einer Rückfrage von Claude statt zu einer neuen Liste. Nach „ja, Admin“ landet die Aufgabe in „Admin“; nach „nein, neue Liste“ entsteht „Admn“. (T43)
- [ ] **[Claude]** „Was steht an?“ in einem Projekt-Tab nennt zuerst die Aufgaben des Projekts, „alle“ dann alle. (T43)

## Aufgaben-Tab mit Claude (Ticket 44)

Mit echtem Claude Code in der installierten THub. Der Knopf „Aufgaben“ (Haken im Kreis) steht links neben dem Zahnrad. Links im Tab steht die Übersicht (Ticket 45). Wie es sich verhalten soll, steht im [Handbuch](handbuch.md#aufgaben-tab).

- [ ] **[Claude]** Erstes Öffnen des Aufgaben-Tabs: Claude fragt, ob es dem Aufgaben-Ordner vertraut. Danach lässt sich rechts erfassen. (T44)
- [ ] **[Claude]** Trennlinie ziehen, Claude einklappen und aufklappen. Nach einem Neustart von THub ist alles wie vorher, und Claude setzt die Session fort. (T44)
- [ ] **[Claude]** Aufgaben-Tab schliessen und mit `Ctrl+Shift+A` wieder öffnen: dieselbe Claude-Session. (T44)
- [ ] **[Claude]** In Claude `/exit`, Tab schliessen, wieder öffnen: Claude setzt die letzte Session fort. (T44)
- [ ] Der Aufgaben-Tab lässt sich verschieben, aber nicht umbenennen, nicht duplizieren und nicht in eine Gruppe ziehen. (T44)
- [ ] Aussehen hell und dunkel. (T44)

## Übersicht und Zahl am Knopf (Ticket 45)

Mit echtem Claude Code im Aufgaben-Tab. Wie Zeitleiste, Zahl und Abhaken sich verhalten, steht im [Handbuch](handbuch.md#übersicht-und-zahl-am-knopf).

- [ ] Der Knopf „Aufgaben“ zeigt die richtige Zahl (überfällig und heute), rot, sobald etwas überfällig ist; ohne Fälliges fehlt sie. Der Tooltip stimmt, etwa „Aufgaben (Ctrl+Shift+A) – 1 überfällig, 2 heute“. (T45)
- [ ] **[Claude]** Rechts mit Claude erfassen: Die Aufgabe erscheint sofort links in der richtigen Gruppe und, wenn sie überfällig oder heute fällig ist, in der Zahl. Ebenso aus einem anderen Claude-Tab. (T45)
- [ ] **[Claude]** Eine Aufgabe mit Termin morgen und Frist heute steht unter „Heute“, die Frist orange („bis heute“). (T45)
- [ ] Um Mitternacht (oder mit einer Frist in wenigen Minuten, etwa „bis in 3 Minuten muss ich noch …“) wandern Aufgaben ohne Neustart in die richtige Gruppe; die Frist wird rot und die Zahl rot. (T45)
- [ ] Ein Klick auf den Kreis hakt ab: Die Zeile verschwindet, die Zahl sinkt; Claude nennt die Aufgabe danach als erledigt. (T45)
- [ ] Leere Übersicht: „Noch keine Aufgaben. Erfasse sie rechts mit Claude …“; sind alle abgehakt: „Keine offenen Aufgaben …“. (T45)
- [ ] Aussehen hell und dunkel, breit und schmal (Trennlinie nach links ziehen): Die acht Listenfarben sind gut unterscheidbar, Rot (überfällig) und Orange (heute) auseinanderzuhalten, lange Titel brechen sauber um. (T45)

## Bearbeiten und Listen verwalten (Ticket 46)

Im Aufgaben-Tab, mit ein paar Aufgaben in mehreren Listen, darunter eine Projekt-Liste (etwa „termhub“ aus einem Tab im Repository). Wie Bearbeiten, Löschen und Listen sich verhalten, steht im [Handbuch](handbuch.md#bearbeiten-und-löschen).

- [ ] Eine Aufgabe aufklappen, Notiz schreiben, Termin und Frist ändern und entfernen. Die Zeitleiste ordnet sie sofort richtig ein. Mit der Maus geklickt, bleibt der Fokus bei Claude, bis du in ein Feld klickst. (T46)
- [ ] Löschen und „Rückgängig“ innerhalb von 8 Sekunden; nach Ablauf ist sie weg. Mit der Maus auf dem Hinweis hält der Countdown an. (T46)
- [ ] „Nach Liste“: Liste „termhub“ in „THub“ umbenennen. Eine neue Aufgabe aus dem Projekt-Tab landet weiter in „THub“. Ein Name, den eine andere Liste trägt („post“ neben „Post“), wird abgelehnt, und das Feld sagt es. (T46)
- [ ] Eine Liste löschen: Die Rückfrage nennt die richtige Zahl (offene und erledigte). Eine leere Liste verschwindet ohne Rückfrage. (T46)
- [ ] Erledigte einblenden: durchgestrichen mit Datum, nach Zeit am Ende, nach Liste am Ende jeder Liste. Wieder öffnen über den Kreis. (T46)
- [ ] Filter auf eine Liste: Beide Ansichten zeigen nur sie, die Zahl am Knopf zählt weiter alle. (T46)
- [ ] Nach einem Neustart sind Ansicht, Filter und „Erledigte“ wie vorher. (T46)
- [ ] In der Notiz kopieren und einfügen (`Ctrl+C`, `Ctrl+V`) wirkt im Feld, nicht im Terminal. (T46)
- [ ] Aussehen hell und dunkel, breit und schmal: Kopfzeile (in schmaler Übersicht in zwei Zeilen), aufgeklappte Aufgabe, Menü einer Liste, Hinweis „gelöscht“; der Kalender des Datumsfelds folgt dem Design. (T46)

## Erinnerungen (Ticket 47)

Mit dem Installer, denn im Entwicklungsstart zeigt Windows die Benachrichtigungen unter Umständen nicht, weil die Verknüpfung mit der App-Kennung fehlt. Aufgaben am einfachsten im Aufgaben-Tab mit Claude erfassen, etwa „Erinnere mich in 2 Minuten an den Installer-Test“. Wie es sich verhalten soll, steht im [Handbuch](handbuch.md#erinnerungen).

- [ ] **[Claude]** Eine Erinnerung zur vollen Minute: Hinweis in THub und Windows-Benachrichtigung „Aufgabe fällig“ mit „<Titel> · <Liste>“. (T47)
- [ ] THub minimiert, Klick auf die Benachrichtigung: THub kommt nach vorne, und die Aufgabe ist in der Übersicht aufgeklappt. (T47)
- [ ] „Erledigt“ im Hinweis: Die Benachrichtigung verschwindet auch aus dem Infocenter von Windows. (T47)
- [ ] „Später → morgen früh“: Der Termin steht morgen um 09:00. Das Menü nennt rechts die neuen Zeiten. (T47)
- [ ] **[Claude]** Frist erreicht: oranger Hinweis „Frist erreicht“. (T47)
- [ ] **[Claude]** THub über einen Termin hinweg geschlossen und wieder gestartet: Die verpasste Erinnerung erscheint. (T47)
- [ ] „Nicht stören“ in Windows an: Der Hinweis in THub erscheint trotzdem. (T47)
- [ ] Aussehen hell und dunkel, auch neben einem Hinweis von Claude; der Hinweis steht seit Ticket 73 oben rechts (siehe unten). (T47, T73)

## Einstellungen für Aufgaben und Start mit Windows (Ticket 48)

Mit dem Installer, denn im Entwicklungsstart setzt „Mit Windows starten“ keinen Eintrag. Wie es sich verhalten soll, steht im [Handbuch](handbuch.md#mit-windows-starten).

- [ ] „Erinnern ohne Uhrzeit um“ auf eine Zeit in zwei Minuten stellen (Feld verlassen oder Enter): Eine Aufgabe mit Termin heute ohne Uhrzeit erinnert dann. (T48)
- [ ] Das Feld in den Einstellungen hell und dunkel: lesbar, 24-Stunden-Format, unvollständige Eingabe springt beim Verlassen auf die bisherige Zeit zurück. (T48)
- [ ] „Mit Windows starten“ einschalten, abmelden und wieder anmelden: THub startet mit sichtbarem Fenster, und eine verpasste Erinnerung erscheint. (T48)
- [ ] Im Task-Manager unter „Autostart-Apps“ steht THub; ausschalten in THub entfernt den Eintrag. (T48)
- [ ] Ein Update (neuer Installer über die installierte THub): Der Autostart bleibt. (T48)
- [ ] THub im Task-Manager unter „Autostart-Apps“ deaktivieren, THub neu starten: Der Eintrag bleibt deaktiviert, der Schalter in THub bleibt an. (T48)
- [ ] Nach einer Deinstallation steht THub nicht mehr im Autostart, auch nicht deaktiviert. (T48)

## Kurzmeldung „Aufgabe erfasst“ (Ticket 50)

Mit einem Projekt-Tab, in dem Claude läuft, und dem Aufgaben-Tab. Wie die Kurzmeldung sich verhalten soll, steht im [Handbuch](handbuch.md#kurzmeldung-aufgabe-erfasst).

- [ ] **[Claude]** In einem Projekt-Tab „Bis Freitag muss ich noch …“: Oben rechts unter der Titelleiste erscheint „Aufgabe erfasst · <Projekt>“ mit Titel und Datum und verschwindet nach rund 5 Sekunden. Mit der Maus darauf bleibt sie stehen. (T50)
- [ ] **[Claude]** Ein Klick auf die Kurzmeldung öffnet den Aufgaben-Tab mit der aufgeklappten Aufgabe. (T50)
- [ ] **[Claude]** „Rückgängig“ löscht die Aufgabe; der Hinweis unten rechts holt sie mit seinem „Rückgängig“ zurück, ohne neue Kurzmeldung. (T50)
- [ ] **[Claude]** Mehrere Aufgaben in einer Antwort von Claude: Die Kurzmeldungen stapeln sich, ab vier mit „+1 weitere Aufgabe erfasst“, und verdecken nichts Wichtiges (Knöpfe der Titelleiste, Menüs aus der Tab-Leiste, Eingabe von Claude). (T50)
- [ ] **[Claude]** Beim Tippen in Claude verliert das Terminal den Fokus nicht, auch nicht nach einem Klick auf „Rückgängig“ oder `×`. (T50)
- [ ] **[Claude]** Auch im Aufgaben-Tab selbst erscheint die Kurzmeldung. Ändert oder erledigt Claude eine Aufgabe, kommt keine. (T50)
- [ ] Aussehen hell und dunkel, mit einer und mit vier Kurzmeldungen. (T50)

## Mehrere Termine pro Aufgabe (Ticket 51)

Mit dem Installer, über die eigene `aufgaben.json` hinweg (Version 1 aus 0.6.0). Wie mehrere Termine sich verhalten sollen, steht im [Handbuch](handbuch.md#bearbeiten-und-löschen) unter „Mehrere Termine“ (Übersicht, Bearbeiten, Erinnerungen, Erfassen über Claude).

- [ ] Nach dem Update sind alle bisherigen Aufgaben mit ihrem Termin da; was vorher schon quittiert war, erinnert nicht noch einmal. (T51)
- [ ] **[Claude]** „Erinnere mich morgen um 9 und übermorgen um 14 Uhr an …“ in einem Claude-Tab ergibt eine Aufgabe mit zwei Terminen (nicht zwei Aufgaben) und eine Kurzmeldung mit „+1“. Claude bestätigt beide Termine mit Wochentag. (T51)
- [ ] **[Claude]** „Erinnere mich zusätzlich am Freitag daran“ ergibt dieselbe Aufgabe mit drei Terminen. (T51)
- [ ] Die Erinnerung kommt zum ersten Termin; nach `×` steht die Aufgabe unter dem Tag des zweiten, die Zeile zeigt ihn mit „+1“ bzw. ohne. (T51)
- [ ] „Später → in 1 Stunde“ an der Erinnerung verschiebt nur diesen Termin; die übrigen bleiben. (T51)
- [ ] Zeile mit mehreren Terminen: Der Tooltip auf dem Termin nennt alle. (T51)
- [ ] Aufgeklappt: mit „+ Termin“ einen Termin hinzufügen (der Fokus steht im neuen Datum), einen ändern (die Zeilen sortieren sich) und einen entfernen. Eine leere Zeile aus „+ Termin“ verschwindet beim Verlassen. Ein quittierter vergangener Termin ist gedämpft. (T51)
- [ ] Aussehen hell und dunkel, auch in der schmalen Übersicht: „+N“ steht ruhig auf der Höhe des Termins, die Zeilen der Termine stehen sauber untereinander. (T51)

## Gruppen-Tab zeigt den gewählten Tab (Ticket 40)

Eine Gruppe aus zwei Claude-Tabs legst du an wie bei Ticket 36. Wie Symbol und Punkt am Pfeil sich verhalten, steht im [Handbuch](handbuch.md#gruppen).

- [ ] **[Claude]** Eine Gruppe mit zwei Claude-Sessions; in der nicht gewählten arbeitet Claude. Der Gruppen-Tab zeigt den Status der gewählten Session, ohne Punkt am Pfeil. (T40)
- [ ] **[Claude]** Die nicht gewählte Session fragt nach oder wird fertig: ein oranger bzw. grüner Punkt oben rechts am Pfeil, dazu wie bisher ein Hinweis. Fragt die eine nach und ist die andere fertig, bleibt der Punkt orange. Nach dem Wechsel auf diese Session (Liste, Hinweis oder Palette) ist der Punkt weg, und das Symbol zeigt ihren Status. (T40)
- [ ] **[Claude]** Tooltip am Gruppen-Tab mit Punkt: Die Zeile „Status“ nennt den gewählten Tab, darunter „Andere“ mit dem wartenden bzw. fertigen Tab, etwa „web wartet auf dich“. (T40)
- [ ] Aussehen hell und dunkel, Gruppe aktiv und nicht aktiv: Der Punkt ist gut zu sehen, aber ruhig; der Pfeil bleibt an seiner Stelle, und der Gruppen-Tab wird nicht breiter. (T40)

## Verbrauchsbalken (Ticket 38)

Mit echtem Claude Code: Claude im Tab neu starten (`/exit`, dann `claude`), damit es die neue Hook-Datei bekommt. Wie der Balken aussehen soll, steht im [Handbuch](handbuch.md#fuss-der-seitenleiste) (seit Ticket 77 im Fuss der Seitenleiste).

- [ ] **[Claude]** Der Balken zeigt das Modell, den Verbrauch der Session mit Reset, die Kosten und die Woche mit Reset. Die Werte stimmen mit `/usage` in Claude überein. (T38)
- [ ] **[Claude]** Claude zeigt in THub keine eigene Statuszeile mehr. Ausserhalb von THub (etwa im Windows Terminal) zeigt Claude deine Statuszeile wie bisher. (T38)
- [ ] **[Claude]** Wechsel zwischen zwei Claude-Tabs mit verschiedenen Modellen (etwa `claude --model haiku` und `claude --model opus`): Modell und Kosten wechseln mit, die Limits bleiben. (T38)
- [ ] In einem normalen Terminal gibt es keinen Balken, das Terminal reicht bis unten. Beim Wechsel zwischen Claude-Tab und Terminal springt nichts unschön. (T38)
- [ ] Ein schmales Fenster: Der Balken bricht nicht um; zuerst entfallen die Resets, dann die Mini-Balken. (T38)
- [ ] Aussehen hell und dunkel; ein Hinweis unten rechts verdeckt den Balken nicht. Tooltip auf dem Balken: Modell-Kennung, Restzeiten, „Stand … aus Tab …“. (T38)
- Entfällt mit Ticket 54: ~~Der Schalter „Verbrauchsbalken anzeigen“ in den Einstellungen blendet den Balken aus.~~ Den Schalter gibt es nicht mehr; der Balken steht in jedem Claude-Tab (siehe Ticket 54 unten). (T38)
- [ ] **[Claude]** Nach einem Neustart von THub zeigt ein pausierter Claude-Tab beim Anzeigen sofort die Limits; Modell und Kosten kommen, sobald Claude sich meldet. (T38)

## Menüs und Titelleiste (Ticket 39)

Im normalen, nicht maximierten Fenster; die freie Fläche ist der leere Teil der Titelleiste zwischen `+` und dem Schalter „Rechner wach halten“. Für die Liste und das Menü einer Gruppe brauchst du eine Gruppe (siehe Ticket 36).

- [ ] Das Menü am Pfeil neben `+` öffnen und auf die freie Fläche klicken: Das Menü geht zu, das Fenster bewegt sich nicht. Gleich danach lässt sich das Fenster dort wieder verschieben. (T39)
- [ ] Dasselbe mit dem Rechtsklick-Menü eines Tabs, der Liste einer Gruppe, dem Rechtsklick-Menü am Gruppen-Tab und der Stufe von „Rechner wach halten“. (T39)
- [ ] Bei offenem Menü ein Doppelklick auf die freie Fläche: Das Menü geht zu, das Fenster wird nicht maximiert. (T39)
- [ ] Bei offenem Menü ein Rechtsklick auf die freie Fläche: Das Menü geht zu, das Fenstermenü von Windows erscheint nicht. Ohne offenes Menü erscheint es dort wie bisher. (T39)
- [ ] Bei offenem Menü einen anderen Tab anklicken: Das Menü geht zu, und der Tab wird angezeigt. (T39)
- [ ] Ohne offenes Menü lässt sich das Fenster an der freien Fläche verschieben und per Doppelklick maximieren. Oben am Fensterrand lässt sich die Grösse ziehen, mit und ohne offenes Menü. (T39)
- [ ] Bei offenem Menü die Knöpfe oben rechts: Minimieren und Maximieren wirken und schliessen das Menü. (T39)

## App-Symbol (Ticket 29)

- [x] Du hast einen Entwurf freigegeben: C (gestapelte Terminals) in Graphit. (T29)
- [ ] Nach der Installation zeigen Installer, Taskleiste, `Alt+Tab`, Startmenü, Desktop-Verknüpfung und „Installierte Apps“ das neue Symbol, auf heller und auf dunkler Taskleiste. (T29)
- [ ] Ein an die Taskleiste angeheftetes THub zeigt das neue Symbol. Bleibt das alte stehen, THub lösen und neu anheften; das alte Symbol kommt dann aus dem Zwischenspeicher von Windows, nicht aus THub. (T29)
- [ ] In 16 px (Taskleiste bei 100 % Skalierung, kleine Symbole im Explorer) ist das Motiv noch zu erkennen. (T29)

## API-Fehler als Hinweis (Ticket 49)

Ein echter Verbindungsabbruch lässt sich schlecht herbeiführen. Abgenommen wird, sobald er im Alltag vorkommt; sonst mit dem nachgemachten API-Server aus der Messung (`node spikes/claude-hooks/api-fehler.mjs server abbruch`, Startskript wie in [docs/entwicklung.md](entwicklung.md#testmodus), „API-Fehler prüfen“, mit eigener Konfiguration, nie mit deiner). Claude muss mit der Hook-Datei dieser Version laufen; nach dem Update setzt THub die Sessions beim Neustart neu fort.

- [ ] **[Claude]** Ein abgebrochener Turn in einem Tab im Hintergrund: roter Hinweis „API-Fehler · <Tab>“ mit „Verbindung während der Antwort verloren. Die Antwort ist eventuell unvollständig.“ und ein roter Punkt am Tab, kein grünes „fertig“. Der Tooltip am Tab nennt „API-Fehler: Verbindung während der Antwort verloren“. (T49)
- [ ] Klick auf den Hinweis: Der Tab erscheint, Punkt und Hinweis verschwinden. (T49)
- [ ] `×` am Hinweis nimmt nur den Hinweis weg; der rote Punkt bleibt, bis du den Tab öffnest. (T49)
- [ ] Eine neue Eingabe in diesem Tab (etwa die Nachricht nochmals schicken) lässt einen stehenden Hinweis verschwinden. (T49)
- [ ] Der Hinweis hat keinen Countdown und bleibt auch nach Minuten stehen. Mit ausgeschalteten „Hinweisen im Fenster“ kommt keiner, der rote Punkt schon. (T49)
- [ ] Liegt der Tab in einer Gruppe und ist nicht gewählt, trägt der Pfeil einen roten Punkt (orange geht vor). (T49)
- [ ] Aussehen hell und dunkel: Rand und Symbol rot wie beim Fehler „Rechner wach halten“, Text gut lesbar. (T49)
- [ ] Versucht Claude es selbst erneut („retrying in … · attempt …/10“ im Terminal), bleibt der Tab violett; gelingt es, kommt grün und „fertig“, kein Fehler. (T49)

## Claude-Konten verwalten und mit dem richtigen Konto starten (Ticket 53)

Mit dem Installer oder `npm start` (eigener Datenordner `%APPDATA%\THub-dev`, also eigene Konten). Bereithalten: das private Abo (Anmeldung im Browser) und einen privaten Projektordner. Dein Ordner `.claude` bleibt das heutige Konto; THub legt dort nichts an und kopiert nichts hinein. Anmelden und Abmelden beim heutigen Konto gehen über Claude und gelten auch ausserhalb von THub. Die weiteren Konten liegen im Datenordner unter `claude-konten` (installiert `%APPDATA%\THub\claude-konten`, mit `npm start` `%APPDATA%\THub-dev\claude-konten`). Wie es gedacht ist, steht im [Handbuch](handbuch.md#claude-konten).

- [ ] **[Claude]** Einstellungen öffnen: Unter „Claude-Konten“ steht das heutige Konto „Standard“ mit deiner E-Mail-Adresse (bzw. Organisation) und „angemeldet“, ohne „Entfernen“. (T53)
- [ ] **[Claude]** „+ Konto hinzufügen“, Name „Privat“, Häkchen aus, „Konto anlegen“: Privat steht da, „nicht angemeldet“. Unter `claude-konten\k1` im Datenordner liegt ein neuer Ordner. (T53)
- [ ] **[Claude]** „Anmelden“ bei Privat: Die Einstellungen gehen zu, ein Tab „Anmeldung · Privat“ öffnet den Browser für claude.ai. Mit dem privaten Abo anmelden: Im Tab steht „Login successful.“, in den Einstellungen bei Privat „angemeldet“ und die private E-Mail-Adresse. Der Tab bleibt ein normales Terminal; `echo $env:CLAUDE_CONFIG_DIR` (PowerShell) bzw. `echo %CLAUDE_CONFIG_DIR%` (cmd) zeigt darin nichts. (T53)
- [ ] Das heutige Konto im Namensfeld in „Firma“ umbenennen (Enter): Die E-Mail-Adresse daneben stimmt weiter. Ein Name, den es schon gibt, zeigt eine Meldung unter dem Feld; Escape stellt den alten wieder her, ohne die Einstellungen zu schliessen. (T53)
- [ ] **[Claude]** „+ Regel hinzufügen“, den privaten Projektordner wählen, daneben „Privat“: Ein neuer Claude-Tab dort (oder in einem Unterordner, auch nach `cd`) läuft mit dem privaten Konto: In Claude zeigt `/status` die private E-Mail-Adresse. Der Tooltip des Tabs nennt „Konto Privat“. Ein Claude-Tab ausserhalb der Regel läuft mit dem Firmenkonto. (T53)
- [ ] **[Claude]** In einem neuen Konto fragt Claude beim ersten Start im Ordner nach Vertrauen; das ist erwartet. (T53)
- [ ] **[Claude]** THub neu starten: Die Claude-Tabs setzen ihre Sessions mit ihren Konten fort (`/status`), auch nachdem du die Regel vor dem Neustart auf „Firma“ geändert hast. (T53)
- [ ] „Privat“ als Standard-Konto wählen (◉): Ein neuer Claude-Tab ohne passende Regel und der Aufgaben-Tab (neu geöffnet, ohne gemerkte Session) laufen mit Privat. Danach wieder „Firma“ wählen. (T53)
- [ ] „Entfernen“ bei Privat, solange ein Claude-Tab damit offen ist: THub nennt den Tab und entfernt nichts. Tab schliessen, nochmals „Entfernen“: Die Rückfrage nennt die Regeln, die mitgehen; danach sind Konto und Regeln weg, der Ordner `claude-konten\k1` liegt noch da. (T53)
- [ ] Ein weiteres Test-Konto mit Häkchen „Einstellungen und persönliche CLAUDE.md vom Standard-Konto übernehmen“: Im neuen Ordner liegen nur `settings.json` und `CLAUDE.md` (soweit es sie in `.claude` gibt), nach der ersten Anzeige des Anmeldestands dazu `.claude.json` und `backups\` von Claude, sonst nichts. Danach entfernen. (T53)
- [ ] **[Claude]** „Abmelden“ bei einem Test-Konto (nicht bei deinem echten): Rückfrage, danach „nicht angemeldet“; bestätigt Anthropic den Widerruf nicht, steht Claudes Warnung als Hinweis da. Die Rückfrage beim heutigen Konto (nur ansehen, abbrechen) sagt, dass Claude damit auch ausserhalb von THub abgemeldet wäre; danach hat der Knopf „Abmelden“ wieder den Fokus. (T53)
- [ ] **[Claude]** In einem Tab im Ordner mit Regel `claude -p "Sag kurz Hallo"`: läuft mit dem Konto der Regel (die Session steht danach unter `claude-konten\k1\projects\…`, nicht in `.claude`), der Tab bleibt ein normales Terminal. `claude auth status` im selben Tab zeigt dagegen das heutige Konto. (T53)
- [ ] Ein vorhandener Ordner `claude-konten\k<n>` (etwa nach einer beiseitegelegten `state.json`) wird nie übernommen: Ein neues Konto bekommt die nächste freie Nummer. (T53)
- [ ] Aussehen des Abschnitts hell und dunkel, mit offenem Formular und mit einer Rückfrage über den Einstellungen. (T53)

## Deinstaller: alle Daten löschen (Ticket 55)

Mit dem Installer. Wie es sich verhalten soll, steht im [Handbuch](handbuch.md#update-und-deinstallation). **Vorher sichern:** THub beenden und `%APPDATA%\THub` an einen anderen Ort kopieren; die Prüfung mit Häkchen löscht ihn wirklich, samt Aufgaben. Danach zurückkopieren. Ein Update ruft immer den Deinstaller der installierten Version auf; das Häkchen gibt es also erst, wenn diese Version installiert ist.

- [ ] Update: Den Installer dieser Version nochmals über die installierte THub laufen lassen (er ruft dabei deren Deinstaller mit `--updated` auf). Tabs, Verlauf, Aufgaben und Einstellungen sind danach da, „Mit Windows starten“ bleibt, und es erscheint keine Seite des Deinstallers. (T55)
- [ ] Deinstallieren über „Installierte Apps“: Die erste Seite heisst „THub deinstallieren“ („THub wird von diesem Computer entfernt.“), keine Willkommensseite davor. Das Häkchen „Auch alle Daten von THub löschen (Tabs, Verlauf, Aufgaben und die weiteren Claude-Konten)“ (seit Ticket 72 mit „und die Kopplungen der Fernsteuerung“, siehe F36) steht vollständig da und ist aus, darunter der Hinweis zu `.claude`; die Knöpfe heissen „Deinstallieren“ und „Abbrechen“. „Abbrechen“ lässt THub installiert. (T55)
- [ ] Deinstallieren ohne Häkchen: Der Datenordner bleibt; nach einer Neuinstallation sind Tabs und Aufgaben wieder da. (T55)
- [ ] Deinstallieren mit Häkchen, während THub läuft: Der Deinstaller fragt nach dem Beenden; danach ist `%APPDATA%\THub` weg. `.claude` und `.claude.json` in deinem Benutzerordner sind noch da und vollständig (Claude Code ausserhalb von THub startet mit deiner Anmeldung und deinen Einstellungen), `%APPDATA%\THub-dev` und `%APPDATA%\TermHub` stehen noch, falls es sie gab. (T55)
- [ ] Junction im Datenordner: Vor einer Deinstallation mit Häkchen in cmd `mklink /J "%APPDATA%\THub\junction-test" C:\Temp\junction-ziel` anlegen (mit einer Datei in `C:\Temp\junction-ziel`). Danach ist die Junction weg, `C:\Temp\junction-ziel` samt Datei steht noch. (T55)
- [ ] Gesicherten Datenordner zurückkopieren und THub neu installieren: Tabs, Verlauf und Aufgaben sind wieder da. (T55)
- [ ] Nur falls du THub einmal für alle Benutzer installierst (ein Agent konnte das nicht prüfen, es braucht die Rückfrage von Windows): Deinstallieren mit Häkchen löscht dein `%APPDATA%\THub`, auch wenn du dich mit einem anderen Konto als Administrator ausweist; der Ordner dieses Kontos bleibt. Startest du den Deinstaller dagegen mit „Als Administrator ausführen“ unter dem anderen Konto, löscht er mit Häkchen nichts und meldet, dass sich der Datenordner nicht bestimmen liess. (T55)

## Konto in der Leiste: anzeigen, wechseln und Limits pro Konto (Ticket 54)

Mit dem Installer oder `npm start`, mit zwei angemeldeten Konten wie in Ticket 53 („Firma“ als heutiges Konto, „Privat“ im Browser angemeldet) und je einem Claude-Tab in jedem Konto. Wie es gedacht ist, steht im [Handbuch](handbuch.md#konto-wechseln). Claude in den Tabs einmal neu starten (`/exit`, dann `claude`), damit es die Hook-Datei dieser Version bekommt.

- [ ] **[Claude]** Ein Claude-Tab zeigt unten links im Balken den Namen seines Kontos mit Pfeil („Firma ▾“ bzw. „Privat ▾“); der Tooltip darauf nennt die E-Mail-Adresse (und Organisation), wie in den Einstellungen. Mit nur einem Konto steht kein Name da. (T54)
- [ ] In einem normalen Terminal gibt es keinen Balken; tippst du dort `claude`, erscheint er, und nach `/exit` ist er wieder weg. In den Einstellungen gibt es keinen Schalter „Verbrauchsbalken anzeigen“ mehr; auch wer ihn früher ausgeschaltet hatte, sieht den Balken. (T54)
- [ ] **[Claude]** Die Limits im Balken stimmen für beide Konten mit claude.ai überein (oder mit `/usage` in Claude im jeweiligen Tab): im Firma-Tab die von Firma, im Privat-Tab die von Privat. Der Tooltip des übrigen Balkens nennt unter „Andere Konten“ den Stand des anderen Kontos mit Uhrzeit, bzw. „noch keine Angaben“. (T54)
- [ ] **[Claude]** Klick auf den Kontonamen: Die Auswahl nennt beide Konten (das aktuelle mit Haken, darunter die E-Mail-Adressen) und „Konten verwalten …“, das die Einstellungen beim Abschnitt „Claude-Konten“ öffnet. Escape oder ein Klick daneben schliesst sie, der Fokus ist wieder im Terminal. (T54)
- [ ] **[Claude]** Wechsel in einem laufenden Tab, während Claude ruht: Rückfrage „Claude in diesem Tab mit dem Konto „Privat“ neu starten? Das Gespräch beginnt neu.“ „Abbrechen“ ändert nichts. „Neu starten“: Claude endet, im selben Tab und Ordner startet eine neue Session; `/status` zeigt das andere Konto, der Balken nennt es. Die Shell des Tabs bleibt (etwa der Verlauf davor im Scrollback). (T54)
- [ ] **[Claude]** Wechsel, während Claude arbeitet (etwa während einer längeren Antwort): Die Rückfrage warnt „Claude arbeitet gerade. Die laufende Antwort wird abgebrochen.“ (T54)
- [ ] **[Claude]** Claude einen Dev-Server oder einen anderen langen Befehl im Hintergrund starten lassen (der Tab zeigt „Prozesse laufen“), dann wechseln: Die Rückfrage warnt „Es läuft noch ein Programm, das Claude gestartet hat. Es wird beim Wechsel beendet.“; nach „Neu starten“ läuft es nicht mehr. (T54)
- [ ] **[Claude]** Nach dem Wechsel `/exit` und wieder `claude` im selben Tab: Die neue Session läuft weiter mit dem gewählten Konto, auch in einem Ordner, für den eine Regel etwas anderes sagt. (T54)
- [ ] **[Claude]** THub neu starten: Der Tab bleibt beim gewählten Konto (die fortgesetzte Session und eine spätere neue). Das alte Gespräch ist in Claude mit dem alten Konto ausserhalb von THub noch da (`claude --resume` im Windows Terminal, beim heutigen Konto). (T54)
- [ ] **[Claude]** Der Aufgaben-Tab lässt sich ebenso umstellen; nach dem Schliessen und Wiederöffnen startet er mit dem gewählten Konto. (T54)
- [ ] „Entfernen“ eines Kontos, das ein offener Tab von Hand gewählt hat, nennt diesen Tab, auch wenn Claude darin gerade nicht läuft. (T54)
- [ ] Aussehen hell und dunkel: Kontoname im Balken (auch „· nicht angemeldet“ bei einem abgemeldeten Test-Konto), offene Auswahl, Rückfrage mit und ohne Warnung, Tooltip mit den anderen Konten. (T54)

## Einstellungen nach Bereichen (Ticket 56)

Mit dem Installer oder `npm start`. Wie es gedacht ist, steht im [Handbuch](handbuch.md#einstellungen).

- [ ] Zahnrad: Der Dialog öffnet bei „Allgemein“, links die Bereiche Allgemein, Darstellung, Hinweise, Aufgaben, Claude-Konten und Tastenkürzel, unten in der Seitenleiste die Version. Jeden Bereich anklicken: Rechts stehen nur seine Einstellungen, und jede wirkt wie bisher; „Mit Windows starten“ steht unter „Allgemein“. (T56)
- [ ] Der Dialog springt beim Wechsel des Bereichs nicht, weder in der Höhe noch in der Breite. (T56)
- [ ] Tastatur: Beim Öffnen liegt der Fokus auf „Allgemein“; Pfeil runter und hoch, `Pos1` und `Ende` wechseln den Bereich, `Tab` geht in die Einstellungen, Escape schliesst, und der Fokus ist danach im Terminal. (T56)
- [ ] Unter „Aufgaben“ eine andere Uhrzeit eintippen und, ohne Enter, auf einen anderen Bereich klicken: Die Uhrzeit gilt (sie steht noch da, wenn du zurückkommst, auch nach dem Schliessen). (T56)
- [ ] „Konten verwalten …“ im Verbrauchsbalken öffnet „Claude-Konten“; „Tastenkürzel anzeigen“ in der Befehlspalette öffnet „Tastenkürzel“; „Einstellungen“ in der Palette öffnet „Allgemein“. (T56)
- [ ] Ein Klick auf die Version kopiert sie („In die Zwischenablage kopiert“). (T56)
- [ ] Niedriges Fenster (so klein, wie es geht): Unter „Claude-Konten“ mit mehreren Konten und Regeln und unter „Tastenkürzel“ scrollt nur der rechte Teil, auch mit dem Mausrad und, nach `Tab` in den Bereich „Tastenkürzel“, mit den Pfeiltasten; Titel und „Fertig“ bleiben sichtbar, die Seitenleiste scrollt bei Bedarf selbst. (T56)
- [ ] Aussehen hell und dunkel: Seitenleiste mit dem gewählten Bereich, jeder Bereich, eine Rückfrage zu den Konten über den Einstellungen. (T56)

## Effort-Level im Verbrauchsbalken (Ticket 57)

Mit dem Installer oder `npm start`. Wie es gedacht ist, steht im [Handbuch](handbuch.md#fuss-der-seitenleiste) (seit Ticket 77 im Fuss der Seitenleiste).

- [ ] In einem Claude-Tab steht unten hinter dem Modell gedämpft das Effort-Level, etwa „Opus 5.5 · high“. (T57)
- [ ] `/effort low` in Claude: Der Balken zeigt gleich danach „· low“, ohne dass du etwas fragst. Achtung: Claude merkt sich die Stufe für neue Sessions; danach wieder auf deine gewohnte stellen. (T57)
- [ ] Zwei Claude-Tabs mit verschiedenen Stufen: Beim Wechsel zeigt der Balken die des angezeigten Tabs. (T57)
- [ ] Der Tooltip über dem Balken nennt unter „Modell“ die Zeile „Effort“ mit „ändern mit /effort“. (T57)
- [ ] Aussehen hell und dunkel, auch in einem schmalen Fenster: Das Level bleibt stehen, die Zeile bricht nicht um. (T57)

## Fernsteuerung zwischen Rechnern (Tickets 59 bis 72)

Mit zwei echten Rechnern, hier „Zuhause“ (wird gesteuert) und „Notebook“ (steuert), beide mit dem Installer dieser Version, und einem neuen, kostenlosen Cloudflare-Konto. Vorher läuft der Probelauf aus Ticket 72 mit der Entwicklungs-THub (`npm start`, eigener Datenordner `%APPDATA%\THub-dev`); seine offenen Fragen stehen in [docs/spikes/fernsteuerung.md](spikes/fernsteuerung.md#offen-bis-zum-probelauf-ticket-72). Wie es sich verhalten soll, steht im [Handbuch](handbuch.md#fernsteuerung). Die Kennzeichen F1 bis F37 nennt Ticket 72 in der Zuordnung der User Stories.

- Den Schlüssel von Cloudflare tippst bzw. fügst du selbst in THub ein, nie in einen Chat oder eine Datei.
- Gehört einer der Rechner einer Firma, kläre die Freigabe vorher mit der IT.
- Das Repository ist öffentlich: keine echten Adressen, Rechner- oder Kontonamen in Befunden und Bildschirmfotos.

**Stand 2026-12-15: abgenommen.** Im Probelauf durchgespielt sind F1 (mit Befund), der erste Teil von F2 („Erneut hochladen …“), F3, F7 und das Koppeln aus F8 und F9 ohne „Ablehnen“, dazu das Verbinden über den echten Vermittler zwischen der Entwicklungs-THub und der installierten THub auf demselben Rechner. Die übrigen Punkte hat der Nutzer am 2026-12-15 ohne Einzelprüfung als abgenommen erklärt; was davon im [Spike](spikes/fernsteuerung.md#offen-bis-zum-probelauf-ticket-72) weiter offen ist (Zählung, Ruhen, Tageslimit, Tempo, Proxys mit NTLM oder Kerberos), bleibt dort offen. Einzelheiten in Ticket 72, „Probelauf mit echtem Cloudflare“.

**Probelauf mit echtem Cloudflare** (Entwicklungs-THub; der Agent wertet die Ausgabe aus)

- [x] **F1** Einrichten in einem neuen Konto, nur mit dem Browser und THub: „Schlüssel bei Cloudflare erstellen“ öffnet das Formular mit dem Namen „THub“ und beiden Berechtigungen; mit diesem Schlüssel bis „verbunden“. Notieren: ob das Auflisten der Konten ging oder die Kontokennung gefragt war, ob THub die `workers.dev`-Adresse anlegen konnte und wie lange es von „Warten auf die erste Antwort des Vermittlers“ bis „verbunden“ dauerte. (T63, T72)
  - **Befund (Probelauf 2026-12-14):** Konten aufgelistet ohne Kontokennung, `workers.dev`-Adresse mit „Anlegen“ angelegt. Nach zwei Minuten meldete THub „Vermittler antwortet nicht“: Die neue Adresse kannte der DNS des lokalen Netzes bis rund 30 Minuten nach dem Hochladen nicht (negatives Caching durch die frühen Fragen von THub), danach antwortete der Vermittler sofort. Der neue Versuch verlangte den Schlüssel noch einmal. Behoben in Ticket 72: Warten bis 45 Minuten ohne Schlüssel, erst über DNS über HTTPS, über einen Neustart hinweg, mit dem Grund in Ausgabe und Bereich.
- [x] **F2** „Erneut hochladen …“ mit einem neuen Schlüssel: derselbe Name, keine neue Migration (Ausgabe), wieder verbunden, Kopplungen gültig. Ein Schlüssel ohne die Berechtigung für Kontoeinstellungen führt zur Eingabe der Kontokennung. (T63)
- [x] **F3** Den Schlüssel danach über „Schlüssel bei Cloudflare löschen“ bei Cloudflare löschen: Der Vermittler antwortet weiter, auch nach einem Neustart von THub. (T63, T72)
- [x] **F4** Zwei Rechner einige Stunden verbunden lassen, eine Zeit lang ohne Tippen, eine Zeit lang mit: die Zahl der Anfragen im Dashboard von Cloudflare mit „Heute rund … von 100'000 Nachrichten“ beider Rechner vergleichen. Daraus: Zählt Cloudflare jede Nachricht oder 20 eingehende als eine Anfrage, zählen die Lebenszeichen (je Rechner eines pro Minute) und die Alarme des Durable Object (bei zwei dauernd verbundenen Rechnern 720 pro Tag) mit? (T71, T72)
- [x] **F5** Beide Rechner eine Stunde verbunden, ohne Eingabe: Sie bleiben „verbunden“, und eine Taste danach kommt ohne neuen Aufbau an (das Durable Object ruht bei Cloudflare wie lokal, die Verbindungen bleiben offen). (T62, T72)
- [x] **F6** Nur falls das Tageslimit im Alltag erreicht wird (nie absichtlich ausschöpfen): Meldung „Tageslimit bei Cloudflare erreicht, weiter ab …“ am Umschalter, im Bereich „Fernsteuerung“ und über dem Terminal; die Antwort von Cloudflare (Status, „error code: 1027“) aus der Ausgabe festhalten und was mit der bestehenden Verbindung geschah. (T71, T72)

**Installierte THub, einrichten und koppeln**

- [x] **F7** Nach dem Update ohne Vermittler: Der Bereich „Fernsteuerung“ steht in den Einstellungen zwischen „Claude-Konten“ und „Tastenkürzel“, mit „noch nicht eingerichtet“ und dem Einrichten. Sonst ist alles wie vorher: kein Umschalter, kein Symbol der Freigabe, keine `fernsteuerung.json` in `%APPDATA%\THub`; die Übersicht der Tastenkürzel nennt „Rechner wechseln“, `Ctrl+Shift+R` bewirkt in THub nichts. (T72)
- [x] **F8** Zuhause: Vermittler einrichten (steht der aus dem Probelauf noch im Konto, erklärt THub ihn als fremd: „Ersetzen …“ mit Rückfrage), Name „Zuhause“, Freigabe einschalten: Die Rückfrage nennt vollen Zugriff, die IT bei Firmengeräten und den Neustart, mit dem Schalter „Mit Windows starten“. Rechts in der Titelleiste erscheint das Symbol der Freigabe. (T63, T64)
- [x] **F9** Koppeln: „Rechner koppeln“ auf Zuhause, „Mit Code koppeln“ auf dem Notebook (Code klein geschrieben eingeben). Beide zeigen dieselbe sechsstellige Zahl. Einmal auf Zuhause „Ablehnen“: nichts gekoppelt. Dann neu, „Erlauben“ und „Zahl stimmt überein“: gekoppelt, „erreichbar“, auf dem Notebook erscheint der Umschalter, auf Zuhause steht das Notebook mit „verbunden“. (T64)
- [x] **F10** Nur eine Richtung: Zuhause hat keinen Umschalter und kann das Notebook nicht steuern. Beide THub neu starten: wieder „erreichbar“, ohne Nachfrage, und jedes Fenster zeigt den eigenen Rechner. (T64, T65)
- [x] **F11** Freigabe über das Symbol ausschalten: Das Notebook zeigt „nicht freigegeben“ bzw. über dem Terminal „Zuhause ist nicht mehr freigegeben.“ mit „Zu diesem Rechner zurück“; wieder einschalten: gleich wieder erreichbar. (T64, T65)
- [x] **F12** Kopplung auf Zuhause entfernen, während das Notebook steuert: sofort getrennt, beim Notebook „nicht mehr gekoppelt“. Danach neu koppeln. (T64, T67)

**Netze**

- [x] **F13** Notebook aus dem Firmennetz (mit Proxy, falls es einen gibt), über einen Hotspot und im gleichen WLAN wie Zuhause: verbinden und tippen; notieren, wie schnell das Echo kommt. Ein Proxy mit Anmeldung über „Basic“ geht nicht (Handbuch). (T62, T72)
- [x] **F14** Notebook zuklappen und nach einer Weile aufklappen: Es verbindet sich von selbst und zeigt den aktuellen Stand; was zuhause lief, lief weiter. (T62, T65, T66)
- [x] **F15** Netz des Notebooks kurz trennen (WLAN aus), dabei tippen: das letzte Bild blass mit „Verbindung unterbrochen, wird neu aufgebaut“, das Getippte kommt nie später an; nach dem Verbinden der aktuelle Stand. (T65, T67)

**Steuern und zuschauen**

- [x] **F16** **[Claude]** Claude im Vollbild auf Zuhause vom Notebook aus: Prompt, Rückfrage beantworten, mit Escape abbrechen, mit dem Mausrad scrollen. Der Status am Tab wechselt auf beiden Seiten mit. (T66, T67)
- [x] **F17** Windows auf Zuhause gesperrt und THub dort minimiert: Mitsehen und Steuern gehen gleich gut. (T66)
- [x] **F18** Steuerung mehrmals hin und zurück, beide Bildschirme nebeneinander: „Wird von Notebook gesteuert“ mit „Steuerung zurückholen“ bzw. „Zuhause steuert“ mit „Steuerung übernehmen“; beide zeigen denselben Tab, die Terminals folgen dem Fenster der steuernden Seite. Tippen beim Zuschauen lässt den Balken aufleuchten. (T67)
- [x] **F19** Vom Notebook aus Tabs auf Zuhause öffnen, umbenennen, gruppieren und schliessen (einen mit laufendem `ping -t localhost`: Rückfrage nur beim Notebook) und wieder öffnen; ein pausierter Claude-Tab setzt beim Anzeigen fort. Zurück beim eigenen Rechner sind dessen Tabs unverändert. (T65, T67)
- [x] **F20** Während das Notebook steuert, auf Zuhause den Aufgaben-Tab und die Einstellungen bedienen, ohne die Steuerung zurückzuholen. (T61, T67)

**Zwischenablage, Ordner und Links**

- [x] **F21** **[Claude]** In Claude im Vollbild: Rechtsklick fügt den Text vom Notebook ein, `Ctrl` + Klick auf einen Link öffnet ihn im Browser des Notebooks; ein Link auf `localhost` zeigt „Diese Seite läuft auf Zuhause und ist von hier aus nicht erreichbar.“ (T68)
- [x] **F22** Mehrzeiliger Text vom Notebook mit `Ctrl+V` in eine echte PowerShell auf Zuhause (nur harmlose Zeilen wie `echo eins` und `echo zwei`): Er steht als Ganzes in der Eingabe und läuft erst mit Enter. (T68)
- [x] **F23** **[Claude]** `/copy` in Claude auf Zuhause, während das Notebook steuert: Der Text ist in der Zwischenablage des Notebooks. Ein Passwort aus dem Passwortmanager auf Zuhause kopieren: Es kommt nicht auf dem Notebook an. (T68)
- [x] **F24** „Ordner wählen …“ beim entfernten Rechner: Feld „Ordner auf Zuhause“ mit Vorschlägen; der neue Tab startet im gewählten Ordner. (T68)

**Hinweise**

- [x] **F25** **[Claude]** Einen Auftrag auf Zuhause starten, auf dem Notebook beim eigenen Rechner weiterarbeiten und den Hinweis „Zuhause · …“ abwarten. Punkt am Umschalter und Zählung im Menü stimmen; ein Klick schaltet um und zeigt den Tab, der Hinweis ist auf beiden Seiten weg. (T65, T69)
- [x] **F26** Lage des Hinweisstapels über einem entfernten Terminal: Er steht über der Eingabe von Claude bzw. über der Prompt-Zeile, wie bei einem eigenen Tab. Ein gemischter Stapel mit eigenen und entfernten Hinweisen sieht in hell und dunkel aus wie der eigene. (T69)
- [x] **F27** **[Claude]** Claude auf Zuhause erfasst eine Aufgabe, während das Notebook steuert: beim Notebook kurz „Aufgabe erfasst auf Zuhause“ ohne Knöpfe, die Aufgabe steht auf Zuhause. (T69)

**Wachhalten und Schliessen**

- [x] **F28** Freigabe an, Zuhause am Netzteil: Er bleibt über die eingestellte Zeit hinaus wach; `powercfg /requests` (als Administrator) zeigt THub unter `SYSTEM`, der Tooltip des Schalters nennt „durch die Freigabe wach gehalten“. (T70)
- [x] **F29** Im Umschalter des Notebooks „Wach halten“ ausschalten, „Einschlafen lassen“: Zuhause schläft nach der eingestellten Zeit ein (echter Schlaf). Von Hand wecken und dort kurz bedienen: wieder erreichbar und wieder wach gehalten. Weckt Windows ihn ohne Eingabe (etwa nachts für Updates), bleibt das Aussetzen. (T70)
- [x] **F30** Ein Notebook mit Freigabe ohne Netzteil schläft nach der eingestellten Zeit ein; der Umschalter des anderen Rechners zeigt „Wach halten · auf Akku“. (T70)
- [x] **F31** THub auf Zuhause schliessen, auch minimiert und über die Taskleiste: Rückfrage, mit „Gerade steuert ihn Notebook.“, wenn es steuert; „Abbrechen“ lässt alles laufen. Abmelden bei Windows mit Freigabe: keine Rückfrage. (T70)
- [x] **F32** Herunterfahren beginnen und abbrechen lassen (etwa durch ein ungespeichertes Dokument in einem Editor), danach THub schliessen: Rund 30 Sekunden später fragt THub wieder nach. Bekannte Grenze: Bis zum nächsten Start ändern sich danach keine Claude-Zuordnungen mehr. (T70)
- [x] **F33** Ein Update (dieser Installer noch einmal) bei eingeschalteter Freigabe: Der Installer beendet THub; danach sind Tabs, Verlauf, Kopplungen und Freigabe da. (T70)

**Verbrauch und Aussehen**

- [x] **F34** Einen Arbeitstag lang benutzen: den Verbrauch in THub („Heute rund …“ auf beiden Rechnern) mit der Anzeige bei Cloudflare vergleichen und die Zeit bis zum Echo im Alltag notieren. Reicht eines von beiden nicht, entscheidest du über ein Folgeticket, bevor ausgeliefert wird. (T71, T72)
- [x] **F35** Aussehen hell und dunkel: Titelleiste bei einem entfernten Rechner samt Fensterknöpfen, Umschalter mit Menü und Punkt, Balken beim Zuschauen, Symbol der Freigabe mit Menü, Bereich „Fernsteuerung“ mit Einrichten, Koppeln und Rückfragen. (T65, T72)

**Deinstaller und verlorenes Gerät**

- [x] **F36** Deinstaller (vorher `%APPDATA%\THub` sichern wie bei Ticket 55): Das Häkchen „Auch alle Daten von THub löschen (Tabs, Verlauf, Aufgaben, die weiteren Claude-Konten und die Kopplungen der Fernsteuerung)“ steht vollständig da, und der Hinweis darunter überdeckt es nicht. Mit Häkchen ist `fernsteuerung.json` weg, der Vermittler bei Cloudflare bleibt. (T55, T72)
- [x] **F37** Verlorenes Gerät üben: den Vermittler bei Cloudflare unter „Workers & Pages“ löschen: Beide Rechner zeigen „unterbrochen“, niemand kommt mehr durch. Danach auf Zuhause „Vermittler vergessen …“, neu einrichten (neue Adresse) und das Notebook neu koppeln; dort fragt THub nach dem Wechsel. (T72)

## Kein Scrollbalken in Claude-Tabs (Ticket 58)

Mit dem Installer oder `npm start`. Wie es gedacht ist, steht im [Handbuch](handbuch.md#hell-und-dunkel).

**Stand 2026-12-16: abgenommen.** Vom Nutzer nach dem Ausprobieren mit Version 0.11.0 bestätigt.

- [x] In einem Claude-Tab mit längerem Gespräch erscheint rechts kein Scrollbalken, weder beim Überfahren mit der Maus noch beim Scrollen. Ebenso im Claude des Aufgaben-Tabs. (T58)
- [x] Das Mausrad und `Shift+Bild hoch` / `Shift+Bild runter` scrollen in Claude-Tabs wie bisher. (T58)
- [x] In einem normalen Terminal mit viel Ausgabe ist der Scrollbalken weiterhin da; endet Claude in einem Tab, ist er dort wieder da. (T58)
- [x] Mit der Fernsteuerung: Ein Claude-Tab des anderen Rechners zeigt beim Notebook ebenfalls keinen Scrollbalken, ein normales Terminal schon. (T58)
- [x] Aussehen hell und dunkel. (T58)

## Erinnerungen oben rechts (Ticket 73)

Mit dem Installer, denn im Entwicklungsstart zeigt Windows die Benachrichtigungen unter Umständen nicht. Aufgaben am einfachsten im Aufgaben-Tab mit Claude erfassen, etwa „Erinnere mich in 2 Minuten an den Installer-Test“. Wie es sich verhalten soll, steht im [Handbuch](handbuch.md#erinnerungen).

**Stand 2026-12-16: abgenommen.** Vom Nutzer nach dem Ausprobieren mit Version 0.11.0 bestätigt.

- [x] **[Claude]** Eine Erinnerung an eine Aufgabe erscheint oben rechts unter der Titelleiste. „Erledigt“, „Später ▾“ (das Menü geht nach unten auf), „Öffnen“ und `×` funktionieren wie bisher, und das Terminal behält beim Tippen den Fokus. (T73)
- [x] **[Claude]** Erfasst Claude eine Aufgabe, während eine Erinnerung steht, erscheint die Kurzmeldung darunter, und die Erinnerung bleibt an ihrem Platz. (T73)
- [x] **[Claude]** Hinweise von Claude („wartet“, „fertig“) erscheinen weiterhin unten rechts und weichen der Eingabe aus. (T73)
- [x] **[Claude]** Die Windows-Benachrichtigung zur Erinnerung kommt wie bisher. (T73)
- [x] Ein niedriges Fenster mit mehreren Erinnerungen oben und Hinweisen unten: Die beiden überdecken sich nicht; was keinen Platz hat, scrollt mit dem Mausrad. Verborgene Karten oben nennt „… weitere unten“; ein Klick darauf scrollt hin. (T73)
- [x] Aussehen hell und dunkel, mit einer Erinnerung allein, mit Kurzmeldung darunter und mit einem Sammelhinweis. (T73)

## Eine Farbe pro Projekt (Ticket 75)

Mit dem Installer oder `npm start`, mit zwei oder drei Git-Repositorys und einem Ordner ohne Repository. Wie es gedacht ist, steht im [Handbuch](handbuch.md#farbe-pro-projekt).

**Stand 2026-12-16: abgenommen.** Vom Nutzer nach dem Ausprobieren mit Version 0.11.0 bestätigt.

- [x] Tabs desselben Projekts (auch ein Tab in einem Unterordner des Repositorys) tragen unten dieselbe farbige Linie, andere Projekte andere. Ein Tab im Benutzerordner und der Aufgaben-Tab haben keine Linie. Die Farben sind gut zu unterscheiden und nicht mit dem Status zu verwechseln, auch nicht am aktiven Tab; dort sind Linie und neutraler Balken beide klar zu sehen. (T75)
- [x] `cd` in ein anderes Repository wechselt die Farbe des Tabs, der Name bleibt. Der Tooltip nennt das Projekt („Projekt: …“). (T75)
- [x] Nach einem Neustart sind die Farben dieselben, auch für ein Projekt, das eine Weile keinen Tab hatte. (T75)
- [x] „Farbe des Projekts ›“ im Rechtsklick-Menü ändert die Farbe aller Tabs des Projekts; „Automatisch“ vergibt sie neu. Bei einem Tab ohne Projekt und beim Aufgaben-Tab fehlt der Eintrag. Dasselbe über „Farbe des Projekts …“ in der Befehlspalette. (T75)
- [x] Ein Gruppen-Tab trägt die Farbe seines gewählten Tabs, nach der Wahl eines anderen Tabs in der Liste dessen Farbe; in der Liste steht vor jedem Tab eine kleine Marke in seiner Farbe. (T75)
- [x] Mit der Fernsteuerung: Die Leiste des anderen Rechners zeigt dessen Farben, auch auf der petrolfarbenen Titelleiste gut lesbar; ändern lässt sich die Farbe dort nur mit Steuerung. (T75)
- [x] Aussehen hell und dunkel. (T75)

## Gruppen per Ziehen (Ticket 76)

Mit dem Installer oder `npm start`, mit vier, fünf Tabs. Wie es sich verhalten soll, steht im [Handbuch](handbuch.md#gruppen) unter „Gruppen“ und „Umsortieren per Ziehen“.

**Stand 2026-12-16: abgenommen.** Vom Nutzer nach dem Ausprobieren mit Version 0.11.0 bestätigt.

- [x] Einen Tab auf die Mitte eines anderen einzelnen Tabs ziehen und kurz verweilen: Der Ziel-Tab wird hervorgehoben, beim Loslassen entsteht eine Gruppe an seiner Stelle, und ihr Name ist zum Ändern markiert. (T76)
- [x] Schnelles Umsortieren über mehrere Tabs hinweg bildet nie aus Versehen eine Gruppe. Die rund 400 ms fühlen sich richtig an, weder zu kurz noch zu lang. (T76)
- [x] In der Liste einer Gruppe lässt sich die Reihenfolge durch Ziehen ändern; die waagrechte Marke zeigt, wo der Tab landet, und die Liste bleibt offen. Nach einem Neustart ist die Reihenfolge noch da. (T76)
- [x] Ein Tab lässt sich aus der Liste an eine beliebige Stelle der Leiste ziehen, auch auf einen anderen Gruppen-Tab (er kommt in diese Gruppe) und, mit Verweilen, auf einen einzelnen Tab (neue Gruppe). Der letzte Tab herausgezogen lässt die Gruppe verschwinden. (T76)
- [x] Bei einer überlaufenden Leiste scrollt sie beim Ziehen aus der Liste an ihren Rändern von selbst. (T76)
- [x] Klick und Rechtsklick in der Liste funktionieren wie bisher, auch nach einem Ziehen. (T76)
- [x] Escape und Loslassen über dem Terminal brechen ab, und nichts ändert sich. (T76)
- [x] Mit der Fernsteuerung: In der Leiste des anderen Rechners geht alles genauso, solange du ihn steuerst; beim Zuschauen lässt sich nichts ziehen. (T76)
- [x] Aussehen hell und dunkel: der hervorgehobene Ziel-Tab mit dem durchscheinenden Abbild darüber, die Marke in der Liste, ein Eintrag über der Leiste. (T76)

## Tabs in einer Seitenleiste (Ticket 77)

Mit dem Installer oder `npm start`, mit rund zehn Tabs in zwei, drei Projekten, einer Gruppe und einem Claude-Tab; für den Fuss mit zwei Claude-Konten. Wie es sich verhalten soll, steht im [Handbuch](handbuch.md#tabs) unter „Tabs“, „Gruppen“, „Umsortieren per Ziehen“ und „Fuss der Seitenleiste“. Den Versuch hat der Nutzer in sieben Runden ausprobiert und am 2026-12-15 übernommen; diese Punkte prüfen die Übernahme im Alltag. Die Punkte zu den Tickets 75 und 76 oben, die eine Linie am Tab, die Leiste oder die Liste einer Gruppe nennen, prüfst du jetzt in der Seitenleiste.

**Stand 2026-12-16: abgenommen.** Vom Nutzer nach dem Ausprobieren mit Version 0.11.0 bestätigt.

- [x] Die Tabs stehen links untereinander, je mit Symbol, Name und Streifen ihres Projekts; der angezeigte ist deutlich hervorgehoben, `×` erscheint beim Überfahren. Der Tooltip rechts daneben nennt Ordner, Projekt, Shell und Status. (T77)
- [x] Den rechten Rand zwischen 160 und 400 px ziehen; der Knopf ganz links in der Titelleiste klappt auf Symbolbreite zu und wieder auf. Auf Symbolbreite stehen Symbole und Streifen, der Tooltip nennt den Namen, und `F2` öffnet ein Feld neben der Zeile. Nach einem Neustart sind Breite und Zustand dieselben. (T77)
- [x] Gruppen: Der Pfeil klappt auf und zu, ebenso ein Klick auf die Kopfzeile, wenn ihr gewählter Tab angezeigt ist; sonst zeigt der Klick ihn an. Zugeklappt zeigt die Kopfzeile „Gruppe · Tab“, seinen Status, den Punkt für die anderen und seinen Streifen. Ein Doppelklick benennt die Gruppe um und lässt sie auf- bzw. zugeklappt. Zugeklappte Gruppen bleiben über einen Neustart zugeklappt. (T77)
- [x] Ziehen: umsortieren (waagrechte Marke), mit kurzem Verweilen auf einem Tab eine Gruppe bilden, auf die Mitte einer Kopfzeile ans Ende der Gruppe, zwischen die Tabs einer Gruppe (Marke eingerückt), aus der Gruppe heraus, eine Gruppe an der Kopfzeile als Block. Der Aufgaben-Tab lässt sich nur umsortieren. Am oberen und unteren Rand scrollt die Liste von selbst; Escape und Loslassen über dem Terminal ändern nichts. Die 0,4 Sekunden fühlen sich auch senkrecht richtig an. (T77)
- [x] Titelleiste: Die freie Fläche verschiebt das Fenster, auch über der Seitenleiste, ein Doppelklick maximiert; Fensterknöpfe und Andock-Layouts gehen wie bisher. Aufgaben mit Zahl, Wachhalten mit Pfeil, Zahnrad, Umschalter und Freigabe stehen und wirken wie bisher. (T77)
- [x] **[Claude]** Fuss in einem Claude-Tab: Modell mit Effort-Level, Session und Woche mit Mini-Balken, Prozent und Zeitpunkt des Resets, darunter die Kosten; die Werte stimmen mit `/usage` in Claude. Mit einem Konto steht kein Kontoname da, ab zwei Konten der Knopf „Privat ▾“ mit Auswahl; ein anderes Konto startet Claude nach der Rückfrage neu. Der Tooltip nennt Restzeiten und die anderen Konten. In einem normalen Terminal gibt es keinen Fuss, und unter keinem Terminal steht mehr ein Balken. (T77)
- [x] **[Claude]** Fuss schmal (unter 200 px: ohne Zeitpunkte, der Tooltip nennt sie) und auf Symbolbreite (zwei senkrechte Balken, Tooltip rechts daneben); im Aufgaben-Tab und bei einem pausierten Claude-Tab nach einem Neustart. (T77)
- [x] Viele Tabs (mehr als 20): Die Liste scrollt, der Fuss bleibt stehen, der angezeigte Tab bleibt nach `Ctrl+Tab`, `Ctrl+1` und einem neuen Tab sichtbar. `Ctrl+Tab` und `Ctrl+1` … `Ctrl+9` folgen der Reihenfolge der Seitenleiste; in einer aufgeklappten Gruppe erreicht `Ctrl+Tab` nur ihren gewählten Tab. (T77)
- [x] Hinweise unten rechts und Erinnerungen oben rechts stehen rechts der Seitenleiste und überdecken sie nicht; die Menüs (Rechtsklick an Tab und Kopfzeile, Pfeil neben `+`, Auswahl des Kontos) gehen ganz im Fenster auf. (T77)
- [x] Mit der Fernsteuerung und zwei Rechnern: Die Seitenleiste des anderen ist petrolfarben und zeigt seine Tabs, Gruppen und Farben, der Fuss seinen Verbrauch. Ziehen und Konto wechseln gehen nur beim Steuern; beim Zuschauen ändert sich nichts, auf- und zuklappen geht. Zurück beim eigenen Rechner ist die eigene Seitenleiste unverändert. (T77)
- [x] Update von 0.10.0: Tabs, Gruppen und Reihenfolge sind wieder da; die Seitenleiste beginnt 240 px breit mit allen Gruppen aufgeklappt. (T77)
- [x] Aussehen hell und dunkel: normale Breite mit auf- und zugeklappter Gruppe, schmal, auf Symbolbreite, mit Fuss, beim Ziehen (Abbild, Marke, hervorgehobenes Ziel) und bei einem entfernten Rechner. (T77)

## Abbild beim Ziehen in der Seitenleiste (Ticket 79)

Mit dem Installer oder `npm start`, mit einigen Tabs und einer Gruppe. Wie es sich verhalten soll, steht im [Handbuch](handbuch.md#umsortieren-per-ziehen) unter „Umsortieren per Ziehen“. Von Ticket 77 bis 78 stand das Abbild unterhalb des Fensters und war nicht zu sehen.

**Stand 2026-12-16: abgenommen.** Vom Nutzer nach dem Ausprobieren mit Version 0.11.0 bestätigt.

- [x] Ziehen in der Seitenleiste, hell und dunkel: Ein Abbild der Zeile folgt der Maus, über einem Ziel halb durchsichtig; auf Symbolbreite ebenso; nach dem Loslassen bleibt nichts liegen. (T79)

## Tab-Leiste oben oder Seitenleiste links wählbar (Ticket 80)

Mit dem Installer oder `npm start`, mit einigen Tabs in zwei, drei Projekten, einer Gruppe und einem Claude-Tab, für Balken und Fuss mit zwei Claude-Konten; für den dritten Punkt eine Installation von 0.11.0, in der die Seitenleiste schmaler oder breiter gezogen und eine Gruppe zugeklappt ist. Wie es sich verhalten soll, steht im [Handbuch](handbuch.md#tab-leiste-oben-oder-seitenleiste-links) unter „Tab-Leiste oben oder Seitenleiste links“ und „Tab-Leiste oben“.

**Stand 2026-12-16: abgenommen.** Vom Nutzer nach dem Ausprobieren mit Version 0.12.0 bestätigt.

- [x] In den Einstellungen unter „Darstellung“ zwischen „Seitenleiste links“ und „Tab-Leiste oben“ wechseln: Der Wechsel wirkt sofort, nichts geht verloren. Nach einem Neustart ist die Wahl noch da. (T80)
- [x] „Tab-Leiste oben“ fühlt sich an wie in Version 0.10.0, mit Farben der Projekte und Gruppen per Ziehen; unten steht der Verbrauchsbalken mit Konto und Wechsel. (T80)
- [x] Nach dem Update von 0.11.0 stehen die Tabs oben; wer die Seitenleiste wählt, findet sie mit ihrer bisherigen Breite und den zugeklappten Gruppen wieder. (T80)
- [x] Hell und dunkel sehen beide Darstellungen richtig aus. (T80)
- [x] „Tab-Leiste oben“, dunkel: den angezeigten Tab nach unten über das Terminal ziehen. Das Abbild ist deckend, mit Schatten, wie bei einem anderen Tab, einem Gruppen-Tab und einem Eintrag aus der Liste einer Gruppe; das Terminal scheint nicht durch. (T80)

## Export und Import (Ticket 82)

Mit dem Installer, auf dem alten Rechner mit eingerichteten Einstellungen, einigen Tabs in Gruppen mit Farben und Aufgaben; für den zweiten Punkt ein neuer Rechner oder ein frischer Windows-Benutzer **[Frisch]**. Wie es sich verhalten soll, steht im [Handbuch](handbuch.md#export-und-import) unter „Export und Import“ und „Umzug auf einen neuen Rechner“.

- [ ] Beim Exportieren im Explorer einen Ordner und Namen wählen; die Datei liegt dort. Beim Importieren die Datei im Explorer suchen und auswählen. (T82)
- [ ] Auf dem alten Rechner exportieren, die Datei auf den neuen Rechner bringen, dort THub installieren und importieren: Einstellungen, Tabs mit Gruppen und Farben sowie Aufgaben sind da. (T82)
- [ ] Die Sicherung vom Import wieder importieren: Der Stand vor dem Import ist zurück. (T82)
- [ ] Die Exportdatei kurz ansehen: keine Anmeldung, keine Schlüssel, kein Terminal-Inhalt. (T82)

## Sprach-Knopf neben Claudes Eingabe (Ticket 81)

**[Claude]**, angemeldet mit einem claude.ai-Konto, mit Mikrofon und eingeschaltetem Diktat (`/voice hold`). Wie es sich verhalten soll, steht im [Handbuch](handbuch.md#sprach-knopf-in-claude-tabs). Geprüft ist alles mit einem nachgemachten `claude`. Beim ersten Versuch am echten (2026-12-18, Installer 0.14.0) brach die Aufnahme nach rund einer Sekunde ab; seither liest THub `listening…` dort, wo das Bild vom echten Claude es zeigt. Ob sie jetzt durchläuft, zeigt erst der erste Punkt.

**Stand 2026-12-18: abgenommen.** Vom Nutzer nach dem Ausprobieren mit Version 0.14.0 bestätigt: Die Aufnahme mit dem Knopf funktioniert, und das Aussehen passt. Die nicht abgehakten Punkte hat er nicht einzeln geprüft; sie sind ungeprüft, nicht fehlgeschlagen.

- [x] In einem Claude-Tab auf das Mikrofon klicken, einen Satz sprechen, nochmals klicken: Die Aufnahme bricht nicht ab, der Text steht in der Eingabe ohne überzählige Leerzeichen, Enter schickt ihn ab. (T81)
- [x] Der runde Knopf ist gut zu sehen und einfach zu treffen, in Ruhe und während der Aufnahme, hell und dunkel. Rechts im Terminal ist nichts abgeschnitten. (T81)
- [ ] Ein längeres Diktat mit Sprechpausen bricht nicht von selbst ab, und der Knopf pulsiert, solange rechts über der Eingabe `listening…` steht. (T81)
- [ ] Während der Aufnahme in ein anderes Programm wechseln und weitersprechen, auch mit minimiertem THub: Die Aufnahme läuft weiter. (T81)
- [ ] Während Claude arbeitet und bei mehrzeiliger Eingabe steht der Knopf ruhig neben der Eingabe und stört beim Tippen nicht. (T81)
- [ ] Claude während einer Aufnahme etwas fragen lassen (etwa nach einer Berechtigung): Die Aufnahme endet, und in der Rückfrage ist nichts ausgewählt. (T81)
- [ ] Nach `/voice off` zeigt ein Klick den Hinweis, und in der Eingabe steht nichts Neues. (T81)
- [ ] Den Schalter in den Einstellungen aus- und wieder einschalten: Der Knopf verschwindet und kommt sofort wieder. (T81)

## Taste für die Sprachaufnahme und Enter (Ticket 83)

**[Claude]**, wie beim Sprach-Knopf: claude.ai-Konto, Mikrofon, `/voice hold`. Wie es sich verhalten soll, steht im [Handbuch](handbuch.md#taste-für-die-aufnahme). Geprüft ist alles mit einem nachgemachten `claude` und ohne je eine echte Taste bei Windows anzumelden; beides zeigt erst dieser Durchgang.

- [ ] In den Einstellungen eine Taste wählen. In einem Claude-Tab drücken, sprechen, Enter drücken: Claude bekommt den ganzen Satz, auch das letzte Wort. Darauf achten, wie lange es nach Enter dauert: rund eine Sekunde heisst, THub sieht `Transcribing…`; rund drei Sekunden, es sieht es nicht. (T83)
- [ ] Taste drücken, sprechen, Taste nochmals drücken: Der Text steht in der Eingabe und ist nicht abgeschickt. (T83)
- [ ] Taste drücken, nichts sagen, Enter drücken: Es wird nichts abgeschickt. (T83)
- [ ] Dieselbe Taste in THub in einer PowerShell drücken: Sie verhält sich dort wie immer. (T83)
- [ ] Im Browser arbeiten, Taste drücken, sprechen, Enter drücken: Der Browser bleibt vorne, die Anzeige erscheint unten, und Claude bekommt den Satz. Danach funktioniert Enter im Browser wieder normal. (T83)
- [ ] Dasselbe mit minimiertem THub. (T83)
- [ ] Die Anzeige steht nicht in der Taskleiste und nicht in Alt+Tab, und ein Klick auf sie trifft das Programm darunter. (T83)
- [ ] „Auch in anderen Programmen“ ausschalten: Die Taste gehört im Browser wieder dem Browser, und Enter auch während einer Aufnahme. (T83)
- [ ] Während Claude noch arbeitet, eine Aufnahme machen und Enter drücken: Der Text geht in Claudes Warteschlange. (T83)

## Gefundene Abweichungen

Pro Abweichung einen Eintrag; daraus wird später ein Ticket in [docs/tickets](tickets/README.md).

```markdown
### <kurzer Titel>

- **Was:** <was nicht stimmt, in einem Satz>
- **Wo:** <Abschnitt und Punkt dieser Liste, z.B. „Tabs, T15“; Shell, Design hell/dunkel, installierte App oder npm start>
- **Erwartet:** <was laut Liste, Handbuch oder Spezifikation passieren sollte>
- **Tatsächlich:** <was passiert ist; wenn möglich mit Schritten zum Nachstellen und einem Screenshot>
```

### Verwendung von Tastaturpfeilen im Terminal
→ [Ticket 24](tickets/24-powershell-fluessig.md)

Wenn ich einen Befehl im Terminal eingegeben ahbe und dann zum beispiel einen früheren nochmals ausführen will, kann ich mit den Tastaturpfeilen durch die bereits ausgeführen befehle navigieren. Diese Navigation ist langsam und fühlt sich nicht nach realtime an.

### Die Befehlspreview
→ [Ticket 24](tickets/24-powershell-fluessig.md)

In den Terminals wird wenn ich zum Beipsiel "cd" eingebe, gleich eine Vorschau angezeigt, was ich noch eingeben könnte. das soll komplett wegfallen.

### Die Tableiste
→ [Ticket 26](tickets/26-tableiste-und-dropdown.md)

Die einelnen Tabs könnten ein wenig mehr Höhe haben.
Die einzelnen Tabs sollen ausserdem bis ganz an den oberen Rand der applikation gehen, sodass man nicht daneben klickt

### Nachrichten
→ [Ticket 27](tickets/27-offene-punkte-seltener.md)

Die Nachrichten für noch offene Puntke sind gut, aber ich denke die können ebenfalls automatische geschlossen werden, wenn darauf geklickt wird

### Links in Claude
→ [Ticket 25](tickets/25-links-und-rechtsklick.md)

Ich weiss nicht, ob das das Terminal ist oder von wo das kommt, aber Claude hat mir eine URL angezeigt "http://localhost:3100/#/search-input" und die url wir mit einer komischen gestrichelten Linie unterschrichen. Wenn das von THub kommt, will ich das gerne entfernen

### Offene Punkte
→ [Ticket 27](tickets/27-offene-punkte-seltener.md)

Das mit den offenen Punkten ist grundsätzlch gut, aber aktuell kommt so etwa nach fast jedem prompt was nicht die idee davon war. Die Idee war, dass falls claude mal noch offene punkte hat, diese nicht übersehen werden und nicht, dass claude dazu aufgefordert wird jedesmal noch etwas zu finder oder zu erfinden

### Kopieren mit rechter Maustaste
→ [Ticket 25](tickets/25-links-und-rechtsklick.md)

Wenn ich etwas auf dem Computer kopiere und dann nach Claude Pase wird der Text 2mal eingefügt anstatt nur einmal

### Dropdown in den Einstellungen
→ [Ticket 26](tickets/26-tableiste-und-dropdown.md)

Wird das "Standard-Shell" dropdown im darkmodus aufgeklappt sieht man nur eine weisse liste

### Neue Tabs
→ [Ticket 26](tickets/26-tableiste-und-dropdown.md)

Hat man mehrere Tabs offen und den ganz links ausgewähl und öffnet dann über das + einen neuen Tab wird der neue Tab direkt neben dem ausgewählten Tab geöffnet anstatt am ende der liste. Der neue Tab soll auch am ende der Liste erscheinen

