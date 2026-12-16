# 78 – Aufräumen nach der Seitenleiste: Tab-Leiste und Verbrauchsbalken entfernen

Status: `ready-for-agent` · Typ: AFK
Blockiert durch: 77
Herkunft: [Ticket 77](77-seitenleiste-versuch.md), „Entscheidung nach dem Versuch“ und „Übernahme (2026-12-15)“. Der Nutzer am 2026-12-15: „So passt das Aussehen. Du kannst die Änderungen nach `main` übernehmen und eine neue Installer-Version erstellen.“ Festgelegt: Die Seitenleiste ersetzt die Tab-Leiste oben, nur links, ohne Wahl; der Fuss ersetzt den Verbrauchsbalken.
Spezifikation: [termhub-v2.md](../specs/termhub-v2.md), Implementierungsentscheidungen „Oberfläche (Renderer)“, besonders „Präzisierungen aus der Umsetzung (Ticket 77)“ und die mit „Geändert mit Ticket 77“ gekennzeichneten Stellen

## Ziel

Im Code bleibt nur, was das Fenster zeigt. Die Tab-Leiste oben (samt Gruppen-Tab und Liste einer Gruppe) und der Verbrauchsbalken unten sind seit Ticket 77 ersetzt, stehen aber noch samt CSS und Tests im Code. Dieses Ticket entfernt sie. Was die Seitenleiste davon weiter nutzt, zieht an einen passenden Ort. Für den Nutzer ändert sich nichts.

## Heute

- `App.tsx` zeigt `SideTitleBar`, `Sidebar` und `SideFooter` (`src/renderer/tabs/sidebar/`). `TabBar` und `UsageBar` rendert niemand mehr, sie werden aber noch gebaut, getestet und teils importiert:
  - `App.tsx` und `tabs/sidebar/Sidebar.tsx` holen den Typ `RenameTarget` aus `tabs/TabBar.tsx`;
  - die Seitenleiste nimmt `RenameInput` aus `tabs/Tab.tsx` sowie `createGhost` und `swallowNextClick` aus `tabs/useTabDrag.ts` (für sie exportiert), dazu reine Rechnungen aus `tabs/tabDrag.ts`;
  - der Fuss nimmt `AccountSwitcher`, `UsageTooltipContent` und `useLoginRefreshOnce` aus `usage/UsageBar.tsx`, dazu reine Funktionen aus `usage/usageItems.ts` und `usage/accountBar.ts`.
- Das CSS der Tab-Leiste und des Balkens steht in `styles/app.css`, `styles/groupDrag.css` und `styles/remoteTabs.css`, vermischt mit Teilen, die die Seitenleiste weiter braucht.
- Mehrere Tests prüfen nur die Leiste oder den Balken (Markup von `TabBar`, `GroupTab`, `UsageBar`, die Liste einer Gruppe, das Ziehen in der Leiste); einige davon prüfen Verhalten, das es in der Seitenleiste weiter gibt.
- `docs/entwicklung.md` beschreibt im Abschnitt „Renderer“ und in den Rezepten zum Prüfen noch Tab-Leiste und Verbrauchsbalken (`TabBar`, `UsageBar`, `.tabstrip`, `.usage-bar`); ein Satz dort weist auf dieses Ticket.

## Entscheidung

Beim Schreiben des Tickets festgelegt (so umsetzen; eine Abweichung in den Hinweisen aus der Umsetzung begründen):

- **Nur aufräumen, nichts Sichtbares ändern:** Seitenleiste, Fuss, Titelleiste, Hinweise, Menüs und Fernsteuerung sehen aus und verhalten sich wie nach Ticket 77. Der Kern, `GUEST_COMMANDS` und der gespeicherte Zustand bleiben unverändert.
- **Entfernen, was nur die Leiste oder der Balken braucht:** Komponenten, Hooks, reine Funktionen, Menü-Erweiterungen und CSS, die nach dem Entfernen niemand mehr benutzt.
- **Weiter Genutztes zieht um**, an einen Ort, der zu seinem Zweck passt, statt in einer Datei mit dem Namen des Entfernten zu bleiben. Vorschlag (der Agent darf begründet anders schneiden):
  - `RenameInput` und der Typ `RenameTarget` in eine eigene kleine Datei unter `tabs/`;
  - `createGhost` und `swallowNextClick` zu `tabs/sidebar/useSideDrag.ts` oder in eine eigene Datei daneben;
  - die reinen Rechnungen aus `tabs/tabDrag.ts`, die `sideDrag.ts` braucht, bleiben dort oder ziehen nach `tabs/sidebar/`;
  - `AccountSwitcher`, `UsageTooltipContent` und `useLoginRefreshOnce` aus `usage/UsageBar.tsx` in eigene Dateien unter `usage/` (oder zum Fuss nach `tabs/sidebar/`);
  - `TitleButtons` und `TasksButton` bleiben, wo sie sind, oder ziehen zu `SideTitleBar`.
- **Tests:** Ein Test, der nur Entferntes prüft, fällt weg. Prüft er Verhalten, das die Seitenleiste weiter hat (etwa Tooltip und Status einer Gruppe, „nur ansehen“, die Freigabe in der Titelleiste, das Konto im Fuss), wird er auf die Seitenleiste umgestellt, statt zu verschwinden.
- **Namen**, die nur noch den Balken meinen (`usageBarTab`, `usageBarItems`, `UsageBarItem`), dürfen bleiben oder umbenannt werden; der Agent entscheidet und nennt es in den Hinweisen aus der Umsetzung.
- **Doku:** `docs/entwicklung.md` und die Spezifikation beschreiben danach nur noch, was es gibt. Handbuch und Changelog bleiben unverändert, weil sich für den Nutzer nichts ändert.

## Was gebaut wird

1. **Entfernen** (Oberfläche, `src/renderer/`):
   - `tabs/TabBar.tsx`, `tabs/GroupTab.tsx`, `tabs/Tab.tsx` (bis auf `RenameInput`), `tabs/useTabDrag.ts` (bis auf `createGhost` und `swallowNextClick`);
   - in `tabs/tabDrag.ts` alles, was nur die Leiste und die Liste einer Gruppe rechnen, etwa `entryTargets`, `aimInBar`, `BarAimTracker`, `listSlot`, `markTop`;
   - in `tabs/groupMenu.tsx` die Liste einer Gruppe (`groupListEntries`), in `tabs/groupLabels.ts` die Beschriftung ihres Pfeils (`groupListLabel`), falls nichts anderes sie braucht;
   - in `popup/Menu.tsx` die Erweiterung zum Ziehen (`drag`, `dragId`, Marke) und die Marke der Projektfarbe (`MenuEntry.mark`), soweit nur die Liste einer Gruppe sie nutzt;
   - in `usage/UsageBar.tsx` die Komponente `UsageBar` mit dem Messen der Stufen, in `usage/usageItems.ts` die Stufen für ein schmales Fenster (`fitLevel` und was nur sie braucht), in `usage/accountBar.ts`, was nur der Balken braucht (etwa `accountLabel`);
   - in `toasts/stackPlacement.ts` und `toasts/useStackPlacement.ts` die Höhe des Balkens (`bottomBar`, gemessen an `.usage-bar`);
   - das CSS dazu (siehe Hinweise).
2. **Umziehen**, was weiter genutzt wird (siehe Entscheidung), mit angepassten Importen.
3. **Tests** entfernen bzw. auf die Seitenleiste umstellen (siehe Hinweise).
4. **Doku:** `docs/entwicklung.md` („Renderer“ mit Tabelle und den Abschnitten zu Umschalter, „Nur ansehen“, Steuern und Zuschauen; die Rezepte, die `.tabstrip`, `.usage-bar`, `.tab-project`, `[data-entry-id]` oder die Liste einer Gruppe nennen) und in der Spezifikation `termhub-v2.md` „Präzisierungen aus der Umsetzung (Ticket 78)“ unter „Oberfläche (Renderer)“: was entfernt ist und wohin das Übrige gezogen ist.

## Akzeptanzkriterien

- [ ] `TabBar`, `GroupTab`, `UsageBar`, `useTabDrag`, `groupListEntries`, `BarAimTracker` sowie die Klassen `.tabstrip` und `.usage-bar` kommen in `src/` nicht mehr vor (ausser in einem Kommentar zur Geschichte, falls nötig). Was weiter genutzt wird, steht an seinem neuen Ort; keine Datei heisst mehr nach etwas Entferntem.
- [ ] Kern, `GUEST_COMMANDS`, gespeicherter Zustand und `src/shared/` sind unverändert, ausser es gibt einen begründeten Grund in den Hinweisen aus der Umsetzung.
- [ ] Tests: Keiner prüft mehr nur Entferntes. Verhalten, das die Seitenleiste weiter hat, bleibt geprüft (Tooltip und Status einer Gruppe samt API-Fehler, Farben in der Seitenleiste, „nur ansehen“, Freigabe und Umschalter in der Titelleiste, Konto, Auswahl und Rückfrage im Fuss, die reinen Rechnungen fürs senkrechte Ziehen). Die Zahl der Tests darf sinken; die Hinweise aus der Umsetzung nennen, welche Tests weggefallen und welche umgestellt sind.
- [ ] Typecheck, `npm test` und der Build sind grün; `dist/renderer/renderer.js` und `renderer.css` sind kleiner als vorher (Grössen in den Hinweisen aus der Umsetzung).
- [ ] In der Test-App über CDP (Spielregeln in [`README.md`](README.md), Rezepte „Seitenleiste prüfen“ und „Seitenleiste mit zwei Rechnern prüfen“ in `docs/entwicklung.md`), vor und nach dem Aufräumen mit demselben Skript, mit gleichem Ergebnis:
  - Seitenleiste mit Tabs, Gruppe auf- und zugeklappt, Farben, Tooltip, Umbenennen per Doppelklick und `F2`, Rechtsklick-Menüs von Tab und Kopfzeile, Symbolbreite, Breite ziehen, Neustart mit derselben Breite;
  - Ziehen: umsortieren, Gruppe mit Verweilen, in eine Gruppe und heraus, Escape bricht ab; das Abbild scheint über einem Ziel durch;
  - Fuss in einem Claude-Tab mit zwei Konten: Werte, Tooltip, Auswahl, Rückfrage; kein Fuss in einem normalen Terminal;
  - Hinweis unten rechts und Kurzmeldung oben rechts rechts der Seitenleiste, der Hinweis ganz unten ohne Lücke für einen Balken;
  - mit zwei Test-Apps: Steuern und Zuschauen wie in Ticket 77, „Übernahme (2026-12-15)“.
- [ ] Bildschirmfotos hell und dunkel vor und nach dem Aufräumen sehen gleich aus (normale Breite mit Gruppe und Fuss, Symbolbreite); sie liegen nicht im Repository.
- [ ] `docs/entwicklung.md` und die Spezifikation sind nachgeführt; Handbuch, Changelog und Abnahme brauchen nichts.

## Abnahme von Hand

Keine eigenen Punkte: Für den Nutzer ändert sich nichts. Es gelten die Punkte „Tabs in einer Seitenleiste (Ticket 77)“ in [`docs/abnahme.md`](../abnahme.md#tabs-in-einer-seitenleiste-ticket-77).

## Hinweise

- **Spielregeln** aus [`README.md`](README.md), besonders: keine echten Maus- oder Tastatureingaben, geerbte `THUB_*` entfernen, Testmodus mit `THUB_TEST_HIDDEN=1` und eigenem `THUB_TEST_DATA_DIR`, zufälliger hoher Debug-Port, `--disable-features=CalculateNativeWinOcclusion`, für Claude ein nachgemachtes `claude` vorne im PATH; für zwei Rechner der Vermittler aus `npm run relay:dev` in `miniflare`, nie echtes Cloudflare.
- **Review** nach der Umsetzung wie bei jedem AFK-Ticket (`/code-review`, Stufe high).
- **Neuer Renderer ohne Neustart:** Nach `npm run build` lädt `Page.reload` mit `ignoreCache: true` den neuen Renderer in die laufende Test-App; `location.reload()` nahm in Ticket 77 den alten aus dem Zwischenspeicher.
- **Fundstellen, was wegfällt:**
  - `src/renderer/tabs/TabBar.tsx` ganz; der Typ `RenameTarget` daraus wird von `App.tsx` und `tabs/sidebar/Sidebar.tsx` gebraucht.
  - `src/renderer/tabs/Tab.tsx` bis auf `RenameInput` (gebraucht von `tabs/sidebar/Sidebar.tsx` und `tabs/sidebar/SideRows.tsx`).
  - `src/renderer/tabs/GroupTab.tsx` ganz.
  - `src/renderer/tabs/useTabDrag.ts` bis auf `createGhost` und `swallowNextClick` (gebraucht von `tabs/sidebar/useSideDrag.ts`; `createGhost` setzt die Klasse `.tab-ghost`, die das Abbild der Seitenleiste weiter braucht).
  - `src/renderer/tabs/tabDrag.ts`: `sideDrag.ts` und `useSideDrag.ts` importieren `dropSlot`, `dropTarget`, `leaveIndex`, `nextDwell`, `dwellLeft`, `INTO_GROUP_EDGE`, `startsDrag`, `inBox`, `autoScrollStep` und die Typen `Dwell`, `Span`, `Point`; der Rest gehört zur Leiste.
  - `src/renderer/tabs/groupMenu.tsx` (`groupListEntries`; `groupMenuEntries` bleibt), `src/renderer/tabs/groupLabels.ts` (`groupListLabel`; `groupTipRows` bleibt).
  - `src/renderer/popup/Menu.tsx`: `MenuEntry.mark` (Ticket 75) und `MenuEntry.dragId` mit `MenuDrag` (Ticket 76) nutzt nur die Liste einer Gruppe; vorher mit `grep` prüfen.
  - `src/renderer/usage/UsageBar.tsx`: `UsageBar`; bleiben `AccountSwitcher`, `UsageTooltipContent`, `useLoginRefreshOnce` samt `refreshedLogins`. `src/renderer/usage/usageItems.ts`: `fitLevel` und die Stufen; `usageBarItems`, `usageTooltip`, `formatTime`, `SEGMENTS` und `NO_DATA_TEXT` braucht `sideFooterView.ts`. `src/renderer/usage/accountBar.ts`: `accountLabel` nur im Balken; `usageBarTab`, `shownAccount`, `otherAccountRows`, `accountMenuItems`, `switchQuestion` und `accountTooltip` braucht der Fuss.
  - `src/renderer/toasts/stackPlacement.ts` (`StackMeasures.bottomBar`, `freePlacement(…, bottomBar)`) und `toasts/useStackPlacement.ts` (misst `.usage-bar`).
- **CSS:**
  - Weg: in `styles/app.css` die Tab-Leiste (`.tabstrip` mit den weichen Kanten, `.tab` samt `::before`, aktivem Tab und `×`, `.tab.group`, `.grp-list`, `.grp-dot`, `.tab-project`, `.drop-mark`) und der Balken (`.usage-bar`, `.usage-row`, `.usage-fit` und die Stufen); in `styles/groupDrag.css` `.tab.drop-into`, `.menu .mi.dragging` und `.menu-drop-mark`; in `styles/remoteTabs.css` `.tabstrip.faded`.
  - Bleibt, weil die Seitenleiste es nutzt: `.tab-ghost` (app.css) und `.tab-ghost.over-target` (groupDrag.css) für das Abbild, `.tab-rename`, `.grp-prefix`, `.grp-sep` und `.grp-count` in der Kopfzeile, `.st` mit den Animationen des Status, `.icon-btn`, `.newtab`, `.chevron`, `.titlebar`, `.titlebar-space`, `.keepawake`, `.share-btn`, `.switcher`, `.usage-account` (das Konto im Fuss, auch `.usage-account[data-view-only]` in remoteTabs.css) und, falls `AccountSwitcher` es weiter rendert, `.usage-sep`. Vor dem Löschen jeder Regel mit `grep` in `src/renderer` nach der Klasse suchen.
  - Wird `groupDrag.css` fast leer, darf das Übrige nach `sidebar.css` ziehen.
- **Tests** (Stand nach Ticket 77):
  - teils nur die Leiste bzw. den Balken: in `test/renderer/tabDrag.test.ts` das Ziehen in der Leiste und in der Liste (`BarAimTracker`, `listSlot`; was `sideDrag.ts` weiter nutzt, bleibt geprüft), in `test/renderer/usageItems.test.ts` die Stufen (`fitLevel`), in `test/renderer/groupEntries.test.ts` „Gruppen-Tab: Menü und Liste“ und das Markup in „Gruppen-Tab: Tooltip, Pfeil und Punkt“ (Palette, Rechtsklick-Menüs, Menü der Gruppe und die Zeilen des Tooltips bleiben geprüft, der Tooltip nun an der Kopfzeile);
  - auf die Seitenleiste umstellen: `test/renderer/claudeError.test.ts` (Tooltip eines Gruppen-Tabs mit API-Fehler → Kopfzeile), `test/renderer/projectColors.test.ts` (Linie und Marke in der Liste → Streifen; die Kontraste der Palette bleiben), `test/renderer/remoteTabs.test.ts` und `test/renderer/computers.test.ts` (`TabBar` und `UsageBar` mit `viewOnly` bzw. Rechner → `Sidebar`, `SideTitleBar`, `SideFooter`), `test/renderer/remoteMachines.test.ts` (Freigabe in der Titelleiste von `TabBar` → `SideTitleBar`), `test/renderer/accountBar.test.ts` (Markup des Balkens → Fuss; die reinen Funktionen bleiben);
  - `test/renderer/sidebar.test.ts`, `sideDrag.test.ts` und `sideFooter.test.ts` laufen weiter; Kommentare, die die Leiste als Vergleich nennen, dürfen bleiben.
- **Doku-Fundstellen:** `docs/entwicklung.md` „Renderer“ (Einleitung mit dem Hinweis auf dieses Ticket, die Tabelle mit `tabs/`, `tabs/sidebar/` und `usage/`, die Absätze „Umschalter“, „Nur ansehen“, „Unterbrochen“, „Steuern und Zuschauen“, „Rückfrage und neue Gruppe“), die Rezepte „Verbrauchsbalken prüfen“, „Konto in der Leiste prüfen“, „Oberfläche mit Rechner prüfen“, „Umschalter und entfernte Tabs prüfen“, „Farbe pro Projekt prüfen“ und „Gruppen per Ziehen prüfen“; in der Spezifikation `termhub-v2.md` die Präzisierungen zu den Tickets 16, 26, 36, 38, 75 und 76, die schon „Geändert mit Ticket 77“ tragen (dort nur auf Ticket 78 verweisen, nicht löschen).
