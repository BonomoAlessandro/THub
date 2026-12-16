# 76 – Gruppen per Ziehen bilden, ordnen und auflösen

Status: `erledigt` (2026-12-15, Abnahme von Hand siehe `docs/abnahme.md`) · Typ: AFK
Blockiert durch: –
Herkunft: [Ticket 74](74-umgang-mit-tabs-verbessern.md), aus Vorschlag F; vom Nutzer am 2026-12-15 so gewählt: „Tabs sollen per Drag and Drop zu Gruppen zusammengeführt werden können. Tabs sollen ebenfalls per Drag and Drop aus Gruppen gezogen werden, und natürlich soll auch die Reihenfolge innerhalb der Gruppe per Drag and Drop angepasst werden können.“
Spezifikation: [termhub-v2.md](../specs/termhub-v2.md), User Stories 116 bis 118 („Tab-Gruppen“); Implementierungsentscheidungen „Oberfläche (Renderer)“ mit „Tab-Gruppen (Ticket 36)“ und den Präzisierungen dazu; dazu „Gespeicherter Zustand“

## Ziel

Gruppen lassen sich ganz mit der Maus pflegen:
- einen Tab auf einen anderen ziehen, und beide werden eine Gruppe;
- einen Tab aus der Liste einer Gruppe in die Leiste ziehen, und er steht dort einzeln;
- in der Liste einer Gruppe die Reihenfolge durch Ziehen ändern.

## Heute

Ausführlich im [Handbuch](../handbuch.md#gruppen), Abschnitte „Umsortieren per Ziehen“ und „Gruppen“.

- **Ziehen in der Leiste** (Ticket 16, 36):
  - Ab 4 px Bewegung wird ein Eintrag gezogen, also ein einzelner Tab oder ein Gruppen-Tab.
  - Eine Marke zeigt die Einfügestelle. Abgelegt wird nur über der Leiste.
  - Ein einzelner Tab über der mittleren Hälfte eines Gruppen-Tabs kommt ans Ende der Gruppe, und der Gruppen-Tab ist dabei hervorgehoben.
  - **Ein Tab auf einem einzelnen Tab bildet keine Gruppe** (`dropPoint` in [`tabDrag.ts`](../../src/renderer/tabs/tabDrag.ts)).
- **Liste einer Gruppe:** ein Menü ([`groupMenu.tsx`](../../src/renderer/tabs/groupMenu.tsx), angezeigt über [`popup/Menu.tsx`](../../src/renderer/popup/Menu.tsx)). Klick zeigt einen Tab, Rechtsklick öffnet sein Menü; ziehen lässt sich darin nichts.
- **Anlegen und Herausnehmen** gehen nur über das Rechtsklick-Menü: „Neue Gruppe“ (Gruppe mit einem Tab) und „Aus Gruppe nehmen“ (der Tab steht danach rechts neben der Gruppe).
- **Im Kern** ([`workspace.ts`](../../src/main/workspace/workspace.ts), Abschnitt „Gruppen“):
  - `createGroup(tabId)`, `moveTabToGroup(tabId, groupId)` (ans Ende), `removeTabFromGroup(tabId)` (rechts neben die Gruppe);
  - `moveTab` und `moveGroup` für die Leiste.
  - Eine Reihenfolge innerhalb einer Gruppe lässt sich nicht setzen.
- Im Handbuch steht unter „Nicht dabei“: „Tabs in der Liste umsortieren oder aus ihr herausziehen“.

## Entscheidung

Der Nutzer hat am 2026-12-15 die drei Punkte oben gewählt. Die übrigen Teile von Vorschlag F („Nach Projekt ordnen“, ein neuer Tab in die aktive Gruppe) kommen nicht.

Beim Schreiben des Tickets festgelegt (so umsetzen; eine Abweichung in den Hinweisen aus der Umsetzung begründen):

- **Gruppe aus zwei Tabs bilden:** Ein einzelner Tab lässt sich auf die mittlere Hälfte eines anderen einzelnen Tabs ziehen, wie heute auf einen Gruppen-Tab.
  - **Kurzes Verweilen:** Damit beim schnellen Umsortieren keine Gruppe aus Versehen entsteht, gilt die Mitte eines einzelnen Tabs erst, wenn die Maus dort rund 400 ms verweilt. Dann ist der Ziel-Tab hervorgehoben wie heute ein Gruppen-Tab, und die Einfügemarke verschwindet. Vorher und an den Rändern gilt die Einfügestelle wie bisher.
  - **Gruppen-Tabs** nehmen einen Tab weiterhin sofort auf, ohne Verweilen.
  - **Ergebnis:** Die neue Gruppe steht an der Stelle des Ziel-Tabs, der Ziel-Tab zuerst, der gezogene dahinter.
    - Sie heisst wie bei „Neue Gruppe“ nach dem aktuellen Ordner des Ziel-Tabs. Der Name ist gleich zum Ändern markiert (`groupCreated`).
    - War einer der beiden Tabs der angezeigte, bleibt er angezeigt und ist der gewählte Tab der Gruppe; sonst ist es der Ziel-Tab.
  - **Ausnahmen wie bisher:**
    - Eine gezogene Gruppe bildet nie eine Gruppe; Gruppen in Gruppen gibt es nicht.
    - Der Aufgaben-Tab kommt in keine Gruppe, weder gezogen noch als Ziel.
- **Liste einer Gruppe als Ort zum Ziehen:** Ein Eintrag der Liste lässt sich ab 4 px Bewegung ziehen, mit einem Abbild wie in der Leiste. Ein Klick ohne Bewegung zeigt den Tab wie bisher, ein Rechtsklick öffnet wie bisher sein Menü.
  - **In der Liste:** Eine waagrechte Marke zeigt die Einfügestelle zwischen den Einträgen. Loslassen sortiert den Tab dort ein. Der gewählte Tab bleibt der gewählte.
  - **In die Leiste:**
    - Über der Leiste gilt die Einfügestelle wie beim Ziehen in der Leiste: Der Tab steht danach einzeln an dieser Stelle.
    - Über der Mitte eines anderen Gruppen-Tabs kommt er ans Ende dieser Gruppe.
    - Über der Mitte eines einzelnen Tabs, nach dem Verweilen, bildet er mit ihm eine neue Gruppe.
    - Über dem eigenen Gruppen-Tab gilt nichts davon; dort bricht Loslassen ab.
  - **Folgen in der alten Gruppe:**
    - War der Tab ihr gewählter, wird der nächste Tab der Gruppe gewählt (sonst der vorherige), wie beim Schliessen.
    - War er ihr letzter, verschwindet die Gruppe.
    - War der herausgezogene Tab angezeigt, bleibt er angezeigt.
  - **Abbrechen:** Loslassen anderswo, Escape oder Fokusverlust bricht ab, und nichts ändert sich.
  - **Die Liste:** Sie bleibt während des Ziehens offen und schliesst sich nach einem Ablegen ausserhalb von ihr. Nach dem Umsortieren in der Liste bleibt sie offen.
  - **Auto-Scroll:** Die Leiste scrollt beim Ziehen aus der Liste an ihren Rändern von selbst, wie heute.
- **Atomar im Kern:** Jede Geste ist ein einziger Befehl, damit kein Zwischenstand gespeichert oder gesendet wird:
  - Gruppe aus zwei Tabs bilden;
  - Tab in der Gruppe an eine Stelle setzen;
  - Tab aus der Gruppe an eine Stelle der Leiste setzen.

  Namen und Form wählt die Umsetzung. `moveTabToGroup` darf etwa eine Stelle bekommen, `removeTabFromGroup` eine Position in der Leiste.
- **Wiederöffnen** bleibt, wie es ist: Ein geschlossener Tab kehrt an seine letzte Stelle in seiner Gruppe zurück, also an die Stelle nach dem Umsortieren.
- **Fernsteuerung:**
  - Dieselbe Leiste zeigt auch die Tabs eines entfernten Rechners (Ticket 65). Dort geht alles genauso, solange du ihn steuerst.
  - Neue oder geänderte Befehle stehen in `GUEST_COMMANDS` (`src/main/remote/guestCommands.ts`), mit Prüfung der Eingaben und Tests: Kennungen müssen zu Tabs bzw. Gruppen des Rechners gehören, Stellen müssen ganze Zahlen im Bereich sein.
  - Ohne Steuerung lässt sich dort nichts ziehen, wie heute.
- **Rechtsklick-Menü und Befehlspalette** bleiben, wie sie sind; das Ziehen kommt dazu.

## Was gebaut wird

1. **Kern:**
   - die atomaren Befehle oben, mit den Regeln zu gewähltem Tab, angezeigtem Tab und leerer Gruppe;
   - `tabsChanged` einmal pro Geste.
2. **Gespeicherter Zustand:** kein neues Feld. Die Reihenfolge in einer Gruppe ist schon die Reihenfolge der Tabs. Ein Test belegt, dass sie einen Neustart übersteht.
3. **Oberfläche:**
   - **Leiste:** `dropPoint` in `tabDrag.ts` lernt die Mitte einzelner Tabs mit Verweilen. `useTabDrag.ts` bekommt den Zeitgeber fürs Verweilen und die Hervorhebung.
   - **Liste:** Ziehen in der Liste der Gruppe und aus ihr heraus. Das allgemeine Menü (`popup/Menu.tsx`) bleibt für alle anderen Menüs unverändert. Ob die Liste dafür eine eigene Komponente wird oder das Menü eine Erweiterung bekommt, entscheidet die Umsetzung.
   - **Reine Rechnungen** (Einfügestelle in der Liste, Wechsel zwischen Liste und Leiste, Verweilen) liegen wie in `tabDrag.ts` ohne DOM und lassen sich prüfen.
4. **Fernsteuerung:** Befehle in `GUEST_COMMANDS` samt Tests.
5. **Tests:**
   - **Kern:**
     - Gruppe aus zwei Tabs (Stelle, Reihenfolge, Name, gewählter und angezeigter Tab, `groupCreated`), Aufgaben-Tab und Tab in einer Gruppe als Ziel abgelehnt;
     - Umsortieren in der Gruppe (vorne, mitten, hinten, an seinen eigenen Platz);
     - Herausziehen an eine Stelle der Leiste (gewählter Tab, letzter Tab, angezeigter Tab);
     - in eine andere Gruppe;
     - Neustart;
     - Wiederöffnen nach dem Umsortieren.
   - **Reine Rechnungen:**
     - Verweilen: vor Ablauf Einfügestelle, danach Gruppe;
     - Ränder;
     - gezogene Gruppe;
     - Aufgaben-Tab;
     - Einfügestelle in der Liste.
   - **Fernsteuerung:** Die Befehle werden geprüft und nur mit Steuerung ausgeführt.
6. **Doku:**
   - **Handbuch:**
     - „Umsortieren per Ziehen“ und „Gruppen“ (Anlegen, Hineinschieben, Herausnehmen, Liste) ergänzen;
     - aus „Nicht dabei“ das Umsortieren und Herausziehen streichen;
     - der Satz „Ein Tab, den du auf einen einzelnen Tab ziehst, bildet keine Gruppe“ fällt.
   - **Spezifikation:** „Präzisierungen aus der Umsetzung (Ticket 76)“ unter „Oberfläche (Renderer)“, nach denen zu Ticket 36 und 40.
   - `docs/abnahme.md`; `CHANGELOG.md` unter „Unveröffentlicht“, „Neu“.

## Akzeptanzkriterien

- [x] Tests für Kern, reine Rechnungen und Fernsteuerung wie oben.
- [x] In der Test-App über CDP mit synthetischen Mausereignissen auf der eigenen Seite (`Input.dispatchMouseEvent`; Spielregeln in [`README.md`](README.md)):
  - **Gruppe bilden:** Ein Tab, gezogen und auf der Mitte eines anderen einzelnen Tabs verweilend, bildet mit ihm eine Gruppe an dessen Stelle, und ihr Name ist zum Ändern markiert.
  - **Kein Versehen:** Derselbe Weg ohne Verweilen sortiert nur um.
  - **In der Liste umsortieren:** Ein Eintrag lässt sich an eine andere Stelle ziehen. Die Reihenfolge stimmt danach in Liste, Kern und nach einem Neustart.
  - **Herausziehen:** Ein Eintrag aus der Liste, über der Leiste abgelegt, steht einzeln an dieser Stelle. Abgelegt auf einen anderen Gruppen-Tab, steht er in dieser Gruppe. Der letzte Tab einer Gruppe herausgezogen lässt die Gruppe verschwinden.
  - **Abbrechen:** Escape und Loslassen über dem Terminal brechen ab, und nichts ändert sich.
  - **Fernsteuerung:** Mit zwei Test-Apps geht Gruppe bilden und Herausziehen auch in der Leiste des entfernten Rechners, solange er gesteuert wird.
  - **Bildschirmfotos** hell und dunkel:
    - der hervorgehobene Ziel-Tab beim Verweilen;
    - die Marke in der Liste;
    - ein Eintrag, der aus der Liste über die Leiste gezogen wird.
- [x] Die bisherigen Tests laufen weiter, darunter Umsortieren in der Leiste, Ziehen auf einen Gruppen-Tab und die Menüs.
- [x] Handbuch, Spezifikation, Abnahme und Changelog beschreiben die Änderung.
- [x] Typecheck, `npm test` und der Build sind grün.

## Abnahme von Hand

Abgenommen vom Nutzer am 2026-12-16 (Version 0.11.0).

- [x] Einen Tab auf einen anderen ziehen und kurz verweilen bildet eine Gruppe. Schnelles Umsortieren bildet nie aus Versehen eine. Die 400 ms fühlen sich richtig an.
- [x] In der Liste einer Gruppe lässt sich die Reihenfolge durch Ziehen ändern.
- [x] Ein Tab lässt sich aus der Liste an eine beliebige Stelle der Leiste ziehen, auch in eine andere Gruppe.
- [x] Klick und Rechtsklick in der Liste funktionieren wie bisher.

## Hinweise

- **Ausserhalb dieses Tickets:**
  - „Nach Projekt ordnen“;
  - ein neuer Tab in die aktive Gruppe;
  - Ziehen zwischen Rechnern;
  - Ziehen in die Befehlspalette oder aus ihr.
- **Neben Ticket 75** möglich. Beide berühren Kern, Leiste und Fernsteuerung; nacheinander zusammenführen.
- **Die Seitenleiste** (Ticket 77) baut später auf den Befehlen dieses Tickets auf. Sie sollen daher nicht an der Tab-Leiste hängen: Stellen sind Positionen in der Leiste bzw. in der Gruppe, keine Pixel.
- **Spielregeln** aus [`README.md`](README.md), besonders:
  - keine echten Maus- oder Tastatureingaben, nur synthetische über CDP auf der eigenen Seite;
  - geerbte `THUB_*` entfernen;
  - Testmodus mit `THUB_TEST_HIDDEN=1` und `THUB_TEST_DATA_DIR`;
  - ein zufälliger hoher Debug-Port;
  - im PATH vorne das nachgemachte `claude`.
- Nach der Umsetzung folgt das Review (`/code-review`, Stufe high). Die Befunde werden eingearbeitet und danach committet.
- **Fundstellen:**
  - `tabDrag.ts`, `useTabDrag.ts`, `TabBar.tsx`, `GroupTab.tsx`, `groupMenu.tsx` in `src/renderer/tabs/`;
  - `src/renderer/popup/Menu.tsx`;
  - Abschnitt „Gruppen“ in `src/main/workspace/workspace.ts`;
  - `src/main/remote/guestCommands.ts`;
  - die Kern-Tests der Gruppen aus Ticket 36.

## Hinweise aus der Umsetzung

- **Kern** (`src/main/workspace/workspace.ts`, Abschnitt „Gruppen“): Jede Geste ist ein Befehl; gespeichert und mit `tabs` gemeldet wird einmal, nur das Ergebnis.
  - **Neu `groupTabs(targetTabId, tabId)`:** Gruppe aus zwei Tabs an der Stelle des Ziel-Tabs, der Ziel-Tab zuerst. Der gezogene Tab verlässt zuerst seine alte Gruppe (`leaveGroup`, wie beim Schliessen); verschwindet sie, ist ihr Name für die neue frei. Name nach dem Ordner des Ziel-Tabs, `groupCreated` an die Seite, die gezogen hat. Gewählt ist der angezeigte der beiden, sonst der Ziel-Tab (`selectShownTab`).
  - **`moveTabToGroup(tabId, groupId, index?)`:** Mit Stelle an diese Position der Gruppe, auch in der eigenen (Umsortieren, `reorderInGroup`); an den eigenen Platz ändert nichts, ohne Speichern und Ereignis. Ohne Stelle wie bisher.
  - **`removeTabFromGroup(tabId, index?)`:** Mit Position einzeln an diese Stelle der Leiste, gezählt wie `moveTab` danach. Ein Gast zählt ohne den Aufgaben-Tab, der seine Position behält wie bei `moveEntry` (reine Regel `placeEntry` in `groups.ts`).
  - **Form:** Die Stelle steht als optionaler Wert vor `side`, wie bei `reopenClosedTab(tabId?, side)`. Deshalb nennen die Aufrufe mit Seite in `test/workspace/guests.test.ts` jetzt `undefined` als Stelle. Der Vertrag (`WorkspaceCommand` in `src/shared/types.ts`) hat `groupTabs` und `index?` bei den beiden anderen; `main.ts` reicht sie durch.
  - Eine Stelle, die keine ganze Zahl ist, lässt den Befehl ohne Wirkung.
- **Fernsteuerung** (`src/main/remote/guestCommands.ts`): `groupTabs` mit Steuerung, beide Kennungen müssen Tabs des Gasts sein; bei `moveTabToGroup` und `removeTabFromGroup` darf die Stelle fehlen, sonst ganze Zahl von 0 bis 10 000 (`optionalIndex`). Unbrauchbar heisst: Der ganze Befehl bleibt ohne Wirkung.
- **Oberfläche:**
  - **Reine Rechnungen** in `tabs/tabDrag.ts`: `entryTargets` (was ein Eintrag mit dem gezogenen Tab macht: `group`, `tab`, `slot`, `own`), `dropPoint` mit Verweilen, `nextDwell`, `dwellLeft`, `aimInBar`, `DWELL_MS` = 400; für die Liste `listSlot`, `markTop`, `leaveIndex`, `inBox`.
  - **`tabs/useTabDrag.ts`:** ein Ablauf für beide Quellen, Leiste (`startDrag`) und Liste (`startListDrag`). Der Zeitgeber fürs Verweilen bestimmt die Lage neu, sobald es gilt, auch ohne Bewegung. Neu `intoTabId` (Hervorhebung des einzelnen Tabs, `Tab.tsx` bekommt dafür `dropTarget`) und `list` (gezogener Eintrag, Marke in der Liste).
  - **Liste als Erweiterung des Menüs** statt einer eigenen Komponente: `popup/Menu.tsx` hat `MenuDrag` (`drag` am Menü) und `dragId` am Eintrag; nur die Liste der Gruppe gibt beides (`groupMenu.tsx`: `dragId` je Tab, `TabBar.tsx`: `drag`). Ohne `drag` rendert und verhält sich jedes Menü wie vorher (Klassen, Attribute und Tasten gleich). So bleibt die Liste mit allen Änderungen an den Einträgen (etwa der Marke aus Ticket 75) gleich wie die anderen Menüs. Klick und Rechtsklick in der Liste sind unverändert.
  - **CSS** in einer eigenen Datei `styles/groupDrag.css` (`app.css` unverändert): `.tab.drop-into`, `.mi.dragging`, `.menu-drop-mark`, `.tab-ghost.over-target`.
- **Präzisierungen und Abweichungen:**
  - **Eigener Gruppen-Tab:** Über ihm gilt nichts, auch an seinen Rändern (nicht nur über seiner Mitte). Die Liste geht unter ihm auf; wer einen Eintrag nach oben zieht, kommt zuerst über ihn, und dort soll nichts aus Versehen geschehen.
  - **Wann die Liste zugeht:** nach jedem Loslassen ausserhalb von ihr, auch wenn es abbricht (etwa über dem Terminal), wie ein Klick daneben. Nach Escape bleibt sie offen; ein zweites Escape schliesst sie. Geht sie während des Ziehens zu (Klick daneben, Grössenänderung, Gruppe weg), endet nur ein Ziehen aus der Liste, eines in der Leiste läuft weiter.
  - **Durchscheinendes Abbild:** Das Abbild folgt der Maus und lag fast deckend über dem Ziel; in den ersten Bildschirmfotos war die Hervorhebung kaum zu sehen. Über einem Ziel hat es jetzt die Deckkraft 0,5 (`.tab-ghost.over-target`), auch über einem Gruppen-Tab als Ziel; das ändert das Aussehen aus Ticket 36 an dieser Stelle.
  - **Abbild aus der Liste:** eine Kopie des Eintrags der Liste mit `.tab-ghost`, so breit wie die Liste. Wie in der Leiste kann es die Marke verdecken, wenn man den Eintrag weit rechts greift.
  - **Position in der Leiste:** Wer aus der Liste zwischen zwei Einträgen ablegt, bekommt die Stelle dieser Lücke; ist es der letzte Tab, rechnet `leaveIndex` den verschwindenden Gruppen-Tab heraus.
  - **Aufgaben-Tab beim Gast:** Wird ein Tab vor dem Aufgaben-Tab eingefügt, behält dieser wie beim Umsortieren eines Gasts (Ticket 61) seine Position in der ganzen Leiste.
- **In der Test-App geprüft** (Testmodus, eigene Datenordner unter einem Temp-Ordner, zufällige Debug-Ports von Windows, `--disable-features=CalculateNativeWinOcclusion`, `Emulation.setFocusEmulationEnabled`, nur CDP auf den eigenen Seiten, nur `Input.dispatchMouseEvent` und Tasten an die Seite, cmd-Tabs, das nachgemachte `claude` vorne im PATH, Skalierung 150 %):
  - **Eine Test-App, 29 Prüfungen, alle gut:**
    - Kein Versehen: `db` über die Mitte von `notes` gezogen und gleich losgelassen: währenddessen Marke, kein Ziel; danach nur umsortiert, keine Gruppe.
    - Gruppe bilden: `web` auf die Mitte von `api`; 150 ms nach dem Ankommen noch die Marke, nach weiteren 450 ms `api` hervorgehoben und keine Marke; losgelassen: Gruppe an der Stelle von `api`, `api` zuerst, Name „api“ im Eingabefeld ganz markiert.
    - Ein Tab auf den Gruppen-Tab: sofort hervorgehoben, ans Ende der Gruppe (wie bisher).
    - Liste: `db` nach oben gezogen; waagrechte Marke, `db` blass, ein Abbild; danach `db, api, web` in Liste und Kern, die Liste offen.
    - Herausziehen: `web` aus der Liste vor `notes` abgelegt (Marke, Abbild über der Leiste); steht dort einzeln, Liste zu. `api` aus der Liste auf einen anderen Gruppen-Tab: hervorgehoben, danach am Ende dieser Gruppe. Über dem eigenen Gruppen-Tab: keine Marke, kein Ziel, Loslassen ändert nichts. Der letzte Tab an den Anfang der Leiste: die Gruppe ist weg.
    - Abbrechen: Escape beim Ziehen aus der Liste über der Leiste (kein Abbild mehr, nichts geändert, Liste offen); Loslassen über dem Terminal (nichts geändert, Liste zu); Escape und Loslassen über dem Terminal nach dem Verweilen in der Leiste (nichts geändert).
    - Klick in der Liste zeigt den Tab, Rechtsklick öffnet das Menü des Tabs.
    - Neustart mit demselben Datenordner: Leiste und Reihenfolge der umsortierten Gruppe in Kern und Liste wie vorher.
    - Dasselbe in dunkel, jeweils mit Escape abgebrochen: nichts geändert.
  - **Zwei Test-Apps** („Zuhause“ mit Freigabe und „Notebook“), gekoppelt über die Kanäle, Vermittler aus `scripts/relay-dev.mjs` in `miniflare` auf `127.0.0.1`, 7 Prüfungen, alle gut: Das Notebook übernimmt mit `Ctrl+Shift+R`; in der Leiste von Zuhause bildet Verweilen eine Gruppe (Ziel hervorgehoben, Gruppe bei Zuhause, Umbenennen nur beim Notebook); ein Tab auf den Gruppen-Tab, Umsortieren in der Liste und Herausziehen an den Anfang der Leiste kommen bei Zuhause an. Nachdem Zuhause die Steuerung zurückgeholt hat: kein Abbild, kein Ziel, die Liste geht nicht auf, nichts geändert.
  - **Bildschirmfotos** hell und dunkel: Ziel-Tab beim Verweilen, Marke in der Liste, Eintrag aus der Liste über der Leiste; dazu das Verweilen in der Leiste des entfernten Rechners. Sie liegen nicht im Repo.
- **Tests:**
  - `test/workspace/groupDrag.test.ts` (neu, 27, Kern): Gruppe aus zwei Tabs (Stelle, Reihenfolge von beiden Seiten, Name auch nach `cd` und bei Gleichstand, gewählter und angezeigter Tab, `groupCreated`, einmal gespeichert und gemeldet, alte Gruppe und frei werdender Name, Ablehnungen samt Aufgaben-Tab, Neustart); Umsortieren vorne, mitten, hinten, an den eigenen Platz, ausserhalb, unbrauchbare Stelle, Neustart, Wiederöffnen; in eine andere Gruppe an eine Stelle; Herausziehen an Stellen der Leiste, gewählter, angezeigter und letzter Tab, Neustart; `placeEntry`.
  - `test/renderer/tabDrag.test.ts`: dazu 14 für Verweilen (vor und nach Ablauf, Ränder, anderer Tab), Gruppen-Tab sofort, gezogene Gruppe, Aufgaben-Tab, Einfügestelle und Marke in der Liste, eigener Gruppen-Tab, `leaveIndex`. Die bisherigen Fälle zu `dropPoint` nennen die einzelnen Tabs jetzt `tab` statt `false`, mit unveränderten Ergebnissen.
  - `test/remote/guestCommands.test.ts`: `groupTabs` entschieden und geprüft (fremde Kennungen auf beiden Seiten), unbrauchbare Stellen bei `moveTabToGroup` und `removeTabFromGroup`, die Stelle kommt mit Steuerung beim Kern an.
  - **Gefunden in `guestCommands.test.ts`, behoben:** Die Schleife „mit fremden, erratenen oder unbrauchbaren Werten“ baute die Befehle einmal aus der ersten Szene und schickte jeden in eine neue Szene mit neuen Kennungen. Damit war jedes Ziel schon deshalb fremd, und unbrauchbare Werte bei eigenen Zielen (etwa `moveTab` mit `index: -1` oder die neuen Stellen) blieben ungeprüft. Jetzt nennt jeder Befehl die Kennungen der Szene, in die er geht; alle bisherigen Fälle bleiben ohne Wirkung, wie verlangt.
  - `test/workspace/guests.test.ts`: `groupTabs` und beide Befehle mit Stelle vom steuernden und zuschauenden Gast und vom zuschauenden eigenen Rechner; Position für den Gast ohne den Aufgaben-Tab; der Aufgaben-Tab in keinem der neuen Befehle.
  - `test/renderer/groupEntries.test.ts`: Die Tabs der Liste tragen `dragId`, „Neues Terminal“ nicht.
- **Gegenproben** mit absichtlich eingebauten Fehlern: Verweilen übergangen (ein einzelner Tab sofort Ziel) lässt 4 Tests in `tabDrag.test.ts` scheitern; die neue Gruppe am Ende statt an der Stelle des Ziels 1 in `groupDrag.test.ts`; ein Gast, der mit dem Aufgaben-Tab zählt, 1 in `guests.test.ts`; die Stelle beim Gast ungeprüft 2 in `guestCommands.test.ts` (erst nach der Korrektur der Schleife oben, vorher keiner).
- Typecheck, `npm test` (160 Dateien, 3704 Tests) und der Build sind grün.
- **Review:** `/code-review`, Stufe high, über die Commits des Tickets: ein Befund, berechtigt und behoben, siehe unten.

## Nacharbeit nach dem Review (2026-12-15)

Aus dem unabhängigen Review der Commits des Tickets (`/code-review`, Stufe high). Zum Befund ein Test, der mit dem alten Verhalten scheitert; geprüft, indem die alte Logik vorübergehend wieder eingesetzt wurde (der neue Test scheiterte, mit der Nacharbeit alle grün).

- **Gruppe beim Loslassen, ohne dass das Ziel angezeigt war:** `finish` in `useTabDrag.ts` rechnete das Ziel beim Loslassen neu aus der Uhr (`aimInBar` mit `performance.now()`). Chromium arbeitet Eingaben vor Zeitgebern ab; war die Oberfläche beschäftigt (etwa viel Ausgabe im Terminal) und kam das Loslassen kurz nach 400 ms, aber vor dem Zeitgeber fürs Verweilen an, zeigte die Leiste noch die Einfügemarke, und trotzdem entstand eine Gruppe. Genau dieses Versehen soll das Verweilen verhindern.
  - Jetzt merkt sich `BarAimTracker` (`tabDrag.ts`, ohne DOM) beim Verweilen den einzelnen Tab, den `update` (nach einer Bewegung, einem Scrollen oder dem Zeitgeber) zuletzt als Ziel angezeigt hat. Beim Loslassen (`release`) gilt ein einzelner Tab nur, wenn er angezeigt war und die Maus noch über seiner Mitte steht; sonst die Einfügestelle, wie angezeigt. Gruppen-Tabs nehmen wie bisher sofort auf.
  - Dasselbe Muster galt beim Ziehen aus der Liste über der Leiste (derselbe Weg über `aim`); es ist mit derselben Änderung behoben. In der Liste selbst gibt es kein Verweilen.
  - Test in `test/renderer/tabDrag.test.ts`: Die Maus kam vor 410 ms über die Mitte eines Tabs, der Zeitgeber lief noch nicht: Loslassen ergibt die Einfügestelle. Nachdem er das Ziel angezeigt hat: die neue Gruppe, aber nur über der Mitte dieses Tabs. Mit der alten Logik (Uhr statt angezeigtem Ziel) scheitert er.
- **Ergebnisse:** Typecheck und Build grün; `npm test` 3705 Tests in 160 Dateien (vorher 3704). Die Prüfung in den Test-Apps ist nicht noch einmal gelaufen; dort wurde jeweils erst nach 600 ms Verweilen und angezeigtem Ziel losgelassen, also derselbe Weg wie jetzt.
