# 66 – Terminals eines entfernten Rechners live mitsehen

Status: `ready-for-agent` · Typ: AFK
Blockiert durch: 65
Herkunft: Spezifikation „Fernsteuerung zwischen Rechnern“ vom 2026-12-07.
Spezifikation: [fernsteuerung.md](../specs/fernsteuerung.md), User Stories 50, 60, 61, 65, 71 und 73; Abschnitte „Spiegel und Bild“, „Übertragung und Limit“ (Bündeln), „Oberfläche“ (Zuschauen), „Verbindung“ (im Hintergrund)

## Ziel

Schalte ich auf den entfernten Rechner um, sehe ich den Inhalt seines aktiven Tabs und jede weitere Ausgabe live, auch Claude im Vollbild und auch, wenn der andere Rechner gesperrt oder sein Fenster minimiert ist. Wechselt dort der Tab, wechselt er auch bei mir. Bedienen kommt mit Ticket 67.

## Was gebaut wird

1. **Ausgabe nummerieren:** Der Workspace-Kern nummeriert die Ausgabe jedes Tabs fortlaufend, zusammen mit allem, was das Bild sonst ändert: neue Grösse, Neustart der Shell und was THub selbst ins Terminal schreibt.
2. **Gemeinsame Texte:** Was THub selbst schreibt (wiederhergestellter Verlauf mit Trennlinie, Hinweise, „Prozess beendet …“, leerer Bereich vor dem Start), entsteht an einer gemeinsamen Stelle für Oberfläche und Spiegel.
3. **Spiegel** (ohne Electron, `@xterm/headless`): pro laufender Shell einer, solange die Freigabe an ist, mit 1000 Zeilen Scrollback und derselben Angabe `windowsPty` wie die Ansicht. Der Aufgaben-Tab hat nie einen.
   - Er entsteht vor dem Startauftrag und bekommt Ausgabe und Grössen in der Reihenfolge ihrer Nummern. Eine neue Grösse gilt erst, wenn alle frühere Ausgabe verarbeitet ist (`write('', …)`); xterm.js zöge sie sonst vor.
   - Ab 50 MB unverarbeiteter Ausgabe wirft xterm.js. Der Spiegel fängt das ab und beginnt neu; die Shell und ihr Datenweg merken nichts.
   - Freigabe ein bei laufenden Shells: Die Oberfläche liefert je Tab den ganzen Stand samt Vollbild-Puffer und Modi mit der Nummer der letzten enthaltenen Ausgabe. Bis dahin hält der Kern die Ausgabe für den Spiegel zurück. Antwortet die Oberfläche nicht innert 5 Sekunden, beginnt der Spiegel leer und füllt sich mit der weiteren Ausgabe.
   - Freigabe aus oder Shell beendet und Tab geschlossen: Spiegel weg. Endet nur die Shell, bleibt er, damit „Prozess beendet …“ zu sehen ist.
   - Ein pausierter Claude-Tab und ein Tab, dessen Shell noch nicht lief, haben keinen; der Gast zeigt dafür „pausiert“ bzw. eine leere Fläche.
4. **Antworten an Programme:** Solange ein Tab einen Spiegel hat, beantwortet allein der Spiegel die Anfragen von Programmen (Liste aus Ticket 59), auch die der ConPTY beim Start. Die Ansicht des eigenen Rechners unterdrückt ihre Antworten so lange. Die Antworten gehen an die Shell, ohne dem Kern als Eingabe zu gelten.
   - Der Übergang beim Ein- und Ausschalten der Freigabe ist an die Nummer der Ausgabe gebunden: Anfragen bis dahin beantwortet die eine Stelle, danach die andere.
   - Die Terminal-Farben für Antworten stehen an einer Stelle, die Hauptprozess und Oberfläche lesen, für beide Designs; ein Test hält sie mit den Design-Variablen gleich.
5. **Bild:** normaler Puffer mit höchstens 1000 Zeilen Scrollback, Vollbild-Puffer, Modi und die Ergänzungen nach der Tabelle aus Ticket 59, darunter eine angefangene Escape-Sequenz am Ende der Ausgabe, roh angehängt; dazu Spalten, Zeilen und die Nummer der letzten enthaltenen Ausgabe. Ein Bild entsteht erst, wenn der Spiegel alle bisherige Ausgabe verarbeitet hat.
6. **Übertragung:** Ein Gast meldet, welchen Tab er sichtbar zeigt. Er bekommt dafür ein neues Bild und danach alles ab der nächsten Nummer, gebündelt: nach einer Pause sofort, sonst höchstens alle 250 ms. Für andere Tabs, bei minimiertem oder verdecktem Fenster und wenn der Gast einen anderen Rechner zeigt, bekommt er nichts. Eine Anfrage mit der Kennung des Aufgaben-Tabs oder eines unbekannten Tabs bleibt ohne Antwort. Feinheiten (Echo, Sparstufe, Rückstau, Komprimieren) bringt Ticket 71.
7. **Ansicht beim Gast:** höchstens eine pro entferntem Rechner, für den angezeigten Tab, jedes Mal neu aus dem Bild.
   - Sie hat Spalten und Zeilen des Gastgebers und ändert sie an derselben Stelle der Ausgabe wie er. Passt sie nicht in die Fläche, wird sie verkleinert, nie vergrössert; sonst steht sie oben links.
   - Sie schickt nichts: keine Tasten, keine Grösse, keine Antworten auf Anfragen von Programmen (Liste aus Ticket 59).
   - Scrollen, Markieren und Kopieren in die eigene Zwischenablage gehen.
   - Design und Schrift kommen vom eigenen Rechner.
8. **Unterbrochen:** Das letzte Bild bleibt blass stehen; nach dem Verbinden kommt ein neues.
9. **Doku:** `docs/entwicklung.md` (Spiegel, Bild, Nummern).

## Akzeptanzkriterien

- [ ] Tests mit zwei Rechnern und echtem Spiegel; verglichen wird der Inhalt zweier xterm.js (Zellen mit Farben, Cursor, Modi, aktiver Puffer, Scrollback), nicht die Zeichenkette:
  - Bild mitten in der Ausgabe, auch mitten in einer Escape-Sequenz und in einem breiten Zeichen, danach weitere Ausgabe: gleicher Inhalt wie beim Gastgeber, nichts doppelt, nichts fehlt;
  - normaler Puffer mit mehr als 1000 Zeilen, Vollbild-Puffer, Mausmeldung mit Kodierung, versteckter Cursor und jede weitere Zeile der Tabelle aus Ticket 59;
  - Grössenwechsel während der Ausgabe;
  - wiederhergestellter Verlauf, Hinweis im Terminal, Ende und Neustart der Shell;
  - Freigabe bei laufenden Shells eingeschaltet, mit und ohne Antwort der Oberfläche;
  - die Oberfläche des Gastgebers antwortet nie (minimiert): Das Bild stimmt trotzdem;
  - Tabwechsel beim Gastgeber wechselt beim Gast; Zurückwechseln holt ein neues Bild;
  - zwei Gäste gleichzeitig;
  - keine Ausgabe für unsichtbare Tabs, bei verdecktem Fenster und beim Anzeigen eines anderen Rechners;
  - Abbruch während der Ausgabe.
- [ ] Ein Programm stellt jede Anfrage aus der Liste von Ticket 59: Die Shell bekommt genau eine Antwort, ohne Freigabe, mit Freigabe ohne Gast, mit zuschauendem Gast, für einen Tab, den niemand zeigt, und wenn die Freigabe genau dazwischen ein- oder ausgeht. Ein Tab startet mit Freigabe nicht langsamer als ohne.
- [ ] Mehr als 50 MB Ausgabe auf einmal: Shell läuft weiter, der Spiegel stimmt danach wieder.
- [ ] Ein Gast bekommt mit der Kennung des Aufgaben-Tabs weder Bild noch Ausgabe.
- [ ] Ohne Freigabe entsteht kein Spiegel (Test), und `@xterm/headless` wird erst beim ersten gebraucht geladen.
- [ ] Reine Tests der Skalierung: passt, zu breit, zu hoch, beides.
- [ ] Zwei Test-Apps über CDP: cmd mit laufender Ausgabe, ein Vollbildprogramm und das nachgemachte Claude; Fenster des Gastgebers minimiert; Kopieren beim Gast; Bildschirmfotos beider Seiten nebeneinander, hell und dunkel.
- [ ] Das ungepackte Paket startet und enthält `@xterm/headless`.
- [ ] Die bisherigen Tests laufen weiter, auch Verlauf und Wiederherstellen. Typecheck, `npm test` und der Build sind grün.

## Abnahme von Hand

Mit zwei echten Rechnern in Ticket 72.

## Hinweise

- **Ausserhalb dieses Tickets:** Eingaben und Balken mit „Steuerung übernehmen“ (67).
- Warum der Spiegel auch antwortet, wenn der eigene Rechner steuert: Die Oberfläche liest verzögert, bei minimiertem Fenster sehr. Verteilte man die Antworten nach der steuernden Seite, beantwortete sie beim Wechsel Anfragen doppelt oder gar nicht, und eine doppelte Antwort landet als Text im Programm.
- Die Befunde aus Ticket 59 gelten vor diesem Text.
- Die Oberfläche ist bei minimiertem Fenster und gesperrtem Bildschirm stark gebremst. Das Bremsen nicht mit `setBackgroundThrottling(false)` abschalten: Die Seite meldete sich dann immer als sichtbar, und die Countdowns der Hinweise (Ticket 33) liefen falsch.
- VS Code löst dieselbe Aufgabe für Terminals, die ein Neuladen des Fensters überstehen, ebenfalls mit `@xterm/headless` und dem Serialisierer im Hintergrundprozess.
- Fundstellen: `startShell`, `viewReady`, `resizeTab` im Workspace-Kern; `src/renderer/terminal/TerminalView.ts`, `history.ts` (`startArea`, `restoredHistory`, `noticeBeforeStart`), `TerminalArea.tsx`; `src/renderer/useWorkspace.ts`; Farben `terminalTheme` in `src/renderer/theme.ts`, Vorbild für den Abgleich mit den Design-Variablen `test/main/theme.test.ts`; Tests `test/renderer/history.test.ts`, `test/workspace/history.test.ts`.
