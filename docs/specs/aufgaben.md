# THub: Aufgaben erfassen, erinnern und überblicken

> Status: `ready-for-agent`
> Entstanden aus einer Befragung am 2026-12-01 (vier Runden). Baut auf THub 2 auf ([termhub-v2.md](termhub-v2.md)): Begriffe wie „Workspace-Kern“, „Port“, „Starter“, „Hook-Datei“, „lokale Schnittstelle“, „Hinweis“ und „Claude-Tab“ haben dort ihre Bedeutung. Umsetzung in den Tickets 41 bis 48, 50 und 51 ([docs/tickets](../tickets/README.md#aufgaben)).

## Problemstellung

Ich arbeite den ganzen Tag in THub, meist mit Claude in mehreren Projekten. Nebenbei fallen laufend Dinge an, die ich mir merken muss: „Bis Montag muss ich noch den Installer testen“, „Für die Post sollte ich noch das Formular ausfüllen“, „Das Zertifikat läuft Ende nächster Woche ab“. Heute landen solche Dinge in einem Notizzettel, in einer Mail an mich selbst oder nirgends.

- Ich muss dafür THub verlassen und ein anderes Werkzeug öffnen, mitten in der Arbeit mit Claude.
- Die Aufgaben sind nicht dem Projekt zugeordnet, in dem sie entstanden sind.
- Niemand erinnert mich zum richtigen Zeitpunkt, und eine Frist verstreicht unbemerkt.
- Es gibt keinen Ort, an dem ich auf einen Blick sehe, was überfällig ist, was heute ansteht und was noch offen ist.

## Lösung

THub bekommt eine eigene Aufgabenverwaltung für **einmalige Aufgaben**.

- **Erfassen über Claude:** Jede Claude-Session in THub bekommt ohne Einrichtung Werkzeuge für Aufgaben. Sage ich „Bis Montag muss ich noch …“, legt Claude die Aufgabe an und bestätigt sie mit dem genauen Datum. In einem Projekt-Tab kommt sie automatisch in die Liste des Projekts; nenne ich eine Liste („Für die Post: …“), kommt sie dorthin, und die Liste entsteht, falls es sie noch nicht gibt. Oben rechts im Fenster zeigt eine Kurzmeldung jede neue Aufgabe, damit keine unbemerkt entsteht (Ticket 50).
- **Termin und Frist:** Der Termin sagt, wann ich an die Aufgabe denken will, die Frist, bis wann sie erledigt sein muss. Eine Aufgabe kann mehrere Termine haben, aber nur eine Frist (Ticket 51).
- **Erinnern:** Zum Termin und beim Erreichen der Frist erinnert THub mit einem Hinweis, der stehen bleibt, bis ich reagiere („Erledigt“, „Später“, „Öffnen“), und zusätzlich immer mit einer Windows-Benachrichtigung. Was THub verpasst hat, weil es geschlossen war, zeigt es beim nächsten Start gesammelt.
- **Übersicht:** Ein Knopf „Aufgaben“ in der Titelleiste mit der Zahl der fälligen Aufgaben öffnet einen eigenen Tab. Links steht eine Zeitleiste (Überfällig, Heute, Morgen, Diese Woche, Später, Ohne Termin), umschaltbar auf Gruppen nach Liste; rechts ein Claude-Fenster zum direkten Erfassen. Von Hand kann ich dort abhaken, verschieben, umbenennen, die Notiz und die Liste ändern, löschen und die Listen verwalten.
- Alles liegt nur auf diesem Rechner im Datenordner von THub.

## User Stories

### Erfassen über Claude

1. Als Nutzer möchte ich in jeder Claude-Session in THub Aufgaben in normaler Sprache erfassen können, ohne vorher etwas einzurichten, damit das Merken keinen Umweg kostet.
2. Als Nutzer möchte ich, dass Claude eine Aufgabe anlegt, wenn ich etwas als künftige Aufgabe für mich formuliere („Bis Montag muss ich noch …“, „Ich sollte noch …“, „Merk dir …“), damit ich keine bestimmten Befehlswörter lernen muss.
3. Als Nutzer möchte ich, dass Claude bei Arbeitsaufträgen an sich selbst („Pass die Tests an“) keine Aufgabe anlegt, damit meine Liste nicht mit Dingen vollläuft, die Claude gerade erledigt.
4. Als Nutzer möchte ich, dass Claude in unklaren Fällen kurz nachfragt, ob es eine Aufgabe für mich anlegen oder die Sache gleich erledigen soll, damit es nicht falsch rät.
5. Als Nutzer möchte ich, dass Claude Aufgaben nie von sich aus anlegt, etwa aus Kommentaren im Code oder aus eigenen Ideen, damit nur in der Liste steht, was ich selbst wollte.
6. Als Nutzer möchte ich, dass Claude nach jeder Änderung in einer Zeile bestätigt, was es erfasst hat, mit Liste und genauem Datum samt Wochentag („Erfasst in thub: Installer testen, Termin Do 03.12. 09:00“), damit ich ein falsch verstandenes Datum sofort sehe.
7. Als Nutzer möchte ich relative Angaben wie „morgen“, „nächsten Freitag“, „in 2 Stunden“ oder „Ende Monat“ verwenden, damit ich kein Datum ausrechnen muss.
8. Als Nutzer möchte ich einer Aufgabe eine Notiz mitgeben („Frist laut Mail vom Kunden, Formular liegt im Download-Ordner“), damit ich später weiss, worum es ging.
9. Als Nutzer möchte ich Claude fragen können „Was steht an?“ oder „Was steht diese Woche an?“, damit ich die Übersicht nicht öffnen muss.
10. Als Nutzer möchte ich, dass Claude in einem Projekt-Tab bei „Was steht an?“ zuerst die Aufgaben dieses Projekts nennt und auf Wunsch alle, damit ich nicht durch fremde Projekte lesen muss.
11. Als Nutzer möchte ich Claude bitten können, eine Aufgabe zu ändern, zu verschieben oder als erledigt zu markieren („Das Zertifikat ist erledigt“, „Schieb den Installer-Test auf Freitag“), damit ich das nicht von Hand suchen muss.
12. Als Nutzer möchte ich, dass Claude Aufgaben ohne Rückfrage nach Erlaubnis anlegen, ändern und abhaken darf, damit kein Freigabe-Dialog den Arbeitsfluss unterbricht.
13. Als Nutzer möchte ich, dass Claude keine Aufgaben löschen kann, damit nichts durch ein Missverständnis verloren geht; bitte ich darum, verweist Claude auf die Übersicht.
14. Als Nutzer möchte ich wissen, dass Claude-Sessions ausserhalb von THub diese Werkzeuge nicht haben, damit ich nicht erwarte, aus einem anderen Terminal zu erfassen.

### Listen

15. Als Nutzer möchte ich, dass eine Aufgabe aus einem Projekt-Tab ohne weitere Angabe in die Liste dieses Projekts kommt, damit sie dort zugeordnet ist, wo sie entstanden ist.
16. Als Nutzer möchte ich, dass das Projekt das Git-Repository ist, in dem der Tab arbeitet, und ohne Repository der Ordner des Tabs, damit alle Tabs im selben Repository dieselbe Liste füllen, auch aus einem Unterordner.
17. Als Nutzer möchte ich, dass eine neue Projekt-Liste zuerst wie der Ordner heisst, damit ich sie ohne Nachdenken wiedererkenne.
18. Als Nutzer möchte ich eine Projekt-Liste umbenennen können, ohne dass die Verbindung zum Ordner verloren geht, damit „termhub“ in der Übersicht „THub“ heissen kann.
19. Als Nutzer möchte ich in jedem Tab eine Liste beim Namen nennen können („Für thub: …“, „Für die Post: …“), damit eine Aufgabe auch aus einem anderen Projekt oder aus der Übersicht in die richtige Liste kommt.
20. Als Nutzer möchte ich, dass eine genannte Liste, die es noch nicht gibt, angelegt wird, damit ich für Themen wie „Post“, „Admin“ oder „Weiterbildung“ nichts vorbereiten muss.
21. Als Nutzer möchte ich, dass Claude nachfragt, wenn ein neuer Name einer bestehenden Liste ähnelt („Admn“, „Admins“), damit kein Tippfehler eine zweite Liste erzeugt.
22. Als Nutzer möchte ich, dass eine Liste, die ich vorher ohne Ordner angelegt habe („für web: …“), automatisch zum gleichnamigen Projektordner gehört, sobald ich dort eine Aufgabe erfasse, damit es keine zwei Listen „web“ gibt.
23. Als Nutzer möchte ich, dass Aufgaben, die ich im Claude der Übersicht ohne Liste erfasse, in die Liste „Allgemein“ kommen, damit nichts ohne Zuordnung herumliegt.
24. Als Nutzer möchte ich, dass ein Tab in meinem Benutzerordner oder auf einem Laufwerk ohne Projekt ebenfalls nach „Allgemein“ erfasst, damit keine Liste mit meinem Benutzernamen entsteht.
25. Als Nutzer möchte ich, dass jede Liste automatisch eine eigene Farbe bekommt, damit ich die Listen in der Zeitleiste auseinanderhalte.

### Termin und Frist

26. Als Nutzer möchte ich einer Aufgabe einen Termin geben können, also wann ich an sie denken will, damit sie mir dann gezeigt wird.
27. Als Nutzer möchte ich einer Aufgabe unabhängig davon eine Frist geben können, also bis wann sie erledigt sein muss, damit ich „erinnere mich Donnerstag, abgeben bis Freitag“ ausdrücken kann.
28. Als Nutzer möchte ich Termin und Frist als Datum mit oder ohne Uhrzeit angeben können, damit ich nicht für jede Kleinigkeit eine Uhrzeit erfinden muss.
29. Als Nutzer möchte ich Aufgaben ganz ohne Termin und Frist erfassen können, damit auch „irgendwann“ Platz hat.

### Erinnerungen

30. Als Nutzer möchte ich zum Termin einer offenen Aufgabe erinnert werden, damit ich sie nicht vergesse.
31. Als Nutzer möchte ich eine zweite, orange Erinnerung, wenn die Frist erreicht ist und die Aufgabe noch offen ist, damit ich eine verstreichende Frist bemerke.
32. Als Nutzer möchte ich, dass ein Termin oder eine Frist ohne Uhrzeit um 09:00 an diesem Tag erinnert, damit ich morgens beim Arbeitsbeginn daran denke.
33. Als Nutzer möchte ich diese Uhrzeit in den Einstellungen ändern können, damit sie zu meinem Arbeitsbeginn passt.
34. Als Nutzer möchte ich, dass die Erinnerung in THub als Hinweis oben rechts erscheint, der stehen bleibt, bis ich reagiere, damit ich sie nicht verpasse, weil ein Countdown abgelaufen ist. (Bis Ticket 73 unten rechts; Wunsch des Nutzers vom 2026-12-15.)
35. Als Nutzer möchte ich im Hinweis „Erledigt“ drücken können, damit ich eine schon erledigte Aufgabe mit einem Klick abschliesse.
36. Als Nutzer möchte ich im Hinweis „Später“ wählen können (in 1 Stunde, in 3 Stunden, morgen früh, nächsten Montag früh), damit ich eine Aufgabe ohne Tippen verschiebe.
37. Als Nutzer möchte ich, dass „Später“ den Termin der Aufgabe verschiebt und die Frist stehen lässt, damit die Übersicht immer zeigt, wann die nächste Erinnerung kommt.
38. Als Nutzer möchte ich im Hinweis „Öffnen“ drücken können, damit ich die Aufgabe mit Notiz in der Übersicht sehe.
39. Als Nutzer möchte ich einen Erinnerungs-Hinweis auch einfach schliessen können, damit er verschwindet, ohne dass sich an der Aufgabe etwas ändert.
40. Als Nutzer möchte ich zu jeder Erinnerung immer auch eine Windows-Benachrichtigung bekommen, damit ich sie sehe, auch wenn THub hinter anderen Fenstern liegt oder minimiert ist.
41. Als Nutzer möchte ich, dass ein Klick auf die Windows-Benachrichtigung THub nach vorne holt und die Aufgabe in der Übersicht zeigt, damit ich direkt bei ihr bin.
42. Als Nutzer möchte ich, dass die Windows-Benachrichtigung verschwindet, sobald ich die Erinnerung in THub erledigt, verschoben oder geschlossen habe, damit im Infocenter von Windows nichts Veraltetes liegen bleibt.
43. Als Nutzer möchte ich, dass bei bis zu drei gleichzeitigen Erinnerungen jede einzeln erscheint und ab vier ein Sammelhinweis („5 Aufgaben fällig“) mit Link zur Übersicht, damit mich um 09:00 keine Wand aus Hinweisen erschlägt.
44. Als Nutzer möchte ich, dass THub Erinnerungen, die es verpasst hat, weil es geschlossen war, beim nächsten Start gesammelt zeigt, und eine einzelne verpasste Erinnerung einzeln, damit nichts verloren geht.
45. Als Nutzer möchte ich, dass eine Erinnerung, auf die ich vor einem Neustart nicht reagiert habe, nach dem Neustart wiederkommt, damit ein Absturz oder Neustart sie nicht verschluckt.
46. Als Nutzer möchte ich, dass Erinnerungen auch dann erscheinen, wenn „Hinweise im Fenster“ ausgeschaltet ist, damit das Ausschalten der Claude-Hinweise nicht meine Termine stummschaltet.
47. Als Nutzer möchte ich, dass eine Aufgabe, deren Termin ich ändere, zum neuen Termin wieder erinnert, damit Verschieben wirklich Verschieben ist.
48. Als Nutzer möchte ich, dass erledigte Aufgaben nie erinnern, damit nichts nervt, was schon getan ist.

### Start mit Windows

49. Als Nutzer möchte ich in den Einstellungen „Mit Windows starten“ einschalten können, damit THub nach dem Anmelden läuft und mich erinnern kann.
50. Als Nutzer möchte ich, dass die Option standardmässig aus ist, damit THub nichts am Autostart ändert, ohne dass ich es will.
51. Als Nutzer möchte ich, dass THub beim Start mit Windows mit sichtbarem Fenster startet, wie bei einem Start von Hand.

### Übersicht

52. Als Nutzer möchte ich in der Titelleiste neben dem Zahnrad einen Knopf „Aufgaben“ mit der Zahl der überfälligen und heute fälligen Aufgaben, damit ich jederzeit sehe, ob etwas ansteht.
53. Als Nutzer möchte ich, dass die Zahl rot ist, wenn eine Frist überschritten ist, und fehlt, wenn nichts ansteht, damit sie nur auffällt, wenn es nötig ist.
54. Als Nutzer möchte ich, dass der Knopf die Übersicht als eigenen Tab öffnet oder zu ihm springt, damit es sie nur einmal gibt.
55. Als Nutzer möchte ich die Übersicht auch mit `Ctrl+Shift+A` und über „Aufgaben öffnen“ in der Befehlspalette öffnen können, damit ich die Hände auf der Tastatur lasse.
56. Als Nutzer möchte ich in der Übersicht eine Zeitleiste mit den Gruppen Überfällig, Heute, Morgen, Diese Woche, Später und Ohne Termin, damit ich sehe, was wann ansteht.
57. Als Nutzer möchte ich, dass die Zeitleiste nach dem früheren von Termin und Frist ordnet, damit eine Aufgabe mit Frist nicht unter „Ohne Termin“ verschwindet und eine Frist heute auch dann unter „Heute“ steht, wenn ich die Erinnerung auf morgen verschoben habe.
58. Als Nutzer möchte ich, dass „Überfällig“ nur Aufgaben mit verstrichener Frist enthält und rot ganz oben steht, damit klar ist, was wirklich zu spät ist.
59. Als Nutzer möchte ich, dass eine Aufgabe, deren Termin vorbei ist, deren Frist aber nicht, unter „Heute“ steht und ihr altes Datum zeigt, damit Liegengebliebenes nicht in der Vergangenheit verschwindet.
60. Als Nutzer möchte ich in jeder Zeile Titel, Liste in ihrer Farbe, Termin und Frist („bis Fr 04.12.“) sehen, damit ich ohne Aufklappen das Wichtigste weiss.
61. Als Nutzer möchte ich die Übersicht nach Liste gruppieren können statt nach Zeit, damit ich alles zu einem Projekt oder Thema beisammen sehe.
62. Als Nutzer möchte ich die Übersicht auf eine Liste filtern können, damit ich mich auf ein Projekt konzentrieren kann.
63. Als Nutzer möchte ich erledigte Aufgaben einblenden können, durchgestrichen mit dem Tag der Erledigung, damit ich sehe, was ich geschafft habe.
64. Als Nutzer möchte ich, dass die Übersicht sich sofort aktualisiert, wenn Claude eine Aufgabe anlegt oder ändert, damit ich rechts erfasse und links das Ergebnis sehe.
65. Als Nutzer möchte ich, dass die Übersicht mit der Uhr mitgeht (eine Aufgabe rutscht um Mitternacht von „Morgen“ nach „Heute“, eine Frist wird um 14:01 überfällig), damit sie nie veraltet ist.
66. Als Nutzer möchte ich, dass Ansicht, Filter, „Erledigte“ und die Breite des Claude-Fensters einen Neustart überstehen, damit ich die Übersicht nicht jedes Mal neu einrichte.
67. Als Nutzer möchte ich bei einer leeren Übersicht einen kurzen Hinweis sehen, wie ich Aufgaben erfasse, damit ich beim ersten Mal weiss, was zu tun ist.

### Aufgaben-Tab und Claude darin

68. Als Nutzer möchte ich rechts in der Übersicht ein Claude-Fenster, damit ich Aufgaben direkt dort erfassen kann, ohne in einen Projekt-Tab zu wechseln.
69. Als Nutzer möchte ich die Trennlinie zwischen Zeitleiste und Claude ziehen und das Claude-Fenster einklappen können, damit ich den Platz nach Bedarf verteile.
70. Als Nutzer möchte ich, dass das Claude der Übersicht seine Session nach einem Neustart von THub und nach dem Schliessen und Wiederöffnen des Aufgaben-Tabs fortsetzt, damit der Verlauf meiner Erfassungen erhalten bleibt.
71. Als Nutzer möchte ich, dass der Aufgaben-Tab den Status von Claude zeigt wie jeder Claude-Tab, damit ich sehe, ob Claude dort noch arbeitet.
72. Als Nutzer möchte ich den Aufgaben-Tab schliessen können, ohne Rückfrage, damit er nicht im Weg ist, wenn ich ihn nicht brauche.
73. Als Nutzer möchte ich, dass der Aufgaben-Tab einen festen Namen und ein eigenes Symbol hat und nicht in eine Gruppe kommt, damit ich ihn immer wiederfinde.
74. Als Nutzer möchte ich, dass ein offener Aufgaben-Tab nach einem Neustart wieder da ist, damit ich ihn nicht neu öffnen muss.

### Bearbeiten von Hand

75. Als Nutzer möchte ich eine Aufgabe in der Übersicht mit einem Klick auf den Kreis abhaken und wieder öffnen können, damit das Erledigen keinen Umweg über Claude braucht.
76. Als Nutzer möchte ich eine Aufgabe aufklappen und Notiz, Termin, Frist, Liste, Erfassungs- und Erledigungsdatum sehen, damit ich alle Angaben an einem Ort habe.
77. Als Nutzer möchte ich im aufgeklappten Zustand Titel, Notiz, Termin, Frist und Liste von Hand ändern können, damit kleine Korrekturen schnell gehen.
78. Als Nutzer möchte ich Termin und Frist von Hand entfernen können, damit eine Aufgabe zurück nach „Ohne Termin“ kann.
79. Als Nutzer möchte ich eine Aufgabe über ein Symbol ohne Rückfrage löschen und das einige Sekunden lang rückgängig machen können, damit Löschen schnell geht und trotzdem sicher ist.
80. Als Nutzer möchte ich neue Aufgaben nur über Claude anlegen, damit es keinen zweiten, doppelten Weg gibt.

### Listen verwalten

81. Als Nutzer möchte ich eine Liste in der Übersicht umbenennen können, damit Namen aus Ordnern lesbar werden.
82. Als Nutzer möchte ich, dass zwei Listen nicht denselben Namen haben können, damit „Für Post“ immer eindeutig ist.
83. Als Nutzer möchte ich die Farbe einer Liste ändern können, damit wichtige Listen auffallen.
84. Als Nutzer möchte ich eine Liste nach einer Rückfrage mit der Zahl ihrer Aufgaben samt Aufgaben löschen können, damit ich ein abgeschlossenes Thema aufräume.
85. Als Nutzer möchte ich, dass eine gelöschte Projekt-Liste beim nächsten Erfassen im Projekt neu entsteht, damit Löschen kein Projekt dauerhaft sperrt.

### Daten

86. Als Nutzer möchte ich, dass meine Aufgaben nur auf diesem Rechner im Datenordner von THub liegen, damit nichts ungefragt in eine Cloud geht.
87. Als Nutzer möchte ich, dass erledigte Aufgaben bleiben, bis ich sie lösche, damit ich später nachsehen kann, was ich wann erledigt habe.
88. Als Nutzer möchte ich, dass eine beschädigte Aufgaben-Datei nicht stillschweigend überschrieben wird, sondern beiseitegelegt und gemeldet, damit ich meine Aufgaben notfalls retten kann.
89. Als Nutzer möchte ich, dass Aufgaben und Erinnerungen einen Absturz oder ein hartes Beenden von THub überstehen, damit nichts von dem verloren geht, was Claude bestätigt hat.

### Kurzmeldung „Aufgabe erfasst“

Wunsch des Nutzers vom 2026-12-01, umgesetzt in Ticket 50.

90. Als Nutzer möchte ich, dass oben rechts im Fenster kurz eine Meldung mit Titel, Liste, Termin und Frist erscheint, sobald Claude eine Aufgabe neu anlegt, damit ich merke, wann eine Aufgabe entstanden ist, auch in einem Tab, den ich gerade nicht ansehe.
91. Als Nutzer möchte ich, dass die Meldung nach wenigen Sekunden von selbst verschwindet und stehen bleibt, solange die Maus darauf ist, damit sie nicht stört und ich sie trotzdem in Ruhe lesen kann.
92. Als Nutzer möchte ich mit einem Klick auf die Meldung die Aufgabe aufgeklappt in der Übersicht sehen, damit ich sie gleich prüfen oder ergänzen kann.
93. Als Nutzer möchte ich in der Meldung „Rückgängig“ drücken können, damit eine Aufgabe, die Claude angelegt hat, ohne dass ich sie wollte, mit einem Klick wieder verschwindet; auch das soll sich wie jedes Löschen rückgängig machen lassen.
94. Als Nutzer möchte ich, dass sich mehrere Meldungen stapeln und ab vier zusammengefasst werden, damit mehrere Aufgaben aus einer Antwort von Claude nichts Wichtiges verdecken.
95. Als Nutzer möchte ich die Meldung bei jeder neuen Aufgabe bekommen, auch im Aufgaben-Tab und bei ausgeschalteten „Hinweisen im Fenster“, aber nicht für Änderungen und ohne Windows-Benachrichtigung, damit keine Aufgabe unbemerkt entsteht und mich trotzdem nichts überflutet.
96. Als Nutzer möchte ich, dass die Meldung dem Terminal den Fokus nicht nimmt, auch nicht mit ihren Knöpfen, damit ich beim Tippen nicht unterbrochen werde.

### Mehrere Termine

Wunsch des Nutzers vom 2026-12-02, umgesetzt in Ticket 51. Anlass: Er wollte an zwei Tagen an dieselbe Aufgabe erinnert werden, und Claude legte dafür zwei Aufgaben an.

97. Als Nutzer möchte ich einer Aufgabe mehrere Termine geben können, damit ich an dieselbe Sache zu mehreren Zeitpunkten erinnert werde, ohne sie doppelt anzulegen.
98. Als Nutzer möchte ich, dass jeder Termin für sich erinnert, damit ich zu jedem Zeitpunkt daran denke.
99. Als Nutzer möchte ich, dass „Erinnere mich am Montag und am Mittwoch an den Bericht“ eine Aufgabe mit zwei Terminen ergibt, damit Claude meine Aufgaben nicht verdoppelt.
100. Als Nutzer möchte ich Claude bitten können, mich bei einer bestehenden Aufgabe zusätzlich zu erinnern („auch noch am Freitag“), damit ich keine zweite Aufgabe anlegen muss.
101. Als Nutzer möchte ich in der Zeile der Übersicht den nächsten Termin sehen und dahinter, wie viele noch kommen („Mo 07.12. +1“), und im Tooltip alle, damit die Zeile kurz bleibt und nichts verborgen ist.
102. Als Nutzer möchte ich, dass die Zeitleiste eine Aufgabe nach ihrem nächsten offenen Termin einordnet, damit sie nach einer Erinnerung zum nächsten Termin weiterrückt.
103. Als Nutzer möchte ich aufgeklappt Termine hinzufügen, ändern und entfernen können, damit ich Termine auch ohne Claude anpasse.
104. Als Nutzer möchte ich, dass „Später“ nur den Termin verschiebt, zu dem die Erinnerung gehört, und „Erledigt“ die ganze Aufgabe abschliesst, damit die übrigen Termine stehen bleiben.
105. Als Nutzer möchte ich, dass meine bisherigen Aufgaben nach dem Update mit ihrem Termin und ihren quittierten Erinnerungen da sind, damit das Update nichts verliert und nichts noch einmal erinnert.

## Implementierungsentscheidungen

### Überblick

- Die Aufgaben sind ein **eigenes tiefes Modul im Hauptprozess** („Aufgaben-Kern“), ohne Electron und neben dem Workspace-Kern. Der Workspace-Kern besitzt es, reicht Befehle der Oberfläche und Aufrufe der lokalen Schnittstelle weiter und meldet seine Änderungen wie alle anderen über `WorkspaceEvent`. Der Aufgaben-Kern kennt Listen, Aufgaben, die Zuordnung zu Listen, die Erinnerungen und die Einstellungen dazu.
- Reine Regeln liegen in eigenen Modulen ohne Electron:
  - **Zeitleiste:** Gruppe, Reihenfolge, Zahl am Knopf, Datumstexte. Sie ist gemeinsamer Code von Kern und Oberfläche, wie die Einträge der Tab-Leiste.
  - **Listen-Zuordnung:** Projektordner, Name, ähnliche Namen, „Allgemein“.
  - **Erinnerungen:** Zeitpunkte, Fälligkeit, Quittieren, Bündeln, „Später“.
- Neue **Ports**, im Betrieb echt und in Tests nachgemacht:
  - **Aufgaben-Speicher:** lädt und speichert die Aufgaben-Datei entprellt und atomar wie `state.json`; eine unlesbare Datei legt er beiseite.
  - **Benachrichtigungen:** Windows-Benachrichtigung zeigen und schliessen, Klick melden. Im Betrieb `Notification` von Electron. Damit Windows sie THub zuordnet, setzt der Hauptprozess die App-Kennung (`setAppUserModelId`): in der installierten THub die Kennung des Installers, im Entwicklungsstart eine eigene (`ch.custom.thub.dev`), damit die Entwicklung die installierte THub nicht berührt.
  - **Fenster:** Ein Klick auf eine Windows-Benachrichtigung holt das Fenster nach vorne. Dafür bekommt der Kern einen Port mit einer Methode „Fenster nach vorne“, im Betrieb über den Hauptprozess, in Tests aufzeichnend.
  - **Autostart:** „Mit Windows starten“ setzen. Im Betrieb über die Anmelde-Einstellungen von Electron (Eintrag unter `Run` des Benutzers) mit dem festen Namen „THub“, sonst nichts. Im Entwicklungsstart tut er nichts, sonst zeigte der Eintrag auf Electron ohne die App.
    - **Umsetzung (Ticket 48):** Der Port hat `read()` (der Eintrag „THub“ mit `current`, ob er genau diese THub ohne Argumente startet, und `enabled`, ob er im Task-Manager aktiviert ist; ohne Eintrag `null`) und `write(order)` (`{ openAtLogin: true, enabled }` oder `{ openAtLogin: false }`). Im Betrieb `src/main/autostart.ts`: `getLoginItemSettings().launchItems` und `setLoginItemSettings({ openAtLogin, enabled, name: "THub" })`, ohne Pfad und Argumente (also `process.execPath` ohne Argumente: THub startet wie von Hand, mit sichtbarem Fenster). Electron 45 schreibt den Wert „THub“ unter `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`; mit `enabled: true` löscht es den Wert gleichen Namens unter `…\Explorer\StartupApproved\Run` (aktiviert), mit `enabled: false` setzt es ihn auf deaktiviert (`03 00 …`), Ausschalten löscht beide (`shell/browser/browser_win.cc`). `launchItems` nennt nur Einträge, deren Programm diese THub ist; einen Eintrag „THub“ mit dem Pfad einer früheren Installation an einem anderen Ort sieht der Port nicht.
    - **Abgleich beim Start** (`AutostartSync` in `src/main/workspace/autostart.ts`): Die Einstellung `openAtLogin` gilt. Eingeschaltet und kein Eintrag: setzen, aktiviert; ein Eintrag mit anderem Pfad: neu setzen, aktiviert oder deaktiviert wie bisher; ein Eintrag auf diese THub, auch ein im Task-Manager deaktivierter: nichts. Ausgeschaltet und ein Eintrag: entfernen. Lässt sich der Eintrag nicht lesen, schreibt der Kern nichts. Jede Änderung in THub schreibt: Einschalten aktiviert, auch einen im Task-Manager deaktivierten Eintrag, Ausschalten entfernt ihn. Fehler des Ports stehen nur in der Ausgabe; `setLoginItemSettings` meldet ohnehin keine.
  - Der **System-Port** bekommt eine Abfrage, ob in einem Ordner `.git` liegt (Ordner oder Datei), für die Suche nach dem Git-Repository, und eine Abfrage, ob eine Datei existiert, für die verwaltete `managed-mcp.json` (siehe „Claude-Werkzeuge über die lokale Schnittstelle“).
- Der **Aufgaben-Ordner** (`<Datenordner>\aufgaben`) ist der Arbeitsordner des Claude im Aufgaben-Tab und der Ordner der Liste „Allgemein“. Der Hauptprozess legt ihn beim Start an und gibt dem Kern den Pfad beim Erzeugen mit, wie die Angaben der lokalen Schnittstelle.
- **Testmodus** (`THUB_TEST_HIDDEN=1`): Benachrichtigungen und Autostart tun nichts am System, sie schreiben nur eine Zeile in die Ausgabe („Testmodus: Windows-Benachrichtigung …“, „Testmodus: Mit Windows starten → an“). Ticket 47: Zeigen ergibt „Testmodus: Windows-Benachrichtigung „Aufgabe fällig“ – Installer testen · THub“, Schliessen „… „Aufgabe fällig“ geschlossen“; „Fenster nach vorne“ schreibt „Testmodus: Das Fenster käme jetzt nach vorne.“ Ticket 48: „Testmodus: Mit Windows starten → an“ bzw. „→ aus“, im Entwicklungsstart „Entwicklungsstart: Mit Windows starten → an (wirkt nur in der installierten THub)“; beide lesen und schreiben die Anmelde-Einstellungen von Electron nie, und der Testmodus geht vor. Ist „Mit Windows starten“ an, steht die Zeile bei jedem Start, weil es dort nie einen Eintrag gibt. Wie beim Wachhalten dürfen Agenten nie echte Benachrichtigungen oder einen echten Autostart-Eintrag erzeugen.
- Die Ausschlüsse „Windows-Benachrichtigungen“ und „Autostart“ aus THub 2 entfallen nur für diese Funktion. Für Claude-Status gibt es weiterhin keine Windows-Benachrichtigungen.

### Datenmodell und Aufgaben-Datei

- Eigene Datei `aufgaben.json` im Datenordner, getrennt von `state.json`. Damit betrifft ein Problem mit dem Fenster- und Tab-Zustand nie die Aufgaben und umgekehrt. Sie hat eine eigene Schema-Version, beginnend bei 1, und wird tolerant gelesen.
- Gespeichert wird entprellt und atomar, sofort bei jeder Änderung durch Claude (bevor die Antwort an Claude geht), beim Beenden und beim Quittieren einer Erinnerung. Was Claude bestätigt hat, steht damit auf der Platte.
- Unlesbare Datei: Sie wird als `aufgaben.json.corrupt-<Zeit>` beiseitegelegt. THub startet mit leeren Aufgaben und zeigt einen Fehler-Hinweis ohne Tab („Die Aufgaben konnten nicht gelesen werden; die Datei liegt unter …“), der wie der Fehler-Hinweis des Wachhaltens stehen bleibt.
- Form (Zeiten der Erfassung und Erledigung in Millisekunden seit 1970; Termine und Frist als **lokale** Angaben, damit „ohne Uhrzeit“ erhalten bleibt). Seit Ticket 51 Version 2 mit mehreren Terminen:

```json
{
  "version": 2,
  "lastIds": { "task": 2, "list": 3 },
  "lists": [
    { "id": "l1", "name": "THub", "folder": "C:\\…\\termhub", "color": "blue", "createdAt": 1796112000000 },
    { "id": "l2", "name": "Post", "color": "amber", "createdAt": 1796115600000 },
    { "id": "l3", "name": "Allgemein", "folder": "<Datenordner>\\aufgaben", "color": "slate", "createdAt": 1796119200000 }
  ],
  "tasks": [
    { "id": "t1", "listId": "l1", "title": "Installer testen", "note": "",
      "termine": ["2026-12-03T09:00"], "frist": "2026-12-04",
      "createdAt": 1796122800000, "doneAt": null,
      "acknowledged": { "termine": [], "frist": null } },
    { "id": "t2", "listId": "l1", "title": "Bericht abgeben", "note": "",
      "termine": ["2026-12-07", "2026-12-09T09:00"], "frist": "2026-12-11",
      "createdAt": 1796126400000, "doneAt": null,
      "acknowledged": { "termine": ["2026-12-07"], "frist": null } }
  ]
}
```

- `termine` und `frist` sind `"JJJJ-MM-TT"` oder `"JJJJ-MM-TTTHH:MM"` in der Zeit dieses Rechners. `termine` ist eine Liste, leer ohne Termin, ohne Doppelte und lexikografisch sortiert (nach Datum, am selben Tag der Termin ohne Uhrzeit zuerst); `frist` ist ein Wert oder `null`.
- `acknowledged` hält, wofür die Erinnerung quittiert ist: bei der Frist den Wert, bei den Terminen die Werte, deren Erinnerung quittiert ist. Ändert sich ein Wert, ist die Erinnerung wieder scharf (Story 47), ohne dass jemand „zurücksetzen“ muss. `acknowledged.termine` enthält nur Werte, die in `termine` stehen; fällt ein Termin weg, fällt er bei derselben Änderung auch dort weg.
- **Umsetzung (Ticket 51):**
  - **Version 2:** `termin` wurde `termine`, `acknowledged.termin` wurde `acknowledged.termine`. Eine Datei der Version 1 wird beim Lesen übernommen: `termin` → `termine` (`[termin]` oder `[]`), `acknowledged.termin` → `acknowledged.termine`, wenn der Wert noch der Termin ist. Geschrieben wird immer Version 2, und zwar beim nächsten Schreiben (der nächsten Änderung); eine Datei der Version 1 bleibt bis dahin unverändert. Gelesen wird tolerant wie bisher: ungültige Einträge in `termine` fallen weg, Doppelte werden zusammengefasst, die Reihenfolge wird sortiert; ist `termine` keine Liste, gilt `termin`, sonst keiner.
  - **Höchstens 10 Termine** (`MAX_TERMINE`) beim Erfassen und Ändern, über die Werkzeuge wie von Hand. Eine Änderung mit mehr als 10 Terminen geht nur, wenn es nicht mehr werden als bisher (`tooManyTermine`); so bleibt eine Aufgabe änderbar, die über „Später“ mehr bekommen hat. „Später“ und das Lesen der Datei kennen keine Grenze.
  - **Ältere THub:** THub 0.6.0 übergeht `termine` und schreibt die Aufgaben ohne Termine zurück; ein Zurückwechseln verliert die Termine. Aufgaben, die früher wegen zweier Termine doppelt angelegt wurden, führt THub nicht zusammen.
- `folder` fehlt bei freien Listen. Pfade werden ohne Unterschied von Gross- und Kleinschreibung verglichen, mit Windows-Trennern und ohne abschliessenden Trenner.
- **Kennungen** (Ticket 46, Entscheidung des Koordinators): Kennungen gelöschter Aufgaben und Listen kommen nie wieder. Dafür steht in `aufgaben.json` der Zähler `lastIds` mit der höchsten je vergebenen Nummer (`{ "task": 5, "list": 3 }`), ohne neue Schema-Version. Er wird tolerant gelesen: Fehlt er (Datei einer älteren THub), ist er unbrauchbar oder kleiner als der Bestand, ergibt er sich aus den höchsten Nummern im Bestand. Sonst bekäme eine neue Aufgabe nach dem Löschen der höchsten deren Kennung, und „Rückgängig“ stiesse mit ihr zusammen. Eine ältere THub übergeht den Zähler und schreibt ihn nicht mit; danach gilt wieder der Bestand.
- **Farben:** acht feste Listenfarben als Design-Variablen, hell und dunkel. Eine neue Liste bekommt die am wenigsten benutzte, bei Gleichstand die erste.
- **Zusätzlich in `state.json`**, ohne neue Schema-Version und tolerant gelesen wie die Gruppen:
  - `settings.reminderTime` (`"09:00"`) und `settings.openAtLogin` (`false`);
  - `tasksView` mit Ansicht (`groupBy`: `time` / `list`), Filter (`filter`: Listen-Kennung oder `null`), „Erledigte“ (`showDone`), Breite des Claude-Fensters (`claudeWidth`, Anteil von 0,15 bis 0,85, Standard 0,4), ob es eingeklappt ist (`claudeCollapsed`), und der gemerkten Claude-Session des Aufgaben-Tabs (`claude`: `sessionId`, `hadPrompt`, `confirmed`; Ticket 44);
  - der Aufgaben-Tab als Eintrag in `tabs` mit dem Merkmal `"special": "tasks"`, mit seiner Claude-Zuordnung wie jeder Claude-Tab. Beim Lesen gibt es ihn höchstens einmal (ein weiterer verliert das Merkmal), mit festem Namen und ohne Gruppe; in `closedTabs` steht er nie. Eine ältere THub übergeht das Merkmal und zeigt einen gewöhnlichen Claude-Tab im Aufgaben-Ordner. Das prüft ein Test mit dem Leser einer älteren Version.
- **Export und Import** (Ticket 82, [Spezifikation THub 2](termhub-v2.md#export-und-import)): Der Bereich „Aufgaben“ eines Exports ist der ganze Inhalt von `aufgaben.json` samt `lastIds`, dazu `generalListId`, die Liste „Allgemein“. Beim Import ersetzt er die Aufgaben ganz; „Allgemein“ bekommt den Aufgaben-Ordner des Rechners, damit sie nicht doppelt entsteht. Geprüft wird die Datei wie beim Laden (`readTaskFile`). `reminderTime` und `openAtLogin` gehören zum Bereich „Einstellungen“, `tasksView` und der Aufgaben-Tab zu „Tabs und Gruppen“.

### Listen-Zuordnung

Regeln, in dieser Reihenfolge:

1. **Liste genannt** (Parameter `liste`): Ein gleicher Name (ohne Gross/Klein, Leerzeichen am Rand entfernt) ist diese Liste, egal in welchem Tab. Ähnelt der Name einer bestehenden Liste, lehnt das Werkzeug ab und nennt die ähnliche Liste; Claude fragt nach und ruft mit `neueListe: true` erneut auf, wenn du die neue Liste willst. Sonst entsteht eine freie Liste ohne Ordner.
   - **Ähnlich** heisst: nach Kleinschreibung ein Bearbeitungsabstand (Damerau-Levenshtein) von höchstens 1 bei Namen bis 5 Zeichen, höchstens 2 bei längeren, oder ein Name ist der Anfang des anderen, ab 3 Zeichen.
2. **Keine Liste genannt:** Massgebend ist der Ordner des Tabs, aus dem der Aufruf kommt (Kopfzeile `X-THub-Tab`), und zwar der Ordner der Claude-Session (`claude.cwd`), sonst der letzte Ordner des Tabs.
   - Unbekannter Tab, Aufgaben-Tab, Aufgaben-Ordner, Benutzerordner und Laufwerkswurzel → **„Allgemein“**.
   - Sonst wird vom Ordner aus nach oben das nächste Git-Repository gesucht (ein Ordner mit `.git`, auch als Datei bei Worktrees). Ohne Repository gilt der Ordner selbst. Das ist der **Projektordner**.
   - Die Suche endet am Benutzerordner. Ist der Projektordner der Benutzerordner (etwa ein Repository für Einstellungsdateien), eine Laufwerkswurzel oder der Aufgaben-Ordner, gilt ebenfalls „Allgemein“.
   - Eine Liste mit diesem `folder` → diese Liste.
   - Sonst eine freie Liste mit dem Namen des Projektordners → sie bekommt den `folder` und wird verwendet (Story 22).
   - Sonst entsteht eine neue Liste mit dem Ordnernamen und dem `folder`. Ist der Name schon von einer Liste mit anderem Ordner belegt, heisst die neue „<Name> (<Name des übergeordneten Ordners>)“.
3. **„Allgemein“** ist eine gewöhnliche Liste, deren `folder` der Aufgaben-Ordner ist. Sie entsteht beim ersten Bedarf und nach dem Löschen wieder neu. Gibt es dann schon eine freie Liste „Allgemein“ (etwa aus „Für Allgemein: …“), bekommt sie den Ordner, wie bei Projekt-Listen.
4. Beim Umbenennen von Hand ist ein Name, den eine andere Liste schon trägt, nicht erlaubt (Story 82). Ähnliche Namen sind von Hand erlaubt.

- **Umsetzung (Ticket 43):**
  - **Projektordner** ist eine reine Regel (`projectFolder.ts`) mit dem System-Port (`hasDotGit`). Der Workspace-Kern bestimmt ihn bei jedem Aufruf eines Werkzeugs aus dem Tab in `X-THub-Tab`. Gespeichert wird er in Windows-Schreibweise ohne abschliessenden Trenner, so wie der Tab ihn meldet.
  - **Ähnlich:** Die Grenze 1 oder 2 richtet sich nach dem kürzeren der beiden Namen; Abstand 2 gilt also nur, wenn beide länger als 5 Zeichen sind („Garten“ und „Karte“ sind nicht ähnlich). Die Ablehnung nennt alle ähnlichen Listen. `neueListe: true` überspringt nur diese Prüfung; ein gleicher Name bleibt dieselbe Liste. Projekt-Listen und „Allgemein“ (Regeln 2 und 3) werden nie wegen eines ähnlichen Namens abgelehnt.
  - **„Allgemein“** folgt derselben Regel wie eine Projekt-Liste mit dem Aufgaben-Ordner. Trägt eine Projekt-Liste schon den Namen „Allgemein“ (ein Projektordner dieses Namens), heisst die neue „Allgemein (THub)“. Ist auch „<Name> (<übergeordneter Ordner>)“ schon vergeben, kommt eine Nummer dazu („web (kunde-b) 2“).
  - **Auflisten im Projekt:** Die Liste des Projekts ist die mit diesem `folder`. Eine freie Liste mit dem Namen des Projektordners zählt erst, wenn sie beim nächsten Erfassen den Ordner bekommen hat. Die Antwort nennt die Liste mit „(Projekt dieses Tabs)“ und endet mit „Die Aufgaben aller Listen zeigt aufgaben_auflisten mit alle: true.“; ohne Liste beginnt sie mit „Das Projekt dieses Tabs (<Ordner>) hat noch keine Liste; deshalb folgen die Aufgaben aller Listen.“
- **Umsetzung (Ticket 46):**
  - **Regel 4** ist gemeinsamer Code von Kern und Oberfläche (`listRenameProblem` in `src/shared/tasks.ts`): Ein Name ist leer (nach Entfernen der Leerzeichen am Rand) oder gehört einer anderen Liste (`sameListName`). Dieselbe Liste darf ihre Schreibweise ändern („post“ → „Post“). Der Kern lehnt solche Namen ab, das Feld der Übersicht sagt es vorher: „Eine Liste ‚Post‘ gibt es schon.“ Der Ordner bleibt beim Umbenennen; eine umbenannte Projekt-Liste bleibt also die Liste des Projekts.
  - **Gelöschte Listen:** Eine gelöschte Projekt-Liste oder „Allgemein“ entsteht beim nächsten Erfassen dort nach den Regeln 2 und 3 neu, mit einer neuen Kennung.
  - **„Allgemein“ in der Übersicht** ist die Liste mit dem Aufgaben-Ordner, auch umbenannt; der Stand nennt sie als `generalListId`.

### Claude-Werkzeuge über die lokale Schnittstelle

- **Weg:** Die bestehende lokale Schnittstelle bekommt einen MCP-Endpunkt `POST /mcp` (Streamable HTTP, zustandslos, Antworten als JSON, kein SSE). Er beherrscht `initialize`, `notifications/initialized`, `ping`, `tools/list` und `tools/call`. Benachrichtigungen (Nachrichten ohne `id`, auch unbekannte wie `notifications/cancelled`) beantwortet er mit 202 ohne Inhalt, Anfragen mit einer unbekannten Methode mit dem JSON-RPC-Fehler `-32601`, `GET` mit 405. Ohne gültiges `X-THub-Token` gibt es wie überall 403. Den Tab kennt er aus `X-THub-Tab`.
  - Claude Code (gemessen mit 2.1.333) fragt vor `initialize` mit `server/discover` an, der Probe einer neueren Protokollrevision. Darauf antwortet der Endpunkt wie auf jede unbekannte Methode mit `-32601`, und Claude fällt sofort auf `initialize` zurück.
  - Auf `initialize` nennt er die angefragte Protokollversion, wenn er sie kennt (`2025-11-25`, `2025-06-18`, `2025-03-26`), sonst `2025-11-25`. Eine Session-Kennung (`Mcp-Session-Id`) vergibt er nicht.
- **MCP-Konfiguration:** Beim Start schreibt THub neben die Hook-Dateien eine Datei `claude-mcp.json` mit einem Server `thub`:
  - Typ `http`, die Adresse fest eingetragen wie in der Hook-Datei (`<Adresse der Schnittstelle>/mcp`);
  - Kopfzeilen `X-THub-Token: ${THUB_TOKEN}` und `X-THub-Tab: ${THUB_TAB_ID}`.

  Token und Tab kommen aus der Umgebung des Terminals, das Token liegt damit nicht auf der Platte. `/claude/launch` nennt den Pfad zusätzlich zur Hook-Datei. Der Starter ergänzt `--mcp-config=<Pfad>` bei jedem Start und jedem Fortsetzen (mit `=`, weil `--mcp-config` sonst auch die folgenden Argumente, etwa einen Prompt, als weitere Konfigurationen liest), auch wenn du ein eigenes `--settings` oder `--mcp-config` angibst. Claude nimmt mehrere `--mcp-config` zusammen; bei gleichem Servernamen gilt die spätere Angabe. Weil der Starter vorne ergänzt, ersetzt ein eigener Server `thub` des Nutzers den von THub. Ohne Starter (etwa bei einer blockierenden Gruppenrichtlinie) gibt es keine Werkzeuge, wie es dann auch keinen Status gibt.

  **Verwaltete `managed-mcp.json`:** Liegt `%ProgramFiles%\ClaudeCode\managed-mcp.json` vor, nennt `/claude/launch` keinen Pfad, und der Starter ergänzt kein `--mcp-config`. Claude bräche sonst beim Start ab („You cannot dynamically configure MCP servers when an enterprise MCP config is present“). Dann gibt es keine Werkzeuge. THub prüft das bei jedem `/claude/launch`, damit eine später verteilte Datei sofort gilt.
- **Freigabe:** Beide Hook-Dateien bekommen `permissions.allow: ["mcp__thub"]`. Damit fragt Claude vor keinem THub-Werkzeug um Erlaubnis, auch nicht im Modus „manual“. Gibst du ein eigenes `--settings` an, fehlt die Freigabe, und Claude fragt; das ist in Ordnung und gehört ins Handbuch.
  - **Verwaltete Einstellungen** können das aufheben: Mit `allowManagedPermissionRulesOnly` fragt Claude vor jedem Werkzeug.
  - Eine Allowlist (`allowedMcpServers`) ohne passenden Eintrag oder ein Eintrag in `deniedMcpServers` sperrt den Server still, ohne Hinweis und ohne Werkzeuge. Ein passender Eintrag wäre etwa `http://127.0.0.1:*/*`.
  - THub erkennt beides nicht; das Handbuch nennt es.
- **Werkzeuge:** Die Namen sind ASCII. Termine und Frist sind `JJJJ-MM-TT` oder `JJJJ-MM-TTTHH:MM` in lokaler Zeit; `null` entfernt die Frist, `termine: []` oder `null` alle Termine.

| Werkzeug | Parameter | Wirkung und Antwort |
|---|---|---|
| `aufgabe_erfassen` | `titel`, optional `liste`, `notiz`, `termine` (Liste, höchstens 10), `frist`, `neueListe` | Legt an nach den Regeln der Listen-Zuordnung. Antwort: Kennung, Liste, Termine und Frist als Text mit Wochentag („Do 03.12.2026 09:00“), ob die Liste neu ist |
| `aufgaben_auflisten` | optional `liste`, `alle` (alle Listen), `stand` (`offen` Standard, `erledigt`, `alle`), `bis` (Datum) | Ohne `liste` und `alle`: im Projekt-Tab die Liste des Projekts, sonst alle. Antwort gruppiert wie die Zeitleiste, mit Kennungen |
| `aufgabe_aendern` | `id`, optional `titel`, `notiz`, `termine` (die vollständige neue Liste), `frist`, `liste`, `neueListe` | Ändert die genannten Felder; `termine` ersetzt die ganze Liste. Antwort wie beim Erfassen |
| `aufgabe_erledigen` | `id`, optional `erledigt` (Standard `true`; `false` öffnet wieder) | Antwort mit Titel und Stand |
| `listen_auflisten` | – | Namen, Ordner (falls vorhanden), Zahl der offenen Aufgaben |

- Es gibt **kein Werkzeug zum Löschen**.
- **Jede Antwort beginnt mit der aktuellen Zeit** von THub („Jetzt: Di 01.12.2026 10:15“). So kann Claude relative Angaben wie „in 2 Stunden“ auflösen; dazu genügt ein vorheriges `aufgaben_auflisten`.
- **`bis`** schliesst den genannten Tag ein und vergleicht den Ordnungswert der Zeitleiste mit dem Ende dieses Tages. Überfälliges gehört immer dazu, „Ohne Termin“ nie. Bei `stand: erledigt` oder `alle` stehen Erledigte in einer eigenen Gruppe, die neuesten zuerst.
- Fehler (unbekannte Kennung, ungültiges Datum, ähnliche Liste) kommen als Werkzeug-Ergebnis mit `isError: true` und einem deutschen Satz, der sagt, was zu tun ist, damit das Modell ihn sieht.
- **Anweisung an Claude** (Feld `instructions` der MCP-Antwort auf `initialize`), sinngemäss:
  - Lege eine Aufgabe nur an, wenn der Nutzer etwas als künftige Aufgabe für sich formuliert („Bis Montag muss ich noch …“, „Ich sollte noch …“, „Merk dir …“), nie bei Arbeitsaufträgen an dich und nie von dir aus. Ist unklar, ob er eine Aufgabe für sich oder einen Auftrag an dich meint, frage kurz nach.
  - Nennt er eine Liste oder ein Projekt („für die Post“, „für thub“), gib nur den Namen als `liste` mit, ohne Artikel und Präposition („Post“, nicht „die Post“), sonst nichts.
  - Lehnt das Werkzeug wegen einer ähnlichen Liste ab, frage nach.
  - Bestätige jede Änderung in einer Zeile mit Liste und Datum samt Wochentag aus der Antwort.
  - Termin heisst „daran denken“, Frist heisst „erledigt sein bis“. Löse relative Angaben gegen die Zeit in der letzten Antwort auf. Kennst du die aktuelle Zeit nicht aus einer Antwort dieser Session, rufe zuerst `aufgaben_auflisten` auf; Claude Code nennt dir nur das Datum, und nach einem Fortsetzen kann es veraltet sein.
  - Mehrere Zeitpunkte, an die der Nutzer bei derselben Sache denken will, sind eine Aufgabe mit mehreren Terminen, nie mehrere Aufgaben. Will er bei einer bestehenden Aufgabe zusätzlich erinnert werden, ändere diese und gib alle Termine an (Ticket 51).
  - Löschen kannst du nicht; verweise auf die Übersicht in THub (`Ctrl+Shift+A`).
  - Die Anweisung nennt die Namen der fünf Werkzeuge (`aufgabe_erfassen`, `aufgaben_auflisten`, `aufgabe_aendern`, `aufgabe_erledigen`, `listen_auflisten`). Claude lädt MCP-Werkzeuge verzögert; die Namen helfen der Werkzeugsuche.
  - Die Anweisung geht immer mit, unabhängig von der Einstellung „Offene Punkte“. Sie bleibt unter 4096 Zeichen, weil Claude längere abschneidet.
- **Vorprüfung (Ticket 41, erledigt)** mit Claude Code 2.1.333, Befunde in den Spike-Notizen zu den Hooks, Abschnitt „MCP-Werkzeuge (Ticket 41)“. **Der Plan gilt:**
  - Claude setzt `${…}` in Adresse und Kopfzeilen einer Datei aus `--mcp-config` ein. Das Token liegt also nicht auf der Platte.
  - Claude verbindet sich ohne Rückfrage mit dem Server aus `--mcp-config`.
  - `permissions.allow: ["mcp__thub"]` aus `--settings` gibt die Werkzeuge frei, in den Modi „auto“ und „manual“.
  - Das Modell sieht `instructions`.
  - Nach `--resume` ist alles wieder da.
  - Claude nimmt `--mcp-config=<Pfad>` mit `=` an. Ohne `=` liest es einen folgenden Prompt als Konfiguration und bricht mit „Invalid MCP configuration“ ab.
  - Claude lädt die Werkzeuge verzögert, bei Haiku und beim Standardmodell (Opus). Das Modell kennt aber ihre Namen und holte bei „Merk dir, dass ich morgen …“ das Schema gezielt über die Werkzeugsuche. Deshalb nennt die Anweisung die Namen; das ist die einzige Rückfallebene, die greift.
  - Neu dazu kamen `server/discover` (siehe „Weg“) und die verwaltete `managed-mcp.json` (siehe „MCP-Konfiguration“).

- **Umsetzung (Ticket 42):**
  - **Kennungen** sind kurz und fortlaufend („t1“, „l1“), damit Claude sie leicht nennt.
  - **Antworten** stehen Feld für Feld in Zeilen: „Erfasst: Installer testen“, „Kennung: t1“, „Liste: Allgemein (neue Liste)“, „Termin: Do 03.12.2026 09:00“ bzw. „keiner“, „Frist: …“ bzw. „keine“, gegebenenfalls „Notiz: …“. Beim Auflisten steht pro Aufgabe eine Zeile „- t1 · Titel · Liste … · Termin … · Frist …“ unter der Überschrift ihrer Gruppe.
  - **`bis`** gilt nur für die offenen Aufgaben; die Gruppe „Erledigt“ zeigt alle erledigten.
  - **Ähnliche Namen und `neueListe`** kamen mit Ticket 43 (siehe „Listen-Zuordnung“). Die Ablehnung lautet etwa: „Es gibt schon die Liste „Admin“. Meinst du diese? Noch ist nichts gespeichert. Frag den Nutzer; meint er „Admin“, rufe erneut mit liste „Admin“ auf, für eine neue Liste „Admn“ erneut mit neueListe: true.“ Die Anleitung sagt Claude, dass es nachfragt und `neueListe` nie von sich aus setzt.
  - Der **Fehler-Hinweis** zur unlesbaren Datei heisst „Aufgaben nicht lesbar“, darunter „Die Aufgaben konnten nicht gelesen werden; die Datei liegt unter …“ und „THub hat mit leeren Aufgaben begonnen.“
- **Umsetzung (Ticket 51):**
  - **`termine`** steht im Schema von `aufgabe_erfassen` (`type: "array"`) und `aufgabe_aendern` (`["array", "null"]`), je mit `items: { type: "string" }`. Ein einzelner Text gilt als Liste mit diesem Wert, ein Text mit einer JSON-Liste als diese Liste; anderes lehnt das Werkzeug ab („termine muss eine Liste von Daten sein …“). Leere Einträge und `null` in der Liste fallen weg.
  - **Das alte Feld `termin`** steht nicht mehr im Schema, wird aber weiter angenommen, für Sessions, die noch die alte Beschreibung kennen: beim Erfassen wie `termine: [termin]`, beim Ändern ersetzt es die Liste durch diesen einen Wert, `null` entfernt alle. Kommen beide, werden sie vereinigt.
  - **Doppelte** werden ohne Fehler zusammengefasst. **Mehr als 10** verschiedene lehnt das Werkzeug ab, ohne etwas zu speichern: „Eine Aufgabe hat höchstens 10 Termine; angegeben sind 11. Noch ist nichts gespeichert. Gib höchstens 10 Termine an.“ Beim Ändern nur, wenn es mehr werden als bisher.
  - **Antworten** nennen alle Termine mit Wochentag, durch Kommas getrennt: „Termine: Mo 07.12.2026, Mi 09.12.2026 09:00“, mit einem „Termin: …“, ohne „Termin: keiner“. Beim Auflisten steht in der Zeile „Termine Mo 07.12.2026, Mi 09.12.2026 09:00“ bzw. „Termin …“. `bis` vergleicht wie bisher den Ordnungswert, also den des massgeblichen Termins.
  - **Beschreibungen:** `aufgabe_erfassen` sagt, dass mehrere Zeitpunkte zur selben Sache eine Aufgabe mit mehreren `termine` sind; `aufgabe_aendern`, dass `termine` die ganze Liste ersetzt und Claude zum Hinzufügen oder Entfernen eines einzelnen Termins die ganze neue Liste angibt, die bisherigen aus `aufgaben_auflisten`.

### Erinnerungen

- **Zeitpunkt** eines Werts: mit Uhrzeit genau diese; ohne Uhrzeit `reminderTime` (Standard 09:00) an diesem Tag.
- **Fällig** ist eine Erinnerung, wenn die Aufgabe offen ist, der Wert gesetzt ist, sein Zeitpunkt erreicht ist und `acknowledged` für diese Art nicht genau diesen Wert enthält. Mit mehreren Terminen (Ticket 51) ist jeder Termin für sich fällig.
  - Art `termin`: normale Erinnerung.
  - Art `frist`: orange, „Frist erreicht“.
  - Fallen beide auf denselben Zeitpunkt, gibt es nur die Frist-Erinnerung.
- **Uhr:** Der Aufgaben-Kern plant über den Port Uhr den nächsten Zeitpunkt, höchstens bis zur nächsten Minutenprüfung (ein Zeitgeber von Node über rund 24,8 Tage liefe sofort ab), und prüft zusätzlich einmal pro Minute. Bei jedem Auslösen bewertet er neu mit der aktuellen Zeit. Nach Ruhezustand oder Zeitumstellung holt er so spätestens nach einer Minute nach. Neu geprüft wird auch bei jeder Änderung an Aufgaben oder an `reminderTime`.
- **Quittieren:** Eine Erinnerung gilt als quittiert, sobald du reagierst:
  - „Erledigt“, „Später“, „Öffnen“ oder Schliessen des Hinweises;
  - ein Klick auf die Windows-Benachrichtigung;
  - oder wenn die Aufgabe anders erledigt, gelöscht oder ihr Wert geändert wird.

  Erst dann wird `acknowledged` gesetzt und gespeichert, und zwar mit dem Wert, zu dem die Erinnerung gehörte. Ändert sich der Wert, ist der neue damit wieder scharf (Story 47); es schliessen nur Hinweis und Benachrichtigung der alten Erinnerung. Unquittierte Erinnerungen kommen nach einem Neustart wieder (Story 45).
- **Bündeln:** Was in derselben Prüfung fällig wird, ergibt bis zu drei einzelne Hinweise, ab vier einen Sammelhinweis („5 Aufgaben fällig“) mit „Übersicht öffnen“. Gilt gleich für die Windows-Benachrichtigungen. Kommen zu einem stehenden Sammelhinweis weitere dazu, zählt er hoch, und eine neue Sammel-Benachrichtigung ersetzt die alte. „Übersicht öffnen“ oder Schliessen des Sammelhinweises quittiert alle darin.
- **Beim Start:** Alles, was beim Laden schon fällig ist, gilt als verpasst. Eine einzelne verpasste Erinnerung erscheint einzeln, mehrere als Sammelhinweis „N verpasste Erinnerungen“, mit einer Windows-Benachrichtigung desselben Titels.
- **„Später“** quittiert die Erinnerung und setzt den **Termin** mit Uhrzeit auf eine dieser Zeiten:
  - in 1 Stunde oder in 3 Stunden (ab jetzt, auf die Minute);
  - morgen früh (morgen um `reminderTime`);
  - nächsten Montag früh (der nächste Montag nach heute um `reminderTime`).

  Die Frist bleibt. Das gilt auch bei einer Frist-Erinnerung.
- **Hinweise:** Neue Arten im bestehenden Stapel unten rechts (seit Ticket 73 stehen `reminder` und `reminderBatch` oben rechts, siehe „Oberfläche“, „Präzisierungen aus der Umsetzung (Ticket 73)“):
  - `reminder` (Aufgabe, Art, Knöpfe „Erledigt“, „Später ▾“, „Öffnen“, Schliessen);
  - `reminderBatch` (Zahl, Aufgaben, verpasst ja/nein);
  - `taskDeleted` (mit „Rückgängig“ und dem bestehenden Countdown, 8 Sekunden);
  - `tasksLoadError`.

  Erinnerungen haben keinen Countdown, gehören zu keinem Tab und erscheinen unabhängig von „Hinweise im Fenster“.
- **Windows-Benachrichtigung:** Titel „Aufgabe fällig“ bzw. „Frist erreicht“ (Sammel: „5 Aufgaben fällig“), Text „<Titel> · <Liste>“, ohne Knöpfe.
  - Ein Klick holt das Fenster nach vorne (auch aus dem minimierten Zustand), öffnet den Aufgaben-Tab und klappt die Aufgabe auf; bei der Sammel-Benachrichtigung nur die Übersicht.
  - Beim Quittieren schliesst der Kern die zugehörige Benachrichtigung.
  - Sie kommt immer, auch wenn THub im Vordergrund ist.
  - Unterdrückt Windows sie (etwa „Nicht stören“), bleibt der Hinweis in THub.
  - Benachrichtigungen aus einem früheren Lauf von THub kann es nicht schliessen; sie bleiben im Infocenter, bis Windows oder der Nutzer sie entfernt. Das steht im Handbuch.
- **Umsetzung (Ticket 47):**
  - **Module:** Die reinen Regeln (Zeitpunkt, Fälligkeit, wann eine Erinnerung überholt ist, „Später“, Bündeln, Texte von Hinweis und Benachrichtigung) stehen in `src/shared/reminders.ts`, weil die Oberfläche die Zeiten von „Später“ für ihr Menü braucht. Uhr, stehende Erinnerungen, Hinweise, Windows-Benachrichtigungen und Reaktionen gehören dem Teil des Aufgaben-Kerns in `src/main/workspace/taskReminders.ts`; der Workspace-Kern besitzt ihn neben `TaskCore` und meldet ihm jede Änderung der Aufgaben.
  - **Eine pro Aufgabe und Prüfung:** Werden Termin und Frist einer Aufgabe in derselben Prüfung fällig, nicht nur bei gleichem Zeitpunkt (etwa verpasst oder nach einem Ruhezustand), gibt es nur die Frist-Erinnerung; sie gehört zu beiden Werten und quittiert beide. Wird die Frist fällig, während die Erinnerung zum Termin noch steht, kommt sie zusätzlich.
  - **Überholt:** Eine stehende Erinnerung gilt als quittiert, sobald ihre Aufgabe erledigt oder gelöscht ist oder sich einer der Werte ändert, zu denen sie gehört; eine neue Frist lässt die Erinnerung zum Termin stehen. Titel und Liste im Hinweis folgen Änderungen. Beim Löschen quittiert der Kern vor dem Löschen, damit `acknowledged` im gelöschten Stand steht und „Rückgängig“ sie nicht wieder auslöst; beim Löschen einer Liste verschwinden die Erinnerungen ihrer Aufgaben ohne Quittieren.
  - **Sofort fällig:** Ein Wert, der beim Erfassen oder Ändern schon erreicht ist (etwa „heute“ um 10:15 mit `reminderTime` 09:00), erinnert sofort.
  - **Sammelhinweis:** eine Zeile pro Aufgabe; kommt eine Erinnerung zu einer Aufgabe darin dazu, gehört sie zu deren Zeile. Wird eine Aufgabe darin anders erledigt, gelöscht oder geändert, zählt er herunter, und die Sammel-Benachrichtigung bleibt. „Verpasst“ heisst er nur, solange alle darin beim Start schon fällig waren; kommen danach weitere dazu, heisst er „N Aufgaben fällig“. Einzahl: „1 Aufgabe fällig“, „1 verpasste Erinnerung“. Die Benachrichtigung nennt die ersten drei Titel („A, B, C und 2 weitere“).
  - **Beenden:** Beim geordneten Beenden schliesst der Kern die Windows-Benachrichtigungen der unquittierten Erinnerungen; sie kommen beim nächsten Start als verpasst wieder.
  - **Uhr:** ein einziger Zeitgeber, zum nächsten Zeitpunkt, höchstens 60 Sekunden; bei jedem Auslösen und nach jeder Änderung wird mit der Zeit von jetzt neu bewertet.
  - **Hinweis:** Die Karte ist nicht anklickbar, nur ihre Knöpfe; das Menü „Später ▾“ nennt rechts den neuen Termin („11:15“, „Mi 02.12. 09:00“) und geht über dem Knopf auf, wenn darunter kein Platz ist. Ein Klick auf eine Karte über `openToast` wirkt wie „Öffnen“, `dismissToast` wie Schliessen.
  - **„Aufgabe zeigen“:** Der Kern öffnet den Aufgaben-Tab, hebt einen Filter auf, der die Aufgabe verbirgt (bei einer erledigten schaltet er „Erledigte“ ein), und meldet `showTask`; die Oberfläche klappt sie auf (`useTasksOverview.show`).
- **Umsetzung (Ticket 51, mehrere Termine):**
  - **Fällig** ist jeder nicht quittierte Termin, dessen Zeitpunkt erreicht ist. `ReminderValues` hat `termine` (eine Liste, nie leer) und `frist`; ein Termin oder eine Frist, für die schon eine Erinnerung steht, zählt nicht noch einmal (`open(taskId, kind, value)`).
  - **Eine Erinnerung pro Aufgabe und Prüfung** wie bisher: Werden mehrere Termine (und die Frist) derselben Aufgabe in derselben Prüfung fällig, etwa nach einem Neustart, gibt es eine Erinnerung, die zu allen gehört; mit der Frist ist es die Frist-Erinnerung. Quittieren quittiert alle.
  - **Ein weiterer Termin**, der fällig wird, während eine einzelne Erinnerung derselben Aufgabe zu einem früheren Termin steht (auch eine Frist-Erinnerung, die zugleich zu Terminen gehört), gehört zu dieser (`mergeReminderValues`): keine zweite Karte, aber die Windows-Benachrichtigung kommt neu, und die alte schliesst. Steht nur eine Erinnerung zur Frist, ohne Termine, kommt er mit eigener Karte „Aufgabe fällig“; Schliessen und „Später“ daran betreffen nur ihn. Im Sammelhinweis kommt er zur Zeile der Aufgabe. Wie bisher kommt eine Frist-Erinnerung zusätzlich, wenn eine Erinnerung zu Terminen steht.
  - **Überholt** ist eine Erinnerung, sobald einer ihrer Termine wegfällt oder sich ändert oder ihre Frist sich ändert (`reminderOutdated`); weitere Termine dazu ändern an ihr nichts. Quittiert wird mit ihren Werten; Termine, die die Aufgabe nicht mehr hat, fallen dabei weg (`TaskCore.acknowledge`).
  - **„Später“** setzt einen Termin zur gewählten Zeit, nachdem die Erinnerung quittiert ist (`postponed`, `TaskCore.postpone`): An einer Termin-Erinnerung ersetzt er die Termine, zu denen sie gehört; an einer Frist-Erinnerung die Termine, zu denen sie zusätzlich gehört, sonst kommt er dazu. Gibt es den neuen Wert schon, steht er einmal da und ist scharf. Die übrigen Termine und die Frist bleiben.
  - „Erledigt“, „Öffnen“, Schliessen und der Klick auf die Windows-Benachrichtigung wirken wie bisher; „Erledigt“ schliesst die Aufgabe samt aller Termine.

### Oberfläche

- **Knopf „Aufgaben“** in der Titelleiste links neben dem Zahnrad:
  - Symbol mit Zahl (Überfällig + Heute). Die Zahl ist rot bei mindestens einer überfälligen Aufgabe, sonst neutral, und fehlt bei 0.
  - Tooltip „Aufgaben – 1 überfällig, 2 heute“, mit dem Kürzel: „Aufgaben (Ctrl+Shift+A) – 1 überfällig, 2 heute“ (Ticket 45).
  - Ein Klick öffnet den Aufgaben-Tab oder springt zu ihm.
  - `Ctrl+Shift+A` steht in der Tabelle der Tastenkürzel und in der Übersicht der Kürzel. In der Befehlspalette heisst der Eintrag „Aufgaben öffnen“.
- **Aufgaben-Tab** (Merkmal `special: "tasks"`):
  - Es gibt ihn höchstens einmal. Er heisst fest „Aufgaben“ und trägt ein eigenes Symbol (Haken im Kreis), bei laufendem Claude mit dem Status wie ein Claude-Tab.
  - Beim ersten Öffnen kommt er ans Ende der Leiste und lässt sich wie jeder Tab verschieben.
  - Nicht umbenennbar, nicht gruppierbar, nicht duplizierbar: Der Kern lehnt Umbenennen, Gruppieren, Verschieben in eine Gruppe und Duplizieren für ihn ab. Die Einträge dazu fehlen im Rechtsklick-Menü und in der Befehlspalette, F2 und Doppelklick benennen nicht um, Ziehen auf einen Gruppen-Tab ist nicht möglich (über seiner Mitte gilt die Einfügestelle davor oder dahinter).
  - Schliessen ohne Rückfrage, auch wenn Claude darin arbeitet oder wartet, auch über „Andere Tabs schliessen“. Der Tab kommt nicht in „Zuletzt geschlossen“ (`Ctrl+Shift+Z`), weil Knopf und Kürzel ihn wieder öffnen. Er hat keinen gesicherten Verlauf, und der Aufgaben-Ordner kommt nicht unter die zuletzt benutzten Ordner.
- **Claude im Aufgaben-Tab:**
  - Der Tab besitzt eine Shell wie jeder Tab, mit der Standard-Shell, im Aufgaben-Ordner (`<Datenordner>\aufgaben`, wird bei Bedarf angelegt) und mit dem Startbefehl für Claude über den Starter.
  - THub merkt sich die Claude-Session des Tabs in `tasksView.claude`, auch nach dem Schliessen des Tabs und nachdem Claude darin beendet wurde.
  - Beim Öffnen, Wiederöffnen und nach jedem Neustart startet der Tab Claude: Er setzt die gemerkte Session fort, wenn sie sich nach den bestehenden Regeln fortsetzen lässt (`sessionToResume`), sonst beginnt er eine neue. Dafür gibt es neben dem Startbefehl zum Fortsetzen einen Startbefehl für eine neue Session (der Starter ohne Argumente, `newSessionCommand`), pro Shell und mit demselben Rückfall: Ohne `THUB_STARTER` ruft er `claude` direkt auf, und der Tab bleibt ein normales Terminal.
  - Setzt er fort, ist der Tab bis zur Meldung des Starters schon ein Claude-Tab wie jeder fortgesetzte; beginnt er neu, wird er es mit der Meldung des Starters.
  - Endet das Fortsetzen mit einem Fehler, ohne dass Claude sich gemeldet hat (etwa weil Claude die Session aufgeräumt hat), vergisst THub die gemerkte Session; das nächste Öffnen beginnt eine neue, statt wieder daran zu scheitern.
  - Wird nur die Shell neu gestartet (nach `exit` eine Taste), startet Claude nicht von selbst.
  - Nach einem Neustart ist der Tab pausiert wie andere Claude-Tabs und startet, sobald er angezeigt wird.
  - Beendest du Claude darin, bleibt die Shell. Claude startest du dann mit `claude` neu wie in jedem Tab; THub merkt sich danach die neue Session.
  - Beim allerersten Start fragt Claude, ob es dem Ordner vertraut; das gehört in die Abnahme.
  - Der Verbrauchsbalken erscheint unter dem Aufgaben-Tab wie unter jedem Claude-Tab.
- **Aufbau:**
  - Links die Übersicht, rechts das Terminal mit Claude (Anteil aus `tasksView`, Standard 40 %), getrennt durch eine ziehbare Linie. Eingeklappt bleibt rechts ein schmaler Streifen zum Aufklappen.
  - Beide Seiten sind eigene Karten; die Linie liegt in der Lücke dazwischen. Beim Ziehen folgt das Terminal der Maus, gespeichert wird beim Loslassen. Beide Seiten bleiben dabei mindestens 220 px (Übersicht) bzw. 280 px (Claude) breit, dazu gelten 15 % bis 85 %. Mit dem Fokus auf der Linie verschieben die Pfeiltasten sie um 5 %.
  - Einklappen und Aufklappen über einen Knopf rechts in der Kopfzeile der Übersicht; eingeklappt zeigt der Streifen „Claude“, ein Klick darauf klappt auf.
  - Das Terminal ist dieselbe xterm.js-Ansicht wie in jedem Tab und bleibt im gemeinsamen Stapel der Terminal-Ansichten; für den Aufgaben-Tab ist die Karte mit dem Stapel nur schmaler, mit der Übersicht daneben. Ändert sich ihre Breite (Ziehen, Aufklappen), passt sich die Ansicht über den Grössenbeobachter des Stapels an. Eingeklappt hat sie keine Fläche und behält ihre Grösse, damit Claude nicht für zwei Spalten neu zeichnet.
- **Übersicht:**
  - **Kopfzeile:** „Aufgaben“, Filter „Liste: alle ▾“, Umschalter „Nach Zeit | Nach Liste“, Schalter „Erledigte“.
  - **Zeitleiste:** die Gruppen, wie sie die gemeinsame Funktion liefert, ohne leere Gruppen.
  - **Zeile:** Kreis zum Abhaken, Titel, Liste als farbiger Punkt mit Name, Termin mit einer Glocke davor, Frist mit einem Fähnchen davor („bis Fr 04.12.“, rot wenn überfällig, orange wenn heute, samt Fähnchen). Mit mehreren Terminen der massgebliche, dahinter gedämpft „+N“ (Ticket 51). Die Tooltips auf Termin und Frist sagen in Worten, was Glocke und Fähnchen heissen.
  - **Aufgeklappt** (Klick auf die Zeile):
    - Titel (zum Bearbeiten);
    - Notiz (mehrzeilig, reiner Text, gespeichert beim Verlassen des Felds);
    - Termine (je eine Zeile, dazu „+ Termin“, Ticket 51) und Frist je als Datum mit optionaler Uhrzeit und „Entfernen“;
    - Liste (Auswahl der bestehenden Listen; neue Listen entstehen nur über Claude);
    - „Erfasst am“ und gegebenenfalls „Erledigt am“;
    - Symbol zum Löschen.
  - **Nach Liste:**
    - Jede Liste ist eine Gruppe mit ihrer Farbe, alphabetisch, „Allgemein“ zuerst.
    - Darin die offenen Aufgaben in der Reihenfolge der Zeitleiste. Auch Listen ohne offene Aufgaben stehen da, damit man sie verwalten kann.
    - Am Kopf jeder Liste ein Menü: „Umbenennen“ (im Kopf selbst), „Farbe“ (die acht Farben) und „Löschen…“. Die Rückfrage lautet „Liste ‚Post‘ mit 4 Aufgaben löschen?“, bei einer leeren Liste gibt es keine.
  - **Erledigte** stehen eingeblendet in einer Gruppe „Erledigt“ am Ende (nach Zeit) bzw. am Ende jeder Liste, durchgestrichen und mit dem Tag der Erledigung, die neuesten zuerst.
  - **Leer:** „Noch keine Aufgaben. Erfasse sie rechts mit Claude, etwa: ‚Bis Freitag muss ich noch …‘“
- **Uhr der Oberfläche:** Zeitleiste und Zahl werden im Minutentakt neu berechnet, wie die Uhrzeiten im Verbrauchsbalken. Dafür gibt es keine Meldungen des Kerns.
- **Umsetzung (Ticket 45):**
  - **Eine Uhr für beides:** Die Oberfläche rechnet die Zeitleiste einmal und gibt sie dem Knopf und der Übersicht: mit jedem Ereignis `tasks` und kurz nach Beginn jeder Minute, jeweils mit der Zeit beim Rechnen. In der Test-App sprang eine Frist rund 0,1 s nach Beginn ihrer Minute nach „Überfällig“, und die Zahl wurde rot.
  - **Zeile:** Alle Zeilen teilen sich die Spalten Titel, Liste, Termin und Frist, damit Listen und Daten untereinander stehen; die Spalten folgen auf den längsten Titel, der freie Platz bleibt rechts. Vor Liste, Termin und Frist wächst der Abstand mit der Breite der Übersicht (`--task-col-space`, `clamp(0px, 3cqi - 14px, 26px)` zusätzlich zu den 14 px zwischen allen Spalten), damit sie in einer breiten Übersicht mehr Platz einnehmen; Kreis und Titel bleiben beieinander. Ist die Übersicht schmaler als 520 px, stehen Liste, Termin und Frist klein unter dem Titel. Lange Titel brechen um. Beim Überfahren zeigt der Kreis den Haken.
  - **Farben:** Überfällig ist `--task-overdue`, heute `--task-today` (hell dunkleres Orange als die Warnfarbe, damit es als Text lesbar bleibt und sich vom Rot abhebt). Die Listenfarben `--list-blue` bis `--list-slate` haben als Punkt hell mindestens 3 : 1, dunkel mindestens 5,6 : 1 Kontrast zur Zeile, auch beim Überfahren, und untereinander einen Abstand von mindestens 17 (CIEDE2000).
  - **Leer:** Sind alle Aufgaben erledigt, heisst der Hinweis „Keine offenen Aufgaben. Erfasse neue rechts mit Claude, etwa: ‚Bis Freitag muss ich noch …‘“; „Noch keine Aufgaben …“ steht nur, solange es gar keine gibt.
  - **Abhaken** sendet `taskSetDone`; die Zeile verschwindet mit dem nächsten Ereignis `tasks`. Gespeichert wird entprellt wie bei jeder Änderung der Oberfläche.
- **Umsetzung (Ticket 46):**
  - **Kopfzeile:** Filter, Umschalter und „Erledigte“ stehen zwischen dem Titel und dem Knopf zum Einklappen; ist die Übersicht schmaler als 600 px, rücken sie in eine zweite Zeile. Der Filter ist ein Knopf mit Menü („Alle Listen“ und die Listen mit ihrem Punkt, in der Reihenfolge von „Nach Liste“). Eine Liste im Filter, die es nicht mehr gibt, gilt als „alle“, in der Oberfläche wie im Kern (beim Start, bei `tasksViewChange` und beim Löschen der Liste). Die Zahl am Knopf zählt immer alle Listen.
  - **Fokus:** Abhaken, Aufklappen, Filter, Umschalter, „Erledigte“ und das Menü einer Liste nehmen dem Terminal mit der Maus den Fokus nicht; das Menü gibt ihn nach dem Schliessen dorthin zurück, wo er war. Erst ein Klick in ein Feld der aufgeklappten Aufgabe holt ihn. In diesen Feldern gehören die Tasten dem Feld, auch `Ctrl+C` und `Ctrl+V` (die versteckte Textarea von xterm.js zählt dabei nicht als Feld).
  - **Aufgeklappt:** Der Titel der Zeile ist ein Knopf (`aria-expanded`), ein Klick irgendwo auf die Zeile ausser auf den Kreis und in die Angaben klappt auf und zu. Die Angaben stehen unter der Zeile über alle Spalten ab dem Titel. Titel und Notiz gelten beim Verlassen des Felds (der Titel auch mit Enter), Termin und Frist beim Verlassen von Datum und Uhrzeit oder mit Enter, Escape nimmt die Eingabe zurück; Liste und „Entfernen“ gelten sofort. So springt eine Aufgabe nicht mitten im Tippen in eine andere Gruppe. Ohne Datum ist die Uhrzeit gesperrt. Was Claude inzwischen ändert, erscheint in einem Feld, solange man nicht darin tippt.
  - **Aufgeklappte Aufgabe und Scroll-Lage** hält App.tsx (`useTasksOverview`), weil die Übersicht beim Tab-Wechsel verschwindet; beides bleibt über einen Tab-Wechsel. `show(taskId)` klappt eine Aufgabe von aussen auf und bringt sie in den sichtbaren Bereich, sobald die Übersicht sie zeigt (für „Aufgabe zeigen“, Ticket 47).
  - **Nach Liste:** Die Zeilen lassen die Liste weg, sie steht im Kopf. Der Kopf zeigt Punkt, Name, die Zahl der offenen Aufgaben und den Knopf für das Menü; ein Doppelklick auf den Namen benennt um. Ohne Listen zeigt auch „Nach Liste“ den Hinweis der leeren Übersicht.
  - **Erledigte:** Die erledigte Zeile zeigt statt Termin und Frist den Tag der Erledigung („erledigt heute“, „erledigt Mo 30.11.“, in einem anderen Jahr mit Jahr); auch sie lässt sich aufklappen, mit „Erledigt am“.
  - **Löschen:** Der Hinweis `taskDeleted` heisst „‚Installer testen‘ gelöscht“ (ein langer Titel bricht auf zwei Zeilen um) und hat den Knopf „Rückgängig“; die Karte selbst ist nicht anklickbar, damit nichts aus Versehen zurückkommt. Er hat den Countdown von „fertig“ mit 8 Sekunden (gezählt bei sichtbarem Fenster, angehalten mit der Maus darauf) und steht unabhängig von „Hinweise im Fenster“. Jede gelöschte Aufgabe hat ihren eigenen Hinweis. Solange er steht, hält der Kern den ganzen Stand der Aufgabe; danach oder nach `×` ist sie endgültig weg.
  - **Listen:** Die Rückfrage zum Löschen einer Liste lautet „Liste ‚Post‘ mit 4 Aufgaben löschen?“ (mit 1: „mit 1 Aufgabe“), darunter „Gelöscht werden die Liste und alle ihre Aufgaben, offene und erledigte. Das lässt sich nicht rückgängig machen.“; den Fokus hat „Abbrechen“. Beim Umbenennen bleibt ein vergebener Name nach Enter mit der Meldung im Feld stehen; Escape, ein leerer Name oder ein Klick daneben mit vergebenem Namen lassen den alten. Die Farben heissen im Menü Blau, Grün, Gelb, Rot, Violett, Türkis, Pink und Grau.
- **Umsetzung (Ticket 51, mehrere Termine):**
  - **Zeile:** In der Spalte des Termins stehen eine Glocke (`BellIcon`) und der Text des massgeblichen Termins (`terminText`), dahinter gedämpft „+N“ (`.task-more`, `--text-faint`, 12 px, auf der Grundlinie des Termins) für die übrigen nicht quittierten (`moreTermine`). Ein Termin heute ohne Uhrzeit heisst „heute“ („heute +1“). In der Spalte der Frist stehen ein Fähnchen (`FlagIcon`) und ihr Text. Beide Symbole sind gedämpft (`--text-faint`), das Fähnchen einer Frist heute oder vorbei in deren Farbe. Die Spalten bleiben untereinander (Subgrid aus Ticket 45).
  - **Tooltips** (`title`, `terminTooltip` und `fristTooltip` in `tasksOverview.ts`): Auf dem Termin, wann THub erinnert, mit allen Terminen: „Erinnerung am Fr 04.12.“, „Erinnerung heute um 14:00“, mehrere „Erinnerungen am Mo 07.12. und am Mi 09.12. um 09:00“; mehrere am selben Tag nennen den Tag einmal („Erinnerungen heute und um 14:00“, „Erinnerungen am Mo 07.12. um 08:00 und um 14:00“); in einem anderen Jahr mit Jahr. Auf der Frist „Frist: erledigt sein bis Fr 11.12.“ (mit Uhrzeit „… bis Fr 11.12. um 17:00“, heute „… bis heute“), überfällig „Frist vorbei: sollte bis Mo 30.11. erledigt sein“. Ohne Termin bzw. Frist keiner.
  - **Aufgeklappt:** Die Beschriftung heisst „Termine“, mit höchstens einem Termin „Termin“. Jeder Termin ist eine Zeile mit Datum, Uhrzeit und „Entfernen“ wie das Feld der Frist; mit mehreren heissen die Felder „Termin 1, Datum“, „Termin 2, Uhrzeit“ usw. Ohne Termin steht eine leere Zeile da, wie bisher. „+ Termin“ steht unter den Zeilen (wie „Entfernen“ gestaltet), fügt eine leere Zeile an und setzt den Fokus in ihr Datum; eine Zeile ohne Datum fällt beim Verlassen ohne Änderung weg. Ohne Termin (die leere Zeile steht schon da), solange eine leere Zeile offen ist, und ab 10 Terminen fehlt der Knopf. „Entfernen“ (bei Terminen und Frist) nimmt mit der Maus den Fokus nicht, wie das Symbol zum Löschen: Sonst verliesse ihn beim Drücken eine offene leere Zeile, sie verschwände, alles darunter rückte rund 8 px hoch, und das Loslassen träfe „Entfernen“ der Frist nicht mehr (in der Test-App im unteren Drittel des Knopfs). Welche Zeilen das Feld zeigt und welche Liste eine Änderung schickt, rechnen `termineRows` und `changedTermine` (`src/renderer/tasks/termineRows.ts`).
  - **Gelten:** Jede Änderung einer Zeile schickt die ganze neue Liste (`taskUpdate` mit `termine`); ein geleertes Datum entfernt den Termin. Escape, Fokus und Gelten beim Verlassen wie bei Termin und Frist bisher. Gilt eine Änderung mit Enter, bleibt der Fokus im Datum der Zeile des neuen Werts, auch wenn sie dabei an eine andere Stelle rückt.
  - **Gedämpft** (`.task-date.past`, Schrift `--text-faint`) sind Termine, deren Erinnerung quittiert ist und deren Zeitpunkt vorbei ist; ändern und entfernen lassen sie sich trotzdem. Vergangene Termine bleiben stehen, bis der Nutzer sie entfernt.
- **Einstellungen:** neuer Abschnitt „Aufgaben“ mit „Erinnern ohne Uhrzeit um“ (Uhrzeit, Standard 09:00) und „Mit Windows starten“ (aus). Seit Ticket 56 steht „Mit Windows starten“ im Bereich „Allgemein“. THub startet auch beim Start mit Windows mit sichtbarem Fenster wie sonst.
  - **Umsetzung (Ticket 48):** Der Abschnitt steht als letzter nach „Hinweise“ (`src/renderer/settings/TaskSettings.tsx`). „Erinnern ohne Uhrzeit um“ ist ein Feld für Stunden und Minuten (`input type="time"`) mit der Beschreibung „Für Termine und Fristen ohne Uhrzeit und für „Morgen früh“.“ Es gilt beim Verlassen des Felds oder mit Enter, nicht beim Tippen, damit eine halb eingegebene Zeit („07:00“ auf dem Weg zu „07:30“) keine Erinnerung auslöst; eine unvollständige oder ungültige Eingabe gilt nicht, dann steht wieder die bisherige Zeit da. „Fertig“ und ein Klick neben den Dialog übernehmen eine getippte Zeit; Escape schliesst wie überall den Dialog und nimmt sie zurück (in der Test-App galt sie zuerst, weil das Feld beim Schliessen den Fokus verliert). Mit dem neuen Abschnitt passte der Dialog in einem Fenster von 770 px Höhe nicht mehr; ist das Fenster zu niedrig, scrollt deshalb der Inhalt der Einstellungen, Titel und „Fertig“ bleiben sichtbar. „Mit Windows starten“ ist ein Schalter wie „Hinweise im Fenster“, mit der Beschreibung „THub startet nach der Anmeldung, damit Erinnerungen auch nach einem Neustart des Rechners kommen. Erinnert wird nur, solange THub läuft.“
  - **Im Kern:** `Settings.openAtLogin` (Standard `false`, tolerant gelesen ohne neue Schema-Version). `updateSettings` übergeht eine ungültige `reminderTime` und ein `openAtLogin`, das kein Wahrheitswert ist (`usableSettingsPatch`), statt auf den Standard zurückzusetzen; der Rest der Änderung gilt. Eine neue `reminderTime` bewertet die Erinnerungen sofort neu (Ticket 47) und meldet `tasks`, eine Änderung von `openAtLogin` geht an den Port Autostart.

#### Kurzmeldung „Aufgabe erfasst“

Ticket 50, User Stories 90 bis 96. Legt Claude über `aufgabe_erfassen` eine Aufgabe neu an, zeigt die Oberfläche oben rechts eine Kurzmeldung.

- **Auslöser:** jede Aufgabe, die `aufgabe_erfassen` neu anlegt, gleich aus welchem Tab, auch aus dem Claude des Aufgaben-Tabs. Keine Kurzmeldung gibt es für abgelehnte Aufrufe (ähnlicher Listenname, ungültiges Datum, fehlender Titel), für `aufgabe_aendern` und `aufgabe_erledigen`, für die Befehle der Übersicht und für eine Aufgabe, die „Rückgängig“ nach dem Löschen zurückholt.
- **Weg:** ein eigenes Ereignis `taskCaptured`, nicht der Stapel der Hinweise unten rechts, weil die Kurzmeldung einen anderen Ort und eine andere Lebensdauer hat. Welche stehen und wie lange, führt die Oberfläche selbst.
- **Immer:** unabhängig von „Hinweise im Fenster“, auch im Aufgaben-Tab; eine eigene Einstellung gibt es nicht. Keine Windows-Benachrichtigung.
- **Lage:** oben rechts unter der Titelleiste, mit dem Abstand der Hinweise unten rechts zum Rand (`--toast-edge`) zur Titelleiste und zum rechten Fensterrand. Sie verdeckt weder die Knöpfe der Titelleiste noch Menüs, die aus der Tab-Leiste aufgehen: Ihre Stapelebene liegt über den Hinweisen unten rechts und unter Menüs, Dialogen und dem Tooltip.
- **Inhalt:**
  - „Aufgabe erfasst · <Liste>“ mit dem farbigen Punkt der Liste, bei einer neuen Liste „Aufgabe erfasst · neue Liste <Liste>“; davor der Haken im Kreis wie am Knopf „Aufgaben“;
  - der Titel einzeilig, zu lang mit „…“, ganz im Tooltip;
  - Termin mit einer Glocke und Frist mit einem Fähnchen davor wie in der Übersicht, mit den Texten der gemeinsamen Zeitleiste („Do 03.12. 09:00“, „bis Fr 04.12.“); mit mehreren Terminen der massgebliche und „+N“ wie in der Übersicht („Mo 07.12. +1“, Ticket 51). Passen beide nicht nebeneinander (etwa mit Jahr und Uhrzeit), rückt die Frist in eine zweite Zeile; ein Text, der allein nicht passt, endet mit „…“. Ohne beides entfällt die Zeile;
  - die Knöpfe „Rückgängig“ und `×` (beim Überfahren, wie bei den Hinweisen).
- **Lebensdauer:** 5 Sekunden mit der Linie des Countdowns wie bei „fertig“. Der Countdown läuft nur, solange THub sichtbar ist (Ticket 33), und hält an, solange die Maus über einer Kurzmeldung steht.
- **Mehrere:** Sie stapeln sich nach unten, die neueste oben, höchstens drei Karten. Bei mehr steht darunter eine Zeile „+1 weitere Aufgabe erfasst“ bzw. „+2 weitere Aufgaben erfasst“; ein Klick darauf öffnet den Aufgaben-Tab und nimmt die Zeile weg.
- **Klick** auf die Karte: öffnet den Aufgaben-Tab und klappt die Aufgabe auf, wie „Aufgabe zeigen“ (Ticket 47) samt Aufheben eines Filters, der sie verbirgt. Die Kurzmeldung verschwindet.
- **„Rückgängig“:** löscht die Aufgabe über den bestehenden Befehl `taskDelete`; unten rechts erscheint der Hinweis „„Installer testen“ gelöscht“ mit „Rückgängig“ (Ticket 46). Die Kurzmeldung verschwindet.
- **Fokus:** Weder die Karte noch ihre Knöpfe nehmen dem Terminal den Fokus. Öffnet ein Klick den Aufgaben-Tab, bekommt wie bei jedem Tab-Wechsel dessen Terminal den Fokus.
- **Aussehen:** hell und dunkel nach den bestehenden Design-Variablen, kleiner und ruhiger als die Hinweise unten rechts: 296 statt 320 px breit, kleinere Schrift, sie rückt beim Überfahren nicht; sie gleitet von oben herein und nach rechts hinaus.
- **Umsetzung (Ticket 50):**
  - **Countdown in der Oberfläche:** `useTaskCaptured` (`src/renderer/toasts/TaskCapturedNotes.tsx`) führt die Kurzmeldungen mit einem Zeitgeber zur nächsten, die abläuft; die Rechnung steht als reine Funktionen in `taskCaptured.ts`. Gezählt wird nur, solange die Seite sichtbar ist (`document.visibilityState`). Steht die Maus auf einer Kurzmeldung, halten alle an, nicht nur diese: Sonst liefe eine darüber ab, und die unter der Maus rückte nach. Verschwindet die Karte unter der Maus, gilt das Halten nur, solange die Spalte noch `:hover` ist.
  - **Was mehr als drei sind,** zählt in „+N weitere“ mit eigenem Countdown; weil sie älter sind, laufen sie vor den Karten ab. Wird eine Karte weggenommen, rückt die nächste nach.
  - **Heutiger Stand:** Die Kurzmeldung zeigt Titel, Liste, Termin und Frist ihrer Aufgabe aus dem Stand der Oberfläche, falls Claude sie gleich danach ändert; ob die Liste neu war, bleibt vom Erfassen. Gibt es die Aufgabe nicht mehr (gelöscht, mit ihrer Liste weg), gleitet die Karte hinaus.
  - **Heute ohne Uhrzeit:** Ein Termin heute ohne Uhrzeit heisst „heute“, in der Kurzmeldung wie in der Zeile der Übersicht. Die Texte liefert `taskDateTexts` aus `src/shared/timeline.ts`, dieselbe Rechnung wie in der Zeitleiste.
  - **Schreiben gescheitert:** Die Kurzmeldung kommt auch, wenn danach das Schreiben von `aufgaben.json` scheitert; die Aufgabe steht dann in der Übersicht, und Claude erfährt den Fehler.

**Präzisierungen aus der Umsetzung (Ticket 73, Erinnerungen oben rechts; User Story 34):**

- **Wo was steht:** Die Erinnerungen (`reminder`, auch zur Frist, und `reminderBatch`, auch „verpasst“) stehen in einer Spalte oben rechts unter der Titelleiste, gemeinsam mit den Kurzmeldungen „Aufgabe erfasst“: oben die Erinnerungen in der Reihenfolge ihres Erscheinens (eine neue unter den bisherigen, damit eine Erinnerung unter der Maus an ihrem Platz bleibt), darunter die Kurzmeldungen nach ihren Regeln (die neueste oben, höchstens drei und „+N weitere“). Stünden die Erinnerungen darunter, rutschten ihre Knöpfe bei jeder neuen oder verschwindenden Kurzmeldung. Unten rechts bleiben die Hinweise von Claude (auch die anderer Rechner), die Fehler und „gelöscht“. Die Aufteilung ist eine reine Funktion der Oberfläche (`placeToasts` in `src/renderer/toasts/toastPlaces.ts`); Kern und Erinnerungslogik sind unverändert.
- **Spalte oben** (`TopColumn.tsx`, `.top-column`): Ihre Karten stehen wie bisher die Kurzmeldung `--toast-edge` unter der Titelleiste und vom rechten Rand; Erinnerungen sind 320 px breit wie die Hinweise unten, die Kurzmeldungen 296 px, rechtsbündig darunter, 10 px Abstand zwischen den Gruppen. Stapelebene 45 wie bisher die Kurzmeldung: über den Hinweisen unten (40), unter Menüs (50), Dialogen (60) und Tooltip (70). Nichts weicht oben aus; die Karten verdecken die obersten Zeilen rechts im Terminal. Eine Erinnerung gleitet von oben herein wie die Kurzmeldung (`capture-in`) und nach rechts hinaus; mit reduzierter Bewegung ohne Gleiten. Ihre Befehle gehen an den eigenen Rechner, auch wenn das Fenster einen anderen zeigt („Öffnen“ schaltet zurück).
- **Kein Überdecken** (`shareHeight` in `stackPlacement.ts`): Der Stapel unten behält sein Band (Ticket 32 und 35); geteilt wird der Platz zwischen der ersten Karte oben und der Unterkante des Stapels unten. Passen beide, bekommt jeder, was er braucht, und der Bereich des Stapels beginnt trotzdem erst unter der Spalte (10 px Abstand, dann sein Rand), damit ein neuer Hinweis unten nie in die Spalte hineinwächst. Sonst bekommt jeder mindestens die Hälfte, solange er sie braucht, und was einer weniger braucht, bekommt der andere. Begründung: Erinnerungen (stehen bis zur Reaktion) und Hinweise von Claude („wartet“) sind beide wichtig; keiner soll den anderen ganz verdrängen. Wer nicht ganz Platz hat, scrollt in sich (Mausrad, ohne Balken); die Spalte oben bekommt dafür `max-height` und `data-scroll` und schneidet nur dann ab (sonst ist sie so hoch wie ihre Karten, mit ganzen Schatten). Ohne Hinweise unten reicht sie bis `--toast-edge` über den Fensterrand bzw. den Verbrauchsbalken.
- **Zeitpunkt:** `useStackPlacement` hält beide Orte (in `App.tsx`, weil er beide kennt) und rechnet sofort, noch vor dem nächsten Bild, wenn sich die Höhe der Spalte oben ändert; sonst stünde eine neue Erinnerung für ein Bild über dem Stapel. Die Grenze gilt sofort und ohne Übergang. Die Spalte endet immer über der Oberkante, die der Stapel gerade wirklich hat: Hält die Maus ihn an seinem Platz (Ticket 32) und rückten seine Karten mit der Grenze, oder gleitet er gerade nach unten, bekommt sie vorerst nur den Platz darüber.
- **„Später ▾“** öffnet sein Menü unter dem Knopf, ganz im Fenster (bestehende Regel in `Menu.tsx`). In der Test-App ging es auch im kleinsten Fenster (360 px) unter dem Knopf auf.
- **Nacharbeit nach dem Review:**
  - **Verborgene Karten:** Ist die Spalte begrenzt, nennt ein Zeichen am unteren Rand des sichtbaren Teils, wie viele Karten ganz oder teilweise verborgen sind („2 weitere unten“, `.top-more`, klebt mit `position: sticky` und nimmt keinen Platz); ein Klick scrollt ans Ende. Von selbst scrollt die Spalte nicht, auch nicht für eine neue Karte: Sonst rückten die Erinnerungen weg, auch eine unter der Maus.
  - **Messen:** Das Terminal meldet `useStackPlacement` nur an, solange unten eine Karte steht; die Spalte oben folgt der Fenstergrösse und ihren eigenen Änderungen.
  - **Halten:** Kommt oder geht eine Erinnerung, prüft `CaptureHold` an der letzten Stelle der Maus, ob dort noch eine Kurzmeldung liegt, statt sich auf `:hover` zu verlassen.
  - **Kurzes Band:** Der Stapel reicht nie tiefer als sein Band; ist es kürzer als der Platz bis zur ersten Karte oben, bleibt er leer, und die Spalte endet notfalls schon in ihrem Rand oben.

### Gemeinsame Regel: Zeitleiste

Eine reine Funktion bekommt Aufgaben, `reminderTime` und „jetzt“. Sie liefert die Gruppen, die Reihenfolge darin, die Zahl für den Knopf und die Texte für Termin und Frist:

- **Massgeblicher Termin** (Ticket 51): der früheste Termin, dessen Erinnerung nicht quittiert ist; sind alle quittiert, der späteste. Früh und spät nach dem Zeitpunkt (ohne Uhrzeit zählt `reminderTime`), bei Gleichstand nach der gespeicherten Reihenfolge. Mit einem einzigen Termin ist es dieser, wie vor Ticket 51.
- **Ordnungswert:** der frühere Zeitpunkt von massgeblichem Termin und Frist (ohne Uhrzeit zählt `reminderTime`); ist nur einer gesetzt, dieser. Ohne beides gehört die Aufgabe zu „Ohne Termin“. Eine Frist heute zieht die Aufgabe also nach „Heute“, auch wenn „Später“ den Termin auf morgen gesetzt hat (Entscheidung des Nutzers vom 2026-12-01). Beispiel mit Terminen Mo und Mi: Nach dem Quittieren am Montag steht die Aufgabe am Dienstag unter „Morgen“.
- **Überfällig:** Die Frist ist vorbei. Mit Uhrzeit heisst das ab diesem Zeitpunkt, ohne Uhrzeit ab dem Tag nach der Frist.
- **Heute:** nicht überfällig, und der Ordnungswert liegt heute oder früher.
- **Morgen:** Der Ordnungswert ist morgen.
- **Diese Woche:** nach morgen bis einschliesslich Sonntag dieser Woche (Woche Montag bis Sonntag).
- **Später:** danach.
- **Reihenfolge:** nach dem Ordnungswert, dann nach Erfassung.
- **Texte:**
  - Je Wert: Liegt er heute, steht nur die Uhrzeit da; ohne Uhrzeit beim Termin „heute“, bei der Frist „bis heute“. (Bis zur Glocke vor dem Termin stand beim Termin nichts, die Gruppe „Heute“ sagte es; neben der Glocke braucht er einen Text.)
  - Liegt er an einem anderen Tag, auch an einem früheren, stehen Wochentag und Datum da („Mo 30.11.“, „Mi 02.12.“), mit Uhrzeit, falls gesetzt. So zeigt ein liegengebliebener Termin unter „Heute“ sein altes Datum.
  - In einem anderen Jahr mit Jahr („Mi 02.12.2027“).
  - Ticket 51: Der Text des Termins (`terminText`) ist der des massgeblichen Termins. Dazu `moreTermine` (Zahl der übrigen nicht quittierten Termine, für „+N“) und `termin` (der massgebliche Wert). Den Tooltip mit allen Terminen rechnet die Oberfläche selbst (`terminTooltip`). `taskDateTexts(task, reminderTime, now)` liefert dieselben Texte für die Kurzmeldung; ohne `acknowledged` gilt keiner als quittiert.
- **Zahl** = Überfällig + Heute.

### IPC

- `WorkspaceSnapshot` bekommt die Aufgaben als `tasks` (`TasksSnapshot`: `lists`, `tasks`, `reminderTime`, `view` mit der Ansicht aus `tasksView`, ohne die gemerkte Claude-Session). Ein neues `WorkspaceEvent` `tasks` meldet jede Änderung als neuen Stand: Änderungen der Aufgaben, auch durch Claude, der Ansicht und von `reminderTime`. Ein Werkzeug, das nur liest, meldet nichts. Die Mengen sind klein, ein ganzer Stand ist einfacher als Einzelmeldungen.
- Den Aufgaben-Tab erkennt die Oberfläche an `TabSnapshot.special` (`"tasks"`).
- Neue `WorkspaceCommand`:
  - `openTasks`;
  - `taskUpdate` (Titel, Notiz, Termin, Frist, Liste);
  - `taskSetDone`;
  - `taskDelete` und `taskRestore` (Rückgängig mit dem gelöschten Stand);
  - `listRename`, `listRecolor` und `listDelete`;
  - `reminderAction` (`done`, `later` mit Wahl, `open`, `dismiss`);
  - `tasksViewChange` mit einem Teil der Ansicht (`patch`); der Kern übernimmt nur brauchbare Felder und begrenzt die Breite.
- Den Klick auf eine Windows-Benachrichtigung meldet der Port Benachrichtigungen an den Kern. Der Kern holt das Fenster über den Port „Fenster nach vorne“ und schickt der Oberfläche ein Ereignis „Aufgabe zeigen“.
- **Umsetzung (Ticket 47):**
  - `ToastKind` `reminder` (`taskId`, `title`, `list` mit `name` und `color`, `reminder`: `termin` oder `frist`) und `reminderBatch` (`count`, `titles`, `missed`), beide ohne Tab und ohne Countdown.
  - `reminderAction` trägt `toastId`, `action` (`done`, `later`, `open`, `dismiss`) und bei `later` die Zeit in `later` (`hour`, `threeHours`, `tomorrow`, `monday`). Ein Sammelhinweis kennt nur `open` und `dismiss`; unbrauchbare Werte und ein Hinweis, der nicht mehr steht, ändern nichts.
  - „Aufgabe zeigen“ ist das Ereignis `{ type: 'showTask', taskId }`; beim Sammelhinweis kommt es nicht, dann öffnet der Kern nur den Aufgaben-Tab.
  - Ports: `Notifications.show(content, clicked)` liefert eine Funktion zum Schliessen; `AppWindow.bringToFront()`. Im Betrieb `src/main/notifications.ts` (Electron `Notification` hineingereicht, App-Kennung über `setAppId`) und `bringWindowToFront` in `main.ts`.
- **Umsetzung (Ticket 46):**
  - `TasksSnapshot` hat zusätzlich `generalListId`: die Liste mit dem Aufgaben-Ordner („Allgemein“, auch umbenannt) oder `null`.
  - `taskUpdate` trägt `taskId` und `change` (`TaskEdit`: `title`, `note`, `termin`, `frist`, `listId`, jedes Feld freiwillig). Ist ein Wert unbrauchbar (leerer Titel, ungültiges Datum, unbekannte Liste), ändert sich gar nichts. `acknowledged` bleibt unverändert.
  - `taskDelete` trägt `taskId`; der Kern löscht sofort und zeigt den Hinweis `taskDeleted` (`taskId`, `title`, `countdown`). `taskRestore` trägt nur `taskId`: Den gelöschten Stand hält der Kern im Hinweis, solange er steht, nicht die Oberfläche.
  - `listRename` (`listId`, `name`), `listRecolor` (`listId`, `color`), `listDelete` (`listId`). Gespeichert wird bei allen Befehlen der Übersicht entprellt; jede Änderung meldet `tasks`, ein Befehl ohne Wirkung nichts.
- **Umsetzung (Ticket 50):**
  - Ereignis `{ type: 'taskCaptured', capture }` mit `TaskCapture` (`taskId`, `title`, `list` mit `name` und `color`, `listCreated`, `termin`, `frist`), so wie die Aufgabe beim Erfassen war. Es kommt nach dem Ereignis `tasks`, das die Aufgabe schon enthält. Den Auslöser liefert `callTaskTool` (`captured`), der Workspace-Kern meldet es in `claudeToolCall`.
  - Befehl `{ type: 'showTask', taskId }`: Klick auf die Kurzmeldung. Der Kern zeigt die Aufgabe wie „Aufgabe zeigen“ (Aufgaben-Tab, Filter, „Erledigte“) und antwortet mit dem Ereignis `showTask`; für eine Aufgabe, die es nicht mehr gibt, nur mit dem Aufgaben-Tab.
- **Umsetzung (Ticket 51):**
  - `Task.termine` (Liste) statt `termin`, `TaskAcknowledged.termine` statt `termin`; `TasksSnapshot` trägt sie so.
  - `TaskEdit.termine` ist die vollständige neue Liste (`[]` entfernt alle); `termin` gibt es nicht mehr. Der Kern lehnt die ganze Änderung ab, wenn `termine` keine Liste gültiger Daten ist oder mehr als 10 verschiedene enthält und mehr als bisher.
  - `TaskCapture.termine` statt `termin`.

## Testentscheidungen

### Was einen guten Test ausmacht

Wie in THub 2: Getestet wird äusseres Verhalten an den bestehenden Teststellen, nicht der innere Aufbau.

- Ein Test schickt Befehle oder HTTP-Anfragen hinein, stellt die Uhr und prüft, was herauskommt: Antworten, Ereignisse, Hinweise, Benachrichtigungen, gespeicherter Stand.
- Kein Test greift auf innere Felder des Aufgaben-Kerns zu.
- Ein Neustart ist ein neuer Kern auf denselben gespeicherten Daten.

### Teststelle 1: Workspace-Kern mit der echten lokalen Schnittstelle

`test/workspace/`, mit den nachgemachten Ports aus `test/support/`. Dazu kommen ein Aufgaben-Speicher im Arbeitsspeicher, ein aufzeichnender Port Benachrichtigungen (gezeigte und geschlossene Benachrichtigungen, Klick einspeisbar) und ein aufzeichnender Port Autostart. Die MCP-Aufrufe gehen als echte HTTP-Anfragen an `/mcp`, mit Token und Tab, wie die Hook-Tests.

- **Protokoll:**
  - `initialize` mit `instructions` und der Protokollversion, `tools/list` ohne Löschen;
  - Fehler für unbekannte Methoden (auch `server/discover`), 403 ohne Token, 405 für `GET`.
- **Erfassen und Listen-Zuordnung:**
  - Tab im Repository und im Unterordner davon, Tab ohne Repository;
  - Worktree mit `.git`-Datei;
  - Benutzerordner, Laufwerkswurzel, Aufgaben-Tab und unbekannter Tab → „Allgemein“;
  - genannte Liste, neue freie Liste, ähnlicher Name mit Ablehnung und `neueListe`;
  - freie Liste, die später einen Ordner bekommt;
  - gleicher Ordnername in zwei Repositories;
  - gelöschte Projekt-Liste entsteht neu.
- **Werkzeuge:**
  - Ändern, Entfernen von Termin und Frist, Erledigen und Wiederöffnen;
  - Auflisten im Projekt-Tab und mit `alle`;
  - ungültige Daten;
  - die Zeile „Jetzt:“ in jeder Antwort;
  - Texte mit Wochentag.
- **Erinnerungen mit steuerbarer Uhr:**
  - Termin mit und ohne Uhrzeit (09:00 und eine geänderte `reminderTime`);
  - Frist-Erinnerung zusätzlich, nur eine bei gleichem Zeitpunkt;
  - keine für Erledigtes;
  - neuer Termin macht die Erinnerung wieder scharf;
  - Quittieren über jede Reaktion samt Schliessen der Benachrichtigung;
  - „Später“ mit allen vier Zeiten (auch an einem Montag und über einen Monatswechsel);
  - drei einzeln, vier gebündelt, Sammelhinweis zählt hoch;
  - verpasste nach einem Neustart einzeln und gesammelt, unquittierte kommen nach einem Neustart wieder;
  - Erinnerungen bei ausgeschalteten „Hinweisen im Fenster“;
  - Uhr springt vorwärts (Ruhezustand).
- **Befehle der Oberfläche:**
  - von Hand ändern, abhaken, löschen und Rückgängig (gleiche Kennung, gleicher Zustand der Erinnerung);
  - Liste umbenennen (doppelter Name abgelehnt), umfärben, löschen samt Aufgaben.
- **Aufgaben-Tab:**
  - höchstens einer, Start im Aufgaben-Ordner mit Claude über den Starter;
  - Fortsetzen nach Schliessen und Neustart;
  - nicht in „Zuletzt geschlossen“, nicht gruppierbar, Schliessen ohne Rückfrage.
- **Speichern:**
  - eigene Datei, sofortiges Speichern bei Änderungen durch Claude;
  - beschädigte Datei beiseitegelegt samt Fehler-Hinweis;
  - `state.json` mit den neuen Feldern auch für den Leser der älteren Version.
- **Einstellungen:** `reminderTime`, `openAtLogin` an den Port Autostart.
- **Hook-Dateien und Starter-Vertrag:**
  - `permissions.allow` in beiden Hook-Dateien;
  - `claude-mcp.json` mit den Platzhaltern;
  - `/claude/launch` nennt deren Pfad, aber nicht, wenn eine verwaltete `managed-mcp.json` vorliegt.
- **Mehrere Termine (Ticket 51):**
  - Schema: Version 1 mit und ohne Termin, mit quittiertem und überholtem `acknowledged.termin`; Version 2 mit Doppelten, ungültigen Einträgen und falscher Reihenfolge; geschrieben wird Version 2;
  - Erinnerungen: zwei Termine zu ihren Zeiten, ein weiterer Termin bei stehender Erinnerung, verpasste nach einem Neustart, Entfernen und Hinzufügen bei stehender Erinnerung, ein entfernter und wieder gesetzter Termin, „Später“ und „Erledigt“;
  - Werkzeuge: `termine` mit 0, 1, 3, Doppelten und 11, das alte `termin`, Ändern mit der ganzen Liste, `[]` und `null`, Antworten und Auflisten, `bis` nach dem massgeblichen Termin; die Anleitung unter 4096 Zeichen.
- **Kurzmeldung (Ticket 50):**
  - `aufgabe_erfassen` ergibt genau ein Ereignis `taskCaptured` mit Titel, Liste, Termin, Frist und neuer Liste, nach `tasks`;
  - aus einem Projekt-Tab und aus dem Aufgaben-Tab je eines, auch ohne „Hinweise im Fenster“, ohne Hinweis und Windows-Benachrichtigung;
  - keines bei abgelehnten Aufrufen, `aufgabe_aendern`, `aufgabe_erledigen`, den lesenden Werkzeugen und den Befehlen der Übersicht samt `taskRestore`;
  - `showTask` öffnet den Aufgaben-Tab, hebt einen Filter auf und meldet `showTask`.

**Vorbild:** die Tests der Hooks und des Verbrauchsbalkens (echte HTTP-Anfragen, Uhr, Neustart, Leser der älteren Version).

### Teststelle 1: reine Logik der Oberfläche

`test/renderer/`, ohne DOM, wie `usageItems.test.ts`.

- **Zeitleiste:**
  - jede Gruppe, die Grenzen Mitternacht und Sonntag;
  - Frist mit und ohne Uhrzeit (überfällig ab wann);
  - vergangener Termin unter „Heute“ mit altem Datum;
  - Reihenfolge mit `reminderTime`;
  - Jahreswechsel, Texte, Zahl und rote Zahl.
- Gruppen nach Liste, Filter und Erledigte.
- Einträge von Palette und Tastenkürzel (`Ctrl+Shift+A` auch auf der Schweizer Tastatur), Rechtsklick-Menü des Aufgaben-Tabs ohne Gruppen-Einträge.
- Knopf und Zeilen mit `renderToStaticMarkup`, wie bei Gruppen-Tab und Verbrauchsbalken.
- Kurzmeldung (Ticket 50): Text mit und ohne Termin und Frist, mit neuer Liste und langem Titel; Stapel mit vier Meldungen ergibt drei und „+1 weitere Aufgabe erfasst“; Countdown angehalten und weiter; Lage oben rechts unter der Titelleiste im CSS.
- Mehrere Termine (Ticket 51): massgeblicher Termin (keiner, einer, mehrere, teils und alle quittiert), Ordnungswert mit Frist davor und danach, Gruppenwechsel nach dem Quittieren, `moreTermine`, Zahl am Knopf; Zeile mit „+N“, Glocke, Fähnchen und Tooltips (mehrere, mehrere am selben Tag, überfällige Frist), aufgeklappt mit keinem, einem und mehreren Terminen, gedämpftem vergangenen Termin und ohne „+ Termin“ bei 10; Zeilen und Listen des Felds der Termine als reine Funktionen (`termineRows`, `changedTermine`); Kurzmeldung mit „+N“ und mit Termin und Frist samt Jahr und Uhrzeit (Frist in zweiter Zeile, CSS).

### Teststelle 2: echte Shells

`npm run test:shells`:

- Der Starter ergänzt `--mcp-config` in allen Fällen (neu, mit Kennung, Fortsetzen), auch neben einem eigenen `--settings` und `--mcp-config` des Nutzers.
- Er reicht alles andere unverändert durch. Ohne THub ergänzt er nichts.

### Teststelle 1, Hauptprozess

`test/main/`: Port Benachrichtigungen und Port Autostart mit nachgemachtem Electron. Geprüft werden Testmodus (nur Ausgabe), Schliessen und Klick-Meldung sowie `setAppUserModelId`.

### Nicht automatisch getestet

- Ob Claude die Regel „künftige Aufgabe ja, Arbeitsauftrag nein“ im Alltag gut einhält und relative Daten richtig auflöst: Vorprüfung mit echtem Claude im Spike, danach Abnahme von Hand.
- Aussehen und Klick der echten Windows-Benachrichtigung, Verhalten bei „Nicht stören“, der echte Autostart nach einer Anmeldung: Abnahme von Hand (Agenten erzeugen beides nie, siehe Testmodus).
- Die Rückfrage von Claude zum Vertrauen in den Aufgaben-Ordner beim allerersten Start.
- Ziehen der Trennlinie und Bedienung der Übersicht mit der Maus: Prüfung der echten App über CDP im Testmodus, Rest in der Abnahme.

## Ausserhalb des Umfangs

- Wiederkehrende Aufgaben („jeden Montag“); auch mit mehreren Terminen (Ticket 51) bleibt jede Aufgabe einmalig.
- Mehrere Fristen und Erinnerungen relativ zur Frist („zwei Tage vorher“).
- Zusammenführen von Aufgaben, die vor Ticket 51 wegen zweier Termine doppelt angelegt wurden.
- Priorität, Unteraufgaben, Fortschritt, Anhänge.
- Neue Aufgaben oder Listen von Hand anlegen; das geht nur über Claude.
- Löschen durch Claude.
- Knöpfe in der Windows-Benachrichtigung.
- Ein Knopf „Als Aufgabe merken“ an den Hinweisen mit offenen Punkten; beide Funktionen bleiben getrennt.
- Kurzmeldungen für Änderungen durch Claude und für Erinnerungen; Erinnerungen haben ihre eigenen Hinweise (Ticket 47).
- Weiterlaufen im Infobereich nach dem Schliessen; Erinnerungen gibt es nur, solange THub läuft, Verpasstes beim nächsten Start.
- Kalender- oder Kanban-Ansicht.
- Anbindung an Jira, Outlook, Microsoft To Do oder andere Werkzeuge, Abgleich zwischen Rechnern, Export und Import.
- Werkzeuge für Claude-Sessions ausserhalb von THub.
- Teilen von Aufgaben mit anderen Personen.

## Weitere Hinweise

- **Reihenfolge der Umsetzung:**
  1. Vorprüfung (Spike) mit echtem Claude.
  2. Aufgaben-Kern mit Speicher und MCP-Werkzeugen. Ab hier lässt sich über Claude erfassen und abfragen.
  3. Übersicht im Aufgaben-Tab mit Knopf, Kürzel und Bearbeiten von Hand.
  4. Claude-Fenster im Aufgaben-Tab.
  5. Erinnerungen mit Hinweisen und Windows-Benachrichtigung.
  6. Einstellungen und Autostart.

  Die Tickets 41 bis 48 schneiden daraus durchgehende Abschnitte (Kern, Oberfläche, Tests). Abweichend von dieser Reihenfolge kommt die gemeinsame Zeitleiste schon mit dem Aufgaben-Kern (Ticket 42), weil die Werkzeuge nach ihr gruppieren. Der Aufgaben-Tab mit Claude (Ticket 44) kommt vor der Übersicht (Ticket 45), damit es nie einen Aufgaben-Tab ohne Shell gibt. Die Zuordnung zu Projekt-Listen ist ein eigenes Ticket (43).
- **Handbuch und Spezifikation von THub 2 anpassen**, sobald die Funktion umgesetzt ist:
  - Das Handbuch sagt heute „Windows-Benachrichtigungen und Blinken in der Taskleiste gibt es nie“ (Abschnitt „Hinweise im Fenster“), und THub 2 schliesst Windows-Benachrichtigungen und Autostart aus. Beides gilt künftig nur noch für den Claude-Status.
  - Neu im Handbuch: die Aufgaben samt dem Hinweis, dass ein eigenes `--settings` die Freigabe der Werkzeuge aufhebt, dass ein eigener MCP-Server namens `thub` den von THub ersetzt und dass verwaltete Einstellungen die Werkzeuge sperren können (`managed-mcp.json`, `allowedMcpServers`, `deniedMcpServers`, `allowManagedPermissionRulesOnly`).
- **Datum und Zeit:** Alles rechnet in der Zeit dieses Rechners. Ändert sich die Zeitzone, bleiben Termine bei ihrer Uhrzeit (09:00 bleibt 09:00).
- **Deinstallation:** Ein Eintrag „Mit Windows starten“ sollte bei der Deinstallation verschwinden. Ob der Installer das schon tut, klärt das Ticket zu den Einstellungen; sonst bekommt der Deinstaller einen Schritt dafür. Er darf nur bei einer echten Deinstallation wirken, nicht bei einem Update, bei dem electron-builder den alten Deinstaller ebenfalls aufruft.
  - **Befund (Ticket 48):** Der Deinstaller von electron-builder 26.18 (`templates/nsis/uninstaller.nsh`) entfernt Dateien, Verknüpfungen, die App-Kennung, Dateizuordnungen und seine eigenen Schlüssel, aber nichts unter `Run` oder `StartupApproved\Run`. Deshalb bindet `build.nsis.include` in `package.json` das Skript `resources/installer/installer.nsh` ein. Sein Makro `customUnInstall` entfernt in `${ifNot} ${isUpdated}` die Werte „THub“ unter `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` und `HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run` (`DeleteRegValue`; fehlt ein Wert, passiert nichts). Ein neuer Installer ruft den alten Deinstaller mit `--updated` auf (`include/installUtil.nsh`, ausser er selbst läuft mit `--delete-app-data`); dann bleibt der Autostart. Deinstaller von THub 0.5.1 und älter kennen den Schritt nicht; sie liefen aber nie mit einem Autostart-Eintrag.
- **Abnahme von Hand** (Sammlung für die Prüflisten der Tickets):
  - Erfassen aus einem Projekt-Tab, aus der Übersicht und mit genannter Liste;
  - die Rückfrage bei „Bis Montag muss ich noch die Tests anpassen“ mitten in der Arbeit;
  - eine Erinnerung zur vollen Minute mit Windows-Benachrichtigung, Klick darauf bei minimierter THub;
  - „Später → morgen früh“;
  - THub über einen Termin hinweg geschlossen und wieder gestartet;
  - „Mit Windows starten“ nach einer Anmeldung;
  - Erstes Öffnen des Aufgaben-Tabs mit der Vertrauensfrage von Claude.
  - Kurzmeldung „Aufgabe erfasst“ bei einer Aufgabe aus einem Projekt-Tab, Klick darauf, „Rückgängig“ und mehrere Aufgaben in einer Antwort (Ticket 50).
