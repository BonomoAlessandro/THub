# 67 – Entfernten Rechner steuern und die Steuerung übernehmen

Status: `ready-for-agent` · Typ: AFK
Blockiert durch: 61, 66
Herkunft: Spezifikation „Fernsteuerung zwischen Rechnern“ vom 2026-12-07.
Spezifikation: [fernsteuerung.md](../specs/fernsteuerung.md), User Stories 28, 41, 47 bis 49, 51 bis 54, 59, 60, 62 bis 64, 72 und 81; Abschnitte „Was der Gast bekommt und darf“ (Befehle), „Steuerung im Workspace-Kern“, „Verbindung“ (Quittungen, alte Eingaben), „Oberfläche“ (Zuschauen, Unterbrochen)

## Ziel

Mit dem Umschalten übernehme ich den entfernten Rechner: Ich tippe, beantworte Claudes Fragen und bediene die Tabs wie lokal, und die Terminals richten sich nach meinem Fenster. Die andere Seite schaut live zu und holt die Steuerung mit einem Klick zurück.

```
Zuhause, während das Notebook steuert:
┌──────────────────────────────────────────────────────────────────────────┐
│ ✳ projekt ●   build                                        ☑ 3   ☕  ⚙   │
├──────────────────────────────────────────────────────────────────────────┤
│ Wird von Notebook gesteuert                     [Steuerung zurückholen]  │
│ (Terminal in der Grösse des Notebooks, wenn nötig verkleinert)           │
└──────────────────────────────────────────────────────────────────────────┘
```

## Was gebaut wird

1. **Gast am Kern anmelden:** Die Gastgeber-Seite meldet jeden verbundenen Gast als Seite an (Ticket 61) und gibt seine Befehle mit Herkunft weiter. Der Kern entscheidet, was zählt.
   - Übernehmen: Umschalten auf den Rechner und „Steuerung übernehmen“; am eigenen Rechner „Steuerung zurückholen“. Ein Wiederverbinden übernimmt nicht.
   - Freigabe aus und Kopplung entfernt entziehen die Steuerung.
2. **Erlaubte Befehle eines Gasts**, als Aufzählung auf der Gastgeber-Seite:
   - alles zu Tabs und Gruppen samt Rückfrage vor dem Schliessen und Wiederöffnen; Eingabe, Grösse und Neustart einer Shell; Konto eines Tabs wechseln;
   - ohne Steuerung: übernehmen, zuletzt benutzte Ordner und geschlossene Tabs abfragen.
   - Jeder Wert wird geprüft wie Daten von aussen, auch das Ziel: nur Tabs und Gruppen, die der Gast bekommt. Alles andere bleibt ohne Wirkung.
   - Die Rückfrage vor dem Schliessen und das sofortige Umbenennen einer neuen Gruppe erscheinen nur auf der steuernden Seite.
3. **Grösse:** Der steuernde Gast schickt die gewünschte Grösse, wenn er einen Tab anzeigt und wenn sich seine Fläche ändert. Seine Ansicht ändert sie erst mit dem nummerierten Ereignis des Gastgebers, wie jede zuschauende.
   - Jede Seite meldet immer die Grösse, die in ihre eigene Fläche passt, auch beim Zuschauen und wenn sich dabei das Fenster ändert, nie die der angezeigten Ansicht. Heute meldet die Ansicht jede Änderung ihrer selbst; übernähme sie beim Zuschauen die Grösse des Gasts, merkte sich der Kern die falsche, und Zurückholen stellte nichts wieder her.
4. **Eingaben** laufen im Kern denselben Weg wie lokale, damit der Claude-Status daraus folgt (Antworten, Escape). Stücke bleiben einzeln, auch wenn die Übertragung sie bündelt.
5. **Quittungen und alte Eingaben:**
   - Der Gastgeber bestätigt jede Eingabe und jede Bildanforderung mit der nächsten Ausgabe, ohne Ausgabe gesammelt nach höchstens 1 Sekunde. Ist beim Gast etwas unbestätigt und kommt 5 Sekunden lang gar kein gültiges Paket, gilt die Sitzung als unterbrochen, und er baut eine neue auf.
   - Jedes Paket des Gasts nennt die Zeit, zu der es wirklich gesendet wurde, seit Beginn der Sitzung. War eine Eingabe mehr als 5 Sekunden länger unterwegs als das schnellste Paket der letzten zehn Minuten (ab dem Aufbau, jede Art zählt), beendet der Gastgeber die Sitzung. Alles Weitere aus ihr verfällt und wird nie bestätigt. Nie einzelne alte Tasten überspringen und spätere annehmen.
   - Inhalte über 64 KB gehen in mehreren Paketen. Eine Einfügung gibt der Gastgeber erst weiter, wenn sie vollständig da ist.
6. **Oberfläche, steuernd:** Beim entfernten Rechner gehen Tastatur, Maus, Einfügen von Text mit Bracketed Paste, Tab-Leiste mit Ziehen, Menüs, Kürzel und Palette wie lokal. „Ordner im Explorer öffnen“ fehlt. „Ordner wählen …“ für einen neuen Tab fehlt bis Ticket 68; die zuletzt benutzten Ordner sind da. Im Verbrauchsbalken fehlt „Konten verwalten …“. Die Schriftgrösse ist die eigene.
7. **Oberfläche, zuschauend** (beide Richtungen): Balken über dem Terminal mit Name und Knopf; Terminal in der geltenden Grösse, verkleinert wie in Ticket 66; scrollen, markieren und kopieren gehen. Tasten, Einfügen, Mausklicks fürs Programm und alles, was Tabs ändert, gehen nicht; ein Versuch lässt den Balken kurz aufleuchten. Aufgaben, Einstellungen und Wachhalten des eigenen Rechners bleiben bedienbar, auch der Aufgaben-Tab samt seinem Claude; dort steht kein Balken.
8. **Unterbrochen:** Eingaben werden verworfen, auch die gerade unterwegs waren, und nie nachgeschickt. Wer vor dem Abbruch steuerte, steuert danach weiter, ausser jemand hat übernommen.
9. **Vordergrund:** Der Gast meldet, ob sein Fenster im Vordergrund ist und diesen Rechner zeigt; daraus folgt „angeschaut“ (Ticket 61).
10. **Doku:** `docs/entwicklung.md` (Aufzählung der Befehle, Quittungen); `termhub-v2.md` verweist bei „Ansicht bereit“ und „angeschaut“ auf die Fernsteuerung.

## Akzeptanzkriterien

- [ ] Tests mit zwei und drei Rechnern:
  - Umschalten übernimmt; Eingabe kommt in der richtigen Shell an; Zurückschalten behält die Steuerung; Zurückholen; dritter Rechner übernimmt; Wiederverbinden übernimmt nicht;
  - Grössen in jedem dieser Fälle; Fenster des Gastgebers beim Zuschauen ändern, dann zurückholen: die Grösse, die jetzt passt; Grössenwechsel des steuernden Gasts während laufender Ausgabe: gleicher Inhalt auf beiden Seiten;
  - neuer Tab, neuer Tab in einer Gruppe, Duplizieren, Wiederöffnen, pausierter Claude-Tab, Neustart einer beendeten Shell;
  - Abbruch zwischen Öffnen und Start, danach Verbinden bzw. Zurückholen;
  - Schliessen mit Rückfrage nur auf der steuernden Seite; letzter Tab geschlossen, THub läuft weiter;
  - Freigabe aus und Kopplung entfernt während des Steuerns;
  - Neustart des Gastgebers: eigener Rechner steuert.
- [ ] Ein Test schickt als Gast jeden Befehl, den es gibt, mit und ohne Steuerung, mit eigenen, fremden und erratenen Kennungen (Aufgaben-Tab, geschlossener Tab), und vergleicht mit der Aufzählung. Kommt ein neuer Befehl dazu, schlägt er fehl, bis jemand entscheidet.
- [ ] Verbindung, die verstummt, ohne sich zu schliessen: nach 5 Sekunden „unterbrochen“. Eine Störung von 3 Sekunden: Eingaben kommen an. Störungen von 6, 7, 10 und 20 Sekunden, nach denen die Pakete doch noch geliefert werden, während der Gast durchgehend tippt: In der Shell steht ein lückenloser Anfang des Getippten, nie ein Teil aus der Mitte oder vom Ende.
- [ ] Uhren, die um 100 ppm auseinanderlaufen, über drei Tage: Keine frische Eingabe gilt als alt. Eine Verbindung mit 300 kbit/s: 1 MB einfügen bei laufender Ausgabe gelingt, ohne dass die Sitzung endet.
- [ ] Claude-Status aus Eingaben des Gasts: Antwort auf eine Rückfrage, Escape, neuer Prompt, auch gebündelt mit anderen Stücken. „Fertig“ verschwindet, wenn der steuernde Gast den Tab im Vordergrund zeigt, und bleibt, wenn der zuschauende eigene Rechner ihn zeigt.
- [ ] Markup: Balken beider Richtungen, Aufgaben-Tab ohne Balken, Menüs und Palette des entfernten Rechners ohne die fehlenden Einträge.
- [ ] Zwei Test-Apps über CDP: tippen in cmd, nachgemachtes Claude mit Rückfrage beantworten, Tabs öffnen, gruppieren, schliessen; Zurückholen und Übernehmen mehrmals; Fenster verschieden gross; danach haben beide denselben Inhalt. Bildschirmfotos beider Seiten.
- [ ] Ohne Fernsteuerung ändert sich nichts: Alle bisherigen Tests laufen unverändert.
- [ ] Typecheck, `npm test`, `npm run test:shells` und der Build sind grün.

## Abnahme von Hand

Mit zwei echten Rechnern in Ticket 72.

## Hinweise

- **Ausserhalb dieses Tickets:** Einfügen in PowerShell, Rechtsklick und Links bei eingeschalteter Maus, Ordner eingeben, `localhost` (68); Hinweise beim Gast (69); Wachhalten (70); Bündeln, Mausbewegungen, Rückstau (71).
- **Bis Ticket 68** an einem entfernten Tab ohne Wirkung lassen, statt das Falsche zu tun: `Ctrl+V` in PowerShell ohne Bracketed Paste und, bei eingeschalteter Maus, Rechtsklick und `Ctrl` + Klick auf einen Link. Das Programm griffe sonst zur Zwischenablage und zum Browser des Gastgebers.
- Fundstellen: Verteilen der Befehle `handleCommand` in `src/main/main.ts`; `WorkspaceCommand` in `src/shared/types.ts`; `classifyInput` in `src/main/workspace/tabStatus.ts` und `takeInput` im Workspace-Kern; Tasten `src/renderer/terminal/clipboardKeys.ts`, `mouse.ts`; `src/renderer/tabs/tabMenu.tsx`, `newTabMenu.tsx`; `src/renderer/usage/UsageBar.tsx`.
