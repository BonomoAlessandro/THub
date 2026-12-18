# 83 – Taste für die Sprachaufnahme, Enter beendet und schickt ab

Status: `erledigt` (2026-12-18, Abnahme von Hand siehe [docs/abnahme.md](../abnahme.md)) · Typ: AFK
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
7. Doku: Handbuch, `docs/entwicklung.md`, Spezifikation mit neuen User Stories, Changelog unter 0.14.0 (Entscheidung des Nutzers vom 2026-12-18: Die Taste kommt mit dieser Version, die noch nicht veröffentlicht ist), `docs/abnahme.md`.

## Akzeptanzkriterien

- [x] Eine erlaubte Taste lässt sich wählen, ändern und entfernen. Sie wirkt sofort, übersteht einen Neustart und ist im Export enthalten; eine ältere Exportdatei ohne das Feld lässt sich weiter importieren.
- [x] Jede abgelehnte Taste nennt den Grund. Beim Wählen löst keine Taste etwas anderes aus, und nichts davon kommt im Terminal an.
- [x] Die Taste startet und beendet die Aufnahme wie der Klick, auch im Aufgaben-Tab und in beiden Darstellungen. Gehalten zählt sie einmal.
- [x] In normalen Terminals, bei Tabs anderer Rechner, in Dialogen und Eingabefeldern und bei ausgeschaltetem Knopf geht sie unverändert durch.
- [x] Aus einem anderen Programm startet und beendet die Taste die Aufnahme im zuletzt gezeigten Claude-Tab, auch mit minimiertem THub. THub kommt nicht nach vorne, und das andere Programm behält den Fokus.
- [x] Enter ist nur während einer Aufnahme angemeldet und danach in jedem Fall wieder frei, auch nach Fehler, Absturz der Oberfläche, Tabwechsel und Beenden. Je ein Test.
- [x] Das Anzeigefenster nimmt nie den Fokus, steht in keiner Taskleiste und verschwindet am Ende. Es nennt den Grund, wenn keine Aufnahme beginnt.
- [x] Im Testmodus wird nachweislich keine Taste bei Windows angemeldet.
- [x] Enter während der Aufnahme: Der ganze gesprochene Text wird genau einmal abgeschickt, auch wenn Claude ihn erst nach zwei Sekunden einsetzt.
- [x] Leere Eingabe, `autoSubmit`, andere Taste, Klick, Tabwechsel, Rückfrage, Ende von Claude und Zeitgrenze: kein Enter zu viel. Je ein Test.
- [x] Die Regeln aus Ticket 81 gelten weiter: nie ein Leerzeichen am falschen Ort, nie ein verlorenes Zeichen des Nutzers. Die zufälligen Abläufe enthalten das zurückgehaltene Enter.
- [x] In der App im Testmodus mit nachgemachtem `claude` geprüft, Bildschirmfotos der Einstellungen hell und dunkel angesehen, nicht im Repository.
- [x] Typecheck, `npm test` und Build grün; die Doku ist nachgeführt.

## Abnahme von Hand

- [ ] In den Einstellungen eine Taste wählen. In einem Claude-Tab drücken, sprechen, Enter drücken: Claude bekommt den ganzen Satz. (T83)
- [ ] Taste drücken, sprechen, Taste nochmals drücken: Der Text steht in der Eingabe und ist nicht abgeschickt. (T83)
- [ ] Taste drücken, nichts sagen, Enter drücken: Es wird nichts abgeschickt. (T83)
- [ ] Dieselbe Taste in THub in einer PowerShell drücken: Sie verhält sich dort wie immer. (T83)
- [ ] Im Browser arbeiten, Taste drücken, sprechen, Enter drücken: Der Browser bleibt vorne, die Anzeige erscheint unten, und Claude bekommt den Satz. Danach funktioniert Enter im Browser wieder normal. (T83)
- [ ] Dasselbe mit minimiertem THub. (T83)
- [ ] „Auch in anderen Programmen“ ausschalten: Die Taste gehört im Browser wieder dem Browser. (T83)

## Hinweise aus der Umsetzung

**Was über Claude Code belegt ist** ([Dokumentation](https://code.claude.com/docs/en/voice-dictation.md), nachgelesen am 2026-12-18): Gesprochenes erscheint live in der Eingabe und ist abgedunkelt, bis es endgültig ist. `autoSubmit` schickt erst ab drei Wörtern ab. Schickt man den Prompt während des Auswertens ab, bleibt er so, wie er gerade ist, also womöglich halb. Escape bricht auch das Auswerten ab.

**Was sich nicht belegen liess:** wo `Transcribing…` steht und wie lange das Auswerten dauert. THub verlässt sich auf keines davon: Ohne `Transcribing…` wartet es, bis die Eingabe 2,5 Sekunden ruhig ist.

**Abweichungen vom Ticket:**

- **`Transcribing…` ist nicht Bedingung, sondern Abkürzung** (500 ms statt 2,5 Sekunden). Dazu kommt ein Zeichen, das das Ticket nicht nennt: abgedunkelter Text links der Schreibmarke ist noch nicht endgültig.
- **Ohne gesprochenen Text geht auch ein früherer Entwurf nicht ab,** obwohl die Eingabe nicht leer ist: Aus einem anderen Programm sähe der Nutzer nicht, was THub da abschickt. Hat Claude gar nicht zugehört, entfernt THub seine Leerzeichen und sagt es.
- **Nicht jede Kombination mit `Ctrl` oder `Alt` ist erlaubt:** nur mit Buchstaben, Ziffern, Leertaste und Funktionstasten. Satzzeichen liegen je nach Tastatur auf anderen Tasten, und Pfeile, Löschtasten, Enter, Escape und Tab braucht das Terminal auch mit Zusatztaste.
- **Pause geht nur im Fenster von THub:** `globalShortcut` von Electron kennt sie nicht, ebenso wenig Tasten wie „Rechner“ oder „Mail“. Die Einstellungen sagen es.
- **Ein zweiter Druck aus einem anderen Programm zählt erst nach gut einer Sekunde.** Windows meldet eine gehaltene Taste dort wie viele einzelne; nur so zählt sie einmal.
- **Enter gehört THub im Hintergrund auch bei einer Aufnahme, die mit dem Klick begann,** aber nur, wenn eine Taste gewählt ist, die in anderen Programmen wirkt. Sonst bleibt es ihnen. Das Anzeigefenster erscheint in beiden Fällen.
- **Die Menütaste und `Shift+F10` sind nicht erlaubt:** Windows schickt dazu einen Rechtsklick, und der fügt im Terminal die Zwischenablage ein.

**Nach dem Review behoben:**

- Arbeitet Claude noch am vorigen Prompt, kann das Zeichen vor seiner Eingabe abgedunkelt sein. THub hielt das für vorläufigen Text, und das Enter ging nie ab.
- Hat Claude den Text mit `autoSubmit` selbst abgeschickt, sagte das Anzeigefenster „Kein Text, nichts abgeschickt“. Jetzt liest der Kern `voice.autoSubmit` aus der settings.json des Kontos, und die Oberfläche meldet, ob gesprochener Text dastand und wieder weg ist. Ohne `autoSubmit` heisst das: Claude hat ihn verworfen.
- War der Anfang beim Klick nicht zu messen (eine Taste ohne sichtbare Wirkung kurz davor), konnte ein früherer Entwurf abgehen, ohne dass jemand gesprochen hatte. Jetzt vergleicht THub mit dem Text, der zuletzt dastand, bevor Claude zuhörte, links der Schreibmarke und im Ganzen. Ein Stand während der Aufnahme zählt erst, wenn er zweimal gleich zu sehen war, und der Pegelbalken nie.
- Enter gehörte THub auch mit ausgeschaltetem „Auch in anderen Programmen“, ohne gewählte Taste und wenn diese einem anderen Programm gehört.
- Aus einem anderen Programm ging die Taste nicht, wenn der Claude-Tab nach oben gescrollt war. Ist in Claude ein Menü offen, geht sie weiterhin nicht. War Claudes Eingabe noch nie im Bild, steht der Knopf während einer solchen Aufnahme ungefähr an seinem Platz.
- Die Menütaste hätte beim Loslassen die Zwischenablage in Claudes Eingabe eingefügt.

**Geprüft:**

- Tests: erlaubte Tasten, An- und Abmelden mit jedem Ausgang, Riegel für den Testmodus, das wartende Enter im Kern (auch mit echten Hook-Ereignissen) und in der Oberfläche. Eine Million zufällige Abläufe mit Enter: nie eines in eine Rückfrage oder eine leere Eingabe, nie mehr als eines je Druck, nie vor dem Text, solange etwas zu sehen ist.
- In der App im Testmodus mit nachgemachtem `claude`: 59 Prüfungen, darunter Wählen und Ablehnen, Enter mit einem Text, der erst nach zwei Sekunden kommt (mit `Transcribing…`, nur abgedunkelt und ganz ohne Zeichen), gehaltenes Enter, `autoSubmit`, jeder Grund zum Aufheben, aus dem Hintergrund und minimiert, Neuladen, belegte Taste und das Beenden. Dazu die 131 früheren zum Sprach-Knopf und nach dem Review zehn zu den behobenen Punkten. Bildschirmfotos der Einstellungen und des Anzeigefensters hell und dunkel angesehen, nicht im Repository.
- **Nie geprüft,** weil im Testmodus gesperrt: eine echte Anmeldung bei Windows und das Anzeigefenster auf einem echten Bildschirm (Lage, Taskleiste, Alt+Tab, Klicks durchlassen). Das zeigt die Abnahme von Hand.

**Bekannte Grenzen:**

- Zeigt Claude weder `Transcribing…` noch abgedunkelten Text und kommt das letzte Wort später als 2,5 Sekunden nach allem anderen, geht der Satz ohne es ab.
- Geht ohne Meldung von Claude genau in den Millisekunden eine Auswahl auf, in denen das Enter unterwegs ist, kann es dort ankommen. Rückfragen nach einer Berechtigung und Fragen von Claude melden sich vorher.
- Hält man in einem anderen Programm Enter lange gedrückt, bekommt dieses die Wiederholungen: Für THub ist Enter nach dem ersten Druck schon frei.
- Hängt Claude mit einer Taste des Nutzers, beginnt dieser in dem Augenblick eine Aufnahme, sagt nichts und drückt Enter, geht sein getippter Text ab.
- Setzt Claude den Text ohne jede Anzeige genau in dem Augenblick ein, in dem THub eigene Leerzeichen entfernt, kann ein Zeichen des diktierten Texts fehlen.
