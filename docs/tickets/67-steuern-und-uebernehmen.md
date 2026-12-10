# 67 – Entfernten Rechner steuern und die Steuerung übernehmen

Status: `erledigt` (2026-12-10) · Typ: AFK
Blockiert durch: 61, 66
Herkunft: Spezifikation „Fernsteuerung zwischen Rechnern“ vom 2026-12-07.
Spezifikation: [fernsteuerung.md](../specs/fernsteuerung.md), User Stories 28, 41, 47 bis 49, 51 bis 54, 59, 60, 62 bis 64, 72 und 81; Abschnitte „Was der Gast bekommt und darf“ (Befehle), „Steuerung im Workspace-Kern“, „Verbindung“ (Quittungen, alte Eingaben), „Oberfläche“ (Zuschauen, Unterbrochen)

## Ziel

Mit dem Umschalten übernehme ich den entfernten Rechner: Ich tippe, beantworte Claudes Fragen und bediene die Tabs wie lokal, und die Terminals richten sich nach meinem Fenster. Die andere Seite schaut live zu und holt die Steuerung mit einem Klick zurück.

```
Zuhause, während das Notebook steuert:
┌──────────────────────────────────────────────────────────────────────────┐
│ ✳ projekt ●   build                                        ☑ 3   ☕  ⚙   │
├──────────────────────────────────────────────────────────────────────────┤
│ Wird von Notebook gesteuert                     [Steuerung zurückholen]  │
│ (Terminal in der Grösse des Notebooks, wenn nötig verkleinert)           │
└──────────────────────────────────────────────────────────────────────────┘
```

## Was gebaut wird

1. **Gast am Kern anmelden:** Die Gastgeber-Seite meldet jeden verbundenen Gast als Seite an (Ticket 61) und gibt seine Befehle mit Herkunft weiter. Der Kern entscheidet, was zählt.
   - Übernehmen: Umschalten auf den Rechner und „Steuerung übernehmen“; am eigenen Rechner „Steuerung zurückholen“. Ein Wiederverbinden übernimmt nicht.
   - Freigabe aus und Kopplung entfernt entziehen die Steuerung.
2. **Erlaubte Befehle eines Gasts**, als Aufzählung auf der Gastgeber-Seite:
   - alles zu Tabs und Gruppen samt Rückfrage vor dem Schliessen und Wiederöffnen; Eingabe, Grösse und Neustart einer Shell; Konto eines Tabs wechseln;
   - ohne Steuerung: übernehmen, zuletzt benutzte Ordner und geschlossene Tabs abfragen.
   - Jeder Wert wird geprüft wie Daten von aussen, auch das Ziel: nur Tabs und Gruppen, die der Gast bekommt. Alles andere bleibt ohne Wirkung.
   - Die Rückfrage vor dem Schliessen und das sofortige Umbenennen einer neuen Gruppe erscheinen nur auf der steuernden Seite.
3. **Grösse:** Der steuernde Gast schickt die gewünschte Grösse, wenn er einen Tab anzeigt und wenn sich seine Fläche ändert. Seine Ansicht ändert sie erst mit dem nummerierten Ereignis des Gastgebers, wie jede zuschauende.
   - Jede Seite meldet immer die Grösse, die in ihre eigene Fläche passt, auch beim Zuschauen und wenn sich dabei das Fenster ändert, nie die der angezeigten Ansicht. Heute meldet die Ansicht jede Änderung ihrer selbst; übernähme sie beim Zuschauen die Grösse des Gasts, merkte sich der Kern die falsche, und Zurückholen stellte nichts wieder her.
4. **Eingaben** laufen im Kern denselben Weg wie lokale, damit der Claude-Status daraus folgt (Antworten, Escape). Stücke bleiben einzeln, auch wenn die Übertragung sie bündelt.
5. **Quittungen und alte Eingaben:**
   - Der Gastgeber bestätigt jede Eingabe und jede Bildanforderung mit der nächsten Ausgabe, ohne Ausgabe gesammelt nach höchstens 1 Sekunde. Ist beim Gast etwas unbestätigt und kommt 5 Sekunden lang gar kein gültiges Paket, gilt die Sitzung als unterbrochen, und er baut eine neue auf.
   - Jedes Paket des Gasts nennt die Zeit, zu der es wirklich gesendet wurde, seit Beginn der Sitzung. War eine Eingabe mehr als 5 Sekunden länger unterwegs als das schnellste Paket der letzten zehn Minuten (ab dem Aufbau, jede Art zählt), beendet der Gastgeber die Sitzung. Alles Weitere aus ihr verfällt und wird nie bestätigt. Nie einzelne alte Tasten überspringen und spätere annehmen.
   - Inhalte über 64 KB gehen in mehreren Paketen. Eine Einfügung gibt der Gastgeber erst weiter, wenn sie vollständig da ist.
6. **Oberfläche, steuernd:** Beim entfernten Rechner gehen Tastatur, Maus, Einfügen von Text mit Bracketed Paste, Tab-Leiste mit Ziehen, Menüs, Kürzel und Palette wie lokal. „Ordner im Explorer öffnen“ fehlt. „Ordner wählen …“ für einen neuen Tab fehlt bis Ticket 68; die zuletzt benutzten Ordner sind da. Im Verbrauchsbalken fehlt „Konten verwalten …“. Die Schriftgrösse ist die eigene.
7. **Oberfläche, zuschauend** (beide Richtungen): Balken über dem Terminal mit Name und Knopf; Terminal in der geltenden Grösse, verkleinert wie in Ticket 66; scrollen, markieren und kopieren gehen. Tasten, Einfügen, Mausklicks fürs Programm und alles, was Tabs ändert, gehen nicht; ein Versuch lässt den Balken kurz aufleuchten. Aufgaben, Einstellungen und Wachhalten des eigenen Rechners bleiben bedienbar, auch der Aufgaben-Tab samt seinem Claude; dort steht kein Balken.
8. **Unterbrochen:** Eingaben werden verworfen, auch die gerade unterwegs waren, und nie nachgeschickt. Wer vor dem Abbruch steuerte, steuert danach weiter, ausser jemand hat übernommen.
9. **Vordergrund:** Der Gast meldet, ob sein Fenster im Vordergrund ist und diesen Rechner zeigt; daraus folgt „angeschaut“ (Ticket 61).
10. **Doku:** `docs/entwicklung.md` (Aufzählung der Befehle, Quittungen); `termhub-v2.md` verweist bei „Ansicht bereit“ und „angeschaut“ auf die Fernsteuerung.

## Akzeptanzkriterien

- [x] Tests mit zwei und drei Rechnern:
  - Umschalten übernimmt; Eingabe kommt in der richtigen Shell an; Zurückschalten behält die Steuerung; Zurückholen; dritter Rechner übernimmt; Wiederverbinden übernimmt nicht;
  - Grössen in jedem dieser Fälle; Fenster des Gastgebers beim Zuschauen ändern, dann zurückholen: die Grösse, die jetzt passt; Grössenwechsel des steuernden Gasts während laufender Ausgabe: gleicher Inhalt auf beiden Seiten;
  - neuer Tab, neuer Tab in einer Gruppe, Duplizieren, Wiederöffnen, pausierter Claude-Tab, Neustart einer beendeten Shell;
  - Abbruch zwischen Öffnen und Start, danach Verbinden bzw. Zurückholen;
  - Schliessen mit Rückfrage nur auf der steuernden Seite; letzter Tab geschlossen, THub läuft weiter;
  - Freigabe aus und Kopplung entfernt während des Steuerns;
  - Neustart des Gastgebers: eigener Rechner steuert.
- [x] Ein Test schickt als Gast jeden Befehl, den es gibt, mit und ohne Steuerung, mit eigenen, fremden und erratenen Kennungen (Aufgaben-Tab, geschlossener Tab), und vergleicht mit der Aufzählung. Kommt ein neuer Befehl dazu, schlägt er fehl, bis jemand entscheidet.
- [x] Verbindung, die verstummt, ohne sich zu schliessen: nach 5 Sekunden „unterbrochen“. Eine Störung von 3 Sekunden: Eingaben kommen an. Störungen von 6, 7, 10 und 20 Sekunden, nach denen die Pakete doch noch geliefert werden, während der Gast durchgehend tippt: In der Shell steht ein lückenloser Anfang des Getippten, nie ein Teil aus der Mitte oder vom Ende.
- [x] Uhren, die um 100 ppm auseinanderlaufen, über drei Tage: Keine frische Eingabe gilt als alt. Eine Verbindung mit 300 kbit/s: 1 MB einfügen bei laufender Ausgabe gelingt, ohne dass die Sitzung endet.
- [x] Claude-Status aus Eingaben des Gasts: Antwort auf eine Rückfrage, Escape, neuer Prompt, auch gebündelt mit anderen Stücken. „Fertig“ verschwindet, wenn der steuernde Gast den Tab im Vordergrund zeigt, und bleibt, wenn der zuschauende eigene Rechner ihn zeigt.
- [x] Markup: Balken beider Richtungen, Aufgaben-Tab ohne Balken, Menüs und Palette des entfernten Rechners ohne die fehlenden Einträge.
- [x] Zwei Test-Apps über CDP: tippen in cmd, nachgemachtes Claude mit Rückfrage beantworten, Tabs öffnen, gruppieren, schliessen; Zurückholen und Übernehmen mehrmals; Fenster verschieden gross; danach haben beide denselben Inhalt. Bildschirmfotos beider Seiten.
- [x] Ohne Fernsteuerung ändert sich nichts: Alle bisherigen Tests laufen unverändert.
- [ ] Typecheck, `npm test`, `npm run test:shells` und der Build sind grün. Typecheck, `npm test`, `npm run test:relay` und Build ja; in `npm run test:shells` scheitern dieselben Fälle wie vor diesem Ticket (siehe „Hinweise aus der Umsetzung“).

## Abnahme von Hand

Mit zwei echten Rechnern in Ticket 72.

## Hinweise

- **Ausserhalb dieses Tickets:** Einfügen in PowerShell, Rechtsklick und Links bei eingeschalteter Maus, Ordner eingeben, `localhost` (68); Hinweise beim Gast (69); Wachhalten (70); Bündeln, Mausbewegungen, Rückstau (71).
- **Bis Ticket 68** an einem entfernten Tab ohne Wirkung lassen, statt das Falsche zu tun: `Ctrl+V` in PowerShell ohne Bracketed Paste und, bei eingeschalteter Maus, Rechtsklick und `Ctrl` + Klick auf einen Link. Das Programm griffe sonst zur Zwischenablage und zum Browser des Gastgebers.
- Fundstellen: Verteilen der Befehle `handleCommand` in `src/main/main.ts`; `WorkspaceCommand` in `src/shared/types.ts`; `classifyInput` in `src/main/workspace/tabStatus.ts` und `takeInput` im Workspace-Kern; Tasten `src/renderer/terminal/clipboardKeys.ts`, `mouse.ts`; `src/renderer/tabs/tabMenu.tsx`, `newTabMenu.tsx`; `src/renderer/usage/UsageBar.tsx`.

## Hinweise aus der Umsetzung

- **Aufbau** (Einzelheiten in `docs/entwicklung.md`, „Seiten und Steuerung“, „Fernsteuerung“ → „Gastgeber- und Gast-Seite“ und „Renderer“ → „Steuern und Zuschauen“):
  - Hauptprozess ohne Electron: `src/main/remote/guestCommands.ts` (die Aufzählung `GUEST_COMMANDS` mit Prüfung jedes Werts und Ziels), `freshness.ts` (Laufzeiten, Frist beim Gast, Teilen grosser Eingaben), dazu `hostSide.ts` (Gast als Seite am Kern, `GUEST_MESSAGES`, Quittungen, alte Eingaben, Eingaben in Teilen, Abfragen, Entziehen), `guestSide.ts` (Befehle, Quittungen, Frist, Fenster, Abfragen), `machines.ts` (`endGuestSession`, `restartHostSession`, `bye` „stale“), `remoteSides.ts`.
  - Kern: Ereignis `resize` an eine Ansicht des eigenen Rechners, die mit `follows` bereit gemeldet hat; `takeControl` als Befehl (am eigenen Rechner „Zurückholen“). Sonst unverändert.
  - Oberfläche: `remote/ControlBar.tsx` und `remote/controlText.ts` (Balken, Aufleuchten), `TerminalView` (folgen, melden, verkleinern, nichts ans Programm), `TerminalArea` (Balken, nie im Aufgaben-Tab), `RemoteTerminal` (Eingaben, Messer der Grösse, Kopieren und Einfügen, was bis Ticket 68 nichts bewirkt), `RemoteArea`, `App.tsx` (Übernehmen beim Umschalten, Zuschauen in beiden Richtungen, Rückfrage und Umbenennen beim entfernten Rechner), `TabBar` (`canActivate`, Aufleuchten), `commands.ts` (`navigates`, `terminalHandle`), `UsageBar`/`accountBar.ts` (ohne „Konten verwalten …“), Kanäle `computer:command`, `computer:recent-dirs`, `computer:closed-tabs`.
- **Entscheidungen, die das Ticket offenliess:**
  - **Quittung:** Die Gastgeber-Seite hängt `ack` an die nächste Nachricht an den Gast, welche es auch ist (Stand, Bild, Ausgabe, Antwort); ohne eine schickt sie nach 1 Sekunde `{ type: 'ack' }`. Nummern bekommen Eingaben, Befehle und Bildanforderungen (`watch` mit Tab), nicht `window`, „kein Tab“ und Abfragen (die bekommen ihre Antwort).
  - **Was als Eingabe zu alt sein kann:** Eingaben und jeder Befehl, der die Tabs ändert, auch Übernehmen; nicht `viewReady` und `resizeTab`. Ein Befehl, der zwanzig Sekunden unterwegs war, ist so überraschend wie eine Taste. Nennt eine solche Nachricht keine brauchbare Zeit, gilt sie als zu alt: Sie zu übergehen hiesse, eine einzelne Taste zu überspringen.
  - **Nach zehn Minuten ohne Paket** gilt die eben angekommene Nachricht selbst als die schnellste. Eine Eingabe danach ist nie zu alt; was aus derselben Störung nachkommt, war kürzer unterwegs als sie. Die Störungstests tippen deshalb vor der Störung schon.
  - **Grosse Eingaben:** in Teilen zu höchstens 64 KB, als JSON gezählt (`splitInput`); der Gast schickt den nächsten Teil erst nach der Quittung des vorigen, und die Gastgeber-Seite bestätigt jeden Teil ausser dem letzten sofort. So nennt jeder Teil die Zeit, zu der er wirklich losging; bei 300 kbit/s braucht einer rund 1,8 Sekunden. Was der Gast danach schickt, wartet hinter den Teilen. Grenzen beim Gastgeber: 1024 Teile, 16 Mi Zeichen.
  - **Grösse am zuschauenden eigenen Rechner:** Die Ansicht sagt mit `follows` in `viewReady`, dass sie der Grösse eines Gasts folgt; nur dann bekommt sie `resize`. Ohne diese Angabe blieben die Folgen der Ereignisse, die die Tests aus Ticket 61 genau vergleichen, nicht gleich (ein vom Gast gestarteter Tab bekäme zusätzlich `resize`). Welche Ansicht folgt, erfährt sie aus dem Ereignis `control` in `deliverToTerminals`, also vor dem `resize`, das der Wechsel auslöst; ein `resize` der eigenen, steuernden Seite gibt es nicht.
  - **Messen beim Gast:** Was in die Fläche passt, misst ein unsichtbares xterm.js neben der Ansicht (`.remote-sizer`), nie die angezeigte Ansicht; so geht es auch für einen Tab ohne Bild (die Shell startet erst mit diesem „bereit“). Gemeldet wird immer als `viewReady`, auch beim Zuschauen; der Kern merkt es sich und wendet es an, wenn dieser Rechner übernimmt.
  - **Rückfrage und neue Gruppe** schickt die Gastgeber-Seite nach einem frischen Stand, damit der Gast die genannten Tabs und Gruppen schon kennt; die Gast-Seite nimmt sie nur dann an.
  - **Entziehen:** Die Gastgeber-Seite prüft bei jeder Änderung der Ansicht der Fernsteuerung und bei jedem Ende einer Sitzung, ob der steuernde Gast noch darf (Freigabe an, in „Dürfen diesen Rechner steuern“); auch einer, der gerade nicht verbunden ist, verliert die Steuerung.
  - **Am zuschauenden eigenen Rechner** bleiben der Aufgaben-Tab und der Weg zurück zum gemeinsamen Tab wählbar (Klick und Kürzel, Ticket 61); der Verbrauchsbalken des Aufgaben-Tabs bleibt bedienbar. Die gesperrten Knöpfe `+` und Pfeil leuchten nicht auf (gesperrte Knöpfe melden keinen Klick).
  - `RemoteComputerEntry.controlling` sagt der Oberfläche, ob dieser Rechner den angezeigten steuert (verglichen mit der eigenen Kennung); `GuestSide.input` schickt mehrere Stücke in einer Nachricht, für die Tests und für das Bündeln in Ticket 71.
  - **Zurückholen** kann zwei Grössenwechsel ergeben: zuerst die gemerkte (mit Balken), dann, ohne den Balken, die etwas grössere Fläche.
- **Abweichungen:** keine vom Ticket. Kein bestehender Test ist geändert; erweitert sind die Gerüste (`Strand.bandwidth`, Option `driftPpm`, `XtermRenderer.show` mit `follows`, `XtermView.report`). `HostSideDeps.workspace` nimmt die Teile fürs Steuern freiwillig, damit die Tests der Gastgeber-Seite aus Ticket 65 und 66 unverändert laufen.
- **Bekannte Grenze** (behoben in der Nacharbeit, Befund 5): Die Laufzeiten rechneten mit der Uhr des Kerns (`Date.now()`); eine korrigierte Uhrzeit konnte eine Sitzung beenden.
- **Tests:** neu `test/remote/guestCommands.test.ts` (60: jede Art von `WorkspaceCommand` entschieden, beim Typecheck über `DECISIONS` und beim Lauf mit types.ts verglichen; jeder Befehl mit und ohne Steuerung, mit eigenen, fremden und erratenen Kennungen; Eingaben in Teilen, Fenster, Abfragen, Unbekanntes), `test/remote/steering.test.ts` (24, zwei und drei Rechner, Störungen, 100 ppm über drei Tage, 300 kbit/s, Claude-Status, „angeschaut“, Grössenwechsel mit echtem xterm.js), `test/remote/freshness.test.ts` (10), `test/renderer/steering.test.ts` (8, Markup und Kürzel). Mit absichtlich eingebauten Fehlern geprüft: Ziele nicht geprüft (11 Tests scheitern), alte Eingaben nur übergangen statt die Sitzung zu beenden (die Störungen von 6, 7, 10 und 20 Sekunden scheitern). `npm test`: 137 Dateien, 3267 Tests; Typecheck, `npm run test:relay` (38) und `npm run build` grün.
- **`npm run test:shells`** (596 Tests, unter Last 852 s): 6 scheitern, alle aus der Familie aus Ticket 61 („meldet exit auch nach Ctrl+C“ in cmd, gitbash und powershell; „claude macht den Tab zum Claude-Tab … das Ende macht ihn wieder normal“ in cmd, gitbash und pwsh). Einzeln wiederholt bleiben davon vier (Ctrl+C in gitbash, „das Ende“ in cmd, gitbash und pwsh). Dieselben Fälle auf dem Stand vor dem Ticket (`0f00633`, mit `git archive` entpackt) scheitern ebenso: Ctrl+C in cmd, „das Ende“ in cmd, gitbash und pwsh. Welche Shell es trifft, wechselt von Lauf zu Lauf; das Ticket ändert an Shells, Starter und diesen Abläufen nichts.
- **Zwei Test-Apps über CDP gegen `relay:dev`** (`THUB_TEST_HIDDEN=1`, eigene Datenordner im Temp-Ordner mit `defaultShellId: "cmd"` und `defaultCwd: "C:\\"`, Debug-Ports von Windows vergeben, `--disable-features=CalculateNativeWinOcclusion`, das nachgemachte `claude` vorne im PATH, der Ordner des echten heraus; gekoppelt über die Kanäle), 26 Prüfungen, alle gut:
  - `Ctrl+Shift+R` beim Notebook übernimmt; Zuhause zeigt „Wird von Notebook gesteuert“ mit „Steuerung zurückholen“, das Notebook keinen Balken. `echo` im cmd-Tab vom Notebook kommt in der Shell von Zuhause an, beide zeigen dieselben 43 Zeilen; Tippen bei Zuhause bewirkt nichts.
  - Ein Claude-Tab bei Zuhause (`/claude/launch` und Hooks bis „wartet“): Das Notebook wählt ihn in seiner Leiste und tippt `1`, Zuhause zeigt „arbeitet“.
  - `Ctrl+Shift+T` öffnet einen Tab, Rechtsklick zeigt das Menü ohne „Ordner im Explorer öffnen“, „Neue Gruppe“ geht nur beim Notebook ins Umbenennen, „Kunde“ kommt bei Zuhause an, `Ctrl+Shift+W` schliesst.
  - Dreimal Zurückholen (Balken beim Notebook „Zuhause steuert“ mit „Steuerung übernehmen“, Zuhause tippt, beide gleich) und Übernehmen mit drei Fenstergrössen des Notebooks: `mode con` zeigt 115×34, 164×48 und 91×26, so viele Zeilen wie die Ansicht des Notebooks; beide zeigen dasselbe, bei Zuhause in der Grösse des Notebooks, verkleinert, wenn nötig. Am Schluss zurückgeholt: wieder 43 Zeilen auf beiden Seiten, beim Notebook verkleinert.
  - Bildschirmfotos beider Seiten (zuschauend, steuernd, verkleinert, zurückgeholt; Ordner `C:\`, keine Pfade mit Benutzernamen), nicht eingecheckt.
  - Gefunden dabei: Der unsichtbare Messer lag zuerst in der Fläche der Ansicht, und Fokus und Auswahl fanden ihn vor dem eigentlichen Terminal; jetzt liegt er daneben.
- **Für die nächsten Tickets:** 68 ersetzt, was hier nichts bewirkt (`onKey` und `onMouse` in `RemoteTerminal.tsx`). 71 bündelt Eingaben über `GuestSide.input` und lässt Mausbewegungen ohne Quittung (`numbered` in `guestSide.ts`). Die Gastgeber-Seite schickt den Stand weiter ganz.

### Nacharbeit nach dem Review (2026-12-10)

Das Review (`/code-review`, Stufe high) fand sieben Befunde; alle sind berechtigt und eingearbeitet. Jeder neue Test in `test/remote/steering.test.ts` („Nacharbeit nach dem Review“) scheitert, wenn man die Korrektur zurücknimmt (geprüft für die Befunde 1, 2, 4, 5 und 6).

1. **Neuer Name des Gasts setzte sein Fenster zurück:** Die Gastgeber-Seite meldete den Gast mit `connectGuest` neu an, und der Kern vergass Vordergrund und „zeigt diesen Rechner“; der Gast meldet sie nicht von selbst neu. Jetzt ändert `renameGuest` im Kern nur den Namen (mit `control`, wenn er steuert). Test: Das Notebook heisst während des Steuerns „Laptop“, ein Claude-Tab, den es zeigt, wird fertig und bleibt angeschaut.
2. **Umschalten vor der Sitzung übernahm nicht:** `takeControl` ging nur, wenn die Sitzung schon stand. Jetzt merkt sich die Gast-Seite den Wunsch (`pendingTake`) und schickt `takeControl`, sobald die Sitzung steht, der Stand da ist und das Fenster den Rechner noch zeigt; zeigt es inzwischen einen anderen, verfällt der Wunsch. Ein späteres Wiederverbinden übernimmt nicht. Test mit beiden Fällen.
3. **Grösse nach dem Zurückgehaltenen:** Beim „bereit“ einer folgenden Ansicht kam die geltende Grösse erst nach dem, was der Kern für sie zurückgehalten hatte. Jetzt kommt sie davor; die zurückgehaltenen Grössen folgen an ihrer Stelle. Test: zwei Grössen des Gasts mit Ausgabe dazwischen, die Ansicht wird danach bereit; zuerst die geltende Grösse, dann alles in seiner Reihenfolge.
4. **Zu grosse Einfügung blockierte die Eingaben:** Die Grenzen (1024 Teile, 16 Mi Zeichen) stehen jetzt an einer Stelle (`src/shared/remoteInput.ts`, `inputFits`) und gelten beim Gast: Was der Gastgeber abwiese, geht nicht hinaus, und die Ansicht sagt „Der Text ist zu gross, um ihn auf Zuhause einzufügen.“ Weist der Gastgeber einen Teil doch ab (aus der Reihe, zu gross, der Tab ist weg), sagt er es sofort (`refused`), und der Gast verwirft den Rest, bevor die Quittung den nächsten Teil losschickt. Tests: zu viele Zeichen und zu viele Teile gehen nicht hinaus, eine Taste danach kommt sofort; eine Einfügung in einen Tab, der unterwegs geschlossen wird, hört nach höchstens einem weiteren Teil auf.
5. **Dauern mit der Wanduhr:** Sendezeiten, Laufzeiten, die Frist bis „unterbrochen“ und die Abstände der Gastgeber-Seite messen jetzt mit einer monotonen Uhr (`elapsed`, in main.ts `performance.now()`); Zeitgeber bleiben bei `Clock`. Das Gerüst gibt den Seiten wie main.ts eine eigene monotone Uhr (mit `driftPpm`) und eine Wanduhr, die sich verstellen lässt (`wallOffset`). Test: Die Wanduhren springen während des Tippens um +10, −10 und −20 Sekunden; alles kommt an, keine Sitzung endet, nichts gilt als unterbrochen.
6. **„bereit“ bemass die Shell jedes Mal neu:** `viewReady` der steuernden Seite ruft `terminal.resize` nur noch bei einer anderen Grösse. Test: fünfmal dieselbe Grösse ändert nichts, eine andere einmal.
7. **Ein neues Bild nahm Dialogen den Fokus:** Die Ansicht eines entfernten Tabs holt ihn nur noch, wenn ihn die vorige hatte oder er auf der Seite selbst bzw. in der Fläche des Rechners steht; eine offene Rückfrage behält ihn. Ohne Test (braucht ein Fenster).

Danach grün: Typecheck, `npm test` (137 Dateien, 3274 Tests), `npm run test:relay` (38) und `npm run build`. Die Shell-Tests sind nicht neu gelaufen: Der Weg der Eingaben in die Shell ist unverändert; geändert ist nur, dass ein „bereit“ mit derselben Grösse die Shell nicht mehr neu bemisst.
