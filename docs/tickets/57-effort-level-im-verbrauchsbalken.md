# 57 – Effort-Level im Verbrauchsbalken

Status: `erledigt` (2026-12-07, Abnahme von Hand siehe `docs/abnahme.md`) · Typ: AFK
Blockiert durch: –
Herkunft: Wunsch des Nutzers am 2026-12-04: Das Effort-Level von Claude soll in der Leiste unten stehen.
Spezifikation: [termhub-v2.md](../specs/termhub-v2.md), User Stories 106 bis 109, Abschnitte „Verbrauchsbalken (Ticket 38)“ und „Präzisierungen aus der Umsetzung (Ticket 38)“; Messung in [claude-hooks.md](../spikes/claude-hooks.md), Abschnitt „Statuszeile (Ticket 38)“

## Ziel

Heute nennt der Verbrauchsbalken das Modell, aber nicht das Effort-Level, mit dem Claude im Tab arbeitet. Claude zeigt es selbst nur zeitweise rechts über der Eingabe („◐ medium · /effort“). Danach muss ich nachfragen oder `/effort` aufrufen. Dabei schickt Claude das Level in jeder Meldung der Statuszeile mit (`effort.level`, siehe `spikes/claude-hooks/samples/StatusLine.json`); THub liest es nur nicht.

Künftig steht es direkt hinter dem Modell:

```
✱ Opus 5.5 · high │ Session ▰▰▰▰▰▱▱▱▱▱▱▱ 38 %  Reset 15:40 │ API $4.12 │ Woche ▰▰▰▱▱▱▱▱▱▱▱▱ 21 %  Reset Mo 09:00
```

## Entscheidung

Der Nutzer hat am 2026-12-04 bestätigt:

- **Hinter dem Modell,** im selben Eintrag und gedämpft: „Opus 5.5 · high“. Verworfen wurde ein eigener Eintrag „Effort high“: Er braucht mehr Platz und müsste im schmalen Fenster früher entfallen.
- **Die Wörter von Claude:** `low`, `medium`, `high`, `xhigh`, `max`, so wie `/effort` sie kennt. Verworfen wurden deutsche Wörter: Für `xhigh` und `max` gibt es keine guten, und sie wichen von `/effort` ab.
- **Nur anzeigen:** Der Balken ändert das Level nicht, der Tooltip nennt `/effort`. Verworfen wurde eine Auswahl per Klick, die `/effort <Stufe>` in Claudes Eingabe tippt; sie könnte eine halb geschriebene Nachricht zerstören.

Beim Schreiben des Tickets festgelegt (so umsetzen; eine Abweichung in den Hinweisen aus der Umsetzung begründen):

- **Pro Tab, wie das Modell:** Das Level gehört zum Claude-Tab (`TabUsage`), nicht zum Konto. Es wird nicht gespeichert. Ein pausierter Tab zeigt es nach einem Neustart von THub erst wieder, wenn Claude sich meldet, wie heute Modell und Kosten.
- **Das Level folgt der letzten Meldung:**
  - Eine Meldung mit brauchbarem `effort.level` setzt das Level. Brauchbar heisst: eine Zeichenkette, die nach dem Trimmen nicht leer ist.
  - Nennt eine Meldung ein Modell, aber kein brauchbares `effort.level`, entfällt das Level. Dann kennt das Modell vermutlich keine Stufen, und das alte Level darf nicht stehen bleiben.
  - Eine Meldung ohne Modell ändert das Level nicht.

  Damit weicht die Regel von Modell und Kosten ab, bei denen bleibt, was einer Meldung fehlt.
- **Unbekannte Werte,** etwa eine künftige Stufe, stehen da, wie Claude sie meldet. THub prüft nicht gegen eine Liste.
- **Schmales Fenster:** Das Level bleibt auf jeder Stufe stehen, wie das Modell. Resets, Mini-Balken und Kosten entfallen in derselben Reihenfolge wie heute. `LEVELS` bekommt keine neue Stufe.
- **Tooltip:** eine Zeile „Effort“ direkt unter „Modell“, etwa „high · ändern mit /effort“.
- **Ohne Level** (ältere Claude-Version, Modell ohne Stufen, noch keine Meldung) steht nur das Modell da, wie heute und ohne „·“. Ohne Modellnamen gibt es auch kein Level, nie ein einzelnes „· high“.

## Was gebaut wird

1. **Messung** mit dem installierten Claude Code, aufgebaut wie `spikes/claude-hooks/statuszeile.mjs` (eigener Empfänger, eigene Datei per `--settings`, `--model haiku`, ohne die geerbten `CLAUDE*`- und `THUB_*`-Variablen, harte Zeitgrenze). Dazu ein neues Szenario `effort` ohne Prompt; `/effort` schickt keine Anfrage an die API. Es klärt:
   - Welche Werte stehen in `effort.level`?
     - nach `/effort low`, `medium`, `high`, `xhigh` und `max`;
     - wenn das Modell eine Stufe nicht kennt;
     - nach einem Start mit `--effort high`.
   - Ruft Claude die Statuszeile nach `/effort` sofort neu auf oder erst mit der nächsten Antwort? Laut Programm ruft es sie bei jeder Änderung des Aufwands neu auf, um 300 ms entprellt; gemessen ist das bisher nicht.
   - Fehlt `effort` manchmal, etwa bei einem Modell ohne Stufen?

   Die Befunde kommen als Nachtrag in den Abschnitt „Statuszeile (Ticket 38)“ von `docs/spikes/claude-hooks.md`, die Zeitachse nach `spikes/claude-hooks/befunde-statuszeile.json`. Widerspricht die Messung einer Festlegung oben (etwa weil `effort` auch bei Modellen mit Stufen manchmal fehlt), wird die Regel angepasst und in den Hinweisen aus der Umsetzung begründet.
2. **Kern** (`src/main/workspace/usage.ts`, reine Funktionen):
   - `StatusLineReport` bekommt `effort?: string`. `readStatusLine` liest `effort.level` tolerant: Ist es kein Objekt, keine Zeichenkette oder leer, fehlt es.
   - `TabUsage` in `src/shared/types.ts` bekommt `effort?: string`. `nextTabUsage` wendet die Regel oben an und liefert dasselbe Objekt, wenn sich nichts ändert; sonst schickt der Kern unnötige Ereignisse `usage`.
   - Sonst ändert sich im Kern nichts. `claudeStatusLine` in `workspace.ts` übernimmt die Angaben des Tabs schon heute über `nextTabUsage`, und zwar nur aus der eigenen Session des Tabs (`fromTabSession`).
3. **Oberfläche** (`src/renderer/usage/`):
   - In `usageItems.ts` bekommt der Eintrag `model` ein Feld `effort?: string`, gesetzt nur mit Modellnamen. Der Tooltip bekommt die Zeile „Effort“ direkt nach „Modell“. Ein Level allein zählt nicht als Angabe: Ohne Modell, Kosten und Limits bleibt es bei „Noch keine Angaben von Claude“.
   - In `UsageBar.tsx` (`UsageItem`, Fall `model`) stehen hinter dem Namen ein „·“ und das Level in einem eigenen `span` (`usage-effort`). Beide sind gedämpft wie die Resets (`--text-faint`), im hellen und im dunklen Design. Ohne Level steht nichts da.
   - Das Messen der Stufen (`fitLevel`) berücksichtigt das Level von selbst, weil es auf jeder Stufe steht. Zu prüfen ist, dass die Zeile mit „xhigh“ auch im schmalen Fenster nicht umbricht.
4. **Doku:**
   - Im Handbuch, Abschnitt „Verbrauchsbalken“: die Beispielzeile mit „· high“, ein neuer Punkt „Effort“ und der Tooltip. Der Punkt sagt, was das Level ist, dass es so heisst wie bei `/effort`, dass man es mit `/effort` ändert und wann der Balken eine Änderung zeigt (nach der Messung).
   - In der Spezifikation `termhub-v2.md`:
     - die neue User Story 114 im Abschnitt „Verbrauchsbalken“: „Als Nutzer möchte ich hinter dem Modell das Effort-Level sehen, mit dem Claude im angezeigten Tab arbeitet, damit ich nicht nachfragen muss.“;
     - ein Absatz „Präzisierungen aus der Umsetzung (Ticket 57)“;
     - Ticket 57 in der Liste der Erweiterungen am Anfang.
   - In `docs/entwicklung.md`: die Zeile `usage/` der Tabelle und die Tests.
   - In `CHANGELOG.md` unter „Unveröffentlicht“, „Neu“ (57).

## Akzeptanzkriterien

- [x] Die Messung mit dem installierten Claude Code ist ausgeführt und dokumentiert: die Werte, der Takt nach `/effort` und ob `effort` fehlen kann.
- [x] Reine Tests in `test/workspace/usage.test.ts`:
  - `readStatusLine` liest `effort.level`;
  - `null`, eine Zahl, eine leere Zeichenkette, ein fehlendes `effort` und `effort` ohne `level` fallen weg;
  - `nextTabUsage` setzt, ersetzt und entfernt das Level nach der Regel oben und liefert ohne Änderung dasselbe Objekt.
- [x] Tests des Kerns mit echten HTTP-Anfragen an `/claude/statusline`, wie die übrigen Tests zum Verbrauchsbalken:
  - Das Level steht in `usage.tabs` beim Tab.
  - Eine neue Meldung mit anderem Level kommt als Ereignis `usage`.
  - Ein zweiter Tab hat sein eigenes Level.
  - Eine Meldung aus einer fremden Session ändert es nicht.
- [x] Reine Tests in `test/renderer/usageItems.test.ts`:
  - der Eintrag `model` mit und ohne Level auf allen vier Stufen;
  - ohne Modellnamen kein Level;
  - die Tooltip-Zeile „Effort“ direkt nach „Modell“, ohne Level keine.
- [x] Ein Markup-Test des Balkens (`renderToStaticMarkup`): „Opus 5.5“, „·“ und „high“ im Eintrag des Modells; ohne Level kein „·“.
- [x] In der Test-App über CDP (Spielregeln in [`README.md`](README.md), Ablauf „Verbrauchsbalken prüfen“ in `docs/entwicklung.md`):
  - Das JSON der Statuszeile mit `effort.level` `high` an `/claude/statusline` schicken: Der Balken zeigt „Opus 5.5 · high“.
  - Danach mit `xhigh`, dann ohne `effort`: Der Balken folgt jeweils.
  - Je ein Screenshot per `PrintWindow` hell und dunkel.
  - Bei einem Fenster in Mindestgrösse bleibt die Zeile einzeilig, und das Level bleibt sichtbar.
- [x] Der gespeicherte Zustand ändert sich nicht (kein neues Feld in `schema.ts`).
- [x] Die bisherigen Tests laufen weiter.
- [x] Handbuch, Spezifikation, `docs/entwicklung.md` und Changelog beschreiben das Level.
- [x] Typecheck, `npm test` und der Build sind grün.

## Abnahme von Hand

- [ ] In einem Claude-Tab steht hinter dem Modell das Level, etwa „Opus 5.5 · high“.
- [ ] `/effort low` ändert die Anzeige, je nach Messung sofort oder mit der nächsten Antwort.
- [ ] Zwei Claude-Tabs mit verschiedenen Levels: Beim Wechsel zeigt der Balken das Level des angezeigten Tabs.
- [ ] Der Tooltip nennt „Effort“ mit „ändern mit /effort“.
- [ ] Das Aussehen stimmt hell und dunkel, auch in einem schmalen Fenster.

## Hinweise

- **Ausserhalb dieses Tickets:**
  - das Level im Balken ändern;
  - das Level im Tooltip des Tabs oder in der Tab-Leiste;
  - andere Felder der Statuszeile (`thinking`, `fast_mode`, `context_window`);
  - das Level speichern.
- Die Spielregeln aus [`README.md`](README.md) gelten, besonders diese: geerbte `THUB_*` entfernen, Testmodus (`THUB_TEST_HIDDEN=1` und `THUB_TEST_DATA_DIR`), keine Eingaben über den Desktop, ein zufälliger hoher Debug-Port. Die Messung startet nur das selbst gestartete `claude` und beendet auch nur dieses.
- Nach der Umsetzung folgt das Review (`/code-review`, Stufe high). Die Befunde werden eingearbeitet und danach committet.
- Fundstellen:
  - JSON der Statuszeile: `spikes/claude-hooks/samples/StatusLine.json` (`"effort": { "level": "medium" }`), Messskript `spikes/claude-hooks/statuszeile.mjs`, Befunde `docs/spikes/claude-hooks.md`, Abschnitt „Statuszeile (Ticket 38)“, Punkte 6 und 8;
  - Kern: `readStatusLine`, `nextTabUsage` und `StatusLineReport` in `src/main/workspace/usage.ts`, `claudeStatusLine` in `src/main/workspace/workspace.ts`, `TabUsage` in `src/shared/types.ts`;
  - Oberfläche: `usageBarItems`, `usageTooltip` und `UsageBarItem` in `src/renderer/usage/usageItems.ts`, `UsageItem` in `src/renderer/usage/UsageBar.tsx`, `.usage-model`, `.usage-value` und `.usage-reset` in `src/renderer/styles/app.css`;
  - Tests: `test/workspace/usage.test.ts`, `test/renderer/usageItems.test.ts`, Hilfen in `test/support/claudeTab.ts` (`statusLine`).

## Hinweise aus der Umsetzung

- **Die Messung bestätigt beide Festlegungen** (Claude Code 2.1.337, `docs/spikes/claude-hooks.md`, „Effort-Level (Ticket 57)“):
  - Claude meldet das Level rund eine halbe Sekunde nach `/effort`, ohne Antwort der API. Der Balken folgt also sofort.
  - `effort` fehlt genau bei einem Modell ohne Stufen (gemessen mit Haiku 4.5). Darum entfällt das Level mit einer Meldung, die ein Modell, aber kein Level nennt.
  - `effort.level` ist die wirksame Stufe. Mit Sonnet 4.6, das `xhigh` nicht kennt, meldet Claude nach `/effort xhigh` `high`; nach `/effort auto` steht die Vorgabe des Modells da. Das Handbuch sagt das.
- **Abweichung bei der Messung:** Sie läuft nicht mit der Konfiguration des Nutzers wie die übrigen Läufe von `statuszeile.mjs`. `/effort` und `/model` speichern ihre Wahl in der `settings.json`; die Messung hätte also die Vorgaben des Nutzers verstellt. Die Läufe `effort` und `effort-start` haben eigene Ordner, einen Platzhalter-Schlüssel und einen Empfänger statt der API.
- **`statuszeile.mjs samples`** behält jetzt die Einträge von Läufen, deren Rohdaten nicht mehr da sind. Vorher hätte ein neuer Lauf die Befunde aus Ticket 38 gelöscht.
- **User Story 114** statt 110: Die Nummern 110 bis 113 waren schon vergeben.
- **Geprüft in der Test-App über CDP,** je einmal mit einem Konto und mit zwei Konten (Kontoname „Beispielfirma · nicht angemeldet“), mit Session und Woche auf 100 % und dreistelligen Kosten:
  - „Opus 5.5 · high“ in der Farbe der Resets, hell und dunkel; der Tooltip mit „Effort“ direkt nach „Modell“;
  - der Wechsel auf `xhigh`, auf ein Modell ohne Stufen und zurück; zwei Tabs mit eigenem Level; kein Balken im normalen Terminal;
  - bei 1000, 900, 800, 700 und 600 px Breite eine Zeile, 26 px hoch, nichts abgeschnitten, das Level sichtbar.

  Die Bilder stammen aus `Page.captureScreenshot` statt `PrintWindow`, die Fensterbreiten aus `Emulation.setDeviceMetricsOverride`, wie bei Ticket 56.

### Nacharbeit nach dem Review (2026-12-07)

Das Review (`/code-review`, Stufe high) fand keine Fehler im Code, aber vier kleine Punkte.

Behoben:

- Handbuch und der Kommentar zu `usageBarItems` sagten noch, ohne Abo stünden „nur Modell und Kosten“ da; das Effort-Level steht dort auch.
- `docs/entwicklung.md` behauptete, eine Meldung ohne die Kennung aus `/claude/launch` zähle nicht. Richtig ist: Eine fremde `session_id` zählt nicht, eine fehlende schon.
- Drei Kommentare (`UsageBar`, `fromTabSession`, das Zurücksetzen der Claude-Zuordnung) nannten das Effort-Level noch nicht.

Nicht geändert:

- **Weniger Platz im schmalsten Fenster:** Weil das Level auf jeder Stufe bleibt, ist die knappste Zeile mit „medium“ 58 px breiter. In der Test-App nachgemessen bei 600 px Breite, mit zwei Konten:
  - Mit „Opus 5.5“ passt die Zeile bei angemeldetem Konto auch mit einem Namen wie „Beispielfirma Schweiz AG“.
  - Mit einem langen Modellnamen (angenommen „Opus 5.5 (1M context)“) passt sie mit „Inacta“, mit „Beispielfirma Schweiz AG“ oder dem Zusatz „· nicht angemeldet“ aber nicht mehr; rechts wird das Wochenlimit angeschnitten.
  - Mit „Beispielfirma Schweiz AG · nicht angemeldet“ passt sie schon ohne Level nicht, also auch vor diesem Ticket nicht.

  Der Nutzer hat gewählt, dass das Level so lange steht wie das Modell. In einem etwas breiteren Fenster ist alles wieder da, und der Tooltip nennt die Limits immer.
