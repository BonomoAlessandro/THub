# 81 – Sprach-Knopf neben Claudes Eingabe

Status: `in Arbeit` (seit 2026-12-18) · Typ: AFK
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

- [ ] Der Knopf steht in jedem eigenen Claude-Tab und im Aufgaben-Tab neben der Eingabe, in beiden Darstellungen. Er fehlt in normalen Terminals, bei Tabs anderer Rechner und bei ausgeschalteter Einstellung.
- [ ] Die Spaltenzahl des Terminals ist mit und ohne Knopf gleich. Der Knopf steht links von der Eingabe und verdeckt keine Spalte, auch nicht das `❯`.
- [ ] Ein Klick schickt Leerzeichen im festgelegten Takt, der zweite beendet sie sofort. THub sendet nie Enter, und der Fokus bleibt im Terminal.
- [ ] Taste, Tabwechsel, Ende von Claude, Schliessen des Tabs, Ausschalten der Einstellung und die Zeitgrenze beenden die Aufnahme; danach kommt kein Leerzeichen mehr an. Je ein Test.
- [ ] Im Status `waiting` und ohne sichtbare Eingabe schickt ein Klick nichts.
- [ ] Bei ausgeschaltetem Diktat, `tap`, fehlender und kaputter `settings.json` schickt ein Klick nichts und zeigt den Hinweis. THub schreibt die Datei nie.
- [ ] Beginnt keine Aufnahme, sind die Leerzeichen von THub wieder weg, und der Text, der vorher in der Eingabe stand, ist unverändert.
- [ ] Die Einstellung wirkt sofort, übersteht einen Neustart und ist im Export enthalten. Eine ältere Exportdatei ohne das Feld lässt sich weiter importieren.
- [ ] In der App im Testmodus mit nachgemachtem `claude` geprüft, das die Fusszeile nachstellt und die Leerzeichen zählt. Kein echtes Claude, kein echtes Mikrofon. Bildschirmfotos hell und dunkel, nicht im Repository.
- [ ] Typecheck, `npm test` und Build grün; die Doku ist nachgeführt.

## Abnahme von Hand

- [ ] In einem Claude-Tab auf das Mikrofon klicken, einen Satz sprechen, nochmals klicken: Der Text steht in der Eingabe, Enter schickt ihn ab. (T81)
- [ ] Ein längeres Diktat mit Sprechpausen bricht nicht von selbst ab. (T81)
- [ ] Während Claude arbeitet und bei mehrzeiliger Eingabe steht der Knopf ruhig neben der Eingabe und stört beim Tippen nicht. (T81)
- [ ] Nach `/voice off` zeigt ein Klick den Hinweis, und in der Eingabe steht nichts Neues. (T81)
- [ ] Den Schalter in den Einstellungen aus- und wieder einschalten: Der Knopf verschwindet und kommt sofort wieder. (T81)
