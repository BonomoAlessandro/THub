# 79 – Abbild beim Ziehen in der Seitenleiste sichtbar machen

Status: `in Arbeit` · Typ: AFK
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

- [ ] Beim Ziehen einer Zeile (einzelner Tab, Tab in einer Gruppe, Kopfzeile einer Gruppe) ist das Abbild `position: fixed`, liegt ganz im Fenster und folgt der Maus: Der Abstand zwischen Maus und linker oberer Ecke des Abbilds bleibt beim Bewegen gleich (der Punkt, an dem die Zeile gegriffen wurde).
- [ ] Über einem Ziel (Tab nach dem Verweilen, Kopfzeile einer Gruppe) ist das Abbild halb durchsichtig (`.over-target`); Marke und hervorgehobenes Ziel stehen wie vorher.
- [ ] Auf Symbolbreite folgt das Abbild ebenso (`.icon-only`).
- [ ] Nach dem Loslassen, mit Escape und beim Loslassen über dem Terminal ist das Abbild weg; keine Kopie bleibt in `body`.
- [ ] Sonst unverändert: dieselben Prüfpunkte der Seitenleiste wie in Ticket 78 (Skript in der Test-App vor und nach der Korrektur) ergeben dasselbe, ausser Lage und Sichtbarkeit des Abbilds.
- [ ] Ein Test prüft am CSS, dass das Abbild der Seitenleiste fest positioniert ist; der Kommentar über `createGhost` nennt die richtige Datei.
- [ ] Typecheck, `npm test` und Build grün.
- [ ] Bildschirmfotos hell und dunkel während des Ziehens (normale Breite, über einem Ziel, Symbolbreite) zeigen das Abbild an der Maus; sie liegen nicht im Repository.
- [ ] Doku: In der Spezifikation `termhub-v2.md` wird „Bekannt, nicht geändert“ unter Ticket 78 zu einem Verweis auf dieses Ticket, mit einer kurzen „Präzisierung aus der Umsetzung (Ticket 79)“. Im Changelog nennt der Eintrag zur Seitenleiste unter 0.11.0, dass beim Ziehen ein Abbild der Zeile der Maus folgt, mit Ticketnummer 79; keine neue Version. `docs/abnahme.md` bekommt einen kurzen Abschnitt für dieses Ticket.

## Abnahme von Hand

- [ ] Ziehen in der Seitenleiste, hell und dunkel: Ein Abbild der Zeile folgt der Maus, über einem Ziel halb durchsichtig; auf Symbolbreite ebenso; nach dem Loslassen bleibt nichts liegen. (T79)

## Hinweise

- **Spielregeln** aus [`README.md`](README.md), besonders: keine echten Maus- oder Tastatureingaben, geerbte `THUB_*` entfernen, Testmodus mit `THUB_TEST_HIDDEN=1` und eigenem `THUB_TEST_DATA_DIR`, zufälliger hoher Debug-Port, `--disable-features=CalculateNativeWinOcclusion`, für Claude ein nachgemachtes `claude` vorne im PATH.
- **Review** nach der Umsetzung wie bei jedem AFK-Ticket (`/code-review`, Stufe high).
- **Ziehen über CDP:** wie im Rezept „Seitenleiste prüfen“ in `docs/entwicklung.md`, Maus nur über `Input.dispatchMouseEvent` auf der eigenen Seite. Lage des Abbilds über `getBoundingClientRect()` von `.side-ghost` und `getComputedStyle(…).position`.
- **Neuer Renderer ohne Neustart:** Nach `npm run build` lädt `Page.reload` mit `ignoreCache: true` den neuen Renderer in die laufende Test-App.
