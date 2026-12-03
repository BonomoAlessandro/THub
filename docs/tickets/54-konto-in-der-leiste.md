# 54 – Konto in der Leiste: anzeigen, wechseln und Limits pro Konto

Status: `ready-for-agent` · Typ: AFK
Blockiert durch: 53
Herkunft: Spezifikation „Mehrere Claude-Konten“ vom 2026-12-03, dritter Schritt der Umsetzung.
Spezifikation: [claude-konten.md](../specs/claude-konten.md), User Stories 35 und 40 bis 53; Abschnitte „Konto für einen Start“ (Schritt 2), „Konto wechseln“, „Leiste unten“, „Datenmodell“ (Limits, Einstellung „Verbrauchsbalken“)

## Ziel

Die Leiste unten in Claude-Tabs zeigt, mit welchem Konto der aktive Tab läuft, und dort wechsle ich es. Der Verbrauchsbalken zeigt die Limits genau dieses Kontos und lässt sich nicht mehr ausschalten.

```
┌───────────────────────────────────────────────────────────────────────────────────┐
│ (Claude im Tab)                                                                   │
├───────────────────────────────────────────────────────────────────────────────────┤
│ Privat ▾ │ Opus 5.5 │ 5 h ▮▮▮▮▯▯▯▯▯▯▯▯ 32 % · 2 h 10 min │ Woche ▮▯▯▯▯▯▯▯▯▯▯▯ 8 % │
└───────────────────────────────────────────────────────────────────────────────────┘
          ┌──────────────────────────┐
          │ ✓ Privat                 │
          │   Firma                  │
          │ ──────────────────────── │
          │   Konten verwalten …     │
          └──────────────────────────┘
```

## Was gebaut wird

1. **Verbrauchsbalken immer an:**
   - Die Einstellung „Verbrauchsbalken“ fällt weg (Schalter in den Einstellungen, Feld in den Einstellungen des Zustands). Ein gespeichertes `usageBar: false` wird übergangen.
   - Die Hook-Datei, die der Starter mitgibt, enthält immer die eigene Statuszeile von THub; die Datei ohne Statuszeile entfällt, wenn nichts anderes sie braucht.
   - **Sichtbarkeit** (Präzisierung des Nutzers vom 2026-12-03): Der Balken erscheint immer, wenn der aktive Tab eine Claude-Session hat (Claude-Tab, auch der Aufgaben-Tab), und nur dann. In einem normalen Terminal-Tab gibt es ihn nicht; endet Claude in einem Tab und wird er wieder ein normales Terminal, verschwindet der Balken. Er hängt also nur noch an der Art des aktiven Tabs, nicht mehr an einer Einstellung.
2. **Limits pro Konto** im Workspace-Kern:
   - Jede Meldung an `/claude/statusline` gehört zum Konto der Session des meldenden Tabs (Claude-Zuordnung aus Ticket 53). Die Regel aus Ticket 38 „pro Limit gewinnt der neuere Stand“ gilt je Konto.
   - Im Zustand für die Oberfläche: die Limits je Konto mit Herkunft (Tab, Zeitpunkt). Nur im Arbeitsspeicher, wie heute.
   - Der Balken zeigt die Limits des Kontos des aktiven Tabs; ein Konto ohne Meldung zeigt „noch keine Angaben“ wie heute vor der ersten Antwort.
3. **Kontoname in der Leiste:**
   - Erst ab zwei Konten: links im Balken der Name des Kontos des aktiven Tabs, als Knopf mit Pfeil.
   - Tooltip: „<E-Mail-Adresse> · <Organisation>“, wie Claude sie meldet, bzw. „nicht angemeldet“. Bei einem nicht angemeldeten Konto steht im Balken „<Name> · nicht angemeldet“.
   - Der Tooltip des übrigen Balkens nennt darunter für jedes andere Konto den letzten Stand mit Name und Zeit (etwa „Firma: 5 h 40 %, Woche 12 % · Stand 10:45“) bzw. „noch keine Angaben“.
   - Mit nur einem Konto sieht der Balken aus wie heute.
4. **Auswahl:** Ein Klick auf den Kontonamen öffnet ein Menü wie die übrigen Menüs von THub: alle Konten (das aktuelle mit Haken), ein Trenner, „Konten verwalten …“ (öffnet die Einstellungen beim Abschnitt „Claude-Konten“ aus Ticket 53). Der Anmeldestand wird beim Öffnen neu geholt.
5. **Wechsel:**
   - Die Wahl eines anderen Kontos zeigt eine Rückfrage: „Claude in diesem Tab mit dem Konto <Name> neu starten? Das Gespräch beginnt neu.“ Arbeitet Claude gerade („arbeitet“ am Tab), steht eine Warnung dabei. „Abbrechen“ ändert nichts.
   - Nach der Bestätigung setzt der Kern das **von Hand gewählte Konto des Tabs** (neu, je Tab in `state.json`) und beendet den Claude-Prozess des Tabs samt Kindprozessen (der Kern kennt ihn aus `/claude/started`); die Shell bleibt.
   - Nach `/claude/exit` schreibt der Kern den Startbefehl für eine neue Session in die Shell, wie der Aufgaben-Tab beim ersten Öffnen.
   - Läuft im Tab kein Claude (pausierter Tab, der noch nicht fortgesetzt wurde, oder Claude schon beendet), setzt der Kern nur das Konto und startet eine neue Session statt fortzusetzen.
   - Endet Claude nicht innert einer kurzen Frist (Vorschlag 5 s), zeigt THub einen Fehler-Hinweis und lässt das Konto des Tabs unverändert.
   - Das alte Gespräch bleibt im Ordner des alten Kontos; THub setzt es nicht mehr fort.
   - Gilt auch für den Aufgaben-Tab.
6. **Von Hand gewähltes Konto beim Start:** In der Auflösung aus Ticket 53 kommt es als zweiter Schritt dazu: bekannte Session → von Hand gewähltes Konto des Tabs → Regel → Standard-Konto. Es bleibt beim Tab, auch für spätere neue Sessions und nach einem Neustart, bis zum nächsten Wechsel. Ein von Hand gewähltes, inzwischen entferntes Konto gilt als nicht gewählt.
7. **Entfernen eines Kontos** (Ticket 53) zählt auch Tabs mit, die es von Hand gewählt haben.
8. **Neue Fähigkeit eines Ports:** Claude-Prozess eines Tabs beenden, nur den gemeldeten Prozess und seine Kinder. Im Betrieb über den Prozessbaum wie beim Schliessen eines Tabs, im Test aufgezeichnet.
9. **Doku:** Handbuch (Verbrauchsbalken ohne Schalter, Kontoname, Auswahl, Wechsel; dass THub die eigene Statuszeile des Nutzers in Claude-Tabs nie zeigt), Spezifikation von THub 2 und Ticket 38 (Schalter entfällt), `docs/entwicklung.md` (Testmodus: Wechsel prüfen), Changelog (ergänzt der Koordinator).

## Akzeptanzkriterien

- [ ] Kern-Tests mit der echten lokalen Schnittstelle (`test/workspace/`):
  - Meldungen der Statuszeile zweier Konten vermischen sich nicht; der Stand im Zustand ist je Konto; ein Konto ohne Meldung hat keinen Stand;
  - die Hook-Datei enthält die Statuszeile auch mit gespeichertem `usageBar: false`;
  - Wechsel: Rückfrage ist Sache der Oberfläche; der Befehl beendet den Claude-Prozess (Port aufgezeichnet), nach `/claude/exit` steht der Startbefehl in der Shell, der nächste `/claude/launch` nennt den Ordner des neuen Kontos;
  - Wechsel ohne laufendes Claude (pausierter Tab): neue Session statt Fortsetzen;
  - Claude endet nicht: Fehler-Hinweis, Konto unverändert;
  - von Hand gewähltes Konto vor Regel, bleibt für spätere Sessions und über einen Neustart; entferntes Konto gilt als nicht gewählt;
  - Entfernen eines Kontos, das ein Tab von Hand gewählt hat, wird abgelehnt.
- [ ] Markup (`renderToStaticMarkup`): Balken mit einem Konto (wie heute) und mit zwei Konten (Kontoname, Pfeil, Tooltip angemeldet und nicht angemeldet, „<Name> · nicht angemeldet“); Tooltip mit den Ständen anderer Konten und „noch keine Angaben“; Menü der Auswahl mit Haken und „Konten verwalten …“; Rückfrage mit und ohne Warnung; Einstellungen ohne Schalter „Verbrauchsbalken“; Balken in einem Claude-Tab auch mit gespeichertem `usageBar: false`, kein Balken in einem normalen Terminal-Tab.
- [ ] In der Test-App über CDP auf der eigenen Seite (Aufbau wie in Ticket 53, nachgemachtes `claude`, das `CLAUDE_CONFIG_DIR` ausgibt und wartet):
  - Sichtbarkeit: Ein cmd-Tab ohne Claude hat keinen Balken; wird er über `/claude/launch` und `SessionStart` zum Claude-Tab, erscheint der Balken; nach dem Ende von Claude (`SessionEnd`, `/claude/exit`) ist er wieder weg. Mit gespeichertem `usageBar: false` erscheint er trotzdem.
  - Zwei Konten, ein Claude-Tab: Der Balken nennt das Konto; das Menü zeigt beide.
  - Wechsel mit Rückfrage: Das nachgemachte Claude endet, ein neues startet und nennt den Ordner des anderen Kontos; der Balken nennt das neue Konto.
  - Neustart der Test-App: Der Tab bleibt beim gewählten Konto.
  - Meldungen an `/claude/statusline` aus zwei Tabs mit verschiedenen Konten: Der Balken zeigt je nach aktivem Tab die passenden Limits, der Tooltip den anderen Stand.
  - Bildschirmfotos hell und dunkel, mit offenem Menü und mit der Rückfrage.
- [ ] Die bisherigen Tests laufen weiter, auch Verbrauchsbalken, Lage der Hinweise über dem Balken und Fortsetzen.
- [ ] Handbuch, Spezifikation von THub 2 und `docs/entwicklung.md` beschreiben das Verhalten.
- [ ] Typecheck, `npm test`, `npm run test:shells` und der Build sind grün.

## Abnahme von Hand

- [ ] Zwei angemeldete Konten: Der Balken nennt das Konto des aktiven Tabs; der Tooltip die E-Mail-Adresse.
- [ ] Die Limits im Balken stimmen für beide Konten mit claude.ai überein.
- [ ] Wechsel in einem laufenden Tab: Rückfrage, neue Session mit dem anderen Konto (in Claude mit `/status` prüfen).
- [ ] Wechsel, während Claude arbeitet: Warnung in der Rückfrage.
- [ ] THub neu starten: Der Tab bleibt beim gewählten Konto.
- [ ] Aussehen hell und dunkel.

## Hinweise

- **Ausserhalb dieses Tickets:** ein Gespräch ins andere Konto mitnehmen; Konto pro Gruppe; Kürzel oder Farbe am Tab; Limits anderer Konten über einen Neustart.
- Die Spielregeln aus [`README.md`](README.md) gelten, besonders: geerbte `THUB_*` entfernen, Testmodus, harte Zeitgrenzen, nie fremde Prozesse beenden (das Beenden im Test nur am eigenen nachgemachten `claude`).
- Fundstellen:
  - Verbrauchsbalken: Kern `src/main/workspace/usage.ts`, Oberfläche `src/renderer/usage/UsageBar.tsx` und `usageItems.ts`, Regel `src/shared/usage.ts`; Hook-Datei mit und ohne Statuszeile in `src/main/hookFile.ts` und im Workspace-Kern bei `claudeLaunch`;
  - Einstellung „Verbrauchsbalken“: `src/main/workspace/schema.ts`, `src/renderer/settings/SettingsDialog.tsx`, `src/renderer/App.tsx`;
  - Menüs: `src/renderer/popup/Menu.tsx`; Rückfragen: `src/renderer/popup/Dialog.tsx`, Vorbild `src/renderer/tabs/CloseDialog.tsx`;
  - Claude-Prozess eines Tabs: `claudePid` im Workspace-Kern, Prozess-Sonde `src/main/processProbe.ts`, `src/main/workspace/processRules.ts`; Startbefehl für eine neue Session: `newSessionCommand` in `src/main/workspace/resume.ts`;
  - Lage der Hinweise über dem Balken: `src/renderer/toasts/useStackPlacement.ts`;
  - Tests: `test/workspace/usage.test.ts`, `test/renderer/usageItems.test.ts`, `test/workspace/tasksTab.test.ts`.
