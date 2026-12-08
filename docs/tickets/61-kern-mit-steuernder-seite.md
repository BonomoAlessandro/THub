# 61 – Umbau: Der Workspace-Kern kennt mehrere Seiten, und eine steuert

Status: `ready-for-agent` · Typ: AFK
Blockiert durch: –
Herkunft: Spezifikation „Fernsteuerung zwischen Rechnern“ vom 2026-12-07, Vorarbeit für das Steuern. Aus dem Review vom 2026-12-08: Der Umbau des Kerns ist gross genug für ein eigenes Ticket.
Spezifikation: [fernsteuerung.md](../specs/fernsteuerung.md), „Steuerung im Workspace-Kern“, „Hinweise“ → „Angeschaut“

## Ziel

Der Workspace-Kern geht an vielen Stellen davon aus, dass es genau eine Oberfläche gibt: eine Ansicht mit einer Grösse pro Tab, ein Fenster im Vordergrund, ein aktiver Tab. Nach diesem Umbau kennt er mehrere Seiten, von denen genau eine steuert. Im Betrieb gibt es weiterhin nur den eigenen Rechner, und für den Nutzer ändert sich nichts. Ticket 67 schliesst danach einen Gast an, ohne den Kern noch einmal umzubauen.

## Was gebaut wird

1. **Seiten:** der eigene Rechner, immer da, und beliebig viele Gäste, die sich an- und abmelden (Kennung, Name). Der Kern führt, wer steuert, nur im Arbeitsspeicher; nach einem Neustart der eigene Rechner. Übernehmen, Zurückholen und Entziehen gibt es als Methoden, und ein Ereignis meldet jeden Wechsel.
2. **Herkunft:** Befehle zu Tabs, Gruppen und Terminals nennen ihre Seite. Sie zählen nur von der steuernden; andere übergeht der Kern. Ohne Angabe gilt der eigene Rechner, damit die bestehenden Aufrufe und Tests bleiben.
   - `saveHistory` gilt immer vom eigenen Rechner, auch wenn ein Gast steuert, und nie von einem Gast. `requestHistory` geht nur an den eigenen und nur für Tabs, für die er eine Ansicht hat; sonst wartet das Beenden auf eine Antwort, die nie kommt.
   - Befehle zu Aufgaben, Einstellungen, Konten und Wachhalten gelten nur vom eigenen Rechner, unabhängig von der Steuerung; ausgenommen der Wechsel des Kontos eines Tabs, der zu den Tabs zählt.
3. **Bereit und Grösse je Seite:** Der Kern merkt sich „Ansicht bereit“ und Grösse pro Tab und Seite. Wirksam ist die der steuernden Seite, beim Start einer Shell wie bei einer Änderung; beim Wechsel gilt sofort die gemerkte der neuen. Hat die neue Seite für einen Tab noch keine, behält er seine.
   - Startet eine Shell, bevor die Ansicht des eigenen Rechners bereit ist, hält der Kern für ihn zurück, was dieser Tab anzeigen soll (Verlauf, Hinweise, Ausgabe, Ende der Shell), und liefert es mit seinem „bereit“ in der richtigen Reihenfolge nach. Begrenzt auf 2 MB pro Tab; darüber fällt das Älteste weg.
4. **Gemeinsamer aktiver Tab und Aufgaben-Tab:** Der gemeinsame aktive Tab ist nie der Aufgaben-Tab. Ob der eigene Rechner gerade den Aufgaben-Tab zeigt, führt der Kern getrennt. Für den eigenen Rechner ergibt beides zusammen den aktiven Tab wie heute: `activeTabId` in Schnappschuss, Ereignissen und `state.json` bleibt der am eigenen Rechner gezeigte, der gemeinsame kommt als zusätzliches Feld dazu.
   - Öffnet er den Aufgaben-Tab, ohne zu steuern, ändert sich der gemeinsame nicht. Klickt er dann auf irgendeinen anderen Tab, zeigt er wieder den gemeinsamen.
   - Der Aufgaben-Tab gehört immer dem eigenen Rechner: Eingabe, Grösse, Start und Schliessen gelten von ihm auch ohne Steuerung und von einem Gast nie.
   - Nach einem Neustart mit angezeigtem Aufgaben-Tab ist der gemeinsame der, der es vorher war. Gespeichert wird das tolerant und ohne neue Schema-Version; eine ältere THub liest den Zustand weiter.
5. **Sicht eines Gasts auf die Leiste:** Positionen (`moveTab`, `moveGroup`, `activateTabAt`, `activateRelativeTab`) zählen für einen Gast ohne den Aufgaben-Tab. „Andere Tabs schliessen“ eines Gasts lässt ihn offen. Wird nach dem Schliessen ein Nachbar aktiv, ist es für den gemeinsamen Tab nie der Aufgaben-Tab.
6. **Angeschaut:** Ein Tab gilt als angeschaut, wenn die steuernde Seite ihn gerade zeigt und ihr Fenster im Vordergrund ist. Ein Gast zeigt den gemeinsamen Tab nur, wenn sein Fenster diesen Rechner zeigt; der eigene Rechner zeigt ihn nicht, solange er den Aufgaben-Tab zeigt. Ist sie nicht verbunden, gilt nichts als angeschaut. Beim Aufgaben-Tab zählt immer das eigene Fenster.
7. **Übernehmen zeigt an:** Übernimmt eine Seite und zeigt sie den gemeinsamen Tab nach der Regel oben, setzt ein pausierter Claude-Tab fort. Fällt die Steuerung zurück, während der eigene Rechner den Aufgaben-Tab zeigt, setzt nichts fort.
8. **Ausdrückliche Handlungen am eigenen Rechner,** die einen Tab brauchen, holen die Steuerung zurück: Klick auf einen Hinweis zu einem Tab und „Anmelden“ bei einem Claude-Konto. Ein Hinweis des Aufgaben-Tabs nicht; der gehört ohnehin dem eigenen Rechner.
9. **Doku:** `docs/entwicklung.md` (Seiten und Steuerung im Kern).

## Akzeptanzkriterien

- [ ] Alle bisherigen Tests laufen unverändert: kein geänderter Aufruf, keine geänderte Erwartung.
- [ ] Neue Kern-Tests mit einem Gast, der direkt am Kern angemeldet ist (ohne Netz):
  - jeder Befehl zu Tabs, Gruppen und Terminals vom steuernden Gast, vom zuschauenden Gast und vom zuschauenden eigenen Rechner;
  - Übernehmen, Zurückholen, Entziehen, zwei Gäste, Abmelden des steuernden Gasts (Steuerung bleibt), Neustart;
  - Grössen beim Wechsel, auch für Tabs, die nur eine Seite kennt; Gast öffnet einen Tab und verschwindet vor „bereit“, danach Zurückholen: Die Shell startet;
  - Shell startet durch den Gast, bevor der eigene Rechner bereit ist: Er bekommt danach Verlauf, Hinweis, Ausgabe und Ende der Shell vollständig und in der richtigen Reihenfolge; Überlauf der 2 MB; Gast schliesst den Tab vorher: Das Beenden wartet nicht;
  - Aufgaben-Tab in der Mitte der Leiste: alle vier Befehle mit Position, „Andere Tabs schliessen“, Schliessen des aktiven Tabs, jeder Befehl mit seiner Kennung von einem Gast;
  - Aufgaben-Tab am gesteuerten Rechner öffnen, bedienen, verlassen; Neustart dabei;
  - angeschaut in jeder Kombination aus steuernder Seite, Vordergrund und Aufgaben-Tab; auch ohne Gast: Aufgaben-Tab offen, Claude im anderen Tab wird fertig, der Hinweis kommt;
  - Verlauf: regelmässig, beim Schliessen eines Tabs und beim Beenden, während ein Gast steuert; `saveHistory` von einem Gast ohne Wirkung;
  - Hinweis angeklickt und „Anmelden“ am zuschauenden eigenen Rechner.
- [ ] Der gespeicherte Zustand ist für den Leser der älteren Version brauchbar (Vorbild: `test/workspace/fixtures/schema-0.3.1.ts`).
- [ ] In der Test-App über CDP, vor und nach dem Umbau gleich: Tabs, Gruppen, Aufgaben-Tab öffnen und schliessen, Neustart mit aktivem Aufgaben-Tab, Fenstergrösse, Schriftgrösse, Status „fertig“ im Hintergrund.
- [ ] Typecheck, `npm test`, `npm run test:shells` und der Build sind grün.

## Abnahme von Hand

Keine eigene; THub verhält sich wie vorher.

## Hinweise

- **Ausserhalb dieses Tickets:** Netz, Filter für Gäste, Hinweise für mehrere Seiten (69), jede Änderung an der Oberfläche.
- `saveHistory` ist leicht zu übersehen: Es ist ein Befehl zu einem Tab, kommt aber als Antwort auf eine Frage des Kerns. Wird es beim Fernsteuern verworfen, fehlt der Verlauf, und das Beenden wartet jedes Mal das Zeitlimit ab.
- Die Oberfläche meldet „bereit“ genau einmal, wenn die Ansicht entsteht. Eine verworfene Meldung kommt nicht wieder; deshalb merkt sich der Kern sie für jede Seite.
- Fundstellen im Workspace-Kern (`src/main/workspace/workspace.ts`): `runtime.view`, `foreground`, `state.activeTabId`; `viewReady`, `resizeTab`, `writeToTab`, `restartTab`, `startShell`, `restoreHistory`, `saveHistory`, `collectHistory`, `activateTab`, `activateRelativeTab`, `activateTabAt`, `moveEntry`, `closeOtherTabs`, `closeTabs`, `neighbourAt`, `openTasks`, `showTab`, `isVisible`, `markShownTabSeen`, `openToast`, `accountLogin`; Schema in `schema.ts`; Meldung „bereit“ in `src/renderer/terminal/TerminalArea.tsx`.
