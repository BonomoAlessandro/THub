# THub 2: Tabs, Claude-Sessions, die einen Neustart überleben, und neuer Look

> Status: `ready-for-agent`
> Entstanden aus einer Befragung am 2026-11-19, danach durch ein Review präzisiert (siehe „Präzisierungen nach dem Review“ am Ende). Am 2026-11-21 um „Rechner wach halten“ erweitert (Ticket 28), am 2026-11-22 um „App-Symbol“ (Ticket 29) und „Versionsnummer“ (Ticket 30); Fehler beim Wachhalten werden angezeigt (Ticket 31). Am 2026-11-23: Hinweise weichen der Eingabe aus (Ticket 32), der Countdown von „fertig“ läuft, solange das Fenster sichtbar ist (Ticket 33), Kopieren mit `Ctrl+C` und Einfügen mit `Ctrl+V` (Ticket 34). Am 2026-11-25: Abstand der Hinweise zur Eingabe und Lage in Claude-Tabs (Ticket 35), Tabs zu Gruppen zusammenfassen (Ticket 36). Am 2026-11-26: „arbeitet“, solange Hintergrund-Agenten rechnen (Ticket 37). Am 2026-11-27: Balken mit Modell, Verbrauch und Limits (Ticket 38), Menüs schliessen auch bei einem Klick auf die Titelleiste (Ticket 39), der Gruppen-Tab zeigt den Status des gewählten Tabs (Ticket 40). Am 2026-11-30: Verbrauchsbalken mit Schrift 13 px und Mini-Balken aus 12 statt 8 Segmenten (Wunsch nach 0.5.0, ohne Ticket). Am 2026-12-01: Aufgaben erfassen, erinnern und überblicken, in einer eigenen Spezifikation ([aufgaben.md](aufgaben.md)). Am 2026-12-03: mehrere Claude-Konten nebeneinander, ebenfalls in einer eigenen Spezifikation ([claude-konten.md](claude-konten.md); Konten, Regeln nach Ordner und Start mit dem richtigen Konto seit Ticket 53). Am 2026-12-07: Effort-Level im Verbrauchsbalken (Ticket 57), kein Scrollbalken in Claude-Tabs (Ticket 58). Am 2026-12-15: eine Farbe pro Projekt (Ticket 75), Gruppen per Ziehen (Ticket 76) und Tabs in einer Seitenleiste links statt oben, deren Fuss den Verbrauchsbalken ersetzt (Ticket 77, nach einem Versuch übernommen). Grundlage ist das bestehende Electron-Grundgerüst (Stand 0.1.0). Umsetzung in Tickets: [docs/tickets](../tickets/README.md).

> **Name:** Die App heisst **THub** (bis 2026-11-19 „TermHub“). Datenordner `%APPDATA%\THub`, in der Entwicklung `%APPDATA%\THub-dev`. Umsetzung des Namenswechsels: Ticket 20.

## Problemstellung

Ich arbeite den ganzen Tag mit mehreren Terminals gleichzeitig, und in vielen davon läuft eine Claude-Code-Session für ein bestimmtes Projekt. Heute ist das mühsam:

- Jedes Terminal muss ich von Hand in den richtigen Projektordner bringen.
- Bei vielen offenen Fenstern weiss ich nicht mehr, welches Terminal wofür ist.
- Nach einem Neustart (der App oder des Rechners) ist alles weg. Ich muss jedes Terminal neu öffnen, in den Ordner wechseln und jede Claude-Session einzeln über `claude --resume` wiederfinden.
- Ich sehe nicht, in welchem Terminal Claude gerade arbeitet, auf meine Bestätigung wartet oder längst fertig ist. Ich muss durch alle Terminals klicken.

Das Grundgerüst von THub kann benannte Terminals öffnen und nach einem Neustart in ihrem Startordner neu starten. Es weiss aber nichts von Claude, merkt sich weder den letzten Ordner noch den Inhalt, kennt nur Windows PowerShell 5 und sieht noch wie ein Entwurf aus.

## Lösung

THub wird zu einem modernen Terminal-Fenster mit Tabs, das Claude-Code-Sessions versteht:

- **Tabs oben in einer eigenen Titelleiste.** (Geändert mit Ticket 77: Die Tabs stehen links in einer Seitenleiste unter der Titelleiste, siehe User Stories 122 bis 129. Geändert mit Ticket 80: wählbar, Standard wieder die Tab-Leiste oben, siehe User Story 130.) `+` öffnet sofort ein Terminal im optionalen Standardordner. Über ein Pfeil-Menü wählst du eine andere Shell oder „Neues Terminal in …“ mit den zuletzt benutzten Ordnern.
- **Tabs benennen sich selbst nach ihrem Ordner** und lassen sich jederzeit umbenennen.
- **Claude startest du wie gewohnt mit `claude`.** THub erkennt das von selbst, ohne Knopf und ohne Einrichtung, und zeigt am Tab, ob Claude arbeitet, auf dich wartet, fertig ist oder ob noch Prozesse laufen.
- **Nach einem Neustart ist alles wieder da:** Normale Terminals starten im zuletzt aktiven Ordner und zeigen ihren früheren Inhalt ausgegraut als Verlauf. Claude-Sessions werden direkt fortgesetzt, die zuletzt aktive sofort, die übrigen beim ersten Anklicken.
- **Hinweise unten rechts im Fenster** melden, wenn Claude in einem Tab, den du gerade nicht siehst, auf dich wartet, fertig wird oder mit einem API-Fehler abbricht, und zeigen offene Fragen oder Punkte am Ende von Claudes Antworten, bis du sie wegklickst.
- **Einfache Bedienung:** Maus, die bekannten Tastenkürzel und eine Befehlspalette (`Ctrl+Shift+P`).
- **Rechner wach halten:** Ein Schalter neben dem Zahnrad verhindert den Energiesparmodus, solange THub läuft, wahlweise auch das Ausschalten des Bildschirms. Er bleibt über einen Neustart von THub eingeschaltet.
- **Moderner Look:** eigene Titelleiste, deckender Hintergrund, hell und dunkel nach Windows, Stil wie Warp, Linear oder Raycast, ohne Akzentfarbe.
- **Funktioniert auf jedem Rechner direkt nach der Installation.** Deine Claude-Konfiguration wird nicht verändert.

## User Stories

### Terminals öffnen

1. Als Nutzer möchte ich mit einem Klick auf `+` oder mit `Ctrl+Shift+T` sofort ein neues Terminal bekommen, damit ich ohne Umweg loslegen kann.
2. Als Nutzer möchte ich einen optionalen Standardordner festlegen, damit neue Terminals direkt in meinem Arbeitsordner starten.
3. Als Nutzer möchte ich, dass ohne festgelegten Standardordner mein Benutzerordner gilt, damit THub auch ohne jede Einstellung funktioniert.
4. Als Nutzer möchte ich über „Neues Terminal in …“ einen der zuletzt benutzten Ordner wählen, damit ich mit zwei Klicks in einem anderen Projekt starte, ohne den Standardordner umzustellen.
5. Als Nutzer möchte ich in „Neues Terminal in …“ auch einen beliebigen Ordner über einen Ordner-Dialog wählen können, damit ich nicht auf die Liste beschränkt bin.
6. Als Nutzer möchte ich, dass THub die auf meinem Rechner installierten Shells selbst erkennt, damit ich nichts von Hand eintragen muss.
7. Als Nutzer möchte ich, dass PowerShell 7 die Standard-Shell ist, wenn sie installiert ist, damit ich die moderne PowerShell bekomme.
8. Als Nutzer möchte ich beim Anlegen eines Tabs über das Pfeil-Menü eine andere Shell wählen (Windows PowerShell, cmd, Git Bash, WSL), damit ich für jede Aufgabe die passende Shell habe.
9. Als Nutzer möchte ich, dass ein Tab seine Shell auch nach einem Neustart behält, damit eine Git-Bash-Session nicht plötzlich eine PowerShell ist.
10. Als Nutzer möchte ich, dass neue Tabs am Ende der Leiste (seit Ticket 77 der Seitenleiste) erscheinen, damit ich einen neuen Tab immer an derselben Stelle finde, egal welcher Tab gerade aktiv ist. (Bis Ticket 26 „rechts neben dem aktiven Tab“; nach der Abnahme geändert. Duplizieren und Wiederöffnen behalten ihre eigene Stelle.)
11. Als Nutzer möchte ich, dass meine PowerShell-, Bash- und cmd-Profile wie gewohnt geladen werden, damit mein Prompt, meine Aliase und Module auch in THub funktionieren.

### Tabs benennen und ordnen

12. Als Nutzer möchte ich, dass ein neuer Tab automatisch wie sein Ordner heisst, damit ich ohne Umbenennen sehe, wofür er ist.
13. Als Nutzer möchte ich, dass ein zweiter Tab im selben Ordner „termhub 2“ heisst, damit Namen eindeutig bleiben.
14. Als Nutzer möchte ich einen Tab per Doppelklick, `F2` oder über das Rechtsklick-Menü umbenennen, damit ich ihm einen sprechenden Namen geben kann.
15. Als Nutzer möchte ich, dass ein von mir vergebener Name nie automatisch überschrieben wird, damit meine Ordnung erhalten bleibt.
16. Als Nutzer möchte ich Tabs per Ziehen umsortieren, damit ich sie in meiner Reihenfolge habe.
17. Als Nutzer möchte ich beim Überfahren eines Tabs den vollen Namen, den aktuellen Ordner und die Shell sehen, damit ich auch bei gekürzten Namen Bescheid weiss.
18. Als Nutzer möchte ich, dass bei sehr vielen Tabs die Tabs schmaler werden und die Leiste scrollbar wird, damit nichts aus dem Fenster fällt. (Geändert mit Ticket 77: Die Liste der Seitenleiste scrollt senkrecht, die Tabs bleiben gleich hoch.)
19. Als Nutzer möchte ich mit `Ctrl+Tab` / `Ctrl+Shift+Tab`, `Ctrl+PageDown` / `Ctrl+PageUp` und `Ctrl+1` … `Ctrl+9` zwischen Tabs wechseln, damit ich die Hände an der Tastatur behalte.

### Rechtsklick-Menü am Tab

20. Als Nutzer möchte ich einen Tab über das Rechtsklick-Menü duplizieren, damit ich schnell ein zweites Terminal im selben Ordner mit derselben Shell bekomme.
21. Als Nutzer möchte ich den Ordner eines Tabs über das Rechtsklick-Menü im Explorer öffnen, damit ich schnell an die Dateien komme.
22. Als Nutzer möchte ich den Pfad eines Tabs über das Rechtsklick-Menü kopieren, damit ich ihn woanders einfügen kann.
23. Als Nutzer möchte ich über das Rechtsklick-Menü einen Tab oder alle anderen Tabs schliessen, damit ich schnell aufräumen kann.

### Schliessen und wieder öffnen

24. Als Nutzer möchte ich, dass ein ruhender Tab ohne Rückfrage schliesst, damit Aufräumen schnell geht.
25. Als Nutzer möchte ich eine Rückfrage bekommen, wenn im Tab noch etwas läuft (Claude arbeitet, wartet auf mich oder ein Programm läuft), damit ich nichts versehentlich abbreche.
26. Als Nutzer möchte ich beim Schliessen mehrerer Tabs („Andere Tabs schliessen“) höchstens eine gemeinsame Rückfrage bekommen, die die betroffenen Tabs nennt, damit ich nicht zehnmal klicken muss.
27. Als Nutzer möchte ich einen versehentlich geschlossenen Tab mit `Ctrl+Shift+Z` oder über „Zuletzt geschlossen“ in der Befehlspalette wieder öffnen, mit Name, Ordner, Shell und Verlauf, damit ein Fehlklick nichts kostet.
28. Als Nutzer möchte ich, dass beim Wiederöffnen eines Claude-Tabs dessen Claude-Session fortgesetzt wird, damit ich nahtlos weitermachen kann.
29. Als Nutzer möchte ich, dass sich THub die letzten zehn geschlossenen Tabs auch über einen Neustart hinweg merkt, damit das Wiederöffnen auch morgen noch geht.

### Claude erkennen

30. Als Nutzer möchte ich Claude wie gewohnt mit `claude` im Terminal starten, ohne einen speziellen Knopf, damit sich meine Arbeitsweise nicht ändert.
31. Als Nutzer möchte ich, dass THub automatisch erkennt, dass in einem Tab Claude läuft, damit Status und Wiederherstellen ohne mein Zutun funktionieren.
32. Als Nutzer möchte ich, dass die Zuordnung auch nach `/clear`, `/resume` oder `/compact` innerhalb von Claude stimmt, damit nach einem Neustart die richtige Session zurückkommt.
33. Als Nutzer möchte ich, dass THub den Tab-Namen als Claude-Session-Namen mitgibt, damit ich die Session auch in Claudes eigener `/resume`-Liste unter diesem Namen finde.
34. Als Nutzer möchte ich, dass THub nichts ergänzt, wenn ich selbst einen Namen oder eine Session angebe (`-n`, `--resume`, `--continue`, `--session-id`), damit meine eigenen Angaben gelten.
35. Als Nutzer möchte ich, dass Claude-Unterbefehle und nicht-interaktive Aufrufe (zum Beispiel `claude mcp list`, `claude -p "…"`, `claude --version`) unverändert durchgereicht werden und den Tab nicht zu einem Claude-Tab machen, damit Hilfsaufrufe nicht als Session gelten.
36. Als Nutzer möchte ich, dass THub meine globale Claude-Konfiguration nicht verändert, damit Claude-Sessions ausserhalb von THub unberührt bleiben.
37. Als Nutzer möchte ich, dass die Claude-Erkennung auf einem anderen Rechner direkt nach der Installation funktioniert, ohne Einrichtung und ohne Rückfrage, damit ich THub einfach mitnehmen kann.
38. Als Nutzer möchte ich, dass das Fortsetzen auch dann funktioniert, wenn eine Firmenrichtlinie Hooks sperrt, damit mir zumindest das Wichtigste bleibt (nur die Statusanzeige fehlt dann).
39. Als Nutzer möchte ich, dass THub ohne installiertes Claude Code ganz normal als Terminal funktioniert, damit es auch auf Rechnern ohne Claude nützlich ist.
40. Als Nutzer möchte ich, dass ein Tab nach dem Beenden von Claude (`/exit`, `Ctrl+C`) als normales Terminal im selben Ordner offen bleibt, damit ich direkt weiterarbeiten kann.

### Status am Tab

41. Als Nutzer möchte ich an einem animierten violetten Kreis sehen, dass Claude gerade arbeitet (eine Antwort schreibt oder dabei Befehle ausführt), damit ich weiss, dass ich warten kann.
42. Als Nutzer möchte ich an einem pulsierenden orangen Punkt sehen, dass Claude auf meine Bestätigung oder Antwort wartet, damit Claude nicht unnötig stillsteht.
43. Als Nutzer möchte ich an einem blauen Punkt sehen, dass Claude ruht, aber im Terminal noch Prozesse laufen (zum Beispiel ein Dev-Server, den Claude im Hintergrund gestartet hat), damit ich weiss, dass dort noch etwas aktiv ist.
44. Als Nutzer möchte ich an einem grünen Punkt sehen, dass Claude in einem Tab fertig geworden ist, den ich noch nicht angeschaut habe, damit ich keine fertige Arbeit übersehe.
45. Als Nutzer möchte ich, dass der grüne Punkt verschwindet, sobald ich den Tab öffne, damit er nur Neues anzeigt.
46. Als Nutzer möchte ich an einem grauen Pause-Symbol sehen, dass eine Claude-Session nach dem Neustart noch nicht fortgesetzt wurde, damit ich weiss, warum dort noch nichts läuft.
47. Als Nutzer möchte ich, dass ein ruhender Tab ohne laufende Prozesse kein Symbol zeigt, damit die Tab-Leiste (seit Ticket 77 die Seitenleiste) ruhig bleibt.
48. Als Nutzer möchte ich, dass auch normale Tabs einen blauen Punkt zeigen, solange darin ein Programm läuft (Build, `npm run dev`), damit ich vor dem Schliessen sehe, wo noch etwas läuft.
105. Als Nutzer möchte ich, dass ein Claude-Tab „arbeitet“ zeigt, solange darin noch Agenten im Hintergrund rechnen, und erst danach „fertig“ meldet, damit ich nicht glaube, die Arbeit sei schon erledigt.
111. Als Nutzer möchte ich an einem roten Punkt statt des grünen sehen, dass Claudes Antwort in einem Tab, den ich noch nicht angeschaut habe, mit einem API-Fehler endete, und im Tooltip, welcher Fehler es war, damit ich eine abgebrochene Antwort nicht für fertig halte. Der rote Punkt verschwindet wie der grüne, sobald ich den Tab öffne.

### Hinweise im Fenster

49. Als Nutzer möchte ich unten rechts im THub-Fenster einen Hinweis bekommen, wenn Claude in einem Tab, den ich gerade nicht sehe, auf mich wartet oder fertig wird, damit ich reagieren kann, ohne alle Tabs zu prüfen.
50. Als Nutzer möchte ich mit einem Klick auf den Hinweis direkt in den betroffenen Tab springen, damit ich sofort weitermachen kann.
51. Als Nutzer möchte ich, dass „Fertig“-Hinweise nach etwa sechs Sekunden verschwinden, der Countdown aber nur läuft, solange THub sichtbar auf dem Bildschirm ist (auch ohne Fokus), damit ich nichts verpasse, während THub minimiert oder verdeckt ist. (Bis Ticket 33: nur, solange THub im Vordergrund ist.)
52. Als Nutzer möchte ich, dass „Wartet auf dich“-Hinweise stehen bleiben, bis ich den Tab öffne oder Claude dort wieder arbeitet, damit eine offene Frage nicht untergeht.
53. Als Nutzer möchte ich, dass sich mehrere Hinweise stapeln, damit ich alle sehe.
54. Als Nutzer möchte ich die Hinweise in den Einstellungen abschalten können, damit mich THub nicht stört, wenn ich das nicht will.
55. Als Nutzer möchte ich keine Windows-Benachrichtigungen und kein Blinken in der Taskleiste, damit THub mein System nicht zumüllt. (Seit Ticket 47 gilt das für den Claude-Status; Erinnerungen an Aufgaben kommen zusätzlich als Windows-Benachrichtigung, siehe [Aufgaben](aufgaben.md#erinnerungen).)
95. Als Nutzer möchte ich, dass die Hinweise nie verdecken, was ich gerade tippe, auch wenn mein Text bis nach rechts reicht oder über mehrere Zeilen geht, damit ich ihn lesen kann, während die Hinweise sichtbar bleiben.
110. Als Nutzer möchte ich einen rot markierten Hinweis „API-Fehler“ im Fenster statt „fertig“ bekommen, wenn Claudes Antwort in einem Tab, den ich gerade nicht sehe, mit einem API-Fehler endet (Verbindung abgebrochen, Überlastung, Limit erreicht, Anmeldung abgelaufen und andere), mit einem kurzen Text zur Art des Fehlers, damit ich nicht mit einer halben Antwort weiterarbeite oder den Abbruch übersehe.
112. Als Nutzer möchte ich, dass dieser Hinweis wie „Wartet auf dich“ stehen bleibt, bis ich den Tab öffne, ihn schliesse oder Claude dort wieder arbeitet, und dass ein Klick darauf den Tab zeigt, damit ich den Abbruch nicht verpasse.

### Wiederherstellen nach einem Neustart

56. Als Nutzer möchte ich, dass beim Start von THub alle Tabs in ihrer Reihenfolge, mit Namen und Shell wieder da sind und der zuletzt aktive Tab angezeigt wird, damit ich dort weitermache, wo ich aufgehört habe.
57. Als Nutzer möchte ich, dass ein normales Terminal im zuletzt aktiven Ordner startet (auch wenn ich dorthin mit `cd` gewechselt bin), damit ich nicht wieder navigieren muss.
58. Als Nutzer möchte ich, dass der frühere Inhalt eines normalen Terminals ausgegraut als Verlauf über der neuen Eingabezeile steht, mit einer Trennlinie und dem Zeitpunkt, damit ich sehe, was ich zuletzt getan habe.
59. Als Nutzer möchte ich, dass ein Claude-Tab keinen alten Verlauf zeigt, sondern die Claude-Session direkt fortsetzt, damit ich sofort im Gespräch bin.
60. Als Nutzer möchte ich, dass die zuletzt aktive Claude-Session sofort und die übrigen erst beim ersten Anklicken fortgesetzt werden, damit THub schnell startet und nicht unnötig Speicher belegt.
61. Als Nutzer möchte ich, dass eine Claude-Session in dem Ordner fortgesetzt wird, in dem sie gestartet wurde, damit Claude im richtigen Projekt arbeitet.
62. Als Nutzer möchte ich, dass Claude nach dem Fortsetzen ebenfalls in der Shell läuft, damit ich nach dem Beenden wieder in der Shell bin.
63. Als Nutzer möchte ich einen verständlichen Hinweis im Tab und eine normale Shell im Ordner bekommen, wenn eine Claude-Session nicht fortgesetzt werden kann, damit ich nicht vor einem toten Tab sitze.
64. Als Nutzer möchte ich, dass ein Tab, in dem ich Claude vor dem Beenden von THub beendet hatte, als normales Terminal zurückkommt, damit keine alte Session ungefragt wieder aufgeht.
65. Als Nutzer möchte ich, dass ein nicht mehr existierender Ordner auf den Standardordner bzw. den Benutzerordner zurückfällt, damit der Tab trotzdem startet.
66. Als Nutzer möchte ich, dass der Inhalt meiner Terminals auch nach einem Absturz von THub weitgehend erhalten ist, damit ein Absturz nicht alles kostet.

### Fenster

67. Als Nutzer möchte ich, dass sich THub Grösse, Position und den Maximiert-Zustand des Fensters merkt, damit es immer so aufgeht, wie ich es eingerichtet habe.
68. Als Nutzer möchte ich, dass ein zweiter Start von THub einfach das bestehende Fenster nach vorne holt, damit nie zwei Instanzen dieselben Sessions fortsetzen.
69. Als Nutzer möchte ich die Fensterknöpfe von Windows 11 inklusive Andock-Layouts beim Überfahren von „Maximieren“ behalten, damit sich das Fenster wie jede andere App bedienen lässt.

### Befehlspalette und Tastenkürzel

70. Als Nutzer möchte ich mit `Ctrl+Shift+P` eine Befehlspalette öffnen und durch Tippen eines Namens zu einem Tab springen, damit ich auch bei vielen Tabs sofort finde, was ich suche.
71. Als Nutzer möchte ich in der Befehlspalette Befehle finden (Neues Terminal, Neues Terminal in …, Umbenennen, Schliessen, Zuletzt geschlossen, Einstellungen, Standardordner ändern), damit ich keine Tastenkürzel auswendig lernen muss.
72. Als Nutzer möchte ich, dass `Ctrl+K` in Claude und in den Shells weiterhin funktioniert, damit THub meine gewohnten Tasten nicht stiehlt.
73. Als Nutzer möchte ich mit `Ctrl+Shift+C` / `Ctrl+Shift+V` und mit Rechtsklick im Terminal kopieren und einfügen, dazu mit `Ctrl+C` kopieren, wenn etwas markiert ist, und mit `Ctrl+V` einfügen, damit das wie gewohnt funktioniert, auch in Claude. (`Ctrl+C` und `Ctrl+V` seit Ticket 34.)
74. Als Nutzer möchte ich die Terminal-Schriftgrösse mit `Ctrl` + Mausrad oder `Ctrl` `+` / `Ctrl` `-` ändern, damit ich sie schnell anpassen kann.
83. Als Nutzer möchte ich in THub eine Übersicht aller Tastenkürzel öffnen können (über die Befehlspalette und aus den Einstellungen), damit ich sie nachschlagen kann, ohne das README zu suchen.

### Einstellungen und Aussehen

75. Als Nutzer möchte ich über das Zahnrad einen Einstellungsdialog öffnen mit Standardordner, Standard-Shell, Design (System / Hell / Dunkel), Terminal-Schriftgrösse und Hinweisen an/aus, damit ich alles Nötige an einem Ort finde.
76. Als Nutzer möchte ich, dass THub standardmässig dem hellen oder dunklen Design von Windows folgt und bei einem Wechsel sofort mitzieht, damit es zu meinem System passt.
77. Als Nutzer möchte ich, dass auch die Terminalfläche dem Design folgt (im hellen Modus hell, mit passendem Farbschema), damit THub aus einem Guss wirkt.
78. Als Nutzer möchte ich eine moderne Oberfläche mit eigener Titelleiste, deckendem Hintergrund, abgerundeten Ecken, neutraler Hervorhebung ohne Akzentfarbe und dezenten Animationen, damit ich gern damit arbeite.
79. Als Nutzer möchte ich, dass eine Änderung des Standardordners nur für neue Tabs gilt, damit meine offenen Tabs nicht durcheinanderkommen.
113. Als Nutzer möchte ich die Einstellungen nach Bereichen geordnet sehen, links die Bereiche und rechts nur die Einstellungen des gewählten, damit ich auch bei vielen Einstellungen schnell finde, was ich suche (Ticket 56).
115. Als Nutzer möchte ich in Claude-Tabs keinen Scrollbalken sehen, damit nichts Klobiges neben dem Text steht; scrollen kann ich mit dem Mausrad und der Tastatur. (Ticket 58)
130. Als Nutzer möchte ich in den Einstellungen wählen, ob THub die Tabs oben in der Tab-Leiste mit dem Verbrauchsbalken unten oder links in der Seitenleiste mit ihrem Fuss zeigt, und dass der Wechsel sofort wirkt, ohne dass ein Terminal neu startet oder Tabs, Gruppen und Farben sich ändern, damit ich die Darstellung nehme, die mir besser passt. Standard ist die Tab-Leiste, auch nach einem Update von 0.11.0. (Ticket 80)

### Offene Punkte aus Claudes Antworten

80. Als Nutzer möchte ich, dass offene Fragen oder Punkte am Ende einer Antwort von Claude als Hinweis unten rechts erscheinen, damit sie nicht in einer langen Antwort untergehen.
81. Als Nutzer möchte ich, dass dieser Hinweis stehen bleibt, bis ich ihn schliesse, auch über einen Neustart hinweg und auch im gerade sichtbaren Tab, damit ich nichts vergesse.
82. Als Nutzer möchte ich diese Hinweise in den Einstellungen abschalten können, damit mich THub nicht stört, wenn ich das nicht will.

### Rechner wach halten

84. Als Nutzer möchte ich oben neben dem Zahnrad einen Schalter haben, der meinen Rechner wach hält, damit Claude-Sessions, Builds und Testläufe weiterlaufen, während ich nicht am Rechner bin, ohne dass ich in jeder Claude-Session ein Wachhalte-Skript starten lassen muss.
85. Als Nutzer möchte ich zwischen zwei Stufen wählen: nur den Rechner wach halten (der Bildschirm schaltet sich aus und sperrt wie gewohnt) oder Rechner und Bildschirm wach halten, damit ich je nach Lage den Fortschritt im Blick behalten oder den Rechner abgedunkelt arbeiten lassen kann.
86. Als Nutzer möchte ich das Wachhalten mit einem Klick auf den Schalter ein- und ausschalten, mit der zuletzt gewählten Stufe, und die Stufe über ein Pfeil-Menü neben dem Schalter wählen, damit das Umschalten schnell geht.
87. Als Nutzer möchte ich, dass ein eingeschaltetes Wachhalten nach einem Neustart von THub mit derselben Stufe von selbst wieder läuft, damit ich nicht daran denken muss.
88. Als Nutzer möchte ich, dass das Wachhalten endet, sobald ich es ausschalte oder THub beende, und dass weder ein Prozess noch eine geänderte Energieeinstellung zurückbleibt, damit mein System sauber bleibt.
89. Als Nutzer möchte ich das Wachhalten auch über die Befehlspalette ein- und ausschalten können, damit ich die Hände an der Tastatur behalte.
94. Als Nutzer möchte ich einen deutlich als Fehler markierten Hinweis bekommen, wenn THub den Rechner nicht wach halten kann, und dass der Schalter dann auf „aus“ geht, damit ich mich nicht auf ein Wachhalten verlasse, das gar nicht läuft.

### App-Symbol

90. Als Nutzer möchte ich THub in der Taskleiste, bei `Alt+Tab`, im Startmenü und auf dem Desktop an einem eigenen Symbol erkennen statt am Standardsymbol von Electron, damit ich es zwischen anderen Fenstern sofort finde.
91. Als Nutzer möchte ich, dass das Symbol zum Look von THub passt und auch klein und auf heller wie dunkler Taskleiste gut erkennbar ist, damit es nicht wie ein Platzhalter wirkt.

### Versionsnummer

92. Als Nutzer möchte ich in THub sehen und mit einem Klick kopieren können, welche Version installiert ist, damit ich bei einem Fehler sagen kann, welcher Stand betroffen ist.
93. Als Nutzer möchte ich, dass jeder neue Installer eine höhere Versionsnummer trägt und ich nachlesen kann, was sich geändert hat, damit ich weiss, ob eine Korrektur schon drin ist.

### Tab-Gruppen

96. Als Nutzer möchte ich mehrere Tabs zu einer Gruppe zusammenfassen, die in der Tab-Leiste nur einen Platz braucht, damit die Leiste auch bei vielen Konsolen übersichtlich bleibt. (Geändert mit Ticket 77: In der Seitenleiste ist eine Gruppe ein Abschnitt, der sich auf eine Zeile zuklappen lässt, siehe User Story 123.)
97. Als Nutzer möchte ich am Gruppen-Tab sehen, welcher Tab darin gewählt ist und wie viele es sind, damit ich weiss, was mich erwartet. (Geändert mit Ticket 77: an der Kopfzeile der Gruppe, den gewählten Tab nur zugeklappt.)
98. Als Nutzer möchte ich über eine Liste am Gruppen-Tab einen Tab der Gruppe wählen, damit ich schnell die richtige Konsole finde. (Geändert mit Ticket 77: Die Tabs stehen in der aufgeklappten Gruppe unter ihrer Kopfzeile; die Liste als Menü gibt es nicht mehr.)
99. Als Nutzer möchte ich eine Gruppe über das Rechtsklick-Menü eines Tabs anlegen und Tabs per Menü oder Ziehen hineinschieben und wieder herausnehmen, damit ich selbst bestimme, was zusammengehört.
100. Als Nutzer möchte ich eine Gruppe umbenennen, auflösen und als Ganzes schliessen, damit ich sie wie einen Tab verwalten kann.
101. Als Nutzer möchte ich in der Liste einer Gruppe direkt ein neues Terminal im Ordner des gewählten Tabs anlegen, damit eine neue Konsole gleich am richtigen Ort landet. (Geändert mit Ticket 77: über das Menü der Kopfzeile.)
102. Als Nutzer möchte ich am Gruppen-Tab den Status des gewählten Tabs sehen und an einem kleinen Punkt am Pfeil erkennen, ob ein anderer Tab der Gruppe auf mich wartet oder fertig ist, damit das Symbol zur gewählten Konsole passt und ich trotzdem nichts übersehe (geändert mit Ticket 40; bis dahin: der dringendste Status aller Tabs). (Geändert mit Ticket 77: an der Kopfzeile einer zugeklappten Gruppe; aufgeklappt zeigt jeder Tab seinen Status selbst.)
103. Als Nutzer möchte ich, dass Gruppen einen Neustart überleben und geschlossene Tabs beim Wiederöffnen in ihre Gruppe zurückkehren, damit meine Ordnung erhalten bleibt.
104. Als Nutzer möchte ich Tabs in Gruppen auch über die Befehlspalette und die Hinweise erreichen, damit ich nicht erst die Liste öffnen muss.
116. Als Nutzer möchte ich einen Tab auf einen anderen einzelnen Tab ziehen, damit beide ohne Umweg über das Rechtsklick-Menü eine neue Gruppe bilden; ein kurzes Verweilen verhindert, dass beim Umsortieren aus Versehen eine Gruppe entsteht. (Ticket 76)
117. Als Nutzer möchte ich einen Tab aus der Liste einer Gruppe in die Tab-Leiste ziehen, damit er einzeln an der Stelle steht, an der ich ihn loslasse, oder in der Gruppe, auf die ich ihn ziehe. (Ticket 76) (Geändert mit Ticket 77: aus der aufgeklappten Gruppe in der Seitenleiste heraus.)
118. Als Nutzer möchte ich die Tabs in der Liste einer Gruppe durch Ziehen umsortieren, damit die Reihenfolge zu meiner Arbeit passt. (Ticket 76) (Geändert mit Ticket 77: zwischen den Tabs der aufgeklappten Gruppe in der Seitenleiste.)

### Projekt-Farben

119. Als Nutzer möchte ich an einer feinen farbigen Linie am Tab erkennen, zu welchem Projekt er gehört, damit ich die Tabs eines Projekts in der Leiste sofort zusammen sehe. (Ticket 75) (Geändert mit Ticket 77: ein schmaler Streifen am linken Rand der Zeile in der Seitenleiste.)
120. Als Nutzer möchte ich, dass jedes Projekt seine Farbe von selbst bekommt und sie behält, auch nach einem Neustart, damit ich nichts einrichten muss und mich auf die Farben verlassen kann. (Ticket 75)
121. Als Nutzer möchte ich die Farbe eines Projekts im Rechtsklick-Menü von Hand ändern können, damit ich zwei ähnliche Farben auseinanderhalte oder einem Projekt seine gewohnte Farbe gebe. (Ticket 75)

### Verbrauchsbalken

Geändert mit Ticket 77: Was die User Stories 106 bis 109 und 114 dem Balken ganz unten zuschreiben, zeigt der Fuss der Seitenleiste, nur in Claude-Tabs (User Story 126). Geändert mit Ticket 80: Mit der Tab-Leiste oben steht der Balken wieder ganz unten, mit der Seitenleiste der Fuss (User Story 130).

106. Als Nutzer möchte ich in einem Claude-Tab ganz unten im Fenster sehen, welches Claude-Modell darin läuft, damit ich nicht nachfragen muss. In normalen Terminals soll kein Balken Platz wegnehmen.
107. Als Nutzer möchte ich dort sehen, wie viel meines Session- und meines Wochenlimits verbraucht ist und wann beide zurückgesetzt werden, damit ich meine Arbeit danach einteilen kann.
108. Als Nutzer möchte ich sehen, was die Session im angezeigten Tab über die API gekostet hätte, damit ich den Wert meines Abos einschätzen kann.
109. Als Nutzer möchte ich, dass dieser Balken in THub Claudes eigene Statuszeile ersetzt, damit das Terminal mehr Platz hat und nichts doppelt steht. (Seit Ticket 54 immer, ohne Schalter; mit mehreren Claude-Konten nennt der Balken auch das Konto des Tabs, siehe [Mehrere Claude-Konten](claude-konten.md), User Stories 40 bis 53.)
114. Als Nutzer möchte ich hinter dem Modell das Effort-Level sehen, mit dem Claude im angezeigten Tab arbeitet, damit ich nicht nachfragen muss. (Ticket 57)

### Seitenleiste (Ticket 77)

122. Als Nutzer möchte ich die Tabs untereinander in einer Seitenleiste links sehen, mit ganzem Namen statt schmaler werdender Tabs, damit ich auch bei vielen Tabs schnell finde, was ich suche.
123. Als Nutzer möchte ich eine Gruppe als Abschnitt mit Kopfzeile und ihren Tabs darunter sehen und sie auf eine Zeile zuklappen können, damit ich alle Konsolen einer Gruppe mit einem Klick erreiche und Gruppen, die ich gerade nicht brauche, wenig Platz nehmen.
124. Als Nutzer möchte ich die Seitenleiste breiter oder schmaler ziehen und auf Symbolbreite zuklappen können, und Breite und Zustand sollen einen Neustart überstehen, damit das Terminal so viel Platz bekommt, wie ich will.
125. Als Nutzer möchte ich Tabs und Gruppen in der Seitenleiste senkrecht ziehen: umsortieren, mit kurzem Verweilen auf einem anderen Tab eine Gruppe bilden, in eine Gruppe hinein und aus ihr heraus, damit ich so ordnen kann wie früher in der Leiste.
126. Als Nutzer möchte ich in einem Claude-Tab unten in der Seitenleiste Konto, Modell mit Effort-Level, Session und Woche mit Reset und die Kosten sehen, damit alles zu Claude an einem Ort steht und das Terminal bis unten reicht. In normalen Terminals soll dort nichts stehen, und den Kontonamen will ich erst ab zwei Konten sehen.
127. Als Nutzer möchte ich ab zwei Konten das Konto eines Claude-Tabs dort wechseln können, mit derselben Auswahl und Rückfrage wie bisher, damit ich dafür nicht woanders suchen muss.
128. Als Nutzer möchte ich Aufgaben, Wachhalten, Einstellungen, den Umschalter und die Freigabe weiter in der Titelleiste finden, damit sich an diesen Knöpfen nichts ändert und die übrige Titelleiste das Fenster verschiebt.
129. Als Nutzer möchte ich bei einem anderen Rechner dessen Tabs, Gruppen, Farben und Verbrauch in der Seitenleiste sehen und sie ordnen, solange ich ihn steuere, beim Zuschauen nur ansehen, damit die Fernsteuerung so funktioniert wie mit der Leiste oben.

### Export und Import (Ticket 82)

Wunsch des Nutzers vom 2026-12-16, Anlass ein neuer Rechner; Speichern- und Öffnen-Dialog des Explorers auf Wunsch vom 2026-12-17.

131. Als Nutzer möchte ich meine Einstellungen, meine Tabs mit Gruppen und Farben und meine Aufgaben in den Einstellungen und in der Befehlspalette in eine Datei exportieren und auf einem anderen Rechner oder später wieder importieren, wobei ich Ordner und Datei im Explorer wähle, damit ich auf einem neuen Rechner nicht von vorn anfange und keine Ordner von Hand kopieren muss.
132. Als Nutzer möchte ich vor dem Import sehen, von wann und aus welcher Version von THub der Export stammt, wählen, welche Bereiche er ersetzt, und mich darauf verlassen, dass THub vorher eine Sicherung anlegt, die sich wieder importieren lässt, und dass eine kaputte, fremde oder neuere Datei nichts ändert, damit ich nichts aus Versehen verliere.
133. Als Nutzer möchte ich, dass ein Export keine Anmeldungen, Schlüssel, Gespräche, Terminal-Inhalte und nichts von Konten und Fernsteuerung enthält, damit ich die Datei ohne Sorge auf einen Stick oder in einen geteilten Ordner legen kann.

### Sprach-Knopf (Ticket 81)

Wunsch des Nutzers vom 2026-12-16, Umfang vom 2026-12-18: THub liest nichts vor und erkennt keine Sprache selbst; es startet das Diktat von Claude Code.

134. Als Nutzer möchte ich in einem Claude-Tab auf ein Mikrofon links neben Claudes Eingabe klicken, sprechen und mit einem zweiten Klick aufhören, ohne eine Taste zu halten, damit der Text in der Eingabe steht und ich ihn mit Enter abschicken kann.
135. Als Nutzer möchte ich, dass THub dabei nie Leerzeichen an eine falsche Stelle schickt (Rückfrage, Menü, Shell, nach dem Ende der Aufnahme) und nie ein Zeichen meines Textes löscht, damit ich dem Knopf vertrauen kann.
136. Als Nutzer möchte ich den Sprach-Knopf in den Einstellungen aus- und einschalten, damit er mich nicht stört, wenn ich ihn nicht brauche.

Wunsch des Nutzers vom 2026-12-18 (Ticket 83):

137. Als Nutzer möchte ich die Aufnahme mit einer selbst gewählten Taste starten und beenden, damit ich nicht zur Maus greifen muss.
138. Als Nutzer möchte ich, dass Enter die Aufnahme beendet und den ganzen gesprochenen Text genau einmal abschickt, damit ich nach dem Sprechen nichts weiter tun muss.
139. Als Nutzer möchte ich die Taste auch aus anderen Programmen benutzen und dabei sehen, dass Claude zuhört, ohne dass THub nach vorne kommt, damit ich meine Arbeit nicht unterbreche.
140. Als Nutzer möchte ich, dass jede Taste, die THub in Windows für sich nimmt, sofort wieder frei ist, sobald sie nicht mehr gebraucht wird, damit die anderen Programme normal funktionieren.

## Implementierungsentscheidungen

### Architektur im Überblick

- Der Hauptprozess bleibt die **einzige Quelle der Wahrheit** für den Zustand. Der Renderer zeigt an und schickt Befehle über IPC.
- Neu entsteht ein **Workspace-Kern** im Hauptprozess, ein tiefes Modul, das die gesamte Tab-Logik besitzt: Tabs anlegen, umbenennen, schliessen, wieder öffnen, verschieben, aktivieren; Wiederherstellen beim Start; Erkennung des aktuellen Ordners; Claude-Erkennung und Status; Hinweise; Verlauf geschlossener Tabs; zuletzt benutzte Ordner; Einstellungen; Fensterangaben. Die heutige Logik in den IPC-Handlern und im Renderer wandert in diesen Kern.
- Der Workspace-Kern hängt nur über schmale **Ports** von der Aussenwelt ab, die im Betrieb echt und im Test nachgemacht sind:
  - **Terminal-Backend**: Shell starten (Programm, Argumente, Ordner, Umgebung, Grösse), schreiben, Grösse ändern, beenden; meldet die rohe Ausgabe in Stücken, das Ende und die Prozess-ID.
  - **Speicher**: Zustand laden und speichern, Verlauf pro Tab laden, speichern und löschen.
  - **Uhr**: Zeitstempel und Zeitgeber (Countdown der Hinweise, periodisches Sichern, Abfrage der Prozess-Sonde).
  - **Prozess-Sonde**: liefert in **einer** Abfrage alle Prozesse mit Prozess-ID, Eltern-ID, Programmname und Startzeit (und für verwaiste Git-Bash-Prozesse den Konsolen-Host).
  - **System**: ob ein Ordner existiert, Benutzerordner und Benutzername, angeschlossene Bildschirme.
  - **Wachhalten** (Ticket 28): die Stufe, auf der Windows den Rechner wach hält (aus, nur Rechner, Rechner und Bildschirm).
- **Eingänge** in den Kern: Befehle aus dem Renderer (darunter „Ansicht des Tabs bereit“ mit Spalten und Zeilen, angezeigter Tab, Fenster im Vordergrund ja/nein, Fenster sichtbar ja/nein), Ausgabe und Ende aus dem Terminal-Backend (der Kern erkennt darin die Ordner-Meldungen der Shell), Meldungen des `claude`-Starters, Claude-Hook-Ereignisse und Prozess-Schnappschüsse.
- **Ausgänge**: der Zustand an den Renderer (vollständiger Schnappschuss beim Laden, danach Änderungsereignisse: Tabs, Status, Hinweise, Einstellungen), Startaufträge an das Terminal-Backend, Verlauf zum Wiederherstellen.
- **Vertrag zwischen Renderer und Kern:**
  - Der Kern erteilt die Startaufträge, nicht der Renderer.
  - Ein Startauftrag wird erst ausgeführt, wenn der Renderer die Ansicht des Tabs als bereit gemeldet hat. Verdeckte Ansichten melden ihre beste bekannte Grösse und passen sie beim Anzeigen an. So geht keine Ausgabe verloren, und ein wiederhergestellter Verlauf steht immer vor der ersten Shell-Ausgabe.
  - Mit der Fernsteuerung (Ticket 67, [Spezifikation](fernsteuerung.md), „Steuerung im Workspace-Kern“) zählt „bereit“ samt Grösse von der Seite, die steuert, auch von einem Gast; der Kern merkt sich die Meldung jeder Seite. Solange ein Gast steuert, folgt die Ansicht des eigenen Rechners seiner Grösse und meldet weiter nur, was in ihre eigene Fläche passt.
  - Pausierte Claude-Tabs bekommen ihre Ansicht erst beim ersten Anzeigen.
- **Entwicklung getrennt von der installierten App:** Unpaketiert (`npm start`, `npm run dev`) verwendet THub einen eigenen Datenordner („THub-dev“) und damit eine eigene Zustandsdatei, eigene Hook-Datei und eigene Einzelinstanz-Sperre. Die Tests starten die App nicht und arbeiten in eigenen Temp-Ordnern.
- Die bestehenden Module (Zustandsspeicher mit entprelltem, atomarem Schreiben; Shell-Verwaltung mit geordnetem Beenden) bleiben erhalten und werden zum Speicher bzw. Terminal-Backend erweitert.

### Shell-Erkennung

- Erkannt werden: PowerShell 7, Windows PowerShell, cmd, Git Bash (Standard-Installationsort und Registry) sowie jede installierte WSL-Distribution einzeln. Distributionen, deren Name mit `docker-desktop` beginnt, werden ausgeblendet.
- Stabile Kennungen: `pwsh`, `powershell`, `cmd`, `gitbash`, `wsl:<Distribution>`. Jede Shell hat ausserdem einen Anzeigenamen, das Programm, die Startargumente und ein Merkmal, ob Claude darin erfasst wird (alle ausser WSL).
- Standard-Shell ist PowerShell 7, falls vorhanden, sonst Windows PowerShell. Der Nutzer kann sie in den Einstellungen ändern.
- Ein Tab speichert die Kennung seiner Shell. Ist sie beim Wiederherstellen nicht mehr vorhanden, fällt der Tab auf die Standard-Shell zurück und zeigt einen Hinweis im Terminal. Seine Kennung behält er dabei: Gibt es die Shell wieder (oder hat WSL beim Start nur zu langsam geantwortet), startet er beim nächsten Mal wieder mit ihr. Ebenso bleibt eine eingestellte Standard-Shell, die gerade fehlt, eingestellt; bis dahin gilt die automatische Wahl.
- Der Kern bekommt die Liste der erkannten Shells übergeben. Die Erkennung selbst ist maschinenabhängig und wird von Hand geprüft.
- Die Erkennung läuft beim Start parallel zum Start von Electron. PowerShell 7 wird am Standardort, im PATH und als App-Ausführungsalias der Store-Version (`%LOCALAPPDATA%\Microsoft\WindowsApps`, nur mit `lstat` sichtbar) gesucht, Git Bash an den Standardorten und unter `HKLM`/`HKCU\SOFTWARE\GitForWindows` (`InstallPath`), nie als `bash.exe` im PATH. `wsl.exe -l -q` (UTF-16LE) hat ein Zeitlimit von 2 Sekunden; fehlt WSL oder antwortet es nicht, gibt es keine WSL-Shells.
- Anzeigenamen wie im Prototyp: „PowerShell 7“, „Windows PowerShell“, „Eingabeaufforderung“, „Git Bash“, „<Distribution> (WSL)“.

### Shell-Integration

THub startet jede Windows-Shell mit einer mitgelieferten Integration. Sie lädt **zuerst das normale Profil des Nutzers** und richtet dann drei Dinge ein; in PowerShell schaltet sie davor die Befehlsvorschau ab (Punkt 4).

**Robust laden:**
- PowerShell bekommt den Integrationscode per `-EncodedCommand`, nicht als Skriptdatei, damit eine restriktive Execution Policy ihn nicht blockiert. cmd lädt seine Integration per `/k`. Git Bash lädt über eine eigene Startdatei, was auch eine Login-Shell von Git Bash lädt (`/etc/profile`, dann `~/.bash_profile`, `~/.bash_login` oder `~/.profile`, sonst `~/.bashrc`), und danach die Integration.
- Fertige, geprüfte Skripte aus dem Spike: `resources/shell/` (`starter.ps1`, `integration.ps1`, `integration.cmd`, `integration.bash`); wie das Terminal-Backend jede Shell startet, steht in `src/main/shellLaunch.ts` (Ticket 07, nach der Vorlage `buildLaunch` aus dem Spike). Befunde: `docs/spikes/starter.md`. Die Skripte liegen im Paket ausserhalb des asar-Archivs (`extraResources`).
- Mitgelieferte Skripte sind reines ASCII oder UTF-8 mit BOM, weil Windows PowerShell 5 UTF-8 ohne BOM falsch liest.
- Scheitert die Integration (Gruppenrichtlinie, Constrained Language Mode), startet die Shell trotzdem normal, nur ohne Integration.

**1. Ordner melden:**
- Bei jedem Prompt meldet die Shell den aktuellen Ordner per Escape-Sequenz, OSC 7 (`file://<Rechner>/<Pfad>`, prozentkodiert) bzw. OSC 9;9, und zwar nur für Orte im Dateisystem. Ein eigener Prompt des Nutzers wird erweitert, nicht ersetzt.
- Der **Kern** erkennt die Sequenzen im Ausgabestrom. Sie können über mehrere Ausgabestücke verteilt sein und mit BEL oder `ESC \` enden.
- Der Kern normalisiert den Pfad (Prozentkodierung, Git-Bash-Pfade wie `/c/…` → `C:\…`) und ignoriert alles, was kein Ordner im Dateisystem ist. Der Ordner wird als „zuletzt aktiver Ordner“ des Tabs gespeichert.
- Die Sequenzen bleiben im Strom; xterm.js ignoriert sie.

**2. `claude`-Ersatz:**
- In der Shell wird `claude` durch einen Ersatz überdeckt: PowerShell-Funktion, Bash-Funktion, doskey-Makro in cmd.
- Alle Varianten rufen **denselben mitgelieferten Starter** auf, ein Windows-PowerShell-5-Skript, das überall vorhanden ist: `powershell.exe -NoProfile -NoLogo -ExecutionPolicy Bypass -File <starter.ps1> <Argumente wie getippt>`. Das doskey-Makro ruft `powershell.exe` direkt auf, ohne Batch-Datei, damit `Ctrl+C` keine Rückfrage „Batchvorgang abbrechen?“ auslöst.
- **Der Starter liest seine rohe Befehlszeile** (`[Environment]::CommandLine`, alles nach dem Skriptpfad), nicht die zerlegte Argumentliste. Weil `powershell.exe` selbst ein Programm ist, baut jede Shell diese Befehlszeile genau so, wie sie sie für `claude.exe` bauen würde, einschliesslich der Eigenheiten von PowerShell 5.1, cmd und der Pfadumwandlung von Git Bash. Nur so gilt der folgende Grundsatz in allen vier Shells.
- Der Ersatz wird nur eingerichtet, wenn die Umgebungsvariable `THUB_STARTER` (voller Pfad zu `starter.ps1`) gesetzt ist. So kann THub den Ersatz abschalten, etwa wenn eine Gruppenrichtlinie `-File` blockieren würde.
- Grundsatz: Ein Aufruf über den Ersatz kommt beim echten `claude` mit **genau denselben Argumenten an wie ein direkter Aufruf in derselben Shell**, plus den ergänzten Optionen. Das gilt auch für Anführungszeichen, leere Argumente, Sonderzeichen und Umlaute.

Der Starter arbeitet in diesen Schritten:

1. **Echtes `claude` finden:** die PATH-Ordner in ihrer Reihenfolge, ohne THubs eigene Ordner und ohne den aktuellen Ordner; pro Ordner `claude.exe` vor `claude.cmd`, `claude.ps1` nie. Findet er keines, gibt er „claude wurde nicht gefunden“ aus und endet mit Exit-Code 1.
2. **Aufruf einordnen**, bevor irgendetwas angefragt wird:
   - **Durchreichen:** Der Aufruf geht unverändert und ohne Anfrage an THub an `claude`, wenn `-p`/`--print`, `-v`/`--version` oder `-h`/`--help` vorkommt oder wenn das erste Argument, das kein Optionswert ist und nicht mit `-` beginnt, ein bekannter Unterbefehl ist. Bekannte Unterbefehle, Stand Claude Code 2.1.328 (bei Updates nachziehen): `agents`, `attach`, `auth`, `auto-mode`, `doctor`, `gateway`, `import`, `install`, `logs`, `mcp`, `plugin`, `plugins`, `purge`, `respawn`, `rm`, `setup-token`, `stop`, `kill`, `ultrareview`, `update`, `upgrade`. `--bg`/`--background`, `--desktop` und `--cloud` werden ebenfalls durchgereicht, weil die Session dann nicht in diesem Terminal läuft. Optionswerte werden übersprungen wie in commander (die Bibliothek, mit der `claude` seine Optionen liest): `<x>` genau ein Wert, `<x...>` alle Werte bis zur nächsten Option, `[x]` der nächste Wert, falls er nicht mit `-` beginnt; dazu `--opt=wert`, `-rWERT` und gebündelte Kurzformen. Folge: `claude --debug mcp list` ist interaktiv, weil `--debug` den Wert `mcp` verbraucht. Seit Ticket 53 fragen durchgereichte Aufrufe mit eigener Session (`-p`/`--print`, `--bg`/`--background`, `--cloud`, ohne `--version`/`--help` und nicht als Unterbefehl) THub vorher nur nach dem Claude-Konto (`POST /claude/account`, siehe [„Mehrere Claude-Konten“](claude-konten.md#konto-für-einen-start)); sie bleiben ohne Zuordnung und ohne Meldungen.
   - Sonst ist es ein interaktiver Aufruf, und zwar einer von drei **Fällen**:
     - **neu:** keine der Optionen `--resume`/`-r`, `--continue`/`-c`, `--session-id`;
     - **mit Kennung:** `--resume <Kennung>` / `-r <Kennung>` oder `--session-id <Kennung>`; ein eigenes `--session-id` bestimmt die Kennung, auch zusammen mit `--resume` und `--fork-session`;
     - **ohne Kennung:** `--continue`/`-c`, `--resume` ohne Wert (Claudes Auswahlliste), `--from-pr`, `--teleport` sowie `--fork-session` zusammen mit `--resume` ohne eigenes `--session-id` (die neue Session bekommt eine eigene Kennung).
     - `--remote-control` ändert den Fall nicht.
3. **Startparameter holen:** Anfrage an THub mit Tab-Kennung, Fall, angegebener Kennung und aktuellem Ordner, ohne Proxy und mit etwa 1 Sekunde Zeitlimit. Antwort: aktueller Tab-Name, im Fall „neu“ eine neue Session-Kennung, Pfad zur Hook-Datei, seit Ticket 42 der Pfad zur MCP-Konfiguration der Aufgaben (fehlt neben einer verwalteten `managed-mcp.json`) und seit Ticket 53 der Konfigurationsordner, wenn die Session mit einem weiteren Claude-Konto läuft (Spezifikation [„Mehrere Claude-Konten“](claude-konten.md#konto-für-einen-start)). Ist THub nicht erreichbar, startet `claude` unverändert.
4. **Optionen ergänzen:**
   - `--mcp-config=<MCP-Konfiguration>` (Ticket 42, Spezifikation [„Aufgaben“](aufgaben.md)), sofern THub einen Pfad nennt, bei jedem Start und Fortsetzen, auch neben einem eigenen `--settings` oder `--mcp-config`. Mit `=`, weil die Option beliebig viele Werte nimmt und einen folgenden Prompt sonst als weitere Konfiguration läse.
   - `--settings <Hook-Datei>`, ausser der Nutzer gibt selbst `--settings` an; dann laufen keine THub-Hooks, das Sicherheitsnetz gilt aber weiter.
   - Im Fall „neu“ `--session-id <neue Kennung>`, auch wenn der Nutzer `-n` oder ein eigenes `--settings` angibt (sonst fehlte das Sicherheitsnetz).
   - Im Fall „neu“ ohne eigenes `-n`/`--name` auch `-n <Tab-Name>`.
5. **Starten:** Bei `claude.exe` reicht der Starter den Rest seiner rohen Befehlszeile **unverändert** durch und setzt nur die ergänzten Optionen davor. Bei `claude.cmd` quotet er die Argumente neu für `cmd.exe /d /v:off /s /c` (jedes Argument in Anführungszeichen, `&|<>^()` ausserhalb von cmd-Anführungszeichen mit drei Caret, `%` als `%%cd:~,%`, weil cmd die Zeile zweimal auswertet). Er startet den Prozess direkt mit geerbter Konsole (`System.Diagnostics.Process`, ohne ShellExecute), nicht über PowerShells eigene Argumentübergabe an native Programme. Nennt THub einen Konfigurationsordner (Ticket 53), setzt er `CLAUDE_CONFIG_DIR` nur in der Umgebung dieses Prozesses; sonst bleibt die geerbte Umgebung unverändert, und die Shell bekommt die Variable nie. Direkt nach dem Start meldet er die Prozess-ID (bei `claude.cmd` die des `cmd.exe`; node ist ein Nachfahre). Er wartet und gibt den Exit-Code weiter; alles nach dem Start läuft in `try`/`finally`, damit `Ctrl+C` die Ende-Meldung nicht verhindert.
6. **Ende melden:** Nach dem Ende von `claude` meldet der Starter Tab-Kennung, Session-Kennung (falls bekannt) und Exit-Code an THub, auch nach `Ctrl+C` und bei Exit-Code ungleich 0.

**3. Startbefehl einmalig ausführen:** Die Integration kann einen von THub mitgegebenen Befehl genau einmal ausführen, sobald die Shell bereit ist; es werden keine Tastendrücke simuliert. THub setzt damit Claude-Sessions fort. Der Startbefehl ruft den Starter direkt auf (mit `--resume <Kennung>`), nicht das Wort `claude`, weil doskey-Makros in cmd in Skripten nicht wirken. Übergabe: In PowerShell und Git Bash über die Umgebungsvariable `THUB_START_CMD`, die die Integration vor dem Ausführen entfernt (so läuft er genau einmal, auch nicht in verschachtelten Shells); in cmd in der `/k`-Zeile hinter der Integration, nicht in der Integrationsdatei, sonst fragt cmd nach `Ctrl+C` „Batchvorgang abbrechen?“.

**4. Keine Befehlsvorschau (PowerShell, Ticket 24):** Direkt nach dem Profil setzt die Integration `Set-PSReadLineOption -PredictionSource None`, wenn PSReadLine geladen ist und die Option kennt. Damit fallen die graue Vorschau beim Tippen und die Listenansicht weg, auch wenn das Profil sie einschaltet. Windows PowerShell 5.1 bringt PSReadLine 2.0 ohne die Option mit; dort ändert sich nichts. Das Profil selbst bleibt unverändert, ausserhalb von THub gilt es wie bisher.

**Umgebung jedes Terminals:**
- `THUB_TAB_ID` (Tab-Kennung), `THUB_API` (Adresse der lokalen Schnittstelle), `THUB_TOKEN` (pro App-Start zufällig) und `THUB_STARTER` (Pfad zum Starter).
- **Execution Policy:** THub prüft einmal beim Start die Richtlinien-Ebenen (`Get-ExecutionPolicy -Scope MachinePolicy` und `UserPolicy`). Steht dort `AllSigned` oder `Restricted`, lässt THub `THUB_STARTER` weg: `claude` läuft dann direkt, ohne Erfassung, aber ohne Fehler. Ein vorher erfasster Claude-Tab wird nach einem Neustart so ebenfalls ohne Erfassung fortgesetzt; ohne Start-Meldung fällt seine Zuordnung nach einer Frist weg (siehe „Wiederherstellen“).
  - Die Prüfung läuft versteckt (`powershell.exe -NoProfile -NonInteractive`, ohne `PSModulePath`, sonst scheitert sie, wenn THub aus PowerShell 7 gestartet wurde) und parallel zum übrigen Start; jede Shell fragt das Ergebnis erst beim eigenen Start ab (`src/main/executionPolicy.ts`).
  - Solange die Prüfung läuft, nach 10 Sekunden ohne Antwort oder wenn PowerShell mit einem Fehler endet, bekommen die Shells den Ersatz. Lässt sich `powershell.exe` gar nicht starten (fehlt oder gesperrt), fehlt `THUB_STARTER` ebenfalls, weil der Starter selbst ein `powershell.exe` ist.
- `NO_PROXY` wird um `127.0.0.1,localhost` ergänzt, damit Claudes HTTP-Hooks nicht über einen Firmen-Proxy laufen.
- `PSModulePath` verliert die Modulordner von PowerShell 7 (`…\PowerShell\Modules` und `$PSHOME\Modules`, erkannt am `pwsh.exe` daneben). Wurde THub aus PowerShell 7 gestartet, stehen sie vorne, und Windows PowerShell 5.1 (Tab, Starter, `powershell.exe` aus cmd oder Git Bash) kann dann Module wie `Microsoft.PowerShell.Security` nicht laden. PowerShell 7 tut dasselbe, wenn es `powershell.exe` startet, und ergänzt seine Ordner beim eigenen Start wieder.
- `THUB_*`-Variablen aus der eigenen Umgebung von THub (etwa wenn es aus einem THub-Tab gestartet wurde) werden vorher entfernt.

**WSL-Tabs** bekommen keine Integration und starten mit `wsl.exe -d <Distribution> --cd <Windows-Pfad>`.

**Bekannte Grenzen:**
- In cmd wird `claude` nur am Anfang einer getippten Zeile erfasst, nicht in `cd x && claude`.
- Claude über den vollen Pfad oder per `npx` wird nicht erfasst.
- Claude in WSL wird nicht erfasst.
- Ein Argument, das nur aus `-` besteht oder mit `-:` beginnt, lässt `powershell.exe -File` abbrechen, bevor der Starter läuft.
- `claude --% …` (Stop-Parsing in PowerShell) wirkt über die Ersatz-Funktion anders als direkt.
- Ein Pfad zum Starter mit `$` funktioniert in cmd nicht (doskey).
- Zeilenumbrüche in Argumenten erreichen `claude.cmd` nicht.
- In Git Bash wandelt MSYS auch Prompts um, die mit `/` beginnen (etwa `/review`), genau wie bei einem direkten Aufruf.
- Läuft der Starter selbst im Constrained Language Mode (WDAC/AppLocker), scheitert er; ein Rückfall ist nicht vorgesehen.
- Jeder Start über den Ersatz kostet rund 0,5 Sekunden.

**Präzisierungen aus der Umsetzung (Ticket 24):**
- **Ursache der trägen Pfeiltasten:** die ConPTY von Windows (`conhost.exe`). Sie schickt, was PSReadLine beim Blättern im Verlauf neu zeichnet, erst mit ihrem nächsten Bild, rund 16 ms nach der Taste; sofort kommt nur `ESC[?25l` (Cursor aus). Das Windows Terminal benutzt seine eigene ConPTY (`OpenConsole.exe`), dieselbe liefert node-pty 1.1.0 mit (`useConptyDll`, Version 1.23); sie reicht die Zeile nach 1 bis 5 ms weiter.
- **Gemessen** von der Taste bis zur neu gezeichneten Zeile (PowerShell 7, Median aus 40 Tasten):

  | Stelle | vorher | nachher |
  |---|---|---|
  | node-pty, eigenes pwsh ohne THub | 15,8 ms | 1,1–1,5 ms |
  | Terminal-Backend mit Integration (`PtyManager`) | 15,7 ms | 1,5 ms |
  | nach dem Workspace-Kern | 15,7 ms | 1,8 ms |
  | Shell-Test mit Zeitgrenze (15 Tasten, Grenze 10 ms) | 15,2–15,4 ms | grün |
  | in der App: Zeile im Renderer angekommen | 14,3 ms | 3,2 ms |
  | in der App: im DOM gezeichnet (nach `term.write` und Rendern) | 17,2 ms | 11,5 ms |
  | in der App: nächstes Bild danach | 23,0 ms | 17,2 ms |

  Kern (Zähler, Erkennung der Ordner-Meldung pro Stück, keine Sammlung der Ausgabe), IPC und xterm.js kosten zusammen rund 4 ms plus das Warten auf das nächste Bild des Renderers; das bleibt. Weder das Tastenkürzel-Handling (0,5 ms bis zum eigenen Handler) noch eine Pufferung um Esc (nur in Claude-Tabs, ohne Verzögerung der Eingabe) noch die Integration (nichts läuft pro Taste) tragen bei. Die App-Messung lief im Testmodus mit synthetischen Tasten über CDP.
- **Terminal-Backend:** startet jede Shell über die mitgelieferte ConPTY. Lässt sie sich nicht starten (etwa wenn `conpty.dll` oder `OpenConsole.exe` im Paket fehlt), startet es dieselbe Shell über die ConPTY von Windows und bleibt für den Rest der Sitzung dabei; scheitert auch das, gilt dieser Fehler.
- **Abfrage der Terminal-Merkmale:** Die mitgelieferte ConPTY schickt beim Start `ESC[c` (DA1) und startet die Shell erst nach der Antwort, ohne Antwort nach gut 3 Sekunden. In der App antwortet xterm.js, in den Shell-Tests das Testgerüst genauso.
- **Start im leeren Bereich:** Die mitgelieferte ConPTY leert den sichtbaren Bereich beim Start nicht, zeichnet aber ab seiner ersten Zeile und setzt den Cursor danach auch absolut. Darum setzt die Oberfläche vor jedem Start den Cursor oben links in einen leeren Bereich (`startArea` in `history.ts`): nach dem wiederhergestellten Verlauf, nach einem Hinweis vor dem Start und beim Neustart nach dem Ende der Shell. Beim Neustart rutscht das Bisherige samt der Zeile „Prozess beendet“ in den Scrollback; vorher löschte das `ESC[2J` der ConPTY von Windows den sichtbaren Teil.
- **Konsolen-Host:** `OpenConsole.exe` statt `conhost.exe`, wie schon von Prozess-Sonde und Regeln vorgesehen; nach einem `exit` endet er von selbst. Das Aufräumen nach Ticket 15 bleibt für den Rückfall und für den Worker von node-pty.
- **Befehlsvorschau:** geprüft wird mit `Get-Command Set-PSReadLineOption -ParameterName PredictionSource`, das auch im Constrained Language Mode geht. Ein Nutzer kann sie in einem THub-Tab von Hand wieder einschalten; die Integration setzt sie nur beim Start.

**Präzisierungen aus der Umsetzung (Ticket 24, zweite Runde):**
- **Befund:** Auch mit der mitgelieferten ConPTY brauchte beim Nutzer jede Pfeiltaste im Befehlsverlauf rund 1 Sekunde. Das galt in jedem PowerShell-Fenster, auch ausserhalb von THub und in Windows PowerShell 5.1; cmd war flüssig. Ein `Set-PSReadLineOption -HistorySaveStyle SaveNothing` im betroffenen Fenster machte es sofort flüssig, mit demselben Verlauf im Speicher. Die Ursache lag also nicht in THub, sondern beim Verlaufs-Mutex von PSReadLine.
- **Mechanismus** (Quelltext von PSReadLine 2.0.0 und 2.4.5, in beiden gleich):
  - Mit dem Standard `HistorySaveStyle SaveIncrementally` ruft jede Taste, die im Verlauf blättert oder sucht (`PreviousHistory`, `NextHistory`, `HistorySearchBackward`, `ReverseSearchHistory` usw.), zuerst `SaveCurrentLine` auf, das `MaybeReadHistoryFile`.
  - `MaybeReadHistoryFile` wartet mit `WaitOne(1000)` auf den benannten Mutex `PSReadLineHistoryFile_<Hash>` (FNV-1a über den kleingeschriebenen Pfad der Verlaufsdatei). Danach prüft es die Grösse der Datei und liest nur, was andere Sitzungen angehängt haben.
  - Alle PowerShell-Sitzungen mit derselben Verlaufsdatei teilen diesen Mutex, Windows PowerShell 5.1 und PowerShell 7 gleichermassen. Ein Enter schreibt den Befehl unter demselben Mutex, mit `WaitOne(100)`; eine neue Sitzung liest den Verlauf beim ersten Prompt mit `WaitOne(1000)`.
  - Ist der Mutex frei, kostet das alles unter 1 ms.
- **Externe Ursache:** Eine hängengebliebene Windows PowerShell 5.1 im Terminal von IntelliJ hielt den Mutex dauerhaft.
  - Ermittelt per `NtQueryMutant(MutantOwnerInformation)`: Besitzer war ihr Hauptthread, untätig am Prompt.
  - PSReadLine 2.0.0, das Windows PowerShell 5.1 mitbringt, gibt einen verlassenen Mutex nicht frei. Endet ein Prozess, während er den Mutex hält, bekommt die nächste Sitzung ihn mit `AbandonedMutexException`. 2.0.0 versucht es dann erneut, ohne vorher freizugeben, und der Thread besitzt den Mutex danach bis zum Ende seines Prozesses. Behoben ab PSReadLine 2.2.0-beta4; 2.4.5 gibt einen verlassenen Mutex richtig frei.
  - Solange der Mutex gehalten wird, wartet jede Taste im Verlauf bis zum Zeitlimit von 1 s. Ein Enter wartet ebenfalls und schreibt den Befehl nicht in die Datei. PSReadLine 2.4.5 holt das beim nächsten Befehl nach, sobald der Mutex frei ist; endet die Sitzung vorher, fehlt der Befehl. Eine neue Sitzung wartet beim ersten Prompt 1 s und hat danach keinen Verlauf aus der Datei.
  - Nach dem Schliessen der IntelliJ-Sitzung war der Mutex frei und das Blättern überall flüssig.
- **Gemessen** unter blankem node-pty mit der mitgelieferten ConPTY, ohne THub und ohne Integration, mit synthetischem Verlauf in einem Temp-Ordner (nie der echte). Die Zeit reicht von der Taste bis zum letzten Ausgabestück:

  | Fall | Pfeiltaste |
  |---|---|
  | cmd | 0,3 ms |
  | PowerShell 7.7, leerer Verlauf | 2,0 ms |
  | PowerShell 7.7, 9000 Einträge, Mutex frei | 2,9 ms (p95 4,6 ms) |
  | Windows PowerShell 5.1, 9000 Einträge, Mutex frei | 3,6 ms (p95 4,5 ms) |
  | PowerShell 7.7, Mutex von einer Windows PowerShell 5.1 gehalten | 1007 bis 1016 ms |
  | zweite Windows PowerShell 5.1, Mutex gehalten | 590 bis 870 ms |
  | neue PowerShell 7.7, nachdem die haltende Sitzung beendet ist | 2 bis 4 ms (erste Taste 19 ms) |

  - Nachgestellt wurde das so, zweimal mit demselben Ergebnis: Ein Prozess endet, während er den Mutex hält. Eine Windows PowerShell 5.1 blättert einmal und hält ihn ab dann (Besitzer laut `NtQueryMutant`: ihr Hauptthread). Eine PowerShell 7 auf derselben Datei braucht danach rund 1 s pro Pfeiltaste. Endet die Windows PowerShell 5.1, gibt die nächste PowerShell 7 den verlassenen Mutex richtig frei, und alles ist wieder schnell.
  - Verlaufsgrösse, Duplikate und Dateizugriffe sind nicht die Ursache. Mutex, Grösse der Datei und Öffnen kosten je unter 1 ms, auch mit dem Virenscanner, der Dateien namens `ConsoleHost_history.txt` gesondert prüft (Öffnen 0,35 statt 0,06 ms).
- **THub ändert nichts an der Speicherung des Verlaufs.** Die Auswege wurden geprüft und verworfen:
  - `SaveAtExit` überschriebe die Datei beim Beenden mit dem Stand der einen Sitzung: höchstens `MaximumHistoryCount` Einträge, ohne die Befehle anderer Sitzungen. Wird der Prozess beendet, speicherte es gar nichts.
  - `SaveNothing` oder ein eigener Pfad trennten den Verlauf der THub-Tabs von den übrigen Fenstern.
  - Abhilfe ist, die haltende Sitzung zu beenden. Vorbeugend PSReadLine in Windows PowerShell 5.1 aktualisieren (`Install-Module PSReadLine -Scope CurrentUser -Force`, ab 2.2) oder in anderen Terminals PowerShell 7 verwenden. Auch ein Windows-PowerShell-Tab in THub hat PSReadLine 2.0.
- **Prüfen** in einer beliebigen PowerShell. Der Befehl öffnet die Verlaufsdatei nicht. Er nimmt den Mutex nur, wenn er frei ist (wie PSReadLine bei jeder Taste), gibt ihn sofort zurück und zeigt `frei` oder `belegt`:

  ```powershell
  $p = (Get-PSReadLineOption).HistorySavePath.ToLower(); $h = [uint64]2166136261
  foreach ($c in [int[]]$p.ToCharArray()) { foreach ($b in ($c -band 255), ($c -shr 8)) { $h = (($h -bxor $b) * 16777619) % 4294967296 } }
  $m = $null
  if (-not [Threading.Mutex]::TryOpenExisting("PSReadLineHistoryFile_$h", [ref]$m)) { 'frei' }
  else { try { $frei = $m.WaitOne(0) } catch [Threading.AbandonedMutexException] { $frei = $true }; if ($frei) { $m.ReleaseMutex(); 'frei' } else { 'belegt' } }
  ```

  Bleibt es über mehrere Versuche bei `belegt`, hält eine Sitzung den Mutex fest.

### Hook-Empfänger und lokale Schnittstelle

- Ein kleiner HTTP-Server im Hauptprozess, gebunden nur an `127.0.0.1` auf einem zufälligen freien Port. Jede Anfrage muss das Token mitschicken, sonst wird sie mit 403 abgewiesen. Anfragen zu unbekannten Tabs werden ignoriert.
- **Endpunkte:**

| Endpunkt | Von | Inhalt | Antwort |
|---|---|---|---|
| `POST /claude/launch` | Starter, vor dem Start | Tab-Kennung, Fall, angegebene Kennung, aktueller Ordner | Tab-Name, neue Session-Kennung (nur Fall „neu“), Pfad zur Hook-Datei (seit Ticket 38 mit `statusLine`; bis Ticket 54 je nach Einstellung „Verbrauchsbalken anzeigen“ mit oder ohne), seit Ticket 42 Pfad zur MCP-Konfiguration (ausser neben einer verwalteten `managed-mcp.json`), seit Ticket 53 der Konfigurationsordner eines weiteren Claude-Kontos |
| `POST /claude/account` | Starter, vor einem durchgereichten Aufruf mit eigener Session (Ticket 53) | Tab-Kennung, angegebene Kennung, aktueller Ordner | Konfigurationsordner eines weiteren Claude-Kontos, sonst leer; keine Claude-Zuordnung |
| `POST /claude/login-exit` | Anmelde-Tab eines Claude-Kontos (Ticket 53), nach `claude auth login` | Tab-Kennung, Exit-Code | leer; THub holt den Anmeldestand des Kontos neu |
| `POST /claude/started` | Starter, direkt nach dem Start | Tab-Kennung, Prozess-ID von Claude | leer |
| `POST /claude/exit` | Starter, nach dem Ende | Tab-Kennung, Session-Kennung, Exit-Code | leer |
| `POST /hooks/<Ereignis>` | Claude Code (HTTP-Hooks; `SessionStart` über `curl.exe`, siehe unten) | Hook-Nutzdaten | immer sofort leerer Erfolg mit leerem Inhalt; einzige Ausnahme `SessionStart` mit der Anweisung für offene Punkte (siehe „Offene Punkte aus Claudes Antworten“) |
| `POST /claude/statusline` | Claude Code, Befehl `statusLine` der Hook-Datei über `curl.exe` (Ticket 38), Tab in `X-THub-Tab` | JSON der Statuszeile | immer sofort leerer Erfolg mit leerem Inhalt, auch bei unbrauchbarem Inhalt oder unbekanntem Tab; Claude zeigt deshalb keine Statuszeile |
| `POST /mcp` | Claude Code, MCP-Server `thub` aus `claude-mcp.json` (Ticket 42), Tab in `X-THub-Tab` | JSON-RPC (MCP über HTTP, zustandslos) | Aufgaben-Werkzeuge; Einzelheiten in der Spezifikation [„Aufgaben“](aufgaben.md), „Claude-Werkzeuge über die lokale Schnittstelle“ |

- Die **Hook-Datei** erzeugt THub bei jedem Start neu im eigenen Datenordner:
  - Hooks vom Typ `http` auf `/hooks/<Ereignis>`, mit den Kopfzeilen `X-THub-Tab: $THUB_TAB_ID` und `X-THub-Token: $THUB_TOKEN`. Beide Variablen stehen in `allowedEnvVars`. Timeout 2 Sekunden.
  - Registrierte Ereignisse per HTTP: `SessionEnd`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `PermissionRequest`, `Stop`, `StopFailure`, `Notification`, seit Ticket 37 auch `SubagentStart` und `SubagentStop`.
  - **`SessionStart` unterstützt keine HTTP-Hooks** (Claude überspringt sie still). Dafür gibt es einen Befehls-Hook ohne Shell (Exec-Form), der die Nutzdaten mit dem `curl.exe` von Windows an `/hooks/SessionStart` weiterleitet. curl liest Tab-Kennung und Token selbst aus der Umgebung (`--variable %VAR` mit `--expand-header`), mit `--connect-timeout 1 -m 2` und Hook-Timeout 3 Sekunden. Die Ausgabe dieses Hooks liest Claude (curl gibt die Antwort unverändert aus); deshalb ist die Antwort leer, ausser THub gibt Claude bei eingeschalteter Einstellung die Anweisung für offene Punkte als JSON mit `additionalContext` mit. Fehlt `curl.exe`, entfällt der Eintrag; die Zuordnung läuft dann über die Ersatzregel „neue Kennung in einem anderen Ereignis“ (siehe Zustandsautomat).
  - **Statuszeile** (Ticket 38): ein Eintrag `statusLine`, der das JSON der Statuszeile mit `curl.exe` an `/claude/statusline` weiterleitet und nichts ausgibt. Claude kennt dafür keine Exec-Form und führt die Zeichenkette mit Git Bash aus, ohne Git Bash mit PowerShell; Einzelheiten unter „Verbrauchsbalken (Ticket 38)“. Ohne `curl.exe` gibt es keinen Eintrag. Bis Ticket 54 gab es die Hook-Datei zweimal, mit und ohne `statusLine` (für den ausgeschalteten Verbrauchsbalken); seit Ticket 54 nur noch mit.
  - **Freigabe der Aufgaben-Werkzeuge** (Ticket 42): `permissions.allow: ["mcp__thub"]` in der Hook-Datei.
  - Eine geprüfte Vorlage liegt in `spikes/claude-hooks/empfohlene-hook-datei.json`.
- Relevante Felder der Nutzdaten:
  - alle Ereignisse: `session_id`, `cwd` (kann ein 8.3-Kurzpfad sein, wird normalisiert), `transcript_path`;
  - `SessionStart.source`: `startup`, `resume`, `clear` (geprüft), `compact`, `fork` (laut Doku);
  - `SessionEnd.reason`: `prompt_input_exit` (auch nach zweimal `Ctrl+C`), `clear`, `other` (geprüft), `resume`, `logout` (laut Doku);
  - `Notification.notification_type`: `permission_prompt` (kommt erst etwa 6 Sekunden nach der Rückfrage), `idle_prompt` (etwa 60 Sekunden nach `Stop`);
  - `PermissionRequest` kommt sofort, auch bei Rückfragen von `AskUserQuestion`;
  - `Stop.background_tasks` ist immer vorhanden. Endet eine Hintergrund-Aufgabe, schickt Claude ein `UserPromptSubmit` (Prompt beginnt mit `<task-notification>`) und danach wieder `Stop`.
  - Agenten (Ticket 37, Claude Code 2.1.332): Alle Ereignisse aus einem Agenten tragen die `session_id` der Hauptsession, dazu `agent_id` und `agent_type`. `background_tasks` (bei `Stop` und `SubagentStop`) führt laufende Agenten als `type: "subagent"`, `status: "running"`, `id` gleich der `agent_id`. Den Bericht eines Agenten bekommt Claude als `UserPromptSubmit` mit `<agent-message from="<agent_id>">`, eine Meldung über ihn als `<task-notification>` mit `<task-id>` gleich der `agent_id` (`<status>` etwa `completed` oder `killed`).
  - Beispiel-Nutzdaten und alle Befunde: `docs/spikes/claude-hooks.md`, `spikes/claude-hooks/samples/`.
- Der Empfänger antwortet **immer sofort mit einem leeren Erfolg** und gibt nie Entscheidungsfelder zurück. Einzige Ausnahme: Auf `SessionStart` liefert er bei eingeschalteter Einstellung die Anweisung für offene Punkte als zusätzlichen Kontext (siehe „Offene Punkte aus Claudes Antworten“). Darüber hinaus beeinflusst THub Claude nicht.
- Ereignisse werden in der Reihenfolge ihres Eintreffens verarbeitet (`PreToolUse` kommt vor `PermissionRequest`).
- In einem noch nicht vertrauten Ordner laufen keine Hooks, bis der Nutzer den Vertrauensdialog von Claude bestätigt.
- Ist der Empfänger nicht erreichbar, zeigt Claude bei jedem Hook eine Fehlerzeile im Terminal; hängt er, verzögert er jedes Ereignis bis zum Timeout. Deshalb antwortet der Empfänger immer sofort.
- Die globale Claude-Konfiguration (`~/.claude/settings.json`) wird nicht angefasst. Die Hooks gelten nur für Sessions, die über den Ersatz in THub-Terminals gestartet werden. Claude führt `--settings`-Hooks zusätzlich zu denen des Nutzers aus. Weil `--settings` beim Fortsetzen nicht erhalten bleibt, gibt der Starter es bei jedem Aufruf mit.
- Eine zweite Instanz (siehe „App-Verhalten“) startet keinen Server und schreibt keine Hook-Datei.

### Claude-Status: Zustandsautomat pro Tab

Der Kern führt pro Tab eine **Claude-Zuordnung**. Sie besteht aus:
- Session-Kennung (kann fehlen)
- Ordner der Session
- „bestätigt“: per Hook gemeldet, im Gegensatz zu nur vom Starter erwartet
- „hatte Prompt“
- Prozess-ID von Claude
- Zustand

Dazu kommt das Merkmal „fertig, noch nicht angeschaut“. Ein Tab mit Claude-Zuordnung ist ein **Claude-Tab**, auch wenn die Zuordnung noch unbestätigt ist.

| Eingang | Wirkung |
|---|---|
| Start gemeldet, Fall „neu“ | Claude-Tab mit der neu vergebenen Kennung (unbestätigt), Ordner = gemeldeter Ordner, Zustand „ruht“ |
| Start gemeldet, Fall „mit Kennung“ | wie oben, mit der angegebenen Kennung |
| Start gemeldet, Fall „ohne Kennung“ | Claude-Tab ohne Kennung; erst `SessionStart` liefert sie |
| Prozess-ID gemeldet | wird für die Prozess-Regeln gemerkt |
| `SessionStart` (alle Quellen) | Kennung und Ordner (`cwd`, normalisiert) aus dem Ereignis übernehmen, bestätigt; bei neuer Kennung „hatte Prompt“ zurücksetzen; Zustand „ruht“ |
| Ein anderes Ereignis (ausser `SessionEnd`) mit einer anderen `session_id` als der gespeicherten | wird wie `SessionStart` behandelt (Ersatz, falls `SessionStart` nicht ankam), danach normal verarbeitet |
| `UserPromptSubmit` | Zustand „arbeitet“, „hatte Prompt“ setzen, Zeitpunkt merken (für die Prozess-Regeln, siehe unten) |
| `PreToolUse`, `PostToolUse`, `PostToolUseFailure` | Zustand „arbeitet“ (beendet auch „wartet“) |
| `PermissionRequest` | Zustand „wartet auf dich“, sofort |
| `Notification` mit Typ `permission_prompt` oder `elicitation_dialog` | Zustand „wartet auf dich“, aber nur als Rückfallebene: wenn der Tab noch „arbeitet“ und seit dem letzten `PreToolUse` weder `PermissionRequest` noch `PostToolUse` kam. Das Ereignis kommt etwa 6 Sekunden verzögert und darf einen inzwischen weiterarbeitenden oder ruhenden Tab nicht zurücksetzen |
| `Notification` mit Typ `idle_prompt` | keine Änderung |
| Nutzer drückt Esc in einem Claude-Tab, der „arbeitet“ oder „wartet“, und innerhalb von etwa 1,5 Sekunden kommt kein Hook-Ereignis | Zustand „ruht“, ohne „fertig, noch nicht angeschaut“. Nach einer Unterbrechung oder einer abgelehnten Rückfrage schickt Claude kein Ereignis |
| Nutzer drückt Enter oder eine Zifferntaste (die eigentliche Antwort, etwa „1“, „2“, „3“) in einem Claude-Tab, der „wartet“ | Zustand „arbeitet“. Nach einer Bestätigung kommt bis `PostToolUse` kein Ereignis; ein langer bestätigter Befehl bliebe sonst orange |
| Nach dieser Antwort kommt innerhalb von etwa 3 Sekunden weder ein Hook-Ereignis (ausser `Notification`) noch ein neuer Nachfahre des Claude-Prozesses, der nach der Antwort gestartet ist (Prozess-Sonde; Konsolen-Hosts zählen nicht) | Zustand „ruht“, ohne „fertig, noch nicht angeschaut“. So endet eine Ablehnung mit „No“ und Enter, nach der Claude nichts meldet; ein bestätigter langer Befehl bleibt „arbeitet“, weil sein Prozess läuft. Liefert die Sonde nichts Brauchbares (keine Sonde, Prozess-ID von Claude unbekannt oder Claude nicht zu finden), bleibt es bei „arbeitet“, bis ein Hook kommt |
| Pfeiltasten, andere Navigationstasten (Pos1, Ende, Bild auf/ab, Tab) und andere Tasten in einem Claude-Tab, der „wartet“ | keine Änderung: Sie wählen nur in der Rückfrage aus |
| `Stop` | Zustand „ruht“; war der Tab dabei nicht sichtbar (nicht aktiv oder Fenster nicht im Vordergrund), „fertig, noch nicht angeschaut“ setzen |
| `StopFailure` (Ticket 49: die Antwort endete mit einem API-Fehler) | Zustand „ruht“; war der Tab dabei nicht sichtbar, statt „fertig“ den Zustand „Fehler, noch nicht angeschaut“ mit dem API-Fehler (Art und Claudes Text) setzen, siehe „API-Fehler“ unten |
| `SessionEnd` mit Grund `clear` oder `resume` | keine Änderung (ein `SessionStart` mit neuer Kennung folgt) |
| `SessionEnd` mit anderem Grund; Ende-Meldung des Starters; Ende der Shell | Tab wird normales Terminal, Claude-Zuordnung entfällt. Ausnahme: Nach einem von THub gestarteten Fortsetzen ohne vorheriges `SessionStart` entscheidet erst die Ende-Meldung des Starters (ein fehlgeschlagenes Fortsetzen schickt `SessionEnd` mit Grund `other` etwa 1,5 Sekunden vor dem Prozessende) |
| Ende-Meldung **ohne** vorheriges `SessionStart` und mit Exit-Code ≠ 0 nach einem von THub gestarteten Fortsetzen | zusätzlich Hinweis im Terminal „Claude-Session konnte nicht fortgesetzt werden“. Exit-Code ≠ 0 heisst Fehlstart; `/exit` und zweimal `Ctrl+C` enden mit 0. Wie `SessionStart` zählt hier jedes andere Hook-Ereignis ausser `SessionEnd` als Lebenszeichen (etwa ohne `curl.exe`); ein späterer eigener Start von Claude in derselben Shell ist kein Fortsetzen mehr |
| Nach einem von THub abgesetzten Fortsetzen kommt innerhalb von 30 Sekunden keine Start-Meldung des Starters | Tab wird normales Terminal, Claude-Zuordnung entfällt; Claude läuft ohne Erfassung in der Shell weiter (siehe „Wiederherstellen“). Eine spätere Start-Meldung derselben Session stellt die Zuordnung wieder her |
| Tab wird angezeigt bzw. Fenster kommt mit diesem Tab in den Vordergrund | „fertig, noch nicht angeschaut“ und „Fehler, noch nicht angeschaut“ löschen; Hinweise zu diesem Tab verschwinden |
| **THub beendet selbst** (App beenden, Tab schliessen, Windows-Abmeldung oder -Neustart) | Claude-Zuordnung wird **eingefroren**: Ereignisse danach (`SessionEnd`, Ende-Meldung, Ende der Shell) ändern den gespeicherten Zustand und die Liste der geschlossenen Tabs nicht mehr |

**„Prozesse laufen“ (blau):**
- **Technik** (aus dem Spike, `docs/spikes/prozess-sonde.md`): `koffi` in exakt Version 3.3.8 mit **einem asynchronen Aufruf von `NtQuerySystemInformation(SystemProcessInformation)`** pro Abfrage, etwa alle 1,5 Sekunden für alle Tabs zusammen. Kostet rund 7,5 ms auf einem Hilfs-Thread (etwa 0,5 % eines Kerns), unabhängig von der Zahl der Tabs. Es wird kein Prozess gestartet und kein Prozess-Handle geöffnet. Referenzcode: `spikes/prozess-sonde/probes/ntqsi.js`.
  - Installation ohne Build-Werkzeuge: koffi bringt sein Binärmodul als optionales Paket `@koromix/koffi-win32-x64` mit; niemals mit `--omit=optional` installieren.
  - Paket: `build.asarUnpack` um `node_modules/@koromix/koffi-win32-*/**` ergänzen; `koffi` ist in esbuild `external`; `npmRebuild: false` bleibt richtig.
  - Verworfen: `@vscode/windows-process-tree` (braucht Build-Werkzeuge, schneidet nach 1024 Prozessen ab, keine Startzeiten) und PowerShell/CIM (zu viel CPU).
- **Identität:** Ein Prozess ist (Prozess-ID, Startzeit). Eine Eltern-Beziehung zählt nur, wenn das Kind nicht vor dem Eltern-Prozess gestartet ist; Prozess-IDs werden unter Windows wiederverwendet.
- **Innerste Shell:** Wurzel ist die Prozess-ID von node-pty. Bei PowerShell 7, Windows PowerShell und cmd ist das die Shell selbst (auch PowerShell 7 über den WindowsApps-Alias). Bei Git Bash ist die Wurzel der Starter `bin\bash.exe`; die eigentliche Shell ist genau eine Ebene darunter das `bash.exe`-Kind, einmal bestimmt und dann fest. Bis es erscheint, zählt nichts. Tiefere `bash.exe` sind Fork-Kinder von Befehlen und zählen als Nachfahren.
- Ein Prozess zählt erst, wenn er in zwei aufeinanderfolgenden Abfragen vorkommt. Das filtert kurzlebige Prompt-Helfer (posh-git startet pro Prompt ein `git.exe`, der Git-Bash-Prompt eine Kaskade von Forks).
- `conhost.exe` und `OpenConsole.exe` zählen nie. Der ConPTY-Host eines Tabs liegt neben der Shell, nicht darunter; unter Nachfahren mit eigener Konsole kommen sie trotzdem vor.
- **Git Bash, verwaiste MSYS-Programme:** `sleep`, `ssh`, `vim`, `less` usw. verlieren unter Git Bash ihren Eltern-Prozess. Sie zählen trotzdem als Nachfahren, wenn ihr Konsolen-Host der Host des Tabs ist (Abfrage nur für Waisen, etwa 0,15 ms).
- **Normale Tabs:** Jeder Nachfahre der innersten Shell zählt.
- **Claude-Tabs:** Es zählen nur Nachfahren des Claude-Prozesses (Prozess-ID aus der Meldung `started`), die **nach dem letzten `UserPromptSubmit` gestartet** sind, und nur, solange Claude ruht. Dauerhafte Helfer wie MCP-Server zählen also nicht; ein während der Antwort gestarteter Dev-Server, der danach weiterläuft, zählt, bis er endet.
- **WSL-Tabs** zeigen nie „Prozesse laufen“, weil die Linux-Prozesse für Windows unsichtbar sind.
- **Bekannte Grenzen:** Aus der Shell oder von Claude geöffnete GUI-Programme halten den Tab blau, solange sie offen sind. Ein Prompt, der länger als 1,5 Sekunden braucht, kann kurz blau aufblitzen. Vollständig abgekoppelte Prozesse lassen sich keinem Tab zuordnen.

**Angezeigter Status**, mit Vorrang von oben nach unten:
1. pausiert
2. wartet auf dich (orange, pulsierend)
3. arbeitet (violett, animiert)
4. Fehler, noch nicht angeschaut (rot, Ticket 49)
5. fertig, noch nicht angeschaut (grün)
6. Prozesse laufen (blau)
7. nichts

**Hintergrund-Agenten (Ticket 37, vom Nutzer am 2026-11-26 gewählt):**
- Solange in einem Claude-Tab noch ein Agent rechnet, zeigt der Tab „arbeitet“, auch wenn Claude selbst seine Antwort mit `Stop` beendet hat. Grün und der Hinweis „fertig“ kommen erst, wenn alles fertig ist.
- Hintergrund-Befehle bleiben bei „Prozesse laufen“ (blau).
- Grundlage sind die Hook-Ereignisse zu Agenten (`SubagentStart`, `SubagentStop`). Ereignisse aus einem Agenten ändern die Claude-Zuordnung nie. Die genauen Regeln und Fristen ergeben sich aus einer Messung in Ticket 37.
- Verworfen: ein eigener Zustand für Hintergrund-Arbeit; der blaue Punkt mit grün nach der Antwort.

**Präzisierungen aus der Umsetzung (Ticket 37)** (Messung mit Claude Code 2.1.332: `docs/spikes/claude-hooks.md`, „Agenten (Ticket 37)“):
- **Was der Kern pro Claude-Tab führt,** neben dem Zustand von Claude selbst (ruht, arbeitet, wartet), nur zur Laufzeit und nie gespeichert:
  - die laufenden Agenten (`agent_id`);
  - beendete Agenten im Hintergrund, über die Claude noch eine Meldung bekommen kann;
  - den Agenten mit einer offenen Rückfrage;
  - „fertig steht aus“: `Stop` kam, während noch Agenten liefen.
- **Angezeigt** wird „wartet“, wenn Claude oder ein Agent fragt; „arbeitet“, wenn Claude arbeitet, ein Agent läuft oder eine Meldung über einen Agenten aussteht; sonst wie bisher. Der Vorrang bleibt. Dasselbe gilt für die Rückfrage beim Schliessen eines Tabs und für den Status einer Gruppe.

| Eingang | Wirkung |
|---|---|
| `SubagentStart` | Agent kommt in die Liste (auch ein wieder aufgenommener) |
| `SubagentStop` eines Agenten aus der Liste | Agent fällt heraus. Steht er dabei in `background_tasks` (Hintergrund), steht noch eine Meldung über ihn aus |
| `SubagentStop` ohne bekannten Agenten | keine Änderung. Claude Code meldet nach jedem `Stop` eigene Helfer ohne `SubagentStart` und mit leerem `agent_type` |
| `PermissionRequest` aus einem Agenten | „wartet auf dich“ (Hinweis „wartet“ wie bisher); die verspätete `Notification` zur Rückfrage greift nicht mehr |
| ein anderes Ereignis des fragenden Agenten; Enter oder Ziffer im Terminal | die Rückfrage des Agenten ist beantwortet |
| andere Ereignisse mit `agent_id` (Werkzeuge, `Notification`) | keine Änderung an Claude selbst; sie beenden auch die Wartezeiten nach Esc und nach einer Antwort nicht |
| `UserPromptSubmit` mit `<task-notification>` über einen Agenten | wie bisher „arbeitet“; der Agent ist vorbei (läuft nicht mehr, keine Meldung mehr ausstehend), auch nach dem Stoppen ohne `SubagentStop` |
| `UserPromptSubmit` (jedes) | „fertig steht aus“ entfällt: Das nächste `Stop` entscheidet |
| `Stop`, `StopFailure` | Claude ruht. Die laufenden Agenten sind genau die aus `background_tasks` (fehlt die Liste, bleiben sie; `StopFailure` hat nie eine). Läuft noch einer, steht eine Meldung aus oder fragt ein Agent: kein grün bzw. rot, kein Hinweis, „fertig steht aus“ (nach `StopFailure` mit dem API-Fehler, Ticket 49). Sonst wie bisher |
| Claude ruht, kein Agent läuft oder fragt, aber eine Meldung über einen Agenten steht aus | Frist von 3 Sekunden (`AGENT_REPORT_QUIET_MS`), so lange „arbeitet“. Kommt bis dahin nichts, ruht der Tab; stand „fertig“ aus, wird er grün mit Hinweis, falls nicht sichtbar. Jedes Ereignis, mit dem Claude weiterarbeitet, beendet die Frist |
| ein Agent-Ereignis lässt alles ruhen, und „fertig“ stand aus | jetzt fertig (grün und Hinweis, falls nicht sichtbar), etwa ohne `background_tasks` |
| Esc | wie bisher nur für Claude selbst und für die Rückfrage eines Agenten; ruht Claude und fragt kein Agent, startet keine Wartezeit. Nach der Wartezeit entfällt auch „fertig steht aus“ |
| `SessionStart` mit Quelle `startup` | ohne Agenten |
| `SessionStart` mit anderer Quelle (etwa `/clear`), `SessionEnd` mit Grund `clear` oder `resume` | die Agenten bleiben: Sie rechnen weiter und melden sich in der neuen Session; „fertig steht aus“ entfällt |
| Ende von Claude (`SessionEnd` mit anderem Grund, Ende-Meldung), Ende der Shell, neuer Start, Pausieren, Schliessen, Einfrieren | mit der Claude-Zuordnung bzw. dem Laufzeit-Zustand entfallen auch Agenten und Frist |

- **Warum die Frist nach `Stop` und nicht nach `SubagentStop`:** Den Bericht eines Agenten bekommt Claude 0,4 bis 0,8 s **vor** dessen `SubagentStop`. Weitere Meldungen (ein wartender Bericht, eine Zwischenmeldung, wenn der Agent eigene Hintergrund-Arbeit hinterlässt) kamen 0,3 bis 0,6 s **nach** Claudes `Stop`. Ohne die Frist käme „fertig“ dann zweimal. Kommt `<task-notification>` über alle ausstehenden Agenten vor `Stop`, entfällt die Frist.
- **Verzögerung:** Nach dem Ende eines Agenten im Hintergrund kommt grün in der Regel 3 Sekunden nach Claudes letztem `Stop`.
- Agenten laufen in Claude Code 2.1.332 standardmässig im Hintergrund. Einen Agenten im Vordergrund gab es in der Messung nicht; er steht bei `SubagentStop` nach der Annahme nicht in `background_tasks` und hält den Tab dann wie bisher nur bis Claudes `Stop` violett.
- **Bekannte Grenze:** Endet ein Agent ohne `SubagentStop` und ohne Meldung an Claude (ungeprüft: Esc während eines Agenten im Vordergrund), bleibt der Tab bis zum nächsten `Stop` violett.

**Präzisierungen aus der Umsetzung (Ticket 13):**
- Antworten des Terminals, die über denselben Weg wie Tasten kommen (Fokus-Meldungen, Maus, Cursor-Position, Geräteattribute, OSC- und DCS-Antworten), sind keine Eingabe des Nutzers; Claude Code schaltet etwa Fokus-Meldungen ein. Esc ist genau die Taste Esc allein; eine Antwort ist genau Enter oder eine einzelne Ziffer.
- Die Wartezeiten nach Esc und nach einer Antwort beendet jedes Hook-Ereignis ausser `Notification`: Benachrichtigungen kommen verzögert (Rückfrage nach etwa 6 Sekunden) und zeigen nicht, dass Claude weitermacht.
- Für die Wartezeit nach einer Antwort zählt nur eine Abfrage der Sonde, die nach der Antwort angefordert wurde; ein dabei gesehener neuer Prozess genügt, auch wenn er bei der nächsten Abfrage schon beendet ist. Läuft beim Ablauf der Wartezeit gerade eine Abfrage, entscheidet ihr Ergebnis mit.
- Bis der Renderer zum ersten Mal meldet, ob das Fenster im Vordergrund ist, gilt es als im Hintergrund.
- Mit der Claude-Zuordnung entfallen auch Zustand und „fertig, noch nicht angeschaut“. Ein neuer Start von Claude beginnt bei „ruht“. Der Zeitpunkt des letzten Prompts bleibt bei einer neuen Session (`/clear`) stehen, weil der Claude-Prozess derselbe bleibt.
- Verwaiste MSYS-Programme zählen nur in normalen Git-Bash-Tabs; in Claude-Tabs zählen allein die Nachfahren des Claude-Prozesses.

**API-Fehler (Ticket 49, vom Nutzer am 2026-12-01 bestätigt):**
- Endet eine Antwort mit einem API-Fehler, meldet THub nicht „fertig“, sondern **„Fehler“**: am Tab ein roter Punkt statt des grünen, dazu ein rot markierter Hinweis „API-Fehler · <Tab>“ mit einem Text zur Art. Gemeint sind alle API-Fehler, die eine Antwort beenden: Verbindungsabbruch, Überlastung, Limit, Anmeldung und andere.
- Er kommt unter denselben Bedingungen wie „fertig“: nur für einen Tab, der gerade nicht sichtbar ist, und den Hinweis nur bei eingeschalteten „Hinweisen im Fenster“. Keine Windows-Benachrichtigung.
- Der Hinweis bleibt wie „wartet“ stehen, ohne Countdown, bis der Tab angezeigt wird, `×` ihn schliesst, der Tab geschlossen wird oder Claude dort wieder arbeitet (`UserPromptSubmit`). Ein Klick darauf zeigt den Tab.
- Der rote Punkt verschwindet wie der grüne beim Anzeigen des Tabs, auch beim Klick auf den Hinweis; `×` lässt ihn stehen. Arbeitet Claude wieder, gilt der Fehler als überholt.
- Verworfen: Windows-Benachrichtigungen für Claude-Fehler; die abgebrochene Antwort selbst wiederholen.

**Präzisierungen aus der Umsetzung (Ticket 49)** (Messung mit Claude Code 2.1.335 gegen einen nachgemachten API-Server: `docs/spikes/claude-hooks.md`, „API-Fehler (Ticket 49)“):
- **Erkannt wird über `StopFailure`.** Claude schickt es statt `Stop` in jedem gemessenen Fall, sobald es aufgibt, mit `error` und `last_assistant_message` (Claudes Fehlertext, wie im Terminal). Ein Feld in `Stop` oder die Ausgabe des Terminals braucht es nicht.
- **Art des Fehlers** (`ClaudeErrorKind`): `error` sagt sie bei `rate_limit` (Limit), `authentication_failed` und `oauth_org_not_allowed` (Anmeldung) und `overloaded` (Überlastung). Verbindungsabbruch, 500 und 529 melden alle `server_error`; dann entscheidet Claudes Text: „Connection lost/dropped/… lost“, `ECONNRESET` und Ähnliches → Verbindungsabbruch; „529“, „Overloaded“ → Überlastung; „429“, „rate limit“, „hit your limit“ → Limit; „401“, „Invalid API key“, „/login“ → Anmeldung; sonst „Sonstiges“, und der Hinweis zeigt Claudes Text ohne „API Error:“.
- **Texte:** Verbindungsabbruch mitten in der Antwort „Verbindung während der Antwort verloren. Die Antwort ist eventuell unvollständig.“, davor „Verbindung zur API verloren, bevor eine Antwort kam. Die Nachricht nochmals senden.“; Überlastung „Die API ist überlastet. Die Nachricht später nochmals senden.“; Limit „Ein Limit ist erreicht. Die Nachricht nochmals senden, sobald es zurückgesetzt ist.“ (Claude macht nicht von selbst weiter); Anmeldung, mit Abo wie mit API-Schlüssel („Invalid API key · Fix external API key“), „Die Anmeldung ist abgelaufen oder der API-Schlüssel ungültig. Mit /login neu anmelden oder den API-Schlüssel prüfen.“ Darunter wie bei „wartet“ und „fertig“ „Zum Tab wechseln →“. Tooltip am Tab: „API-Fehler: <Grund>“, der Grund ohne Punkt am Ende, etwa „API-Fehler: Die API ist überlastet“; bei einem anderen Fehler Claudes Text ohne „API Error:“, auf 120 Zeichen gekürzt (mit „…“).
- **Wiederholungen:** Bei 500, 529, 429, 401 und einem Abbruch, bevor ein Inhaltsblock fertig war, versucht Claude es selbst erneut, standardmässig zehnmal über rund 3 Minuten; so lange zeigt der Tab „arbeitet“. Gelingt eine Wiederholung, kommt `Stop` und kein Fehler. Einen Abbruch mitten in der Antwort (ein Block war schon da) wiederholt Claude nicht; `StopFailure` kommt sofort.
- **Agenten:** `StopFailure` hat kein `background_tasks`; die Agenten bleiben, und der Fehler wartet wie „fertig“, bis keiner mehr läuft und keine Meldung über einen aussteht. Wie gemessen bekommt Claude danach die Meldung über den Agenten (`UserPromptSubmit` mit `<task-notification>`) und arbeitet weiter; dann entscheidet das nächste Ende, und der Fehler ist überholt.
- **Platz:** Der Fehler-Hinweis teilt sich den Platz pro Tab mit „wartet“ und „fertig“ und ersetzt den „fertig“-Hinweis dieses Turns. Offene Punkte gibt es nach `StopFailure` nicht.
- **Gruppen-Tab** (Regeln aus Ticket 40): Hat der gewählte Tab den Fehler, zeigt der Gruppen-Tab den roten Punkt, im Tooltip mit der Art. Hat ein anderer ihn, trägt der Pfeil einen roten Punkt: orange geht vor rot, rot vor grün.
- **Laufzeit:** Der Fehler wird wie „fertig“ nicht gespeichert; nach einem Neustart ist er weg.

**Hinweise im Fenster:**
- Der Kern löst einen Hinweis aus, wenn ein nicht sichtbarer Tab in „wartet auf dich“ wechselt oder fertig wird. Pro Tab gibt es höchstens einen solchen Hinweis; ein neuer ersetzt den alten. Offene Punkte (siehe unten) haben einen eigenen Platz. Hinweise verschiedener Tabs stehen gleichzeitig übereinander; wird ein Tab angezeigt (auf welchem Weg auch immer), verschwindet nur dessen Hinweis.
- „Fertig“ verschwindet nach etwa 6 Sekunden, in denen das Fenster sichtbar ist (bis Ticket 33: Vordergrundzeit), oder beim Anzeigen des Tabs.
- „Wartet“ verschwindet beim Anzeigen des Tabs oder wenn der Tab wieder arbeitet.
- Der Fehler-Hinweis (`claudeError`, Ticket 49) erscheint statt „fertig“, wenn die Antwort mit einem API-Fehler endete, rot markiert wie der Fehler beim Wachhalten und ohne Countdown. Er verschwindet wie „wartet“ beim Anzeigen des Tabs oder wenn Claude dort wieder arbeitet, ausserdem mit `×` und mit dem Tab.
- Hinweise nehmen dem Terminal nie den Fokus.
- Sind Hinweise in den Einstellungen abgeschaltet, löst der Kern keine aus. Die Status-Symbole bleiben.
- Mit der Fernsteuerung (Ticket 69, [Spezifikation](fernsteuerung.md), „Hinweise“) zeigen auch die verbundenen Rechner die Hinweise eines Rechners, mit seinem Namen vor dem Tab, im selben Stapel wie die eigenen. Der Kern löst „wartet“, „fertig“ und den API-Fehler aus, sobald eine verbundene Seite sie will, und jede Seite zeigt sie nach ihrer eigenen Einstellung; abgeschaltet heisst also nur noch „auf diesem Rechner nicht“. Wegklicken, Anschauen und Ablaufen gelten für alle Seiten; der Countdown läuft, solange eine Seite, die den Hinweis zeigt, sichtbar ist, und hält an, solange auf irgendeiner die Maus auf ihm steht. Die Lage über der Eingabe richtet sich nach dem gerade gezeigten Terminal, auch dem eines entfernten Rechners.

**Präzisierungen aus der Umsetzung (Ticket 14):**
- Ein „wartet“-Hinweis entsteht nur beim Wechsel in „wartet auf dich“; die verspätete Benachrichtigung zur selben Rückfrage löst keinen neuen aus. Wurde der Tab angezeigt und wartet Claude weiter, kommt beim Wegwechseln kein neuer.
- „Wartet“ verschwindet, sobald der Tab nicht mehr wartet, auf jedem Weg: Hook-Ereignis, Antwort im Terminal, Esc, Ende von Claude oder der Shell.
- Das × nimmt nur den Hinweis weg; „fertig, noch nicht angeschaut“ und „wartet“ bleiben am Tab. Ein geschlossener Tab nimmt seinen Hinweis mit.
- Der Countdown von „fertig“ hält auch an, solange die Maus auf dem Hinweis steht (wie im Prototyp). Wird „fertig“ erneut ausgelöst, beginnt er von vorn.
- Beim Ausschalten der Einstellung verschwinden auch die Hinweise, die gerade stehen.
- Die Spalte der Hinweise beginnt unter der Titelleiste und überdeckt deren Zieh-Fläche nie; reicht der Platz nicht, scrollt sie. Die Karten sind deckend (kein Mica), auch beim Überfahren.

**Lage über der Eingabe (Ticket 32, vom Nutzer am 2026-11-23 gewählt):**
- Der Stapel verdeckt nie die Eingabe im sichtbaren Tab, also die Zeilen von ihrem Anfang bis zur Zeile mit dem Cursor von xterm.js. Er liegt unter der Eingabe, wenn der ganze Stapel dort Platz hat (der bisherige Platz), sonst über der Eingabe, wenn er dort ganz Platz hat, sonst im grösseren der beiden Bänder (scrollbar). Wie weit der Text nach rechts reicht, zählt nicht; so liegt der Stapel in einem Claude-Tab ruhig über dem Eingabefeld und springt beim Tippen nicht.
- Anfang der Eingabe: die erste nicht umbrochene Zeile (`isWrapped`) ab der Cursorzeile aufwärts; liegt in höchstens halber Terminalhöhe darüber eine Zeile nur aus Rahmenzeichen über mindestens die halbe Breite (Claudes Linie über dem Eingabefeld), gilt die nächste solche Zeile.
- Steht die Eingabe nicht im Bild (nach oben gescrollt), liegt der Stapel wie bisher. Er bewegt sich erst, wenn die neue Lage kurz unverändert war (kein Zucken beim Neuzeichnen von Claude), gleitet mit 180 ms an den neuen Platz und bleibt stehen, solange die Maus auf einer Karte steht. Gilt für alle Hinweise.
- Verworfen: erst ausweichen, wenn der Text in den Bereich der Karte reicht (springt beim Tippen); beim Tippen durchsichtig (offene Punkte verschwinden beim Beantworten); Terminal verkleinern (ändert die Grösse der Shell).

**Präzisierungen aus der Umsetzung (Ticket 32):**
- **Cursor von Claude Code** (belegt durch lesendes Durchsuchen des installierten Claude Code 2.1.330): Sein Ink-Renderer kennt eine Cursor-Deklaration. Eine Komponente meldet ihren Knoten und die Lage darin; nach jedem Bild setzt der Renderer den echten Terminal-Cursor dorthin (im Vollbild-Modus absolut, sonst relativ). Das Eingabefeld des Prompts meldet die Stelle, an der getippt wird, solange es den Fokus hat; ebenso Suchfelder, Auswahllisten (Rückfragen) und „Enter y/n“. Gesetzt wird der Cursor immer, sichtbar ist er nur mit der Option `nativeCursor`. Die Cursorzeile von xterm.js liegt in einem Claude-Tab also im Eingabefeld.
- **Zeichen der Linie:** Claude zeichnet das Eingabefeld mit `borderStyle: "round"` ohne linken und rechten Rand. Darüber und darunter steht also je eine volle Linie aus `─` (U+2500), ohne Ecken. Erkannt wird jede Zeile, die ohne Leerzeichen nur aus Zeichen des Blocks „Box Drawing“ (U+2500 bis U+257F) besteht und mindestens die halbe Breite einnimmt; das trifft auch die obere Zeile eines alten Rahmens `╭──╮`. Die Linie unter dem Eingabefeld und die Statuszeile sollten frei bleiben, weil der Stapel ganz über dem Anfang der Eingabe oder ganz unter der Cursorzeile steht; unter der Cursorzeile verdeckte er sie aber, wenn eine Karte dort Platz hatte (behoben in Ticket 35, siehe unten).
- **Umbrochene Zeilen:** ConPTY reicht in cmd das Umbrechen an xterm.js durch (`isWrapped`), für einen langen getippten Befehl ebenso wie für einen Prompt, der selbst über zwei Zeilen geht (langer Pfad). Die Eingabe beginnt dann in der ersten Zeile des Prompts.
- **Abstände:** Zur Eingabe bleibt eine halbe Zeile (seit Ticket 35 derselbe Abstand wie zum rechten Fensterrand, siehe unten), zur Titelleiste 10 px und zum unteren Fensterrand 18 px wie bisher. Passt der Stapel in keines der beiden Bänder, endet die scrollbare Spalte auf der Seite der Eingabe genau an ihr, damit gescrollte Karten sie nicht streifen.
- **Masse:** Die Zeilenhöhe ist die Höhe des Terminal-Elements von xterm.js geteilt durch die Zahl der Zeilen; dessen Oberkante ist die Oberkante der ersten sichtbaren Zeile. Die Cursorzeile ist der Cursor im Puffer abzüglich der Scroll-Position.
- **Ruhe:** Ausgewertet wird höchstens einmal pro Bild. Der Stapel übernimmt eine neue Lage erst, wenn sie 100 ms unverändert war; kehrt die Lage vorher zur angezeigten zurück (Claude setzt den Cursor beim Neuzeichnen kurz woanders hin), bewegt er sich gar nicht. Steht noch keine Karte, gilt die neue Lage sofort: Der erste Hinweis erscheint gleich am richtigen Platz und gleitet dort herein. Ohne Karten misst die Oberfläche nichts.
- **Bewegung:** Die Spalte gleitet mit 180 ms und der Ease aus dem Design; bei reduzierter Bewegung springt sie.
- **Maus:** Der Stapel steht still, solange die Maus auf einer Karte steht. Die Lücke zwischen zwei Karten gehört dem Terminal; dort darf der Stapel nachrücken. Verschwindet die Karte unter der Maus, hält nichts mehr.
- **Verstecktes Fenster:** Ist das Fenster nicht sichtbar, ruft der Browser keine Bilder ab; dann wird stattdessen über einen Zeitgeber ausgewertet, damit der Stapel beim Zurückkehren schon richtig steht.

**Abstand und Claude-Tabs (Ticket 35, nach der Rückmeldung des Nutzers am 2026-11-25):**
- Zwischen der untersten Karte und der Eingabe bleibt derselbe Abstand wie zum rechten Fensterrand (18 px). Gemessen wird zur sichtbaren Oberkante der Eingabe: in einem Claude-Tab zur Linie über dem Eingabefeld, sonst zur Oberkante der ersten Eingabezeile. Steht der Stapel unter der Eingabe, gilt derselbe Abstand nach unten. Das ersetzt die halbe Zeile aus Ticket 32.
- Nicht leere Zeilen unter der Cursorzeile bleiben bis zur letzten nicht leeren Zeile im Bild frei: Claudes untere Linie, die Statuszeile, der Modus und die Vorschläge beim Tippen. Unter der Eingabe steht der Stapel nur, wenn er unter diesen Zeilen ganz Platz hat.
- Der Stapel bleibt in seinem Band, solange er dort ganz Platz hat und nichts davon verdeckt.

**Präzisierungen aus der Umsetzung (Ticket 35):**
- **Aufbau in Claude Code 2.1.332** (aufgezeichnet: das installierte Claude Code in einem eigenen Pseudoterminal, mit eigener Konfiguration und nachgebildeter Statuszeile, ohne abgeschickten Prompt):
  - Standard ist der Vollbild-Modus auf dem alternativen Bildschirm (abschaltbar mit `CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN`). Eingabefeld, Statuszeile und Modus sind unten verankert, von unten: Modus („⏵⏵ … mode on“), Statuszeile, Linie, Eingabe, Linie. Wird die Statuszeile höher, rückt das Eingabefeld nach oben, wird sie niedriger, rückt es nach unten.
  - Ohne Vollbild steht das Eingabefeld nach der bisherigen Ausgabe. Die Statuszeile wächst nach unten; schrumpft sie, bleiben darunter leere Zeilen.
  - Die Vorschlagsliste beim Tippen von `/` steht im Vollbild über dem Eingabefeld, ohne Vollbild darunter.
  - Rechts über der Linie steht zeitweise ein Hinweis von Claude (etwa „◐ medium · /effort“ oder „ctrl+g to edit in Notepad“).
  - Beim Neuzeichnen überschreibt Claude Altes teils mit Leerzeichen; Zeilen nur aus Leerzeichen zählen als leer.
- **Cursor und Linie in der echten Darstellung:** In allen 633 aufgezeichneten Bildern mit Eingabefeld (326 im Vollbild, 307 ohne) stand der Cursor zwischen den beiden Linien, und `findInput` erkannte die Linie darüber: beim Tippen, bei umbrochener und mehrzeiliger (eingefügter) Eingabe, beim Bewegen im Text und bei offener Vorschlagsliste.
- **Ursache des Springens (belegt):** Unter der Cursorzeile stehen die untere Linie, die Statuszeile und der Modus. Ticket 32 stellte den Stapel unter die Eingabe, sobald er unter der Cursorzeile Platz hatte, und verdeckte damit die Statuszeile. In der App mit echtem Claude Code im Vollbild (Schrift 14, Zeile 16 px, Fenster 1219 × 770 CSS-Pixel, eine Karte von 117 px) stand der Stapel bei sechs Zeilen Statuszeile unter der Eingabe auf der Statuszeile, bei zwei bis fünf Zeilen über der Eingabe; jeder Wechsel zwischen fünf und sechs Zeilen liess ihn springen. Ebenso wechselte er mit der Zahl der Karten. Andere Ursachen fanden sich in den Aufzeichnungen nicht: kein Bild ohne erkannte Linie, kein Cursor ausserhalb des Eingabefelds.
- **Abstand gemessen:** Mit der halben Zeile aus Ticket 32 lag die Karte 14 px über Claudes Linie, zum rechten Rand 18 px. Die Linie `─` beginnt bei 39 bis 46 % der Zeilenhöhe (DOM-Renderer von xterm.js, Cascadia Mono, Schrift 11 bis 24, Skalierung 100, 150 und 200 %). Gerechnet wird mit 43 % (`RULE_TOP`), höchstens 0,7 px daneben. In der App gemessen: Karte–Linie 17,8 px (bis zum obersten, halb deckenden Pixel der Linie), Karte–Prompt-Zeile in cmd 18,0 px, Karte–rechter Rand 18,0 px.
- **Ein Wert für alle drei Abstände:** `--toast-edge` (tokens.css, 18 px) setzt den Innenabstand rechts und unten von `.toasts`; die Oberfläche liest ihn und hält ihn zur Eingabe.
- **Bänder:** Über der Eingabe reicht das Band von der Titelleiste bis 18 px über die sichtbare Oberkante der Eingabe. Unter der Eingabe beginnt es 18 px unter der letzten nicht leeren Zeile im Bild (mindestens der Cursorzeile) und reicht bis zum unteren Fensterrand. Auf der Seite der Eingabe endet die Spalte genau an der Oberkante der Eingabe bzw. an der letzten geschützten Zeile.
- **Kein Springen:** Zuerst gilt das Band, in dem der Stapel gerade steht, solange er dort ganz Platz hat. Kommt die erste Karte oder stand der Stapel frei, gilt die Reihenfolge unten, oben, grösseres Band. Im Band folgt der Stapel der Eingabe: Rückt Claudes Eingabefeld im Vollbild mit der Statuszeile hoch oder runter, gleitet er mit; ohne Vollbild bleibt er stehen.
- **Grenzen:** Claudes Vorschlagsliste im Vollbild und der zeitweise Hinweis rechts über der Linie stehen über der Eingabe; der Stapel kann sie teilweise verdecken. Wie Claude beim Arbeiten (Spinner, gestreamte Antwort) zeichnet, liess sich ohne abgeschickten Prompt nicht aufzeichnen; das bleibt in der Abnahme von Hand.

**Countdown, solange das Fenster sichtbar ist (Ticket 33, vom Nutzer am 2026-11-23 entschieden):**
- Der Countdown von „fertig“ läuft, solange das Fenster sichtbar ist und die Maus nicht auf der Karte steht; der Fokus spielt dafür keine Rolle mehr. Nicht sichtbar heisst: minimiert, versteckt, von anderen Fenstern ganz verdeckt oder Bildschirm gesperrt. Bis zur ersten Meldung gilt das Fenster als nicht sichtbar.
- Ob ein Tab als angeschaut gilt und ob ein Hinweis überhaupt erscheint, hängt weiter am Vordergrund. Mit der Fernsteuerung (Tickets 61 und 67, [Spezifikation](fernsteuerung.md), „Hinweise“ → „Angeschaut“) zählt der Vordergrund der Seite, die steuert: Steuert ein Gast, gilt ein Tab als angeschaut, wenn dessen Fenster im Vordergrund ist und diesen Rechner zeigt, nicht wenn ihn der zuschauende eigene Rechner zeigt.
- Bekannte Grenze: Ein nur teilweise verdecktes Fenster gilt als sichtbar, auch wenn gerade die Hinweise verdeckt sind.

**Präzisierungen aus der Umsetzung (Ticket 33):**
- **Meldung:** Der Renderer meldet `document.visibilityState` beim Laden und bei jedem `visibilitychange` als eigenen Befehl `windowVisible`, neben `windowForeground`. Der Kern führt beides getrennt: Der Vordergrund entscheidet, was als angeschaut gilt, die Sichtbarkeit nur über den Countdown. `running` im Countdown des Schnappschusses folgt der Sichtbarkeit und der Maus, nie dem Fokus. Bis zur ersten Meldung läuft kein Countdown, auch wenn der Fokus schon gemeldet ist.
- **Was Chromium unter Windows als nicht sichtbar meldet** (Electron 45.4.1 mit Chromium 156.0.8078.100; die Erkennung verdeckter Fenster `CalculateNativeWinOcclusion` ist dort standardmässig an):
  - minimiert oder versteckt: Seite `hidden` (in der App geprüft: Testfenster ohne Aktivierung minimiert);
  - ganz verdeckt: Chromium zieht die Fläche aller sichtbaren, ganz undurchsichtigen Fenster darüber von der Fläche des Bildschirms ab; bleibt vom Fenster nichts übrig, gilt es als verdeckt, und Electron setzt die Seite auf `hidden`. In der App geprüft am Testfenster ausserhalb des Bildschirms, das dieselbe Rechnung als verdeckt ergibt; das Verdecken durch andere Fenster wird von Hand abgenommen;
  - auf einem anderen virtuellen Desktop: ebenfalls verdeckt;
  - gesperrter Bildschirm: Chromium meldet ihn selbst. Bei der Windows-Meldung „Sitzung gesperrt“ markiert es alle nicht minimierten Fenster als verdeckt und rechnet bis zum Entsperren jedes Ergebnis als verdeckt; danach rechnet es neu. Ein eigener Weg über `powerMonitor` (`lock-screen`, `unlock-screen`) ist deshalb nicht nötig und nicht gebaut;
  - ausgeschalteter Bildschirm (Energiesparen): Chromium markiert die Fenster ebenso als verdeckt, sobald Windows meldet, dass der Bildschirm aus ist.
  - Belegt im Quelltext von Chromium 156.0.8078.100: `ui/aura/native_window_occlusion_tracker_win.cc` (Sperren, Bildschirm aus, minimiert, virtuelle Desktops, Rechnung der verdeckten Fläche), `ui/base/ui_base_features.cc` (`kCalculateNativeWinOcclusion` standardmässig an), `ui/views/widget/desktop_aura/desktop_window_tree_host_win.cc` (minimiert versteckt das Fenster). Die Doku von Electron 45 nennt die Verdeckung nur für macOS; unter Windows wirkt sie trotzdem, wie das Testfenster zeigt.
- **Grenzen:** Ein halb durchsichtiges Fenster verdeckt nicht; der Countdown läuft dann weiter. Solange die Fensterauswahl von `Alt+Tab` oder die Vorschaubilder der Taskleiste offen sind, gelten alle Fenster als sichtbar. Mit der Chromium-Option `--disable-features=CalculateNativeWinOcclusion` (nur für Prüfungen, siehe `docs/entwicklung.md`) zählen nur Minimieren und Verstecken; Verdecken, Sperren und ein ausgeschalteter Bildschirm halten den Countdown dann nicht an.

### Offene Punkte aus Claudes Antworten

- **Anweisung:** Bei eingeschalteter Einstellung antwortet THub auf `/hooks/SessionStart` mit `{"hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":"…"}}`. Wortlaut des Kontexts: „Hinweis von THub: Nur wenn du für den nächsten Schritt eine Entscheidung, Antwort oder Handlung des Nutzers brauchst, die du nicht selbst treffen oder erledigen kannst, schreibe sie am Ende der Antwort unter der Überschrift ‚Offene Punkte‘ als kurze Aufzählung, ein Punkt pro Zeile. Das ist die Ausnahme: Die meisten Antworten haben keine offenen Punkte, dann lass den Abschnitt weg. Keine Angebote für weitere Arbeit, keine Vorschläge, keine Zusammenfassung und nichts erfinden, nur um den Abschnitt zu füllen.“ Weil `SessionStart` auch bei Fortsetzen, `/clear` und Kompaktieren kommt, gilt die Anweisung in jeder Session. Sind Hooks gesperrt, entfällt das Feature.
- **Erkennung** beim Ereignis `Stop` im Feld `last_assistant_message`: eine Überschrift (Markdown-Überschrift, fette Zeile oder Zeile mit Doppelpunkt) „Offene Punkte“, „Offene Fragen“, „Noch offen“, „Fragen an dich“, „Zu klären“, „Open points“ oder „Open questions“, mit den Aufzählungspunkten darunter. Nur dieser ausdrückliche Abschnitt zählt: Eine Überschrift ohne Aufzählung darunter ergibt keinen Hinweis, und eine Frage am Ende einer Antwort ohne Abschnitt (etwa ein Angebot wie „Soll ich auch noch …?“) ist kein offener Punkt. Inhalt von Code-Blöcken zählt nie.
- **Hinweis:** unten rechts mit Tab-Name, „Offene Punkte (n)“ und höchstens vier Punkten (je höchstens zwei Zeilen, darunter „+ k weitere“). Ein Klick springt in den Tab und schliesst den Hinweis; × schliesst ihn ohne Sprung. Das blosse Anzeigen des Tabs lässt ihn stehen, und er erscheint auch für den sichtbaren Tab. Pro Tab höchstens einer; eine neue Antwort mit offenen Punkten ersetzt ihn, eine ohne lässt ihn stehen; er ersetzt den „Fertig“-Hinweis desselben Tabs.
- **Gespeichert:** Nicht geschlossene Hinweise stehen pro Tab im Zustand und erscheinen nach einem Neustart wieder; mit einem geschlossenen Tab verschwindet auch sein Hinweis.
- **Einstellung** „Offene Punkte aus Claudes Antworten anzeigen“ im Abschnitt „Hinweise“, Standard: an. Ausgeschaltet entfallen Hinweis und Anweisung.

**Präzisierungen aus der Umsetzung (Ticket 22):**
- Die Antwort auf `SessionStart` ist JSON nur aus ASCII-Zeichen (alles andere als `\uXXXX`), damit sie über die Ausgabe von `curl.exe` unabhängig von jeder Zeichenkodierung unverändert ankommt. Sie kommt für jeden bekannten Tab, auch während die Zuordnungen beim Beenden eingefroren sind; zu unbekannten Tabs bleibt sie leer. Geprüft mit Claude Code 2.1.329 ohne Prompt (Start, Vertrauensdialog, `/exit`) und der echten Hook-Datei: Das Debug-Log meldet „Parsed initial response“ mit korrekt dekodierten Umlauten und „Hook SessionStart (…curl.exe…) provided additionalContext (286 chars)“, genau die Länge des damaligen Wortlauts; mit ausgeschalteter Einstellung kein `additionalContext`. Zum Wortlaut aus Ticket 27 siehe unten.
- Überschriften: Hervorhebung, ein Doppelpunkt am Ende und alles vor dem ersten Buchstaben (Emoji, Nummerierung wie „3.“) zählen nicht; die Überschrift muss mit einem der Begriffe als ganzen Wörtern beginnen („Offene Punkte (2)“ zählt, „Offene Punkteliste“ nicht). Gross- und Kleinschreibung zählen nicht. Dazu „Noch offene Punkte“ und „Noch offene Fragen“, die gebeugte Form von „Noch offen“. Auch unterstrichene Markdown-Überschriften (Setext) zählen.
- Aufzählungen: `-`, `*`, `+`, `•`, `1.` und `1)`, auch mit Kästchen (`- [ ]`). Es zählen die Punkte der obersten Ebene, mit ihren Fortsetzungszeilen; Unterpunkte, eigene Absätze und eingerückte Code-Blöcke unter einem Punkt gehören zu ihm und zählen nicht einzeln. Die Aufzählung endet an einem Absatz nach einer Leerzeile, an einer Überschrift, einer Trennlinie oder einem nicht eingerückten Code-Block. Mehrere Abschnitte zählen zusammen.
- Steht unter keiner solchen Überschrift eine Aufzählung, gibt es keine offenen Punkte. Die Regel für die Frage am Ende des letzten Absatzes aus Ticket 22 ist mit Ticket 27 entfallen: Angebote wie „Soll ich auch noch …?“ lösten fast nach jeder Antwort einen Hinweis aus.
- Die Punkte kommen ohne Aufzählungszeichen, Kästchen, Hervorhebung, Links (nur ihr Text) und Backticks in den Hinweis. Höchstens 20 Punkte zu je höchstens 300 Zeichen (gekürzt mit „…“).
- Nur `Stop` zählt, nicht `StopFailure`. Ein Hinweis mit offenen Punkten setzt am Tab weiterhin „fertig, noch nicht angeschaut“, wenn der Tab nicht sichtbar war; nur der „fertig“-Hinweis entfällt. Kommt danach eine Antwort ohne Punkte, erscheint „fertig“ wie bisher neben dem stehenden Hinweis mit offenen Punkten. Neben „wartet“ kann er ebenfalls stehen. Das Anzeigen des Tabs nimmt nur „wartet“ und „fertig“ weg; der Hinweis mit offenen Punkten hat keinen Countdown.
- Endet Claude im Tab, bleibt der Hinweis. Ein geschlossener Tab kommt ohne seine offenen Punkte in die Liste der geschlossenen Tabs; wieder geöffnet erscheint der Hinweis nicht mehr. Beim Ausschalten der Einstellung verschwinden auch die stehenden und gespeicherten offenen Punkte; ein Zustand mit ausgeschalteter Einstellung und gespeicherten Punkten verliert sie beim Laden. „Hinweise im Fenster“ wirkt nur auf „wartet“ und „fertig“.
- Die Karte zeigt statt eines Status-Symbols ein neutrales Aufzählungssymbol; jeder Punkt hat seinen ganzen Text im Tooltip.

**Präzisierungen aus der Umsetzung (Ticket 27):**
- Der Klick auf einen Hinweis geht als eigener Befehl `openToast` an den Kern, nicht mehr als `activateTab`, das auch Tab-Leiste, Tastenkürzel und Befehlspalette benutzen. Der Kern zeigt den Tab an und nimmt dabei einen Hinweis mit offenen Punkten weg, auch aus dem gespeicherten Zustand. Das gilt auch, wenn der Tab schon aktiv ist; dann bekommt nur sein Terminal den Fokus. „Wartet“ und „fertig“ verhalten sich beim Klick wie bisher: Sie verschwinden, weil der Tab angezeigt wird. Ein Klick auf einen Hinweis, den der Kern inzwischen weggenommen oder ersetzt hat, ändert nichts.
- Eine ganz fette Zeile beendet eine Aufzählung jetzt immer, auch wenn sie mit „?“ endet; die Ausnahme für eine fette Frage diente nur der entfallenen Regel für die Frage am Ende.
- Gespeicherte offene Punkte aus der Zeit vor Ticket 27 (etwa eine Schlussfrage) erscheinen nach dem Update weiter, bis sie geschlossen werden; beim Laden wird nicht neu erkannt.
- Der neue Wortlaut hat 511 Zeichen. Er geht wie bisher als JSON nur aus ASCII-Zeichen zurück. Geprüft mit echten HTTP-Anfragen und mit dem `curl.exe`-Befehl aus der Hook-Datei gegen eine Test-Schnittstelle; ein Start von Claude Code entfiel, weil er Einträge in der Claude-Konfiguration des Nutzers hinterlässt. Eine laufende Session behält die alte Anweisung bis zum nächsten `SessionStart` (neue Session, `/clear`, Fortsetzen, Kompaktieren).

### Wiederherstellen

- **Beim Start**, pro Tab in gespeicherter Reihenfolge:
  - **Normaler Tab:** Shell im zuletzt aktiven Ordner starten, mit Rückfall auf Startordner, Standardordner und Benutzerordner.
    - Vor dem Start der Shell schreibt der Renderer den gespeicherten Verlauf ausgegraut ins Terminal, dazu eine Trennlinie „Wiederhergestellt · <Datum, Uhrzeit>“ und so viele Leerzeilen, dass alles im Scrollback liegt; danach steht der Cursor oben links im leeren sichtbaren Bereich, wo ConPTY die Shell zeichnet (Ticket 24, siehe „Shell-Integration“).
    - Den Verlauf mit `conptyInheritCursor` direkt über dem neuen Prompt stehen zu lassen, wurde versucht und verworfen (Ticket 21): ConPTY zeichnet beim Ändern der Fenstergrösse seinen Bereich an festen Zeilen neu und überschreibt dabei Trennlinie, Verlauf oder Zeilen der Shell, und ohne Antwort auf die Cursor-Abfrage startet die Shell gar nicht. Befunde: `docs/spikes/verlauf-sichtbar.md`.
    - Das Ausgrauen muss auch über Farb-Resets im gespeicherten Inhalt hinweg wirken.
  - **Claude-Tab, der fortgesetzt werden soll:** Er hat eine Session-Kennung und entweder einen Prompt erlebt oder ist unbestätigt (Sicherheitsnetz ohne Hooks).
    - Eine Kennung, die nicht nur aus Buchstaben, Ziffern, `-` und `_` besteht (etwa ein getipptes `claude --resume <Suchbegriff>`, das Claude nie bestätigt hat), kommt nie in einen Startbefehl; der Tab kommt dann als normales Terminal zurück. Claude selbst vergibt UUIDs.
    - Ist er der zuletzt aktive Tab, startet die Shell sofort im Ordner der Session (Rückfallkette, falls er fehlt) mit dem Startbefehl „Starter mit `--resume <Kennung>`“. Kein alter Verlauf.
    - Sonst ist er **pausiert**: Es läuft noch kein Prozess, beim ersten Anzeigen startet er wie oben. Ein pausierter Tab übersteht weitere Neustarts unverändert.
    - Ist der zuletzt aktive Tab ein normaler Tab, sind alle fortzusetzenden Claude-Tabs pausiert.
    - **Ohne Start-Meldung:** Meldet der Starter innerhalb von 30 Sekunden nach dem Startbefehl keinen Start für den Tab, läuft Claude ohne Erfassung: `THUB_STARTER` fehlt (Gruppenrichtlinie, die erst nach dem Erfassen dazugekommen ist), `starter.ps1` fehlt oder die lokale Schnittstelle läuft nicht. Ohne Hooks und ohne Ende-Meldung bliebe der Tab sonst ein Claude-Tab, bis die Shell endet, und jeder weitere Neustart setzte dieselbe Session wieder fort. Die Claude-Zuordnung fällt deshalb weg: Der Tab ist ein normales Terminal, wie nach einem `claude`, das ohne Starter getippt wurde, und beim nächsten Neustart wird nichts fortgesetzt. Die Session läuft in der Shell ungestört weiter. Kommt die Meldung später doch noch (sehr langsames Profil), gilt die Zuordnung wieder. Die Frist beginnt erst mit dem Startbefehl, bei einem pausierten Tab also erst beim Öffnen; ein nie geöffneter pausierter Tab behält seine Zuordnung.
  - **Claude-Tab, der nicht fortgesetzt wird** (keine Kennung, oder bestätigt, aber nie ein Prompt): Er kommt als normales Terminal im Ordner der Session zurück, ohne Verlauf.
- **Verlauf sichern:**
  - Der Inhalt normaler Tabs wird im Renderer aus dem Terminal-Puffer serialisiert (`@xterm/addon-serialize`, ohne Alternativ-Puffer von Vollbildprogrammen, letzte ca. 1000 Zeilen) und im Hauptprozess pro Tab in einer eigenen Datei abgelegt.
  - Gesichert wird beim Schliessen eines Tabs, periodisch etwa alle 30 Sekunden für geänderte Tabs und beim Beenden (siehe „App-Verhalten“).
  - Für Claude-Tabs wird kein Verlauf gesichert.
- **Geschlossene Tabs:** Beim Schliessen wandert der Tab mit allen Angaben (inklusive Verlauf bzw. Claude-Zuordnung, eingefroren) in eine Liste der letzten zehn. Wiederöffnen stellt ihn an seiner alten Position wie beim Start wieder her; ein fortzusetzender Claude-Tab wird dabei sofort fortgesetzt. Fällt ein Tab aus der Liste, wird seine Verlaufsdatei gelöscht.
- **Beenden der App** fragt nie nach, auch wenn Claude gerade arbeitet: Alles kommt beim nächsten Start zurück. Eine dabei unterbrochene Antwort setzt Claude ab dem gespeicherten Gesprächsstand fort.

**Präzisierungen aus der Umsetzung (Ticket 15):**
- **Rückfrage:** Grund nach Vorrang „wartet auf dich“ → „arbeitet“ → „Prozesse laufen“. „Fertig, noch nicht angeschaut“ und „pausiert“ zählen nicht. Bei mehreren Tabs nennt die Rückfrage nur die Tabs, in denen etwas läuft; bestätigt schliessen alle angefragten Tabs, abgebrochen keiner.
- **Verlauf beim Schliessen:** angefordert nur, wenn der Tab seit der letzten Sicherung neue Ausgabe hatte, und zwar vor dem Ereignis, das den Tab aus der Leiste nimmt; angenommen wird genau diese eine Antwort. Wird die Ansicht vorher geschlossen, gilt ihr Inhalt bis dahin. Beim Beenden wartet THub auch auf solche ausstehenden Antworten.
- **Wiederöffnen** behält Kennung und Namen des Tabs, auch wenn inzwischen ein gleichnamiger Tab offen ist. Kennung, Liste und Verlaufsdatei bleiben so verknüpft.
- **Nachfahren beenden:** Vor dem Beenden fragt der Kern die Sonde ab (höchstens 1 Sekunde, sonst endet die Shell ohne diesen Schritt) und beendet danach die Shell (Pseudokonsole schliessen) und ihren ganzen Baum über gültige Eltern-Kanten, Eltern vor Kindern, jeden Prozess nur mit passender Startzeit. Prozesse, deren Eltern-Kette schon vorher abgerissen ist, findet das nicht (wie bei „Prozesse laufen“). Wird der Tab wieder geöffnet, bevor die Sonde antwortet, endet die alte Shell sofort; ihr Baum folgt mit der Antwort.
- **node-pty 1.1.0:** Es schliesst die Pseudokonsole nur in `kill`; nach einem `exit` blieben pro Shell `conhost.exe` und ein Worker-Thread bis zum Ende von THub. Das Terminal-Backend beendet deshalb den Konsolen-Host einer von selbst beendeten Shell (das Kind von THub, das unmittelbar vor der Shell gestartet ist) und räumt den Worker weg. Den Hilfsprozess, mit dem `kill` die Prozesse der Konsole auflisten will, schaltet das Backend ab: Er scheitert, weil ConPTY die Shell bis dahin schon beendet hat, und nach 5 Sekunden beendete node-pty ersatzweise die Prozess-ID der Shell, die dann womöglich einem anderen Prozess gehört.

**Präzisierungen aus der Umsetzung (Ticket 23):**
- **Frist:** 30 Sekunden über die Uhr des Kerns, gezählt ab dem Startauftrag mit dem Startbefehl: beim zuletzt aktiven Claude-Tab mit „Ansicht bereit“, bei einem pausierten Tab beim Anzeigen, bei einem wieder geöffneten Tab beim Wiederöffnen. Ohne Startbefehl (etwa wenn nur WSL da ist) gibt es keine Frist.
- **Ohne Wirkung enden** lassen die Frist: jede Start-Meldung des Starters für den Tab, ein Hook-Ereignis, die Ende-Meldung, das Ende der Shell, Schliessen des Tabs, Einfrieren (Windows-Abmeldung) und Beenden der App. Eingefroren oder beim Beenden schreibt sie nie einen geänderten Zustand.
- **Nach Ablauf:** Die Zuordnung fällt weg und wird gespeichert, ohne Hinweis; THub tippt nichts und beendet nichts. Der Tab steht im Ordner, in dem seine Shell gestartet ist (dem Ordner der Session), ausser die Shell hat seit dem Start selbst einen Ordner gemeldet (Claude schon beendet, Ordner gewechselt). Als normales Terminal bekommt er ab jetzt einen Verlauf, auch mit dem, was Claude darin anzeigt.
- **Späte Start-Meldung** derselben Session, solange dieselbe Shell läuft: Die weggefallene Zuordnung gilt wieder; `linkAfterLaunch` bekommt sie als vorige Zuordnung, „hatte Prompt“ bleibt also erhalten. Das Fortsetzen gilt weiter als von THub gestartet: Schlägt es fehl, kommt der Hinweis „Claude-Session konnte nicht fortgesetzt werden“. Die Start-Meldung einer anderen Session ist ein gewöhnlicher Start.
- **Grenzen:** Braucht ein Profil länger als 30 Sekunden, ist der Tab bis zur Start-Meldung ein normales Terminal; endet THub in dieser Zeit, kommt er als normales Terminal zurück. Den Verlauf aus dieser Zeit löscht die Start-Meldung wieder, wie bei jedem Claude-Tab.
- Tests verkürzen die Frist über `WorkspaceOptions.resumeLaunchGraceMs`.

### Gespeicherter Zustand (Schema Version 2)

Der gespeicherte Zustand wird auf Version 2 angehoben, mit automatischer Übernahme aus Version 1.

- **Einstellungen:**
  - Standardordner (optional, leer bedeutet Benutzerordner)
  - Kennung der Standard-Shell
  - Design (System / Hell / Dunkel)
  - Terminal-Schriftgrösse (8 bis 32)
  - Hinweise an/aus
  - offene Punkte aus Claudes Antworten an/aus
  - Rechner wach halten an/aus und die gewählte Stufe (nur Rechner / Rechner und Bildschirm); fehlen die Angaben, gilt aus und „nur Rechner“, ohne neue Schema-Version (Ticket 28)
  - Verbrauchsbalken an/aus; fehlt die Angabe, ist er an, ohne neue Schema-Version (Ticket 38). Seit Ticket 54 entfällt die Einstellung; ein gespeicherter Wert wird übergangen.
  - für die Aufgaben die Uhrzeit für Termine ohne Uhrzeit (Ticket 42) und „Mit Windows starten“ an/aus; fehlt die Angabe, gilt 09:00 bzw. aus, ohne neue Schema-Version (Ticket 48, Spezifikation [Aufgaben](aufgaben.md#oberfläche))
  - Sprach-Knopf in Claude-Tabs an/aus (`voiceButton`); fehlt die Angabe, ist er an, ohne neue Schema-Version (Ticket 81)
  - Taste für die Aufnahme (`voiceKey`, etwa `F9` oder `Ctrl+Alt+M`, leer ohne) und „Auch in anderen Programmen“ (`voiceKeyGlobal`); fehlen die Angaben oder ist die Taste nicht erlaubt, gilt keine bzw. an, ohne neue Schema-Version (Ticket 83)
  - die Claude-Konten: weitere Konten, Name des heutigen Kontos, Standard-Konto, Regeln nach Ordner und der Zähler der Kennungen; fehlt die Angabe, gibt es nur das heutige Konto, ohne neue Schema-Version (Ticket 53, Spezifikation [Mehrere Claude-Konten](claude-konten.md#datenmodell))
- **Tabs (geordnet):**
  - Kennung, Name, ob der Name von Hand vergeben wurde
  - Shell-Kennung, Startordner, zuletzt aktiver Ordner
  - bei Claude-Tabs die Claude-Zuordnung (Session-Kennung, Ordner der Session, bestätigt, hatte Prompt, seit Ticket 53 das Claude-Konto der Session; beim heutigen Konto ohne Angabe)
  - das von Hand gewählte Claude-Konto des Tabs (Ticket 54, ohne neue Schema-Version; fehlt ohne Wahl), beim Aufgaben-Tab in seiner Ansicht
  - offene Punkte, deren Hinweis noch nicht geschlossen ist
  - bei Tabs in einer Gruppe die Kennung der Gruppe; die Tabs einer Gruppe stehen zusammen (Ticket 36)
- **Gruppen** (Ticket 36, ohne neue Schema-Version; fehlt die Angabe, gibt es keine Gruppen): Kennung, Name, gewählter Tab. Zuletzt geschlossene Tabs merken sich ihre Gruppe (Kennung, Name, Stelle).
- **Weitere Angaben:**
  - aktiver Tab
  - zuletzt benutzte Ordner: Startordner neu angelegter Tabs und der zuletzt aktive Ordner eines Tabs beim Schliessen; höchstens acht, neueste zuerst, ohne Doppelte
  - zuletzt geschlossene Tabs (höchstens zehn)
  - Fenster: Grösse und Position im normalen Zustand, maximiert ja/nein
  - der letzte Stand der Limits des Claude-Kontos für den Verbrauchsbalken: Session und Woche mit Prozent und Reset, weitere Limits, Zeitpunkt und Tab der Meldung (Ticket 38, ohne neue Schema-Version; fehlt er, gibt es noch keinen Stand). Seit Ticket 54 der des heutigen Kontos; die Limits weiterer Konten nur im Arbeitsspeicher. Modell, Effort-Level und Kosten pro Tab werden nicht gespeichert.
- **Farbe pro Projekt** (Ticket 75, ohne neue Schema-Version; fehlt die Angabe, beginnt die Zuordnung leer): `projectColors`, je Projekt der Projektordner, die Farbe (Nummer der Palette, 0 bis 7), ob sie von Hand gewählt ist, und wann ein Tab das Projekt zuletzt zeigte; höchstens 64 Projekte. Das Projekt eines Tabs selbst wird nicht gespeichert, der Kern rechnet es aus den Ordnern des Tabs.
- **Ordner des letzten Exports bzw. Imports** (Ticket 82, ohne neue Schema-Version; fehlt die Angabe, öffnen die Datei-Dialoge in „Dokumente“): `transferDir`. Er gehört zu keinem Bereich eines Exports; ein Import setzt ihn auf den Ordner der importierten Datei.
- Laufzeit-Status (arbeitet, wartet, Prozess-IDs usw.) wird nicht gespeichert. Der Verlauf liegt pro Tab in separaten Dateien.
- **Übernahme aus Version 1:**
  - Sessions werden zu normalen Tabs.
  - `settings.shell` wird abgebildet: `pwsh.exe` → `pwsh`, `powershell.exe` → `powershell`, `cmd.exe` → `cmd`, alles andere → Standard-Shell. Das Ergebnis gilt als Shell aller übernommenen Tabs.
  - Ein `defaultCwd`, der dem Benutzerordner entspricht, wird zu „leer“.
  - Namen bleiben unverändert.

### Export und Import

Umsetzung: [Ticket 82](../tickets/82-export-und-import.md) (User Stories 131 bis 133); Bedienung im [Handbuch](../handbuch.md#export-und-import), Aufbau in [docs/entwicklung.md](../entwicklung.md#export-und-import).

- **Datei:** JSON, eingerückt, mit Kennung `thub-export`, eigener Formatversion (`formatVersion`, heute 1), Version von THub, Zeitpunkt (ISO 8601 in UTC) und drei Bereichen; vorgeschlagen als `THub-Export-<JJJJ-MM-TT>.json`.
  - **Einstellungen:** `Settings` ohne `claudeAccounts`, die zuletzt benutzten Ordner und von der Seitenleiste (`localStorage` der Oberfläche, `thub.sidebar`) Breite und Symbolbreite.
  - **Tabs und Gruppen:** die Tabs wie gespeichert, aber ohne offene Punkte (Text aus Claudes Antworten); Gruppen; angezeigter Tab (und der gemeinsame, wenn der angezeigte der Aufgaben-Tab ist); Projektfarben; die Ansicht des Aufgaben-Tabs samt seiner Claude-Session; die in der Seitenleiste zugeklappten Gruppen des eigenen Rechners. Einen eigenen Startbefehl hat ein Tab nicht; was beim Start läuft, folgt aus der Claude-Zuordnung.
  - **Aufgaben:** der Inhalt von `aufgaben.json` und `generalListId`, die Liste „Allgemein“.
  - **Nie:** Claude-Konten (Namen, Regeln, Ordner, Zähler), Anmeldungen, Gespräche, Verlauf, zuletzt geschlossene Tabs, Fenster, Limits, alles aus `fernsteuerung.json`, die zugeklappten Gruppen anderer Rechner. Was hineinkommt, ist im Code Feld für Feld aufgezählt.
  - Eine spätere THub liest ältere Formatversionen weiter; eine ältere lehnt eine neuere mit einer Meldung ab, die beide Versionen nennt.
- **Prüfen:** ganz, bevor etwas geändert wird. Abgelehnt werden kein JSON-Objekt (unlesbar), eine andere Kennung oder ungültige Formatversion (fremd), eine neuere Formatversion und eine Datei ohne Bereich. Sonst gelten die Bereiche, die Objekte sind, nach denselben Regeln wie beim Laden von `state.json` und `aufgaben.json`.
- **Ersetzen:** Die gewählten Bereiche ersetzen den bisherigen Stand; was nicht im Export steht, bleibt (Claude-Konten, Fenster, Limits, Fernsteuerung). Mit den Tabs fallen die zuletzt geschlossenen Tabs und der ganze Verlauf weg. Die Liste „Allgemein“ und der Aufgaben-Tab bekommen den Aufgaben-Ordner dieses Rechners; andere Ordner bleiben, wie sie sind.
- **Ablauf:** Sicherung des bisherigen Stands aller drei Bereiche als Export nach `<Datenordner>\sicherungen\vor-import-<JJJJ-MM-TT_HH-MM-SS>.json`, dann der neue Stand als `state.json.import` und `aufgaben.json.import`, dann Neustart. Ersetzt wird erst nach dem Ende des Kerns, jede Datei per Umbenennen; scheitert die zweite, kommt die erste zurück. Scheitert die Sicherung oder das Vorbereiten, ändert sich nichts und THub läuft weiter. Die Kurzmeldung nach dem Neustart nennt die Sicherung oder den Fehler.

**Präzisierungen aus der Umsetzung (Ticket 82):**
- **Zugeklappte Gruppen** stehen in der Datei bei den Tabs, nicht bei den Einstellungen: Sie nennen Kennungen von Gruppen und passen nur zu den Tabs derselben Datei. Breite und Symbolbreite der Seitenleiste gehören zu den Einstellungen.
- **Ansicht des Aufgaben-Tabs** (`tasksView`) gehört zu den Tabs: Sie ist die Ansicht eines Tabs und trägt seine Claude-Session. Ein Filter auf eine Liste, die es nach dem Import nicht gibt, fällt beim Start wie bisher auf „alle“.
- **Neustart:** `app.relaunch()` und geordnetes Beenden wie „THub schliessen“, ohne die Rückfrage der Freigabe (der Import hat schon gefragt). Electron startet die neue App erst, wenn die alte beendet ist; sie bekommt Umgebung und Argumente der alten, im Testmodus also wieder versteckt mit demselben Datenordner.
- **Seitenleiste nach dem Import:** Der Hauptprozess merkt sich, was zu setzen ist, im Ergebnis des Imports (`import-ergebnis.json`); die Oberfläche setzt es nach dem Neustart vor dem ersten Zeichnen.

### Tab-Namen

- Automatischer Name beim Anlegen: letzter Teil des Ordnerpfads; beim Benutzerordner der Benutzername, bei einem Laufwerk der Laufwerksbuchstabe. Bei Gleichstand wird „ 2“, „ 3“ usw. angehängt.
- Der Name wird beim Anlegen festgelegt und ändert sich nicht, wenn der Nutzer später mit `cd` den Ordner wechselt.
- Leere Namen beim Umbenennen werden ignoriert.

### Oberfläche (Renderer)

- **React mit TypeScript**, normales CSS mit Design-Variablen für hell und dunkel. Gebündelt weiterhin mit esbuild.
- **Bestandteile:**
  - Titelleiste mit Tab-Leiste: Ziehen zum Umsortieren, Status-Symbole, Inline-Umbenennen, Tooltip, Scrollen bei Überlauf (Geändert mit Ticket 77: Titelleiste ohne Tabs; die Tabs stehen in der Seitenleiste links, mit denselben Fähigkeiten, siehe „Präzisierungen aus der Umsetzung (Ticket 77)“. Geändert mit Ticket 80: beides, wählbar, siehe „Präzisierungen aus der Umsetzung (Ticket 80)“.)
  - `+`-Knopf mit Pfeil-Menü: Shells, „Neues Terminal in …“ mit zuletzt benutzten Ordnern und „Ordner wählen …“
  - Zahnrad mit Einstellungsdialog (Ticket 56): links eine Seitenleiste mit den Bereichen Allgemein (Standardordner, Standard-Shell, Mit Windows starten, Sprach-Knopf seit Ticket 81 mit seiner Taste seit Ticket 83), Darstellung (Design, Tabs oben oder links seit Ticket 80, Schriftgrösse), Hinweise (Hinweise im Fenster, offene Punkte), Aufgaben (Erinnern ohne Uhrzeit um), Claude-Konten und Tastenkürzel, rechts der gewählte Bereich. Öffnet bei „Allgemein“; „Konten verwalten …“ im Verbrauchsbalken bzw. im Fuss der Seitenleiste öffnet bei „Claude-Konten“, „Tastenkürzel anzeigen“ bei „Tastenkürzel“. Die Seitenleiste ist eine senkrechte Liste von Reitern (Pfeiltasten, Pos1, Ende); alle Bereiche bleiben eingehängt, damit beim Wechsel keine halbe Eingabe verloren geht. Der Dialog behält beim Wechsel seine Grösse; ein zu hoher Bereich scrollt allein, Titel, Seitenleiste und „Fertig“ bleiben sichtbar.
  - Schalter „Rechner wach halten“ mit Pfeil-Menü für die Stufe, links neben dem Zahnrad (siehe „Rechner wach halten“)
  - Mit der Fernsteuerung (Tickets 64, 65 und 72, [Spezifikation](fernsteuerung.md), „Oberfläche“): ganz links der Umschalter zwischen den Rechnern, sobald dieser Rechner einen anderen steuern kann, und rechts in der Titelleiste, links neben dem Wachhalten, das Symbol der Freigabe, solange sie an ist; bei einem entfernten Rechner hat die Titelleiste samt Fensterknöpfen eine eigene Farbe
  - Rechtsklick-Menü am Tab
  - Befehlspalette mit unscharfer Suche über Tabs und Befehle
  - Hinweise unten rechts
  - Rückfrage-Dialog beim Schliessen
  - Terminal-Fläche: ein xterm.js pro Tab, inaktive ausgeblendet statt zerstört; „beliebige Taste startet die beendete Shell neu“ bleibt
- **Kein Claude-Eintrag** im Pfeil-Menü, in der Befehlspalette oder im Rechtsklick-Menü.
- **Fenster und Titelleiste:**
  - Ohne Windows-Rahmen, mit verdeckter Titelleiste und den nativen Fensterknöpfen als Overlay, damit die Andock-Layouts von Windows 11 erhalten bleiben. Die Symbolfarbe der Knöpfe wird bei jedem Wechsel des Designs nachgezogen.
  - Die Tabs sind von der Zieh-Fläche ausgenommen, damit Klick, Rechtsklick und Ziehen funktionieren. Neben den Tabs bleibt immer eine feste Mindestfläche zum Verschieben des Fensters, auch bei überlaufender Leiste. (Geändert mit Ticket 77: Ohne Tabs ist die Titelleiste ausser ihren Knöpfen ganz Zieh-Fläche, auch über der Seitenleiste; die Seitenleiste selbst gehört der Seite.)
  - Solange ein Menü offen ist, ist die ganze Titelleiste keine Zieh-Fläche: Der erste Klick auf die freie Fläche schliesst das Menü, erst danach verschiebt sie das Fenster wieder (Ticket 39).
  - Der Fensterhintergrund ist deckend und einfarbig. Kein Mica, keine Transparenz.
  - Zeigt das Fenster einen entfernten Rechner (Fernsteuerung, Ticket 65, [Spezifikation](fernsteuerung.md), „Oberfläche“ → Farbe), sind Titelleiste und Hintergrund der Fensterknöpfe petrolfarben (`--titlebar-remote`, hell und dunkel), keine Statusfarbe. Umschalter und Symbol der Freigabe sind wie die Tabs von der Zieh-Fläche ausgenommen.
  - Schrift: Segoe UI Variable für die Oberfläche, Cascadia Mono für das Terminal.
- **Design:** folgt standardmässig Windows und reagiert live auf einen Wechsel. Die Terminalfläche hat je ein abgestimmtes helles und dunkles Farbschema.
- **Entscheidungen aus dem Prototyp** (Referenz für Design-Variablen, Farbschemata und Animationen: `prototype/styles.css`):
  - **Kein Mica, keine Transparenz:** Fenster, Titelleiste, Menüs und Dialoge haben deckende Hintergründe.
  - **Keine Akzentfarbe.** Hervorhebungen sind neutral (Monochrom): der Balken unter dem aktiven Tab, primäre Buttons, Schalter, Fokusrahmen und Cursor nutzen die Textfarbe des jeweiligen Designs. Die Projekt-Farben (Ticket 75) sind ein Kennzeichen am Tab, keine Hervorhebung und keine Akzentfarbe.
  - **Terminal als Karte:** Die Terminalfläche ist eine abgerundete Karte mit feinem Rand innerhalb des Fensters, nicht randlos.
  - **Erster Start maximiert:** Ohne gespeicherte Fensterangaben öffnet THub maximiert.
  - **Tabs:** Jeder Tab ist eine eigene, abgerundete Fläche mit feinem Rand und etwas Abstand zum Nachbarn; der aktive Tab hebt sich mit stärkerem Rand, fettem Namen und neutralem Balken darunter ab; der Schliessen-Knopf erscheint beim aktiven Tab und beim Überfahren. (Geändert mit Ticket 77: In der Seitenleiste ist jeder Tab eine Zeile ohne eigene Fläche; der angezeigte hat Fläche, Rand und fetten Namen wie der aktive Tab, `×` nur beim Überfahren.)
  - **Umbenennen:** Der Tab selbst wird zum Eingabefeld, in gleicher Grösse und Schrift, nur mit feinem Rahmen; kein separates Textfeld.
  - **Hinweise:** 320 px breit, Titel 14 px, Text 13 px. Die ganze Karte ist anklickbar und öffnet den Tab; es gibt keinen „Öffnen“-Button. Eine dezente Zeile „Zum Tab wechseln →“ zeigt, dass man klicken kann, und wird beim Überfahren hell. Das × zum Wegklicken erscheint beim Überfahren.
  - **Symbol-Platz links vom Tab-Namen:** Im Ruhezustand zeigt er gedämpft den Typ des Tabs (`>_` für ein normales Terminal, ein Stern für einen Claude-Tab), sonst den Status.
  - **Status-Animationen:** „arbeitet“ = violetter Claude-Stern, der rotiert und pulsiert; „wartet auf dich“ = oranger Punkt mit Ping-Ring; „Prozesse laufen“ = blauer, ruhig atmender Punkt; „Fehler“ = roter Punkt (Ticket 49); „fertig“ = grüner Punkt; „pausiert“ = graues Pause-Symbol. Bei reduzierter Bewegung (Windows-Einstellung) stehen die Animationen still; nur der Claude-Stern dreht sich langsam weiter.
- **Design-Variablen** (vom Nutzer am 2026-11-19 freigegeben, `--st-working` im dunklen Design am 2026-11-20 aufgehellt; vollständige Liste mit allen Werten in `prototype/styles.css`):

| Zweck | Variable | Dunkel | Hell |
|---|---|---|---|
| Fenster und Titelleiste (deckend) | `--win-solid` | `#1d1d22` | `#f3f3f6` |
| Text / gedämpft / schwach | `--text`, `--text-muted`, `--text-faint` | `#ececf1`, `#a1a1ad`, `#71717c` | `#1b1b1f`, `#5b5b66`, `#8a8a95` |
| Tab-Fläche / Rand / Überfahren | `--tab-bg`, `--tab-border`, `--tab-hover` | Weiss mit 4 %, 7 %, 7,5 % Deckkraft | Schwarz mit 3,5 %, 7 %, 6,5 % Deckkraft |
| Aktiver Tab | `--tab-active-bg`, `--tab-active-shadow` | Weiss 10 %, Rand Weiss 16 % | `#ffffff`, Rand Schwarz 12 % |
| Neutrale Hervorhebung (kein Akzent) | `--accent`, `--on-accent` | `#f4f4f5` auf `#111114` | `#18181b` auf `#ffffff` |
| Dialoge, Menüs, Hinweise | `--dialog-bg` | `#25252b` | `#ffffff` |
| Gefahr (Schliessen-Bestätigung) | `--danger` | `#f2555a` | `#dc2626` |
| Status arbeitet / wartet / Prozesse | `--st-working`, `--st-waiting`, `--st-processes` | `#c4b5fd`, `#fb923c`, `#60a5fa` | `#7c3aed`, `#ea580c`, `#2563eb` |
| Status fertig / pausiert | `--st-finished`, `--st-paused` | `#4ade80`, `#8b8b96` | `#16a34a`, `#9090a0` |
| Terminal Hintergrund / Text | `--term-bg`, `--term-fg` | `#141417`, `#d4d4dc` | `#ffffff`, `#24242b` |
| Terminal Rot / Grün / Gelb / Blau | `--a-red` … `--a-blue` | `#f87171`, `#4ade80`, `#facc15`, `#60a5fa` | `#c62828`, `#1a7f37`, `#9a6700`, `#0550ae` |
| Terminal Magenta / Cyan / Gedämpft | `--a-magenta`, `--a-cyan`, `--a-dim` | `#c084fc`, `#22d3ee`, `#6e6e7a` | `#8250df`, `#0e7490`, `#8a8a95` |
| Projekt-Farben (Ticket 75): Türkis, Gelb, Magenta, Limette | `--project-1` … `--project-4` | `#65f0dd`, `#fcc847`, `#db6cca`, `#c2e44d` | `#157155`, `#a46a00`, `#82307c`, `#597800` |
| Projekt-Farben: Rosa, Cyan, Braun, Oliv | `--project-5` … `--project-8` | `#faabc6`, `#2bd1f3`, `#b19079`, `#c0bc90` | `#de2a82`, `#1f7d91`, `#774438`, `#655424` |

- **Masse:** Titelleiste 44 px; Tabs 34 px hoch (bis Ticket 26: 30 px; die Klickfläche reicht über die ganze Titelleiste), 200 px breit, mindestens 112 px, 5 px Abstand; Radien 4 / 6 / 8 / 12 px, Terminal-Karte 10 px mit 7 px Rand zum Fenster; Status-Feld 14 px mit 8-px-Punkten; Hinweise 320 px breit. (Geändert mit Ticket 77: Masse der Seitenleiste in den Präzisierungen zu Ticket 77.)
- **Schriften:** Oberfläche Segoe UI Variable (Text 13 px, Tabs 12,5 px, Dialog-Titel 16 px), Terminal Cascadia Mono (Standard 14 px). (Geändert mit Ticket 77: Zeilen der Seitenleiste 13,5 px.)
- **Bewegung:** kurze Übergänge 120 ms, Standard 180 ms, Ease `cubic-bezier(0.2, 0.8, 0.2, 1)`; Claude-Stern 1,6 s, Ping 1,4 s, Atmen 2,2 s.
- **Tastenkürzel:**

| Kürzel | Aktion |
|---|---|
| `Ctrl+Shift+T` | Neues Terminal (Standardordner, Standard-Shell) |
| `Ctrl+Shift+W` | Aktiven Tab schliessen |
| `Ctrl+Shift+Z` | Zuletzt geschlossenen Tab wieder öffnen |
| `Ctrl+Shift+P` | Befehlspalette |
| `Ctrl+Tab` / `Ctrl+Shift+Tab`, `Ctrl+PageDown` / `Ctrl+PageUp` | Nächster / vorheriger Tab |
| `Ctrl+1` … `Ctrl+9` | Zum n-ten Tab |
| `F2` | Aktiven Tab umbenennen |
| `Ctrl+Shift+C` / `Ctrl+Shift+V` | Kopieren / Einfügen |
| `Ctrl+C` | Kopieren, wenn THub etwas markiert hat; sonst Abbrechen im Programm (Ticket 34) |
| `Ctrl+V` | Einfügen; in PowerShell ohne Bracketed Paste an PSReadLine (Ticket 34) |
| `Ctrl` + Klick auf einen Link | Im Standardbrowser öffnen (nur `http:`/`https:`; bei eingeschalteter Mausmeldung des Programms mit `Ctrl+Shift`) |
| `Ctrl` + Mausrad, `Ctrl` `+` / `Ctrl` `-` / `Ctrl` `0` | Schriftgrösse ändern / zurücksetzen |
| `Ctrl+Shift+R` | Rechner wechseln (Fernsteuerung, Ticket 65, [Spezifikation](fernsteuerung.md), „Oberfläche“): bei genau einem steuerbaren, erreichbaren Rechner hin und her, sonst das Menü des Umschalters; ohne steuerbaren Rechner geht die Taste ans Terminal. Nach dem erzeugten Buchstaben wie `Ctrl+Shift+A`; im Entwicklungsstart hat „Neu laden erzwingen“ dafür `Ctrl+Shift+F5` |

- `Ctrl+K` wird nicht abgefangen.
- **Übersicht der Tastenkürzel:** der Bereich „Tastenkürzel“ der Einstellungen (bis Ticket 56 ein eigener Dialog), gruppiert (Tabs, Bearbeiten, Darstellung, Fenster). Direkt geöffnet über den Befehl „Tastenkürzel anzeigen“ in der Befehlspalette; kein eigenes Kürzel. Erzeugt aus derselben Tabelle, nach der die Tasten verarbeitet werden.
- Kürzel, die vom Tastaturlayout abhängen (`+`, `-`), werden über das erzeugte Zeichen erkannt, nicht über die Tastenposition. So funktionieren die Schweizer Tastatur (`+` auf Shift+1) und der Ziffernblock.
- Der eingebaute Zoom von Chromium und die Zoom-Kürzel des Entwicklermenüs sind abgeschaltet.

**Präzisierungen aus der Umsetzung (Ticket 16):**
- **Rechtsklick-Menü:** geht an der Stelle des Klicks auf, aktiviert den Tab nicht und bleibt links der Fensterknöpfe. Einträge wie im Prototyp; neben „Umbenennen“ und „Schliessen“ steht das Kürzel aus derselben Tabelle wie in der Übersicht. „Ordner im Explorer öffnen“ und „Pfad kopieren“ nehmen den aktuellen Ordner wie im Tooltip (zuletzt gemeldet, sonst Startordner). Für den Explorer schickt der Renderer nur die Tab-Kennung; den Ordner bestimmt der Kern, und der Hauptprozess öffnet mit `shell.openPath` nur einen Ordner, den es gibt (nie eine Datei, die sonst ausgeführt würde). Im Testmodus öffnet sich kein Explorer-Fenster; der Ordner steht in der Ausgabe.
- **Duplizieren:** neuer Tab direkt rechts neben der Quelle, auch wenn sie nicht aktiv ist; er wird aktiv. Ordner wie beim Start der Shell (zuletzt aktiver, Startordner, Standardordner, Benutzerordner, der erste, den es gibt), dieselbe Shell-Kennung (auch eine hier fehlende: dann wie die Quelle mit der Standard-Shell), automatischer Name nach diesem Ordner, ohne Claude-Zuordnung, Verlauf und offene Punkte. Der Ordner kommt an die Spitze der zuletzt benutzten Ordner.
- **Umsortieren:** Der Kern verschiebt einen Tab an eine Position der Leiste (`moveTab`, ausserhalb gilt das nächste Ende). Gezogen wird mit Pointer-Ereignissen, nicht mit HTML5 Drag and Drop: Chromium beginnt dieses nur, wenn das mousedown nicht abgefangen wird, und dann verlöre das Terminal bei jedem Klick auf einen Tab den Fokus (samt Fokus-Meldungen an Programme wie Claude); ausserdem liesse sich der Tab auf andere Programme oder ins Terminal fallen lassen. Ab 4 px Bewegung wird gezogen; ein Abbild folgt der Maus, der Tab steht blass an seinem Platz, eine Marke zeigt die Einfügestelle (vor dem ersten Tab, dessen Mitte die Maus noch nicht erreicht hat). Ablegen nur über der Leiste; anderswo, mit Escape oder bei Fokusverlust bricht es ab. In den äussersten 28 px einer überlaufenden Leiste scrollt sie von selbst, je näher am Rand, desto schneller. Der Klick nach dem Loslassen aktiviert den Tab nicht. (Geändert mit Ticket 77: dieselben Regeln senkrecht in der Seitenleiste, Marke waagrecht. Das Ziehen in der Leiste ist mit Ticket 78 entfernt.)

**Präzisierungen aus der Umsetzung (Ticket 25):**
- **Ursache des doppelten Einfügens, belegt am installierten Claude Code 2.1.329** (nur lesend durchsucht) und mit einem Stub in der echten App (Testmodus, synthetischer Rechtsklick über CDP):
  - Claude schaltet im Vollbild die Mausmeldung ein (Modus „full“: `?1000h?1002h?1003h?1006h`, „scroll“: `?1000h?1006h`).
  - xterm.js meldet den Rechtsklick dann als `ESC[<2;x;yM` / `ESC[<2;x;ym` ans Programm. Claude merkt sich das Drücken der rechten Taste und fügt beim Loslassen unter Windows selbst ein, wenn bei ihm nichts markiert ist (mit Markierung kopiert es); THub fügte zusätzlich ein.
  - Claude unterlässt das eigene Einfügen nur in Terminals, die sich als VS Code oder auf die Frage nach dem Namen (XTVERSION) als „xterm.js…“ melden; xterm.js 6 beantwortet XTVERSION nicht.
  - Ebenso öffnet Claude im Vollbild einen OSC-8-Link selbst, wenn die Mausmeldung eines Linksklicks Ctrl oder Alt trägt.
- **Regel wie im Windows Terminal:** Solange das Programm die Mausmeldung eingeschaltet hat (`term.modes.mouseTrackingMode` nicht `none`), gehören Rechtsklick und Ctrl+Klick dem Programm; THub kopiert, fügt ein und öffnet dann nichts, auch eine Auswahl von THub wird nicht kopiert. Mit Shift handelt THub (xterm.js meldet den Klick dann nicht ans Programm). Ohne Mausmeldung (Shells, Claude ohne Vollbild) bleibt der Rechtsklick wie bisher. Die Regel gilt für jedes Programm mit Mausmeldung, nicht nur für Claude.
- **Ctrl+Klick:** OSC-8-Links über die Option `linkHandler` von xterm.js (ersetzt dessen Rückfrage per `window.confirm`), URLs im Klartext über `@xterm/addon-web-links` 0.12 (erschienen mit xterm.js 6.0.0). xterm.js meldet das Loslassen jeder Maustaste; geöffnet wird nur bei der linken Taste mit Ctrl. Andere Protokolle als `http:` und `https:` erkennt xterm.js für OSC 8 gar nicht erst (`allowNonHttpProtocols` bleibt aus). Überlappen ein OSC-8-Link und eine erkannte URL, gilt nur der OSC-8-Link; ein Klick öffnet einmal.
- **Öffnen im Hauptprozess:** neuer IPC-Kanal `link:open` (`window.thub.openLink`). Der Hauptprozess prüft die Adresse selbst mit dem URL-Parser (nur `http:`/`https:`, höchstens 8192 Zeichen) und öffnet die normalisierte Form mit `shell.openExternal`. Im Testmodus öffnet er nichts und schreibt „Testmodus: Der Browser würde … öffnen.“ in die Ausgabe.
- **Keine gestrichelte Linie:** xterm.js 6 liefert im Getter `underlineStyle` der erweiterten Zellattribute für jede Zelle mit Link-Kennung „gestrichelt“ (5), egal, was das Programm verlangt hat; der DOM-Renderer setzt daraus die Klasse `xterm-underline-5`, dieselbe wie für SGR 4:5. CSS kann die beiden nicht trennen, und eine Option gibt es nicht. THub ersetzt deshalb diesen einen Getter (`linkUnderline.ts`): Für Link-Zellen liefert er den Stil, den das Programm gesetzt hat, meist keinen. Ausdrücklich verlangte Unterstreichungen bleiben, auch SGR 4:5 in einem Link. Hand-Zeiger und durchgezogene Unterstreichung beim Überfahren zeichnet xterm.js selbst. Passt der Aufbau von xterm.js nach einem Update nicht mehr, bleibt alles wie bisher, und die Tests schlagen an.

**Kopieren mit Ctrl+C, Einfügen mit Ctrl+V (Ticket 34, Wunsch des Nutzers am 2026-11-23):**
- Claude Code hat unter Windows `Ctrl+V` nicht belegt (Bilder: `Alt+V`) und verlässt sich darauf, dass das Terminal `Ctrl+V` abfängt und einfügt, wie Windows Terminal und VS Code. Claude schaltet Bracketed Paste ein. Im Vollbild markiert Claude selbst und kopiert dann auch mit `Ctrl+C`.
- `Ctrl+C` kopiert wie im Windows Terminal, wenn THub im aktiven Terminal etwas markiert hat, und hebt die Markierung auf; sonst geht es ans Programm. Das gilt auch bei eingeschalteter Mausmeldung (Markierung von THub dann mit `Shift` + Ziehen), anders als beim Rechtsklick.
- `Ctrl+V` fügt ein wie `Ctrl+Shift+V`. Ausnahme: In einem Tab mit PowerShell oder Windows PowerShell (`pwsh`, `powershell`) geht `Ctrl+V` ans Programm, solange dieses keinen Bracketed Paste verlangt. Dort fügt PSReadLine selbst ein und übernimmt mehrzeiligen Text als Ganzes, statt jede Zeile auszuführen. Die Oberfläche entscheidet beim Tastendruck; im Ausnahmefall fängt sie die Taste nicht ab.
- In Eingabefeldern der Oberfläche gehört `Ctrl+V` dem Feld.

**Präzisierungen aus der Umsetzung (Ticket 34):**
- **Tabelle der Kürzel:** „Kopieren“ hat `Ctrl+C`, „Einfügen“ `Ctrl+V` als zweiten Auslöser, nach der Tastenposition (`KeyC`, `KeyV`) ohne Shift; mit Alt (auch AltGr) ist es kein Kürzel. Diese beiden Auslöser sind als „geteilt“ markiert: Die Taste gehört sonst dem Programm. Die Übersicht der Tastenkürzel zeigt „`Ctrl+Shift+C` oder `Ctrl+C` (nur mit Markierung)“ und „`Ctrl+Shift+V` oder `Ctrl+V`“; darunter „Alle anderen Tasten gehen ans Terminal, auch `Ctrl+K` und `Ctrl+C` ohne Markierung.“
- **Entscheidung beim Tastendruck:** Für einen geteilten Auslöser fragt die Oberfläche in der Capture-Phase, ob THub die Taste nimmt. Die Antwort kommt aus einer reinen Funktion ohne DOM (`clipboardKeyAction`): aus der Taste, `term.hasSelection()`, der Shell des aktiven Tabs und `term.modes.bracketedPasteMode` folgt „kopieren“, „einfügen“ oder „ans Programm“. Die Mausmeldung zählt dabei nicht. Gemeint ist die Shell, mit der der Tab läuft: Fehlt seine auf diesem Rechner, die Standard-Shell, wie beim Start durch den Kern. Ohne Terminal (pausierter Claude-Tab) geht die Taste ans Programm. Geht sie ans Programm, fängt die Oberfläche sie nicht ab; xterm.js schickt `^C` (0x03) bzw. `^V` (0x16) selbst und unterdrückt dabei das Einfügen von Chromium.
- **Kopieren hebt die Markierung sofort auf,** bevor die Zwischenablage geschrieben ist (auch beim Rechtsklick und bei `Ctrl+Shift+C`). Ein gleich folgendes `Ctrl+C` bricht damit sicher ab, statt noch einmal zu kopieren.
- **PSReadLine belegt,** ohne `^V` an eine PowerShell zu schicken und ohne die Zwischenablage zu lesen:
  - `Get-PSReadLineKeyHandler` in PowerShell 7 (PSReadLine 2.4.5) und Windows PowerShell (PSReadLine 2.0.0), je mit `-NoProfile`: Modus `Windows`, `Ctrl+v` → `Paste` (ebenso `Shift+Insert`).
  - Was ConPTY aus `^V` macht, zeigt ein kleines .NET-Programm, das Tasten liest wie PSReadLine (`Console.ReadKey(true)`), gestartet über node-pty wie das Terminal-Backend: Die mitgelieferte ConPTY und die von Windows liefern 0x16 als `Key=V`, `Modifiers=Control`, `KeyChar=0x16`, also als `Ctrl+v`. PSReadLine fügt damit selbst ein; die Ausnahme für PowerShell bleibt. Hat ein Profil `Ctrl+V` anders belegt (oder den Emacs-Modus gewählt), gilt dessen Belegung; THub reicht die Taste nur durch.
- **Bracketed Paste über ConPTY:** Schaltet ein Programm in cmd den Modus ein (`ESC[?2004h`), kommt das bei xterm.js an, und das Programm bekommt den eingefügten Text samt `ESC[200~` und `ESC[201~`.

**Präzisierungen aus der Umsetzung (Ticket 26):**
- **Klickfläche der Tabs:** (Geändert mit Ticket 77: entfällt, die Titelleiste hat keine Tabs mehr; Code und CSS sind mit Ticket 78 entfernt.) Die Karte ist 34 px hoch und steht mittig in der 44 px hohen Titelleiste. Ein unsichtbares Pseudo-Element jedes Tabs (`::before`, in der eigenen Stapelebene des Tabs hinter Name, Symbol und ×) reicht über die ganze Höhe der Titelleiste, also auch 5 px unter die Karte, nicht nur darüber. Klick, Rechtsklick, mittlere Taste, Doppelklick, Ziehen, Überfahren und Tooltip wirken dort wie auf der Karte. Gemessen wird weiter die Karte: Tooltip, Abbild und Einfügemarke beim Ziehen stehen wie bisher. Die 5-px-Lücken zwischen den Tabs bleiben Leiste (kein Ziehen des Fensters, kein Tab).
- **Rand zum Grössenziehen:** Den regelt Electron, nicht die Oberfläche. Im nicht maximierten Fenster meldet es die obersten Pixel vor der Seite als `HTTOP` (Rahmen plus Polsterung von Windows, gemessen bei 150 %: 8 CSS-px, also die Fläche über der Karte und deren oberste 3 px); das Fenster lässt sich dort wie bei Chrome in der Höhe ziehen. Im maximierten Fenster gibt es keinen Rand: Ab der obersten Pixelreihe trifft ein Klick über einem Tab den Tab, die freie Fläche bleibt `HTCAPTION`. Der Renderer braucht dafür den Maximiert-Zustand nicht zu kennen.
- **Neue Tabs am Ende:** `createTab` hängt an, egal welcher Tab aktiv ist; das gilt für `+`, `Ctrl+Shift+T`, das Pfeil-Menü, die Befehlspalette und den Knopf „Neues Terminal“ ohne offene Tabs. Nur Duplizieren (rechts neben der Quelle) und Wiederöffnen (alte Stelle) setzen eine Position.
- **Aufgeklappte Auswahlliste:** Chromium zeichnet die Liste eines `<select>` als eigenes Fenster. Es übernimmt das Farbschema des Felds (`color-scheme`, vom Design über `data-theme` geerbt, auch bei „System“), seine Hintergrund- und Textfarbe, und legt die Liste auf eine weisse Fläche. Das halbdurchsichtige `--btn-bg` des dunklen Designs ergab so eine weisse Liste mit heller Schrift. Die Hintergrundfarbe des Felds ist deshalb deckend (`--dialog-bg`), `--btn-bg` liegt als Bild-Ebene darüber; geschlossen sieht es aus wie vorher. Die Hervorhebung des gewählten Eintrags kommt von Chromium selbst und lässt sich ohne eigene Liste nicht gestalten: im dunklen Design hellblau mit dunkler Schrift, im hellen dunkelblau mit weisser Schrift. Andere native Bedienelemente: Die Bildlaufleisten folgen über `color-scheme` dem Design; ein weiteres `<select>` gibt es nicht. Native Tooltips (`title`, etwa am Standardordner) sind nicht Teil dieses Tickets.

**Präzisierungen aus der Umsetzung (Ticket 39):**
- **Ein Klick daneben schliesst jedes Menü,** auch auf die freie Fläche der Titelleiste. Das gilt für alle Menüs (`popup/Menu.tsx`): Shell oder Ordner wählen (Pfeil neben `+`), Stufe von „Rechner wach halten“, Rechtsklick-Menü am Tab, Liste einer Gruppe, Menü am Gruppen-Tab. Dialoge und die Befehlspalette liegen ohnehin über einer Fläche, die das ganze Fenster deckt.
- **Ursache:** Einen Klick auf die Zieh-Fläche (`-webkit-app-region: drag`) behandelt Windows selbst, als Klick auf den Rahmen des Fensters. Die Seite bekam kein `mousedown`, und weil das Fenster den Fokus schon hatte, auch kein `blur`.
- **Merkmal am Wurzel-Element:** Solange mindestens ein Menü offen ist, trägt `<html>` das Merkmal `data-menu-open`, und `:root[data-menu-open] .titlebar` ist `no-drag`. Die offenen Menüs werden gezählt (`popup/menuOpenMark.ts`, jedes Menü meldet sich in einem Layout-Effekt an und ab). Ersetzt ein Menü direkt ein anderes, etwa das Menü eines Tabs die Liste seiner Gruppe, bleibt das Merkmal.
- **Wirkung:**
  - Der erste Klick auf die freie Fläche landet bei der Seite und schliesst das Menü wie jeder Klick daneben, ohne das Fenster zu verschieben; erst danach ist sie wieder Zieh-Fläche. So machen es auch die Menüs von Windows.
  - Ein Rechtsklick dort schliesst das Menü, ohne das Fenstermenü von Windows.
  - Ein Klick auf einen anderen Tab schliesst das Menü und wählt den Tab, wie bisher.
  - Esc, Fokusverlust und eine Grössenänderung schliessen es weiter.
  - Den Rand zum Grössenziehen oben und die Fensterknöpfe prüft Electron vor der Seite; sie bleiben, wie sie sind.
- **Gemessen** in der Test-App (Electron 45, 150 %, `WM_NCHITTEST` auf die Mitte der freien Fläche): ohne Menü `HTCAPTION`, mit Menü `HTCLIENT`, nach dem Schliessen wieder `HTCAPTION`. Die oberste Pixelreihe bleibt in allen drei Fällen `HTTOP`. Chromium führt die Zieh-Fläche zuverlässig und schnell nach: `HTCLIENT` 18 bis 50 ms nach dem Klick, der das Menü am Pfeil öffnet (samt Abfrage der Ordner), und wieder `HTCAPTION`, sobald der schliessende Klick verarbeitet ist.
- **Grenzen:** Ein Klick ohne Ziehen auf den Rand zum Grössenziehen oder auf die Fensterknöpfe schliesst das Menü nicht; den behandelt Windows selbst. Minimieren und Maximieren schliessen es über Fokusverlust bzw. Grössenänderung.
- **Nicht gewählt:**
  - Eine durchsichtige Fläche über dem ganzen Fenster, wie bei den Dialogen: Sie schluckte den Klick auf einen anderen Tab.
  - Klicks auf den Rahmen im Hauptprozess abfangen (`hookWindowMessage` mit `WM_NCLBUTTONDOWN`): nicht nötig, weil das Merkmal trägt.

**Tab-Gruppen (Ticket 36, vom Nutzer am 2026-11-25 gewählt):**
- **Ordner-Tab mit Liste:** (Geändert mit Ticket 77: In der Seitenleiste ist eine Gruppe ein Abschnitt mit Kopfzeile und ihren Tabs darunter, auf- und zuklappbar; die Liste als Menü entfällt. Gruppen-Tab und Liste sind mit Ticket 78 aus dem Code entfernt.) Eine Gruppe ist ein einziger Eintrag in der Tab-Leiste, mit den Massen eines Tabs. Er zeigt ein Ordner-Symbol, „Gruppenname · gewählter Tab“, gedämpft die Zahl der Tabs und einen Pfeil. Der Pfeil öffnet die Liste der Tabs (ein Menü), dort wählt man einen aus. Der gewählte Tab ist der zuletzt angezeigte der Gruppe. Ein Klick auf den Gruppen-Tab zeigt ihn an; ist die Gruppe schon aktiv, öffnet er die Liste.
- **Von Hand:** Gruppen entstehen über „Neue Gruppe“ im Rechtsklick-Menü eines Tabs (Name zuerst wie der Ordner des Tabs). Tabs kommen über „In Gruppe „…““ oder durch Ziehen auf den Gruppen-Tab hinein und über „Aus Gruppe nehmen“ wieder heraus. Am Gruppen-Tab: umbenennen, neues Terminal in der Gruppe, auflösen, schliessen.
- **Status:** Der Gruppen-Tab zeigt den dringendsten Status seiner Tabs: wartet, fertig, arbeitet, Prozesse, pausiert; sonst gedämpft das Ordner-Symbol. **Geändert mit Ticket 40** (vom Nutzer am 2026-11-27 gewählt): Das Symbol ist das des gewählten Tabs. Wartet ein anderer Tab der Gruppe oder ist er fertig, trägt der Pfeil einen kleinen Punkt in Orange bzw. Grün (Orange geht vor).
- **Tastatur:** `Ctrl+Tab`, `Ctrl+PageDown`/`PageUp` und `Ctrl+1` … `Ctrl+9` zählen die Einträge der Leiste; eine Gruppe zählt als ihr gewählter Tab. Keine neuen Kürzel. Befehlspalette und Hinweise nennen Tabs in Gruppen als „Gruppenname › Tabname“ und zeigen sie direkt an.
- **Verworfen:** aufklappbare Gruppe wie im Browser, Seitenleiste mit Ordnern, automatische Gruppen nach Ordner. Einzelheiten in Ticket 36. (Geändert mit Ticket 77: Die Seitenleiste mit aufklappbaren Gruppen ist nach einem Versuch übernommen.)

**Verbrauchsbalken (Ticket 38, vom Nutzer am 2026-11-27 gewählt):**
- **Nur in Claude-Tabs:** (Geändert mit Ticket 77: Dieselben Angaben stehen im Fuss der Seitenleiste, siehe „Präzisierungen aus der Umsetzung (Ticket 77)“; den Balken gibt es nicht mehr, sein Code ist mit Ticket 78 entfernt.) Ist der angezeigte Tab ein Claude-Tab, steht ganz unten im Fenster eine Zeile mit dem Modell, dem Verbrauch der Session (5-Stunden-Fenster) samt Reset, den Kosten der Session zum Listenpreis der API und dem Wochenlimit samt Reset. Session und Woche haben je einen Mini-Balken, ein Reset steht als Uhrzeit da. In normalen Terminals gibt es keinen Balken. Seit Ticket 54 steht er in jedem Claude-Tab (auch im Aufgaben-Tab) und lässt sich nicht mehr ausschalten.
- **Daten:** aus dem JSON der Statuszeile von Claude Code. THub setzt dafür in seiner Hook-Datei einen eigenen Eintrag `statusLine`, der das JSON mit `curl.exe` an die lokale Schnittstelle weiterleitet und nichts ausgibt. Modell und Kosten gelten pro Tab. Die Limits gelten für das Konto, der neueste Stand aus allen Tabs gewinnt, und sie werden gespeichert. Seit Ticket 54 je Claude-Konto: Jede Meldung gehört zum Konto der Session des meldenden Tabs; gespeichert wird nur der Stand des heutigen Kontos (siehe [Mehrere Claude-Konten](claude-konten.md#leiste-unten)).
- **Ersetzt Claudes Statuszeile** in Sessions, die THub startet. Bis Ticket 54 setzte THub bei ausgeschaltetem Balken keinen Eintrag `statusLine`; seit Ticket 54 gibt es den Schalter nicht mehr, und Claude zeigt in THub nie die eigene Statuszeile des Nutzers.
- **Verworfen:** die Statuszeile des Nutzers durchreichen, umschaltbar machen, nur Zahlen, Restzeit statt Uhrzeit. Einzelheiten in Ticket 38.

**Präzisierungen aus der Umsetzung (Ticket 38):**
- **Messung** (Claude Code 2.1.332, `docs/spikes/claude-hooks.md`, Abschnitt „Statuszeile (Ticket 38)“): `statusLine` kennt keine Exec-Form (`args` und `shell` fallen weg); Claude führt die Zeichenkette wie einen Befehls-Hook ohne `args` aus, mit Git Bash, ohne Git Bash mit PowerShell. Der Eintrag aus `--settings` geht der Statuszeile des Nutzers und des Projekts vor; eine leere Ausgabe ergibt keine Zeile. Claude ruft den Befehl beim Start, nach jeder Antwort, nach `/clear` und bei einer neuen Grösse des Terminals auf, nicht im Leerlauf, jeweils mit den Limits aus seiner letzten Antwort. `rate_limits` steht manchmal schon im ersten Aufruf, sonst ab der ersten Antwort; nach `--resume` fehlt es beim Start. Die Kosten beginnen nach `--resume` nicht bei 0, nach `/clear` schon.
- **Befehl:** `C:/Windows/System32/curl.exe` (Pfad aus `%SystemRoot%`, mit `/`, ohne Anführungszeichen), dahinter dieselben Argumente wie beim curl-Hook für `SessionStart`, jedes mit Sonderzeichen in einfachen Anführungszeichen; Git Bash, Windows PowerShell und PowerShell 7 lesen das gleich (`statusLineCommand` in `hookFile.ts`). Lässt sich der Pfad so nicht schreiben, gibt es keinen Eintrag. Einen eigenen `refreshInterval` setzt THub nicht.
- **Zwei Hook-Dateien** (bis Ticket 54): `claude-hooks.json` mit und `claude-hooks-ohne-statuszeile.json` ohne `statusLine`. `/claude/launch` lieferte die eine oder die andere nach der Einstellung. Claude beobachtet die Datei aus `--settings` nicht; eine laufende Session behält ihre Statuszeile bis zum nächsten Start. Seit Ticket 54 gibt es nur noch `claude-hooks.json` mit `statusLine`; eine liegengebliebene Datei ohne wird beim Start gelöscht.
- **Regeln im Kern** (`usage.ts`, reine Funktionen):
  - `readStatusLine` liest Modell (`model.id`, `model.display_name`, ersatzweise die Kennung), Kosten (`cost.total_cost_usd`, ab 0) und `rate_limits`: `five_hour` als Session, `seven_day` als Woche, jeder andere Schlüssel als weiteres Limit (etwa `spend_limit` mit `used_usd` und `limit_usd`). Ein Limit braucht einen Anteil: `used_percentage`, sonst `utilization`, als Zahl oder Zeichenkette, auf 0 bis 100 begrenzt; `resets_at` in Sekunden, gespeichert in Millisekunden. `null`, falsche Typen und kaputtes JSON fallen weg, nie ein Fehler.
  - **Neuerer Stand pro Limit** (`newerLimit`): Weil Claude die Limits aus seiner letzten Antwort mitschickt, auch Stunden später nach einer neuen Grösse des Terminals, gewinnt nicht einfach die zuletzt angekommene Meldung. Ein späterer Reset (mehr als 10 Minuten später) ist ein neues Fenster und gilt; im selben Fenster gilt der höhere oder gleiche Verbrauch; ein früherer Reset gilt nicht. Fehlt einem der beiden der Reset, gilt der gemeldete.
  - **Ganze Meldung** (`mergeLimits`): Bringt sie bei Session oder Woche den neueren oder gleichen Stand, gilt sie: Zeitpunkt und Tab des Stands sind ihre, ihre weiteren Limits ersetzen die bisherigen, und ein Limit, das ihr fehlt (etwa die Session nach ihrem Reset), bleibt. Sonst ändert sie nichts. Fehlt `rate_limits`, bleibt der bisherige Stand.
  - Modell und Kosten gelten nur für einen Tab mit Claude-Zuordnung; die Limits aus jedem bekannten Tab. Nach dem Einfrieren beim Beenden zählt keine Meldung.
  - Ob ein Reset vorbei ist, entscheidet `shownLimit` in `src/shared/usage.ts` (Kern und Oberfläche): danach 0 %, gedämpft.
- **Vertrag:** `WorkspaceSnapshot.usage` und das Ereignis `usage` (`UsageSnapshot`: Modell und Kosten pro Claude-Tab, Limits oder `null`). Das Ereignis kommt, wenn sich etwas ändert, auch wenn ein Tab seine Claude-Zuordnung verliert oder geschlossen wird.
- **Oberfläche** (`src/renderer/usage/`):
  - (Geändert mit Ticket 77: Was folgt, gilt für den früheren Balken; der Fuss der Seitenleiste nimmt Werte, Mini-Balken, Uhrzeiten und Tooltip aus denselben reinen Funktionen. Mit Ticket 78 sind Balken, Stufen und ihr Messen entfernt; was der Fuss braucht, steht in `usage/`, siehe „Präzisierungen aus der Umsetzung (Ticket 78)“.) Der Balken ist ein `footer` unter der Terminal-Fläche, 26 px hoch, Schrift 13 px (bis 0.5.0: 12 px), Ziffern gleich breit. Die Terminal-Karte rückt bis an ihn (der Rand von 7 px unter ihr entfällt).
  - Reihenfolge: Stern und Modell, Session, API, Woche, getrennt durch feine senkrechte Linien. Mini-Balken: 12 Segmente zu 5 × 9 px (bis 0.5.0: 8 Segmente zu 5 × 8 px); gefüllt sind gerundet `Anteil × 12`, über 0 % aber mindestens eines und unter 100 % höchstens elf. Ab 90 % sind Mini-Balken und Prozent in `--st-waiting`. Nach dem Reset steht das Limit mit halber Deckkraft und ohne Reset da.
  - Reset und „Stand“: am selben Kalendertag „15:40“, bis sechs Tage „Mo 09:00“, ab sieben Tagen „4.12. 09:00“, in der Zeit des Rechners. Kosten: „$4.12“.
  - Schmales Fenster: Alle vier Stufen (alles, ohne Resets, ohne Mini-Balken, ohne Kosten) stehen unsichtbar im Balken; gezeigt wird die erste, die in seine Breite passt (`fitLevel`). „Zuletzt „API““ heisst: Der ganze Eintrag mit den Kosten entfällt.
  - Tooltip über dem Balken nach 550 ms: „Modell“ (Kennung), „API“, „Session“ und „Woche“ mit Prozent, Reset und Restzeit („noch 2 h 10 min“, „noch 2 Tage 19 h“), weitere Limits, „Stand 10:45 aus Tab „web““ (der heutige Name des Tabs, sonst der gespeicherte) und der Hinweis, woher die Limits kommen. Ohne Limits: „Ohne Abo meldet Claude keine Limits.“
  - Die Uhr des Balkens läuft im Minutentakt (kurz nach jedem Minutenwechsel).
  - **Hinweise:** Der Stapel bleibt über dem Balken, mit dem Abstand `--toast-edge` wie sonst zum Fensterrand (`StackMeasures.bottomBar`); die Regeln zum Ausweichen über der Eingabe gelten weiter.
- **Einstellung** „Verbrauchsbalken anzeigen“ im Abschnitt „Darstellung“, standardmässig an (`Settings.usageBar`). **Entfällt mit Ticket 54:** Der Balken nennt ab zwei Claude-Konten das Konto des Tabs und ist der Ort, an dem es gewechselt wird; ein gespeichertes `usageBar: false` wird übergangen.
- **Seit Ticket 54** (Kontoname, Auswahl, Wechsel, Limits je Konto): siehe [Mehrere Claude-Konten](claude-konten.md#leiste-unten) und [Ticket 54](../tickets/54-konto-in-der-leiste.md).

**Effort-Level im Verbrauchsbalken (Ticket 57, vom Nutzer am 2026-12-04 gewählt):**
- **Anzeige:** gedämpft hinter dem Modell, im selben Eintrag: „Opus 5.5 · high“. Es stehen die Wörter von Claude da (`low`, `medium`, `high`, `xhigh`, `max`), auch eine Stufe, die THub nicht kennt. Der Balken zeigt nur an; der Tooltip nennt unter „Modell“ die Zeile „Effort“ mit „high · ändern mit /effort“. Verworfen: ein eigener Eintrag, deutsche Wörter, eine Auswahl, die `/effort` in Claudes Eingabe tippt.

**Präzisierungen aus der Umsetzung (Ticket 57):**
- **Messung** (Claude Code 2.1.337, `docs/spikes/claude-hooks.md`, Abschnitt „Effort-Level (Ticket 57)“): `effort.level` nennt die wirksame Stufe, nicht die gewünschte. Claude meldet sie rund eine halbe Sekunde nach `/effort` und `/model`, ohne dass es eine Antwort braucht. Bei einem Modell ohne Stufen fehlt `effort`.
- **Regel im Kern** (`nextTabUsage`): Eine Meldung mit brauchbarem `effort.level` setzt das Level des Tabs (`TabUsage.effort`). Nennt sie ein Modell, aber kein Level, entfällt es; ohne Modell bleibt es. Sonst gilt wie für Modell und Kosten: nur aus der Session des Tabs, nur mit Claude-Zuordnung, nicht gespeichert.
- **Schmales Fenster:** Das Level bleibt auf jeder Stufe stehen, wie das Modell. Ohne Modellnamen gibt es kein Level, und allein zählt es nicht als Angabe.

**Präzisierungen aus der Umsetzung (Ticket 36):**
- **Regeln im Kern:** Gruppen anlegen, Tabs hinein- und herausschieben, umbenennen, verschieben, auflösen, schliessen und „Neues Terminal“ in der Gruppe sind Befehle des Kerns (`createGroup`, `moveTabToGroup`, `removeTabFromGroup`, `renameGroup`, `moveGroup`, `dissolveGroup`, `closeGroup`, `newTabInGroup`).
  - `moveTab`, `activateRelativeTab` und `activateTabAt` zählen die Einträge der Leiste; Kern und Oberfläche leiten sie gleich aus der Liste der Tabs ab (`src/shared/barEntries.ts`).
  - Ein Tab in einer Gruppe steht nicht selbst in der Leiste; `moveTab` ändert für ihn nichts.
  - Der Status einer Gruppe ist eine reine Funktion (`groupStatus` in `groups.ts`; seit Ticket 40 `groupDisplay`, siehe unten); der Kern schickt ihn mit jeder Gruppe (`GroupSnapshot.status`).
- **Gewählter Tab:** Der angezeigte Tab ist immer der gewählte seiner Gruppe; das stellt der Kern vor jedem Speichern sicher, für jeden Weg des Anzeigens. Wird der gewählte Tab geschlossen, aus der Gruppe genommen oder in eine andere geschoben, wählt die Gruppe den nächsten Tab, sonst den vorherigen. Bleibt beim Schliessen des aktiven Tabs in seiner Gruppe keiner, gilt der Nachbar in der Leiste, bei einer Gruppe ihr gewählter Tab.
- **Neue Gruppe:** nur aus einem einzelnen Tab (keine Gruppen in Gruppen). Name nach dem aktuellen Ordner des Tabs wie im Tooltip, nach den Regeln der Tab-Namen; „ 2“ usw. bei Gleichstand mit einer anderen Gruppe. Danach meldet der Kern `groupCreated`, und der Gruppen-Tab geht ins Umbenennen.
- **Gruppen-Tab:**
  - Kein ×; die mittlere Maustaste schliesst nichts.
  - Der Tooltip nennt zusätzlich den Status der Gruppe (seit Ticket 40 den des gewählten Tabs, dazu die anderen Tabs, die warten oder fertig sind).
  - Wird ein Tab der Gruppe umbenannt (`F2`, Menü eines Tabs aus der Liste), zeigt der Gruppen-Tab gedämpft den Gruppennamen und den Namen dieses Tabs als Eingabefeld, auch für einen Tab, der nicht gewählt ist.
- **Ziehen:** Die Mitte eines Gruppen-Tabs ist seine mittlere Hälfte (je 25 % Abstand zum Rand). Nur ein einzelner Tab kommt so in eine Gruppe; eine gezogene Gruppe wird umsortiert.
- **Liste:** Das Menü kann einen Rechtsklick auf einen Eintrag: Die Liste schliesst sich, und das Menü des Tabs geht an der Stelle des Klicks auf.
- **Wiederöffnen:** An die alte Stelle in der Gruppe. Eine neu entstehende Gruppe und ein einzelner Tab kommen an ihre alte Stelle in der Leiste, aber nie mitten in eine andere Gruppe, sondern dahinter. „Zuletzt geschlossen“ in der Palette nennt die Gruppe („Gruppenname › Tabname“).
- **Gespeicherter Zustand:** `groups` (Kennung, Name, gewählter Tab) wird immer geschrieben, auch leer; ein Tab in einer Gruppe hat `groupId`; ein geschlossener Tab hat `group` (Kennung, Name, Stelle in der Gruppe). Gelesen wird tolerant wie im Ticket; zusätzlich ist der aktive Tab der gewählte seiner Gruppe, und eine Gruppe ohne Namen heisst „Gruppe“. Ein Test liest den Zustand mit einer eingefrorenen Kopie des Lesers aus THub 0.3.1: alle Tabs einzeln, in ihrer Reihenfolge, mit dem aktiven Tab.
- **Oberfläche bei schnellen Ereignissen:** Nimmt ein Ereignis `tabs` Tabs weg, zeichnet die Oberfläche sofort (`flushSync`). Sonst konnte React „Tab weg“ und ein gleich folgendes „Tab wieder da“ (`Ctrl+Shift+Z` kurz nach dem Schliessen) zusammen zeichnen. Die alte Ansicht blieb dann stehen, und die Shell des wieder geöffneten Tabs startete nie.

**Präzisierungen aus der Umsetzung (Ticket 40):**
- **Regel im Kern:** Status und Punkt einer Gruppe rechnet die reine Funktion `groupDisplay` in `groups.ts` aus (ersetzt `groupStatus` und `GROUP_STATUS_ORDER`). Eingabe: der angezeigte Status des gewählten Tabs und die der anderen Tabs. Ergebnis: genau der Status des gewählten Tabs und der Punkt, `waiting`, wenn ein anderer Tab wartet, sonst `finished`, wenn einer fertig ist, sonst `none`. Der Kern schickt beides mit jeder Gruppe (`GroupSnapshot.status` und `GroupSnapshot.dot`, Typ `GroupDot`). Für den angezeigten Status jedes Tabs gilt der bestehende Vorrang (pausiert → wartet → arbeitet → fertig → Prozesse laufen → nichts), auch für normale Terminals.
- **Punkt am Pfeil:** 6 × 6 CSS-Pixel, rund, in `--st-waiting` bzw. `--st-finished` (je nach Design hell oder dunkel), ohne Animation. Er liegt absolut oben rechts im 20-px-Feld des Pfeils (1 px vom oberen und vom rechten Rand), mit gut einem Pixel Abstand zur rechten Spitze des Pfeils. Pfeil und Gruppen-Tab behalten Grösse und Lage; in der App gemessen, mit und ohne Punkt gleich.
- **Tooltip:** Nach der Zeile „Status“ (des gewählten Tabs) steht, nur wenn es einen Punkt gibt, unter „Andere“ je eine Zeile pro anderem Tab, der wartet oder fertig ist: zuerst die wartenden, dann die fertigen, je in der Reihenfolge der Gruppe, etwa „web wartet auf dich“ und „db ist fertig“.
- **Beschriftung des Pfeils** (für Bildschirmleser): „Tabs der Gruppe“, mit Punkt ergänzt um den Grund, „ein anderer Tab wartet auf dich“ bzw. „ein anderer Tab ist fertig“; bei mehreren „2 andere Tabs warten auf dich“ bzw. „… sind fertig“. Der Punkt selbst ist für Bildschirmleser stumm.
- **Texte am Gruppen-Tab** stehen als reine Funktionen in `src/renderer/tabs/groupLabels.ts` (`groupTipRows`, `groupListLabel`).

**Präzisierungen aus der Umsetzung (Ticket 76):**
- **Eine Geste, ein Befehl:** Jede Geste ändert den Kern mit genau einem Befehl; gespeichert und gemeldet (`tabs`) wird nur das Ergebnis, nie ein Zwischenstand. Stellen sind Positionen in der Gruppe bzw. in der Leiste, keine Pixel, damit auch eine andere Ansicht der Tabs (Ticket 77) dieselben Befehle nutzen kann.
  - `groupTabs(targetTabId, tabId)`: Ein einzelner Ziel-Tab und der gezogene Tab bilden an der Stelle des Ziel-Tabs eine neue Gruppe, der Ziel-Tab zuerst. Der gezogene Tab verlässt zuerst seine alte Gruppe (`leaveGroup`: der nächste Tab, sonst der vorherige wird gewählt, mit dem letzten verschwindet sie, und ihr Name ist wieder frei). Name nach dem aktuellen Ordner des Ziel-Tabs wie bei „Neue Gruppe“, danach `groupCreated` an die Seite, die sie gebildet hat. Gewählt ist der angezeigte der beiden, sonst der Ziel-Tab (`selectShownTab`). Ohne Wirkung bei einem Ziel in einer Gruppe, gleichen oder unbekannten Tabs und beim Aufgaben-Tab.
  - `moveTabToGroup(tabId, groupId, index?)`: Mit `index` steht der Tab danach an dieser Position der Gruppe (ab 0, gezählt mit ihm, ausserhalb das nächste Ende), auch in seiner eigenen Gruppe: Umsortieren ändert den gewählten Tab nicht; an seinem eigenen Platz ändert sich nichts, ohne Speichern und Ereignis. Ohne `index` wie bisher ans Ende, in die eigene Gruppe ohne Wirkung.
  - `removeTabFromGroup(tabId, index?)`: Mit `index` steht der Tab danach einzeln an dieser Position der Leiste, gezählt wie bei `moveTab`; ein Gast zählt ohne den Aufgaben-Tab, der seine Position in der Leiste behält (`placeEntry` in `groups.ts`, wie `moveEntry`). Ohne `index` wie bisher rechts neben die Gruppe.
  - Eine Stelle, die keine ganze Zahl ist, lässt den Befehl ohne Wirkung.
- **Gespeicherter Zustand:** kein neues Feld; die Reihenfolge in einer Gruppe ist die der Tabs. Ein geschlossener Tab merkt sich seine Stelle beim Schliessen, also die nach dem Umsortieren.
- **Fernsteuerung:** `groupTabs` steht in `GUEST_COMMANDS` (beide Tabs müssen dem Gast gehören), bei `moveTabToGroup` und `removeTabFromGroup` eine Stelle, die fehlen darf und sonst eine ganze Zahl von 0 bis 10 000 ist. Ein unbrauchbarer Wert lässt den ganzen Befehl ohne Wirkung. Alle drei brauchen die Steuerung; beim Zuschauen lässt sich nichts ziehen, und die Liste einer Gruppe geht gar nicht erst auf.
- **Leiste** (`tabs/tabDrag.ts`, `tabs/useTabDrag.ts`; (Geändert mit Ticket 77: Die Seitenleiste zieht mit denselben Befehlen und Regeln, übertragen auf die Senkrechte, siehe Ticket 77; mit Ticket 78 sind beide Dateien entfernt, die Grundrechnungen stehen in `tabs/sidebar/sideDrag.ts`):
  - Die Mitte eines einzelnen Tabs ist dieselbe mittlere Hälfte wie bei einem Gruppen-Tab (`INTO_GROUP_EDGE`). Sie gilt erst, wenn die Maus `DWELL_MS` (400 ms) über der Mitte desselben Tabs steht; verlässt sie die Mitte, beginnt das Verweilen beim nächsten Mal von vorn. Ein Zeitgeber bestimmt die Lage neu, sobald das Verweilen gilt, auch ohne weitere Bewegung. Abgelegt wird auf das zuletzt angezeigte Ziel (`BarAimTracker`), nie allein nach der verstrichenen Zeit: Kommt das Loslassen vor dem Zeitgeber an (Chromium arbeitet Eingaben vor Zeitgebern ab, unter Last also auch nach 400 ms), zeigt die Leiste noch die Einfügemarke, und so wird auch abgelegt. Das gilt ebenso für einen Tab aus der Liste über der Leiste.
  - Reine Rechnungen ohne DOM: was ein Eintrag mit dem gezogenen Tab macht (`entryTargets`: `group` nimmt sofort auf, `tab` nach dem Verweilen, `slot` nur Einfügestellen, `own` nichts), das Verweilen (`nextDwell`, `dwellLeft`) und beides zusammen (`aimInBar`). Eine gezogene Gruppe und der gezogene Aufgaben-Tab haben keine Ziele; der Aufgaben-Tab und der gezogene Tab selbst sind nie eines.
  - Das Ziel ist hervorgehoben wie ein Gruppen-Tab (`.tab.drop-into`, neue Datei `styles/groupDrag.css`), die Marke verschwindet. Über einem Ziel ist das Abbild halb durchsichtig (`.tab-ghost.over-target`); sonst verdeckte es die Hervorhebung fast ganz. Das gilt auch für einen Gruppen-Tab als Ziel.
- **Liste einer Gruppe** (`popup/Menu.tsx`, `tabs/groupMenu.tsx`; (Geändert mit Ticket 77: entfällt, die Tabs einer Gruppe stehen in der Seitenleiste unter ihrer Kopfzeile; mit Ticket 78 auch im Code entfernt, samt der Erweiterung des Menüs):
  - Eine Erweiterung des Menüs statt einer eigenen Komponente: Die Einträge der Tabs tragen `dragId`, und nur die Liste gibt dem Menü `drag` mit. Ohne `drag` sieht und verhält sich jedes andere Menü wie vorher. Mit `drag` reicht das Menü den Druck auf einen solchen Eintrag weiter, zeigt den gezogenen Eintrag blass und die waagrechte Marke (`.menu-drop-mark`), und seine Tasten ruhen während des Ziehens, damit Escape nur das Ziehen abbricht. Klick und Rechtsklick bleiben, wie sie waren.
  - Das Ziehen selbst übernimmt `useTabDrag` (`startListDrag`): in der Liste die Einfügestelle (`listSlot`, Marke `markTop`), über der Leiste dieselbe Rechnung wie beim Ziehen in der Leiste. Der eigene Gruppen-Tab ist ganz `own`, auch an seinen Rändern: Die Liste geht unter ihm auf, und wer einen Eintrag nach oben zieht, kommt zuerst über ihn. Die Position in der Leiste rechnet `leaveIndex` aus der Einfügestelle: Mit dem letzten Tab verschwindet der Eintrag der Gruppe, was dahinter liegt, rückt vor.
  - Das Abbild ist eine Kopie des Eintrags mit `.tab-ghost`, wie in der Leiste.
  - Die Liste bleibt beim Ziehen offen. Nach dem Loslassen ausserhalb von ihr, abgelegt oder nicht, geht sie zu; nach dem Umsortieren in ihr und nach Escape bleibt sie offen. Geht sie während des Ziehens zu (Klick daneben, Grössenänderung, die Gruppe verschwindet), endet das Ziehen ohne Wirkung. Ein Ziehen in der Leiste läuft dabei weiter.

**Präzisierungen aus der Umsetzung (Ticket 58):**
- **Ursache:** Den Balken zeichnet xterm.js seit Version 6 selbst (14 px, eckig), sobald das Terminal Verlauf hat, beim Überfahren und beim Scrollen. Claude im Vollbild hat auf dem alternativen Bildschirm keinen Verlauf und damit keinen Balken.
- **Regel:** Der Host einer Ansicht trägt die Klasse `claude`, solange der Tab ein Claude-Tab ist (`kind: 'claude'`, auch der Claude im Aufgaben-Tab); `.terminal-host.claude .xterm-scrollable-element > .scrollbar` ist `display: none`. Die Klasse folgt der Art des Tabs, ohne dass die Ansicht neu entsteht; normale Terminals behalten den Balken.
- **Fernsteuerung:** Die Ansicht eines Tabs auf einem anderen Rechner (`RemoteTerminal`) hat 1000 Zeilen Scrollback und zeigt den Balken ebenso. Ist der angezeigte Tab dort ein Claude-Tab, trägt sie dieselbe Klasse (`remote-terminal claude`), mit derselben Regel.
- **Verlauf und Grösse bleiben:** Mausrad und `Shift+Bild hoch` / `Shift+Bild runter` scrollen wie mit Balken. Der `FitAddon` zieht die 14 px weiter ab; ohne Balken bleiben Spalten und Zeilen gleich. Dass ein Claude-Tab eine Zeile weniger hat als ein normales Terminal, kommt vom Verbrauchsbalken unter dem Terminal, nicht vom Scrollbalken. (Geändert mit Ticket 77: Ohne Verbrauchsbalken haben beide gleich viele Zeilen.)
- **Verworfen:** `scrollback: 0` (der Verlauf ginge verloren), `overviewRuler: { width: 0 }` (xterm.js nimmt dann wieder 14 px), durchsichtige Farben im Theme (der Balken finge weiter Klicks am rechten Rand ab).

**Präzisierungen aus der Umsetzung (Ticket 75, Farbe pro Projekt, vom Nutzer am 2026-12-15 gewählt):**
- **Projekt eines Tabs:** dieselbe Regel wie bei den Aufgaben-Listen (`projectFolder`, Spezifikation [Aufgaben](aufgaben.md#listen-zuordnung)); `null` heisst kein Projekt und keine Linie, ebenso beim Aufgaben-Tab. Ein Worktree ist ein eigenes Projekt. Die Farbe folgt dem aktuellen Ordner wie der Tooltip, der Name des Tabs bleibt.
- **Regeln im Kern** (`src/main/workspace/projectColors.ts`, Klasse `ProjectColors`):
  - **Neu gerechnet** wird das Projekt eines Tabs nur, wenn sich sein Ordner (zuletzt gemeldet, sonst Start), der Ordner seiner Claude-Session oder die Session selbst ändert, gemerkt pro Tab; nicht bei Ausgabe und nicht bei jedem Schnappschuss. Die Prüfung auf `.git` geht über den System-Port.
  - **Abgleich** bei jedem Weg zum Schnappschuss der Tabs (`tabSnapshots`): Ein Projekt, das ein Tab bekommt, verlässt oder mit ihm schliesst, gilt als gesehen; ein neues bekommt seine Farbe. Hat sich die Zuordnung geändert, speichert der Kern. Eine neue Claude-Session in einem anderen Ordner meldet die Tabs auch dann, wenn sich Art und Status nicht ändern (`updateTab`).
  - **Vergabe:** die erste Farbe der Palette, die kein Projekt eines offenen Tabs trägt (die Tabs des Projekts selbst zählen nicht); sind alle vergeben, die, die die wenigsten offenen Tabs tragen, bei Gleichstand die erste. Ein Projekt ohne offenen Tab behält seine Farbe, gibt sie aber für neue frei.
  - **Höchstens 64:** Von den Projekten ohne offenen Tab fallen die am längsten nicht gesehenen heraus. Die Projekte offener Tabs bleiben immer, damit kein sichtbarer Tab seine Farbe verliert; sind mehr als 64 Projekte zugleich offen, stehen bis zum Schliessen entsprechend mehr im Zustand.
  - **Von Hand** (`setProjectColor`): eine Nummer 0 bis 7 für alle Tabs des Projekts, gespeichert mit `manual`; `null` („Automatisch“) vergibt nach der Regel für neue Projekte neu und nimmt `manual` weg. Ohne Projekt, beim Aufgaben-Tab, mit einer anderen Nummer und ohne Steuerung ändert sich nichts.
- **Vertrag:** `TabSnapshot.project` (`TabProject`: Projektordner, Name als letzter Teil des Ordners, Farbe, `manual`), fehlt ohne Projekt. Befehl `setProjectColor` mit Tab und Farbe oder `null`. Die Palette steht gemeinsam in `src/shared/projectColors.ts` (Namen, Zahl, `projectColorVar`).
- **Palette:** acht Farben, je hell und dunkel als `--project-1` … `--project-8` (Tabelle der Design-Variablen oben), in der Reihenfolge Türkis, Gelb, Magenta, Limette, Rosa, Cyan, Braun, Oliv; die ersten liegen weit auseinander, weil sie am häufigsten vorkommen. Ein Test über die Werte in `tokens.css` (`test/renderer/projectColors.test.ts`) hält fest: zu jeder Statusfarbe (arbeitet, wartet, Prozesse, fertig, pausiert, Fehler) und zum neutralen Balken mindestens 17 und untereinander mindestens 17 (CIEDE2000), als Linie mindestens 3 : 1 auf jeder Tab-Fläche (ruhend, überfahren, aktiv, auch auf der Titelleiste eines entfernten Rechners) und im Menü. Die Statusfarben liegen untereinander bei mindestens 14 (hell) bzw. 20 (dunkel).
- **Linie:** (Geändert mit Ticket 77: In der Seitenleiste ist es ein Streifen `.side-stripe` am linken Rand der Zeile, 3 px breit; zugeklappt trägt die Kopfzeile einer Gruppe den ihres gewählten Tabs. Die Linie ist mit Ticket 78 entfernt.) Ein Element `.tab-project` am unteren Rand des Tabs, über die volle Breite, 6 px hoch mit dem Radius des Tabs und einem unteren Rand von 2,5 px in `--project`; so läuft die Linie an den runden Ecken mit hoch. Gleich an ruhendem, überfahrenem, aktivem und gezogenem Tab. Beim aktiven Tab mit Projekt rückt der neutrale Balken um 3 px nach oben (`bottom: 5px`), damit zwischen beiden Platz bleibt. Der Gruppen-Tab trägt die Linie seines gewählten Tabs.
- **Liste einer Gruppe:** (Geändert mit Ticket 77: entfällt mit der Liste; `MenuEntry.mark` ist mit Ticket 78 entfernt.) Vor jedem Eintrag eine Marke von 3 px Breite am linken Rand (`MenuEntry.mark`), im Polster des Eintrags, damit Einträge mit und ohne Marke bündig bleiben.
- **Tooltips:** am Tab nach „Ordner“, am Gruppen-Tab nach dem Ordner des gewählten Tabs die Zeile „Projekt“ mit dem Namen.
- **Menü:** „Farbe des Projekts ›“ steht nach „Duplizieren“, mit der heutigen Farbe als Symbol. Das Menü kennt keine Untermenüs neben sich: Der Eintrag ersetzt das Menü an derselben Stelle durch „Farbe des Projekts“ mit dem Projektnamen als Überschrift, den acht Farben (Farbfeld und Name) und „Automatisch“ (gestricheltes Feld). Der Haken steht bei der von Hand gewählten Farbe bzw. bei „Automatisch“; eine automatisch vergebene Farbe trägt das Etikett „jetzt“. Ein Pfeil rechts (`MenuEntry.submenu`) zeigt, dass ein weiteres Menü folgt.
- **Befehlspalette:** „Farbe des Projekts …“ für den aktiven Tab öffnet eine Unterliste wie „Neues Terminal in …“, mit Farbfeldern; „gewählt“ bzw. „jetzt“ stehen klein daneben. Die Einträge der Tabs in der Palette bleiben ohne Farbe.
- **Fernsteuerung:** Projekt und Farbe gehen mit dem Stand der Tabs an den Gast (`guestState`), der Befehl `setProjectColor` nur mit Steuerung (`GUEST_COMMANDS`). Der Gast zeigt die Nummern mit der Palette seines Designs.
- **Gespeicherter Zustand:** `projectColors` wird immer geschrieben, auch leer; gelesen tolerant (Ordner und Farbe nötig, Doppelte ohne Gross/Klein fallen weg, über 64 die am längsten nicht gesehenen). Ein Test liest den Zustand mit der eingefrorenen Kopie des Lesers aus THub 0.3.1: Tabs und aktiver Tab bleiben, das Feld fällt weg; was sie zurückschreibt, beginnt mit einer leeren Zuordnung.

**Tabs in einer Seitenleiste (Ticket 77, Versuch vom Nutzer am 2026-12-15 übernommen):**
- **Entscheidung:** Die Seitenleiste links ersetzt die Tab-Leiste oben, nur links, ohne Einstellung „oben oder links“. Ihr Fuss ersetzt den Verbrauchsbalken. (Geändert mit Ticket 80: Auf Wunsch des Nutzers vom 2026-12-16 wählbar, Standard die Tab-Leiste mit dem Balken; siehe „Präzisierungen aus der Umsetzung (Ticket 80)“.) Entstanden ist sie als Versuch im Branch `versuch/seitenleiste` mit sieben Runden Ausprobieren; was sich in jeder Runde geändert hat, steht in Ticket 77. Was vom Code der Tab-Leiste und des Balkens übrig war, hat Ticket 78 aufgeräumt.
- **Verworfen:** eine Wahl zwischen oben und links (zwei Oberflächen zu pflegen; mit Ticket 80 doch eingeführt), zwei Textzeilen pro Tab mit Status oder Ordner (nach dem dritten Ausprobieren: Name genügt, der Rest steht im Tooltip), Aufgaben, Wachhalten und Zahnrad im Fuss (nach dem zweiten Ausprobieren wieder in der Titelleiste), Fuss und Balken nebeneinander (nach dem fünften Ausprobieren ersetzt der Fuss den Balken), der Fuss auch in normalen Terminals (nach dem sechsten Ausprobieren nur in Claude-Tabs).

**Präzisierungen aus der Umsetzung (Ticket 77):**
- **Aufbau** (`src/renderer/tabs/sidebar/`, CSS in `styles/sidebar.css`): `SideTitleBar` ist die Titelleiste (links Knopf zum Zuklappen und Umschalter, dann freie Fläche, rechts `TitleButtons` mit Freigabe, Wachhalten, Aufgaben und Zahnrad). Darunter `.workbench` mit der `Sidebar` (oben `+` und Pfeil, die Liste, unten der Fuss `SideFooter`, rechts der Rand zum Ziehen) und `.workpane` mit der Terminal-Fläche bzw. der Fläche eines entfernten Rechners. Zeilen in `SideRows.tsx` (`SideTabRow`, `SideGroupHead`); Einträge, angezeigte Zeile und Klick auf eine Kopfzeile als reine Funktionen in `sidebarRows.ts`; Breite und Zustand in `sidebarPrefs.ts`; Ziehen rein in `sideDrag.ts`, im DOM in `useSideDrag.ts`; Fuss rein in `sideFooterView.ts`. Wiederverwendet statt kopiert: die Menüs (`tabMenuEntries`, `projectColorEntries`, `groupMenuEntries`, `newTabMenuEntries`), Tooltip (`TabTipContent`, `groupTipRows`, `Tooltip` mit `placement="right"`), Umbenennen (`RenameInput`), Symbole (`TabIcon`, `GroupIcon`), aus der Leiste `dropSlot`, `dropTarget`, `leaveIndex`, `nextDwell`, `dwellLeft`, `INTO_GROUP_EDGE`, `startsDrag`, `inBox`, `autoScrollStep`, `createGhost` und `swallowNextClick`, aus dem Balken `usageBarTab`, `shownAccount`, `usageBarItems`, `usageTooltip`, `otherAccountRows`, `UsageTooltipContent`, `AccountSwitcher` und `useLoginRefreshOnce`. `TabBar`, die Liste einer Gruppe und `UsageBar` zeigt das Fenster nicht mehr; Ticket 78 hat sie entfernt und das Wiederverwendete umgezogen (siehe unten).
- **Kern unverändert:** Reihenfolge, Gruppen und alle Befehle sind die der Leiste (Tickets 16, 36 und 76); die Seitenleiste zählt die Einträge wie `barEntries`.
- **Masse:** breit 160 bis 400 px, Vorgabe 240 px, auf Symbolbreite 56 px; die Pfeiltasten auf dem rechten Rand ändern um 16 px. Zeilen der Tabs 38 px hoch, Tabs einer Gruppe 14 px eingerückt, Kopfzeilen aufgeklappt 36 px, zugeklappt 38 px, 2 px Abstand; Schrift 13,5 px. Oben `+` und Pfeil in 36 px Höhe. Streifen des Projekts 3 px breit, 3 px vom linken Rand. Weiche Kanten der Liste 20 px.
- **Zeilen:** Symbol (Status bzw. Typ) und Name in einer Zeile; Status als Text, Ordner, Projekt und Shell nur im Tooltip rechts neben der Zeile. Der angezeigte Tab hat Fläche, Rand und fetten Namen wie früher der aktive Tab; `×` erscheint nur beim Überfahren, auch beim angezeigten. Doppelklick bzw. `F2` benennt um, die mittlere Maustaste schliesst, Rechtsklick öffnet das Menü des Tabs.
- **Kopfzeile einer Gruppe:** Pfeil, Ordner-Symbol, Name und gedämpft die Zahl der Tabs. Aufgeklappt ohne Status, Punkt und Streifen, weil jeder Tab darunter sie selbst zeigt; zugeklappt „Gruppe · gewählter Tab“ mit dessen Status, dem Punkt (`GroupSnapshot.dot`) und seinem Streifen, hervorgehoben, wenn der gewählte Tab angezeigt ist. Ein Klick zeigt den gewählten Tab, zeigt das Fenster ihn schon, klappt er die Gruppe (`headClick`); der Pfeil klappt immer. Ein Doppelklick benennt um und nimmt das Klappen seines ersten Klicks zurück (bei der Übernahme nachgeholt). Kein `×`.
- **Ziehen** (`sideDrag.ts`, die Regeln der Leiste senkrecht):
  - einzelner Tab: obere Hälfte davor, untere dahinter; über seiner Mitte (mittlere Hälfte) nach 400 ms Verweilen `groupTabs`, hervorgehoben ohne Marke;
  - Kopfzeile: oberes Viertel vor die Gruppe, Mitte sofort ans Ende der Gruppe (`moveTabToGroup`), unteres Viertel an die erste Stelle der aufgeklappten bzw. hinter die zugeklappte Gruppe;
  - zwischen den Tabs einer Gruppe an diese Stelle (`moveTabToGroup` mit Stelle, Marke eingerückt), im unteren Viertel ihres letzten Tabs hinter die Gruppe (Marke über die volle Breite);
  - aus einer Gruppe zwischen einzelne Einträge: `removeTabFromGroup` mit Position;
  - eine Gruppe zieht man an der Kopfzeile, sie wandert als Block (`moveGroup`); der Aufgaben-Tab wird nur umsortiert;
  - **Abweichung von der Leiste:** Für einen Tab aus der Gruppe selbst gilt über ihrer Kopfzeile die obere Hälfte vor die Gruppe hinaus, die untere an ihre erste Stelle. In der Leiste galt über dem eigenen Gruppen-Tab nichts, weil die Liste unter ihm aufging;
  - abgelegt wird nur über der Liste und nur auf das angezeigte Ziel (`SideAimTracker` wie `BarAimTracker`); Escape, Fokusverlust und Loslassen anderswo brechen ab; in den obersten und untersten 28 px scrollt die Liste von selbst.
- **Breite und Zustand** sind Einstellungen der Oberfläche, nicht des Kerns: im `localStorage` der Seite unter `thub.sidebar` (`width`, `collapsed`, `closedGroups` pro Kennung des Rechners), also im Datenordner der App unter `Local Storage`. Gelesen wird tolerant, Unbrauchbares gilt wie die Vorgabe; eine Gruppe, die es nicht mehr gibt, fällt beim nächsten Auf- oder Zuklappen heraus. `state.json` bleibt unverändert, eine ältere THub merkt davon nichts. In die Einstellungen des Kerns kommen sie nicht: Sie gehören zum Fenster, nicht zum Rechner, und gehen so auch nie an einen Gast.
- **Tastatur:** `Ctrl+Tab`, `Ctrl+PageDown` / `Ctrl+PageUp` und `Ctrl+1` … `Ctrl+9` zählen die Einträge wie bisher, eine Gruppe als ihr gewählter Tab, auch aufgeklappt; die anderen Tabs einer aufgeklappten Gruppe erreicht man mit der Maus und der Palette (vom Nutzer bei der Übernahme so bestätigt). Kein Tastenkürzel zum Zuklappen der Seitenleiste oder einer Gruppe.
- **Viele Tabs:** Die Liste scrollt; der angezeigte Tab, in einer zugeklappten Gruppe ihre Kopfzeile, rückt mit 20 px Abstand zum Rand ins Bild, auch nach einem Tastenkürzel, einem neuen Tab und dem Auf- und Zuklappen.
- **Fuss** (`SideFooter`, `sideFooterView.ts`):
  - nur, wenn der angezeigte Tab ein Claude-Tab ist (`usageBarTab`: mit Claude-Session, auch pausiert, oder im Wechsel des Kontos), sonst gar nicht, und die Liste reicht bis unten;
  - das Konto wie früher im Balken (`shownAccount`, während eines Wechsels das neue), ab zwei Konten als Knopf `AccountSwitcher` mit derselben Auswahl, Rückfrage und „Konten verwalten …“ (nicht beim entfernten Rechner); beim Zuschauen ohne Auswahl, ausser im Aufgaben-Tab; den Anmeldestand holt der Fuss einmal von selbst (`useLoginRefreshOnce`);
  - dahinter gedämpft Modell und Effort-Level (`footClaude`); mit einem Konto steht das Modell vorne in voller Textfarbe, ohne Modell entfällt die Kopfzeile, und der Stern steht vor den Limits;
  - Session und Woche aus `usageBarItems` (Prozent, 12 Segmente, ab 90 % `--st-waiting`, nach dem Reset gedämpft mit 0 %), dahinter gedämpft der Reset als Uhrzeit ohne „Reset“ (`formatTime`: „19:03“, „Sa 21:27“, ab sieben Tagen mit Datum), darunter die Kosten;
  - Tooltip wie beim Balken (`usageTooltip`, `otherAccountRows`, `UsageTooltipContent`) mit Konto und Modell als Titel, über dem Fuss bzw. auf Symbolbreite rechts daneben;
  - unter 200 px Breite (Container-Abfrage) entfallen Stern und Reset, die Segmente werden schmaler; auf Symbolbreite zwei senkrechte Balken mit 12 Segmenten, von unten gefüllt, ohne Wechsel des Kontos;
  - die Werte kommen aus `UsageSnapshot` wie früher für den Balken, der Kern ist unverändert.
- **Hinweise:** Stapel unten rechts und Spalte oben rechts bleiben rechts der Seitenleiste (`max-width` mit `--side-w`, das `Sidebar` setzt); gemessen werden weiter Titelleiste und Eingabe, ohne Balken ist `StackMeasures.bottomBar` 0 (seit Ticket 78 gibt es das Feld nicht mehr).
- **Fernsteuerung:** Die Seitenleiste bekommt ihren Rechner hineingereicht wie früher die Tab-Leiste und schickt dieselben Befehle; `GUEST_COMMANDS` bleibt unverändert. Bei einem entfernten Rechner trägt sie wie die Titelleiste `--titlebar-remote`. Beim Zuschauen (`viewOnly`): kein Ziehen, kein `×`, `+` und Pfeil aus, im Menü eines Tabs nur „Pfad kopieren“, ein Rechtsklick auf eine Kopfzeile lässt den Balken aufleuchten; auf- und zuklappen geht. Unterbrochen steht die Liste blass da (`faded`). Zugeklappte Gruppen eines entfernten Rechners merkt sich die Oberfläche, die ihn zeigt, unter seiner Kennung. Der Fuss zeigt Konto, Limits und Kosten des angezeigten Rechners.
- **Nacharbeit nach dem Review:** Das Ziehen am rechten Rand steht ohne React in `sideResize.ts`; die Seitenleiste bricht es beim Aushängen ab (sonst blieb `col-resize` an der Wurzel), und hat der Griff danach den Fokus, geht er ans Terminal zurück. Der Tooltip des Fusses steht nur in der Form des Fusses, in der er aufging, und solange das überfahrene Element im Fenster ist (`footTipShown`).
- **Geprüft** bei der Übernahme mit zwei Test-Apps und dem Vermittler in `miniflare`: Seitenleiste des Gastgebers beim Gast mit Tabs, Gruppen und Farben, Ziehen mit Steuerung (umsortieren, Gruppe mit Verweilen, aus der Gruppe, auf die Kopfzeile), nichts beim Zuschauen, Fuss mit dem Verbrauch des Gastgebers, Wechsel des Kontos mit Steuerung samt Neustart von Claude dort, Umschalter, Freigabe, Balken „… steuert“, Unterbruch und zurück zum eigenen Rechner. Einzelheiten in Ticket 77, „Übernahme (2026-12-15)“.

**Präzisierungen aus der Umsetzung (Ticket 78):** (Geändert mit Ticket 80: Was hier als entfernt steht, ist für die Darstellung „Tab-Leiste oben“ zurück; was umgezogen ist, bleibt an seinem Ort und dient beiden Darstellungen, siehe „Präzisierungen aus der Umsetzung (Ticket 80)“.)
- **Nur aufgeräumt:** Seitenleiste, Fuss, Titelleiste, Menüs, Tooltips, Palette und Fernsteuerung sehen aus und verhalten sich wie nach Ticket 77. Kern, `GUEST_COMMANDS`, gespeicherter Zustand und `src/shared/` sind unverändert.
- **Entfernt** (`src/renderer/`):
  - Tab-Leiste: `tabs/TabBar.tsx`, `tabs/GroupTab.tsx`, `tabs/Tab.tsx` (bis auf das Umbenennen), `tabs/useTabDrag.ts` mit dem Ziehen in der Leiste und aus der Liste einer Gruppe, `tabs/tabDrag.ts` (was nur die Leiste rechnete: `entryTargets`, `dropPoint`, `aimInBar`, `BarAimTracker`, `overStrip`, `markLeft`, `listSlot`, `markTop`);
  - Liste einer Gruppe: `groupListEntries`, `groupListLabel`, im Menü die Erweiterung zum Ziehen (`MenuDrag`, `dragId`), der Rechtsklick auf einen Eintrag (`context`) und die Marke der Projektfarbe (`MenuEntry.mark`, `projectMark`); die Linie am Tab (`ProjectLine`);
  - Verbrauchsbalken: `usage/UsageBar.tsx` mit dem Messen der Stufen (`LEVELS`, `fitLevel`), die Zeile mit Einträgen für Modell und Hinweis (`usageBarItems`), `accountLabel`, der Trennstrich nach dem Konto, beim Stapel der Hinweise die Höhe des Balkens (`StackMeasures.bottomBar`, `freePlacement(…, bottomBar)`);
  - CSS: Tab-Leiste, Tabs, Gruppen-Tab, Liste und Marken, Balken (`app.css`, `remoteTabs.css`), `styles/groupDrag.css` ganz, die Variablen `--tab-w` und `--tab-min-w`.
- **Umgezogen:**
  - `RenameInput` und `RenameTarget` nach `tabs/RenameInput.tsx`;
  - `createGhost` und `swallowNextClick` nach `tabs/sidebar/useSideDrag.ts`, nicht mehr exportiert;
  - die Grundrechnungen fürs Ziehen (`startsDrag`, `inBox`, `dropSlot`, `dropTarget`, `leaveIndex`, `INTO_GROUP_EDGE`, `DWELL_MS`, `nextDwell`, `dwellLeft`, `autoScrollStep`) nach `tabs/sidebar/sideDrag.ts`;
  - aus `usage/UsageBar.tsx`: `AccountSwitcher` nach `usage/AccountSwitcher.tsx` (Tooltip mit `useTooltip` wie die übrigen), `UsageTooltipContent` nach `usage/UsageTooltipContent.tsx`, `useLoginRefreshOnce` nach `usage/useLoginRefreshOnce.ts`;
  - `usage/accountBar.ts` heisst `usage/usageAccount.ts`, `usageBarTab` heisst `usageTab`; statt `usageBarItems` liefert `usageLimits` nur Session und Woche (`UsageLimitItem` mit `resetTime`), die Kosten schreibt `footUsage` mit `formatCost`;
  - `.tab-ghost.over-target` nach `sidebar.css`; `.tab-ghost` bleibt in `app.css`, damit die Reihenfolge der Regeln gleich bleibt (siehe unten). (Geändert mit Ticket 79: Die ganze Regel des Abbilds steht jetzt in `sidebar.css`, siehe „Präzisierungen aus der Umsetzung (Ticket 79)“.)
  - `TitleButtons` und `TasksButton` bleiben, wo sie sind.
- **Wortlaut:** Der Hinweis im Tooltip des Fusses („… zeigt der Balken erst nach der nächsten Antwort.“) bleibt, weil sich nichts Sichtbares ändert.
- **Bekannt, nicht geändert:** Das Abbild beim Ziehen in der Seitenleiste stand seit Ticket 77 unterhalb des sichtbaren Bereichs. Behoben mit [Ticket 79](../tickets/79-abbild-beim-ziehen-sichtbar.md), siehe „Präzisierungen aus der Umsetzung (Ticket 79)“.
- **Geprüft** in einer Test-App über CDP mit demselben Skript vor und nach dem Aufräumen (Seitenleiste mit Gruppen, Ziehen, Umbenennen, Rechtsklick-Menüs, Fuss mit zwei Konten, Titelleiste, Palette, Tooltips, Hinweis, Breite): gleiches Ergebnis, Bildschirmfotos hell und dunkel pixelgleich (bis auf die laufende Countdown-Linie einer Kurzmeldung). Einzelheiten in Ticket 78.

**Präzisierungen aus der Umsetzung (Ticket 79):**
- **Abbild beim Ziehen:** eine Kopie der Zeile am Ende von `body`, fest oben links (`position: fixed`) und mit `transform` an die Maus geschoben; der Punkt, an dem die Zeile gegriffen wurde, bleibt unter der Maus. Über allem (`z-index` 80), ohne Mausereignisse, ohne Animation und Übergänge; deckend auf der Fensterfarbe in den Farben des angezeigten Tabs, mit Schatten, Deckkraft 0,85, über einem Ziel 0,5 (`.over-target`), auf Symbolbreite nur Symbol und Streifen (`.icon-only`). Nach dem Loslassen, mit Escape und beim Loslassen über dem Terminal ist es weg.
- **Ursache:** Die Kopie trägt die Klassen der Zeile. `.side-row` (`position: relative`, gedämpfte Schrift) gewann gegen `.tab-ghost` in app.css, weil sidebar.css später geladen wird; dazu hätte `.side-row.active` dem angezeigten Tab im dunklen Design eine durchscheinende Fläche ohne grossen Schatten gegeben und `.side-tab.member` das Abbild eines Tabs aus einer Gruppe um 14 px von der Maus weggeschoben.
- **Ort:** Die ganze Regel steht als `.tab-ghost.side-ghost` in sidebar.css, nach den Regeln der Zeilen: Mit zwei Klassen gewinnt sie gegen `.side-row`, durch ihren Platz gegen `.side-row.active` und `.side-tab.member`. In app.css steht keine Regel mehr für das Abbild. (Geändert mit Ticket 80: Die Tab-Leiste hat dort wieder ihre eigene Regel, `.tab.tab-ghost` und `.mi.tab-ghost`; eine Zeile der Seitenleiste trägt weder `.tab` noch `.mi`.) `test/renderer/sideDrag.test.ts` prüft am CSS die Lage und dass keine Regel der Zeile etwas davon überschreibt.
- **Sonst unverändert:** Marke, hervorgehobenes Ziel, blasse Zeile, Befehle und Abbrechen; geprüft in einer Test-App über CDP mit demselben Skript vor und nach der Korrektur. Einzelheiten in Ticket 79.

**Navigation wählbar: Tab-Leiste oben oder Seitenleiste links (Ticket 80, Wunsch des Nutzers vom 2026-12-16):**
- **Wahl:** `Settings.tabLayout` (`'tabbar' | 'sidebar'`) im Kern, wie das Design pro Rechner gespeichert, Standard `'tabbar'`. Gelesen tolerant (fehlt die Angabe wie in 0.11.0 oder ist sie unbekannt: Tab-Leiste), ohne neue Schema-Version; eine unbekannte Darstellung als Befehl (`updateSettings`) ändert nichts. Kein Teil des gespeicherten Zustands der Tabs, `GUEST_COMMANDS` unverändert; der Gast bekommt die Wahl des Gastgebers nicht (`ComputerSnapshot.settings` hat nur die Konten), jeder Rechner zeigt die Tabs eines anderen in seiner eigenen Wahl.
- **Bedienung:** In den Einstellungen unter „Darstellung“ die Zeile „Tabs“ mit „Tab-Leiste oben“ und „Seitenleiste links“ wie beim Design, darunter der Satz, dass mit der Tab-Leiste die Angaben zu Claude unten im Balken stehen; in der Befehlspalette „Tabs: Seitenleiste links“ bzw. „Tabs: Tab-Leiste oben“ (gehört dem eigenen Rechner, auch beim Zuschauen).
- **Wechsel sofort:** `WindowLayout.tsx` setzt beide Darstellungen in denselben Aufbau (Titelleiste, `.workbench` mit der Seitenleiste oder einem leeren Platz, `.workpane` mit der Terminal-Fläche und mit der Tab-Leiste dem Balken). Die Terminal-Fläche steht in beiden an derselben Stelle im Baum; React behält sie, die Terminals behalten Inhalt, Grösse und Fokus. Titelleiste (`TabBar` bzw. `SideTitleBar`), Seitenleiste und Balken sind nach Rechner und Darstellung geschlüsselt und entstehen neu. Breite und Zustand der Seitenleiste (`thub.sidebar`) hält `App.tsx` immer, auch während die Tab-Leiste gezeigt wird; `--side-w` setzt nur die gezeigte Seitenleiste.
- **Tab-Leiste oben:** der Stand von `4e8924f` (vor Ticket 77, mit den Tickets 75 und 76) zurückgeholt: Tabs in der Titelleiste, Gruppen-Tab mit Liste, Linie und Marke der Projektfarbe, Ziehen in Leiste und Liste, Verbrauchsbalken mit Konto, Auswahl, Rückfrage und Stufen, Hinweise über dem Balken (`StackMeasures.bottomBar`). Was Ticket 77 nur der Seitenleiste gebracht hat (Fuss, Symbolbreite, Breite ziehen, Knopf zum Zuklappen, kein Fuss in normalen Terminals), gilt dort nicht. Die Stellen oben, die „Geändert mit Ticket 77“ für Tab-Leiste, Gruppen-Tab, Liste, Linie, Marke und Balken tragen, gelten für diese Darstellung wieder in der Fassung vor Ticket 77.
- **Gemeinsam statt doppelt:** Was beide brauchen, steht einmal da: die Menüs an Tab, Gruppe und `+` (`useTabMenus.tsx`), `+` mit Pfeil (`NewTabButtons.tsx`), die Knöpfe rechts (`TitleButtons.tsx`), Tooltip einer Gruppe (`GroupTipContent`, `TipRows`), `RenameInput`, `keepTerminalFocus`, Abbild und Klick nach dem Ziehen (`dragDom.ts`: `createGhost`, `swallowNextClick`), die Grundrechnungen fürs Ziehen (bleiben in `tabs/sidebar/sideDrag.ts`, die Leiste nimmt sie von dort), beim Verbrauch `AccountSwitcher`, `UsageTooltipContent`, `useLoginRefreshOnce`, `MiniBar`, `usageLimits` (die Zeile des Balkens baut darauf auf), `usageTooltip` und `usageAccount.ts` samt `accountLabelText`. Eigen bleiben, was sich unterscheidet: Tab und Gruppen-Tab gegenüber Zeile und Kopfzeile, das Ziehen im DOM (`useTabDrag` waagrecht mit Liste, `useSideDrag` senkrecht), Balken und Fuss.
- **Abbild beim Ziehen:** in beiden sichtbar und gleich: fest an der Maus, deckend auf der Fensterfarbe, mit grossem Schatten, auch beim angezeigten Tab. Die Leiste hat ihre eigene Regel `.tab.tab-ghost, .mi.tab-ghost` in app.css, nach den Regeln der Tabs, die Seitenleiste `.tab-ghost.side-ghost` in sidebar.css (Ticket 79). Mit zwei Klassen gewinnen beide gegen die Klassen, die die Kopie mitbringt; was nur am Original gilt (`focus`, `dragging`, `drop-into`), nimmt `createGhost` weg. Keine trifft das Abbild der anderen: Eine Zeile trägt weder `.tab` noch `.mi`, ein Tab nie `.side-ghost`. `.tab-ghost.over-target` steht einmal, nach beiden. In `4e8924f` (und 0.10.0) galt für die Leiste `.tab-ghost` allein: Das Abbild eines Eintrags der Liste lag unter dem Fenster (`.mi`: `position: relative`, gefunden beim Umsetzen), das des angezeigten Tabs war im dunklen Design durchsichtig und ohne grossen Schatten (`.tab.active`, gefunden im Review).
- **Tastenkürzel:** `Ctrl+Tab` und `Ctrl+1` … `Ctrl+9` zählen in beiden die Einträge der Leiste (`barEntries`), eine Gruppe als ihr gewählter Tab; der Kern ist dafür unverändert.
- **Geprüft** in Test-Apps über CDP: die Tab-Leiste mit demselben Skript wie ein Build von `4e8924f` (mit `App.tsx` aus `5dad0ef`, weil `4e8924f` schon die Seitenleiste zeigt), die Seitenleiste wie ein Build von `929a91d`, der Wechsel in beiden Richtungen samt Neustart und Update von 0.11.0, zwei Test-Apps mit verschiedener Wahl beim Steuern und Zuschauen. Einzelheiten in Ticket 80.

**Sprach-Knopf neben Claudes Eingabe (Ticket 81, Wunsch des Nutzers vom 2026-12-16, Umfang vom 2026-12-18):**

- **Prinzip:** THub hält die Leertaste. Der Kern schickt Leerzeichen im Takt der Tastenwiederholung von Windows (nach dem ersten 250 ms Pause, dann alle 30 ms, gemessen rund 31 bis 34 ms) an den Tab, auf demselben Weg wie getippte Tasten. Nie Enter.
- **Der Takt läuft im Kern** (`Dictation` in `src/main/workspace/dictation.ts`), nicht in der Oberfläche: Chromium bremst deren Zeitgeber im minimierten Fenster auf rund eine Sekunde (gemessen 950 bis 990 ms statt 30), und Claude hielte die Taste für losgelassen. Und der Kern prüft vor jedem Leerzeichen im selben Schritt, ob der Tab noch taugt: Einstellung an, Shell und Claude laufen, dieselbe Shell wie beim Klick, eigener Rechner steuert, Tab wird angezeigt, Status nicht „wartet“.
- **Ende:** zweiter Klick, jede Eingabe ausser Antworten des Terminals (Fokus, Maus), und alles, was die Prüfung oben verletzt, sofort mit dem Ereignis und nicht erst vor dem nächsten Leerzeichen. Bei `PreToolUse` von `AskUserQuestion` und `ExitPlanMode` endet sie schon vor der Rückfrage, weil Claude auf die Antwort des Hooks wartet. Dazu, wenn Claude von sich aus aufhört (siehe unten), nach 10 Minuten, nach einer Lücke von mehr als einer Sekunde (Ruhezustand), beim Neuladen, Absturz und Hängen der Oberfläche und beim Beenden von THub.
- **So sieht eine Aufnahme aus** (Bild vom echten Claude, 2026-12-18): `listening…` steht allein und rechtsbündig in der Zeile direkt über der oberen Linie der Eingabe. Die Eingabe selbst bleibt, wie sie ist; an der Schreibmarke steht ein Pegelbalken, und die Leerzeichen verschluckt Claude. Nur die Oberfläche hat das Bild des Terminals; sie meldet dem Kern, was sie sieht (`DictationSign`).
  - **Wo THub die Anzeige liest** (`dictationShown`): in dieser Zeile nur, wenn sie am rechten Rand endet und für sich steht, also allein oder mit mindestens drei Leerzeichen Abstand zu etwas anderem, denn dort kann auch eine Antwort von Claude enden; sonst in der ersten Zeile unter der Eingabe (andere Versionen). Weiter unten nie, dort kann eine Liste laufender Agenten stehen. THub zeigt keinen eigenen Text an.
  - **Claude hört von sich aus auf:** `listening…` war zu sehen und fehlt 250 ms lang. Steht danach `keep holding…` da, ist sofort Schluss; liefen die Leerzeichen weiter, begänne die nächste Aufnahme ohne Klick.
  - **Die Eingabe ist weg:** Nach 100 ms endet die Aufnahme, gleich was statt ihr dasteht (Rückfrage, Menü). Ausgenommen ist ein langes Diktat, das den Anfang der Eingabe aus dem Bild schiebt (siehe unten).
  - **Nicht begonnen** heisst: Mindestens 12 Leerzeichen haben sich als Text gesammelt, in mindestens 8 Schritten. Beim Anlaufen erscheinen nur die ersten paar und verschwinden wieder. War `listening…` nie zu sehen, läuft die Aufnahme trotzdem, bis der Nutzer sie beendet, höchstens 10 Minuten. Nur wenn Claude 5 Sekunden lang gar nichts ausgibt, hängt es, und sie endet ebenfalls als „nicht begonnen“. Der Knopf ist dann rot, pulsiert aber nicht.
- **Bremse im verdeckten Fenster:** Solange eine Aufnahme läuft oder ihre Leerzeichen noch wegzuräumen sind und das Fenster verdeckt ist, löst der Kern die Bremse der Oberfläche (`releaseThrottle`, wie für die Spiegel der Fernsteuerung). Sonst merkte sie erst nach 1 bis 2 Sekunden, dass Claude aufgehört hat. Nur verdeckt, denn gelöst meldet sich die Seite immer als sichtbar, und der Countdown der Hinweise liefe ab; der Kern merkt sich „verdeckt“, bis das Fenster nach vorne kommt oder die Aufnahme vorbei ist. Spiegel und Aufnahme halten sie unabhängig voneinander gelöst (`SharedRelease`); gesetzt wird sie mit dem Letzten.
- **Claudes Eingabe** ist eine Zeile mit `❯` (auch `>` oder `!`) direkt unter einer Linie, mit einer zweiten Linie darunter (`findClaudePrompt`). Strenger als `findInput`, weil auch eine Auswahlliste einen Cursor hat; der Klick verlangt dazu den Cursor in der Eingabe. Ein langes Diktat schiebt ihren Anfang aus dem Bild. Während der Aufnahme genügen dann eingerückte Zeilen zwischen zwei Linien ohne Zeiger einer Auswahl, denn Claude kann die Eingabe in ihrem Rahmen scrollen (`overflowedPrompt`). Füllte sie vorher schon das halbe Bild, genügt die unterste Linie, wenn darüber bis zum Bildrand nur eingerückte Zeilen stehen und darunter kein Zeiger. Der Knopf behält dann seinen Platz und bleibt bedienbar.
- **Klick, wenn die Eingabe gerade nicht bereit ist:** Claude hat den Cursor beim Zeichnen kurz anderswo, der Nutzer hat in den letzten 250 ms getippt, oder die Leerzeichen der vorigen Aufnahme sind noch nicht weg. Der Klick wartet bis zu 1,5 Sekunden und beginnt dann von selbst; gelingt es nicht, kommt ein Hinweis. Eine Taste, ein anderer Tab und ein zweiter Klick lassen ihn verfallen. Fehlt der Cursor länger als 1 Sekunde, wird der Knopf blass; kürzere Lücken ändern nichts.
- **Eigene Leerzeichen entfernen,** wenn welche in der Eingabe stehen geblieben sind: mit Rücktasten in einem Zug, sobald die Eingabe 500 ms lang gleich blieb, und nur vor demselben Text wie zuvor (`blanksToErase`). Stehen genau so viele da, wie THub schickte, und sind sie nach und nach erschienen, gehen alle weg. Hat Claude etwas zum Diktat angezeigt und damit aufgehört, gehen die weg, die seit dem letzten Text dazukamen. Stimmt die Zahl nicht, bleibt alles stehen: Ein hängendes Claude könnte noch zu hören beginnen und sie selbst entfernen, und die Rücktaste träfe den Text des Nutzers. Lieber ein Leerzeichen zu viel als ein Zeichen zu wenig. Aus demselben Grund entfernt THub nichts, wenn das Bild die letzte Taste vor dem Klick noch nicht zeigt (die Schreibmarke hat sich seither nicht bewegt, und es ist keine 2 Sekunden her), nach einer Eingabe des Nutzers und in einer Rückfrage (der Kern meldet das mit `closed`).
- **Diktat bereit?** Der Kern liest bei jedem Klick `voice` aus der `settings.json` des Kontos, mit dem der Tab läuft: nur `enabled: true` mit `mode: "hold"` oder ohne `mode`; ohne `voice.enabled` zählt das ältere `voiceEnabled: true`, das Claude Code weiter liest. Sonst schickt der Klick nichts und zeigt den Hinweis. THub schreibt die Datei nie.
- **Ort und Aussehen** (Wunsch des Nutzers vom 2026-12-18): ein Kreis von 28 px mit einem Symbol von 16 px, mittig auf der Zeile mit dem `❯`, mit 2 px Abstand zur Kante der Karte und zum Text. Die Klickfläche ist der ganze Rand, 32 px breit und 36 px hoch (bei grosser Schrift so hoch wie die Zeile). Die Karte hat links nur 16 px Innenabstand; die übrigen 16 kommen von rechts, aus den 14 px, die der FitAddon für den in Claude-Tabs ausgeblendeten Scrollbalken frei hält (Ticket 58), und 2 der 6 px Innenabstand. Die Ansicht rückt als Ganzes (Klasse `voiced`, `--voice-shift`) und bleibt gleich breit, deshalb ändert sich die Spaltenzahl nicht. Ohne Sprach-Knopf steht alles wie vorher. Eine neue Lage gilt nach 100 ms Ruhe, wie bei den Hinweisen.
- **Verworfen:** eine Frist bis zum Beginn (am echten Claude gescheitert), Pegelbalken und mitgeschriebener Text als Zeichen der Aufnahme (ein versetzter Cursor sieht gleich aus), das Erkennen von Menüs an ihrem Aussehen, ein breiterer Rand auf Kosten von Spalten, ein Takt in der Oberfläche (Bremse im Hintergrund, Wettläufe mit dem Status), eine feste Zahl Rücktasten ohne Blick ins Bild (löschte Text, wenn Claude Leerzeichen verschluckt), das Lösen der Bremse für den Takt statt eines Takts im Kern (die Oberfläche kann auch neu laden oder hängen).

**Taste für die Aufnahme und Enter (Ticket 83, Wunsch des Nutzers vom 2026-12-18):**

- **Ein Weg:** Die Taste drückt den Sprach-Knopf, im Fenster und aus anderen Programmen. Alle Regeln von Ticket 81 gelten unverändert. Aus anderen Programmen geht es auch, wenn der Tab nach oben gescrollt und der Knopf deshalb blass ist: Den Grund sähe der Nutzer dort nicht.
- **Welche Taste:** Die Regeln stehen in `src/shared/voiceKey.ts`, damit auch der Kern prüft, was er lädt und importiert; eine unerlaubte gilt als keine, denn sie fehlte sonst in ganz Windows. Kürzel von THub und AltGr prüft die Oberfläche beim Drücken (`voiceKeyChoice.ts`). Buchstaben zählen nach dem Zeichen, nicht nach der Position: So meldet Windows sie an, und auf der Schweizer Tastatur sind Z und Y vertauscht.
- **Enter wird im Kern zurückgehalten** (`Dictation`). Es beendet die Aufnahme; danach meldet die Oberfläche, was sie in der Eingabe sieht (`dictationText`), und der Kern schickt genau ein Enter, wenn im selben Schritt noch alles stimmt: Einstellung, angezeigter Tab, dieselbe Shell, Claude läuft, Status nicht „wartet“, kein Gast. Kam in den letzten 20 ms noch eine Ausgabe, kann das Bild überholt sein; dann sieht die Oberfläche noch einmal hin. Ein Enter zu viel bestätigte womöglich eine Rückfrage, die der Nutzer nie gesehen hat; im Zweifel geht deshalb keines ab.
- **Fertig ist der Text,** wenn Claude nichts mehr zum Diktat anzeigt, links der Schreibmarke nichts abgedunkelt ist (so zeigt Claude laut Dokumentation Vorläufiges) und die Eingabe ruhig bleibt: 500 ms, wenn `Transcribing…` zu sehen war und verschwunden ist, sonst 2,5 Sekunden. Ohne dieses Zeichen ist nicht zu erkennen, ob über eine langsame Verbindung noch etwas kommt.
- **Kein Enter** geht ab: ohne Text links der Schreibmarke (rechts davon kann Claudes Vorschlag stehen, und Enter nähme ihn an), wenn seit dem Beginn kein Text dazugekommen ist (ein früherer Entwurf bliebe sonst nicht stehen, und aus einem anderen Programm sieht man ihn nicht), nach `autoSubmit`, wenn Claude nicht zugehört hat, wenn die Eingabe 100 ms lang fehlt, nach jeder anderen Eingabe, einem zweiten Druck oder Klick, einem Tabwechsel, einer Rückfrage, dem Neuladen und nach 15 Sekunden.
- **Tasten in ganz Windows** (`VoiceKeys` in `src/main/voiceKeys.ts`, `globalShortcut` von Electron): Im Vordergrund ist nichts angemeldet. Im Hintergrund die gewählte Taste und, nur von Beginn bis Ende einer Aufnahme, Enter; ohne Taste, die dort wirkt, auch Enter nicht. Mit dem ersten Druck ist Enter wieder frei, bevor THub etwas anderes tut. Eine Grenze im Hauptprozess (10 Minuten und 10 Sekunden) gibt es auch frei, wenn das Ende einer Aufnahme nie gemeldet wird; beim Beenden von THub wird alles frei.
- **Gehalten zählt die Taste einmal:** Windows meldet eine gehaltene angemeldete Taste immer wieder, zuerst nach bis zu einer Sekunde. Meldungen, die dichter als 1,1 Sekunden aufeinander folgen, gelten als ein Druck.
- **Beginn im verdeckten Fenster:** Der Kern löst die Bremse der Oberfläche schon mit dem Druck, für höchstens 3 Sekunden; danach hält die Aufnahme sie gelöst.
- **Anzeigefenster** (`src/main/voiceOverlay.ts`, Seite in `src/renderer/voice/`): nur, solange THub im Hintergrund ist. Nicht fokussierbar, ohne Aktivierung gezeigt, nicht in Taskleiste und Alt+Tab, durchlässig für Klicks. Seine Seite hat weder Preload noch Node und eine eigene, engere CSP; was sie zeigt, steht im Anker ihrer Adresse und wird nur als Text gesetzt.
- **Testmodus:** Der Port greift nie auf `globalShortcut` zu, und das Fenster entsteht nie; beides steht nur in der Ausgabe.
- **Verworfen:** ein Enter nach einer festen Zeit (halber Satz bei langsamer Verbindung), `Transcribing…` als Bedingung (nicht belegt, wo es steht), ein Tastatur-Hook statt `globalShortcut` (läse jede Taste des Nutzers mit).

### Rechner wach halten

Umsetzung: Ticket 28.

- **Durch die Freigabe der Fernsteuerung** (Ticket 70, [Spezifikation](fernsteuerung.md), „Wachhalten“): Die wirksame Stufe ist seither die höhere aus zwei Gründen, von Hand (dieser Abschnitt) und durch die Freigabe („nur Rechner“, solange die Freigabe und ihre Einstellung an sind und der Rechner am Netzteil hängt oder keinen Akku hat). Ein steuernder Rechner kann beide Gründe bis zum nächsten Aufwachen mit Eingabe am Rechner aussetzen. Der Schalter zeigt weiter nur die eigene Wahl; sein Tooltip nennt die Freigabe. Ein Fehler beim Wachhalten durch die Freigabe schaltet weder die Freigabe noch den Schalter aus.
- **Zweck:** Lange Claude-Sessions, Builds und Testläufe sollen weiterlaufen, während der Nutzer nicht am Rechner ist, ohne dass Windows nach der eingestellten Zeit in den Energiesparmodus geht. Bisher liess der Nutzer dafür in einzelnen Claude-Sessions ein Wachhalte-Skript starten: PowerShell, das in einer Schleife `SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED)` aufruft. THub übernimmt das mit derselben Wirkung und bietet zusätzlich eine Stufe, die auch den Bildschirm anlässt.
- **Stufen:**
  - **Nur Rechner:** Windows geht nach einer Zeit ohne Eingabe nicht in den Energiesparmodus. Der Bildschirm schaltet sich nach der eingestellten Zeit weiterhin aus, und die Sperre greift wie gewohnt. Das entspricht dem bisherigen Skript.
  - **Rechner und Bildschirm:** zusätzlich bleibt der Bildschirm an und wird nicht abgedunkelt.
  - Die Energieeinstellungen von Windows bleiben in beiden Stufen unverändert. THub simuliert keine Eingaben.
- **Technik:** kein Skript und kein eigener Prozess.
  - Der Hauptprozess stellt über koffi (wie die Prozess-Sonde) Energie-Anforderungen bei Windows. Beim ersten Einschalten erzeugt er eine Anforderung mit `PowerCreateRequest`, als Grund der einfache Text „THub hält den Rechner wach“ (`POWER_REQUEST_CONTEXT_SIMPLE_STRING`).
  - „Nur Rechner“ setzt darauf `PowerSetRequest(…, PowerRequestSystemRequired)`; „Rechner und Bildschirm“ setzt zusätzlich `PowerRequestDisplayRequired`. Ausschalten hebt die gesetzten Arten mit `PowerClearRequest` auf.
  - Wechselt die Stufe bei eingeschaltetem Wachhalten, setzt THub zuerst die neue Art und hebt danach die nicht mehr gewünschte auf, damit keine Lücke entsteht.
  - Endet THub, auf welchem Weg auch immer (auch bei einem Absturz), gibt Windows die Anforderung mit dem Prozess frei. Es bleibt nichts zurück.
  - Die Anforderung erscheint in `powercfg /requests` (braucht Administratorrechte) unter `SYSTEM` bzw. zusätzlich `DISPLAY`, mit dem Grund.
  - **Verworfen:** `powerSaveBlocker` von Electron. `prevent-app-suspension` stellt unter Windows eine `PowerRequestExecutionRequired`-Anforderung (Chromium, `services/device/wake_lock/power_save_blocker/power_save_blocker_win.cc`). Laut Microsoft hält diese nur auf Rechnern mit klassischem Standby (S3) auch das System wach. Der Rechner des Nutzers hat Modern Standby (`powercfg /a`: „Standby (S0 Niedriger Energiestand – Leerlauf)“), dort wäre die Wirkung nicht gesichert. `prevent-display-sleep` setzt unter Windows 11 nur `PowerRequestDisplayRequired`.
  - **Verworfen:** ein mitgeliefertes PowerShell-Skript als eigener Prozess. Es könnte nach einem Absturz von THub weiterlaufen, braucht `powershell.exe` und scheitert im Constrained Language Mode.
- **Eingeschaltet bleiben:**
  - An/aus und die Stufe sind Einstellungen (`keepAwake`, Standard aus; `keepAwakeMode` mit `system` oder `display`, Standard `system`) und stehen im gespeicherten Zustand.
  - Beenden von THub, Windows-Abmeldung und Absturz ändern sie nicht. Beim nächsten Start stellt der Kern die Anforderung von selbst wieder, sobald er den Zustand geladen hat.
  - Ein Neustart des Rechners startet THub nicht, solange „Mit Windows starten“ aus ist (Ticket 48, Spezifikation [Aufgaben](aufgaben.md#überblick)); das Wachhalten beginnt dann mit dem nächsten Start von THub.
  - Eine zweite Instanz stellt keine Anforderung.
- **Kern:**
  - Er besitzt beide Einstellungen und meldet über den Port **Wachhalten** die wirksame Stufe (aus, nur Rechner, Rechner und Bildschirm): einmal beim Start mit dem geladenen Zustand, danach bei jeder Änderung, die die wirksame Stufe ändert.
  - Der Port ist idempotent: Dieselbe Stufe zweimal ergibt eine einzige Anforderung.
  - Umgeschaltet wird über den bestehenden Befehl `updateSettings` mit `keepAwake` und `keepAwakeMode`.
  - Eine Änderung der Stufe bei ausgeschaltetem Wachhalten schaltet es nicht ein; das tut nur die Wahl im Pfeil-Menü (siehe unten), die beides zusammen ändert.
- **Oberfläche:**
  - **Platz:** in der Titelleiste links neben dem Zahnrad, rechts von der freien Zieh-Fläche, deren Mindestbreite bleibt. Schalter und Pfeil sind von der Zieh-Fläche ausgenommen.
  - **Schalter:** ein Symbol für die gewählte Stufe (Kaffeetasse für „nur Rechner“, Bildschirm für „Rechner und Bildschirm“) und ein kleiner Schalter im Stil der Schalter im Einstellungsdialog, neutral ohne Akzentfarbe, in der Höhe der Symbolknöpfe. Symbol und Schalter sind eine einzige Schaltfläche (`role="switch"`, `aria-checked`, Name „Rechner wach halten“), per Tab erreichbar; Leertaste und Enter schalten um. Ausgeschaltet ist das Symbol gedämpft, eingeschaltet in voller Textfarbe.
  - **Ein Klick** auf den Schalter schaltet ein oder aus, mit der gewählten Stufe.
  - **Pfeil-Menü:** Der Pfeil rechts neben dem Schalter öffnet ein Menü wie der Pfeil neben dem `+`, mit den Einträgen „Nur Rechner wach halten“ und „Rechner und Bildschirm wach halten“, je mit ihrem Symbol. Die gewählte Stufe hat ein Häkchen. Eine Wahl setzt die Stufe und schaltet das Wachhalten ein; die schon laufende Stufe noch einmal zu wählen, ändert nichts und schaltet nicht aus.
  - **Tooltips:** Schalter „Rechner wach halten: aus“, „Rechner wach halten: an“ bzw. „Rechner und Bildschirm wach halten: an“; Pfeil „Stufe wählen“.
  - **Befehlspalette:** „Rechner wach halten“ und „Rechner und Bildschirm wach halten“ (setzen die Stufe und schalten ein, wie das Pfeil-Menü), bei eingeschaltetem Wachhalten zusätzlich „Wachhalten beenden“. Kein Tastenkürzel, kein Eintrag im Einstellungsdialog.
- **Testmodus:** Mit `THUB_TEST_HIDDEN=1` stellt THub keine echte Anforderung, sondern schreibt „Testmodus: THub würde jetzt den Rechner wach halten.“, „… den Rechner und den Bildschirm wach halten.“ bzw. „… nichts mehr wach halten.“ in die Ausgabe.
- **Fehler** (Ticket 31; bis dahin blieb die Einstellung stehen, und der Fehler stand nur in der Ausgabe des Hauptprozesses):
  - Der Port meldet dem Kern, wenn eine Stufe nicht gesetzt werden konnte, mit dem Grund (Windows lehnt ab, koffi lädt nicht, anderes System als Windows mit 64 Bit).
  - Scheitert das Einschalten oder ein Wechsel der Stufe, auch beim Start mit gespeichertem „an“: Der Port hebt auf, was er dabei schon gesetzt hatte; der Kern schaltet das Wachhalten aus und speichert das (die Stufe bleibt), und unten rechts erscheint der Hinweis „Rechner wach halten ausgeschaltet“ mit dem Grund. Erneut versuchen heisst: den Schalter wieder einschalten.
  - Scheitert das Aufheben, bleibt die Einstellung wie gewählt, und der Hinweis „Wachhalten liess sich nicht beenden“ sagt, dass Windows womöglich weiter wach hält, bis THub endet.
  - Ein Fehler für eine Stufe, die inzwischen nicht mehr gewünscht ist, ändert nichts und zeigt keinen Hinweis.
  - Der Hinweis ist **als Fehler markiert:** Fehlersymbol (Kreis mit Ausrufezeichen) und Rand der Karte in der Fehlerfarbe `--danger` (wie beim Gefahr-Knopf), für Screenreader `role="alert"`. Beide Fehlerfälle sehen gleich aus, nur Titel und Grund unterscheiden sich.
  - Er gehört zu keinem Tab: Er bleibt, bis `×` oder ein Klick ihn schliesst, erscheint auch bei „Hinweise im Fenster: aus“, steht höchstens einmal da (mit dem letzten Grund) und kommt nach einem Neustart nicht wieder.
  - Der Fehler steht zusätzlich in der Ausgabe des Hauptprozesses. Im Testmodus lässt `THUB_TEST_KEEPAWAKE_FAIL=1` jede Anforderung scheitern.
- **Grenzen:**
  - Zuklappen des Deckels, der Ein-/Aus-Knopf und „Energie sparen“ im Startmenü versetzen den Rechner trotzdem in den Energiesparmodus; Windows hebt die Anforderungen dabei auf.
  - Im Akkubetrieb beendet Windows auf Rechnern mit Modern Standby die Anforderung, den Rechner wach zu halten, 5 Minuten nach Ablauf der eingestellten Zeit bis zum Energiesparmodus. Über Nacht braucht der Rechner deshalb das Netzteil.
  - Ob eine von einer Firmenrichtlinie vorgegebene Sperre nach Inaktivität in der Stufe „Rechner und Bildschirm“ ausbleibt, hängt von deren Einrichtung ab. THub umgeht sie nicht; das Verhalten wird von Hand geprüft.
  - Ein Administrator kann die Anforderungen eines Programms übergehen (`powercfg /requestsoverride`).
  - Der Ruhezustand bei fast leerem Akku greift weiterhin.

### App-Symbol

Umsetzung: Ticket 29.

- **Ausgangslage:** Weder electron-builder noch das Fenster bekommen bisher ein eigenes Symbol. THub zeigt deshalb überall das Standardsymbol von Electron.
- **Wo das Symbol erscheint:**
  - als Symbol von `THub.exe` und damit in Taskleiste, `Alt+Tab`, Startmenü, Desktop-Verknüpfung und beim Anheften an die Taskleiste;
  - im Installer, im Deinstaller und im Eintrag unter „Installierte Apps“;
  - am Fenster über die Option `icon` von `BrowserWindow`, damit auch `npm start` nicht das Electron-Symbol zeigt.
  - **Nicht** in der Titelleiste von THub selbst; die bleibt wie im Prototyp.
- **Gestaltung** (am 2026-11-22 an vier Entwürfen in `prototype/icon.html` gewählt: Entwurf C in Graphit):
  - **Motiv:** zwei gestapelte Terminals, also mehrere Sessions, die bleiben. Vorne ein helles Terminal mit dem Prompt `>_`, dahinter versetzt nach rechts oben ein zweites, gedämpftes; zwischen beiden eine schmale Lücke.
  - **Farben (Graphit):** Kachel mit abgerundeten Ecken im Verlauf von `#44444d` (oben links) nach `#17171b` (unten rechts), in den kleinen Grössen flach `#26262c`; eine feine helle Innenkante (Weiss, 18 % Deckkraft), damit sich die Kachel auch auf einer dunklen Taskleiste abhebt. Vorderes Terminal `#f4f4f5`, hinteres dieselbe Farbe mit 42 % Deckkraft, Prompt `#1c1c21`. Damit bleibt das Symbol neutral wie die Oberfläche, ohne Akzentfarbe.
  - **Von Hand nachgezogen:** 16, 20 und 24 px haben eigene Vorlagen auf ganzen Pixeln. In 16 und 20 px ist das vordere Terminal so gross wie möglich, vom hinteren bleibt oben und rechts ein Rand, und der Prompt besteht aus einzelnen Pixeln. Ab 32 px wird die grosse Vorlage (256 px) verkleinert.
  - Vorgaben, die dabei galten: passt zum Look von THub (Stil wie Warp, Linear oder Raycast); ab 16 px lesbar; auf heller und dunkler Taskleiste gut erkennbar; keine fremden Marken, auch nicht der Claude-Stern von den Tabs.
- **Dateien:**
  - Vorlagen `resources/icon/icon-16.svg`, `icon-20.svg`, `icon-24.svg` und `icon-256.svg`; sie sind die Quelle.
  - Daraus erzeugt `npm run icon` (`scripts/build-icon.cjs`) die `resources/icon/icon.ico` mit 16, 20, 24, 32, 40, 48, 64 und 256 px, die Grössen, die Windows bei 100 % bis 200 % Skalierung und in grossen Ansichten anfragt. Chromium zeichnet jede Grösse aus ihrer Vorlage (Electron, unsichtbar); `scripts/ico.cjs` schreibt die Datei ohne weitere Abhängigkeiten.
  - Unter 256 px stehen die Bilder als 32-Bit-Bitmap mit Alphakanal in der `.ico`, so wie jede Windows-Komponente sie liest; 256 px als PNG.
  - Die `.ico` liegt im Repository, damit `npm run dist` ohne vorheriges `npm run icon` funktioniert. Wer eine Vorlage ändert, erzeugt sie neu und committet beides.
  - electron-builder nimmt sie für `THub.exe`, Installer und Deinstaller (`build.win.icon`); `build.mjs` legt sie als `dist/icon.ico` für das Fenster ab.

### Versionsnummer

Umsetzung: Ticket 30.

- **Eine Quelle:** `version` in `package.json`. electron-builder nimmt sie für den Namen des Installers, die Datei- und Produktversion von `THub.exe` und den Eintrag unter „Installierte Apps“.
- **Schema** `Haupt.Neben.Korrektur` (Semantic Versioning): Der erste Installer mit Versionsnummer ist **0.2.0**; davor hiess jeder Installer 0.1.0, und 0.0.2 wäre niedriger gewesen. Solange THub in Entwicklung ist, bleibt die erste Stelle 0: neue Funktionen erhöhen die zweite Stelle (0.3.0), reine Korrekturen die dritte (0.2.1). 1.0.0 erst, wenn der Nutzer THub für fertig erklärt.
- **Anzeige:** im Einstellungsdialog unten in der Seitenleiste (seit Ticket 56) eine gedämpfte Zeile „THub 0.2.0“.
  - Unpaketiert steht zusätzlich „Entwicklung“.
  - Kein Commit: Die Zeile mit Commit und „+ Änderungen“ (Installer 0.2.0) war dem Nutzer zu viel; seit dem 2026-11-22 steht nur die Version da. Dass ein Installer genau einem Commit entspricht, sichert der Tag `v<Version>`.
  - Ein Klick kopiert die Zeile (Tooltip „Version kopieren“), ebenso der Befehl „Version kopieren“ in der Palette. Im Testmodus geht das in die eigene Zwischenablage.
- **Änderungen** stehen je Version in `CHANGELOG.md`: Datum, was neu ist und was korrigiert wurde, mit Ticketnummern.
- **Neuer Installer für den Nutzer:** Version erhöhen (falls sich an der App etwas geändert hat), `CHANGELOG.md` ergänzen, committen, Tag `v<Version>` setzen, dann erst `npm run dist`. So entspricht jeder Installer genau einem Commit mit Tag.
- Die App-Kennung `ch.custom.thub` bleibt, damit ein neuer Installer die bestehende Installation ersetzt.
- **Nicht dabei:** Auto-Update, Prüfung auf neue Versionen, eine eigene Seite „Über THub“.

### Deinstallation

Umsetzung: Tickets 48 und 55. Der Deinstaller ist der von electron-builder mit eigenem Skript [`resources/installer/installer.nsh`](../../resources/installer/installer.nsh), eingebunden über `build.nsis.include`.

- **Erste Seite** „THub deinstallieren“ mit dem Häkchen „Auch alle Daten von THub löschen (Tabs, Verlauf, Aufgaben, die weiteren Claude-Konten und die Kopplungen der Fernsteuerung)“, anfangs aus (Spezifikation [Mehrere Claude-Konten](claude-konten.md#deinstaller), User Stories 55 bis 58; die Kopplungen seit Ticket 72, [Fernsteuerung](fernsteuerung.md), „Datenmodell“ → Löschen). Sie ersetzt die Willkommensseite von electron-builder. Der Vermittler der Fernsteuerung bleibt bei Cloudflare.
- **Ohne Häkchen** bleibt der Datenordner `%APPDATA%\THub` stehen, damit eine Neuinstallation nichts verliert.
- **Mit Häkchen** löscht der Deinstaller den Datenordner ganz, nachdem THub beendet ist (läuft es noch, fragt electron-builder nach dem Beenden). Was sich nicht löschen lässt, bleibt liegen, ohne dass die Deinstallation scheitert; eine Meldung nennt den Ordner.
- **Wessen Ordner:** nur der des Kontos, das an der Windows-Sitzung angemeldet ist. Erhöht sich der Deinstaller über das UAC-Plugin (Installation für alle Benutzer), womöglich mit einem anderen Administrator-Konto, liefert der nicht erhöhte Deinstaller den Ordner (`UAC_AsUser_Call`). Sonst nimmt er seinen eigenen Ordner nur, wenn er unter dem Konto der Sitzung läuft (`GetUserNameExW` gegen `WTSQuerySessionInformationW`). Jeder Ordner muss ein absoluter Pfad sein, der auf `\THub` endet. Lässt sich so kein Ordner bestimmen, löscht der Deinstaller nichts und sagt es.
- **Nie gelöscht wird** bei einem Update (der neue Installer ruft den alten Deinstaller mit `/S` und `--updated` auf), bei einer stillen Deinstallation (`/S`) und nie etwas ausserhalb des Datenordners: nicht `.claude` und `.claude.json`, nicht `%APPDATA%\THub-dev` und `%APPDATA%\TermHub`, nicht das Ziel einer Junction im Datenordner, nicht der Ordner eines anderen Kontos. Deshalb löscht der Deinstaller mit `rmdir /s` von cmd statt mit `RMDir /r` von NSIS, das Junctions folgt, und gibt cmd den Ordner über eine Umgebungsvariable und mit `/v:off`, damit `%` und `!` in einem Benutzernamen nichts ersetzen.
- **Autostart:** Jede echte Deinstallation entfernt den Eintrag „Mit Windows starten“, ein Update nicht (Ticket 48, Spezifikation [Aufgaben](aufgaben.md#weitere-hinweise), „Deinstallation“).

### App-Verhalten

- **Nur eine Instanz:** Ein zweiter Start gibt sofort auf und holt das bestehende Fenster nach vorne, auch aus minimiertem Zustand. Er startet keine Shells und keinen Server, schreibt keine Hook-Datei und keinen Zustand.
- **Fenster** öffnet mit gespeicherter Grösse, Position und Maximiert-Zustand. Liegt die gespeicherte Position ausserhalb aller Bildschirme (zum Beispiel nach dem Abziehen eines Monitors), wird das Fenster auf dem Hauptbildschirm zentriert.
- **Beenden:**
  - Ist die Freigabe der Fernsteuerung an, fragt THub beim Schliessen des Fensters nach und sichert Zustand und Verlauf schon, wenn die Rückfrage erscheint; bei Abmeldung, Neustart und Herunterfahren von Windows fragt es nicht (Ticket 70, [Spezifikation](fernsteuerung.md), „Schliessen“). Ohne Freigabe gilt, was hier folgt.
  - Das Schliessen des Fensters wird abgefangen. THub friert die Claude-Zuordnungen ein, fordert vom Renderer den aktuellen Verlauf an (mit Zeitlimit von etwa 2 Sekunden) und sichert den Zustand. Danach beendet es alle Shells, wartet wie bisher höchstens einige Sekunden und beendet die App.
  - Bei einer Windows-Abmeldung oder einem Neustart (die Ereignisse `query-session-end` bzw. `session-end` des Fensters) friert THub sofort ein und schreibt synchron mit dem zuletzt periodisch gesicherten Verlauf, weil der Renderer dann womöglich nicht mehr antwortet.

## Testentscheidungen

### Was einen guten Test ausmacht

- Getestet wird **äusseres Verhalten** an der Schnittstelle des Moduls, nicht dessen Innenleben. Ein Test beschreibt, was ein Nutzer erleben würde („nach einem Neustart wird die Claude-Session mit `--resume` im Session-Ordner fortgesetzt“), und bleibt grün, wenn der Kern intern umgebaut wird.
- Nachgemacht wird nur an den **Systemgrenzen** (die Ports), nie interne Teile des Kerns.
- Hook-Ereignisse in Tests haben die Form, die Claude Code laut Dokumentation tatsächlich schickt.
- Tests laufen in Temp-Ordnern mit eigenem Datenordner. Sie setzen die Umgebung gestarteter Prozesse ausdrücklich und entfernen geerbte `THUB_*`-Variablen, damit sie nie eine laufende THub-Instanz ansprechen, auch wenn der Testlauf selbst in einem THub-Tab läuft.

### Teststelle 1: Workspace-Kern (Hauptteil der Tests)

- Der Kern wird ohne Electron und ohne Fenster in Node gestartet, mit allen Ports nachgemacht:
  - Terminal-Backend: zeichnet Startaufträge auf (Programm, Argumente, Ordner, Umgebung, Startbefehl) und lässt den Test rohe Ausgabestücke und Prozessende einspeisen;
  - Speicher im Arbeitsspeicher;
  - steuerbare Uhr;
  - steuerbare Prozess-Sonde (Prozessbäume);
  - nachgemachtes System (vorhandene Ordner, Benutzerordner, Bildschirme).
- Die **lokale Schnittstelle läuft echt** auf `127.0.0.1`. Tests schicken echte HTTP-Anfragen: Meldungen des Starters und dokumentierte Hook-Nutzdaten mit Tab-Kennung und Token.
- Ein **Neustart** wird simuliert, indem ein neuer Kern auf demselben gespeicherten Zustand erzeugt wird.
- Geprüft werden unter anderem:
  - **Tabs:** anlegen (Standardordner, „in …“, Shell-Wahl, Position rechts vom aktiven), automatische Namen und Gleichstand, Umbenennen, Duplizieren, Umsortieren, Schliessen, Andere schliessen.
  - **Startaufträge:** erst nach „Ansicht bereit“, mit der gemeldeten Grösse.
  - **Ordner-Erkennung:** Sequenzen an jeder Position zwischen zwei Stücken getrennt, beide Endzeichen, mehrere Sequenzen pro Stück, Prozentkodierung, Git-Bash-Pfade, Orte ausserhalb des Dateisystems; Rückfallkette.
  - **Rückfrage beim Schliessen:** in Abhängigkeit von den eigentlichen Merkmalen (arbeitet, wartet, Prozesse laufen), nicht vom angezeigten Symbol.
  - **Geschlossene Tabs:** Verlauf der letzten zehn und Wiederöffnen, auch über einen Neustart.
  - **Zuletzt benutzte Ordner.**
  - **Claude-Zuordnung:** alle drei Fälle beim Start, Ende-Meldung, Sicherheitsnetz ohne jedes Hook-Ereignis, der komplette Zustandsautomat inklusive `/clear`, `PermissionRequest`, Esc ohne folgendes Ereignis, Eingabe nach einer Rückfrage, Ersatzregel für fehlendes `SessionStart`, verspätetes `SessionEnd(other)` bei fehlgeschlagenem Fortsetzen und Vorrang der angezeigten Zustände.
  - **Einfrieren:** Beenden bzw. Schliessen, danach Ende der Shell und `SessionEnd` mit Grund `other` → nach dem Neustart bzw. beim Wiederöffnen wird trotzdem fortgesetzt.
  - **Prozess-Regeln** mit konkreten Prozessbäumen (Vorlagen in `spikes/prozess-sonde/ergebnisse/`): Git-Bash-Startkette, verwaiste MSYS-Programme mit Konsolen-Host, kurzlebige Prompt-Helfer, wiederverwendete Prozess-IDs, MCP-Server unter Claude, Dev-Server, der nach der Antwort weiterläuft.
  - **Schnittstelle:** Abweisung ohne gültiges Token; Hook-Antworten sind leer und kommen sofort.
  - **Hinweise:** nur für nicht sichtbare Tabs, Countdown nur bei sichtbarem Fenster, höchstens einer pro Tab, abgeschaltet heisst keine Hinweise.
  - **Wiederherstellen:** alle Fälle aus dem Abschnitt „Wiederherstellen“.
  - **Übernahme** eines Zustands der Version 1.
  - **Tab-Gruppen** (Ticket 36): anlegen, hinein- und herausschieben, zusammenhalten beim Umsortieren, gewählter Tab, umbenennen, auflösen, schliessen mit gemeinsamer Rückfrage, „Andere Tabs schliessen“, Duplizieren und „Neues Terminal“ in der Gruppe, Wiederöffnen, Zählen der Einträge für `Ctrl+Tab` und `Ctrl+1` … `Ctrl+9`, Speichern und tolerantes Laden, Lesen durch eine ältere THub; Status und Punkt des Gruppen-Tabs (Ticket 40) mit zwei Claude-Tabs über echte Hook-Ereignisse; die Befehle hinter dem Ziehen (Ticket 76): Gruppe aus zwei Tabs, Umsortieren in der Gruppe, Herausziehen an eine Stelle der Leiste, in eine andere Gruppe, Neustart und Wiederöffnen.
  - **Wachhalten:** Mit nachgemachtem Port meldet der Kern die wirksame Stufe beim Start und bei jeder Änderung; Ein- und Ausschalten, Wechsel der Stufe bei eingeschaltetem und ausgeschaltetem Wachhalten, dieselbe Stufe zweimal; nach einem Neustart läuft ein eingeschaltetes Wachhalten mit derselben Stufe von selbst wieder; Beenden und Einfrieren ändern die gespeicherte Einstellung nicht; ein Zustand ohne die Angaben ergibt „aus“ und „nur Rechner“.

### Teststelle 2: Shell-Integration mit echten Shells

- Ein Integrationstest startet über das echte Terminal-Backend (node-pty) die echten Shells mit der echten Integration: PowerShell 7, Windows PowerShell, cmd und Git Bash. Nicht installierte Shells werden übersprungen.
- Im PATH liegt vor dem Rest ein **nachgemachtes `claude`** (als `.exe`, und in einem zweiten Durchlauf als `.cmd`), das seine Argumente und Umgebung in eine Datei schreibt. Die lokale Schnittstelle läuft als einfache Testattrappe, die Anfragen aufzeichnet.
- Geprüft wird:
  - **Gleichheit der Argumente:** Für eine Liste von Testaufrufen kommt über den Ersatz genau dasselbe an wie beim direkten Aufruf des nachgemachten Programms in derselben Shell, plus den ergänzten Optionen. Testfälle: eingebettete Anführungszeichen, leeres Argument, `%PATH%`, `^`, `&`, `!`, Umlaute, führender `/`, ein Prompt mit Leerzeichen als Positionsargument.
  - **Ergänzen:** Fall „neu“ ergänzt `--settings`, `--session-id` und `-n <Tab-Name>`. `--resume x` und `-c` erhalten nur `--settings`. `-n eigener` erhält `--settings` und `--session-id`, aber kein zweites `-n`. Ein eigenes `--settings` bekommt kein zweites `--settings`, im Fall „neu“ aber `--session-id` und `-n`.
  - **Durchreichen:** `-p "…"`, `mcp list`, `--version` und `--model opus mcp list` werden ohne Anfrage durchgereicht.
  - **Meldungen:** Start-, Prozess-ID- und Ende-Meldung kommen an, die Ende-Meldung auch nach `Ctrl+C` und bei Exit-Code ≠ 0. Der Exit-Code kommt in der Shell an.
  - **Ohne THub:** Ohne erreichbare Schnittstelle startet `claude` unverändert. Ohne `claude` im PATH kommt eine verständliche Meldung mit Exit-Code 1.
  - **Ordner:** `cd` in einen Testordner (auch mit Leerzeichen und Umlauten) führt zur Meldung dieses Ordners.
  - **Profil:** Ein Testprofil wird weiterhin geladen.
  - **Befehlsvorschau (PowerShell):** Mit einem Profil, das die Vorhersage einschaltet, ist `PredictionSource` danach `None`; mit PSReadLine 2.0 bleibt die Integration still.
  - **Pfeiltasten (PowerShell):** Die Zeile aus dem Verlauf kommt im Median nach weniger als 10 ms beim Terminal-Backend an (mit der ConPTY von Windows rund 15 ms). Der Konsolen-Host jeder Shell ist `OpenConsole.exe`.
  - **Startbefehl:** Ein Startbefehl „Starter mit `--resume x`“ erreicht das nachgemachte `claude` mit `--settings`, in allen vier Shells, genau einmal.
  - **Ende zu Ende:** mit dem echten Kern und der echten lokalen Schnittstelle statt der Testattrappe. `claude` im Tab macht ihn zum unbestätigten Claude-Tab mit der Kennung, die der Kern vergeben hat; das Ende macht ihn wieder normal. Tab-Name und Ordner mit Umlauten kommen richtig an. Mit nachgemachter Gruppenrichtlinie `AllSigned` fehlt der Ersatz, und `claude` läuft direkt. Ein Fortsetzen ohne `THUB_STARTER` lässt die Zuordnung nach der (verkürzten) Frist fallen, während `claude` weiterläuft; ein weiterer Neustart setzt nichts fort.
- Diese Tests sind langsamer und laufen in einem eigenen Testlauf, getrennt von Teststelle 1.

### Nicht automatisch getestet

- Die React-Oberfläche: Das Aussehen wird am Prototyp abgestimmt, die Bedienung von Hand anhand der User Stories abgenommen.
- Die Shell-Erkennung selbst und das Verhalten unter Gruppenrichtlinien: werden von Hand geprüft.
- Die tatsächliche Wirkung des Wachhaltens (kein Energiesparmodus, Bildschirm bleibt an): Sie zeigt sich erst nach der eingestellten Zeit ohne Eingabe und wird von Hand geprüft. Automatisch geprüft wird, dass der echte Port die Anforderungen ohne Fehler von Windows setzt und wieder aufhebt.

### Werkzeuge und Vorlagen

- Testlauf mit **Vitest** (neue Entwicklungsabhängigkeit), passend zu TypeScript und esbuild. Der bestehende Typecheck bleibt.
- Im Projekt gibt es noch keine Tests, also auch keine Vorlage. Die ersten Kern-Tests setzen den Stil für alle weiteren.

## Ausserhalb des Umfangs

- Claude-Erfassung in WSL-Tabs (WSL-Tabs sind normale Terminals).
- Ein eigener Knopf oder Befehl zum Starten von Claude, an jeder Stelle der Oberfläche.
- Eigene Startbefehle pro Tab (etwa `npm run dev` automatisch nach einem Neustart).
- Fortsetzen laufender Programme ausser Claude.
- Zusätzliche Claude-Startoptionen oder Claude-Profile.
- Windows-Benachrichtigungen und Blinken in der Taskleiste für den Claude-Status. Erinnerungen an Aufgaben kommen seit Ticket 47 als Windows-Benachrichtigung (Spezifikation [Aufgaben](aufgaben.md#erinnerungen)).
- Geteilte Ansicht (mehrere Terminals nebeneinander) und mehrere Fenster.
- Bei Tab-Gruppen: Gruppen in Gruppen und automatische Gruppen nach Ordner (Ticket 36). Farben gibt es seit Ticket 75 pro Projekt, nicht pro Gruppe; ein Gruppen-Tab trägt die Farbe seines gewählten Tabs.
- Tabs oben in einer Leiste und eine Wahl zwischen oben und links: Den Versuch aus Ticket 77 hat der Nutzer am 2026-12-15 übernommen; die Tabs stehen nur noch links in der Seitenleiste.
- Abgleich von Tabs zwischen Rechnern. Die Fernsteuerung (Tickets 59 bis 72, [Spezifikation](fernsteuerung.md)) zeigt und steuert die Tabs eines anderen Rechners, gleicht aber nichts ab; was sie ausschliesst, steht dort unter „Ausserhalb des Umfangs“.
- Ein globaler Hook in `~/.claude/settings.json`.
- Weitere Einstellungen wie Terminal-Schriftart. Eine Akzentfarbe gibt es bewusst nicht. Die Projekt-Farben aus Ticket 75 sind ein Kennzeichen am Tab, keine Akzentfarbe der Oberfläche.
- Auto-Update und Code-Signing.
- Ein Autostart, den THub von sich aus einrichtet. Seit Ticket 48 gibt es nur die Option „Mit Windows starten“ für die Erinnerungen an Aufgaben, standardmässig aus (Spezifikation [Aufgaben](aufgaben.md#überblick)).
- Beim Wachhalten: simulierte Eingaben (etwa Tastendrücke gegen Sperre oder „Abwesend“-Status), eine Zeitbegrenzung („für 2 Stunden“) und ein automatisches Wachhalten nur, solange Claude arbeitet oder Prozesse laufen. Automatisch wach hält seit Ticket 70 nur die Freigabe der Fernsteuerung; einen Rechner aufwecken oder sofort schlafen legen gehört nicht dazu ([Spezifikation](fernsteuerung.md#ausserhalb-des-umfangs)).
- Beim App-Symbol: ein Symbol in der Titelleiste von THub und Status-Overlays am Taskleisten-Symbol.
- Automatisierte Tests der Oberfläche.

## Weitere Hinweise

- **Ablauf:** Zuerst entsteht ein **klickbarer Design-Prototyp im Browser** mit nachgemachten Terminals. Erst nach der Abstimmung des Looks folgt die Umsetzung in der App. Entscheidungen aus dem Prototyp (Farben, Abstände, genaue Menüs) werden hier nachgetragen.
- **AFK-Tickets und Abnahme:**
  - Ein Agent erfüllt die automatisch prüfbaren Akzeptanzkriterien, liefert einen lauffähigen Stand (`npm start`, bei Bedarf ein gebautes, nicht installiertes Paket) und eine Prüfliste für die Abnahme von Hand.
  - Die Abnahme macht der Nutzer.
  - Agenten installieren den Installer nicht über eine bestehende THub-Installation.
- **Helle Terminalfläche und Claude:** Claude Code hat ein eigenes Farbschema (`/theme`). Ob Claude auf der hellen Fläche gut aussieht, wird im Prototyp bzw. danach an der echten App geprüft. Notfalls kann die Entscheidung „Terminal folgt dem Design“ noch gekippt werden.
- **Grundlage der Claude-Anbindung** (Claude Code 2.1.328, Dokumentation Stand 2026-11-19):
  - `--session-id`, `--resume` (per Kennung auch ordnerübergreifend), `-n/--name`;
  - `--settings`: Hooks werden zu denen des Nutzers hinzugefügt, nicht ersetzt, und beim Fortsetzen nicht übernommen;
  - HTTP-Hooks mit Umgebungsvariablen in Kopfzeilen (`allowedEnvVars`);
  - nicht erreichbare HTTP-Hooks sind für Claude nur ein nicht blockierender Fehler;
  - `Stop` läuft nicht, wenn der Nutzer mit Esc unterbricht; auch `idle_prompt` kommt dann nicht;
  - `SessionStart` unterstützt keine HTTP-Hooks;
  - gibt der Nutzer ein eigenes `--settings` an, gilt nur das letzte `--settings` (kein Zusammenführen);
  - `--resume <Kennung>` aus einem anderen Ordner lässt Claude im aktuellen Ordner laufen, deshalb startet THub die Shell im Ordner der Session;
  - `"disableAllHooks": true` in den Projekt-Einstellungen schaltet auch die THub-Hooks ab; `--session-id` wirkt weiter, das Sicherheitsnetz hält (Story 38, im Spike geprüft).
  - Alle Befunde: `docs/spikes/claude-hooks.md`.
- **Offen zu prüfen:** Ob von Administratoren verwaltete Einstellungen mit `allowManagedHooksOnly` auch Hooks aus `--settings` sperren, ist nicht dokumentiert. Das Sicherheitsnetz (selbst vergebene Session-Kennung) deckt diesen Fall für das Fortsetzen ab; nur die Statusanzeige fehlt dann.
- **README aktualisieren:** Die „Offenen Punkte“ im README sind mit dieser Spezifikation beantwortet und werden bei der Umsetzung durch eine Beschreibung des neuen Verhaltens ersetzt.

### Präzisierungen nach dem Review

Diese Punkte wurden nach der Befragung bei einem Review ergänzt oder geschärft. Sie liegen im Sinn der getroffenen Entscheidungen, wurden aber nicht einzeln abgestimmt:

1. **Einfrieren:** Beendet THub selbst (App, Tab, Windows-Abmeldung), ändern spätere Ereignisse die Claude-Zuordnung nicht mehr. Sonst käme nach jedem Beenden jeder Claude-Tab als normales Terminal zurück.
2. **Ende-Meldung des Starters:** `claude` beendet sich → der Tab wird ein normales Terminal, auch ohne `SessionEnd`, also auch nach einem Absturz von Claude. Nach einem fehlgeschlagenen Fortsetzen erscheint ein Hinweis.
3. **Drei Fälle beim Start:** neu, mit Kennung, ohne Kennung. Durchgereichte Aufrufe fragen THub gar nicht erst an. Gibt der Nutzer selbst `--settings` an, laufen keine THub-Hooks.
4. **Kein Fortsetzen ohne Gespräch:** Eine per Hook bestätigte Session, in der nie ein Prompt geschrieben wurde, wird nach einem Neustart nicht fortgesetzt; der Tab kommt als normales Terminal zurück. Die zuvor angedachte Suche nach Gesprächsprotokollen in Claudes Dateien entfällt.
5. **Unterbrechung mit Esc:** Nach dem Spike korrigiert: `idle_prompt` kommt nach einer Unterbrechung nicht. Stattdessen setzt THub den Zustand auf „ruht“, wenn der Nutzer in einem arbeitenden oder wartenden Claude-Tab Esc drückt und danach etwa 1,5 Sekunden kein Hook-Ereignis kommt. Eine andere Eingabe in einem wartenden Tab setzt ihn auf „arbeitet“.
6. **Prozess-Regeln:** zwei Abfragen bis zum Zählen, Startketten und Konsolenprozesse ignoriert. Bei Claude-Tabs zählen nur Prozesse, die seit dem letzten Prompt neu sind (MCP-Server zählen nicht). WSL zeigt nie Blau. `background_tasks` aus `Stop` wird nicht verwendet.
7. **Rückfrage beim Schliessen** hängt an den eigentlichen Merkmalen, nicht am angezeigten Symbol: Ein grüner Tab mit laufendem Dev-Server fragt nach.
8. **„Wartet“-Hinweis** verschwindet auch, wenn Claude wieder arbeitet; höchstens ein Hinweis pro Tab.
9. **Zuletzt benutzte Ordner** umfassen die Startordner neuer Tabs und den letzten Ordner eines Tabs beim Schliessen.
10. **Robustheit unter Windows:** Laden per `-EncodedCommand`, Rückfall ohne Integration, `NO_PROXY`, eigener Datenordner für die Entwicklung, Gleichheit der Argumente als Grundsatz des Ersatzes, Erkennung layoutabhängiger Kürzel über das Zeichen.
11. **Beenden über das Fenster und Windows-Abmeldung** werden ausdrücklich behandelt, damit der Verlauf auch dann gesichert ist.
