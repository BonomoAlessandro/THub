# 58 – Kein Scrollbalken in Claude-Tabs

Status: `erledigt` (2026-12-15, Abnahme von Hand siehe `docs/abnahme.md`) · Typ: AFK
Blockiert durch: –
Herkunft: Wunsch des Nutzers am 2026-12-07: In den Claude-Sessions erscheinen teilweise Scrollbalken, die viel zu gross und klobig sind. Dort soll gar kein Scrollbalken stehen, scrollen kann man auch so.
Spezifikation: [termhub-v2.md](../specs/termhub-v2.md), Abschnitte „Einstellungen und Aussehen“ und „Oberfläche (Renderer)“

## Ziel

In einem Claude-Tab steht rechts im Terminal nie mehr ein Scrollbalken. Gescrollt wird wie bisher mit dem Mausrad und mit `Shift+Bild hoch` / `Shift+Bild runter`.

## Ursache

Am 2026-12-07 in der Test-App gemessen (THub 0.9.1, xterm.js 6.0.0, nachgemachte Ausgabe statt echtem Claude, 62 Fensterhöhen bei je 100, 125, 150 und 175 %):

- **Der Balken kommt von xterm.js.** Seit Version 6 zeichnet es einen eigenen Balken statt des Balkens von Chromium: 14 px breit, eckig, grau. THub hat ihn nie gestaltet.
- **Er erscheint nur, wenn das Terminal Verlauf hat,** und dann beim Überfahren mit der Maus und beim Scrollen. Bei 300 Zeilen Ausgabe stand er in allen 248 Messungen da.
- **Claude im Vollbild hat ihn nicht.** Auf dem alternativen Bildschirm gibt es in xterm.js keinen Verlauf; der Balken war in keiner der 248 Messungen sichtbar, auch nicht mit anderen Schriftgrössen. Das erklärt, warum er nur teilweise erscheint. Welche Sessions des Nutzers ohne Vollbild laufen, ist nicht geprüft.

Claude Code zeichnet daneben einen eigenen Balken aus Zeichen: einen dünnen Strich `┃` neben langen Auswahllisten, nur im Vollbild und nur, solange die Maus über der Liste steht (gelesen in Claude Code 2.1.337). Im Gespräch verwendet es ihn nicht. Er ist nicht der gemeldete Balken.

## Entscheidung

Der Nutzer hat am 2026-12-07 vorgegeben: In Claude-Sessions steht gar kein Scrollbalken, auch kein schmalerer.

Beim Schreiben des Tickets festgelegt (so umsetzen; eine Abweichung in den Hinweisen aus der Umsetzung begründen):

- **Nur Claude-Tabs,** also Tabs mit `kind: 'claude'`, samt dem Claude im Aufgaben-Tab. Normale Terminals behalten den Balken wie heute; dort hilft er bei langer Ausgabe, und der Wunsch nennt nur die Claude-Sessions.
- **Der Balken folgt der Art des Tabs.** Wird aus einem Terminal mit `claude` ein Claude-Tab, verschwindet der Balken. Endet Claude und der Tab ist wieder ein normales Terminal, ist er wieder da. Ob Claude im Vollbild läuft, spielt keine Rolle.
- **Ausgeblendet per CSS** (`display: none`), der Verlauf bleibt. Im Versuch scrollten Mausrad und `Shift+Bild hoch` / `Shift+Bild runter` damit genau gleich wie mit Balken. Verworfen:
  - `scrollback: 0`: Damit ginge der Verlauf verloren.
  - `overviewRuler: { width: 0 }`: xterm.js nimmt bei 0 wieder die 14 px.
  - durchsichtige Farben im Theme: Der Balken finge weiter Klicks am rechten Rand ab.
- **Die Spaltenzahl bleibt.** Der `FitAddon` zieht für den Balken immer 14 px ab, ob er sichtbar ist oder nicht. Das bleibt so: Sonst hätten Claude-Tabs mehr Spalten als normale, und die Shell bekäme beim Start und beim Ende von Claude jedes Mal eine neue Grösse.

## Was gebaut wird

1. **Oberfläche** (`src/renderer/terminal/TerminalArea.tsx`): `TerminalPane` bekommt die Angabe, ob der Tab ein Claude-Tab ist (`tab.kind === 'claude'`), und setzt am Host zusätzlich die Klasse `claude` (`terminal-host claude`, mit `active` wie heute). Die Ansicht (`TerminalView`) wird beim Wechsel der Art nicht neu aufgebaut; ihr Inhalt bliebe sonst nicht erhalten.
2. **Aussehen** (`src/renderer/styles/app.css`, bei `.terminal-host`): `.terminal-host.claude .xterm-scrollable-element > .scrollbar { display: none; }`, mit einem kurzen Kommentar, warum.
3. **Doku:**
   - Handbuch: ein Satz, dass Claude-Tabs keinen Scrollbalken haben und wie man scrollt (Mausrad, `Shift+Bild hoch` / `Shift+Bild runter`).
   - Spezifikation `termhub-v2.md`:
     - die neue User Story 115 im Abschnitt „Einstellungen und Aussehen“: „Als Nutzer möchte ich in Claude-Tabs keinen Scrollbalken sehen, damit nichts Klobiges neben dem Text steht; scrollen kann ich mit dem Mausrad und der Tastatur. (Ticket 58)“;
     - ein Absatz „Präzisierungen aus der Umsetzung (Ticket 58)“ im Abschnitt „Oberfläche (Renderer)“;
     - Ticket 58 in der Liste der Erweiterungen am Anfang.
   - `docs/abnahme.md`: die Punkte der Abnahme von Hand.
   - `CHANGELOG.md` unter „Unveröffentlicht“, „Geändert“ (58).

## Akzeptanzkriterien

- [x] Ein Test (`renderToStaticMarkup` oder eine reine Funktion für die Klassen): Der Host eines Claude-Tabs hat die Klasse `claude`, der eines normalen Terminals nicht, je aktiv und inaktiv.
- [x] In der Test-App über CDP (Spielregeln in [`README.md`](README.md)), mit 300 Zeilen Verlauf ohne Vollbild:
  - [x] Im Claude-Tab ist der Balken beim Überfahren und beim Scrollen nicht zu sehen (`display: none`), hell und dunkel, auch im Claude des Aufgaben-Tabs.
  - [x] Mausrad und `Shift+Bild hoch` / `Shift+Bild runter` scrollen im Claude-Tab um gleich viele Zeilen wie im normalen Terminal.
  - [x] Im normalen Terminal erscheint der Balken wie heute.
  - [x] Wird ein Terminal mit Verlauf zum Claude-Tab und danach wieder zum normalen Terminal, verschwindet der Balken und kommt wieder. Inhalt, Spalten und Zeilen bleiben dabei gleich.
  - [x] Ein Screenshot des Claude-Tabs mit Verlauf, hell und dunkel.
- [x] Die bisherigen Tests laufen weiter.
- [x] Handbuch, Spezifikation, Abnahme und Changelog beschreiben die Änderung.
- [x] Typecheck, `npm test` und der Build sind grün.

## Abnahme von Hand

Abgenommen vom Nutzer am 2026-12-16 (Version 0.11.0).

- [x] In einem Claude-Tab mit längerem Gespräch erscheint rechts kein Scrollbalken, weder beim Überfahren mit der Maus noch beim Scrollen.
- [x] Das Mausrad scrollt in Claude-Tabs wie bisher.
- [x] In einem normalen Terminal mit viel Ausgabe ist der Scrollbalken weiterhin da.

## Hinweise

- **Ausserhalb dieses Tickets:**
  - den Scrollbalken normaler Terminals ausblenden oder schmaler gestalten;
  - Claudes eigener Strich `┃` neben langen Auswahllisten. Eine Einstellung nur dafür wurde in Claude Code 2.1.337 nicht gefunden;
  - die Scrollbalken der Übersicht der Aufgaben, der Einstellungen und der Hinweise.
- Für die Prüfung braucht es kein echtes Claude: Ein cmd-Tab wird mit `/claude/launch` und dem Hook `SessionStart` der Test-App zum Claude-Tab (Ablauf „Verbrauchsbalken prüfen“ in `docs/entwicklung.md`), die 300 Zeilen schreibt ein kleines Skript.
- Die Spielregeln aus [`README.md`](README.md) gelten, besonders diese: geerbte `THUB_*` entfernen, Testmodus (`THUB_TEST_HIDDEN=1` und `THUB_TEST_DATA_DIR`), keine Eingaben über den Desktop, ein zufälliger hoher Debug-Port.
- Nach der Umsetzung folgt das Review (`/code-review`, Stufe high). Die Befunde werden eingearbeitet und danach committet.
- Fundstellen:
  - Host und Ansicht: `TerminalPane` in `src/renderer/terminal/TerminalArea.tsx`, `TerminalView` in `src/renderer/terminal/TerminalView.ts` (`scrollback: 5000`, `fit`), `.terminal-host` in `src/renderer/styles/app.css`;
  - Art des Tabs: `TabKind` in `src/shared/types.ts`, gesetzt in `src/main/workspace/workspace.ts` (`kind: tab.claude ? 'claude' : 'terminal'`);
  - xterm.js: `node_modules/@xterm/xterm/src/browser/Viewport.ts` (Balken, Breite aus `overviewRuler.width` oder 14 px), `node_modules/@xterm/addon-fit/src/FitAddon.ts` (zieht dieselbe Breite ab).

## Hinweise aus der Umsetzung

- **Umgesetzt wie festgelegt:** `TerminalPane` bekommt `claude` (`tab.kind === 'claude'`), die Klassen setzt die reine Funktion `terminalHostClass` (`terminal-host`, `active`, `claude`). Die Ansicht bleibt beim Wechsel der Art dieselbe (`key` und Layout-Effekt hängen nur am Tab). Die Regel in `app.css` blendet `.xterm-scrollable-element > .scrollbar` aus; der `FitAddon` zieht die 14 px weiter ab.
- **Fernsteuerung (seit 0.10.0, im Ticket noch nicht bedacht):** Die Ansicht eines Tabs beim Gast (`RemoteTerminal`) ist ein eigenes xterm.js mit 1000 Zeilen Scrollback, und das Bild bringt den Verlauf mit. Gemessen mit zwei gekoppelten Test-Apps (Vermittler in `miniflare`): Ohne die Klasse zeigt sie bei einem Claude-Tab mit Verlauf denselben Balken (14 px, `display: block`) beim Überfahren und beim Scrollen. Entschieden: Die Regel gilt dort auch. `RemoteArea` reicht `claude` (`kind` des aktiven Tabs, das der Gast im Stand bekommt) an `RemoteTerminal` weiter, die Ansicht trägt `remote-terminal claude`, und dieselbe Regel in `app.css` nennt beide Selektoren. Sichtbar ist die Ansicht ohnehin nur mit dem Bild des aktiven Tabs. Der Gastgeber zeigt beim Zuschauen seine eigenen Ansichten (`TerminalPane`); für sie gilt die Klasse ohnehin.
- **Test:** `test/renderer/claudeScrollbar.test.ts`: `terminalHostClass` in allen vier Fällen; das Markup der Terminal-Fläche mit Claude-Tab, normalem Terminal und dem Aufgaben-Tab, je aktiv und verdeckt; das Markup der Fläche eines anderen Rechners mit Claude-Tab und normalem Terminal.
- **Geprüft in der Test-App über CDP** (zwei cmd-Tabs mit je 300 Zeilen ohne Vollbild, einer über `/claude/launch` und `SessionStart` zum Claude-Tab gemacht; der Aufgaben-Tab mit einem nachgemachten `claude.cmd`, das 300 Zeilen schreibt; Terminal 1165 px breit):
  - Claude-Tab und Claude im Aufgaben-Tab, hell und dunkel: Der Balken hat beim Überfahren (Mitte und rechter Rand) und beim Scrollen `display: none`, 0 px breit. Normales Terminal: `display: block`, Klasse `visible`, 14 px, hell und dunkel.
  - Scrollen, erste sichtbare Zeile vorher und nachher: drei Schritte Mausrad (je 100 px) hoch und runter 9 Zeilen im Claude-Tab wie im normalen Terminal. `Shift+Bild hoch` / `Shift+Bild runter` scrollen Zeilen − 1: 41 im Claude-Tab (42 Zeilen), 42 im normalen Terminal (43 Zeilen). Im selben Claude-Tab ohne die Klasse ebenfalls 9 und 41: Das Ausblenden ändert am Scrollen nichts.
  - Wechsel der Art: Tab mit Verlauf normal (Balken da) → Claude-Tab (Balken weg) → nach `/claude/exit` wieder normal (Balken da). Dasselbe `.xterm`-Element, die Spalten (1165 px Breite) bleiben. Danach stehen Inhalt und Zeilen genau wie vorher.
  - Fernsteuerung, beim Gast hell und dunkel: Claude-Tab ohne Balken, normales Terminal mit Balken (14 px); ohne die Klasse erscheint er auch beim Claude-Tab.
  - Bildschirmfotos des Claude-Tabs, des Aufgaben-Tabs und eines normalen Terminals, je hell und dunkel, dazu die Ansicht beim Gast; nicht im Repository.
- **Abweichung bei „Spalten und Zeilen bleiben gleich“:** Die Spalten bleiben, die Zeilen nicht ganz: Als Claude-Tab steht unter dem Terminal der Verbrauchsbalken (seit Ticket 54 in jedem Claude-Tab), und das Terminal hat eine Zeile weniger (43 → 42, 16 px); der Inhalt rückt um diese Zeile in den Verlauf und kommt nach dem Ende von Claude genau so zurück. Das kommt vom Verbrauchsbalken, nicht vom Scrollbalken: Im Claude-Tab mit und ohne die Klasse `claude` sind Breite, Höhe und Zeilen gleich (1165 × 672 px, 42 Zeilen). Am Verbrauchsbalken ändert dieses Ticket nichts.
- **Review:** `/code-review`, Stufe high, über die Commits des Tickets: keine Befunde.
