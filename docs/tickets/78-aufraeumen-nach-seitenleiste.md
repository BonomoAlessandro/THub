# 78 – Aufräumen nach der Seitenleiste: Tab-Leiste und Verbrauchsbalken entfernen

Status: `erledigt` (2026-12-16, keine eigenen Punkte für die Abnahme von Hand) · Typ: AFK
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

- [x] `TabBar`, `GroupTab`, `UsageBar`, `useTabDrag`, `groupListEntries`, `BarAimTracker` sowie die Klassen `.tabstrip` und `.usage-bar` kommen in `src/` nicht mehr vor (ausser in einem Kommentar zur Geschichte, falls nötig). Was weiter genutzt wird, steht an seinem neuen Ort; keine Datei heisst mehr nach etwas Entferntem.
- [x] Kern, `GUEST_COMMANDS`, gespeicherter Zustand und `src/shared/` sind unverändert, ausser es gibt einen begründeten Grund in den Hinweisen aus der Umsetzung.
- [x] Tests: Keiner prüft mehr nur Entferntes. Verhalten, das die Seitenleiste weiter hat, bleibt geprüft (Tooltip und Status einer Gruppe samt API-Fehler, Farben in der Seitenleiste, „nur ansehen“, Freigabe und Umschalter in der Titelleiste, Konto, Auswahl und Rückfrage im Fuss, die reinen Rechnungen fürs senkrechte Ziehen). Die Zahl der Tests darf sinken; die Hinweise aus der Umsetzung nennen, welche Tests weggefallen und welche umgestellt sind.
- [x] Typecheck, `npm test` und der Build sind grün; `dist/renderer/renderer.js` und `renderer.css` sind kleiner als vorher (Grössen in den Hinweisen aus der Umsetzung).
- [ ] In der Test-App über CDP (Spielregeln in [`README.md`](README.md), Rezepte „Seitenleiste prüfen“ und „Seitenleiste mit zwei Rechnern prüfen“ in `docs/entwicklung.md`), vor und nach dem Aufräumen mit demselben Skript, mit gleichem Ergebnis:
  - Seitenleiste mit Tabs, Gruppe auf- und zugeklappt, Farben, Tooltip, Umbenennen per Doppelklick und `F2`, Rechtsklick-Menüs von Tab und Kopfzeile, Symbolbreite, Breite ziehen, Neustart mit derselben Breite;
  - Ziehen: umsortieren, Gruppe mit Verweilen, in eine Gruppe und heraus, Escape bricht ab; das Abbild scheint über einem Ziel durch;
  - Fuss in einem Claude-Tab mit zwei Konten: Werte, Tooltip, Auswahl, Rückfrage; kein Fuss in einem normalen Terminal;
  - Hinweis unten rechts und Kurzmeldung oben rechts rechts der Seitenleiste, der Hinweis ganz unten ohne Lücke für einen Balken;
  - mit zwei Test-Apps: Steuern und Zuschauen wie in Ticket 77, „Übernahme (2026-12-15)“.
- [x] Bildschirmfotos hell und dunkel vor und nach dem Aufräumen sehen gleich aus (normale Breite mit Gruppe und Fuss, Symbolbreite); sie liegen nicht im Repository.
- [x] `docs/entwicklung.md` und die Spezifikation sind nachgeführt; Handbuch, Changelog und Abnahme brauchen nichts.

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

## Hinweise aus der Umsetzung

Umgesetzt auf `main` ab Commit „Ticket 78: Umsetzung beginnt“, nach der Entscheidung oben. Für den Nutzer ändert sich nichts; deshalb kein Eintrag im Changelog, keine neue Version.

- **Entfernt** (`src/renderer/`):
  - `tabs/TabBar.tsx`, `tabs/GroupTab.tsx`, `tabs/Tab.tsx`, `tabs/useTabDrag.ts`, `tabs/tabDrag.ts` (was nur die Leiste rechnete: `entryTargets`, `dropPoint`, `middleIndex`, `aimInBar`, `BarAimTracker`, `overStrip`, `markLeft`, `listSlot`, `markTop`), `usage/UsageBar.tsx`, `styles/groupDrag.css`;
  - `groupListEntries` (`groupMenu.tsx`), `groupListLabel` (`groupLabels.ts`), `ProjectLine` und `projectMark` (`projectColor.tsx`), `accountLabel`, `LEVELS`, `UsageBarLevel`, `fitLevel`;
  - im Menü (`popup/Menu.tsx`) `MenuDrag`, `drag`, `dragId`, `MenuEntry.mark` und dazu **`MenuEntry.context`** (der Rechtsklick auf einen Eintrag): Auch ihn nutzte nur die Liste einer Gruppe (`grep` vorher). Ein Rechtsklick in einem Menü tut weiter nichts; das Kontextmenü von Chromium verhindert das Menü selbst;
  - bei den Hinweisen `StackMeasures.bottomBar`, der vierte Parameter von `freePlacement` und das Messen von `.usage-bar` (`useStackPlacement.ts`);
  - CSS in `app.css`: Tab-Leiste mit weichen Kanten, `.tab` samt `::before`, aktivem Tab, `×` und Umbenennen am Tab, `.tab-name`, `.tab-project`, Gruppen-Tab (`.tab.group`, `.grp-list`, `.grp-dot`), `.tab.dragging`, `.drop-mark`, `.tab.active .st…`, der Balken (`.usage-bar`, `.usage-row`, `.usage-fit`, `.usage-measure`, `.usage-item`, `.usage-sep`, `.usage-star`, `.usage-value`, `.usage-effort`, `.usage-reset`, `.usage-note`, `.usage-mini`, `.usage-bar .tip`, `.terminal-area:has(+ .usage-bar)`), `.mi-mark`; in `remoteTabs.css` `.tabstrip.faded` und `.remote-area.stale + .usage-bar`; in `sidebar.css` `.foot-claude .usage-sep` und `.side-top .newtab` (hob nur den Abstand der Leiste auf); in `tokens.css` `--tab-w` und `--tab-min-w`. `.newtab` steht nicht mehr in der Liste mit `-webkit-app-region: no-drag`: Es liegt seit Ticket 77 in der Seitenleiste, nicht in der Titelleiste.
- **Umgezogen** (wie in der Entscheidung vorgeschlagen, ausser wo vermerkt):
  - `RenameInput` und der Typ `RenameTarget` nach `tabs/RenameInput.tsx`;
  - `createGhost` und `swallowNextClick` in `tabs/sidebar/useSideDrag.ts`, nicht mehr exportiert, weil nur noch dort gebraucht; `createGhost` entfernt nur noch die Merkmale, die eine Zeile der Seitenleiste trägt, und setzt `.tab-ghost` und `.side-ghost` gemeinsam;
  - die Grundrechnungen aus `tabs/tabDrag.ts` (`startsDrag`, `inBox`, `dropSlot`, `dropTarget`, `leaveIndex`, `INTO_GROUP_EDGE`, `DWELL_MS`, `nextDwell`, `dwellLeft`, `autoScrollStep` mit den Typen `Point`, `Span`, `Box`, `Dwell`) nach `tabs/sidebar/sideDrag.ts`. Abweichung vom Vorschlag „bleiben dort oder ziehen nach `tabs/sidebar/`“: ganz nach `sideDrag.ts` statt in eine eigene Datei, weil nur `sideDrag.ts` und `useSideDrag.ts` sie brauchen;
  - aus `usage/UsageBar.tsx`: `AccountSwitcher` nach `usage/AccountSwitcher.tsx`, `UsageTooltipContent` nach `usage/UsageTooltipContent.tsx`, `useLoginRefreshOnce` samt `refreshedLogins` nach `usage/useLoginRefreshOnce.ts`. Der Tooltip von `AccountSwitcher` läuft jetzt über `useTooltip` wie die übrigen (gleiche Verzögerung von 550 ms, gleiche Lage über dem Knopf) statt über die Kopie `useDelayedTooltip` des Balkens. Der Trennstrich `<span class="usage-sep">` hinter dem Knopf gehörte zum Balken; der Fuss blendete ihn aus, jetzt fehlt er;
  - `.tab-ghost.over-target` von `groupDrag.css` nach `sidebar.css`. `.tab-ghost` selbst bleibt in `app.css`, damit die Reihenfolge der Regeln gleich bleibt (siehe „Bekannt“);
  - `TitleButtons` und `TasksButton` bleiben, wo sie sind; `useMinuteClock`, `Tooltip`, `TabTip`, `groupMenuEntries`, `groupTipRows` und die Menüs ebenso.
- **Namen** (Entscheidung des Agents):
  - `usage/accountBar.ts` heisst `usage/usageAccount.ts` (und der Test `usageAccount.test.ts`): Der Name meinte das Konto im Balken, und nach dem Kriterium heisst keine Datei mehr nach Entferntem.
  - `usageBarTab` heisst `usageTab`.
  - `usageBarItems` und `UsageBarItem` sind durch `usageLimits` und `UsageLimitItem` ersetzt. Das geht etwas weiter als die Entscheidung („dürfen bleiben“): Die Einträge für Modell und Hinweis, die Stufen und das Wort „Reset“ vor der Uhrzeit brauchte nur der Balken, der Fuss nahm davon nur Session, Woche und Kosten. `usageLimits` liefert Session und Woche mit `resetTime`, die Kosten schreibt `footUsage` mit `formatCost`; `FootLimit` entfällt. So steht kein Code mehr da, dessen Ergebnis niemand zeigt.
  - Der Wortlaut des Hinweises im Tooltip („… zeigt der Balken erst nach der nächsten Antwort.“) bleibt, weil sich nichts Sichtbares ändern soll (Kommentar an `LIMITS_NOTE`).
- **Kern, `GUEST_COMMANDS`, gespeicherter Zustand, `src/shared/` und `src/preload/`:** unverändert (`git diff` über `src/main`, `src/shared` und `src/preload` leer).
- **Bekannt, nicht geändert: Das Abbild beim Ziehen in der Seitenleiste ist nicht zu sehen.** Beim Aufräumen in den berechneten Stilen gefunden: Das Abbild trägt `.tab-ghost` (app.css, `position: fixed`) und, als Kopie der Zeile, `.side-row` (sidebar.css, `position: relative`). Beide Regeln sind gleich spezifisch, sidebar.css kommt später, also gilt `relative`. Das Abbild hängt am Ende von `body` im Fluss und steht damit unter dem sichtbaren Bereich (in der Test-App rund 200 bis 250 px unter dem unteren Rand). Die Marke, das hervorgehobene Ziel, die blasse Zeile und `.over-target` mit Deckkraft 0,5 stimmen; das Abbild selbst sieht man seit Ticket 77 nicht. Ticket 78 lässt es so, weil es nichts Sichtbares ändern soll. Vorschlag für ein eigenes Ticket: `position: fixed` (und `left`/`top`) für `.tab-ghost.side-ghost` in sidebar.css, danach Abbild und Marke in Bildschirmfotos prüfen, auch auf Symbolbreite.
- **Tests:** 3799 vorher, 3767 nachher (−32). Je Datei:
  - **weggefallen**, weil sie nur Entferntes prüften:
    - `tabDrag.test.ts` ganz (31 Tests); davon geprüft nur für die Leiste: `overStrip`, `dropPoint` über Gruppen-Tab und einzelnem Tab (4), Verweilen mit `aimInBar` (7), `BarAimTracker`, `listSlot`, `markTop`, der eigene Gruppen-Tab beim Ziehen aus der Liste, `markLeft` (2); die übrigen 11 sind umgezogen (siehe unten), zwei dabei zusammengelegt (Einfügestelle in einem Test, die Zielposition in der Liste doppelte die der Leiste);
    - `accountBar.test.ts` → `usageAccount.test.ts`: das Effort-Level im Markup des Balkens (2), im Fuss geprüft in `sideFooter.test.ts` („Opus 5.5 · high“);
    - `groupEntries.test.ts`: die Liste einer Gruppe (Einträge, Rechtsklick auf einen Eintrag, Ziehen; 3);
    - `projectColors.test.ts`: die Marke in der Liste (1);
    - `usageItems.test.ts`: die Stufen für ein schmales Fenster (2) und das Effort-Level auf jeder Stufe (1);
    - `stackPlacement.test.ts`: „Über dem Verbrauchsbalken (Ticket 38)“ (3).
  - **umgezogen:** 11 Tests aus `tabDrag.test.ts` nach `sideDrag.test.ts` („Grundrechnungen fürs Ziehen“: Schwelle, über der Liste, Einfügestelle, Zielposition (3), Position beim Herausziehen, Mitte, Verweilen, Scrollen am Rand (2)); 3 aus `usageItems.test.ts` nach `sideFooter.test.ts` (Effort-Level nie ohne Modell, ohne Abo nur Kosten, ein Claude-Tab ohne eigene Meldung).
  - **auf die Seitenleiste umgestellt** (gleiche Zahl): `claudeError.test.ts` (Kopfzeile einer zugeklappten Gruppe statt Gruppen-Tab, Farbe `.side-dot` in sidebar.css), `groupEntries.test.ts` (Tooltip, Status und Punkt an der Kopfzeile; „Klick zeigt den Tab, sonst nur Fokus“ jetzt über die Palette, denselben Weg `showTab`), `projectColors.test.ts` (Streifen an Zeile und zugeklappter Kopfzeile statt Linie), `remoteTabs.test.ts` (Umschalter in `SideTitleBar`, nur ansehen und blass in `Sidebar`, Konto ohne Auswahl in `SideFooter`), `remoteMachines.test.ts` (Freigabe in `SideTitleBar`), `computers.test.ts` (Liste der Module, Menü der Gruppe), `usageAccount.test.ts` (Fuss statt Balken: ein Konto, zwei Konten, nicht angemeldet, Wechsel), `usageItems.test.ts` (`usageLimits`), `sideFooter.test.ts` (`resetTime`), `stackPlacer.test.ts` (ohne `querySelector` im nachgemachten `document`).
- **Grössen** (`npm run build`): `dist/renderer/renderer.js` 857 056 → 855 478 Byte (−1 578; `TabBar`, `GroupTab` und `Tab` importierte schon vorher niemand, esbuild liess sie weg), `dist/renderer/renderer.css` 70 151 → 64 488 Byte (−5 663).
- **Prüfung in der Test-App über CDP**, dasselbe Skript vor (Build von „Ticket 78: Umsetzung beginnt“) und nach dem Aufräumen:
  - Aufbau: eine Test-App mit `THUB_TEST_HIDDEN=1`, eigenem `THUB_TEST_DATA_DIR` unter `C:\tmp`, `THUB_TEST_KEEPAWAKE_FAIL=1` (für einen Hinweis unten rechts), zufälligem hohem Debug-Port, `--disable-features=CalculateNativeWinOcclusion`, `Emulation.setFocusEmulationEnabled`; vorne im PATH ein eigenes `claude.cmd` (bei `auth` angemeldet, sonst Adresse, Token und Tab in eine Datei und warten), der Ordner von `claude.exe` herausgenommen; Maus nur über `Input.dispatchMouseEvent`, Tasten über `Input.dispatchKeyEvent` und `Input.insertText` auf der eigenen Seite. Fünf cmd-Tabs in eigenen Ordnern, eine Gruppe, zwei Konten („Firma“, „Privat“), ein Claude-Tab über `claude` im cmd-Tab, Modell, Effort-Level, Limits und Kosten über `/claude/statusline`, eine Aufgabe über `/mcp` für die Kurzmeldung.
  - 69 Prüfpunkte: Aufbau des Fensters, Zeilen der Seitenleiste (Art, Name, Klassen, Höhe, Einzug, Streifen, Status, Hintergrund), Titelleiste, Fuss im Claude-Tab und kein Fuss im normalen Terminal, Tooltips (Tab, Kopfzeile, Fuss, Konto, Zuklappen, `+`, Zahnrad, auf Symbolbreite Tab und Balken), Auswahl des Kontos und Rückfrage mit „Abbrechen“, Rechtsklick-Menüs (Tab, Tab mit Projekt, Farben, Kopfzeile) und Pfeil-Menü, Umbenennen per Doppelklick mit Enter und per `F2` mit Escape, Kopfzeile umbenennen, Gruppe zu- und aufklappen, Ziehen (umsortieren, neue Gruppe nach Verweilen samt Umbenennen, in eine Gruppe, aus der Gruppe, Escape bricht ab; Marke, Ziel, Abbild mit `.over-target`), Hinweis unten rechts (rechts der Seitenleiste, 18 px über dem Fensterrand ohne Lücke für einen Balken), Kurzmeldung oben rechts (rechts der Seitenleiste, 18 px unter der Titelleiste), Symbolbreite (56 px, zwei senkrechte Balken), Breite ziehen (288 px) und nach `Page.reload` dieselbe Breite, Befehlspalette mit Suche; dazu die berechneten Stile von 49 Elementen (Selektoren).
  - Ergebnis: gleich, bis auf zwei erwartete Unterschiede: der ausgeblendete Trennstrich hinter dem Konto fehlt, und `.newtab` hat `-webkit-app-region: none` statt `no-drag` (ausserhalb der Titelleiste ohne Wirkung).
  - Bildschirmfotos hell und dunkel (normale Breite mit Gruppe und Fuss, Symbolbreite) und während des Ziehens: pixelgleich, bis auf die laufende Countdown-Linie der Kurzmeldung, die sich auch zwischen zwei Läufen desselben Builds um einige Pixel unterscheidet. Sie liegen nicht im Repository.
  - „Neustart mit derselben Breite“ ist mit `Page.reload` geprüft (dasselbe `localStorage`); `sidebarPrefs.ts` ist unverändert.
- **Nicht geprüft: zwei Test-Apps (Steuern und Zuschauen).** Der Auftrag für diese Umsetzung verlangte die Prüfung in einer Test-App. Was die Fernsteuerung in der Oberfläche betrifft, hat sich nur in Importen und Kommentaren geändert; die Tests `remoteTabs`, `remoteMachines`, `steering` und `computers` laufen auf Seitenleiste, Titelleiste und Fuss. Das Kriterium bleibt deshalb offen.
- **Doku:** `docs/entwicklung.md` („Renderer“ mit Tabelle, Umschalter, Nur ansehen, Unterbrochen, Steuern und Zuschauen; Tests; die Rezepte zu Verbrauch, Konto, API-Fehler, Scrollbalken, Oberfläche mit Rechner, Farbe pro Projekt, Umschalter, Gruppen per Ziehen und Seitenleiste), Spezifikation `termhub-v2.md` (Verweise in den Präzisierungen der Tickets 16, 26, 36, 38, 75, 76 und 77, neu „Präzisierungen aus der Umsetzung (Ticket 78)“). Handbuch, Changelog und Abnahme unverändert.
- **Geprüft:** `npm run typecheck`, `npm test` (3767 Tests) und `npm run build` grün. Das Review (`/code-review`, Stufe high) gehört nach den Spielregeln zum Ticket und folgt getrennt von dieser Umsetzung.
