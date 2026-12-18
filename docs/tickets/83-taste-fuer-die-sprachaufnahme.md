# 83 – Taste für die Sprachaufnahme, Enter beendet und schickt ab

Status: `in Arbeit` (seit 2026-12-18) · Typ: AFK
Blockiert durch: 81
Herkunft: Wunsch des Nutzers vom 2026-12-18, nach dem Ausprobieren des Sprach-Knopfs: In den Einstellungen eine Taste wählen, die die Aufnahme startet, „damit ich nicht jedes Mal auf das Symbol klicken muss“. Und: Drückt er Enter, soll die Aufnahme enden und der Text gleich abgeschickt werden. Gleich darauf ergänzt: Die Taste soll auch wirken, wenn ein anderes Programm im Vordergrund ist.
Spezifikation: [termhub-v2.md](../specs/termhub-v2.md), „Einstellungen und Aussehen“ und „Oberfläche (Renderer)“, Abschnitt zum Sprach-Knopf (Ticket 81)

## Ziel

Du drückst eine Taste, sprichst und drückst Enter. Der gesprochene Text geht an Claude, ohne dass du zur Maus greifst, auch wenn du gerade in einem anderen Programm bist.

## Heute

- Der Sprach-Knopf (Ticket 81) startet die Aufnahme mit einem Klick, ein zweiter beendet sie. Ablauf im Kern: `src/main/workspace/dictation.ts`, Oberfläche: `src/renderer/terminal/dictationClient.ts`.
- Jede Taste im Terminal beendet die Aufnahme und geht danach ans Programm. Enter kommt deshalb an, bevor Claude den gesprochenen Text eingesetzt hat.
- Tastenkürzel stehen fest in einer Tabelle (`src/renderer/shortcuts.ts`), aus der auch die Übersicht entsteht. Wählen lässt sich heute keines.

## Entscheidung

Vom Nutzer: eine wählbare Taste in den Einstellungen; Enter beendet die Aufnahme und schickt den Text ab; die Taste wirkt auch aus anderen Programmen.

Beim Schreiben des Tickets festgelegt; eine Abweichung in den Hinweisen aus der Umsetzung begründen:

- **Taste wählen:** im Bereich „Allgemein“, direkt unter „Sprach-Knopf in Claude-Tabs“, die Zeile **„Taste für die Aufnahme“**. Ein Knopf zeigt die gewählte Taste oder „Keine“. Nach einem Klick darauf steht „Taste drücken …“, und die nächste Taste gilt. Escape bricht ab, ein `×` daneben entfernt die Taste. Standard ist keine.
- **Erlaubt** sind einzelne Tasten, mit denen man keinen Text schreibt (F1 bis F24, Pause, Einfügen, Rollen und Sondertasten der Tastatur, soweit sie ankommen), und Kombinationen mit `Ctrl` oder `Alt`.
- **Abgelehnt,** mit einem kurzen Satz warum: Buchstaben, Ziffern, Leertaste, Enter, Escape, Tab, Pfeile und Löschtasten ohne Zusatztaste; was THub schon belegt; was im Terminal gebraucht wird (`Ctrl+C`, `Ctrl+D`, `Ctrl+Z` und ähnliche); Kombinationen, die auf der Tastatur ein Zeichen schreiben (`AltGr`).
- **Wirkung:** genau wie ein Klick auf den Knopf. Einmal drücken startet, noch einmal drücken beendet, der Text bleibt in der Eingabe stehen. Wird die Taste gehalten, zählt das als ein Druck.
- **Im Fenster von THub** wirkt sie nur, wenn im angezeigten Tab der Sprach-Knopf steht. Sonst geht die Taste dort unverändert ans Programm im Terminal. Ist der Knopf ausgeschaltet, ist auch die Zeile in den Einstellungen blass.
- **Aus anderen Programmen:**
  - Darunter steht der Schalter **„Auch in anderen Programmen“**, Standard an. Ein Satz sagt, was das heisst: Solange THub läuft, bekommt kein anderes Programm diese Taste.
  - Die Aufnahme läuft im Claude-Tab, den THub zuletzt gezeigt hat. THub bleibt im Hintergrund, auch minimiert; das andere Programm behält den Fokus.
  - **Anzeige:** Weil der Knopf dann nicht zu sehen ist, erscheint unten in der Mitte des Bildschirms mit der Maus ein kleines Fenster über allen anderen: rotes Mikrofon, „Claude hört zu“ und der Name des Tabs, danach „Wird abgeschickt“. Es nimmt nie den Fokus, lässt Klicks durch und verschwindet am Ende.
  - Geht es nicht, sagt dasselbe Fenster für ein paar Sekunden, warum: kein Claude-Tab angezeigt, Claude wartet auf eine Antwort, Diktat nicht bereit.
  - **Enter** gehört während der Aufnahme THub, auch im anderen Programm: Es beendet sie und schickt den Text ab. Danach gehört Enter sofort wieder dem anderen Programm. Noch einmal die Taste drücken beendet ohne Abschicken.
  - **Anmeldung bei Windows** (`globalShortcut` von Electron): nur, solange THub nicht im Vordergrund ist; im Vordergrund gilt die Regel fürs Fenster. Enter ist nur während einer Aufnahme angemeldet. Beim Beenden, beim Entfernen der Taste und beim Ausschalten gibt THub alles wieder frei.
  - Ist die Taste schon von einem anderen Programm belegt, sagen es die Einstellungen; in THub selbst wirkt sie trotzdem.
- **Enter während der Aufnahme,** egal ob sie mit Taste oder Klick begann:
  - THub hält das Enter zurück, beendet die Aufnahme und wartet, bis Claude den Text fertig eingesetzt hat. Dann geht genau ein Enter ab.
  - Fertig heisst: Claudes Anzeige (`listening…`, `Transcribing…`) ist weg, und die Eingabe ist kurz ruhig.
  - Ist die Eingabe leer, geht kein Enter ab. Das gilt auch, wenn Claude den Text mit `autoSubmit` schon selbst abgeschickt hat: Es wird nie doppelt gesendet.
  - Eine andere Taste, ein Klick auf den Knopf, ein Tabwechsel oder eine Rückfrage von Claude heben das wartende Enter auf. In einer Rückfrage darf es nie landen.
  - Wird Claude nicht fertig, geht nach einer Grenze kein Enter ab, und ein Hinweis sagt es.
  - `Shift+Enter` und andere Kombinationen mit Enter verhalten sich wie bisher. Ohne Aufnahme bleibt Enter, wie es ist.
- **Anzeige:** Solange THub auf den Text wartet, ist am Knopf zu sehen, dass noch etwas läuft. Sein Tooltip nennt die gewählte Taste.
- **Übersicht „Tastenkürzel“:** eine Zeile „Sprachaufnahme starten und beenden“ mit der gewählten Taste, sonst „nicht gewählt“.
- **Gespeichert** pro Rechner in den Einstellungen des Kerns, damit auch im Export.

## Was gebaut wird

1. Einstellung im Kern mit Prüfung beim Laden und beim Ändern, Export und Import.
2. Regeln, welche Taste erlaubt ist, als reine Funktion neben `shortcuts.ts`, mit Begründung für die Anzeige.
3. Zeilen in den Einstellungen: Taste wählen und entfernen, „Auch in anderen Programmen“.
4. Auslösen der Aufnahme über die Taste, auf demselben Weg wie der Klick.
5. Das zurückgehaltene Enter, als reine Logik in Oberfläche und Kern, mit allen Gründen, aus denen es verfällt.
6. Port für die Tasten in ganz Windows (an- und abmelden, belegt oder nicht) und das kleine Anzeigefenster. Im Testmodus meldet THub **nie** eine echte Taste an und zeigt das Fenster nie auf dem Bildschirm: nur eine Zeile in der Ausgabe, ausgelöst wird über die Testschnittstelle.
7. Doku: Handbuch, `docs/entwicklung.md`, Spezifikation mit neuen User Stories, Changelog unter „Unveröffentlicht“, `docs/abnahme.md`.

## Akzeptanzkriterien

- [ ] Eine erlaubte Taste lässt sich wählen, ändern und entfernen. Sie wirkt sofort, übersteht einen Neustart und ist im Export enthalten; eine ältere Exportdatei ohne das Feld lässt sich weiter importieren.
- [ ] Jede abgelehnte Taste nennt den Grund. Beim Wählen löst keine Taste etwas anderes aus, und nichts davon kommt im Terminal an.
- [ ] Die Taste startet und beendet die Aufnahme wie der Klick, auch im Aufgaben-Tab und in beiden Darstellungen. Gehalten zählt sie einmal.
- [ ] In normalen Terminals, bei Tabs anderer Rechner, in Dialogen und Eingabefeldern und bei ausgeschaltetem Knopf geht sie unverändert durch.
- [ ] Aus einem anderen Programm startet und beendet die Taste die Aufnahme im zuletzt gezeigten Claude-Tab, auch mit minimiertem THub. THub kommt nicht nach vorne, und das andere Programm behält den Fokus.
- [ ] Enter ist nur während einer Aufnahme angemeldet und danach in jedem Fall wieder frei, auch nach Fehler, Absturz der Oberfläche, Tabwechsel und Beenden. Je ein Test.
- [ ] Das Anzeigefenster nimmt nie den Fokus, steht in keiner Taskleiste und verschwindet am Ende. Es nennt den Grund, wenn keine Aufnahme beginnt.
- [ ] Im Testmodus wird nachweislich keine Taste bei Windows angemeldet.
- [ ] Enter während der Aufnahme: Der ganze gesprochene Text wird genau einmal abgeschickt, auch wenn Claude ihn erst nach zwei Sekunden einsetzt.
- [ ] Leere Eingabe, `autoSubmit`, andere Taste, Klick, Tabwechsel, Rückfrage, Ende von Claude und Zeitgrenze: kein Enter zu viel. Je ein Test.
- [ ] Die Regeln aus Ticket 81 gelten weiter: nie ein Leerzeichen am falschen Ort, nie ein verlorenes Zeichen des Nutzers. Die zufälligen Abläufe enthalten das zurückgehaltene Enter.
- [ ] In der App im Testmodus mit nachgemachtem `claude` geprüft, Bildschirmfotos der Einstellungen hell und dunkel angesehen, nicht im Repository.
- [ ] Typecheck, `npm test` und Build grün; die Doku ist nachgeführt.

## Abnahme von Hand

- [ ] In den Einstellungen eine Taste wählen. In einem Claude-Tab drücken, sprechen, Enter drücken: Claude bekommt den ganzen Satz. (T83)
- [ ] Taste drücken, sprechen, Taste nochmals drücken: Der Text steht in der Eingabe und ist nicht abgeschickt. (T83)
- [ ] Taste drücken, nichts sagen, Enter drücken: Es wird nichts abgeschickt. (T83)
- [ ] Dieselbe Taste in THub in einer PowerShell drücken: Sie verhält sich dort wie immer. (T83)
- [ ] Im Browser arbeiten, Taste drücken, sprechen, Enter drücken: Der Browser bleibt vorne, die Anzeige erscheint unten, und Claude bekommt den Satz. Danach funktioniert Enter im Browser wieder normal. (T83)
- [ ] Dasselbe mit minimiertem THub. (T83)
- [ ] „Auch in anderen Programmen“ ausschalten: Die Taste gehört im Browser wieder dem Browser. (T83)
