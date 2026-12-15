# 77 – Versuch: Tabs in einer Seitenleiste

Status: `in Arbeit` (Versuch im Branch `versuch/seitenleiste`) · Typ: HITL (Versuch in einem eigenen Branch)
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

- [ ] Der Branch `versuch/seitenleiste` liegt lokal vor und baut auf `main` mit 75 und 76 auf. Er ist nicht nach `main` zusammengeführt und nicht gepusht, ausser der Nutzer will es.
- [ ] Typecheck, `npm test` und der Build sind im Branch grün. Die bisherigen Tests der Tab-Leiste laufen weiter; neue Tests gibt es für die reinen Rechnungen des Ziehens.
- [ ] In der Test-App über CDP (Spielregeln in [`README.md`](README.md)):
  - acht Tabs, davon zwei Claude-Tabs mit „wartet“ und „arbeitet“ (über Hooks an die Test-App) und eine Gruppe mit drei Tabs;
  - Umsortieren, eine Gruppe per Ziehen bilden, einen Tab aus der Gruppe ziehen;
  - Zu- und Aufklappen, Breite ändern;
  - Neustart mit derselben Reihenfolge, Breite und zugeklappten Gruppen.
- [ ] Bildschirmfotos hell und dunkel:
  - normale Breite mit Gruppe;
  - zugeklappt auf Symbolbreite;
  - mit 25 Tabs.
- [ ] Am Schluss steht in den Hinweisen aus der Umsetzung, wie der Nutzer den Versuch startet (siehe Hinweise) und was im Versuch fehlt.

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
