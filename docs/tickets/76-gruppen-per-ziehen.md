# 76 – Gruppen per Ziehen bilden, ordnen und auflösen

Status: `ready-for-agent` · Typ: AFK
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

- [ ] Tests für Kern, reine Rechnungen und Fernsteuerung wie oben.
- [ ] In der Test-App über CDP mit synthetischen Mausereignissen auf der eigenen Seite (`Input.dispatchMouseEvent`; Spielregeln in [`README.md`](README.md)):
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
- [ ] Die bisherigen Tests laufen weiter, darunter Umsortieren in der Leiste, Ziehen auf einen Gruppen-Tab und die Menüs.
- [ ] Handbuch, Spezifikation, Abnahme und Changelog beschreiben die Änderung.
- [ ] Typecheck, `npm test` und der Build sind grün.

## Abnahme von Hand

- [ ] Einen Tab auf einen anderen ziehen und kurz verweilen bildet eine Gruppe. Schnelles Umsortieren bildet nie aus Versehen eine. Die 400 ms fühlen sich richtig an.
- [ ] In der Liste einer Gruppe lässt sich die Reihenfolge durch Ziehen ändern.
- [ ] Ein Tab lässt sich aus der Liste an eine beliebige Stelle der Leiste ziehen, auch in eine andere Gruppe.
- [ ] Klick und Rechtsklick in der Liste funktionieren wie bisher.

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
