# 80 – Navigation wählbar: Seitenleiste links oder Tab-Leiste oben

Status: `erledigt` (2026-12-16, Abnahme von Hand siehe `docs/abnahme.md`) · Typ: AFK
Blockiert durch: 79
Herkunft: Wunsch des Nutzers vom 2026-12-16: „Das Aussehen von THub soll in den Einstellungen ausgewählt werden können, und zwar zwischen der Seitennavigation oder der Navigation, wie es zuvor war.“ Damit fällt die Festlegung aus Ticket 77 („nur links, ohne Wahl“) weg.
Spezifikation: [termhub-v2.md](../specs/termhub-v2.md), User Stories 75 bis 79 („Einstellungen und Aussehen“) und 122 bis 129 („Seitenleiste“), Implementierungsentscheidungen „Oberfläche (Renderer)“, besonders die Präzisierungen zu den Tickets 36, 38, 54, 75, 76, 77 und 78

## Ziel

In den Einstellungen wählst du, wie THub seine Tabs zeigt:

- **Seitenleiste links**, wie seit Version 0.11.0;
- **Tab-Leiste oben**, wie bis Version 0.10.0: Tabs in der Titelleiste, unten der Verbrauchsbalken.

Tabs, Gruppen, Reihenfolge und Farben bleiben bei einem Wechsel gleich; es ändert sich nur die Darstellung.

## Heute

- Seit Ticket 77 zeigt THub die Tabs nur in der Seitenleiste (`src/renderer/tabs/sidebar/`); ihr Fuss ersetzt den Verbrauchsbalken.
- Ticket 78 hat Tab-Leiste, Gruppen-Tab mit seiner Liste, Ziehen in der Leiste und Verbrauchsbalken samt CSS und Tests entfernt. Was die Seitenleiste davon weiter nutzt, ist umgezogen.
  - Die Liste, was wohin gezogen und was entfernt ist, steht in [Ticket 78](78-aufraeumen-nach-seitenleiste.md), „Hinweise aus der Umsetzung“.
  - Der letzte Stand mit der Tab-Leiste liegt in der Git-Geschichte: Commit „Ticket 78: Umsetzung beginnt“ (`4e8924f`). Er enthält die Leiste mit den Tickets 75 (Linie und Marke der Projektfarbe) und 76 (Gruppen per Ziehen, Liste einer Gruppe mit Ziehen).
- Die Einstellungen haben den Bereich „Darstellung“ mit Design und Schriftgrösse (`AppearanceSection` in `settings/SettingsDialog.tsx`). Die Einstellungen speichert der Kern (`Settings` in `src/shared/types.ts`, Befehl `updateSettings`).
- Die Breite und der Zustand der Seitenleiste stehen im `localStorage` (`thub.sidebar`, `sidebarPrefs.ts`).

## Entscheidung

Beim Erfassen festgelegt; so umsetzen und eine Abweichung in den Hinweisen aus der Umsetzung begründen. Vom Nutzer am 2026-12-16 bestätigt: Der Verbrauchsbalken unten gehört zur „Tab-Leiste oben“ dazu.

- **Wahl:** Im Bereich „Darstellung“ eine neue Zeile **„Tabs“** mit zwei Knöpfen wie beim Design: **„Tab-Leiste oben“** (Standard) und **„Seitenleiste links“**. Standard ist die Tab-Leiste (Wunsch des Nutzers vom 2026-12-16), auch nach einem Update von 0.11.0, wo noch keine Wahl gespeichert ist: Wer von 0.11.0 kommt, sieht die Tabs wieder oben und kann die Seitenleiste wählen. Ein Satz darunter erklärt, dass bei der Tab-Leiste die Angaben zu Claude unten im Balken stehen.
- **„Tab-Leiste oben“ ist der Stand vor Ticket 77, mit den Tickets 75 und 76:**
  - Tabs in der Titelleiste mit Gruppen-Tab und seiner Liste;
  - Linie und Marke der Projektfarbe;
  - Gruppen per Ziehen in der Leiste und in der Liste;
  - der Verbrauchsbalken unten mit Konto, Auswahl und Rückfrage;
  - Hinweise über dem Balken.

  Was Ticket 77 nur für die Seitenleiste neu gebracht hat, gilt dort nicht:
  - der Fuss;
  - Symbolbreite und Breite ziehen;
  - der Knopf zum Zuklappen links in der Titelleiste;
  - „kein Fuss in normalen Terminals“.

  Wie sich der Balken vor Ticket 77 in normalen Terminals verhielt, so bleibt es.
- **Wechsel sofort**, ohne Neustart und ohne dass ein Terminal neu startet oder seinen Inhalt verliert. Der Zustand der Seitenleiste (`thub.sidebar`) bleibt erhalten, auch während die Tab-Leiste gezeigt wird.
- **Gespeichert pro Rechner** in den Einstellungen des Kerns, wie das Design. Kein Teil des gespeicherten Zustands der Tabs, keine Änderung an `GUEST_COMMANDS`.
- **Fernsteuerung:** Jeder Rechner zeigt in seiner eigenen Wahl an, auch die Tabs eines anderen Rechners. Für die Tab-Leiste gilt, was vor Ticket 77 galt: Umschalter, petrolfarbene Leiste, „nur ansehen“, blass bei Unterbruch, Konto im Balken ohne Auswahl beim Zuschauen.
- **Tastenkürzel:** `Ctrl+Tab` und `Ctrl+1` … `Ctrl+9` zählen in der Tab-Leiste die Tabs der Leiste wie vor Ticket 77 und in der Seitenleiste die Einträge wie seit Ticket 77.
- **Code zurückholen, nicht neu schreiben:** Tab-Leiste, Gruppen-Tab, Liste einer Gruppe, Ziehen in der Leiste, Verbrauchsbalken, ihr CSS und ihre Tests aus `4e8924f` zurückholen. Was Ticket 78 an einen gemeinsamen Ort gezogen hat, bleibt dort, und die Leiste benutzt es von dort:
  - `RenameInput`;
  - `AccountSwitcher`, `UsageTooltipContent`, `useLoginRefreshOnce`;
  - die Grundrechnungen fürs Ziehen;
  - `usageAccount`, `usageLimits`.

  Was beide brauchen, kommt an einen Ort, den beide benutzen, statt doppelt dazustehen, zum Beispiel `createGhost` und `swallowNextClick`. Dateien heissen nach ihrem Zweck.
- **Abbild beim Ziehen:** In beiden Darstellungen sichtbar (siehe Ticket 79). Die Regel `.tab-ghost` für die Leiste darf die Regel `.tab-ghost.side-ghost` der Seitenleiste nicht stören und umgekehrt.
- **Befehlspalette:** ein Eintrag zum Umschalten („Tabs: Seitenleiste links“ bzw. „Tabs: Tab-Leiste oben“).

## Was gebaut wird

1. **Einstellung im Kern:** neues Feld in `Settings` (etwa `tabLayout: 'sidebar' | 'tabbar'`, Standard `'tabbar'`), Prüfung beim Laden (unbekannter Wert → Standard), Tests im Kern.
2. **Einstellungen:** die Zeile „Tabs“ im Bereich „Darstellung“; der Eintrag in der Befehlspalette.
3. **Oberfläche:** `App.tsx` zeigt je nach Wahl Seitenleiste mit Fuss oder Tab-Leiste mit Verbrauchsbalken. Tab-Leiste, Gruppen-Tab, Liste einer Gruppe, Ziehen in der Leiste, Verbrauchsbalken und Hinweise über dem Balken kommen aus der Git-Geschichte zurück und laufen mit dem heutigen Kern.
4. **CSS:** zurückholen, was Ticket 78 entfernt hat (`app.css`, `groupDrag.css` bzw. was davon heute in `sidebar.css` steht, `remoteTabs.css`, `tokens.css`). Die Regeln der beiden Darstellungen stören sich nicht.
5. **Tests:** die Tests der Leiste und des Balkens zurückholen, die Ticket 78 entfernt oder umgestellt hat. Die Tests der Seitenleiste bleiben. Neu getestet werden die Wahl und der Wechsel: Markup je nach Einstellung, Fokus und Terminals bleiben, Zustand der Seitenleiste bleibt.
6. **Doku:**
   - Handbuch: die Wahl unter „Einstellungen“ und die Tab-Leiste als zweite Darstellung, kurz.
   - `docs/entwicklung.md`: Renderer mit beiden Darstellungen und die Rezepte.
   - Spezifikation: neue User Story, Präzisierungen.
   - Changelog: unter „Unveröffentlicht“, mit dem Hinweis, dass die Tabs nach dem Update wieder oben stehen und die Seitenleiste unter „Darstellung“ wählbar ist.
   - `docs/abnahme.md`: ein Abschnitt für dieses Ticket.

## Akzeptanzkriterien

- [x] In „Darstellung“ gibt es die Zeile „Tabs“ mit „Tab-Leiste oben“ und „Seitenleiste links“; Standard ist die Tab-Leiste, auch nach einem Update von 0.11.0 (dort ist noch keine Wahl gespeichert).
- [x] Ein Wechsel wirkt sofort, ohne Neustart. Tabs, Gruppen, Reihenfolge, Farben, Inhalt der Terminals und der angezeigte Tab bleiben. Die Wahl übersteht einen Neustart.
- [x] „Tab-Leiste oben“ sieht aus und verhält sich wie vor Ticket 77, mit den Tickets 75 und 76 (Vergleich mit einem Build von `4e8924f` in der Test-App): Tabs, Gruppen-Tab mit Liste, Linie und Marke der Projektfarbe, Ziehen in Leiste und Liste mit Verweilen, Rechtsklick-Menüs, Umbenennen, Verbrauchsbalken mit Konto, Auswahl und Rückfrage, Hinweise über dem Balken, Tastenkürzel.
- [x] „Seitenleiste links“ verhält sich wie nach Ticket 79; dasselbe Skript wie in Ticket 78 und 79 ergibt dasselbe.
- [x] Mit zwei Test-Apps: Steuern und Zuschauen in beiden Darstellungen, auch wenn die beiden Rechner verschiedene Darstellungen gewählt haben.
- [x] Das Abbild beim Ziehen ist in beiden Darstellungen sichtbar und folgt der Maus.
- [x] Kern: `GUEST_COMMANDS` und der gespeicherte Zustand der Tabs unverändert; die neue Einstellung ist getestet.
- [x] Kein Code steht doppelt für beide Darstellungen, wo einer genügt. Die Hinweise aus der Umsetzung nennen, was gemeinsam benutzt wird.
- [x] Typecheck, `npm test` und Build grün.
- [x] Bildschirmfotos hell und dunkel in beiden Darstellungen, mit Gruppe und in einem Claude-Tab; sie liegen nicht im Repository.
- [x] Handbuch, `docs/entwicklung.md`, Spezifikation, Changelog („Unveröffentlicht“) und `docs/abnahme.md` sind nachgeführt.

## Abnahme von Hand

Abgenommen vom Nutzer am 2026-12-16 (Version 0.12.0).

- [x] In den Einstellungen unter „Darstellung“ zwischen „Seitenleiste links“ und „Tab-Leiste oben“ wechseln: Der Wechsel wirkt sofort, nichts geht verloren. Nach einem Neustart ist die Wahl noch da. (T80)
- [x] „Tab-Leiste oben“ fühlt sich an wie in Version 0.10.0, mit Farben der Projekte und Gruppen per Ziehen; unten steht der Verbrauchsbalken mit Konto und Wechsel. (T80)
- [x] Nach dem Update von 0.11.0 stehen die Tabs oben; wer die Seitenleiste wählt, findet sie mit ihrer bisherigen Breite und den zugeklappten Gruppen wieder. (T80)
- [x] Hell und dunkel sehen beide Darstellungen richtig aus. (T80)

## Hinweise

- **Spielregeln** aus [`README.md`](README.md), besonders:
  - keine echten Maus- oder Tastatureingaben;
  - geerbte `THUB_*` entfernen;
  - Testmodus mit `THUB_TEST_HIDDEN=1` und eigenem `THUB_TEST_DATA_DIR`;
  - zufälliger hoher Debug-Port;
  - `--disable-features=CalculateNativeWinOcclusion`;
  - für Claude ein nachgemachtes `claude` vorne im PATH;
  - für zwei Rechner der Vermittler aus `npm run relay:dev` in `miniflare`, nie echtes Cloudflare.
- **Review** nach der Umsetzung wie bei jedem AFK-Ticket (`/code-review`, Stufe high).
- **Zurückholen:**
  - `git show 4e8924f:<Pfad>` bzw. `git diff 4e8924f 6ada016` zeigen, was Ticket 78 entfernt hat; der Merge `6ada016` ist „Merge Ticket 78“.
  - Ticket 79 hat danach `.tab-ghost` aus `app.css` nach `sidebar.css` gezogen (`.tab-ghost.side-ghost`). Die Leiste braucht ihre eigene Regel für das Abbild.
- **Vergleich:** Für „wie vor Ticket 77“ einen Build von `4e8924f` in einem eigenen Ordner unter `C:\tmp` bauen und mit demselben Skript prüfen wie den neuen Stand.
- **Neuer Renderer ohne Neustart:** Nach `npm run build` lädt `Page.reload` mit `ignoreCache: true` den neuen Renderer in die laufende Test-App.

## Hinweise aus der Umsetzung

Umgesetzt ab Commit „Ticket 80: Umsetzung beginnt“ (`929a91d`), nach der Entscheidung oben.

- **Kern:** `Settings.tabLayout` (`'tabbar' | 'sidebar'`, Typ `TabLayout` in `src/shared/types.ts`), Standard `'tabbar'`; `normalizeSettings` liest tolerant (fehlt die Angabe wie in 0.11.0 oder ist sie unbekannt: Tab-Leiste), ohne neue Schema-Version. Über die Entscheidung hinaus übergeht `usableSettingsPatch` eine unbekannte Darstellung, wie eine ungültige Uhrzeit: Als Befehl ändert sie nichts, statt die Wahl auf den Standard zu setzen. `GUEST_COMMANDS`, der gespeicherte Zustand der Tabs und `src/preload/` sind unverändert (`git diff` über `src/main/remote` und `src/preload` leer). Tests in `test/workspace/settings.test.ts` (Standard, Update von 0.11.0, speichern, melden, Neustart, unbekannter Wert in Datei und Befehl, ein Wechsel lässt den übrigen Zustand stehen).
- **Zurückgeholt aus `4e8924f`:** `tabs/TabBar.tsx`, `tabs/Tab.tsx` (ohne `RenameInput`), `tabs/GroupTab.tsx`, `tabs/useTabDrag.ts`, `tabs/tabDrag.ts` (nur, was die Leiste und die Liste einer Gruppe rechnen), `usage/UsageBar.tsx`, `styles/groupDrag.css`; `groupListEntries`, `groupListLabel`, `ProjectLine`, `projectMark`, `accountLabel`, im Menü `MenuDrag`, `drag`, `dragId`, `context` und `mark`; die Zeile des Balkens mit ihren Stufen (`usageBarItems`, `LEVELS`, `fitLevel`); bei den Hinweisen die Höhe des Balkens (`StackMeasures.bottomBar`); das CSS in `app.css`, `remoteTabs.css` und `tokens.css` (Rückwärts-Patch von Ticket 78) mit den Kommentaren für beide Darstellungen. `App.tsx` zeigt je nach Wahl `TabBar` mit `UsageBar` oder `SideTitleBar` mit `Sidebar` und `SideFooter`.
- **Gemeinsam benutzt** (steht je einmal da):
  - was Ticket 78 an gemeinsame Orte gezogen hat, bleibt dort: `RenameInput`; `AccountSwitcher`, `UsageTooltipContent`, `useLoginRefreshOnce`; die Grundrechnungen fürs Ziehen in `tabs/sidebar/sideDrag.ts` (`tabDrag.ts` importiert sie von dort, ihre Kommentare nennen jetzt beide Achsen); `usageAccount.ts`, `usageLimits` (die Zeile des Balkens baut auf ihr auf, statt die Limits selbst zu rechnen);
  - neu an einem Ort, den beide benutzen: `tabs/dragDom.ts` (`createGhost` mit der Klasse der Seitenleiste als `variant`, `swallowNextClick`), `tabs/useTabMenus.tsx` (die Menüs an `+`, Tab samt „Farbe des Projekts“ und Gruppe, mit ihrem Zustand), `tabs/NewTabButtons.tsx` (`+` mit Pfeil), `tabs/GroupTip.tsx` (`GroupTipContent`, mit `TipRows` aus `TabTip.tsx`), `tabs/keepTerminalFocus.ts` (vorher in `Sidebar.tsx` und als Kopie in `TabBar.tsx`), `usage/MiniBar.tsx` (Mini-Balken mit 12 Segmenten, Klasse je Darstellung), `accountLabelText` (der Kontoname mit „· nicht angemeldet“ für Balken und Fuss), `WindowLayout.tsx` (Aufbau des Fensters, Platz der Terminal-Fläche); `.workbench` und `.workpane` sind von sidebar.css nach app.css gezogen, weil beide sie brauchen;
  - eigen bleiben, wo sie sich unterscheiden: Tab und Gruppen-Tab gegenüber Zeile und Kopfzeile, `useTabDrag` (waagrecht, mit der Liste einer Gruppe) gegenüber `useSideDrag` (senkrecht), Balken gegenüber Fuss, `.tab-ghost` gegenüber `.tab-ghost.side-ghost`.
  Die Seitenleiste benutzt `useTabMenus`, `NewTabButtons`, `GroupTipContent`, `keepTerminalFocus`, `createGhost`, `MiniBar` und `accountLabelText` jetzt statt ihres eigenen Codes; sie verhält sich unverändert (siehe Prüfung).
- **Wechsel ohne Neustart:** `WindowLayout` stellt die Terminal-Fläche in beiden Darstellungen an dieselbe Stelle (`.workbench` > `.workpane`, statt der Seitenleiste ein leerer Platz), so behält React sie samt xterm.js; `test/renderer/windowLayout.test.ts` prüft am Baum der Elemente, dass der Weg zur Terminal-Fläche in beiden gleich ist, und was je Darstellung gezeichnet wird. `useSidebarPrefs` läuft in `App.tsx` immer, auch mit der Tab-Leiste; `--side-w` setzt und entfernt nur die gezeigte Seitenleiste.
- **Abbild beim Ziehen:** Die Leiste hat ihre eigene Regel `.tab-ghost` wieder in app.css, an ihrer alten Stelle; `.tab-ghost.side-ghost` (Ticket 79) setzt jede ihrer Eigenschaften und gewinnt mit zwei Klassen, stört also nicht, und die Leiste trägt nie `.side-ghost`. `.tab-ghost.over-target` steht einmal, nach dem Abbild der Seitenleiste (dort braucht es den Platz). **Gefunden:** Das Abbild eines Eintrags aus der Liste einer Gruppe lag schon in `4e8924f` unsichtbar unter dem Fenster: `.mi` steht in app.css nach `.tab-ghost` und setzt `position: relative` (gemessen: 777 px unter dem oberen Rand, Abstand zur Maus −755 px). Behoben mit `.mi.tab-ghost` in groupDrag.css (`position: fixed`, Schriftfarbe des Abbilds). Tests in `sideDrag.test.ts`, „Abbild beim Ziehen in beiden Darstellungen (Ticket 80)“: die Regel der Leiste, dass die der Seitenleiste alles davon setzt, `.over-target` nur einmal, die Regel für Einträge der Liste und die Klassen, die `createGhost` setzt. (Nach dem Review anders gelöst, siehe „Nacharbeit nach dem Review“.)
- **Einstellungen:** Die Knöpfe „Tab-Leiste oben“ und „Seitenleiste links“ sind breit; der Satz darunter lag zuerst unter ihnen (im Bildschirmfoto gefunden). Die Zeile hat die Klasse `.tab-layout`: Der Satz bricht um, die Knöpfe schrumpfen nicht.
- **Befehlspalette:** Der Eintrag steht nach den Einträgen zum Wachhalten, mit eigenem Symbol je Ziel (`TabBarLayoutIcon`, `SidebarLayoutIcon`), und auch beim Zuschauen, weil die Wahl dem eigenen Rechner gehört.
- **README:** über die Entscheidung hinaus in drei Sätzen nachgeführt (Tabs oben oder links, `+`, Einstellungen), weil es sonst nur die Seitenleiste nannte.
- **Tests:** 3769 vorher, 3838 nachher (+69): 5 im Kern; zurückgeholt die Tests der Leiste (`tabDrag.test.ts` mit den 18 Tests nur für die Leiste und die Liste; die übrigen 13 prüften die Grundrechnungen, die seit Ticket 78 `sideDrag.test.ts` prüft, „Grundrechnungen fürs Ziehen, für Seitenleiste und Tab-Leiste“), der Liste und des Gruppen-Tabs (`groupEntries.test.ts`, `claudeError.test.ts`), der Linie und Marke (`projectColors.test.ts`), des Balkens (`usageItems.test.ts`, `usageAccount.test.ts`), von Leiste und Balken beim entfernten Rechner (`remoteTabs.test.ts`, `remoteMachines.test.ts`, `computers.test.ts`) und „Über dem Verbrauchsbalken“ (`stackPlacement.test.ts`); neu `windowLayout.test.ts`, die Zeile „Tabs“ (`settingsDialog.test.ts`), der Eintrag der Palette (`paletteCommands.test.ts`) und die Abbilder (`sideDrag.test.ts`). Die Tests der Seitenleiste laufen weiter; umbenannt sind drei Beschreibungen (Grundrechnungen, „Menü einer Gruppe“, „Wann Balken bzw. Fuss stehen“), und zwei Tests der Einstellungen erwarten die neue Zeile „Tabs“.
- **Grössen** (`npm run build`): `dist/renderer/renderer.js` 855 478 (`929a91d`) → 879 348 Byte, `renderer.css` 64 487 → 70 527 Byte.
- **Prüfung in Test-Apps über CDP** (Spielregeln aus `README.md`: `THUB_TEST_HIDDEN=1`, eigener `THUB_TEST_DATA_DIR` unter `C:\tmp`, zufälliger hoher Debug-Port, `--disable-features=CalculateNativeWinOcclusion`, `Emulation.setFocusEmulationEnabled`, geerbte Variablen entfernt, vorne im PATH ein eigenes `claude.cmd` (bei `auth` angemeldet, sonst Adresse, Token und Tab in eine Datei und warten), der Ordner von `claude.exe` herausgenommen, `THUB_TEST_KEEPAWAKE_FAIL=1` für einen Hinweis unten rechts; bedient nur mit `Input.dispatchMouseEvent`, `Input.dispatchKeyEvent` und `Input.insertText` auf der eigenen Seite):
  - Aufbau je Lauf: sechs cmd-Tabs in eigenen Projektordnern, die Gruppe „Kunde“, zwei Konten („Firma“, „Privat“), ein Claude-Tab über `claude` im cmd-Tab mit Modell, Effort-Level, Limits und Kosten über `/claude/statusline` der Test-App, Fenster 1219 × 770 bei 150 %.
  - **Tab-Leiste oben** gegen einen Build von `4e8924f` mit `src/renderer/App.tsx` aus `5dad0ef` (`4e8924f` zeigt schon die Seitenleiste; seine Leiste ist die mit den Tickets 75 und 76), mit demselben Skript: Aufbau, Tabs (Klassen, Lage, Status, Linie, `×`, Pfeil), berechnete Stile von 31 Selektoren hell und dunkel, Tooltips (Tab, Gruppen-Tab, `+`, Pfeil, Balken, Konto, Zahnrad), Auswahl des Kontos und Rückfrage mit „Abbrechen“, Rechtsklick-Menüs (Tab, Farben, Gruppen-Tab, Pfeil-Menü), Liste einer Gruppe (Einträge, Haken, Marken), Umbenennen per Doppelklick mit Enter und per `F2` mit Escape, Ziehen (umsortieren, Gruppe mit Verweilen, auf den Gruppen-Tab, Escape, über dem Terminal; Marke, Ziel, Abbild nach jeder Bewegung), Ziehen in der Liste und aus ihr in die Leiste, `Ctrl+1` und `Ctrl+Tab`, der Hinweis unten rechts 18 px über dem Balken, der Balken auf vier Fensterbreiten (Stufen 0, 1, 2, 2). Ergebnis: 3264 Werte gleich bis auf die Uhrzeiten und das Abbild aus der Liste (vorher unter dem Fenster, jetzt fest an der Maus, siehe oben).
  - **Seitenleiste links** gegen einen Build von `929a91d`, dasselbe Skript für die Seitenleiste (Zeilen, Kopfzeile auf- und zugeklappt, Fuss, Tooltips, Menüs, Umbenennen, Ziehen mit Abbild, Breite ziehen auf 288 px und nach `Page.reload` dieselbe, Symbolbreite, Tastenkürzel, Hinweis): 3133 Werte gleich. Das Skript von Ticket 79 lag nicht mehr vor; es ist nach dessen Beschreibung neu geschrieben.
  - **Wechsel in beiden Richtungen:** über die Einstellungen (Zeile „Tabs“) und die Palette, mit einem Claude-Tab und einem normalen: dasselbe Element `.terminal-host.active` vorher und nachher, alle sechs Terminals verbunden, die Zeilen gleich, der Fokus im Terminal (im Dialog auf dem Knopf, nach „Fertig“ zurück), Tabs, Gruppen, Reihenfolge, Farben und angezeigter Tab gleich, `thub.sidebar` gleich (auch Breite 300 und eine zugeklappte Gruppe), `--side-w` nur mit der Seitenleiste, mit der Tab-Leiste der Balken im Claude-Tab, mit der Seitenleiste der Fuss. Neustart (geordnet beendet): Wahl, Breite und zugeklappte Gruppe sind wieder da. Hart beendet (`taskkill /F`) verlor Chromium die letzten Änderungen in `Local Storage`; das ist nicht neu und betrifft nur die Prüfung (Rezept „Darstellung wählen prüfen“).
  - **Update von 0.11.0:** Datenordner von einem Build von `929a91d` (Seitenleiste 300 px, Gruppe zugeklappt, ohne `tabLayout` in `state.json`), dann der neue Build: Tabs oben, Tabs und Gruppe da; nach „Seitenleiste links“ Breite 300 und die Gruppe zugeklappt.
  - **Zwei Test-Apps** mit dem Vermittler aus `npm run relay:dev` (miniflare auf `127.0.0.1`, `cf: false`), gekoppelt über `sendRemote`; „Zuhause“ mit der Seitenleiste, „Notebook“ mit der Tab-Leiste, danach getauscht: Steuern (Ziehen und Umbenennen beim Notebook kommen bei Zuhause an, Abbild fest an der Maus, Balken bzw. Fuss mit dem Verbrauch von Zuhause, Auswahl ohne „Konten verwalten …“; Zuhause zeigt „Wird von Notebook gesteuert“ und lässt sich in seiner Darstellung nur ansehen), Zuschauen (`+` aus, kein `×`, Ziehen ändert nichts und lässt kein Abbild liegen, Menü nur „Pfad kopieren“, Konto ohne Auswahl, der Balken „Zuhause steuert“ leuchtet auf), Unterbruch (Vermittler beendet: Liste bzw. Leiste und Balken blass, „Verbindung unterbrochen, wird neu aufgebaut“; mit demselben Port und Schlüssel wieder gestartet: wieder `live`), zurück zum eigenen Rechner.
  - **Bildschirmfotos** hell und dunkel in beiden Darstellungen mit Gruppe und im Claude-Tab, dazu die Einstellungen, Steuern, Zuschauen und Unterbruch beim Notebook; sie liegen nicht im Repository.
- **Geprüft:** `npm run typecheck`, `npm test` (3838 Tests) und `npm run build` grün. Das Review (`/code-review`, Stufe high) folgt getrennt von dieser Umsetzung.

## Nacharbeit nach dem Review (2026-12-16)

Aus dem Review der Commits des Tickets (`/code-review`, Stufe high): ein Befund, berechtigt und behoben, mit einem Test gegen den Rückfall.

- **Befund:** In der Tab-Leiste war das Abbild beim Ziehen des angezeigten Tabs (auch eines angezeigten Gruppen-Tabs) durchsichtig statt deckend. Die Kopie behält `tab` und `active`; `.tab.active` hat zwei Klassen und gewann gegen `.tab-ghost` mit einer. Fläche und Schatten kamen von `.tab.active`: im dunklen Design `--tab-active-bg` (weiss mit 10 % Deckung) ohne die Fensterfarbe darunter, bei Deckkraft 0,85, ohne den grossen Schatten; das Terminal schien durch. So war es schon in `4e8924f` und in 0.10.0 (dieselben Regeln), darum fand es der Vergleich mit `4e8924f` nicht. Der Kommentar, die Regeln der Leiste störten sich nicht, stimmte damit nicht.
- **Alle Klassen geprüft, die eine Kopie mitbringt:** Tab `tab`, `active`, `renaming`, `has-project`; Gruppen-Tab dazu `group` und `open`; Eintrag der Liste `mi` (die Marke in der Farbe des Projekts und der Status sind Kinder, keine Klassen). `.tab.active` und `.tab.renaming` setzten Fläche, Farbe und Schatten, `.tab` Lage, Fläche, Farbe, Übergänge und Animation, `.mi` Lage und Farbe. Was nur am Original gilt, hätte ebenso gewonnen, trüge die Kopie es: `.tab.drop-into` (zwei Klassen, später in groupDrag.css), `.tab.group.drop-into` (drei Klassen) und `.mi.focus` (zwei Klassen, später in app.css). Das gezogene Element ist beim Greifen nie Ziel, und `focus` nahm `createGhost` schon weg. Die Seitenleiste ist nicht betroffen: `.tab-ghost.side-ghost` steht seit Ticket 79 nach den Regeln der Zeilen.
- **Behoben:** Eine Regel `.tab.tab-ghost, .mi.tab-ghost` in app.css, nach den Regeln der Tabs, mit allem, was das Abbild braucht: fest oben links, über allem, ohne Rand, Deckkraft 0,85, ohne Mausereignisse, ohne Animation und Übergang, Fläche auf der Fensterfarbe, Farbe und grosser Schatten des angezeigten Tabs, wie `.tab-ghost.side-ghost`. Sie ersetzt `.tab-ghost` (app.css) und `.mi.tab-ghost` (groupDrag.css). `createGhost` nimmt der Kopie zu `focus` und `dragging` auch `drop-into`. Kommentare in app.css, groupDrag.css, `dragDom.ts` und `useTabDrag.ts` richtiggestellt; Spezifikation und `docs/entwicklung.md` nachgeführt, in `docs/abnahme.md` ein Punkt dazu.
- **Test gegen den Rückfall,** wie in Ticket 79, in `sideDrag.test.ts`, „Abbild beim Ziehen in beiden Darstellungen (Ticket 80)“: Die Klassen, die Tab, Gruppen-Tab und Eintrag tragen können, liest der Test aus `Tab.tsx`, `GroupTab.tsx` und `Menu.tsx`, ohne die, die `createGhost` wegnimmt. Keine Regel nur aus diesen Klassen in den Stylesheets, in der Reihenfolge von `main.tsx`, darf eine Eigenschaft des Abbilds setzen und gewinnen. Dazu: eine Regel für Leiste und Liste mit denselben Werten wie die der Seitenleiste, keine Regel `.tab-ghost` allein, `.over-target` einmal und danach, und `createGhost` nimmt `drop-into` und `focus`. Geprüft, indem die Regel vorübergehend vor `.tab.active` stand: Der Test scheiterte an `.tab.active`.
- **Geprüft in der versteckten Test-App über CDP** (neuer Build, „Tab-Leiste oben“, Aufbau wie oben), hell und dunkel, beim Ziehen über das Terminal: angezeigter Tab, anderer Tab, Claude-Tab mit Status, Gruppen-Tab angezeigt und nicht, Eintrag der Liste mit Marke. In jedem Fall `position: fixed` am Ende von `body`, Fläche `rgb(29, 29, 34)` bzw. `rgb(243, 243, 246)` mit dem Verlauf darüber, Schrift des angezeigten Tabs, vier Schatten (der des angezeigten Tabs und der grosse), Deckkraft 0,85, kein Übergang, keine Animation; alle sechs Fälle je Design gleich, nach dem Loslassen kein Abbild mehr, Reihenfolge unverändert. Gegenprobe in der Seitenleiste: angezeigte und andere Zeile mit denselben Werten. Bildschirmfotos (`ghost-*.png`) liegen nicht im Repository.
- **Ergebnisse:** `npm run typecheck`, `npm test` (3838 Tests in 167 Dateien, wie vorher: der Test der Regel für Einträge geht im neuen Test auf) und `npm run build` grün; `renderer.js` 879 360, `renderer.css` 70 514 Byte.
