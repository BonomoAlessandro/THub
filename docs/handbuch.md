# THub – Handbuch

Ausführliche Bedienung von THub. Eine Kurzfassung steht im [README](../README.md), Aufbau, Tests und Entwicklung in [docs/entwicklung.md](entwicklung.md).

## Bedienung

### Tab-Leiste oben oder Seitenleiste links

THub zeigt die Tabs auf eine von zwei Arten; du wählst in den [Einstellungen](#einstellungen) unter „Darstellung“ → „Tabs“ oder in der Befehlspalette mit „Tabs: Seitenleiste links“ bzw. „Tabs: Tab-Leiste oben“:

- **Tab-Leiste oben** (Standard, wie bis Version 0.10.0): die Tabs nebeneinander in der Titelleiste, in Claude-Tabs ganz unten der Verbrauchsbalken (siehe [Tab-Leiste oben](#tab-leiste-oben)).
- **Seitenleiste links** (seit Version 0.11.0): die Tabs untereinander links, in Claude-Tabs mit dem [Fuss](#fuss-der-seitenleiste) unten in der Seitenleiste. Die übrigen Abschnitte dieses Handbuchs beschreiben die Seitenleiste; was bei der Tab-Leiste anders ist, steht unter [Tab-Leiste oben](#tab-leiste-oben).

Der Wechsel wirkt sofort, ohne Neustart: Tabs, Gruppen, Reihenfolge, Farben, der Inhalt der Terminals und der angezeigte Tab bleiben, wie sie sind. Die Wahl gilt für diesen Rechner und übersteht einen Neustart. Breite der Seitenleiste und zugeklappte Gruppen bleiben gespeichert, auch während die Tab-Leiste gezeigt wird. Nach dem Update von 0.11.0 stehen die Tabs wieder oben; die Seitenleiste findest du mit ihrer bisherigen Breite und den zugeklappten Gruppen wieder, sobald du sie wählst. Steuerst du einen anderen Rechner, zeigt dein Fenster seine Tabs in deiner Wahl.

### Tabs

Mit der Wahl „Seitenleiste links“ stehen die Tabs links in einer **Seitenleiste** unter der Titelleiste, untereinander bis zum unteren Rand des Fensters; rechts davon ist das Terminal des angezeigten Tabs.

```
 +  ▾
▌>_ termhub
▌✱  api
 ▾ ▤ Kunde X                 2
   ▌>_ web
   ▌>_ db
▌▸ ▤ Notizen · todo       •  3
──────────────────────────────
 ✱ Opus 5.5 · high
   Session ▰▰▰▰▰▱▱▱▱▱▱▱ 38 %  15:40
   Woche   ▰▰▰▱▱▱▱▱▱▱▱▱ 21 %  Mo 09:00
   API                  $4.12
```

- **Zeilen:** Pro Tab eine Zeile mit dem Symbol (Status bzw. Typ, siehe [Status am Tab](#status-am-tab)) und dem Namen, links ein schmaler Streifen in der [Farbe seines Projekts](#farbe-pro-projekt) (oben „▌“). Der angezeigte Tab ist hervorgehoben: Fläche, Rand und fetter Name. Gruppen stehen als Abschnitt mit Kopfzeile, ihre Tabs eingerückt darunter (siehe [Gruppen](#gruppen)).
- **Oben** in der Seitenleiste stehen `+` und der Pfeil „Shell oder Ordner wählen“, **unten** in einem Claude-Tab der [Fuss](#fuss-der-seitenleiste) mit Konto, Modell, Verbrauch und Kosten. In einem normalen Terminal gibt es keinen Fuss, die Liste reicht dann bis unten.
- **Breite:** Den rechten Rand der Seitenleiste ziehst du mit der Maus, zwischen 160 und 400 px; anfangs ist sie 240 px breit. Mit dem Fokus auf dem Rand ändern auch die Pfeiltasten links und rechts die Breite, um je 16 px.
- **Zuklappen:** Der Knopf ganz links in der Titelleiste klappt die Seitenleiste auf Symbolbreite (56 px) zu und wieder auf. Zugeklappt stehen nur Symbol und Streifen da, bei einer Gruppe dazu Pfeil und Punkt; Name, Ordner und Status nennt der Tooltip rechts neben der Zeile, und Umbenennen öffnet ein Feld rechts neben der Zeile. Ein Tastenkürzel zum Zuklappen gibt es nicht.
- **Bleibt über einen Neustart:** Breite, Zuklappen und welche [Gruppen](#gruppen) zugeklappt sind. Das gehört zur Oberfläche, nicht zum Zustand der Tabs: THub merkt es sich im Datenordner unter `Local Storage`; eine ältere THub weiss nichts davon.
- **Titelleiste:** links der Knopf zum Zuklappen der Seitenleiste und, mit der [Fernsteuerung](#umschalten), der Umschalter zwischen den Rechnern; rechts das Symbol der [Freigabe](#freigabe), solange sie an ist, der Schalter „[Rechner wach halten](#rechner-wach-halten)“ mit seinem Pfeil, der Knopf „[Aufgaben](#aufgaben-tab)“ mit der Zahl und das Zahnrad für die [Einstellungen](#einstellungen), dann die Fensterknöpfe. Alles dazwischen ist freie Fläche, auch über der Seitenleiste: Sie verschiebt das Fenster, ein Doppelklick maximiert es.
- **Neues Terminal:** `+` oder `Ctrl+Shift+T` öffnet sofort ein Terminal mit der Standard-Shell im Standardordner, am Ende der Seitenleiste. Das gilt für jeden neuen Tab (Pfeil-Menü, Befehlspalette), egal welcher Tab aktiv ist; nur „Duplizieren“ legt ihn direkt unter die Quelle, und ein wieder geöffneter Tab kommt an seine alte Stelle.
- **Pfeil neben `+`** („Shell oder Ordner wählen“): zuerst die erkannten Shells, die Standard-Shell mit dem Etikett „Standard“; ein Klick öffnet einen Tab mit dieser Shell im Standardordner. Darunter „Neues Terminal in …“ mit den zuletzt benutzten Ordnern (Name, darunter der Pfad) und „Ordner wählen …“ (Ordner-Dialog von Windows).
- **Namen:** Ein neuer Tab heisst wie sein Ordner, im Benutzerordner wie der Benutzer, auf einem Laufwerk wie das Laufwerk (`D:`). Bei Gleichstand kommt „ 2“, „ 3“ usw. dazu; Gross- und Kleinschreibung zählen dabei nicht. Der Name bleibt danach, auch nach `cd`.
- **Umbenennen:** Doppelklick auf die Zeile, `F2`, Rechtsklick-Menü oder Befehlspalette. Der Name in der Zeile wird selbst zum Eingabefeld (auf Symbolbreite ein Feld rechts neben der Zeile); Enter oder ein Klick daneben übernimmt, Escape bricht ab. Ein leerer Name zählt nicht; ein von Hand vergebener Name wird nie automatisch überschrieben. Nur der [Aufgaben-Tab](#aufgaben-tab) heisst fest „Aufgaben“.
- **Wechseln:** Klick auf die Zeile, `Ctrl+Tab` / `Ctrl+Shift+Tab` und `Ctrl+PageDown` / `Ctrl+PageUp` (im Kreis), `Ctrl+1` … `Ctrl+9` oder die Befehlspalette. Die Tastenkürzel zählen die Einträge der Seitenleiste von oben nach unten; eine Gruppe zählt dabei als ein Eintrag, ihr gewählter Tab, auch wenn sie aufgeklappt ist (siehe [Gruppen](#gruppen)). Ein Klick auf einen Tab lässt den Fokus im Terminal.
- **Tooltip** beim Überfahren, rechts neben der Zeile: Name, aktueller Ordner, sein Projekt (siehe [Farbe pro Projekt](#farbe-pro-projekt)), Shell und Status, ab zwei [Claude-Konten](#claude-konten) bei einem Claude-Tab sein Konto.
- **Viele Tabs:** Die Liste scrollt senkrecht, auch mit dem Mausrad, und blendet an ihren Rändern weich aus; der Fuss bleibt dabei stehen. Der angezeigte Tab bleibt sichtbar, auch nach `Ctrl+Tab` oder einem neuen Tab, in einer zugeklappten Gruppe ihre Kopfzeile.
- **Menüs** (Pfeil neben `+`, Stufe von „Rechner wach halten“, Rechtsklick-Menü an einem Tab und an der Kopfzeile einer Gruppe, Auswahl des Kontos im Fuss, Umschalter und Symbol der Freigabe der [Fernsteuerung](#fernsteuerung)) schliessen bei jedem Klick daneben, auch auf die freie Fläche der Titelleiste, dazu mit Escape und wenn THub den Fokus verliert. Bei offenem Menü schliesst der erste Klick auf die freie Fläche nur das Menü, wie bei den Menüs von Windows; erst danach verschiebt sie das Fenster wieder. Ein Klick auf einen anderen Tab schliesst das Menü und zeigt den Tab.
- **Beendete Shell** (etwa nach `exit`): Im Terminal steht „Prozess beendet mit Code n – beliebige Taste startet die Shell neu“.
- **Kopieren und Einfügen** wie im Windows Terminal:
  - **`Ctrl+C`** kopiert, wenn du im Terminal etwas markiert hast, und hebt die Markierung auf; das Programm bekommt die Taste dann nicht. Ohne Markierung geht `Ctrl+C` wie gewohnt an die Shell bzw. das Programm und bricht ab. Eine vergessene Markierung schluckt also das erste `Ctrl+C`, erst das zweite bricht ab.
  - **`Ctrl+V`** fügt ein, in Claude genau einmal und mehrzeiliger Text in einem Stück, ohne ihn abzuschicken. In PowerShell und Windows PowerShell fügt an der Eingabe PowerShell selbst ein (PSReadLine): So landet mehrzeiliger Text als Ganzes in der Eingabe und läuft erst mit Enter, statt Zeile für Zeile. Läuft dort Claude, fügt THub ein. Bilder fügt Claude weiter mit `Alt+V` ein.
  - **`Ctrl+Shift+C` / `Ctrl+Shift+V`** kopieren bzw. fügen immer über THub ein, auch in PowerShell; ebenso der **Rechtsklick** ins Terminal (mit Markierung kopieren, sonst einfügen).
  - **Claude im Vollbild** (das Programm hat die Maus eingeschaltet): Mit der Maus markiert Claude selbst und kopiert dabei; `Ctrl+C` geht dann an Claude, das kopiert bzw. ohne Markierung abbricht. Mit `Shift` + Ziehen markiert THub, und `Ctrl+C` kopiert diese Markierung. Der Rechtsklick gehört Claude: Claude kopiert bzw. fügt dann selbst ein, genau einmal; mit `Shift` + Rechtsklick kopiert bzw. fügt THub trotzdem ein.
  - In Eingabefeldern (Tab umbenennen, Befehlspalette, Dialoge) wirken `Ctrl+C` und `Ctrl+V` wie gewohnt im Feld.
  - Programme, die `Ctrl+V` selbst brauchen (Blockauswahl in vim, „nächstes Zeichen wörtlich“ in Git Bash), bekommen die Taste ausserhalb von PowerShell nicht mehr. Umgekehrt bekommt in einem PowerShell-Tab ein Programm ohne Bracketed Paste (etwa ein älteres REPL) `Ctrl+V` statt des Texts; dort helfen `Ctrl+Shift+V` und der Rechtsklick.
- **Links:** Adressen im Terminal (Links, die Claude ausgibt, und URLs im Klartext wie die eines Dev-Servers) haben keine Linie; beim Überfahren erscheinen eine durchgezogene Unterstreichung und der Hand-Zeiger. `Ctrl` + Klick öffnet sie im Standardbrowser, nur `http:` und `https:`, ohne Rückfrage; ein Klick ohne `Ctrl` öffnet nichts. Hat das Programm die Maus eingeschaltet, geht auch `Ctrl` + Klick an das Programm (Claude öffnet den Link dann selbst); `Ctrl+Shift` + Klick öffnet ihn über THub.
- **Kein Tab mehr offen:** Die Fläche zeigt „Kein Terminal offen.“ mit dem Knopf „Neues Terminal“. Startet THub ohne gespeicherte Tabs, öffnet es selbst ein Terminal.

### Schliessen und wieder öffnen

- **Schliessen:** `×` an der Zeile des Tabs (beim Überfahren, auch beim angezeigten Tab), mittlere Maustaste, `Ctrl+Shift+W`, Rechtsklick-Menü oder Befehlspalette.
- **Rückfrage nur, wenn noch etwas läuft:** Claude wartet auf dich, Claude arbeitet, oder im Terminal laufen Prozesse. Ein ruhender Tab schliesst sofort, auch ein ruhender Claude-Tab. Massgeblich ist, was wirklich läuft, nicht das Symbol: Ein grüner Tab mit laufendem Dev-Server fragt nach, „fertig“ oder „pausiert“ allein nicht. Die Rückfrage nennt den Grund und `Ctrl+Shift+Z`; den Fokus hat „Abbrechen“, „Schliessen“ ist der Gefahr-Knopf.
- **Andere Tabs schliessen** (Rechtsklick-Menü, Befehlspalette): höchstens eine gemeinsame Rückfrage, die die Tabs nennt, in denen noch etwas läuft. Bestätigt schliessen alle, „Abbrechen“ lässt alle offen. Bei einem Tab in einer Gruppe schliesst es nur die anderen Tabs dieser Gruppe; ebenso fragt „Gruppe schliessen“ höchstens einmal.
- **Fenster schliessen oder THub beenden** fragt nicht nach, auch nicht, wenn Claude gerade arbeitet: Alles kommt beim nächsten Start zurück. Einzige Ausnahme: Ist der Rechner für die [Fernsteuerung](#fernsteuerung) freigegeben, fragt THub kurz nach, weil er danach nicht mehr erreichbar ist (siehe [Schliessen](#schliessen)).
- **Der [Aufgaben-Tab](#aufgaben-tab)** schliesst immer ohne Rückfrage und kommt nicht unter „Zuletzt geschlossen“; der Knopf „Aufgaben“ und `Ctrl+Shift+A` öffnen ihn wieder, mit derselben Claude-Session.
- **Mit dem Tab endet alles, was darin läuft:** die Shell und alle ihre Nachfahren, auch Programme mit eigener Konsole (etwa per `Start-Process` gestartet). THub beendet einen Prozess nur, wenn Prozess-ID und Startzeit noch stimmen.
- **Wieder öffnen:** `Ctrl+Shift+Z` öffnet den zuletzt geschlossenen Tab, „Zuletzt geschlossen …“ in der Befehlspalette jeden der letzten zehn. Der Tab kommt an seiner alten Stelle mit Name, Shell und Ordner zurück und wird aktiv: ein normaler Tab mit seinem Verlauf im zuletzt aktiven Ordner, ein Claude-Tab setzt seine Session sofort fort. Die Liste übersteht einen Neustart. Offene Punkte (siehe unten) kommen nicht mit zurück.

### Rechtsklick-Menü am Tab

Rechtsklick auf die Zeile eines Tabs öffnet sein Menü an der Stelle des Klicks, ohne den Tab anzuzeigen, nie das Fenstermenü von Windows; ebenso bei einem Tab in einer aufgeklappten Gruppe. Bedienung auch mit Pfeiltasten, Pos1/Ende, Enter und Escape.

| Eintrag | Wirkung |
|---|---|
| Umbenennen (`F2`) | wie ein Doppelklick auf diesen Tab |
| Duplizieren | neuer Tab direkt darunter, im aktuellen Ordner des Tabs (gibt es ihn nicht mehr: Startordner, Standardordner, Benutzerordner), mit derselben Shell und einem Namen nach dem Ordner. Er wird aktiv und startet eine eigene Shell ohne Verlauf. Von einem Claude-Tab nur das Terminal, ohne Claude-Session und ohne offene Punkte. In einer Gruppe steht das Duplikat direkt nach dem Original in der Gruppe. |
| Farbe des Projekts › | nur bei einem Tab mit Projekt: An derselben Stelle geht ein Menü mit den acht Farben und „Automatisch“ auf. Die Wahl gilt für alle Tabs des Projekts (siehe [Farbe pro Projekt](#farbe-pro-projekt)) |
| Neue Gruppe | nur bei einem einzelnen Tab: eine Gruppe mit diesem Tab an seiner Stelle (siehe [Gruppen](#gruppen)) |
| In Gruppe „…“ | ein Eintrag pro Gruppe, ohne die eigene: Der Tab kommt ans Ende dieser Gruppe |
| Aus Gruppe nehmen | nur bei einem Tab in einer Gruppe: Er steht danach einzeln direkt unter der Gruppe |
| Ordner im Explorer öffnen | der aktuelle Ordner des Tabs wie im Tooltip, also auch nach `cd`; nur, wenn es ihn gibt |
| Pfad kopieren | derselbe Ordner in die Zwischenablage |
| Schliessen (`Ctrl+Shift+W`) | wie `×`, mit Rückfrage, wenn noch etwas läuft |
| Andere Tabs schliessen | bei einem einzelnen Tab alle übrigen Einträge der Seitenleiste samt Gruppen, bei einem Tab in einer Gruppe die anderen Tabs dieser Gruppe; mit höchstens einer gemeinsamen Rückfrage |

Beim [Aufgaben-Tab](#aufgaben-tab) fehlen Umbenennen, Duplizieren, „Farbe des Projekts“ und die Einträge zu Gruppen.

### Umsortieren per Ziehen

- Ab 4 px Bewegung mit gedrückter linker Taste wird eine Zeile gezogen: Ein Abbild folgt der Maus, die Zeile steht blass an ihrem Platz, und eine waagrechte Marke zeigt, wo sie landet. Über einem einzelnen Tab gilt: obere Hälfte davor, untere dahinter.
- In den obersten und untersten 28 px einer überlaufenden Liste scrollt sie von selbst, je näher am Rand, desto schneller; das Mausrad scrollt sie auch.
- Abgelegt wird nur über der Liste der Seitenleiste. Losgelassen über der Titelleiste, `+`, dem Fuss, dem Terminal oder ausserhalb des Fensters, mit Escape oder bei Fokusverlust bricht das Ziehen ab, und nichts ändert sich.
- Ein Klick ohne Bewegung zeigt den Tab wie gewohnt.
- Die Reihenfolge übersteht einen Neustart, und `Ctrl+1` … `Ctrl+9` folgen ihr.
- **Gruppen** zieht man an ihrer Kopfzeile; die Gruppe wandert mit ihren Tabs als Block und bildet nie eine Gruppe. Einen Tab auf die Mitte einer Kopfzeile ziehen schiebt ihn sofort ans Ende dieser Gruppe (siehe [Gruppen](#gruppen)).
- **Gruppe aus zwei Tabs:** Einen Tab auf die Mitte eines anderen einzelnen Tabs ziehen und dort kurz verweilen (rund 0,4 Sekunden) bildet aus beiden eine Gruppe. Sobald das gilt, ist der Ziel-Tab hervorgehoben, und die Marke verschwindet. Vorher und nahe am oberen oder unteren Rand eines Tabs gilt die Einfügestelle; wer zügig über Tabs hinweg umsortiert, bildet also nie aus Versehen eine Gruppe.
- **Tabs einer Gruppe** zieht man ebenso: zwischen ihren Tabs umsortieren, aus der Gruppe heraus oder in eine andere Gruppe (siehe [Gruppen](#gruppen)).
- Der [Aufgaben-Tab](#aufgaben-tab) lässt sich verschieben, aber in keine Gruppe ziehen, und kein Tab bildet mit ihm eine: Über einer Gruppe gilt für ihn nur die Einfügestelle davor oder dahinter, ebenso für einen Tab über ihm.

### Gruppen

Mehrere Tabs lassen sich zu einer Gruppe zusammenfassen, etwa alle Konsolen eines Projekts. In der Seitenleiste ist eine Gruppe ein Abschnitt: oben ihre Kopfzeile, darunter ihre Tabs, eingerückt. Zugeklappt braucht sie nur eine Zeile. Es ist immer genau ein Terminal zu sehen.

```
▌>_ termhub
 ▾ ▤ Kunde X                 3      aufgeklappt
   ▌>_ api
   ▌>_ web
   ▌✱  db
▌▸ ● Notizen · todo       •  2      zugeklappt: Status von „todo“, Punkt für die anderen
▌>_ notes
```

- **Kopfzeile:** Pfeil zum Auf- und Zuklappen, Ordner-Symbol, der Name der Gruppe und gedämpft die Zahl ihrer Tabs. Der **gewählte Tab** ist der zuletzt angezeigte Tab der Gruppe.
- **Aufgeklappt** stehen ihre Tabs darunter, jeder mit Symbol, Name und Streifen seines Projekts wie ein einzelner Tab; der angezeigte ist hervorgehoben. Die Kopfzeile zeigt dann weder Status noch Punkt noch Farbe, das zeigt jeder Tab darunter selbst.
- **Zugeklappt** zeigt die Kopfzeile „Gruppenname · gewählter Tab“ (zu Langes endet mit „…“), als Symbol den Status des gewählten Tabs, mit denselben Symbolen wie an einem Tab (siehe [Status am Tab](#status-am-tab)), auch wenn ein anderer Tab der Gruppe gerade mehr los hat; ruht er, steht dort gedämpft das Ordner-Symbol. Links trägt sie den Streifen seines Projekts, dazu bei Bedarf den Punkt (siehe unten). Ist ihr gewählter Tab angezeigt, ist sie hervorgehoben wie ein angezeigter Tab.
- **Klick** auf die Kopfzeile zeigt den gewählten Tab an. Ist er schon angezeigt, klappt der Klick die Gruppe auf bzw. zu; der Pfeil klappt immer. Ein Doppelklick benennt die Gruppe um und lässt sie, wie sie war. Welche Gruppen zugeklappt sind, bleibt über einen Neustart; ein Tastenkürzel zum Auf- und Zuklappen gibt es nicht.
- **Punkt:** Zugeklappt trägt die Kopfzeile einen kleinen Punkt, wenn ein anderer Tab der Gruppe auf dich wartet (orange), einen API-Fehler hat (rot, noch nicht angeschaut) oder fertig ist (grün, noch nicht angeschaut); es gilt orange vor rot vor grün. Arbeitet ein anderer Tab, laufen dort Prozesse oder ist er pausiert, gibt es keinen Punkt; der gewählte Tab zählt nie mit, sein Status steht ja vorne. Der Punkt ist ruhig, ohne Animation, und verschwindet, sobald kein anderer Tab mehr wartet, einen API-Fehler hat oder fertig ist, etwa wenn du diesen Tab anzeigst. Aufgeklappt gibt es keinen Punkt; die Tabs darunter zeigen ihren Status selbst, und wie bisher kommt für sie ein Hinweis unten rechts.
- „Fertig“ verschwindet erst, wenn genau dieser Tab angezeigt wird; dass seine Gruppe hervorgehoben ist, genügt nicht.
- **Tooltip** der Kopfzeile, rechts daneben: Name und Zahl der Tabs, dazu Name, Ordner, Projekt, Shell und als letzte Zeile den Status des gewählten Tabs. Wartet ein anderer Tab der Gruppe auf dich, hat er einen API-Fehler oder ist er fertig, nennen ihn die Zeilen darunter („Andere“), etwa „web wartet auf dich“ oder „db hat einen API-Fehler“.
- **Anlegen:** Rechtsklick auf einen einzelnen Tab → „Neue Gruppe“. Die Gruppe steht an der Stelle des Tabs und heisst wie sein aktueller Ordner (bei Gleichstand mit einer anderen Gruppe mit „ 2“ usw.). Der Name ist in der Kopfzeile gleich zum Ändern markiert: Enter übernimmt, Escape behält den Vorschlag. Gruppen in Gruppen gibt es nicht.
- **Anlegen per Ziehen:** einen Tab auf die Mitte eines anderen einzelnen Tabs ziehen und kurz verweilen, bis dieser hervorgehoben ist (siehe [Umsortieren per Ziehen](#umsortieren-per-ziehen)). Die Gruppe steht an der Stelle des Ziel-Tabs, er zuerst, der gezogene dahinter; sie heisst wie der aktuelle Ordner des Ziel-Tabs, und der Name ist gleich zum Ändern markiert wie bei „Neue Gruppe“. War einer der beiden Tabs angezeigt, bleibt er angezeigt und ist der gewählte Tab der Gruppe, sonst der Ziel-Tab. Der gezogene Tab darf aus einer anderen Gruppe kommen.
- **Hineinschieben:** Rechtsklick auf einen Tab → „In Gruppe „…““ (ein Eintrag pro Gruppe): Der Tab kommt ans Ende der Gruppe. Oder ihn ziehen, auch aus einer anderen Gruppe:
  - auf die Mitte der Kopfzeile: sofort ans Ende der Gruppe; die Kopfzeile ist dabei hervorgehoben;
  - zwischen die Tabs einer aufgeklappten Gruppe: an diese Stelle; die Marke ist dann eingerückt;
  - auf das untere Viertel der Kopfzeile: an die erste Stelle einer aufgeklappten Gruppe, bei einer zugeklappten einzeln hinter sie;
  - auf das obere Viertel der Kopfzeile: einzeln vor die Gruppe.
- **Herausnehmen:** Rechtsklick auf einen Tab der Gruppe → „Aus Gruppe nehmen“: Er steht danach einzeln direkt unter der Gruppe. Oder ihn aus der Gruppe ziehen:
  - zwischen einzelne Einträge bzw. auf die obere oder untere Hälfte eines einzelnen Tabs: einzeln an die Stelle der Marke, die dann über die volle Breite geht; im unteren Viertel des letzten Tabs der Gruppe einzeln direkt unter sie;
  - auf die Mitte einer anderen Kopfzeile: ans Ende dieser Gruppe;
  - auf die Mitte eines einzelnen Tabs, mit Verweilen: eine neue Gruppe mit ihm;
  - auf die eigene Kopfzeile: obere Hälfte einzeln vor die Gruppe, untere an ihre erste Stelle.

  War er der gewählte Tab, wählt die Gruppe den nächsten Tab (sonst den vorherigen), wie beim Schliessen; mit ihrem letzten Tab verschwindet sie. War er angezeigt, bleibt er angezeigt. Am oberen und unteren Rand einer überlaufenden Liste scrollt sie dabei von selbst.
- **Umsortieren in der Gruppe:** einen Tab zwischen die anderen Tabs seiner Gruppe ziehen; die Marke ist eingerückt, und der gewählte Tab bleibt der gewählte. Escape, Fokusverlust und Loslassen anderswo, etwa über dem Terminal, brechen ab, und nichts ändert sich.
- **Rechtsklick auf die Kopfzeile:**

  | Eintrag | Wirkung |
  |---|---|
  | Gruppe umbenennen | wie ein Doppelklick auf die Kopfzeile: Der Name wird zum Eingabefeld |
  | Neues Terminal in der Gruppe | legt einen Tab am Ende der Gruppe an und zeigt ihn: mit der Standard-Shell im aktuellen Ordner des gewählten Tabs, mit einem Namen nach dem Ordner |
  | Gruppe auflösen | Die Tabs bleiben offen und stehen in ihrer Reihenfolge einzeln an der Stelle der Gruppe |
  | Gruppe schliessen | alle Tabs der Gruppe; läuft in einem davon etwas, kommt eine gemeinsame Rückfrage wie bei „Andere Tabs schliessen“ |

- **Umbenennen eines Tabs:** `F2` benennt den angezeigten Tab um, auch in einer Gruppe; „Umbenennen“ im Menü eines Tabs ebenso. In einer aufgeklappten Gruppe wird seine Zeile zum Eingabefeld, in einer zugeklappten zeigt die Kopfzeile gedämpft den Gruppennamen und den Namen des Tabs als Eingabefeld.
- **Tastatur:** `Ctrl+Tab` / `Ctrl+Shift+Tab`, `Ctrl+PageDown` / `Ctrl+PageUp` und `Ctrl+1` … `Ctrl+9` zählen die Einträge der Seitenleiste; eine Gruppe zählt als ihr gewählter Tab, auch wenn sie aufgeklappt ist. `Ctrl+Tab` springt also von einer Gruppe zum nächsten Eintrag, nicht zum nächsten Tab in der Gruppe. Die anderen Tabs einer Gruppe erreichst du mit einem Klick und über die Befehlspalette. Neue Tastenkürzel gibt es nicht.
- **Befehlspalette:** Tabs in einer Gruppe heissen „Gruppenname › Tabname“, und die Suche trifft auch den Namen der Gruppe. Befehle für den aktiven Tab: „Neue Gruppe“ (einzelner Tab), „Aus Gruppe nehmen“, „Gruppe umbenennen“ und „Gruppe auflösen“ (Tab in einer Gruppe).
- **Hinweise** nennen einen Tab in einer Gruppe „Gruppenname › Tabname“. Ein Klick zeigt genau diesen Tab an; er wird der gewählte Tab seiner Gruppe.
- **Schliessen:** Schliesst sich der gewählte Tab, wird der nächste Tab der Gruppe gewählt (sonst der vorherige) und, war er angezeigt, angezeigt. Mit dem letzten Tab verschwindet die Gruppe. „Andere Tabs schliessen“ schliesst bei einem Tab in einer Gruppe nur die anderen Tabs dieser Gruppe, bei einem einzelnen Tab alle anderen Einträge der Seitenleiste samt Gruppen.
- **Wieder öffnen:** Ein geschlossener Tab kehrt in seine Gruppe zurück, an seine alte Stelle darin, auch wenn du die Gruppe vorher umsortiert hast. Gibt es die Gruppe nicht mehr, entsteht sie mit Namen und Stelle neu, und weitere wieder geöffnete Tabs derselben Gruppe kommen dazu. So holt `Ctrl+Shift+Z` nach „Gruppe schliessen“ die Gruppe Tab für Tab zurück. „Zuletzt geschlossen …“ in der Palette nennt die Gruppe.
- **Neue Tabs** über `+`, `Ctrl+Shift+T` und das Pfeil-Menü kommen wie bisher einzeln ans Ende der Seitenleiste, nie in eine Gruppe. Duplizieren in einer Gruppe legt das Duplikat direkt nach das Original in die Gruppe.
- **Nach einem Neustart** sind Gruppen, ihre Namen, Reihenfolge, Zugehörigkeit und gewählten Tabs wieder da, und zugeklappte Gruppen sind wieder zugeklappt. Eine ältere THub liest den Zustand weiter, zeigt aber alle Tabs einzeln und speichert die Gruppen nicht mit.
- **Beim anderen Rechner:** Steuerst du einen anderen Rechner (siehe [Steuern](#steuern)), geht alles Ziehen in seiner Seitenleiste genauso. Beim Zuschauen lässt sich dort nichts ziehen; auf- und zuklappen geht, das ist nur Ansicht. Welche seiner Gruppen zugeklappt sind, merkt sich dein Rechner für sich; der andere zeigt sie, wie er sie selbst zugeklappt hat. Zwischen zwei Rechnern lässt sich nichts ziehen.
- **Nicht dabei:** Gruppen in Gruppen, eine eigene Farbe pro Gruppe (zugeklappt trägt sie die Farbe des Projekts ihres gewählten Tabs), automatische Gruppen nach Ordner, ein Tastenkürzel zum Auf- und Zuklappen und `Ctrl+Tab` durch die Tabs einer aufgeklappten Gruppe. Die Liste einer Gruppe als Menü am Gruppen-Tab gibt es nur mit der [Tab-Leiste oben](#tab-leiste-oben); in der Seitenleiste stehen ihre Tabs unter der Kopfzeile, und „Neues Terminal in der Gruppe“ steht im Menü der Kopfzeile.

### Tab-Leiste oben

Mit der Wahl „Tab-Leiste oben“ stehen die Tabs wie bis Version 0.10.0 in der Titelleiste:

```
[>_ termhub] [▤ Kunde X · api  3 ▾•] [✱ notes]  + ▾              ☕ ✓ ⚙
…
Privat ▾ │ ✱ Opus 5.5 · high │ Session ▰▰▰▰▰▱▱▱▱▱▱▱ 38 %  Reset 15:40 │ API $4.12 │ Woche ▰▰▰▱▱▱▱▱▱▱▱▱ 21 %  Reset Mo 09:00
```

- **Tabs:** Jeder Tab ist eine eigene Fläche mit Symbol, Name und `×` (beim aktiven Tab und beim Überfahren); der aktive ist hervorgehoben und trägt einen neutralen Balken unter dem Namen. Unten am Tab liegt eine feine Linie in der [Farbe seines Projekts](#farbe-pro-projekt). Rechts neben den Tabs stehen `+` und der Pfeil „Shell oder Ordner wählen“. Bei vielen Tabs werden sie schmaler (bis 112 px), dann scrollt die Leiste waagrecht, auch mit dem Mausrad; der aktive Tab bleibt sichtbar. Zwischen `+` und den Knöpfen rechts bleibt immer eine freie Fläche von mindestens 56 px zum Verschieben des Fensters. Die Klickfläche eines Tabs reicht über die ganze Höhe der Titelleiste. Der Tooltip steht unter dem Tab.
- **Gruppen:** Eine Gruppe braucht nur den Platz eines Tabs: der Gruppen-Tab mit dem Status des gewählten Tabs, „Gruppenname · gewählter Tab“, gedämpft der Zahl der Tabs und einem Pfeil, der einen kleinen Punkt trägt, wenn ein anderer Tab der Gruppe wartet, einen API-Fehler hat oder fertig ist. Ein Klick zeigt den gewählten Tab; ist die Gruppe schon aktiv, öffnet er die **Liste** der Gruppe, der Pfeil immer. In der Liste stehen ihre Tabs mit Symbol, einer kleinen Marke in der Farbe ihres Projekts und einem Haken beim gewählten, darunter „Neues Terminal“; ein Klick zeigt den Tab, ein Rechtsklick öffnet sein Menü. Das Menü des Gruppen-Tabs ist dasselbe wie das der Kopfzeile in der Seitenleiste.
- **Ziehen** waagrecht, mit denselben Regeln wie in der Seitenleiste: Eine senkrechte Marke zeigt, wo der Tab landet; auf der Mitte eines Gruppen-Tabs kommt er sofort ans Ende der Gruppe, auf der Mitte eines einzelnen Tabs nach kurzem Verweilen in eine neue Gruppe. Aus der Liste einer Gruppe lässt sich ein Tab ebenso ziehen: in der Liste an eine andere Stelle der Gruppe (eine waagrechte Marke zeigt sie) oder in die Leiste hinaus, einzeln, in eine andere Gruppe oder mit einem Tab in eine neue; über dem eigenen Gruppen-Tab ändert Loslassen nichts. Ein Abbild des Tabs bzw. Eintrags folgt der Maus.
- **Verbrauchsbalken:** In einem Claude-Tab steht ganz unten im Fenster eine Zeile mit denselben Angaben wie im [Fuss der Seitenleiste](#fuss-der-seitenleiste): ab zwei Konten links das Konto als Knopf mit Auswahl und Rückfrage, dann Modell und Effort-Level, Session mit Reset, die Kosten („API“) und die Woche mit Reset; der Tooltip über dem Balken nennt dasselbe wie dort. Wird das Fenster schmal, entfallen zuerst die Resets, dann die Mini-Balken, zuletzt die Kosten; die Zeile bricht nie um. Die Hinweise unten rechts stehen über dem Balken. In normalen Terminals gibt es keinen Balken.
- **Tastenkürzel** zählen die Einträge der Leiste von links nach rechts, eine Gruppe als ihren gewählten Tab, wie in der Seitenleiste.
- **Titelleiste:** ganz links, mit der [Fernsteuerung](#umschalten), der Umschalter; rechts dieselben Knöpfe wie über der Seitenleiste. Einen Knopf zum Zuklappen, eine Breite zum Ziehen und einen Fuss gibt es bei der Tab-Leiste nicht.
- **Beim anderen Rechner:** Zeigt das Fenster einen anderen Rechner, ist die Titelleiste petrolfarben; beim Zuschauen fehlen `×` und `+`, nichts lässt sich ziehen, das Konto im Balken lässt sich nicht wechseln, und ist die Verbindung unterbrochen, stehen Tabs und Balken blass da.

### Farbe pro Projekt

Jeder Tab zeigt mit einem schmalen farbigen Streifen am linken Rand seiner Zeile in der Seitenleiste, zu welchem Projekt er gehört. Tabs desselben Projekts tragen dieselbe Farbe, auch nach einem Neustart.

```
 >_ Benutzerordner            ohne Streifen
▌>_ alpha                     Rosa
▌>_ src                       Rosa
▌>_ beta                      Gelb
▌▸ ▤ Kunde · gamma        2   Magenta, von gamma (zugeklappt)
```

- **Projekt:** wie bei den [Aufgaben-Listen](#wie-eine-aufgabe-ihre-liste-findet) das Git-Repository des Tabs, vom Ordner seiner Claude-Session aus, sonst von seinem aktuellen Ordner aus; ohne Repository der Ordner selbst. Ein Worktree ist ein eigenes Projekt. Im Benutzerordner, an einer Laufwerkswurzel und im Aufgaben-Ordner hat ein Tab kein Projekt und keinen Streifen, ebenso der [Aufgaben-Tab](#aufgaben-tab).
- **Die Farbe folgt dem Ordner** wie der Tooltip: Wechselst du in einem Tab mit `cd` in ein anderes Repository, wechselt seine Farbe; sein Name bleibt.
- **Von selbst:** Ein Projekt bekommt beim ersten Erscheinen die erste Farbe, die kein Projekt eines offenen Tabs trägt; sind alle acht vergeben, die, die am wenigsten offene Tabs tragen. Danach behält es seine Farbe, auch wenn es eine Weile keinen Tab hat. THub merkt sich höchstens 64 Projekte; wer am längsten nicht mehr zu sehen war, fällt zuerst heraus.
- **Von Hand:** Rechtsklick auf einen Tab → „Farbe des Projekts ›“ → eine der acht Farben (Türkis, Gelb, Magenta, Limette, Rosa, Cyan, Braun, Oliv). Die Wahl gilt für alle Tabs des Projekts und bleibt gespeichert. Der Haken steht bei der gewählten Farbe; ist sie automatisch vergeben, steht der Haken bei „Automatisch“, und die heutige Farbe trägt „jetzt“. „Automatisch“ vergibt die Farbe neu nach der Regel oben. Dieselbe Wahl bietet die Befehlspalette mit „Farbe des Projekts …“ für den aktiven Tab.
- **Gruppen:** Aufgeklappt trägt jeder Tab darunter seinen eigenen Streifen. Zugeklappt trägt die Kopfzeile den Streifen des Projekts ihres gewählten Tabs; wählst du einen anderen Tab der Gruppe, wechselt er mit.
- **Tooltip:** Die Zeile „Projekt“ nennt den Namen des Projektordners, etwa „termhub“.
- **Der angezeigte Tab** ist neutral hervorgehoben (Fläche, Rand, fetter Name); der Streifen seines Projekts sieht an ihm gleich aus wie an den anderen. Die Farben sind ein Kennzeichen, keine Hervorhebung, und mit keiner Farbe des [Status](#status-am-tab) zu verwechseln.
- **Fernsteuerung:** Projekt und Farbe bestimmt der Rechner, dem der Tab gehört; die Tabs eines anderen Rechners zeigen dessen Farben. Ändern kannst du sie dort nur, solange du ihn [steuerst](#steuern).
- **Nicht dabei:** Farben in der Befehlspalette, in den Hinweisen und im Aufgaben-Tab, eigene Farben ausserhalb der Palette, eine Farbe pro Gruppe statt pro Projekt und ein Worktree mit der Farbe seines Haupt-Repositorys.

### Befehlspalette

`Ctrl+Shift+P` öffnet sie, aus jedem Tab heraus. Oben steht das Suchfeld, darunter die Gruppen „Tabs“ (Name, Ordner, Status-Symbol; Enter zeigt den Tab an; ein Tab in einer Gruppe heisst „Gruppenname › Tabname“) und „Befehle“:

| Befehl | Wirkung |
|---|---|
| Neues Terminal | wie `+` |
| Neues Terminal in … | Unterliste: zuletzt benutzte Ordner und „Ordner wählen …“, wie im Pfeil-Menü |
| Tab umbenennen | den aktiven Tab; fehlt beim Aufgaben-Tab |
| Tab schliessen | den aktiven Tab, mit Rückfrage nach denselben Regeln |
| Andere Tabs schliessen | nur, wenn es etwas zu schliessen gibt: bei einem einzelnen Tab weitere Tabs, in einer Gruppe weitere Tabs der Gruppe |
| Neue Gruppe | nur bei einem einzelnen Tab, nicht beim Aufgaben-Tab; wie im Rechtsklick-Menü am Tab ([Gruppen](#gruppen)) |
| Aus Gruppe nehmen, Gruppe umbenennen, Gruppe auflösen | nur bei einem Tab in einer Gruppe; wie in den Rechtsklick-Menüs |
| Farbe des Projekts … | nur bei einem Tab mit Projekt, nicht beim Aufgaben-Tab: Unterliste mit den acht Farben und „Automatisch“ für das Projekt des aktiven Tabs, wie im Rechtsklick-Menü ([Farbe pro Projekt](#farbe-pro-projekt)) |
| Aufgaben öffnen | zum [Aufgaben-Tab](#aufgaben-tab), wie der Knopf „Aufgaben“ |
| Zuletzt geschlossen … | Unterliste der letzten zehn geschlossenen Tabs (mit der Gruppe, in die ein Tab zurückkehrt); Enter öffnet den gewählten wieder |
| Einstellungen | öffnet die Einstellungen beim Bereich „Allgemein“ |
| Standardordner ändern | Ordner-Dialog wie „Ändern …“ in den Einstellungen |
| Tastenkürzel anzeigen | öffnet die Einstellungen beim Bereich „Tastenkürzel“ |
| Version kopieren | die Versionszeile aus den Einstellungen in die Zwischenablage |
| Rechner wach halten | Stufe „nur Rechner“ wählen und einschalten, wie im Pfeil-Menü am Schalter |
| Rechner und Bildschirm wach halten | Stufe „Rechner und Bildschirm“ wählen und einschalten |
| Wachhalten beenden | nur, solange der Rechner wach gehalten wird; wie ein Klick auf den Schalter |
| Zu Zuhause wechseln, Zu diesem Rechner wechseln | nur mit [Fernsteuerung](#umschalten): je ein Eintrag für jeden anderen erreichbaren Rechner, dazu zurück zum eigenen, solange ein anderer angezeigt wird |
| Exportieren …, Importieren … | wie unter „Daten“ in den Einstellungen ([Export und Import](#export-und-import)); auch beim Zuschauen |

- Rechts neben einem Befehl steht sein Tastenkürzel. Befehle für Claude gibt es bewusst keine; was einen aktiven Tab braucht, fehlt ohne ihn.
- **Suche:** unscharf. Die Zeichen müssen in dieser Reihenfolge vorkommen, nicht nebeneinander: „termhb“ findet „termhub“, „neu term“ findet „Neues Terminal“. Zusammenhängende Treffer und Wortanfänge zählen mehr. Vom Ordner eines Tabs zählen nur die letzten zwei Teile, und schwächer als der Name. Die Gruppe mit dem besten Treffer steht oben, bei gleich gutem Treffer Tabs vor Befehlen.
- **Bedienung:** Pfeiltasten wählen, Enter führt aus, Escape schliesst; in einer Unterliste führen Escape und die Rücktaste im leeren Suchfeld zurück. Ein Klick daneben schliesst die Palette. Danach ist der Fokus im Terminal. Solange die Palette offen ist, erreicht keine Taste das Terminal.
- Lange Pfade sind in der Mitte gekürzt (`C:\…\a\b\c`); der ganze Pfad steht im Tooltip.

### Ordner

- **Standardordner:** Hier starten neue Terminals (`+`, `Ctrl+Shift+T`, eine Shell aus dem Pfeil-Menü). Ohne Einstellung gilt der Benutzerordner. Eine Änderung gilt nur für neue Tabs; offene Tabs bleiben, wo sie sind.
- **Aktueller Ordner:** Jede Windows-Shell meldet THub bei jedem Prompt ihren Ordner (siehe [Shell-Integration](entwicklung.md#shell-integration-und-starter)); WSL-Tabs bleiben bei ihrem Startordner. THub zeigt ihn im Tooltip, nimmt ihn für „Duplizieren“, „Ordner im Explorer öffnen“ und „Pfad kopieren“ und startet den Tab nach einem Neustart dort.
- **Zuletzt benutzte Ordner:** die Startordner neuer Tabs (auch duplizierter) und der letzte Ordner eines Tabs beim Schliessen. Höchstens acht, neueste zuerst, ohne Doppelte, auch nicht als 8.3-Kurzname und Langform. Angeboten werden nur Ordner, die es noch gibt; die anderen bleiben gespeichert, etwa ein gerade nicht verbundenes Netzlaufwerk.
- **Rückfall:** Gibt es einen Ordner nicht mehr, startet der Tab im ersten, den es gibt: zuletzt aktiver Ordner → Startordner → Standardordner → Benutzerordner.

### Shells

- THub erkennt die installierten Shells selbst: PowerShell 7 (Standardort, PATH oder Store-Version), Windows PowerShell, Eingabeaufforderung (cmd), Git Bash (Standardorte oder Installationsort laut Registry, nie ein `bash.exe` aus dem PATH) und jede WSL-Distribution einzeln, ohne die internen von Docker Desktop.
- Standard-Shell ist PowerShell 7, sonst Windows PowerShell; in den Einstellungen wählbar.
- Jeder Tab behält seine Shell, auch über einen Neustart. Fehlt sie beim Start (etwa nach einer Deinstallation), läuft der Tab mit der Standard-Shell und zeigt einen Hinweis über der ersten Zeile; gibt es sie wieder, startet er wieder mit ihr.
- Profile laden wie gewohnt: die PowerShell-Profile, das AutoRun von cmd, bei Git Bash `/etc/profile` und `~/.bash_profile` usw. Ein eigener Prompt (etwa oh-my-posh) bleibt, wie er ist.
- In PowerShell-Tabs ist die Befehlsvorschau von PSReadLine aus (die graue Vorschau beim Tippen und die Listenansicht), auch wenn das Profil sie einschaltet. Das Profil selbst bleibt unverändert; ausserhalb von THub gilt es wie bisher.
- Die Shells laufen über dieselbe ConPTY wie im Windows Terminal (`OpenConsole.exe`, mit node-pty geliefert): Was eine Shell neu zeichnet, etwa beim Blättern im Befehlsverlauf mit den Pfeiltasten, kommt nach wenigen Millisekunden an statt erst nach rund 16.
- WSL-Tabs starten mit `wsl.exe -d <Distribution> --cd <Ordner>`, ohne Integration.

### Nach einem Neustart

Beim Beenden sichert THub alles. Beim nächsten Start ist es wieder da:

- **alle Tabs** in ihrer Reihenfolge, mit Namen und Shell; der zuletzt aktive Tab wird angezeigt.
- **Gruppen** mit ihren Namen, Tabs und gewählten Tabs (siehe [Gruppen](#gruppen)).
- **Die Seitenleiste** mit ihrer Breite, auf Symbolbreite zugeklappt oder nicht und mit den zugeklappten Gruppen (siehe [Tabs](#tabs)).
- **Normale Tabs** starten im zuletzt aktiven Ordner. Ihr früherer Inhalt steht ausgegraut im Scrollback über der neuen Eingabezeile, mit der Trennlinie „Wiederhergestellt · <Datum, Uhrzeit der Sicherung>“; eine Bewegung des Mausrads nach oben zeigt ihn. Laufende Programme kommen nicht zurück, nur die Shell.
- **Claude-Tabs** setzen ihre Session fort, siehe [Claude Code in THub](#claude-code-in-thub).
- **Der Aufgaben-Tab** mit der Breite des Claude-Fensters und ob es eingeklappt ist; Claude darin startet wie beim Öffnen (siehe [Aufgaben-Tab](#aufgaben-tab)).
- **Das Fenster** mit Grösse, Position und Maximiert-Zustand. Beim allerersten Start öffnet es maximiert. Liegt es ausserhalb aller Bildschirme (etwa nach dem Abziehen eines Monitors), öffnet es zentriert auf dem Hauptbildschirm.
- **Offene Punkte,** deren Hinweis du nicht geschlossen hast.
- **Die [Fernsteuerung](#fernsteuerung):** Vermittler, Freigabe und Kopplungen; THub verbindet sich von selbst wieder. Das Fenster zeigt nach dem Start immer den eigenen Rechner, und gesteuert wird er wieder von ihm selbst.

Gesichert werden pro normalem Tab die letzten etwa 1000 Zeilen mit Farben, ohne den Bildschirm von Vollbildprogrammen wie `vim` oder `less`: alle 30 Sekunden für Tabs mit neuer Ausgabe, beim Schliessen eines Tabs und beim Beenden (THub wartet dafür höchstens 2 Sekunden auf die Oberfläche). Bei einer Windows-Abmeldung oder einem Neustart von Windows schreibt THub sofort, mit dem zuletzt gesicherten Verlauf. Nach einem Absturz fehlen höchstens die letzten etwa 30 Sekunden.

**Nur eine Instanz:** Ein zweiter Start holt das bestehende Fenster nach vorne, auch aus minimiertem Zustand, und beendet sich sofort. So setzen nie zwei Instanzen dieselben Sessions fort.

### Status am Tab

Links vom Tab-Namen zeigt ein Symbol, was im Tab los ist; der Tooltip nennt es als Text.

| Symbol | Status | Wann |
|---|---|---|
| gedämpft `>_` bzw. Stern | Ruht | normales Terminal bzw. Claude-Tab, nichts los |
| violetter Stern, rotiert und pulsiert | Claude arbeitet | Claude schreibt eine Antwort oder führt dabei Werkzeuge aus, oder ein Agent, den Claude gestartet hat, rechnet noch, auch im Hintergrund nach dem Ende der Antwort |
| oranger Punkt mit Ping-Ring | Claude wartet auf dich | Claude oder einer seiner Agenten braucht eine Bestätigung oder stellt eine Rückfrage |
| roter Punkt | API-Fehler (noch nicht angeschaut) | Claudes Antwort endete mit einem API-Fehler (etwa „API Error: Connection lost mid-response“), während der Tab nicht sichtbar war; der Tooltip nennt die Art, etwa „API-Fehler: Verbindung während der Antwort verloren“. Verschwindet wie der grüne, sobald der Tab angezeigt wird, und sobald Claude dort wieder arbeitet |
| grüner Punkt | Claude ist fertig (noch nicht angeschaut) | Claude wurde fertig, und kein Agent rechnet mehr, während der Tab nicht sichtbar war; verschwindet, sobald er angezeigt wird |
| blauer, atmender Punkt | Prozesse laufen | im Terminal läuft ein Programm (Build, `npm run dev`); in einem Claude-Tab ein Programm, das Claude in der letzten Antwort gestartet hat |
| graues Pause-Symbol | Pausiert, wird beim Öffnen fortgesetzt | Claude-Session nach einem Neustart, noch nicht angezeigt |

- Trifft mehreres zu, gilt: pausiert → wartet → arbeitet → API-Fehler → fertig → Prozesse laufen → ruht.
- Nicht sichtbar heisst: nicht der aktive Tab, oder das Fenster ist nicht im Vordergrund.
- Die Kopfzeile einer zugeklappten Gruppe zeigt das Symbol ihres gewählten Tabs; ob ein anderer Tab der Gruppe wartet, einen API-Fehler hat oder fertig ist, zeigt ein Punkt (siehe [Gruppen](#gruppen)). Aufgeklappt zeigt jeder Tab sein Symbol selbst.
- Bei reduzierter Bewegung (Windows-Einstellung) stehen die Animationen still; nur der Stern dreht sich langsam.
- Wie THub die Zustände erkennt: [Status erkennen](#status-erkennen).

### Hinweise im Fenster

Wartet Claude in einem Tab, den du gerade nicht siehst, auf dich oder wird dort fertig, erscheint unten rechts im Fenster ein Hinweis mit Status-Symbol, Tab-Name und „Claude wartet auf deine Bestätigung.“ bzw. „Claude ist fertig.“ Bricht die Antwort mit einem API-Fehler ab, kommt statt „fertig“ der rote Hinweis „API-Fehler“ (siehe unten).

- Ein Klick auf die Karte zeigt den Tab an. Das `×` (beim Überfahren) nimmt nur den Hinweis weg, das Symbol am Tab bleibt. Die Karten nehmen dem Terminal nie den Fokus: Tippen geht weiter ins aktive Terminal, auch nach einem Klick auf das `×`.
- Pro Tab höchstens ein solcher Hinweis; ein neuer ersetzt den alten. Hinweise mehrerer Tabs stehen übereinander, der neueste oben. Reicht der Platz nicht, scrollt die Spalte; sie beginnt immer unter der Titelleiste.
- Die [Erinnerungen](#erinnerungen) an Aufgaben stehen nicht in diesem Stapel, sondern oben rechts unter der Titelleiste. Mit ihnen teilt sich der Stapel die Höhe: In einem niedrigen Fenster mit vielen Karten überdecken sich die beiden nie; jeder bekommt mindestens die Hälfte des Platzes, soweit er ihn braucht, und scrollt in sich.
- Die Hinweise (auch offene Punkte und der Fehler beim Wachhalten) verdecken nie, was du im sichtbaren Tab tippst, und auch nicht, was darunter steht, etwa Claudes Statuszeile und Modus oder eine Liste mit Vorschlägen: Steht die Eingabe unten, etwa Claudes Eingabefeld oder ein Prompt in der letzten Zeile, rücken sie über die Eingabe samt Claudes Linie darüber und gleiten nach `cls` wieder nach unten. Zur Eingabe halten sie denselben Abstand wie zum rechten Fensterrand. Sie bleiben, wo sie stehen, solange sie dort Platz haben, auch wenn sich Claudes Statuszeile ändert oder ein Hinweis dazukommt; nur wenn Claudes Eingabefeld selbst hoch- oder runterrückt, gleiten sie mit. Solange die Maus auf einer Karte steht, bleiben sie stehen.
- Wird ein Tab angezeigt, auf welchem Weg auch immer (Klick auf Hinweis oder Tab, Tastenkürzel, Schliessen des Nachbarn, Fenster kommt mit ihm nach vorne), verschwinden seine Hinweise „wartet“, „fertig“ und „API-Fehler“.
- **„Fertig“** verschwindet nach 6 Sekunden; die Zeit läuft, solange THub sichtbar auf dem Bildschirm ist und die Maus nicht auf der Karte steht, auch wenn du gerade in einem anderen Programm arbeitest. Ist THub minimiert, von anderen Fenstern ganz verdeckt oder der Bildschirm gesperrt oder aus, hält sie an und läuft danach mit der übrigen Zeit weiter. Ein nur teilweise verdecktes THub gilt als sichtbar, auch wenn gerade die Ecke mit den Hinweisen verdeckt ist. Die Linie am unteren Rand zeigt die übrige Zeit und steht still, solange die Zeit nicht läuft.
- **„Wartet“** bleibt, bis der Tab angezeigt wird oder Claude dort nicht mehr wartet.
- **„API-Fehler“** erscheint statt „fertig“, wenn Claudes Antwort mit einem API-Fehler abbricht: rot umrandet mit Fehlersymbol, „API-Fehler · <Tab>“ und darunter, was passiert ist. Etwa „Verbindung während der Antwort verloren. Die Antwort ist eventuell unvollständig.“, „Die API ist überlastet.“, „Ein Limit ist erreicht. Die Nachricht nochmals senden, sobald es zurückgesetzt ist.“ oder „Die Anmeldung ist abgelaufen oder der API-Schlüssel ungültig.“; bei einem anderen Fehler Claudes eigener Text. Er bleibt wie „wartet“ stehen, ohne Countdown, bis du den Tab anzeigst, ihn mit `×` schliesst oder Claude dort wieder arbeitet (etwa weil du die Nachricht nochmals schickst). Versucht Claude es selbst erneut (bei Überlastung oder einem Fehler der API bis zu zehnmal über rund 3 Minuten, im Terminal „retrying in …“), zeigt der Tab so lange „arbeitet“; gelingt es, gibt es keinen Fehler.
- Abschaltbar in den Einstellungen („Hinweise im Fenster“); dann gibt es keine, auch die stehenden verschwinden. Die Status-Symbole bleiben. [Erinnerungen](#erinnerungen) an Aufgaben und die [Kurzmeldung „Aufgabe erfasst“](#kurzmeldung-aufgabe-erfasst) kommen trotzdem.
- Für den Claude-Status gibt es keine Windows-Benachrichtigungen und kein Blinken in der Taskleiste. Windows-Benachrichtigungen kommen nur zu [Erinnerungen](#erinnerungen) an Aufgaben.
- **Von anderen Rechnern:** Mit der [Fernsteuerung](#hinweise-von-allen-rechnern) erscheinen im selben Stapel auch die Hinweise der Rechner, die du steuern kannst, mit dem Namen des Rechners vor dem Tab.

### Offene Punkte aus Claudes Antworten

Braucht Claude für den nächsten Schritt eine Entscheidung, Antwort oder Handlung von dir, schreibt es sie am Ende der Antwort in einen Abschnitt „Offene Punkte“, und THub zeigt sie unten rechts als eigenen Hinweis an: Aufzählungssymbol, Tab-Name, „Offene Punkte (n)“ und höchstens vier Punkte zu je höchstens zwei Zeilen (der ganze Text im Tooltip), darunter „+ k weitere“. Das ist die Ausnahme: Die meisten Antworten haben keine offenen Punkte, und eine blosse Frage oder ein Angebot am Ende („Soll ich auch noch …?“) ergibt keinen Hinweis.

- Ein Klick auf den Hinweis zeigt den Tab an und schliesst den Hinweis; `×` schliesst ihn, ohne den Tab anzuzeigen. Wechselst du nur zum Tab, bleibt er stehen, und er erscheint auch für den Tab, den du gerade siehst.
- Pro Tab höchstens einer: Eine neue Antwort mit offenen Punkten ersetzt ihn, eine ohne lässt ihn stehen. Er ersetzt den „Fertig“-Hinweis desselben Tabs (der grüne Punkt am Tab bleibt); kommt danach eine Antwort ohne Punkte, erscheint „fertig“ daneben. Neben „wartet“ kann er ebenfalls stehen.
- Nicht geschlossene Hinweise erscheinen nach einem Neustart wieder. Ein geschlossener Tab nimmt seinen Hinweis mit, auch beim Wiederöffnen kommt er nicht zurück. Endet Claude im Tab, bleibt er.
- Abschaltbar in den Einstellungen („Offene Punkte aus Claudes Antworten anzeigen“), unabhängig von „Hinweise im Fenster“. Ausgeschaltet verschwinden auch die stehenden Hinweise, und THub gibt Claude die Anweisung nicht mehr mit.
- Wie THub die Punkte findet: [Offene Punkte erkennen](#offene-punkte-erkennen).

### Fuss der Seitenleiste

Zeigt das Fenster einen Claude-Tab, steht unten in der [Seitenleiste](#tabs) ein Fuss mit dem Konto, dem Modell und seinem Effort-Level, dem Verbrauch deines Abos und den Kosten der Session; das Terminal reicht dann immer bis unten. Mit der [Tab-Leiste oben](#tab-leiste-oben) stehen dieselben Angaben stattdessen im Verbrauchsbalken unter dem Terminal.

```
✱ Privat ▾  Opus 5.5 · high
  Session ▰▰▰▰▰▱▱▱▱▱▱▱ 38 %     15:40
  Woche   ▰▰▰▱▱▱▱▱▱▱▱▱ 21 %  Mo 09:00
  API                  $4.12
```

- **In jedem Claude-Tab, und nur dort:** Der Fuss steht, sobald der angezeigte Tab eine Claude-Session hat, auch pausiert, in einer Gruppe und im [Aufgaben-Tab](#aufgaben-tab). In normalen Terminals gibt es keinen Fuss, die Liste der Tabs reicht dann bis unten; endet Claude in einem Tab, verschwindet er. Scrollt die Liste, bleibt er stehen. Ausschalten lässt er sich nicht.
- **Kopfzeile:** ein Stern und, ab zwei [Claude-Konten](#claude-konten), das Konto, mit dem der Tab läuft, als Knopf „Privat ▾“ (bei einem nicht angemeldeten Konto „Privat · nicht angemeldet“), dahinter gedämpft das Modell. Mit nur einem Konto steht vorne das Modell in voller Textfarbe. Hat Claude noch kein Modell gemeldet und gibt es nur ein Konto, entfällt die Kopfzeile, und der Stern steht vor den Limits.
- **Modell:** der Anzeigename des Modells, das im angezeigten Tab läuft.
- **Effort-Level:** hinter dem Modell, wie gründlich Claude in diesem Tab nachdenkt: `low`, `medium`, `high`, `xhigh` oder `max`, dieselben Wörter wie bei `/effort`. Ändern kannst du es in Claude mit `/effort`; der Fuss zeigt die neue Stufe gleich danach. Es ist immer die Stufe, die wirklich gilt: Kennt ein Modell `xhigh` nicht, steht nach `/effort xhigh` die Stufe da, die Claude stattdessen nimmt, und nach `/effort auto` die Vorgabe des Modells. Bei einem Modell ohne Stufen (etwa Haiku 4.5) steht nur das Modell da.
- **Session:** wie viel deines 5-Stunden-Fensters verbraucht ist, mit Mini-Balken aus 12 Segmenten und Prozent, dahinter gedämpft, wann es zurückgesetzt wird.
- **Woche:** dein Wochenlimit, ebenso mit Mini-Balken, Prozent und Reset.
- **API:** darunter, was die Session zum Listenpreis der API gekostet hätte, so wie Claude Code es berechnet. Nach einem Fortsetzen zählt Claude die früheren Kosten der Session mit; nach `/clear` beginnt eine neue Session bei $0.00.
- Ein Reset am selben Tag steht als Uhrzeit da („15:40“), an einem anderen Tag mit Wochentag („Mo 09:00“), ab einer Woche mit Datum. Ab 90 % ist ein Limit orange hervorgehoben. Ist ein Reset vorbei, zeigt der Fuss das Limit gedämpft mit 0 % und ohne Zeitpunkt, bis Claude einen neuen Stand meldet.
- **Tooltip** (Maus auf Session, Woche oder Kosten, er geht darüber auf): oben Konto und Modell, darunter die Kennung des Modells, das Effort-Level, die Kosten, die Restzeit bis zu jedem Reset, weitere Limits, falls Claude welche meldet, und „Stand 10:45 aus Tab „web““. Die Limits gelten für das ganze Konto, mit dem der Tab läuft; Claude kennt sie aus seiner letzten Antwort, THub nimmt den neuesten Stand aus allen Claude-Tabs dieses Kontos. Verbrauch an einem anderen Ort (ein anderes Terminal, claude.ai) zeigt der Fuss deshalb erst nach der nächsten Antwort in THub. Ab zwei Konten nennt der Tooltip unter „Andere Konten“ den letzten Stand jedes anderen Kontos („Firma: Session 40 %, Woche 12 % · Stand 10:45“) bzw. „noch keine Angaben“.
- **Konto:** Der Tooltip des Knopfs nennt E-Mail-Adresse und Organisation, wie Claude sie meldet. Ein Klick öffnet die Auswahl: siehe [Konto wechseln](#konto-wechseln).
- **Ohne Angaben:** Gedämpft „Noch keine Angaben von Claude“, bis Claude sich meldet (kurz nach dem Start). Ein Claude-Tab, der noch nichts gemeldet hat (frisch gestartet oder pausiert nach einem Neustart), zeigt die Limits seines Kontos, aber weder Modell und Effort-Level noch Kosten. Ohne Abo (mit API-Schlüssel) meldet Claude keine Limits; dann stehen nur Modell, Effort-Level und Kosten da. Der letzte Stand der Limits des heutigen Kontos übersteht einen Neustart von THub, der weiterer [Claude-Konten](#claude-konten) nicht.
- **Schmale Seitenleiste:** Unter 200 px Breite entfallen die Zeitpunkte der Resets und der Stern vor den Limits, und die Mini-Balken werden schmaler; der Tooltip nennt die Resets weiter. Zu Langes in der Kopfzeile endet mit „…“.
- **Auf Symbolbreite** stehen statt der Zeilen zwei schmale senkrechte Balken für Session und Woche, von unten gefüllt, ohne Angaben leer und gedämpft. Konto, Modell, Limits und Kosten nennt der Tooltip rechts daneben; das Konto lässt sich dort nicht wechseln.
- **Hinweise** unten rechts stehen rechts der Seitenleiste und verdecken den Fuss nie.
- Woher die Angaben kommen und warum Claude in THub keine eigene Statuszeile zeigt: [Verbrauch und Statuszeile](#verbrauch-und-statuszeile).

### Sprach-Knopf in Claude-Tabs

Links neben Claudes Eingabe, auf der Höhe des `❯`, steht ein runder Knopf mit einem Mikrofon. Damit sprichst du deinen Prompt, statt ihn zu tippen. Das Diktat macht Claude Code selbst; THub hält für dich die Leertaste.

1. Einmal einrichten: in Claude `/voice hold` eingeben. Das Diktat braucht die Anmeldung mit einem claude.ai-Konto.
2. Auf das Mikrofon klicken und sprechen. Solange die Aufnahme läuft, ist der Knopf rot; er pulsiert, sobald Claude zuhört und rechts über der Eingabe `listening…` zeigt.
3. Noch einmal klicken. Der Text steht in der Eingabe, der Fokus ist im Terminal, und Enter schickt ihn ab. Oder du drückst gleich `Enter`, statt noch einmal zu klicken: Dann endet die Aufnahme, und THub schickt den Text ab, sobald Claude ihn fertig eingesetzt hat.

- **Wo er steht:** in jedem Claude-Tab dieses Rechners und beim Claude im [Aufgaben-Tab](#aufgaben-tab). Nicht in normalen Terminals, nicht bei den Tabs eines anderen Rechners ([Fernsteuerung](#fernsteuerung): Claude hörte dort auf dessen Mikrofon) und nicht, solange ein anderer Rechner diesen steuert. Der Inhalt des Tabs steht dafür ein wenig weiter rechts; es passt gleich viel Text in eine Zeile wie ohne den Knopf.
- **Enter während der Aufnahme:** Solange THub auf den Text wartet, dreht sich am Knopf ein offener roter Ring. Je nach Verbindung dauert das eine halbe bis einige Sekunden; es geht genau ein Enter ab. Eine andere Taste, ein Klick auf den Knopf, ein anderer Tab und eine Rückfrage von Claude heben es auf, der Text bleibt dann stehen. Ist kein gesprochener Text dazugekommen, geht nichts ab, auch kein früherer Entwurf; ebenso, wenn Claude den Text mit `autoSubmit` schon selbst abgeschickt hat. Wird Claude in 15 Sekunden nicht fertig, sagt es ein Hinweis, und du drückst Enter selbst. `Shift+Enter` und andere Kombinationen verhalten sich wie sonst.
- **Was die Aufnahme beendet:** der zweite Klick, jede Taste im Terminal, ein anderer Tab, eine Rückfrage von Claude, das Ende von Claude und das Schliessen des Tabs. Hört Claude von sich aus auf, etwa weil die Verbindung abbricht, hört auch THub auf; für die nächste Aufnahme klickst du neu. Ein Wechsel in ein anderes Programm beendet sie nicht, auch nicht mit minimiertem Fenster. Nach 10 Minuten ist in jedem Fall Schluss.
- **Blass und ohne Wirkung** ist er, solange Claude auf eine Antwort von dir wartet, ein Menü offen ist oder du im Verlauf nach oben gescrollt hast.
- **„Das Diktat ist in Claude nicht bereit“:** Das Diktat ist aus oder auf `tap` gestellt. Gib `/voice hold` ein. THub liest das bei jedem Klick aus der `settings.json` des [Claude-Kontos](#claude-konten), mit dem der Tab läuft, und ändert sie nie.
- **„Claude nimmt gerade keine Eingabe an“:** Der Klick kam, während Claudes Eingabe nicht bereit war, und THub hat kurz gewartet. Klick einfach noch einmal.
- **„Claude hat nicht zu hören begonnen“:** THub hat die Leertaste gehalten, aber Claude hat die Leerzeichen als Text in die Eingabe geschrieben, etwa weil die Anmeldung fehlt, das Mikrofon gesperrt ist oder du in Claude eine andere Taste fürs Diktat gewählt hast. THub hört dann nach gut einer halben Sekunde auf und nimmt seine Leerzeichen wieder aus der Eingabe; dein Text bleibt, wie er war. Ist THub nicht sicher, dass ein Leerzeichen von ihm stammt, lässt es das stehen. Derselbe Hinweis kommt, wenn Claude hängt und fünf Sekunden lang gar nichts ausgibt.
- **Rot, aber er pulsiert nicht und es kommt kein Text:** Claude hört nicht zu, schreibt die Leerzeichen aber auch nicht in die Eingabe. Klick noch einmal und prüfe in Claude mit gehaltener Leertaste, ob das Diktat geht.
- **Ausschalten:** in den [Einstellungen](#einstellungen) unter „Allgemein“ → „Sprach-Knopf in Claude-Tabs“. Die Leertaste selbst funktioniert in Claude weiter.

#### Taste für die Aufnahme

Statt zu klicken, drückst du eine Taste. Du wählst sie in den [Einstellungen](#einstellungen) unter „Allgemein“ → „Taste für die Aufnahme“: auf „Keine“ klicken und die gewünschte Taste drücken. Escape bricht ab, `×` entfernt sie wieder.

- **Erlaubt** sind Tasten, mit denen du keinen Text schreibst (`F1` bis `F24` ausser `F2`, Pause, Einfügen, Rollen und Sondertasten der Tastatur), und Buchstaben, Ziffern und Leertaste mit `Ctrl+Alt`, `Ctrl+Shift` oder `Alt`. Geht eine Taste nicht, steht darunter, warum.
- **Sie wirkt wie ein Klick:** einmal drücken startet, noch einmal drücken beendet, der Text bleibt stehen. `Enter` beendet und schickt ab. In normalen Terminals, in Dialogen und in Eingabefeldern gehört die Taste weiter dem Programm bzw. dem Feld.
- **Auch in anderen Programmen** (Schalter darunter, Standard an): Die Aufnahme läuft in dem Claude-Tab, den THub zuletzt gezeigt hat, auch mit minimiertem Fenster; THub kommt nicht nach vorne. Unten in der Mitte des Bildschirms mit der Maus zeigt ein kleines Fenster, dass Claude zuhört, und in welchem Tab. Geht es nicht, sagt es für ein paar Sekunden, warum. Es nimmt nie den Fokus und lässt Klicks durch.
- **Solange THub läuft, bekommt kein anderes Programm diese Taste.** Während einer Aufnahme gehört auch `Enter` THub, gleich wo du bist: Es beendet sie und schickt den Text ab; danach gehört es sofort wieder dem anderen Programm. Ohne gewählte Taste oder mit ausgeschaltetem „Auch in anderen Programmen“ nimmt THub anderen Programmen auch `Enter` nicht weg.
- **„Diese Taste belegt schon ein anderes Programm“:** Dann wirkt sie nur in THub. Ebenso Tasten, die Windows nicht für ein Programm reservieren kann, etwa Pause.

### Rechner wach halten

Rechts in der Titelleiste, links neben dem Knopf „Aufgaben“, sitzt ein Schalter mit einem Pfeil daneben. Eingeschaltet hält THub den Rechner wach, solange THub läuft: Windows geht nach der eingestellten Zeit ohne Eingabe nicht in den Energiesparmodus, und lange Claude-Sessions, Builds oder Testläufe laufen weiter, während du nicht am Rechner bist.

| Stufe | Symbol | Wirkung |
|---|---|---|
| Nur Rechner (Standard) | Kaffeetasse | kein Energiesparmodus; der Bildschirm schaltet sich nach der eingestellten Zeit trotzdem aus und sperrt wie gewohnt |
| Rechner und Bildschirm | Bildschirm | zusätzlich bleibt der Bildschirm an und wird nicht abgedunkelt |

- **Ein- und ausschalten:** Klick auf den Schalter (Symbol und kleiner Schalter), mit der gewählten Stufe. Per Tastatur mit `Tab` hingehen, dann Leertaste oder Enter. Ausgeschaltet ist das Symbol gedämpft, eingeschaltet in voller Textfarbe. Der Tooltip nennt Zustand und Stufe.
- **Stufe wählen:** Der Pfeil öffnet ein Menü mit beiden Stufen; die gewählte hat ein Häkchen. Eine Wahl setzt die Stufe und schaltet ein; die schon laufende Stufe noch einmal zu wählen, ändert nichts.
- **Befehlspalette:** „Rechner wach halten“, „Rechner und Bildschirm wach halten“ und, solange es läuft, „Wachhalten beenden“. Ein Tastenkürzel gibt es nicht.
- **Durch die Freigabe:** Ist der Rechner für die [Fernsteuerung](#fernsteuerung) freigegeben, hält THub ihn auch ohne den Schalter wach (Stufe „nur Rechner“), ein Notebook nur am Netzteil; ein steuernder Rechner kann das bis zum nächsten Mal aussetzen. Der Schalter zeigt dabei weiter nur deine eigene Wahl, sein Tooltip zusätzlich „durch die Freigabe wach gehalten“, „auf Akku nicht durch die Freigabe wach gehalten“ bzw. „von Notebook ausgesetzt“. Einzelheiten unter [Wachhalten](#wachhalten).
- **Bleibt eingeschaltet:** Nach einem Neustart von THub hält es den Rechner mit derselben Stufe von selbst wieder wach. Ein Neustart des Rechners startet THub nur mit [Mit Windows starten](#mit-windows-starten); sonst beginnt das Wachhalten mit dem nächsten Start von THub.
- **Sauber:** THub ändert keine Energieeinstellungen und startet kein Skript. Es stellt bei Windows eine Anforderung, die endet, sobald du ausschaltest oder THub endet, auch nach einem Absturz. In einer Administrator-PowerShell zeigt `powercfg /requests` sie unter `SYSTEM` (in der zweiten Stufe auch unter `DISPLAY`) mit dem Grund „THub hält den Rechner wach“.
- **Wenn es scheitert:** Lehnt Windows die Anforderung ab (oder lässt sich die Verbindung zu Windows nicht herstellen), schaltet THub das Wachhalten sofort wieder aus, auch beim Start mit gespeichertem „an“, und zeigt unten rechts einen rot markierten Fehler-Hinweis: Fehlersymbol und roter Rand, Titel „Rechner wach halten ausgeschaltet“, darunter der Grund, etwa „Windows hat die Anforderung abgelehnt (Fehler 5).“ Der Schalter steht dann auf „aus“, damit du dich nicht auf ein Wachhalten verlässt, das nicht läuft. Erneut versuchen: den Schalter wieder einschalten. Scheitert umgekehrt das Ausschalten, heisst der Hinweis „Wachhalten liess sich nicht beenden“; Windows hält dann womöglich weiter wach, bis THub beendet wird.
- Der Fehler-Hinweis gehört zu keinem Tab. Er bleibt stehen, bis du ihn anklickst oder mit `×` schliesst, erscheint auch, wenn „Hinweise im Fenster“ aus ist, und steht höchstens einmal da.

**Grenzen**

- Deckel zuklappen, der Ein-/Aus-Knopf und „Energie sparen“ im Startmenü schicken den Rechner trotzdem in den Energiesparmodus.
- Im Akkubetrieb hebt Windows auf Rechnern mit Modern Standby die Anforderung 5 Minuten nach Ablauf der eingestellten Zeit auf. Über Nacht braucht der Rechner deshalb das Netzteil.
- Eine von der Firma vorgegebene Sperre nach Inaktivität umgeht THub nicht. Ob sie in der Stufe „Rechner und Bildschirm“ ausbleibt, hängt von ihrer Einrichtung ab.
- Ein Administrator kann die Anforderung übergehen (`powercfg /requestsoverride`). Der Ruhezustand bei fast leerem Akku greift weiterhin.

### Einstellungen

Das Zahnrad rechts in der Titelleiste öffnet die Einstellungen. Links stehen die Bereiche, rechts die Einstellungen des gewählten; der Dialog öffnet bei „Allgemein“. Mit den Pfeiltasten wechselst du in der Seitenleiste den Bereich (`Pos1` und `Ende` springen zum ersten bzw. letzten), mit `Tab` geht es in die Einstellungen. Jede Änderung wirkt sofort. Escape, ein Klick daneben oder „Fertig“ schliesst den Dialog, der Fokus geht zurück ins Terminal. Der Dialog behält beim Wechsel seine Grösse; ist ein Bereich höher als der Platz, scrollt nur er, Titel, Seitenleiste und „Fertig“ bleiben sichtbar.

| Bereich | Einstellung | Standard |
|---|---|---|
| Allgemein | **Standardordner:** „Ändern …“ öffnet den Ordner-Dialog, „Zurücksetzen“ stellt auf den Benutzerordner zurück | Benutzerordner |
| Allgemein | **Standard-Shell** für `+` und `Ctrl+Shift+T`, unter den erkannten Shells; offene Tabs behalten ihre Shell | PowerShell 7, sonst Windows PowerShell |
| Allgemein | **Mit Windows starten:** THub startet nach der Anmeldung bei Windows (siehe [Mit Windows starten](#mit-windows-starten)) | aus |
| Allgemein | **Sprach-Knopf in Claude-Tabs:** das Mikrofon neben Claudes Eingabe (siehe [Sprach-Knopf in Claude-Tabs](#sprach-knopf-in-claude-tabs)); Ausschalten beendet eine laufende Aufnahme | an |
| Allgemein | **Taste für die Aufnahme:** startet und beendet die Aufnahme statt eines Klicks (siehe [Taste für die Aufnahme](#taste-für-die-aufnahme)) | keine |
| Allgemein | **Auch in anderen Programmen:** Die Taste wirkt auch, wenn THub im Hintergrund oder minimiert ist | an |
| Allgemein | **Daten:** „Exportieren …“ und „Importieren …“ (siehe [Export und Import](#export-und-import)) | – |
| Darstellung | **Design:** System, Hell oder Dunkel | System |
| Darstellung | **Tabs:** „Tab-Leiste oben“ oder „Seitenleiste links“ (siehe [Tab-Leiste oben oder Seitenleiste links](#tab-leiste-oben-oder-seitenleiste-links)); wirkt sofort | Tab-Leiste oben |
| Darstellung | **Schriftgrösse im Terminal:** 8 bis 32, auch mit `Ctrl` + Mausrad | 14 |
| Hinweise | **Hinweise im Fenster** | an |
| Hinweise | **Offene Punkte aus Claudes Antworten anzeigen** | an |
| Aufgaben | **Erinnern ohne Uhrzeit um:** Uhrzeit für Termine und Fristen ohne Uhrzeit und für „Morgen früh“ (siehe [Erinnerungen](#erinnerungen)) | 09:00 |
| Claude-Konten | **Konten, Standard-Konto und Regeln nach Ordner** (siehe [Claude-Konten](#claude-konten)); beim Öffnen der Einstellungen holt THub den Anmeldestand jedes Kontos neu | nur das heutige Konto „Standard“ |
| Fernsteuerung | **Vermittler:** einrichten, Adresse mit „Kopieren“, Zustand, Zahl der Nachrichten heute, aktualisieren bzw. erneut hochladen, vergessen (siehe [Einrichten](#einrichten)) | nicht eingerichtet |
| Fernsteuerung | **Name dieses Rechners**, so sehen ihn die anderen Rechner | der Name in Windows |
| Fernsteuerung | **Dieser Rechner darf gesteuert werden** (die [Freigabe](#freigabe)), mit Rückfrage; geht erst mit eingerichtetem Vermittler | aus |
| Fernsteuerung | **Rechner wach halten, solange die Freigabe an ist**, Notebooks nur am Netzteil (siehe [Wachhalten](#wachhalten)) | an |
| Fernsteuerung | **Dürfen diesen Rechner steuern** mit „Rechner koppeln“ und **Diese Rechner kann ich steuern** mit „Mit Code koppeln“, je mit „Entfernen“ (siehe [Koppeln](#koppeln)) | leer |
| Tastenkürzel | die [Übersicht der Tastenkürzel](#tastenkürzel), nur zum Lesen | – |

„Konten verwalten …“ in der Auswahl des Kontos im [Fuss der Seitenleiste](#fuss-der-seitenleiste) bzw. im Verbrauchsbalken öffnet die Einstellungen beim Bereich „Claude-Konten“, „Tastenkürzel anzeigen“ in der Befehlspalette beim Bereich „Tastenkürzel“.

**Version:** Unten in der Seitenleiste der Einstellungen steht gedämpft die Version, etwa „THub 0.2.0“; „Entwicklung“ dahinter heisst, dass THub unpaketiert läuft (`npm start`). Ein Klick kopiert die Zeile in die Zwischenablage, ebenso der Befehl „Version kopieren“ in der Palette. Füge sie bei einer Fehlermeldung ein. Was sich je Version geändert hat, steht im [CHANGELOG](../CHANGELOG.md).

### Export und Import

Unter „Daten“ im Bereich „Allgemein“ der Einstellungen sicherst du deinen Stand von THub in eine Datei und holst ihn von dort wieder, etwa auf einem neuen Rechner (siehe [Umzug auf einen neuen Rechner](#umzug-auf-einen-neuen-rechner)). Beides gibt es auch in der Befehlspalette („Exportieren …“, „Importieren …“).

**Was in der Datei steht**, in drei Bereichen:

| Bereich | Inhalt |
|---|---|
| Einstellungen | alles aus den Einstellungen ausser den Claude-Konten: Standardordner, Standard-Shell, Design, Tabs oben oder links, Schriftgrösse, Hinweise, offene Punkte, Wachhalten, „Erinnern ohne Uhrzeit um“, „Mit Windows starten“, Sprach-Knopf; dazu Breite und Symbolbreite der Seitenleiste und die zuletzt benutzten Ordner |
| Tabs und Gruppen | je Tab Name, Ordner, Shell und die Claude-Session (damit sie sich fortsetzen lässt, wenn ihre Daten auf dem Rechner sind); die Gruppen mit Namen, Reihenfolge und ob sie in der Seitenleiste zugeklappt sind; der angezeigte Tab; die Farben der Projekte; die Ansicht des Aufgaben-Tabs |
| Aufgaben | alle Listen und Aufgaben mit Terminen, Fristen, Notizen und Erledigtem |

**Nie in der Datei:** Anmeldungen von Claude, die Konten selbst (Namen, Regeln, ihre Ordner), Gespräche von Claude, der Inhalt der Terminals (Verlauf), offene Punkte aus Claudes Antworten, Fenstergrösse und Limits, alles zur Fernsteuerung (Vermittler, Kopplungen, Schlüssel). Die Datei enthält keine Geheimnisse; sie ist lesbares JSON. Pfade zu deinen Projekten stehen aber darin.

**Exportieren …** öffnet den Speichern-Dialog von Windows. Vorgeschlagen ist `THub-Export-<JJJJ-MM-TT>.json` im Ordner des letzten Exports bzw. Imports, beim ersten Mal in „Dokumente“; der Filter zeigt `*.json`, und ein Name ohne Endung bekommt `.json`. Eine bestehende Datei ersetzt THub erst nach der Rückfrage von Windows. Die Datei enthält immer alle drei Bereiche; danach nennt oben rechts eine Kurzmeldung den Pfad. „Abbrechen“ schreibt nichts.

**Importieren …** öffnet den Öffnen-Dialog von Windows im Ordner des letzten Exports bzw. Imports, sonst in „Dokumente“; der Filter zeigt `*.json` und lässt sich auf „Alle Dateien“ umschalten. „Abbrechen“ ändert nichts. Dann:

1. THub prüft die gewählte Datei ganz, bevor es etwas ändert. Ist sie unlesbar, kein Export von THub oder aus einer neueren THub mit einem Format, das diese THub noch nicht kennt, sagt eine Meldung das, und nichts ändert sich. Was in einem Export unbrauchbar ist (etwa ein unbekanntes Design), gilt wie beim Start als Standardwert.
2. Eine Rückfrage nennt, von wann der Export stammt und aus welcher Version, und hat ein Häkchen für jeden enthaltenen Bereich, alle an. Ein Bereich, der in der Datei fehlt, ist ausgegraut. „Abbrechen“ ändert nichts.
3. „Importieren und neu starten“: THub schreibt zuerst den bisherigen Stand aller drei Bereiche als Export nach `%APPDATA%\THub\sicherungen\vor-import-<Zeit>.json`. Diese Sicherung lässt sich wie jeder Export wieder importieren. Lässt sie sich nicht schreiben, bricht THub ab, und nichts ändert sich.
4. THub beendet sich wie beim Schliessen und startet neu: Laufende Terminals enden, Claude-Sessions werden wie nach jedem Neustart fortgesetzt. Erst beim Beenden ersetzen die gewählten Bereiche den bisherigen Stand, jede Datei auf einmal; scheitert das, bleibt der alte Stand. Nach dem Neustart nennt eine Kurzmeldung oben rechts den Pfad der Sicherung bzw., was schiefging.

**Was beim Import gilt:**

- Die gewählten Bereiche **ersetzen** den bisherigen Stand; die übrigen bleiben, wie sie sind. Konten, Fernsteuerung, Fenster und Limits ändert ein Import nie.
- Werden die Tabs ersetzt, fällt der Verlauf der bisherigen Tabs weg, ebenso „Zuletzt geschlossen“; die Sicherung enthält beides nicht.
- **Ordner, die es nicht gibt:** Ein Tab behält seinen Ordner. Gibt es ihn auf diesem Rechner nicht, startet die Shell wie nach jedem Neustart im Standardordner bzw. im Benutzerordner.
- **Konten, die es nicht gibt:** Ein Tab, dessen Claude-Session oder gewähltes Konto zu einem Konto gehört, das es auf diesem Rechner nicht gibt, läuft wie nach dem Löschen eines Kontos: Die Session wird nicht fortgesetzt, eine neue startet nach dem Standard-Konto bzw. den Regeln nach Ordner. Die Liste „Allgemein“ und der Aufgaben-Tab bekommen den Aufgaben-Ordner dieses Rechners.
- **„Mit Windows starten“** kommt mit den Einstellungen; THub trägt sich nach dem Neustart bei Windows ein, wenn es an ist.

### Hell und dunkel

- **Design „System“** folgt Windows und zieht bei einem Wechsel in Windows sofort mit; „Hell“ und „Dunkel“ legen es fest. Die Wahl gilt für die Oberfläche, die Terminalfläche (je ein abgestimmtes Farbschema), die Fensterknöpfe und die Dialoge von Windows.
- **Eigene Titelleiste** ohne Windows-Rahmen, rechts die nativen Fensterknöpfe mit den Andock-Layouts von Windows 11; die Tabs stehen in ihr (Tab-Leiste) oder darunter links in der [Seitenleiste](#tabs). Mit der [Fernsteuerung](#fernsteuerung) kommen links, neben dem Knopf zum Zuklappen der Seitenleiste, der Umschalter zwischen den Rechnern und rechts, links neben „Rechner wach halten“, das Symbol der Freigabe dazu; zeigt das Fenster einen anderen Rechner, sind Titelleiste samt Fensterknöpfen und Seitenleiste petrolfarben. Deckender Hintergrund ohne Transparenz, neutrale Hervorhebung ohne Akzentfarbe, das Terminal als abgerundete Karte.
- **Schriftgrösse** aller Terminals zugleich: in den Einstellungen, mit `Ctrl` + Mausrad, `Ctrl` `+` / `Ctrl` `-` und `Ctrl` `0` (zurück auf 14). Die Terminals passen Spalten und Zeilen an, die Shells erfahren die neue Grösse. Der Zoom der ganzen Oberfläche ist abgeschaltet, und `Ctrl` + Mausrad scrollt das Terminal nicht.
- **Scrollbalken:** Claude-Tabs haben keinen Scrollbalken, auch der Claude im Aufgaben-Tab und ein Claude-Tab eines anderen Rechners nicht; durch den Verlauf scrollst du mit dem Mausrad oder mit `Shift+Bild hoch` / `Shift+Bild runter`. Normale Terminals zeigen rechts den Scrollbalken, sobald es Verlauf gibt, beim Überfahren und beim Scrollen.

## Tastenkürzel

Die Tabelle entspricht `SHORTCUTS` in [src/renderer/shortcuts.ts](../src/renderer/shortcuts.ts). In THub zeigt dieselbe Übersicht der Bereich „Tastenkürzel“ der Einstellungen, auch direkt über Befehlspalette → „Tastenkürzel anzeigen“. Sie entsteht aus dieser Tabelle, nach der auch die Tasten verarbeitet werden.

| Gruppe | Aktion | Kürzel |
|---|---|---|
| Tabs | Neues Terminal | `Ctrl+Shift+T` |
| Tabs | Tab schliessen | `Ctrl+Shift+W` |
| Tabs | Zuletzt geschlossenen Tab wieder öffnen | `Ctrl+Shift+Z` |
| Tabs | Nächster Tab | `Ctrl+Tab` oder `Ctrl+PageDown` |
| Tabs | Vorheriger Tab | `Ctrl+Shift+Tab` oder `Ctrl+PageUp` |
| Tabs | Zum ersten bis neunten Tab | `Ctrl+1` … `9` |
| Tabs | Tab umbenennen | `F2` |
| Bearbeiten | Kopieren | `Ctrl+Shift+C` oder `Ctrl+C` (nur mit Markierung) |
| Bearbeiten | Einfügen | `Ctrl+Shift+V` oder `Ctrl+V` |
| Darstellung | Schrift grösser | `Ctrl` `+` |
| Darstellung | Schrift kleiner | `Ctrl` `-` |
| Darstellung | Schriftgrösse zurücksetzen | `Ctrl` `0` |
| Darstellung | Schriftgrösse ändern | `Ctrl` + Mausrad |
| Fenster | Befehlspalette | `Ctrl+Shift+P` |
| Fenster | Aufgaben öffnen | `Ctrl+Shift+A` |
| Fenster | Sprachaufnahme starten und beenden | selbst gewählt, siehe [Taste für die Aufnahme](#taste-für-die-aufnahme) |
| Fenster | Rechner wechseln ([Fernsteuerung](#umschalten)) | `Ctrl+Shift+R` |

- `+`, `-` und `0` zählen nach dem erzeugten Zeichen, nicht nach der Tastenposition: Die Schweizer Tastatur (`+` auf Shift+1) und der Ziffernblock funktionieren, `Ctrl` `=` zählt wie `Ctrl` `+`.
- `Z`, `A` und `R` zählen nach dem erzeugten Buchstaben, also auch auf der Schweizer und der deutschen Tastatur, wo `Z` dort liegt, wo die US-Tastatur `Y` hat, und auf der französischen, wo `A` auf der Taste von `Q` liegt. Ohne lateinischen Buchstaben (etwa im russischen Layout) gilt die Position der US-Tastatur.
- Mit Alt oder AltGr ist nie ein Kürzel gemeint.
- `Ctrl+C` und `Ctrl+V` gehören weiter dem Programm im Terminal, wenn THub nichts zu kopieren bzw. selbst einzufügen hat: `Ctrl+C` ohne Markierung bricht ab, `Ctrl+V` in PowerShell ohne Claude fügt über PowerShell ein (siehe „Kopieren und Einfügen“).
- `Ctrl+Shift+R` wechselt bei genau einem erreichbaren Rechner, den du steuern kannst, zwischen ihm und dem eigenen hin und her, sonst öffnet es das Menü des Umschalters. Kannst du keinen Rechner steuern, geht die Taste ans Terminal.
- Alle anderen Tasten gehen ans Terminal, auch `Ctrl+K`.
- Solange ein Menü, ein Dialog oder die Befehlspalette offen ist oder ein Tab umbenannt wird, ruhen die Kürzel.
- `Ctrl+Tab`, `Ctrl+PageDown` / `Ctrl+PageUp` und `Ctrl+1` … `Ctrl+9` zählen die Einträge der Seitenleiste von oben nach unten bzw. die der [Tab-Leiste](#tab-leiste-oben) von links nach rechts; eine Gruppe zählt als ihr gewählter Tab, in der Seitenleiste auch aufgeklappt (siehe [Gruppen](#gruppen)).
- Mit der Maus: Doppelklick auf die Zeile eines Tabs bzw. die Kopfzeile einer Gruppe (in der Tab-Leiste auf den Tab bzw. den Gruppen-Tab) benennt um, die mittlere Maustaste schliesst einen Tab, Rechtsklick öffnet sein Menü bzw. das der Gruppe; Rechtsklick ins Terminal kopiert bzw. fügt ein, `Ctrl` + Klick auf einen Link öffnet ihn im Browser. Hat das Programm im Terminal die Maus eingeschaltet (Claude im Vollbild), gehören ihm Rechtsklick und `Ctrl` + Klick; mit zusätzlich `Shift` handelt THub.

## Aufgaben

THub merkt sich einmalige Aufgaben für dich: „Bis Montag muss ich noch den Installer testen“, „Für die Post sollte ich noch das Formular ausfüllen“. Du erfasst sie in normaler Sprache in jeder Claude-Session in THub, ohne etwas einzurichten, oder direkt im [Aufgaben-Tab](#aufgaben-tab). Dort siehst du sie links in der [Übersicht](#übersicht-und-zahl-am-knopf), änderst und löschst sie von Hand ([Bearbeiten und löschen](#bearbeiten-und-löschen)) und räumst die [Listen](#listen-verwalten) auf; die Zahl am Knopf „Aufgaben“ zeigt jederzeit, was ansteht. Zum Termin und zur Frist [erinnert](#erinnerungen) THub dich mit einem Hinweis und einer Windows-Benachrichtigung. Neue Aufgaben und Listen entstehen nur über Claude; jede neue Aufgabe zeigt oben rechts kurz eine [Kurzmeldung](#kurzmeldung-aufgabe-erfasst). Die Aufgaben liegen nur auf diesem Rechner im Datenordner von THub.

### Aufgaben-Tab

- **Öffnen:** der Knopf „Aufgaben“ (Haken im Kreis) in der Titelleiste links neben dem Zahnrad, `Ctrl+Shift+A` oder „Aufgaben öffnen“ in der Befehlspalette. Beim ersten Mal entsteht der Tab am Ende der Seitenleiste, danach springen Knopf und Kürzel zu ihm. Es gibt ihn höchstens einmal. Solange er angezeigt wird, ist der Knopf hervorgehoben.
- **Aufbau:** Links steht die [Übersicht](#übersicht-und-zahl-am-knopf) mit der Kopfzeile „Aufgaben“ und der Zeitleiste. Rechts läuft ein Claude, bei dem du Aufgaben direkt erfasst („Bis Freitag muss ich noch …“) und abfragst („Was steht an?“); was er anlegt oder ändert, steht sofort links.
- **Breite:** Die Linie zwischen den beiden Seiten lässt sich mit der Maus ziehen, mit dem Fokus darauf auch mit den Pfeiltasten. Das Claude-Fenster ist anfangs 40 % breit, höchstens 85 % und mindestens 15 %. Der Knopf rechts in der Kopfzeile klappt Claude ein; dann bleibt rechts ein schmaler Streifen „Claude“, ein Klick darauf klappt es wieder auf. Breite und Einklappen bleiben über einen Neustart. Eingeklappt läuft Claude weiter, in seiner bisherigen Breite.
- **Claude darin** läuft mit der Standard-Shell im Ordner `aufgaben` im Datenordner von THub, nie im Standardordner für neue Tabs. Der Tab startet Claude selbst über den [Starter](#wie-thub-claude-erkennt), beim ersten Öffnen mit einer neuen Session. THub merkt sich die Session des Tabs und setzt sie fort: nach dem Schliessen und Wiederöffnen, nach einem Neustart von THub und auch, wenn du Claude darin mit `/exit` beendet hattest. Hatte die Session noch keinen Prompt, beginnt eine neue. Beim allerersten Start fragt Claude, ob es dem Ordner vertraut.
- **Claude beendet:** Die Shell bleibt; `claude` startet es neu wie in jedem Tab, und THub merkt sich danach diese neue Session. Lässt sich die gemerkte Session nicht mehr fortsetzen (etwa weil Claude alte Sessions aufgeräumt hat), steht im Terminal „Claude-Session konnte nicht fortgesetzt werden“, und das nächste Öffnen beginnt eine neue.
- **Aufgaben aus diesem Claude** ohne genannte Liste kommen immer nach „Allgemein“, auch wenn Claude dort in einem anderen Ordner läuft.
- **Status und Verbrauch:** Der Tab zeigt den Status von Claude wie jeder Claude-Tab, ruhend den Haken im Kreis; unten in der Seitenleiste steht der [Fuss](#fuss-der-seitenleiste) mit Konto, Modell und Verbrauch.
- **Fester Tab:** Er heisst immer „Aufgaben“ und lässt sich verschieben, aber nicht umbenennen (weder mit Doppelklick noch mit `F2`), nicht duplizieren und in keine Gruppe nehmen. Diese Einträge fehlen in seinem Rechtsklick-Menü und in der Befehlspalette.
- **Schliessen** geht ohne Rückfrage, auch wenn Claude gerade arbeitet. Der Tab kommt nicht unter „Zuletzt geschlossen“, weil Knopf und Kürzel ihn wieder öffnen.
- **Nach einem Neustart** ist ein offener Aufgaben-Tab wieder da. Wird er nicht gleich angezeigt, ist er pausiert wie andere Claude-Tabs und startet Claude, sobald du ihn anzeigst.
- **Ältere THub:** Startest du mit demselben Datenordner eine ältere THub ohne Aufgaben-Tab, zeigt sie ihn als gewöhnlichen Claude-Tab im Ordner `aufgaben`.

### Übersicht und Zahl am Knopf

- **Zahl am Knopf:** Neben dem Haken im Knopf „Aufgaben“ steht die Zahl der überfälligen und der heute fälligen Aufgaben, also die der Gruppen „Überfällig“ und „Heute“. Sie ist rot, sobald eine Aufgabe überfällig ist, sonst neutral; steht nichts an, fehlt sie. Der Tooltip schlüsselt sie auf, etwa „Aufgaben (Ctrl+Shift+A) – 1 überfällig, 2 heute“.
- **Kopfzeile:** „Aufgaben“, daneben der Filter „Liste: alle ▾“, der Umschalter „Nach Zeit | Nach Liste“ und der Schalter „Erledigte“; ganz rechts der Knopf, der Claude einklappt. Ist die Übersicht schmal, stehen Filter, Umschalter und „Erledigte“ in einer zweiten Zeile. Alle drei bleiben über einen Neustart.
- **Zeitleiste** („Nach Zeit“): Die Übersicht links im Aufgaben-Tab zeigt die offenen Aufgaben in den Gruppen Überfällig, Heute, Morgen, Diese Woche, Später und Ohne Termin, nach denselben Regeln wie die Antworten von Claude (siehe „Abfragen“ unter [Erfassen und abfragen über Claude](#erfassen-und-abfragen-über-claude)). Leere Gruppen fehlen. „Überfällig“ steht rot zuoberst und enthält nur Aufgaben mit verstrichener Frist. Ein liegengebliebener Termin steht unter „Heute“ und zeigt sein altes Datum. In jeder Gruppe kommt zuerst, was früher ansteht.
- **Nach Liste:** Jede Liste ist eine Gruppe mit ihrem farbigen Punkt und der Zahl ihrer offenen Aufgaben, „Allgemein“ zuerst, die übrigen alphabetisch. Darin stehen die offenen Aufgaben in der Reihenfolge der Zeitleiste. Auch Listen ohne offene Aufgaben stehen da („Keine offenen Aufgaben.“), damit du sie [verwalten](#listen-verwalten) kannst. Die Zeilen nennen ihre Liste hier nicht noch einmal.
- **Filter:** „Liste: alle ▾“ öffnet die Listen; wählst du eine, zeigen beide Ansichten nur ihre Aufgaben, und der Filter heisst etwa „Liste: Post“. „Alle Listen“ hebt ihn auf. Die Zahl am Knopf zählt immer alle Listen. Wird die gefilterte Liste gelöscht, gilt wieder „alle“. Hat die Liste keine offenen Aufgaben, steht „Keine offenen Aufgaben in ‚Post‘.“ da.
- **Erledigte:** Eingeschaltet stehen die erledigten Aufgaben durchgestrichen und mit dem Tag der Erledigung da („erledigt heute“, „erledigt Mo 30.11.“), die neuesten zuerst: nach Zeit in einer Gruppe „Erledigt“ am Ende, nach Liste am Ende jeder Liste. Ein Klick auf ihren Kreis öffnet sie wieder.
- **Zeile:** Kreis zum Abhaken, Titel, die Liste als farbiger Punkt mit Namen, der Termin mit einer Glocke davor und die Frist mit einem Fähnchen davor („bis Fr 04.12.“). Die Glocke heisst: Dann erinnert dich THub. Das Fähnchen heisst: Bis dann muss es erledigt sein. Die Tooltips sagen es in Worten, etwa „Erinnerungen am Mo 07.12. und am Mi 09.12. um 09:00“ (mehrere am selben Tag: „Erinnerungen heute und um 14:00“) und „Frist: erledigt sein bis Fr 11.12.“, eine überfällige „Frist vorbei: sollte bis Mo 30.11. erledigt sein“. Liegt ein Wert heute, steht nur die Uhrzeit da, ein Termin heute ohne Uhrzeit heisst „heute“, eine Frist heute ohne Uhrzeit „bis heute“. Eine überfällige Frist ist rot, eine Frist heute orange, samt Fähnchen. In einer breiten Übersicht rücken Liste, Termin und Frist etwas weiter auseinander; in einer schmalen stehen sie unter dem Titel.
- **Mehrere Termine:** Hat eine Aufgabe mehrere Termine, steht in der Zeile der nächste, an den THub noch nicht erinnert hat (genauer: der früheste, dessen Erinnerung du noch nicht quittiert hast; sind alle quittiert, der letzte), dahinter gedämpft „+1“, „+2“ für die übrigen offenen, etwa „Mo 07.12. +1“. Der Tooltip auf der Glocke nennt alle. Nach diesem Termin ordnet die Zeitleiste die Aufgabe ein: Hast du die Erinnerung am Montag geschlossen, steht eine Aufgabe mit Terminen am Montag und Mittwoch am Dienstag unter „Morgen“.
- **Abhaken:** Ein Klick auf den Kreis hakt die Aufgabe ab; sie verschwindet aus der Zeitleiste und aus der Zahl. Sie bleibt als erledigt gespeichert, und Claude kennt sie weiter: „Das Zertifikat ist doch noch offen“ öffnet sie wieder, ebenso der Kreis bei eingeblendeten „Erledigten“.
- **Sofort aktuell:** Was Claude anlegt, ändert oder abhakt, steht sofort in der Übersicht und in der Zahl, auch wenn es in einem anderen Tab geschieht.
- **Mit der Uhr:** Zeitleiste und Zahl gehen mit der Uhr, jede Minute neu: Um Mitternacht rutscht eine Aufgabe von „Morgen“ nach „Heute“, und eine Frist um 14:00 ist ab 14:00 überfällig, ohne dass du etwas tun musst.
- **Leer:** Gibt es noch keine Aufgaben, steht ein kurzer Hinweis da: „Noch keine Aufgaben. Erfasse sie rechts mit Claude, etwa: ‚Bis Freitag muss ich noch …‘“. Sind alle erledigt, heisst er „Keine offenen Aufgaben“.
- **Mit der Maus** bleibt der Fokus bei Claude rechts: Abhaken, Aufklappen, Filter, Umschalter und „Erledigte“ nehmen ihn dem Terminal nicht weg. Erst ein Klick in ein Feld der aufgeklappten Aufgabe holt ihn dorthin.

### Bearbeiten und löschen

- **Aufklappen:** Ein Klick auf eine Zeile klappt sie auf, ein zweiter klappt sie wieder zu; mit der Tastatur geht es mit Enter auf dem Titel. Es ist höchstens eine Aufgabe aufgeklappt. Sie bleibt aufgeklappt, auch wenn du zwischendurch einen anderen Tab anzeigst, und die Übersicht steht danach wieder, wo sie war.
- **Angaben:** Aufgeklappt stehen unter der Zeile Titel, Notiz, Termine, Frist, Liste, „Erfasst am“ und bei erledigten Aufgaben „Erledigt am“, dazu der Papierkorb zum Löschen.
- **Titel und Notiz** ändern sich, sobald du das Feld verlässt; beim Titel auch mit Enter. Escape nimmt die Eingabe zurück. Ein leerer Titel ist nicht erlaubt, dann bleibt der alte. Die Notiz ist reiner Text und darf mehrere Zeilen haben.
- **Termin und Frist** sind je ein Datum mit optionaler Uhrzeit; ohne Datum gibt es keine Uhrzeit. Sie gelten, sobald du Datum und Uhrzeit verlässt oder Enter drückst; „Entfernen“ nimmt den Wert sofort weg, die Aufgabe kommt dann etwa nach „Ohne Termin“. Die Zeitleiste ordnet die Aufgabe sofort neu ein. Ein neuer Termin oder eine neue Frist gilt für die Erinnerungen als neu.
- **Mehrere Termine:** Eine Aufgabe kann bis zu zehn Termine haben, aber nur eine Frist. Jeder Termin ist eine eigene Zeile mit Datum, Uhrzeit und „Entfernen“; mit mehr als einem heisst die Beschriftung „Termine“. Ohne Termin steht eine leere Zeile da. **„+ Termin“** unter den Zeilen fügt eine leere Zeile an und setzt den Fokus in ihr Datum; sie gilt wie die übrigen beim Verlassen oder mit Enter, und eine Zeile ohne Datum fällt beim Verlassen ohne Änderung weg. Bei zehn Terminen fehlt der Knopf. Die Termine stehen immer nach Datum sortiert, am selben Tag der ohne Uhrzeit zuerst; ein doppelter Termin steht nur einmal da. Termine, deren Erinnerung du quittiert hast und die vorbei sind, stehen gedämpft da; ändern und entfernen lassen sie sich trotzdem. Vergangene Termine bleiben stehen, bis du sie entfernst.
- **Liste:** Die Auswahl nennt die bestehenden Listen; eine neue Liste entsteht nur über Claude.
- **Löschen:** Der Papierkorb löscht die Aufgabe ohne Rückfrage. Unten rechts erscheint „‚Installer testen‘ gelöscht“ mit „Rückgängig“. Rund 8 Sekunden lang (gezählt nur, solange THub sichtbar ist; mit der Maus auf dem Hinweis hält die Zeit an) holt „Rückgängig“ die Aufgabe genau so zurück, wie sie war, mit derselben Kennung. Danach oder nach `×` ist sie endgültig weg. Der Hinweis kommt auch, wenn „Hinweise im Fenster“ aus ist. Ist ihre Liste inzwischen gelöscht, kommt sie nach „Allgemein“.
- **Kennungen** gelöschter Aufgaben und Listen vergibt THub nie wieder, damit Claude mit „t5“ nie eine andere Aufgabe meint.

### Erinnerungen

- **Wann:** zum Termin einer offenen Aufgabe und, zusätzlich und orange, zu ihrer Frist („Frist erreicht“). Ein Termin oder eine Frist ohne Uhrzeit erinnert an diesem Tag um die Uhrzeit aus „Erinnern ohne Uhrzeit um“ in den [Einstellungen](#einstellungen), anfangs 09:00. Fallen Termin und Frist auf denselben Zeitpunkt oder werden sie zugleich fällig (etwa nach einem Neustart), kommt nur die Erinnerung zur Frist. Erledigte Aufgaben erinnern nie. Ein Termin, der beim Erfassen schon vorbei ist, erinnert sofort.
- **Mehrere Termine:** Jeder Termin erinnert für sich. Werden mehrere Termine einer Aufgabe zugleich fällig (etwa nach einem Neustart), gibt es eine einzige Erinnerung, und eine Reaktion darauf gilt für alle. Wird ein weiterer Termin fällig, während die Erinnerung zu einem früheren noch steht, bleibt es bei dieser Karte; die Windows-Benachrichtigung kommt aber neu, damit du es merkst. Steht nur die Erinnerung „Frist erreicht“, kommt zum Termin wie gewohnt eine eigene Karte „Aufgabe fällig“; steht schon ein Sammelhinweis, kommt der Termin dort zur Zeile der Aufgabe. Entfernst oder änderst du einen Termin, zu dem eine Erinnerung steht, verschwindet sie; einen weiteren Termin hinzuzufügen, lässt sie stehen. Ein entfernter und später wieder gesetzter Termin erinnert wieder.
- **Hinweis:** Oben rechts unter der Titelleiste erscheint „Aufgabe fällig · Liste“ bzw. „Frist erreicht · Liste“ mit dem Titel der Aufgabe und den Knöpfen „Erledigt“, „Später ▾“ und „Öffnen“. Er bleibt stehen, bis du reagierst, ohne Countdown, und kommt auch, wenn „Hinweise im Fenster“ aus ist. Er gehört zu keinem Tab; die Karte selbst ist nicht anklickbar, nur ihre Knöpfe, und sie nimmt dem Terminal den Fokus nicht.
  - **Oben rechts** steht er in einer Spalte mit der [Kurzmeldung „Aufgabe erfasst“](#kurzmeldung-aufgabe-erfasst): oben die Erinnerungen, in der Reihenfolge ihres Erscheinens (eine neue kommt unter die bisherigen), darunter die Kurzmeldungen. So bleibt eine Erinnerung an ihrem Platz, wenn Kurzmeldungen kommen und gehen. Die Hinweise von Claude, Fehler und „gelöscht“ bleiben unten rechts.
  - **Nichts weicht aus:** Wie die Kurzmeldung verdeckt die Spalte die obersten Zeilen rechts im Terminal; Menüs aus Seiten- und Titelleiste gehen über ihr auf, und die Knöpfe der Titelleiste bleiben frei. Mit den Hinweisen unten rechts teilt sie sich die Höhe, ohne sie je zu überdecken; reicht der Platz in einem niedrigen Fenster nicht, scrollt sie in sich (Mausrad). Was dann unten verborgen ist, auch eine eben gekommene Erinnerung oder Kurzmeldung, nennt ein Zeichen am unteren Rand, etwa „2 weitere unten“; ein Klick darauf scrollt hin. Von selbst scrollt die Spalte nicht, damit keine Erinnerung unter der Maus wegrückt.
  - Eine Erinnerung gleitet von oben herein wie die Kurzmeldung, mit reduzierter Bewegung (Windows-Einstellung) erscheint sie ohne Gleiten. Zeigt das Fenster gerade einen anderen Rechner ([Fernsteuerung](#fernsteuerung)), stehen die eigenen Erinnerungen trotzdem oben rechts.
  - **Erledigt** hakt die Aufgabe ab.
  - **Später ▾** öffnet sein Menü nach unten, ganz im Fenster, und bietet „In 1 Stunde“, „In 3 Stunden“ (ab jetzt, auf die Minute), „Morgen früh“ (morgen um die Uhrzeit aus „Erinnern ohne Uhrzeit um“, anfangs 09:00) und „Nächsten Montag früh“ (zur selben Uhrzeit, an einem Montag eine Woche später); rechts steht jeweils der neue Termin. Die Wahl setzt einen Termin mit Uhrzeit an die Stelle des Termins, zu dem die Erinnerung gehört; weitere Termine der Aufgabe bleiben. Bei „Frist erreicht“ kommt der neue Termin dazu, die Frist bleibt. Zum neuen Termin erinnert THub wieder.
  - **Öffnen** zeigt den Aufgaben-Tab mit der aufgeklappten Aufgabe; ein Filter, der sie verbergen würde, wird aufgehoben.
  - **`×`** schliesst nur; an der Aufgabe ändert sich nichts.
- **Quittiert** ist eine Erinnerung, sobald du reagierst: mit einem der Knöpfe, mit `×`, mit einem Klick auf die Windows-Benachrichtigung oder indem du die Aufgabe anders abhakst, löschst oder ihren Termin bzw. ihre Frist änderst, in der Übersicht oder über Claude. Eine quittierte Erinnerung kommt nicht wieder, auch nicht nach „Rückgängig“ beim Löschen; ein neuer Termin erinnert zu seiner Zeit. Eine Erinnerung ohne Reaktion kommt nach einem Neustart von THub wieder.
- **Viele auf einmal:** Bis zu drei Erinnerungen zur selben Zeit kommen einzeln, ab vier als Sammelhinweis „5 Aufgaben fällig“ mit den ersten Titeln und „Übersicht öffnen“. Kommen weitere dazu, zählt er hoch. „Übersicht öffnen“ öffnet den Aufgaben-Tab; es und `×` quittieren alle Erinnerungen darin.
- **Uhrzeit ändern:** Eine neue Uhrzeit unter „Erinnern ohne Uhrzeit um“ gilt, sobald du das Feld verlässt oder Enter drückst, nicht schon beim Tippen; auch „Fertig“ oder ein Klick neben den Dialog übernimmt sie. Escape schliesst den Dialog und nimmt eine angefangene Eingabe zurück. Sie wirkt sofort auf die Zeitleiste und auf alle Termine und Fristen ohne Uhrzeit: Was durch die neue Zeit schon fällig ist, erinnert gleich, das Übrige zur neuen Zeit. Eine unvollständige oder ungültige Eingabe gilt nicht; dann steht wieder die bisherige Zeit da.
- **Verpasst:** Erinnert wird nur, solange THub läuft. Was fällig wurde, während THub geschlossen war, erscheint beim nächsten Start: eine einzelne Erinnerung wie gewohnt, mehrere als Sammelhinweis „3 verpasste Erinnerungen“. Nach einem Ruhezustand des Rechners kommt eine fällige Erinnerung spätestens eine Minute nach dem Aufwachen. Damit THub auch nach einem Neustart des Rechners läuft, ohne dass du es von Hand öffnest, schalte [Mit Windows starten](#mit-windows-starten) ein.
- **Windows-Benachrichtigung:** Zu jeder Erinnerung kommt immer auch eine, selbst wenn THub im Vordergrund ist: Titel „Aufgabe fällig“, „Frist erreicht“ bzw. „5 Aufgaben fällig“, darunter „Installer testen · THub“ (Titel und Liste), ohne Knöpfe; mehrere werden gebündelt wie die Hinweise, und eine neue Sammel-Benachrichtigung ersetzt die alte.
  - Ein **Klick** darauf holt THub nach vorne, auch aus dem minimierten Zustand, und zeigt die Aufgabe aufgeklappt im Aufgaben-Tab; bei der Sammel-Benachrichtigung nur die Übersicht.
  - Reagierst du in THub, verschwindet sie auch aus dem Infocenter von Windows. Beendest du THub, schliesst es die noch offenen; was nicht quittiert ist, kommt beim nächsten Start wieder.
  - Unterdrückt Windows die Benachrichtigung, etwa mit „Nicht stören“, bleibt der Hinweis in THub.
  - **Grenze:** THub kann nur die Benachrichtigungen schliessen, die es seit seinem Start gezeigt hat. Benachrichtigungen aus einem früheren Lauf, etwa nach einem Absturz, bleiben im Infocenter, bis du oder Windows sie entfernst.

### Mit Windows starten

Erinnerungen kommen nur, solange THub läuft. Damit sie auch nach einem Neustart des Rechners kommen, ohne dass du THub von Hand öffnest, schalte in den [Einstellungen](#einstellungen) unter „Allgemein“ den Schalter **„Mit Windows starten“** ein. Er ist anfangs aus; THub ändert am Autostart nichts, solange du ihn nicht einschaltest.

- **Eingeschaltet** startet THub nach jeder Anmeldung bei Windows, mit sichtbarem Fenster wie bei einem Start von Hand. Was fällig wurde, während der Rechner aus war, erscheint dann als verpasste Erinnerung.
- **Im Autostart von Windows** steht THub danach unter seinem Namen, im Task-Manager unter „Autostart-Apps“ und in den Einstellungen von Windows unter „Apps“ → „Autostart“.
- **Ausgeschaltet** entfernt THub den Eintrag wieder.
- **Im Task-Manager deaktiviert:** Deaktivierst du THub dort, bleibt das so; THub schaltet den Eintrag nie von sich aus wieder ein, auch nicht nach einem Neustart. Der Schalter in THub bleibt dabei an. Erst Aus- und wieder Einschalten in THub aktiviert den Eintrag wieder.
- **Die Einstellung gilt:** Beim Start prüft THub den Eintrag und schreibt ihn nur, wenn er nicht zur Einstellung passt, etwa wenn er fehlt, obwohl der Schalter an ist, oder noch da ist, obwohl er aus ist.
- **Update und Deinstallation:** Ein neuer Installer über die installierte THub lässt den Eintrag stehen. Die Deinstallation entfernt ihn (siehe [Update und Deinstallation](#update-und-deinstallation)).
- **Neu installiert an einem anderen Ort:** Beim ersten Start trägt THub den neuen Ort ein. Hattest du den Eintrag im Task-Manager deaktiviert, ist er danach wieder aktiviert, weil THub den alten Eintrag nicht lesen kann.
- **Entwicklungsstart** (`npm start`): Der Schalter setzt keinen Eintrag; das tut nur die installierte THub.

### Listen verwalten

- **Menü:** In der Ansicht „Nach Liste“ hat jede Liste rechts neben ihrem Namen ein Menü (`…`) mit „Umbenennen“, den acht Farben und „Löschen…“.
- **Umbenennen** geschieht im Kopf der Liste, auch mit einem Doppelklick auf den Namen. Enter oder ein Klick daneben übernimmt den Namen, Escape bricht ab. Einen Namen, den eine andere Liste schon trägt (ohne Gross und Klein), nimmt THub nicht an: Das Feld sagt „Eine Liste ‚Post‘ gibt es schon.“ und bleibt nach Enter offen; ein Klick daneben lässt den alten Namen stehen. Ähnliche Namen sind von Hand erlaubt. Eine Projekt-Liste behält ihren Ordner: Aufgaben aus dem Projekt landen weiter in ihr, etwa wenn du „termhub“ in „THub“ umbenennst.
- **Farbe:** Eine der acht Listenfarben; die gewählte hat einen Haken.
- **Löschen…** fragt nach, etwa „Liste ‚Post‘ mit 4 Aufgaben löschen?“; gezählt werden offene und erledigte. Gelöscht werden die Liste und alle ihre Aufgaben, ohne „Rückgängig“. Eine leere Liste verschwindet ohne Rückfrage. Erfasst du später wieder eine Aufgabe im Projekt einer gelöschten Projekt-Liste, entsteht sie neu; ebenso „Allgemein“.

### Erfassen und abfragen über Claude

- **Erfassen:** Formuliere etwas als künftige Aufgabe für dich, etwa „Bis Freitag muss ich noch das Zertifikat erneuern“, „Ich sollte noch die Doku lesen“ oder „Merk dir, dass ich morgen den Installer teste“. Claude legt die Aufgabe an und bestätigt sie in einer Zeile mit Liste und genauem Datum samt Wochentag, etwa „Erfasst in Allgemein: Zertifikat erneuern, Frist Fr 04.12.2026“. So siehst du ein falsch verstandenes Datum sofort. Dazu erscheint oben rechts im Fenster kurz die [Kurzmeldung „Aufgabe erfasst“](#kurzmeldung-aufgabe-erfasst), auch wenn Claude in einem Tab arbeitet, den du gerade nicht ansiehst.
- **Keine Aufgabe** entsteht bei Arbeitsaufträgen an Claude („Pass die Tests an“) und nie von Claude aus, etwa aus Kommentaren im Code. Ist unklar, ob du eine Aufgabe für dich oder einen Auftrag an Claude meinst (mitten in der Arbeit „Bis Montag muss ich noch die Tests anpassen“), fragt Claude kurz nach.
- **Termin und Frist:** Der Termin sagt, wann du an die Aufgabe denken willst („Erinnere mich am Donnerstag an …“), die Frist, bis wann sie erledigt sein muss („Bis Freitag muss ich …“). Beides ist freiwillig und geht mit oder ohne Uhrzeit. Relative Angaben wie „morgen“, „nächsten Freitag“, „in 2 Stunden“ oder „Ende Monat“ rechnet Claude selbst um; die aktuelle Zeit nennt THub ihm bei jeder Antwort.
- **Mehrere Termine:** „Erinnere mich am Montag und am Mittwoch an den Bericht“ ergibt eine Aufgabe mit zwei Terminen, nicht zwei Aufgaben. „Erinnere mich zusätzlich am Freitag daran“ fügt derselben Aufgabe einen dritten hinzu. Eine Aufgabe hat bis zu zehn Termine und eine Frist. Claude bestätigt alle Termine mit Wochentag. Aufgaben, die vor diesem Update für zwei Termine doppelt angelegt wurden, führt THub nicht zusammen; das machst du von Hand.
- **Notiz:** Eine Aufgabe kann einen Text mitbekommen, etwa „Frist laut Mail vom Kunden, Formular liegt im Download-Ordner“.
- **Listen:** Ohne Angabe kommt eine Aufgabe in die Liste des Projekts, in dem du gerade arbeitest, sonst nach „Allgemein“. Nennst du eine Liste („Für die Post: …“, „für thub: …“), kommt sie dorthin. Wie das genau geht, steht unter [Wie eine Aufgabe ihre Liste findet](#wie-eine-aufgabe-ihre-liste-findet).
- **Abfragen:** „Was steht an?“ zeigt die offenen Aufgaben, gruppiert in Überfällig, Heute, Morgen, Diese Woche, Später und Ohne Termin; „Was steht diese Woche an?“ nur die bis Sonntag. In einem Projekt-Tab nennt Claude nur die Aufgaben des Projekts; „Was steht überall an?“ oder „alle“ zeigt alle Listen. Hat das Projekt noch keine Liste, kommen gleich alle. Überfällig ist eine Aufgabe, deren Frist vorbei ist: mit Uhrzeit ab dieser Minute, ohne Uhrzeit ab dem Tag danach. Eingeordnet wird nach dem früheren von Termin und Frist; eine Frist heute steht also unter „Heute“, auch wenn der Termin erst morgen ist. Termine und Fristen ohne Uhrzeit zählen dabei zur Uhrzeit aus „Erinnern ohne Uhrzeit um“ (anfangs 09:00). Auf Wunsch nennt Claude auch die erledigten.
- **Ändern und abhaken:** „Schieb den Installer-Test auf Freitag“, „Die Frist für das Formular fällt weg“, „Das Zertifikat ist erledigt“ und „Das Zertifikat ist doch noch offen“ tun, was sie sagen. Erledigte Aufgaben bleiben gespeichert.
- **Löschen kann Claude nicht,** damit durch ein Missverständnis nichts verloren geht. Bittest du darum, verweist Claude auf die Übersicht in THub.

### Kurzmeldung „Aufgabe erfasst“

Legt Claude eine neue Aufgabe an, erscheint oben rechts im Fenster, unter der Titelleiste, eine kleine Kurzmeldung. So siehst du, wann eine Aufgabe entstanden ist, auch wenn Claude sie in einem Tab anlegt, den du gerade nicht ansiehst, und keine entsteht unbemerkt. Die Spalte oben rechts teilt sie mit den [Erinnerungen](#erinnerungen): Stehen welche, stehen diese darüber und die Kurzmeldungen darunter.

- **Inhalt:** „Aufgabe erfasst · THub“ mit dem farbigen Punkt der Liste, bei einer eben entstandenen Liste „Aufgabe erfasst · neue Liste Post“. Darunter stehen der Titel in einer Zeile (ein langer endet mit „…“, ganz steht er im Tooltip), Termin mit Glocke und Frist mit Fähnchen wie in der [Übersicht](#übersicht-und-zahl-am-knopf), etwa „Do 03.12. 09:00“ und „bis Fr 04.12.“, mit mehreren Terminen der nächste und „+1“ für die übrigen („Mo 07.12. +1“; ein Termin heute ohne Uhrzeit heisst „heute“; passen beide nicht nebeneinander, etwa mit Jahr und Uhrzeit, steht die Frist darunter; ohne Termin und Frist fehlt die Zeile), und der Knopf „Rückgängig“. Ändert Claude die Aufgabe gleich danach, zeigt die Kurzmeldung schon den neuen Stand.
- **Dauer:** Sie verschwindet nach rund 5 Sekunden von selbst; die Linie am unteren Rand zeigt die übrige Zeit. Wie bei „fertig“ läuft die Zeit nur, solange THub sichtbar ist. Solange die Maus auf einer Kurzmeldung steht, halten alle an, damit unter der Maus nichts nachrückt; danach laufen sie mit der übrigen Zeit weiter.
- **Klick:** Ein Klick auf die Kurzmeldung öffnet den Aufgaben-Tab und klappt die Aufgabe auf, wie „Öffnen“ an einer [Erinnerung](#erinnerungen); ein Filter, der sie verbergen würde, wird aufgehoben. Die Kurzmeldung verschwindet dabei.
- **Rückgängig** löscht die eben erfasste Aufgabe wieder, etwa wenn Claude eine angelegt hat, die du nicht wolltest. Unten rechts erscheint dann wie beim [Löschen](#bearbeiten-und-löschen) in der Übersicht „„Installer testen“ gelöscht“, und dessen „Rückgängig“ holt sie zurück. `×` (beim Überfahren) nimmt nur die Kurzmeldung weg. Löschst du die Aufgabe in der Übersicht, verschwindet ihre Kurzmeldung ebenfalls.
- **Mehrere:** Legt Claude in einer Antwort mehrere Aufgaben an, stapeln sich die Kurzmeldungen nach unten, die neueste oben, höchstens drei. Darunter fasst eine Zeile den Rest zusammen, etwa „+2 weitere Aufgaben erfasst“; ein Klick darauf öffnet die Übersicht.
- **Immer:** Die Kurzmeldung kommt bei jeder neuen Aufgabe, aus jedem Tab, auch im Aufgaben-Tab selbst und auch, wenn „Hinweise im Fenster“ aus ist. Eine eigene Einstellung dafür gibt es nicht. Ändert oder erledigt Claude eine Aufgabe, kommt keine, das bestätigt Claude in seiner Antwort; ebenso keine für eine Aufgabe, die „Rückgängig“ nach dem Löschen zurückholt.
- **Ruhig:** Es gibt keine Windows-Benachrichtigung dazu, und die Kurzmeldung nimmt dem Terminal nie den Fokus, auch nicht mit ihren Knöpfen: Tippen geht weiter ins Terminal. Menüs aus Seiten- und Titelleiste gehen über ihr auf, und die Knöpfe der Titelleiste bleiben frei.

### Wie eine Aufgabe ihre Liste findet

- **Liste genannt:** „Für die Post: …“ oder „für thub: …“ kommt in diese Liste, egal in welchem Tab. Gross- und Kleinschreibung zählen nicht: „Für die post“ landet in „Post“. Gibt es die Liste noch nicht, entsteht sie.
- **Ähnlicher Name:** Ähnelt der genannte Name einer bestehenden Liste, legt Claude nichts an und fragt nach, etwa bei „Admn“ oder „Admins“ neben „Admin“. Meinst du die bestehende Liste, landet die Aufgabe dort; willst du wirklich eine neue, entsteht sie nach deinem Ja. Ähnlich heisst: höchstens ein Tippfehler (zwei vertauschte Buchstaben zählen als einer), wenn beide Namen länger als 5 Zeichen sind höchstens zwei, oder der eine Name ist der Anfang des anderen („Pos“ und „Post“, ab 3 Zeichen).
- **Keine Liste genannt, im Projekt:** Die Aufgabe kommt in die Liste des Projekts, in dem der Tab arbeitet. Das Projekt ist das Git-Repository, also der nächste Ordner mit `.git` vom Ordner des Tabs nach oben. So füllen alle Tabs im selben Repository dieselbe Liste, auch aus einem Unterordner. Ein Git-Worktree ist ein eigenes Projekt. Ohne Repository ist der Ordner des Tabs das Projekt. Massgebend ist der Ordner, in dem Claude gestartet wurde; ein `cd` danach ändert daran nichts.
- **Name einer Projekt-Liste:** Sie heisst wie der Ordner des Projekts, etwa „termhub“. Gibt es schon eine Liste mit diesem Namen ohne Ordner (etwa aus „für web: …“), wird sie zur Liste des Projekts; es gibt also nie zwei Listen „web“. Gehört der Name schon zu einem anderen Projekt, kommt der übergeordnete Ordner dazu: „web (kunde-b)“.
- **„Allgemein“:** Ohne Liste und ohne Projekt kommt eine Aufgabe nach „Allgemein“: in einem Tab im Benutzerordner, auf einer Laufwerkswurzel wie `D:\`, im Aufgaben-Ordner und immer aus dem [Aufgaben-Tab](#aufgaben-tab), auch wenn Claude dort in einem anderen Ordner läuft. Ist der Benutzerordner selbst ein Git-Repository (etwa für Einstellungsdateien), gilt das auch für seine Unterordner ohne eigenes Repository, etwa `Downloads`. So entsteht nie eine Liste mit deinem Benutzernamen.
- **Farben:** Jede Liste bekommt automatisch eine der acht Listenfarben, die am wenigsten benutzte; in der [Übersicht](#übersicht-und-zahl-am-knopf) steht sie als Punkt vor dem Namen der Liste.

### Wo die Werkzeuge gelten

- **Nur in Claude-Sessions in THub:** Der [Starter](#wie-thub-claude-erkennt) gibt Claude bei jedem Start und Fortsetzen die Datei `claude-mcp.json` mit (`--mcp-config`). Sie nennt den MCP-Server `thub` auf der lokalen Schnittstelle von THub mit fünf Werkzeugen. Claude in einem anderen Terminal, ohne Starter (etwa bei einer blockierenden Gruppenrichtlinie, mit vollem Pfad oder per `npx`) und in WSL hat die Werkzeuge nicht. Eine Session, die schon vor dem Update lief, bekommt sie erst nach einem neuen Start oder Fortsetzen. `/mcp` in Claude zeigt „thub · 5 tools“.
- **Ohne Rückfrage:** Die Hook-Datei gibt die Werkzeuge frei (`permissions.allow: ["mcp__thub"]`), auch im Modus mit Rückfragen. Startest du Claude mit einem eigenen `--settings`, fehlt diese Freigabe, und Claude fragt vor jedem Aufruf um Erlaubnis; die Werkzeuge funktionieren trotzdem.
- **Eigener Server `thub`:** Nennt ein eigenes `--mcp-config` einen Server namens `thub`, ersetzt er den von THub, weil Claude bei gleichem Namen die spätere Angabe nimmt und der Starter seine vorne ergänzt.
- **Verwaltete Einstellungen** deiner Firma können die Werkzeuge sperren oder die Freigabe aufheben:
  - Liegt `C:\Program Files\ClaudeCode\managed-mcp.json` vor, gibt THub Claude keine MCP-Konfiguration mit, weil Claude sonst gar nicht startet. Es gibt dann keine Werkzeuge.
  - Eine Liste erlaubter MCP-Server (`allowedMcpServers`) ohne passenden Eintrag oder ein Eintrag in `deniedMcpServers` sperrt den Server still, ohne Hinweis. Ein passender Eintrag wäre etwa `"serverUrl": "http://127.0.0.1:*/*"`.
  - Mit `allowManagedPermissionRulesOnly` gilt die Freigabe aus der Hook-Datei nicht; Claude fragt vor jedem Aufruf.

### Wo die Aufgaben liegen

- In `aufgaben.json` im Datenordner von THub, getrennt vom Zustand der Tabs. Was Claude bestätigt hat, ist schon gespeichert, auch wenn THub danach abstürzt oder hart beendet wird.
- **Mehrere Termine und ältere THub:** Seit es mehrere Termine gibt, schreibt THub die Datei in einer neuen Form (Version 2). Eine Datei einer älteren THub übernimmt es beim Start mit allen Aufgaben und ihrem Termin. Wechselst du danach auf eine ältere THub (0.6.0) zurück, sieht sie die Termine nicht und speichert die Aufgaben ohne Termine; Frist, Titel, Notiz und Liste bleiben.
- Ist die Datei beim Start unlesbar, legt THub sie als `aufgaben.json.corrupt-<Zeit>` beiseite, beginnt mit leeren Aufgaben und zeigt unten rechts einen rot markierten Hinweis „Aufgaben nicht lesbar“ mit dem Pfad. So lassen sich die Aufgaben notfalls retten. Der Hinweis gehört zu keinem Tab, erscheint auch, wenn „Hinweise im Fenster“ aus ist, und bleibt stehen, bis du ihn anklickst oder mit `×` schliesst.
- Der Ordner `aufgaben` im Datenordner ist der Ordner der Liste „Allgemein“ und der Arbeitsordner von Claude im Aufgaben-Tab.
- Ein Update und eine Deinstallation lassen die Aufgaben stehen, ausser du wählst beim Deinstallieren „Auch alle Daten von THub löschen“ (siehe [Update und Deinstallation](#update-und-deinstallation)).

## Claude Code in THub

Claude startest du wie gewohnt mit `claude`, ohne Knopf und ohne Einrichtung. THub erkennt den Start, zeigt den Status am Tab und setzt die Session nach einem Neustart fort.

### Wie THub `claude` erkennt

In jeder Windows-Shell (PowerShell 7, Windows PowerShell, cmd, Git Bash) überdeckt die Shell-Integration `claude` mit einem Ersatz: eine PowerShell-Funktion, ein doskey-Makro in cmd, eine Bash-Funktion. Alle rufen denselben mitgelieferten Starter auf, [`resources/shell/starter.ps1`](../resources/shell/starter.ps1), über `powershell.exe -NoProfile -NoLogo -ExecutionPolicy Bypass -File …\starter.ps1` mit den Argumenten wie getippt. Der Starter liest seine rohe Befehlszeile; so kommen beim echten `claude` genau dieselben Argumente an wie bei einem direkten Aufruf in derselben Shell, plus die ergänzten Optionen.

Der Starter

1. **findet das echte `claude`** im PATH, ohne den eigenen Ordner: pro Ordner `claude.exe` vor `claude.cmd`, nie `claude.ps1`. Findet er keines, schreibt er „claude wurde nicht gefunden“ und endet mit Exit-Code 1.
2. **reicht Hilfsaufrufe unverändert durch:** Unterbefehle (etwa `claude mcp list`, `claude update`), `-p`/`--print`, `-v`/`--version`, `-h`/`--help`, `--bg`/`--background`, `--desktop` und `--cloud`. Sie machen den Tab nicht zum Claude-Tab. Aufrufe mit eigener Session (`-p`/`--print`, `--bg`/`--background`, `--cloud`) fragen THub vorher nur nach dem [Claude-Konto](#claude-konten); alle anderen gehen ohne Anfrage an THub durch.
3. **fragt sonst THub** über die [lokale Schnittstelle](entwicklung.md#lokale-schnittstelle-und-hooks) (ohne Proxy, etwa 1 Sekunde Zeitlimit) und ergänzt `--mcp-config=<MCP-Konfiguration>` für die [Aufgaben](#aufgaben) und `--settings <Hook-Datei>`; bei einer neuen Session dazu `--session-id <Kennung von THub>` und `-n <Tab-Name>`, damit die Session in Claudes `/resume`-Liste wie der Tab heisst. Eigene Angaben gelten: Mit `-n` kommt kein zweites `-n`, mit `--resume`, `--continue` oder `--session-id` keine neue Kennung, mit eigenem `--settings` kein zweites (dann laufen keine THub-Hooks). `--mcp-config` kommt immer dazu, auch neben einem eigenen; mit `=`, damit Claude einen Prompt dahinter (`claude "Was steht an?"`) als Prompt liest. Läuft die Session mit einem weiteren [Claude-Konto](#claude-konten), setzt er `CLAUDE_CONFIG_DIR` auf dessen Ordner, nur für Claude, nie für die Shell.
4. **meldet** die Prozess-ID von Claude und am Ende Kennung und Exit-Code, auch nach `Ctrl+C`.

Ist THub nicht erreichbar, startet `claude` unverändert. In cmd fragt `Ctrl+C` nicht „Batchvorgang abbrechen?“, weil das Makro `powershell.exe` direkt aufruft.

**`~/.claude/settings.json` bleibt unberührt.** Die Hooks stehen in einer eigenen Datei `claude-hooks.json` im Datenordner von THub, die THub bei jedem Start neu schreibt und die der Starter mit `--settings` mitgibt. Ebenso liegt der MCP-Server für die Aufgaben in einer eigenen Datei `claude-mcp.json` daneben; Adresse und Tab setzt Claude aus der Umgebung des Terminals ein, das Token steht nicht darin. Claude führt sie zusätzlich zu deinen eigenen Hooks aus, und nur in Sessions, die in einem THub-Tab gestartet wurden. Sessions ausserhalb von THub merken davon nichts.

**Claude zeigt in THub nie deine eigene Statuszeile.** Die Hook-Datei setzt dafür eine eigene Statuszeile, die ihre Angaben an THub weitergibt und nichts anzeigt; THub zeigt Modell, Effort-Level, Verbrauch und Kosten stattdessen im [Fuss der Seitenleiste](#fuss-der-seitenleiste). So steht nichts doppelt, und das Terminal hat die Zeilen deiner Statuszeile mehr. Ausserhalb von THub zeigt Claude deine Statuszeile wie bisher. Abschalten lässt sich das nicht: Der Fuss nennt mit mehreren Konten auch das Konto des Tabs und ist der Ort, an dem du es wechselst (siehe [Verbrauch und Statuszeile](#verbrauch-und-statuszeile)).

Hilfen zur Fehlersuche: `THUB_STARTER_DEBUG=1` zeigt die gebaute Befehlszeile, `THUB_STARTER_DRYRUN=1` nur die Einordnung des Aufrufs, ohne etwas zu starten.

### Status erkennen

Die Hooks melden THub, was Claude tut; THub hört nur zu. Daraus folgt der Status am Tab:

- **arbeitet:** `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `PostToolUseFailure`. Ausserdem Enter oder eine Ziffer (die Antwort) in einem wartenden Tab, weil Claude nach einer Bestätigung bis `PostToolUse` nichts meldet.
- **wartet auf dich:** `PermissionRequest`, sofort, auch bei Rückfragen. Die verspätete `Notification` (`permission_prompt`, `elicitation_dialog`) zählt nur, wenn der Tab noch arbeitet und seit `PreToolUse` weder `PermissionRequest` noch `PostToolUse` kam.
- **ruht:** `Stop`; war der Tab dabei nicht sichtbar, wird er grün. Esc in einem arbeitenden oder wartenden Tab setzt ihn nach etwa 1,5 Sekunden ohne weiteres Hook-Ereignis auf „ruht“, ohne grün: Nach einer Unterbrechung meldet Claude nichts. Kommt nach einer Antwort etwa 3 Sekunden lang weder ein Hook-Ereignis (ausser `Notification`) noch ein neuer Prozess unter Claude, ruht Claude ebenfalls, ohne grün (so endet eine Ablehnung mit „No“); ein bestätigter langer Befehl bleibt violett, weil sein Prozess läuft.
- **API-Fehler:** `StopFailure` kommt statt `Stop`, wenn ein API-Fehler die Antwort beendet hat, mit der Art (`error`) und Claudes Text. War der Tab nicht sichtbar, wird er rot statt grün, mit dem Hinweis „API-Fehler“. Die Art liest THub aus `error` und, weil ein Verbindungsabbruch, ein Fehler 500 und eine Überlastung alle `server_error` melden, aus Claudes Text. Wie „fertig“ wartet der Fehler auf Agenten im Hintergrund.
- Pfeil- und andere Navigationstasten in einer Rückfrage ändern nichts, ebenso Antworten des Terminals (Fokus-Meldungen, Maus, Cursor-Position, Farben).
- **Agenten** (auch „Subagenten“; seit Claude Code 2.1.332 laufen sie standardmässig im Hintergrund): Solange ein Agent rechnet, den Claude gestartet hat, zeigt der Tab „arbeitet“, auch wenn Claude seine Antwort schon beendet hat. Grün und der Hinweis „fertig“ kommen erst, wenn alles fertig ist, und nur einmal.
  - THub führt die laufenden Agenten über `SubagentStart` und `SubagentStop`; `Stop` gleicht mit Claudes Liste der Hintergrund-Arbeit ab (`background_tasks`). Was ein Agent tut (Werkzeuge, Ereignisse mit `agent_id`), ändert nicht, was Claude selbst tut.
  - Endet ein Agent, bekommt Claude seinen Bericht und arbeitet damit von selbst weiter. Nach Claudes nächstem `Stop` wartet THub noch 3 Sekunden, ob über einen Agenten noch eine Meldung kommt; so erscheint „fertig“ nicht zweimal kurz hintereinander.
  - Eine Rückfrage aus einem Agenten zeigt „wartet auf dich“, wie eine von Claude selbst, mit Hinweis, wenn der Tab nicht sichtbar ist. Enter oder eine Ziffer beendet das Warten sofort, Esc nach etwa 1,5 Sekunden; rechnet der Agent danach weiter, ist der Tab wieder violett.
  - Esc betrifft nur Claude selbst: Rechnet danach noch ein Agent, bleibt der Tab violett, bis er fertig ist. Nach einer Unterbrechung kommt am Schluss kein grün, ausser Claude hat den Bericht des Agenten noch verarbeitet.
  - Ein Agent, den du in der Aufgabenliste (`/tasks`, Taste `x`) oder Claude selbst stoppt, zählt ab der Meldung an Claude nicht mehr.
  - `/clear` beendet laufende Agenten nicht; sie melden sich danach in der neuen Session, und der Tab bleibt violett, bis sie fertig sind.
  - Ein Tab, in dem nur noch ein Agent rechnet, fragt vor dem Schliessen nach („arbeitet“).
  - Befehle, die Claude im Hintergrund startet (Dev-Server), sind keine Agenten: Sie zeigen weiter „Prozesse laufen“.
  - Eine Claude-Session kennt diese Ereignisse erst, wenn sie mit der Hook-Datei dieser THub-Version gestartet oder fortgesetzt wurde; nach dem Update setzt THub die Sessions beim Neustart ohnehin neu fort.
  - **Bekannte Grenze:** Ungeprüft ist Esc, während ein Agent im Vordergrund rechnet (mit Haiku liess sich keiner erzeugen). Endete er dabei ohne `SubagentStop`, bliebe der Tab bis zum nächsten `Stop` von Claude violett.
- **Prozesse laufen:** Etwa alle 1,5 Sekunden fragt THub für alle Tabs zusammen einmal die Prozessliste von Windows ab (siehe [Prozess-Sonde](entwicklung.md#prozess-sonde)). In einem normalen Tab zählt jeder Nachfahre der Shell, sobald er in zwei Abfragen nacheinander vorkommt (kurzlebige Prompt-Helfer wie das `git.exe` von posh-git zählen so nicht); `conhost.exe` und `OpenConsole.exe` nie. Bei Git Bash zählen auch verwaiste MSYS-Programme (`sleep`, `ssh`, `vim`, `less`) mit dem Konsolen-Host des Tabs. In einem Claude-Tab zählen nur Nachfahren von Claude, die nach dem letzten Prompt gestartet sind, und nur, solange Claude ruht: Ein MCP-Server zählt nicht, ein während der Antwort gestarteter Dev-Server schon.
- Ohne Hooks (siehe unten) gibt es keinen Claude-Status; das Fortsetzen funktioniert trotzdem.

### Fortsetzen nach einem Neustart

- **Fortgesetzt** wird ein Claude-Tab mit Session-Kennung, in dem ein Prompt geschrieben wurde oder dessen Session nie per Hook bestätigt wurde. Das Zweite ist das Sicherheitsnetz, wenn Hooks gesperrt sind: Die Kennung hat THub beim Start selbst vergeben.
- **Nur der zuletzt aktive Tab startet sofort.** Die übrigen fortzusetzenden Claude-Tabs sind pausiert (graues Pause-Symbol): Sie haben weder Prozess noch Ansicht, bis sie angezeigt werden, auf welchem Weg auch immer. Ein pausierter Tab bleibt über weitere Neustarts pausiert. Ist der zuletzt aktive Tab ein normaler Tab, sind alle fortzusetzenden Claude-Tabs pausiert.
- Die Shell startet im **Ordner der Session** (fehlt er: Startordner, Standardordner, Benutzerordner), weil Claude nach `--resume` im aktuellen Ordner läuft, und führt einmal den Starter mit `--resume <Kennung>` aus. Claude läuft also in der Shell; nach dem Beenden bist du wieder dort. Claude-Tabs zeigen keinen alten Verlauf.
- **Nicht fortgesetzt** wird ein Claude-Tab ohne Kennung, mit einer bestätigten Session ohne Prompt oder mit einer Kennung, die nicht nur aus Buchstaben, Ziffern, `-` und `_` besteht: Er kommt als normales Terminal im Ordner der Session zurück, ohne Verlauf.
- **Schlägt das Fortsetzen fehl** (Claude endet mit einem Exit-Code ungleich 0, ohne sich vorher gemeldet zu haben, etwa bei einer unbekannten Kennung oder einem abgelehnten Vertrauensdialog), steht im Terminal „Claude-Session konnte nicht fortgesetzt werden“; der Tab bleibt als normales Terminal offen.
- **Läuft der Starter beim Fortsetzen nicht** (eine Gruppenrichtlinie ist erst nach dem Erfassen dazugekommen, `starter.ps1` fehlt oder die lokale Schnittstelle konnte nicht starten), ruft der Startbefehl `claude --resume <Kennung>` direkt auf, ohne Erfassung. Meldet der Starter nicht innerhalb von 30 Sekunden einen Start, wird der Tab ein normales Terminal: Die Session läuft darin ungestört weiter, und nach dem nächsten Neustart wird sie nicht wieder fortgesetzt. Kommt die Meldung später doch noch (sehr langsames Profil), ist der Tab wieder ein Claude-Tab. Die Frist beginnt erst mit dem Fortsetzen, bei einem pausierten Tab also erst beim Öffnen.
- **Beendest du Claude** (`/exit`, `Ctrl+C`), wird der Tab wieder ein normales Terminal im selben Ordner und kommt nach einem Neustart auch so zurück.
- **`/clear`, `/resume`, `/compact`:** THub übernimmt die neue Kennung aus `SessionStart`, nach einem Neustart kommt die richtige Session zurück.
- **Beendet THub sich selbst** (App beenden, Tab schliessen, Windows-Abmeldung), wird die Zuordnung eingefroren: Spätere Meldungen wie `SessionEnd` oder das Ende der Shell ändern sie nicht mehr. Sonst käme nach jedem Beenden jeder Claude-Tab als normales Terminal zurück.

### Offene Punkte erkennen

- **Anweisung an Claude:** Auf `SessionStart` antwortet THub bei eingeschalteter Einstellung mit `hookSpecificOutput.additionalContext`: Nur wenn Claude für den nächsten Schritt eine Entscheidung, Antwort oder Handlung von dir braucht, die es nicht selbst treffen oder erledigen kann, schreibt es sie am Ende der Antwort unter der Überschrift „Offene Punkte“ als kurze Aufzählung. Sonst lässt es den Abschnitt weg, und es füllt ihn nicht mit Angeboten, Vorschlägen oder einer Zusammenfassung. `SessionStart` kommt auch beim Fortsetzen, nach `/clear` und beim Kompaktieren, die Anweisung gilt also in jeder Session. Die Antwort ist JSON nur aus ASCII-Zeichen, damit sie über `curl.exe` unverändert ankommt.
- **Erkennung** am Ende einer Antwort (`Stop`, Feld `last_assistant_message`): eine Überschrift „Offene Punkte“, „Offene Fragen“, „Noch offen“ (auch „Noch offene Punkte/Fragen“), „Fragen an dich“, „Zu klären“, „Open points“ oder „Open questions“, als Markdown-Überschrift, fette Zeile oder Zeile mit Doppelpunkt; die Aufzählungspunkte darunter sind die offenen Punkte, Unterpunkte gehören zu ihrem Punkt. Nur dieser Abschnitt zählt: Eine Überschrift ohne Aufzählung darunter oder eine Frage am Ende der Antwort ergibt keinen Hinweis. Inhalt von Code-Blöcken zählt nie. Höchstens 20 Punkte zu je höchstens 300 Zeichen.

### Verbrauch und Statuszeile

- **Woher die Angaben kommen:** Claude Code gibt dem Befehl einer Statuszeile ein JSON mit Modell, Effort-Level, Kosten der Session und, bei einem Abo, den Limits des Kontos mit. Die Hook-Datei setzt als Statuszeile einen Befehl, der dieses JSON mit dem `curl.exe` von Windows an die lokale Schnittstelle von THub schickt. THub antwortet leer, deshalb zeigt Claude keine Statuszeile. Claude ruft den Befehl beim Start, nach jeder Antwort, nach `/clear`, `/effort` und `/model` und bei einer neuen Grösse des Terminals auf, nicht im Leerlauf.
- **Vorrang:** Die Statuszeile aus der Hook-Datei geht deiner eigenen (`~/.claude/settings.json`) und der eines Projekts vor, nur in Sessions, die THub startet. Setzt du dort `padding` oder `refreshInterval`, gilt das auch für THubs Statuszeile, weil Claude die Einstellungen zusammenführt.
- **Ohne `curl.exe`** (vor Windows 10 1803) setzt THub keine Statuszeile: Deine eigene bleibt, und der Fuss zeigt „Noch keine Angaben von Claude“. Ebenso, wenn du Claude mit einem eigenen `--settings` startest, wenn `"disableAllHooks": true` gesetzt ist oder wenn von Administratoren verwaltete Einstellungen eine Statuszeile vorgeben. Sonst zeigt Claude in THub deine eigene Statuszeile nie; einen Schalter dafür gibt es nicht mehr.
- **Mehrere Konten:** Die Statuszeile nennt kein Konto. THub ordnet jede Meldung dem Konto der Session des Tabs zu, aus dem sie kommt, und führt die Limits je Konto.
- Die Limits fragt THub nie selbst bei Anthropic ab und liest keine Zugangsdaten.

### Claude-Konten

Mit mehreren Claude-Konten, etwa einem Firmen-Abo und einem privaten Abo, läuft jede Claude-Session in THub mit dem Konto, das zu ihrem Ordner passt. Mit nur einem Konto ändert sich nichts.

- **Das heutige Konto** ist der Ordner `.claude`, den Claude auch ausserhalb von THub benutzt. Es steht als erstes Konto „Standard“ in den Einstellungen, lässt sich umbenennen (etwa in „Firma“), aber nicht entfernen. Für es lässt THub die Umgebung von Claude unverändert; ein selbst gesetztes `CLAUDE_CONFIG_DIR` gilt weiter.
- **Weitere Konten** legst du in den Einstellungen unter „Claude-Konten“ mit „+ Konto hinzufügen“ an. Jedes bekommt einen eigenen, leeren Konfigurationsordner im Datenordner von THub (`%APPDATA%\THub\claude-konten\k1`, `k2` …; benannt nach der Kennung, nicht nach dem Namen), mit eigener Anmeldung, eigenen Einstellungen, Plugins, eigenem Gedächtnis und Verlauf. Mit dem Häkchen „Einstellungen und persönliche CLAUDE.md vom Standard-Konto übernehmen“ (anfangs aus) kopiert THub beim Anlegen einmalig `settings.json` und `CLAUDE.md` aus dem Ordner des Standard-Kontos, sonst nichts. Namen sind eindeutig, ohne Unterschied von Gross- und Kleinschreibung, und nicht leer.
- **Umbenennen:** direkt im Namensfeld; Enter oder Verlassen übernimmt, Escape verwirft. Ein vergebener oder leerer Name zeigt eine Meldung unter dem Feld.
- **Anmeldestand:** Neben jedem Konto steht „angemeldet“ mit E-Mail-Adresse bzw. Organisation, wie Claude sie meldet, oder „nicht angemeldet“. THub fragt ihn mit `claude auth status` ab (rund 0,3 s, ohne Netz), beim Öffnen der Einstellungen, nach dem Ende einer Claude-Session (ab zwei Konten) und nach einer Anmeldung. „Angemeldet“ heisst nur, dass eine Anmeldung gespeichert ist; ob sie abgelaufen ist, merkt Claude erst bei der nächsten Anfrage.
- **Anmelden** öffnet einen Tab „Anmeldung · <Name>“ im Standardordner. Darin läuft `claude auth login` für dieses Konto: Claude öffnet den Browser für die Anmeldung mit einem Abo (claude.ai) und zeigt die Adresse und „Paste code here if prompted >“. Nach „Login successful.“ holt THub den Anmeldestand neu; der Tab bleibt ein normales Terminal, das du schliessen kannst. Den Ordner des Kontos setzt THub dabei nur für `claude`, nie für die Shell des Tabs.
- **Abmelden** (mit Rückfrage) meldet das Konto über `claude auth logout` ab, ohne Tab. Bestätigt Anthropic den Widerruf nicht (etwa ohne Netz), ist das Konto trotzdem abgemeldet; THub zeigt Claudes Warnung als Hinweis. Beim heutigen Konto ist Claude danach auch ausserhalb von THub abgemeldet; die Rückfrage sagt das.
- **Standard-Konto** (◉ vor dem Namen): Mit ihm starten neue Sessions ohne passende Regel und, solange du dort kein Konto gewählt hast, der [Aufgaben-Tab](#aufgaben-tab).
- **Regeln (Ordner → Konto):** „+ Regel hinzufügen“ öffnet den Ordner-Dialog; das Konto wählst du daneben. Eine Regel gilt für den Ordner und alle Unterordner, ohne Unterschied von Gross- und Kleinschreibung; passen mehrere, gewinnt die genaueste (der längste Pfad). Jeden Ordner gibt es nur einmal. Es zählt der Ordner, in dem Claude startet, also auch nach `cd`.
- **Welches Konto eine Session bekommt:** Setzt der Start eine Session fort, die THub kennt (`claude --resume <Kennung>`, Fortsetzen nach einem Neustart, Wiederöffnen eines geschlossenen Tabs), läuft sie mit ihrem Konto weiter, auch wenn sich eine Regel oder das Standard-Konto inzwischen geändert hat; mit einem anderen Ordner fände Claude sie nicht („No conversation found with session ID“). Sonst gilt das Konto, das du im Tab [von Hand gewählt](#konto-wechseln) hast, sonst die genaueste Regel, sonst das Standard-Konto. Der Aufgaben-Tab kennt keine Regel: Er startet mit dem von Hand gewählten Konto, sonst mit dem Standard-Konto, auch wenn sein Ordner unter eine Regel fällt. Geänderte Regeln gelten nur für neue Sessions. Dasselbe gilt für Aufrufe mit eigener Session, die nicht im Tab laufen: `claude -p …`/`--print`, `--bg`/`--background` und `--cloud` (mit `--resume <Kennung>` das Konto dieser Session); sie machen den Tab nicht zum Claude-Tab.
- **Tooltip:** Ab zwei Konten nennt der Tooltip eines Claude-Tabs sein Konto, ebenso der [Fuss der Seitenleiste](#fuss-der-seitenleiste) oben.
- **Entfernen** geht bei allen ausser dem heutigen Konto. Nutzt ein offener Tab das Konto (laufende oder fortzusetzende Session, von Hand gewählt oder gerade beim Wechsel darauf), nennt THub die Tabs und entfernt nichts. Sonst fragt THub zurück und nennt die Regeln, die mit dem Konto verschwinden. Der Ordner des Kontos bleibt liegen, mit Anmeldung und Verlauf; ein neues Konto bekommt immer einen neuen, leeren Ordner, auch mit demselben Namen. War es das Standard-Konto, ist danach wieder das heutige Konto Standard. Ein geschlossener Tab, dessen Session zu einem entfernten Konto gehörte, beginnt beim Wiederöffnen eine neue Session nach den Regeln.

**Gut zu wissen:**

- **Vertrauensfrage:** In einem neuen Konto fragt Claude beim ersten Start in jedem Ordner wieder, ob du ihm vertraust; das Vertrauen steht in `.claude.json` des Kontos. Ein neues Konto versucht beim ersten Start auch, den offiziellen Plugin-Marktplatz zu holen.
- **Unterbefehle im Tab** wie `claude mcp add …`, `claude plugin …` oder `claude auth …` reicht der Starter ohne THub durch: Sie gelten immer dem heutigen Konto bzw. der Umgebung des Tabs, auch in einem Ordner mit Regel und auch, wenn ein weiteres Konto Standard ist. Ebenso `claude --version`, `--help` und `--desktop`. Für ein weiteres Konto setzt du `CLAUDE_CONFIG_DIR` dafür selbst, etwa in PowerShell `$env:CLAUDE_CONFIG_DIR = "$env:APPDATA\THub\claude-konten\k1"; claude mcp list` in einem eigenen Tab.
- **Verwaltete Einstellungen:** Legen Administratoren mit verwalteten Einstellungen von Claude Code eine Organisation oder Art der Anmeldung fest (`forceLoginOrgUUID`, `forceLoginMethod`), lässt sich ein privates Konto unter Umständen nicht anmelden. Das betrifft alle Konten auf dem Rechner, nicht nur THub.
- **Ausserhalb von THub** läuft Claude unverändert mit deinem normalen Ordner `.claude`. Die Entwicklungs-THub (`npm start`) hat mit ihrem eigenen Datenordner auch eigene Konten.
- **Fuss der Seitenleiste:** Er zeigt die Limits des Kontos des angezeigten Tabs. Den Stand weiterer Konten merkt sich THub nur, solange es läuft; nach einem Neustart steht dort „noch keine Angaben“, bis Claude in diesem Konto wieder antwortet.

#### Konto wechseln

Ab zwei Konten wechselst du das Konto eines Claude-Tabs im Fuss der Seitenleiste:

1. **Klick auf den Kontonamen** oben im [Fuss der Seitenleiste](#fuss-der-seitenleiste): Es öffnet sich eine Auswahl mit allen Konten, das aktuelle mit Haken, darunter je die E-Mail-Adresse bzw. „nicht angemeldet“ (THub holt den Anmeldestand beim Öffnen neu), und „Konten verwalten …“, das die Einstellungen beim Bereich „Claude-Konten“ öffnet.
2. **Ein anderes Konto wählen:** THub fragt zurück: „Claude in diesem Tab mit dem Konto „Privat“ neu starten? Das Gespräch beginnt neu.“ Arbeitet Claude gerade (oder wartet es auf deine Antwort), steht eine Warnung dabei, dass die laufende Antwort abgebrochen wird; läuft ein Programm, das Claude gestartet hat (der Tab zeigt „Prozesse laufen“, etwa ein Dev-Server), eine Warnung, dass es beim Wechsel beendet wird. „Abbrechen“ ändert nichts.
3. **„Neu starten“:** THub beendet Claude im Tab samt allem, was Claude gestartet hat; die Shell des Tabs bleibt. Danach tippt THub den Startbefehl für eine neue Session in die Shell, und Claude startet im selben Ordner mit dem gewählten Konto. Der Fuss bleibt dabei stehen und nennt schon das neue Konto.

- **Das alte Gespräch** bleibt im Ordner des alten Kontos; THub setzt es nicht mehr fort. Ausserhalb von THub kannst du es mit diesem Konto noch fortsetzen.
- **Das Konto bleibt beim Tab:** Auch spätere neue Sessions im Tab (du tippst wieder `claude`) und Sessions nach einem Neustart von THub laufen mit dem gewählten Konto, vor jeder Regel, bis du wieder wechselst. Ein geschlossener und wieder geöffneter Tab behält es ebenso; im Aufgaben-Tab übersteht es auch das Schliessen. Setzt du mit `claude --resume <Kennung>` eine bekannte Session fort, läuft sie trotzdem mit ihrem eigenen Konto.
- **Endet Claude nicht:** Lässt es sich nicht innert 5 Sekunden beenden oder ist es 5 Sekunden nach dem Beenden noch nicht zu Ende, zeigt THub einen Fehler-Hinweis, und der Tab bleibt beim bisherigen Konto.
- **Ein entferntes Konto** gilt als nicht gewählt: Der Tab startet dann wieder nach Regeln und Standard-Konto.

### Ohne Claude Code

THub funktioniert als normales Terminal-Fenster, ohne Fehlermeldung beim Start. `claude` in einem Tab meldet „claude wurde nicht gefunden“ (Exit-Code 1). Lokale Schnittstelle und Hook-Datei gibt es trotzdem; sie stören nicht.

### Execution Policy und Gruppenrichtlinien

- Die PowerShell-Integration kommt per `-EncodedCommand`, nicht als Skriptdatei, und der Starter läuft mit `-ExecutionPolicy Bypass`. Eine lokal gesetzte Execution Policy blockiert also weder das eine noch das andere.
- Eine **Gruppenrichtlinie** (Ebene `MachinePolicy` oder `UserPolicy`) mit `AllSigned` oder `Restricted` würde den Starter trotz `Bypass` blockieren. THub prüft das beim Start versteckt (`Get-ExecutionPolicy -Scope MachinePolicy` und `UserPolicy`, parallel zum Start, ohne ihn zu verzögern). Steht dort eine solche Richtlinie, bekommen die Shells keinen Ersatz (`THUB_STARTER` fehlt): `claude` läuft direkt, ohne Fehler, aber ohne Erfassung, also ohne Status und ohne Fortsetzen. Ein Claude-Tab, der vor der Richtlinie erfasst wurde, wird nach dem Neustart noch einmal fortgesetzt und danach ein normales Terminal (siehe [Fortsetzen nach einem Neustart](#fortsetzen-nach-einem-neustart)).
- Solange die Prüfung läuft, nach 10 Sekunden ohne Antwort oder wenn PowerShell mit einem Fehler endet, bekommen die Shells den Ersatz. Lässt sich `powershell.exe` gar nicht starten, fehlt er, weil der Starter selbst ein `powershell.exe` ist.
- Scheitert die Integration selbst (Gruppenrichtlinie, Constrained Language Mode), startet die Shell trotzdem, nur ohne Integration. Im Constrained Language Mode richtet die PowerShell-Integration den Ersatz nicht ein.

### Hooks gesperrt, Proxy

- Ist `"disableAllHooks": true` gesetzt oder gibst du ein eigenes `--settings` an, laufen keine THub-Hooks: Der Status fehlt, das Fortsetzen funktioniert über das Sicherheitsnetz trotzdem. Mit eigenem `--settings` fragt Claude ausserdem vor jedem Aufgaben-Werkzeug um Erlaubnis. Ob von Administratoren verwaltete Einstellungen mit `allowManagedHooksOnly` auch Hooks aus `--settings` sperren, ist nicht dokumentiert; das Sicherheitsnetz deckt das Fortsetzen ab.
- `NO_PROXY` wird in jedem Terminal um `127.0.0.1,localhost` ergänzt, damit Claudes HTTP-Hooks nicht über einen Firmen-Proxy laufen; Starter und `curl.exe` fragen THub ohnehin ohne Proxy.

## Fernsteuerung

THub auf einem Rechner zeigt und steuert die Tabs von THub auf einem anderen Rechner, etwa die Claude-Sessions zuhause vom Notebook aus: Status sehen, Rückfragen beantworten, tippen, neue Tabs öffnen. Ausgeführt wird alles auf dem anderen Rechner. Ausser THub braucht es keine Software, kein VPN und keinen offenen Port im Router: Beide THub verbinden sich nach aussen mit einem kleinen **Vermittler** in deinem eigenen, kostenlosen Cloudflare-Konto, den THub selbst einrichtet. Er reicht nur Pakete weiter, die die Rechner selbst verschlüsseln; lesen kann er sie nicht.

In diesem Abschnitt heisst der Rechner, der gesteuert wird, „Zuhause“, und der, an dem du sitzt, „Notebook“. Jede THub kann beides sein, auch gleichzeitig.

- **Ohne Einrichtung ändert sich nichts:** Solange kein Vermittler eingerichtet ist, verbindet sich THub mit nichts und legt keine Datei dafür an. Neu sind nur der Bereich „Fernsteuerung“ in den [Einstellungen](#einstellungen) und die Zeile „Rechner wechseln“ in der Übersicht der [Tastenkürzel](#tastenkürzel); `Ctrl+Shift+R` geht ans Terminal, bis du einen Rechner steuern kannst.
- **Freigabe:** eine Einstellung eines Rechners: Gekoppelte Rechner dürfen ihn steuern. Sie ist anfangs aus.
- **Kopplung:** Zwei Rechner kennen sich, und der eine darf den anderen steuern; sie gilt für eine Richtung.
- **Steuerung:** Sie liegt immer bei genau einem Rechner. Er tippt und bestimmt die Grösse der Terminals; die anderen schauen zu.

### Einrichten

Einmal, auf einem deiner Rechner, meist dem, der gesteuert werden soll. Du brauchst ein Cloudflare-Konto; das kostenlose genügt, ein neues legst du bei Cloudflare mit deiner E-Mail-Adresse an.

1. **Einstellungen → „Fernsteuerung“:** Unter „Vermittler“ steht „noch nicht eingerichtet“, darunter zwei Schritte.
2. **„Schlüssel bei Cloudflare erstellen“** öffnet im Browser das Formular von Cloudflare für einen Zugangsschlüssel (API-Token), schon ausgefüllt mit dem Namen „THub“ und den zwei Berechtigungen, die THub braucht: Worker bearbeiten und Kontoeinstellungen lesen. Melde dich dort an, wähle bei mehreren Konten eines, lass das Formular, wie es ist, und erstelle den Schlüssel. Cloudflare zeigt ihn einmal an; kopiere ihn.
3. **Schlüssel einfügen** und „Einrichten“ klicken (oder Enter). Das Feld leert sich sofort wieder. Darunter steht, welcher Schritt gerade läuft: Schlüssel prüfen, `workers.dev`-Adresse lesen, vorhandenen Vermittler suchen, hochladen, auf `workers.dev` freischalten, auf die erste Antwort warten, speichern. Bis zum Speichern kannst du jederzeit abbrechen.
   - **Warten auf die erste Antwort:** Ist der Vermittler freigeschaltet, braucht THub den Schlüssel von Cloudflare nicht mehr. In einem neuen Konto stellt Cloudflare die neue Adresse erst nach und nach bereit; das kann bis zu einer halben Stunde dauern (im Probelauf rund 30 Minuten), THub wartet bis zu 45 Minuten. Darunter steht, woran es gerade liegt, etwa „Die Adresse ist im DNS noch nicht bekannt.“ THub fragt zuerst den DNS von Cloudflare über HTTPS und erst dann, wenn die Adresse dort mehrmals hintereinander bekannt ist, den Vermittler selbst; so merkt sich der DNS deines Netzes die noch fehlende Adresse nicht. Ist DNS über HTTPS gesperrt (etwa in einem Firmennetz), fragt THub den Vermittler nach zwei Minuten direkt, aber nur jede Minute.
   - **Du musst nicht dabeibleiben:** Du kannst die Einstellungen schliessen oder THub beenden. THub hat Adresse und Zugangsschlüssel verschlüsselt gespeichert und wartet nach dem nächsten Start von selbst weiter. „Abbrechen“ hält nur das Warten an; „Weiter warten“ fragt weiter, ohne Schlüssel von Cloudflare. Antwortet er auch nach 45 Minuten nicht, steht „Vermittler antwortet nicht“ mit dem letzten Grund da, ebenfalls mit „Weiter warten“. Ein angehaltenes Warten (abgebrochen oder gescheitert) bleibt auch nach einem Neustart angehalten, bis du „Weiter warten“ klickst; so ersetzt ein neuer Vermittler den bisherigen nie ohne dein Zutun.
4. **Nachfragen, nur wenn nötig:**
   - Gilt der Schlüssel für mehrere Konten, wählst du, in welches der Vermittler kommt.
   - Lässt Cloudflare den Schlüssel die Konten nicht auflisten, gibst du die Kontokennung ein (32 Zeichen); THub sagt, wo sie bei Cloudflare steht.
   - Hat das Konto noch keine `workers.dev`-Adresse (bei einem neuen Konto üblich), schlägt THub einen Namen vor (`thub-` und acht zufällige Zeichen) und legt sie mit „Anlegen“ an. Lässt Cloudflare das nicht zu, öffnet „Bei Cloudflare öffnen“ die Seite „Workers & Pages“ deines Kontos; lege die Adresse dort an und klicke in THub „Weiter“.
   - Steht im Konto schon ein Vermittler von THub, dessen Zugangsschlüssel dieser Rechner nicht kennt (etwa von einem anderen deiner Rechner), ersetzt THub ihn nicht von selbst. Meist koppelst du diesen Rechner besser mit jenem (siehe [Koppeln](#koppeln)). „Ersetzen …“ lädt ihn nach einer Rückfrage mit einem neuen Zugangsschlüssel hoch; alle Rechner, die mit ihm gekoppelt waren, verlieren die Verbindung und müssen neu gekoppelt werden.
5. **„Vermittler eingerichtet“:** Unter „Vermittler“ stehen jetzt seine Adresse mit „Kopieren“ und „verbunden“ bzw. „bereit, noch kein Rechner gekoppelt“. Den Schlüssel von Cloudflare hat THub nicht gespeichert, weder in einer Datei noch in einer Meldung. „Schlüssel bei Cloudflare löschen“ öffnet die Liste deiner Schlüssel bei Cloudflare; lösche ihn dort. Der Vermittler läuft ohne ihn weiter.

- **Der Vermittler** heisst `thub-` und sechs zufällige Zeichen; so beginnt auch seine Adresse, die auf `workers.dev` endet. Er läuft in deinem Konto als Worker mit einem Durable Object, im Rahmen des Gratis-Angebots von Cloudflare (siehe [Tageslimit und Bezahlangebot](#tageslimit-und-bezahlangebot)).
- **Fehler** nennen den Grund: „Schlüssel ungültig“, „Berechtigung fehlt“ (erstelle einen neuen Schlüssel über den Knopf, dann stimmen die Berechtigungen), „Cloudflare nicht erreichbar“, „Konto unbekannt“, „Vermittler antwortet nicht“, „Zugang abgelehnt“, „Tageslimit erreicht“ oder „Unerwartete Antwort“ mit der Meldung von Cloudflare. Scheitert es vor dem Freischalten, braucht ein neuer Versuch den Schlüssel noch einmal; er benutzt einen halb eingerichteten Vermittler weiter, statt einen zweiten anzulegen. Cloudflare zeigt einen Schlüssel nur einmal an: Hast du ihn nicht mehr, erstelle über „Schlüssel bei Cloudflare erstellen“ einen neuen, das geht schnell.
- **Mit einem neuen Konto geprüft** (Probelauf): Das Formular von Cloudflare kommt mit dem Namen „THub“ ausgefüllt, der Schlüssel darf die Konten auflisten (eine Kontokennung war nicht nötig), und THub legt die `workers.dev`-Adresse mit „Anlegen“ selbst an. Bis zur ersten Antwort dauerte es rund 30 Minuten, weil die neue Adresse erst nach und nach im DNS bekannt wurde; danach antwortete der Vermittler sofort. „Erneut hochladen …“ war nach wenigen Sekunden wieder eingerichtet. Die Wege von Hand oben (Kontokennung eingeben, Adresse bei Cloudflare anlegen) bleiben für Konten, in denen es anders ist.
- **Aktualisieren:** Braucht eine neuere THub einen neueren Vermittler, steht unter „Vermittler“ „Vermittler zu alt“ mit dem Knopf „Vermittler aktualisieren …“; sonst lädt „Erneut hochladen …“ ihn neu hoch. Beides braucht wieder einen Schlüssel von Cloudflare und behält Adresse und Zugangsschlüssel; alle Kopplungen bleiben.
- **„Vermittler vergessen …“** entfernt nach einer Rückfrage Adresse und Zugangsschlüssel von diesem Rechner, dazu alle seine Kopplungen in beide Richtungen, und schaltet die Freigabe aus. Den Knopf gibt es auch, solange ein hochgeladener Vermittler noch auf seine erste Antwort wartet; dann endet das Warten. Den Vermittler selbst entfernt es nicht; der bleibt bei Cloudflare, bis du ihn [dort löschst](#verlorenes-gerät-und-vermittler-löschen).

### Koppeln

Gekoppelt wird pro Paar und pro Richtung, an beiden Rechnern zugleich:

1. **Zuhause** (der Rechner, der gesteuert werden soll): Einstellungen → „Fernsteuerung“ → **„Dieser Rechner darf gesteuert werden“** einschalten. Die Rückfrage erklärt, dass gekoppelte Rechner damit vollen Zugriff haben (sie sehen alle Tabs und können darin alles tun, was du dort tun kannst), dass du das bei einem Firmengerät vorher mit der IT klären sollst und dass der Rechner nach einem Neustart erst wieder erreichbar ist, wenn du dich bei Windows angemeldet hast und THub läuft; [Mit Windows starten](#mit-windows-starten) lässt sich dort gleich einschalten. Der Schalter geht erst, wenn ein Vermittler eingerichtet ist.
2. **Zuhause:** Unter „Dürfen diesen Rechner steuern“ **„Rechner koppeln“**. THub zeigt die Adresse des Vermittlers und einen Code wie `K7PM-4XWD`, der zehn Minuten gilt; die Restzeit läuft daneben.
3. **Notebook:** Unter „Diese Rechner kann ich steuern“ **„Mit Code koppeln“**, Adresse und Code eingeben (Gross- und Kleinschreibung, Leerzeichen und Bindestrich zählen nicht), „Koppeln“. Auf dem Notebook muss dafür nichts eingerichtet sein und nichts bei Cloudflare geschehen: Den Vermittler bekommt es beim Koppeln mit.
4. **Beide** zeigen dieselbe sechsstellige Prüfzahl. Vergleiche sie. Stimmt sie, klicke auf Zuhause „Erlauben“ und auf dem Notebook „Zahl stimmt überein“, in beliebiger Reihenfolge. Stimmt sie nicht, klicke „Ablehnen“ bzw. „Abbrechen“; dann ist nichts gekoppelt. Die Prüfzahl schützt davor, dass sich jemand dazwischenschaltet, auch der Vermittler selbst.
5. **Fertig:** Das Notebook steht auf Zuhause unter „Dürfen diesen Rechner steuern“, Zuhause auf dem Notebook unter „Diese Rechner kann ich steuern“ mit „erreichbar“.

- **Eine Richtung:** Das Notebook darf Zuhause steuern, nicht umgekehrt. Soll auch Zuhause das Notebook steuern, koppelst du noch einmal in der Gegenrichtung (Freigabe und „Rechner koppeln“ auf dem Notebook). So wird dein Notebook nie von selbst steuerbar.
- **Der Code** gilt einmal, für einen einzigen Rechner, und nach zwanzig falschen Versuchen nicht mehr. Ein neues „Rechner koppeln“ ersetzt einen offenen Code. Verlässt du die Einstellungen mitten im Koppeln, bricht es ab.
- **Mehrere Rechner** koppelst du nacheinander genauso, etwa Zuhause, Büro und Notebook.
- **Anderer Vermittler:** Ist das Notebook schon mit einem anderen Vermittler eingerichtet, fragt THub vor dem Koppeln nach: Ein Wechsel trennt alle bisherigen Kopplungen des Notebooks und schaltet seine Freigabe aus.
- **Kopplungen bleiben** über einen Neustart und ein Update von THub. Beim Verbinden fragt THub nichts mehr; deine Windows-Anmeldung ist der Schutz.
- **Name:** Jeder Rechner heisst anfangs wie in Windows. Unter „Name dieses Rechners“ gibst du ihm einen eigenen, etwa „Zuhause“ (höchstens 40 Zeichen). Verbundene Rechner sehen ihn sofort, die anderen bei der nächsten Verbindung.
- **Die Listen** zeigen bei „Dürfen diesen Rechner steuern“ „verbunden“ oder „zuletzt verbunden am …“, bei „Diese Rechner kann ich steuern“ den Zustand: „erreichbar“, „nicht erreichbar“, „nicht freigegeben“ (dort ist die Freigabe aus), „Update nötig“ (mit dem Rechner, der es braucht) oder „nicht mehr gekoppelt“ (dort ist die Kopplung entfernt).
- **Entfernen** geht in beiden Listen, nach einer Rückfrage. Auf Zuhause endet eine bestehende Verbindung des Rechners sofort, und er kommt nicht mehr herein. Auf dem Notebook steht Zuhause danach als „nicht mehr gekoppelt“, bis du es dort auch entfernst.

### Freigabe

- **Symbol in der Titelleiste:** Solange die Freigabe an ist, steht rechts in der Titelleiste, links neben dem Schalter „Rechner wach halten“, ein Symbol, hervorgehoben, solange ein Rechner verbunden ist. Sein Tooltip nennt, wer verbunden ist; sein Menü die verbundenen Rechner, „Freigabe ausschalten“ und „Einstellungen …“.
- **Ausschalten** (dort oder in den Einstellungen) trennt alle Rechner sofort und gibt die Steuerung an diesen Rechner zurück. Die anderen zeigen ihn als „nicht freigegeben“; schaltest du sie wieder ein, sind sie gleich wieder verbunden.
- Ein Protokoll der Verbindungen und Windows-Benachrichtigungen dazu gibt es nicht.

### Umschalten

Sobald du mindestens einen Rechner steuern kannst, steht **links in der Titelleiste der Umschalter**, gleich neben dem Knopf zum Zuklappen der Seitenleiste, mit dem Namen des angezeigten Rechners, beim eigenen „Dieser Rechner“.

- **Menü:** zuerst „Dieser Rechner“, dann die anderen nach Name, jeder mit seinem Zustand bzw. wie viele Claude-Sessions dort auf dich warten oder fertig sind („1 wartet · 2 fertig“). Wählbar sind nur erreichbare; die übrigen stehen gedämpft mit dem Grund da. Ein Punkt am Umschalter zeigt, dass auf einem anderen als dem angezeigten Rechner etwas wartet (orange) oder fertig ist (grün).
- **`Ctrl+Shift+R`:** Mit genau einem erreichbaren Rechner wechselt es zwischen ihm und dem eigenen hin und her, sonst öffnet es das Menü. Ohne Rechner, den du steuern kannst, geht die Taste ans Terminal. Die Befehlspalette bietet dazu „Zu Zuhause wechseln“ bzw. „Zu diesem Rechner wechseln“.
- **Eigene Farbe:** Zeigt das Fenster einen anderen Rechner, sind Titelleiste samt Fensterknöpfen und Seitenleiste petrolfarben, im hellen wie im dunklen Design. So siehst du jederzeit, wo ein Befehl landet.
- **THub startet immer mit dem eigenen Rechner.** Klappst du das Notebook auf, nimmt es also niemandem die Steuerung weg.
- **Deine eigenen Tabs laufen weiter,** während du einen anderen Rechner zeigst, und sind beim Zurückschalten unverändert.

### Was vom anderen Rechner kommt

- **Alle Tabs und Gruppen** in der Seitenleiste, mit Name, Symbol, Status und der [Farbe ihres Projekts](#farbe-pro-projekt), Shells wie Claude-Tabs, ohne den Aufgaben-Tab. Welche seiner Gruppen zugeklappt sind, merkt sich dein Rechner für sich, getrennt von den eigenen; Breite und Zuklappen der Seitenleiste gelten für das Fenster, egal welcher Rechner gerade angezeigt wird.
- **Der Fuss der Seitenleiste** in einem Claude-Tab mit Konto, Modell, Limits und Kosten dieses Rechners. Das Konto eines Tabs kannst du dort wechseln, solange du ihn steuerst; „Konten verwalten …“ fehlt, Konten verwaltest du am Rechner selbst.
- **Immer vom eigenen Rechner:** rechts in der Titelleiste alles (Aufgaben, Wachhalten, Symbol der Freigabe, Zahnrad), die Einstellungen, Aufgaben und Erinnerungen, Design, Schriftgrösse und Tastenkürzel. Aufgaben, Erinnerungen und Einstellungen des anderen Rechners siehst du nie. Der Knopf „Aufgaben“ und `Ctrl+Shift+A` schalten auf den eigenen Rechner zurück und öffnen dort den Aufgaben-Tab; ebenso ein Klick auf einen eigenen Hinweis und „Öffnen“ an einer Erinnerung.
- **Aufgaben über Claude:** Erfasst Claude auf Zuhause eine Aufgabe, liegt sie dort. Steuerst du Zuhause gerade, erscheint bei dir kurz „Aufgabe erfasst auf Zuhause“ mit dem Titel, ohne Klick und ohne Knöpfe.

### Steuern

- **Mit dem Umschalten übernimmst du die Steuerung** und arbeitest gleich weiter, wie an einem eigenen Tab: tippen, Claudes Fragen beantworten, mit Escape abbrechen, die Maus in Programmen benutzen; Tabs öffnen, schliessen, umbenennen, duplizieren, verschieben, gruppieren und zuletzt geschlossene wieder öffnen, mit denselben Kürzeln und derselben Befehlspalette. Läuft in einem Tab noch etwas, fragt THub vor dem Schliessen wie sonst. Schliesst du den letzten Tab, läuft THub auf Zuhause weiter.
- **Die Steuerung bleibt bei dir,** auch wenn du kurz auf den eigenen Rechner zurückschaltest oder die Verbindung abbricht, bis jemand anders sie übernimmt. So bauen sich die Terminals nicht bei jedem Wechsel neu auf.
- **Grösse:** Solange du steuerst, richten sich die Terminals von Zuhause nach deinem Fenster.
- **Anzeigen:** Ein Tab zeigt beim Öffnen den aktuellen Bildschirm und die letzten 1000 Zeilen, auch bei Claude im Vollbild. Ein pausierter Claude-Tab setzt seine Session fort, sobald du ihn anzeigst.
- **Neuer Tab in einem Ordner:** „Neues Terminal in …“ bietet die zuletzt benutzten Ordner von Zuhause. „Ordner wählen …“ öffnet statt des Ordner-Dialogs ein Feld „Ordner auf Zuhause“, vorbelegt mit dem Ordner des aktiven Tabs; beim Tippen schlägt es vorhandene Unterordner vor. Pfeiltasten wählen, `Tab` übernimmt einen Vorschlag, Enter öffnet den Tab, Escape bricht ab. Es gilt nur ein ganzer Pfad wie `C:\Projekte` oder `\\Server\Freigabe`, nicht `%VARIABLE%` oder `~`; gibt es den Ordner nicht, steht es unter dem Feld.
- **Rechtsklick-Menü am Tab:** „Ordner im Explorer öffnen“ fehlt, weil sich das Fenster auf Zuhause öffnen würde; „Pfad kopieren“ legt den Pfad in deine Zwischenablage.
- **Links:** `Ctrl` + Klick öffnet `http`- und `https`-Adressen im Browser deines Rechners, auch wenn ein Programm wie Claude im Vollbild die Maus eingeschaltet hat. Zeigt die Adresse auf den Rechner selbst (`localhost`, `127.0.0.1` und Ähnliches), erscheint stattdessen „Diese Seite läuft auf Zuhause und ist von hier aus nicht erreichbar.“ mit „Adresse kopieren“. `Ctrl` + Klick neben einen Link bewirkt nichts.
- **Gesperrt oder minimiert:** Ist Windows auf Zuhause gesperrt oder THub dort minimiert, funktioniert alles gleich.

### Zuschauen und Steuerung zurückholen

- **Auf Zuhause** siehst du live, was passiert. Über dem Terminal steht „Wird von Notebook gesteuert“ mit „Steuerung zurückholen“. Beide Seiten zeigen denselben Tab; das Terminal hat die Grösse des Notebooks und wird verkleinert, wenn es nicht passt, nie vergrössert.
- **Beim Zuschauen** kannst du scrollen, markieren und kopieren, aber nichts verändern: Tasten, Einfügen, Klicks ins Programm und alles, was Tabs ändert, gehen nicht; der Balken leuchtet dann kurz auf. In der Seitenleiste lässt sich nichts ziehen, `×` fehlt, `+` und der Pfeil daneben sind aus, und das Menü eines Tabs hat nur „Pfad kopieren“; Gruppen auf- und zuklappen geht, das ist nur Ansicht. Das Konto im Fuss lässt sich nicht wechseln, ausser am eigenen Rechner im Aufgaben-Tab. Aufgaben, Einstellungen und Wachhalten deines Rechners bedienst du weiter, auch den Aufgaben-Tab samt seinem Claude, ohne die Steuerung zurückzuholen.
- **„Steuerung zurückholen“** gibt sie Zuhause zurück, und die Terminals bekommen wieder die Grösse seines Fensters. Ein Klick auf einen eigenen Hinweis zu einem Tab und „Anmelden“ bei einem Claude-Konto holen sie ebenfalls zurück. Auf dem Notebook steht dann „Zuhause steuert“ mit „Steuerung übernehmen“.
- **Ein dritter Rechner,** der auf Zuhause umschaltet, übernimmt die Steuerung; die anderen schauen zu.

### Zwischenablage

- **Einfügen:** `Ctrl+V`, `Ctrl+Shift+V` und der Rechtsklick fügen Text aus der Zwischenablage deines Rechners in den Tab auf Zuhause ein, in jedes Programm, wie bei einem eigenen Tab ([Kopieren und Einfügen](#tabs)). Mehrzeiligen Text in PowerShell fügst du wie gewohnt mit `Ctrl+V` ein, und er läuft nicht Zeile für Zeile los: THub legt ihn dafür vorher in die Zwischenablage von Zuhause und lässt PowerShell einfügen. Was Zuhause zuletzt kopiert war, ist danach ersetzt. Bei Claude im Vollbild fügt der Rechtsklick deinen Text ein bzw. kopiert, was THub markiert hat, ohne `Shift`. Zu grossen Text (über 1 MB in PowerShell) lehnt THub mit einem Hinweis über dem Terminal ab.
- **Kopieren:** Was du in THub markierst, kopiert `Ctrl+C` wie gewohnt in deine Zwischenablage. Kopiert ein Programm auf Zuhause selbst etwas, etwa Claude mit `/copy` oder beim Markieren im Vollbild, kommt der Text in deine Zwischenablage.
- **Nur beim Steuern:** Text kommt nur zurück, solange du steuerst und dein Fenster Zuhause im Vordergrund zeigt. Was schon vorher in der Zwischenablage von Zuhause stand, kommt nie, ebenso nichts, was THub selbst dort abgelegt hat.
- **Passwörter:** Text, den ein Passwortmanager als vertraulich markiert, und Text über 1 MB kommen nicht zurück (siehe aber [Grenzen der Fernsteuerung](#grenzen-der-fernsteuerung)).
- Nur Text: Bilder und Dateien überträgt THub nicht.

### Verbindung

- **Von selbst:** THub verbindet sich nach dem Start mit dem Vermittler, sobald einer eingerichtet ist und die Freigabe an ist oder ein Rechner gekoppelt ist. Ohne Freigabe und Kopplung steht im Bereich „bereit, noch kein Rechner gekoppelt“.
- **Abbruch:** Das letzte Bild bleibt blass stehen, darüber „Verbindung unterbrochen, wird neu aufgebaut“; die Seitenleiste steht so lange blass da und ist gesperrt. Was du in dieser Zeit tippst, verwirft THub und schickt es nie später nach. Auf Zuhause läuft alles weiter. Danach verbindet sich THub von selbst wieder, auch nach dem Aufklappen des Notebooks, und zeigt den aktuellen Stand; die Steuerung liegt, wo sie lag.
- **Hängende Verbindung:** Kommt eine Eingabe mehr als rund 5 Sekunden später an als üblich, nimmt Zuhause nichts mehr aus dieser Verbindung an, und sie wird neu aufgebaut. So landen nie einzelne Tasten verspätet oder aus der Mitte des Getippten in der Shell.
- **Schlaf:** Bevor ein Rechner einschläft, trennt sich THub; nach dem Aufwachen verbindet es sich sofort wieder.
- **Verschiedene Versionen** von THub verstehen sich, solange sie verträglich sind. Sonst steht beim Rechner „Update nötig“ und welcher Rechner es braucht, etwa „Für Zuhause braucht dieser Rechner ein Update.“
- **Zustand im Bereich „Fernsteuerung“:** „verbunden“, „wird verbunden …“ oder „unterbrochen, wird neu aufgebaut“ mit dem Grund darunter, etwa kein Netz, Proxy oder keine Antwort. „Zugang abgelehnt“ heisst, der Vermittler nimmt den Zugangsschlüssel dieses Rechners nicht mehr an (etwa nachdem er ersetzt wurde); THub versucht es erst nach einer neuen Einrichtung wieder. Meldet sich eine andere THub mit den Schlüsseln dieses Rechners beim Vermittler an, steht das als Grund da, und THub versucht es erst nach dem nächsten Aufwachen oder Start wieder. Geht die Uhr des Rechners falsch, rechnet THub die Abweichung selbst ein; die Uhr von Windows ändert es nie.
- **Firmennetz und Proxy:** Die Verbindung läuft über den Netzwerkteil von Chromium, also mit dem Proxy und den Zertifikaten von Windows, und braucht nur ausgehende verschlüsselte Verbindungen wie eine Webseite. Wo Webseiten gehen, soll sie deshalb auch gehen. **Ein Proxy, der eine Anmeldung mit Benutzername und Passwort über „Basic“ verlangt, geht nicht.** Lässt ein Proxy die Verbindung nicht zu, steht das als Grund da. Proxys mit Windows-Anmeldung (NTLM, Kerberos) sind noch nicht geprüft.

### Hinweise von allen Rechnern

- **Auch vom anderen Rechner:** Wartet Claude auf Zuhause auf dich, wird dort fertig oder bricht mit einem API-Fehler ab, erscheint der Hinweis auch auf dem Notebook, im selben Stapel wie die eigenen und mit dem Rechner vor dem Tab („Zuhause · projekt“), auch wenn das Notebook gerade seine eigenen Tabs zeigt. Dazu kommen offene Punkte, ein gescheiterter Wechsel des Kontos und ein Fehler beim Wachhalten von Zuhause; Erinnerungen an Aufgaben nie.
- **Ein Klick** schaltet auf Zuhause um, übernimmt die Steuerung und zeigt den Tab. Ist Zuhause inzwischen nicht mehr erreichbar, sagt THub das („Zuhause ist nicht erreichbar“), statt umzuschalten.
- **Gemeinsam:** Wegklicken oder Anschauen auf einer Seite nimmt den Hinweis überall weg. Als angeschaut gilt ein Tab nur, wenn der Rechner, der gerade steuert, ihn zeigt und sein Fenster im Vordergrund ist; schaut Zuhause nur zu, bleibt „fertig“ stehen.
- **Countdown** von „fertig“: Er läuft, solange das Fenster auf mindestens einer Seite sichtbar ist, die den Hinweis zeigt; die Maus auf dem Hinweis hält ihn überall an.
- **„Hinweise im Fenster“** gilt für jeden Rechner selbst: Ist es auf Zuhause aus und auf dem Notebook an, bekommt das Notebook die Hinweise trotzdem. Ist ein Rechner nicht mehr erreichbar, verschwinden seine Hinweise; nach dem Verbinden kommen die, die noch stehen.

### Wachhalten

- **Durch die Freigabe:** Ein freigegebener Rechner bleibt von selbst wach, ein Notebook nur am Netzteil, mit der Stufe „nur Rechner“ (kein Energiesparmodus; der Bildschirm geht trotzdem aus und sperrt). Abschalten lässt sich das in den Einstellungen mit „Rechner wach halten, solange die Freigabe an ist“ (anfangs an). Der Schalter in der Titelleiste zeigt weiter nur deine eigene Wahl; sein Tooltip nennt zusätzlich „durch die Freigabe wach gehalten“ bzw. „auf Akku nicht durch die Freigabe wach gehalten“.
- **Vom Notebook aus einschlafen lassen:** Im Menü des Umschalters steht unter jedem erreichbaren Rechner „Wach halten“ mit Häkchen. Ausschalten fragt „Zuhause einschlafen lassen?“: Zuhause schläft dann nach der dort eingestellten Zeit ein, auch wenn Claude noch arbeitet oder du gerade steuerst, und aufwecken geht von unterwegs nicht. „Einschlafen lassen“ hebt das Wachhalten auf Zuhause auf, ohne dort eine Einstellung zu ändern; dort nennt der Tooltip „von Notebook ausgesetzt“. Gedämpft und ohne Häkchen steht der Eintrag, wenn ohnehin nichts den Rechner wach hält („auf Akku“, „dort ausgeschaltet“, „dort gescheitert“). Wieder einschalten geht ohne Rückfrage.
- **Nur bis zum nächsten Mal:** Das Aussetzen endet, wenn jemand „Wach halten“ wieder einschaltet, wenn nach dem nächsten Aufwachen jemand den Rechner selbst benutzt, wenn dort jemand die Steuerung zurückholt oder das Wachhalten von Hand einschaltet, wenn die Freigabe ausgeht und wenn THub neu startet. Weckt Windows den Rechner nachts nur für Updates, zählt das nicht; er schläft danach wieder ein. So ist er beim nächsten Mal wieder erreichbar.
- **THub weckt nie** einen Rechner und legt ihn nie selbst schlafen. Eingaben über die Fernsteuerung zählen für Windows nicht als Benutzung.
- **Scheitert** das Wachhalten durch die Freigabe, kommt der rote Hinweis „Wachhalten durch die Freigabe gescheitert“. Die Freigabe bleibt an, und THub versucht es wieder, sobald Freigabe, Netzteil oder Wachhalten wechseln.

### Schliessen

- **Rückfrage:** Ist die Freigabe an, fragt THub beim Schliessen des Fensters (auch über die Taskleiste): „Dieser Rechner ist für die Fernsteuerung freigegeben. Nach dem Schliessen ist er nicht mehr erreichbar.“, und steuert gerade ein Rechner, mit seinem Namen. Ein minimiertes oder verdecktes Fenster kommt dafür nach vorne. „THub schliessen“ beendet, „Abbrechen“ lässt alles weiterlaufen. Ein zweiter Versuch, während die Rückfrage steht, schliesst ohne Rückfrage.
- **Nichts geht verloren:** Zustand und Verlauf sichert THub schon, wenn die Rückfrage erscheint; beendet etwa der Installer THub in diesem Moment, ist alles da.
- **Windows:** Keine Rückfrage bei Abmeldung, Neustart oder Herunterfahren von Windows. Brichst du ein Herunterfahren ab, fragt THub nach rund 30 Sekunden wieder.
- Ein Symbol im Infobereich gibt es nicht; minimiert läuft alles weiter.

### Tageslimit und Bezahlangebot

- **Gratis-Angebot:** Im Gratis-Angebot von Cloudflare sind 100'000 Anfragen pro Tag enthalten; der Tag beginnt um 00:00 UTC neu. THub zählt jede Nachricht an den Vermittler als eine Anfrage (Tasten, Ausgabe, Bestätigungen, Lebenszeichen), beide Rechner zusammen, und zeigt im Bereich „Fernsteuerung“ „Heute rund … von 100'000 Nachrichten“. Für die Abrechnung zählt Cloudflare 20 eingehende Nachrichten als eine Anfrage; ob das auch für das Gratis-Limit gilt, sagt die Doku nicht. THub rechnet deshalb vorsichtig ohne diesen Vorteil, und die Zahl bei Cloudflare kann tiefer sein.
- **Was ein Tag braucht** (gemessen mit einer aufgezeichneten Claude-Session, die ständig zeichnet): Schaust du ihr ununterbrochen zu, sind es rund 10'800 Nachrichten pro Stunde; ein gemischter Arbeitstag mit vier Stunden einer solchen Session und 10'000 Tastendrücken rund 73'000. Ausgabe überträgt THub nur für den Tab, den du gerade siehst; ein Tab im Hintergrund, ein minimiertes Fenster und ein verbundener Rechner, den du nicht anzeigst, kosten fast nichts.
- **Sparstufe:** Ab 70 % des Limits überträgt THub sparsamer: Ausgabe höchstens einmal pro Sekunde, das Echo deiner Taste weiterhin sofort. Die Zeile im Bereich endet dann mit „THub überträgt sparsamer“. Um 00:00 UTC endet die Sparstufe.
- **Limit erreicht:** Lehnt Cloudflare die Verbindung deshalb ab, steht am Umschalter, im Bereich „Fernsteuerung“ und über einem angezeigten Rechner „Tageslimit bei Cloudflare erreicht, weiter ab 01:00“, mit der Uhrzeit von 00:00 UTC (im Sommer 02:00). THub versucht es erst dann wieder; „Erneut versuchen“ im Bereich macht vorher einen einzelnen Versuch. Wie die Ablehnung bei Cloudflare genau aussieht und was mit einer schon bestehenden Verbindung geschieht, ist mit einem echten Konto noch nicht geprüft; erkennt THub die Ablehnung nicht sicher, gilt die Verbindung als unterbrochen und wird wie üblich neu versucht.
- **Mehr Anfragen** erlaubt das Bezahlangebot von Cloudflare für Worker, mit einer monatlichen Gebühr; die Preise nennt Cloudflare. An THub ändert sich dabei nichts.

### Verlorenes Gerät und Vermittler löschen

- **Entfernen:** Geht ein Rechner verloren, der andere steuern darf, entferne ihn auf jedem Rechner, den er steuern durfte, unter „Dürfen diesen Rechner steuern“. Er wird sofort getrennt, kommt nicht mehr herein und kann keine Tabs mehr sehen oder steuern.
- **„Entfernen“ allein entzieht ihm aber nicht den Zugang zum Vermittler.** Er kennt dessen Adresse und Zugangsschlüssel weiter. Er kann sich dort anmelden, sieht die Kennungen der verbundenen Rechner (nicht ihre Namen und nichts von ihren Tabs) und kann mit vielen Nachrichten das Tageslimit aufbrauchen. Lesen und steuern kann er nichts.
- **Ganz aussperren:** Lösche den Vermittler bei Cloudflare, das geht auch von unterwegs im Browser: im Dashboard deines Kontos unter „Workers & Pages“ den Worker, dessen Name am Anfang der Adresse steht (`thub-` und sechs Zeichen). Ab dann kommt niemand mehr durch, auch deine eigenen Rechner nicht. Danach auf einem deiner Rechner „Vermittler vergessen …“ und einen neuen einrichten (er bekommt eine neue Adresse und einen neuen Zugangsschlüssel) und die übrigen Rechner neu koppeln; dort fragt THub, ob du auf den neuen Vermittler wechselst.
- **Nach dem Löschen nicht „Erneut hochladen …“:** Das legt den Vermittler mit dem alten Zugangsschlüssel neu an, und das verlorene Gerät käme wieder an ihn heran.
- **Vermittler nicht mehr gebraucht:** ebenso bei Cloudflare löschen. Weder „Vermittler vergessen …“ noch die Deinstallation von THub entfernen ihn dort.

### Daten der Fernsteuerung

- **Wo:** in `fernsteuerung.json` im Datenordner von THub: Adresse und Name des Vermittlers (bis zu seiner ersten Antwort als „wartet“), Name dieses Rechners, Freigabe, beide Listen der Kopplungen und die Zahl der Nachrichten des Tages. Die eigenen Schlüssel und den Zugangsschlüssel des Vermittlers speichert THub mit deiner Windows-Anmeldung verschlüsselt; lesen lassen sie sich nur unter deinem Windows-Konto auf diesem Rechner. Unter einem anderen Konto gelten Vermittler und Kopplungen als verloren, und der Bereich „Fernsteuerung“ erklärt das; dann richtest du neu ein bzw. koppelst neu.
- **Gleich nach dem ersten Gebrauch:** In einem neuen Datenordner schreibt THub den Schlüssel für diese Verschlüsselung erst rund 10 Sekunden nach dem ersten Verschlüsseln fest hinein. Wird THub in dieser Zeit hart beendet (Absturz, Task-Manager), sind Vermittler und Kopplungen dieses Rechners verloren; richte dann neu ein.
- **Entwicklung:** Die Entwicklungs-THub (`npm start`) hat ihren eigenen Datenordner und damit eigene Schlüssel und Kopplungen; die der installierten THub berührt sie nie.
- **Löschen:** „Auch alle Daten von THub löschen“ beim [Deinstallieren](#update-und-deinstallation) entfernt auch die Kopplungen und Schlüssel. Der Vermittler bleibt bei Cloudflare.

### Grenzen der Fernsteuerung

- **Erreichbar nur mit laufender THub:** Nach einem Neustart von Windows ist ein Rechner erst wieder erreichbar, wenn du dich angemeldet hast und THub läuft; dafür gibt es [Mit Windows starten](#mit-windows-starten). Ein zugeklapptes oder eingeschlafenes Notebook ist nicht erreichbar, und ein Notebook auf Akku hält die Freigabe nicht wach.
- **Tempo:** Jede Taste und jede Ausgabe geht über Cloudflare. Wie schnell sich das über das Internet anfühlt, hängt von beiden Netzen ab und ist mit echten Netzen noch nicht gemessen.
- **Die Adresse des Vermittlers** ist zufällig; gib sie nicht weiter. Wer sie kennt, kann auch ohne Zugangsschlüssel Anfragen schicken, die vom Tageslimit zählen, und einen gerade offenen Code zum Koppeln mit zwanzig falschen Versuchen sperren; dann beginnst du das Koppeln neu. Steuern oder mitlesen kann er nichts.
- **Ein entfernter oder verlorener Rechner** kann den Vermittler weiter benutzen, bis du ihn bei Cloudflare löschst (siehe [Verlorenes Gerät](#verlorenes-gerät-und-vermittler-löschen)).
- **Firmen-Proxy, der verschlüsselte Verbindungen prüft:** Er sieht den Zugangsschlüssel des Vermittlers und kann deinen Rechner damit beim Vermittler verdrängen; THub nennt dann den Grund und versucht es erst nach dem nächsten Aufwachen oder Start wieder. Mitlesen oder steuern kann er nicht, weil die Rechner ihre Pakete selbst verschlüsseln.
- **Koppel nur Rechner, denen du vertraust,** in beide Richtungen: Ob du ihn gerade steuerst, sagt der gesteuerte Rechner selbst. Ein manipulierter Rechner könnte dir deshalb auch dann Text in die Zwischenablage legen, wenn du nur zuschaust.
- **Passwortmanager:** THub erkennt vertraulichen Text an den Markierungen, die Passwortmanager setzen (nicht überwachen, nicht in die Cloud laden). Text, den ein Programm nur aus dem Verlauf der Zwischenablage ausnimmt, gilt nicht als vertraulich und kommt beim Steuern zurück.
- **Proxy mit Anmeldung über „Basic“** geht nicht (siehe [Verbindung](#verbindung)).
- **Mausklicks** in Programmen, die die Maus ohne SGR-Kodierung einschalten, kommen nicht an, wie lokal in THub; Claude ist nicht betroffen.
- **Firmengeräte:** Die Freigabe gibt gekoppelten Rechnern vollen Zugriff. Kläre sie auf einem Gerät deiner Firma vorher mit der IT.

**Bewusst nicht dabei:** ein Handy oder Browser als Gast (dafür bleibt die Fernsteuerung von Claude Code); andere Personen einladen und unterschiedliche Rechte; Bilder und Dateien übertragen; Seiten auf `localhost` des anderen Rechners durchleiten; eine direkte Verbindung ohne Vermittler, auch im gleichen WLAN; Aufgaben, Einstellungen oder Tabs zwischen Rechnern abgleichen; Einstellungen und Konten des anderen Rechners verwalten oder dort bei Claude anmelden; einen Rechner aufwecken oder sofort schlafen legen; THub im Infobereich oder vor der Anmeldung bei Windows; ein Protokoll der Verbindungen, Windows-Benachrichtigungen dazu und eine PIN; mehrere Rechner nebeneinander zeigen oder über einen Rechner auf einen dritten zugreifen; eine eigene Farbe pro Rechner; THub auf dem anderen Rechner aktualisieren.

## Umzug auf einen neuen Rechner

1. Auf dem alten Rechner in den Einstellungen unter „Allgemein“ → „Daten“ **„Exportieren …“** wählen und die Datei speichern, etwa auf einem USB-Stick oder in einem Ordner, den beide Rechner sehen.
2. Auf dem neuen Rechner THub installieren und starten, die Datei dorthin bringen und **„Importieren …“** wählen, die Datei auswählen und die Rückfrage mit „Importieren und neu starten“ bestätigen (siehe [Export und Import](#export-und-import)).
3. Nach dem Neustart sind Einstellungen, Tabs mit Gruppen und Farben sowie Aufgaben da.

**Was nicht mitkommt** und wie du es auf dem neuen Rechner bekommst:

- **Konten und Anmeldung:** Die Claude-Konten, ihre Namen, Regeln und Anmeldung legst du in den Einstellungen unter „Claude-Konten“ neu an und meldest dich an. Ein Tab mit einem Konto, das es dort nicht gibt, startet nach dem Standard-Konto.
- **Gespräche von Claude:** Sie liegen ausserhalb der Datei in deinem Ordner `.claude` bzw. für weitere Konten unter `%APPDATA%\THub\claude-konten`. Ohne sie lässt sich eine Claude-Session nach dem Import nicht fortsetzen; Claude meldet das, und du beginnst eine neue.
- **Fernsteuerung:** Vermittler und Kopplungen richtest du neu ein bzw. koppelst neu. Ihre Schlüssel sind an deine Windows-Anmeldung auf dem alten Rechner gebunden.
- **Verlauf:** Der Inhalt der Terminals kommt nicht mit; die Tabs starten leer.
- **Gleiche Pfade für Projekte:** Tabs, Standardordner, Regeln und Projekt-Listen merken sich Ordner. Liegen deine Projekte auf dem neuen Rechner an denselben Pfaden, passt alles; sonst startet ein Tab im Standardordner bzw. im Benutzerordner, und eine Aufgabe landet beim nächsten Erfassen in einer neuen Projekt-Liste.

Den ganzen Datenordner `%APPDATA%\THub` von Hand zu kopieren geht weiterhin, wenn THub auf beiden Rechnern beendet ist. Dann kommen auch der Verlauf und die Ordner der weiteren Claude-Konten mit, die Fernsteuerung aber nicht.

## Update und Deinstallation

THub legt alles, was es sich merkt, in seinem Datenordner `%APPDATA%\THub` ab: Tabs und ihren Verlauf, Einstellungen, Aufgaben samt Ordner `aufgaben`, die Dateien für Hooks und Aufgaben-Werkzeuge von Claude, die Ordner der weiteren Claude-Konten, `fernsteuerung.json` mit Vermittler, Kopplungen und Schlüsseln der [Fernsteuerung](#daten-der-fernsteuerung) und unter `sicherungen` die Sicherungen vor einem [Import](#export-und-import).

- **Update:** Einen neuen Installer startest du einfach über die installierte THub. Er ersetzt nur das Programm. Ein Update löscht nie Daten: Tabs, Verlauf, Aufgaben, Einstellungen, Konten, Kopplungen und „Mit Windows starten“ bleiben, obwohl der Installer dabei den Deinstaller der alten Version aufruft.
- **Deinstallieren** über „Installierte Apps“ in den Einstellungen von Windows (Windows 10: „Apps & Features“). Läuft THub noch, fragt der Deinstaller, ob er es beenden darf. Seine erste Seite „THub deinstallieren“ hat das Häkchen **„Auch alle Daten von THub löschen (Tabs, Verlauf, Aufgaben, die weiteren Claude-Konten und die Kopplungen der Fernsteuerung)“**. Es ist anfangs aus.
  - **Ohne Häkchen** bleibt der Datenordner stehen. Installierst du THub später wieder, sind Tabs, Verlauf, Aufgaben, Konten und Kopplungen wieder da.
  - **Mit Häkchen** löscht der Deinstaller den ganzen Datenordner, sobald THub beendet ist, auch die Ordner der weiteren Claude-Konten mit ihrer Anmeldung und ihren Gesprächen sowie Vermittler, Kopplungen und Schlüssel der Fernsteuerung. Lässt sich ein Teil nicht löschen, etwa weil ein anderes Programm eine Datei darin offen hält, bleibt er liegen; die Deinstallation läuft trotzdem durch, und eine Meldung nennt den Ordner, in dem der Rest liegt.
  - **Anderes Konto:** Der Deinstaller löscht nur den Datenordner des Kontos, mit dem du bei Windows angemeldet bist, nie den eines anderen Kontos, etwa des Administrators, mit dem du dich bei einer Installation für alle Benutzer ausweist. Läuft der Deinstaller ganz unter einem anderen Konto (etwa über „Als Administrator ausführen“ mit einem anderen Konto), lässt sich dein Ordner nicht bestimmen; dann löscht er nichts und sagt es. Lösche `%APPDATA%\THub` in diesem Fall selbst.
  - **Immer unberührt** bleiben dein Ordner `.claude` und `.claude.json` (das Konto, mit dem Claude Code ausserhalb von THub läuft), deine Projekte und Arbeitsordner, der Datenordner der Entwicklung (`%APPDATA%\THub-dev`) und ein alter Ordner `%APPDATA%\TermHub` aus der Zeit vor der Umbenennung.
  - **Ohne Fenster** (`/S`) löscht der Deinstaller nie Daten.
  - **Der Vermittler der Fernsteuerung** bleibt in jedem Fall bei Cloudflare; lösche ihn dort, wenn du ihn nicht mehr brauchst (siehe [Vermittler löschen](#verlorenes-gerät-und-vermittler-löschen)). Gekoppelte Rechner zeigen einen deinstallierten Rechner als „nicht erreichbar“, bis du ihn dort entfernst.
  - Den Eintrag **„Mit Windows starten“** entfernt jede Deinstallation, mit oder ohne Häkchen (siehe [Mit Windows starten](#mit-windows-starten)).

## Bekannte Grenzen und bewusst weggelassen

Ausführlich in der Spezifikation unter [„Shell-Integration“ → „Bekannte Grenzen“](specs/termhub-v2.md#shell-integration), [„Claude-Status“](specs/termhub-v2.md#claude-status-zustandsautomat-pro-tab) und [„Ausserhalb des Umfangs“](specs/termhub-v2.md#ausserhalb-des-umfangs). Was für die Fernsteuerung gilt, steht unter [Grenzen der Fernsteuerung](#grenzen-der-fernsteuerung) und in ihrer [Spezifikation](specs/fernsteuerung.md#ausserhalb-des-umfangs).

**Bekannte Grenzen**

- Der [Sprach-Knopf](#sprach-knopf-in-claude-tabs) liest Claudes Anzeige `listening…`. Ändert Claude Code sie, geht das Diktat weiter, aber der Knopf pulsiert nicht mehr, und hört Claude von sich aus auf, merkt es THub später oder gar nicht: Dann klickst du noch einmal. In jedem Fall können dann kurz ein paar Leerzeichen in der Eingabe erscheinen, bevor THub sie wegnimmt. Stürzt Claude während einer Aufnahme ab, können ein paar Leerzeichen am Prompt der Shell stehen; abgeschickt wird nie etwas.
- Aus einem anderen Programm zählt ein zweiter Druck auf die [Taste für die Aufnahme](#taste-für-die-aufnahme) erst nach gut einer Sekunde: Windows meldet eine gehaltene Taste wie viele einzelne.
- In cmd wird `claude` nur am Anfang einer getippten Zeile erfasst, nicht in `cd x && claude`.
- Claude über den vollen Pfad oder per `npx` wird nicht erfasst.
- Claude in WSL wird nicht erfasst; WSL-Tabs sind normale Terminals und zeigen nie „Prozesse laufen“.
- Laufende Programme ausser Claude kommen nach einem Neustart nicht zurück, nur die Shell im zuletzt aktiven Ordner.
- Der frühere Inhalt steht nach einem Neustart im Scrollback, nicht direkt über dem neuen Prompt: ConPTY gehört der sichtbare Bereich, die Shell beginnt oben links. Der Versuch mit `conptyInheritCursor` wurde verworfen (Ticket 21, `docs/spikes/verlauf-sichtbar.md`).
- **PowerShell: Pfeiltaste nach oben braucht rund 1 Sekunde, in jedem Fenster.** Dann hält eine andere PowerShell-Sitzung den Verlaufs-Mutex von PSReadLine fest, meist eine Windows PowerShell 5.1 in einem anderen Terminal, etwa dem einer IDE. Ihr PSReadLine 2.0 gibt ihn nicht mehr frei, wenn ein anderer Prozess ihn verlassen hat. Solange er gehalten wird, wartet jede Taste im Verlauf bis zum Zeitlimit von 1 s, und keine Sitzung schreibt neue Befehle in den Verlauf. THub kann daran nichts ändern; dasselbe passiert ausserhalb von THub. Prüfen in einer beliebigen PowerShell (öffnet die Verlaufsdatei nicht, zeigt `frei` oder `belegt`):

  ```powershell
  $p = (Get-PSReadLineOption).HistorySavePath.ToLower(); $h = [uint64]2166136261
  foreach ($c in [int[]]$p.ToCharArray()) { foreach ($b in ($c -band 255), ($c -shr 8)) { $h = (($h -bxor $b) * 16777619) % 4294967296 } }
  $m = $null
  if (-not [Threading.Mutex]::TryOpenExisting("PSReadLineHistoryFile_$h", [ref]$m)) { 'frei' }
  else { try { $frei = $m.WaitOne(0) } catch [Threading.AbandonedMutexException] { $frei = $true }; if ($frei) { $m.ReleaseMutex(); 'frei' } else { 'belegt' } }
  ```

  Bleibt es bei `belegt`: die übrigen PowerShell-Sitzungen nacheinander schliessen, zuerst Windows PowerShell 5.1 (auch in IDEs oder einem Windows-PowerShell-Tab in THub). Sobald die haltende zu ist, sind die Pfeiltasten überall wieder flüssig. Vorbeugend PSReadLine in Windows PowerShell aktualisieren (`Install-Module PSReadLine -Scope CurrentUser -Force`) oder dort PowerShell 7 verwenden. Hintergrund in der Spezifikation unter „Präzisierungen aus der Umsetzung (Ticket 24, zweite Runde)“.
- Aus der Shell oder von Claude geöffnete GUI-Programme halten den Tab blau, solange sie offen sind; ein Prompt, der länger als 1,5 Sekunden rechnet, kann kurz blau aufblitzen. Vollständig abgekoppelte Prozesse lassen sich keinem Tab zuordnen.
- Eigenheiten des Ersatzes: `claude --% …` (Stop-Parsing in PowerShell) wirkt anders als direkt; ein Argument, das nur aus `-` besteht oder mit `-:` beginnt, lässt `powershell.exe -File` abbrechen; Zeilenumbrüche in Argumenten erreichen `claude.cmd` nicht; in Git Bash wandelt MSYS Prompts um, die mit `/` beginnen (wie bei einem direkten Aufruf); ein Pfad zum Starter mit `$` funktioniert in cmd nicht; im Constrained Language Mode scheitert der Starter. Jeder Start über den Ersatz kostet rund 0,5 Sekunden.

**Bewusst nicht dabei**

- ein Knopf oder Befehl zum Starten von Claude, zusätzliche Claude-Startoptionen oder Claude-Profile;
- eigene Startbefehle pro Tab (etwa `npm run dev` nach einem Neustart);
- Tabs oben in einer Leiste: Seit Ticket 77 stehen sie links in der [Seitenleiste](#tabs), ohne Wahl zwischen oben und links;
- geteilte Ansicht und mehrere Fenster, Abgleich von Tabs zwischen Rechnern (die [Fernsteuerung](#fernsteuerung) zeigt und steuert die Tabs eines anderen Rechners, gleicht aber nichts ab);
- ein globaler Hook in `~/.claude/settings.json`;
- Windows-Benachrichtigungen und Blinken in der Taskleiste für den Claude-Status (Windows-Benachrichtigungen gibt es nur zu [Erinnerungen](#erinnerungen) an Aufgaben);
- weitere Einstellungen wie die Terminal-Schriftart, eine Akzentfarbe;
- Auto-Update und Code-Signing;
- beim Wachhalten: simulierte Eingaben gegen Sperre oder „Abwesend“-Status, eine Zeitbegrenzung („für 2 Stunden“) und ein automatisches Wachhalten nur, solange Claude arbeitet; durch die Freigabe der Fernsteuerung bleibt ein Rechner dagegen wach, solange sie an ist;
- bei der Fernsteuerung: was unter [Grenzen der Fernsteuerung](#grenzen-der-fernsteuerung) als „Bewusst nicht dabei“ steht;
- automatisierte Tests der Oberfläche.
