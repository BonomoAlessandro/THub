# 79 – Abbild beim Ziehen in der Seitenleiste sichtbar machen

Status: `erledigt` (2026-12-16, Abnahme von Hand siehe `docs/abnahme.md`) · Typ: AFK
Blockiert durch: 78
Herkunft: [Ticket 78](78-aufraeumen-nach-seitenleiste.md), „Hinweise aus der Umsetzung“, Punkt „Bekannt, nicht geändert“. Der Nutzer am 2026-12-16: vor dem neuen Installer 0.11.0 als eigenes Ticket beheben.
Spezifikation: [termhub-v2.md](../specs/termhub-v2.md), Implementierungsentscheidungen „Oberfläche (Renderer)“, „Präzisierungen aus der Umsetzung (Ticket 77)“ (Ziehen in der Seitenleiste) und „Präzisierungen aus der Umsetzung (Ticket 78)“ (Punkt „Bekannt, nicht geändert“)

## Ziel

Beim Ziehen einer Zeile in der Seitenleiste folgt ein Abbild der Zeile der Maus, wie es Ticket 77 vorsieht. Heute sieht man es nicht.

## Heute

- `createGhost` in `src/renderer/tabs/sidebar/useSideDrag.ts` kopiert die gezogene Zeile, gibt ihr `.tab-ghost` und `.side-ghost`, hängt sie ans Ende von `body` und verschiebt sie mit `transform`.
- `.tab-ghost` in `styles/app.css` setzt `position: fixed` (dazu `left: 0`, `top: 0`, `z-index: 80`). Die Kopie trägt aber auch `.side-row` aus `styles/sidebar.css` mit `position: relative`. Beide Regeln sind gleich spezifisch, `sidebar.css` wird später geladen, also gilt `relative`.
- Folge: Das Abbild steht im Fluss am Ende von `body`, unterhalb des sichtbaren Bereichs. Marke, hervorgehobenes Ziel, die blasse Zeile und `.over-target` stimmen; nur das Abbild fehlt, seit Ticket 77.
- Der Kommentar über `createGhost` nennt `.tab-ghost` in `sidebar.css`; die Regel steht in `app.css`.

## Entscheidung

- **Nur das Abbild:** Es bekommt die Lage, die `.tab-ghost` meint (`position: fixed` oben links, verschoben mit `transform`), über allem und ohne Mausereignisse. Aussehen der Kopie (Fläche, Schatten, Deckkraft 0,85, über einem Ziel 0,5) wie in Ticket 77 beschrieben. Sonst ändert sich nichts am Ziehen.
- **Ort der Korrektur:** in `sidebar.css` an `.tab-ghost.side-ghost` (höhere Spezifität als `.side-row`), nicht über die Reihenfolge der Dateien. Der Agent darf begründet anders lösen.
- **Gegen Rückfall:** ein Test, der am CSS prüft, dass das Abbild der Seitenleiste fest positioniert ist (wie andere Tests, die `sidebar.css` lesen), und die Prüfung über CDP mit berechnetem Stil und Lage.

## Akzeptanzkriterien

- [x] Beim Ziehen einer Zeile (einzelner Tab, Tab in einer Gruppe, Kopfzeile einer Gruppe) ist das Abbild `position: fixed`, liegt ganz im Fenster und folgt der Maus: Der Abstand zwischen Maus und linker oberer Ecke des Abbilds bleibt beim Bewegen gleich (der Punkt, an dem die Zeile gegriffen wurde).
- [x] Über einem Ziel (Tab nach dem Verweilen, Kopfzeile einer Gruppe) ist das Abbild halb durchsichtig (`.over-target`); Marke und hervorgehobenes Ziel stehen wie vorher.
- [x] Auf Symbolbreite folgt das Abbild ebenso (`.icon-only`).
- [x] Nach dem Loslassen, mit Escape und beim Loslassen über dem Terminal ist das Abbild weg; keine Kopie bleibt in `body`.
- [x] Sonst unverändert: dieselben Prüfpunkte der Seitenleiste wie in Ticket 78 (Skript in der Test-App vor und nach der Korrektur) ergeben dasselbe, ausser Lage und Sichtbarkeit des Abbilds.
- [x] Ein Test prüft am CSS, dass das Abbild der Seitenleiste fest positioniert ist; der Kommentar über `createGhost` nennt die richtige Datei.
- [x] Typecheck, `npm test` und Build grün.
- [x] Bildschirmfotos hell und dunkel während des Ziehens (normale Breite, über einem Ziel, Symbolbreite) zeigen das Abbild an der Maus; sie liegen nicht im Repository.
- [x] Doku: In der Spezifikation `termhub-v2.md` wird „Bekannt, nicht geändert“ unter Ticket 78 zu einem Verweis auf dieses Ticket, mit einer kurzen „Präzisierung aus der Umsetzung (Ticket 79)“. Im Changelog nennt der Eintrag zur Seitenleiste unter 0.11.0, dass beim Ziehen ein Abbild der Zeile der Maus folgt, mit Ticketnummer 79; keine neue Version. `docs/abnahme.md` bekommt einen kurzen Abschnitt für dieses Ticket.

## Abnahme von Hand

Abgenommen vom Nutzer am 2026-12-16 (Version 0.11.0).

- [x] Ziehen in der Seitenleiste, hell und dunkel: Ein Abbild der Zeile folgt der Maus, über einem Ziel halb durchsichtig; auf Symbolbreite ebenso; nach dem Loslassen bleibt nichts liegen. (T79)

## Hinweise

- **Spielregeln** aus [`README.md`](README.md), besonders: keine echten Maus- oder Tastatureingaben, geerbte `THUB_*` entfernen, Testmodus mit `THUB_TEST_HIDDEN=1` und eigenem `THUB_TEST_DATA_DIR`, zufälliger hoher Debug-Port, `--disable-features=CalculateNativeWinOcclusion`, für Claude ein nachgemachtes `claude` vorne im PATH.
- **Review** nach der Umsetzung wie bei jedem AFK-Ticket (`/code-review`, Stufe high).
- **Ziehen über CDP:** wie im Rezept „Seitenleiste prüfen“ in `docs/entwicklung.md`, Maus nur über `Input.dispatchMouseEvent` auf der eigenen Seite. Lage des Abbilds über `getBoundingClientRect()` von `.side-ghost` und `getComputedStyle(…).position`.
- **Neuer Renderer ohne Neustart:** Nach `npm run build` lädt `Page.reload` mit `ignoreCache: true` den neuen Renderer in die laufende Test-App.

## Hinweise aus der Umsetzung

Umgesetzt ab Commit „Ticket 79: angelegt, Umsetzung beginnt“, nach der Entscheidung oben.

- **Ursache, genauer:** Ausser `position: relative` brachten die Klassen der Zeile drei weitere Abweichungen mit, gemessen vor der Korrektur:
  - `.side-row` setzt die gedämpfte Schrift (`--tab-fg`) statt der des angezeigten Tabs, dazu Übergänge für Fläche, Farbe und Schatten;
  - `.side-row.active` (zwei Klassen) gab dem Abbild des angezeigten Tabs `--tab-active-bg` ohne die Fensterfarbe darunter, im dunklen Design `rgba(255, 255, 255, 0.1)`, also durchscheinend über dem Terminal, und den Schatten ohne `--shadow-lg`;
  - `.side-tab.member` gab dem Abbild eines Tabs aus einer Gruppe `margin-left: 14px`; fest positioniert hätte es 14 px rechts vom Griffpunkt gestanden (vorher gemessen: 26 statt 40 px Abstand zur Maus).
  - `flex: none` wirkt nicht (das Abbild steht nicht im Fluss); `display`, `flex-direction` und `justify-content` der Zeile sind gewollt, sie geben dem Abbild den Aufbau der Zeile.
- **Lösung, im Einzelnen anders als vorgeschlagen:** Nicht nur `position` an `.tab-ghost.side-ghost`, sondern die ganze Regel `.tab-ghost` aus app.css ist in `.tab-ghost.side-ghost` in sidebar.css aufgegangen, hinter den Regeln der Zeilen, mit `margin: 0` und `transition: none` dazu. Mit zwei Klassen gewinnt sie gegen `.side-row`, durch ihren Platz gegen `.side-row.active` und `.side-tab.member`. Sonst hätten Fläche, Schrift und Schatten in beiden Dateien stehen müssen; das Abbild gibt es nur noch in der Seitenleiste. `.tab-ghost.over-target` (Deckkraft 0,5) steht gleich danach. `createGhost` ist bis auf den Kommentar unverändert, die Klassen `.tab-ghost` und `.side-ghost` bleiben (Rezepte und Spezifikation nennen sie).
- **Sichtbar geändert ausser der Lage:** Die Schrift des Abbilds hat die Farbe des angezeigten Tabs statt der gedämpften, und das Abbild des angezeigten Tabs ist auch im dunklen Design deckend mit grossem Schatten. So meinte es `.tab-ghost` („deckend auf der Fensterfarbe“), und so beschreibt es das Ticket („Fläche, Schatten“). Zu sehen war beides bisher nicht.
- **Test:** `test/renderer/sideDrag.test.ts`, „Abbild beim Ziehen (Ticket 79)“: Die Regel setzt `position: fixed` oben links, `margin`, `z-index`, keine Mausereignisse, keine Animation und Übergänge, die deckende Fläche und die Deckkraft samt `.over-target` danach; und keine Regel nur aus Klassen der Zeile, die etwas davon setzt, hat mehr Klassen oder steht mit gleich vielen dahinter. Mit der alten sidebar.css schlägt der erste fehl („expected undefined to be 'fixed'“). Tests 3767 → 3769.
- **Prüfung in der Test-App über CDP**, dasselbe Skript vor (Build von „Ticket 79: angelegt, Umsetzung beginnt“) und nach der Korrektur:
  - Aufbau: `THUB_TEST_HIDDEN=1`, eigener `THUB_TEST_DATA_DIR` unter `C:\tmp`, zufälliger hoher Debug-Port, `--disable-features=CalculateNativeWinOcclusion`, `Emulation.setFocusEmulationEnabled`; vorne im PATH ein eigenes `claude.cmd` (bei `auth` angemeldet, sonst Adresse, Token und Tab in eine Datei und warten), der Ordner von `claude.exe` herausgenommen; Maus nur über `Input.dispatchMouseEvent`. Sechs cmd-Tabs in eigenen Ordnern, die Gruppe „Kunde“, zwei Konten („Firma“, „Privat“), ein Claude-Tab über `claude` im cmd-Tab, Modell, Effort-Level, Limits und Kosten über `/claude/statusline` der Test-App. Fenster 1219 × 770 bei 150 %.
  - **Abbild:** 14 Züge mit einer Messung nach jeder Mausbewegung (341 Messungen): auf normaler Breite dunkel ein einzelner Tab umsortiert, Verweilen mit neuer Gruppe, auf die Kopfzeile, ein Tab aus der Gruppe, eine Kopfzeile als Block, in der Gruppe umsortiert, Escape, Loslassen über dem Terminal; auf Symbolbreite ein einzelner Tab mit Verweilen, ein Tab in der Gruppe, eine Kopfzeile; hell der angezeigte Tab mit Verweilen, ein einzelner Tab und auf Symbolbreite.
    - vorher: in allen `position: relative`, das Rechteck 155 bis 315 px unter dem unteren Rand; der Abstand zur Maus fest, aber nicht der Griffpunkt (senkrecht −751 statt 19 px, beim Tab aus der Gruppe waagrecht 26 statt 40 px);
    - nachher: in allen `position: fixed`, das Rechteck ganz im Fenster, der Abstand zur Maus bei jeder Messung der Griffpunkt (auf 0,6 px), genau eine Kopie in `body`; über einem Ziel (Tab nach dem Verweilen, Kopfzeile, auf Symbolbreite, hell) `.over-target` mit Deckkraft 0,5; nach dem Loslassen, mit Escape und beim Loslassen über dem Terminal keine Kopie mehr in `body`.
  - **Sonst:** 33 Prüfpunkte mit 2290 Werten, vor und nach gleich: Aufbau des Fensters, Zeilen (Art, Name, Klassen, Lage, Höhe, Einzug, Streifen, Status, Farben), Fuss im Claude-Tab (Konto, Modell, Effort-Level, Limits, Kosten) und keiner im normalen Terminal, Tooltips von Tab und Kopfzeile, Rechtsklick-Menüs von Tab und Kopfzeile, Umbenennen per Doppelklick mit Enter und per `F2` mit Escape, Gruppe zu- und aufklappen, beim Ziehen Marke (Lage, Einzug), Ziel, blasse Zeile, Klassen und Deckkraft des Abbilds und die Reihenfolge danach, Symbolbreite (56 px), Breite ziehen (288 px) und nach `Page.reload` dieselbe, berechnete Stile von 29 Selektoren hell und dunkel und 3 der zugeklappten Kopfzeile.
  - Das Skript von Ticket 78 war nicht mehr da (unter `C:\tmp` nur dessen Bildschirmfotos); dieses ist neu geschrieben nach dessen Beschreibung, ohne Befehlspalette, Hinweis unten rechts und Kurzmeldung, die mit dem Abbild nichts zu tun haben.
  - Dazu von Hand über CDP eine zugeklappte Kopfzeile, auf normaler Breite und auf Symbolbreite gezogen: Das Abbild zeigt „Kunde · gamma“ mit Status und Zahl bzw. nur Pfeil, Ordner und Streifen, wie die Zeile.
- **Bildschirmfotos** hell und dunkel während des Ziehens (normale Breite, über einem Ziel, Symbolbreite; dunkel dazu ein Tab aus der Gruppe, eine Kopfzeile, eine Kopfzeile auf Symbolbreite): Das Abbild steht an der Maus, über einem Ziel durchscheinend; vorher sieht man nur Marke und Ziel. Sie liegen nicht im Repository.
- **Beobachtet, nicht geändert:** Beim Umsortieren steht die Maus auf der Einfügemarke, und das Abbild, in der Mitte der Zeile gegriffen, liegt darüber; die Marke scheint durch die Deckkraft 0,85 als feine Linie durch. In der Leiste war das ähnlich („kann die Marke verdecken“, Ticket 76). Ob das stört, zeigt die Abnahme von Hand; geändert ist am Ziehen sonst nichts.
- **Doku:** Changelog (Eintrag zur Seitenleiste unter 0.11.0, „(77, 79)“), `docs/abnahme.md` (Abschnitt für Ticket 79), Spezifikation `termhub-v2.md` („Bekannt, nicht geändert“ unter Ticket 78 als Verweis, der Umzug von `.tab-ghost` dort als „Geändert mit Ticket 79“, neu „Präzisierungen aus der Umsetzung (Ticket 79)“). Über das Kriterium hinaus `docs/entwicklung.md`: Das Rezept „Seitenleiste prüfen“ beschrieb noch das Abbild unter dem Fenster, und die Übersicht der Tests nennt den neuen Test. Das Handbuch stimmt jetzt („Ein Abbild folgt der Maus“) und bleibt unverändert.
- **Geprüft:** `npm run typecheck`, `npm test` (3769 Tests) und `npm run build` grün. Das Review (`/code-review`, Stufe high) folgt getrennt von dieser Umsetzung.
