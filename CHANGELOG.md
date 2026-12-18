# Änderungen

Was sich in jeder Version von THub geändert hat, neueste zuerst. Die Nummern in Klammern verweisen auf die Tickets in [docs/tickets](docs/tickets/README.md). Wie Versionen vergeben werden, steht in [docs/entwicklung.md](docs/entwicklung.md#version-und-installer). Welche Version installiert ist, zeigt THub unten in den Einstellungen.

## 0.14.0 – 2026-12-18

**Neu**

- Sprach-Knopf in Claude-Tabs: Links neben Claudes Eingabe steht ein runder Knopf mit Mikrofon, auch beim Claude im Aufgaben-Tab. Ein Klick startet das Diktat von Claude Code, als hieltest du die Leertaste, ein zweiter beendet es; der Text steht dann in der Eingabe, und Enter schickt ihn ab. Auch jede Taste im Terminal, ein anderer Tab und eine Rückfrage von Claude beenden die Aufnahme, ein Wechsel in ein anderes Programm nicht; nach 10 Minuten ist Schluss. Dafür muss das Diktat in Claude mit `/voice hold` eingeschaltet sein, sonst sagt es ein Hinweis. Wer den Knopf nicht will, schaltet ihn in den Einstellungen unter „Allgemein“ → „Sprach-Knopf in Claude-Tabs“ aus. (81)
- Taste für die Sprachaufnahme: In den Einstellungen unter „Allgemein“ → „Taste für die Aufnahme“ wählst du eine Taste, die die Aufnahme startet und beendet wie ein Klick auf das Mikrofon. Sie wirkt auch, wenn ein anderes Programm vorne oder THub minimiert ist; dann zeigt unten in der Mitte des Bildschirms ein kleines Fenster, dass Claude zuhört. Solange THub läuft, bekommt kein anderes Programm diese Taste; mit „Auch in anderen Programmen“ schaltest du das ab. Neu beendet Enter die Aufnahme und schickt den Text ab, sobald Claude ihn fertig eingesetzt hat, gleich ob sie mit der Taste oder dem Knopf begann. (83)

## 0.13.0 – 2026-12-17

**Neu**

- Export und Import: In den Einstellungen unter „Allgemein“ → „Daten“ und in der Befehlspalette sicherst du mit „Exportieren …“ deine Einstellungen, Tabs mit Gruppen und Farben und deine Aufgaben in eine Datei; Ordner und Namen wählst du im Speichern-Dialog von Windows (vorgeschlagen `THub-Export-<Datum>.json`). „Importieren …“ öffnet den Öffnen-Dialog, prüft die gewählte Datei ganz und fragt mit Zeitpunkt und Version des Exports nach, welche Bereiche sie ersetzen soll. Vorher legt THub eine Sicherung des bisherigen Stands unter `%APPDATA%\THub\sicherungen` an, die sich wie jeder Export wieder importieren lässt; danach startet THub neu, und eine Kurzmeldung nennt die Sicherung. Eine kaputte, fremde oder neuere Datei ändert nichts. Die Datei enthält keine Anmeldungen, Schlüssel, Gespräche, Terminal-Inhalte und nichts von Konten und Fernsteuerung. Gedacht für den Umzug auf einen neuen Rechner; was dabei nicht mitkommt, steht im Handbuch. (82)

## 0.12.0 – 2026-12-16

**Neu**

- Tabs oben oder links: In den Einstellungen unter „Darstellung“ wählst du bei „Tabs“ zwischen „Tab-Leiste oben“ und „Seitenleiste links“, auch in der Befehlspalette („Tabs: Seitenleiste links“ bzw. „Tabs: Tab-Leiste oben“). Der Wechsel wirkt sofort, ohne Neustart; Tabs, Gruppen, Reihenfolge, Farben, der Inhalt der Terminals und der angezeigte Tab bleiben. Die Tab-Leiste ist die von Version 0.10.0 mit Gruppen-Tab und Liste, dazu mit den Neuerungen von 0.11.0: einer feinen Linie am Tab und einer Marke in der Liste in der Farbe des Projekts und Gruppen per Ziehen, auch in der Liste einer Gruppe, wobei ein Abbild des Tabs bzw. Eintrags der Maus folgt. Dazu gehört unten wieder der Verbrauchsbalken mit Konto, Auswahl und Rückfrage, und die Hinweise unten rechts stehen über ihm. Mit der Fernsteuerung zeigt jeder Rechner die Tabs eines anderen in seiner eigenen Wahl. (80)

**Geändert**

- Nach dem Update stehen die Tabs wieder oben in der Tab-Leiste, wie bis Version 0.10.0: Sie ist der Standard. Wer die Seitenleiste behalten will, wählt sie unter „Darstellung“ → „Tabs“ → „Seitenleiste links“; sie kommt mit ihrer bisherigen Breite und den zugeklappten Gruppen zurück. (80)

## 0.11.0 – 2026-12-16

**Neu**

- Eine Farbe pro Projekt: Jeder Tab zeigt mit einem schmalen farbigen Streifen am linken Rand seiner Zeile in der Seitenleiste (siehe unten), zu welchem Projekt er gehört, also zu welchem Git-Repository (sonst zu welchem Ordner), nach derselben Regel wie die Listen der Aufgaben. Tabs desselben Projekts tragen dieselbe Farbe, auch nach einem Neustart; eine zugeklappte Gruppe trägt die Farbe ihres gewählten Tabs, und der Tooltip nennt das Projekt. Die Farbe kommt von selbst aus einer ruhigen Palette von acht Farben, die sich mit keinem Status verwechseln lassen; im Rechtsklick-Menü am Tab („Farbe des Projekts ›“) und in der Befehlspalette lässt sie sich von Hand ändern, für alle Tabs des Projekts. Mit der Fernsteuerung zeigen die Tabs eines anderen Rechners dessen Farben. (75)
- Gruppen per Ziehen: Einen Tab auf einen anderen ziehen und kurz verweilen bildet aus beiden eine Gruppe; der Ziel-Tab ist dann hervorgehoben. Wer zügig umsortiert, bildet nie aus Versehen eine. In einer Gruppe lässt sich die Reihenfolge durch Ziehen ändern, und ein Tab lässt sich aus ihr an eine beliebige Stelle der Seitenleiste ziehen, auch in eine andere Gruppe. Das geht auch beim Steuern eines anderen Rechners. (76)

**Geändert**

- Tabs in einer Seitenleiste: Die Tabs stehen nicht mehr oben in der Titelleiste, sondern links in einer Seitenleiste darunter, untereinander bis zum unteren Rand, jeder mit Symbol, ganzem Namen und einem schmalen Streifen in der Farbe seines Projekts; Status, Ordner und Shell nennt der Tooltip rechts daneben. Gruppen sind Abschnitte mit Kopfzeile und ihren Tabs darunter und lassen sich auf eine Zeile zuklappen; zugeklappt zeigt die Kopfzeile wie bisher der Gruppen-Tab den gewählten Tab, seinen Status und den Punkt für die anderen. Die Liste einer Gruppe als Menü entfällt, „Neues Terminal in der Gruppe“ steht im Menü der Kopfzeile. Ziehen sortiert senkrecht um, bildet mit kurzem Verweilen auf einem Tab eine Gruppe und schiebt Tabs in Gruppen hinein und wieder heraus; dabei folgt ein Abbild der Zeile der Maus, über einem Ziel halb durchsichtig. Den rechten Rand ziehst du zwischen 160 und 400 px breit, der Knopf ganz links in der Titelleiste klappt die Seitenleiste auf Symbolbreite zu; Breite, Zuklappen und zugeklappte Gruppen bleiben über einen Neustart. Aufgaben, Wachhalten, Zahnrad, Umschalter und Freigabe bleiben in der Titelleiste, deren übrige Fläche das Fenster verschiebt. Die Tastenkürzel bleiben; `Ctrl+Tab` und `Ctrl+1` … `Ctrl+9` zählen die Einträge der Seitenleiste, eine Gruppe als ihren gewählten Tab, auch aufgeklappt. Mit der Fernsteuerung zeigt die Seitenleiste die Tabs des anderen Rechners, petrolfarben wie die Titelleiste. (77, 79)
- Der Verbrauchsbalken unten entfällt: In einem Claude-Tab zeigt der Fuss der Seitenleiste ab zwei Konten das Konto mit der Auswahl zum Wechseln, dann Modell und Effort-Level, Session und Woche mit Mini-Balken, Prozent und Zeitpunkt des Resets sowie die Kosten der Session; der Tooltip nennt wie bisher Restzeiten und die anderen Konten. In normalen Terminals steht dort nichts, und das Terminal reicht immer bis unten. Auf Symbolbreite zeigen zwei senkrechte Balken Session und Woche. (77)
- Claude-Tabs haben keinen Scrollbalken mehr, auch der Claude im Aufgaben-Tab und ein Claude-Tab eines anderen Rechners nicht. Der breite, eckige Balken von xterm.js erschien dort beim Überfahren und beim Scrollen, sobald es Verlauf gab. Gescrollt wird wie bisher mit dem Mausrad und mit `Shift+Bild hoch` / `Shift+Bild runter`; normale Terminals behalten den Balken. (58)
- Erinnerungen an Aufgaben erscheinen oben rechts unter der Titelleiste statt unten rechts, dort, wo auch die Kurzmeldung „Aufgabe erfasst“ steht: oben die Erinnerungen in der Reihenfolge ihres Erscheinens, darunter die Kurzmeldungen. So bleibt eine Erinnerung an ihrem Platz, wenn Kurzmeldungen kommen und gehen. Die Hinweise von Claude, Fehler und „gelöscht“ bleiben unten rechts; in einem niedrigen Fenster teilen sich beide die Höhe, ohne sich zu überdecken, und scrollen bei Bedarf; was oben verborgen ist, nennt ein Zeichen („2 weitere unten“). Inhalt, Knöpfe und Windows-Benachrichtigung der Erinnerungen sind unverändert. (73)

## 0.10.0 – 2026-12-15

**Neu**

- Fernsteuerung zwischen Rechnern: THub auf einem Rechner zeigt und steuert die Tabs von THub auf einem anderen, etwa die Claude-Sessions zuhause vom Notebook aus. Ausser THub braucht es keine Software, kein VPN und keinen offenen Port: Beide Rechner verbinden sich nach aussen mit einem kleinen Vermittler in deinem eigenen, kostenlosen Cloudflare-Konto. Die Rechner verschlüsseln alles selbst; der Vermittler reicht nur weiter und kann nichts lesen. Ohne Einrichtung ändert sich nichts. Alles Weitere steht im Handbuch unter „Fernsteuerung“. (59–72)
- Einrichten: In den Einstellungen unter „Fernsteuerung“ legt THub den Vermittler mit einem Schlüssel von Cloudflare an, den es nicht speichert. Bei einem neuen Konto wartet THub, bis Cloudflare die Adresse bereitgestellt hat (bis zu einer halben Stunde), auch über einen Neustart, ohne den Schlüssel noch einmal zu brauchen. (63, 72)
- Koppeln und Freigabe: Ein Rechner, den du steuern willst, schaltet „Dieser Rechner darf gesteuert werden“ ein und koppelt den anderen mit einem Code; beide zeigen eine sechsstellige Prüfzahl zum Vergleichen. Eine Kopplung gilt für eine Richtung. Solange die Freigabe an ist, steht rechts in der Titelleiste ein Symbol dafür. (62, 64)
- Umschalten und steuern: Links in der Titelleiste wechselt der Umschalter zwischen deinem und den gekoppelten Rechnern, auch mit `Ctrl+Shift+R`. Du siehst Tabs, Status und Terminals des anderen Rechners live, tippst, öffnest, benennst und schliesst Tabs dort; die Steuerung liegt immer bei einem Rechner und lässt sich übernehmen und zurückholen. (65, 66, 67)
- Einfügen, Kopieren, Links und „Ordner wählen …“ wirken so, wie du es erwartest: Text kommt aus der Zwischenablage des Rechners, an dem du sitzt, `/copy` landet dort, Links öffnen sich in seinem Browser, Ordner stammen vom gesteuerten Rechner. Hinweise aller Rechner erscheinen in deinem Stapel, mit Punkt am Umschalter. (68, 69)
- Ein freigegebener Rechner bleibt wach (ein Notebook nur am Netzteil); vom anderen Rechner aus lässt er sich einschlafen lassen. Beim Schliessen eines freigegebenen THub fragt THub nach. (70)
- THub überträgt sparsam, damit ein Arbeitstag ins Gratis-Angebot von Cloudflare passt, zeigt den Verbrauch des Tages und meldet, wenn das Tageslimit erreicht ist. (71)

**Geändert**

- Einstellungen: neuer Bereich „Fernsteuerung“ zwischen „Claude-Konten“ und „Tastenkürzel“; die Übersicht der Tastenkürzel nennt „Rechner wechseln“ (`Ctrl+Shift+R`). (62, 65)
- Deinstallieren: Das Häkchen „Auch alle Daten von THub löschen“ nennt jetzt auch die Kopplungen der Fernsteuerung. Den Vermittler bei Cloudflare entfernt der Deinstaller nicht. (72)

## 0.9.1 – 2026-12-07

**Neu**

- Verbrauchsbalken mit Effort-Level: Hinter dem Modell steht, mit welchem Effort-Level Claude im angezeigten Tab arbeitet, etwa „Opus 5.5 · high“, mit denselben Wörtern wie bei `/effort`. Eine Änderung mit `/effort` zeigt der Balken sofort. Bei einem Modell ohne Stufen steht nur das Modell da. (57)

## 0.9.0 – 2026-12-04

**Geändert**

- Einstellungen nach Bereichen: Links steht eine Seitenleiste mit Allgemein, Darstellung, Hinweise, Aufgaben, Claude-Konten und Tastenkürzel, rechts nur der gewählte Bereich, statt einer langen Seite mit allem. „Mit Windows starten“ steht jetzt unter „Allgemein“. Die Übersicht der Tastenkürzel ist ein Bereich der Einstellungen; der eigene Dialog und der Link „Alle Tastenkürzel …“ entfallen, „Tastenkürzel anzeigen“ in der Palette öffnet die Einstellungen dort. Die Version steht unten in der Seitenleiste. Der Dialog behält beim Wechsel seine Grösse; ein zu hoher Bereich scrollt allein. (56)

## 0.8.1 – 2026-12-04

**Korrigiert**

- Verbrauchsbalken mit mehreren Konten: Ein Claude, das sich nach einem Wechsel des Kontos noch einmal meldete, schrieb seine Limits dem heutigen Konto bzw. dem neuen zu. Danach zeigte der Balken beim heutigen Konto etwa die Woche des privaten, bis zu deren Reset, und im Tab kurz Modell und Kosten des beendeten Claude. Eine Meldung der Statuszeile zählt jetzt nur aus der Claude-Session, die gerade im Tab läuft. (54)

## 0.8.0 – 2026-12-04

**Neu**

- Mehrere Claude-Konten: In den Einstellungen unter „Claude-Konten“ legst du weitere Konten an (etwa „Privat“ neben „Firma“), meldest sie über einen eigenen Tab mit `claude auth login` an und siehst zu jedem Konto den Anmeldestand mit E-Mail-Adresse. Jedes weitere Konto hat einen eigenen Konfigurationsordner im Datenordner von THub; dein heutiges Konto bleibt beim normalen `.claude` und heisst anfangs „Standard“. Regeln nach Ordner („alles unter `C:\workspace\custom` mit Privat“) und das Standard-Konto bestimmen, mit welchem Konto eine neue Claude-Session startet, auch bei `claude -p` und `--bg`; eine Session behält ihr Konto, auch beim Fortsetzen nach einem Neustart. Der Tooltip eines Claude-Tabs nennt sein Konto. Unterbefehle wie `claude auth …` gelten weiter dem heutigen Konto. (52, 53)
- Konto in der Leiste: Ab zwei Konten steht links im Verbrauchsbalken der Name des Kontos des aktiven Tabs (mit E-Mail-Adresse im Tooltip, „nicht angemeldet“ wenn nötig). Ein Klick öffnet die Auswahl mit „Konten verwalten …“. Ein anderes Konto startet Claude im Tab nach einer Rückfrage als neue Session mit diesem Konto; die Shell bleibt, und die Rückfrage warnt, wenn Claude arbeitet, auf dich wartet oder noch ein Programm laufen hat. Das gewählte Konto bleibt beim Tab, auch nach einem Neustart. Der Verbrauchsbalken zeigt die Limits des Kontos des aktiven Tabs, den Stand der anderen Konten im Tooltip. (54)

- Deinstallieren: Die erste Seite des Deinstallers hat ein Häkchen „Auch alle Daten von THub löschen (Tabs, Verlauf, Aufgaben und die weiteren Claude-Konten)“, anfangs aus. Angehakt löscht er den Datenordner `%APPDATA%\THub` der Person, die deinstalliert, und folgt dabei keinen Verknüpfungen auf andere Ordner. Bei einem Update und bei einer stillen Deinstallation löscht er nie etwas; `.claude` bleibt immer unberührt. Läuft der Deinstaller unter einem anderen Konto als dem der Windows-Sitzung oder bleibt etwas liegen, sagt er es in einer Meldung. (55)

**Geändert**

- Der Verbrauchsbalken erscheint immer, wenn der aktive Tab eine Claude-Session hat, und nie in einem normalen Terminal; der Schalter dafür in den Einstellungen entfällt. Damit zeigt Claude in THub nie die eigene Statuszeile; ausserhalb von THub bleibt sie. (54)

**Korrigiert**

- Erinnerungen: Steht die Erinnerung „Frist erreicht“ einer Aufgabe noch, kommt zu einem Termin derselben Aufgabe wieder eine eigene Erinnerung „Aufgabe fällig“. Seit 0.6.1 hing THub den Termin still an die Frist-Erinnerung, und ein `×` darauf quittierte ihn unbemerkt mit. (51)
- Aufgeklappte Aufgabe: Ein Klick auf „Entfernen“ der Frist geht nicht mehr verloren, wenn gerade eine leere Termin-Zeile offen ist. (51)
- Kurzmeldung „Aufgabe erfasst“: Passen Termin und Frist nicht nebeneinander (etwa mit Jahr und Uhrzeit), rückt die Frist in eine zweite Zeile, statt abgeschnitten zu werden. (51)
- Tooltips an Termin und Frist: „Erinnerungen am Mo 07.12. und am Mi 09.12. um 09:00“ in der Mehrzahl, mehrere Termine am selben Tag ohne doppeltes „heute“, eine verstrichene Frist als „Frist vorbei: sollte bis Mo 30.11. erledigt sein“.
- API-Fehler: Bei erreichtem Limit sagt der Hinweis jetzt „Die Nachricht nochmals senden, sobald es zurückgesetzt ist.“ (Claude macht nicht von selbst weiter); der Text zur Anmeldung passt auch für einen ungültigen API-Schlüssel. (49)
- Handbuch und Spezifikationen beschreiben Glocke, Fähnchen, Tooltips und Kurzmeldung so, wie sie seit 0.6.2 sind, und den Status „ruht“ wieder ohne `StopFailure`.

## 0.7.0 – 2026-12-03

**Neu**

- API-Fehler von Claude: Bricht eine Antwort mit einem Fehler der API ab (Verbindung verloren, Überlastung, Limit erreicht, Anmeldung abgelaufen), zeigt THub statt „fertig“ einen roten Hinweis „API-Fehler · <Tab>“ mit einem deutschen Text zur Art des Fehlers, und der Tab bekommt einen roten Punkt (auch am Pfeil einer Gruppe). Der Hinweis bleibt wie „wartet auf dich“ stehen, bis du den Tab öffnest, ihn schliesst oder dort weiterarbeitest. Erkannt wird über den Hook `StopFailure` von Claude Code; gelingt Claude eine eigene Wiederholung, gibt es keinen Fehler. (49)

## 0.6.2 – 2026-12-02

**Geändert**

- Übersicht der Aufgaben: Vor dem Termin steht eine Glocke (dann erinnert THub), vor der Frist ein Fähnchen (bis dann muss es erledigt sein); die Tooltips sagen es in Worten, etwa „Erinnerung am Mo 07.12. und am Mi 09.12. um 09:00“ und „Frist: erledigt sein bis Fr 11.12.“. Ein Termin heute ohne Uhrzeit heisst jetzt „heute“ statt leer zu bleiben. Die Kurzmeldung „Aufgabe erfasst“ zeigt Termin und Frist ebenso.
- In einer breiten Übersicht rücken Liste, Termin und Frist weiter auseinander; Kreis und Titel bleiben beieinander.
- Der farbige Punkt der Liste sitzt jetzt bei jeder Schriftgrösse auf der Grundlinie des Namens daneben; in der Kurzmeldung „Aufgabe erfasst“ und in den Erinnerungen hing er etwas zu tief.

## 0.6.1 – 2026-12-02

**Neu**

- Mehrere Termine pro Aufgabe: „Erinnere mich am Montag und am Mittwoch an …“ ergibt eine Aufgabe mit zwei Terminen statt zwei Aufgaben, und „erinnere mich zusätzlich am Freitag“ ergänzt dieselbe Aufgabe. Jeder Termin erinnert für sich; „Später“ verschiebt nur den Termin der Erinnerung, „Erledigt“ schliesst die ganze Aufgabe. Die Übersicht ordnet nach dem nächsten offenen Termin und zeigt die übrigen als „+N“ (alle im Tooltip). Aufgeklappt hat jeder Termin eine eigene Zeile, „+ Termin“ fügt einen hinzu; höchstens 10 pro Aufgabe. Vergangene Termine bleiben stehen, bis man sie entfernt. (51)

**Geändert**

- `aufgaben.json` hat Schema-Version 2. Eine Datei der Version 1 wird beim Start übernommen. Wer danach wieder eine THub 0.6.0 startet, verliert die Termine aller Aufgaben. (51)

- Übersicht der Aufgaben: Der Kreis zum Abhaken und der farbige Punkt der Liste stehen jetzt optisch mittig zum Text daneben; vorher wirkten sie zu hoch. Der Punkt sitzt auch im Listenkopf, im Filter, in den Menüs und in den Hinweisen tiefer.

## 0.6.0 – 2026-12-02

**Neu**

- Aufgaben über Claude erfassen: In jeder Claude-Session in THub genügt etwa „Bis Montag muss ich noch den Installer testen“. Claude legt die Aufgabe ohne Rückfrage an und bestätigt sie mit Datum und Wochentag. Aufgaben haben einen Termin (wann daran denken) und eine Frist (bis wann erledigt), eine Notiz und eine Liste („Für die Post: …“); ohne Angabe kommen sie nach „Allgemein“. Claude beantwortet „Was steht an?“ nach Überfällig, Heute, Morgen, Diese Woche, Später und Ohne Termin, ändert und hakt Aufgaben ab, löscht aber nie. Die Aufgaben liegen nur auf diesem Rechner in `aufgaben.json`; eine unlesbare Datei wird beiseitegelegt und gemeldet. (42)
- Aufgaben ohne genannte Liste landen in der Liste des Projekts, also des Git-Repositorys des Tabs oder sonst seines Ordners; im Benutzerordner und auf einer Laufwerkswurzel in „Allgemein“. „Was steht an?“ nennt im Projekt-Tab dessen Aufgaben. Ähnelt ein genannter Listenname einer bestehenden Liste („Admn“ neben „Admin“), fragt Claude nach, statt eine zweite Liste anzulegen. (43)
- Aufgaben-Tab: Der Knopf „Aufgaben“ neben dem Zahnrad, `Ctrl+Shift+A` und „Aufgaben öffnen“ in der Befehlspalette öffnen einen eigenen Tab mit Claude im Aufgaben-Ordner, in dem du Aufgaben direkt erfasst. Der Tab setzt seine Claude-Session nach dem Schliessen und nach einem Neustart fort. Die Trennlinie lässt sich ziehen und Claude einklappen. Den Tab kann man verschieben, aber nicht umbenennen, nicht duplizieren und in keine Gruppe nehmen. (44)
- Übersicht im Aufgaben-Tab: Links steht die Zeitleiste mit Überfällig, Heute, Morgen, Diese Woche, Später und Ohne Termin; jede Zeile zeigt die Liste in ihrer Farbe, Termin und Frist (rot überfällig, orange heute). Ein Klick auf den Kreis hakt ab, und was Claude erfasst, steht sofort da. Der Knopf „Aufgaben“ zeigt die Zahl der überfälligen und heute fälligen Aufgaben, rot bei Überfälligem. Zeitleiste und Zahl gehen im Minutentakt mit der Uhr. (45)
- Aufgaben von Hand bearbeiten: Ein Klick auf eine Aufgabe klappt sie auf; Titel, Notiz, Termin, Frist und Liste lassen sich ändern. Löschen geht ohne Rückfrage, mit „Rückgängig“ für 8 Sekunden. Die Übersicht zeigt die Aufgaben nach Zeit oder nach Liste, lässt sich auf eine Liste filtern und blendet auf Wunsch erledigte Aufgaben ein. Listen lassen sich umbenennen, umfärben und samt Aufgaben löschen. (46)
- Erinnerungen: THub erinnert zum Termin einer offenen Aufgabe und, orange, beim Erreichen ihrer Frist, mit einem Hinweis unten rechts („Erledigt“, „Später“, „Öffnen“) und immer auch mit einer Windows-Benachrichtigung; ein Klick darauf holt THub nach vorne und zeigt die Aufgabe. Termine und Fristen ohne Uhrzeit erinnern um 09:00. Was THub verpasst hat, weil es geschlossen war, erscheint beim nächsten Start; ab vier gleichzeitigen Erinnerungen gibt es einen Sammelhinweis. Erinnerungen kommen auch bei ausgeschalteten „Hinweisen im Fenster“. (47)
- Kurzmeldung „Aufgabe erfasst“: Legt Claude eine neue Aufgabe an, erscheint oben rechts kurz eine Meldung mit Liste, Titel, Termin und Frist. Ein Klick zeigt die Aufgabe aufgeklappt in der Übersicht, „Rückgängig“ löscht sie wieder. Mehrere stapeln sich (höchstens drei, dazu „+N weitere Aufgaben erfasst“). Die Meldung kommt immer, auch ohne „Hinweise im Fenster“, aber nur für neue Aufgaben. (50)
- Einstellungen „Aufgaben“: „Erinnern ohne Uhrzeit um“ legt fest, wann Termine und Fristen ohne Uhrzeit erinnern (Standard 09:00). „Mit Windows starten“ (standardmässig aus) startet THub nach dem Anmelden, damit Erinnerungen auch nach einem Neustart des Rechners kommen. Ein im Task-Manager deaktivierter Eintrag bleibt deaktiviert; die Deinstallation entfernt ihn, ein Update lässt ihn stehen. (48)

**Geändert**

- Der Starter gibt Claude zusätzlich die Aufgaben-Werkzeuge von THub mit (`--mcp-config`), und die Hook-Dateien geben sie frei, damit Claude nicht um Erlaubnis fragt. Gibt eine Firma die MCP-Server zentral vor (`managed-mcp.json`), lässt THub das weg. (42)
- Ist das Fenster zu niedrig, scrollt der Inhalt der Einstellungen; Titel und „Fertig“ bleiben sichtbar. (48)

## 0.5.1 – 2026-11-30

**Geändert**

- Der Verbrauchsbalken ist besser lesbar: Schrift 13 statt 12 px, die Mini-Balken haben 12 statt 8 Segmente und sind etwas höher.

## 0.5.0 – 2026-11-27

**Neu**

- Verbrauchsbalken: In jedem Claude-Tab zeigt eine Zeile ganz unten das Modell, den Verbrauch der Session (5-Stunden-Fenster) und der Woche mit Mini-Balken und Reset sowie was die Session zum Listenpreis der API gekostet hätte. Der Tooltip nennt die Restzeiten und den Stand. Abschaltbar in den Einstellungen („Verbrauchsbalken anzeigen“). (38)

**Geändert**

- Claude zeigt in THub-Tabs keine eigene Statuszeile mehr; ihre Angaben stehen im Verbrauchsbalken. Ausserhalb von THub und bei ausgeschaltetem Balken zeigt Claude seine Statuszeile wie bisher. Eine laufende Claude-Session übernimmt das erst nach einem neuen Start von Claude. (38)
- Der Gruppen-Tab zeigt den Status des gewählten Tabs, nicht mehr den dringendsten aller Tabs der Gruppe. Wartet ein anderer Tab der Gruppe auf dich oder ist er fertig, trägt der Pfeil einen kleinen orangen bzw. grünen Punkt; der Tooltip nennt die Tabs. (40)

**Korrigiert**

- Die Menüs der Tab-Leiste (Shell oder Ordner wählen, Stufe von „Rechner wach halten“, Rechtsklick-Menü am Tab, Liste und Menü einer Gruppe) schliessen auch bei einem Klick auf die freie Fläche der Titelleiste. Der erste Klick dort schliesst nur das Menü, danach lässt sich das Fenster wieder verschieben. (39)
- Ein Claude-Tab zeigt „arbeitet“, solange darin noch ein Agent im Hintergrund rechnet, auch wenn Claude seine Antwort schon beendet hat. Grün und der Hinweis „fertig“ kommen erst, wenn alles fertig ist. Vorher stand der Tab dabei teils minutenlang auf „ruht“. Eine Claude-Session, die schon lief, erkennt die Agenten erst nach einem Neustart oder Fortsetzen von Claude. (37)

## 0.4.0 – 2026-11-26

**Neu**

- Tabs lassen sich zu Gruppen zusammenfassen: Eine Gruppe ist ein einziger Tab in der Leiste mit Namen, gewähltem Tab und Anzahl; über den Pfeil wählt man aus der Liste das gewünschte Terminal. Gruppen legt man über das Rechtsklick-Menü an, Tabs kommen über das Menü oder per Ziehen hinein. Nach einem Neustart sind die Gruppen wieder da. (36)

**Korrigiert**

- Ein Tab, der mit `Ctrl+Shift+Z` sofort nach dem Schliessen wieder geöffnet wird, startet seine Shell zuverlässig. (36)

## 0.3.1 – 2026-11-25

**Korrigiert**

- Die Hinweise halten zur Eingabe denselben Abstand wie zum rechten Fensterrand. In Claude-Tabs verdecken sie Statuszeile und Modus unter dem Eingabefeld nicht mehr und springen nicht mehr hin und her, wenn sich die Statuszeile ändert oder ein Hinweis dazukommt. (35)

## 0.3.0 – 2026-11-24

**Neu**

- `Ctrl+C` kopiert, wenn im Terminal etwas markiert ist, sonst bricht es ab wie bisher. `Ctrl+V` fügt ein, auch in Claude; in PowerShell fügt bei `Ctrl+V` wie bisher PowerShell selbst ein. (34)

**Geändert**

- Die Versionszeile in den Einstellungen zeigt nur noch die Version, ohne Commit. (30)
- Die Hinweise unten rechts verdecken nicht mehr, was man tippt: Steht die Eingabe unten, rücken sie darüber. (32)
- Der Countdown der „fertig“-Hinweise läuft, solange THub sichtbar ist, auch wenn ein anderes Programm den Fokus hat. (33)

## 0.2.0 – 2026-11-22

Erste Version mit Versionsnummer: THub 2 laut Spezifikation, Stand aller Tickets 01 bis 31. Davor hiess jeder Installer „0.1.0“, die Nummer des alten Grundgerüsts „TermHub“. Bis THub fertig ist, bleibt die erste Stelle 0.

**Neu**

- Tabs in einer eigenen Titelleiste: umbenennen, per Ziehen umsortieren, Rechtsklick-Menü, schliessen mit Rückfrage und wieder öffnen; `+` mit Pfeil-Menü für Shell und Ordner. (03, 04, 05, 15, 16)
- Shells werden erkannt (PowerShell 7, Windows PowerShell, cmd, Git Bash, WSL), mit Shell-Integration: Profil, aktueller Ordner, Startbefehl. (06, 07)
- Nach einem Neustart ist alles wieder da: Tabs, Ordner, Verlauf und Fenster; THub läuft nur einmal. (08, 09)
- Claude Code ohne Einrichtung: Erkennung über den `claude`-Ersatz und Hooks, Status am Tab, Fortsetzen nach einem Neustart. (10, 11, 12, 13)
- Hinweise unten rechts, auch für offene Punkte aus Claudes Antworten. (14, 22)
- Befehlspalette, Design hell/dunkel, Schriftgrösse. (17, 18)
- Der Name ist THub statt TermHub. (20)
- Rechner wach halten, mit den Stufen „nur Rechner“ und „Rechner und Bildschirm“. Scheitert es, schaltet THub es wieder aus und zeigt einen Fehler-Hinweis. (28, 31)
- Eigenes App-Symbol: zwei gestapelte Terminals in Graphit. (29)
- Versionsnummer unten in den Einstellungen, „Version kopieren“ für Fehlermeldungen, dieser Changelog. (30)

**Korrigiert**

- Fortsetzen ohne Starter endet nicht mehr in einer Endlosschleife. (23)
- PowerShell: flüssige Pfeiltasten, keine Befehlsvorschau. (24)
- Links und Rechtsklick im Terminal. (25)
- Tab-Leiste, neue Tabs am Ende, Farbe des Claude-Sterns und Auswahlliste im dunklen Design. (26)
- Offene Punkte nur, wenn es wirklich welche gibt; ein Klick schliesst den Hinweis. (27)
