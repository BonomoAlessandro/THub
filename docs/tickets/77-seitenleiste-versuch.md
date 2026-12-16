# 77 – Versuch: Tabs in einer Seitenleiste

Status: `erledigt` (2026-12-15, übernommen; Abnahme von Hand siehe [`docs/abnahme.md`](../abnahme.md#tabs-in-einer-seitenleiste-ticket-77)) · Typ: HITL (Versuch in einem eigenen Branch)
Blockiert durch: 75, 76
Herkunft: [Ticket 74](74-umgang-mit-tabs-verbessern.md), Vorschlag G. Der Nutzer am 2026-12-15: „Was ich gerne einmal in einem separaten Branch probieren würde, ist, die Tabs in einer Seitenleiste zu organisieren.“
Spezifikation: [termhub-v2.md](../specs/termhub-v2.md), Implementierungsentscheidungen „Oberfläche (Renderer)“, besonders „Tab-Gruppen (Ticket 36)“ mit „Verworfen: … Seitenleiste mit Ordnern“

## Ziel

Der Nutzer probiert aus, ob ihm die Tabs links in einer Seitenleiste besser passen als oben in der Titelleiste. Dafür entsteht ein lauffähiger Stand in einem eigenen Branch `versuch/seitenleiste`, der nicht nach `main` kommt. Nach dem Ausprobieren entscheidet er:
- **übernehmen:** Dann folgt ein Ticket, das den Versuch fertig macht;
- **verwerfen:** Dann bleibt alles, wie es ist.

## Heute

- Die Tabs stehen oben in der Titelleiste ([`TabBar.tsx`](../../src/renderer/tabs/TabBar.tsx)). Sie werden bis 112 px schmal, danach scrollt die Leiste. Gruppen sind ein Gruppen-Tab mit Liste (Ticket 36).
- Dieselbe Leiste zeigt auch die Tabs eines entfernten Rechners; sie bekommt ihren Rechner hineingereicht (Ticket 60, 65).
- In Ticket 36 wurde eine „Seitenleiste mit Ordnern“ als zu grosser Umbau verworfen.
- Nach den Tickets 75 und 76 gibt es Farben pro Projekt und Befehle im Kern, um Gruppen per Ziehen zu bilden, zu ordnen und aufzulösen. Auf beidem baut der Versuch auf.

## Entscheidung

Der Nutzer will die Seitenleiste in einem eigenen Branch ausprobieren. Beim Schreiben des Tickets festgelegt (so umsetzen; eine Abweichung in den Hinweisen aus der Umsetzung begründen):

- **Versuch, kein Umbau auf `main`:**
  - Branch `versuch/seitenleiste`, abgezweigt von `main` nach dem Zusammenführen von 75 und 76.
  - Die Tab-Leiste bleibt im Code. Im Branch zeigt `App.tsx` statt ihr die neue Seitenleiste.
  - Es gibt keine Einstellung „oben oder links“; die Wahl ist der Branch.
- **Aufbau des Fensters:**
  - Die Seitenleiste steht links unter der Titelleiste und reicht bis zum unteren Rand. Rechts steht das Terminal mit dem Verbrauchsbalken. Die Hinweise bleiben, wo sie sind.
  - Die Titelleiste behält ihre Knöpfe (Aufgaben, Wachhalten, Einstellungen, Fensterknöpfe) und die Freigabe der Fernsteuerung; der Rest ist freie Fläche zum Verschieben.
  - `+` und der Pfeil („Shell oder Ordner wählen“) stehen oben in der Seitenleiste.
- **Zeilen:**
  - Pro Tab eine Zeile mit zwei Textzeilen: oben Symbol (Status bzw. Typ wie am Tab) und Name. Unten gedämpft der Status als Text, wenn etwas los ist („wartet auf dich“, „arbeitet“, „fertig“, „API-Fehler“, „Prozesse laufen“, „pausiert“), sonst der aktuelle Ordner in der Mitte gekürzt.
  - Die Farbe des Projekts (Ticket 75) steht als schmaler Streifen am linken Rand der Zeile.
  - Der angezeigte Tab ist hervorgehoben wie der aktive Tab heute.
  - `×` erscheint beim Überfahren.
  - Doppelklick bzw. `F2` benennt um, die mittlere Maustaste schliesst, Rechtsklick öffnet das Menü des Tabs, und es gibt den Tooltip, alles wie heute.
- **Gruppen:**
  - Eine Gruppe ist ein Abschnitt mit Kopfzeile: Name, Zahl der Tabs und ein Pfeil zum Auf- und Zuklappen. Darunter stehen ihre Tabs, eingerückt.
  - Zugeklappt zeigt die Kopfzeile den Status ihres gewählten Tabs und den Punkt für die anderen, wie heute der Gruppen-Tab (Ticket 40).
  - Ob sie zugeklappt ist, bleibt über einen Neustart; gespeichert in den Einstellungen der Oberfläche, nicht im Kern-Zustand.
  - Rechtsklick auf die Kopfzeile öffnet das Menü der Gruppe wie heute.
  - Einzelne Tabs und Gruppen stehen in der Reihenfolge der heutigen Leiste.
- **Ziehen** mit den Befehlen aus Ticket 76, die Regeln übertragen auf die Senkrechte:
  - umsortieren zwischen den Zeilen;
  - ein Tab auf die Mitte eines anderen, mit kurzem Verweilen: neue Gruppe;
  - auf die Kopfzeile einer Gruppe oder zwischen ihre Tabs: in die Gruppe an diese Stelle;
  - aus einer Gruppe heraus zwischen einzelne Einträge: einzeln dorthin.
  - Die Liste scrollt an ihren Rändern von selbst.
- **Breite:**
  - Der rechte Rand der Seitenleiste lässt sich ziehen, zwischen rund 160 und 400 px; Vorgabe 240 px.
  - Ein Knopf klappt sie auf Symbolbreite zu, dann nur Symbol und Farbe, der Name im Tooltip.
  - Breite und Zustand bleiben über einen Neustart.
- **Viele Tabs:** Die Seitenleiste scrollt senkrecht, und der angezeigte Tab bleibt sichtbar.
- **Tastatur** wie heute: `Ctrl+Tab`, `Ctrl+1` … `Ctrl+9` usw. zählen die Einträge in derselben Reihenfolge.
- **Fernsteuerung:** Die Seitenleiste bekommt wie die Tab-Leiste ihren Rechner hineingereicht und zeigt so auch die Tabs eines entfernten Rechners. Was dort im Versuch nicht geht, steht in den Hinweisen aus der Umsetzung, statt es mit grossem Aufwand nachzubauen.
- **Bewusst nicht im Versuch:**
  - Handbuch, Spezifikation, Changelog und Abnahme;
  - eine Einstellung zum Umschalten;
  - Animationen ausser denen, die es schon gibt.

  Das alles folgt erst, wenn der Nutzer die Seitenleiste übernimmt.

## Was gebaut wird

1. **Oberfläche:**
   - eine neue Komponente für die Seitenleiste in `src/renderer/tabs/` (oder einem eigenen Ordner) mit ihrem CSS;
   - `App.tsx` und das Layout von Titelleiste und Terminal-Fläche im Branch angepasst.
   - Was die Tab-Leiste schon kann, wird wiederverwendet statt kopiert: Menüs, Tooltip, Umbenennen, Status-Symbole, Befehle.
2. **Reine Rechnungen** fürs senkrechte Ziehen nach dem Muster von `tabDrag.ts`, mit Tests.
3. **Kern:** keine Änderung. Braucht der Versuch doch eine, begründet der Agent sie in den Hinweisen aus der Umsetzung.

## Akzeptanzkriterien

- [x] Der Branch `versuch/seitenleiste` liegt lokal vor und baut auf `main` mit 75 und 76 auf. Er ist nicht nach `main` zusammengeführt und nicht gepusht, ausser der Nutzer will es. (Am 2026-12-15 will er ihn nach `main`, siehe „Entscheidung nach dem Versuch“.)
- [x] Typecheck, `npm test` und der Build sind im Branch grün. Die bisherigen Tests der Tab-Leiste laufen weiter; neue Tests gibt es für die reinen Rechnungen des Ziehens.
- [x] In der Test-App über CDP (Spielregeln in [`README.md`](README.md)):
  - acht Tabs, davon zwei Claude-Tabs mit „wartet“ und „arbeitet“ (über Hooks an die Test-App) und eine Gruppe mit drei Tabs;
  - Umsortieren, eine Gruppe per Ziehen bilden, einen Tab aus der Gruppe ziehen;
  - Zu- und Aufklappen, Breite ändern;
  - Neustart mit derselben Reihenfolge, Breite und zugeklappten Gruppen.
- [x] Bildschirmfotos hell und dunkel:
  - normale Breite mit Gruppe;
  - zugeklappt auf Symbolbreite;
  - mit 25 Tabs.
- [x] Am Schluss steht in den Hinweisen aus der Umsetzung, wie der Nutzer den Versuch startet (siehe Hinweise) und was im Versuch fehlt.

## Abnahme von Hand

Das ist der eigentliche Zweck des Tickets: Der Nutzer arbeitet eine Weile mit dem Versuch.

- [x] Die Seitenleiste fühlt sich im Alltag besser an als die Leiste oben, oder nicht. (Nach sieben Runden: „So passt das Aussehen.“)
- [x] Entscheidung festgehalten im Abschnitt „Entscheidung nach dem Versuch“ (übernehmen, nur links):
  - **übernehmen:** Ein Folgeticket macht den Versuch fertig, mit Fernsteuerung, Tests, Handbuch, Spezifikation, Changelog und der Frage „nur links oder wählbar“;
  - **verwerfen:** Der Branch wird gelöscht oder bleibt liegen, wie der Nutzer will.
- Fertig gemacht wird der Versuch in diesem Ticket (Abschnitt „Übernahme (2026-12-15)“) und mit Ticket 78. Die Abnahme der übernommenen Seitenleiste im Alltag steht in [`docs/abnahme.md`](../abnahme.md#tabs-in-einer-seitenleiste-ticket-77) unter „Tabs in einer Seitenleiste (Ticket 77)“.

## Entscheidung nach dem Versuch

**Übernehmen** (Nutzer am 2026-12-15): „So passt das Aussehen. Du kannst die Änderungen nach `main` übernehmen und eine neue Installer-Version erstellen.“

- **Nur links:** Die Seitenleiste ersetzt die Tab-Leiste oben, ohne Wahl zwischen oben und links und ohne Einstellung dafür.
- **Der Fuss ersetzt den Verbrauchsbalken** ganz (seit dem fünften Ausprobieren), nur in Claude-Tabs (seit dem sechsten).
- **Tastatur:** `Ctrl+Tab` zählt wie bisher bei der Leiste eine Gruppe als ihren gewählten Tab, auch aufgeklappt; das Handbuch beschreibt es so. Tastenkürzel zum Zuklappen sind nicht nötig.
- **Ablauf:** In diesem Ticket die Fernsteuerung mit zwei Test-Apps prüfen, kleine Lücken schliessen und Handbuch, Spezifikation, Changelog und Abnahme nachführen (Abschnitt „Übernahme (2026-12-15)“). Danach ein Review über alle Commits des Versuchs und der Übernahme, das Zusammenführen nach `main` und ein Installer 0.11.0. Was im Code nicht mehr angezeigt wird (Tab-Leiste, Liste einer Gruppe, Verbrauchsbalken), entfernt [Ticket 78](78-aufraeumen-nach-seitenleiste.md).

## Hinweise

- **Ausprobieren:**
  - Im Hauptordner `git switch versuch/seitenleiste` und `npm start`. Die Entwicklungs-THub läuft mit eigenem Datenordner (`%APPDATA%\THub-dev`) neben der installierten THub; ihre Tabs und Gruppen sind also eigene.
  - Zurück mit `git switch main`.
  - Ein Installer entsteht für den Versuch nicht.
- **Review:** Erst wenn der Nutzer den Versuch übernimmt, im Folgeticket, über alle Commits des Versuchs. Ein Review eines Stands, der vielleicht verworfen wird, lohnt nicht. Gemacht am 2026-12-16 über alle Commits des Versuchs und der Übernahme (`/code-review`, Stufe high): drei Befunde, zwei behoben, einer nicht nachgestellt und trotzdem abgesichert, siehe „Nacharbeit nach dem Review (2026-12-16)“.
- **Spielregeln** aus [`README.md`](README.md), besonders:
  - keine echten Maus- oder Tastatureingaben;
  - geerbte `THUB_*` entfernen;
  - Testmodus mit `THUB_TEST_HIDDEN=1` und `THUB_TEST_DATA_DIR`;
  - ein zufälliger hoher Debug-Port;
  - im PATH vorne das nachgemachte `claude`.
- **Fundstellen:**
  - `TabBar.tsx`, `Tab.tsx`, `GroupTab.tsx`, `tabMenu.tsx`, `groupMenu.tsx`, `TabTip.tsx`, `TabIcon.tsx`, `tabDrag.ts`, `useTabDrag.ts` in `src/renderer/tabs/`;
  - `App.tsx`;
  - Titelleiste und Layout in `src/renderer/styles/app.css`;
  - die Ansicht eines entfernten Rechners (`RemoteArea`, `remoteTabs.css`).

## Hinweise aus der Umsetzung

- **Ausprobieren:**
  - THub-dev beenden, falls sie läuft. Im Hauptordner `git switch versuch/seitenleiste` und `npm start` (baut und startet; neue Pakete braucht der Versuch keine).
  - Die Entwicklungs-THub läuft mit eigenem Datenordner `%APPDATA%\THub-dev` neben der installierten THub; ihre Tabs und Gruppen sind also eigene. Breite und Zustand der Seitenleiste liegen ebenfalls dort (siehe unten).
  - Zurück: THub-dev beenden, `git switch main`, bei Bedarf `npm start`. Auf `main` zeigt THub-dev wieder die Leiste oben; Tabs, Gruppen und Reihenfolge bleiben, denn der Kern ist im Versuch unverändert. Was die Seitenleiste gespeichert hat, liest `main` nicht und stört dort nicht.
  - Ein Installer entsteht für den Versuch nicht.
- **Aufbau** (`src/renderer/tabs/sidebar/`, CSS in `styles/sidebar.css`; `app.css` unverändert):
  - `Sidebar.tsx`: die Seitenleiste mit `+` und Pfeil, der Liste, Menüs, Tooltip, Umbenennen und dem rechten Rand zum Ziehen.
  - `SideRows.tsx`: Zeile eines Tabs (`SideTabRow`) und Kopfzeile einer Gruppe (`SideGroupHead`).
  - `SideTitleBar.tsx`: die Titelleiste ohne Tabs: ganz links der Knopf, der die Seitenleiste zu- und aufklappt, daneben der Umschalter der Fernsteuerung, dann freie Fläche, rechts die Knöpfe wie bisher.
  - `sideDrag.ts` (reine Rechnungen, Tests in `test/renderer/sideDrag.test.ts`), `useSideDrag.ts` (Ziehen im DOM), `sidebarRows.ts` (Einträge, zweite Zeile, angezeigter Tab), `sidebarPrefs.ts` (Breite und Zustand); Markup und Zustand in `test/renderer/sidebar.test.ts`.
  - `App.tsx`: `SideTitleBar` statt `TabBar`, darunter `.workbench` mit der Seitenleiste und `.workpane` (Terminal-Fläche, Fläche eines entfernten Rechners, Verbrauchsbalken). Die Tab-Leiste bleibt im Code und in ihren Tests.
- **Wiederverwendet statt kopiert:**
  - Menüs (`tabMenuEntries`, `projectColorEntries`, `groupMenuEntries`, `newTabMenuEntries`, `Menu`), Tooltip (`TabTipContent`, `groupTipRows`), Umbenennen (`RenameInput`), Status-Symbole (`TabIcon`, `GroupIcon`) und dieselben Befehle an den Rechner.
  - Aus `tabDrag.ts`: `dropSlot`, `dropTarget`, `leaveIndex`, `nextDwell`, `dwellLeft`, `INTO_GROUP_EDGE`, `startsDrag`, `inBox`, `autoScrollStep`; aus `useTabDrag.ts` das Abbild und das Schlucken des Klicks nach dem Ziehen (`createGhost`, `swallowNextClick`, dafür exportiert).
  - Dafür zwei kleine Umbauten am Code von `main`: Die Knöpfe rechts der Titelleiste (Freigabe, Wachhalten, Aufgaben, Zahnrad) sind ein eigener Teil `tabs/TitleButtons.tsx`, den Tab-Leiste und neue Titelleiste zeigen; der Zeitgeber der Tooltips steht in `tabs/useTooltip.ts`. `Tooltip` kann neu auch rechts neben einer Zeile aufgehen (`placement="right"`). Die Tab-Leiste sieht und verhält sich gleich; ihre Tests laufen unverändert.
- **Präzisierungen:**
  - **Zeilen:** Die zweite Zeile nennt den Status klein geschrieben („wartet auf dich“, „arbeitet“, „fertig“, „API-Fehler“, „Prozesse laufen“, „pausiert“), sonst den Ordner. Gekürzt wird er vorne, der letzte Ordner samt Trenner bleibt stehen („C:\wor…\termhub“); das geht mit CSS, ohne Messen. `×` erscheint nur beim Überfahren, auch beim angezeigten Tab (in der Leiste steht es dort immer).
  - **Kopfzeile einer Gruppe:** Ein Klick zeigt den gewählten Tab; zeigt sie ihn schon, klappt er die Gruppe auf bzw. zu, wie der Gruppen-Tab dann seine Liste öffnet. Der Pfeil klappt immer. Zugeklappt zeigt sie wie der Gruppen-Tab „Gruppe · gewählter Tab“, dessen Status, den Punkt und den Streifen seines Projekts, und sie ist hervorgehoben, wenn ihr gewählter Tab angezeigt ist. Aufgeklappt: Ordner-Symbol, kein Punkt und keine Farbe, weil jeder Tab darunter sie selbst zeigt.
  - **Knopf zum Zuklappen** ganz links in der Titelleiste, über der Seitenleiste: So steht er immer am selben Ort, und oben in der Seitenleiste passen `+` und Pfeil auch auf Symbolbreite (56 px) nebeneinander. Ein Tastenkürzel gibt es dafür nicht.
  - **Symbolbreite:** Symbol, Streifen und bei Gruppen Pfeil und Punkt; Name, Status und Ordner stehen im Tooltip rechts neben der Zeile. Umbenennen (`F2`, Menü) öffnet dort ein Feld rechts neben der Zeile.
  - **Entfernter Rechner:** Die Seitenleiste trägt dieselbe petrolfarbene Farbe wie seine Titelleiste.
  - **Hinweise:** Unten rechts und oben rechts stehen sie wie bisher; gemessen werden weiter Titelleiste, Eingabe und Verbrauchsbalken. Waagrecht sind sie höchstens so breit wie die Fläche rechts der Seitenleiste (`--side-w`).
  - **Ziehen** (Regeln in `sideDrag.ts`, übertragen auf die Senkrechte):
    - einzelner Tab: obere Hälfte davor, untere dahinter; über seiner Mitte nach 400 ms Verweilen die neue Gruppe (`groupTabs`); hervorgehoben, ohne Marke;
    - Kopfzeile: oberes Viertel vor die Gruppe, Mitte sofort ans Ende der Gruppe (`moveTabToGroup`, wie ein Gruppen-Tab), unteres Viertel an die erste Stelle der aufgeklappten bzw. hinter die zugeklappte Gruppe;
    - zwischen den Tabs einer Gruppe an diese Stelle (`moveTabToGroup` mit Stelle, Marke eingerückt); im unteren Viertel ihres letzten Tabs hinter die Gruppe (Marke über die volle Breite);
    - aus einer Gruppe zwischen einzelne Einträge: einzeln dorthin (`removeTabFromGroup` mit Position);
    - eine Gruppe zieht man an ihrer Kopfzeile, sie wandert als Block (`moveGroup`); der Aufgaben-Tab wird nur umsortiert.
    - **Abweichung, eigene Kopfzeile:** Für einen Tab aus der Gruppe selbst gilt dort obere Hälfte vor die Gruppe hinaus, untere an ihre erste Stelle. In der Leiste gilt über dem eigenen Gruppen-Tab nichts (Ticket 76), weil die Liste unter ihm aufgeht; diese Gefahr gibt es in der Seitenleiste nicht.
    - Abgelegt wird nur über der Liste und nur auf das angezeigte Ziel (`SideAimTracker` wie `BarAimTracker`). Escape, Fokusverlust und Loslassen anderswo brechen ab. Am oberen und unteren Rand der Liste scrollt sie von selbst.
  - **Breite und Zustand** sind Einstellungen der Oberfläche: im `localStorage` der Seite unter `thub.sidebar` (Breite 160 bis 400 px, Vorgabe 240 px; auf Symbolbreite zugeklappt; zugeklappte Gruppen pro Rechner), also im Datenordner der App unter `Local Storage`, nicht in `state.json`. Gelesen wird tolerant; eine Gruppe, die es nicht mehr gibt, fällt beim nächsten Auf- oder Zuklappen heraus. Mit dem Fokus auf dem rechten Rand ändern die Pfeiltasten die Breite um 16 px.
- **Tastatur:** Der Kern ist unverändert: `Ctrl+Tab`, `Ctrl+PageDown` / `Ctrl+PageUp` und `Ctrl+1` … `Ctrl+9` zählen die Einträge wie in der Leiste, eine Gruppe als ihr gewählter Tab, auch aufgeklappt. Die anderen Tabs einer aufgeklappten Gruppe erreicht man mit der Maus oder der Palette.
- **In der Test-App geprüft** (Testmodus mit eigenem Datenordner im Temp-Ordner, zufälliger Debug-Port, `--disable-features=CalculateNativeWinOcclusion`, `Emulation.setFocusEmulationEnabled`, nur CDP auf der eigenen Seite und `Input.dispatchMouseEvent`, cmd-Tabs, das nachgemachte `claude` vorne im PATH, Git-Repositorys nur im Temp-Ordner, Skalierung 150 %; drei Läufe mit zwei Neustarts, 59 Prüfungen, alle gut):
  - acht Tabs, zwei davon Claude-Tabs mit „arbeitet“ und „wartet auf dich“ in der zweiten Zeile (über Hooks an die Test-App), ruhende mit Ordner, jeder Tab mit Projekt mit Streifen;
  - umsortieren; ohne Verweilen keine Gruppe; nach dem Verweilen Ziel hervorgehoben ohne Marke, Gruppe an der Stelle des Ziels und Name zum Ändern; ein dritter Tab auf die Kopfzeile sofort ans Ende; ein Tab aus der Gruppe zwischen einzelne Einträge, zurück zwischen die Tabs der Gruppe (Marke eingerückt), in der Gruppe umsortiert; Escape und Loslassen über dem Terminal ändern nichts, kein Abbild bleibt liegen;
  - `Ctrl+1` … `Ctrl+6` und `Ctrl+Tab` in der Reihenfolge der Seitenleiste;
  - Gruppe zu- und aufklappen; Breite 320, höchstens 400, mindestens 160 px; auf Symbolbreite (56 px) und zurück;
  - Neustart: dieselbe Reihenfolge, Breite 320 px und die zugeklappte Gruppe; nach einem zweiten Neustart weiter auf Symbolbreite;
  - `WM_NCHITTEST` an das eigene Fenster: die freie Fläche der Titelleiste (auch über der Seitenleiste) verschiebt das Fenster, Minimieren und Schliessen bleiben die Fensterknöpfe, Knöpfe, Seitenleiste und Terminal gehören der Seite;
  - Hinweis „wartet“ unten rechts rechts der Seitenleiste, über dem Verbrauchsbalken und, mit der Eingabe unten im Terminal, über der Eingabe; Kurzmeldung „Aufgabe erfasst“ oben rechts darüber; Verbrauchsbalken nur rechts, die Seitenleiste bis zum unteren Rand;
  - 25 Tabs: die Liste scrollt, der neue und nach `Ctrl+1` der erste Tab bleiben sichtbar; am unteren Rand scrollt sie beim Ziehen von selbst;
  - Tooltip mit dem Namen rechts neben der Zeile, `F2` auf Symbolbreite, Doppelklick in der Zeile, Rechtsklick-Menüs von Tab und Kopfzeile, mittlere Maustaste schliesst, Aufgaben-Tab mit seiner Übersicht rechts der Seitenleiste.
  - Bildschirmfotos hell und dunkel (normale Breite mit Gruppe, Symbolbreite, 25 Tabs) liegen nicht im Repository.
- **Was im Versuch fehlt oder nur halb geht:**
  - **Fernsteuerung:** Die Seitenleiste bekommt ihren Rechner hineingereicht und schickt dieselben Befehle wie die Leiste, also auch dieselben `GUEST_COMMANDS`. Beim Zuschauen lässt sich nichts ziehen, `×` fehlt, `+` ist aus, das Menü eines Tabs hat nur „Pfad kopieren“; auf- und zuklappen geht, es ist nur Ansicht. Geprüft ist das nur am Markup, nicht mit zwei Test-Apps; ob Ziehen mit Steuerung beim entfernten Rechner ankommt, ist ungeprüft.
  - Zugeklappte Gruppen eines entfernten Rechners merkt sich die Oberfläche, die ihn zeigt, pro Kennung des Rechners; der andere Rechner sieht sie aufgeklappt.
  - Die Liste einer Gruppe als Menü gibt es in der Seitenleiste nicht; ihre Tabs stehen darunter. „Neues Terminal“ in einer Gruppe geht über das Menü der Kopfzeile.
  - Mit `Ctrl+Tab` erreicht man in einer aufgeklappten Gruppe nur ihren gewählten Tab (Kern unverändert).
  - Pro Tab zwei Textzeilen: Bei 800 px Fensterhöhe passen rund 15 Tabs, danach scrollt die Liste.
  - Beim Doppelklick auf die Kopfzeile einer Gruppe, deren gewählter Tab angezeigt ist, klappt der erste Klick sie auf bzw. zu, bevor das Umbenennen beginnt.
  - Beim Aufgaben-Tab steht in der zweiten Zeile der Aufgaben-Ordner.
  - Handbuch, Spezifikation, Changelog und Abnahme beschreiben weiter die Leiste oben.
- **Bei einer Übernahme müsste ein Folgeticket:**
  - ein Review über alle Commits des Versuchs machen;
  - „nur links oder wählbar“ entscheiden; bei „wählbar“ eine Einstellung bauen, bei „nur links“ die Tab-Leiste samt Liste der Gruppe und ihren Tests entfernen;
  - den gemeinsamen Zustand der Menüs von Tab-Leiste und Seitenleiste in einen Hook zusammenführen, falls beide bleiben;
  - Breite und Zustand bei Bedarf aus dem `localStorage` in die Einstellungen des Kerns holen (Test mit dem eingefrorenen Leser einer älteren THub);
  - die Fernsteuerung mit zwei Test-Apps prüfen (Ziehen mit Steuerung, Zuschauen);
  - über Tastenkürzel entscheiden: Seitenleiste zuklappen, Gruppe auf- und zuklappen, `Ctrl+Tab` durch die sichtbaren Zeilen (bräuchte den Kern);
  - Handbuch („Tabs“ bis „Gruppen“, „Farbe pro Projekt“, „Tastenkürzel“), Spezifikation („Oberfläche (Renderer)“ mit Massen der Seitenleiste: 160 bis 400 px, Vorgabe 240 px, Symbolbreite 56 px, Zeilenhöhen), Changelog und Abnahme nachführen.

## Ergänzung nach dem ersten Ausprobieren (2026-12-15)

- **Wunsch des Nutzers:** Nach dem ersten Ausprobieren: „Irgendwie wirkt die linke Seite nun ziemlich leer.“ Unter den Tabs bleibt viel Höhe ungenutzt. Von vier Ideen hat er eine gewählt: einen Fuss, der unten in der Seitenleiste angedockt ist und den Überblick zeigt. Der Stand liegt wie der Versuch im Branch `versuch/seitenleiste`; ausprobieren wie oben unter „Ausprobieren“.
- **Was gebaut ist** (Kern unverändert):
  - **Fuss** (`sidebar/SideFooter.tsx`, CSS in `styles/sidebar.css`): unten angedockt, durch eine feine Linie von der Liste getrennt; die Liste scrollt darüber, der Fuss bleibt immer stehen. Die Seitenleiste nimmt ihn als `footer` entgegen. Oben die Aufgaben, darunter der Claude-Verbrauch, ganz unten Wachhalten und Zahnrad. Symbol und Text stehen bündig mit denen der Tabs, ruhend ohne Fläche wie die Zeilen.
  - **Aufgaben:**
    - Eine Zeile mit Aufgaben-Symbol und derselben Zahl wie früher am Knopf „Aufgaben“ (Überfällig und Heute aus der Zeitleiste, Ticket 45), als Text: „3 heute fällig“, nur Überfälliges „2 überfällig“, beides „3 fällig, davon 1 überfällig“; die Zahl ist rot, sobald etwas überfällig ist. Ohne Fälliges steht gedämpft „Nichts fällig“ da.
    - Darunter gedämpft die nächste anstehende Aufgabe, etwa „16:47 Rechnung prüfen“; ohne Uhrzeit heute nur der Titel.
    - **Was „nächste“ heisst:** die oberste Zeile der Übersicht im Aufgaben-Tab, soweit sie zur Zahl zählt, also der erste Eintrag von „Überfällig“, sonst von „Heute“. Die Zeitleiste ordnet genau so: zuerst Überfälliges, in jeder Gruppe zuerst, was früher ansteht, dann nach Erfassung. Was der Fuss nennt, steht deshalb beim Öffnen des Aufgaben-Tabs ganz oben. Ein heute schon vorbeigegangener Termin bleibt vorne, statt dem nächsten in der Zukunft Platz zu machen: Er ist noch offen und das Dringendste.
    - **Welche Uhrzeit:** die des Werts, der die Aufgabe einordnet: bei einer überfälligen die Frist, sonst der frühere von massgeblichem Termin und Frist, bei Gleichstand die Frist (wie bei den Erinnerungen). Eine Frist steht als „bis 14:00“ da. Ist dieser Wert nicht heute mit Uhrzeit (liegengebliebener Termin, Frist gestern, Termin ohne Uhrzeit), steht nur der Titel da. Ohne Fälliges gibt es keine zweite Zeile, auch wenn morgen etwas ansteht.
    - Ein Klick öffnet den Aufgaben-Tab wie bisher der Knopf und `Ctrl+Shift+A` (`openOwnTasks`, bei einem entfernten Rechner also zurück zum eigenen). Der Tooltip ist der des früheren Knopfs („Aufgaben (Ctrl+Shift+A) – 1 überfällig, 2 heute“). Solange der Aufgaben-Tab angezeigt wird, steht die Zeile in voller Textfarbe.
    - Zahl und nächste Aufgabe gehen mit der Uhr der Oberfläche im Minutentakt, wie die Zahl am Knopf.
  - **Claude-Verbrauch:**
    - Session und Woche untereinander mit Stern, Bezeichnung, Mini-Balken und Prozent, im Look der Mini-Balken des Verbrauchsbalkens: 12 Segmente, ab 90 % orange, nach einem Reset gedämpft mit 0 %. Ohne Angaben gedämpft „Noch keine Angaben von Claude“. Immer sichtbar, auch in normalen Terminals.
    - **Welche Werte:** in einem Claude-Tab die seines Kontos (während eines Wechsels die des neuen), genau wie der Verbrauchsbalken (`usageBarTab`, `shownAccount`); sonst, auch ohne angezeigten Tab, die zuletzt bekannten des Standard-Kontos (`claudeAccounts.defaultId`, mit dem neue Sessions ohne passende Regel starten).
    - **Weg der Daten:** der Stand, den der Kern seit den Tickets 38 und 54 ohnehin für den Balken meldet (`UsageSnapshot.limits` je Konto; über einen Neustart nur der des heutigen Kontos). Der Kern bleibt unverändert. Der Fuss nimmt aus der Oberfläche des Balkens `usageBarItems` (Prozent, Segmente, Warnung, abgelaufen), `usageTooltip`, `otherAccountRows` und `UsageTooltipContent`.
    - **Tooltip** wie der des Balkens, ohne Modell und Kosten: je Limit Prozent, Reset als Uhrzeit mit Restzeit, „Stand … aus Tab …“ und der Hinweis, woher die Limits kommen. Ab zwei Konten nennt der Titel das Konto („Verbrauch · Privat“, in einem normalen Terminal „Verbrauch · Privat (Standard-Konto)“), darunter stehen die anderen Konten.
    - Der Verbrauchsbalken unten in Claude-Tabs ist unverändert.
  - **Knöpfe:** Der Schalter „Rechner wach halten“ mit Pfeil-Menü und das Zahnrad stehen in einer Zeile ganz unten, links der Schalter, rechts das Zahnrad. Den Knopf „Aufgaben“ ersetzt die Zeile der Aufgaben.
    - Verhalten wie bisher, auch der Fehlerzustand (Schalter wieder aus, roter Hinweis) und der Tooltip zur Freigabe (Ticket 70).
    - Das Pfeil-Menü geht am unteren Rand von selbst nach oben auf und bleibt ganz im Fenster (bestehende Regel in `Menu`); die Tooltips im Fuss gehen über ihm auf.
    - Der Schalter ist dafür ein eigener Teil (`tabs/KeepAwakeSwitch.tsx`), den auch `TitleButtons` der Tab-Leiste zeigt; dort sieht und verhält sich alles gleich.
  - **Titelleiste** (`SideTitleBar`): ganz links der Knopf zum Zuklappen, daneben der Umschalter, rechts bei eingeschalteter Freigabe ihr Symbol, dann die Fensterknöpfe. Der Rest ist freie Fläche zum Verschieben.
  - **Auf Symbolbreite** stehen nur Symbole untereinander, die Tooltips rechts daneben:
    - das Aufgaben-Symbol mit der Zahl als kleinem Abzeichen, rot bei Überfälligem; der Tooltip nennt die Zahlen und die nächste Aufgabe;
    - zwei schmale senkrechte Balken für Session und Woche, von unten gefüllt mit 12 Segmenten, ohne Angaben leer und gedämpft; Tooltip wie oben;
    - Wachhalten als Symbol der Stufe mit kleinem Schalter; ein Klick schaltet;
    - das Zahnrad.
  - **Fernsteuerung:** Aufgaben, Wachhalten und Zahnrad gehören wie bisher immer zum eigenen Rechner; ein Klick auf die Aufgaben schaltet zum eigenen zurück. Der Verbrauch ist der des angezeigten Rechners wie beim Balken (sein Stand und seine Konten): in einem Claude-Tab das Konto des Tabs, sonst sein Standard-Konto. Solange von einem entfernten Rechner kein Stand da ist, steht „Noch keine Angaben von Claude“.
  - **Reine Rechnungen** in `sidebar/sideFooterView.ts` (`tasksLine`, `nextTask`, `footUsage`, `footUsageTitle`); Tests samt Markup aufgeklappt und auf Symbolbreite in `test/renderer/sideFooter.test.ts` (21). `test/renderer/sidebar.test.ts` prüft die Titelleiste ohne diese Knöpfe und mit der Freigabe.
- **Abweichungen:**
  - **Wortlaut:** „3 heute fällig“ nur, wenn alles aus „Heute“ kommt. Die Zahl zählt auch Überfälliges, das nicht heute fällig ist; deshalb „2 überfällig“ bzw. „3 fällig, davon 1 überfällig“. So bleibt die Zahl die des früheren Knopfs.
  - **Wachhalten auf Symbolbreite ohne Pfeil:** Für Symbol, Schalter und Pfeil reichen 56 px nicht. Die Stufe wählt dort ein Rechtsklick auf den Schalter (dasselbe Menü, neu) oder die Befehlspalette.
  - **Ein Tooltip für beide Limits** statt einem pro Balken, wie beim Verbrauchsbalken.
  - **Schmale Seitenleiste:** Unter 200 px entfällt der Stern vor den Limits, und die Segmente werden schmaler; die Zeile der Aufgaben wird hinten gekürzt („3 fällig, davon 1 ü…“).
- **In der Test-App geprüft** (Testmodus mit eigenem Datenordner unter `C:\tmp`, zufälliger Debug-Port, `--disable-features=CalculateNativeWinOcclusion`, `Emulation.setFocusEmulationEnabled`, CDP nur auf der eigenen Seite und `Input.dispatchMouseEvent`, cmd-Tabs, ein eigenes `claude.cmd` vorne im PATH und der Ordner von `claude.exe` herausgenommen, Skalierung 150 %, Fenster 1200 × 800; 59 Prüfungen in zwei Starts, alle gut):
  - ohne Aufgaben „Nichts fällig“; ohne Angaben „Noch keine Angaben von Claude“, auch im Claude-Tab vor der ersten Statuszeile;
  - Aufgaben über MCP an die Test-App: „2 heute fällig“ mit „16:47 Rechnung prüfen“; dazu eine überfällige Frist: „3 fällig, davon 1 überfällig“, die Zahl rot, als nächste die überfällige ohne Uhrzeit; die Zahl gleich der Zahl der Aufgaben in `aufgaben.json`;
  - Statuszeile an die Schnittstelle der Test-App (Session 38 %, Woche 21 %, wie in Ticket 38): Fuss und Balken mit denselben Werten, Mini-Balken mit 5 und 3 Segmenten; in einem normalen Tab kein Balken, der Fuss weiter mit den Werten des Standard-Kontos; Tooltip über dem Fuss mit Reset und Restzeit;
  - ein Klick auf die Aufgaben-Zeile öffnet den Aufgaben-Tab mit Übersicht, die Zeile ist dann hervorgehoben; auf Symbolbreite ebenso über das Symbol;
  - Wachhalten ein und aus (der Port im Testmodus schreibt nur seine Zeile), Pfeil-Menü nach oben und ganz im Fenster, Stufe „Rechner und Bildschirm“ gewählt; auf Symbolbreite Klick ein und aus, Rechtsklick mit den Stufen; zweiter Start mit `THUB_TEST_KEEPAWAKE_FAIL=1`: Schalter wieder aus, roter Hinweis;
  - das Zahnrad öffnet die Einstellungen, Escape schliesst sie;
  - zugeklappt: Abzeichen „3“ rot, zwei senkrechte Balken mit 5 und 3 Segmenten, alle Symbole in der Breite, Tooltip rechts daneben;
  - 25 Tabs: Die Liste scrollt über dem Fuss, der Fuss steht beim Scrollen still und ganz im Fenster, der angezeigte Tab bleibt sichtbar; bei 160 px Breite sind die Prozente ganz sichtbar;
  - `WM_NCHITTEST` an das eigene Fenster: Die freie Fläche der Titelleiste, auch über der Seitenleiste, verschiebt das Fenster (`HTCAPTION`); der Knopf zum Zuklappen, das Zahnrad im Fuss und die Seitenleiste gehören der Seite (`HTCLIENT`);
  - Bildschirmfotos hell und dunkel (normale Breite mit drei Tabs, zugeklappt, 25 Tabs) liegen nicht im Repository.
  - Nicht geprüft ist wie im übrigen Versuch die Fernsteuerung mit zwei Test-Apps.
  - Für Prüfungen: Das Ereignis mit dem neuen Stand erreicht die Oberfläche kurz nach dem Schnappschuss. Wer gleich nach `window.thub.loadSnapshot()` wieder klickt (etwa auf den Schalter), schaltet mit dem alten Stand; vorher auf das DOM warten (`aria-checked`).
- **Bei einer Übernahme müsste ein Folgeticket zusätzlich:**
  - den Fuss ins Review nehmen, samt `KeepAwakeSwitch` und dem geänderten `TitleButtons`;
  - entscheiden, ob der Fuss den Verbrauchsbalken in Claude-Tabs teilweise ersetzt (Session und Woche stehen dort jetzt doppelt) oder beides bleibt;
  - bei „nur links“ `TasksButton` und `TitleButtons` samt Tests mit der Tab-Leiste entfernen; bei „wählbar“ beide Orte für Aufgaben, Wachhalten und Zahnrad pflegen;
  - die Fernsteuerung mit zwei Test-Apps prüfen: Verbrauch des angezeigten Rechners, Aufgaben und Wachhalten des eigenen, ein Klick auf die Aufgaben schaltet zurück;
  - klären, ob die Limits weiterer Konten einen Neustart überstehen sollen: Ist das Standard-Konto ein weiteres Konto, zeigt der Fuss in normalen Terminals nach einem Neustart „Noch keine Angaben von Claude“, bis Claude in einem Tab dieses Kontos antwortet (Regel aus Ticket 54);
  - über einen Ausblick entscheiden, wenn nichts fällig ist (etwa die nächste Aufgabe von morgen);
  - Handbuch („Aufgaben-Tab“ und „Übersicht und Zahl am Knopf“: Zeile im Fuss statt Knopf; „Rechner wach halten“: Lage des Schalters; ein Abschnitt zum Fuss beim „Verbrauchsbalken“; „Einstellungen“: Zahnrad im Fuss), die Spezifikationen (THub „Oberfläche (Renderer)“, Aufgaben „Knopf mit Zahl“), `docs/entwicklung.md` (Selektoren für Prüfungen: `.side-foot`, `.foot-tasks`, `.foot-count`, `.foot-next`, `.foot-usage`, `.foot-limit`, `.foot-vbars`, `.keepawake.compact`) und die Abnahme nachführen.

## Nach dem zweiten Ausprobieren (2026-12-15)

- **Wunsch des Nutzers:** „Die Aufgaben, das Wachhalten und die Einstellungen würde ich oben in der Leiste lassen.“
- **Geändert:**
  - Der Knopf „Aufgaben“ mit Zahl, der Schalter „Rechner wach halten“ mit Pfeil-Menü und das Zahnrad stehen wieder rechts in der Titelleiste, wie bei der Tab-Leiste: `SideTitleBar` und `TitleButtons` wie vor der Ergänzung.
  - Der Fuss zeigt nur noch den Claude-Verbrauch (Session und Woche, auf Symbolbreite zwei senkrechte Balken), mit denselben Regeln für die Werte wie oben.
  - Entfernt: die Zeile der Aufgaben und die nächste Aufgabe im Fuss (`tasksLine`, `nextTask`), die Knöpfe im Fuss, `KeepAwakeSwitch` und das CSS dazu.
- **Tests:** `test/renderer/sideFooter.test.ts` prüft nur noch den Verbrauch (Werte und Markup aufgeklappt und auf Symbolbreite), `test/renderer/sidebar.test.ts` wieder die Knöpfe in der Titelleiste.
- **Bei einer Übernahme** gelten die Punkte oben, soweit sie den Verbrauch betreffen. Was dort zu Aufgaben, Wachhalten und Zahnrad im Fuss steht, entfällt.

## Nach dem dritten Ausprobieren (2026-12-15)

- **Wunsch des Nutzers:** „Wo in der Seitenleiste kann ich jetzt sehen, welcher Claude-Account aktiv ist und mit welchem Modell gearbeitet wird? Ausserdem ist es nicht notwendig, bei den Tabs die URL anzuzeigen.“ Und auf die Rückfrage: „Die Claude-Informationen sollten jeweils auch beim Session- und Wochenlimit angezeigt werden, und die Tabs brauchen keine zweite Zeile.“
- **Geändert:**
  - **Tabs einzeilig:** nur Symbol und Name (Zeile 32 px statt 42 px). Status als Text und Ordner stehen im Tooltip wie bei der Tab-Leiste. `statusLine` und `folderParts` sind weg.
  - **Konto und Modell im Fuss**, über Session und Woche: Stern, Name des Kontos, dahinter gedämpft Modell und Effort-Level wie im Verbrauchsbalken („Standard · Opus 5.5 · high“). Das Konto steht anders als im Balken auch mit nur einem Konto da. Ohne Claude-Tab: „Privat (Standard-Konto)“ ohne Modell; nicht angemeldet: „· nicht angemeldet“. Reine Funktionen `footClaude` und `footClaudeText` in `sideFooterView.ts`; `footUsageTitle` ist weg, der Tooltip trägt denselben Text als Titel.
  - **Auf Symbolbreite** nennt der Tooltip und das `aria-label` der Balken Konto und Modell.
- **Tests:** `sideFooter.test.ts` (Konto und Modell, Markup), `sidebar.test.ts` (eine Zeile pro Tab). Geprüft in einer versteckten Test-App: Zeilenhöhe 32 px, keine zweite Zeile, Fuss mit „Standard (Standard-Konto)“.

## Nach dem vierten Ausprobieren (2026-12-15)

- **Wunsch des Nutzers:** „Mach die Schrift der Tabs ein wenig grösser.“
- **Geändert:** Die Zeilen der Seitenleiste (Tabs und Kopfzeilen der Gruppen) und das Abbild beim Ziehen haben 13,5 px statt 12,5 px.
- **Vorschau mit Beispieldaten** (nicht im Repository): eigener Datenordner unter `C:\tmp`, zwei Konten („Firma“ als heutiges, „Privat“ mit Regel für einen Ordner), zwei Claude-Tabs mit nachgemachtem `claude`, Modell und Limits über `/hooks/SessionStart` und `/claude/statusline` der Vorschau, zwei Aufgaben mit fälliger Erinnerung über `/mcp`.

## Nach dem fünften Ausprobieren (2026-12-15)

- **Wunsch des Nutzers:** „Sollten die Claude-Informationen am unteren Rand nicht komplett ersetzt werden durch die Anzeigen in der Sidebar? Ich meinte nur, dass es auch in der Sidebar möglich sein soll, den Claude-Account zu wechseln. Ausserdem sollten die Tabs allgemein ein wenig höher sein, damit man sie einfach erreicht.“
- **Geändert:**
  - **Kein Verbrauchsbalken mehr** unter Claude-Tabs; das Terminal reicht immer bis unten. Der Fuss zeigt alles, was der Balken zeigte: Konto, Modell mit Effort-Level, Session, Woche und, neu im Fuss, die Kosten der Session („API $4.12“) unter den Limits.
  - **Konto wechseln im Fuss:** In einem Claude-Tab ist das Konto der Knopf aus dem Balken (`AccountSwitcher`) mit derselben Auswahl, „Konten verwalten …“ und derselben Rückfrage vor dem Neustart; beim Zuschauen ohne Auswahl, ausser im Aufgaben-Tab. Ohne Claude-Tab steht das Standard-Konto als Text da. Den Anmeldestand holt der Fuss wie der Balken einmal von selbst (`useLoginRefreshOnce`, aus `UsageBar.tsx` herausgelöst). Auf Symbolbreite lässt sich das Konto nicht wechseln; der Tooltip nennt Konto, Modell, Limits und Kosten.
  - **Höhere Zeilen:** Tabs 38 px (vorher 32), Kopfzeilen der Gruppen 36 px, zugeklappt 38 px; auf Symbolbreite ebenfalls 38 px.
- **Tests:** `sideFooter.test.ts` (Knopf des Kontos auch mit einem Konto, Kosten unter der Woche, Zuschauen ohne Auswahl, ohne Claude-Tab nur Text). In der Vorschau geprüft: Zeilen 38 px, kein `.usage-bar`, Fuss „Firma ▾ · Opus 5.5 · high“, Session 38 %, Woche 21 %, API $4.12.
- **Bei einer Übernahme** fällt der Punkt „ob der Fuss den Verbrauchsbalken teilweise ersetzt“ weg: Er ersetzt ihn ganz. Ein Folgeticket muss dann `UsageBar` samt Tests und Handbuch entfernen oder bei „wählbar“ beide pflegen.

## Nach dem sechsten Ausprobieren (2026-12-15)

- **Wunsch des Nutzers:** „Die Claude-Informationen sollen nur angezeigt werden, wenn auch ein Claude-Tab offen ist. Wenn zum Beispiel eine PowerShell-Konsole offen ist, ergibt es keinen Sinn, das Sessionlimit anzuzeigen. Ausserdem sollte der Name des ausgewählten Kontos nur angezeigt werden, wenn mindestens zwei Konten hinterlegt sind.“
- **Geändert:**
  - **Fuss nur in einem Claude-Tab** (angezeigter Tab mit Claude-Session oder im Wechsel des Kontos, wie früher der Balken): In einem normalen Terminal und ohne angezeigten Tab gibt es keinen Fuss, die Liste der Tabs reicht bis unten; ebenso auf Symbolbreite.
  - **Kontoname nur ab zwei Konten**, wie im Verbrauchsbalken: dann der Knopf mit Auswahl, dahinter gedämpft das Modell. Mit einem Konto steht vorne das Modell in voller Textfarbe; ohne Modell (noch nicht gemeldet) entfällt die Kopfzeile, und der Stern steht vor den Limits bzw. vor „Noch keine Angaben von Claude“. `FootClaude.byDefault` ist weg, neu `footAccountText`.
- **Tests:** `sideFooter.test.ts` (kein Fuss in normalen Terminals, Kontoname nur ab zwei Konten, Stern ohne Kopfzeile). In der Vorschau geprüft: `notizen` ohne Fuss, `kundenportal` „Firma ▾ · Opus 5.5 · high“, `haushaltsbuch` „Privat ▾ · Sonnet 5.5 · medium“.

## Nach dem siebten Ausprobieren (2026-12-15)

- **Wunsch des Nutzers:** „Was noch fehlt, ist der Reset-Zeitpunkt der Limits.“
- **Geändert:** Hinter den Prozenten von Session und Woche steht gedämpft der Zeitpunkt des Resets, wie im Balken, aber ohne „Reset“ davor: „19:03“, über einen Tag hinaus mit Wochentag („Sa 21:27“). Er fehlt wie im Balken nach dem Reset und ohne bekannten Zeitpunkt; der Titel nennt „Reset …“. Unter 200 px Breite fällt die Spalte weg, der Tooltip nennt den Reset weiter mit Restzeit. `FootLimit.resetTime` in `sideFooterView.ts`.
- **Tests:** `sideFooter.test.ts` (Zeitpunkte im Markup, keiner nach dem Reset). In der Vorschau geprüft.

## Übernahme (2026-12-15)

Den Versuch fertig gemacht für `main`: Fernsteuerung mit zwei Test-Apps geprüft, eine kleine Lücke geschlossen, die Kommentare im Code und die Doku nachgeführt, Ticket 78 geschrieben. Ausgangspunkt war der letzte Stand des Versuchs (Commit „Ticket 77: Reset-Zeitpunkt der Limits im Fuss“). Danach folgen das Review über alle Commits des Versuchs und dieser Übernahme (`/code-review`, Stufe high), das Zusammenführen nach `main` und der Installer 0.11.0.

- **Fernsteuerung mit zwei Test-Apps geprüft** (beide im Testmodus mit eigenem Datenordner unter `C:\tmp`, Debug-Ports von Windows vergeben, `--disable-features=CalculateNativeWinOcclusion`, `Emulation.setFocusEmulationEnabled`, CDP nur auf den eigenen Seiten, Maus nur über `Input.dispatchMouseEvent`; der Vermittler aus dem Worktree mit `npm run relay:dev` in `miniflare` auf `127.0.0.1`; gekoppelt über `sendRemote`; als `claude` vorne im PATH ein eigenes `claude.cmd`, das Adresse, Token und Tab der Test-App in eine Datei schreibt und wartet, der Ordner von `claude.exe` herausgenommen; Modell, Effort-Level, Limits und Kosten über `/claude/statusline` an die Test-App „Zuhause“). „Zuhause“ hatte fünf cmd-Tabs in eigenen Ordnern (je ein Projekt mit Farbe), eine Gruppe, zwei Konten und einen Claude-Tab, „Notebook“ zwei Tabs. 52 Prüfungen, alle gut:
  - **Umschalten** mit `Ctrl+Shift+R`: Titelleiste und Seitenleiste des Notebooks petrolfarben, beide in derselben Farbe; die Seitenleiste zeigt Tabs, Gruppe und Farben von Zuhause in derselben Reihenfolge und mit denselben Farbnummern. Der Umschalter nennt „Zuhause“, sein Menü „Dieser Rechner“ und „Zuhause · erreichbar“; rechts stehen die eigenen Knöpfe (Wachhalten, Aufgaben, Zahnrad). Bei Zuhause ist das Symbol der Freigabe hervorgehoben, und über dem Terminal steht „Wird von Notebook gesteuert“.
  - **Ziehen mit Steuerung** kommt bei Zuhause an: umsortiert, eine Gruppe mit Verweilen gebildet, ein Tab aus der Gruppe einzeln an den Anfang gezogen, ein Tab auf die Mitte einer Kopfzeile ans Ende dieser Gruppe; danach zeigen beide Seitenleisten denselben Stand. Rechtsklick-Menü mit Steuerung vollständig, ohne „Ordner im Explorer öffnen“; Umbenennen per Doppelklick, `+` und `×` wirken bei Zuhause.
  - **Fuss** beim Notebook mit Konto, Modell, Session, Woche, Resets und Kosten von Zuhause („Firma ▾ · Opus 5.5 · high“, 38 %, 21 %, $4.12); das Konto ist mit Steuerung wählbar, die Auswahl nennt beide Konten ohne „Konten verwalten …“. „Privat“ gewählt: Rückfrage beim Notebook, danach startet Claude bei Zuhause mit dem Ordner dieses Kontos neu, und der Fuss nennt „Privat“. Auf Symbolbreite zwei senkrechte Balken, der Tooltip nennt Konto, Modell und Limits von Zuhause.
  - **Zugeklappte Gruppe** beim Notebook unter der Kennung von Zuhause gemerkt; bei Zuhause bleibt sie aufgeklappt.
  - **Zuschauen bei Zuhause**, während das Notebook steuert: `+` aus, kein `×`, Ziehen ändert nichts, das Konto im Fuss des Claude-Tabs ist nicht wählbar, im Aufgaben-Tab (über `Ctrl+Shift+A` geöffnet) schon. Das Notebook sieht den Aufgaben-Tab von Zuhause nicht.
  - **Zuschauen beim Notebook**, nachdem Zuhause die Steuerung zurückgeholt hat: „Zuhause steuert“ mit „Steuerung übernehmen“; `+` aus, kein `×`, Ziehen ändert bei Zuhause nichts und lässt kein Abbild liegen, das Konto im Fuss ist nicht wählbar und öffnet keine Auswahl, der Fuss zeigt weiter den Verbrauch von Zuhause; das Menü eines Tabs hat nur „Pfad kopieren“, ein Rechtsklick auf eine Kopfzeile öffnet nichts und lässt den Balken aufleuchten; auf- und zuklappen geht.
  - **Unterbruch:** Vermittler beendet: Fläche „Verbindung unterbrochen, wird neu aufgebaut“, die Liste der Seitenleiste blass; Vermittler mit demselben Port und Schlüssel wieder gestartet: wieder `live`, nicht mehr blass.
  - **Zurück zum eigenen Rechner:** die eigenen zwei Tabs, ohne Fuss (nur cmd-Tabs), `+` und `×` wieder da, `--side-w` wieder gesetzt, Umschalter „Dieser Rechner“.
  - **Ergebnis:** In der Fernsteuerung war nichts kaputt; dafür gibt es deshalb keinen neuen Test. Wie bisher steht der Balken „Wird von Notebook gesteuert“ nicht im Aufgaben-Tab (Ticket 67); die Steuerung holt man dort über einen anderen Tab zurück.
  - Bildschirmfotos (Notebook steuert und schaut zu, Zuhause wird gesteuert, Fuss mit Auswahl, Symbolbreite) liegen nicht im Repository.
- **Lücke geschlossen: Doppelklick auf die Kopfzeile.** Zeigt das Fenster den gewählten Tab einer Gruppe, klappte der erste Klick eines Doppelklicks die Gruppe auf bzw. zu, bevor das Umbenennen begann. Jetzt nimmt der Doppelklick das zurück (`SideGroupHead`); was ein Klick tut, rechnet die reine Funktion `headClick` in `sidebarRows.ts` (Test in `test/renderer/sidebar.test.ts`). In der Test-App geprüft, aufgeklappt und zugeklappt: Ein Klick klappt, ein Doppelklick benennt um und lässt die Gruppe, wie sie war (6 Prüfungen).
- **Kommentare im Code** beschreiben die Seitenleiste als Stand statt als Versuch im Branch; das Verhalten ist unverändert.
- **Die übrigen Punkte aus „Was im Versuch fehlt“:**
  - Zugeklappte Gruppen eines entfernten Rechners pro Kennung: bleibt so, im Handbuch beschrieben.
  - Liste einer Gruppe als Menü: entfällt bewusst; „Neues Terminal in der Gruppe“ steht im Menü der Kopfzeile.
  - `Ctrl+Tab` in einer aufgeklappten Gruppe erreicht nur ihren gewählten Tab: bleibt so (Entscheidung oben), im Handbuch beschrieben.
  - Zwei Textzeilen pro Tab und die zweite Zeile des Aufgaben-Tabs: überholt, seit dem dritten Ausprobieren hat jeder Tab eine Zeile.
  - Handbuch, Spezifikation, Changelog und Abnahme: nachgeführt (siehe unten).
- **Die Punkte aus „Bei einer Übernahme müsste ein Folgeticket …“:**
  - Review über alle Commits des Versuchs samt Fuss, `KeepAwakeSwitch` (inzwischen wieder entfernt) und `TitleButtons`: folgt nach dieser Übernahme.
  - „Nur links oder wählbar“: nur links (Entscheidung oben). Die Tab-Leiste samt Liste einer Gruppe und der Verbrauchsbalken samt Tests fallen mit Ticket 78 weg; damit entfällt auch ein gemeinsamer Hook für die Menüs beider.
  - `TasksButton` und `TitleButtons` bleiben: Die Titelleiste über der Seitenleiste zeigt sie.
  - Breite und Zustand aus dem `localStorage` in die Einstellungen des Kerns holen: nicht nötig. Sie gehören zum Fenster, nicht zum Rechner, gehen so nie an einen Gast, und eine ältere THub stört sich nicht daran (Spezifikation, „Präzisierungen aus der Umsetzung (Ticket 77)“).
  - Tastenkürzel: keine zum Zuklappen der Seitenleiste oder einer Gruppe, `Ctrl+Tab` bleibt (Entscheidung oben).
  - Fuss statt Verbrauchsbalken: entschieden, er ersetzt ihn ganz.
  - Limits weiterer Konten über einen Neustart: unverändert wie seit Ticket 54. Der Fall „Standard-Konto in einem normalen Terminal“ entfällt, weil der Fuss nur in Claude-Tabs steht.
  - Ausblick, wenn keine Aufgabe fällig ist: entfällt, die Aufgaben stehen nicht im Fuss.
  - `docs/entwicklung.md`: Die Seitenleiste steht in der Übersicht der Oberfläche, dazu ein Abschnitt „Seitenleiste prüfen“ mit Selektoren und dem Aufbau mit zwei Test-Apps. Was dort noch Tab-Leiste und Verbrauchsbalken beschreibt, zieht Ticket 78 mit dem Code nach.
- **Doku:**
  - [Handbuch](../handbuch.md): „Tabs“ mit Seitenleiste, Breite, Zuklappen und Titelleiste; „Gruppen“ als Abschnitte mit Kopfzeile, Klick, Doppelklick, Punkt und Ziehen; „Umsortieren per Ziehen“ senkrecht mit Verweilen; neuer Abschnitt „Fuss der Seitenleiste“ statt „Verbrauchsbalken“; nachgezogen in „Farbe pro Projekt“, „Status am Tab“, „Nach einem Neustart“, „Rechner wach halten“, „Einstellungen“, „Hell und dunkel“, „Tastenkürzel“, Aufgaben, Claude-Konten, „Konto wechseln“ und Fernsteuerung. Im README die Kurzfassung.
  - [Spezifikation](../specs/termhub-v2.md): User Stories 122 bis 129, die betroffenen bisherigen User Stories und Implementierungsentscheidungen mit „Geändert mit Ticket 77“ gekennzeichnet, „Präzisierungen aus der Umsetzung (Ticket 77)“ unter „Oberfläche (Renderer)“, „Ausserhalb des Umfangs“: übernommen, nur links. Kurze Hinweise in den Spezifikationen [Claude-Konten](../specs/claude-konten.md) und [Fernsteuerung](../specs/fernsteuerung.md).
  - [`CHANGELOG.md`](../../CHANGELOG.md) unter „Unveröffentlicht“, „Geändert“: Seitenleiste und Fuss statt Verbrauchsbalken; die Einträge zu den Tickets 75 und 76 sprechen jetzt vom Streifen und von Gruppen in der Seitenleiste, weil sie mit derselben Version erscheinen.
  - [`docs/abnahme.md`](../abnahme.md#tabs-in-einer-seitenleiste-ticket-77): Abschnitt „Tabs in einer Seitenleiste (Ticket 77)“.
- **Geprüft:** `npm run typecheck`, `npm test` und `npm run build` grün.

## Nacharbeit nach dem Review (2026-12-16)

Aus dem unabhängigen Review über alle Commits des Versuchs und der Übernahme (`/code-review`, Stufe high, `c1f7eb7..af8d69d`): drei Befunde. Zu jedem ein Test, der mit dem alten Verhalten scheitert; geprüft, indem die alte Logik vorübergehend wieder eingesetzt wurde (die neuen Tests scheiterten, mit der Nacharbeit alle grün). Dazu lief in zwei Test-Apps (Aufbau wie in „Übernahme (2026-12-15)“) dasselbe Skript mit dem alten und dem neuen Renderer: vorher 8 von 12 Prüfungen gut, nachher 12 von 12.

- **Fokus nach dem Ziehen am rechten Rand:** Der Befund: Der Griff hat `tabIndex=0`, und `preventDefault` auf `pointerdown` unterdrückt das `mousedown` und damit `keepTerminalFocus`; nach dem Loslassen gingen getippte Zeichen und die Pfeiltasten an den Griff.
  - In Electron 45 nicht nachgestellt: Mit Mausereignissen über CDP (`Input.dispatchMouseEvent`, derselbe Weg wie echte Eingaben) bekommt der Griff keinen Fokus, es kommt kein `focusin`, das Terminal behält ihn, und Pfeil links geht danach ans Terminal. Chromium verschiebt den Fokus nicht, wenn `pointerdown` abgebrochen ist.
  - Trotzdem abgesichert, weil es wenig kostet: Hat der Griff nach dem Ziehen mit der Maus den Fokus, gibt ihn die Seitenleiste ans Terminal zurück (`release`: `blur`, `focusTerminal`). Mit der Tastatur bleibt der Rand bedienbar (Fokus auf dem Rand, Pfeiltasten), in der Test-App geprüft.
  - Test in `test/renderer/sideResize.test.ts`: Nach dem Loslassen und nach `lostpointercapture` meldet das Ziehen `release`, nach einem Abbruch beim Aushängen nicht.
- **Tooltip im Fuss blieb stehen oder kam wieder:** Verschwand der Fuss (kein Claude-Tab) oder wechselte er beim Zu- und Aufklappen zwischen Zeilen und Balken, war das überfahrene Element ohne `mouseleave` weg, und der Tooltip blieb gesetzt. Zurück im Claude-Tab stand er ungefragt an der alten Stelle, ebenso auf Symbolbreite.
  - Jetzt merkt sich der Tooltip die Form des Fusses (`footForm`: Zeilen, Balken oder kein Fuss) und das überfahrene Element. Er steht nur in derselben Form und solange das Element im Fenster ist (`footTipShown` in `sideFooterView.ts`).
  - Test in `test/renderer/sideFooter.test.ts`.
  - In der Test-App: Tooltip zeigen, mit `Ctrl+Tab` zu einem normalen Terminal, die Maus weg, mit `Ctrl+Shift+Tab` zurück: vorher stand der Tooltip wieder da, jetzt nicht; ebenso nach dem Zuklappen.
- **Neu eingehängt während des Ziehens:** Die Seitenleiste ist nach dem Rechner geschlüsselt. Wurde sie während des Ziehens am Rand neu eingehängt (`Ctrl+Shift+R`, oder eine entfernte Sitzung endet und das Fenster schaltet zum eigenen Rechner zurück), bekam der ausgehängte Griff kein `lostpointercapture` mehr; `col-resize` blieb an der Wurzel und das Markieren aus.
  - Das Ziehen am Rand steht jetzt ohne React in `tabs/sidebar/sideResize.ts`. `startResize` liefert einen Abbruch; die Seitenleiste hält ihn in einer Ref und ruft ihn beim Aushängen auf, wie `useSideDrag` beim Ziehen der Zeilen. Der Abbruch nimmt Klasse und Listener weg, übernimmt keine Breite und rührt den Fokus nicht an.
  - Test in `test/renderer/sideResize.test.ts`.
  - In der Test-App: beim Notebook, das Zuhause zeigt, am Rand ziehen und mit `Ctrl+Shift+R` zum eigenen Rechner: vorher blieb `col-resize`, auch nach dem Loslassen; jetzt nicht.
- **Ergebnisse:** Typecheck und Build grün; `npm test` 3799 Tests (vorher 3791).
