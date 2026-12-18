# 81 – Sprach-Knopf neben Claudes Eingabe

Status: `erledigt` (2026-12-18, Abnahme von Hand siehe [docs/abnahme.md](../abnahme.md)) · Typ: AFK
Blockiert durch: –
Herkunft: Wunsch des Nutzers vom 2026-12-16: „Ich will einbauen, dass Claude per Sprache verwendet werden kann.“ Den Umfang hat er am 2026-12-18 festgelegt: ein Knopf neben der Textleiste, der das Diktat startet, als hielte man die Leertaste gedrückt, ein- und ausschaltbar in den Einstellungen. Der Knopf steht links von der Eingabe (ebenfalls 2026-12-18).
Spezifikation: [termhub-v2.md](../specs/termhub-v2.md), „Einstellungen und Aussehen“ und „Oberfläche (Renderer)“

## Ziel

In einem Claude-Tab klickst du auf ein Mikrofon neben Claudes Eingabe und sprichst. Ein zweiter Klick beendet die Aufnahme, und der Text steht in der Eingabe. Das Diktat selbst macht Claude Code; THub drückt nur die Taste. Wer den Knopf nicht will, schaltet ihn in den Einstellungen aus.

## Heute

- **Claude Code kann diktieren** ([Voice dictation](https://code.claude.com/docs/en/voice-dictation.md)). Eingeschaltet wird es mit `/voice`, gespeichert in der `settings.json` des Kontos (`"voice": {"enabled": true, "mode": "hold"}`). Nötig ist die Anmeldung mit einem claude.ai-Konto.
  - `hold` (Standard): Leertaste halten, sprechen, loslassen. Der Text steht danach in der Eingabe und geht erst mit Enter ab, ausser `autoSubmit` ist an.
  - `tap`: einmal tippen startet, noch einmal tippen sendet.
- **Das Halten erkennt Claude Code an der Tastenwiederholung:** schnell aufeinanderfolgende Leerzeichen. In der Fusszeile steht zuerst `keep holding…`, dann `listening…`. Die ersten Leerzeichen landen in der Eingabe und werden beim Start der Aufnahme wieder entfernt. Bleiben die Leerzeichen aus, endet die Aufnahme.
- **In THub funktioniert `/voice` mit gehaltener Leertaste** (vom Nutzer am 2026-12-18 ausprobiert).
- **THub weiss, wo Claudes Eingabe steht:** `findInput` (`src/renderer/terminal/inputArea.ts`) und `terminalInputGeometry` (`inputGeometry.ts`), heute für die Hinweise (Tickets 32 und 35).
- **Links vom Terminal sind 16 px frei:** der Innenabstand der Terminal-Karte (`.terminal-card` in `app.css`), auch im Aufgaben-Tab. Claudes Eingabezeile beginnt direkt daneben mit `❯`.

## Entscheidung

Vom Nutzer: Es geht nur ums Zuhören, THub liest nichts vor (2026-12-16). Gebaut wird der Knopf; eine eigene Spracherkennung in THub kommt nicht (2026-12-18).

Beim Schreiben des Tickets festgelegt; eine Abweichung in den Hinweisen aus der Umsetzung begründen:

- **Ort:** links von Claudes Eingabezeile (Vorgabe des Nutzers), im freien Rand der Karte. Er verdeckt weder das `❯` noch Text, und die Spaltenzahl des Terminals ändert sich nicht. Die Klickfläche nutzt den ganzen Rand und ist höher als das Symbol, damit man sie gut trifft. Bei mehreren Zeilen steht der Knopf bei der ersten, neben dem `❯`. Er folgt der Eingabe ruhig, wie die Hinweise, und zuckt nicht, während Claude zeichnet.
- **Wo er steht:** in jedem Claude-Tab des eigenen Rechners und beim Claude im Aufgaben-Tab, in beiden Darstellungen (Tab-Leiste und Seitenleiste). Nicht in normalen Terminals und nicht bei Tabs eines anderen Rechners, denn dort hörte Claude auf dessen Mikrofon. Steuert ein anderer Rechner den Tab, ist er nicht da.
- **Bedienung:**
  - Klick startet, zweiter Klick beendet. Gedrückt halten muss man nichts.
  - THub sendet nie selbst Enter. Der Fokus bleibt im Terminal, sodass Enter den Text gleich abschickt.
  - Auch jede Taste im Terminal, ein Tabwechsel, das Ende von Claude und das Schliessen des Tabs beenden die Aufnahme. Ein Wechsel in ein anderes Programm beendet sie nicht. Nach 10 Minuten ist in jedem Fall Schluss.
- **Wie es geht:** Solange die Aufnahme läuft, schickt THub Leerzeichen im Takt der Tastenwiederholung von Windows an den Tab, auf demselben Weg wie getippte Tasten.
- **Nie Leerzeichen am falschen Ort:** In einer Rückfrage oder einem Menü von Claude wählt die Leertaste etwas aus, und ohne eingeschaltetes Diktat füllt sie die Eingabe.
  - Wartet der Tab auf eine Antwort (Status `waiting`) oder steht keine Eingabe im Bild, ist der Knopf nicht bedienbar.
  - Erscheint kurz nach dem Klick keine Aufnahme in Claudes Fusszeile, hört THub sofort auf, entfernt die eigenen Leerzeichen wieder und zeigt einen Hinweis.
- **Diktat aus oder auf `tap`:** Der Klick schickt nichts, sondern zeigt den Hinweis „Das Diktat ist in Claude nicht bereit. Gib `/voice hold` ein.“ THub liest dafür die `settings.json` des Kontos, ändert sie aber nie.
- **Aussehen:** ein Mikrofon-Symbol wie die übrigen Symbole, in Ruhe zurückhaltend. Während der Aufnahme deutlich hervorgehoben, ohne Animation bei reduzierter Bewegung. Tooltip und Name für Vorleseprogramme: „Diktat starten“ bzw. „Diktat beenden“.
- **Einstellung:** im Bereich „Allgemein“ der Schalter **„Sprach-Knopf in Claude-Tabs“**, Standard an. Er wirkt sofort; Ausschalten beendet eine laufende Aufnahme. Gespeichert pro Rechner in den Einstellungen des Kerns, damit auch im Export (Ticket 82).

Nicht Teil des Tickets: ein Tastenkürzel (die Leertaste gibt es schon), eine Anzeige am Tab, das Einschalten von `/voice` durch THub.

## Was gebaut wird

1. **Vorab belegen,** nur lesend am installierten Claude Code und ohne es zu starten: ab welchem Takt und nach wie vielen Leerzeichen die Aufnahme beginnt, nach welcher Pause sie endet und woran man sie in der Fusszeile erkennt, auch mit eigener Statuszeile. Was sich nicht belegen lässt, kommt in die Abnahme von Hand.
2. **Einstellung im Kern:** neues Feld in `Settings` (etwa `voiceButton: boolean`), Prüfung beim Laden, Export und Import.
3. **Stand des Diktats:** Der Kern liest `voice` aus der `settings.json` des Kontos, mit dem der Tab läuft, bei jedem Klick neu. Fehlende oder unlesbare Datei heisst „nicht bereit“.
4. **Ablauf der Aufnahme** als reine Logik ohne DOM: starten, Takt, erkannt oder nicht, beenden aus jedem der Gründe oben.
5. **Knopf** in der Terminalfläche, Lage als reine Rechnung auf `findInput`.
6. **Schalter** im Einstellungsdialog.
7. **Doku:** Handbuch, `docs/entwicklung.md`, Spezifikation mit neuer User Story, Changelog unter „Unveröffentlicht“, `docs/abnahme.md`.

## Akzeptanzkriterien

- [x] Der Knopf steht in jedem eigenen Claude-Tab und im Aufgaben-Tab neben der Eingabe, in beiden Darstellungen. Er fehlt in normalen Terminals, bei Tabs anderer Rechner und bei ausgeschalteter Einstellung.
- [x] Die Spaltenzahl des Terminals ist mit und ohne Knopf gleich. Der Knopf steht links von der Eingabe und verdeckt keine Spalte, auch nicht das `❯`.
- [x] Ein Klick schickt Leerzeichen im festgelegten Takt, der zweite beendet sie sofort. THub sendet nie Enter, und der Fokus bleibt im Terminal.
- [x] Taste, Tabwechsel, Ende von Claude, Schliessen des Tabs, Ausschalten der Einstellung und die Zeitgrenze beenden die Aufnahme; danach kommt kein Leerzeichen mehr an. Je ein Test.
- [x] Im Status `waiting` und ohne sichtbare Eingabe schickt ein Klick nichts.
- [x] Bei ausgeschaltetem Diktat, `tap`, fehlender und kaputter `settings.json` schickt ein Klick nichts und zeigt den Hinweis. THub schreibt die Datei nie.
- [x] Beginnt keine Aufnahme, sind die Leerzeichen von THub wieder weg, und der Text, der vorher in der Eingabe stand, ist unverändert.
- [x] Die Einstellung wirkt sofort, übersteht einen Neustart und ist im Export enthalten. Eine ältere Exportdatei ohne das Feld lässt sich weiter importieren.
- [x] In der App im Testmodus mit nachgemachtem `claude` geprüft, das die Fusszeile nachstellt und die Leerzeichen zählt. Kein echtes Claude, kein echtes Mikrofon. Bildschirmfotos hell und dunkel, nicht im Repository.
- [x] Typecheck, `npm test` und Build grün; die Doku ist nachgeführt.

## Abnahme von Hand

- [ ] In einem Claude-Tab auf das Mikrofon klicken, einen Satz sprechen, nochmals klicken: Der Text steht in der Eingabe, Enter schickt ihn ab. (T81)
- [ ] Ein längeres Diktat mit Sprechpausen bricht nicht von selbst ab. (T81)
- [ ] Während Claude arbeitet und bei mehrzeiliger Eingabe steht der Knopf ruhig neben der Eingabe und stört beim Tippen nicht. (T81)
- [ ] Nach `/voice off` zeigt ein Klick den Hinweis, und in der Eingabe steht nichts Neues. (T81)
- [ ] Den Schalter in den Einstellungen aus- und wieder einschalten: Der Knopf verschwindet und kommt sofort wieder. (T81)
- [ ] Während der Aufnahme in ein anderes Programm wechseln und weitersprechen, auch mit minimiertem THub: Die Aufnahme läuft weiter. (T81)
- [ ] Claude während einer Aufnahme etwas fragen lassen (etwa nach einer Berechtigung): Die Aufnahme endet, und in der Rückfrage ist nichts ausgewählt. (T81)

## Hinweise aus der Umsetzung

**Was über Claude Code belegt ist** (Version 2.1.352, Programmdatei nur gelesen, nie gestartet; dazu die Dokumentation):

- Die Texte `keep holding…` und `listening…` stehen in der Programmdatei, direkt neben dem Text für `tap`. Laut Dokumentation stehen sie in der Fusszeile.
- Der Protokolltext der Programmdatei nennt einen Zeitgeber fürs Loslassen, der auch ohne Tastenwiederholung anläuft. Laut Dokumentation tippt Claude beim Anlaufen nur die ersten paar Leerzeichen in die Eingabe und entfernt sie selbst, und die Aufnahme endet, wenn die Wiederholung ausbleibt.
- `voice.enabled` und `voice.mode` in der `settings.json`, Standard `hold`: laut Dokumentation.

**Was sich nicht belegen liess,** und wie THub damit umgeht:

- Takt, Zahl der Leerzeichen bis zum Beginn und Pause bis zum Ende: Die Programmdatei enthält Bytecode, in dem die Zahlen ohne Namen liegen. THub nimmt den Takt der Tastenwiederholung von Windows, mit dem `/voice` in THub nachweislich funktioniert, und verlässt sich auf keine Schwelle.
- Ob die Fusszeile mit THubs leerer Statuszeile `listening…` zeigt: Die Dokumentation schliesst mit eigener Statuszeile nur den Hinweis `hold space to speak` aus. Zeigte Claude es nicht, hörte THub nach einer Sekunde auf und meldete „Claude hat nicht zu hören begonnen“. Erster Punkt der Abnahme von Hand.
- Ob der Cursor während der Aufnahme in der Eingabe bleibt: THub setzt es nicht voraus; die Fusszeile sucht es ohne den Cursor.

**Wo der Takt läuft: im Kern** (`src/main/workspace/dictation.ts`). Gemessen im minimierten Testfenster: 234 bis 247 Leerzeichen in 8 Sekunden (im Mittel alle 32 bis 34 ms, grösste Lücke 94 ms), während ein Zeitgeber von 30 ms in der Seite nur alle 950 bis 990 ms lief. Zudem prüft der Kern vor jedem Leerzeichen selbst, ob der Tab noch taugt. Die Einzelheiten stehen in der Spezifikation unter „Sprach-Knopf neben Claudes Eingabe“.

**Abweichungen vom Ticket:**

- **Lage nicht auf `findInput`,** sondern auf einer eigenen, strengeren Regel (`findClaudePrompt`): eine Zeile mit `❯` zwischen zwei Linien. `findInput` liefert zu jedem Cursor im Bild eine Eingabe, auch in einer Auswahlliste; dort darf ein Klick nichts schicken. Und es hängt am Cursor, den Claude beim Zeichnen kurz versetzt.
- **Eigene Leerzeichen bleiben stehen, wenn ihre Herkunft nicht belegt ist.** Steht nur ein kleiner Teil da und zeigte die Fusszeile nie etwas, kann Claude hängen und danach doch zu hören beginnen. Dann entfernt es seine Leerzeichen selbst, und eine Rücktaste von THub löschte Text des Nutzers. Ein zufälliger Test hat genau das gefunden. Bei ausgeschaltetem Diktat, dem Fall aus dem Ticket, sind immer alle weg.
- **Zweiter Hinweis:** „Claude hat nicht zu hören begonnen. Prüfe das Diktat mit `/voice hold`.“, wenn das Diktat eingeschaltet ist, aber keine Aufnahme beginnt.
- **Zusätzlich beendet die Aufnahme:** ein Menü ohne Meldung von Claude (aus dem Bild erkannt), die angekündigte Frage (`PreToolUse` von `AskUserQuestion` und `ExitPlanMode`), eine Lücke von über einer Sekunde, das Neuladen, Abstürzen oder Hängen der Oberfläche, das eingeklappte Claude-Fenster im Aufgaben-Tab und der Wechsel zu einem anderen Rechner.

**Geprüft:**

- Tests: Ablauf, Kern mit echten Hook-Ereignissen, Bild, Lage, Einstellung, Export. Oberfläche und Kern zusammen laufen gegen ein nachgemachtes Claude, das umbricht, verzögert und hängt; in 400 000 zufälligen Abläufen fehlte nie ein Zeichen des Nutzers (1500 davon laufen mit `npm test`). Wichtige Schutzregeln wurden probeweise ausgebaut; jedes Mal schlug ein Test an, ausser bei der Wartezeit vor dem Entfernen (`ERASE_SETTLE_MS`), die nur zusätzlich absichert.
- In der App im Testmodus mit nachgemachtem `claude` über den echten Starter: 70 Prüfungen, alle bestanden, darunter Takt, jedes Ende, „wartet“, Diktat aus, `tap`, kaputte und fehlende `settings.json`, sieben Eingaben samt Umbruch, minimiertes Fenster, Neuladen, Aufgaben-Tab, beide Darstellungen und Schriftgrössen 8, 22 und 32. Bildschirmfotos hell und dunkel angesehen, nicht im Repository.
- Dabei gefunden und behoben: ein Klick während des Aufräumens blieb bis zu sechs Sekunden stumm; 33 ms ergaben wegen der Zeitscheiben von Windows 47 ms, deshalb 30; der pulsierende Ring ragte bis ans `❯`; nach vielen schnellen Klicks blieben Leerzeichen stehen.

**Nacharbeit nach dem Review (2026-12-18):** sechs Befunde, alle am Code bestätigt und behoben, jeder mit einem Test, der vorher scheiterte.

1. **Knopf blieb tot,** wenn der Nutzer nach einer nicht begonnenen Aufnahme eine Taste drückte, die keinen Text ändert. Der Kern verwarf die Rücktasten still, die Oberfläche wartete endlos auf sie. Jetzt meldet er `closed`, und auf eine abgeschickte Rücktaste wartet sie höchstens 3 Sekunden. Derselbe Zustand entstand auch, wenn der Kern sie noch annahm und der Nutzer gleich danach ein Leerzeichen tippte.
2. **Aufnahme im Kreis:** `keep holding…` nach `listening…` gilt als Ende. Vorher hielt THub weiter, und Claude begann ohne Klick die nächste Aufnahme.
3. **Langes Diktat brach ab,** sobald das `❯` aus dem Bild war. Während einer laufenden Aufnahme genügt jetzt `listening…` unter der untersten Linie (`overflowRule`); für den Beginn bleibt die strenge Regel. Die Prüfung in der App zeigte dazu einen zweiten Fehler: Nach dem Verkleinern las THub in xterm.js Zellen rechts ausserhalb des Bildes mit.
4. **Ende im minimierten Fenster zu spät bemerkt:** Die Bremse der Oberfläche ist während einer Aufnahme im verdeckten Fenster gelöst. Gemessen von Claudes Abbruch bis zum letzten Leerzeichen, je fünfmal: minimiert vorher 34 bis 61 Leerzeichen (1,1 bis 2,0 s), nachher 8 bis 10 (0,26 bis 0,30 s); sichtbar vorher wie nachher 8 bis 9 (rund 0,26 s). Nach der Aufnahme gilt die Bremse wieder (ein Zeitgeber von 30 ms in der Seite: währenddessen alle 32 ms, danach alle 867 ms).
5. **Älteres `voiceEnabled`:** gilt, wenn `voice.enabled` fehlt. In der Dokumentation von Claude Code nachgelesen.
6. **Klick ohne Wirkung:** Ein Klick, während Claude zeichnet, wartet bis zu 1,5 Sekunden; danach sagt ein dritter Hinweis „Claude nimmt gerade keine Eingabe an. Versuch es gleich noch einmal.“ Fehlt der Cursor über eine Sekunde, ist der Knopf blass.

Die grösseren Zufallsläufe fanden zwei weitere Wege, auf denen ein Zeichen des Nutzers verschwinden konnte, beide nur, wenn Claude gerade hängt: eine Taste ohne sichtbaren Text kurz vor dem Klick, und ein Hänger gleich nach einem Abbruch durch Claude. Behoben mit einer einzigen Regel: Erst wenn Claude danach etwas ausgibt, gilt eine Eingabe als verarbeitet. Die Schwelle für „als Text genommen“ liegt dafür bei sechs statt zehn Leerzeichen, damit auch die 7 bis 9 nach einem Abbruch verschwinden. Danach liefen eine Million zufällige Abläufe ohne verlorenes Zeichen. Die oben genannten Regeln und Zahlen zum Aufräumen gelten in dieser Fassung; massgebend ist die Spezifikation.

Geprüft in der App: 23 Prüfungen zu den Befunden 1, 2, 3 und 6, dazu die früheren mit einer neuen zur Bremse (71), alle bestanden. Dabei fiel eine Verschlechterung durch die Nacharbeit selbst auf und ist behoben: Mit der schwächeren Regel für lange Eingaben wurde ein Menü erst nach 250 statt 100 ms erkannt, wenn darüber nur leere Zeilen standen.

**Bekannte Grenzen:**

- Hängt Claude oder kommt alles stark verzögert an, kann es aus Leerzeichen, die beim Ende schon unterwegs waren, noch eine kurze Aufnahme machen. Sie endet von selbst, weil keine mehr folgen.
- Wird ein minimiertes Fenster während einer Aufnahme sichtbar, ohne nach vorne zu kommen, steht der Countdown der Hinweise bis zu deren Ende still.
- Eine Berechtigungs-Rückfrage meldet Claude erst mit ihrem Erscheinen. Ein Leerzeichen, das in diesen Millisekunden schon unterwegs ist, kommt noch an, wie bei einer gehaltenen Taste.
- Stürzt Claude ohne `SessionEnd` ab, können ein paar Leerzeichen am Prompt der Shell stehen.
- Tippt der Nutzer, bevor Claude aufnimmt, bleiben die Leerzeichen davor stehen.
- Nicht in der App geprüft, nur in Tests: ein steuernder Gast, die Tabs eines anderen Rechners, die Grenze von 10 Minuten, der Ruhezustand sowie Absturz und Hängen der Oberfläche (die beiden letzten nur am Code).
