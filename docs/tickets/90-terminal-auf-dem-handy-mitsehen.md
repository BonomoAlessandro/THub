# 90 – Terminal auf dem Handy mitsehen

Status: `ready-for-agent` · Typ: AFK
Blockiert durch: 89
Herkunft: Spezifikation „App fürs Android-Handy“ vom 2026-12-24.
Spezifikation: [android-app.md](../specs/android-app.md), User Stories 15 und 16; „Bedienung“, „Gestaltung“; [fernsteuerung.md](../specs/fernsteuerung.md), „Spiegel und Bild“, „Übertragung und Limit“; Aussehen: `prototype/app/`, „Tab“

## Ziel

Ich tippe in der Übersicht auf einen Tab und sehe seinen Inhalt live, Claude ebenso wie eine Shell. Am Rechner ändert sich dadurch nichts: Der aktive Tab bleibt, die Grösse bleibt, niemand verliert die Steuerung.

## Was gebaut wird

1. **Tab öffnen:** Name, Status und Zurück oben, darunter das Terminal. Wischen vom Rand und die Zurück-Taste von Android führen zur Übersicht. Der Name öffnet das Blatt „Tabs auf Zuhause“ mit allen Tabs in der Reihenfolge der Leiste, eingerückt nach Gruppen, mit Status und Haken am gezeigten; Antippen wechselt.
2. **Eigener Tab beim Zuschauen:** Die Gast-Seite meldet dem Gastgeber heute immer den gemeinsamen aktiven Tab. Für das Handy meldet sie den, den ich dort gewählt habe; der Gastgeber nimmt das schon an (`watch`). Der gemeinsame aktive Tab ändert sich dabei nicht, und ein pausierter Claude-Tab setzt nicht fort, sondern zeigt „pausiert“.
3. **Ansicht:** xterm.js wie beim Notebook, aufgebaut aus dem Bild, danach alles ab der nächsten Nummer; Antworten an Programme bleiben unterdrückt.
   - Vorgabe ist die Ausgabe umgebrochen auf die Breite des Handys, soweit Ticket 84 es für machbar befunden hat; am Rechner ändert sich nichts. „Originalbreite“ schaltet um und nennt die Spalten und Zeilen des Rechners.
   - In Originalbreite passt anfangs die ganze Breite auf den Bildschirm, soweit die Schrift lesbar bleibt; darunter gilt die kleinste lesbare Schrift, und man verschiebt den Ausschnitt.
   - Zwei Finger ändern die Schrift, ein Finger blättert im Verlauf bzw. verschiebt den Ausschnitt. Ein Knopf springt ans Ende, wenn man nicht dort ist.
   - Langes Drücken markiert; „Kopieren“ erscheint in der Leiste oben, nicht über dem Text, und legt den Text in die Zwischenablage des Handys.
   - Links: Tippen öffnet nach einer Rückfrage mit der ganzen Adresse. Zeigt sie auf den Rechner selbst, kommt der bestehende Hinweis.
4. **Sparsam:** Ausgabe kommt nur für den angezeigten Tab, nur im Vordergrund und nur freigeschaltet. Quittungen und Rückstau wie beim Notebook. Ein Handy mit langsamer Verbindung bremst weder die Shell noch einen anderen Gast.
5. **Unterbrochen:** Das letzte Bild verliert die Farbe und bleibt lesbar, mit „Verbindung unterbrochen, wird neu aufgebaut“, ohne Netz am Handy mit diesem Grund; danach kommt ein neues Bild.
6. **Verbrauch** des Claude-Tabs mit Modell und Effort-Level in einer Zeile, ausklappbar. Wird es eng, fällt das Effort-Level weg.
7. **Doku:** `docs/entwicklung.md`.

## Akzeptanzkriterien

- [ ] Tests mit echtem Spiegel und dem Gast-Kern der App: Der Inhalt des Terminals ist derselbe wie beim Gastgeber (Zellen, Farben, Cursor, Modi, Puffer), auch mit Bild mitten in der Ausgabe, im Vollbild und nach einem Grössenwechsel.
- [ ] Ein anderer Tab als der aktive: Das Handy sieht ihn, der gemeinsame aktive Tab, die Steuerung und alle Grössen bleiben. Ein Notebook sieht gleichzeitig den aktiven.
- [ ] Ein pausierter Claude-Tab wird durch das Ansehen auf dem Handy nicht fortgesetzt.
- [ ] Keine Ausgabe an das Handy bei gesperrter Sitzung, im Hintergrund, in der Übersicht und mit der Kennung des Aufgaben-Tabs.
- [ ] Sperrt sich die Sitzung beim Ansehen, ist das Terminal sofort weg, auch aus dem Speicher der Seite.
- [ ] Reine Tests der Gesten: blättern, verschieben und vergrössern schliessen sich nicht gegenseitig aus; kleinste und grösste Schrift; Drehen des Handys behält die Stelle.
- [ ] Eine aufgezeichnete, ständig zeichnende Claude-Session (Aufnahme aus Ticket 59) läuft im Emulator zehn Minuten flüssig; Zahl der Nachrichten wie beim Notebook.
- [ ] Im Emulator gegen eine Test-App von THub: cmd mit laufender Ausgabe, ein Vollbildprogramm, das nachgemachte Claude mit Rückfrage. Bildschirmfotos hell und dunkel, Hoch- und Querformat.
- [ ] Typecheck, `npm test`, `npm run test:app` und der Build sind grün.

## Abnahme von Hand

- [ ] Einen laufenden Claude-Tab am Handy ansehen, während am Rechner jemand arbeitet: Am Rechner ändert sich nichts. (T90)
- [ ] Mit zwei Fingern vergrössern, blättern, drehen; ein langes Gespräch ist lesbar. (T90)

## Hinweise

- **Ausserhalb dieses Tickets:** Eingaben (91). Berührungen gehen nie ans Programm.
- Terminal-Ausgabe ist fremder Inhalt: Sie darf in der Seite nur über xterm.js erscheinen, nie als HTML, und kann keine Aufrufe der Brücke auslösen.
- `@xterm/xterm` bleibt genau dieselbe Version wie in THub, weil Bild und Serialisierer interne Felder benutzen (Spezifikation der Fernsteuerung, „Spiegel und Bild“).
- Fundstellen: `src/renderer/remote/RemoteTerminal.tsx`, `guestScreen.ts` (`fitScale`), `remoteMouse.ts`; `src/main/remote/guestSide.ts` (`watch`); `src/shared/terminalImage.ts`, `terminalAnswers.ts`; `src/main/remote/hostSide.ts`.
