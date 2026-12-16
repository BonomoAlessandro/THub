# 80 – Navigation wählbar: Seitenleiste links oder Tab-Leiste oben

Status: `in Arbeit` · Typ: AFK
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

- [ ] In „Darstellung“ gibt es die Zeile „Tabs“ mit „Tab-Leiste oben“ und „Seitenleiste links“; Standard ist die Tab-Leiste, auch nach einem Update von 0.11.0 (dort ist noch keine Wahl gespeichert).
- [ ] Ein Wechsel wirkt sofort, ohne Neustart. Tabs, Gruppen, Reihenfolge, Farben, Inhalt der Terminals und der angezeigte Tab bleiben. Die Wahl übersteht einen Neustart.
- [ ] „Tab-Leiste oben“ sieht aus und verhält sich wie vor Ticket 77, mit den Tickets 75 und 76 (Vergleich mit einem Build von `4e8924f` in der Test-App): Tabs, Gruppen-Tab mit Liste, Linie und Marke der Projektfarbe, Ziehen in Leiste und Liste mit Verweilen, Rechtsklick-Menüs, Umbenennen, Verbrauchsbalken mit Konto, Auswahl und Rückfrage, Hinweise über dem Balken, Tastenkürzel.
- [ ] „Seitenleiste links“ verhält sich wie nach Ticket 79; dasselbe Skript wie in Ticket 78 und 79 ergibt dasselbe.
- [ ] Mit zwei Test-Apps: Steuern und Zuschauen in beiden Darstellungen, auch wenn die beiden Rechner verschiedene Darstellungen gewählt haben.
- [ ] Das Abbild beim Ziehen ist in beiden Darstellungen sichtbar und folgt der Maus.
- [ ] Kern: `GUEST_COMMANDS` und der gespeicherte Zustand der Tabs unverändert; die neue Einstellung ist getestet.
- [ ] Kein Code steht doppelt für beide Darstellungen, wo einer genügt. Die Hinweise aus der Umsetzung nennen, was gemeinsam benutzt wird.
- [ ] Typecheck, `npm test` und Build grün.
- [ ] Bildschirmfotos hell und dunkel in beiden Darstellungen, mit Gruppe und in einem Claude-Tab; sie liegen nicht im Repository.
- [ ] Handbuch, `docs/entwicklung.md`, Spezifikation, Changelog („Unveröffentlicht“) und `docs/abnahme.md` sind nachgeführt.

## Abnahme von Hand

- [ ] In den Einstellungen unter „Darstellung“ zwischen „Seitenleiste links“ und „Tab-Leiste oben“ wechseln: Der Wechsel wirkt sofort, nichts geht verloren. Nach einem Neustart ist die Wahl noch da. (T80)
- [ ] „Tab-Leiste oben“ fühlt sich an wie in Version 0.10.0, mit Farben der Projekte und Gruppen per Ziehen; unten steht der Verbrauchsbalken mit Konto und Wechsel. (T80)
- [ ] Nach dem Update von 0.11.0 stehen die Tabs oben; wer die Seitenleiste wählt, findet sie mit ihrer bisherigen Breite und den zugeklappten Gruppen wieder. (T80)
- [ ] Hell und dunkel sehen beide Darstellungen richtig aus. (T80)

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
