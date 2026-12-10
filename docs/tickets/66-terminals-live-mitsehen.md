# 66 – Terminals eines entfernten Rechners live mitsehen

Status: `erledigt` · Typ: AFK
Blockiert durch: 65
Herkunft: Spezifikation „Fernsteuerung zwischen Rechnern“ vom 2026-12-07.
Spezifikation: [fernsteuerung.md](../specs/fernsteuerung.md), User Stories 50, 60, 61, 65, 71 und 73; Abschnitte „Spiegel und Bild“, „Übertragung und Limit“ (Bündeln), „Oberfläche“ (Zuschauen), „Verbindung“ (im Hintergrund)

## Ziel

Schalte ich auf den entfernten Rechner um, sehe ich den Inhalt seines aktiven Tabs und jede weitere Ausgabe live, auch Claude im Vollbild und auch, wenn der andere Rechner gesperrt oder sein Fenster minimiert ist. Wechselt dort der Tab, wechselt er auch bei mir. Bedienen kommt mit Ticket 67.

## Was gebaut wird

1. **Ausgabe nummerieren:** Der Workspace-Kern nummeriert die Ausgabe jedes Tabs fortlaufend, zusammen mit allem, was das Bild sonst ändert: neue Grösse, Neustart der Shell und was THub selbst ins Terminal schreibt.
2. **Gemeinsame Texte:** Was THub selbst schreibt (wiederhergestellter Verlauf mit Trennlinie, Hinweise, „Prozess beendet …“, leerer Bereich vor dem Start), entsteht an einer gemeinsamen Stelle für Oberfläche und Spiegel.
3. **Spiegel** (ohne Electron, `@xterm/headless` mit `allowProposedApi: true`): pro laufender Shell einer, solange die Freigabe an ist, mit 1000 Zeilen Scrollback und derselben Angabe `windowsPty` wie die Ansicht. `@xterm/xterm` und `@xterm/headless` stehen in `package.json` auf genau einer Version. Der Aufgaben-Tab hat nie einen.
   - Er entsteht vor dem Startauftrag und bekommt Ausgabe und Grössen in der Reihenfolge ihrer Nummern. Eine neue Grösse gilt erst, wenn alle frühere Ausgabe verarbeitet ist (`write('', …)`); xterm.js zöge sie sonst vor.
   - **Flusskontrolle:** Er schreibt in Stücken bis 64 KB mit Rückruf und hält höchstens 1 MB bei xterm.js, den Rest in einer eigenen Liste. Wächst sie über 8 MB, verwirft er sie und beginnt mit einem neuen Terminal; Gäste, die den Tab zeigen, bekommen ein neues Bild. So erreicht xterm.js seine Grenze von 50 MB nie (dort wirft es und verarbeitet das Angenommene trotzdem noch sekundenlang), und die Shell und ihr Datenweg merken nichts.
   - Freigabe ein bei laufenden Shells: Die Oberfläche liefert je Tab den ganzen Stand samt Vollbild-Puffer und Modi mit der Nummer der letzten enthaltenen Ausgabe. Den Stand schreibt der eigene Serialisierer (Punkt 5) aus dem Terminal der Oberfläche. Bis dahin hält der Kern die Ausgabe für den Spiegel zurück. Für diese Abfrage löst der Hauptprozess die Bremse der Oberfläche (`setBackgroundThrottling(false)`) höchstens 5 Sekunden lang und setzt sie danach wieder; solange übergeht der Kern ihre Meldung `windowVisible`. Antwortet sie trotzdem nicht, beginnt der Spiegel leer und füllt sich mit der weiteren Ausgabe.
   - Freigabe aus oder Shell beendet und Tab geschlossen: Spiegel weg. Endet nur die Shell, bleibt er, damit „Prozess beendet …“ zu sehen ist.
   - Ein pausierter Claude-Tab und ein Tab, dessen Shell noch nicht lief, haben keinen; der Gast zeigt dafür „pausiert“ bzw. eine leere Fläche.
   - **Verlauf:** Solange ein Tab einen Spiegel hat, liefert der Spiegel den Verlauf zum Sichern (letzte 1000 Zeilen des normalen Puffers, wie heute die Oberfläche), regelmässig und beim Schliessen; sonst wie heute die Oberfläche.
4. **Antworten an Programme:** Solange ein Tab einen Spiegel hat, beantwortet allein der Spiegel die Anfragen von Programmen, auch DA1 der ConPTY beim Start; dazu Farben über eigene OSC-Handler. Die Ansicht des eigenen Rechners unterdrückt ihre Antworten so lange, mit den Handlern aus der Tabelle der Anfragen in [docs/spikes/fernsteuerung.md](../spikes/fernsteuerung.md). Die Antworten gehen an die Shell, ohne dem Kern als Eingabe zu gelten.
   - Der Übergang beim Ein- und Ausschalten der Freigabe ist an die Nummer der Ausgabe gebunden: Anfragen bis dahin beantwortet die eine Stelle, danach die andere.
   - Die Terminal-Farben für Antworten stehen an einer Stelle, die Hauptprozess und Oberfläche lesen, für beide Designs; ein Test hält sie mit den Design-Variablen gleich.
5. **Bild** mit einem **eigenen Serialisierer**, abgeleitet vom `StringSerializeHandler` in `@xterm/addon-serialize` (MIT, Herkunft im Kopf der Datei nennen): normaler Puffer mit höchstens 1000 Zeilen Scrollback, Vollbild-Puffer, Modi und alle Ergänzungen aus der Tabelle „Eigenschaft, im Serialisierer, wie ergänzt“ in [docs/spikes/fernsteuerung.md](../spikes/fernsteuerung.md); dazu Spalten, Zeilen und die Nummer der letzten enthaltenen Ausgabe.
   - Anders als der von xterm.js schreibt er OSC-8-Links als Links (ohne sie zu unterstreichen), Unterstreichungsart und -farbe, rechnet überall mit den Spalten des Terminals und setzt vor und nach `?1049h` die richtige Farbe.
   - Was die öffentliche Schnittstelle nicht zeigt (Scrollbereich, gespeicherter Cursor, SO/SI, Tabstopps, Origin-Modus, Mauskodierung, versteckter Cursor, Cursorform), liest er aus dem Terminal, auch aus internen Feldern, statt es mitzuverfolgen. Ein Test prüft, dass es die benutzten internen Felder gibt, und scheitert bei einem Update von xterm.js laut.
   - Eine angefangene Escape-Sequenz und ein hohes UTF-16-Surrogat am Ende der Ausgabe hängt er roh an. Vorlage: `incompleteTail()` in `spikes/fernsteuerung/bild/lib.mjs` samt Fällen; Steuerzeichen, die xterm.js mitten in ESC oder CSI schon ausgeführt hat, gehören nicht in den Rest. Ein Bild entsteht erst, wenn der Spiegel alle bisherige Ausgabe verarbeitet hat.
6. **Übertragung:** Ein Gast meldet, welchen Tab er sichtbar zeigt. Er bekommt dafür ein neues Bild und danach alles ab der nächsten Nummer, gebündelt höchstens alle 250 ms. Für andere Tabs, bei minimiertem oder verdecktem Fenster und wenn der Gast einen anderen Rechner zeigt, bekommt er nichts. Eine Anfrage mit der Kennung des Aufgaben-Tabs oder eines unbekannten Tabs bleibt ohne Antwort. Feinheiten (Echo, Sparstufe, Rückstau, Komprimieren) bringt Ticket 71.
7. **Ansicht beim Gast:** höchstens eine pro entferntem Rechner, für den angezeigten Tab, jedes Mal neu aus dem Bild.
   - Sie setzt Spalten und Zeilen des Bilds, bevor sie es schreibt, und ändert sie danach an derselben Stelle der Ausgabe wie der Gastgeber (`write('', …)`). Passt sie nicht in die Fläche, wird sie verkleinert, nie vergrössert; sonst steht sie oben links.
   - Sie schickt nichts: keine Tasten, keine Grösse, keine Antworten auf Anfragen von Programmen. Auch die Fokusmeldung, die xterm.js beim Einschalten von `?1004` aus dem Bild von selbst auslöst, verwirft sie; später zählen nur echte Wechsel.
   - Scrollen, Markieren und Kopieren in die eigene Zwischenablage gehen.
   - Design und Schrift kommen vom eigenen Rechner.
8. **Unterbrochen:** Das letzte Bild bleibt blass stehen; nach dem Verbinden kommt ein neues.
9. **Doku:** `docs/entwicklung.md` (Spiegel, Bild, Nummern).

## Akzeptanzkriterien

- [x] Tests mit zwei Rechnern und echtem Spiegel; verglichen wird der Inhalt zweier xterm.js (Zellen mit Farben, Cursor, Modi, aktiver Puffer, Scrollback), nicht die Zeichenkette:
  - Bild mitten in der Ausgabe, auch mitten in einer Escape-Sequenz (CSI, OSC, DCS, auch mit Steuerzeichen darin) und mitten in einem Zeichen aus zwei UTF-16-Teilen, danach weitere Ausgabe: gleicher Inhalt wie beim Gastgeber, nichts doppelt, nichts fehlt;
  - normaler Puffer mit mehr als 1000 Zeilen, Vollbild-Puffer, Mausmeldung mit Kodierung, versteckter Cursor, OSC-8-Links (auch ein offener), Unterstreichungsart, Farbe nach dem Ende eines Vollbildprogramms, Vollbild-Puffer nach dem Verkleinern und jede weitere Zeile der Tabelle; dazu die Aufnahmen aus `spikes/fernsteuerung/samples/`;
  - nach einem Bild von Claude im Vollbild schickt die Ansicht beim Gast Klicks als SGR-Mausmeldungen über `onData`;
  - Grössenwechsel während der Ausgabe;
  - wiederhergestellter Verlauf, Hinweis im Terminal, Ende und Neustart der Shell;
  - Freigabe bei laufenden Shells eingeschaltet, mit und ohne Antwort der Oberfläche;
  - die Oberfläche des Gastgebers antwortet nie (nachgemachter Renderer, nicht minimiert): Das Bild stimmt trotzdem;
  - der Verlauf zum Sichern kommt mit Freigabe aus dem Spiegel, auch wenn die Oberfläche nicht antwortet;
  - Tabwechsel beim Gastgeber wechselt beim Gast; Zurückwechseln holt ein neues Bild;
  - zwei Gäste gleichzeitig;
  - keine Ausgabe für unsichtbare Tabs, bei verdecktem Fenster und beim Anzeigen eines anderen Rechners;
  - Abbruch während der Ausgabe.
- [x] Ein Programm stellt jede Anfrage aus der Liste von Ticket 59: Die Shell bekommt genau eine Antwort, ohne Freigabe, mit Freigabe ohne Gast, mit zuschauendem Gast, für einen Tab, den niemand zeigt, und wenn die Freigabe genau dazwischen ein- oder ausgeht. Ein Tab startet mit Freigabe nicht langsamer als ohne.
- [x] Mehr Ausgabe, als der Spiegel verarbeiten kann (100 MB auf einmal): xterm.js wirft nie, der Speicher bleibt unter rund 15 MB pro Spiegel, die Shell läuft weiter, danach stimmt das Bild wieder.
- [x] Ein Test prüft die internen Felder von xterm.js, die der Serialisierer liest.
- [x] Ein Gast bekommt mit der Kennung des Aufgaben-Tabs weder Bild noch Ausgabe.
- [x] Ohne Freigabe entsteht kein Spiegel (Test), und `@xterm/headless` wird erst beim ersten gebraucht geladen.
- [x] Reine Tests der Skalierung: passt, zu breit, zu hoch, beides.
- [x] Zwei Test-Apps über CDP: cmd mit laufender Ausgabe, ein Vollbildprogramm und das nachgemachte Claude; Fenster des Gastgebers minimiert; Kopieren beim Gast; Bildschirmfotos beider Seiten nebeneinander, hell und dunkel.
- [x] Das ungepackte Paket startet und enthält `@xterm/headless`.
- [x] Die bisherigen Tests laufen weiter, auch Verlauf und Wiederherstellen. Typecheck, `npm test` und der Build sind grün.

## Abnahme von Hand

Mit zwei echten Rechnern in Ticket 72.

## Hinweise

- **Ausserhalb dieses Tickets:** Eingaben und Balken mit „Steuerung übernehmen“ (67).
- Warum der Spiegel auch antwortet, wenn der eigene Rechner steuert: Die Oberfläche liest verzögert, bei minimiertem Fenster sehr. Verteilte man die Antworten nach der steuernden Seite, beantwortete sie beim Wechsel Anfragen doppelt oder gar nicht, und eine doppelte Antwort landet als Text im Programm.
- Die Befunde aus Ticket 59 ([Spike](../spikes/fernsteuerung.md)) gelten vor diesem Text; Vorlagen für Ergänzungen, Rest, Antworten und Farben in `spikes/fernsteuerung/bild/lib.mjs`.
- **Nachmessen:** Bei einer minimierten Test-App kam die Ausgabe einer Shell im Spike 7- bis 9-mal langsamer im Hauptprozess an als sichtbar, bei anderen nicht. In der Prüfung mit zwei Test-Apps die Ausgabe bei minimiertem Gastgeber mit der sichtbaren vergleichen und das Ergebnis in den Hinweisen aus der Umsetzung festhalten.
- Die Oberfläche ist bei minimiertem Fenster und gesperrtem Bildschirm stark gebremst. Das Bremsen nicht dauerhaft mit `setBackgroundThrottling(false)` abschalten (nur kurz wie in Punkt 3): Die Seite meldete sich dann immer als sichtbar, und die Countdowns der Hinweise (Ticket 33) liefen falsch.
- VS Code löst dieselbe Aufgabe für Terminals, die ein Neuladen des Fensters überstehen, ebenfalls mit `@xterm/headless` und dem Serialisierer im Hintergrundprozess.
- Fundstellen: `startShell`, `viewReady`, `resizeTab` im Workspace-Kern; `src/renderer/terminal/TerminalView.ts`, `history.ts` (`startArea`, `restoredHistory`, `noticeBeforeStart`), `TerminalArea.tsx`; `src/renderer/useWorkspace.ts`; Farben `terminalTheme` in `src/renderer/theme.ts`, Vorbild für den Abgleich mit den Design-Variablen `test/main/theme.test.ts`; Tests `test/renderer/history.test.ts`, `test/workspace/history.test.ts`.

## Hinweise aus der Umsetzung

- **Aufbau** (Einzelheiten in `docs/entwicklung.md`, „Fernsteuerung“ → „Spiegel, Bild und Nummern“ und „Renderer“ → „Ansicht eines entfernten Terminals“):
  - Gemeinsam für Oberfläche und Hauptprozess unter `src/shared/`: `terminalSerializer.ts` (eigener Serialisierer, abgeleitet vom `StringSerializeHandler` in `@xterm/addon-serialize`, MIT, Herkunft und Lizenz im Kopf), `terminalTail.ts` (angefangener Rest, fortlaufend als `TailTracker`), `terminalAnswers.ts` (Antworten unterdrücken, Farben nennen), `terminalColors.ts` (Terminal-Farben beider Designs), `terminalText.ts` (was THub selbst ins Terminal schreibt, vorher in `history.ts`, das sie weiter anbietet), `terminalImage.ts` (Bild und Stücke danach, Lesen von aussen).
  - Spiegel ohne Electron unter `src/main/mirror/`: `mirror.ts` (ein Spiegel mit Flusskontrolle), `mirrors.ts` (`MirrorHub`, Port `TerminalMirrors` des Kerns, `watch` für die Gastgeber-Seite), `headless.ts` (lädt `@xterm/headless` und den Serialisierer erst beim ersten Spiegel). build.mjs bündelt beide nicht in main.js; sie kommen aus node_modules ins Paket.
  - Kern: `seq` je Tab, `setSize`, `terminalEvent`, `ensureMirror`, `mirrorTerminals`, `mirrorState`, Verlauf über `historyFromMirror`; Port Fenster mit `releaseThrottle`. Gastgeber-Seite mit `watch`, `image`, `stream`; Gast-Seite mit `setShown`. Oberfläche: `RemoteTerminal.tsx`, `guestScreen.ts` (ohne DOM), `RemoteArea.tsx`, `TerminalView.ts`, `App.tsx`.
- **Entscheidungen, die das Ticket offenliess:**
  - **Nummern:** Jedes Stück, das das Bild ändert, bekommt eine Nummer, auch die Grösse aus „Ansicht bereit“ vor dem ersten Start. Das Ereignis `mirror` (wer antwortet) hat keine eigene Nummer; es nennt die letzte davor und steht in der Folge der Ereignisse an seiner Stelle.
  - **Neustart:** Den leeren Bereich vor dem Neustart schrieb bisher die Oberfläche selbst beim ersten Tastendruck. Jetzt schickt ihn der Kern als nummeriertes Ereignis `restart` vor dem Startauftrag, damit Spiegel und Ansicht ihn an derselben Stelle haben.
  - **Freigabe bei laufenden Shells** gilt auch für beendete Shells (sie liefen): Ihr Spiegel zeigt „Prozess beendet …“ wie die Ansicht. Ein pausierter Claude-Tab und ein Tab, dessen Shell noch nicht lief, bekommen ihren mit dem Start.
  - **Überlauf:** Das alte Terminal verarbeitet noch zu Ende, was es angenommen hat (höchstens 1 MB), erst dann kommt ein neues; wer zuschaut, bekommt einmal Bescheid. Die erste Fassung ersetzte es sofort; dann hielten bei 100 MB auf einmal ein Dutzend verworfener Terminals ihre angenommene Ausgabe noch fest (gemessen 22 MB statt unter 15).
  - **Zu grosses Bild:** Als JSON wird jedes Steuerzeichen sechs Zeichen lang; ein sehr farbiges Bild aus 1000 Zeilen kann grösser sein als ein Paket (4 MiB). Geht ein Bild nicht durch, kommt das nächste mit 200 Zeilen Scrollback, danach nur mit dem sichtbaren Bereich. Aufgelaufene Ausgabe für einen Gast höchstens 512 KB, dann ein neues Bild. Komprimieren und Rückstau regelt Ticket 71.
  - **Lückenlos beim Gast:** Die Gast-Seite nimmt Stücke nur ab der Nummer des Bilds und ohne Lücke; fehlt eine, meldet sie den Tab noch einmal und bekommt ein neues Bild.
  - **Verkleinern** über die Schriftgrösse (halbe Pixel, nicht unter 6 px), nicht über eine CSS-Transformation: So rechnen Markieren und später die Maus mit den richtigen Zellen.
  - **Fläche beim Gast:** Bis das Bild des aktiven Tabs da ist, steht sein Name da; ohne Bild (Shell lief noch nicht) bleibt sie leer, ein pausierter Claude-Tab zeigt „„Name“ ist pausiert.“. Die Ansicht lebt so lange wie die Fläche und hört selbst auf `image` und `stream`; so geht kein Bild verloren, das vor dem Zeichnen des neuen Tabs kommt. Ein Klick auf einen Link tut beim Gast bis Ticket 68 nichts.
  - **Farben:** Die Oberfläche liest ihr Farbschema jetzt aus `TERMINAL_COLORS` statt aus den Design-Variablen (gleiche Werte, `test/main/terminalColors.test.ts`); nur die Markierung kommt weiter aus `--term-sel`.
  - **Bremse:** Nach dem Wiedersetzen bittet der Hauptprozess die Oberfläche, ihre Sichtbarkeit neu zu melden (`window:report-visible`); sonst bliebe die Meldung „sichtbar“ aus der gelösten Zeit stehen, die der Kern übergangen hat. Lädt die Oberfläche neu, sagt der Kern einer neuen Ansicht beim „bereit“ wieder, dass der Spiegel antwortet.
- **Abweichungen:**
  - `RemoteArea` bekommt Rechner und Schriftgrösse als freiwillige Angaben; so läuft der Markup-Test aus Ticket 65 unverändert (ohne Rechner nur der Platzhalter).
  - Die eigene Ansicht ändert ihre Grösse weiter sofort (`fit`), der Spiegel an ihrer Stelle in der Ausgabe; in den Tests mit gleichem Inhalt kommt eine neue Grösse der eigenen Ansicht deshalb erst nach der Ausgabe davor (Ticket 67 regelt, wer wann ändert).
  - Der Speicher bei 100 MB ist am Spiegel selbst gemessen (mit Speicherbereinigung auf Wunsch), nicht durch den Kern: Das Test-Gerüst hebt jedes Ereignis auf und hielte die 100 MB fest. Durch den Kern geht die Ausgabe ohne Warten (die Shell läuft weiter).
  - „Das ungepackte Paket startet“: `electron-builder --win --dir` (nicht `npm run dist`); `app.asar` enthält `node_modules/@xterm/headless` und `@xterm/addon-serialize`, und `THub.exe` als Node (`ELECTRON_RUN_AS_NODE`) lädt beide aus `app.asar` und beantwortet DA1. Das Fenster des gepackten Pakets ist nach den Spielregeln nicht gestartet; die App selbst lief mit `electron .` aus demselben `dist/`.
  - Kein bestehender Test ist geändert. Erweitert sind die Gerüste: `TestWorkspace` mit echten Spiegeln (`mirrors`), `TestRenderer.keepsOutput`, `FakeWindow.releaseThrottle`, `startRemoteSides` mit den Spiegeln; neu `test/support/terminalState.ts`, `terminalCases.ts`, `liveTerminals.ts`.
- **Tests:** neu `test/remote/terminalImage.test.ts` (148: jede Eigenschaft der Tabelle in beiden Paketen, Aufnahmen, Rest, interne Felder, Version), `test/workspace/mirror.test.ts` (11), `test/remote/liveTerminals.test.ts` (19, zwei und drei Rechner), `test/renderer/guestScreen.test.ts` (7), `test/main/terminalColors.test.ts` (4), `test/main/mirrorPackage.test.ts` (3). Typecheck, `npm test` (132 Dateien, 3156 Tests; vorher 126 und 2964), `npm run test:relay` (38) und `npm run build` grün. `npm run test:shells` ist nicht gelaufen.
- **Zwei Test-Apps über CDP gegen `relay:dev`** (`THUB_TEST_HIDDEN=1`, eigene Datenordner im Temp-Ordner, Debug-Ports von Windows, `--disable-features=CalculateNativeWinOcclusion`, das nachgemachte `claude` vorne im PATH, der Ordner des echten heraus; gekoppelt über die Kanäle):
  - Zuhause mit drei cmd-Tabs: laufende Ausgabe (Node-Skript, alle 100 ms eine farbige Zeile), ein Vollbildprogramm (Vollbild-Puffer, `?1000h ?1006h`, versteckter Cursor, gewellte rote Unterstreichung, zeichnet alle 300 ms neu) und `claude` (der Stub, „STUB-RAN“). Das Notebook schaltet mit `Ctrl+Shift+R` um und zeigt jeden Tab mit genau denselben Zeilen wie Zuhause (43 bzw. 42 Zeilen, verglichen über `.xterm-rows`), hell und dunkel; Bildschirmfotos beider Seiten nebeneinander (nicht eingecheckt, ohne Pfade mit Benutzernamen, Ordner `C:\`).
  - Kopieren beim Gast: Doppelklick auf „STUB-RAN“, `Ctrl+C`: die Zwischenablage des Notebooks enthält „STUB-RAN“.
  - Zuhause minimiert (`ShowWindowAsync` mit `SW_SHOWMINNOACTIVE`, Seite `hidden`): Das Notebook sieht die laufende Ausgabe weiter, ein Tabwechsel bei minimiertem Zuhause bringt sofort das Bild des Vollbildprogramms; wiederhergestellt zeigen beide dasselbe.
  - Freigabe aus und wieder ein bei laufenden Shells: Das Notebook zeigt danach wieder genau den Inhalt von Zuhause (Vollbild und Claude). Vermittler beendet: das letzte Bild blass mit „Verbindung unterbrochen, wird neu aufgebaut“; mit demselben Port und Schlüssel neu gestartet: ein neues Bild, gleich wie Zuhause. Keine Fehler in den Ausgaben der Apps.
  - **Startzeit** eines cmd-Tabs bis zur Eingabeaufforderung (in der Seite gemessen, abwechselnd je acht Mal): mit Freigabe Median 188 ms (152 bis 204), ohne 182 ms (129 bis 221).
  - **Nachmessen** (Hinweis oben): 20'000 Zeilen (rund 1,3 MB) so schnell wie möglich aus einem Node-Skript, Zeit vom Start des Skripts bis die letzte Zeile beim Notebook steht. Zuhause sichtbar 248 bis 260 ms (Skript 71 bis 80 ms), minimiert 5 Sekunden lang 256 bis 362 ms (Skript 75 bis 84 ms); nach 75 Sekunden minimiert mit laufender Ausgabe in einem anderen Tab 245 ms (Skript 103 ms) gegen 155 bzw. 220 ms sichtbar davor und danach. Die Ausgabe kam also auch minimiert fast gleich schnell im Hauptprozess an, höchstens rund 1,5-mal langsamer, nicht 7- bis 9-mal wie im Spike.
  - **Achtung beim Prüfen:** Mit `Emulation.setFocusEmulationEnabled` meldet eine minimierte Seite weiter `visible` und ist nicht gebremst. Die ersten Messungen liefen so und waren nicht aussagekräftig; gemessen ist ohne Emulation bei Zuhause (Seite `hidden`). Das steht auch in `docs/entwicklung.md`.
- **Für Ticket 67:** `GuestScreen` nimmt `onInput` (beim Aufbau aus einem Bild verworfen, danach jede Eingabe); `RemoteTerminal` schickt noch nichts. Die Gastgeber-Seite nimmt von einem Gast nur `watch`. `connectGuest` des Kerns ist weiter nur in den Tests benutzt; dort geht das Ereignis `restart` wie `output` an einen angemeldeten Gast, `mirror` nie.

### Nacharbeit nach dem Review (2026-12-10)

Das Review (`/code-review`, Stufe high) fand sieben Befunde; alle sind berechtigt und eingearbeitet.

1. **Startnummer eines Spiegels:** Ein neuer Spiegel begann bei 0, obwohl der Kern die erste Grösse schon nummeriert hatte; der Gast sah beim ersten Stück eine Lücke und holte ein zweites Bild. Der Kern gibt jetzt seine Nummer mit (`MirrorOptions.seq`), auch für einen Spiegel, der auf den Stand wartet oder leer beginnt. Tests: am Spiegel und mit zwei Rechnern (ein neuer Tab ergibt genau ein Bild).
2. **Verlauf nur aus einem vollständigen Spiegel:** Ein Spiegel, der leer begann (Oberfläche antwortete nicht), überlief oder noch wartet, liefert keinen Verlauf mehr (`complete`, `history` liefert dann `null`); dann kommt er von der Ansicht des eigenen Rechners, ohne sie gar nicht, und der gesicherte bleibt. Test: Spiegel leer begonnen, regelmässig, beim Schliessen und beim Beenden kommt der ganze Verlauf von der Ansicht.
3. **Freigabe aus, während der Spiegel wartet:** Er begann bisher leer und beantwortete die Anfragen bis zum Ausschalten aus einem falschen Stand (`ESC[6n` mit 1;1). Jetzt wartet er weiter (`closingWaits`); mit dem Stand der Oberfläche antwortet er richtig und endet, kommt keiner, endet er mit dem Fenster ohne Antworten. Eine richtige Antwort gibt es nur mit diesem Stand: Die Ansicht hat den Abschnitt schon schweigend verarbeitet. Tests: mit Stand die richtige Position genau einmal, ohne Stand keine falsche.
4. **Bremse nach dem letzten Wartenden:** Ob noch ein Spiegel wartet, prüft der Kern jetzt überall, wo einer wegfällt (`checkStateWindow`: Stand da, Tab geschlossen, Freigabe aus). Test: Schliessen des letzten wartenden Tabs setzt die Bremse sofort.
5. **Sichtbarkeit bei gelöster Bremse:** Die Gast-Seite übergeht in dieser Zeit gemeldete Wechsel der Sichtbarkeit (`pauseVisibility`, gesetzt in `releaseRendererThrottle`); danach meldet die Oberfläche den angezeigten Rechner neu (`onReportVisible` in `App.tsx`). Test mit zwei Rechnern an der Gast-Seite; der Hauptprozess selbst ist ohne Test.
6. **Weniger Scrollback nur nach einem Bild:** Geht nur ein Stück Ausgabe nicht durch, hat das nächste Bild den vollen Scrollback. Test mit nachgemachten Sitzungen und Spiegel (`test/remote/hostScreens.test.ts`).
7. **`restartRequested`** in `TerminalView` ist weg; es wurde nie mehr gelesen.
