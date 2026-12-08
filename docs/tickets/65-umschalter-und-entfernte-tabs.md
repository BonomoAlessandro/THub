# 65 – Umschalter und Tabs eines entfernten Rechners

Status: `ready-for-agent` · Typ: AFK
Blockiert durch: 60, 64
Herkunft: Spezifikation „Fernsteuerung zwischen Rechnern“ vom 2026-12-07.
Spezifikation: [fernsteuerung.md](../specs/fernsteuerung.md), User Stories 30 bis 36, 38 bis 40, 42 bis 45, 71, 73 und 74; Abschnitte „Was der Gast bekommt und darf“ (Zustand), „Verbindung“, „Oberfläche“ (Umschalter, Farbe, Zwei Arbeitsflächen, Immer vom eigenen Rechner, Kürzel, Unterbrochen)

## Ziel

Links in der Titelleiste wechsle ich zum entfernten Rechner und sehe dessen Tabs, Gruppen, Status und Verbrauch live. Den Inhalt der Terminals bringt Ticket 66, das Bedienen Ticket 67; bis dahin steht in der Terminal-Fläche ein Platzhalter, und die Tabs sind nur zum Ansehen.

```
┌──────────────────────────────────────────────────────────────────────────┐
│ [Zuhause ▾]  ✳ projekt ●   build   Gruppe ▾           ☑ 3  ☕  ⚙  ─ ☐ ✕  │  ← eigene Farbe
├──────────────────────────────┬───────────────────────────────────────────┤
│   Dieser Rechner · 1 fertig  │                                           │
│ ✓ ● Zuhause · 1 wartet       │                                           │
│   ○ Büro · nicht erreichbar  │                                           │
└──────────────────────────────┴───────────────────────────────────────────┘
```

## Was gebaut wird

1. **Gastgeber-Seite:** Sie abonniert den Workspace-Kern und schickt jedem Gast den erlaubten Zustand, als Aufzählung des Erlaubten und nicht als Liste von Verbotenem:
   - Tabs und Gruppen ohne den Aufgaben-Tab, aktiver Tab, Shells und Standard-Shell;
   - Verbrauch, dazu Namen und Anmeldestand der Konten, soweit der Verbrauchsbalken sie braucht.
   - Aktiver Tab ist der gemeinsame aus dem Kern. Liegt Ticket 61 noch nicht auf `main`, gilt bei angezeigtem Aufgaben-Tab der zuletzt aktive andere.
   - Änderungen gehen gebündelt, höchstens alle 250 ms, und nur, wenn sich für den Gast etwas ändert.
2. **Gast-Seite:** Sie hält den Stand jedes verbundenen Rechners, auch im Hintergrund, und bietet der Oberfläche die Schnittstelle eines Rechners aus Ticket 60. Befehle nimmt sie noch keine an. Nach einem Abbruch ersetzt der neue Stand den alten vollständig.
3. **Kanäle** zwischen Hauptprozess und Oberfläche für entfernte Rechner: Liste der Rechner mit Zustand, Schnappschuss und Ereignisse eines Rechners.
4. **Umschalter** ganz links in der Titelleiste, nur wenn „Diese Rechner kann ich steuern“ nicht leer ist. Menü: eigener Rechner, dann die anderen nach Name, mit Zustand und „2 fertig“ bzw. „1 wartet“ aus dem Status ihrer Tabs; wählbar ist nur ein erreichbarer. Alle anderen (nicht erreichbar, nicht freigegeben, Update nötig, nicht mehr gekoppelt) sind gedämpft und nennen den Grund, „Update nötig“ auch den Rechner. Der Knopf selbst trägt einen Punkt, wenn ein anderer Rechner etwas Fertiges oder Wartendes hat.
5. **Umschalten** über Menü, `Ctrl+Shift+R` und die Befehlspalette („Zu Zuhause wechseln“). Das Kürzel zählt nach dem erzeugten Buchstaben und steht in der Übersicht unter „Fenster“; bei genau einem steuerbaren und erreichbaren Rechner wechselt es hin und her, sonst öffnet es das Menü; ohne steuerbaren Rechner geht die Taste ans Terminal. Ohne Freischaltung (Ticket 62) gibt es weder Kürzel noch Eintrag in Übersicht und Palette. Im Entwicklungsstart bekommt „Neu laden erzwingen“ im Menü ein anderes Kürzel, weil Electron ihm `Ctrl+Shift+R` gibt. THub startet immer mit dem eigenen Rechner.
6. **Zwei Arbeitsflächen:** Die Fläche des eigenen Rechners bleibt beim Umschalten bestehen und wird nur verdeckt; ihre Ansichten behalten Inhalt und Grösse und bekommen weiter Ausgabe. Für den eigenen Kern gilt dann kein eigener Tab als angeschaut.
7. **Farbe:** eigene Design-Variablen für die Titelleiste eines entfernten Rechners, hell und dunkel, auch hinter den Fensterknöpfen von Windows.
8. **Immer vom eigenen Rechner:** Aufgaben-Knopf mit Zahl, Wachhalten, Symbol der Freigabe, Zahnrad, Design, Schriftgrösse. Der Aufgaben-Knopf und `Ctrl+Shift+A` schalten zurück und öffnen den eigenen Aufgaben-Tab; ebenso „Öffnen“ an einer eigenen Erinnerung und ein Klick auf einen eigenen Hinweis.
9. **Nur ansehen:** Tabs des entfernten Rechners lassen sich noch nicht wählen, verschieben oder schliessen. Das Rechtsklick-Menü hat nur „Pfad kopieren“. Tastenkürzel und Palette zeigen und tun nichts, was Tabs ändert; was den eigenen Rechner betrifft, geht.
10. **Unterbrochen:** Bricht die Verbindung des angezeigten Rechners ab, bleibt sein letzter Stand stehen, blass und gesperrt, mit „Verbindung unterbrochen, wird neu aufgebaut“; danach kommt der aktuelle Stand. Endet sie, weil er nicht mehr freigegeben oder gekoppelt ist, steht stattdessen das, mit einem Knopf „Zu diesem Rechner zurück“.
11. **Doku:** `docs/entwicklung.md` (Gastgeber-Seite, Gast-Seite, Arbeitsflächen).

## Akzeptanzkriterien

- [ ] Tests mit zwei Rechnern:
  - Der Gast sieht Tabs, Gruppen, Namen, Status, aktiven Tab und Verbrauch und jede Änderung daran;
  - was den Gast erreicht, enthält nie Aufgaben, Listen, Erinnerungen, Einstellungen, Regeln der Konten, den Aufgaben-Tab oder Token der lokalen Schnittstelle. Geprüft an allem, was über die Sitzung geht, mit auffälligen Werten in jedem dieser Felder;
  - Aufgaben-Tab aktiv: Der Gast behält den vorigen Tab;
  - viele Änderungen kurz nacheinander ergeben wenige Nachrichten, der letzte Stand stimmt;
  - Abbruch und Verbinden: Stand wie beim Gastgeber, auch wenn inzwischen Tabs geschlossen wurden;
  - nach dem Aufwachen ist der Stand wieder aktuell;
  - ein Befehl des Gasts zu einem Tab ändert beim Gastgeber nichts.
- [ ] Reine Tests und Markup: Umschalter in jedem Zustand und mit Zählung, kein Umschalter ohne steuerbaren Rechner, Kürzel auf der Schweizer Tastatur mit null, einem erreichbaren, einem nicht erreichbaren und zwei Rechnern und ohne Freischaltung, Palette, Rechtsklick-Menü nur mit „Pfad kopieren“, Anzeige bei Unterbruch und bei entzogener Freigabe.
- [ ] Design-Variablen: Kontrast der Schrift in der Titelleiste eines entfernten Rechners hell und dunkel mindestens 4,5 : 1; die Farbe ist keine der Statusfarben.
- [ ] Zwei Test-Apps über CDP: umschalten und zurück; die eigenen Terminals haben danach denselben Inhalt, dieselben Spalten und Zeilen; ein Claude-Tab auf dem anderen Rechner wechselt sichtbar den Status; Aufgaben-Knopf schaltet zurück; Vermittler beenden und starten. Bildschirmfotos hell und dunkel.
- [ ] Die bisherigen Tests laufen weiter. Typecheck, `npm test` und der Build sind grün.

## Abnahme von Hand

- [ ] Aussehen der Titelleiste bei einem entfernten Rechner, hell und dunkel (gesammelt in Ticket 72).

## Hinweise

- **Ausserhalb dieses Tickets:** Ausgabe der Terminals (66), Tabs bedienen (67), entfernte Hinweise (69), „Wach halten“ im Menü des Umschalters (70).
- Die Titelleiste ist eine Zieh-Fläche mit eigenen Regeln für offene Menüs (Ticket 39) und begrenzter Breite für die Tabs (Ticket 26); der Umschalter darf beides nicht stören.
- Fundstellen: `src/renderer/tabs/TabBar.tsx`, `src/renderer/popup/Menu.tsx`, `menuOpenMark.ts`, `src/renderer/shortcuts.ts`, `src/renderer/palette/paletteEntries.ts`, `src/renderer/styles/tokens.css`; Fensterknöpfe `windowChrome` in `src/main/theme.ts`; Entwicklungsmenü `src/main/devMenu.ts`; „angeschaut“ `isVisible` und `markShownTabSeen` im Workspace-Kern; `snapshot`, `subscribe`, `emit` im Workspace-Kern.
