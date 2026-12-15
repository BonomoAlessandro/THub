# 77 – Versuch: Tabs in einer Seitenleiste

Status: `zum Ausprobieren` (Branch `versuch/seitenleiste`, 2026-12-15) · Typ: HITL (Versuch in einem eigenen Branch)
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

- [x] Der Branch `versuch/seitenleiste` liegt lokal vor und baut auf `main` mit 75 und 76 auf. Er ist nicht nach `main` zusammengeführt und nicht gepusht, ausser der Nutzer will es.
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

- [ ] Die Seitenleiste fühlt sich im Alltag besser an als die Leiste oben, oder nicht.
- [ ] Entscheidung festgehalten im Abschnitt „Entscheidung nach dem Versuch“:
  - **übernehmen:** Ein Folgeticket macht den Versuch fertig, mit Fernsteuerung, Tests, Handbuch, Spezifikation, Changelog und der Frage „nur links oder wählbar“;
  - **verwerfen:** Der Branch wird gelöscht oder bleibt liegen, wie der Nutzer will.

## Entscheidung nach dem Versuch

Offen.

## Hinweise

- **Ausprobieren:**
  - Im Hauptordner `git switch versuch/seitenleiste` und `npm start`. Die Entwicklungs-THub läuft mit eigenem Datenordner (`%APPDATA%\THub-dev`) neben der installierten THub; ihre Tabs und Gruppen sind also eigene.
  - Zurück mit `git switch main`.
  - Ein Installer entsteht für den Versuch nicht.
- **Review:** Erst wenn der Nutzer den Versuch übernimmt, im Folgeticket, über alle Commits des Versuchs. Ein Review eines Stands, der vielleicht verworfen wird, lohnt nicht.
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
