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

- **Ort:** links von Claudes Eingabezeile (Vorgabe des Nutzers). Er verdeckt weder das `❯` noch Text, und die Spaltenzahl des Terminals ändert sich nicht. Damit der grössere Knopf Platz hat (Wunsch des Nutzers vom 2026-12-18), rückt der Inhalt in Tabs mit Sprach-Knopf um 16 px nach rechts, in den Platz, der dort für den ausgeblendeten Scrollbalken frei bleibt. Die Klickfläche nutzt den ganzen Rand von 32 px und ist höher als der Kreis. Bei mehreren Zeilen steht der Knopf bei der ersten, neben dem `❯`. Er folgt der Eingabe ruhig, wie die Hinweise, und zuckt nicht, während Claude zeichnet.
- **Wo er steht:** in jedem Claude-Tab des eigenen Rechners und beim Claude im Aufgaben-Tab, in beiden Darstellungen (Tab-Leiste und Seitenleiste). Nicht in normalen Terminals und nicht bei Tabs eines anderen Rechners, denn dort hörte Claude auf dessen Mikrofon. Steuert ein anderer Rechner den Tab, ist er nicht da.
- **Bedienung:**
  - Klick startet, zweiter Klick beendet. Gedrückt halten muss man nichts.
  - THub sendet nie selbst Enter. Der Fokus bleibt im Terminal, sodass Enter den Text gleich abschickt.
  - Auch jede Taste im Terminal, ein Tabwechsel, das Ende von Claude und das Schliessen des Tabs beenden die Aufnahme. Ein Wechsel in ein anderes Programm beendet sie nicht. Nach 10 Minuten ist in jedem Fall Schluss.
- **Wie es geht:** Solange die Aufnahme läuft, schickt THub Leerzeichen im Takt der Tastenwiederholung von Windows an den Tab, auf demselben Weg wie getippte Tasten.
- **Nie Leerzeichen am falschen Ort:** In einer Rückfrage oder einem Menü von Claude wählt die Leertaste etwas aus, und ohne eingeschaltetes Diktat füllt sie die Eingabe.
  - Wartet der Tab auf eine Antwort (Status `waiting`) oder steht keine Eingabe im Bild, ist der Knopf nicht bedienbar.
  - Sammeln sich die Leerzeichen als Text in der Eingabe, nimmt Claude nicht auf: THub hört sofort auf, entfernt sie wieder und zeigt einen Hinweis (geändert am 2026-12-18 nach dem ersten Versuch; vorher zählte eine Frist).
- **Diktat aus oder auf `tap`:** Der Klick schickt nichts, sondern zeigt den Hinweis „Das Diktat ist in Claude nicht bereit. Gib `/voice hold` ein.“ THub liest dafür die `settings.json` des Kontos, ändert sie aber nie.
- **Aussehen** (Wunsch des Nutzers vom 2026-12-18 nach dem ersten Versuch: grösser und rund, einfach anzuklicken): ein runder Knopf von 28 px mit einem Mikrofon von 16 px. In Ruhe eine dezente Fläche mit feinem Rand wie die übrigen Knöpfe, beim Überfahren deutlicher, während der Aufnahme rot mit weissem Symbol und ruhigem Pulsieren, gesperrt blass. Keine Animation bei reduzierter Bewegung. Tooltip und Name für Vorleseprogramme: „Diktat starten“ bzw. „Diktat beenden“.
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

Abgenommen vom Nutzer am 2026-12-18 (Version 0.14.0): Die Aufnahme mit dem Knopf funktioniert, und das Aussehen passt. Die nicht abgehakten Punkte sind nicht einzeln geprüft.

- [x] In einem Claude-Tab auf das Mikrofon klicken, einen Satz sprechen, nochmals klicken: Die Aufnahme bricht nicht ab, der Text steht in der Eingabe ohne überzählige Leerzeichen, Enter schickt ihn ab. (T81)
- [x] Der runde Knopf ist gut zu sehen und einfach zu treffen, in Ruhe und während der Aufnahme, hell und dunkel. Rechts im Terminal ist nichts abgeschnitten. (T81)
- [ ] Ein längeres Diktat mit Sprechpausen bricht nicht von selbst ab, und der Knopf pulsiert, solange rechts über der Eingabe `listening…` steht. (T81)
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
- Wo Claude `listening…` zeigt: Angenommen war die Fusszeile, wie es die Dokumentation nennt. Daran scheiterte der erste Versuch des Nutzers; sein Bild zeigt die Anzeige über der Eingabe (siehe „Nacharbeit nach dem zweiten Review“).
- Ob der Cursor während der Aufnahme in der Eingabe bleibt: THub setzt es nicht voraus; die Anzeige sucht es ohne den Cursor.

**Wo der Takt läuft: im Kern** (`src/main/workspace/dictation.ts`). Gemessen im minimierten Testfenster: 234 bis 247 Leerzeichen in 8 Sekunden (im Mittel alle 32 bis 34 ms, grösste Lücke 94 ms), während ein Zeitgeber von 30 ms in der Seite nur alle 950 bis 990 ms lief. Zudem prüft der Kern vor jedem Leerzeichen selbst, ob der Tab noch taugt. Die Einzelheiten stehen in der Spezifikation unter „Sprach-Knopf neben Claudes Eingabe“.

**Abweichungen vom Ticket:**

- **Lage nicht auf `findInput`,** sondern auf einer eigenen, strengeren Regel (`findClaudePrompt`): eine Zeile mit `❯` zwischen zwei Linien. `findInput` liefert zu jedem Cursor im Bild eine Eingabe, auch in einer Auswahlliste; dort darf ein Klick nichts schicken. Und es hängt am Cursor, den Claude beim Zeichnen kurz versetzt.
- **Eigene Leerzeichen bleiben stehen, wenn ihre Zahl nicht stimmt.** Steht nur ein Teil der geschickten da, kann Claude hängen und danach doch zu hören beginnen. Dann entfernt es seine Leerzeichen selbst, und eine Rücktaste von THub löschte Text des Nutzers. Ein zufälliger Test hat genau das gefunden.
- **Zweiter Hinweis:** „Claude hat nicht zu hören begonnen. Prüfe das Diktat mit `/voice hold`.“, wenn das Diktat eingeschaltet ist, aber keine Aufnahme beginnt.
- **Zusätzlich beendet die Aufnahme:** ein Menü ohne Meldung von Claude (aus dem Bild erkannt), die angekündigte Frage (`PreToolUse` von `AskUserQuestion` und `ExitPlanMode`), eine Lücke von über einer Sekunde, das Neuladen, Abstürzen oder Hängen der Oberfläche, das eingeklappte Claude-Fenster im Aufgaben-Tab und der Wechsel zu einem anderen Rechner.

**Geprüft:**

- Tests: Ablauf, Kern mit echten Hook-Ereignissen, Bild, Lage, Einstellung, Export. Oberfläche und Kern zusammen laufen gegen ein nachgemachtes Claude, das umbricht, verzögert und hängt; in 400 000 zufälligen Abläufen fehlte nie ein Zeichen des Nutzers (1500 davon laufen mit `npm test`). Wichtige Schutzregeln wurden probeweise ausgebaut; jedes Mal schlug ein Test an, ausser bei der Wartezeit vor dem Entfernen (`ERASE_SETTLE_MS`), die nur zusätzlich absichert.
- In der App im Testmodus mit nachgemachtem `claude` über den echten Starter: 70 Prüfungen, alle bestanden, darunter Takt, jedes Ende, „wartet“, Diktat aus, `tap`, kaputte und fehlende `settings.json`, sieben Eingaben samt Umbruch, minimiertes Fenster, Neuladen, Aufgaben-Tab, beide Darstellungen und Schriftgrössen 8, 22 und 32. Bildschirmfotos hell und dunkel angesehen, nicht im Repository.
- Dabei gefunden und behoben: ein Klick während des Aufräumens blieb bis zu sechs Sekunden stumm; 33 ms ergaben wegen der Zeitscheiben von Windows 47 ms, deshalb 30; der pulsierende Ring ragte bis ans `❯`; nach vielen schnellen Klicks blieben Leerzeichen stehen.

**Nacharbeit nach dem Review (2026-12-18):** sechs Befunde, alle am Code bestätigt und behoben, jeder mit einem Test, der vorher scheiterte.

1. **Knopf blieb tot,** wenn der Nutzer nach einer nicht begonnenen Aufnahme eine Taste drückte, die keinen Text ändert. Der Kern verwarf die Rücktasten still, die Oberfläche wartete endlos auf sie. Jetzt meldet er `closed`, und auf eine abgeschickte Rücktaste wartet sie höchstens 3 Sekunden. Derselbe Zustand entstand auch, wenn der Kern sie noch annahm und der Nutzer gleich danach ein Leerzeichen tippte.
2. **Aufnahme im Kreis:** `keep holding…` nach `listening…` gilt als Ende. Vorher hielt THub weiter, und Claude begann ohne Klick die nächste Aufnahme.
3. **Langes Diktat brach ab,** sobald das `❯` aus dem Bild war. Während einer laufenden Aufnahme genügt jetzt die unterste Linie (heute `overflowedPrompt`); für den Beginn bleibt die strenge Regel. Die Prüfung in der App zeigte dazu einen zweiten Fehler: Nach dem Verkleinern las THub in xterm.js Zellen rechts ausserhalb des Bildes mit.
4. **Ende im minimierten Fenster zu spät bemerkt:** Die Bremse der Oberfläche ist während einer Aufnahme im verdeckten Fenster gelöst. Gemessen von Claudes Abbruch bis zum letzten Leerzeichen, je fünfmal: minimiert vorher 34 bis 61 Leerzeichen (1,1 bis 2,0 s), nachher 8 bis 10 (0,26 bis 0,30 s); sichtbar vorher wie nachher 8 bis 9 (rund 0,26 s). Nach der Aufnahme gilt die Bremse wieder (ein Zeitgeber von 30 ms in der Seite: währenddessen alle 32 ms, danach alle 867 ms).
5. **Älteres `voiceEnabled`:** gilt, wenn `voice.enabled` fehlt. In der Dokumentation von Claude Code nachgelesen.
6. **Klick ohne Wirkung:** Ein Klick, während Claude zeichnet, wartet bis zu 1,5 Sekunden; danach sagt ein dritter Hinweis „Claude nimmt gerade keine Eingabe an. Versuch es gleich noch einmal.“ Fehlt der Cursor über eine Sekunde, ist der Knopf blass.

Die grösseren Zufallsläufe fanden zwei weitere Wege, auf denen ein Zeichen des Nutzers verschwinden konnte, beide nur, wenn Claude gerade hängt: eine Taste ohne sichtbaren Text kurz vor dem Klick, und ein Hänger gleich nach einem Abbruch durch Claude. Behoben mit einer einzigen Regel: Erst wenn Claude danach etwas ausgibt, gilt eine Eingabe als verarbeitet. Die Schwelle für „als Text genommen“ liegt dafür bei sechs statt zehn Leerzeichen, damit auch die 7 bis 9 nach einem Abbruch verschwinden. Danach liefen eine Million zufällige Abläufe ohne verlorenes Zeichen. Die Regeln und Zahlen zum Aufräumen hat die nächste Nacharbeit noch einmal geändert; massgebend ist die Spezifikation.

Geprüft in der App: 23 Prüfungen zu den Befunden 1, 2, 3 und 6, dazu die früheren mit einer neuen zur Bremse (71), alle bestanden. Dabei fiel eine Verschlechterung durch die Nacharbeit selbst auf und ist behoben: Mit der schwächeren Regel für lange Eingaben wurde ein Menü erst nach 250 statt 100 ms erkannt, wenn darüber nur leere Zeilen standen.

**Nacharbeit nach dem ersten Versuch (2026-12-18):** Der Nutzer hat den Knopf mit dem Installer 0.14.0 am echten Claude ausprobiert. Die Aufnahme begann und brach nach rund einer Sekunde ab, mit „Claude hat nicht zu hören begonnen“; mit von Hand gehaltener Leertaste funktionierte das Diktat. Und der Knopf war ihm zu klein.

- **Keine Frist mehr bis zum Beginn:** THub hatte innert einer Sekunde `listening…` in der Fusszeile verlangt. Seither heisst „nicht begonnen“, dass sich die Leerzeichen als Text sammeln. Die Ursache zeigte erst das Bild vom echten Claude (nächster Abschnitt); die Regeln dieser Runde für Ende, Menüs und Aufräumen sind dort ersetzt.
- **Takt wie eine echte Taste:** nach dem ersten Leerzeichen 250 ms Pause, dann alle 30 ms.
- **Runder Knopf, 28 px, ohne weniger Spalten:** Der FitAddon hält rechts 14 px für den in Claude-Tabs ausgeblendeten Scrollbalken frei (Ticket 58). Die Ansicht rückt bei gleicher Breite um 16 px nach rechts (Klasse `voiced`): diese 14 px und 2 der 6 px Innenabstand der Karte. Das Pulsieren bleibt im Kreis und macht ihn dunkler statt heller, damit das weisse Symbol gut zu sehen bleibt.
- **Geprüft** in der App: 114 Prüfungen zum Knopf bei 100, 150 und 200 % Skalierung (je zwei Fensterbreiten, Schriftgrössen 8 bis 26, Aufgaben-Tab): gleich viele Spalten mit und ohne Knopf, rechts nichts abgeschnitten, Doppelklick, Ziehen und Ctrl+Klick auf einen Link treffen die richtige Zelle. Bildschirmfotos in beiden Designs, beiden Darstellungen und im Aufgaben-Tab angesehen, nicht im Repository.

**Nacharbeit nach dem zweiten Review (2026-12-18):** Ein Bild des echten Claude während der Aufnahme (Leertaste von Hand gehalten) und sieben Befunde. Das nachgemachte Claude in den Tests sieht seither im Normalfall aus wie auf diesem Bild.

- **Was das Bild zeigt:** `listening…` steht rechtsbündig in der Zeile direkt über der oberen Linie, nicht in der Fusszeile. Die Eingabe bleibt erkennbar: `>` am Anfang, beide Linien, an der Schreibmarke ein Pegelbalken; die Leerzeichen verschluckt Claude. Unter der Eingabe stehen eine Leerzeile, der Modus und die laufenden Agenten. Der Nutzer will die Anzeige dort lassen, wo Claude sie zeichnet; THub zeigt keine eigene.
- **Anzeige lesen, wo sie steht** (`dictationShown`): über der Linie nur, wenn sie allein dasteht und am rechten Rand endet, sonst in der ersten Zeile unter der Eingabe (andere Versionen). Ob `keep holding…` und `Transcribing…` am selben Ort stehen, ist nicht belegt.
- **Befund 1, vorher getippt:** Die Leerzeichen blieben stehen, weil das Echo der letzten Taste nicht als Beleg galt. Jetzt wartet ein Klick bis 250 ms nach der letzten Taste und misst dann; nur wenn das Bild sie dann noch nicht zeigt, entfernt THub nichts.
- **Befund 2, Ende unbemerkt:** Verschwindet `listening…` für 250 ms, oder folgt `keep holding…`, ist die Aufnahme zu Ende.
- **Befund 3, Menüs:** Ist die Eingabe 100 ms lang weg, ist Schluss, gleich wie das aussieht, was statt ihr dasteht. Die Suche nach einer Auswahlliste ist weg. Ausgenommen ist nur ein langes Diktat, dessen Eingabe schon das halbe Bild füllte.
- **Befund 4, Umbruch und Hänger:** Die Zählung beginnt nicht mehr neu; gemessen wird vom Klick bis zum Schluss, über einen Umbruch mit etwas Spielraum.
- **Befund 5, versetzter Cursor:** Mitgeschriebener Text und Pegelbalken gelten nicht mehr als Beleg fürs Zuhören, und ein kurz versetzter Cursor ändert nichts.
- **Befund 6, nach `keep holding…`:** Hat Claude etwas angezeigt und damit aufgehört, zählt jedes Leerzeichen seither, auch zwei.
- **Befund 7, eigener Abbruch:** Stehen genau so viele da, wie THub schickte, gehen sie weg, auch drei bis elf.
- **Vereinfacht:** alle Rücktasten in einem Zug statt in mehreren Schritten, eine Ruhezeit statt zweier, keine Erkennung des Pegelbalkens, keine angenommene Aufnahme nach einer Sekunde (der Knopf pulsiert erst, wenn Claude `listening…` zeigt).

Geprüft:

- Am Stand vor dieser Nacharbeit scheiterte zu jedem Befund mindestens ein Test. Eine Million zufällige Abläufe, die Hälfte mit dem Aussehen vom Bild, ohne verlorenes Zeichen.
- In der App mit nachgemachtem `claude`: 35 Prüfungen, darunter zweimal 37 Sekunden Aufnahme mit mitwachsendem Text und Pausen, Ende durch den zweiten Klick und durch Claude (auch minimiert), Rückfrage, langes Menü und Auswahl im Rahmen mitten in der Aufnahme, Diktat aus, langes Diktat im schmalen Aufgaben-Tab.

**Nacharbeit nach dem dritten Review (2026-12-18):** sechs Befunde. Vier sind behoben, jeder mit einem Test, der vorher scheiterte; zwei seltene Fälle stehen unter „Bekannte Grenzen“.

- **Langes Diktat, das im Rahmen scrollt:** Zeigt Claude von einer langen Eingabe nur die letzten Zeilen zwischen den beiden Linien, fehlt das `❯`, und die Aufnahme endete nach 100 ms. Jetzt genügen während der Aufnahme eingerückte Zeilen zwischen zwei Linien, auch wenn die Eingabe nie hoch war.
- **Claude hängt gleich nach dem Klick:** THub schickte bis zu 10 Minuten lang Leerzeichen. Jetzt ist nach 5 Sekunden ohne jede Ausgabe Schluss, solange `listening…` noch nie zu sehen war (`SILENT_MS`).
- **Leerzeichen des Nutzers:** Kam eine Taste von vor dem Klick erst danach im Bild an, konnte THub ein Leerzeichen des Nutzers mitzählen und löschen. War der Anfang nicht zu messen und hat Claude nie zugehört, entfernt es jetzt nichts.
- **Anderer Text in der Zeile der Anzeige:** `listening…` zählt auch, wenn links davon mit mindestens drei Leerzeichen Abstand noch etwas steht.

Geprüft: alle Tests und 100 000 weitere zufällige Abläufe ohne verlorenes Zeichen. In der App liefen die 35 Prüfungen mit dem Aussehen vom Bild nach diesen Änderungen nochmals, alle bestanden.

**Bekannte Grenzen:**

- Steht unter Claudes Eingabe eine Zeile, die mit `❯`, `›` oder `>` beginnt (etwa eine Auswahl in der Liste der Agenten), endet ein Diktat, das höher ist als das ganze Terminal: THub hält sie für eine Rückfrage.
- Zeichnet Claude gleich nach dem Klick länger als 100 ms neu, etwa weil du die Fenstergrösse änderst, endet die Aufnahme ohne Hinweis, und ein paar Leerzeichen können stehen bleiben.
- Scrollt eine lange Eingabe in ihrem Rahmen, beginnt ein Klick keine neue Aufnahme, solange das `❯` nicht zu sehen ist.
- Zeigt Claude `listening…` anderswo als auf dem Bild, läuft die Aufnahme trotzdem; ihr Ende merkt THub dann erst an zwölf gesammelten Leerzeichen, oder gar nicht, wenn Claude sie verschluckt: Der Knopf bleibt rot bis zum zweiten Klick.
- Einzelne Leerzeichen von THub bleiben stehen, wenn ihre Zahl nicht sicher stimmt: nach einem Hänger beim Ende, nach einem schnellen Abbruch gleich vor einem Zeilenumbruch und wenn Claude beim Aufhören gerade Text eingefügt hat.
- Hängt Claude oder kommt alles stark verzögert an, kann es aus Leerzeichen, die beim Ende schon unterwegs waren, noch eine kurze Aufnahme machen. Sie endet von selbst, weil keine mehr folgen.
- Wird ein minimiertes Fenster während einer Aufnahme sichtbar, ohne nach vorne zu kommen, steht der Countdown der Hinweise bis zu deren Ende still.
- Eine Berechtigungs-Rückfrage meldet Claude erst mit ihrem Erscheinen. Ein Leerzeichen, das in diesen Millisekunden schon unterwegs ist, kommt noch an, wie bei einer gehaltenen Taste.
- Stürzt Claude ohne `SessionEnd` ab, können ein paar Leerzeichen am Prompt der Shell stehen.
- Tippt der Nutzer, bevor Claude aufnimmt, bleiben die Leerzeichen davor stehen.
- Nicht in der App geprüft, nur in Tests: ein steuernder Gast, die Tabs eines anderen Rechners, die Grenze von 10 Minuten, der Ruhezustand sowie Absturz und Hängen der Oberfläche (die beiden letzten nur am Code).
